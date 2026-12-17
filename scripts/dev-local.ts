/**
 * Local dev server with the full settings — this is what `bun run dev` starts.
 *
 * `src/index.ts` exports its fetch handler as the default export, so Bun 1.4.4
 * also starts a server of its own from that export. Under `--hot` that server
 * owns the port and answers without the settings the entry's own Bun.serve
 * passes (data routes then answer 503 "credentials not configured", and no
 * loopback origin is allowed); without `--hot` it fails with EADDRINUSE and the
 * process exits. This script has no default export, so Bun starts nothing of
 * its own. Bun loads the settings (.env in this folder, or a file named with
 * --env-file) before it runs this file, and every request is answered with them.
 *
 * Usage: `bun run dev` (PORT env overrides the default 3101).
 */
import app from "../src/app";

const port = Number(process.env.PORT ?? 3101);
const execCtx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} };
// Pages under test run on http://localhost or http://127.0.0.1 on this machine,
// and the backend answers only the site's own origins unless this switch is on
// (src/app.ts). It is set here so that `bun run dev` works without anything in
// the shell or in the settings file.
const env = { ...process.env, ALLOW_LOCALHOST_CORS: "true" } as unknown as Record<string, string>;
const server = Bun.serve({
  port,
  // loopback only: this process carries the full settings (Supabase service
  // credentials behind the admin routes) and must not be LAN-reachable
  hostname: "127.0.0.1",
  fetch: (req) => app.fetch(req, env, execCtx),
});
console.log(`astro-backend local dev → http://localhost:${server.port}`);
