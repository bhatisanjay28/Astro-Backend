/**
 * Panchang computation (Epic 1.2) — deterministic, pure functions (PRD §8).
 *
 * Conventions (documented choices, PRD §5.3):
 *  - Vedic day runs sunrise → next sunrise (not midnight).
 *  - Lahiri ayanamsha, IANA timezones.
 *  - Limb windows list EVERY occurrence inside the Vedic day, each with
 *    start/end instants.
 *  - Day-segment tables (Rahu Kaal etc.) use the widely-published proportional
 *    method and carry `verified: false` until Jyotishi review (P11).
 */

import {
  elongation,
  moonRiseSet,
  moonSiderealLon,
  sunMoonSumSidereal,
  sunRiseSet,
  sunSiderealLon,
} from "./bodies";
import { type ChoghadiyaSlot, choghadiyaDay } from "./choghadiya";
import { civilDateInZone, civilDayStart, shiftCivilDate } from "./civil-date";
import { findWrappedCrossing, nextCrossing } from "./finders";
import { hinduCalendar, type LocalizedName } from "./hinduCalendar";
import { type HoraSlot, horaDay } from "./hora";
import { zodiacSection } from "./longitude";
import {
  daySegmentTables,
  karanaName,
  karanaNameHi,
  NAKSHATRAS,
  NAKSHATRAS_HI,
  SEGMENTS_HI,
  TITHIS,
  TITHIS_HI,
  VAARS,
  VAARS_HI,
  YOGAS,
  YOGAS_HI,
} from "./names";

export interface LimbWindow {
  index: number; // 1-based (tithi/nakshatra/yoga/karana)
  name: string;
  name_hi?: string;
  start: string; // ISO instant
  end: string; // ISO instant
  end_kind: "crossing" | "day_end";
}

export interface Segment {
  name: string;
  name_hi?: string;
  start: string;
  end: string;
  verified: boolean;
  source: string;
}

/** Epic 9.3 (D12): server-side "what the user should see right now". */
export interface ActiveLimb {
  window: LimbWindow | null;
  next: LimbWindow | null;
}

export interface ActiveLimbs {
  /** ISO instant the picks were computed against (deterministic traceability). */
  as_of: string;
  tithi: ActiveLimb;
  nakshatra: ActiveLimb;
  yoga: ActiveLimb;
  karana: ActiveLimb;
}

export interface Panchang {
  city?: { slug: string; name: string; name_hi?: string };
  date: string;
  timezone: string;
  vedic_day: { sunrise: string; next_sunrise: string; sunset: string };
  vaar: { name: string; name_hi: string };
  tithi: LimbWindow[];
  nakshatra: LimbWindow[];
  yoga: LimbWindow[];
  karana: LimbWindow[];
  rahu_kaal: Segment;
  yamaganda: Segment;
  gulika: Segment;
  abhijit: Segment;
  brahma_muhurta: Segment;
  moonrise: string | null;
  moonset: string | null;
  /** Epic 1.7 — Hindu lunar month (Amanta + Purnimanta) and Samvat years. */
  hindu_month: {
    amanta: LocalizedName;
    purnimanta: LocalizedName;
    paksha: LocalizedName;
    adhika: boolean;
    kshaya: boolean;
    /** Epic 1.9 — the site-configured display month (primary of the two). */
    primary: LocalizedName;
  };
  samvat: { vikram: number; shaka: number };
  choghadiya: { day: ChoghadiyaSlot[]; night: ChoghadiyaSlot[] };
  hora: { day: HoraSlot[]; night: HoraSlot[] };
  /** Epic 9.3 (D12) — server-picked current/upcoming limbs (frontend renders, never computes). */
  active: ActiveLimbs;
  engine_version: string;
}

export const ENGINE_VERSION = "1.6.1";

const DAY_MS = 86400000;
const DEG_PER_DAY_ELONGATION = 10; // true ≈ 12.2 — keep below for safe search hops
const DEG_PER_DAY_MOON = 11; // true ≈ 13.2
const DEG_PER_DAY_SUM = 12; // true ≈ 14.2

function iso(d: Date): string {
  return d.toISOString();
}

export class VedicDayUnavailable extends Error {}

export type PanchangLocation = { latitude: number; longitude: number; timezone: string };

function panchangTithiName(index: number) {
  return {
    name: `${index < 15 ? "Shukla" : "Krishna"} ${TITHIS[index]}`,
    name_hi: `${index < 15 ? "शुक्ल" : "कृष्ण"} ${TITHIS_HI[index] ?? TITHIS[index]}`,
  };
}

/** The two limbs at sunrise used by the month grid. */
export function panchangCalendarDay(date: string, location: PanchangLocation) {
  const { sunrise } = vedicDay(date, location);
  const tithi = Math.floor(elongation(sunrise) / 12);
  const nakshatra = zodiacSection(moonSiderealLon(sunrise), 27);
  return {
    date,
    tithi: panchangTithiName(tithi),
    nakshatra: { name: NAKSHATRAS[nakshatra], name_hi: NAKSHATRAS_HI[nakshatra] },
  };
}

export function vedicDay(date: string, { latitude, longitude, timezone }: PanchangLocation) {
  const start = civilDayStart(date, timezone);
  const tomorrow = shiftCivilDate(date, 1);
  const nextStart =
    civilDayStart(tomorrow, timezone) ?? civilDayStart(shiftCivilDate(tomorrow, 1), timezone);
  if (!start || !nextStart) throw new VedicDayUnavailable("Local civil date does not exist");

  const sun = sunRiseSet(start, latitude, longitude);
  const { rise: sunrise } = sun;
  const { rise: nextSunrise } = sunRiseSet(nextStart, latitude, longitude);
  if (
    !sunrise ||
    sunrise >= nextStart ||
    !nextSunrise ||
    civilDateInZone(nextSunrise, timezone) !== civilDateInZone(nextStart, timezone)
  ) {
    throw new VedicDayUnavailable("Sunrise is unavailable on the selected or following day");
  }
  const sunset =
    sun.set && sun.set > sunrise ? sun.set : sunRiseSet(sunrise, latitude, longitude).set;
  if (!sunset || sunset >= nextSunrise) {
    throw new VedicDayUnavailable("Sunset is unavailable during the Vedic day");
  }
  return { sunrise, sunset, nextSunrise };
}

function weekdayOfSunrise(sunrise: Date, timezone: string): number {
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short" }).format(
    sunrise,
  );
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd);
}

/** The five limbs at the birth instant. Vara is unavailable without a nearby sunrise. */
export function panchangAtBirth(
  instant: Date,
  date: string,
  location: PanchangLocation,
  longitudes: { moon: number; sun: number },
) {
  const difference = (longitudes.moon - longitudes.sun + 360) % 360;
  const sum = (longitudes.moon + longitudes.sun) % 360;
  const nakshatra = zodiacSection(longitudes.moon, 27);
  const yoga = Math.floor(sum / (360 / 27));
  const karana = Math.floor(difference / 6);
  let weekday = -1;
  for (const localDate of [date, shiftCivilDate(date, -1)]) {
    const start = civilDayStart(localDate, location.timezone);
    if (!start) continue;
    const { rise } = sunRiseSet(start, location.latitude, location.longitude);
    if (rise && rise <= instant && civilDateInZone(rise, location.timezone) === localDate) {
      weekday = weekdayOfSunrise(rise, location.timezone);
      break;
    }
  }
  return {
    tithi: panchangTithiName(Math.floor(difference / 12)),
    nakshatra: { name: NAKSHATRAS[nakshatra], name_hi: NAKSHATRAS_HI[nakshatra] },
    yoga: { name: YOGAS[yoga], name_hi: YOGAS_HI[yoga] },
    karana: { name: karanaName(karana), name_hi: karanaNameHi(karana) },
    vara: weekday < 0 ? null : { name: VAARS[weekday], name_hi: VAARS_HI[weekday] },
  };
}

/** All limb windows inside [from, to) for a cyclic limb driven by `fn`. */
function limbWindows(
  fn: (d: Date) => number,
  from: Date,
  to: Date,
  spanDeg: number,
  rate: number,
  totalLimbCount: number, // 30 tithi / 27 nakshatra / 27 yoga / 60 karana
  nameOf: (index1: number) => { name: string; name_hi?: string },
): LimbWindow[] {
  const out: LimbWindow[] = [];
  const startIndex = Math.floor(fn(from) / spanDeg) + 1; // 1-based limb active at `from`
  // The FIRST boundary we can still cross inside this day is the limb's END
  // boundary (startIndex * spanDeg) — the start boundary is already behind us.
  let boundaryDeg = startIndex * spanDeg;
  let cursor = new Date(from);
  let currentIndex = startIndex;
  for (let i = 0; i < 10; i++) {
    const crossing = nextCrossing(
      fn,
      boundaryDeg % 360,
      cursor,
      (to.getTime() - cursor.getTime()) / DAY_MS + 0.2,
      rate,
    );
    if (!crossing || crossing.getTime() >= to.getTime()) {
      out.push({
        index: currentIndex,
        ...nameOf(currentIndex),
        start: iso(cursor),
        end: iso(to),
        end_kind: "day_end",
      });
      break;
    }
    out.push({
      index: currentIndex,
      ...nameOf(currentIndex),
      start: iso(cursor),
      end: iso(crossing),
      end_kind: "crossing",
    });
    cursor = crossing;
    currentIndex = (currentIndex % totalLimbCount) + 1;
    boundaryDeg += spanDeg;
  }
  return out;
}

/**
 * Epic 9.3 (D12) — pick the window containing `now` plus the next upcoming
 * one. Deterministic fallbacks: if `now` sits outside every window (e.g. a
 * past/future day was queried), current = the last window already started
 * (or the first window when `now` precedes all), next = the first window
 * starting after `now`. The frontend NEVER does this picking itself.
 */
export function pickActiveLimb(windows: LimbWindow[], now: Date): ActiveLimb {
  let current: LimbWindow | null = null;
  let next: LimbWindow | null = null;
  for (const w of windows) {
    const start = new Date(w.start).getTime();
    const end = new Date(w.end).getTime();
    if (start <= now.getTime() && now.getTime() < end) {
      current = w;
    } else if (start > now.getTime() && next === null) {
      next = w;
    }
  }
  if (current === null) {
    // last started window (or the earliest window when now precedes all)
    for (const w of windows) {
      if (new Date(w.start).getTime() <= now.getTime()) current = w;
    }
    current = current ?? windows[0] ?? null;
  }
  return { window: current, next };
}

export function panchangTithiWindows(sunrise: Date, nextSunrise: Date): LimbWindow[] {
  return limbWindows(elongation, sunrise, nextSunrise, 12, DEG_PER_DAY_ELONGATION, 30, (i) =>
    panchangTithiName(i - 1),
  );
}

export function computePanchang(
  input: PanchangLocation & {
    date: string; // YYYY-MM-DD
    city?: { slug: string; name: string; name_hi?: string };
    /** ISO instant to treat as "now" for active-limb picking (tests / replays). */
    nowOverride?: string;
    /** Epic 1.9 — which Amanta/Purnimanta month drives the `primary` display. */
    month_system?: "amanta" | "purnimanta";
  },
): Panchang {
  const { date, latitude, longitude, timezone, city } = input;
  const { sunrise, sunset, nextSunrise } = vedicDay(date, input);
  const vaarIndex = weekdayOfSunrise(sunrise, timezone);
  const tithi = panchangTithiWindows(sunrise, nextSunrise);
  const nakshatra = limbWindows(
    moonSiderealLon,
    sunrise,
    nextSunrise,
    360 / 27,
    DEG_PER_DAY_MOON,
    27,
    (i) => ({
      name: NAKSHATRAS[i - 1] ?? "Ashwini",
      name_hi: NAKSHATRAS_HI[i - 1] ?? "अश्विनी",
    }),
  );
  const yoga = limbWindows(
    sunMoonSumSidereal,
    sunrise,
    nextSunrise,
    360 / 27,
    DEG_PER_DAY_SUM,
    27,
    (i) => ({
      name: YOGAS[i - 1] ?? "Vishkambha",
      name_hi: YOGAS_HI[i - 1] ?? YOGAS[i - 1] ?? "Vishkambha",
    }),
  );
  const karana = limbWindows(
    elongation,
    sunrise,
    nextSunrise,
    6,
    DEG_PER_DAY_ELONGATION,
    60,
    (i) => ({
      name: karanaName(i - 1),
      name_hi: karanaNameHi(i - 1),
    }),
  );

  // Day-segment windows (proportional method)
  const daySpan = sunset.getTime() - sunrise.getTime();
  const seg = (part: number): { start: Date; end: Date } => ({
    start: new Date(sunrise.getTime() + ((part - 1) * daySpan) / 8),
    end: new Date(sunrise.getTime() + (part * daySpan) / 8),
  });
  const tables = daySegmentTables(vaarIndex);
  const SOURCE_SEG = "Proportional daylight eighths — Drik Panchang day tables";
  const segToObj = (part: number, name: string): Segment => {
    const w = seg(part);
    return {
      name,
      name_hi: SEGMENTS_HI[name] ?? name,
      start: iso(w.start),
      end: iso(w.end),
      verified: false,
      source: SOURCE_SEG,
    };
  };

  // Abhijit is the eighth of 15 equal daylight muhurtas.
  const noon = new Date((sunrise.getTime() + sunset.getTime()) / 2);
  const halfSeg = daySpan / 30;
  const abhijit: Segment = {
    name: "Abhijit Muhurat",
    name_hi: "अभिजीत मुहूर्त",
    start: iso(new Date(noon.getTime() - halfSeg)),
    end: iso(new Date(noon.getTime() + halfSeg)),
    verified: true,
    source: "Eighth of 15 equal daylight muhurtas, centred between sunrise and sunset",
  };
  const brahma: Segment = {
    name: "Brahma Muhurta",
    name_hi: "ब्रह्म मुहूर्त",
    start: iso(new Date(sunrise.getTime() - 96 * 60000)),
    end: iso(new Date(sunrise.getTime() - 48 * 60000)),
    verified: true,
    source: "2 muhurtas (96→48 min) before sunrise — standard definition",
  };

  const moon = moonRiseSet(sunrise, latitude, longitude);

  // Epic 1.7 — Hindu month/paksha/Samvat anchored at sunrise; Choghadiya + Hora
  const tithiAtSunrise = Math.floor((((elongation(sunrise) % 360) + 360) % 360) / 12) % 30;
  const calendar = hinduCalendar(sunrise, tithiAtSunrise);
  const { amanta, purnimanta, paksha, adhika, kshaya, samvat } = calendar;
  const choghadiya = choghadiyaDay(vaarIndex, sunrise, sunset, nextSunrise);
  const hora = horaDay(vaarIndex, sunrise, sunset, nextSunrise);

  // Epic 9.3 (D12) — active limbs: real "now" when the queried date IS today
  // in the city timezone; otherwise a deterministic in-day instant (sunrise).
  const now = new Date();
  const active = activePanchangLimbs(
    { tithi, nakshatra, yoga, karana },
    input.nowOverride ?? iso(civilDateInZone(now, timezone) === date ? now : sunrise),
  );

  return {
    ...(city ? { city } : {}),
    date,
    timezone,
    vedic_day: { sunrise: iso(sunrise), next_sunrise: iso(nextSunrise), sunset: iso(sunset) },
    vaar: { name: VAARS[vaarIndex] ?? "Ravivara", name_hi: VAARS_HI[vaarIndex] ?? "रविवार" },
    tithi,
    nakshatra,
    yoga,
    karana,
    rahu_kaal: segToObj(tables.rahu, "Rahu Kaal"),
    yamaganda: segToObj(tables.yamaganda, "Yamaganda"),
    gulika: segToObj(tables.gulika, "Gulika"),
    abhijit,
    brahma_muhurta: brahma,
    moonrise: moon.rise && moon.rise < nextSunrise ? iso(moon.rise) : null,
    moonset: moon.set && moon.set < nextSunrise ? iso(moon.set) : null,
    hindu_month: {
      amanta,
      purnimanta,
      paksha,
      adhika,
      kshaya,
      // Epic 1.9 — site-configurable primary month (default Purnimanta).
      primary: (input.month_system ?? "purnimanta") === "amanta" ? amanta : purnimanta,
    },
    samvat,
    choghadiya,
    hora,
    active,
    engine_version: ENGINE_VERSION,
  };
}

export function activePanchangLimbs(
  limbs: Pick<Panchang, "tithi" | "nakshatra" | "yoga" | "karana">,
  asOf: string,
): ActiveLimbs {
  const instant = new Date(asOf);
  return {
    as_of: asOf,
    tithi: pickActiveLimb(limbs.tithi, instant),
    nakshatra: pickActiveLimb(limbs.nakshatra, instant),
    yoga: pickActiveLimb(limbs.yoga, instant),
    karana: pickActiveLimb(limbs.karana, instant),
  };
}

/** Dharmasindhu's Chaturthi rule. Select a single day for the whole tithi. */
export function observesMoonriseChaturthi(
  date: string,
  location: PanchangLocation,
  amantaMonth: string,
): boolean {
  const inspect = (candidate: string) => {
    try {
      const { sunrise, nextSunrise } = vedicDay(candidate, location);
      const window = limbWindows(
        elongation,
        sunrise,
        nextSunrise,
        12,
        DEG_PER_DAY_ELONGATION,
        30,
        () => ({ name: "" }),
      ).find(({ index }) => index === 19);
      if (!window) return null;
      const start = Date.parse(window.start);
      const end = Date.parse(window.end);
      const month = hinduCalendar(new Date((start + end) / 2), 18);
      if (month.adhika || month.amanta.name !== amantaMonth) return null;
      const rise = moonRiseSet(sunrise, location.latitude, location.longitude).rise?.getTime();
      return { date: candidate, atMoonrise: rise !== undefined && rise >= start && rise < end };
    } catch (error) {
      if (error instanceof VedicDayUnavailable) return null;
      throw error;
    }
  };
  const current = inspect(date);
  if (!current) return false;
  const overlapping = [-2, -1, 0, 1, 2]
    .map((offset) => (offset === 0 ? current : inspect(shiftCivilDate(date, offset))))
    .filter((candidate) => candidate !== null);
  const selected = overlapping.find(({ atMoonrise }) => atMoonrise) ?? overlapping.at(-1);
  return selected?.date === date;
}
