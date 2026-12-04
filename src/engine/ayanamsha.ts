import { AstroTime, e_tilt, MakeTime } from "astronomy-engine";
import { normalizeLongitude } from "./longitude";

const J2000_JD = 2451545.0; // JD (TT ≈ UT for this precision)
// Indian Astronomical Ephemeris (1985) Lahiri definition, 1956-03-21 00:00 TT.
// https://www.astro.com/swisseph-download/doc/swisseph.pdf#page=93
const LAHIRI_EPOCH = AstroTime.FromTerrestrialTime(2435553.5 - J2000_JD);
const LAHIRI_AT_EPOCH = 23 + 15 / 60 + 0.658 / 3600;

// General precession in longitude, IAU P03, Table 4 (arcseconds).
// https://syrte.obspm.fr/iau2006/aa1908P03P04.pdf#page=10
function precession(tt: number): number {
  const t = tt / 36525;
  return (
    t * (5028.796195 + t * (1.1054348 + t * (0.00007964 + t * (-0.000023857 - t * 0.0000000383))))
  );
}

const LAHIRI_MEAN_EPOCH = LAHIRI_AT_EPOCH - e_tilt(LAHIRI_EPOCH).dpsi / 3600;
const PRECESSION_EPOCH = precession(LAHIRI_EPOCH.tt);

export function julianDay(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5; // Unix epoch → JD (UT)
}

export function yearsSinceJ2000(date: Date): number {
  return (julianDay(date) - J2000_JD) / 365.25;
}

/** Lahiri offset for apparent longitudes in the true equinox of date. */
export function lahiriAyanamsha(date: Date): number {
  const time = MakeTime(date);
  return LAHIRI_MEAN_EPOCH + (precession(time.tt) - PRECESSION_EPOCH + e_tilt(time).dpsi) / 3600;
}

/** Tropical longitude → sidereal longitude (normalised 0–360). */
export function toSidereal(tropicalLonDeg: number, date: Date): number {
  const lon = tropicalLonDeg - lahiriAyanamsha(date);
  return normalizeLongitude(lon);
}
