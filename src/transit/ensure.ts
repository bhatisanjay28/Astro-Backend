import { stageCandidate } from "./candidate";
import { freezeLibrary, latestLibrary, seedLibrary } from "./content";
import { prepareEdition } from "./publish";
import { eq, type Row, TransitDataError, type TransitEnv, TransitStore } from "./repository";
import { currentEditionYear, toIstDate } from "./time";

export function requiredYears(now = new Date()) {
  const year = currentEditionYear(now);
  return toIstDate(now).month === 11 ? [year, year + 1, year + 2] : [year, year + 1];
}

export interface EnsureOptions {
  now?: Date;
  year?: number;
  publish?: boolean;
  requestKey?: string;
  actor?: string | null;
  trigger?: "cron" | "manual" | "admin";
  force?: boolean;
}
export async function ensureCurrentAndNext(env: TransitEnv, options: EnsureOptions = {}) {
  const store = new TransitStore(env);
  const now = options.now ?? new Date();
  const years = options.year ? [options.year] : requiredYears(now);
  if (years.some((year) => !Number.isInteger(year) || year < 1900 || year > 2100))
    throw new TransitDataError("invalid_year", 400);
  const requestKey = options.requestKey ?? crypto.randomUUID();
  const existing = await store.select<Row>(
    "transit_generation_runs?request_key=" + eq(requestKey) + "&limit=1",
  );
  const request = existing[0];
  const requestDetails = (request?.counts ?? {}) as Row;
  const actor = options.actor ?? (typeof request?.actor_id === "string" ? request.actor_id : null);
  const expectedRevision =
    typeof requestDetails.requested_revision === "string"
      ? requestDetails.requested_revision
      : undefined;
  if (request?.trigger === "admin" && options.publish && !expectedRevision)
    throw new TransitDataError("publish_preview_required", 409);
  if (existing[0]?.status === "ok") return { years, blocked: [], runId: String(existing[0].id) };
  const runId = existing[0]?.id ? String(existing[0].id) : crypto.randomUUID();
  if (!existing.length) {
    await store.insert("transit_generation_runs", [
      {
        id: runId,
        request_key: requestKey,
        trigger: options.trigger ?? "manual",
        years,
        status: "running",
        actor_id: options.actor ?? null,
        heartbeat_at: now.toISOString(),
      },
    ]);
  } else {
    await store.patch("transit_generation_runs?id=" + eq(runId), {
      status: "running",
      heartbeat_at: now.toISOString(),
      finished_at: null,
    });
  }
  const blocked: number[] = [];
  const counts: Row = {};
  const candidates: string[] = [];
  let failure: string | null = null;
  try {
    const eligible = await store.eligible();
    const needed = years.filter((year) => options.force || !eligible.some((e) => e.year === year));
    if (needed.length) {
      const libraries = await store.select<Row>(
        "transit_library_revisions?select=revision&limit=1",
      );
      if (!libraries.length) {
        await seedLibrary(store);
        await freezeLibrary(store, options.actor ?? "initial-approved-editorial");
      } else await latestLibrary(store);
    }
    for (const year of needed) {
      let edition = await store.acquire(year);
      try {
        if (
          expectedRevision &&
          typeof requestDetails.expected_lock === "number" &&
          edition.lock_version !== requestDetails.expected_lock + 1
        )
          throw new TransitDataError("edition_version_changed", 409);
        const candidate = await stageCandidate(store, year);
        candidates.push(candidate.id);
        counts[String(year)] = candidate.counts;
        edition = await store.fencedUpdate(edition, {
          candidate_id: candidate.id,
          draft_status: "in_review",
          generated_at: new Date().toISOString(),
        });
        const prepared = await prepareEdition(
          store,
          edition,
          actor,
          !!options.publish && (!eligible.some((e) => e.year === year) || !!options.force),
          expectedRevision,
        );
        edition = prepared.edition;
      } catch (error) {
        blocked.push(year);
        failure = error instanceof Error ? error.message : "generation_failed";
      } finally {
        await store.release(edition);
      }
      await store.patch("transit_generation_runs?id=" + eq(runId), {
        heartbeat_at: new Date().toISOString(),
        counts,
        candidate_ids: candidates,
      });
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : "generation_failed";
    for (const year of years) if (!blocked.includes(year)) blocked.push(year);
  }
  await store.patch("transit_generation_runs?id=" + eq(runId), {
    status: failure ? "blocked" : "ok",
    finished_at: new Date().toISOString(),
    duration_ms: Math.max(0, Date.now() - now.getTime()),
    counts,
    candidate_ids: candidates,
    error_code: failure ? "generation_failed" : null,
    message: failure?.slice(0, 500) ?? null,
  });
  return { years, blocked, runId, counts };
}
