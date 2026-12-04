const TURN = 360;
// The adjacent representable degree below 360 (which has a 2^-44 spacing).
const LAST_LONGITUDE = TURN - 2 ** -44;

/** Wrap a longitude to [0, 360) without adding a turn to positive inputs. */
export function normalizeLongitude(longitude: number): number {
  const remainder = longitude % TURN;
  if (remainder === 0) return 0;
  return remainder < 0 ? Math.min(TURN + remainder, LAST_LONGITUDE) : remainder;
}

export function zodiacBoundary(index: number, count: number): number {
  return (index * TURN) / count;
}

/** Equal, start-inclusive sections of the sidereal zodiac. */
export function zodiacSection(longitude: number, count: number): number {
  const value = normalizeLongitude(longitude);
  const section = Math.min(count - 1, Math.floor((value * count) / TURN));
  // Scaling near a boundary can round across it. Compare in longitude space.
  if (value < zodiacBoundary(section, count)) return section - 1;
  if (value >= zodiacBoundary(section + 1, count)) return section + 1;
  return section;
}
