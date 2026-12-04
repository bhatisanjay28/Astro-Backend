import { moonSiderealLon } from "../engine/bodies";
import { findWrappedCrossing } from "../engine/finders";
import { zodiacBoundary, zodiacSection } from "../engine/longitude";
import { NAKSHATRAS, NAKSHATRAS_HI } from "../engine/names";
import { addDays, istStartOfDay } from "./ist";
import { HOROSCOPE_SIGNS, SIGN_EN, SIGN_HI } from "./rules";

export interface MoonChange {
  at: string;
  kind: "sign" | "nakshatra";
  en: string;
  hi: string;
}

export function moonForDay(dateKey: string) {
  const from = istStartOfDay(dateKey);
  const to = istStartOfDay(addDays(dateKey, 1));
  const startLon = moonSiderealLon(from);
  const endLon = moonSiderealLon(new Date(to.getTime() - 1));
  const startSign = zodiacSection(startLon, 12);
  const startStar = zodiacSection(startLon, 27);
  const changes: MoonChange[] = [];
  for (const count of [12, 27]) {
    const first = zodiacSection(startLon, count);
    const last = zodiacSection(endLon, count);
    for (
      let index = (first + 1) % count;
      index !== (last + 1) % count;
      index = (index + 1) % count
    ) {
      const at = findWrappedCrossing(moonSiderealLon, zodiacBoundary(index, count), from, 1, 10);
      if (!at || at >= to) continue;
      const sign = HOROSCOPE_SIGNS[index]!;
      changes.push({
        at: at.toISOString(),
        kind: count === 12 ? "sign" : "nakshatra",
        en: count === 12 ? SIGN_EN[sign] : NAKSHATRAS[index]!,
        hi: count === 12 ? SIGN_HI[sign] : NAKSHATRAS_HI[index]!,
      });
    }
  }
  const sign = HOROSCOPE_SIGNS[startSign]!;
  return {
    sign: { en: SIGN_EN[sign], hi: SIGN_HI[sign] },
    nakshatra: { en: NAKSHATRAS[startStar]!, hi: NAKSHATRAS_HI[startStar]! },
    changes: changes.sort((a, b) => a.at.localeCompare(b.at)),
    signIndices: [startSign, zodiacSection(endLon, 12)],
  };
}
