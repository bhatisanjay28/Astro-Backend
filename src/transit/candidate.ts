import { combustionOf, planetaryPositions } from "../engine/kundli";
import type { EventRow } from "./compose";
import { ENGINE_VERSION, GENERATOR_VERSION } from "./constants";
import approved from "./data/approved-date-fixture.json";
import { generateEdition } from "./generator";
import { eq, hash, type Row, TransitDataError, TransitStore } from "./repository";
import { editionWindow } from "./time";
import { type LedgerRow, verifyAgainstLedger } from "./verify";

interface Candidate {
  id: string;
  year: number;
  event_hash: string;
  ledger_hash: string;
  counts: { public: number; internal: number };
  saturn_segments: Row[];
  validation_method: string;
}
interface StoredEvent {
  id: string;
  logical_event_id: string;
  kind: string;
  planet: string;
  start_utc: string;
  end_utc: string | null;
  public_payload?: Row;
  internal_payload?: Row;
}
const normalize = (value: string) => new Date(value).toISOString();
const ordered = (events: EventRow[]) =>
  events.sort((a, b) => a.start_utc.localeCompare(b.start_utc) || a.id.localeCompare(b.id));

function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new TransitDataError("validation_" + reason, 409);
}

export function validateCandidate(year: number, events: EventRow[], saturn: Row[]) {
  const { startUtc, endUtc } = editionWindow(year);
  const start = startUtc.getTime(),
    end = endUtc.getTime();
  const ids = new Set<string>();
  const position = (time: number, planet: string) =>
    planetaryPositions({ datetime: new Date(time), latitude: 0, longitude: 0 }).find(
      (p) => p.planet.toLowerCase() === planet,
    )!;
  const combust = (time: number, planet: string) => {
    const positions = planetaryPositions({ datetime: new Date(time), latitude: 0, longitude: 0 });
    return combustionOf(
      positions.find((p) => p.planet.toLowerCase() === planet)!,
      positions.find((p) => p.planet === "Sun")!.lon,
    )!.combust;
  };
  for (const e of events) {
    const t = Date.parse(e.start_utc),
      u = e.end_utc ? Date.parse(e.end_utc) : null;
    check(
      !ids.has(e.id) && t >= start && t < end && (u === null || (u > t && u <= end)),
      e.id + "_range",
    );
    ids.add(e.id);
    if (e.kind === "sign_ingress" || e.kind === "nakshatra_ingress") {
      const key = e.kind === "sign_ingress" ? "signIndex" : "nakshatraIndex";
      check(
        position(t - 2000, e.planet)[key] === e.facts.from_index &&
          position(t + 2000, e.planet)[key] === e.facts.to_index,
        e.id + "_boundary",
      );
    } else if (e.kind === "station") {
      check(
        position(t - 2000, e.planet).retrograde === (e.facts.station_type === "direct") &&
          position(t + 2000, e.planet).retrograde === (e.facts.station_type === "retrograde"),
        e.id + "_station",
      );
    } else if (e.kind === "combustion") {
      check(
        u !== null &&
          combust(t + 2000, e.planet) &&
          combust(u - 2000, e.planet) &&
          (e.facts.clipped_start || !combust(t - 2000, e.planet)) &&
          (e.facts.clipped_end || !combust(u + 2000, e.planet)),
        e.id + "_combustion",
      );
    } else if (e.kind === "eclipse") {
      const cities = e.facts.reference_cities;
      check(
        Array.isArray(cities) &&
          cities.length === 10 &&
          cities.filter((c) => c.visible).length === e.facts.visible_reference_city_count,
        e.id + "_eclipse",
      );
    } else check(false, e.id + "_kind");
  }
  for (const node of events.filter((e) => e.planet === "rahu" && e.kind === "sign_ingress")) {
    const opposite = events.find(
      (e) => e.planet === "ketu" && e.kind === "sign_ingress" && e.start_utc === node.start_utc,
    );
    check(
      opposite && (Number(opposite.facts.to_index) - Number(node.facts.to_index) + 12) % 12 === 6,
      node.id + "_nodes",
    );
  }
  check(
    events.filter((e) => e.kind === "sign_ingress" && e.planet === "rahu").length ===
      events.filter((e) => e.kind === "sign_ingress" && e.planet === "ketu").length,
    "node_pair_count",
  );
  const lunarIngresses = events.filter((e) => e.kind === "sign_ingress" && e.planet === "moon");
  check(
    lunarIngresses.length >= 150 &&
      lunarIngresses.length <= 170 &&
      new Set(lunarIngresses.map((e) => e.facts.to_index)).size === 12,
    "moon_coverage",
  );
  check(
    events.filter((e) => e.kind === "sign_ingress" && e.planet === "sun").length === 12,
    "sun_coverage",
  );
  check(
    saturn.length > 0 &&
      saturn[0]?.start_utc === startUtc.toISOString() &&
      saturn.at(-1)?.end_utc === endUtc.toISOString(),
    "saturn_range",
  );
  saturn.forEach((s, i) =>
    check(
      Array.isArray(s.signs) &&
        s.signs.length === 12 &&
        (i === 0 || s.start_utc === saturn[i - 1]?.end_utc),
      "saturn_coverage",
    ),
  );
  const fixture = approved[String(year) as keyof typeof approved];
  if (fixture) {
    const result = verifyAgainstLedger(
      year,
      events.map((e) => ({
        id: e.id,
        kind: e.kind,
        planet: e.planet,
        startUtc: new Date(e.start_utc),
        endUtc: e.end_utc ? new Date(e.end_utc) : null,
      })),
      fixture.map((e) => ({ ...e, event_id: e.id, all_pass: true, tolerance_seconds: 1 })),
    );
    check(result.ok, result.reasons.slice(0, 3).join("_"));
  }
}

export async function stageCandidate(store: TransitStore, year: number) {
  const result = generateEdition(year);
  const events = ordered(
    [
      ...result.publicEvents.map((e) => ({ ...e, annual: true })),
      ...result.internalEvents.map((e) => ({ ...e, annual: false })),
    ].map((e) => ({
      id: e.id,
      kind: e.kind,
      planet: e.planet,
      start_utc: e.startUtc.toISOString(),
      end_utc: e.endUtc?.toISOString() ?? null,
      facts: e.publicPayload,
      annual: e.annual,
    })),
  );
  const saturn = result.saturnSegments;
  validateCandidate(year, events, saturn);
  const eventHash = await hash(events);
  const id = await hash({
    year,
    eventHash,
    saturn,
    engine: ENGINE_VERSION,
    generator: GENERATOR_VERSION,
  });
  const ledger = events.map((e) => ({
    year,
    event_id: id + ":" + e.id,
    logical_event_id: e.id,
    generation_id: id,
    kind: e.kind,
    planet: e.planet,
    start_utc: e.start_utc,
    end_utc: e.end_utc,
    all_pass: true,
    tolerance_seconds: 1,
    validation_method: "shared_engine_internal",
    internal_checks: { boundary_or_eclipse: true, grid_drift_ms: result.gridDrift },
  }));
  const ledgerHash = await hash(
    ledger.map(
      ({ logical_event_id, kind, planet, start_utc, end_utc, all_pass, tolerance_seconds }) => ({
        logical_event_id,
        kind,
        planet,
        start_utc,
        end_utc,
        all_pass,
        tolerance_seconds,
      }),
    ),
  );
  for (const annual of [true, false]) {
    const rows = events
      .filter((e) => e.annual === annual)
      .map((e) => ({
        id: id + ":" + e.id,
        year,
        generation_id: id,
        logical_event_id: e.id,
        kind: e.kind,
        planet: e.planet,
        start_utc: e.start_utc,
        end_utc: e.end_utc,
        [annual ? "public_payload" : "internal_payload"]: e.facts,
      }));
    await store.insert(annual ? "transit_events" : "transit_internal_events", rows, true);
  }
  await store.insert("transit_verification_ledger", ledger, true);
  const candidate: Candidate = {
    id,
    year,
    event_hash: eventHash,
    ledger_hash: ledgerHash,
    counts: { public: result.publicEvents.length, internal: result.internalEvents.length },
    saturn_segments: saturn,
    validation_method: "shared_engine_internal",
  };
  await validateStored(store, candidate);
  await store.insert(
    "transit_generation_candidates",
    [{ ...candidate, engine_version: ENGINE_VERSION, generator_version: GENERATOR_VERSION }],
    true,
  );
  return candidate;
}

async function validateStored(store: TransitStore, candidate: Candidate) {
  const filter = "?generation_id=" + eq(candidate.id) + "&order=logical_event_id.asc";
  const publicRows = await store.all<StoredEvent>("transit_events" + filter);
  const internalRows = await store.all<StoredEvent>("transit_internal_events" + filter);
  const events = ordered(
    [
      ...publicRows.map((e) => ({ ...e, annual: true })),
      ...internalRows.map((e) => ({ ...e, annual: false })),
    ].map((e) => ({
      id: e.logical_event_id,
      kind: e.kind,
      planet: e.planet,
      start_utc: normalize(e.start_utc),
      end_utc: e.end_utc ? normalize(e.end_utc) : null,
      facts: e.public_payload ?? e.internal_payload ?? {},
      annual: e.annual,
    })),
  );
  check(
    publicRows.length === candidate.counts.public &&
      internalRows.length === candidate.counts.internal &&
      (await hash(events)) === candidate.event_hash,
    "candidate_hash",
  );
  const ledger = await store.all<LedgerRow>("transit_verification_ledger" + filter);
  const result = verifyAgainstLedger(
    candidate.year,
    events.map((e) => ({
      id: e.id,
      kind: e.kind,
      planet: e.planet,
      startUtc: new Date(e.start_utc),
      endUtc: e.end_utc ? new Date(e.end_utc) : null,
    })),
    ledger.map((e) => ({ ...e, event_id: e.logical_event_id })),
  );
  check(result.ok, "ledger_mismatch");
  const ledgerHash = await hash(
    ledger
      .map((e) => ({
        logical_event_id: e.logical_event_id,
        kind: e.kind,
        planet: e.planet,
        start_utc: normalize(String(e.start_utc)),
        end_utc: e.end_utc ? normalize(String(e.end_utc)) : null,
        all_pass: e.all_pass,
        tolerance_seconds: e.tolerance_seconds,
      }))
      .sort(
        (a, b) =>
          a.start_utc.localeCompare(b.start_utc) ||
          String(a.logical_event_id).localeCompare(String(b.logical_event_id)),
      ),
  );
  check(ledgerHash === candidate.ledger_hash, "ledger_hash");
  return events;
}

export async function getCandidate(store: TransitStore, year: number, id: string) {
  const candidate = (
    await store.select<Candidate>(
      "transit_generation_candidates?year=" + eq(year) + "&id=" + eq(id) + "&limit=1",
    )
  )[0];
  if (!candidate) throw new TransitDataError("candidate_not_found", 409);
  return { candidate, events: await validateStored(store, candidate) };
}
