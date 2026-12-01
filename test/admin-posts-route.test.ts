import { afterEach, describe, expect, it, mock } from "bun:test";
import app from "../src/app";

/**
 * Route tests for Epic 6.2 admin post CRUD (behind Epic 6.1 auth):
 * listing filters, create validation/auto-slug, transition rules, soft delete,
 * plus media upload validation and the bucket auto-create retry.
 * Auth middleware edge cases are covered in admin-auth-route.test.ts; here a
 * valid-shaped token is assumed and Supabase REST/storage is mocked.
 */

const BINDINGS = {
  SUPABASE_URL: "https://fake-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
  RATE_LIMIT_DISABLED: "1",
};

const originalFetch = globalThis.fetch;

function fakeJwt(): string {
  const b64 = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${b64({ alg: "HS256" })}.${b64({ sub: "user-1", aal: "aal1" })}.sig`;
}
const TOKEN = fakeJwt();
const authed = (init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { Authorization: `Bearer ${TOKEN}`, ...(init.headers ?? {}) },
});

type Handler = (url: string, init?: RequestInit) => Response | undefined;

function mockSupabase(handler: Handler) {
  globalThis.fetch = mock(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (!url.includes("fake-project.supabase.co")) {
      return new Response("unmocked", { status: 599 });
    }
    const out = handler(url, init ?? {});
    return out ?? new Response("unmocked upstream: " + url, { status: 599 });
  }) as unknown as typeof fetch;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

const POST_ROW = {
  id: "post-1",
  slug: "hello-world",
  title: "Hello World",
  content_md: "# Hi",
  status: "draft",
  created_at: "2026-11-19T00:00:00Z",
};

/** Middleware identity mock: Supabase /auth/v1/user + admin_users row. */
const identityOk: Handler = (url) => {
  if (url.includes("/auth/v1/user")) return json({ id: "user-1", email: "admin@vyotish.com" });
  if (url.includes("/rest/v1/admin_users"))
    return json([{ user_id: "user-1", email: "admin@vyotish.com", role: "admin" }]);
  return undefined;
};

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("GET /api/v1/admin/posts", () => {
  it("returns posts + pagination meta", async () => {
    mockSupabase((url) => {
      if (!url.includes("/rest/v1/admin_users") && !url.includes("/auth/v1/user")) {
        if (url.includes("/rest/v1/blog_posts?")) {
          return json([POST_ROW], 200, { "content-range": "0-0/1" });
        }
      }
      return identityOk(url);
    });
    const res = await app.request("/api/v1/admin/posts", authed(), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { posts: unknown[] }; meta: { total: number } };
    expect(body.data.posts.length).toBe(1);
    expect(body.meta.total).toBe(1);
  });

  it("scheduled filter maps to draft + future publish_at", async () => {
    let seen = "";
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_posts?")) {
        seen = url;
        return json([], 200, { "content-range": "0-0/0" });
      }
      return identityOk(url);
    });
    await app.request("/api/v1/admin/posts?status=scheduled", authed(), BINDINGS);
    expect(seen).toContain("status=eq.draft");
    expect(seen).toContain("publish_at=gt.");
  });

  it("matches every title term, keeping Hindi text and literal LIKE characters", async () => {
    let filters = new URLSearchParams();
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_posts?")) {
        const params = new URL(url).searchParams;
        if (params.has("limit")) filters = params;
        return json([], 200, { "content-range": "0-0/0" });
      }
      return identityOk(url);
    });
    const query = new URLSearchParams({ q: "  ग्रह  गोचर  100%_ ", lang: "hi", deleted: "true" });
    const res = await app.request(`/api/v1/admin/posts?${query}`, authed(), BINDINGS);
    expect(res.status).toBe(200);
    expect(filters.getAll("title")).toEqual(["ilike.%ग्रह%", "ilike.%गोचर%", "ilike.%100\\%\\_%"]);
    expect(filters.get("lang")).toBe("eq.hi");
    expect(filters.get("deleted_at")).toBe("not.is.null");
  });

  it("unknown category filter short-circuits to an empty page", async () => {
    mockSupabase((url) => {
      if (url.includes("blog_categories?slug=eq.no-such")) return json([]);
      return identityOk(url);
    });
    const res = await app.request("/api/v1/admin/posts?category=no-such", authed(), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { posts: unknown[] }; meta: { total: number } };
    expect(body.data.posts).toEqual([]);
    expect(body.meta.total).toBe(0);
  });
});

describe("POST /api/v1/admin/posts", () => {
  it("rejects a payload without title; empty body rejects only when publishing", async () => {
    mockSupabase(identityOk);
    const res = await app.request(
      "/api/v1/admin/posts",
      authed({ method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as {
      error: { code: string; details: Array<{ field: string }> };
    };
    expect(body.error.code).toBe("validation_error");
    expect(body.error.details.some((d) => d.field === "title")).toBe(true);

    // publishing with no body stays a 400 (content required to publish — the
    // bilingual redesign allows empty DRAFTS, never empty PUBLISHED posts)
    const res2 = await app.request(
      "/api/v1/admin/posts",
      authed({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "X", status: "published" }),
      }),
      BINDINGS,
    );
    expect(res2.status).toBe(400);
    const body2 = (await res2.json()) as { error: { details: Array<{ field: string }> } };
    expect(body2.error.details.some((d) => d.field === "content_md")).toBe(true);
  });

  it("suffixes the slug when the desired one is taken", async () => {
    const seenSlugs: string[] = [];
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_posts?slug=eq.")) {
        const raw = url.split("slug=eq.")[1]?.split("&")[0] ?? "";
        const slug = decodeURIComponent(raw);
        seenSlugs.push(slug);
        return json(slug === "hello-world" ? [{ id: "other" }] : []);
      }
      if (url.includes("/rest/v1/blog_posts")) {
        return json([{ ...POST_ROW, slug: seenSlugs.at(-1) ?? "" }], 201);
      }
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts",
      authed({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Hello World", content_md: "Body" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    expect(seenSlugs).toEqual(["hello-world", "hello-world-2"]);
  });

  it("stamps publish_at when creating as published", async () => {
    let row: Record<string, unknown> | undefined;
    mockSupabase((url, init) => {
      if (url.includes("/rest/v1/blog_posts?slug=eq.")) return json([]);
      if (url.includes("/rest/v1/blog_posts") && init?.method === "POST") {
        row = JSON.parse(init.body as string) as Record<string, unknown>;
        return json([{ ...POST_ROW, ...row }], 201);
      }
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts",
      authed({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Hello World", content_md: "Body", status: "published" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    expect(row?.status).toBe("published");
    expect(typeof row?.publish_at).toBe("string");
  });

  it("rejects an unknown category slug", async () => {
    mockSupabase((url) => {
      if (url.includes("blog_categories?slug=eq.missing")) return json([]);
      if (url.includes("/rest/v1/blog_posts?slug=eq.")) return json([]);
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts",
      authed({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "T", content_md: "B", category: "missing" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { details: Array<{ field: string }> } };
    expect(body.error.details[0]?.field).toBe("category");
  });
});

describe("PUT /api/v1/admin/posts/:id", () => {
  it("blocks archived → draft transitions", async () => {
    mockSupabase((url) => {
      if (url.includes("/rest/v1/blog_posts?id=eq.post-1&deleted_at=is.null&select=status,slug")) {
        return json([{ status: "archived", slug: "archived-post" }]);
      }
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-1",
      authed({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "draft" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("archived → draft");
  });

  it("recomputes reading_minutes when content changes", async () => {
    const w600 = Array.from({ length: 600 }, (_, i) => `w${i}`).join(" ");
    let patch: Record<string, unknown> | undefined;
    mockSupabase((url, init) => {
      if (url.includes("/rest/v1/blog_posts?id=eq.post-1&deleted_at=is.null&select=status,slug")) {
        return json([{ status: "draft", slug: "draft-post" }]);
      }
      if (url.includes("/rest/v1/blog_posts?id=eq.post-1") && init?.method === "PATCH") {
        patch = JSON.parse(init.body as string) as Record<string, unknown>;
        return json([{ ...POST_ROW, ...patch }]);
      }
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-1",
      authed({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content_md: w600 }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(patch?.reading_minutes).toBe(3);
    expect(patch?.updated_at).toBeTruthy();
  });

  it('publish_at "" is an explicit clear — the PATCH nulls the schedule', async () => {
    let patch: Record<string, unknown> | undefined;
    mockSupabase((url, init) => {
      if (url.includes("/rest/v1/blog_posts?id=eq.post-1&deleted_at=is.null&select=status,slug")) {
        return json([{ status: "draft", slug: "scheduled-post" }]);
      }
      if (url.includes("/rest/v1/blog_posts?id=eq.post-1") && init?.method === "PATCH") {
        patch = JSON.parse(init.body as string) as Record<string, unknown>;
        return json([{ ...POST_ROW, ...patch }]);
      }
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-1",
      authed({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ publish_at: "" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(patch?.publish_at).toBeNull();
  });

  it("publishing with publish_at explicitly null stamps now (review P2)", async () => {
    let patch: Record<string, unknown> | undefined;
    mockSupabase((url, init) => {
      if (url.includes("/rest/v1/blog_posts?id=eq.post-1&deleted_at=is.null&select=status,slug")) {
        return json([{ status: "draft", slug: "ready-post", content_md: "Body." }]);
      }
      if (url.includes("/rest/v1/blog_posts?id=eq.post-1") && init?.method === "PATCH") {
        patch = JSON.parse(init.body as string) as Record<string, unknown>;
        return json([{ ...POST_ROW, ...patch }]);
      }
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-1",
      authed({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "published", publish_at: null }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(patch?.status).toBe("published");
    expect(typeof patch?.publish_at).toBe("string");
    expect(patch?.publish_at).not.toBeNull();
  });
});

describe("DELETE /api/v1/admin/posts/:id", () => {
  it("soft-deletes once, then 404 on repeat", async () => {
    let deleted = false;
    mockSupabase((url, init) => {
      if (
        url.includes("/rest/v1/blog_posts?id=eq.post-1&deleted_at=is.null") &&
        init?.method === "PATCH"
      ) {
        if (deleted) return json([]);
        deleted = true;
        return json([{ ...POST_ROW, deleted_at: new Date().toISOString() }]);
      }
      return identityOk(url);
    });
    const first = await app.request(
      "/api/v1/admin/posts/post-1",
      authed({ method: "DELETE" }),
      BINDINGS,
    );
    expect(first.status).toBe(200);
    const body = (await first.json()) as { data: { deleted: boolean } };
    expect(body.data.deleted).toBe(true);
    const second = await app.request(
      "/api/v1/admin/posts/post-1",
      authed({ method: "DELETE" }),
      BINDINGS,
    );
    expect(second.status).toBe(404);
  });
});

describe("POST /api/v1/admin/media", () => {
  it("rejects a missing filename", async () => {
    mockSupabase(identityOk);
    const res = await app.request(
      "/api/v1/admin/media",
      authed({
        method: "POST",
        headers: { "content-type": "image/png" },
        body: new Uint8Array([1]),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
  });

  it("rejects SVG (stored-XSS vector)", async () => {
    mockSupabase(identityOk);
    const res = await app.request(
      "/api/v1/admin/media?filename=x.svg",
      authed({
        method: "POST",
        headers: { "content-type": "image/svg+xml" },
        body: new Uint8Array([1]),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("SVG");
  });

  it("rejects bytes that do not match the declared image type (magic-byte check)", async () => {
    mockSupabase(identityOk);
    const res = await app.request(
      "/api/v1/admin/media?filename=evil.png&alt=decoy",
      authed({
        method: "POST",
        headers: { "content-type": "image/png" },
        // text masquerading as a PNG — no PNG signature
        body: new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e]),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(415);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("does not match");
  });

  it("accepts each allowed type by its real signature", async () => {
    const cases: Array<{ mime: string; bytes: number[] }> = [
      { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
      { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff, 0xe0] },
      { mime: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] },
      {
        mime: "image/webp",
        bytes: [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50],
      },
    ];
    for (const { mime, bytes } of cases) {
      let stored = false;
      mockSupabase((url, init) => {
        if (url.includes("/storage/v1/object/media/")) return json({ Key: "x" }, 200);
        if (url.includes("/rest/v1/media") && (init?.method ?? "GET") === "POST") {
          stored = true;
          return json([{ id: "m" }], 201);
        }
        return identityOk(url);
      });
      const res = await app.request(
        `/api/v1/admin/media?filename=ok&alt=alt text`,
        authed({ method: "POST", headers: { "content-type": mime }, body: new Uint8Array(bytes) }),
        BINDINGS,
      );
      expect(res.status).toBe(201);
      expect(stored).toBe(true);
    }
  });

  it("requires alt text", async () => {
    mockSupabase(identityOk);
    const res = await app.request(
      "/api/v1/admin/media?filename=no-alt.png",
      authed({
        method: "POST",
        headers: { "content-type": "image/png" },
        body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("alt");
  });

  it("rejects oversized bodies", async () => {
    mockSupabase(identityOk);
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    const res = await app.request(
      "/api/v1/admin/media?filename=big.png",
      authed({ method: "POST", headers: { "content-type": "image/png" }, body: big }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("5 MB");
  });

  it("uploads to storage, records the row and returns the public URL", async () => {
    let uploadPath = "";
    mockSupabase((url, init) => {
      if (url.includes("/storage/v1/object/media/")) {
        uploadPath = url.split("/storage/v1/object/media/")[1] ?? "";
        return json({ Key: uploadPath }, 200);
      }
      if (url.includes("/rest/v1/media") && init?.method === "POST") {
        return json([{ id: "media-1" }], 201);
      }
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/media?filename=Chart%20Image.png&alt=chart",
      authed({
        method: "POST",
        headers: { "content-type": "image/png" },
        body: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { url: string; path: string } };
    expect(body.data.url).toContain("/storage/v1/object/public/media/");
    expect(body.data.path).toBe(uploadPath);
    expect(body.data.path).toMatch(/^20\d\d-\d\d\/.+\.png$/);
    expect(body.data.path).toContain("chart-image");
  });

  it("creates a missing bucket and retries the upload once", async () => {
    let uploads = 0;
    let bucketsCreated = 0;
    mockSupabase((url, init) => {
      if (url.includes("/storage/v1/object/media/")) {
        uploads += 1;
        return uploads === 1
          ? new Response("bucket not found", { status: 404 })
          : json({ Key: "x" }, 200);
      }
      if (url.includes("/storage/v1/bucket") && init?.method === "POST") {
        bucketsCreated += 1;
        return json({ name: "media" }, 200);
      }
      if (url.includes("/rest/v1/media")) return json([{ id: "media-2" }], 201);
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/media?filename=first.png&alt=first upload",
      authed({
        method: "POST",
        headers: { "content-type": "image/png" },
        body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    expect(bucketsCreated).toBe(1);
    expect(uploads).toBe(2);
  });
});

describe("GET /api/v1/admin/posts — phase-3 list semantics", () => {
  const LIST_URL = "/rest/v1/blog_posts?select=";

  it("sort whitelist: known column+order pass, unknown falls back to updated_at.desc", async () => {
    let seen = "";
    mockSupabase((url) => {
      if (url.includes(LIST_URL)) {
        seen = url;
        return json([], 200, { "content-range": "*/0" });
      }
      return identityOk(url);
    });
    await app.request("/api/v1/admin/posts?sort=title&order=asc", authed(), BINDINGS);
    expect(decodeURIComponent(seen)).toContain("order=title.asc,id.asc");

    seen = "";
    await app.request("/api/v1/admin/posts?sort=evil_column", authed(), BINDINGS);
    expect(decodeURIComponent(seen)).toContain("order=updated_at.desc,id.asc");

    seen = "";
    await app.request("/api/v1/admin/posts?sort=publish_at&order=asc", authed(), BINDINGS);
    expect(decodeURIComponent(seen)).toContain("order=publish_at.asc.nullslast,id.asc");
  });

  it("deleted=true is the Trash view (deleted_at=not.is.null)", async () => {
    let seen = "";
    mockSupabase((url) => {
      if (url.includes(LIST_URL)) {
        seen = url;
        return json([], 200, { "content-range": "*/0" });
      }
      return identityOk(url);
    });
    await app.request("/api/v1/admin/posts?deleted=true", authed(), BINDINGS);
    expect(seen).toContain("deleted_at=not.is.null");
  });

  it("lang and category_id (UUID-checked) pass through as filters", async () => {
    let seen = "";
    mockSupabase((url) => {
      if (url.includes(LIST_URL)) {
        seen = url;
        return json([], 200, { "content-range": "*/0" });
      }
      return identityOk(url);
    });
    const uuid = "aaaaaaa2-0000-4000-8000-000000000002";
    await app.request(`/api/v1/admin/posts?lang=hi&category_id=${uuid}`, authed(), BINDINGS);
    expect(seen).toContain("lang=eq.hi");
    expect(seen).toContain(`category_id=eq.${uuid}`);

    seen = "";
    await app.request("/api/v1/admin/posts?category_id=not-a-uuid", authed(), BINDINGS);
    expect(seen).not.toContain("category_id=eq.");
  });

  it("manual-joins category + author names (no PostgREST embed, [R1])", async () => {
    mockSupabase((url) => {
      if (url.includes(LIST_URL)) {
        return json(
          [
            {
              id: "p-1",
              slug: "with-both",
              title: "Both",
              category_id: "cat-1",
              author_id: "user-9",
            },
            { id: "p-2", slug: "with-none", title: "None", category_id: null, author_id: null },
          ],
          200,
          { "content-range": "0-1/2" },
        );
      }
      if (url.includes("blog_categories?id=in.(cat-1)")) {
        return json([{ id: "cat-1", slug: "basics", name: "Basics" }]);
      }
      if (url.includes("admin_users?user_id=in.(user-9)")) {
        return json([{ user_id: "user-9", display_name: "Pandit Ji" }]);
      }
      return identityOk(url);
    });
    const res = await app.request("/api/v1/admin/posts", authed(), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { posts: Array<Record<string, unknown>> };
    };
    expect(body.data.posts[0]?.category).toEqual({ name: "Basics", slug: "basics" });
    expect(body.data.posts[0]?.author).toEqual({ display_name: "Pandit Ji" });
    expect(body.data.posts[1]?.category).toBeNull();
    expect(body.data.posts[1]?.author).toBeNull();
  });

  it("create rejects an out-of-whitelist lang ([R2])", async () => {
    mockSupabase(identityOk);
    const res = await app.request(
      "/api/v1/admin/posts",
      authed({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "T", content_md: "B", lang: "fr" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { details: Array<{ field: string }> } };
    expect(body.error.details[0]?.field).toBe("lang");
  });

  it("create persists an explicit lang", async () => {
    let row: Record<string, unknown> | undefined;
    mockSupabase((url, init) => {
      if (url.includes("/rest/v1/blog_posts?slug=eq.")) return json([]);
      if (url.includes("/rest/v1/blog_posts") && init?.method === "POST") {
        row = JSON.parse(init.body as string) as Record<string, unknown>;
        return json([{ ...POST_ROW, ...row }], 201);
      }
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts",
      authed({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Namaste", content_md: "Body", lang: "hi" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    expect(row?.lang).toBe("hi");
  });

  it("PUT published→draft without explicit publish_at clears the stale schedule ([R3])", async () => {
    let patch: Record<string, unknown> | undefined;
    mockSupabase((url, init) => {
      if (url.includes("/rest/v1/blog_posts?id=eq.post-1&deleted_at=is.null&select=status,slug")) {
        return json([{ status: "published", slug: "published-post" }]);
      }
      if (url.includes("/rest/v1/blog_posts?id=eq.post-1") && init?.method === "PATCH") {
        patch = JSON.parse(init.body as string) as Record<string, unknown>;
        return json([{ ...POST_ROW, ...patch }]);
      }
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-1",
      authed({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "draft" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(patch?.status).toBe("draft");
    expect(patch?.publish_at).toBeNull();
  });
});

describe("bilingual redesign — admin post routes", () => {
  const preRead: Handler = (url) => {
    if (url.includes("/rest/v1/blog_posts?id=eq.post-hi&deleted_at=is.null&select=")) {
      return json([{ status: "draft", slug: "namaste", lang: "hi", content_md: "" }]);
    }
    if (url.includes("/rest/v1/blog_posts?id=eq.post-en-empty&deleted_at=is.null&select=")) {
      return json([{ status: "draft", slug: "welcome", lang: "en", content_md: "" }]);
    }
    return undefined;
  };

  it("PUT: publishing an empty-body HI post → 422 hindi_body_required, nothing written", async () => {
    let patched = false;
    mockSupabase((url, init) => {
      const pre = preRead(url);
      if (pre) return pre;
      if (url.includes("blog_posts?id=eq.post-hi") && init?.method === "PATCH") patched = true;
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-hi",
      authed({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "published" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("hindi_body_required");
    expect(patched).toBe(false);
  });

  it("PUT: publishing an empty-body EN post (status-only flip) → 400 content_required", async () => {
    let patched = false;
    mockSupabase((url, init) => {
      const pre = preRead(url);
      if (pre) return pre;
      if (url.includes("blog_posts?id=eq.post-en-empty") && init?.method === "PATCH")
        patched = true;
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-en-empty",
      authed({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "published" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("content_required");
    expect(patched).toBe(false);
  });

  it("PUT: publishing an HI post WITH content succeeds", async () => {
    let patch: Record<string, unknown> | undefined;
    mockSupabase((url, init) => {
      const pre = preRead(url);
      if (pre) return pre;
      if (url.includes("blog_posts?id=eq.post-hi") && init?.method === "PATCH") {
        patch = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return json([{ id: "post-hi" }]);
      }
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-hi",
      authed({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "published", content_md: "हिंदी कंटेंट" }),
      }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(patch?.status).toBe("published");
    expect(typeof patch?.publish_at).toBe("string"); // first publish stamps the date
    expect(patch?.reading_minutes).toBe(1); // recomputed from the new content
  });

  it("PUT: clearing content on an HI DRAFT is allowed; on a published EN post it 400s", async () => {
    mockSupabase((url, init) => {
      const pre = preRead(url);
      if (pre) return pre;
      if (url.includes("blog_posts?id=eq.post-hi") && init?.method === "PATCH") {
        return json([{ id: "post-hi" }]);
      }
      if (url.includes("/rest/v1/blog_posts?id=eq.post-en&deleted_at=is.null&select=")) {
        return json([{ status: "published", slug: "hello", lang: "en", content_md: "Body." }]);
      }
      return identityOk(url);
    });
    const draftClear = await app.request(
      "/api/v1/admin/posts/post-hi",
      authed({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content_md: "" }),
      }),
      BINDINGS,
    );
    expect(draftClear.status).toBe(200);

    const publishedClear = await app.request(
      "/api/v1/admin/posts/post-en",
      authed({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content_md: "" }),
      }),
      BINDINGS,
    );
    expect(publishedClear.status).toBe(400);
    const body = (await publishedClear.json()) as {
      error: { details: Array<{ field: string }> };
    };
    expect(body.error.details.some((d) => d.field === "content_md")).toBe(true);
  });

  it("listing sweep promotes due drafts with content but SKIPS empty-body drafts in ANY language", async () => {
    let patchedUrl = "";
    mockSupabase((url, init) => {
      if (url.includes("/rest/v1/blog_posts?status=eq.draft&publish_at=lte.")) {
        return json([
          { id: "due-en", lang: "en", content_md: "Body." },
          { id: "due-en-empty", lang: "en", content_md: "   " },
          { id: "due-hi-empty", lang: "hi", content_md: "" },
          { id: "due-hi-full", lang: "hi", content_md: "कंटेंट" },
        ]);
      }
      if (url.includes("blog_posts?id=in.(") && init?.method === "PATCH") {
        patchedUrl = url;
        return json([]);
      }
      if (url.includes("/rest/v1/blog_posts?")) return json([], 200, { "content-range": "0-0/0" });
      return identityOk(url);
    });
    const res = await app.request("/api/v1/admin/posts", authed(), BINDINGS);
    expect(res.status).toBe(200);
    expect(decodeURIComponent(patchedUrl)).toContain("due-en");
    expect(decodeURIComponent(patchedUrl)).toContain("due-hi-full");
    expect(decodeURIComponent(patchedUrl)).not.toContain("due-hi-empty");
    expect(decodeURIComponent(patchedUrl)).not.toContain("due-en-empty");
  });

  it("create-translation: HI draft inherits image/category/author, NULLS publish_at, pairs the group", async () => {
    const GROUP = "11111111-1111-4111-8111-111111111111";
    const inserts: Array<Record<string, unknown>> = [];
    let sourcePatched = false;
    mockSupabase((url, init) => {
      if (
        url.includes(
          "/rest/v1/blog_posts?id=eq.post-1&deleted_at=is.null&select=id,slug,title,lang",
        )
      ) {
        return json([
          {
            id: "post-1",
            slug: "hello-world",
            title: "Hello World",
            lang: "en",
            publish_at: "2026-11-01T00:00:00Z",
            category_id: "cat-1",
            featured_image_url: "https://vyotish.com/images/blog/x.jpg",
            alt_text: "alt text",
            author_name: "Team Vyotish",
            excerpt: "ex",
            seo_title: null,
            seo_description: null,
            translation_group_id: GROUP,
          },
        ]);
      }
      if (url.includes(`translation_group_id=eq.${GROUP}`)) return json([]);
      if (url.includes("/rest/v1/blog_posts?slug=eq.")) return json([]);
      if (url.includes("/rest/v1/blog_posts") && init?.method === "POST") {
        inserts.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return json([
          { id: "post-new", slug: "hello-world", lang: "hi", status: "draft", content_md: "" },
        ]);
      }
      if (url.includes("blog_posts?id=eq.post-1") && init?.method === "PATCH") sourcePatched = true;
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-1/create-translation",
      authed({ method: "POST" }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: Record<string, unknown> };
    expect(body.data.lang).toBe("hi");
    expect(body.data.status).toBe("draft");
    expect(body.data.source_id).toBe("post-1");
    const row = inserts[0] ?? {};
    expect(row.title).toBe("Hello World");
    expect(row.content_md).toBe("");
    expect(row.lang).toBe("hi");
    expect(row.status).toBe("draft");
    // no inherited publish_at: the source's past date would make this empty
    // draft immediately "due" for the sweep (empty drafts are sweep-skipped,
    // but a written body + past date must not auto-publish — the owner sets
    // the date when publishing)
    expect(row.publish_at).toBeNull();
    expect(row.category_id).toBe("cat-1");
    expect(row.featured_image_url).toBe("https://vyotish.com/images/blog/x.jpg");
    expect(row.alt_text).toBe("alt text");
    expect(row.author_name).toBe("Team Vyotish");
    expect(row.translation_group_id).toBe(GROUP);
    expect(row.reading_minutes).toBeNull();
    expect(sourcePatched).toBe(false); // source already carried a group
  });

  it("create-translation: 409 + sibling pointer when the translation already exists", async () => {
    const GROUP = "11111111-1111-4111-8111-111111111111";
    let inserted = false;
    mockSupabase((url, init) => {
      if (
        url.includes(
          "/rest/v1/blog_posts?id=eq.post-1&deleted_at=is.null&select=id,slug,title,lang",
        )
      ) {
        return json([
          {
            id: "post-1",
            slug: "hello-world",
            title: "Hello World",
            lang: "en",
            translation_group_id: GROUP,
          },
        ]);
      }
      if (url.includes(`translation_group_id=eq.${GROUP}`)) {
        return json([{ id: "post-hi", slug: "नमस्ते-दुनिया" }]);
      }
      if (url.includes("/rest/v1/blog_posts") && init?.method === "POST") inserted = true;
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-1/create-translation",
      authed({ method: "POST" }),
      BINDINGS,
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as {
      error: { code: string; sibling: { id: string; slug: string } };
    };
    expect(body.error.code).toBe("conflict");
    expect(body.error.sibling.id).toBe("post-hi");
    expect(inserted).toBe(false);
  });

  it("create-translation: legacy post without a group gets a fresh group on both rows", async () => {
    const inserts: Array<Record<string, unknown>> = [];
    let sourcePatched = false;
    mockSupabase((url, init) => {
      if (
        url.includes(
          "/rest/v1/blog_posts?id=eq.post-1&deleted_at=is.null&select=id,slug,title,lang",
        )
      ) {
        return json([
          {
            id: "post-1",
            slug: "hello-world",
            title: "नमस्ते दुनिया",
            lang: "en",
            translation_group_id: null,
          },
        ]);
      }
      if (url.includes("translation_group_id=eq.")) return json([]);
      if (url.includes("/rest/v1/blog_posts?slug=eq.")) return json([]);
      if (url.includes("/rest/v1/blog_posts") && init?.method === "POST") {
        inserts.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return json([{ id: "post-new" }]);
      }
      if (url.includes("blog_posts?id=eq.post-1") && init?.method === "PATCH") sourcePatched = true;
      return identityOk(url);
    });
    const res = await app.request(
      "/api/v1/admin/posts/post-1/create-translation",
      authed({ method: "POST" }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    expect(sourcePatched).toBe(true);
    const row = inserts[0] ?? {};
    const group = row.translation_group_id as string;
    expect(group).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.slug).toBe("नमस्ते-दुनिया"); // unicode slug from the Devanagari title
  });
});
