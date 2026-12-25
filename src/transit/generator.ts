import {
  combustionWindows,
  nakshatraChanges,
  nakshatraIndex,
  nakshatraName,
  siderealLongitude,
  signChanges,
  signIndex,
  signName,
  stationChanges,
} from "./astronomy";
import {
  NAKSHATRA_INGRESS_PLANETS,
  PUBLIC_COMBUSTION_PLANETS,
  PUBLIC_SIGN_INGRESS_PLANETS,
  STATION_PLANETS,
} from "./constants";
import { generateEclipses } from "./eclipses";
import { editionWindow } from "./time";

export interface TransitEvent {
  id: string;
  kind: string;
  planet: string;
  startUtc: Date;
  endUtc: Date | null;
  publicPayload: Record<string, unknown>;
}

function assignIds(events: TransitEvent[], prefix: string, year: number) {
  events.sort((a, b) => a.startUtc.getTime() - b.startUtc.getTime());
  events.forEach((e, i) => {
    e.id = `${prefix}-${year}-${String(i + 1).padStart(3, "0")}`;
  });
}

export function generateSignIngresses(year: number): TransitEvent[] {
  const { startUtc, endUtc } = editionWindow(year);
  const events: TransitEvent[] = [];
  for (const planet of PUBLIC_SIGN_INGRESS_PLANETS) {
    const crossings = signChanges(planet, startUtc, endUtc);
    for (const crossing of crossings) {
      const fromIndex = signIndex(
        siderealLongitude(planet, new Date(crossing.getTime() - 86400000)),
      );
      const toIndex = signIndex(siderealLongitude(planet, new Date(crossing.getTime() + 86400000)));
      events.push({
        id: "",
        kind: "sign_ingress",
        planet,
        startUtc: crossing,
        endUtc: null,
        publicPayload: { from_sign: signName(fromIndex), to_sign: signName(toIndex) },
      });
    }
  }
  assignIds(events, "ING", year);
  return events;
}

export function generateNakshatraIngresses(year: number): TransitEvent[] {
  const { startUtc, endUtc } = editionWindow(year);
  const events: TransitEvent[] = [];
  for (const planet of NAKSHATRA_INGRESS_PLANETS) {
    const crossings = nakshatraChanges(planet, startUtc, endUtc);
    for (const crossing of crossings) {
      const toIndex = nakshatraIndex(
        siderealLongitude(planet, new Date(crossing.getTime() + 86400000)),
      );
      events.push({
        id: "",
        kind: "nakshatra_ingress",
        planet,
        startUtc: crossing,
        endUtc: null,
        publicPayload: { nakshatra: nakshatraName(toIndex) },
      });
    }
  }
  assignIds(events, "NAK", year);
  return events;
}

export function generateStations(year: number): TransitEvent[] {
  const { startUtc, endUtc } = editionWindow(year);
  const events: TransitEvent[] = [];
  for (const planet of STATION_PLANETS) {
    const stations = stationChanges(planet, startUtc, endUtc);
    for (const station of stations) {
      events.push({
        id: "",
        kind: "station",
        planet,
        startUtc: station.date,
        endUtc: null,
        publicPayload: { station_type: station.type },
      });
    }
  }
  assignIds(events, "STA", year);
  return events;
}

export function generateCombustion(year: number): TransitEvent[] {
  const { startUtc, endUtc } = editionWindow(year);
  const events: TransitEvent[] = [];
  for (const planet of PUBLIC_COMBUSTION_PLANETS) {
    const windows = combustionWindows(planet, startUtc, endUtc);
    for (const w of windows) {
      events.push({
        id: "",
        kind: "combustion",
        planet,
        startUtc: w.start,
        endUtc: w.end,
        publicPayload: { clipped_start: w.start > startUtc, clipped_end: w.end < endUtc },
      });
    }
  }
  assignIds(events, "CBT", year);
  return events;
}

export function generateYearEvents(year: number): TransitEvent[] {
  return [
    ...generateSignIngresses(year),
    ...generateNakshatraIngresses(year),
    ...generateStations(year),
    ...generateCombustion(year),
    ...generateEclipses(year),
  ];
}
