import type { PlanetName } from "../engine/kundli";
import {
  FAVORABLE_HOUSES,
  HOROSCOPE_SIGNS,
  houseFromSign,
  PLANETS,
  vedhaObstructor,
} from "../horoscope/rules";
import type { Row } from "./repository";

export type Position = [planet: string, house: number, quality: string, retrograde: boolean];
export interface ReadingPeriod {
  start_utc: string;
  end_utc: string;
  positions: Position[];
}
export type InitialStates = Record<string, { sign_index: number; retrograde: boolean }>;
export interface EffectPeriod {
  start_utc: string;
  end_utc: string;
  house: number;
  quality: string;
  retrograde: boolean;
}

export function readingPeriods(reading: Row | undefined): ReadingPeriod[] {
  return Array.isArray(reading?.periods) ? (reading.periods as ReadingPeriod[]) : [];
}

export function initialStates(period: ReadingPeriod | undefined, sign = "aries"): InitialStates {
  const index = HOROSCOPE_SIGNS.findIndex((item) => item === sign);
  if (!period || index < 0) return {};
  return Object.fromEntries(
    period.positions.map(([planet, house, , retrograde]) => [
      planet,
      {
        sign_index: (house - 1 + index) % 12,
        retrograde: retrograde || planet === "rahu" || planet === "ketu",
      },
    ]),
  );
}

/** Any one sign's immutable period houses encode all planet sign indices. Apply
 * the same Favorable/Vedha rule used in composeSnapshot to project other signs.
 * Adjacent identical intervals merge, avoiding the 12 full reading payloads. */
export function planetEffects(planet: string, periods: ReadingPeriod[]) {
  const name = PLANETS.find((p) => p.toLowerCase() === planet);
  if (!name) return [];
  const results = HOROSCOPE_SIGNS.map((sign) => ({ sign, periods: [] as EffectPeriod[] }));
  const names = new Map(PLANETS.map((p) => [p.toLowerCase(), p]));
  for (const period of periods) {
    const indices = period.positions.flatMap(([p, house, , retrograde]) => {
      const n = names.get(p);
      return n ? [{ name: n, index: house - 1, retrograde }] : [];
    });
    const p = indices.find((position) => position.name === name);
    if (!p) continue;
    results.forEach((result, signIndex) => {
      const house = houseFromSign(p.index, signIndex);
      const favorable = FAVORABLE_HOUSES[name].includes(house);
      let quality = "challenging";
      if (favorable) {
        const houses = new Map<PlanetName, number>(
          indices.map((item) => [item.name, houseFromSign(item.index, signIndex)]),
        );
        quality = vedhaObstructor(name, house, houses) ? "neutral" : "supportive";
      }
      const retrograde = p.retrograde || planet === "rahu" || planet === "ketu";
      const previous = result.periods.at(-1);
      if (
        previous &&
        previous.house === house &&
        previous.quality === quality &&
        previous.retrograde === retrograde &&
        previous.end_utc === period.start_utc
      )
        previous.end_utc = period.end_utc;
      else
        result.periods.push({
          start_utc: period.start_utc,
          end_utc: period.end_utc,
          house,
          quality,
          retrograde,
        });
    });
  }
  return results;
}
