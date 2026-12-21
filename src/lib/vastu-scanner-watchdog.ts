import type { Bindings } from "../env";
import { fetchWithTimeout, rest } from "./supabase";

const WORKFLOW =
  "https://api.github.com/repos/bhatisanjay28/Astro-Backend/actions/workflows/vastu-scan.yml";
const REFRESH_AGE_MS = 45 * 60_000;
const ACTIVE_RUN_AGE_MS = 30 * 60_000;

type ScannerEnv = Pick<
  Bindings,
  | "ENV"
  | "SUPABASE_URL"
  | "SUPABASE_SERVICE_ROLE_KEY"
  | "VASTU_UPLOADS_ENABLED"
  | "VASTU_SCANNER_GITHUB_TOKEN"
>;

/** Runs only on the production cron. A dispatch never counts as a successful scan. */
export async function runVastuScannerWatchdog(env: ScannerEnv, now = Date.now()): Promise<void> {
  if (env.ENV !== "production" || env.VASTU_UPLOADS_ENABLED !== "true") return;
  const {
    SUPABASE_URL: url,
    SUPABASE_SERVICE_ROLE_KEY: key,
    VASTU_SCANNER_GITHUB_TOKEN: token,
  } = env;
  if (!url || !key || !token) {
    console.error("[vastu scanner] watchdog credentials unavailable");
    return;
  }
  // Trigger before the two-hour intake safety gate closes. Only the scanner writes heartbeats.
  const cutoff = encodeURIComponent(new Date(now - REFRESH_AGE_MS).toISOString());
  const heartbeat = await rest(
    { url: url.replace(/\/$/, ""), key },
    `audit_log?action=eq.vastu.scan.heartbeat&created_at=gt.${cutoff}&select=id&limit=1`,
  );
  if (!heartbeat.ok) throw new Error(`Scanner heartbeat query failed (${heartbeat.status})`);
  if (((await heartbeat.json()) as unknown[]).length > 0) return;

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Vyotish-Vastu-Scanner-Watchdog",
  };
  const runsResponse = await fetchWithTimeout(`${WORKFLOW}/runs?branch=main&per_page=10`, {
    headers,
  });
  if (!runsResponse.ok) throw new Error(`Scanner workflow lookup failed (${runsResponse.status})`);
  const runs = (await runsResponse.json()) as {
    workflow_runs: Array<{ status: string; created_at: string }>;
  };
  // A normal scan has a 20-minute job timeout. Allow time for the runner to start,
  // then retry a stale queued/stuck run without canceling any active scanner.
  if (
    runs.workflow_runs.some(
      (run) => run.status !== "completed" && now - Date.parse(run.created_at) < ACTIVE_RUN_AGE_MS,
    )
  )
    return;

  const dispatch = await fetchWithTimeout(`${WORKFLOW}/dispatches`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main" }),
  });
  if (!dispatch.ok) throw new Error(`Scanner workflow dispatch failed (${dispatch.status})`);
  console.log("[vastu scanner] maintenance workflow dispatched");
}
