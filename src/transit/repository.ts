import { rest, restList, supabaseCreds } from "../lib/supabase";
import { currentEditionYear } from "./time";

export interface TransitEditionRow {
  year: number;
  status: string;
  published_at: string | null;
  published_revision: string | null;
  library_revision: string | null;
  is_fallback: boolean;
  lock_version: number;
}

export async function listPublishedEditions(env: any): Promise<TransitEditionRow[]> {
  const creds = supabaseCreds(env);
  if (!creds) return [];
  const rows = await restList(
    creds,
    "transit_editions?status=eq.published&select=year,status,published_at,published_revision,library_revision,is_fallback,lock_version&order=year.asc",
  );
  if (!rows || typeof rows !== "object" || !("rows" in rows)) return [];
  return (rows as any).rows as TransitEditionRow[];
}

export async function getEdition(env: any, year: number): Promise<TransitEditionRow | null> {
  const creds = supabaseCreds(env);
  if (!creds) return null;
  const rows = await restList(
    creds,
    `transit_editions?year=eq.${year}&select=year,status,published_at,published_revision,library_revision,is_fallback,lock_version`,
  );
  if (!rows || typeof rows !== "object" || !("rows" in rows)) return null;
  return ((rows as any).rows as TransitEditionRow[])[0] ?? null;
}

export async function resolveCurrentEdition(
  env: any,
): Promise<{ year: number; isFallback: boolean; publishedYears: number[] }> {
  const target = currentEditionYear(new Date());
  const published = await listPublishedEditions(env);
  const publishedYears = published.map((r) => r.year).sort((a, b) => a - b);
  let chosen = published.find((r) => r.year === target) ?? null;
  let isFallback = false;
  if (!chosen && publishedYears.length) {
    const prior = publishedYears.filter((y) => y < target).pop();
    if (prior !== undefined) {
      chosen = published.find((r) => r.year === prior) ?? null;
      isFallback = true;
    }
  }
  return { year: chosen?.year ?? target, isFallback, publishedYears };
}

export async function listEvents(env: any, year: number): Promise<any[]> {
  const creds = supabaseCreds(env);
  if (!creds) return [];
  const res = await restList(
    creds,
    `transit_events?year=eq.${year}&select=id,kind,planet,start_utc,end_utc,public_payload&order=start_utc.asc`,
  );
  if (!res.ok) return [];
  return res.rows;
}

export async function getSnapshot(
  env: any,
  year: number,
  lang: string,
  revision?: string | null,
): Promise<any | null> {
  const creds = supabaseCreds(env);
  if (!creds) return null;
  let q = `transit_edition_snapshots?year=eq.${year}&lang=eq.${lang}&select=revision,payload,payload_hash,created_at&order=created_at.desc&limit=1`;
  if (revision)
    q = `transit_edition_snapshots?year=eq.${year}&lang=eq.${lang}&revision=eq.${revision}&select=revision,payload,payload_hash,created_at&limit=1`;
  const res = await restList(creds, q);
  if (!res.ok || res.rows.length === 0) return null;
  return res.rows[0];
}

export async function upsertSnapshot(
  env: any,
  row: {
    revision: string;
    year: number;
    lang: string;
    payload: any;
    library_revision?: string | null;
    created_by?: string | null;
  },
): Promise<boolean> {
  const creds = supabaseCreds(env);
  if (!creds) return false;
  const res = await rest(creds, "transit_edition_snapshots", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([
      {
        revision: row.revision,
        year: row.year,
        lang: row.lang,
        payload: row.payload,
        library_revision: row.library_revision ?? null,
        created_by: row.created_by ?? null,
      },
    ]),
  });
  return res.ok;
}

export async function updateEditionPublished(
  env: any,
  year: number,
  revision: string,
  publishedBy?: string | null,
): Promise<boolean> {
  const creds = supabaseCreds(env);
  if (!creds) return false;
  const res = await rest(creds, `transit_editions?year=eq.${year}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({
      status: "published",
      published_revision: revision,
      published_at: new Date().toISOString(),
      published_by: publishedBy ?? null,
    }),
  });
  return res.ok;
}

export async function listAlerts(env: any): Promise<any[]> {
  const creds = supabaseCreds(env);
  if (!creds) return [];
  const res = await restList(creds, "transit_alerts?select=*&order=created_at.desc&limit=50");
  if (!res.ok) return [];
  return res.rows;
}

export async function upsertAlert(
  env: any,
  alert: { kind: string; severity: string; year?: number | null; message: string; detail?: any },
): Promise<void> {
  const creds = supabaseCreds(env);
  if (!creds) return;
  await rest(creds, "transit_alerts", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([
      {
        kind: alert.kind,
        severity: alert.severity,
        year: alert.year ?? null,
        message: alert.message,
        detail: alert.detail ?? {},
      },
    ]),
  });
}

export async function upsertEdition(env: any, year: number): Promise<void> {
  const creds = supabaseCreds(env);
  if (!creds) throw new Error("supabase_credentials_missing");
  const res = await rest(creds, "transit_editions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([
      {
        year,
        status: "draft",
        generated_at: new Date().toISOString(),
        engine_version: "sr01-project-engine",
        generator_version: "gochar-generator-1.0.0",
        lock_version: 1,
      },
    ]),
  });
  if (!res.ok) throw new Error(`edition_upsert_failed_${res.status}`);
}

export async function upsertEvents(env: any, year: number, events: any[]): Promise<void> {
  const creds = supabaseCreds(env);
  if (!creds) throw new Error("supabase_credentials_missing");
  const rows = events.map((e: any) => ({
    id: e.id,
    year,
    kind: e.kind,
    planet: e.planet,
    start_utc: e.startUtc ? e.startUtc.toISOString() : e.start_utc,
    end_utc: e.endUtc ? e.endUtc.toISOString() : (e.end_utc ?? null),
    public_payload: e.publicPayload ?? e.public_payload ?? {},
  }));
  if (rows.length === 0) return;
  const res = await rest(creds, "transit_events", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`events_upsert_failed_${res.status}`);
}
