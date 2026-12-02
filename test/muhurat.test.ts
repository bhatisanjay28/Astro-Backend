import { describe, expect, it, spyOn } from "bun:test";
import app from "../src/app";
import { civilDateInZone } from "../src/engine/civil-date";
import type { MuhuratFinderResult } from "../src/engine/muhurat";
import { findMuhurats, muhuratRangeDays } from "../src/engine/muhurat";
import { dailyBrahmaMuhurta, muhuratAvoidances } from "../src/engine/muhurat-daily";
import {
  MUHURAT_EVENT_TYPES,
  type MuhuratEventType,
  parseMuhuratRules,
} from "../src/engine/muhurat-rules";
import { computePanchang } from "../src/engine/panchang";

const sql = await Bun.file(
  new URL("../supabase/migrations/20261202100000_muhurat_calendar_profiles.sql", import.meta.url),
).text();
const profiles = JSON.parse(sql.split("$profiles$")[1]!) as Array<{
  event_type: MuhuratEventType;
  conditions: { schema: number; rules: unknown[] };
}>;
const common = JSON.parse(sql.split("$common$")[1]!) as unknown[];
const profile = (event: MuhuratEventType) => {
  const conditions = profiles.find(({ event_type }) => event_type === event)!.conditions;
  return { ...conditions, rules: [...conditions.rules, ...common] };
};
const DELHI = { latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const MUMBAI = { latitude: 19.076, longitude: 72.878, timezone: "Asia/Kolkata" };
const TROMSO = { latitude: 69.6492, longitude: 18.9553, timezone: "Europe/Oslo" };
const FIND_PATH = "/api/v1/muhurat/find";
const TODAY_PATH = "/api/v1/muhurat/today";
const BINDINGS = { SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_ROLE_KEY: "fixture" };

function find(event: MuhuratEventType, from: string, to = from, location = DELHI) {
  return findMuhurats({ event, from, to, ...location, rules: parseMuhuratRules(profile(event))! });
}

function within(actual: string, d: string, time: string, toleranceMinutes = 1.1) {
  expect(Math.abs(Date.parse(actual) - Date.parse(`${d}T${time}:00+05:30`))).toBeLessThanOrEqual(
    toleranceMinutes * 60_000,
  );
}

describe("sourced Muhurat profiles", () => {
  it("loads the ten event profiles from the migration with explicit rule sources", () => {
    expect(profiles.map(({ event_type }) => event_type).sort()).toEqual(
      [...MUHURAT_EVENT_TYPES].sort(),
    );
    for (const event of MUHURAT_EVENT_TYPES) {
      const rules = parseMuhuratRules(profile(event))!;
      expect(rules.length).toBeGreaterThan(1);
      expect(
        rules.every(({ source, label_hi }) => source.startsWith("https://") && Boolean(label_hi)),
      ).toBe(true);
    }
  });

  it("rejects malformed profiles instead of silently recommending windows", () => {
    const conditions = profile("marriage");
    for (const values of [[], [0], [35], ["4"]]) {
      const rules = [{ ...(conditions.rules[0] as object), values }];
      expect(parseMuhuratRules({ schema: 1, rules })).toBeNull();
    }
    expect(
      parseMuhuratRules({ ...conditions, rules: [...conditions.rules, conditions.rules[0]] }),
    ).toBeNull();
  });
});

describe("daily published times", () => {
  it("matches Wednesday and Thursday Yamaganda, Tuesday night Dur Muhurat, and pre-sunrise Brahma", () => {
    const wed = computePanchang({ date: "2026-12-02", ...DELHI });
    const thu = computePanchang({ date: "2026-12-03", ...DELHI });
    const tue = computePanchang({ date: "2026-12-01", ...DELHI });
    within(wed.yamaganda.start, wed.date, "08:15");
    within(wed.yamaganda.end, wed.date, "09:34");
    within(thu.yamaganda.start, thu.date, "06:58");
    within(thu.yamaganda.end, thu.date, "08:16");
    const late = muhuratAvoidances(tue).durmuhurta[1]!;
    within(late.start, tue.date, "22:49");
    within(late.end, tue.date, "23:43");
    const brahma = dailyBrahmaMuhurta(wed, DELHI)[0]!;
    within(brahma.start, wed.date, "05:09");
    within(brahma.end, wed.date, "06:03");
  });

  it("uses full star boundaries for Varjyam across sunrise and both Mula offsets", () => {
    const date = "2026-12-10";
    const previous = muhuratAvoidances(computePanchang({ date: "2026-12-09", ...DELHI })).varjyam;
    const [early, late] = muhuratAvoidances(computePanchang({ date, ...DELHI })).varjyam;
    expect(Math.abs(Date.parse(early!.start) - Date.parse(previous[0]!.start))).toBeLessThan(250);
    expect(Math.abs(Date.parse(early!.end) - Date.parse(previous[0]!.end))).toBeLessThan(250);
    within(early!.start, date, "05:59");
    within(early!.end, date, "07:47");
    within(late!.start, date, "22:10");
    within(late!.end, date, "23:58");
  });
});

describe("event intervals", () => {
  it("admits overnight marriage on the reference Saturday, with city-local daily exclusions", () => {
    for (const location of [DELHI, MUMBAI]) {
      const date = "2026-12-12";
      const result = find("marriage", date, date, location);
      const day = result.days[0]!;
      expect(day.vaar).toBe("Shanivara");
      expect(day.verdict).toBe("suitable");
      const late = day.candidate_windows.at(-1)!;
      within(late.end, "2026-12-13", "03:27", 2);
      expect(late.factors.map(({ name }) => name)).toContain("Shukla Chaturthi");
      const blocks = Object.values(
        muhuratAvoidances(computePanchang({ date, ...location })),
      ).flat();
      for (const { start, end } of day.candidate_windows) {
        expect(Date.parse(end)).toBeGreaterThan(Date.parse(start));
        expect(blocks.some((b) => start < b.end && end > b.start)).toBe(false);
      }
      expect(result.scope).toBe("calendar_screen");
      expect(result).not.toHaveProperty("disclaimer");
    }
  });

  it("keeps housewarming before Chaturthi but admits a valid late tithi change", () => {
    const day = find("griha_pravesh", "2026-12-12").days[0]!;
    expect(day.verdict).toBe("suitable");
    expect(
      day.candidate_windows.every(({ factors }) => factors[0]?.name === "Shukla Tritiya"),
    ).toBe(true);
    const shifted = find("griha_pravesh", "2026-12-02").days[0]!;
    within(shifted.candidate_windows[0]!.start, shifted.date, "22:52", 2);
    expect(shifted.candidate_windows[0]?.factors[0]?.name).toBe("Krishna Dashami");
    const tuesday = find("griha_pravesh", "2026-11-24").days[0]!;
    expect(tuesday.verdict).toBe("unsuitable");
    expect(tuesday.candidate_windows).toEqual([]);
  });

  it("supports 62 days inclusively, rejects malformed/reversed dates, and retains polar days", () => {
    expect(muhuratRangeDays("2026-02-30", "2026-03-03")).toBe(0);
    expect(() => find("travel", "2026-12-02", "2026-12-01")).toThrow();
    expect(() => find("travel", "2026-01-01", "2026-03-04")).toThrow();
    const range = find("travel", "2026-01-01", "2026-03-03");
    expect(range.days).toHaveLength(62);
    expect(range.days.at(-1)?.date).toBe("2026-03-03");
    const polar = find("travel", "2026-12-20", "2026-12-21", TROMSO);
    expect(
      polar.days.every(
        ({ verdict, candidate_windows }) => verdict === "unavailable" && !candidate_windows.length,
      ),
    ).toBe(true);
  });
});

describe("Muhurat routes", () => {
  const today = (date: string, lat = 28.6139, lng = 77.209, tz = "Asia/Kolkata") =>
    app.request(
      `${TODAY_PATH}?${new URLSearchParams({ date, lat: String(lat), lng: String(lng), tz })}`,
    );

  it("rejects invalid dates and handles polar dates cleanly", async () => {
    expect((await today("2026-02-30")).status).toBe(400);
    expect(
      (await today("2026-12-21", TROMSO.latitude, TROMSO.longitude, TROMSO.timezone)).status,
    ).toBe(422);
    expect((await app.request(`${TODAY_PATH}?lat=&lng=77&tz=UTC`)).status).toBe(400);
  });

  it("derives today locally and omits Wednesday Abhijit", async () => {
    type TodayBody = { data: { date: string; auspicious: Array<{ name: string }> } };
    const location = { lat: 1.8721, lng: -157.4278, tz: "Pacific/Kiritimati" };
    const before = civilDateInZone(new Date(), location.tz);
    const current = await app.request(
      `${TODAY_PATH}?lat=${location.lat}&lng=${location.lng}&tz=${location.tz}`,
    );
    expect([before, civilDateInZone(new Date(), location.tz)]).toContain(
      ((await current.json()) as TodayBody).data.date,
    );
    const wed = ((await (await today("2026-12-02")).json()) as TodayBody).data;
    expect(wed.auspicious.some(({ name }: { name: string }) => name.includes("Abhijit"))).toBe(
      false,
    );
    const thu = ((await (await today("2026-12-03")).json()) as TodayBody).data;
    expect(thu.auspicious.some(({ name }: { name: string }) => name.includes("Abhijit"))).toBe(
      true,
    );
  });

  it("rejects malformed finder bodies and uses the active Supabase profile", async () => {
    const payload = {
      event: "marriage",
      from: "2026-12-12",
      to: "2026-12-12",
      lat: 28.6,
      lng: 77.2,
      tz: "Asia/Kolkata",
    };
    const request = (body: unknown, env = {}) =>
      app.request(FIND_PATH, { method: "POST", body: JSON.stringify(body) }, env);
    expect((await request(null)).status).toBe(400);
    expect((await request({ ...payload, from: "2026-11-31" })).status).toBe(400);
    expect((await request(payload)).status).toBe(503);
    const db = spyOn(globalThis, "fetch").mockImplementation(
      Object.assign(
        async (input: string | URL | Request) => {
          const params = new URL(String(input)).searchParams;
          expect(params.get("event_type")).toBe("eq.marriage");
          expect(params.get("is_active")).toBe("eq.true");
          expect(params.get("rule_name")).toBe("eq.calendar-screen-v1");
          return Response.json([
            {
              conditions: {
                ...profile("marriage"),
                review: { reviewer: "Vivek Sharma", date: "2026-12-02", revision: "db84c37" },
              },
            },
          ]);
        },
        { preconnect: fetch.preconnect },
      ),
    );
    try {
      const response = await request(payload, BINDINGS);
      expect(response.status).toBe(200);
      const { data } = (await response.json()) as { data: MuhuratFinderResult };
      expect(data.days[0]!.candidate_windows.length).toBeGreaterThan(0);
      expect(data.rules_reviewed).toBe(true);
      expect(data).not.toHaveProperty("disclaimer");
    } finally {
      db.mockRestore();
    }
  });
});
