/**
 * Horoscope scorer + lucky attribution golden cases (Step 4; ruleset §2–§5).
 *
 * Snapshots are fabricated (all nine planets at chosen sign indexes) so each
 * favourable houses, Vedha pairs, exemptions, timing and presentation can
 * be checked in isolation.
 */
import { describe, expect, test } from "bun:test";
import type { PlanetName, PlanetPosition } from "../src/engine/kundli";
import { houseOrdinal, luckyAttribution, luckyBlockFor } from "../src/horoscope/lucky";
import {
  CATEGORY_WEIGHTS,
  HOROSCOPE_SIGNS,
  PLANETS,
  ratingFromScore,
  SATURN_HOUSE_PHASE,
  vedhaObstructor,
} from "../src/horoscope/rules";
import {
  aggregateCategory,
  categoryScore,
  dayOverallScore,
  driverFor,
  houseBucket,
  planetBenefit,
  type Snapshot,
  snapshotAt,
  snapshotForDay,
} from "../src/horoscope/score";

/** Fabricate a full 9-planet snapshot: planet → signIndex (0=Aries…), retro flags. */
function snap(
  at: Partial<Record<PlanetName, number>>,
  retro: Partial<Record<PlanetName, boolean>> = {},
  date = new Date("2026-11-24T00:05:00+05:30"),
): Snapshot {
  const positions = new Map<PlanetName, PlanetPosition>();
  for (const p of PLANETS) {
    const signIndex = at[p] ?? 0;
    positions.set(p, {
      planet: p,
      lon: signIndex * 30 + 5,
      sign: "test",
      signIndex,
      nakshatra: "Ashwini",
      nakshatraIndex: 0,
      pada: 1,
      retrograde: retro[p] ?? false,
    });
  }
  return { date, positions };
}

describe("rules tables", () => {
  test("category weights sum to 1 where defined", () => {
    for (const [cat, weights] of Object.entries(CATEGORY_WEIGHTS)) {
      const sum = Object.values(weights).reduce<number>((a, w) => a + (w ?? 0), 0);
      expect(sum).toBeCloseTo(1, 5);
      void cat;
    }
  });

  test("Saturn phase table covers exactly Sade Sati + Dhaiya + Ashtama houses", () => {
    expect(Object.keys(SATURN_HOUSE_PHASE).sort()).toEqual(["1", "12", "2", "4", "8"]);
  });

  test("Vedha honours the classical exemptions and treats the Moon as an obstructor", () => {
    // positions: planet → HOUSE number for Aries
    const positions = new Map<PlanetName, number>([
      ["Sun", 3],
      ["Saturn", 12], // obstructs Jupiter@2 (pair 2←12)
      ["Moon", 1],
      ["Mercury", 5], // would obstruct Moon@1, but Moon↔Mercury is exempt
      ["Mars", 5], // also obstructs Moon@1 — Moon↔Mars is NOT exempt
    ]);
    expect(vedhaObstructor("Jupiter", 2, positions)).toBe("Saturn");
    expect(vedhaObstructor("Sun", 3, positions)).toBeNull(); // exemption
    expect(vedhaObstructor("Moon", 1, positions)).toBe("Mars"); // Mercury exempt, Mars is not
    // nodes receive no vedha (VEDHA_PAIRS empty)
    expect(vedhaObstructor("Rahu", 3, positions)).toBeNull();
    const moonOnly = new Map<PlanetName, number>([["Moon", 5]]);
    expect(vedhaObstructor("Mercury", 2, moonOnly)).toBeNull();
    expect(vedhaObstructor("Sun", 11, moonOnly)).toBe("Moon");
    // Mars@3 obstructed by a planet in house 12 — Saturn is there
    expect(vedhaObstructor("Mars", 3, positions)).toBe("Saturn");
    // nobody at the obstructing house → null
    expect(vedhaObstructor("Venus", 6, positions)).toBeNull(); // pair 6←7, house 7 empty
  });

  test("Sastri's Venus Vedha pairs are 11→3 and 12→6", () => {
    const positions = new Map<PlanetName, number>([
      ["Moon", 3],
      ["Mars", 6],
    ]);
    expect(vedhaObstructor("Venus", 11, positions)).toBe("Moon");
    expect(vedhaObstructor("Venus", 12, positions)).toBe("Mars");
  });
});

describe("planetBenefit", () => {
  test("favorable without vedha → b = 1", () => {
    const s = snap({ Sun: 2 }); // Sun in Gemini = house 3 from Aries
    const ben = s.positions.get("Sun");
    void ben;

    const r = planetBenefit("Sun", "aries", s);
    expect(r.b).toBe(1);
    expect(r.favorable).toBe(true);
    expect(r.vedha).toBe(false);
  });

  test("Vedha makes the blocked placement neutral", () => {
    // Jupiter in Taurus (house 2, favorable); Saturn in Pisces (house 12) obstructs Jupiter@2
    const s = snap({ Jupiter: 1, Saturn: 11 });

    const r = planetBenefit("Jupiter", "aries", s);
    expect(r.favorable).toBe(true);
    expect(r.vedha).toBe(true);
    expect(r.b).toBe(0);
    expect(houseBucket("Jupiter", "aries", s)).toBe("neutral");
  });

  test("Sun↔Saturn exemption keeps Sun at b = 1", () => {
    // Sun in Gemini (house 3); Saturn in Sagittarius (house 9) — exempt pair
    const s = snap({ Sun: 2, Saturn: 8 });

    const r = planetBenefit("Sun", "aries", s);
    expect(r.vedha).toBe(false);
    expect(r.b).toBe(1);
  });

  test("retrograde is a review cue for planets and leaves the score intact", () => {
    const s = snap({ Mercury: 1, Rahu: 2 }, { Mercury: true, Rahu: true });
    const merc = planetBenefit("Mercury", "aries", s); // Taurus = house 2 (favorable for Mercury)
    expect(merc.retroReview).toBe(true);
    expect(merc.b).toBe(1);
    const rahu = planetBenefit("Rahu", "aries", s); // Gemini = house 3 (favorable for nodes)
    expect(rahu.b).toBe(1);
    expect(rahu.retroReview).toBe(false);
  });

  test("retrograde does not deepen an unfavorable placement", () => {
    const s = snap({ Mars: 0 }, { Mars: true });
    const r = planetBenefit("Mars", "aries", s);
    expect(r.b).toBe(-1);
    expect(r.retroReview).toBe(true);
  });

  test("Rahu and Ketu use the Sun's favourable houses including house 10", () => {
    expect(planetBenefit("Rahu", "aries", snap({ Rahu: 9, Ketu: 3 })).b).toBe(1);
    expect(planetBenefit("Ketu", "aries", snap({ Ketu: 9, Rahu: 3 })).b).toBe(1);
  });

  test("non-favorable houses are unfavorable (−1) per §2.1", () => {
    const s = snap({ Sun: 0 }); // Aries = house 1
    expect(planetBenefit("Sun", "aries", s).b).toBe(-1);
  });
});

describe("houseBucket", () => {
  test("the Moon's eighth house is Chandrashtama and Mercury can be favourable there", () => {
    const s = snap({ Sun: 7, Moon: 7, Mars: 7, Mercury: 7, Jupiter: 7, Venus: 7, Saturn: 7 });
    expect(houseBucket("Moon", "aries", s)).toBe("chandrashtama");
    expect(houseBucket("Mercury", "aries", s)).toBe("fav");
  });
});

describe("categoryScore", () => {
  test("fully favorable health day scores 1.0 → excellent", () => {
    const s = snap({ Moon: 0, Sun: 2, Saturn: 5, Mars: 5, Rahu: 5, Ketu: 10, Jupiter: 3 });
    // Moon h1, Sun h3, Saturn h6, Mars h6, Rahu h6, Ketu h11 — all favorable;
    const cs = categoryScore("health", "aries", s);
    expect(cs.score).toBeCloseTo(1.0, 5);
    expect(cs.rating).toBe("excellent");
  });

  test("Saturn's rising phase adds no extra score penalty", () => {
    const s = snap({ Moon: 0, Sun: 2, Saturn: 11, Mars: 5, Rahu: 5, Ketu: 10, Jupiter: 3 });
    // Saturn h12 contributes −0.2. The Moon's Vedha house is empty.
    const cs = categoryScore("health", "aries", s);
    expect(cs.score).toBeCloseTo(0.6, 5);
    expect(cs.rating).toBe("excellent");
  });

  test("an entirely unfavourable day reaches the lower bound", () => {
    const s = snap({ Moon: 7, Sun: 0, Saturn: 11, Mars: 11, Rahu: 0, Ketu: 1, Jupiter: 3 });
    // Moon h8 −0.3, Sun h1 −0.2, Saturn h12 −0.2, Mars h12 −0.15, Rahu h1 −0.1, Ketu h2 −0.05
    // The signed weights sum to −1.0.
    const cs = categoryScore("health", "aries", s);
    expect(cs.score).toBeCloseTo(-1, 5);
    expect(cs.rating).toBe("challenging");
  });

  test("Jupiter in house one uses the ordinary transit score", () => {
    const s = snap({ Mercury: 3, Jupiter: 0, Venus: 1, Moon: 5 });
    // Mercury h4 +0.4, Jupiter h1 −0.35, Venus h2 +0.15, Moon h6 +0.1.
    const cs = categoryScore("education", "aries", s);
    expect(cs.score).toBeCloseTo(0.3, 5);
    expect(cs.rating).toBe("good");
  });

  test("retrograde flag surfaces as retroReview for Mercury/Jupiter/Saturn categories", () => {
    const s = snap({ Mercury: 3 }, { Mercury: true });
    const cs = categoryScore("education", "aries", s);
    expect(cs.retroReview).toBe(true);
  });
});

describe("rating bands (§4.2)", () => {
  test("exact thresholds", () => {
    expect(ratingFromScore(0.35)).toBe("excellent");
    expect(ratingFromScore(0.34)).toBe("good");
    expect(ratingFromScore(0.1)).toBe("good");
    expect(ratingFromScore(0.09)).toBe("moderate");
    expect(ratingFromScore(-0.09)).toBe("moderate");
    expect(ratingFromScore(-0.1)).toBe("challenging"); // band rule is >−0.10, not ≥
    expect(ratingFromScore(-0.11)).toBe("challenging");
  });
});

describe("aggregation", () => {
  test("dayOverallScore = mean of six daily categories", () => {
    const s = snap({ Moon: 0, Sun: 2, Saturn: 5, Mars: 5, Rahu: 5, Ketu: 10, Jupiter: 3 });
    const expected =
      (categoryScore("health", "aries", s).score +
        categoryScore("education", "aries", s).score +
        categoryScore("career", "aries", s).score +
        categoryScore("wealth", "aries", s).score +
        categoryScore("love", "aries", s).score +
        categoryScore("family", "aries", s).score) /
      6;
    expect(dayOverallScore("aries", s)).toBeCloseTo(expected, 5);
  });

  test("aggregateCategory averages per-day scores across snapshots", () => {
    const s1 = snap({ Moon: 0, Sun: 2, Saturn: 5, Mars: 5, Rahu: 5, Ketu: 10, Jupiter: 3 });
    const s2 = snap({ Moon: 7, Sun: 0, Saturn: 11, Mars: 11, Rahu: 0, Ketu: 1, Jupiter: 3 });
    const agg = aggregateCategory("health", "aries", [s1, s2]);
    expect(agg.score).toBeCloseTo(0, 5);
    expect(agg.rating).toBe("moderate");
  });

  test("driverFor picks the dominating slow planet (jupiter-good)", () => {
    const s = snap({ Jupiter: 1, Venus: 0, Moon: 1, Mars: 0 });
    // love contributions: Jupiter w.15×+1 = 0.15; mixed = Venus .4×(+1) + Moon .3×(−1)
    // + Mars .15×(−1) = −0.05 → |jupiter| dominates → jupiter-good
    expect(driverFor("love", "aries", [s])).toBe("jupiter-good");
  });
});

describe("lucky attribution (§5)", () => {
  test("strongest benefic wins with basis planet_of_day", () => {
    const s = snap({ Jupiter: 1, Venus: 11, Sun: 2 });
    // Jupiter h2 (+1) beats Sun h3 (+1)? strict > keeps FIRST planet on tie → Sun (PLANETS order)
    const attr = luckyAttribution("aries", s);
    expect(attr.basis).toBe("planet_of_day");
    expect(attr.planet).toBe("Sun"); // tie at b=1 → PLANETS order (Sun before Jupiter)
    expect(attr.house).toBe(3);
  });

  test("Ketu may win the triad but direction stays null (§5)", () => {
    // Only Ketu favorable: Ketu h3 (+1); everyone else unfavorable or non-favorable
    const s = snap({
      Sun: 0,
      Moon: 1,
      Mars: 0,
      Mercury: 0,
      Jupiter: 3,
      Venus: 5,
      Saturn: 0,
      Rahu: 0,
      Ketu: 2,
    });
    // Ketu in Gemini = house 3 (+1). Rahu h1 (−1). Jupiter h4 (unfav). Venus h6 (unfav).
    const block = luckyBlockFor("aries", s);
    expect(block.planet).toBe("Ketu");
    expect(block.direction).toBeNull();
    expect(block.deity.en).toBe("Ketu");
    expect(block.number).toBe(7);
  });

  test("weekday basis applies when no planet is positive", () => {
    const s = snap({
      Sun: 0,
      Moon: 1,
      Mars: 0,
      Mercury: 0,
      Jupiter: 3,
      Venus: 5,
      Saturn: 0,
      Rahu: 0,
      Ketu: 0,
    });
    const attr = luckyAttribution("aries", s);
    expect(attr.basis).toBe("weekday");
    expect(attr.house).toBeNull();
  });

  test("house ordinals", () => {
    expect(houseOrdinal(1)).toBe("1st");
    expect(houseOrdinal(2)).toBe("2nd");
    expect(houseOrdinal(3)).toBe("3rd");
    expect(houseOrdinal(4)).toBe("4th");
    expect(houseOrdinal(11)).toBe("11th");
    expect(houseOrdinal(12)).toBe("12th");
  });
});

describe("real ephemeris smoke", () => {
  test("snapshotAt returns all nine planets for a real instant", () => {
    const s = snapshotAt(new Date("2026-11-24T00:05:00+05:30"));
    expect(s.positions.size).toBe(9);
    for (const sign of HOROSCOPE_SIGNS) {
      const score = dayOverallScore(sign, s);
      expect(Number.isFinite(score)).toBe(true);
      expect(Math.abs(score)).toBeLessThanOrEqual(1 + Number.EPSILON);
    }
  });

  test("the two Moon placements contribute in proportion to their time in the civil date", () => {
    const day = snapshotForDay("2026-01-02");
    const windows = day.moonWindows!;
    expect(windows).toHaveLength(2);
    expect(windows.map(({ snapshot }) => snapshot.positions.get("Moon")!.sign)).toEqual([
      "Taurus",
      "Gemini",
    ]);
    expect(windows[0]!.weight).toBeCloseTo((9 * 60 + 26) / (24 * 60), 3);
    const expected = windows.reduce(
      (sum, { snapshot, weight }) =>
        sum + weight * categoryScore("health", "aries", snapshot).score,
      0,
    );
    expect(categoryScore("health", "aries", day).score).toBeCloseTo(expected, 8);
  });

  test("a lunar obstruction applies only to the fraction of the day it lasts", () => {
    const early = snap({ Sun: 2, Moon: 8 });
    const late = snap({ Sun: 2, Moon: 9 });
    const day = {
      ...late,
      moonWindows: [
        { snapshot: early, weight: 0.25 },
        { snapshot: late, weight: 0.75 },
      ],
    };
    const sun = categoryScore("health", "aries", day).contributions.find(
      ({ planet }) => planet === "Sun",
    );
    expect(sun?.value).toBeCloseTo(0.2 * 0.75, 8);
    expect(luckyAttribution("aries", day, [day], ["Sun"]).b).toBeCloseTo(0.75, 8);
  });
});
