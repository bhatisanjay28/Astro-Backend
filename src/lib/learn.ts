/**
 * Story S27 — Learn article domain helpers (pure functions, unit-testable).
 *
 * Reuses the slug, sanitisation, reading-time and status-transition primitives
 * from lib/posts.ts so Learn and Blog share identical safety invariants.
 *
 * Key difference from Blog:
 * - Hindi Learn articles MAY be published as "highlight-only" pages
 *   (`content_md` empty while `description` is non-empty). The frontend marks
 *   those pages `noindex` and omits them from `sitemap.xml` until body content
 *   is added; `has_body` is the shared signal for that state.
 * - English Learn articles still require non-empty `content_md` to publish.
 */
import {
  canTransition,
  POST_STATUSES,
  type PostStatus,
  readingMinutes,
  SLUG_RE,
  SLUG_UNICODE_RE,
  sanitizeMarkdown,
  slugify,
  slugifyUnicode,
  type ValidationError,
} from "./posts";

export {
  canTransition,
  POST_STATUSES,
  type PostStatus,
  readingMinutes,
  SLUG_RE,
  SLUG_UNICODE_RE,
  sanitizeMarkdown,
  slugify,
  slugifyUnicode,
  type ValidationError,
};

export type LearnLang = "en" | "hi";

export type LearnInput = {
  title?: unknown;
  slug?: unknown;
  description?: unknown;
  content_md?: unknown;
  lang?: unknown;
  status?: unknown;
  sort_order?: unknown;
  seo_title?: unknown;
  seo_description?: unknown;
  canonical_url?: unknown;
  og_image_url?: unknown;
  translation_group_id?: unknown;
};

const URL_RE = /^https?:\/\/\S+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when a learn article has real Markdown body text (not blank/whitespace). */
export function hasLearnBody(contentMd: unknown): boolean {
  return typeof contentMd === "string" && contentMd.trim().length > 0;
}

/**
 * Publication guard for Learn articles.
 * - EN publish requires non-empty `content_md`.
 * - HI publish allows an empty `content_md` ONLY when `description` (topic
 *   highlight) is non-empty; publishing an HI article with both blank is blocked.
 */
export function validateLearnPublishable(
  lang: unknown,
  status: PostStatus | undefined,
  description: unknown,
  contentMd: unknown,
): { code: string; message: string } | null {
  if (status !== "published") return null;
  const hasBody = hasLearnBody(contentMd);
  if (lang === "hi") {
    const hasHighlight = typeof description === "string" && description.trim().length > 0;
    if (!hasBody && !hasHighlight) {
      return {
        code: "highlight_or_content_required",
        message: "Hindi learn articles require a topic highlight or body content before publishing",
      };
    }
    return null;
  }
  if (!hasBody) {
    return {
      code: "content_required",
      message: "English learn articles need body content before publishing",
    };
  }
  return null;
}

/**
 * Validate create/update payload for `learn_articles`.
 * Sanitises `content_md` on save (defense-in-depth alongside render sanitisation).
 */
export function validateLearnInput(
  input: LearnInput,
  mode: "create" | "update",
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
    if (slug.length > 120) {
      errors.push({ field: "slug", message: "slug must be ≤ 120 characters" });
    } else if (slug && !SLUG_RE.test(slug) && !SLUG_UNICODE_RE.test(slug)) {
      errors.push({
        field: "slug",
        message: "slug must be letters/numbers separated by single hyphens",
      });
    } else if (slug) {
      fields.slug = slug;
    }
  }

  if (input.description !== undefined || mode === "create") {
    const desc = typeof input.description === "string" ? input.description.trim() : "";
    if (desc.length > 500) {
      errors.push({ field: "description", message: "description must be ≤ 500 characters" });
    } else {
      fields.description = desc;
    }
  }

  if (input.lang !== undefined) {
    const lang = typeof input.lang === "string" ? input.lang.trim() : "";
    if (lang !== "en" && lang !== "hi") {
      errors.push({ field: "lang", message: "lang must be en or hi" });
    } else {
      fields.lang = lang;
    }
  } else if (mode === "create") {
    fields.lang = "en";
  }

  if (input.status !== undefined) {
    const s = typeof input.status === "string" ? input.status : "";
    if (!POST_STATUSES.includes(s as PostStatus)) {
      errors.push({ field: "status", message: "status must be draft, published or archived" });
    } else {
      fields.status = s as PostStatus;
    }
  } else if (mode === "create") {
    fields.status = "draft";
  }

  if (input.content_md !== undefined || mode === "create") {
    const md = typeof input.content_md === "string" ? input.content_md : "";
    if (md.length > 100_000) {
      errors.push({ field: "content_md", message: "content_md must be ≤ 100,000 characters" });
    } else {
      fields.content_md = sanitizeMarkdown(md);
    }
  }

  if (input.sort_order !== undefined) {
    const v = input.sort_order;
    const n = typeof v === "number" ? v : Number(String(v).trim());
    if (!Number.isInteger(n) || n < 0 || n > 10_000) {
      errors.push({
        field: "sort_order",
        message: "sort_order must be an integer between 0 and 10000",
      });
    } else {
      fields.sort_order = n;
    }
  } else if (mode === "create") {
    fields.sort_order = 0;
  }

  for (const [key, maxLen] of [
    ["seo_title", 200],
    ["seo_description", 500],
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

  for (const key of ["canonical_url", "og_image_url"] as const) {
    if (input[key] !== undefined) {
      const v = typeof input[key] === "string" ? (input[key] as string).trim() : "";
      if (v && !URL_RE.test(v)) {
        errors.push({ field: key, message: `${key} must be an http(s) URL` });
      } else {
        fields[key] = v || null;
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
