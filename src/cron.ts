/** Cloudflare schedules warm the panchang cache and monitor horoscope publishing. */

import { computePanchang } from "./engine";
import type { Bindings } from "./env";
import { type GenerateResult, generateHoroscopes } from "./horoscope/generate";
import { istDateKey } from "./horoscope/ist";
import { runHoroscopeWatchdog, type WatchdogEnv } from "./horoscope/watchdog";
import { pingFrontendDeployHook } from "./lib/deploy-hook";
import { prunePanchangCache, storePanchang } from "./lib/panchang-cache";
import { rest, type SupabaseCreds } from "./lib/supabase";

type CronEnv = Pick<
  Bindings,
  "SUPABASE_URL" | "SUPABASE_SERVICE_ROLE_KEY" | "FRONTEND_DEPLOY_HOOK_URL"
>;

export const CRON_PANCHANG = "15 0 * * *"; // 05:45 IST — panchang cache warm + prune
export const CRON_WATCHDOG = "50 0 * * *"; // 06:20 IST — watchdog
export type CronJob = "panchang" | "watchdog";

export function cronJobFor(cron: string): CronJob | undefined {
  if (cron === CRON_PANCHANG) return "panchang";
  if (cron === CRON_WATCHDOG) return "watchdog";
}

export async function warmPanchangCache(env: CronEnv): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error("[cron] panchang warm skipped: no backend credentials");
    return;
  }
  const creds: SupabaseCreds = { url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY };
  // IST calendar date — never raw toISOString (ist.ts rule); harmless at the
  // 05:45 IST schedule but aligned so a schedule move can never drift it.
  const today = istDateKey(new Date());

  const res = await rest(
    creds,
    "cities?select=id,slug,name,latitude,longitude,timezone&limit=1000",
  );
  if (!res.ok) {
    console.error("[cron] cities list failed");
    return;
  }
  const cities = (await res.json()) as Array<{
    id: string;
    slug: string;
    name: string;
    latitude: number;
    longitude: number;
    timezone: string;
  }>;

  let warmed = 0;
  const chunk = 6;
  for (let i = 0; i < cities.length; i += chunk) {
    await Promise.all(
      cities.slice(i, i + chunk).map(async (city) => {
        try {
          const payload = computePanchang({
            date: today,
            latitude: city.latitude,
            longitude: city.longitude,
            timezone: city.timezone,
            city: { slug: city.slug, name: city.name },
          }) as unknown as Record<string, unknown>;
          const ok = await storePanchang(creds, city.id, today, city.timezone, payload);
          if (ok) warmed += 1;
        } catch (err) {
          console.error(`[cron] panchang warm failed for ${city.slug}:`, err);
        }
      }),
    );
  }
  const pruned = await prunePanchangCache(creds);
  console.log(
    `[cron] panchang warm: ${warmed}/${cities.length} cities for ${today}; prune ${pruned ? "ok" : "failed"}`,
  );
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
export async function runHoroscopeWatchdogJob(env: WatchdogEnv): Promise<void> {
  const outcome = await runHoroscopeWatchdog(env);
  console.log(
    `[cron] horoscope watchdog: unhealthy=${outcome.preNeedsRepair} alerted=${outcome.alerted}`,
  );
}
