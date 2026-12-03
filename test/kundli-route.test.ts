import { describe, expect, it } from "bun:test";
import app from "../src/app";

interface Period {
  lord: string;
  start: string;
  end: string;
}

describe("POST /api/v1/kundli", () => {
  const body = {
    date: "1990-05-15",
    time: "10:00",
    lat: 28.6139,
    lng: 77.209,
    tz: "Asia/Kolkata",
  };

  it("returns the full kundli contract envelope", async () => {
    const res = await app.request("/api/v1/kundli", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: {
        birth: { datetime_utc: string; timezone: string };
        lagna: { sign: string; house: number };
        grahas: Array<{
          planet: string;
          sign: string;
          nakshatra: string;
          pada: number;
          retrograde: boolean;
        }>;
        houses: Record<string, number>;
        navamsha: Record<string, number>;
        dasha: { moon_nakshatra_lord: string; mahadashas: Array<{ lord: string; years: number }> };
        engine_version: string;
      };
      meta: { consent_note: string };
    };
    expect(json.data.grahas.length).toBe(9);
    expect(json.data.lagna.house).toBe(1);
    expect(json.data.houses["Sun"]).toBeGreaterThanOrEqual(1);
    expect(json.data.navamsha["Moon"]).toBeGreaterThanOrEqual(0);
    expect(json.data.dasha.mahadashas.length).toBe(9);
    expect(json.data.engine_version).toMatch(/^1\./);
    expect(json.meta.consent_note).toContain("not stored");
  });

  it("interprets birth time in the given timezone (IST noon vs UTC)", async () => {
    const res = await app.request("/api/v1/kundli", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as { data: { birth: { datetime_utc: string } } };
    // 1990-05-15 10:00 IST === 04:30 UTC
    expect(json.data.birth.datetime_utc).toBe("1990-05-15T04:30:00.000Z");
  });

  it("returns canonical graha IDs and ISO period dates in the Hindi full report", async () => {
    const res = await app.request("/api/v1/kundli?lang=hi&report=full", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const { data, meta } = (await res.json()) as {
      data: {
        birth: { datetime_utc: string };
        grahas: Array<{ nakshatra: string }>;
        divisionals: { Lagna: { D9: number } };
        birth_panchang: { nakshatra: { name: string } };
        dasha: {
          mahadashas: Array<
            Period & {
              antardashas: Array<Period & { pratyantardashas: Period[] }>;
            }
          >;
        };
      };
      meta: { chart_styles: string[] };
    };
    expect(data.grahas[0]).toMatchObject({ id: "Sun", planet: "सूर्य", combustion: null });
    expect(data.grahas[1]).toMatchObject({ id: "Moon", combustion: { orb_deg: 12 } });
    expect(data.divisionals.Lagna.D9).toBeGreaterThanOrEqual(0);
    expect(data.birth_panchang.nakshatra.name).toBe(data.grahas[1]!.nakshatra);
    expect(meta.chart_styles).toContain("east_indian");
    const maha = data.dasha.mahadashas[0]!;
    const next = data.dasha.mahadashas[1]!;
    const antar = maha.antardashas[0]!;
    const pratyantar = antar.pratyantardashas[0]!;
    expect(maha.start).toBe(data.birth.datetime_utc);
    expect(antar.start).toBe(maha.start);
    expect(pratyantar.start).toBe(antar.start);
    expect(maha.antardashas.at(-1)?.end).toBe(maha.end);
    expect(antar.pratyantardashas.at(-1)?.end).toBe(antar.end);
    expect(next.antardashas[0]?.pratyantardashas).toHaveLength(9);
    expect(antar.lord).not.toBe(maha.lord);
  });

  it("selects the eastern horizon for a high-latitude ascendant", async () => {
    const res = await app.request("/api/v1/kundli?report=full", {
      method: "POST",
      body: JSON.stringify({
        date: "2020-06-21",
        time: "00:00",
        lat: 69.6489,
        lng: 18.95508,
        tz: "Europe/Oslo",
      }),
    });
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as {
      data: { lagna: { lon: number }; birth_panchang: { vara: unknown } };
    };
    expect(data.lagna.lon).toBeCloseTo(24.8088, 1);
    expect(data.birth_panchang.vara).toBeNull();
  });

  it("requires explicit time and rejects a skipped DST hour", async () => {
    const missingTime = await app.request("/api/v1/kundli", {
      method: "POST",
      body: JSON.stringify({ ...body, time: undefined }),
    });
    expect(missingTime.status).toBe(400);
    const gap = await app.request("/api/v1/kundli", {
      method: "POST",
      body: JSON.stringify({
        date: "2024-03-10",
        time: "02:30",
        lat: 40.71,
        lng: -74,
        tz: "America/New_York",
      }),
    });
    expect(gap.status).toBe(400);
    const error = (await gap.json()) as { error: { details: { reason: string } } };
    expect(error.error.details.reason).toBe("nonexistent_time");
  });

  it("rejects malformed date/time and coordinates", async () => {
    const cases: Array<Record<string, unknown>> = [
      { ...body, date: "15-05-1990" },
      { ...body, time: "25:99" },
      { ...body, lat: 200 },
      { ...body, tz: "Nope/Nowhere" },
      { date: "1990-05-15" }, // missing everything else
    ];
    for (const payload of cases) {
      const res = await app.request("/api/v1/kundli", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(400);
      const json = (await res.json()) as { error: { code: string } };
      expect(json.error.code).toBe("validation_error");
    }
  });

  it("rejects non-JSON body", async () => {
    const res = await app.request("/api/v1/kundli", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "hello",
    });
    expect(res.status).toBe(400);
  });

  it("works for a southern-hemisphere birth (Sydney)", async () => {
    const res = await app.request("/api/v1/kundli", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...body,
        date: "1995-01-20",
        time: "14:30",
        lat: -33.8688,
        lng: 151.2093,
        tz: "Australia/Sydney",
      }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: { lagna: { sign: string }; grahas: unknown[] } };
    expect(json.data.lagna.sign.length).toBeGreaterThan(0);
    expect(json.data.grahas.length).toBe(9);
  });
});
