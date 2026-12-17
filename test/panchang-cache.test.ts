import { afterEach, describe, expect, it, mock, setSystemTime } from "bun:test";
import app from "../src/app";
import { computePanchang, ENGINE_VERSION, type Panchang } from "../src/engine/panchang";
import { storePanchang } from "../src/lib/panchang-cache";

/**
 * Epic 3.1b — panchang_cache write-through: city-mode reads hit the cache
 * first, misses compute + store, and security headers (Epic 7.2) ride on
 * every API response.
 */

const BINDINGS = {
  SUPABASE_URL: "https://fake-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
};

const originalFetch = globalThis.fetch;

function mockSupabase(handler: (url: string, init?: RequestInit) => Response | undefined) {
  globalThis.fetch = mock(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (!url.includes("fake-project.supabase.co")) return new Response("unmocked", { status: 599 });
    return handler(url, init ?? {}) ?? new Response("unmocked: " + url, { status: 599 });
  }) as unknown as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const CITY = [
  {
    id: "city-1",
    slug: "new-delhi",
    name: "New Delhi",
    latitude: 28.6,
    longitude: 77.2,
    timezone: "Asia/Kolkata",
  },
];

describe("panchang cache write-through", () => {
  it("refreshes computed_at on every cache upsert, including a repeated warm", async () => {
    const timestamps: string[] = [];
    mockSupabase((url, init) => {
      if (url.includes("panchang_cache?on_conflict=city_id,date") && init?.method === "POST") {
        const rows = JSON.parse(String(init.body)) as Array<{ computed_at: string }>;
        timestamps.push(rows[0]!.computed_at);
        return json([], 201);
      }
      return undefined;
    });
    const creds = { url: BINDINGS.SUPABASE_URL, key: BINDINGS.SUPABASE_SERVICE_ROLE_KEY };
    try {
      for (const instant of ["2026-12-17T00:15:00.000Z", "2026-12-17T12:00:00.000Z"]) {
        setSystemTime(new Date(instant));
        expect(
          await storePanchang(creds, "city-1", "2026-12-17", "Asia/Kolkata", {
            engine_version: ENGINE_VERSION,
          }),
        ).toBe(true);
      }
    } finally {
      setSystemTime();
    }
    expect(timestamps).toEqual(["2026-12-17T00:15:00.000Z", "2026-12-17T12:00:00.000Z"]);
  });

  it("a cache miss computes, stores and flags meta.cache=miss", async () => {
    let stored: Record<string, unknown> | undefined;
    mockSupabase((url, init) => {
      if (url.includes("/rest/v1/cities?")) return json(CITY);
      if (url.includes("/rest/v1/panchang_cache?city_id=eq.city-1")) return json([]);
      if (
        url.includes("/rest/v1/panchang_cache?on_conflict=city_id,date") &&
        init?.method === "POST"
      ) {
        stored = (JSON.parse(init.body as string) as Array<Record<string, unknown>>)[0];
        return json([], 201);
      }
      return undefined;
    });
    const res = await app.request("/api/v1/panchang?city=new-delhi&date=2026-11-20", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { meta: { cache: string }; data: Record<string, unknown> };
    expect(body.meta.cache).toBe("miss");
    expect(body.data.engine_version).toBeTruthy();
    expect(stored?.city_id).toBe("city-1");
    expect(stored?.date).toBe("2026-11-20");
    expect(stored?.timezone).toBe("Asia/Kolkata");
  });

  it("a cache hit returns the stored payload without computing", async () => {
    mockSupabase((url) => {
      if (url.includes("/rest/v1/cities?")) return json(CITY);
      if (url.includes("/rest/v1/panchang_cache?city_id=eq.city-1")) {
        return json([
          {
            payload: { cached: true, engine_version: ENGINE_VERSION },
            engine_version: ENGINE_VERSION,
            computed_at: "2026-11-19T00:00:00Z",
          },
        ]);
      }
      return undefined;
    });
    const res = await app.request("/api/v1/panchang?city=new-delhi&date=2026-11-20", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      meta: { cache: string; computed_at: string };
      data: Record<string, unknown>;
    };
    expect(body.meta.cache).toBe("hit");
    expect(body.meta.computed_at).toBe("2026-11-19T00:00:00Z");
    expect(body.data.cached).toBe(true);
  });

  it("refreshes current-day active limbs on a cache hit without rewriting the cache", async () => {
    const morning = "2026-10-29T03:00:00Z";
    const current = "2026-10-29T17:00:00.000Z";
    const cached = computePanchang({ ...CITY[0]!, date: "2026-10-29", nowOverride: morning });
    let wrote = false;
    mockSupabase((url, init) => {
      if (url.includes("/rest/v1/cities?")) return json(CITY);
      if (init?.method === "POST") wrote = true;
      return json([{ payload: cached, engine_version: ENGINE_VERSION, computed_at: morning }]);
    });
    setSystemTime(new Date(current));
    try {
      const response = await app.request("/api/v1/panchang?city=new-delhi", {}, BINDINGS);
      expect(response.status).toBe(200);
      const { data, meta } = (await response.json()) as { data: Panchang; meta: { cache: string } };
      expect(meta.cache).toBe("hit");
      expect(data.active.as_of).toBe(current);
      expect(cached.active.tithi.window?.name).toBe("Krishna Chaturthi");
      expect(data.active.tithi.window?.name).toBe("Krishna Panchami");
      expect(wrote).toBe(false);
    } finally {
      setSystemTime();
    }
  });

  it("S24: a cache row from an older engine version is treated as a miss (bilingual names)", async () => {
    let recomputed = false;
    mockSupabase((url) => {
      if (url.includes("/rest/v1/cities?")) return json(CITY);
      if (url.includes("/rest/v1/panchang_cache?city_id=eq.city-1")) {
        return json([
          {
            payload: { cached: true, engine_version: "1.4.0-alpha1" },
            engine_version: "1.4.0-alpha1",
            computed_at: "2026-11-19T00:00:00Z",
          },
        ]);
      }
      if (url.includes("/rest/v1/panchang_cache?on_conflict=city_id,date")) recomputed = true;
      return undefined;
    });
    const res = await app.request("/api/v1/panchang?city=new-delhi&date=2026-11-20", {}, BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { meta: { cache: string }; data: Record<string, unknown> };
    expect(body.meta.cache).toBe("miss"); // recomputed with the current engine
    expect(body.data.cached).toBeUndefined();
    expect(recomputed).toBe(true);
  });

  it("S24: ?lang=hi localizes names at read time without touching the cache", async () => {
    mockSupabase((url) => {
      if (url.includes("/rest/v1/cities?")) return json(CITY);
      if (url.includes("/rest/v1/panchang_cache?city_id=eq.city-1")) {
        return json([
          {
            payload: {
              cached: true,
              engine_version: ENGINE_VERSION,
              vaar: { name: "Ravivara", name_hi: "रविवार" },
              tithi: [{ name: "Shukla Purnima", name_hi: "शुक्ल पूर्णिमा" }],
            },
            engine_version: ENGINE_VERSION,
            computed_at: "2026-11-19T00:00:00Z",
          },
        ]);
      }
      return undefined;
    });
    const res = await app.request(
      "/api/v1/panchang?city=new-delhi&date=2026-11-20&lang=hi",
      {},
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      meta: { cache: string };
      data: { vaar: { name: string }; tithi: Array<{ name: string }> };
    };
    expect(body.meta.cache).toBe("hit"); // lang-neutral cache
    expect(body.data.vaar.name).toBe("रविवार");
    expect(body.data.tithi[0]?.name).toBe("शुक्ल पूर्णिमा");
  });
});

describe("security headers (Epic 7.2)", () => {
  it("rides nosniff / frame-deny / referrer policy on API responses", async () => {
    mockSupabase(() => undefined);
    const res = await app.request("/api/v1/panchang?date=2026-11-20", {}, BINDINGS);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });
});

it("shares city results without mixing languages, CORS headers or rate limits", async () => {
  const storage = new Map<string, Response>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        match: async (key: Request) => storage.get(key.url)?.clone(),
        put: async (key: Request, response: Response) => {
          storage.set(key.url, response);
        },
      },
    },
  });
  let cityLookups = 0;
  let limitChecks = 0;
  let blocked = false;
  mockSupabase((url) => {
    if (url.includes("/rest/v1/cities?")) {
      cityLookups++;
      return json(CITY);
    }
    if (url.includes("panchang_cache?city_id")) {
      return json([
        {
          payload: { name: "Test", name_hi: "Translated", engine_version: ENGINE_VERSION },
          engine_version: ENGINE_VERSION,
          computed_at: "2025-11-19T00:00:00Z",
        },
      ]);
    }
    return undefined;
  });
  const env = {
    ...BINDINGS,
    CALCULATION_RATE_LIMIT: {
      limit: async () => {
        limitChecks++;
        return { success: !blocked };
      },
    },
  };
  const path = "/api/v1/panchang";
  const dated = path + "?city=new-delhi&date=2025-11-20";
  try {
    const miss = await app.request(dated, { headers: { Origin: "https://vyotish.com" } }, env);
    expect(miss.headers.get("Server-Timing")).toBe('vyotish-panchang;desc="MISS"');
    expect(miss.headers.get("X-RateLimit-Limit")).toBe("60");
    const hit = await app.request(
      path + "?lang=en&date=2025-11-20&city=new-delhi",
      {
        headers: { Origin: "https://www.vyotish.com" },
      },
      env,
    );
    expect(hit.headers.get("Server-Timing")).toBe('vyotish-panchang;desc="HIT"');
    expect(hit.headers.get("Access-Control-Allow-Origin")).toBe("https://www.vyotish.com");
    expect(await hit.json()).toEqual(await miss.json());
    expect(cityLookups).toBe(1);

    const hindi = await app.request(dated + "&lang=hi", {}, env);
    expect(((await hindi.json()) as { data: { name: string } }).data.name).toBe("Translated");
    const privateResponse = await app.request(
      dated,
      { headers: { Authorization: "Bearer test" } },
      env,
    );
    expect(privateResponse.headers.has("Server-Timing")).toBe(false);
    expect(privateResponse.headers.get("Cache-Control")).toBe("private, no-store");
    expect(cityLookups).toBe(3);
    expect(storage.size).toBe(2);

    blocked = true;
    const limited = await app.request(dated, {}, env);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("60");
    expect(limited.headers.get("Cache-Control")).toBe("no-store");
    expect(limitChecks).toBe(5);
    expect(cityLookups).toBe(3);
  } finally {
    if (original) Object.defineProperty(globalThis, "caches", original);
    else Reflect.deleteProperty(globalThis, "caches");
  }
});
