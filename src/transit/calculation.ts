/** Shared-engine annual transit calculation. Run only in the backend generation job. */
import * as Astronomy from "astronomy-engine";
import { combustionOf, type PlanetName, planetaryPositions, SIGNS } from "../engine/kundli";
import { NAKSHATRAS } from "../engine/names";

import { sadeSati } from "../engine/transits";
import { editionWindow } from "./time";

const planets: PlanetName[] = [
  "Sun",
  "Moon",
  "Mars",
  "Mercury",
  "Jupiter",
  "Venus",
  "Saturn",
  "Rahu",
  "Ketu",
];
const slow: PlanetName[] = ["Jupiter", "Saturn", "Rahu", "Ketu"];
const stations: PlanetName[] = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"];
const combustibles: PlanetName[] = ["Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];
const minute = 60_000;
const hour = 60 * minute;
const tolerance = 1000;
const cityCoords = [
  ["New Delhi", 28.6139, 77.209],
  ["Mumbai", 19.076, 72.8777],
  ["Kolkata", 22.5726, 88.3639],
  ["Chennai", 13.0827, 80.2707],
  ["Bengaluru", 12.9716, 77.5946],
  ["Guwahati", 26.1445, 91.7362],
  ["Ahmedabad", 23.0225, 72.5714],
  ["Leh", 34.1526, 77.5771],
  ["Port Blair", 11.6234, 92.7265],
  ["Kanyakumari", 8.0883, 77.5385],
] as const;

type Position = ReturnType<typeof planetaryPositions>[number];
type Frame = Map<PlanetName, Position>;
export type CalculatedEvent = {
  id?: string;
  kind: string;
  planet: string;
  start_utc: string;
  end_utc: string | null;
  start_ist: string;
  end_ist: string | null;
  data: Record<string, unknown>;
};

function ist(ms: number) {
  return new Date(ms + 5.5 * hour).toISOString().replace("Z", "+05:30");
}

function row(
  kind: string,
  planet: PlanetName,
  start: number,
  end: number | null,
  data: Record<string, unknown>,
): CalculatedEvent {
  return {
    kind,
    planet: planet.toLowerCase(),
    start_utc: new Date(start).toISOString(),
    end_utc: end === null ? null : new Date(end).toISOString(),
    start_ist: ist(start),
    end_ist: end === null ? null : ist(end),
    data,
  };
}

function frameCache() {
  const cache = new Map<number, Frame>();
  return (ms: number): Frame => {
    const instant = Math.trunc(ms);
    const existing = cache.get(instant);
    if (existing) return existing;
    const next = new Map(
      planetaryPositions({ datetime: new Date(instant), latitude: 0, longitude: 0 }).map((p) => [
        p.planet,
        p,
      ]),
    );
    cache.set(instant, next);
    return next;
  };
}

function changes<T>(start: number, end: number, step: number, state: (ms: number) => T) {
  const result: { instant: number; from: T; to: T }[] = [];
  let left = start - step;
  let from = state(left);
  for (let right = start; left < end; right = Math.min(right + step, end)) {
    const to = state(right);
    if (to !== from) {
      let lo = left,
        hi = right;
      while (hi - lo > tolerance) {
        const mid = Math.floor((lo + hi) / 2);
        if (state(mid) === from) lo = mid;
        else hi = mid;
      }
      if (hi >= start && hi < end) result.push({ instant: hi, from, to });
    }
    left = right;
    from = to;
  }
  return result;
}

function calculate(year: number, step: number, frame: ReturnType<typeof frameCache>) {
  const { startUtc, endUtc } = editionWindow(year);
  const start = startUtc.getTime(),
    end = endUtc.getTime();
  const publicEvents: CalculatedEvent[] = [],
    internal: CalculatedEvent[] = [];
  for (const planet of planets) {
    const events = changes(start, end, step, (ms) => frame(ms).get(planet)!.signIndex);
    for (const e of events) {
      const diff = (e.to - e.from + 12) % 12;
      if (diff !== 1 && diff !== 11)
        throw new Error(`Non-adjacent sign boundary ${year} ${planet}`);
      const event = row("sign_ingress", planet, e.instant, null, {
        from_index: e.from,
        to_index: e.to,
        from_sign: SIGNS[e.from],
        to_sign: SIGNS[e.to],
        direction: diff === 1 ? "direct" : "retrograde",
      });
      (planet === "Moon" ? internal : publicEvents).push(event);
    }
  }
  for (const planet of slow) {
    for (const e of changes(start, end, step, (ms) => frame(ms).get(planet)!.nakshatraIndex)) {
      const diff = (e.to - e.from + 27) % 27;
      if (diff !== 1 && diff !== 26) throw new Error(`Non-adjacent nakshatra ${year} ${planet}`);
      publicEvents.push(
        row("nakshatra_ingress", planet, e.instant, null, {
          from_index: e.from,
          to_index: e.to,
          from_nakshatra: NAKSHATRAS[e.from],
          to_nakshatra: NAKSHATRAS[e.to],
          direction: diff === 1 ? "direct" : "retrograde",
        }),
      );
    }
  }
  for (const planet of stations) {
    for (const e of changes(start, end, step, (ms) => frame(ms).get(planet)!.retrograde)) {
      publicEvents.push(
        row("station", planet, e.instant, null, { station_type: e.to ? "retrograde" : "direct" }),
      );
    }
  }
  for (const planet of combustibles) {
    const state = (ms: number) => {
      const f = frame(ms);
      return combustionOf(f.get(planet)!, f.get("Sun")!.lon)!.combust;
    };
    const boundaries = changes(start, end, step, state);
    let opened: number | null = state(start) ? start : null;
    let clippedStart = opened !== null;
    const emit = (endAt: number, clippedEnd: boolean) => {
      if (opened !== null && endAt > opened)
        (planet === "Moon" ? internal : publicEvents).push(
          row("combustion", planet, opened, endAt, {
            clipped_start: clippedStart,
            clipped_end: clippedEnd,
          }),
        );
    };
    for (const e of boundaries) {
      if (e.to) {
        opened = e.instant;
        clippedStart = false;
      } else {
        emit(e.instant, false);
        opened = null;
      }
    }
    if (opened !== null) emit(end, true);
  }
  return { publicEvents, internal };
}

function lunarAltitude(ms: number, observer: Astronomy.Observer) {
  const time = new Date(ms);
  const eq = Astronomy.Equator(Astronomy.Body.Moon, time, observer, true, true);
  return Astronomy.Horizon(time, observer, eq.ra, eq.dec).altitude;
}

function eclipses(year: number) {
  const { startUtc, endUtc } = editionWindow(year);
  const start = startUtc.getTime(),
    end = endUtc.getTime();
  const out: CalculatedEvent[] = [];
  for (
    let e = Astronomy.SearchGlobalSolarEclipse(startUtc);
    e.peak.date.getTime() < end;
    e = Astronomy.NextGlobalSolarEclipse(e.peak)
  ) {
    const peak = e.peak.date.getTime();
    const cities = cityCoords.map(([city, lat, lon]) => {
      const local = Astronomy.SearchLocalSolarEclipse(
        new Date(peak - 2 * 24 * hour),
        new Astronomy.Observer(lat, lon, 0),
      );
      const matches = Math.abs(local.peak.time.date.getTime() - peak) < 12 * hour;
      const visible =
        matches &&
        Math.max(local.partial_begin.altitude, local.peak.altitude, local.partial_end.altitude) > 0;
      return visible
        ? {
            city,
            latitude: lat,
            longitude: lon,
            visible,
            kind: local.kind,
            obscuration: local.obscuration,
            partial_begin_utc: local.partial_begin.time.date.toISOString(),
            peak_utc: local.peak.time.date.toISOString(),
            partial_end_utc: local.partial_end.time.date.toISOString(),
            peak_altitude: local.peak.altitude,
          }
        : { city, latitude: lat, longitude: lon, visible: false };
    });
    out.push(
      row("eclipse", "Sun", peak, null, {
        eclipse: "solar",
        global_kind: e.kind,
        obscuration: e.obscuration ?? null,
        greatest_eclipse: {
          latitude: Number.isFinite(e.latitude) ? e.latitude : null,
          longitude: Number.isFinite(e.longitude) ? e.longitude : null,
        },
        reference_cities: cities,
        visible_reference_city_count: cities.filter((c) => c.visible).length,
      }),
    );
  }
  for (
    let e = Astronomy.SearchLunarEclipse(startUtc);
    e.peak.date.getTime() < end;
    e = Astronomy.NextLunarEclipse(e.peak)
  ) {
    const peak = e.peak.date.getTime(),
      begin = peak - e.sd_penum * minute,
      finish = peak + e.sd_penum * minute;
    const cities = cityCoords.map(([city, lat, lon]) => {
      const observer = new Astronomy.Observer(lat, lon, 0);
      const altPeak = lunarAltitude(peak, observer);
      let maxAlt = Math.max(
        altPeak,
        lunarAltitude(begin, observer),
        lunarAltitude(finish, observer),
      );
      for (let t = begin; t < finish; t += minute)
        maxAlt = Math.max(maxAlt, lunarAltitude(t, observer));
      return {
        city,
        latitude: lat,
        longitude: lon,
        visible: maxAlt > 0,
        peak_altitude: altPeak,
        maximum_sampled_altitude: maxAlt,
      };
    });
    out.push(
      row("eclipse", "Moon", peak, null, {
        eclipse: "lunar",
        global_kind: e.kind,
        umbral_obscuration: e.obscuration,
        penumbral_begin_utc: new Date(begin).toISOString(),
        penumbral_end_utc: new Date(finish).toISOString(),
        partial_begin_utc:
          e.sd_partial > 0 ? new Date(peak - e.sd_partial * minute).toISOString() : null,
        partial_end_utc:
          e.sd_partial > 0 ? new Date(peak + e.sd_partial * minute).toISOString() : null,
        total_begin_utc: e.sd_total > 0 ? new Date(peak - e.sd_total * minute).toISOString() : null,
        total_end_utc: e.sd_total > 0 ? new Date(peak + e.sd_total * minute).toISOString() : null,
        reference_cities: cities,
        visible_reference_city_count: cities.filter((c) => c.visible).length,
      }),
    );
  }
  return out.filter((e) => Date.parse(e.start_utc) >= start);
}

const prefixes: Record<string, string> = {
  sign_ingress: "ING",
  nakshatra_ingress: "NAK",
  station: "STA",
  combustion: "CBT",
  eclipse: "ECL",
};
function withIds(events: CalculatedEvent[], year: number, internal = false) {
  const count = new Map<string, number>();
  return events
    .sort(
      (a, b) =>
        a.start_utc.localeCompare(b.start_utc) ||
        a.planet.localeCompare(b.planet) ||
        a.kind.localeCompare(b.kind),
    )
    .map((e) => {
      const prefix = internal ? (e.kind === "sign_ingress" ? "MNG" : "CBX") : prefixes[e.kind]!;
      const n = (count.get(prefix) ?? 0) + 1;
      count.set(prefix, n);
      return { ...e, id: `${prefix}-${year}-${String(n).padStart(3, "0")}` };
    });
}

function checkGrid(a: CalculatedEvent[], b: CalculatedEvent[]) {
  if (a.length !== b.length) throw new Error(`Grid count changed: ${a.length} / ${b.length}`);
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!,
      y = b[i]!;
    if (
      x.id !== y.id ||
      x.kind !== y.kind ||
      x.planet !== y.planet ||
      JSON.stringify(x.data) !== JSON.stringify(y.data)
    )
      throw new Error(`Grid identity changed at ${x.id}`);
    max = Math.max(max, Math.abs(Date.parse(x.start_utc) - Date.parse(y.start_utc)));
    if (x.end_utc && y.end_utc)
      max = Math.max(max, Math.abs(Date.parse(x.end_utc) - Date.parse(y.end_utc)));
    else if (x.end_utc !== y.end_utc) throw new Error(`Grid window changed ${x.id}`);
  }
  if (max > 2000) throw new Error(`Grid drift ${max} ms`);
  return max;
}

/** Moon-sign-only Saturn cycle via the existing calculator, using synthetic natal instants. */
function saturnSegments(year: number, publicEvents: CalculatedEvent[]) {
  const window = editionWindow(year);
  const representatives = new Map<number, Date>();
  for (let day = 0; day < 40; day++) {
    const date = new Date(Date.UTC(2000, 0, 1 + day, 12));
    const moon = planetaryPositions({ datetime: date, latitude: 0, longitude: 0 }).find(
      (p) => p.planet === "Moon",
    )!;
    if (!representatives.has(moon.signIndex)) representatives.set(moon.signIndex, date);
  }
  if (representatives.size !== 12) throw new Error("Moon-sign representatives incomplete");
  const boundaries = [
    window.startUtc.getTime(),
    ...publicEvents
      .filter((e) => e.planet === "saturn" && e.kind === "sign_ingress")
      .map((e) => Date.parse(e.start_utc)),
    window.endUtc.getTime(),
  ];
  return boundaries.slice(0, -1).map((start, i) => {
    const end = boundaries[i + 1]!;
    const midpoint = new Date(Math.floor((start + end) / 2));
    const signs = SIGNS.map((moonSign, index) => {
      const status = sadeSati(
        { datetime: representatives.get(index)!, latitude: 0, longitude: 0 },
        midpoint,
      );
      if (status.moon_sign_index !== index) throw new Error("Moon representative mismatch");
      return {
        moon_sign: moonSign,
        moon_sign_index: index,
        saturn_sign: status.saturn_sign,
        sade_sati: status.in_sade_sati,
        retrograde_gap: status.retrograde_gap,
        phase: status.phase,
        dhaiya: status.in_dhaiya,
        dhaiya_house: status.dhaiya_house,
        current_window: status.current,
      };
    });
    return {
      start_utc: new Date(start).toISOString(),
      end_utc: new Date(end).toISOString(),
      start_ist: ist(start),
      end_ist: ist(end),
      sampled_at_utc: midpoint.toISOString(),
      saturn_sign: signs[0]!.saturn_sign,
      signs,
    };
  });
}

export function calculateEdition(year: number) {
  if (!Number.isInteger(year) || year < 1900 || year > 2100)
    throw new Error("Invalid edition year");
  const frame = frameCache();
  const coarse = calculate(year, 6 * hour, frame);
  const fine = calculate(year, 3 * hour, frame);
  const publicCoarse = withIds(coarse.publicEvents, year);
  const publicFine = withIds(fine.publicEvents, year);
  const internalCoarse = withIds(coarse.internal, year, true);
  const internalFine = withIds(fine.internal, year, true);
  const gridDrift = Math.max(
    checkGrid(publicCoarse, publicFine),
    checkGrid(internalCoarse, internalFine),
  );
  const eclipseEvents = withIds(eclipses(year), year);
  const publicEvents = [...publicFine, ...eclipseEvents].sort(
    (a, b) => a.start_utc.localeCompare(b.start_utc) || a.id.localeCompare(b.id),
  );
  return {
    publicEvents,
    internalEvents: internalFine,
    gridDrift,
    saturnSegments: saturnSegments(year, publicEvents),
  };
}
