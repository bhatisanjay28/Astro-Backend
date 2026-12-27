import { writeAudit } from "../lib/audit";
import { getCandidate } from "./candidate";
import { composeSnapshot, deriveReadings } from "./compose";
import { COMPOSER_VERSION } from "./constants";
import { latestLibrary } from "./content";
import {
  eq,
  hash,
  type Locale,
  type Row,
  TransitDataError,
  type TransitEditionRow,
  TransitStore,
} from "./repository";

interface EditionCopy {
  section_key: string;
  lang: Locale;
  body: Row;
  review_status: string;
  content_hash: string | null;
  origin: string;
}
export async function prepareEdition(
  store: TransitStore,
  edition: TransitEditionRow,
  actor: string | null,
  promote: boolean,
  expectedRevision?: string,
) {
  if (!edition.candidate_id) throw new TransitDataError("candidate_missing", 409);
  const { candidate, events } = await getCandidate(store, edition.year, edition.candidate_id);
  const library = await latestLibrary(store);
  const overrides = await store.all<EditionCopy>(
    "transit_edition_copy?year=" + eq(edition.year) + "&order=section_key.asc,lang.asc",
  );
  const copy: Record<Locale, Record<string, string>> = { en: {}, hi: {} };
  for (const item of overrides) {
    if (
      item.review_status !== "approved" ||
      item.content_hash !== (await hash(item.body)) ||
      typeof item.body.text !== "string"
    )
      throw new TransitDataError("edition_copy_review_required", 409);
    copy[item.lang][item.section_key] = item.body.text;
  }
  if (Object.keys(copy.en).sort().join(",") !== Object.keys(copy.hi).sort().join(","))
    throw new TransitDataError("edition_copy_pair_missing", 409);
  const annotations = await store.all<Row>(
    "transit_overrides?year=" +
      eq(edition.year) +
      "&field=eq.annotation&revoked_at=is.null&reviewed_at=not.is.null&order=created_at.asc,id.asc",
  );
  for (const item of annotations) {
    const text = item.override_value as Row;
    if (
      typeof text.en !== "string" ||
      typeof text.hi !== "string" ||
      (await hash(text)) !== item.content_hash
    )
      throw new TransitDataError("annotation_hash_mismatch", 409);
    for (const lang of ["en", "hi"] as const)
      copy[lang]["annotation." + item.id] = text[lang] as string;
  }
  const readings = deriveReadings(edition.year, events);
  const revision = await hash({
    year: edition.year,
    candidate: candidate.id,
    library: library.revision,
    copy,
    schema: 2,
    composer: COMPOSER_VERSION,
  });
  if (expectedRevision && expectedRevision !== revision)
    throw new TransitDataError("preview_revision_changed", 409);
  const snapshots = await Promise.all(
    (["en", "hi"] as const).map(async (lang) => {
      const payload = composeSnapshot(
        edition.year,
        lang,
        events,
        candidate.saturn_segments,
        library.payload,
        readings,
        copy[lang],
      );
      return {
        year: edition.year,
        revision,
        lang,
        payload,
        payload_hash: await hash(payload),
        candidate_id: candidate.id,
        library_revision: library.revision,
        schema_version: 2,
        created_by: actor,
      };
    }),
  );
  await store.insert("transit_edition_snapshots", snapshots, true);
  const saved = await store.snapshots(edition.year, revision);
  if (saved.length !== 2) throw new TransitDataError("snapshot_pair_missing", 409);
  for (const row of snapshots) {
    const match = saved.find((s) => s.lang === row.lang);
    if (
      !match ||
      match.payload_hash !== row.payload_hash ||
      (await hash(match.payload)) !== row.payload_hash ||
      match.candidate_id !== candidate.id
    )
      throw new TransitDataError("snapshot_hash_mismatch", 409);
  }
  if (promote && edition.published_revision !== revision) {
    await store.insert("audit_log", [
      {
        actor,
        action: "transit.publish.intent",
        entity: "transit_editions",
        details: { year: edition.year, revision, previous: edition.published_revision },
      },
    ]);
    edition = await store.fencedUpdate(edition, {
      published_revision: revision,
      library_revision: library.revision,
      status: "published",
      draft_status: "approved",
      published_at: new Date().toISOString(),
      published_by: actor,
    });
    await writeAudit(store.creds, {
      actor,
      action: "transit.publish",
      entity: "transit_editions",
      details: { year: edition.year, revision },
    });
  }
  return { revision, edition };
}

export async function restoreEdition(
  store: TransitStore,
  year: number,
  revision: string,
  actor: string,
) {
  let edition = await store.acquire(year);
  try {
    const history = await store.all<Row>(
      "audit_log?action=in.(transit.publish,transit.restore)&entity=eq.transit_editions&select=details&order=created_at.desc",
    );
    if (
      edition.published_revision !== revision &&
      !history.some((entry) => {
        const details = entry.details as Row | undefined;
        return details?.year === year && details.revision === revision;
      })
    )
      throw new TransitDataError("restore_revision_was_not_published", 409);
    // Only previously published revisions can be restored. Their complete
    // payloads were hashed in the Bun publication job; the Worker reads metadata only.
    const pair = await store.snapshotHeaders(year, revision);
    if (
      pair.length !== 2 ||
      !pair.some((p) => p.lang === "en") ||
      !pair.some((p) => p.lang === "hi") ||
      !pair[0]?.candidate_id ||
      pair.some(
        (p) =>
          p.schema_version !== 2 || p.candidate_id !== pair[0]?.candidate_id || !p.payload_hash,
      )
    )
      throw new TransitDataError("restore_pair_invalid", 409);
    await store.insert("audit_log", [
      {
        actor,
        action: "transit.restore.intent",
        entity: "transit_editions",
        details: { year, revision, previous: edition.published_revision },
      },
    ]);
    edition = await store.fencedUpdate(edition, {
      published_revision: revision,
      library_revision: pair[0]?.library_revision,
      status: "published",
      published_at: new Date().toISOString(),
      published_by: actor,
    });
    await writeAudit(store.creds, {
      actor,
      action: "transit.restore",
      entity: "transit_editions",
      details: { year, revision },
    });
    return revision;
  } finally {
    await store.release(edition);
  }
}
