import { type CalculatedEvent, calculateEdition } from "./calculation";

export interface TransitEvent {
  id: string;
  kind: string;
  planet: string;
  startUtc: Date;
  endUtc: Date | null;
  publicPayload: Record<string, unknown>;
}

function asEvent(event: CalculatedEvent): TransitEvent {
  if (!event.id) throw new Error("missing_event_id");
  return {
    id: event.id,
    kind: event.kind,
    planet: event.planet,
    startUtc: new Date(event.start_utc),
    endUtc: event.end_utc ? new Date(event.end_utc) : null,
    publicPayload: event.data,
  };
}

export function generateYearEvents(year: number): TransitEvent[] {
  return calculateEdition(year).publicEvents.map(asEvent);
}

export function generateEdition(year: number) {
  const result = calculateEdition(year);
  return {
    ...result,
    publicEvents: result.publicEvents.map(asEvent),
    internalEvents: result.internalEvents.map(asEvent),
  };
}
