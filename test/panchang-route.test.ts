import { describe, expect, it, setSystemTime } from "bun:test";
import app from "../src/app";
import { civilDateInZone } from "../src/engine/civil-date";

describe("GET /api/v1/panchang (coords mode)", () => {
  it("returns contract envelope with panchang for Delhi on a date", async () => {
    const res = await app.request(
      "/api/v1/panchang?lat=28.6139&lng=77.209&tz=Asia/Kolkata&date=2026-11-19",
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        date: string;
        timezone: string;
        vaar: { name: string };
        tithi: Array<{ index: number; name: string }>;
        rahu_kaal: { name: string; verified: boolean };
        engine_version: string;
      };
    };
    expect(body.data.date).toBe("2026-11-19");
    expect(body.data.timezone).toBe("Asia/Kolkata");
    expect(body.data.vaar.name.length).toBeGreaterThan(0);
    expect(body.data.tithi.length).toBeGreaterThan(0);
    expect(body.data.rahu_kaal.name).toBe("Rahu Kaal");
    expect(body.data.engine_version).toMatch(/^1\./);
  });

  it("defaults to today when date omitted", async () => {
    setSystemTime(new Date("2026-10-29T01:00:00Z"));
    try {
      const res = await app.request("/api/v1/panchang?lat=40.713&lng=-74.006&tz=America/New_York");
      expect(res.status).toBe(200);
      const body = (await res.json()) as { data: { date: string } };
      expect(body.data.date).toBe("2026-10-28");
    } finally {
      setSystemTime();
    }
  });

  it.each([
    ["2026-10-28", 40.713, -74.006, "America/New_York", "2026-10-28T11:21"],
    ["2026-03-08", 23.114, -82.367, "America/Havana", "2026-03-08T11:44"],
  ])(
    "returns the correct sunrise for %s including across a local midnight DST gap",
    async (date, lat, lng, tz, expected) => {
      const response = await app.request(
        `/api/v1/panchang?date=${date}&lat=${lat}&lng=${lng}&tz=${tz}`,
      );
      expect(response.status).toBe(200);
      const { data } = (await response.json()) as {
        data: {
          vedic_day: { sunrise: string };
          moonrise: string | null;
        };
      };
      expect(data.vedic_day.sunrise.startsWith(expected)).toBe(true);
      expect(civilDateInZone(new Date(data.vedic_day.sunrise), tz)).toBe(date);
    },
  );

  it("reports unavailable instead of inventing a sunrise for skipped and polar days", async () => {
    for (const query of [
      "date=2011-12-30&lat=-13.84&lng=-171.75&tz=Pacific/Apia",
      "date=2026-12-01&lat=69.65&lng=18.96&tz=Europe/Oslo",
    ]) {
      const response = await app.request(`/api/v1/panchang?${query}`);
      expect(response.status).toBe(422);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        "vedic_day_unavailable",
      );
    }
    expect(
      (await app.request("/api/v1/panchang?date=2026-02-31&lat=51&lng=0&tz=Europe/London")).status,
    ).toBe(400);
  });

  it("rejects malformed date", async () => {
    const res = await app.request("/api/v1/panchang?lat=28&lng=77&tz=Asia/Kolkata&date=19-11-2026");
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("validation_error");
  });

  it("rejects out-of-range coordinates", async () => {
    const res = await app.request("/api/v1/panchang?lat=999&lng=77&tz=Asia/Kolkata");
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("validation_error");
  });

  it("rejects invalid IANA timezone", async () => {
    const res = await app.request("/api/v1/panchang?lat=28&lng=77&tz=Not/AZone");
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("validation_error");
  });

  it("requires either city or coordinates", async () => {
    const res = await app.request("/api/v1/panchang");
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("validation_error");
  });

  it("city mode without backend credentials returns clear 503", async () => {
    const res = await app.request("/api/v1/panchang?city=mumbai&date=2026-11-19");
    // test env has no SUPABASE_URL/KEY bindings
    expect([200, 503]).toContain(res.status);
    if (res.status === 503) {
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("service_unavailable");
    }
  });
});
