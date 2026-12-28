import { planetLabel } from "./compose";
import type { Locale } from "./repository";

export interface CalendarEvent {
  id: string;
  kind: string;
  planet: string;
  startUtc: string;
  endUtc?: string | null;
  label?: string;
  description?: string;
  url?: string;
  allDay?: boolean;
}
const compact = (value: string) =>
  new Date(value)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
const escape = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
function fold(line: string) {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let segment = "",
    size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      parts.push(segment);
      segment = " ";
      size = 1;
    }
    segment += char;
    size += bytes;
  }
  parts.push(segment);
  return parts.join("\r\n");
}
export function buildIcs(
  year: number,
  events: CalendarEvent[],
  lang: Locale = "en",
  createdAt = new Date(Date.UTC(year, 0, 1)).toISOString(),
  calendarName?: string,
) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Vyotish//Gochar//" + lang.toUpperCase(),
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:" +
      escape(calendarName ?? (lang === "hi" ? "ग्रह गोचर " + year : "Planetary Transit " + year)),
    "X-WR-TIMEZONE:Asia/Kolkata",
  ];
  for (const event of events) {
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + escape(event.id) + "@vyotish",
      "DTSTAMP:" + compact(createdAt),
      event.allDay
        ? "DTSTART;VALUE=DATE:" + event.startUtc.slice(0, 10).replaceAll("-", "")
        : "DTSTART:" + compact(event.startUtc),
    );
    if (event.endUtc)
      lines.push(
        event.allDay
          ? "DTEND;VALUE=DATE:" + event.endUtc.slice(0, 10).replaceAll("-", "")
          : "DTEND:" + compact(event.endUtc),
      );
    lines.push("SUMMARY:" + escape(event.label ?? planetLabel(event.planet, lang)));
    if (event.description) lines.push("DESCRIPTION:" + escape(event.description));
    if (event.url) lines.push("URL:" + event.url);
    lines.push("TRANSP:TRANSPARENT", "END:VEVENT");
  }
  return [...lines, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}
