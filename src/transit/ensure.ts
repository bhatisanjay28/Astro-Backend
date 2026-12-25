import { rest, supabaseCreds } from "../lib/supabase";
import { raiseAlert } from "./alerts";
import { generateYearEvents } from "./generator";
import { upsertEdition, upsertEvents } from "./repository";
import { currentEditionYear } from "./time";
import { verifyAgainstLedger } from "./verify";

export async function ensureEdition(
  env: any,
  year: number,
): Promise<{ year: number; eventCount: number; blocked?: boolean; reasons?: string[] }> {
  const creds = supabaseCreds(env);
  if (!creds) return { year, eventCount: 0, blocked: true, reasons: ["service_unavailable"] };
  const events = generateYearEvents(year);
  let ledger: any[] = [];
  try {
    const { restList } = await import("../lib/supabase");
    const res = await restList(creds, `transit_verification_ledger?year=eq.${year}&select=*`);
    if (res.ok) ledger = res.rows;
  } catch {}
  const vr = verifyAgainstLedger(
    year,
    events.map((e) => ({
      id: e.id,
      kind: e.kind,
      planet: e.planet,
      startUtc: e.startUtc,
      endUtc: e.endUtc,
    })),
    ledger as any,
  );
  if (!vr.ok) {
    await raiseAlert(
      env,
      "verification_blocked",
      "critical",
      year,
      "Transit verification blocked",
      { reasons: vr.reasons },
    );
    return { year, eventCount: events.length, blocked: true, reasons: vr.reasons };
  }
  await upsertEdition(env, year);
  await upsertEvents(env, year, events);
  return { year, eventCount: events.length };
}

export async function ensureCurrentAndNext(
  env: any,
): Promise<{ years: number[]; blocked: number[] }> {
  const current = currentEditionYear(new Date());
  const years = [current, current + 1];
  const blocked: number[] = [];
  for (const y of years) {
    const r = await ensureEdition(env, y);
    if (r.blocked) blocked.push(y);
  }
  return { years, blocked };
}
