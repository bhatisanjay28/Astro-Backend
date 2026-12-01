const DAY_MS = 86400000;

export function isCivilDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000")) return false;
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}

export function shiftCivilDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function dateFormatter(timezone: string) {
  return new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function formatCivilDate(formatter: Intl.DateTimeFormat, instant: Date): string {
  const parts = formatter.formatToParts(instant);
  const year = parts.find(({ type }) => type === "year")?.value;
  const month = parts.find(({ type }) => type === "month")?.value;
  const day = parts.find(({ type }) => type === "day")?.value;
  return `${year?.padStart(4, "0")}-${month}-${day}`;
}

export function civilDateInZone(instant: Date, timezone: string): string {
  return formatCivilDate(dateFormatter(timezone), instant);
}

/** Find the first instant on this local date, including midnight DST gaps. */
export function civilDayStart(date: string, timezone: string): Date | null {
  const utc = Date.parse(`${date}T00:00:00Z`);
  const formatter = dateFormatter(timezone);
  let before = utc - 1.5 * DAY_MS;
  let after = utc + 1.5 * DAY_MS;
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (formatCivilDate(formatter, new Date(middle)) < date) before = middle;
    else after = middle;
  }
  const start = new Date(after);
  return formatCivilDate(formatter, start) === date ? start : null;
}
