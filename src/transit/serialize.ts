export function buildIcs(
  year: number,
  events: { id: string; kind: string; planet: string; startUtc: string; endUtc?: string | null }[],
  lang: "en" | "hi" = "en",
): string {
  const lines: string[] = [];
  lines.push("BEGIN:VCALENDAR");
  lines.push("VERSION:2.0");
  lines.push("PRODID:-//Vyotish//Gochar//EN");
  lines.push("CALSCALE:GREGORIAN");
  lines.push("BEGIN:VTIMEZONE");
  lines.push("TZID:Asia/Kolkata");
  lines.push("BEGIN:STANDARD");
  lines.push("DTSTART:19700101T000000");
  lines.push("TZOFFSETFROM:+0530");
  lines.push("TZOFFSETTO:+0530");
  lines.push("END:STANDARD");
  lines.push("END:VTIMEZONE");
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  for (const e of events) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${e.id}@vyotish`);
    lines.push(`DTSTAMP:${stamp}`);
    const start = e.startUtc.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    lines.push(`DTSTART:${start}`);
    if (e.endUtc) {
      const end = e.endUtc.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
      lines.push(`DTEND:${end}`);
    }
    lines.push(`SUMMARY:${e.kind} ${e.planet}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
