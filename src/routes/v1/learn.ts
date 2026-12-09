/**
 * Story S27 — Public Learn reads over the admin-managed `learn_articles` table.
 * Only published, non-deleted articles are visible here. Markdown sanitisation
 * happens both on save (lib/learn.ts) and at render time in the frontend (D13).
 *
 * `has_body` indicates whether `content_md` has non-whitespace text: published
 * Hindi highlight placeholders have `has_body: false` so the frontend renders
 * an honest coming-soon notice, emits `noindex`, and excludes them from
 * `sitemap.xml` until body content is written in Admin.
 */
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { readingMinutes } from "../../lib/learn";
import { rest, restList, supabaseCreds } from "../../lib/supabase";

export const learnRoute = new Hono<AppEnv>();

// AUD-035: the list view reads the DB-generated `has_body` column instead of
// shipping full `content_md` for 100 rows (cards need the boolean, not bodies).
const LIST_COLUMNS =
  "id,slug,lang,translation_group_id,title,description,has_body,sort_order," +
  "reading_minutes,created_at,updated_at";

const DETAIL_COLUMNS =
  "id,slug,lang,translation_group_id,title,description,content_md,has_body,sort_order," +
  "reading_minutes,seo_title,seo_description,canonical_url,og_image_url,created_at,updated_at";

function credsMissing(c: any) {
  return c.json(
    {
      error: {
        code: "service_unavailable",
        message:
          "Learn content requires backend database credentials, which are not configured on this deployment yet.",
      },
    },
    503,
  );
}

learnRoute.get("/learn/articles", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);

  const q = c.req.query();
  const params = new URLSearchParams({
    select: LIST_COLUMNS,
    status: "eq.published",
    deleted_at: "is.null",
    order: "sort_order.asc,created_at.asc,id.asc",
    limit: "100",
  });
  if (q.lang === "en" || q.lang === "hi") {
    params.set("lang", `eq.${q.lang}`);
  }

  const listing = await restList(creds, `learn_articles?${params.toString()}`);
  if (!listing.ok) {
    return c.json({ error: { code: "internal_error", message: "Learn listing failed" } }, 500);
  }

  // has_body comes from the DB (generated column); content_md is never fetched
  // for the list. The stored reading_minutes is authoritative (the admin save
  // path writes it on every body change), so no client-side fallback is needed.
  const articles = listing.rows.map((row) => {
    const card = row as Record<string, unknown>;
    const hasBody = card.has_body === true;
    const storedMin = typeof card.reading_minutes === "number" ? card.reading_minutes : null;
    return {
      ...card,
      reading_minutes: hasBody ? storedMin : null,
    };
  });

  return c.json({
    data: { articles },
    meta: { total: listing.total },
  });
});

learnRoute.get("/learn/articles/:slug", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);

  const slug = c.req.param("slug");
  const langParam = c.req.query("lang");
  const lang = langParam === "hi" ? "hi" : "en";

  const res = await rest(
    creds,
    `learn_articles?slug=eq.${encodeURIComponent(slug)}&lang=eq.${lang}&status=eq.published&deleted_at=is.null&select=${DETAIL_COLUMNS}&limit=1`,
  );
  if (!res.ok) {
    return c.json({ error: { code: "internal_error", message: "Learn lookup failed" } }, 500);
  }
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  const row = rows[0];
  if (!row) {
    return c.json({ error: { code: "not_found", message: "Learn article not found" } }, 404);
  }

  const hasBody = row.has_body === true;
  const storedMin = typeof row.reading_minutes === "number" ? row.reading_minutes : null;
  const article = {
    ...row,
    has_body: hasBody,
    reading_minutes: hasBody ? (storedMin ?? readingMinutes(String(row.content_md ?? ""))) : null,
  };

  const groupId = typeof row.translation_group_id === "string" ? row.translation_group_id : null;
  const [transRes, relRes] = await Promise.all([
    groupId
      ? rest(
          creds,
          `learn_articles?translation_group_id=eq.${encodeURIComponent(groupId)}&lang=neq.${lang}&status=eq.published&deleted_at=is.null&select=slug,lang,has_body&limit=1`,
        )
      : Promise.resolve(null),
    rest(
      creds,
      `learn_articles?lang=eq.${lang}&status=eq.published&deleted_at=is.null&slug=neq.${encodeURIComponent(slug)}&select=slug,title,description,has_body,sort_order&order=sort_order.asc,created_at.asc,id.asc&limit=3`,
    ),
  ]);

  let translations: Array<{ slug: string; lang: string; has_body: boolean }> = [];
  if (transRes?.ok) {
    const trows = (await transRes.json()) as Array<{
      slug: string;
      lang: string;
      has_body: boolean | null;
    }>;
    translations = trows.map((t) => ({
      slug: t.slug,
      lang: t.lang,
      has_body: t.has_body === true,
    }));
  }

  let related: Array<{
    slug: string;
    title: string;
    description: string;
    sort_order: number;
    has_body: boolean;
  }> = [];
  if (relRes.ok) {
    const rrows = (await relRes.json()) as Array<{
      slug: string;
      title: string;
      description: string;
      has_body: boolean | null;
      sort_order: number;
    }>;
    related = rrows.map((r) => ({
      slug: r.slug,
      title: r.title,
      description: r.description,
      sort_order: r.sort_order,
      has_body: r.has_body === true,
    }));
  }

  return c.json({
    data: {
      ...article,
      translations,
      related,
    },
  });
});
