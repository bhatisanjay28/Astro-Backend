/** Shared birth-input validation and IANA wall-clock resolution. */

import { civilDateInZone, isCivilDate } from "../engine/civil-date";

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** True when dateISO is a real calendar day (2025-02-30 is not). */
export function isCalendarDate(dateISO: string): boolean {
  return isCivilDate(dateISO);
}

/** Date-only forms use the user's civil day, with UTC for callers without a zone. */
export function birthDateProblem(date: string, timezone = "UTC"): string | null {
  try {
    return date > civilDateInZone(new Date(), timezone)
      ? "Enter a birth date that is today or earlier"
      : null;
  } catch {
    return "Enter a valid time zone for the birth date";
  }
}

export interface BirthSpec {
  date: string;
  time: string; // HH:mm, defaults to "12:00" when omitted
  lat: number;
  lng: number;
  tz: string;
}

export type BirthValidation =
  | { ok: true; instant: Date; spec: BirthSpec }
  | { ok: false; message: string; reason?: "nonexistent_time" | "ambiguous_time" };

const HOUR_MS = 3_600_000;

/** Interpret the local date and time fields as UTC for comparison. */
function wallClockMs(fmt: Intl.DateTimeFormat, instant: number): number {
  const parts = Object.fromEntries(
    fmt.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  const year = parts.year?.padStart(4, "0");
  return Date.parse(
    `${year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`,
  );
}

export function validateBirth(raw: Record<string, unknown> | undefined): BirthValidation {
  if (!raw || typeof raw !== "object") {
    return { ok: false, message: "birth details object is required" };
  }
  const date = raw.date;
  const time = (raw.time as string | undefined) ?? "12:00";
  const disambiguation = raw.time_disambiguation;
  const lat = raw.lat;
  const lng = raw.lng;
  const tz = raw.tz;

  if (typeof date !== "string" || !DATE_RE.test(date)) {
    return { ok: false, message: "date must be YYYY-MM-DD" };
  }
  if (typeof time !== "string" || !TIME_RE.test(time)) {
    return { ok: false, message: "time must be HH:mm (24h)" };
  }
  if (disambiguation !== undefined && disambiguation !== "earlier" && disambiguation !== "later") {
    return { ok: false, message: "time_disambiguation must be earlier or later" };
  }
  if (!isCalendarDate(date)) {
    return { ok: false, message: "date is not a valid calendar date" };
  }
  if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { ok: false, message: "lat must be a number in [-90,90]" };
  }
  if (typeof lng !== "number" || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { ok: false, message: "lng must be a number in [-180,180]" };
  }
  if (typeof tz !== "string" || !tz) {
    return { ok: false, message: "tz must be a valid IANA timezone" };
  }
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    return { ok: false, message: "tz must be a valid IANA timezone" };
  }

  // Calendar validation belongs to the birthplace's local day, including near
  // the international date line. Existing date-only calculators allow today.
  const currentSecond = Math.floor(Date.now() / 1000) * 1000;
  const localToday = new Date(wallClockMs(fmt, currentSecond)).toISOString().slice(0, 10);
  if (date > localToday) {
    return {
      ok: false,
      message: "date must not be in the future — a birth chart needs a past date",
    };
  }

  // Sample offsets on both sides of possible clock changes, including a
  // date-line jump, then accept only exact wall-clock round trips. Deriving
  // offsets from seconds preserves pre-standard-time offsets such as +05:21:10.
  const wallMs = Date.parse(`${date}T${time}:00Z`);
  const offsets = new Set(
    [-36, -12, 0, 12, 36].map((hours) => {
      const sample = wallMs + hours * HOUR_MS;
      return wallClockMs(fmt, sample) - sample;
    }),
  );
  const matches = [...offsets]
    .map((offset) => wallMs - offset)
    .filter((instant) => wallClockMs(fmt, instant) === wallMs)
    .sort((a, b) => a - b);
  const first = matches[0];
  if (first === undefined) {
    return {
      ok: false,
      reason: "nonexistent_time",
      message:
        "This local birth time did not occur in the selected timezone. Check the recorded time.",
    };
  }
  if (matches.length > 1 && disambiguation === undefined) {
    return {
      ok: false,
      reason: "ambiguous_time",
      message: "This local birth time occurred twice. Choose the earlier or later occurrence.",
    };
  }
  return {
    ok: true,
    instant: new Date(disambiguation === "later" ? (matches.at(-1) ?? first) : first),
    spec: { date, time, lat, lng, tz },
  };
}
