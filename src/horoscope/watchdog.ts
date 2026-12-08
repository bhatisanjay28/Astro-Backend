/**
 * At 06:20 IST, check current published windows and the publisher's run log.
 * Record missing readings or overdue/failed runs in horoscope_alerts and
 * send an email when the optional Cloudflare Email Routing binding is set.
 * A caller can also supply a repair function when running outside the
 * scheduled Worker.
 */

import { pingFrontendDeployHook } from "../lib/deploy-hook";
import { rest, type SupabaseCreds } from "../lib/supabase";
import type { GenerateResult } from "./generate";
import { istDateKey, periodDateKey } from "./ist";

const PERIODS = ["daily", "weekly", "monthly", "yearly"] as const;
type Period = (typeof PERIODS)[number];

export const ROW_FLOOR = 24; // 12 signs × 2 langs per window
export const STALE_RUN_HOURS = 30; // a healthy cycle is ≤ 24h (daily cron)

export interface RunSummary {
  ranAt: string;
  status: string;
  published: number;
}

export interface ContentCounts {
  daily: number;
  weekly: number;
  monthly: number;
  yearly: number;
}

export interface ExpectedKeys {
  daily: string;
  weekly: string;
  monthly: string;
  yearly: string;
}

export interface ContentState {
  /** periods below the 24-row floor for their current IST window */
  missing: Period[];
  failedRun: boolean;
  staleRun: boolean;
  needsRepair: boolean;
  reasons: string[];
}

/** Pure: judge content freshness from counts + last run at an instant. */
export function evaluateContentState(
  expected: ExpectedKeys,
  counts: ContentCounts,
  lastRun: RunSummary | null,
  now: Date,
): ContentState {
  const reasons: string[] = [];
  const missing = PERIODS.filter((p) => (counts[p] ?? 0) < ROW_FLOOR);
  if (missing.length > 0) {
    reasons.push(
      `content below ${ROW_FLOOR}-row floor: ${missing
        .map((p) => `${p}(${counts[p] ?? 0}/${ROW_FLOOR} for ${expected[p]})`)
        .join(", ")}`,
    );
  }
  const failedRun = lastRun?.status === "failed";
  if (failedRun) reasons.push(`last generation run failed at ${lastRun.ranAt}`);
  const ageH = lastRun ? (now.getTime() - Date.parse(lastRun.ranAt)) / 3_600_000 : Infinity;
  const staleRun = !lastRun || ageH > STALE_RUN_HOURS;
  if (staleRun) {
    reasons.push(
      lastRun
        ? `last run ${lastRun.ranAt} is ${ageH.toFixed(1)}h old (> ${STALE_RUN_HOURS}h)`
        : "no generation run recorded",
    );
  }
  return {
    missing,
    failedRun,
    staleRun,
    needsRepair: missing.length > 0 || failedRun || staleRun,
    reasons,
  };
}

/** Current IST window keys per period, resolved at one instant. */
export function expectedKeys(now: Date): ExpectedKeys {
  return {
    daily: istDateKey(now),
    weekly: periodDateKey("weekly", now),
    monthly: periodDateKey("monthly", now),
    yearly: periodDateKey("yearly", now),
  };
}

export interface WatchdogEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  FRONTEND_DEPLOY_HOOK_URL?: string;
  /** optional alert email — needs the SEND_EMAIL binding + this secret set */
  ALERT_EMAIL_TO?: string;
  SEND_EMAIL?: { send: (message: Record<string, string>) => Promise<void> };
}

export interface WatchdogOutcome {
  preNeedsRepair: boolean;
  /** repair generation ran and the post-state is clean */
  healed: boolean;
  /** post-state still broken → horoscope_alerts rows written */
  alerted: boolean;
  pre: ContentState | null;
  post: ContentState | null;
}

interface AlertRow {
  kind: "content_missing" | "run_failed";
  detail: Record<string, unknown>;
}

async function fetchCounts(creds: SupabaseCreds, expected: ExpectedKeys): Promise<ContentCounts> {
  // single query — the four expected keys are distinct strings, so an or=()
  // on date_key plus a client-side (period, date_key) pair-match is enough
  const keys = [expected.daily, expected.weekly, expected.monthly, expected.yearly]
    .map((k) => `date_key.eq.${k}`)
    .join(",");
  const res = await rest(
    creds,
    `horoscopes?status=eq.published&select=period,date_key&or=(${keys})&limit=200`,
  );
  const counts: ContentCounts = { daily: 0, weekly: 0, monthly: 0, yearly: 0 };
  if (!res.ok) throw new Error(`counts lookup failed: ${res.status}`);
  for (const row of (await res.json()) as Array<{ period: string; date_key: string }>) {
    const p = row.period as Period;
    if (PERIODS.includes(p) && expected[p] === row.date_key) counts[p] += 1;
  }
  return counts;
}

async function fetchLastRun(creds: SupabaseCreds): Promise<RunSummary | null> {
  const res = await rest(
    creds,
    "horoscope_run_log?select=ran_at,status,published&order=ran_at.desc&limit=1",
  );
  if (!res.ok) throw new Error(`run-log lookup failed: ${res.status}`);
  const [row] = (await res.json()) as Array<{
    ran_at: string;
    status: string;
    published: number;
  }>;
  return row ? { ranAt: row.ran_at, status: row.status, published: row.published } : null;
}

async function evaluateLive(
  creds: SupabaseCreds,
  expected: ExpectedKeys,
  now: Date,
): Promise<{ state: ContentState; counts: ContentCounts; lastRun: RunSummary | null }> {
  const [counts, lastRun] = [await fetchCounts(creds, expected), await fetchLastRun(creds)];
  return { state: evaluateContentState(expected, counts, lastRun, now), counts, lastRun };
}

function buildAlerts(
  state: ContentState,
  expected: ExpectedKeys,
  counts: ContentCounts,
  lastRun: RunSummary | null,
): AlertRow[] {
  const alerts: AlertRow[] = [];
  if (state.missing.length > 0) {
    alerts.push({
      kind: "content_missing",
      detail: { missing: state.missing, expected, counts, reasons: state.reasons },
    });
  }
  if (state.failedRun || state.staleRun) {
    alerts.push({ kind: "run_failed", detail: { lastRun, reasons: state.reasons } });
  }
  return alerts;
}

const ALERT_RETENTION_DAYS = 30;

async function writeAlerts(creds: SupabaseCreds, alerts: AlertRow[]): Promise<void> {
  if (alerts.length === 0) return;
  const res = await rest(creds, "horoscope_alerts", {
    method: "POST",
    body: JSON.stringify(alerts.map((a) => ({ kind: a.kind, detail: a.detail }))),
  });
  if (!res.ok) console.error(`[watchdog] alert insert failed: ${res.status}`);
}

/** AUD-028: stamp resolved_at on open alerts whose failure condition has cleared. */
async function resolveClearedAlerts(
  creds: SupabaseCreds,
  kinds: Array<AlertRow["kind"]>,
  now: Date,
): Promise<void> {
  if (kinds.length === 0) return;
  try {
    const res = await rest(
      creds,
      `horoscope_alerts?resolved_at=is.null&kind=in.(${kinds.join(",")})`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ resolved_at: now.toISOString() }),
      },
    );
    if (!res.ok) console.error(`[watchdog] alert resolve failed: ${res.status}`);
  } catch (err) {
    console.error("[watchdog] alert resolve error:", err);
  }
}

/** AUD-028: prune resolved alert rows older than 30 days to keep table size bounded. */
async function pruneResolvedAlerts(creds: SupabaseCreds, now: Date): Promise<void> {
  try {
    const cutoff = new Date(now.getTime() - ALERT_RETENTION_DAYS * 86_400_000).toISOString();
    const res = await rest(
      creds,
      `horoscope_alerts?resolved_at=not.is.null&resolved_at=lt.${encodeURIComponent(cutoff)}`,
      { method: "DELETE" },
    );
    if (!res.ok) console.error(`[watchdog] alert prune failed: ${res.status}`);
  } catch (err) {
    console.error("[watchdog] alert prune error:", err);
  }
}

/** Optional email — no SEND_EMAIL binding / ALERT_EMAIL_TO → silently skipped. */
async function sendAlertEmail(
  env: WatchdogEnv,
  alerts: AlertRow[],
  state: ContentState,
): Promise<void> {
  if (!env.SEND_EMAIL || !env.ALERT_EMAIL_TO || alerts.length === 0) return;
  const subject = `[Vyotish] horoscope watchdog: ${alerts.map((a) => a.kind).join(" + ")}`;
  const text = [
    "The horoscope watchdog detected missing readings or a failed or overdue generation run.",
    "",
    ...state.reasons.map((r) => `- ${r}`),
    "",
    "Open the admin panel or GET /health for the currently published content dates.",
  ].join("\n");
  await env.SEND_EMAIL.send({ from: "alerts@vyotish.com", to: env.ALERT_EMAIL_TO, subject, text });
  console.log(`[watchdog] alert email sent to ${env.ALERT_EMAIL_TO}`);
}

/**
 * The watchdog entry — run on its own cron schedule (06:20 IST), also safe to
 * invoke manually. Never throws (cron context); outcomes land in the console
 * and horoscope_alerts.
 */
export async function runHoroscopeWatchdog(
  env: WatchdogEnv,
  generate?: (env: WatchdogEnv) => Promise<GenerateResult>,
): Promise<WatchdogOutcome> {
  const outcome: WatchdogOutcome = {
    preNeedsRepair: false,
    healed: false,
    alerted: false,
    pre: null,
    post: null,
  };
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error("[watchdog] skipped: no backend credentials");
    return outcome;
  }
  const creds: SupabaseCreds = { url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY };
  try {
    const now = new Date();
    const expected = expectedKeys(now);
    const pre = await evaluateLive(creds, expected, now);
    outcome.pre = pre.state;
    outcome.preNeedsRepair = pre.state.needsRepair;
    if (!pre.state.needsRepair) {
      await resolveClearedAlerts(creds, ["content_missing", "run_failed"], now);
      await pruneResolvedAlerts(creds, now);
      return outcome;
    }

    console.warn(`[watchdog] unhealthy: ${pre.state.reasons.join("; ")}`);
    if (generate) {
      const result = await generate(env);
      if (result.published > 0 && env.FRONTEND_DEPLOY_HOOK_URL) {
        await pingFrontendDeployHook(env.FRONTEND_DEPLOY_HOOK_URL, {
          source: "cron",
          published: result.published,
        });
      }
    }

    const postNow = new Date();
    const post = generate ? await evaluateLive(creds, expected, postNow) : pre;
    outcome.post = post.state;
    if (!post.state.needsRepair) {
      outcome.healed = true;
      await resolveClearedAlerts(creds, ["content_missing", "run_failed"], postNow);
      await pruneResolvedAlerts(creds, postNow);
      console.log("[watchdog] horoscope content and generation are healthy after repair");
      return outcome;
    }

    const clearedKinds: Array<AlertRow["kind"]> = [];
    if (post.state.missing.length === 0) clearedKinds.push("content_missing");
    if (!post.state.failedRun && !post.state.staleRun) clearedKinds.push("run_failed");
    await resolveClearedAlerts(creds, clearedKinds, postNow);

    const alerts = buildAlerts(post.state, expected, post.counts, post.lastRun);
    await writeAlerts(creds, alerts);
    await sendAlertEmail(env, alerts, post.state).catch((err) =>
      console.error("[watchdog] alert email failed:", err),
    );
    await pruneResolvedAlerts(creds, postNow);
    outcome.alerted = alerts.length > 0;
    return outcome;
  } catch (err) {
    console.error("[watchdog] failed:", err);
    return outcome;
  }
}
