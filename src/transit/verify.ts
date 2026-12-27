export interface LedgerRow {
  year?: number;
  event_id?: string;
  kind?: string;
  planet?: string;
  expected_instant?: string | Date;
  expected_start?: string | Date;
  expected_start_utc?: string | Date;
  expected_end?: string | Date | null;
  expected_end_utc?: string | Date | null;
  start_utc?: string | Date;
  end_utc?: string | Date | null;
  logical_event_id?: string;
  tolerance_seconds?: number;
  all_pass?: boolean;
  [key: string]: unknown;
}

export interface GeneratedEvent {
  id: string;
  kind: string;
  planet: string;
  startUtc: Date;
  endUtc: Date | null;
}

export interface VerifyResult {
  ok: boolean;
  reasons: string[];
}

const toMs = (v: unknown): number | null => {
  if (v instanceof Date) return v.getTime();
  if (typeof v === "string") {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
};

export function verifyAgainstLedger(
  year: number,
  generated: GeneratedEvent[],
  ledger: LedgerRow[],
): VerifyResult {
  const reasons: string[] = [];
  if (!Array.isArray(ledger) || ledger.length === 0) {
    return { ok: false, reasons: ["verification_ledger_missing"] };
  }

  // duplicate ids
  const genIds = new Set<string>();
  for (const e of generated) {
    if (genIds.has(e.id)) reasons.push("duplicate_generated_event_id");
    genIds.add(e.id);
  }
  const ledgerIds = new Set<string>();
  for (const row of ledger) {
    if (!row.event_id) {
      reasons.push("ledger_missing_event_id");
      continue;
    }
    if (ledgerIds.has(row.event_id)) reasons.push("duplicate_ledger_event_id");
    ledgerIds.add(row.event_id);
  }

  const genById = new Map(generated.map((e) => [e.id, e]));
  const ledgerById = new Map(ledger.filter((r) => r.event_id).map((r) => [String(r.event_id), r]));

  // every generated event must have a ledger row
  for (const e of generated) {
    const row = ledgerById.get(e.id);
    if (!row) {
      reasons.push(`ledger_missing_event:${e.id}`);
      continue;
    }
    if (row.year !== undefined && row.year !== year) reasons.push(`ledger_wrong_year:${e.id}`);
    if (row.kind !== undefined && row.kind !== e.kind) reasons.push(`ledger_kind_mismatch:${e.id}`);
    if (row.planet !== undefined && row.planet !== e.planet)
      reasons.push(`ledger_planet_mismatch:${e.id}`);
    const expectedStart = toMs(
      row.start_utc ?? row.expected_start_utc ?? row.expected_instant ?? row.expected_start,
    );
    if (expectedStart === null) {
      reasons.push(`ledger_missing_expected_instant:${e.id}`);
      continue;
    }
    const tolerance = typeof row.tolerance_seconds === "number" ? row.tolerance_seconds : 0;
    if (Math.abs(e.startUtc.getTime() - expectedStart) > tolerance * 1000) {
      reasons.push(`ledger_start_drift:${e.id}`);
    }
    const expectedEnd = toMs(row.end_utc ?? row.expected_end_utc ?? row.expected_end);
    if (expectedEnd !== null || e.endUtc !== null) {
      if (expectedEnd === null && e.endUtc !== null)
        reasons.push(`ledger_missing_expected_end:${e.id}`);
      else if (expectedEnd !== null && e.endUtc === null)
        reasons.push(`ledger_unexpected_end:${e.id}`);
      else if (
        expectedEnd !== null &&
        e.endUtc !== null &&
        Math.abs(e.endUtc.getTime() - expectedEnd) > tolerance * 1000
      ) {
        reasons.push(`ledger_end_drift:${e.id}`);
      }
    }
    if (row.all_pass !== true) reasons.push(`ledger_not_all_pass:${e.id}`);
  }

  // every ledger row must have a generated event
  for (const row of ledger) {
    if (!row.event_id) continue;
    if (!genById.has(String(row.event_id))) reasons.push(`generated_missing_event:${row.event_id}`);
  }

  return { ok: reasons.length === 0, reasons };
}

export function verifyLedgerPresent(ledger: LedgerRow[] | null | undefined): {
  ok: boolean;
  reasons: string[];
} {
  if (!ledger || ledger.length === 0)
    return { ok: false, reasons: ["verification_ledger_missing"] };
  return { ok: true, reasons: [] };
}
