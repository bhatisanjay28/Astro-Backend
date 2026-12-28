import { HOROSCOPE_SIGNS } from "../horoscope/rules";
import { planetLabel } from "./compose";
import { STATION_PLANETS, TRANSIT_PLANETS } from "./constants";
import type { InitialStates, Position, ReadingPeriod } from "./projections";
import { type Locale, type Row, TransitDataError } from "./repository";
import type { CalendarEvent } from "./serialize";
import { editionWindow } from "./time";

export type PublicEvent = Row & {
  id: string;
  kind: string;
  planet: string;
  annual: boolean;
  start_utc: string;
  end_utc: string | null;
  label: string;
  detail?: string;
  facts?: Row;
};

const scopes = ["all", "planet", "sign", "sade-sati", "eclipses"] as const;
const categories = [
  "major",
  "retrograde",
  "eclipses",
  "nakshatra",
  "combustion",
  "sign",
  "all",
] as const;
type Scope = (typeof scopes)[number];
type Category = (typeof categories)[number];
const majorPlanets = new Set(["jupiter", "saturn", "rahu", "ketu"]);
const validPlanets = new Set<string>(TRANSIT_PLANETS);
const validSigns = new Set<string>(HOROSCOPE_SIGNS);

export interface CalendarSelection {
  scope: Scope;
  planet?: string;
  sign?: string;
  types: Category[];
  legacy: boolean;
}

export function calendarSelection(params: URLSearchParams): CalendarSelection {
  const planet = params.get("planet") ?? undefined;
  const sign = params.get("sign") ?? undefined;
  const supplied = params.get("scope");
  const scope = (supplied ?? (planet ? "planet" : sign ? "sign" : "all")) as Scope;
  if (
    !scopes.includes(scope) ||
    (scope === "planet" ? !planet || !validPlanets.has(planet) : planet !== undefined) ||
    (scope === "sign" ? !sign || !validSigns.has(sign) : sign !== undefined)
  )
    throw new TransitDataError("invalid_calendar_scope", 400);
  const requested = params.get("types");
  const legacy = supplied === null && requested === null && !sign;
  const defaultType = scope === "all" && !legacy ? "major" : "all";
  const raw = (requested ?? defaultType).split(",");
  if (raw.some((type) => !categories.includes(type as Category)))
    throw new TransitDataError("invalid_calendar_types", 400);
  const types = raw.includes("all")
    ? (["all"] as Category[])
    : categories.filter((type) => raw.includes(type));
  return { scope, planet, sign, types, legacy };
}

const has = (selection: CalendarSelection, category: Category) =>
  selection.types.includes("all") || selection.types.includes(category);

export function calendarFilename(year: number, lang: Locale, selection: CalendarSelection) {
  return (
    "vyotish-transit-" +
    year +
    "-" +
    (selection.planet ?? selection.sign ?? selection.scope) +
    "-" +
    lang +
    ".ics"
  );
}
export function calendarCacheKey(selection: CalendarSelection) {
  return [
    selection.scope,
    selection.planet ?? "",
    selection.sign ?? "",
    selection.types.join("."),
    selection.legacy ? "legacy" : "v2",
  ].join("-");
}

function categoryMatch(event: PublicEvent, selection: CalendarSelection) {
  return (
    selection.types.includes("all") ||
    (has(selection, "major") &&
      majorPlanets.has(event.planet) &&
      ["sign_ingress", "station"].includes(event.kind)) ||
    (has(selection, "retrograde") && event.kind === "station") ||
    (has(selection, "eclipses") && event.kind === "eclipse") ||
    (has(selection, "nakshatra") && event.kind === "nakshatra_ingress") ||
    (has(selection, "combustion") && event.kind === "combustion") ||
    (has(selection, "sign") && event.kind === "sign_ingress")
  );
}

function scopeMatch(event: PublicEvent, selection: CalendarSelection) {
  if (selection.scope === "planet") return event.planet === selection.planet;
  if (selection.scope === "sade-sati") return event.planet === "saturn";
  if (selection.scope === "eclipses") return event.kind === "eclipse";
  return selection.legacy ? event.annual : true;
}

function positionsForEvents(periods: ReadingPeriod[], events: PublicEvent[]) {
  const positions = new Map<string, Position>();
  if (!periods.length) return positions;
  const dated = periods.map((period) => ({
    period,
    start: Date.parse(period.start_utc),
    end: Date.parse(period.end_utc),
  }));
  let index = 0;
  for (const event of [...events].sort((a, b) => a.start_utc.localeCompare(b.start_utc))) {
    const start = Date.parse(event.start_utc);
    while (index < dated.length && dated[index]!.end <= start) index++;
    const match = dated[index];
    if (!match || match.start > start) continue;
    const position = match.period.positions.find((p) => p[0] === event.planet);
    if (position) positions.set(event.id, position);
  }
  return positions;
}

function signRelevant(event: PublicEvent, position: Position | undefined) {
  if (!position) return false;
  // Every ingress changes the approved house reading and every station changes
  // its motion context. Other dates are retained where the approved placement
  // has a non-neutral interpretation or is already under retrograde review.
  return (
    event.kind === "sign_ingress" ||
    event.kind === "station" ||
    position[2] !== "neutral" ||
    position[3]
  );
}

function pageUrl(year: number, lang: Locale, suffix: string) {
  return "https://vyotish.com" + (lang === "hi" ? "/hi" : "") + "/gochar/" + year + "/" + suffix;
}

export function selectCalendarEvents(
  year: number,
  locale: Locale,
  selection: CalendarSelection,
  events: PublicEvent[],
  periods: ReadingPeriod[],
  saturnSegments: Row[],
  initial: InitialStates,
  copy: Record<string, string>,
): CalendarEvent[] {
  const hi = locale === "hi";
  const signPositions = selection.sign
    ? positionsForEvents(periods, events)
    : new Map<string, Position>();
  const selected: CalendarEvent[] = events
    .filter(
      (event) =>
        scopeMatch(event, selection) &&
        categoryMatch(event, selection) &&
        (selection.scope !== "sign" || signRelevant(event, signPositions.get(event.id))),
    )
    .map((event) => {
      const suffix = selection.sign
        ? "moon-sign/" + selection.sign + "/"
        : event.kind === "eclipse"
          ? "eclipses/"
          : event.planet + "/";
      const reading = signPositions.get(event.id);
      const houseCopy = reading ? copy["lib.planet_house." + event.planet + "." + reading[1]] : "";
      const description = [
        event.detail,
        reading ? (hi ? "चंद्र राशि से भाव " : "House from Moon sign: ") + reading[1] : "",
        houseCopy,
        hi
          ? "भारतीय मानक समय (IST)। पारंपरिक मार्गदर्शन।"
          : "Indian Standard Time (IST). Traditional guidance.",
      ]
        .filter(Boolean)
        .join("\n");
      return {
        id: event.id,
        kind: event.kind,
        planet: event.planet,
        startUtc: event.start_utc,
        endUtc: event.end_utc,
        label: event.label,
        description,
        url: pageUrl(year, locale, suffix),
      };
    });
  // Saturn phase windows are dated intervals in the published edition. Keep
  // their exact times and a locale-independent logical UID for each window.
  if (selection.scope === "sign" || selection.scope === "sade-sati") {
    for (const [windowIndex, segment] of saturnSegments.entries()) {
      if (!Array.isArray(segment.signs)) continue;
      for (const row of segment.signs as Row[]) {
        const signIndex = Number(row.moon_sign_index);
        if (
          row.phase === "none" ||
          typeof row.phase !== "string" ||
          (selection.sign && HOROSCOPE_SIGNS[signIndex] !== selection.sign)
        )
          continue;
        const sign = HOROSCOPE_SIGNS[signIndex];
        if (!sign) continue;
        selected.push({
          id: "SATURN-" + year + "-" + sign + "-" + windowIndex + "-" + row.phase,
          kind: "saturn_phase",
          planet: "saturn",
          startUtc: String(segment.start_utc),
          endUtc: String(segment.end_utc),
          label: String(row.moon_sign) + " · " + String(row.phase_label),
          description: String(row.meaning ?? ""),
          url: pageUrl(year, locale, "moon-sign/" + sign + "/"),
        });
      }
    }
  }
  // The station boundaries are already approved. Derive motion intervals
  // within the edition without introducing astronomical dates or calculations.
  if (!selection.legacy && has(selection, "retrograde") && selection.scope !== "eclipses") {
    const { startUtc, endUtc } = editionWindow(year);
    for (const planet of STATION_PLANETS) {
      if (selection.scope === "planet" && selection.planet !== planet) continue;
      if (selection.scope === "sade-sati" && planet !== "saturn") continue;
      const stations = events
        .filter((e) => e.planet === planet && e.kind === "station")
        .sort((a, b) => a.start_utc.localeCompare(b.start_utc));
      let start = initial[planet]?.retrograde ? startUtc.toISOString() : undefined;
      let sequence = 0;
      const addRange = (end: string) => {
        if (!start || Date.parse(start) >= Date.parse(end)) return;
        const label = planetLabel(planet, locale) + (hi ? " की वक्री अवधि" : " retrograde period");
        const clipped = start === startUtc.toISOString() || end === endUtc.toISOString();
        selected.push({
          id: "RETRO-" + year + "-" + planet + "-" + sequence++,
          kind: "retrograde",
          planet,
          startUtc: start,
          endUtc: end,
          label,
          description: clipped
            ? hi
              ? "वर्ष की सीमा पर अवधि सीमित है।"
              : "Interval clipped to edition year."
            : hi
              ? "प्रकाशित वक्री और मार्गी बिंदुओं के बीच की अवधि। समय भारतीय मानक समय के अनुसार।"
              : "Interval between the published retrograde and direct stations. Times follow Indian Standard Time.",
          url: pageUrl(
            year,
            locale,
            selection.sign ? "moon-sign/" + selection.sign + "/" : planet + "/",
          ),
        });
      };
      for (const station of stations) {
        if (station.facts?.station_type === "retrograde") start = station.start_utc;
        else if (station.facts?.station_type === "direct") {
          addRange(station.start_utc);
          start = undefined;
        }
      }
      addRange(endUtc.toISOString());
    }
  }
  return [...new Map(selected.map((event) => [event.id, event])).values()].sort(
    (a, b) => Date.parse(a.startUtc) - Date.parse(b.startUtc) || a.id.localeCompare(b.id),
  );
}
