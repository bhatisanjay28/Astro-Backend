/**
 * Story S27 — Admin Learn CMS CRUD. Sits behind requireAdmin + posts.read /
 * posts.write / posts.purge capabilities (same editorial roles as Blog).
 *
 * Mirrors admin/posts.ts:
 * - Soft delete (`deleted_at`) + Trash view (`?deleted=true`) + Restore → draft
 * - Permanent purge (`?purge=true`) restricted to `posts.purge` (super_admin)
 *   from Trash only, with full pre-image audit log before hard delete
 * - Per-language slug uniqueness so EN and HI twins can share identical slugs
 *   under `/astrology/learn/<slug>/` and `/hi/astrology/learn/<slug>/`
 * - `POST /admin/learn/:id/create-translation` creates the paired twin sharing
 *   `translation_group_id` and preferring the exact same slug
 */
import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import type { AppEnvWithAdmin } from "../../../env";
import { writeAudit } from "../../../lib/audit";
import { pingFrontendDeployHook } from "../../../lib/deploy-hook";
import {
  canTransition,
  hasLearnBody,
  type PostStatus,
  readingMinutes,
  slugify,
  slugifyUnicode,
  validateLearnInput,
  validateLearnPublishable,
} from "../../../lib/learn";
import { roleCan } from "../../../lib/rbac";
import { rest, restList, type SupabaseCreds, supabaseCreds } from "../../../lib/supabase";

export const adminLearnRoute = new Hono<AppEnvWithAdmin>();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COLUMNS =
  "id,slug,lang,translation_group_id,title,description,content_md,sort_order,status," +
  "seo_title,seo_description,canonical_url,og_image_url,reading_minutes,author_id," +
  "deleted_at,created_at,updated_at";

type SiblingSummary = {
  id: string;
  slug: string;
  lang: string;
  status: string;
  has_body: boolean;
};

function badRequest(c: any, errors: unknown) {
  return c.json(
    {
      error: {
        code: "validation_error",
        message: "Invalid learn article payload",
        details: errors,
      },
    },
    400,
  );
}

function notFound(c: any) {
  return c.json({ error: { code: "not_found", message: "Learn article not found" } }, 404);
}

function credsMissing(c: any) {
  return c.json(
    {
      error: {
        code: "service_unavailable",
        message: "Admin endpoints require backend auth credentials.",
      },
    },
    503,
  );
}

async function slugExistsInLang(
  creds: SupabaseCreds,
  slug: string,
  lang: string,
  excludeId?: string,
): Promise<boolean> {
  const excl = excludeId ? `&id=neq.${encodeURIComponent(excludeId)}` : "";
  const res = await rest(
    creds,
    `learn_articles?slug=eq.${encodeURIComponent(slug)}&lang=eq.${encodeURIComponent(lang)}&deleted_at=is.null&select=id&limit=1${excl}`,
  );
  if (!res.ok) return false;
  const rows = (await res.json()) as unknown[];
  return rows.length > 0;
}

/** Unique slug per language: preserves exact slug across EN↔HI twins; suffixes -2, -3… within same lang. */
async function uniqueSlug(
  creds: SupabaseCreds,
  desired: string,
  lang: string,
  excludeId?: string,
): Promise<string> {
  let candidate = desired;
  for (let n = 2; (await slugExistsInLang(creds, candidate, lang, excludeId)) && n <= 50; n += 1) {
    candidate = `${desired}-${n}`;
  }
  return candidate;
}

/** Batch-join live sibling summaries by translation_group_id for the list view. */
async function attachSiblings(
  creds: SupabaseCreds,
  rows: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
  const groupIds = [
    ...new Set(
      rows
        .map((r) => r.translation_group_id)
        .filter((v): v is string => typeof v === "string" && UUID_RE.test(v)),
    ),
  ];
  const byGroupLang = new Map<string, SiblingSummary>();
  if (groupIds.length > 0) {
    const res = await rest(
      creds,
      `learn_articles?translation_group_id=in.(${groupIds.join(",")})&deleted_at=is.null&select=id,slug,lang,status,content_md,translation_group_id`,
    );
    if (res.ok) {
      const peers = (await res.json()) as Array<{
        id: string;
        slug: string;
        lang: string;
        status: string;
        content_md: string | null;
        translation_group_id: string | null;
      }>;
      for (const p of peers) {
        if (!p.translation_group_id) continue;
        byGroupLang.set(`${p.translation_group_id}:${p.lang}`, {
          id: p.id,
          slug: p.slug,
          lang: p.lang,
          status: p.status,
          has_body: hasLearnBody(p.content_md),
        });
      }
    }
  }

  return rows.map((r) => {
    const groupId = typeof r.translation_group_id === "string" ? r.translation_group_id : null;
    const otherLang = r.lang === "hi" ? "en" : "hi";
    const sib = groupId ? (byGroupLang.get(`${groupId}:${otherLang}`) ?? null) : null;
    return {
      ...r,
      has_body: hasLearnBody(r.content_md),
      sibling: sib && sib.id !== r.id ? sib : null,
    };
  });
}

adminLearnRoute.get("/admin/learn", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);

  const q = c.req.query();
  const page = Math.max(1, Number(q.page ?? "1") || 1);
  const perPage = Math.min(50, Math.max(1, Number(q.per_page ?? "20") || 20));
  const SORTABLE = new Set(["sort_order", "updated_at", "title", "created_at"]);
  const sortCol = SORTABLE.has(q.sort ?? "") ? (q.sort as string) : "sort_order";
  const defaultDir = sortCol === "sort_order" || sortCol === "title" ? "asc" : "desc";
  const dir = q.order === "asc" || q.order === "desc" ? q.order : defaultDir;
  const order = `${sortCol}.${dir},lang.asc,id.asc`;

  const params = new URLSearchParams({
    select: COLUMNS,
    order,
    limit: String(perPage),
    offset: String((page - 1) * perPage),
  });

  if (q.deleted === "true") params.set("deleted_at", "not.is.null");
  else params.set("deleted_at", "is.null");

  if (q.status && ["draft", "published", "archived"].includes(q.status)) {
    params.set("status", `eq.${q.status}`);
  }
  if (q.lang === "en" || q.lang === "hi") {
    params.set("lang", `eq.${q.lang}`);
  }
  for (const term of (q.q ?? "").trim().split(/\s+/u).filter(Boolean)) {
    params.append("title", `ilike.%${term.replace(/[\\%_]/g, "\\$&")}%`);
  }

  const listing = await restList(creds, `learn_articles?${params.toString()}`);
  if (!listing.ok) {
    return c.json(
      { error: { code: "internal_error", message: "Learn article listing failed" } },
      500,
    );
  }
  const articles = await attachSiblings(creds, listing.rows);
  return c.json({
    data: { articles },
    meta: { page, per_page: perPage, total: listing.total },
  });
});

adminLearnRoute.post("/admin/learn/bulk", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);

  const body = (await c.req.json().catch(() => ({}))) as { ids?: unknown; action?: unknown };
  const action = body.action;
  if (action !== "publish" && action !== "unpublish" && action !== "trash") {
    return badRequest(c, [
      { field: "action", message: "action must be publish, unpublish or trash" },
    ]);
  }
  if (!Array.isArray(body.ids) || body.ids.length === 0) {
    return badRequest(c, [
      { field: "ids", message: "ids must be a non-empty array of article UUIDs" },
    ]);
  }
  if (body.ids.length > 50) {
    return badRequest(c, [{ field: "ids", message: "at most 50 articles per bulk request" }]);
  }
  const ids = [...new Set(body.ids.map((v) => String(v).trim()))];
  if (ids.some((id) => !UUID_RE.test(id))) {
    return badRequest(c, [{ field: "ids", message: "ids must be UUIDs" }]);
  }

  const pre = await rest(
    creds,
    `learn_articles?id=in.(${ids.join(",")})&deleted_at=is.null&select=id,status,slug,title,lang,description,content_md`,
  );
  if (!pre.ok) {
    return c.json({ error: { code: "internal_error", message: "Bulk pre-read failed" } }, 500);
  }
  const rows = (await pre.json()) as Array<{
    id: string;
    status: PostStatus;
    slug: string;
    title: string;
    lang: string;
    description: string;
    content_md: string | null;
  }>;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    return c.json(
      {
        error: {
          code: "not_found",
          message: "one or more learn articles were not found (or are already trashed)",
          missing,
        },
      },
      404,
    );
  }

  const admin = c.get("admin");
  const now = new Date().toISOString();
  const results: Array<{ id: string; ok: boolean; error?: string }> = [];

  for (const id of ids) {
    const row = byId.get(id)!;
    if (action === "trash") {
      const res = await rest(creds, `learn_articles?id=eq.${id}&deleted_at=is.null`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ deleted_at: now, updated_at: now }),
      });
      if (!res.ok) {
        results.push({ id, ok: false, error: `trash failed (${res.status})` });
        continue;
      }
      await writeAudit(creds, {
        actor: admin.userId,
        action: "learn_articles.trash",
        entity: "learn_articles",
        entity_id: id,
        details: { bulk: true, slug: row.slug, lang: row.lang },
      });
      results.push({ id, ok: true });
    } else {
      const target: PostStatus = action === "publish" ? "published" : "draft";
      if (!canTransition(row.status, target)) {
        results.push({
          id,
          ok: false,
          error: `status transition ${row.status} → ${target} is not allowed`,
        });
        continue;
      }
      const pubErr = validateLearnPublishable(row.lang, target, row.description, row.content_md);
      if (pubErr) {
        results.push({ id, ok: false, error: `${pubErr.code}: ${pubErr.message}` });
        continue;
      }
      const res = await rest(creds, `learn_articles?id=eq.${id}&deleted_at=is.null`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: target, updated_at: now }),
      });
      if (!res.ok) {
        results.push({ id, ok: false, error: `update failed (${res.status})` });
        continue;
      }
      await writeAudit(creds, {
        actor: admin.userId,
        action: "learn_articles.update",
        entity: "learn_articles",
        entity_id: id,
        details: {
          bulk: true,
          status: target,
          prev_status: row.status,
          slug: row.slug,
          lang: row.lang,
        },
      });
      results.push({ id, ok: true });
    }
  }

  await pingFrontendDeployHook(c.env.FRONTEND_DEPLOY_HOOK_URL, { source: "learn_save" });
  return c.json({ data: { results } });
});

adminLearnRoute.post("/admin/learn/:id/restore", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const id = c.req.param("id");
  const res = await rest(
    creds,
    `learn_articles?id=eq.${encodeURIComponent(id)}&deleted_at=not.is.null&select=id,status,slug,lang&limit=1`,
  );
  if (!res.ok) {
    return c.json({ error: { code: "internal_error", message: "Restore lookup failed" } }, 500);
  }
  const rows = (await res.json()) as Array<{
    id: string;
    status: PostStatus;
    slug: string;
    lang: string;
  }>;
  const row = rows[0];
  if (!row) return notFound(c);

  const safeSlug = await uniqueSlug(creds, row.slug, row.lang, id);
  const patch: Record<string, unknown> = {
    deleted_at: null,
    status: "draft",
    updated_at: new Date().toISOString(),
    ...(safeSlug !== row.slug ? { slug: safeSlug } : {}),
  };
  const upd = await rest(creds, `learn_articles?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(patch),
  });
  if (!upd.ok) {
    return c.json({ error: { code: "internal_error", message: "Restore failed" } }, 500);
  }
  const admin = c.get("admin");
  await writeAudit(creds, {
    actor: admin.userId,
    action: "learn_articles.restore",
    entity: "learn_articles",
    entity_id: id,
    details: { slug: safeSlug, lang: row.lang },
  });
  await pingFrontendDeployHook(c.env.FRONTEND_DEPLOY_HOOK_URL, { source: "learn_save" });
  return c.json({ data: { id, restored: true, status: "draft", slug: safeSlug } });
});

adminLearnRoute.post("/admin/learn", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const input = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const check = validateLearnInput(input, "create");
  if (!check.ok) return badRequest(c, check.errors);
  const f = check.fields;

  const lang = (f.lang as string) ?? "en";
  const status = (f.status as PostStatus) ?? "draft";
  const contentMd = (f.content_md as string) ?? "";
  const description = (f.description as string) ?? "";

  const pubErr = validateLearnPublishable(lang, status, description, contentMd);
  if (pubErr) {
    return c.json({ error: pubErr }, 400);
  }

  let desiredSlug =
    (f.slug as string | undefined) ??
    (lang === "hi"
      ? slugifyUnicode((f.title as string) ?? "")
      : slugify((f.title as string) ?? ""));
  if (!desiredSlug) {
    desiredSlug = `learn-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
  }
  const slug = await uniqueSlug(creds, desiredSlug, lang);

  const hasBody = hasLearnBody(contentMd);
  const row = {
    slug,
    lang,
    title: f.title,
    description,
    content_md: contentMd,
    sort_order: f.sort_order ?? 0,
    status,
    seo_title: f.seo_title ?? null,
    seo_description: f.seo_description ?? null,
    canonical_url: f.canonical_url ?? null,
    og_image_url: f.og_image_url ?? null,
    ...(f.translation_group_id !== undefined
      ? { translation_group_id: f.translation_group_id }
      : {}),
    reading_minutes: hasBody ? readingMinutes(contentMd) : null,
    author_id: c.get("admin").userId,
  };

  const res = await rest(creds, "learn_articles", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  if (!res.ok) {
    return c.json(
      { error: { code: "internal_error", message: `Learn article create failed: ${res.status}` } },
      500,
    );
  }
  const createdRows = (await res.json()) as Array<Record<string, unknown>>;
  const created = createdRows[0];
  if (!created || typeof created.id !== "string") {
    return c.json(
      { error: { code: "internal_error", message: "Learn article create returned no row" } },
      500,
    );
  }

  const admin = c.get("admin");
  await writeAudit(creds, {
    actor: admin.userId,
    action: "learn_articles.create",
    entity: "learn_articles",
    entity_id: created.id,
    details: {
      slug,
      lang,
      title: String(f.title ?? "").slice(0, 120),
      status,
      content_md: `${contentMd.length} chars`,
    },
  });
  await pingFrontendDeployHook(c.env.FRONTEND_DEPLOY_HOOK_URL, { source: "learn_save" });
  return c.json({ data: { ...created, has_body: hasBody } }, 201);
});

adminLearnRoute.get("/admin/learn/:id", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const id = c.req.param("id");
  const res = await rest(
    creds,
    `learn_articles?id=eq.${encodeURIComponent(id)}&deleted_at=is.null&select=${COLUMNS}&limit=1`,
  );
  if (!res.ok) return notFound(c);
  const rows = (await res.json()) as Record<string, unknown>[];
  const row = rows[0];
  if (!row) return notFound(c);

  let sibling: SiblingSummary | null = null;
  const groupId = typeof row.translation_group_id === "string" ? row.translation_group_id : null;
  if (groupId) {
    const sibRes = await rest(
      creds,
      `learn_articles?translation_group_id=eq.${encodeURIComponent(groupId)}&id=neq.${encodeURIComponent(id)}&deleted_at=is.null&select=id,slug,lang,status,content_md&limit=1`,
    );
    if (sibRes.ok) {
      const sib = (
        (await sibRes.json()) as Array<{
          id: string;
          slug: string;
          lang: string;
          status: string;
          content_md: string | null;
        }>
      )[0];
      if (sib) {
        sibling = {
          id: sib.id,
          slug: sib.slug,
          lang: sib.lang,
          status: sib.status,
          has_body: hasLearnBody(sib.content_md),
        };
      }
    }
  }

  return c.json({
    data: {
      ...row,
      has_body: hasLearnBody(row.content_md),
      sibling,
    },
  });
});

adminLearnRoute.put("/admin/learn/:id", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const id = c.req.param("id");

  const existingRes = await rest(
    creds,
    `learn_articles?id=eq.${encodeURIComponent(id)}&deleted_at=is.null&select=status,slug,lang,description,content_md&limit=1`,
  );
  const existing = existingRes.ok
    ? ((await existingRes.json()) as Array<{
        status: PostStatus;
        slug: string;
        lang: string;
        description: string;
        content_md: string | null;
      }>)
    : [];
  const prev = existing[0];
  if (!prev) return notFound(c);

  const input = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const check = validateLearnInput(input, "update");
  if (!check.ok) return badRequest(c, check.errors);
  const f = check.fields;

  if (f.status && f.status !== prev.status && !canTransition(prev.status, f.status as PostStatus)) {
    return c.json(
      {
        error: {
          code: "validation_error",
          message: `status transition ${prev.status} → ${f.status} is not allowed`,
        },
      },
      400,
    );
  }

  const effLang = (f.lang as string | undefined) ?? prev.lang;
  const effStatus = (f.status as PostStatus | undefined) ?? prev.status;
  const effDescription = f.description !== undefined ? (f.description as string) : prev.description;
  const effContent = f.content_md !== undefined ? (f.content_md as string) : prev.content_md;

  const pubErr = validateLearnPublishable(effLang, effStatus, effDescription, effContent);
  if (pubErr) {
    return c.json({ error: pubErr }, 400);
  }

  const patch: Record<string, unknown> = { ...f, updated_at: new Date().toISOString() };

  if (f.slug !== undefined || (f.lang !== undefined && f.lang !== prev.lang)) {
    const desiredSlug = (f.slug as string | undefined) ?? prev.slug;
    patch.slug = await uniqueSlug(creds, desiredSlug, effLang, id);
  }
  if (f.content_md !== undefined) {
    const md = f.content_md as string;
    patch.reading_minutes = hasLearnBody(md) ? readingMinutes(md) : null;
  }

  const res = await rest(creds, `learn_articles?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    return c.json(
      { error: { code: "internal_error", message: `Learn article update failed: ${res.status}` } },
      500,
    );
  }
  const updatedRows = (await res.json()) as Array<Record<string, unknown>>;
  const updated = updatedRows[0] ?? {};

  const admin = c.get("admin");
  await writeAudit(creds, {
    actor: admin.userId,
    action: "learn_articles.update",
    entity: "learn_articles",
    entity_id: id,
    details: {
      fields: Object.keys(patch).filter((k) => k !== "updated_at"),
      ...(patch.slug !== undefined ? { slug: patch.slug } : {}),
      ...(f.title !== undefined ? { title: String(f.title).slice(0, 120) } : {}),
      ...(f.status !== undefined ? { status: f.status, prev_status: prev.status } : {}),
      ...(f.content_md !== undefined ? { content_md: `${String(f.content_md).length} chars` } : {}),
    },
  });
  await pingFrontendDeployHook(c.env.FRONTEND_DEPLOY_HOOK_URL, { source: "learn_save" });
  return c.json({ data: { ...updated, has_body: hasLearnBody(effContent) } });
});

adminLearnRoute.delete("/admin/learn/:id", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const id = c.req.param("id");
  const admin = c.get("admin");

  if (c.req.query("purge") === "true") {
    if (!roleCan(admin.role, "posts.purge")) {
      return c.json(
        {
          error: {
            code: "forbidden",
            message: `Your role (${admin.role || "unknown"}) does not permit this action.`,
          },
        },
        403,
      );
    }
    const res = await rest(
      creds,
      `learn_articles?id=eq.${encodeURIComponent(id)}&select=${COLUMNS}&limit=1`,
    );
    if (!res.ok) {
      return c.json({ error: { code: "internal_error", message: "Purge lookup failed" } }, 500);
    }
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    const row = rows[0];
    if (!row) return notFound(c);
    if (!row.deleted_at) {
      return c.json(
        {
          error: {
            code: "conflict",
            message: "only trashed learn articles can be purged — trash it first",
          },
        },
        409,
      );
    }
    await writeAudit(creds, {
      actor: admin.userId,
      action: "learn_articles.purge",
      entity: "learn_articles",
      entity_id: id,
      details: { before: row },
    });
    const del = await rest(creds, `learn_articles?id=eq.${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    });
    if (!del.ok) {
      return c.json({ error: { code: "internal_error", message: "Purge failed" } }, 500);
    }
    const gone = (await del.json()) as unknown[];
    if (gone.length === 0) return notFound(c);
    await pingFrontendDeployHook(c.env.FRONTEND_DEPLOY_HOOK_URL, { source: "learn_save" });
    return c.json({ data: { id, purged: true } });
  }

  const res = await rest(
    creds,
    `learn_articles?id=eq.${encodeURIComponent(id)}&deleted_at=is.null`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        deleted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    },
  );
  if (!res.ok) {
    return c.json(
      { error: { code: "internal_error", message: "Learn article delete failed" } },
      500,
    );
  }
  const rows = (await res.json()) as unknown[];
  if (rows.length === 0) return notFound(c);
  await writeAudit(creds, {
    actor: admin.userId,
    action: "learn_articles.trash",
    entity: "learn_articles",
    entity_id: id,
  });
  await pingFrontendDeployHook(c.env.FRONTEND_DEPLOY_HOOK_URL, { source: "learn_save" });
  return c.json({ data: { id, deleted: true } });
});

/**
 * Create the sibling-language edition (EN↔HI). Prefers the EXACT SAME SLUG as
 * the source so EN and HI stay paired as `/astrology/learn/<slug>/` and
 * `/hi/astrology/learn/<slug>/`. Returns 409 with `sibling` if it already exists.
 */
adminLearnRoute.post("/admin/learn/:id/create-translation", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const id = c.req.param("id");
  const srcRes = await rest(
    creds,
    `learn_articles?id=eq.${encodeURIComponent(id)}&deleted_at=is.null&select=id,slug,title,description,lang,sort_order,translation_group_id&limit=1`,
  );
  if (!srcRes.ok) {
    return c.json({ error: { code: "internal_error", message: "Translation lookup failed" } }, 500);
  }
  const srcRows = (await srcRes.json()) as Array<Record<string, unknown>>;
  const src = srcRows[0];
  if (!src) return notFound(c);

  const srcLang = src.lang === "hi" ? "hi" : "en";
  const targetLang = srcLang === "hi" ? "en" : "hi";
  const groupId = (src.translation_group_id as string | null) ?? randomUUID();

  const sibRes = await rest(
    creds,
    `learn_articles?translation_group_id=eq.${encodeURIComponent(groupId)}&lang=eq.${targetLang}&deleted_at=is.null&select=id,slug,lang,status&limit=1`,
  );
  if (sibRes.ok) {
    const sib = (
      (await sibRes.json()) as Array<{ id: string; slug: string; lang: string; status: string }>
    )[0];
    if (sib) {
      return c.json(
        {
          error: {
            code: "conflict",
            message: "the sibling-language version already exists",
            sibling: sib,
          },
        },
        409,
      );
    }
  }

  const desiredSlug = (src.slug as string) || `learn-${Date.now()}`;
  const slug = await uniqueSlug(creds, desiredSlug, targetLang);

  const row = {
    slug,
    lang: targetLang,
    translation_group_id: groupId,
    title: (src.title as string) ?? "",
    description: (src.description as string) ?? "",
    content_md: "",
    sort_order: typeof src.sort_order === "number" ? src.sort_order : 0,
    status: "draft",
    reading_minutes: null,
    author_id: c.get("admin").userId,
  };

  const ins = await rest(creds, "learn_articles", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  if (!ins.ok) {
    return c.json(
      { error: { code: "internal_error", message: `Translation create failed: ${ins.status}` } },
      500,
    );
  }
  const createdRows = (await ins.json()) as Array<Record<string, unknown>>;
  const created = createdRows[0];
  if (!created || typeof created.id !== "string") {
    return c.json(
      { error: { code: "internal_error", message: "Translation create returned no row" } },
      500,
    );
  }

  if (!src.translation_group_id) {
    await rest(creds, `learn_articles?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ translation_group_id: groupId }),
    });
  }

  const admin = c.get("admin");
  await writeAudit(creds, {
    actor: admin.userId,
    action: "learn_articles.create_translation",
    entity: "learn_articles",
    entity_id: created.id,
    details: {
      source_id: id,
      source_slug: src.slug,
      target_lang: targetLang,
      slug,
      translation_group_id: groupId,
    },
  });
  await pingFrontendDeployHook(c.env.FRONTEND_DEPLOY_HOOK_URL, { source: "learn_save" });
  return c.json({ data: { ...created, has_body: false, source_id: id } }, 201);
});
