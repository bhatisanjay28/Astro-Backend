/**
 * Horoscope scorer (Horoscope Upgrade Step 4; ruleset 03-ruleset.md §3–§5, §8).
 *
 * Turns a day's sidereal snapshot into per-planet benefit values, category
 * scores, rating bands and the derived flags (retro review, chandrashtama,
 * Sade Sati phase, drivers). Pure functions — the generator feeds it
 * `planetaryPositions` snapshots and calendar day lists.
 */
import { moonSiderealLon } from "../engine/bodies";
import {
  nakshatraOf,
  type PlanetName,
  type PlanetPosition,
  planetaryPositions,
  signOf,
} from "../engine/kundli";
import { addDays, istStartOfDay } from "./ist";
import { moonForDay } from "./moon";
import {
  CATEGORY_WEIGHTS,
  FAVORABLE_HOUSES,
  type HoroscopeSign,
  houseFromSign,
  PLANETS,
  type Rating,
  ratingFromScore,
  SATURN_HOUSE_PHASE,
  signIndex,
  vedhaObstructor,
} from "./rules";

export interface Snapshot {
  date: Date;
  positions: Map<PlanetName, PlanetPosition>;
  moonWindows?: Array<{ snapshot: Snapshot; weight: number }>;
}

/** Sidereal snapshot for an instant (IST day ⇒ evaluate at day start, 00:05 IST convention). */
export function snapshotAt(instant: Date): Snapshot {
  const positions = planetaryPositions({
    datetime: instant,
    latitude: 28.6139, // Delhi reference meridian — house counting is zodiacal,
    longitude: 77.209, // so the lat/lng only anchor the ephemeris time conversion
  });
  return { date: instant, positions: new Map(positions.map((p) => [p.planet, p])) };
}

export function snapshotForDay(dateKey: string, moon = moonForDay(dateKey)): Snapshot {
  const from = istStartOfDay(dateKey).getTime();
  const to = istStartOfDay(addDays(dateKey, 1)).getTime();
  const anchor = snapshotAt(new Date(from + 5 * 60_000));
  const ingressTimes = moon.changes
    .filter((change) => change.kind === "sign")
    .map(({ at }) => Date.parse(at));
  if (!ingressTimes.length) return anchor;

  const boundaries = [from, ...ingressTimes, to];
  const moonWindows = boundaries.slice(1).map((end, index) => {
    const start = boundaries[index]!;
    const lon = moonSiderealLon(new Date(start + (end - start) / 2));
    const positions = new Map(anchor.positions);
    positions.set("Moon", {
      planet: "Moon",
      lon,
      ...signOf(lon),
      ...nakshatraOf(lon),
      retrograde: false,
    });
    return { snapshot: { date: anchor.date, positions }, weight: (end - start) / (to - from) };
  });
  const longest = moonWindows.reduce((best, window) =>
    window.weight > best.weight ? window : best,
  );
  return { ...longest.snapshot, moonWindows };
}

export interface PlanetBenefit {
  b: number; // −1 … +1 (ruleset §3 scale)
  house: number;
  favorable: boolean;
  vedha: boolean;
  retroReview: boolean;
}

/** §3 — per-planet daily favorability value for one sign. */
export function planetBenefit(
  planet: PlanetName,
  sign: HoroscopeSign,
  snap: Snapshot,
): PlanetBenefit {
  const pos = snap.positions.get(planet);
  if (!pos) throw new Error(`missing position for ${planet}`);
  const sIdx = signIndex(sign);
  const house = houseFromSign(pos.signIndex, sIdx);
  const isFavorable = FAVORABLE_HOUSES[planet].includes(house);

  let b: number;
  let vedha = false;
  if (isFavorable) {
    const obstructor = vedhaObstructor(planet, house, houseMap(snap, sIdx));
    if (obstructor) {
      b = 0;
      vedha = true;
    } else {
      b = 1;
    }
  } else {
    // §2.1: every planet's non-favorable houses are unfavorable ("rest" in the table).
    b = -1;
  }

  const retroReview = pos.retrograde && planet !== "Rahu" && planet !== "Ketu";
  return { b, house, favorable: isFavorable, vedha, retroReview };
}

export function dayPlanetInfluence(planet: PlanetName, sign: HoroscopeSign, snap: Snapshot) {
  if (!snap.moonWindows) return [{ ...planetBenefit(planet, sign, snap), weight: 1 }];
  return snap.moonWindows.map(({ snapshot, weight }) => ({
    ...planetBenefit(planet, sign, snapshot),
    weight,
  }));
}

/** Planet → house-from-`sign` map for vedha lookups (vedhaObstructor expects houses, not signIndexes). */
function houseMap(snap: Snapshot, sign: number): Map<PlanetName, number> {
  return new Map([...snap.positions].map(([p, pp]) => [p, houseFromSign(pp.signIndex, sign)]));
}

export type Bucket = "fav" | "neutral" | "unfav" | "chandrashtama";

/** Library §3 pb bucket — favorability bucket of a planet's house for one sign. */
export function houseBucket(planet: PlanetName, sign: HoroscopeSign, snap: Snapshot): Bucket {
  const pos = snap.positions.get(planet);
  if (!pos) return "neutral";
  const house = houseFromSign(pos.signIndex, signIndex(sign));
  if (planet === "Moon" && house === 8) return "chandrashtama";
  const benefit = planetBenefit(planet, sign, snap);
  if (benefit.vedha) return "neutral";
  if (benefit.favorable) return "fav";
  return "unfav"; // §2.1 treats non-favorable as unfavorable (see hasExplicitUnfavorable)
}

export interface CategoryScore {
  category: string;
  score: number;
  rating: Rating;
  retroReview: boolean;
  topPositive: { planet: PlanetName; house: number; b: number } | null;
  topNegative: { planet: PlanetName; house: number; b: number } | null;
  contributions: TransitContribution[];
}

interface TransitContribution {
  planet: PlanetName;
  house: number;
  value: number;
}

/** Average transit contributions over the day's Moon sign intervals. */
export function categoryScore(
  category: string,
  sign: HoroscopeSign,
  snap: Snapshot,
): CategoryScore {
  const weights = CATEGORY_WEIGHTS[category];
  if (!weights) throw new Error(`unknown category ${category}`);
  let score = 0;
  let retroReview = false;
  let topPositive: CategoryScore["topPositive"] = null;
  let topNegative: CategoryScore["topNegative"] = null;
  const placements = new Map<string, TransitContribution>();

  for (const [planetRaw, w] of Object.entries(weights) as Array<[PlanetName, number | undefined]>) {
    if (w === undefined) continue;
    for (const ben of dayPlanetInfluence(planetRaw, sign, snap)) {
      if (ben.retroReview) retroReview = true;
      const value = w * ben.b * ben.weight;
      score += value;
      const key = `${planetRaw}/${ben.house}`;
      const existing = placements.get(key);
      if (existing) existing.value += value;
      else placements.set(key, { planet: planetRaw, house: ben.house, value });
    }
  }
  const contributions = [...placements.values()];
  for (const { planet, house, value } of contributions) {
    if (value > 0 && (!topPositive || value > topPositive.b)) {
      topPositive = { planet, house, b: value };
    }
    if (value < 0 && (!topNegative || value < topNegative.b)) {
      topNegative = { planet, house, b: value };
    }
  }

  return {
    category,
    score,
    rating: ratingFromScore(score),
    retroReview,
    topPositive,
    topNegative,
    contributions,
  };
}

/** Overall day score for a sign = mean of the six daily categories (§7.4 best/testing basis). */
export const DAILY_CATEGORIES = [
  "health",
  "education",
  "career",
  "wealth",
  "love",
  "family",
] as const;

export function dayOverallScore(sign: HoroscopeSign, snap: Snapshot): number {
  let sum = 0;
  for (const cat of DAILY_CATEGORIES) sum += categoryScore(cat, sign, snap).score;
  return sum / DAILY_CATEGORIES.length;
}

/** §4.5 aggregation — mean of per-day category scores. */
export function aggregateCategory(
  category: string,
  sign: HoroscopeSign,
  snaps: Snapshot[],
): { score: number; rating: Rating; retroReview: boolean; basis?: TransitContribution } {
  let sum = 0;
  let retroReview = false;
  const placements = new Map<string, TransitContribution>();
  for (const snap of snaps) {
    const cs = categoryScore(category, sign, snap);
    sum += cs.score;
    if (cs.retroReview) retroReview = true;
    for (const contribution of cs.contributions) {
      const key = `${contribution.planet}/${contribution.house}`;
      const placement = placements.get(key);
      if (placement) placement.value += contribution.value;
      else placements.set(key, { ...contribution });
    }
  }
  const score = snaps.length ? sum / snaps.length : 0;
  const basis = [...placements.values()].sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
  return {
    score,
    rating: ratingFromScore(score),
    retroReview,
    basis: basis?.value ? basis : undefined,
  };
}

/** Sade Sati phase info for a sign from Saturn's current house (§4.3), or null. */
export function sadeSatiPhaseFor(sign: HoroscopeSign, snap: Snapshot) {
  const house = houseFromSign(snap.positions.get("Saturn")!.signIndex, signIndex(sign));
  const phase = SATURN_HOUSE_PHASE[house];
  return phase ? { house, ...phase } : null;
}

/** Yearly driver (§7.2): which slow-planet factor dominated the area's year. */
export type Driver = "jupiter-good" | "saturn-phase" | "rahu-axis" | "mixed" | "steady";

export function driverFor(category: string, sign: HoroscopeSign, snaps: Snapshot[]): Driver {
  let jup = 0;
  let sat = 0;
  let rahu = 0;
  let other = 0;
  const weights = CATEGORY_WEIGHTS[category] ?? {};
  for (const snap of snaps) {
    for (const [planet, w] of Object.entries(weights) as Array<[PlanetName, number | undefined]>) {
      if (w === undefined) continue;
      const value = dayPlanetInfluence(planet, sign, snap).reduce(
        (total, ben) => total + w * ben.b * ben.weight,
        0,
      );
      if (planet === "Jupiter") jup += value;
      else if (planet === "Saturn") sat += value;
      else if (planet === "Rahu" || planet === "Ketu") rahu += value;
      else other += value;
    }
  }
  const n = Math.max(1, snaps.length);
  const parts = [
    { name: "jupiter-good", v: jup / n },
    { name: "saturn-phase", v: sat / n },
    { name: "rahu-axis", v: rahu / n },
    { name: "mixed", v: other / n },
  ].sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const top = parts[0]!;
  // If nothing clearly dominates, the year reads as "steady".
  if (Math.abs(top.v) < 0.05) return "steady";
  if (top.name === "jupiter-good" && top.v < 0) return "mixed";
  return top.name as Driver;
}
