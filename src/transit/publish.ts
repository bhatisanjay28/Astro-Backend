import { supabaseCreds } from "../lib/supabase";
import { composeYearPayload } from "./compose";
import { generateYearEvents } from "./generator";
import { updateEditionPublished, upsertSnapshot } from "./repository";

export interface PublishResult {
  ok: boolean;
  revision?: string;
  reasons?: string[];
}

export async function publishEdition(
  env: any,
  year: number,
  actor: string | null,
  lang: "en" | "hi" = "en",
): Promise<PublishResult> {
  const creds = supabaseCreds(env);
  if (!creds) return { ok: false, reasons: ["service_unavailable"] };
  const events = generateYearEvents(year);
  const revision = `r${Date.now()}`;
  const payload = composeYearPayload({
    year,
    lang,
    events: events.map((e) => ({
      id: e.id,
      kind: e.kind,
      planet: e.planet,
      start_utc: e.startUtc.toISOString(),
      end_utc: e.endUtc?.toISOString() ?? null,
      public_payload: e.publicPayload,
    })),
    isFallback: false,
    isArchive: false,
  });
  const okEn = await upsertSnapshot(env, {
    revision,
    year,
    lang: "en",
    payload: composeYearPayload({
      year,
      lang: "en",
      events: events.map((e) => ({
        id: e.id,
        kind: e.kind,
        planet: e.planet,
        start_utc: e.startUtc.toISOString(),
        end_utc: e.endUtc?.toISOString() ?? null,
        public_payload: e.publicPayload,
      })),
    }),
  });
  const okHi = await upsertSnapshot(env, {
    revision,
    year,
    lang: "hi",
    payload: composeYearPayload({
      year,
      lang: "hi",
      events: events.map((e) => ({
        id: e.id,
        kind: e.kind,
        planet: e.planet,
        start_utc: e.startUtc.toISOString(),
        end_utc: e.endUtc?.toISOString() ?? null,
        public_payload: e.publicPayload,
      })),
    }),
  });
  if (!okEn || !okHi) return { ok: false, reasons: ["snapshot_write_failed"] };
  const upd = await updateEditionPublished(env, year, revision, actor);
  if (!upd) return { ok: false, reasons: ["edition_update_failed"] };
  return { ok: true, revision };
}
