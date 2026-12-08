import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import app from "../src/app";
import { checkPanchangWarmHealth, warmPanchangCache } from "../src/cron";
import { expectedKeys, runHoroscopeWatchdog } from "../src/horoscope/watchdog";
import { invalidateAdminAuthCache, resolveAdmin } from "../src/lib/admin-auth";
import { publicGetRateLimitExceeded } from "../src/lib/rate-limit";
import { safeQuery } from "../src/lib/safe-query";
import { fetchWithTimeout } from "../src/lib/supabase";
import { resetTurnstileWarnForTest, verifyTurnstile } from "../src/lib/turnstile";

const originalFetch = globalThis.fetch;
const workerGlobal = globalThis as typeof globalThis & { caches?: unknown };
const originalCaches = workerGlobal.caches;

afterEach(() => {
  globalThis.fetch = originalFetch;
  workerGlobal.caches = originalCaches;
  resetTurnstileWarnForTest();
});

function makeJwt(payload: Record<string, unknown>): string {
  const b64 = (v: unknown) =>
    Buffer.from(JSON.stringify(v))
      .toString("base64")
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}.sig`;
}

const TEST_ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-test-key",
  RATE_LIMIT_DISABLED: "true",
};

describe("AUD-020: safeQuery sanitization + blog ?q=", () => {
  it("replaces PostgREST / LIKE metacharacters with spaces, strips control chars, and caps length at 80", () => {
    expect(safeQuery("  vedic\u0000(astro),*%\\test\u007f  ")).toBe("vedic astro     test");
    expect(safeQuery("a".repeat(120)).length).toBe(80);
    expect(safeQuery("ज्योतिष (कुंडली)")).toBe("ज्योतिष  कुंडली");
  });

  it("sanitizes /api/v1/blog/posts?q= before building PostgREST or= filter", async () => {
    let seenUrl = "";
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/rest/v1/blog_posts")) seenUrl = url;
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    const res = await app.request(
      "/api/v1/blog/posts?q=shani%2C(title.ilike.*x*)%25%5C",
      {},
      TEST_ENV,
    );
    expect(res.status).toBe(200);
    const parsed = new URL(seenUrl);
    expect(parsed.searchParams.get("or")).toBe(
      "(title.ilike.*shani  title.ilike. x*,excerpt.ilike.*shani  title.ilike. x*)",
    );
  });
});

describe("AUD-018: request message length limit", () => {
  it("rejects consultation and puja messages longer than 2000 characters with 400", async () => {
    const consultRes = await app.request(
      "/api/v1/requests/consultation",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test User",
          phone: "+919876543210",
          email: "user@example.com",
          topic: "Career guidance",
          message: "x".repeat(2001),
        }),
      },
      TEST_ENV,
    );
    expect(consultRes.status).toBe(400);
    const consultBody = (await consultRes.json()) as {
      error: { code: string; details?: string[] };
    };
    expect(consultBody.error.code).toBe("validation_error");
    expect(consultBody.error.details?.some((d) => d.includes("2000"))).toBe(true);

    const pujaRes = await app.request(
      "/api/v1/requests/puja",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test User",
          phone: "+919876543210",
          message: "x".repeat(2001),
        }),
      },
      TEST_ENV,
    );
    expect(pujaRes.status).toBe(400);
  });

  it("accepts a consultation message of exactly 2000 characters", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify([{ id: "req-1" }]), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch;

    const res = await app.request(
      "/api/v1/requests/consultation",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test User",
          phone: "+919876543210",
          email: "user@example.com",
          topic: "Career guidance",
          message: "a".repeat(2000),
        }),
      },
      TEST_ENV,
    );
    expect(res.status).toBe(201);
  });
});

describe("AUD-019: Turnstile unconfigured warning + /health exposure", () => {
  it("warns once when secret is absent outside development and stays quiet in development", async () => {
    const warns: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => warns.push(args.map(String).join(" "));
    try {
      expect(await verifyTurnstile(undefined, "1.2.3.4", undefined, "development")).toBe(true);
      expect(warns.length).toBe(0);

      expect(await verifyTurnstile(undefined, "1.2.3.4", undefined, "production")).toBe(true);
      expect(await verifyTurnstile(undefined, "1.2.3.4", undefined, "production")).toBe(true);
      expect(warns.length).toBe(1);
      expect(warns[0]).toContain("TURNSTILE_SECRET_KEY");
    } finally {
      console.warn = origWarn;
    }
  });

  it("exposes turnstile_configured on GET /health", async () => {
    const resOff = await app.request("/health", {}, { ENV: "production" });
    expect(resOff.status).toBe(200);
    const bodyOff = (await resOff.json()) as { data: { turnstile_configured: boolean } };
    expect(bodyOff.data.turnstile_configured).toBe(false);

    const resOn = await app.request(
      "/health",
      {},
      { ENV: "production", TURNSTILE_SECRET_KEY: "dummy-secret" },
    );
    const bodyOn = (await resOn.json()) as { data: { turnstile_configured: boolean } };
    expect(bodyOn.data.turnstile_configured).toBe(true);
  });
});

describe("AUD-015: Panchang date range clamp + lat/lng edge cache", () => {
  it("rejects out-of-range dates and months with 400 while allowing 1900..UTCFullYear+2", async () => {
    const tooEarly = await app.request(
      "/api/v1/panchang?lat=28.6139&lng=77.209&tz=Asia/Kolkata&date=1899-12-31",
      {},
      TEST_ENV,
    );
    expect(tooEarly.status).toBe(400);

    const futureYear = new Date().getUTCFullYear() + 3;
    const tooLate = await app.request(
      `/api/v1/panchang?lat=28.6139&lng=77.209&tz=Asia/Kolkata&date=${futureYear}-01-01`,
      {},
      TEST_ENV,
    );
    expect(tooLate.status).toBe(400);

    const badMonth = await app.request(
      `/api/v1/panchang/month?lat=28.6139&lng=77.209&tz=Asia/Kolkata&month=${futureYear}-05`,
      {},
      TEST_ENV,
    );
    expect(badMonth.status).toBe(400);

    const validBoundary = await app.request(
      "/api/v1/panchang?lat=28.6139&lng=77.209&tz=Asia/Kolkata&date=1900-06-15",
      {},
      TEST_ENV,
    );
    expect(validBoundary.status).toBe(200);
    expect(validBoundary.headers.get("Cache-Control")).toBe("public, max-age=3600");
  });

  it("edge-caches lat/lng panchang responses quantized to 0.1 degrees", async () => {
    const store = new Map<string, { clone(): unknown }>();
    workerGlobal.caches = {
      default: {
        async match(req: Request) {
          return store.get(req.url)?.clone();
        },
        async put(req: Request, res: { clone(): unknown }) {
          store.set(req.url, res.clone() as { clone(): unknown });
        },
      },
    };

    const first = await app.request(
      "/api/v1/panchang?lat=28.6139&lng=77.2090&tz=Asia/Kolkata&date=2025-11-20",
      {},
      TEST_ENV,
    );
    expect(first.status).toBe(200);
    expect(first.headers.get("Server-Timing")).toContain("MISS");
    expect(store.size).toBe(1);
    const cachedUrl = [...store.keys()][0] ?? "";
    expect(cachedUrl).toContain("lat=28.6");
    expect(cachedUrl).toContain("lng=77.2");

    // Nearby coordinate within the same 0.1° cell hits the edge cache.
    const second = await app.request(
      "/api/v1/panchang?lat=28.64&lng=77.24&tz=Asia/Kolkata&date=2025-11-20",
      {},
      TEST_ENV,
    );
    expect(second.status).toBe(200);
    expect(second.headers.get("Server-Timing")).toContain("HIT");
    expect(store.size).toBe(1);

    // Monthly lat/lng endpoint is cached too.
    const monthFirst = await app.request(
      "/api/v1/panchang/month?lat=-0.01&lng=0.02&tz=UTC&month=2025-11",
      {},
      TEST_ENV,
    );
    expect(monthFirst.status).toBe(200);
    expect(monthFirst.headers.get("Server-Timing")).toContain("MISS");
    const monthKey = [...store.keys()].find((u) => u.includes("/panchang/month")) ?? "";
    expect(monthKey).toContain("lat=0.0");
    expect(monthKey).toContain("lng=0.0");
  });
});

describe("AUD-014: Horoscope caching headers", () => {
  it("emits public max-age=300 SWR on fresh non-empty response and max-age=60 when empty", async () => {
    const todayKey = expectedKeys(new Date()).daily;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/rest/v1/horoscopes")) {
        return new Response(
          JSON.stringify([
            {
              sign: "aries",
              period: "daily",
              date_key: todayKey,
              lang: "en",
              overview: "Steady day ahead.",
              career: null,
              love: null,
              health: null,
              finance: null,
              lucky_number: 7,
              lucky_color: "Gold",
              lucky_time: null,
              mood: "Calm",
              summary: null,
              areas: null,
              lucky: null,
              remedy: null,
              transit_note: null,
              moon_nakshatra: null,
              panchang_cue: null,
              scores: null,
              meta: null,
              is_sample: false,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    const freshRes = await app.request("/api/v1/horoscope?period=daily&lang=en", {}, TEST_ENV);
    expect(freshRes.status).toBe(200);
    expect(freshRes.headers.get("Cache-Control")).toBe(
      "public, max-age=300, stale-while-revalidate=600",
    );

    globalThis.fetch = (async () =>
      new Response("[]", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch;
    const emptyRes = await app.request("/api/v1/horoscope?period=daily&lang=en", {}, TEST_ENV);
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.headers.get("Cache-Control")).toBe("public, max-age=60");
  });
});

describe("AUD-016: Public GET rate limiting", () => {
  it("invokes PUBLIC_GET_RATE_LIMIT edge binding and returns 429 on rejection", async () => {
    const keys: string[] = [];
    let allow = true;
    const limiter = {
      async limit({ key }: { key: string }) {
        keys.push(key);
        return { success: allow };
      },
    };
    globalThis.fetch = (async () =>
      new Response("[]", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch;

    const env = {
      SUPABASE_URL: "https://test.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-test-key",
      PUBLIC_GET_RATE_LIMIT: limiter,
    };

    const okRes = await app.request(
      "/api/v1/cities?q=delhi",
      { headers: { "cf-connecting-ip": "203.0.113.10" } },
      env,
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("X-RateLimit-Limit")).toBe("240");
    expect(okRes.headers.get("X-RateLimit-Window")).toBe("60");
    expect(keys).toEqual(["cities:203.0.113.10"]);

    allow = false;
    const blocked = await app.request(
      "/api/v1/blog/posts",
      { headers: { "cf-connecting-ip": "203.0.113.10" } },
      env,
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("60");
    expect(blocked.headers.get("Cache-Control")).toBe("no-store");
    expect(keys).toEqual(["cities:203.0.113.10", "blog:203.0.113.10"]);
  });

  it("per-isolate fallback allows 240 requests per group/ip and blocks the 241st", () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 200 + 10)}`;
    for (let i = 0; i < 240; i++) {
      expect(publicGetRateLimitExceeded("settings", ip, {})).toBe(false);
    }
    expect(publicGetRateLimitExceeded("settings", ip, {})).toBe(true);
    expect(publicGetRateLimitExceeded("settings", ip, { RATE_LIMIT_DISABLED: "true" })).toBe(false);
  });
});

describe("AUD-017: Upstream fetchWithTimeout", () => {
  it("attaches an AbortSignal automatically and aborts when upstream stalls", async () => {
    let receivedSignal: AbortSignal | null | undefined;
    globalThis.fetch = ((_: string | URL | Request, init?: RequestInit) => {
      receivedSignal = init?.signal;
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason ?? new Error("aborted")),
        );
      });
    }) as unknown as typeof fetch;

    await expect(fetchWithTimeout("https://example.test/slow", undefined, 25)).rejects.toThrow();
    expect(receivedSignal).toBeDefined();
    expect(receivedSignal?.aborted).toBe(true);
  });
});

describe("AUD-012: Astrologer availability_label_hi across admin + public routes", () => {
  it("flows availability_label_hi through directory, home content, and admin validation", async () => {
    const sampleAstro = {
      id: "astro-1",
      slug: "acharya-test",
      name: "Acharya Test",
      title: "Vedic Astrologer",
      title_hi: "वैदिक ज्योतिषी",
      about: "Bio",
      about_hi: "परिचय",
      expertise: ["Kundli"],
      languages: ["Hindi", "English"],
      experience_years: 10,
      price_per_minute: 50,
      session_types: [],
      is_available: true,
      availability_label: "Online now",
      availability_label_hi: "अभी उपलब्ध",
      accent: "primary",
      is_sample: false,
    };

    const queries: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      queries.push(url);
      if (url.includes("/rest/v1/astrologers")) {
        return new Response(JSON.stringify([sampleAstro]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: "u-super", email: "s@test.local" }), {
          status: 200,
        });
      }
      if (url.includes("/rest/v1/admin_users")) {
        return new Response(
          JSON.stringify([
            {
              user_id: "u-super",
              email: "s@test.local",
              role: "super_admin",
              is_active: true,
              display_name: "Super",
              must_change_password: false,
            },
          ]),
          { status: 200 },
        );
      }
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    const dirRes = await app.request("/api/v1/astrologers", {}, TEST_ENV);
    expect(dirRes.status).toBe(200);
    const dirBody = (await dirRes.json()) as {
      data: { astrologers: Array<{ availability_label_hi: string }> };
    };
    expect(dirBody.data.astrologers[0]?.availability_label_hi).toBe("अभी उपलब्ध");
    expect(queries.some((u) => u.includes("availability_label_hi"))).toBe(true);

    const homeRes = await app.request("/api/v1/content/home?lang=hi", {}, TEST_ENV);
    expect(homeRes.status).toBe(200);
    const homeBody = (await homeRes.json()) as {
      data: { astrologers: Array<{ availability_label_hi: string }> };
    };
    expect(homeBody.data.astrologers[0]?.availability_label_hi).toBe("अभी उपलब्ध");

    const token = makeJwt({ sub: "u-super", iat: Math.floor(Date.now() / 1000) });
    const badPatch = await app.request(
      "/api/v1/admin/astrologers/astro-1",
      {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ availability_label_hi: "अ".repeat(81) }),
      },
      TEST_ENV,
    );
    expect(badPatch.status).toBe(400);
  });
});

describe("AUD-026: Admin auth isolate cache + invalidation", () => {
  it("caches verified active admins, skips must_change_password, and evicts on logout / user edit", async () => {
    let authCalls = 0;
    let roleCalls = 0;
    let mustChange = false;
    const nowSec = Math.floor(Date.now() / 1000);
    const token = makeJwt({ sub: "u-admin-1", iat: nowSec, exp: nowSec + 3600 });

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/auth/v1/user")) {
        authCalls += 1;
        return new Response(JSON.stringify({ id: "u-admin-1", email: "a@test.local" }), {
          status: 200,
        });
      }
      if (url.includes("/rest/v1/admin_users") && (!init?.method || init.method === "GET")) {
        roleCalls += 1;
        return new Response(
          JSON.stringify([
            {
              user_id: "u-admin-1",
              email: "a@test.local",
              role: "super_admin",
              is_active: true,
              display_name: "Admin",
              must_change_password: mustChange,
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/auth/v1/logout")) {
        return new Response("", { status: 204 });
      }
      return new Response("[]", { status: 200 });
    }) as unknown as typeof fetch;

    const r1 = await resolveAdmin(TEST_ENV.SUPABASE_URL, TEST_ENV.SUPABASE_SERVICE_ROLE_KEY, token);
    const r2 = await resolveAdmin(TEST_ENV.SUPABASE_URL, TEST_ENV.SUPABASE_SERVICE_ROLE_KEY, token);
    expect(r1.ok && r2.ok).toBe(true);
    expect(authCalls).toBe(1);
    expect(roleCalls).toBe(1);

    // Logout immediately evicts the cached token.
    const logoutRes = await app.request(
      "/api/v1/auth/logout",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ access_token: token }),
      },
      TEST_ENV,
    );
    expect(logoutRes.status).toBe(200);

    const r3 = await resolveAdmin(TEST_ENV.SUPABASE_URL, TEST_ENV.SUPABASE_SERVICE_ROLE_KEY, token);
    expect(r3.ok).toBe(true);
    expect(authCalls).toBe(2);

    // Explicit userId invalidation evicts entries for that user.
    await invalidateAdminAuthCache({ userId: "u-admin-1" });
    mustChange = true;
    const r4 = await resolveAdmin(TEST_ENV.SUPABASE_URL, TEST_ENV.SUPABASE_SERVICE_ROLE_KEY, token);
    const r5 = await resolveAdmin(TEST_ENV.SUPABASE_URL, TEST_ENV.SUPABASE_SERVICE_ROLE_KEY, token);
    expect(r4.ok && r4.admin.must_change_password).toBe(true);
    expect(r5.ok).toBe(true);
    // must_change_password accounts are never cached → both r4 and r5 hit upstream.
    expect(authCalls).toBe(4);
  });
});

describe("AUD-028: Watchdog alert auto-resolution and 30d pruning", () => {
  it("resolves open alerts and prunes resolved rows > 30d when healthy", async () => {
    const calls: Array<{ method: string; url: string; body?: string }> = [];
    const expected = expectedKeys(new Date());
    const fullRows = (["daily", "weekly", "monthly", "yearly"] as const).flatMap((period) =>
      Array.from({ length: 24 }, () => ({ period, date_key: expected[period] })),
    );

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push({
        method: init?.method ?? "GET",
        url,
        body: init?.body ? String(init.body) : undefined,
      });
      if (url.includes("/rest/v1/horoscopes")) {
        return new Response(JSON.stringify(fullRows), { status: 200 });
      }
      if (url.includes("/rest/v1/horoscope_run_log")) {
        return new Response(
          JSON.stringify([{ ran_at: new Date().toISOString(), status: "success", published: 24 }]),
          { status: 200 },
        );
      }
      return new Response("", { status: 204 });
    }) as unknown as typeof fetch;

    const outcome = await runHoroscopeWatchdog(TEST_ENV);
    expect(outcome.preNeedsRepair).toBe(false);
    expect(
      calls.some(
        (c) =>
          c.method === "PATCH" &&
          c.url.includes("horoscope_alerts?resolved_at=is.null") &&
          c.url.includes("content_missing") &&
          c.url.includes("run_failed"),
      ),
    ).toBe(true);
    expect(
      calls.some(
        (c) =>
          c.method === "DELETE" &&
          c.url.includes("horoscope_alerts?resolved_at=not.is.null&resolved_at=lt."),
      ),
    ).toBe(true);
  });
});

describe("AUD-021 & AUD-030: Panchang warm ordering, logging, watchdog check & /health", () => {
  it("orders cities by population.desc.nullslast, writes panchang_warm_log, and prunes >30d", async () => {
    const calls: Array<{ method: string; url: string; body?: string }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push({
        method: init?.method ?? "GET",
        url,
        body: init?.body ? String(init.body) : undefined,
      });
      if (url.includes("/rest/v1/cities")) {
        return new Response(
          JSON.stringify([
            {
              id: "c-1",
              slug: "new-delhi",
              name: "New Delhi",
              name_hi: "नई दिल्ली",
              latitude: 28.6139,
              longitude: 77.209,
              timezone: "Asia/Kolkata",
            },
          ]),
          { status: 200 },
        );
      }
      return new Response("", { status: 201 });
    }) as unknown as typeof fetch;

    await warmPanchangCache(TEST_ENV);
    const cityCall = calls.find((c) => c.url.includes("/rest/v1/cities"));
    expect(cityCall?.url).toContain("order=population.desc.nullslast");
    expect(cityCall?.url).toContain("name_hi");

    const logPost = calls.find((c) => c.method === "POST" && c.url.includes("panchang_warm_log"));
    expect(logPost).toBeDefined();
    const payload = JSON.parse(logPost?.body ?? "{}") as {
      status: string;
      cities_total: number;
      warmed: number;
      pruned_ok: boolean;
    };
    expect(payload.status).toBe("success");
    expect(payload.cities_total).toBe(1);
    expect(payload.warmed).toBe(1);
    expect(payload.pruned_ok).toBe(true);

    expect(
      calls.some((c) => c.method === "DELETE" && c.url.includes("panchang_warm_log?ran_at=lt.")),
    ).toBe(true);
  });

  it("alerts via checkPanchangWarmHealth and reports panchang_warm on GET /health", async () => {
    const emails: Array<Record<string, string>> = [];
    const oldTs = new Date(Date.now() - 40 * 3_600_000).toISOString();

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("panchang_warm_log")) {
        return new Response(
          JSON.stringify([
            {
              ran_at: oldTs,
              status: "success",
              cities_total: 1000,
              warmed: 1000,
              pruned_ok: true,
              duration_ms: 1200,
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("horoscope_run_log")) {
        return new Response(
          JSON.stringify([
            {
              ran_at: new Date().toISOString(),
              status: "success",
              published: 24,
              duration_ms: 500,
            },
          ]),
          { status: 200 },
        );
      }
      return new Response("[]", { status: 200 });
    }) as unknown as typeof fetch;

    const healthCheck = await checkPanchangWarmHealth({
      ...TEST_ENV,
      ALERT_EMAIL_TO: "ops@vyotish.com",
      SEND_EMAIL: {
        async send(msg) {
          emails.push(msg);
        },
      },
    });
    expect(healthCheck.stale).toBe(true);
    expect(emails.length).toBe(1);
    expect(emails[0]?.subject).toContain("panchang");

    const healthRes = await app.request("/health", {}, TEST_ENV);
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as {
      data: { panchang_warm: { stale: boolean; last_run: { ran_at: string } | null } };
    };
    expect(healthBody.data.panchang_warm.stale).toBe(true);
    expect(healthBody.data.panchang_warm.last_run?.ran_at).toBe(oldTs);
  });
});

describe("AUD-032: Additive migration defines composite horoscope index, availability_label_hi, and panchang_warm_log", () => {
  it("contains all additive schema objects with idempotent guards", () => {
    const sql = readFileSync(
      join(import.meta.dir, "..", "supabase", "migrations", "20261208100000_audit_batch2_ops.sql"),
      "utf8",
    );
    expect(sql).toContain("add column if not exists availability_label_hi text");
    expect(sql).toContain("create index if not exists horoscopes_public_grid_idx");
    expect(sql).toContain("on public.horoscopes (period, lang, status, date_key)");
    expect(sql).toContain("create table if not exists public.panchang_warm_log");
    expect(sql).toContain("enable row level security");
  });
});
