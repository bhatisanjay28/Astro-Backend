import { sha256Hex } from "../lib/audit";
import { rest, type SupabaseCreds, supabaseCreds } from "../lib/supabase";
import { currentEditionYear } from "./time";

export type TransitEnv = Parameters<typeof supabaseCreds>[0]["env"];
export type Locale = "en" | "hi";
export type Row = Record<string, unknown>;

export class TransitDataError extends Error {
  constructor(
    message: string,
    public readonly status = 503,
  ) {
    super(message);
  }
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const record = value as Row;
    return (
      "{" +
      Object.keys(record)
        .sort()
        .map((key) => JSON.stringify(key) + ":" + canonical(record[key]))
        .join(",") +
      "}"
    );
  }
  return JSON.stringify(value ?? null);
}
export const hash = (value: unknown) => sha256Hex(canonical(value));
export const eq = (value: string | number) => "eq." + encodeURIComponent(String(value));

export interface TransitEditionRow {
  year: number;
  status: string;
  draft_status: string;
  published_at: string | null;
  published_revision: string | null;
  library_revision: string | null;
  candidate_id: string | null;
  lock_version: number;
  lease_token: string | null;
  lease_expires_at: string | null;
}

export interface SnapshotRow {
  year: number;
  revision: string;
  lang: Locale;
  payload: Row;
  payload_hash: string | null;
  candidate_id: string | null;
  library_revision: string | null;
  schema_version: number | null;
  created_at: string;
}

export class TransitStore {
  readonly creds: SupabaseCreds;
  constructor(env: TransitEnv) {
    const creds = supabaseCreds({ env });
    if (!creds) throw new TransitDataError("transit_credentials_unavailable");
    this.creds = creds;
  }

  async select<T>(resource: string, timeoutMs?: number): Promise<T[]> {
    const result = await rest(
      this.creds,
      resource,
      timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {},
    );
    if (!result.ok) throw new TransitDataError("transit_read_failed_" + result.status);
    const rows: unknown = await result.json();
    if (!Array.isArray(rows)) throw new TransitDataError("transit_response_invalid");
    return rows as T[];
  }

  async all<T>(resource: string): Promise<T[]> {
    const result: T[] = [];
    for (let offset = 0; ; offset += 500) {
      const join = resource.includes("?") ? "&" : "?";
      const rows = await this.select<T>(resource + join + "limit=500&offset=" + offset);
      result.push(...rows);
      if (rows.length < 500) return result;
    }
  }

  async insert(table: string, rows: Row[], ignoreDuplicates = false): Promise<void> {
    // Edition snapshots are several MB per locale. Each is immutable and
    // publication still uses one pointer after both have been verified.
    const batchSize = table === "transit_edition_snapshots" ? 1 : 100;
    for (let offset = 0; offset < rows.length; offset += batchSize) {
      const res = await rest(this.creds, table, {
        method: "POST",
        ...(table === "transit_edition_snapshots" ? { signal: AbortSignal.timeout(90_000) } : {}),
        headers: {
          Prefer: ignoreDuplicates
            ? "resolution=ignore-duplicates,return=minimal"
            : "return=minimal",
        },
        body: JSON.stringify(rows.slice(offset, offset + batchSize)),
      });
      if (!res.ok)
        throw new TransitDataError(
          "transit_insert_failed_" + res.status,
          res.status === 409 ? 409 : 503,
        );
    }
  }

  async patch<T>(resource: string, values: Row): Promise<T[]> {
    const res = await rest(this.creds, resource, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(values),
    });
    if (!res.ok)
      throw new TransitDataError(
        "transit_update_failed_" + res.status,
        res.status === 409 ? 409 : 503,
      );
    return (await res.json()) as T[];
  }

  async edition(year: number): Promise<TransitEditionRow | null> {
    return (
      (await this.select<TransitEditionRow>("transit_editions?year=" + eq(year) + "&limit=1"))[0] ??
      null
    );
  }

  async snapshots(year: number, revision: string): Promise<SnapshotRow[]> {
    const rows: SnapshotRow[] = [];
    for (const lang of ["en", "hi"]) {
      rows.push(
        ...(await this.select<SnapshotRow>(
          "transit_edition_snapshots?year=" +
            eq(year) +
            "&revision=" +
            eq(revision) +
            "&lang=" +
            eq(lang),
          90_000,
        )),
      );
    }
    return rows;
  }

  async snapshotHeaders(year: number, revision: string) {
    return this.select<Omit<SnapshotRow, "payload">>(
      "transit_edition_snapshots?year=" +
        eq(year) +
        "&revision=" +
        eq(revision) +
        "&select=year,revision,lang,payload_hash,candidate_id,library_revision,schema_version,created_at",
    );
  }

  async acquire(year: number): Promise<TransitEditionRow> {
    await this.insert("transit_editions", [{ year, status: "draft" }], true);
    const row = await this.edition(year);
    if (!row) throw new TransitDataError("edition_missing");
    const now = new Date();
    if (row.lease_token && row.lease_expires_at && Date.parse(row.lease_expires_at) > now.getTime())
      throw new TransitDataError("edition_busy", 409);
    const token = crypto.randomUUID();
    const updated = await this.patch<TransitEditionRow>(
      "transit_editions?year=" + eq(year) + "&lock_version=" + eq(row.lock_version),
      {
        lease_token: token,
        lease_expires_at: new Date(now.getTime() + 20 * 60_000).toISOString(),
        lock_version: row.lock_version + 1,
      },
    );
    if (updated.length !== 1) throw new TransitDataError("edition_busy", 409);
    return updated[0]!;
  }

  async fencedUpdate(row: TransitEditionRow, values: Row): Promise<TransitEditionRow> {
    if (!row.lease_token) throw new TransitDataError("lease_missing", 409);
    const updated = await this.patch<TransitEditionRow>(
      "transit_editions?year=" +
        eq(row.year) +
        "&lock_version=" +
        eq(row.lock_version) +
        "&lease_token=" +
        eq(row.lease_token) +
        "&lease_expires_at=gt." +
        encodeURIComponent(new Date().toISOString()),
      { ...values, lock_version: row.lock_version + 1 },
    );
    if (updated.length !== 1) throw new TransitDataError("lease_lost", 409);
    return updated[0]!;
  }

  async release(row: TransitEditionRow) {
    if (row.lease_token)
      await this.patch(
        "transit_editions?year=" + eq(row.year) + "&lease_token=" + eq(row.lease_token),
        { lease_token: null, lease_expires_at: null },
      );
  }

  async eligible(): Promise<TransitEditionRow[]> {
    const editions = await this.all<TransitEditionRow>(
      "transit_editions?status=in.(published,archived)&published_revision=not.is.null&order=year.asc",
    );
    const states = await this.all<
      Pick<
        SnapshotRow,
        "year" | "revision" | "lang" | "payload_hash" | "candidate_id" | "schema_version"
      >
    >(
      "transit_edition_snapshots?select=year,revision,lang,payload_hash,candidate_id,schema_version&candidate_id=not.is.null&payload_hash=not.is.null&order=year.asc,revision.asc,lang.asc",
    );
    return editions.filter((edition) => {
      const pair = states.filter(
        (snapshot) =>
          snapshot.year === edition.year &&
          snapshot.revision === edition.published_revision &&
          snapshot.schema_version === 2 &&
          snapshot.candidate_id,
      );
      return (
        pair.length === 2 &&
        pair[0]?.candidate_id === pair[1]?.candidate_id &&
        pair.some((s) => s.lang === "en") &&
        pair.some((s) => s.lang === "hi")
      );
    });
  }
}

export async function listPublishedEditions(env: TransitEnv) {
  return new TransitStore(env).eligible();
}
export async function getEdition(env: TransitEnv, year: number) {
  return new TransitStore(env).edition(year);
}
export async function resolveCurrentEdition(env: TransitEnv, now = new Date()) {
  const targetYear = currentEditionYear(now);
  const editions = await listPublishedEditions(env);
  const year =
    editions.find((e) => e.year === targetYear)?.year ??
    editions.filter((e) => e.year < targetYear).at(-1)?.year ??
    null;
  return {
    targetYear,
    year,
    isFallback: year !== null && year !== targetYear,
    publishedYears: editions.map((e) => e.year),
    editions: editions.map((e) => ({
      year: e.year,
      revision: e.published_revision,
      updatedAt: e.published_at,
      isArchive: e.year < targetYear,
    })),
  };
}
export async function getSnapshot(
  env: TransitEnv,
  year: number,
  lang: Locale,
  revision?: string | null,
  sign?: string,
  projection?: "initial" | "periods",
) {
  const store = new TransitStore(env);
  if (!revision) return null;
  const pair = await store.select<SnapshotRow>(
    "transit_edition_snapshots?year=" +
      eq(year) +
      "&revision=" +
      eq(revision) +
      "&select=year,revision,lang,payload_hash,candidate_id,library_revision,schema_version,created_at",
  );
  if (
    pair.length !== 2 ||
    pair.some((s) => !s.payload_hash || !s.candidate_id || s.schema_version !== 2) ||
    pair[0]?.candidate_id !== pair[1]?.candidate_id ||
    !pair.some((s) => s.lang === "en") ||
    !pair.some((s) => s.lang === "hi")
  )
    return null;
  const snapshot = pair.find((s) => s.lang === lang);
  if (!snapshot) return null;
  const fields = [
    "events",
    "copy",
    "edition_copy",
    "planet_labels",
    "sign_labels",
    "meta",
    "saturn",
  ];
  const select = fields.map((field) => field + ":payload->" + field);
  if (sign) {
    if (!/^[a-z]+$/.test(sign)) return null;
    select.push("reading:payload->signs->" + sign);
  }
  if (projection === "initial") select.push("initial_period:payload->signs->aries->periods->0");
  if (projection === "periods") select.push("aries_periods:payload->signs->aries->periods");
  const payload = (
    await store.select<Row>(
      "transit_edition_snapshots?year=" +
        eq(year) +
        "&revision=" +
        eq(revision) +
        "&lang=" +
        eq(lang) +
        "&select=" +
        select.join(","),
    )
  )[0];
  if (!payload || !Array.isArray(payload.events) || !payload.events.length) return null;
  return { ...snapshot, payload };
}
export const listAlerts = (env: TransitEnv) =>
  new TransitStore(env).select<Row>("transit_alerts?order=created_at.desc&limit=50");
