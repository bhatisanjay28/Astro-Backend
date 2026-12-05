import { expect, test } from "bun:test";
import { sadeSati, saturnSiderealLon } from "../src/engine";
import references from "./fixtures/saturn-ingress-reference.json";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const signAt = (instant: number) => Math.floor(saturnSiderealLon(new Date(instant)) / 30);

test.each(references)(
  "Saturn transit from $from to $into at $drik",
  ({ from, into, drik, swiss }) => {
    const swissTime = Date.parse(swiss);
    let before = swissTime - 6 * HOUR;
    let after = swissTime + 6 * HOUR;
    expect(signAt(before)).toBe(from);
    expect(signAt(after)).toBe(into);
    while (after - before > MINUTE) {
      const middle = (before + after) / 2;
      if (signAt(middle) === into) after = middle;
      else before = middle;
    }
    // Dates are the published comparison unit. Apply tighter tolerances
    // separately to the calculated UTC crossings from each reference.
    expect(Math.abs(after - swissTime)).toBeLessThanOrEqual(HOUR);
    expect(Math.abs(after - Date.parse(drik))).toBeLessThanOrEqual(5 * HOUR);
  },
);

// AstroSutra Sade Sati cycle chart, civil dates in Asia/Kolkata.
// https://astrosutra.app/calculators/sade-sati/
const windows = [
  ["Aries", "2000-01-15", "2025-03-29", "2032-05-31"],
  ["Taurus", "2000-01-17", "2027-06-03", "2034-07-13"],
  ["Gemini", "2000-01-19", "2029-08-08", "2036-08-27"],
  ["Cancer", "2000-01-21", "2032-05-31", "2039-07-13"],
  ["Virgo", "2000-01-25", "2036-08-27", "2044-08-30"],
  ["Libra", "2000-01-01", "2038-10-22", "2046-12-08"],
  ["Sagittarius", "2000-01-05", "2043-12-11", "2052-02-25"],
  ["Capricorn", "2000-01-08", "2046-12-08", "2055-02-05"],
  ["Aquarius", "2000-01-10", "2020-01-24", "2028-02-23"],
  ["Pisces", "2000-01-13", "2022-04-29", "2030-04-17"],
] as const;

const natal = (date: string) => ({
  datetime: new Date(`${date}T00:00Z`),
  latitude: 0,
  longitude: 0,
});
const dayInIndia = (instant: string) =>
  new Date(Date.parse(instant) + 5.5 * HOUR).toISOString().slice(0, 10);

test.each(windows)("%s current or upcoming cycle dates", (sign, birth, start, end) => {
  const result = sadeSati(natal(birth), new Date("2026-12-05T00:00Z"));
  const cycle = result.current ?? result.next;
  expect(result.moon_sign).toBe(sign);
  expect(cycle).not.toBeNull();
  expect(dayInIndia(cycle!.start)).toBe(start);
  expect(dayInIndia(cycle!.end)).toBe(end);
});

test("Taurus Moon shows a pause in the 2027 grouped cycle", () => {
  const birth = natal("2000-01-17");
  const pause = sadeSati(birth, new Date("2027-12-04T12:00Z"));
  expect(pause).toMatchObject({ in_sade_sati: true, retrograde_gap: true, saturn_sign: "Pisces" });
  const resumed = sadeSati(birth, new Date("2028-02-25T12:00Z"));
  expect(resumed).toMatchObject({
    in_sade_sati: true,
    retrograde_gap: false,
    saturn_sign: "Aries",
  });
});

test("Scorpio Moon finds the early 2041 pass and separates the break over 200 days", () => {
  const birth = natal("2000-01-03");
  const upcoming = sadeSati(birth, new Date("2026-12-05T12:00Z"));
  expect(dayInIndia(upcoming.next!.start)).toBe("2041-01-28");
  expect(dayInIndia(upcoming.next!.end)).toBe("2041-02-06");
  const early = sadeSati(birth, new Date("2041-02-03T12:00Z"));
  expect(early.moon_sign).toBe("Scorpio");
  expect(dayInIndia(early.current!.start)).toBe("2041-01-28");
  expect(dayInIndia(early.current!.end)).toBe("2041-02-06");
  const after = sadeSati(birth, new Date("2041-03-01T12:00Z"));
  expect(after).toMatchObject({ in_sade_sati: false, retrograde_gap: false });
  expect(dayInIndia(after.next!.start)).toBe("2041-09-26");
});
