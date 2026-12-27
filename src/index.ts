import app from "./app";
import { cronJobFor, runHoroscopeWatchdogJob } from "./cron";
import type { Bindings } from "./env";
import { runVastuScannerWatchdog } from "./lib/vastu-scanner-watchdog";
import { runGocharWatchdog } from "./transit/alerts";

/** Worker entry point. Horoscope generation and Panchang warming run in GitHub Actions. */
export default {
  fetch: app.fetch,
  scheduled: (
    event: { cron: string },
    env: Bindings,
    ctx: { waitUntil: (promise: Promise<unknown>) => void },
  ) => {
    const job = cronJobFor(event.cron);
    if (!job) return;
    ctx.waitUntil(
      (job === "vastu-scanner"
        ? runVastuScannerWatchdog(env)
        : job === "gochar"
          ? runGocharWatchdog(env)
          : runHoroscopeWatchdogJob(env)
      ).catch((err) => console.error(`[cron] ${job} failed:`, err)),
    );
  },
};

/** Local development server. */
if (typeof Bun !== "undefined" && import.meta.main) {
  const port = Number(process.env.PORT ?? 3000);
  // Workers receive bindings via c.env; in local Bun dev, supply process.env so
  // routes that need SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY can reach Supabase.
  const execCtx = {
    waitUntil: () => {},
    passThroughOnException: () => {},
    props: {},
  };
  const server = Bun.serve({
    port,
    fetch: (req) => app.fetch(req, { ALLOW_LOCALHOST_CORS: "true", ...process.env }, execCtx),
  });
  console.log(`astro-backend dev server → http://localhost:${server.port}`);
}
