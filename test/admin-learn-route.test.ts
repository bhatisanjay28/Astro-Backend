import { afterEach, describe, expect, it, mock } from "bun:test";
import app from "../src/app";
import { hasLearnBody, validateLearnInput, validateLearnPublishable } from "../src/lib/learn";

/**
 * Unit + route tests for Story S27 Admin Learn CMS:
 * - Domain helpers: validation, XSS scrubbing, HI highlight-only publish vs EN publish guard
 * - CRUD: list/filter/sibling join, create (per-lang slug uniqueness), get, update, bulk
 * - Lifecycle: soft delete, restore (with slug collision safety), purge (super_admin + trashed only)
 * - Translation pairing: create-translation prefers exact same slug & returns 409 if sibling exists
 * - RBAC: viewer 403, content_editor allowed, admin blocked from purge
 */

const BINDINGS = {
  SUPABASE_URL: "https://fake-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
  RATE_LIMIT_DISABLED: "1",
};

const originalFetch = globalThis.fetch;

function fakeJwt(sub = "user-1"): string {
  const b64 = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${b64({ alg: "HS256" })}.${b64({ sub, aal: "aal1" })}.sig`;
}

const authed = (init: RequestInit = {}, sub = "user-1"): RequestInit => ({
  ...init,
  headers: { Authorization: `Bearer ${fakeJwt(sub)}`, ...(init.headers ?? {}) },
});

const jsonReq = (method: string, body: unknown, sub = "user-1"): RequestInit =>
  authed(
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    sub,
  );

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

type Handler = (url: string, init?: RequestInit) => Response | undefined;

function mockSupabase(role: string, handler: Handler) {
  globalThis.fetch = mock(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (!url.includes("fake-project.supabase.co")) {
      return new Response("unmocked", { status: 599 });
    }
    if (url.includes("/auth/v1/user")) return json({ id: "user-1", email: "editor@vyotish.com" });
    if (url.includes("/rest/v1/admin_users")) {
      return json([{ user_id: "user-1", email: "editor@vyotish.com", role, is_active: true }]);
    }
    if (url.includes("/rest/v1/audit_log") && init?.method === "POST") {
      return new Response(null, { status: 201 });
    }
    const out = handler(url, init ?? {});
    return out ?? new Response("unmocked upstream: " + url, { status: 599 });
  }) as unknown as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const GROUP_1 = "c1a7e001-4b2d-4e8f-9a01-5f6c7d8e9001";

describe("learn domain helpers", () => {
  it("computes hasLearnBody accurately", () => {
    expect(hasLearnBody("")).toBe(false);
    expect(hasLearnBody("   \n\t ")).toBe(false);
    expect(hasLearnBody(null)).toBe(false);
    expect(hasLearnBody("# Heading")).toBe(true);
  });

  it("allows publishing HI with highlight-only, rejects HI with neither, rejects EN with empty body", () => {
    expect(validateLearnPublishable("hi", "published", "हिंदी सारांश", "")).toBeNull();
    expect(validateLearnPublishable("hi", "published", "", "कुछ लेख सामग्री")).toBeNull();
    expect(validateLearnPublishable("hi", "published", "   ", "   ")?.code).toBe(
      "highlight_or_content_required",
    );
    expect(validateLearnPublishable("en", "published", "English highlight", "")?.code).toBe(
      "content_required",
    );
    expect(validateLearnPublishable("en", "draft", "", "")).toBeNull();
  });

  it("scrubs scriptable HTML from content_md on save", () => {
    const res = validateLearnInput(
      {
        title: "Safe Guide",
        content_md: 'Hello <script>alert(1)</script><a href="javascript:evil()">x</a>',
      },
      "create",
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(String(res.fields.content_md)).not.toContain("<script>");
      expect(String(res.fields.content_md)).not.toContain("javascript:");
    }
  });
});

describe("RBAC on /api/v1/admin/learn", () => {
  it("blocks viewer with 403 and allows content_editor to read", async () => {
    mockSupabase("viewer", () => json([]));
    const denied = await app.request("/api/v1/admin/learn", authed(), BINDINGS);
    expect(denied.status).toBe(403);

    mockSupabase("content_editor", (url) => {
      if (url.includes("/rest/v1/learn_articles?")) {
        return json([], 200, { "content-range": "*/0" });
      }
      return undefined;
    });
    const ok = await app.request("/api/v1/admin/learn", authed(), BINDINGS);
    expect(ok.status).toBe(200);
  });
});

describe("GET /api/v1/admin/learn", () => {
  it("lists articles with filters, attaches sibling summary and has_body", async () => {
    const seen: string[] = [];
    mockSupabase("content_editor", (url) => {
      seen.push(url);
      if (url.includes("translation_group_id=in.")) {
        return json([
          {
            id: UUID_2,
            slug: "the-12-rashis",
            lang: "hi",
            status: "published",
            content_md: "",
            translation_group_id: GROUP_1,
          },
        ]);
      }
      if (url.includes("/rest/v1/learn_articles?")) {
        return json(
          [
            {
              id: UUID_1,
              slug: "the-12-rashis",
              lang: "en",
              translation_group_id: GROUP_1,
              title: "The 12 Rashis",
              description: "Highlight",
              content_md: "Body text",
              sort_order: 1,
              status: "published",
            },
          ],
          200,
          { "content-range": "0-0/1" },
        );
      }
      return undefined;
    });

    const res = await app.request(
      "/api/v1/admin/learn?lang=en&status=published&q=rashis",
      authed(),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(seen[0]).toContain("lang=eq.en");
    expect(seen[0]).toContain("status=eq.published");
    expect(seen[0]).toContain("deleted_at=is.null");
    expect(decodeURIComponent(seen[0] ?? "")).toContain("title=ilike.%rashis%");

    const body = (await res.json()) as {
      data: {
        articles: Array<{
          has_body: boolean;
          sibling: {
            id: string;
            slug: string;
            lang: string;
            status: string;
            has_body: boolean;
          } | null;
        }>;
      };
    };
    expect(body.data.articles[0]?.has_body).toBe(true);
    expect(body.data.articles[0]?.sibling).toEqual({
      id: UUID_2,
      slug: "the-12-rashis",
      lang: "hi",
      status: "published",
      has_body: false,
    });
  });
});

describe("POST /api/v1/admin/learn", () => {
  it("allows creating a published HI highlight-only article with the same slug as EN", async () => {
    let inserted: Record<string, unknown> | undefined;
    mockSupabase("admin", (url, init) => {
      if (url.includes("slug=eq.the-12-rashis") && url.includes("lang=eq.hi")) {
        // EN has this slug, HI does not → per-lang uniqueness passes
        return json([]);
      }
      if (url.endsWith("/rest/v1/learn_articles") && init?.method === "POST") {
        inserted = JSON.parse(init.body as string) as Record<string, unknown>;
        return json([{ id: UUID_2, ...inserted }], 201);
      }
      return undefined;
    });

    const res = await app.request(
      "/api/v1/admin/learn",
      jsonReq("POST", {
        title: "12 राशियाँ",
        slug: "the-12-rashis",
        lang: "hi",
        status: "published",
        description: "वैदिक ज्योतिष की बारह राशियाँ।",
        content_md: "",
        sort_order: 1,
      }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    expect(inserted?.slug).toBe("the-12-rashis");
    expect(inserted?.reading_minutes).toBeNull();
    const body = (await res.json()) as { data: { has_body: boolean } };
    expect(body.data.has_body).toBe(false);
  });

  it("rejects creating a published EN article with an empty body", async () => {
    mockSupabase("admin", () => json([]));
    const res = await app.request(
      "/api/v1/admin/learn",
      jsonReq("POST", {
        title: "Empty English",
        lang: "en",
        status: "published",
        description: "Has highlight only",
        content_md: "",
      }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("content_required");
  });
});

describe("PUT /api/v1/admin/learn/:id", () => {
  it("recalculates reading_minutes when HI highlight-only gains body content", async () => {
    let patched: Record<string, unknown> | undefined;
    mockSupabase("content_editor", (url, init) => {
      if (url.includes(`id=eq.${UUID_2}`) && (!init?.method || init.method === "GET")) {
        return json([
          {
            status: "published",
            slug: "the-12-rashis",
            lang: "hi",
            description: "सारांश",
            content_md: "",
          },
        ]);
      }
      if (url.includes(`id=eq.${UUID_2}`) && init?.method === "PATCH") {
        patched = JSON.parse(init.body as string) as Record<string, unknown>;
        return json([{ id: UUID_2, slug: "the-12-rashis", lang: "hi", ...patched }]);
      }
      return undefined;
    });

    const res = await app.request(
      `/api/v1/admin/learn/${UUID_2}`,
      jsonReq("PUT", { content_md: "## परिचय\n\nयह विस्तृत हिंदी लेख है।" }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(patched?.reading_minutes).toBe(1);
    const body = (await res.json()) as { data: { has_body: boolean } };
    expect(body.data.has_body).toBe(true);
  });

  it("rejects invalid archived → draft transition", async () => {
    mockSupabase("admin", (url) => {
      if (url.includes(`id=eq.${UUID_1}`)) {
        return json([
          {
            status: "archived",
            slug: "the-12-rashis",
            lang: "en",
            description: "desc",
            content_md: "body",
          },
        ]);
      }
      return undefined;
    });
    const res = await app.request(
      `/api/v1/admin/learn/${UUID_1}`,
      jsonReq("PUT", { status: "draft" }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
  });
});

describe("POST /api/v1/admin/learn/:id/create-translation", () => {
  it("creates HI twin keeping the exact same slug and links translation_group_id", async () => {
    let inserted: Record<string, unknown> | undefined;
    let linkedSource = false;
    mockSupabase("content_editor", (url, init) => {
      if (url.includes(`id=eq.${UUID_1}`) && (!init?.method || init.method === "GET")) {
        return json([
          {
            id: UUID_1,
            slug: "yogas-explained",
            title: "Yogas Explained",
            description: "Major planetary yogas.",
            lang: "en",
            sort_order: 8,
            translation_group_id: null,
          },
        ]);
      }
      if (url.includes("translation_group_id=eq.") && url.includes("lang=eq.hi")) {
        return json([]);
      }
      if (url.includes("slug=eq.yogas-explained") && url.includes("lang=eq.hi")) {
        return json([]);
      }
      if (url.endsWith("/rest/v1/learn_articles") && init?.method === "POST") {
        inserted = JSON.parse(init.body as string) as Record<string, unknown>;
        return json([{ id: UUID_2, ...inserted }], 201);
      }
      if (url.includes(`id=eq.${UUID_1}`) && init?.method === "PATCH") {
        linkedSource = true;
        return new Response(null, { status: 204 });
      }
      return undefined;
    });

    const res = await app.request(
      `/api/v1/admin/learn/${UUID_1}/create-translation`,
      authed({ method: "POST" }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    expect(inserted?.slug).toBe("yogas-explained");
    expect(inserted?.lang).toBe("hi");
    expect(inserted?.status).toBe("draft");
    expect(inserted?.content_md).toBe("");
    expect(linkedSource).toBe(true);
  });

  it("returns 409 with sibling pointer when translation already exists", async () => {
    mockSupabase("content_editor", (url) => {
      if (url.includes(`id=eq.${UUID_1}`)) {
        return json([
          {
            id: UUID_1,
            slug: "the-12-rashis",
            title: "The 12 Rashis",
            description: "Highlight",
            lang: "en",
            sort_order: 1,
            translation_group_id: GROUP_1,
          },
        ]);
      }
      if (url.includes(`translation_group_id=eq.${GROUP_1}`)) {
        return json([{ id: UUID_2, slug: "the-12-rashis", lang: "hi", status: "published" }]);
      }
      return undefined;
    });

    const res = await app.request(
      `/api/v1/admin/learn/${UUID_1}/create-translation`,
      authed({ method: "POST" }),
      BINDINGS,
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { sibling: { id: string } } };
    expect(body.error.sibling.id).toBe(UUID_2);
  });
});

describe("DELETE / restore / bulk on /api/v1/admin/learn", () => {
  it("soft-deletes, restores to draft, and enforces super_admin + trashed-only on purge", async () => {
    mockSupabase("admin", (url, init) => {
      if (url.includes(`id=eq.${UUID_1}`) && init?.method === "PATCH") {
        return json([{ id: UUID_1 }]);
      }
      return undefined;
    });
    const trashed = await app.request(
      `/api/v1/admin/learn/${UUID_1}`,
      authed({ method: "DELETE" }),
      BINDINGS,
    );
    expect(trashed.status).toBe(200);

    // admin cannot purge (403)
    const deniedPurge = await app.request(
      `/api/v1/admin/learn/${UUID_1}?purge=true`,
      authed({ method: "DELETE" }),
      BINDINGS,
    );
    expect(deniedPurge.status).toBe(403);

    // super_admin cannot purge live row (409)
    mockSupabase("super_admin", (url) => {
      if (url.includes(`id=eq.${UUID_1}`)) return json([{ id: UUID_1, deleted_at: null }]);
      return undefined;
    });
    const livePurge = await app.request(
      `/api/v1/admin/learn/${UUID_1}?purge=true`,
      authed({ method: "DELETE" }),
      BINDINGS,
    );
    expect(livePurge.status).toBe(409);

    // super_admin purges trashed row (200)
    mockSupabase("super_admin", (url, init) => {
      if (url.includes(`id=eq.${UUID_1}`) && (!init?.method || init.method === "GET")) {
        return json([{ id: UUID_1, slug: "old", deleted_at: "2026-12-02T00:00:00Z" }]);
      }
      if (url.includes(`id=eq.${UUID_1}`) && init?.method === "DELETE") {
        return json([{ id: UUID_1 }]);
      }
      return undefined;
    });
    const purged = await app.request(
      `/api/v1/admin/learn/${UUID_1}?purge=true`,
      authed({ method: "DELETE" }),
      BINDINGS,
    );
    expect(purged.status).toBe(200);

    // restore suffixes slug on collision
    let restoredPatch: Record<string, unknown> | undefined;
    mockSupabase("admin", (url, init) => {
      if (url.includes("deleted_at=not.is.null")) {
        return json([{ id: UUID_1, status: "published", slug: "the-12-rashis", lang: "en" }]);
      }
      if (url.includes("slug=eq.the-12-rashis&") && url.includes("deleted_at=is.null")) {
        return json([{ id: "other" }]);
      }
      if (url.includes("slug=eq.the-12-rashis-2&")) {
        return json([]);
      }
      if (url.includes(`id=eq.${UUID_1}`) && init?.method === "PATCH") {
        restoredPatch = JSON.parse(init.body as string) as Record<string, unknown>;
        return json([{ id: UUID_1 }]);
      }
      return undefined;
    });
    const restored = await app.request(
      `/api/v1/admin/learn/${UUID_1}/restore`,
      authed({ method: "POST" }),
      BINDINGS,
    );
    expect(restored.status).toBe(200);
    expect(restoredPatch?.slug).toBe("the-12-rashis-2");
    expect(restoredPatch?.status).toBe("draft");
  });

  it("bulk publish honors HI highlight-only while rejecting EN empty body per-row", async () => {
    mockSupabase("admin", (url, init) => {
      if (url.includes("id=in.")) {
        return json([
          {
            id: UUID_1,
            status: "draft",
            slug: "en-empty",
            title: "EN Empty",
            lang: "en",
            description: "highlight",
            content_md: "",
          },
          {
            id: UUID_2,
            status: "draft",
            slug: "hi-highlight",
            title: "HI Highlight",
            lang: "hi",
            description: "सारांश",
            content_md: "",
          },
        ]);
      }
      if (url.includes(`id=eq.${UUID_2}`) && init?.method === "PATCH") {
        return new Response(null, { status: 204 });
      }
      return undefined;
    });

    const res = await app.request(
      "/api/v1/admin/learn/bulk",
      jsonReq("POST", { action: "publish", ids: [UUID_1, UUID_2] }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { results: Array<{ id: string; ok: boolean; error?: string }> };
    };
    expect(body.data.results[0]).toMatchObject({ id: UUID_1, ok: false });
    expect(body.data.results[0]?.error).toContain("content_required");
    expect(body.data.results[1]).toEqual({ id: UUID_2, ok: true });
  });
});
