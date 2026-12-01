import type { PanchangLocation } from "../engine/panchang";

export function parsePanchangLocation(
  lat: string | undefined,
  lng: string | undefined,
  tz: string | undefined,
): PanchangLocation | null {
  if (!lat?.trim() || !lng?.trim() || !tz) return null;
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180
  )
    return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    return null;
  }
  return { latitude, longitude, timezone: tz };
}
