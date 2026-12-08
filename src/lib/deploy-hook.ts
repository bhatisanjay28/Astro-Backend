/**
 * Shared CF Pages deploy-hook ping (build trigger for the static frontend,
 * which re-bakes build-time SSR on rebuild). The horoscope cron pings after
 * a publishing run; the admin nav route pings after a nav config save so
 * the build-time merge (frontend scripts/ sync) picks up the new DB keys;
 * Phase 5 — the content-blocks route pings after a `legal.*` write so the
 * static Trust & Legal pages re-bake with the DB override. Blog redesign —
 * the blog admin routes ping after any post/category write so the static
 * listing/category/article pages re-bake with fresh DB content.
 *
 * Contract: fire-and-forget — a hook failure is logged, never thrown (the
 * next push-triggered deploy catches up).
 */
import { fetchWithTimeout } from "./supabase";

export async function pingFrontendDeployHook(
  url: string | undefined,
  reason: {
    source: "cron" | "nav_save" | "legal_save" | "blog_save" | "taxonomy_save" | "learn_save";
    published?: number;
  },
): Promise<void> {
  if (!url) return; // hook not configured on this deployment — nothing to ping
  try {
    const body =
      reason.source === "cron"
        ? { horoscope: { published: reason.published ?? 0 } }
        : reason.source === "legal_save"
          ? { legal_save: true }
          : reason.source === "blog_save"
            ? { blog_save: true }
            : reason.source === "taxonomy_save"
              ? { taxonomy_save: true }
              : reason.source === "learn_save"
                ? { learn_save: true }
                : { nav_save: true };
    const res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      5_000,
    );
    console.log(`[deploy-hook] pinged (${reason.source}): ${res.status}`);
  } catch (err) {
    console.error(`[deploy-hook] ping failed (${reason.source}):`, err);
  }
}
