import { moonSiderealLon, sunRiseSet } from "./bodies";
import { findWrappedCrossing } from "./finders";
import { VAARS } from "./names";
import type { Panchang, PanchangLocation, Segment } from "./panchang";

const DAY_MS = 86_400_000;
const STAR_SPAN = 360 / 27;
const DUR_DAY = [[14], [9, 12], [4], [8], [6, 12], [4, 9], [1, 2]];
const THYAJYAM = [
  [50],
  [24],
  [30],
  [40],
  [14],
  [21],
  [30],
  [20],
  [32],
  [30],
  [20],
  [18],
  [21],
  [20],
  [14],
  [14],
  [10],
  [14],
  [20, 56],
  [24],
  [20],
  [10],
  [10],
  [18],
  [16],
  [24],
  [30],
];
const VARJYAM_SOURCE =
  "https://www.drikpanchang.com/tutorials/panchang-utilities/nakshatra-thyajyam.html";
const DAILY_SOURCE = "https://www.drikpanchang.com/panchang/day-panchang.html";

function segment(
  name: string,
  name_hi: string,
  start: number,
  end: number,
  source: string,
): Segment {
  return {
    name,
    name_hi,
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    source,
    verified: false,
  };
}

export function dailyBrahmaMuhurta(panchang: Panchang, location: PanchangLocation): Segment[] {
  const sunrise = Date.parse(panchang.vedic_day.sunrise);
  const previousSunset = sunRiseSet(
    new Date(sunrise - DAY_MS),
    location.latitude,
    location.longitude,
  ).set?.getTime();
  if (previousSunset === undefined || previousSunset >= sunrise) return [];
  const unit = (sunrise - previousSunset) / 15;
  return [segment("Brahma Muhurta", "ब्रह्म मुहूर्त", sunrise - 2 * unit, sunrise - unit, DAILY_SOURCE)];
}

export function muhuratAvoidances(panchang: Panchang) {
  const sunrise = Date.parse(panchang.vedic_day.sunrise);
  const sunset = Date.parse(panchang.vedic_day.sunset);
  const next = Date.parse(panchang.vedic_day.next_sunrise);
  const weekday = VAARS.findIndex((name) => name === panchang.vaar.name);
  const dur = (from: number, to: number, slot: number) => {
    const unit = (to - from) / 15;
    return segment(
      "Dur Muhurat",
      "दुर्मुहूर्त",
      from + (slot - 1) * unit,
      from + slot * unit,
      DAILY_SOURCE,
    );
  };
  const durmuhurta = (DUR_DAY[weekday] ?? []).map((slot) => dur(sunrise, sunset, slot));
  if (weekday === 2) durmuhurta.push(dur(sunset, next, 7));

  const varjyam: Segment[] = [];
  for (const limb of panchang.nakshatra) {
    const limbStart = Date.parse(limb.start);
    const limbEnd = Date.parse(limb.end);
    const start =
      limbStart === sunrise
        ? findWrappedCrossing(
            moonSiderealLon,
            (limb.index - 1) * STAR_SPAN,
            new Date(sunrise - 2 * DAY_MS),
            2.01,
            10,
          )?.getTime()
        : limbStart;
    const end =
      limb.end_kind === "day_end"
        ? findWrappedCrossing(
            moonSiderealLon,
            (limb.index * STAR_SPAN) % 360,
            new Date(start ?? limbStart),
            2,
            10,
          )?.getTime()
        : limbEnd;
    if (start === undefined || end === undefined || end <= start) {
      throw new Error("Could not resolve the full Nakshatra for Varjyam");
    }
    const unit = (end - start) / 60;
    for (const offset of THYAJYAM[limb.index - 1] ?? []) {
      const a = start + offset * unit;
      const b = start + (offset + 4) * unit;
      if (a < next && b > sunrise) varjyam.push(segment("Varjyam", "वर्ज्य", a, b, VARJYAM_SOURCE));
    }
  }
  return {
    rahu_kaal: [panchang.rahu_kaal],
    yamaganda: [panchang.yamaganda],
    gulika: [panchang.gulika],
    durmuhurta,
    varjyam,
  };
}

export const MUHURAT_AVOIDANCES = [
  "rahu_kaal",
  "yamaganda",
  "gulika",
  "durmuhurta",
  "varjyam",
] as const;
export type MuhuratAvoidance = (typeof MUHURAT_AVOIDANCES)[number];
