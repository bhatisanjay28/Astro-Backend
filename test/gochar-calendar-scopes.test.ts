import { describe, expect, it } from "bun:test";
import { HOROSCOPE_SIGNS, PLANETS } from "../src/horoscope/rules";
import { planetBenefit, snapshotAt } from "../src/horoscope/score";
import {
  calendarCacheKey,
  calendarFilename,
  calendarSelection,
  type PublicEvent,
  selectCalendarEvents,
} from "../src/transit/calendar";
import { initialStates, planetEffects, type ReadingPeriod } from "../src/transit/projections";
import { buildIcs } from "../src/transit/serialize";

const params = (query: string) => calendarSelection(new URLSearchParams(query));
const mk = (
  id: string,
  kind: string,
  planet: string,
  start_utc: string,
  annual = true,
  facts = {},
): PublicEvent => ({
  id,
  kind,
  planet,
  annual,
  start_utc,
  end_utc: null,
  label: id,
  detail: "verified",
  facts,
});
const events = [
  mk("J1", "sign_ingress", "jupiter", "2027-02-01T01:00:00.000Z"),
  mk("S1", "station", "jupiter", "2027-03-01T01:00:00.000Z", true, { station_type: "retrograde" }),
  mk("S2", "station", "jupiter", "2027-07-01T01:00:00.000Z", true, { station_type: "direct" }),
  mk("M1", "sign_ingress", "mercury", "2027-04-01T01:00:00.000Z"),
  mk("N1", "nakshatra_ingress", "jupiter", "2027-04-02T01:00:00.000Z"),
  mk("E1", "eclipse", "sun", "2027-04-03T01:00:00.000Z"),
  mk("MO1", "sign_ingress", "moon", "2027-04-04T01:00:00.000Z", false),
];
const select = (query: string) =>
  selectCalendarEvents(2027, "en", params(query), events, [], [], {}, {});
describe("Gochar scoped calendar", () => {
  it("preserves legacy annual scope and explicitly scopes planets and default major", () => {
    expect(select("").map((e) => e.id)).not.toContain("MO1");
    expect(select("planet=moon").map((e) => e.id)).toEqual(["MO1"]);
    expect(
      select("scope=planet&planet=jupiter&types=all")
        .map((e) => e.planet)
        .every((p) => p === "jupiter"),
    ).toBe(true);
    expect(select("scope=all").map((e) => e.id)).toEqual(["J1", "S1", "S2"]);
  });
  it("deduplicates overlapping types, creates a station-bounded exact interval, and includes all underlying events when requested", () => {
    const list = select("scope=all&types=major,retrograde,retrograde,eclipses");
    expect(new Set(list.map((e) => e.id)).size).toBe(list.length);
    const range = list.find((e) => e.kind === "retrograde")!;
    expect(range.startUtc).toBe(events[1]!.start_utc);
    expect(range.endUtc).toBe(events[2]!.start_utc);
    expect(range.description).toContain("published retrograde and direct stations");
    expect(select("scope=all&types=all").map((e) => e.id)).toContain("MO1");
    expect(calendarCacheKey(params("scope=all&types=eclipses,major"))).toBe(
      calendarCacheKey(params("scope=all&types=major,eclipses")),
    );
  });
  it("rejects invalid or conflicting scopes", () => {
    for (const query of [
      "scope=planet",
      "scope=all&planet=moon",
      "scope=sign&sign=invalid",
      "types=unknown",
      "scope=unknown",
      "scope=eclipses&sign=aries",
    ])
      expect(() => params(query)).toThrow();
  });
  it("uses only sign-relevant approved placements and includes matching Saturn window", () => {
    const reading: ReadingPeriod[] = [
      {
        start_utc: "2026-12-31T18:30:00.000Z",
        end_utc: "2027-12-31T18:30:00.000Z",
        positions: [
          ["jupiter", 4, "neutral", false],
          ["mercury", 5, "supportive", false],
          ["sun", 6, "neutral", false],
          ["moon", 7, "supportive", false],
        ],
      },
    ];
    const saturn = [
      {
        start_utc: reading[0]!.start_utc,
        end_utc: reading[0]!.end_utc,
        signs: [
          {
            moon_sign_index: 0,
            moon_sign: "Aries",
            phase: "rising",
            phase_label: "Rising",
            meaning: "approved",
          },
          {
            moon_sign_index: 1,
            moon_sign: "Taurus",
            phase: "peak",
            phase_label: "Peak",
            meaning: "approved",
          },
        ],
      },
    ];
    const selection = params("scope=sign&sign=aries&types=all");
    const list = selectCalendarEvents(
      2027,
      "en",
      selection,
      events,
      reading,
      saturn,
      {},
      { "lib.planet_house.jupiter.4": "House guidance" },
    );
    expect(list.map((e) => e.id)).toContain("J1");
    expect(list.map((e) => e.id)).not.toContain("N1");
    expect(list.map((e) => e.id)).not.toContain("E1");
    expect(list.filter((e) => e.kind === "saturn_phase").length).toBe(1);
    expect(list.find((e) => e.id === "J1")?.description).toContain("House guidance");
    expect(list.find((e) => e.id === "J1")?.url).toBe(
      "https://vyotish.com/gochar/2027/moon-sign/aries/",
    );
    expect(calendarFilename(2027, "hi", selection)).toBe("vyotish-transit-2027-aries-hi.ics");
  });
  it("keeps IDs across locales, folds UTF-8, emits date vs UTC time and includes same-site URL", () => {
    const input = [
      {
        id: "a",
        kind: "sign_ingress",
        planet: "sun",
        startUtc: "2027-01-25T00:00:00Z",
        label: "सूर्य का राशि परिवर्तन",
        description: "भारतीय मानक समय। ".repeat(20),
        url: "https://vyotish.com/hi/gochar/2027/sun/",
      },
    ];
    const en = buildIcs(2027, input, "en"),
      hi = buildIcs(2027, input, "hi");
    expect(en).toContain("UID:a@vyotish");
    expect(hi).toContain("UID:a@vyotish");
    expect(hi).toContain("DTSTART:20270125T000000Z");
    expect(hi).toContain("URL:https://vyotish.com/hi/gochar/2027/sun/");
    expect(hi.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    expect(
      buildIcs(2027, [
        { ...input[0]!, allDay: true, startUtc: "2027-01-25", endUtc: "2027-01-26" },
      ]),
    ).toContain("DTSTART;VALUE=DATE:20270125");
  });
});
describe("Gochar immutable period projection", () => {
  it("reconstructs exact initial sidereal state and each sign's existing favorability/house rules", () => {
    const snapshot = snapshotAt(new Date("2027-01-01T00:00:00.000Z"));
    const period: ReadingPeriod = {
      start_utc: "2026-12-31T18:30:00.000Z",
      end_utc: "2027-02-01T18:30:00.000Z",
      positions: PLANETS.map((planet) => {
        const benefit = planetBenefit(planet, "aries", snapshot);
        return [
          planet.toLowerCase(),
          benefit.house,
          benefit.b > 0 ? "supportive" : benefit.b < 0 ? "challenging" : "neutral",
          benefit.retroReview,
        ];
      }),
    };
    for (const p of PLANETS) {
      const actual = snapshot.positions.get(p)!;
      expect(initialStates(period)[p.toLowerCase()]).toEqual({
        sign_index: actual.signIndex,
        retrograde: actual.retrograde,
      });
      const effects = planetEffects(p.toLowerCase(), [period]);
      expect(effects.length).toBe(12);
      for (const sign of HOROSCOPE_SIGNS) {
        const benefit = planetBenefit(p, sign, snapshot);
        const result = effects.find((e) => e.sign === sign)?.periods[0]!;
        expect(result.house).toBe(benefit.house);
        expect(result.quality).toBe(
          benefit.b > 0 ? "supportive" : benefit.b < 0 ? "challenging" : "neutral",
        );
      }
    }
  });
});
