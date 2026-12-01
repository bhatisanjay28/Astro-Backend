import { expect, test } from "bun:test";
import { sunSiderealLon } from "../src/engine/bodies";
import { shiftCivilDate } from "../src/engine/civil-date";
import { findWrappedCrossing } from "../src/engine/finders";
import { createVratObserver, type VratRuleKind } from "../src/engine/vrat-observances";

// IMD Rashtriya Panchang, Saka 1948. Entries are rounded to the minute.
// https://packolkata.imd.gov.in/panchang/en/transist_rasis
test.each([
  [0, "2026-04-14T09:33"],
  [30, "2026-05-15T06:22"],
  [60, "2026-06-15T12:53"],
  [90, "2026-07-16T23:39"],
  [120, "2026-08-17T07:59"],
  [150, "2026-09-17T07:53"],
  [180, "2026-10-17T19:52"],
  [210, "2026-11-16T19:43"],
  [240, "2026-12-16T10:25"],
  [270, "2027-01-14T21:10"],
  [300, "2027-02-13T10:09"],
  [330, "2027-03-15T07:00"],
  [0, "2027-04-14T15:28"],
] as const)("solar ingress into %d° matches IMD at %s IST", (longitude, time) => {
  const reference = Date.parse(`${time}:00+05:30`);
  const crossing = findWrappedCrossing(
    sunSiderealLon,
    longitude,
    new Date(reference - 86400000),
    2,
    0.9,
  );
  expect(Math.abs((crossing?.getTime() ?? Number.NaN) - reference)).toBeLessThan(60_000);
});

const DELHI = { latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const NEW_YORK = { latitude: 40.7128, longitude: -74.006, timezone: "America/New_York" };

// Published New Delhi dates. For Ekadashi the extra Gauna/Vaishnava dates
// are distinct from the Smarta observance. For Purnima and Amavasya the
// reference also lists other full-moon and new-moon observances separately.
// https://www.drikpanchang.com/vrats/ekadashidates.html?geoname-id=1261481&year=2026
// https://www.drikpanchang.com/vrats/pradoshdates.html?geoname-id=1261481&year=2026
// https://www.drikpanchang.com/vrats/sankashti-chaturthi-dates.html?geoname-id=1261481&year=2026
// https://www.drikpanchang.com/vrats/purnimasidates.html?geoname-id=1261481&year=2026
// https://www.drikpanchang.com/vrats/amavasyadates.html?geoname-id=1261481&year=2026
const DELHI_2026: Record<VratRuleKind, string> = {
  smarta_ekadashi:
    "01-14 01-29 02-13 02-27 03-15 03-29 04-13 04-27 05-13 05-27 06-11 06-25 07-10 07-25 08-09 08-23 09-07 09-22 10-06 10-22 11-05 11-20 12-04 12-20",
  pradosha:
    "01-01 01-16 01-30 02-14 03-01 03-16 03-30 04-15 04-28 05-14 05-28 06-12 06-27 07-12 07-26 08-10 08-25 09-08 09-24 10-08 10-23 11-06 11-22 12-06 12-21",
  sankashti_chaturthi:
    "01-06 02-05 03-06 04-05 05-05 06-03 07-03 08-02 08-31 09-29 10-29 11-27 12-26",
  purnima_upavasa: "01-03 02-01 03-03 04-01 05-01 05-30 06-29 07-29 08-27 09-26 10-25 11-24 12-23",
  darsha_amavasya: "01-18 02-17 03-18 04-17 05-16 06-14 07-14 08-12 09-10 10-10 11-08 12-08",
};

test("all five monthly rules reproduce the full New Delhi 2026 reference dates", () => {
  const kinds = Object.keys(DELHI_2026) as VratRuleKind[];
  const actual = new Map(kinds.map((kind) => [kind, [] as string[]]));
  for (let date = "2026-01-01"; date < "2027-01-01"; date = shiftCivilDate(date, 1)) {
    const observer = createVratObserver(date, DELHI);
    for (const kind of kinds) if (observer.observes(kind)) actual.get(kind)?.push(date.slice(5));
  }
  for (const kind of kinds) expect(actual.get(kind)?.join(" ")).toBe(DELHI_2026[kind]);
}, 20_000);

test.each([
  ["smarta_ekadashi", "2026-09-06", NEW_YORK],
  ["pradosha", "2026-08-10", NEW_YORK],
  ["sankashti_chaturthi", "2026-10-28", NEW_YORK],
  ["purnima_upavasa", "2026-07-28", NEW_YORK],
  ["darsha_amavasya", "2026-08-11", NEW_YORK],
  ["smarta_ekadashi", "2027-01-18", DELHI],
  ["pradosha", "2027-06-16", DELHI],
  ["purnima_upavasa", "2027-08-16", DELHI],
] as const)(
  "%s selects %s in the reference city and rejects adjacent dates",
  (kind, date, city) => {
    for (const offset of [-1, 0, 1]) {
      expect(createVratObserver(shiftCivilDate(date, offset), city).observes(kind)).toBe(
        offset === 0,
      );
    }
  },
);
