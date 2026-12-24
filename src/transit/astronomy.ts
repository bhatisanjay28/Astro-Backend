import { planetaryPositions } from "../engine/kundli";
import { sunSiderealLon, moonSiderealLon } from "../engine/bodies";
import { rahuSiderealLon, ketuSiderealLon } from "../engine/nodes";
import { COMBUSTION_ORBS } from "../engine/kundli";
import { SIGNS } from "../engine/kundli";
import { NAKSHATRAS } from "../engine/names";

export function siderealLongitude(planet: string, date: Date): number {
  if (planet === "sun") return sunSiderealLon(date);
  if (planet === "moon") return moonSiderealLon(date);
  if (planet === "rahu") return rahuSiderealLon(date);
  if (planet === "ketu") return ketuSiderealLon(date);
  const positions = planetaryPositions({ datetime: date, latitude: 0, longitude: 0 });
  const p = positions.find((x) => x.planet.toLowerCase() === planet);
  if (!p) throw new Error(`unknown_planet_${planet}`);
  return p.lon;
}

export function signIndex(lon: number): number {
  return Math.floor((((lon % 360) + 360) % 360) / 30) % 12;
}

export function signName(index: number): string {
  return SIGNS[index] ?? "Aries";
}

export function nakshatraIndex(lon: number): number {
  return Math.floor((((lon % 360) + 360) % 360) / (40 / 3)) % 27;
}

export function nakshatraName(index: number): string {
  return NAKSHATRAS[index] ?? "Ashwini";
}

function bisectSignChange(planet: string, lo: number, hi: number, oldSign: number): Date {
  let l = lo;
  let h = hi;
  while (h - l > 60_000) {
    const mid = (l + h) / 2;
    if (signIndex(siderealLongitude(planet, new Date(mid))) === oldSign) l = mid;
    else h = mid;
  }
  return new Date(h);
}

export function signChanges(planet: string, startUtc: Date, endUtc: Date): Date[] {
  const out: Date[] = [];
  const stepMs = 24 * 60 * 60 * 1000;
  let cursor = startUtc.getTime() - stepMs;
  let prevSign = signIndex(siderealLongitude(planet, new Date(cursor)));
  while (cursor < endUtc.getTime()) {
    const next = Math.min(cursor + stepMs, endUtc.getTime());
    const nextSign = signIndex(siderealLongitude(planet, new Date(next)));
    if (nextSign !== prevSign) {
      const crossing = bisectSignChange(planet, cursor, next, prevSign);
      if (crossing >= startUtc && crossing < endUtc) out.push(crossing);
      prevSign = nextSign;
    }
    cursor = next;
  }
  return out;
}

export function isRetrograde(planet: string, date: Date): boolean {
  const positions = planetaryPositions({ datetime: date, latitude: 0, longitude: 0 });
  const p = positions.find((x) => x.planet.toLowerCase() === planet);
  return !!p?.retrograde;
}

export function stationChanges(planet: string, startUtc: Date, endUtc: Date): { date: Date; type: "retrograde" | "direct" }[] {
  const out: { date: Date; type: "retrograde" | "direct" }[] = [];
  const stepMs = 24 * 60 * 60 * 1000;
  let cursor = startUtc.getTime();
  let prevRetro = isRetrograde(planet, new Date(cursor));
  while (cursor < endUtc.getTime()) {
    const next = Math.min(cursor + stepMs, endUtc.getTime());
    const nextRetro = isRetrograde(planet, new Date(next));
    if (nextRetro !== prevRetro) {
      let lo = cursor;
      let hi = next;
      while (hi - lo > 60_000) {
        const mid = (lo + hi) / 2;
        if (isRetrograde(planet, new Date(mid)) === prevRetro) lo = mid;
        else hi = mid;
      }
      const stationDate = new Date(hi);
      if (stationDate >= startUtc && stationDate < endUtc) {
        out.push({ date: stationDate, type: prevRetro ? "direct" : "retrograde" });
      }
      prevRetro = nextRetro;
    }
    cursor = next;
  }
  return out;
}

function nakshatraBoundaryCrossing(planet: string, lo: number, hi: number, oldIndex: number): Date {
  let l = lo;
  let h = hi;
  while (h - l > 60_000) {
    const mid = (l + h) / 2;
    if (nakshatraIndex(siderealLongitude(planet, new Date(mid))) === oldIndex) l = mid;
    else h = mid;
  }
  return new Date(h);
}

export function nakshatraChanges(planet: string, startUtc: Date, endUtc: Date): Date[] {
  const out: Date[] = [];
  const stepMs = 24 * 60 * 60 * 1000;
  let cursor = startUtc.getTime() - stepMs;
  let prev = nakshatraIndex(siderealLongitude(planet, new Date(cursor)));
  while (cursor < endUtc.getTime()) {
    const next = Math.min(cursor + stepMs, endUtc.getTime());
    const nextIdx = nakshatraIndex(siderealLongitude(planet, new Date(next)));
    if (nextIdx !== prev) {
      const crossing = nakshatraBoundaryCrossing(planet, cursor, next, prev);
      if (crossing >= startUtc && crossing < endUtc) out.push(crossing);
      prev = nextIdx;
    }
    cursor = next;
  }
  return out;
}

function combustionMargin(planet: string, date: Date): number {
  const positions = planetaryPositions({ datetime: date, latitude: 0, longitude: 0 });
  const p = positions.find((x) => x.planet.toLowerCase() === planet);
  const sun = positions.find((x) => x.planet === "Sun");
  if (!p || !sun) return 0;
  const orb = COMBUSTION_ORBS[p.planet as keyof typeof COMBUSTION_ORBS]?.[p.retrograde ? 1 : 0];
  if (orb === undefined) return 0;
  const diff = Math.abs(p.lon - sun.lon);
  const sep = Math.min(diff, 360 - diff);
  return sep - orb;
}

function bisectCombustion(planet: string, lo: number, hi: number, oldCombust: boolean): Date {
  let l = lo;
  let h = hi;
  while (h - l > 60_000) {
    const mid = (l + h) / 2;
    const margin = combustionMargin(planet, new Date(mid));
    const combust = margin <= 0;
    if (combust === oldCombust) l = mid;
    else h = mid;
  }
  return new Date(h);
}

export function combustionWindows(planet: string, startUtc: Date, endUtc: Date): { start: Date; end: Date }[] {
  const out: { start: Date; end: Date }[] = [];
  const stepMs = 24 * 60 * 60 * 1000;
  let cursor = startUtc.getTime() - stepMs;
  let prevCombust = combustionMargin(planet, new Date(cursor)) <= 0;
  let windowStart: number | null = prevCombust ? startUtc.getTime() : null;
  while (cursor < endUtc.getTime()) {
    const next = Math.min(cursor + stepMs, endUtc.getTime());
    const nextCombust = combustionMargin(planet, new Date(next)) <= 0;
    if (nextCombust !== prevCombust) {
      const boundary = bisectCombustion(planet, cursor, next, prevCombust);
      if (prevCombust && !nextCombust) {
        const end = boundary < endUtc ? boundary : endUtc;
        if (windowStart !== null) out.push({ start: new Date(Math.max(windowStart, startUtc.getTime())), end });
        windowStart = null;
      } else if (!prevCombust && nextCombust) {
        windowStart = boundary.getTime() > startUtc.getTime() ? boundary.getTime() : startUtc.getTime();
      }
      prevCombust = nextCombust;
    }
    cursor = next;
  }
  if (prevCombust && windowStart !== null) {
    out.push({ start: new Date(Math.max(windowStart, startUtc.getTime())), end: endUtc });
  }
  // clip
  return out.map((w) => ({
    start: w.start < startUtc ? startUtc : w.start,
    end: w.end > endUtc ? endUtc : w.end,
  })).filter((w) => w.end > w.start);
}
