import { Body, Ecliptic, GeoVector } from "astronomy-engine";
import { sunSiderealLon, sunTropicalLon } from "./bodies";
import { isCivilDate, shiftCivilDate } from "./civil-date";
import { findWrappedCrossing } from "./finders";
import { hinduCalendar } from "./hinduCalendar";
import { type MuhuratAvoidance, muhuratAvoidances } from "./muhurat-daily";
import {
  MUHURAT_EVENT_TYPES,
  type MuhuratEventType,
  type MuhuratRule,
  type RuleEvaluation,
} from "./muhurat-rules";
import { VAARS } from "./names";
import {
  computePanchang,
  type Panchang,
  type PanchangLocation,
  VedicDayUnavailable,
} from "./panchang";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

interface CandidateWindow {
  name: string;
  start: string;
  end: string;
  exclusions: string[];
  factors: Array<{ name: string; name_hi?: string }>;
}

export interface MuhuratDayResult {
  date: string;
  verdict: "suitable" | "conditional" | "unsuitable" | "unavailable";
  vaar: string | null;
  failing_rules: Array<Pick<RuleEvaluation, "rule_id" | "rule_name" | "rule_name_hi" | "detail">>;
  evaluations: RuleEvaluation[];
  candidate_windows: CandidateWindow[];
}

export interface MuhuratFinderResult {
  event: MuhuratEventType;
  timezone: string;
  days: MuhuratDayResult[];
  scope: "calendar_screen";
  rules_reviewed: boolean;
  engine_version: string;
}

type Planet = typeof Body.Jupiter | typeof Body.Venus;

function wrappedDifference(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180;
}

function longitude(body: Planet, time: number): number {
  return Ecliptic(GeoVector(body, new Date(time), true)).elon;
}

// Approximation in geocentric ecliptic longitude, not heliacal visibility.
function isCombust(body: Planet, time: number): boolean {
  const current = longitude(body, time);
  const retrograde =
    body === Body.Venus &&
    wrappedDifference(longitude(body, time + HOUR_MS), longitude(body, time - HOUR_MS)) < 0;
  const limit = body === Body.Jupiter ? 11 : retrograde ? 8 : 10;
  return Math.abs(wrappedDifference(current, sunTropicalLon(new Date(time)))) < limit;
}

function combustionWindows(body: Planet, from: number, to: number): Array<[number, number]> {
  const windows: Array<[number, number]> = [];
  let start = isCombust(body, from) ? from : null;
  for (let a = from; a < to; ) {
    const b = Math.min(a + 4 * HOUR_MS, to);
    const blocked = isCombust(body, b);
    if (blocked !== (start !== null)) {
      let low = a;
      let high = b;
      while (high - low > 1000) {
        const mid = Math.floor((low + high) / 2);
        if (isCombust(body, mid) === blocked) high = mid;
        else low = mid;
      }
      if (start !== null) {
        windows.push([start, high]);
        start = null;
      } else {
        start = high;
      }
    }
    a = b;
  }
  if (start !== null) windows.push([start, to]);
  return windows;
}

function evaluateDay(p: Panchang, rules: MuhuratRule[]): MuhuratDayResult {
  const weekday = VAARS.findIndex((name) => name === p.vaar.name);
  const sunrise = Date.parse(p.vedic_day.sunrise);
  const sunset = Date.parse(p.vedic_day.sunset);
  const end = Date.parse(p.vedic_day.next_sunrise);
  const avoidanceRules = rules.filter(({ kind }) => kind === "avoid_segment");
  const avoidances = avoidanceRules.length ? muhuratAvoidances(p) : null;
  const exclusions = avoidanceRules.flatMap(({ values }) =>
    values.flatMap((value) => avoidances?.[value as MuhuratAvoidance] ?? []),
  );
  const choghadiya = rules.some(({ kind }) => kind === "choghadiya")
    ? [...p.choghadiya.day, ...p.choghadiya.night]
    : [];
  const clearPlanets = new Set(
    rules.filter(({ kind }) => kind === "clear_planets").flatMap(({ values }) => values),
  );
  const combustion = new Map(
    [...clearPlanets].map((planet) => [
      planet,
      combustionWindows(planet === "Jupiter" ? Body.Jupiter : Body.Venus, sunrise, end),
    ]),
  );
  const noon = sunrise + (sunset - sunrise) / 2;
  const aparahna = sunrise + ((sunset - sunrise) * 3) / 5;
  const bands: Record<string, number> = {
    daylight: sunset,
    before_midday: noon,
    before_aparahna: aparahna,
  };

  const cuts = new Set([sunrise, end]);
  for (const window of [
    ...p.tithi,
    ...p.nakshatra,
    ...p.yoga,
    ...p.karana,
    ...exclusions,
    ...choghadiya,
  ]) {
    cuts.add(Date.parse(window.start));
    cuts.add(Date.parse(window.end));
  }
  for (const rule of rules.filter(({ kind }) => kind === "time_band")) {
    for (const value of rule.values) cuts.add(bands[value]!);
  }
  for (const windows of combustion.values()) {
    for (const [start, stop] of windows) {
      cuts.add(start);
      cuts.add(stop);
    }
  }
  if (rules.some(({ kind }) => kind === "solar_sign")) {
    const firstSign = Math.floor(sunSiderealLon(new Date(sunrise)) / 30);
    if (firstSign !== Math.floor(sunSiderealLon(new Date(end - 1)) / 30)) {
      const crossing = findWrappedCrossing(
        sunSiderealLon,
        ((firstSign + 1) * 30) % 360,
        new Date(sunrise),
        (end - sunrise) / DAY_MS,
        0.9,
      );
      if (crossing) cuts.add(crossing.getTime());
    }
  }
  const newMonthAt = p.tithi.find(
    (window) => window.index === 1 && Date.parse(window.start) > sunrise,
  );
  const nextMonth =
    newMonthAt &&
    rules.some(
      ({ kind }) => kind === "lunar_month" || kind === "month_type" || kind === "exclude_season",
    )
      ? hinduCalendar(new Date(Date.parse(newMonthAt.start) + 1000), 0)
      : null;

  const times = [...cuts].filter((cut) => cut >= sunrise && cut <= end).sort((a, b) => a - b);
  const candidates: CandidateWindow[] = [];
  const passes = new Set<string>();
  const restrictYoga = rules.some(({ kind }) => kind === "avoid_yoga");
  const restrictKarana = rules.some(({ kind }) => kind === "avoid_karana");
  const blockNames = [...new Set(exclusions.map(({ name }) => name))];
  for (let i = 1; i < times.length; i++) {
    const from = times[i - 1]!;
    const to = times[i]!;
    const mid = (from + to) / 2;
    const active = (window: { start: string; end: string }) =>
      Date.parse(window.start) <= mid && mid < Date.parse(window.end);
    const tithi = p.tithi.find(active);
    const nakshatra = p.nakshatra.find(active);
    const yoga = p.yoga.find(active);
    const karana = p.karana.find(active);
    if (!tithi || !nakshatra || !yoga || !karana) continue;
    const month =
      nextMonth && newMonthAt && mid >= Date.parse(newMonthAt.start) ? nextMonth : p.hindu_month;
    const passesRule = ({ kind, values }: MuhuratRule): boolean => {
      switch (kind) {
        case "weekday":
          return values.includes(weekday);
        case "tithi":
          return values.includes(tithi.index);
        case "nakshatra":
          return values.includes(nakshatra.index);
        case "avoid_yoga":
          return !values.includes(yoga.index);
        case "avoid_karana":
          return !values.includes(karana.name);
        case "solar_sign":
          return values.includes(Math.floor(sunSiderealLon(new Date(mid)) / 30) + 1);
        case "lunar_month":
          return values.includes(month.amanta.name);
        case "month_type":
          return !month.adhika && !month.kshaya;
        case "exclude_season": {
          const name = month.amanta.name;
          const chaturmas =
            (name === "Ashadha" && tithi.index >= 11) ||
            ["Shravana", "Bhadrapada", "Ashwin"].includes(name) ||
            (name === "Kartika" && tithi.index < 11);
          return !chaturmas;
        }
        case "time_band":
          return values.some((value) => mid < bands[value]!);
        case "avoid_segment":
          return !values.some((value) => avoidances?.[value as MuhuratAvoidance].some(active));
        case "choghadiya":
          return choghadiya.some((slot) => active(slot) && values.includes(slot.name));
        case "clear_planets":
          return !values.some((value) =>
            combustion.get(value)?.some(([a, b]) => a <= mid && mid < b),
          );
      }
    };
    const accepted = rules.filter(passesRule);
    for (const rule of accepted) passes.add(rule.id);
    if (accepted.length !== rules.length) continue;
    const previous = candidates.at(-1);
    const factors = [
      tithi,
      nakshatra,
      ...(restrictYoga ? [yoga] : []),
      ...(restrictKarana ? [karana] : []),
    ].map(({ name, name_hi }) => ({ name, name_hi }));
    const start = new Date(from).toISOString();
    const stop = new Date(to).toISOString();
    if (
      previous?.end === start &&
      previous.factors.every((factor, index) => factor.name === factors[index]?.name)
    ) {
      previous.end = stop;
    } else {
      candidates.push({
        name: "Eligible window",
        start,
        end: stop,
        exclusions: blockNames,
        factors,
      });
    }
  }
  const windows = candidates.filter(
    (window) => Date.parse(window.end) - Date.parse(window.start) >= MINUTE_MS,
  );
  const evaluations = rules.map(
    (rule): RuleEvaluation => ({
      rule_id: rule.id,
      rule_name: rule.label,
      rule_name_hi: rule.label_hi,
      kind: rule.kind,
      passed: passes.has(rule.id),
      detail: rule.label,
      source: rule.source,
      verified: false,
    }),
  );
  const failures = evaluations.filter((rule) => !rule.passed);
  return {
    date: p.date,
    vaar: p.vaar.name,
    verdict: windows.length ? "suitable" : "unsuitable",
    evaluations,
    candidate_windows: windows,
    failing_rules: windows.length
      ? []
      : failures.map(({ rule_id, rule_name, rule_name_hi, detail }) => ({
          rule_id,
          rule_name,
          rule_name_hi,
          detail,
        })),
  };
}

export function muhuratRangeDays(from: string, to: string): number {
  if (!isCivilDate(from) || !isCivilDate(to)) return 0;
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1;
}

export function findMuhurats(
  input: PanchangLocation & {
    event: MuhuratEventType;
    from: string;
    to: string;
    rules: MuhuratRule[];
    rulesReviewed?: boolean;
  },
): MuhuratFinderResult {
  const { event, from, to, timezone, rules } = input;
  const count = muhuratRangeDays(from, to);
  if (count < 1 || count > 62) throw new Error("date_range_out_of_bounds");
  if (!rules.length) throw new Error("missing_muhurat_rules");
  const days = Array.from({ length: count }, (_, offset): MuhuratDayResult => {
    const date = shiftCivilDate(from, offset);
    try {
      return evaluateDay(computePanchang({ date, ...input }), rules);
    } catch (error) {
      if (!(error instanceof VedicDayUnavailable)) throw error;
      return {
        date,
        verdict: "unavailable",
        vaar: null,
        evaluations: [],
        failing_rules: [],
        candidate_windows: [],
      };
    }
  });
  return {
    event,
    timezone,
    days,
    scope: "calendar_screen",
    rules_reviewed: input.rulesReviewed === true,
    engine_version: "2.0.0",
  };
}

export { MUHURAT_EVENT_TYPES };
