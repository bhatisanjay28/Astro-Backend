import verified from "./data/verified-transit-dates.json";
import { editionWindow } from "./time";

export interface TransitEvent {
  id: string;
  kind: string;
  planet: string;
  startUtc: Date;
  endUtc: Date | null;
  publicPayload: Record<string, unknown>;
}

export function generateEclipses(year: number): TransitEvent[] {
  const { startUtc, endUtc } = editionWindow(year);
  const yearData = (verified as any)[String(year)];
  const eclipses = yearData?.eclipses ?? [];
  const events: TransitEvent[] = eclipses
    .map((e: any, i: number) => ({
      id: e.id ?? `ECL-${year}-${String(i + 1).padStart(3, "0")}`,
      kind: "eclipse",
      planet: e.eclipse === "solar" ? "sun" : "moon",
      startUtc: new Date(e.peak.utc),
      endUtc: null,
      publicPayload: {
        eclipse_type: e.eclipse_type ?? e.global_kind,
        global_kind: e.global_kind,
        india_visibility_scope: e.india_visibility_scope,
        visible_from_india: e.visible_in_india,
        delhi_visible: e.delhi_visible,
        local_visibility: e.local_visibility,
      },
    }))
    .filter((e: TransitEvent) => e.startUtc >= startUtc && e.startUtc < endUtc);
  events.sort((a, b) => a.startUtc.getTime() - b.startUtc.getTime());
  events.forEach((e, i) => {
    e.id = `ECL-${year}-${String(i + 1).padStart(3, "0")}`;
  });
  return events;
}
