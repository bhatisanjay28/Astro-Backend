import type { Bindings } from "../env";
import { fetchWithTimeout } from "../lib/supabase";
import { requiredYears } from "./ensure";
import { eq, type Row, type TransitEditionRow, TransitStore } from "./repository";

const workflow =
  "https://api.github.com/repos/bhatisanjay28/Astro-Backend/actions/workflows/gochar-ensure.yml";
const hour = 3_600_000;
async function ensureEditionAssets(
  env: Bindings,
  store: TransitStore,
  editions: TransitEditionRow[],
  now: Date,
) {
  if (!env.FRONTEND_DEPLOY_HOOK_URL || !editions.length) return;
  try {
    const response = await fetchWithTimeout(
      "https://vyotish.com/downloads/gochar/manifest.json",
      { headers: { "Cache-Control": "no-cache" } },
      5_000,
    );
    if (!response.ok) return; // The first asset-enabled Pages release establishes the manifest.
    const marker = (await response.json()) as {
      version?: number;
      complete?: boolean;
      editions?: Array<{ year: number; revision: string }>;
    };
    if (marker.version !== 1 || !Array.isArray(marker.editions)) return;
    if (
      marker.complete &&
      editions.every((edition) =>
        marker.editions!.some(
          (item) => item.year === edition.year && item.revision === edition.published_revision,
        ),
      )
    )
      return;
    const recent = await store.select<Row>(
      "audit_log?action=eq.transit.assets.request&select=created_at&order=created_at.desc&limit=1",
    );
    if (recent[0] && now.getTime() - Date.parse(String(recent[0].created_at)) < 6 * hour) return;
    const result = await fetchWithTimeout(
      env.FRONTEND_DEPLOY_HOOK_URL,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gochar_assets: true }),
      },
      5_000,
    );
    if (!result.ok) throw new Error("asset_build_dispatch_" + result.status);
    await store.insert("audit_log", [
      {
        actor: null,
        action: "transit.assets.request",
        entity: "transit_editions",
        details: { years: editions.map((edition) => edition.year) },
      },
    ]);
    console.info("[gochar] edition asset rebuild requested");
  } catch (error) {
    console.warn(
      "[gochar] asset freshness check failed",
      error instanceof Error ? error.name : "failed",
    );
  }
}
export async function dispatchGochar(
  env: Bindings,
  requestKey?: string,
  year?: number,
  publish = false,
) {
  // Both workflows live in the same backend repository. Reuse its existing
  // restricted Actions dispatch credential when a dedicated Gochar key is absent.
  const token = env.GOCHAR_WORKFLOW_GITHUB_TOKEN ?? env.VASTU_SCANNER_GITHUB_TOKEN;
  if (!token) throw new Error("gochar_dispatch_credential_missing");
  const headers = {
    Authorization: "Bearer " + token,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Vyotish-Gochar-Watchdog",
  };
  const res = await fetchWithTimeout(workflow + "/dispatches", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      ref: "main",
      inputs: {
        request_key: requestKey ?? "",
        year: year ? String(year) : "",
        publish: publish ? "true" : "false",
      },
    }),
  });
  if (!res.ok) throw new Error("gochar_dispatch_failed_" + res.status);
}
export async function runGocharWatchdog(env: Bindings, now = new Date()) {
  if (env.ENV !== "production" || env.GOCHAR_AUTOMATION_ENABLED !== "true") return;
  const store = new TransitStore(env);
  const required = requiredYears(now);
  const eligible = await store.eligible();
  // A pointer change can succeed even if its final audit write is interrupted.
  try {
    const audit = await store.select<Row>(
      "audit_log?entity=eq.transit_editions&action=in.(transit.publish.intent,transit.publish,transit.restore.intent,transit.restore)&select=action,details,created_at&order=created_at.desc&limit=30",
    );
    for (const intent of audit.filter((entry) => String(entry.action).endsWith(".intent"))) {
      const details = intent.details as Row | undefined;
      if (
        !details ||
        !eligible.some(
          (edition) =>
            edition.year === details.year && edition.published_revision === details.revision,
        )
      )
        continue;
      const action = String(intent.action).replace(/\.intent$/, "");
      if (
        audit.some(
          (entry) =>
            entry.action === action &&
            (entry.details as Row | undefined)?.revision === details.revision &&
            (entry.details as Row | undefined)?.year === details.year &&
            Date.parse(String(entry.created_at)) >= Date.parse(String(intent.created_at)),
        )
      )
        continue;
      await store.insert("audit_log", [
        {
          actor: null,
          action,
          entity: "transit_editions",
          details: { year: details.year, revision: details.revision, reconciled: true },
        },
      ]);
      audit.push({ action, details, created_at: now.toISOString() });
    }
  } catch (error) {
    console.error(
      "[gochar] audit reconciliation failed",
      error instanceof Error ? error.message : "failed",
    );
  }
  const missing = required.filter((y) => !eligible.some((e) => e.year === y));
  const runs = await store.select<Row>("transit_generation_runs?order=started_at.desc&limit=25");
  for (const run of runs.filter(
    (r) =>
      r.status === "running" &&
      now.getTime() - Date.parse(String(r.heartbeat_at ?? r.started_at)) > 30 * 60_000,
  )) {
    await store.patch(
      "transit_generation_runs?id=" +
        eq(String(run.id)) +
        "&status=eq.running&heartbeat_at=" +
        (run.heartbeat_at ? eq(String(run.heartbeat_at)) : "is.null"),
      {
        status: "failed",
        finished_at: now.toISOString(),
        error_code: "run_abandoned",
        message: "Generation heartbeat expired",
      },
    );
    run.status = "failed";
  }
  const latestOk = runs.find((r) => r.status === "ok");
  const stale = !latestOk || now.getTime() - Date.parse(String(latestOk.finished_at)) > 30 * hour;
  const failed = runs[0]?.status === "blocked" || runs[0]?.status === "failed";
  const active = runs.some(
    (r) =>
      r.status === "running" &&
      now.getTime() - Date.parse(String(r.heartbeat_at ?? r.started_at)) < 30 * 60_000,
  );
  const open = await store.select<Row>(
    "transit_alerts?kind=eq.gochar_health&resolved_at=is.null&limit=1",
  );
  if (!missing.length && !stale && !failed) {
    if (open[0])
      await store.patch("transit_alerts?id=" + eq(String(open[0].id)), {
        resolved_at: now.toISOString(),
        resolved_by: "gochar-watchdog",
      });
    console.info(`[gochar] watchdog healthy; required editions=${required.join(",")}`);
    await ensureEditionAssets(env, store, eligible, now);
    return;
  }
  if (!open.length) {
    try {
      await store.insert("transit_alerts", [
        {
          kind: "gochar_health",
          severity: "critical",
          message: "Gochar generation or edition coverage requires attention",
          detail: { missing, stale, failed },
        },
      ]);
    } catch (error) {
      console.warn("[gochar] alert creation:", error instanceof Error ? error.message : "failed");
    }
  }
  const alert = (
    await store.select<Row>("transit_alerts?kind=eq.gochar_health&resolved_at=is.null&limit=1")
  )[0];
  if (!alert) return;
  const path = "transit_alerts?id=" + eq(String(alert.id));
  const claim = alert.email_claimed_at ? Date.parse(String(alert.email_claimed_at)) : 0;
  if (
    !alert.emailed_at &&
    (!claim || now.getTime() - claim > hour) &&
    env.SEND_EMAIL &&
    env.ALERT_EMAIL_TO
  ) {
    const claimed = await store.patch<Row>(
      path +
        "&emailed_at=is.null&email_claimed_at=" +
        (alert.email_claimed_at ? eq(String(alert.email_claimed_at)) : "is.null"),
      { email_claimed_at: now.toISOString() },
    );
    if (claimed.length === 1) {
      try {
        await env.SEND_EMAIL.send({
          from: "alerts@vyotish.com",
          to: env.ALERT_EMAIL_TO,
          subject: "[Vyotish] Gochar generation health",
          text:
            "Missing edition years: " +
            missing.join(", ") +
            "\nStale run: " +
            stale +
            "\nFailed run: " +
            failed,
        });
        await store.patch(path, { emailed_at: now.toISOString() });
      } catch (error) {
        console.error("[gochar] email failed", error instanceof Error ? error.message : "failed");
      }
    }
  }
  const last = alert.last_dispatch_at ? Date.parse(String(alert.last_dispatch_at)) : 0;
  const count = now.getTime() - last > 24 * hour ? 0 : Number(alert.dispatch_count ?? 0);
  if (!active && count < 3 && (!last || now.getTime() - last >= 2 * hour)) {
    const claimed = await store.patch<Row>(
      path +
        "&last_dispatch_at=" +
        (alert.last_dispatch_at ? eq(String(alert.last_dispatch_at)) : "is.null"),
      { last_dispatch_at: now.toISOString(), dispatch_count: count + 1 },
    );
    if (claimed.length === 1) {
      try {
        await dispatchGochar(env);
        console.log("[gochar] recovery workflow dispatched");
      } catch (error) {
        console.error(
          "[gochar] dispatch failed",
          error instanceof Error ? error.message : "failed",
        );
      }
    }
  }
}
