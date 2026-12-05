import { expect, setSystemTime, test } from "bun:test";
import app from "../src/app";
import { ishtaDevata, NAKSHATRAS, type PlanetName, SIGNS } from "../src/engine";
import { moonTropicalLon, saturnSiderealLon, sunTropicalLon } from "../src/engine/bodies";
import fixture from "./fixtures/calculator-astronomy-reference.json";

const PLANETS = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu"];
const DASHA = ["Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury"];
const YEARS = [7, 20, 6, 10, 7, 18, 16, 19, 17];
const DAYS_MS = 86_400_000;
const NAKSHATRA_WIDTH = 360 / 27;
const ARC_MINUTE = 1 / 60;
const PHASES = [
  "New Moon",
  "Waxing Crescent",
  "First Quarter",
  "Waxing Gibbous",
  "Full Moon",
  "Waning Gibbous",
  "Last Quarter",
  "Waning Crescent",
];

const angle = (n: number) => ((n % 360) + 360) % 360;
const angleError = (a: number, b: number) => Math.abs(angle(a - b + 180) - 180);
const sign = (longitude: number) => Math.floor(angle(longitude) / 30);
const segment = (longitude: number) => Math.floor(angle(longitude) / NAKSHATRA_WIDTH);
const pada = (longitude: number) => (Math.floor(angle(longitude) / (NAKSHATRA_WIDTH / 4)) % 4) + 1;

function checkCategory(
  actual: string,
  longitude: number,
  classify: (lon: number) => string | undefined,
) {
  // A rounding-sized disagreement is acceptable only when the independent
  // reference lies within the angular tolerance of the classification edge.
  const allowed = [longitude, longitude - ARC_MINUTE, longitude + ARC_MINUTE].map(classify);
  expect(allowed).toContain(actual);
}

async function post(path: string, body: Record<string, unknown>) {
  return app.request(`/api/v1/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function calculate(path: string, body: Record<string, unknown>) {
  const response = await post(path, body);
  const result = (await response.json()) as { data: any; error?: unknown };
  expect(response.status, JSON.stringify(result.error ?? {})).toBe(200);
  return result.data;
}

test.each(fixture.cases)("$label compares sky and natal results", async (ref) => {
  const instant = new Date(ref.utc);
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: ref.zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const [date, time] = fmt.format(instant).split(" ");
  const place = { lat: ref.latitude, lng: ref.longitude, tz: ref.zone };
  const birth = { date, time, ...place, time_disambiguation: ref.occurrence };
  const [sun, moon, mars, , , venus] = ref.sidereal;

  const kundli = await calculate("kundli", birth);
  const match = await calculate("kundli/match", { boy: birth, girl: birth });
  const natalMoon = kundli.grahas.find((p: { planet: string }) => p.planet === "Moon");
  const rashi = await calculate("calculators/rashi", birth);
  const nakshatra = await calculate("calculators/nakshatra", birth);
  const dasha = await calculate("calculators/vimshottari-dasha", birth);
  const sade = await calculate("calculators/sade-sati", birth);
  expect(rashi.rashi).toBe(natalMoon.sign);
  expect(nakshatra.nakshatra).toBe(natalMoon.nakshatra);
  expect(rashi.pada).toBe(natalMoon.pada);
  expect(dasha.moon_nakshatra).toBe(natalMoon.nakshatra);
  expect(sade.moon_sign).toBe(natalMoon.sign);
  expect(match.ashtakoota.boy.moon_sign).toBe(natalMoon.sign);
  expect(match.ashtakoota.boy.moon_nakshatra).toBe(natalMoon.nakshatra);
  checkCategory(rashi.rashi, moon!, (lon) => SIGNS[sign(lon)]);
  checkCategory(nakshatra.nakshatra, moon!, (lon) => NAKSHATRAS[segment(lon)]);

  const birthSegment = segment(moon!);
  const dashaIndex = birthSegment % 9;
  expect(dasha.moon_nakshatra_lord).toBe(DASHA[dashaIndex]!);
  const elapsedSegment = (moon! % NAKSHATRA_WIDTH) / NAKSHATRA_WIDTH;
  const expectedEnd =
    instant.getTime() + (1 - elapsedSegment) * YEARS[dashaIndex]! * 365.25 * DAYS_MS;
  expect(Math.abs(Date.parse(dasha.mahadashas[0].end) - expectedEnd) / DAYS_MS).toBeLessThanOrEqual(
    1,
  );
  expect(dasha.mahadashas.map((row: { lord: string }) => row.lord)).toEqual(
    Array.from({ length: 9 }, (_, i) => DASHA[(dashaIndex + i) % 9]),
  );

  const lagna = await calculate("calculators/lagna", birth);
  checkCategory(lagna.lagna, ref.ascendant, (lon) => SIGNS[sign(lon)]);
  checkCategory(lagna.nakshatra, ref.ascendant, (lon) => NAKSHATRAS[segment(lon)]);
  expect(angleError(kundli.lagna.lon, ref.ascendant)).toBeLessThanOrEqual(ARC_MINUTE);
  expect(lagna.pada).toBe(pada(kundli.lagna.lon));

  const house = (longitude: number, anchor: number) =>
    ((sign(longitude) - sign(anchor) + 12) % 12) + 1;
  const mangal = await calculate("calculators/mangal-dosha", birth);
  expect(mangal.mars_houses).toEqual({
    lagna: house(mars!, ref.ascendant),
    moon: house(mars!, moon!),
    venus: house(mars!, venus!),
  });
  // Drik publishes these raw houses and the three chart references.
  // GaneshaSpeaks lists the three Mars signs used by this standalone tool.
  const doshaHouses = [1, 2, 4, 7, 8, 12];
  const raw = [ref.ascendant, moon!, venus!].map((anchor) =>
    doshaHouses.includes(house(mars!, anchor)),
  );
  const cancelled = raw.some(Boolean) && [0, 7, 9].includes(sign(mars!));
  expect([mangal.from_lagna, mangal.from_moon, mangal.from_venus]).toEqual(raw);
  expect(mangal).toMatchObject({ cancelled, is_manglik: raw.some(Boolean) && !cancelled });
  // B. V. Raman, Muhurta, Marriage, pp. 40–41. Gun Milan applies these
  // house/sign exceptions independently to every flagged reference.
  const exceptions: Readonly<Record<number, readonly number[]>> = {
    2: [2, 5],
    4: [0, 7],
    7: [3, 9],
    8: [8, 11],
    12: [1, 6],
  };
  const marsHouses = [ref.ascendant, moon!, venus!].map((anchor) => house(mars!, anchor));
  const matchingActive =
    !cancelled && marsHouses.some((h, i) => raw[i] && !exceptions[h]?.includes(sign(mars!)));
  expect(match.manglik.boy.is_manglik).toBe(matchingActive);
  const kaalSarp = await calculate("calculators/kaal-sarp", birth);
  const rahu = ref.sidereal[7]!;
  const onRahuSide = ref.sidereal.slice(0, 7).filter((lon) => angle(lon - rahu) < 180).length;
  expect(kaalSarp.present).toBe(onRahuSide === 0 || onRahuSide === 7);
  expect(kaalSarp.rahu_house).toBe(house(rahu, ref.ascendant));

  const karakas = await calculate("calculators/karakas", birth);
  const ranking = ref.sidereal
    .slice(0, 7)
    .map((lon, index) => ({ index, degree: lon % 30 }))
    .sort((a, b) => b.degree - a.degree);
  expect(karakas.karakas.map((row: { planet: string }) => row.planet)).toEqual(
    ranking.map(({ index }) => PLANETS[index]),
  );
  const ishta = await calculate("calculators/ishta-devata", birth);
  const atmakarakaLon = ref.sidereal[ranking[0]!.index]!;
  const karakamsha = Math.floor((atmakarakaLon * 9) / 30) % 12;
  expect(ishta.karakamsha_sign).toBe(SIGNS[karakamsha]!);
  expect(ishta.jivanmukta_sign).toBe(SIGNS[(karakamsha + 11) % 12]!);
  const jivanmukta = (karakamsha + 11) % 12;
  const signLords = [
    "Mars",
    "Venus",
    "Mercury",
    "Moon",
    "Sun",
    "Mercury",
    "Venus",
    "Mars",
    "Jupiter",
    "Saturn",
    "Saturn",
    "Jupiter",
  ];
  const grahas = [...ref.sidereal, angle(rahu + 180)];
  const occupant = grahas
    .map((lon, index) => ({ lon, planet: [...PLANETS, "Ketu"][index] }))
    .filter(({ lon }) => Math.floor((lon * 9) / 30) % 12 === jivanmukta)
    .sort((a, b) => (b.lon % 30) - (a.lon % 30))[0];
  expect(ishta.indicating_planet).toBe(occupant?.planet ?? signLords[jivanmukta]!);

  const solar = await calculate("calculators/sun-sign", birth);
  checkCategory(solar.rashi, sun!, (lon) => SIGNS[sign(lon)]);
  checkCategory(solar.tropical_sign, ref.horizons[0]!, (lon) => SIGNS[sign(lon)]);
  const lunar = await calculate("calculators/moon-phase", {
    date: ref.utc.slice(0, 10),
    time: ref.utc.slice(11, 16),
  });
  const elongation = angle(ref.horizons[1]! - ref.horizons[0]!);
  expect(lunar.phase).toBe(PHASES[Math.floor((elongation + 22.5) / 45) % 8]!);
  expect(lunar.waxing).toBe(elongation < 180);
  expect(lunar.rashi).toBe(rashi.rashi);
  for (const calendar of [ref.nasaPhases, ref.usnoPhases]) {
    for (const [event, expected] of Object.entries(calendar)) {
      // Both public tables round to the minute. Allow for that quantisation.
      expect(Math.abs(Date.parse(lunar[event]) - Date.parse(expected)), event).toBeLessThanOrEqual(
        90_000,
      );
    }
  }
  for (const [index, value] of [
    sunTropicalLon(instant),
    moonTropicalLon(instant),
    saturnSiderealLon(instant) + ref.tropical[2]! - ref.sidereal[6]!,
  ].entries()) {
    expect(angleError(value, ref.horizons[index]!)).toBeLessThanOrEqual(ARC_MINUTE);
  }

  setSystemTime(instant);
  try {
    const historicalSade = await calculate("calculators/sade-sati", birth);
    expect(historicalSade.saturn_sign_index).toBe(sign(ref.sidereal[6]!));
    expect(historicalSade.saturn_offset_from_moon).toBe(
      (sign(ref.sidereal[6]!) - sign(moon!) + 12) % 12,
    );
    const transits = await calculate("calculators/transits", place);
    expect(transits.as_of).toBe(ref.utc);
    expect(transits.timezone).toBe(ref.zone);
    for (const [index, planet] of PLANETS.entries()) {
      const position = transits.grahas.find((p: { planet: string }) => p.planet === planet);
      expect(angleError(position.lon, ref.sidereal[index]!)).toBeLessThanOrEqual(ARC_MINUTE);
    }
    expect(
      angleError(
        transits.grahas.find((p: { planet: string }) => p.planet === "Ketu").lon,
        rahu + 180,
      ),
    ).toBeLessThanOrEqual(ARC_MINUTE);
  } finally {
    setSystemTime();
  }
});

// Isolate each graha in the 12th from a known Karakamsha, including the
// Skanda (Kartikeya) association in both published Rao references.
const associations: Array<[PlanetName, string, string | null]> = [
  ["Sun", "Shiva", "Sri Rama"],
  ["Moon", "Devi (Gauri)", "Sri Krishna"],
  ["Mars", "Kartikeya", "Narasimha"],
  ["Mercury", "Vishnu", "Narayana"],
  ["Jupiter", "Vishnu", "Sambashiva"],
  ["Venus", "Lakshmi", "Parvati"],
  ["Saturn", "Vishnu", "Brahma"],
  ["Rahu", "Durga", null],
  ["Ketu", "Ganesha", "Kartikeya"],
];

test.each(associations)(
  "Ishta Devata shows the adopted %s association and available variant",
  (planet, deity, alternate) => {
    const atmakaraka = planet === "Sun" ? "Moon" : "Sun";
    const positions = associations.map(([candidate], index) => ({
      planet: candidate,
      lon: candidate === atmakaraka ? 26.5 : candidate === planet ? 21.5 : index / 3,
      sign: "Aries",
      signIndex: 0,
      nakshatra: "",
      nakshatraIndex: 0,
      pada: 1,
      retrograde: false,
    }));
    const result = ishtaDevata(positions);
    expect(result.indicating_planet).toBe(planet);
    expect(result.ishta_devata).toBe(deity);
    expect(result.verified).toBe(false);
    if (alternate) expect(result.alternates).toContain(alternate);
  },
);
