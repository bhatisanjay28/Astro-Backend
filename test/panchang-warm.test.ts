import { afterEach, describe, expect, it } from "bun:test";
import app from "../src/app";
import { checkPanchangWarmHealth, warmPanchangCache } from "../src/cron";

const env = { SUPABASE_URL: "https://test.example", SUPABASE_SERVICE_ROLE_KEY: "test-key" };
const originalFetch = globalThis.fetch;
const cities = [
  {
    id: "1",
    slug: "delhi",
    name: "Delhi",
    latitude: 28.6,
    longitude: 77.2,
    timezone: "Asia/Kolkata",
  },
  {
    id: "2",
    slug: "london",
    name: "London",
    latitude: 51.5,
    longitude: -0.1,
    timezone: "Europe/London",
  },
];

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockWarm(fault?: "empty" | "list" | "write" | "prune" | "log") {
  const logs: Record<string, unknown>[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/cities?")) {
      if (fault === "list") throw new Error("city lookup timed out");
      return Response.json(fault === "empty" ? [] : cities);
    }
    if (url.includes("/panchang_cache?")) {
      if (init?.method === "DELETE" && fault === "prune") throw new Error("prune timed out");
      if (fault === "write" && init?.body && String(init.body).includes('"city_id":"2"')) {
        return new Response(null, { status: 503 });
      }
    }
    if (url.includes("/panchang_warm_log") && init?.method === "POST") {
      logs.push(JSON.parse(String(init.body)));
      if (fault === "log") return new Response(null, { status: 503 });
    }
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  return logs;
}

describe("Panchang warm execution", () => {
  it("returns and records the true successful warm result", async () => {
    const logs = mockWarm();
    const result = await warmPanchangCache(env);
    expect(result).toMatchObject({
      status: "success",
      cities_total: 2,
      warmed: 2,
      pruned_ok: true,
    });
    expect(logs).toEqual([result]);
  });

  for (const fault of ["empty", "list", "write", "prune"] as const) {
    it(`records an unsuccessful run for ${fault}`, async () => {
      const logs = mockWarm(fault);
      const result = await warmPanchangCache(env);
      expect(result.status).toBe(fault === "empty" || fault === "list" ? "failed" : "partial");
      expect(logs).toEqual([result]);
      expect(result.error).toBeTruthy();
    });
  }

  it("rejects a run if its heartbeat cannot be recorded", async () => {
    mockWarm("log");
    await expect(warmPanchangCache(env)).rejects.toThrow("panchang_warm_log insert failed: 503");
  });
});

describe("Panchang heartbeat agreement", () => {
  const complete = {
    ran_at: new Date().toISOString(),
    status: "success",
    cities_total: 2,
    warmed: 2,
    pruned_ok: true,
    duration_ms: 100,
  };
  const cases = [
    { name: "complete", value: complete, stale: false },
    { name: "partial", value: { ...complete, status: "partial", warmed: 1 }, stale: true },
    { name: "zero cities", value: { ...complete, cities_total: 0, warmed: 0 }, stale: true },
    { name: "failed prune", value: { ...complete, pruned_ok: false }, stale: true },
    {
      name: "old",
      value: { ...complete, ran_at: new Date(Date.now() - 31 * 3_600_000).toISOString() },
      stale: true,
    },
    { name: "missing", value: null, stale: true },
    { name: "read error", value: null, stale: true },
  ];
  for (const { name, value, stale } of cases) {
    it(`reports ${name} consistently in the watchdog and public health`, async () => {
      globalThis.fetch = (async (input: string | URL | Request) => {
        if (String(input).includes("/panchang_warm_log")) {
          if (name === "read error") throw new Error("unavailable");
          return Response.json(value ? [value] : []);
        }
        return Response.json([]);
      }) as typeof fetch;
      expect((await checkPanchangWarmHealth(env)).stale).toBe(stale);
      const response = await app.request("/health", {}, env);
      expect(response.status).toBe(200);
      const body = (await response.json()) as { data: { panchang_warm: { stale: boolean } } };
      expect(body.data.panchang_warm.stale).toBe(stale);
    });
  }
});
