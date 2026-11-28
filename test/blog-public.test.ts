import { afterEach, describe, expect, it, mock } from "bun:test";
import app from "../src/app";

/**
 * Route tests for Epic 6.3 public blog reads: published-only visibility,
 * search/category/tag filters, the article bundle (tags/related), and
 * taxonomy lists. Supabase REST is mocked; no admin auth involved.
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

const POST_ROW = {
  id: "post-1",
  slug: "hello-world",
  title: "Hello World",
  excerpt: "First post",
  category_id: "cat-1",
  publish_at: "2026-11-01T00:00:00Z",
};

describe("GET /api/v1/blog/posts", () => {
  it("filters to published + not deleted and paginates", async () => {
    let seen = "";
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_posts?")) {
        seen = url;
        return json([POST_ROW], 200, { "content-range": "0-0/1" });
      }
      return json([]);
    });
    const res = await app.request("/api/v1/blog/posts?page=2&per_page=5", {}, BINDINGS);
    expect(res.status).toBe(200);
    expect(seen).toContain("status=eq.published");
    expect(seen).toContain("deleted_at=is.null");
    expect(seen).toContain("offset=5");
    expect(seen).toContain("limit=5");
    const body = (await res.json()) as { data: { posts: unknown[] }; meta: { total: number } };
    expect(body.data.posts.length).toBe(1);
    expect(body.meta.total).toBe(1);
  });

  it("maps a search query to title/excerpt or-filter", async () => {
    let seen = "";
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_posts?")) {
        seen = url;
        return json([], 200, { "content-range": "0-0/0" });
      }
      return json([]);
    });
    await app.request("/api/v1/blog/posts?q=kundli", {}, BINDINGS);
    expect(seen).toContain("or=");
    expect(decodeURIComponent(seen)).toContain("title.ilike.*kundli*");
    expect(decodeURIComponent(seen)).toContain("excerpt.ilike.*kundli*");
  });

  it("an unknown category short-circuits to an empty page", async () => {
    mockSupabase((url) => {
      if (url.includes("blog_categories?slug=eq.no-such")) return json([]);
      return json([]);
    });
    const res = await app.request("/api/v1/blog/posts?category=no-such", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { posts: unknown[] }; meta: { total: number } };
    expect(body.data.posts).toEqual([]);
    expect(body.meta.total).toBe(0);
  });

  it("an unknown tag short-circuits to an empty page", async () => {
    mockSupabase((url) => {
      if (url.includes("blog_tags?slug=eq.missing")) return json([]);
      return json([]);
    });
    const res = await app.request("/api/v1/blog/posts?tag=missing", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { meta: { total: number } };
    expect(body.meta.total).toBe(0);
  });

  it("returns an empty page (not 500) when the offset is past the row count", async () => {
    // PostgREST answers 416 PGRST103 for ?page=2 on a 2-row table; the total
    // still arrives in content-range. BUG-02 regression: this used to 500.
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_posts?")) {
        return json({ code: "PGRST103", message: "Requested range not satisfiable" }, 416, {
          "content-range": "*/2",
        });
      }
      return json([]);
    });
    const res = await app.request("/api/v1/blog/posts?page=2", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { posts: unknown[] };
      meta: { page: number; total: number };
    };
    expect(body.data.posts).toEqual([]);
    expect(body.meta.page).toBe(2);
    expect(body.meta.total).toBe(2);
  });

  it("503s without backend credentials", async () => {
    const res = await app.request("/api/v1/blog/posts", {});
    expect(res.status).toBe(503);
  });
});

describe("GET /api/v1/blog/posts/:slug", () => {
  it("returns the article bundle with tags, category and related", async () => {
    mockSupabase((url) => {
      if (url.includes("blog_posts?slug=eq.hello-world&status=eq.published")) {
        return json([{ ...POST_ROW, content_md: "# Hi" }]);
      }
      if (url.includes("blog_categories?id=eq.cat-1")) {
        return json([{ slug: "guides", name: "Guides" }]);
      }
      if (url.includes("post_tags?post_id=eq.post-1")) {
        return json([{ tag_id: "t1" }, { tag_id: "t2" }]);
      }
      if (url.includes("blog_tags?id=in.")) {
        return json([
          { slug: "vedic", name: "vedic" },
          { slug: "basics", name: "basics" },
        ]);
      }
      if (url.includes("slug=neq.hello-world")) {
        return json([{ slug: "next-post", title: "Next", excerpt: null }]);
      }
      return json([]);
    });
    const res = await app.request("/api/v1/blog/posts/hello-world", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        content_md: string;
        author: { name: string };
        category: { slug: string } | null;
        tags: unknown[];
        related: unknown[];
      };
    };
    expect(body.data.content_md).toBe("# Hi");
    expect(body.data.author.name).toBe("Team Vyotish");
    expect(body.data.category?.slug).toBe("guides");
    expect(body.data.tags.length).toBe(2);
    expect(body.data.related.length).toBe(1);
  });

  it("404s for drafts, archived and soft-deleted posts", async () => {
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_posts?slug=eq.")) return json([]);
      return json([]);
    });
    const res = await app.request("/api/v1/blog/posts/missing", {}, BINDINGS);
    expect(res.status).toBe(404);
  });
});

describe("GET /api/v1/blog/categories + /tags", () => {
  it("lists categories", async () => {
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_categories"))
        return json([{ slug: "guides", name: "Guides" }]);
      return json([]);
    });
    const res = await app.request("/api/v1/blog/categories", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { categories: Array<{ slug: string }> } };
    expect(body.data.categories[0]?.slug).toBe("guides");
  });

  it("lists tags", async () => {
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_tags")) return json([{ slug: "vedic", name: "vedic" }]);
      return json([]);
    });
    const res = await app.request("/api/v1/blog/tags", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { tags: Array<{ slug: string }> } };
    expect(body.data.tags[0]?.slug).toBe("vedic");
  });
});

describe("bilingual redesign — public API", () => {
  it("listing accepts a lang filter and returns the EFFECTIVE reading minutes", async () => {
    let seen = "";
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_posts?")) {
        seen = url;
        return json(
          [
            {
              ...POST_ROW,
              lang: "hi",
              author_name: "पंडित रमेश",
              reading_minutes: 4,
              reading_minutes_override: 7,
            },
          ],
          200,
          { "content-range": "0-0/1" },
        );
      }
      return json([]);
    });
    const res = await app.request("/api/v1/blog/posts?lang=hi", {}, BINDINGS);
    expect(res.status).toBe(200);
    expect(seen).toContain("lang=eq.hi");
    const body = (await res.json()) as { data: { posts: Array<Record<string, unknown>> } };
    expect(body.data.posts[0]?.reading_minutes).toBe(7); // override wins
    expect(body.data.posts[0]?.reading_minutes_override).toBeUndefined(); // raw value not exposed
    expect(body.data.posts[0]?.author_name).toBe("पंडित रमेश");
    expect(body.data.posts[0]?.lang).toBe("hi");
  });

  it("detail: author_name exposed, override wins, published sibling translations returned", async () => {
    mockSupabase((url) => {
      if (url.includes("blog_posts?slug=eq.hello-world&status=eq.published")) {
        return json([
          {
            ...POST_ROW,
            content_md: "# Hi",
            intro_md: "Lead text",
            lang: "en",
            author_name: "Pandit Ramesh",
            reading_minutes: 4,
            reading_minutes_override: 9,
            translation_group_id: "group-1",
          },
        ]);
      }
      if (url.includes("blog_categories?id=eq.cat-1")) {
        return json([{ slug: "guides", name: "Guides", name_hi: "गाइड", slug_hi: "गाइड" }]);
      }
      if (url.includes("translation_group_id=eq.group-1")) {
        return json([{ slug: "नमस्ते-दुनिया", lang: "hi" }]);
      }
      if (url.includes("post_tags?post_id=eq.post-1")) return json([]);
      if (url.includes("slug=neq.hello-world")) return json([]);
      return json([]);
    });
    const res = await app.request("/api/v1/blog/posts/hello-world", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Record<string, unknown> };
    expect(body.data.reading_minutes).toBe(9);
    expect(body.data.reading_minutes_override).toBeUndefined();
    expect(body.data.intro_md).toBe("Lead text");
    expect((body.data.author as { name: string }).name).toBe("Pandit Ramesh");
    expect(body.data.translations).toEqual([{ slug: "नमस्ते-दुनिया", lang: "hi" }]);
    expect((body.data.category as Record<string, unknown>).slug_hi).toBe("गाइड");
  });

  it("detail: translations empty for legacy posts (no group)", async () => {
    mockSupabase((url) => {
      if (url.includes("blog_posts?slug=eq.hello-world&status=eq.published")) {
        return json([{ ...POST_ROW, content_md: "# Hi" }]);
      }
      if (url.includes("post_tags?post_id=eq.post-1")) return json([]);
      return json([]);
    });
    const res = await app.request("/api/v1/blog/posts/hello-world", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { translations: unknown[] } };
    expect(body.data.translations).toEqual([]);
  });

  it("detail: related posts are scoped to the article's language", async () => {
    let relSeen = "";
    mockSupabase((url) => {
      if (url.includes("blog_posts?slug=eq.hello-world&status=eq.published")) {
        return json([{ ...POST_ROW, content_md: "# Hi", lang: "hi" }]);
      }
      if (url.includes("post_tags?post_id=eq.post-1")) return json([]);
      if (url.includes("slug=neq.hello-world")) {
        relSeen = url;
        return json([]);
      }
      return json([]);
    });
    const res = await app.request("/api/v1/blog/posts/hello-world", {}, BINDINGS);
    expect(res.status).toBe(200);
    expect(relSeen).toContain("lang=eq.hi");
  });

  it("categories: active + display-ordered with bilingual fields", async () => {
    let seen = "";
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_categories")) {
        seen = url;
        return json([
          {
            slug: "vedic-astrology-basics",
            name: "Vedic Astrology Basics",
            name_hi: "वैदिक ज्योतिष की मूल बातें",
            slug_hi: "वैदिक-ज्योतिष-की-मूल-बातें",
            icon: "menu_book",
            description: "Foundations",
            display_order: 1,
            is_active: true,
          },
        ]);
      }
      return json([]);
    });
    const res = await app.request("/api/v1/blog/categories", {}, BINDINGS);
    expect(res.status).toBe(200);
    expect(decodeURIComponent(seen)).toContain("is_active=eq.true");
    expect(seen).toContain("order=display_order.asc");
    const body = (await res.json()) as { data: { categories: Array<Record<string, unknown>> } };
    expect(body.data.categories[0]?.slug_hi).toBe("वैदिक-ज्योतिष-की-मूल-बातें");
    expect(body.data.categories[0]?.icon).toBe("menu_book");
    expect(body.data.categories[0]?.name_hi).toBe("वैदिक ज्योतिष की मूल बातें");
  });
});
