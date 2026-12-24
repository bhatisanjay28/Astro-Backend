// Transit time helpers. IST is fixed UTC+05:30; no DST.

export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toIstDate(now: Date = new Date()): { year: number; month: number; day: number } {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return { year: ist.getUTCFullYear(), month: ist.getUTCMonth() + 1, day: ist.getUTCDate() };
}

export function currentEditionYear(now: Date = new Date()): number {
  const { year, month } = toIstDate(now);
  return month >= 12 ? year + 1 : year;
}

export function editionWindow(year: number): { startUtc: Date; endUtc: Date } {
  const startUtc = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
  const endUtc = new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
  return { startUtc, endUtc };
}

export function formatIst(instant: Date, withSeconds = false): string {
  const ist = new Date(instant.getTime() + IST_OFFSET_MS);
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mm = String(ist.getUTCMinutes()).padStart(2, "0");
  if (!withSeconds) return `${hh}:${mm}`;
  const ss = String(ist.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function istDateKey(instant: Date): string {
  const ist = new Date(instant.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}
