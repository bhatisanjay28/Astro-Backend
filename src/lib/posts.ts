/**
 * Epic 6.2 — Post domain helpers (pure functions, unit-testable without HTTP).
 *
 * Schedule model (migration 0001 constraint: status ∈ draft|published|archived):
 * a scheduled post is a DRAFT with a future `publish_at`. Publication flips
 * lazily — every admin/public listing sweeps due drafts to published, so no
 * cron dependency and public reads never see an un-due draft.
 *
 * Sanitisation note: content_md is sanitised on SAVE (sanitizeMarkdown below —
 * owner brief: "sanitise Markdown on save as well as on render"; pre-commit
 * review P2) AND at render time (public blog, Epic 6.3 — rehype-sanitize over
 * Astro's markdown pipeline). Only admin_users can write posts (Epic 6.1),
 * which is the first gate; the render-time sanitiser is the last.
 */

export const POST_STATUSES = ["draft", "published", "archived"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Unicode slug: letters/numbers (plus combining marks, so Devanagari matras
 * survive) separated by single hyphens. Used for Hindi post/category slugs —
 * the redesign brief requires language-specific slugs, and Hindi slugs are
 * Devanagari on the wire (URL-encoded). NFKD is NOT applied here: it
 * decomposes matras into \p{M} marks which must be KEPT, not stripped.
 */
export const SLUG_UNICODE_RE = /^[\p{L}\p{N}\p{M}]+(?:-[\p{L}\p{N}\p{M}]+)*$/u;

/**
 * Save-time HTML scrub for Markdown sources. Strips the dangerous raw-HTML
 * subset — scriptable/executable tags, on* event-handler attributes and
 * javascript:/vbscript: URLs — while leaving all normal Markdown (code
 * fences, benign inline HTML like <b>, links, tables) untouched. The render
 * pipeline keeps its own rehype-sanitize pass as the second layer.
 */
const SCRIPTABLE_ELEMENT = /<\s*(script|iframe)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const SCRIPTABLE_TAG = /<\s*\/?\s*(script|iframe|object|embed|form|link|meta|base)\b[^>]*>/gi;
const EVENT_ATTR = /\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const DANGEROUS_URL =
  /(\s(?:href|src)\s*=\s*)(?:"\s*(?:javascript|vbscript)\s*:[^"]*"|'\s*(?:javascript|vbscript)\s*:[^']*'|(?:javascript|vbscript)\s*:[^\s>]*)/gi;

export function sanitizeMarkdown(md: string): string {
  return md
    .replace(SCRIPTABLE_ELEMENT, "") // element AND its inline JS body
    .replace(SCRIPTABLE_TAG, "")
    .replace(EVENT_ATTR, "")
    .replace(DANGEROUS_URL, '$1"#"');
}

/**
 * Save-time scrub for structured JSON payloads (content_blocks PUT): walks
 * objects/arrays and runs every string VALUE through sanitizeMarkdown,
 * leaving keys, numbers, booleans and nulls untouched. Defense-in-depth —
 * the only public consumer of block payloads renders escaped today, but the
 * store must not become a payload-staging area for scriptable HTML (phase-3
 * story [R9]).
 */
export function sanitizeDeep(value: unknown): unknown {
  if (typeof value === "string") return sanitizeMarkdown(value);
  if (Array.isArray(value)) return value.map((v) => sanitizeDeep(v));
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      // skip __proto__: plain assignment would invoke the setter (replacing
      // out's prototype, silently losing the key) instead of storing data
      // ([P3] review follow-up — no global pollution either way, but the
      // scrub should be predictable)
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      out[k] = sanitizeDeep(v);
    }
    return out;
  }
  return value;
}

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96)
    .replace(/-+$/g, "");
}

/** Unicode-safe slugify (Hindi): keeps letters, numbers and combining marks. */
export function slugifyUnicode(input: string): string {
  return input
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96)
    .replace(/-+$/g, "");
}

/** Auto reading time: ~200 wpm, minimum 1. */
export function readingMinutes(markdown: string): number {
  const words = markdown.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

/**
 * Publication guard for the bilingual redesign: a Hindi article may never go
 * live with an empty body (owner brief — "prevent publishing HI without
 * content"). Effective values only: callers pass the post's final lang,
 * status and body (update payloads merge existing + incoming fields).
 */
export function isHindiPublishBlocked(
  lang: unknown,
  status: PostStatus | undefined,
  contentMd: unknown,
): boolean {
  return (
    lang === "hi" &&
    status === "published" &&
    (typeof contentMd !== "string" || contentMd.trim().length === 0)
  );
}

export type PostInput = {
  title?: unknown;
  slug?: unknown;
  content_md?: unknown;
  excerpt?: unknown;
  status?: unknown;
  /** edition language (migration 0017); omitted on create → DB default 'en' */
  lang?: unknown;
  publish_at?: unknown;
  category?: unknown;
  tags?: unknown;
  featured_image_url?: unknown;
  alt_text?: unknown;
  seo_title?: unknown;
  seo_description?: unknown;
  canonical_url?: unknown;
  og_image_url?: unknown;
  /** editorial byline override (0021) — public author display */
  author_name?: unknown;
  /** lead/intro markdown shown between meta row and body (0021) */
  intro_md?: unknown;
  /** homepage/featured-slot flag (0021) */
  is_featured?: unknown;
  /** manual reading-time override in minutes; null → auto-computed (0021) */
  reading_minutes_override?: unknown;
  /** EN↔HI pairing group; sibling lookups use it (0021) */
  translation_group_id?: unknown;
};

export type ValidationError = { field: string; message: string };

const URL_RE = /^https?:\/\/\S+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validate create/update payload. Returns the clean fields or the error list.
 * `opts.currentStatus` is the stored status for update mode — needed when the
 * payload omits `status` but clears `content_md` (only drafts may have an
 * empty body; the HI redesign ships empty-body drafts).
 */
export function validatePostInput(
  input: PostInput,
  mode: "create" | "update",
  opts?: { currentStatus?: PostStatus | null },
): { ok: true; fields: Record<string, unknown> } | { ok: false; errors: ValidationError[] } {
  const errors: ValidationError[] = [];
  const fields: Record<string, unknown> = {};

  if (input.title !== undefined || mode === "create") {
    const title = typeof input.title === "string" ? input.title.trim() : "";
    if (title.length < 1 || title.length > 200) {
      errors.push({ field: "title", message: "title is required (1–200 characters)" });
    } else {
      fields.title = title;
    }
  }

  if (input.slug !== undefined) {
    const slug = typeof input.slug === "string" ? input.slug.trim() : "";
    // Latin (SLUG_RE) or Unicode (SLUG_UNICODE_RE — Devanagari HI slugs from
    // the bilingual redesign) are both accepted on the wire.
    if (slug && !SLUG_RE.test(slug) && !SLUG_UNICODE_RE.test(slug)) {
      errors.push({
        field: "slug",
        message: "slug must be letters/numbers separated by single hyphens",
      });
    } else if (slug) {
      fields.slug = slug;
    }
  }

  // status is resolved BEFORE content_md: the empty-body allowance depends on
  // the effective status (drafts may be empty; the HI redesign ships them).
  let status: PostStatus | undefined;
  if (input.status !== undefined) {
    const s = typeof input.status === "string" ? input.status : "";
    if (!POST_STATUSES.includes(s as PostStatus)) {
      errors.push({ field: "status", message: "status must be draft, published or archived" });
    } else {
      status = s as PostStatus;
      fields.status = status;
    }
  } else if (mode === "create") {
    status = "draft";
    fields.status = "draft";
  }
  const effectiveStatus =
    (fields.status as PostStatus | undefined) ??
    (mode === "create" ? "draft" : (opts?.currentStatus ?? undefined));

  if (input.content_md !== undefined || mode === "create") {
    const md = typeof input.content_md === "string" ? input.content_md : "";
    if (md.length > 100_000) {
      errors.push({ field: "content_md", message: "content_md must be ≤ 100,000 characters" });
    } else if (md.trim().length < 1 && effectiveStatus !== "draft") {
      // empty bodies are a DRAFT-only privilege (the HI redesign ships them);
      // publishing requires content — the HI-specific guard lives in the
      // routes (isHindiPublishBlocked) with the same rule.
      errors.push({
        field: "content_md",
        message: "content_md is required to publish — drafts may be saved with an empty body",
      });
    } else {
      // sanitise on save — create AND update both flow through here
      fields.content_md = sanitizeMarkdown(md);
    }
  }

  if (input.excerpt !== undefined) {
    const ex = typeof input.excerpt === "string" ? input.excerpt.trim() : "";
    if (ex.length > 500) {
      errors.push({ field: "excerpt", message: "excerpt must be ≤ 500 characters" });
    } else {
      fields.excerpt = ex || null;
    }
  }

  // Edition language (migration 0017). Not whitelisted = silently dropped by
  // the PATCH builder, so the editor's EN/HI toggle would write nothing —
  // story [R2]. Omitted on create → DB default 'en'.
  if (input.lang !== undefined) {
    const lang = typeof input.lang === "string" ? input.lang.trim() : "";
    if (lang !== "en" && lang !== "hi") {
      errors.push({ field: "lang", message: "lang must be en or hi" });
    } else {
      fields.lang = lang;
    }
  }

  // publish_at: "" / null is an EXPLICIT clear of the schedule (phase-3
  // review P2) — the editor sends it when the date field is emptied.
  if (input.publish_at === "" || input.publish_at === null) {
    fields.publish_at = null;
  } else if (input.publish_at !== undefined) {
    const ts = typeof input.publish_at === "string" ? input.publish_at : "";
    const date = new Date(ts);
    if (!ts || Number.isNaN(date.getTime())) {
      errors.push({ field: "publish_at", message: "publish_at must be an ISO 8601 timestamp" });
    } else {
      fields.publish_at = date.toISOString();
    }
  }

  // Scheduling semantics: published + future publish_at is contradictory —
  // callers schedule by sending status draft with a future publish_at.
  if (
    status === "published" &&
    fields.publish_at !== undefined &&
    typeof fields.publish_at === "string" &&
    new Date(fields.publish_at).getTime() > Date.now() + 5_000
  ) {
    errors.push({
      field: "publish_at",
      message: "cannot publish with a future publish_at — send status draft to schedule",
    });
  }

  for (const [key, maxLen] of [
    ["seo_title", 200],
    ["seo_description", 500],
    ["alt_text", 300],
  ] as const) {
    if (input[key] !== undefined) {
      const v = typeof input[key] === "string" ? (input[key] as string).trim() : "";
      if (v.length > maxLen) {
        errors.push({ field: key, message: `${key} must be ≤ ${maxLen} characters` });
      } else {
        fields[key] = v || null;
      }
    }
  }

  for (const key of ["featured_image_url", "canonical_url", "og_image_url"] as const) {
    if (input[key] !== undefined) {
      const v = typeof input[key] === "string" ? (input[key] as string).trim() : "";
      if (v && !URL_RE.test(v)) {
        errors.push({ field: key, message: `${key} must be an http(s) URL` });
      } else {
        fields[key] = v || null;
      }
    }
  }

  if (input.category !== undefined) {
    const slug = typeof input.category === "string" ? input.category.trim() : "";
    if (slug && !SLUG_RE.test(slug)) {
      errors.push({ field: "category", message: "category must be a category slug" });
    } else {
      fields.category = slug || null;
    }
  }

  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags) || input.tags.length > 10) {
      errors.push({ field: "tags", message: "tags must be an array of at most 10 slugs" });
    } else {
      const tags = (input.tags as unknown[]).map((t) => (typeof t === "string" ? t.trim() : ""));
      if (tags.some((t) => !SLUG_RE.test(t))) {
        errors.push({ field: "tags", message: "each tag must be a lowercase slug" });
      } else {
        fields.tags = [...new Set(tags)];
      }
    }
  }

  // ——— bilingual redesign fields (migration 0021) ———

  if (input.author_name !== undefined) {
    const v = typeof input.author_name === "string" ? input.author_name.trim() : "";
    if (v.length > 120) {
      errors.push({ field: "author_name", message: "author_name must be ≤ 120 characters" });
    } else {
      fields.author_name = v || null;
    }
  }

  if (input.intro_md !== undefined) {
    const v = typeof input.intro_md === "string" ? input.intro_md : "";
    if (v.length > 10_000) {
      errors.push({ field: "intro_md", message: "intro_md must be ≤ 10,000 characters" });
    } else {
      fields.intro_md = sanitizeMarkdown(v.trim()) || null;
    }
  }

  if (input.is_featured !== undefined) {
    if (typeof input.is_featured !== "boolean") {
      errors.push({ field: "is_featured", message: "is_featured must be a boolean" });
    } else {
      fields.is_featured = input.is_featured;
    }
  }

  if (input.reading_minutes_override !== undefined) {
    const v = input.reading_minutes_override;
    if (v === null || v === "") {
      fields.reading_minutes_override = null; // explicit clear → auto-computed
    } else {
      const n = typeof v === "number" ? v : Number(String(v).trim());
      if (!Number.isInteger(n) || n < 0 || n > 10_000) {
        errors.push({
          field: "reading_minutes_override",
          message: "reading_minutes_override must be an integer between 0 and 10000 (or null)",
        });
      } else {
        fields.reading_minutes_override = n;
      }
    }
  }

  if (input.translation_group_id !== undefined) {
    const v =
      typeof input.translation_group_id === "string" ? input.translation_group_id.trim() : "";
    if (v && !UUID_RE.test(v)) {
      errors.push({
        field: "translation_group_id",
        message: "translation_group_id must be a UUID (or null to clear)",
      });
    } else {
      fields.translation_group_id = v || null;
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, fields };
}

/**
 * Allowed status transitions (editorial flow). Anything else → rejected with
 * an explanation rather than silently applied.
 */
const TRANSITIONS: Record<PostStatus, PostStatus[]> = {
  draft: ["draft", "published", "archived"],
  published: ["published", "draft", "archived"],
  archived: ["archived", "published"],
};

export function canTransition(from: PostStatus, to: PostStatus): boolean {
  return TRANSITIONS[from].includes(to);
}
