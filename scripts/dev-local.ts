/**
 * Local dev server with FULL env — `bun run dev` uses `bun --hot`, which
 * strips .env vars (routes then 503 with "credentials not configured"), and
 * `bun src/index.ts` triggers Bun's default-export auto-serve, which races
 * the entrypoint's own Bun.serve for the same port (EADDRINUSE). This script
 * has no default export (nothing to auto-serve) and relies on .env loading.
 *
 * Usage: `bun scripts/dev-local.ts` (PORT env overrides the default 3101).
 */
import app from "../src/app";

const port = Number(process.env.PORT ?? 3101);
const execCtx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} };
const server = Bun.serve({
  port,
  // loopback only: this process carries the full .env (Supabase service
  // credentials behind the admin routes) and must not be LAN-reachable
  hostname: "127.0.0.1",
  fetch: (req) => app.fetch(req, process.env as unknown as Record<string, string>, execCtx),
});
console.log(`astro-backend local dev → http://localhost:${server.port}`);
