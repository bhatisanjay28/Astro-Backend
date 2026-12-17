import { rest, type SupabaseCreds } from "./supabase";

export type PanchangWarmRun = {
  ran_at: string;
  status: "success" | "partial" | "failed";
  cities_total: number;
  warmed: number;
  pruned_ok: boolean;
  duration_ms: number;
};

const STALE_HOURS = 30;

export async function readPanchangWarmHealth(creds: SupabaseCreds | null): Promise<{
  last_run: PanchangWarmRun | null;
  stale: boolean;
  reason: string | null;
}> {
  if (!creds) return { last_run: null, stale: true, reason: "warm log credentials missing" };
  try {
    const res = await rest(
      creds,
      "panchang_warm_log?select=ran_at,status,cities_total,warmed,pruned_ok,duration_ms&order=ran_at.desc&limit=1",
    );
    if (!res.ok) throw new Error(`warm log returned HTTP ${res.status}`);
    const rows = (await res.json()) as PanchangWarmRun[];
    const last = rows[0] ?? null;
    if (!last) return { last_run: null, stale: true, reason: "no panchang warm run recorded" };
    const ageH = (Date.now() - Date.parse(last.ran_at)) / 3_600_000;
    let reason: string | null = null;
    if (
      last.status !== "success" ||
      last.cities_total <= 0 ||
      last.warmed !== last.cities_total ||
      !last.pruned_ok
    ) {
      reason = `last panchang warm run ${last.status}: ${last.warmed}/${last.cities_total} cities; prune ${last.pruned_ok ? "ok" : "failed"}`;
    } else if (!Number.isFinite(ageH) || ageH < 0 || ageH > STALE_HOURS) {
      reason = `last panchang warm run timestamp ${last.ran_at} is outside the ${STALE_HOURS}h freshness window`;
    }
    return { last_run: last, stale: reason !== null, reason };
  } catch {
    return { last_run: null, stale: true, reason: "panchang warm log unavailable" };
  }
}
