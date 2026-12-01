import { expect, test } from "bun:test";
import { computePanchang } from "../src/engine";

const DELHI = { latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const MUMBAI = { latitude: 19.07283, longitude: 72.88261, timezone: "Asia/Kolkata" };
const date = "2026-10-29";

function expectWithinTwoMinutes(actual: string, expected: string) {
  expect(Math.abs(Date.parse(actual) - Date.parse(expected))).toBeLessThanOrEqual(120_000);
}

// Published timings are rounded to the minute. Allow variation from rounding,
// city coordinates, and the ephemeris used by the reference almanac.
// https://www.drikpanchang.com/panchang/month-panchang.html?date=29%2F10%2F2026
test("New Delhi Panchang on Karwa Chauth matches the published daily reference", () => {
  const day = computePanchang({ ...DELHI, date });

  expect(day.vaar.name).toBe("Guruvara");
  expect(day.hindu_month.amanta.name).toBe("Ashwin");
  expect(day.hindu_month.purnimanta.name).toBe("Kartika");
  expect(day.hindu_month.paksha.name).toBe("Krishna");
  expect(day.hindu_month.adhika).toBe(false);

  expectWithinTwoMinutes(day.vedic_day.sunrise, `${date}T06:31:00+05:30`);
  expectWithinTwoMinutes(day.vedic_day.sunset, `${date}T17:38:00+05:30`);
  expectWithinTwoMinutes(day.rahu_kaal.start, `${date}T13:28:00+05:30`);
  expectWithinTwoMinutes(day.rahu_kaal.end, `${date}T14:52:00+05:30`);

  const crossings = [
    [day.tithi[0], "Krishna Chaturthi", `${date}T22:09:00+05:30`],
    [day.nakshatra[0], "Rohini", `${date}T11:11:00+05:30`],
    [day.yoga[0], "Parigha", "2026-10-30T00:06:00+05:30"],
    [day.karana[0], "Bava", `${date}T11:37:00+05:30`],
    [day.karana[1], "Balava", `${date}T22:09:00+05:30`],
  ] as const;
  for (const [limb, name, end] of crossings) {
    if (!limb) throw new Error(`Missing ${name} limb`);
    expect(limb.name).toBe(name);
    expect(limb.end_kind).toBe("crossing");
    expectWithinTwoMinutes(limb.end, end);
  }
});

// Eighth of 15 equal daylight muhurtas.
// https://www.drikpanchang.com/muhurat/daily/do-ghati-muhurat.html?date=29%2F10%2F2026
test("New Delhi Abhijit is the middle fifteenth of daylight", () => {
  const day = computePanchang({ ...DELHI, date });
  expectWithinTwoMinutes(day.abhijit.start, `${date}T11:42:00+05:30`);
  expectWithinTwoMinutes(day.abhijit.end, `${date}T12:27:00+05:30`);
});

// US Naval Observatory upper-limb and refraction definitions, at the test coordinates.
// https://aa.usno.navy.mil/faq/RST_defs
// https://aa.usno.navy.mil/api/rstt/oneday?date=2026-10-29&coords=28.6139,77.209&tz=5.5
// https://aa.usno.navy.mil/api/rstt/oneday?date=2026-10-29&coords=19.07283,72.88261&tz=5.5
test.each([
  ["New Delhi", DELHI, "06:31", "17:39", "20:12", "09:57"],
  ["Mumbai", MUMBAI, "06:37", "18:07", "20:56", "09:49"],
] as const)(
  "%s rise and set times match the US Naval Observatory reference",
  (_city, location, sunrise, sunset, moonrise, moonset) => {
    const day = computePanchang({ ...location, date });
    expectWithinTwoMinutes(day.vedic_day.sunrise, `${date}T${sunrise}:00+05:30`);
    expectWithinTwoMinutes(day.vedic_day.sunset, `${date}T${sunset}:00+05:30`);
    expectWithinTwoMinutes(day.moonrise ?? "", `${date}T${moonrise}:00+05:30`);
    expectWithinTwoMinutes(day.moonset ?? "", `${date}T${moonset}:00+05:30`);
  },
);

// Date-specific New Delhi references in DD/MM/YYYY use the same URL pattern:
// https://www.drikpanchang.com/panchang/day-panchang.html?date=15%2F06%2F2026
test.each([
  ["2026-05-16", "Vaisakha", "Jyeshtha", false],
  ["2026-05-17", "Jyeshtha", "Jyeshtha", true],
  ["2026-05-25", "Jyeshtha", "Jyeshtha", true],
  ["2026-06-05", "Jyeshtha", "Jyeshtha", true],
  ["2026-06-15", "Jyeshtha", "Jyeshtha", true],
  ["2026-06-16", "Jyeshtha", "Jyeshtha", false],
  ["2026-06-25", "Jyeshtha", "Jyeshtha", false],
  ["2026-07-02", "Jyeshtha", "Ashadha", false],
] as const)(
  "New Delhi lunar month on %s agrees with the 2026 intercalation references",
  (date, amanta, purnimanta, adhika) => {
    const { hindu_month: month } = computePanchang({ ...DELHI, date });
    expect({
      amanta: month.amanta.name,
      purnimanta: month.purnimanta.name,
      adhika: month.adhika,
    }).toEqual({ amanta, purnimanta, adhika });
  },
);
