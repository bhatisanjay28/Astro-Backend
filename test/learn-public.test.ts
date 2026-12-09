import { afterEach, describe, expect, it, mock } from "bun:test";
import app from "../src/app";

/**
 * Route tests for Story S27 public Learn reads:
 * - published + non-deleted filtering and lang selection
 * - DB-generated `has_body` column; `content_md` is never fetched for the
 *   listing (AUD-035) nor for translations/related lookups
 * - detail lookup with `translations` (`has_body`) and same-lang `related`
 */

const BINDINGS = {
  SUPABASE_URL: "https://fake-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
};

const originalFetch = globalThis.fetch;

function mockSupabase(handler: (url: string, init?: RequestInit) => Response | undefined) {
  globalThis.fetch = mock(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (!url.includes("fake-project.supabase.co")) {
      return new Response("unmocked", { status: 599 });
    }
    return handler(url, init ?? {}) ?? new Response("unmocked: " + url, { status: 599 });
  }) as unknown as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

// Detail fixtures: content_md (the render body) + the DB-generated has_body.
const EN_ROW = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "the-12-rashis",
  lang: "en",
  translation_group_id: "c1a7e001-4b2d-4e8f-9a01-5f6c7d8e9001",
  title: "The 12 Rashis — Moon Signs in Vedic Astrology",
  description: "The twelve sidereal zodiac signs of Jyotish.",
  content_md: "## Overview\n\nIn Jyotish, the zodiac is sidereal.",
  has_body: true,
  sort_order: 1,
  reading_minutes: 3,
  created_at: "2026-12-02T00:00:00Z",
  updated_at: "2026-12-02T00:00:00Z",
};

const HI_ROW = {
  id: "22222222-2222-4222-8222-222222222222",
  slug: "the-12-rashis",
  lang: "hi",
  translation_group_id: "c1a7e001-4b2d-4e8f-9a01-5f6c7d8e9001",
  title: "12 राशियाँ — वैदिक ज्योतिष में चंद्र राशि",
  description: "वैदिक ज्योतिष की बारह साइडरियल राशियाँ।",
  content_md: "",
  has_body: false,
  sort_order: 1,
  reading_minutes: null,
  created_at: "2026-12-02T00:00:00Z",
  updated_at: "2026-12-02T00:00:00Z",
};

// List fixtures mirror what PostgREST returns for LIST_COLUMNS (no content_md).
const LIST_EN_ROW = { ...EN_ROW, content_md: undefined };
const LIST_HI_ROW = { ...HI_ROW, content_md: undefined };

describe("GET /api/v1/learn/articles", () => {
  it("lists published articles filtered by lang, uses DB has_body, and never selects content_md", async () => {
    let seen = "";
    mockSupabase((url) => {
      if (url.includes("/rest/v1/learn_articles?")) {
        seen = url;
        return json([LIST_EN_ROW, LIST_HI_ROW], 200, { "content-range": "0-1/2" });
      }
      return undefined;
    });

    const res = await app.request("/api/v1/learn/articles?lang=hi", {}, BINDINGS);
    expect(res.status).toBe(200);
    expect(seen).toContain("status=eq.published");
    expect(seen).toContain("deleted_at=is.null");
    expect(seen).toContain("lang=eq.hi");
    expect(seen).toContain("order=sort_order.asc");
    // AUD-035: the select itself must not request content_md.
    expect(seen).toContain("has_body");
    expect(seen).not.toContain("content_md");

    const body = (await res.json()) as {
      data: { articles: Array<Record<string, unknown>> };
      meta: { total: number };
    };
    expect(body.meta.total).toBe(2);
    expect(body.data.articles[0]?.has_body).toBe(true);
    expect(body.data.articles[0]?.content_md).toBeUndefined();
    expect(body.data.articles[0]?.reading_minutes).toBe(3);
    expect(body.data.articles[1]?.has_body).toBe(false);
    expect(body.data.articles[1]?.reading_minutes).toBeNull();
  });

  it("returns 503 when database credentials are missing", async () => {
    const res = await app.request("/api/v1/learn/articles", {}, {});
    expect(res.status).toBe(503);
  });
});

describe("GET /api/v1/learn/articles/:slug", () => {
  it("returns EN article with translations (including has_body) and same-lang related", async () => {
    const seen: string[] = [];
    mockSupabase((url) => {
      seen.push(url);
      if (url.includes("slug=eq.the-12-rashis") && url.includes("lang=eq.en")) {
        return json([EN_ROW]);
      }
      if (url.includes("translation_group_id=eq.") && url.includes("lang=neq.en")) {
        return json([{ slug: "the-12-rashis", lang: "hi", has_body: false }]);
      }
      if (url.includes("slug=neq.the-12-rashis") && url.includes("lang=eq.en")) {
        return json([
          {
            slug: "navagraha-nine-grahas",
            title: "Navagraha",
            description: "The nine planets.",
            has_body: true,
            sort_order: 2,
          },
        ]);
      }
      return undefined;
    });

    const res = await app.request("/api/v1/learn/articles/the-12-rashis", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        slug: string;
        has_body: boolean;
        content_md: string;
        translations: Array<{ slug: string; lang: string; has_body: boolean }>;
        related: Array<{
          slug: string;
          title: string;
          description: string;
          sort_order: number;
          has_body: boolean;
        }>;
      };
    };
    expect(body.data.slug).toBe("the-12-rashis");
    expect(body.data.has_body).toBe(true);
    expect(body.data.content_md).toContain("sidereal");
    expect(body.data.translations).toEqual([
      { slug: "the-12-rashis", lang: "hi", has_body: false },
    ]);
    expect(body.data.related).toEqual([
      {
        slug: "navagraha-nine-grahas",
        title: "Navagraha",
        description: "The nine planets.",
        sort_order: 2,
        has_body: true,
      },
    ]);
    // AUD-035: sibling lookups select the boolean, not the body.
    const transUrl = seen.find((u) => u.includes("translation_group_id=eq."));
    expect(transUrl).toContain("select=slug,lang,has_body");
    expect(transUrl).not.toContain("content_md");
    const relUrl = seen.find((u) => u.includes("slug=neq.the-12-rashis"));
    expect(relUrl).toContain("select=slug,title,description,has_body,sort_order");
    expect(relUrl).not.toContain("content_md");
  });

  it("returns HI highlight-only article with has_body=false and EN translation has_body=true", async () => {
    mockSupabase((url) => {
      if (url.includes("slug=eq.the-12-rashis") && url.includes("lang=eq.hi")) {
        return json([HI_ROW]);
      }
      if (url.includes("translation_group_id=eq.") && url.includes("lang=neq.hi")) {
        return json([{ slug: "the-12-rashis", lang: "en", has_body: true }]);
      }
      if (url.includes("slug=neq.the-12-rashis") && url.includes("lang=eq.hi")) {
        return json([]);
      }
      return undefined;
    });

    const res = await app.request("/api/v1/learn/articles/the-12-rashis?lang=hi", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        lang: string;
        has_body: boolean;
        reading_minutes: number | null;
        translations: Array<{ slug: string; lang: string; has_body: boolean }>;
      };
    };
    expect(body.data.lang).toBe("hi");
    expect(body.data.has_body).toBe(false);
    expect(body.data.reading_minutes).toBeNull();
    expect(body.data.translations).toEqual([{ slug: "the-12-rashis", lang: "en", has_body: true }]);
  });

  it("returns 404 when the slug is missing for that language", async () => {
    mockSupabase(() => json([]));
    const res = await app.request("/api/v1/learn/articles/missing-topic?lang=hi", {}, BINDINGS);
    expect(res.status).toBe(404);
  });
});
