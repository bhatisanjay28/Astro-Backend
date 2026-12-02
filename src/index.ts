import app from "./app";
import { cronJobFor, runHoroscopeWatchdogJob, warmPanchangCache } from "./cron";
import type { Bindings } from "./env";

/** Cloudflare Worker entry point. Horoscope generation runs in GitHub Actions. */
export default {
  fetch: app.fetch,
  scheduled: (
    event: { cron: string },
    env: Bindings,
    ctx: { waitUntil: (promise: Promise<unknown>) => void },
  ) => {
    const job = cronJobFor(event.cron);
    if (!job) return;
    const run = job === "panchang" ? warmPanchangCache : runHoroscopeWatchdogJob;
    ctx.waitUntil(run(env).catch((err) => console.error(`[cron] ${job} failed:`, err)));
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
