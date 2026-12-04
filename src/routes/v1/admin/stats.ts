/**
 * Admin Phase 2 — dashboard stats (03-winston-architecture §9). Counts only,
 * no PII — every role has stats.read (02 §C) so viewer-safe by construction.
 *
 * This endpoint is the dashboard's source of truth: Mary's audit (01) found
 * the old cards counting the wrong sets (all posts instead of published vs
 * drafts; ALL astrologers instead of active ones). Card labels must match
 * what these numbers actually count. A failed count is a 500, never a
 * silent zero (honest states).
 */
import { Hono } from "hono";
import type { AppEnvWithAdmin } from "../../../env";
import { requireCapability } from "../../../lib/admin-auth";
import { restList, type SupabaseCreds, supabaseCreds } from "../../../lib/supabase";

type Env = AppEnvWithAdmin;

export const adminStatsRoute = new Hono<Env>();

interface StatsShape {
  posts: { published: number; draft: number; trashed: number };
  learn: { published: number; draft: number; trashed: number };
  astrologers: { active: number; inactive: number; unconsented: number };
  pujas: { active: number };
  /** S29 revamp: the 5-status workflow; counts now span all THREE request
   * kinds (messages included). in_progress is additive — older dashboards
   * that ignore it keep working. */
  inbox: {
    new: number;
    in_progress: number;
    older_24h: number;
    scheduled_today: number;
    closed_7d: number;
  };
  subscribers: { confirmed: number; unsubscribed: number; active: number };
  media: { count: number };
}

async function gather(
  creds: SupabaseCreds,
  dayWindow: string,
  dayAgo: string,
  weekAgo: string,
): Promise<StatsShape> {
  const one = async (query: string): Promise<number> => {
    const listing = await restList(creds, query);
    if (!listing.ok) throw new Error(`stats: count failed for ${query.split("?")[0]}`);
    return listing.total;
  };

  const [
    postsPublished,
    postsDraft,
    postsTrashed,
    learnPublished,
    learnDraft,
    learnTrashed,
    astroActive,
    astroInactive,
    astroUnconsented,
    pujasActive,
    inboxNewC,
    inboxNewP,
    inboxNewM,
    inboxProgressC,
    inboxProgressP,
    inboxProgressM,
    inboxOlderC,
    inboxOlderP,
    inboxOlderM,
    inboxTodayC,
    inboxTodayP,
    inboxClosed7dC,
    inboxClosed7dP,
    inboxClosed7dM,
    subsConfirmed,
    subsUnsub,
    subsActive,
    mediaCount,
  ] = await Promise.all([
    one("blog_posts?select=id&status=eq.published&deleted_at=is.null"),
    one("blog_posts?select=id&status=eq.draft&deleted_at=is.null"),
    one("blog_posts?select=id&deleted_at=not.is.null"),
    one("learn_articles?select=id&status=eq.published&deleted_at=is.null"),
    one("learn_articles?select=id&status=eq.draft&deleted_at=is.null"),
    one("learn_articles?select=id&deleted_at=not.is.null"),
    // phase 4 [R5]: soft-deleted catalog rows leave every count
    one("astrologers?select=id&is_active=eq.true&deleted_at=is.null"),
    one("astrologers?select=id&is_active=eq.false&deleted_at=is.null"),
    // closeout C1 (phase-2 review #9): active but consent-NULL = unlisted
    // from the public directory — the dashboard must say so (0018 column)
    one(
      "astrologers?select=id&listing_consent_confirmed_at=is.null&is_active=eq.true&deleted_at=is.null",
    ),
    one("pujas?select=id&is_active=eq.true&deleted_at=is.null"),
    // inbox.new = unarchived, non-test, status=new across all THREE kinds
    one("consultation_requests?select=id&status=eq.new&is_test=eq.false&archived_at=is.null"),
    one("puja_requests?select=id&status=eq.new&is_test=eq.false&archived_at=is.null"),
    one("contact_messages?select=id&status=eq.new&is_test=eq.false&archived_at=is.null"),
    // in_progress = actively worked (in_progress + waiting_on_client)
    one(
      "consultation_requests?select=id&status=in.(in_progress,waiting_on_client)&is_test=eq.false&archived_at=is.null",
    ),
    one(
      "puja_requests?select=id&status=in.(in_progress,waiting_on_client)&is_test=eq.false&archived_at=is.null",
    ),
    one(
      "contact_messages?select=id&status=in.(in_progress,waiting_on_client)&is_test=eq.false&archived_at=is.null",
    ),
    // older than 24h and STILL status=new — awaiting first action; the
    // site's 24–48h response promise (owner-confirmed wording)
    one(
      `consultation_requests?select=id&status=eq.new&is_test=eq.false&archived_at=is.null&created_at=lt.${dayAgo}`,
    ),
    one(
      `puja_requests?select=id&status=eq.new&is_test=eq.false&archived_at=is.null&created_at=lt.${dayAgo}`,
    ),
    one(
      `contact_messages?select=id&status=eq.new&is_test=eq.false&archived_at=is.null&created_at=lt.${dayAgo}`,
    ),
    // scheduled today: scheduled_for falls within today (the S29 workflow
    // schedules via scheduled_for regardless of status; messages carry no
    // scheduling column, so the two booking kinds only)
    one(`consultation_requests?select=id&or=(${dayWindow})&is_test=eq.false&archived_at=is.null`),
    one(`puja_requests?select=id&or=(${dayWindow})&is_test=eq.false&archived_at=is.null`),
    // closed in the last 7 days, per the closed_at stamp (0015)
    one(`consultation_requests?select=id&status=eq.closed&closed_at=gte.${weekAgo}`),
    one(`puja_requests?select=id&status=eq.closed&closed_at=gte.${weekAgo}`),
    one(`contact_messages?select=id&status=eq.closed&closed_at=gte.${weekAgo}`),
    one("newsletter_subscribers?select=email&confirmed_at=not.is.null&unsubscribed_at=is.null"),
    one("newsletter_subscribers?select=email&unsubscribed_at=not.is.null"),
    // active = still reachable (not unsubscribed), confirmed or not
    one("newsletter_subscribers?select=email&unsubscribed_at=is.null"),
    one("media?select=id"),
  ]);

  return {
    posts: { published: postsPublished, draft: postsDraft, trashed: postsTrashed },
    learn: { published: learnPublished, draft: learnDraft, trashed: learnTrashed },
    astrologers: { active: astroActive, inactive: astroInactive, unconsented: astroUnconsented },
    pujas: { active: pujasActive },
    inbox: {
      new: inboxNewC + inboxNewP + inboxNewM,
      in_progress: inboxProgressC + inboxProgressP + inboxProgressM,
      older_24h: inboxOlderC + inboxOlderP + inboxOlderM,
      scheduled_today: inboxTodayC + inboxTodayP,
      closed_7d: inboxClosed7dC + inboxClosed7dP + inboxClosed7dM,
    },
    subscribers: { confirmed: subsConfirmed, unsubscribed: subsUnsub, active: subsActive },
    media: { count: mediaCount },
  };
}

adminStatsRoute.get("/admin/stats", requireCapability("stats.read"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) {
    return c.json(
      { error: { code: "service_unavailable", message: "Stats require backend credentials." } },
      503,
    );
  }

  const now = new Date();
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const t0 = new Date(now);
  t0.setHours(0, 0, 0, 0);
  const t1 = new Date(now);
  t1.setHours(23, 59, 59, 999);
  const dayWindow = `and(scheduled_for.gte.${t0.toISOString()},scheduled_for.lte.${t1.toISOString()})`;

  let data: StatsShape;
  try {
    data = await gather(creds, dayWindow, dayAgo, weekAgo);
  } catch {
    return c.json({ error: { code: "internal_error", message: "Could not compute stats." } }, 500);
  }
  return c.json({ data });
});
