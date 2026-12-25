/** Backend scheduled jobs: Bun warms Panchang; the Worker monitors publishing. */

import { computePanchang } from "./engine";
import { civilDateInZone } from "./engine/civil-date";
import type { Bindings } from "./env";
import { type GenerateResult, generateHoroscopes } from "./horoscope/generate";
import { runHoroscopeWatchdog, type WatchdogEnv } from "./horoscope/watchdog";
import { pingFrontendDeployHook } from "./lib/deploy-hook";
import { prunePanchangCache, storePanchang } from "./lib/panchang-cache";
import { type PanchangWarmRun, readPanchangWarmHealth } from "./lib/panchang-warm-health";
import { rest, type SupabaseCreds } from "./lib/supabase";
import { ensureCurrentAndNext } from "./transit/ensure";

type CronEnv = Pick<
  Bindings,
  | "SUPABASE_URL"
  | "SUPABASE_SERVICE_ROLE_KEY"
  | "FRONTEND_DEPLOY_HOOK_URL"
  | "ALERT_EMAIL_TO"
  | "SEND_EMAIL"
>;

export const CRON_WATCHDOG = "50 0 * * *"; // 06:20 IST — watchdog
export const CRON_VASTU_SCANNER = "*/15 * * * *";
export type CronJob = "watchdog" | "vastu-scanner";

const PANCHANG_WARM_RETENTION_DAYS = 30;

export function cronJobFor(cron: string): CronJob | undefined {
  if (cron === CRON_WATCHDOG) return "watchdog";
  if (cron === CRON_VASTU_SCANNER) return "vastu-scanner";
}

type PanchangWarmResult = Omit<PanchangWarmRun, "ran_at"> & { error: string | null };

async function logPanchangWarm(creds: SupabaseCreds, entry: PanchangWarmResult): Promise<void> {
  const res = await rest(creds, "panchang_warm_log", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(entry),
  });
  if (!res.ok) throw new Error(`panchang_warm_log insert failed: ${res.status}`);
}

async function prunePanchangWarmLog(creds: SupabaseCreds, now: Date): Promise<void> {
  try {
    const cutoff = new Date(
      now.getTime() - PANCHANG_WARM_RETENTION_DAYS * 86_400_000,
    ).toISOString();
    const res = await rest(creds, `panchang_warm_log?ran_at=lt.${encodeURIComponent(cutoff)}`, {
      method: "DELETE",
    });
    if (!res.ok) console.error(`[cron] panchang_warm_log prune failed: ${res.status}`);
  } catch (err) {
    console.error("[cron] panchang_warm_log prune error:", err);
  }
}

export async function warmPanchangCache(env: CronEnv): Promise<PanchangWarmResult> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("panchang warm requires backend credentials");
  }
  const creds: SupabaseCreds = { url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY };
  const startedAt = Date.now();
  const now = new Date();

  // AUD-021: deterministic population order so the most-visited cities warm first.
  let cities: Array<{
    id: string;
    slug: string;
    name: string;
    name_hi?: string | null;
    latitude: number;
    longitude: number;
    timezone: string;
  }>;
  try {
    const res = await rest(
      creds,
      "cities?select=id,slug,name,name_hi,latitude,longitude,timezone&order=population.desc.nullslast&limit=1000",
    );
    if (!res.ok) throw new Error(`cities list failed (${res.status})`);
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0)
      throw new Error("cities list is empty or invalid");
    cities = rows;
  } catch (err) {
    const result: PanchangWarmResult = {
      status: "failed",
      cities_total: 0,
      warmed: 0,
      pruned_ok: false,
      duration_ms: Date.now() - startedAt,
      error: err instanceof Error ? err.message : "cities list failed",
    };
    await logPanchangWarm(creds, result);
    return result;
  }

  let warmed = 0;
  const chunk = 6;
  for (let i = 0; i < cities.length; i += chunk) {
    await Promise.all(
      cities.slice(i, i + chunk).map(async (city) => {
        try {
          const today = civilDateInZone(now, city.timezone);
          const payload = computePanchang({
            date: today,
            latitude: city.latitude,
            longitude: city.longitude,
            timezone: city.timezone,
            city: { slug: city.slug, name: city.name, name_hi: city.name_hi ?? undefined },
          }) as unknown as Record<string, unknown>;
          const ok = await storePanchang(creds, city.id, today, city.timezone, payload);
          if (ok) warmed += 1;
        } catch (err) {
          console.error(`[cron] panchang warm failed for ${city.slug}:`, err);
        }
      }),
    );
  }
  const pruned = await prunePanchangCache(creds).catch((err) => {
    console.error("[cron] panchang cache prune failed:", err);
    return false;
  });
  const durationMs = Date.now() - startedAt;
  const status: "success" | "partial" | "failed" =
    warmed === cities.length && pruned ? "success" : warmed > 0 ? "partial" : "failed";
  const result: PanchangWarmResult = {
    status,
    cities_total: cities.length,
    warmed,
    pruned_ok: pruned,
    duration_ms: durationMs,
    error:
      status === "success"
        ? null
        : `warmed ${warmed}/${cities.length} cities; prune ${pruned ? "ok" : "failed"}`,
  };
  await logPanchangWarm(creds, result);
  await prunePanchangWarmLog(creds, now);
  console.log(
    `[cron] panchang warm: ${warmed}/${cities.length} cities for their local dates; prune ${pruned ? "ok" : "failed"} (${durationMs}ms)`,
  );
  return result;
}

/**
 * Best-effort panchang warm freshness check (AUD-030) invoked by the 06:20 IST
 * watchdog cron: warns and emails ALERT_EMAIL_TO when the latest warm run
 * failed or is older than 30 hours.
 */
export async function checkPanchangWarmHealth(env: WatchdogEnv): Promise<{ stale: boolean }> {
  const creds =
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
      ? { url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY }
      : null;
  const { stale, reason } = await readPanchangWarmHealth(creds);
  if (stale) {
    console.warn(`[watchdog] panchang warm unhealthy: ${reason}`);
    if (env.SEND_EMAIL && env.ALERT_EMAIL_TO) {
      await env.SEND_EMAIL.send({
        from: "alerts@vyotish.com",
        to: env.ALERT_EMAIL_TO,
        subject: "[Vyotish] panchang cache warm unhealthy",
        text: `Panchang cache warming needs attention:\n\n- ${reason}\n\nCheck GET /health for panchang_warm details.`,
      }).catch((err) => console.error("[watchdog] panchang alert email failed:", err));
    }
  }
  return { stale };
}

async function generateAndPing(env: CronEnv): Promise<GenerateResult> {
  const result = await generateHoroscopes(env);
  if (env.FRONTEND_DEPLOY_HOOK_URL && result.published > 0) {
    await pingFrontendDeployHook(env.FRONTEND_DEPLOY_HOOK_URL, {
      source: "cron",
      published: result.published,
    });
  }
  return result;
}

/** Manual publisher for deployments that still use a Pages rebuild hook. */
export async function runHoroscopeGeneration(env: CronEnv): Promise<void> {
  const result = await generateAndPing(env);
  console.log(
    `[cron] horoscope generation: ${result.status}, ${result.published} rows, ${result.violations.length} violations, ${result.durationMs}ms`,
  );
}

/** Runs separately from publishing so it can report an interrupted job. */
export async function runTransitEnsureJob(env: CronEnv): Promise<void> {
  try {
    const result = await ensureCurrentAndNext(env);
    console.log(
      `[cron] transit ensure: years=${result.years.join(",")} blocked=${result.blocked.join(",") || "none"}`,
    );
  } catch (err) {
    console.error("[cron] transit ensure failed:", err);
  }
}
/** Runs separately from publishing so it can report an interrupted job. */
export async function runHoroscopeWatchdogJob(env: WatchdogEnv): Promise<void> {
  const outcome = await runHoroscopeWatchdog(env);
  const panchang = await checkPanchangWarmHealth(env);
  console.log(
    `[cron] horoscope watchdog: unhealthy=${outcome.preNeedsRepair} alerted=${outcome.alerted} panchangStale=${panchang.stale}`,
  );
}
