import type { PlanetName } from "../engine/kundli";
import { NAKSHATRAS_HI } from "../engine/names";
import {
  CATEGORY_WEIGHTS,
  HOROSCOPE_SIGNS,
  type HoroscopeSign,
  PLANETS,
  RATING_LABEL,
  ratingFromScore,
  SIGN_EN,
  SIGN_HI,
} from "../horoscope/rules";
import { categoryScore, planetBenefit, snapshotAt } from "../horoscope/score";
import { TRANSIT_PLANET_HI, type TransitPlanet } from "./constants";
import type { CopyLibrary } from "./content";
import type { Locale, Row } from "./repository";
import { editionWindow } from "./time";

export interface EventRow {
  id: string;
  kind: string;
  planet: string;
  start_utc: string;
  end_utc: string | null;
  facts: Row;
  annual: boolean;
}

const cityHi: Record<string, string> = {
  "New Delhi": "नई दिल्ली",
  Mumbai: "मुंबई",
  Kolkata: "कोलकाता",
  Chennai: "चेन्नई",
  Bengaluru: "बेंगलुरु",
  Guwahati: "गुवाहाटी",
  Ahmedabad: "अहमदाबाद",
  Leh: "लेह",
  "Port Blair": "पोर्ट ब्लेयर",
  Kanyakumari: "कन्याकुमारी",
};

export function planetLabel(planet: string, lang: Locale) {
  return lang === "hi"
    ? (TRANSIT_PLANET_HI[planet as TransitPlanet] ?? planet)
    : planet.charAt(0).toUpperCase() + planet.slice(1);
}
function signLabel(index: unknown, lang: Locale) {
  const sign = HOROSCOPE_SIGNS[Number(index)] as HoroscopeSign | undefined;
  return sign ? (lang === "hi" ? SIGN_HI : SIGN_EN)[sign] : "";
}

export function localizedDate(utc: string, lang: Locale) {
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(utc));
}

export function formatIstIso(utc: string) {
  return new Date(Date.parse(utc) + 19_800_000).toISOString().replace("Z", "+05:30");
}

export function localizeEvent(event: EventRow, lang: Locale, copy: Record<string, string>) {
  const hi = lang === "hi";
  const p = planetLabel(event.planet, lang);
  const facts = event.facts;
  let label = "",
    detail = "";
  if (event.kind === "sign_ingress") {
    const from = signLabel(facts.from_index, lang),
      to = signLabel(facts.to_index, lang);
    label = hi ? p + " का " + to + " में प्रवेश" : p + " enters " + to;
    detail =
      from +
      " → " +
      to +
      " · " +
      (facts.direction === "retrograde" ? (hi ? "वक्री" : "Retrograde") : hi ? "मार्गी" : "Direct");
  } else if (event.kind === "nakshatra_ingress") {
    const name = hi ? NAKSHATRAS_HI[Number(facts.to_index)] : facts.to_nakshatra;
    label = hi ? p + " का " + name + " नक्षत्र में प्रवेश" : p + " enters " + name + " nakshatra";
    detail =
      facts.direction === "retrograde" ? (hi ? "वक्री" : "Retrograde") : hi ? "मार्गी" : "Direct";
  } else if (event.kind === "station") {
    label =
      facts.station_type === "retrograde"
        ? hi
          ? p + " वक्री होता है"
          : p + " turns retrograde"
        : hi
          ? p + " मार्गी होता है"
          : p + " turns direct";
  } else if (event.kind === "combustion") {
    label = hi ? p + " की अस्त अवधि" : p + " combustion interval";
    detail = [
      facts.clipped_start ? (hi ? "वर्ष से पहले शुरू" : "Begins before year") : "",
      facts.clipped_end ? (hi ? "अगले वर्ष तक" : "Continues beyond year") : "",
    ]
      .filter(Boolean)
      .join(" · ");
  } else if (event.kind === "eclipse") {
    const key = String(facts.eclipse) + "_" + String(facts.global_kind);
    label = copy["ui.gochar.eclipse." + key] ?? (hi ? "ग्रहण" : "Eclipse");
    detail =
      String(facts.visible_reference_city_count) +
      "/10 " +
      (hi ? "संदर्भ शहरों में क्षितिज और दृश्यता के आधार पर" : "reference cities geometrically visible");
  }
  const cities = Array.isArray(facts.reference_cities)
    ? (facts.reference_cities as Row[]).map((city) => ({
        ...city,
        label: hi ? (cityHi[String(city.city)] ?? String(city.city)) : city.city,
        visibility: city.visible
          ? hi
            ? "दृश्यता संभव"
            : "Geometrically visible"
          : hi
            ? "दृश्य नहीं"
            : "Not visible",
      }))
    : undefined;
  const publicFacts: Row = {};
  for (const key of [
    "from_index",
    "to_index",
    "direction",
    "station_type",
    "clipped_start",
    "clipped_end",
    "eclipse",
    "global_kind",
    "obscuration",
    "umbral_obscuration",
    "visible_reference_city_count",
    "penumbral_begin_utc",
    "penumbral_end_utc",
    "partial_begin_utc",
    "partial_end_utc",
    "total_begin_utc",
    "total_end_utc",
  ]) {
    if (key in facts) publicFacts[key] = facts[key];
  }
  if (cities) publicFacts.reference_cities = cities;
  return {
    id: event.id,
    kind: event.kind,
    planet: event.planet,
    annual: event.annual,
    start_utc: event.start_utc,
    end_utc: event.end_utc,
    start_ist: formatIstIso(event.start_utc),
    end_ist: event.end_utc ? formatIstIso(event.end_utc) : null,
    date_label: localizedDate(event.start_utc, lang),
    end_label: event.end_utc ? localizedDate(event.end_utc, lang) : null,
    label,
    detail,
    planet_label: p,
    facts: publicFacts,
  };
}

const areas = Object.keys(CATEGORY_WEIGHTS);
const areaNames: Record<string, [string, string, string]> = {
  career: ["Career", "करियर", "career"],
  business: ["Business", "व्यवसाय", "business_money"],
  wealth: ["Finances", "धन", "business_money"],
  love: ["Relationships", "प्रेम संबंध", "love_marriage"],
  marriage: ["Marriage", "विवाह", "love_marriage"],
  family: ["Family", "परिवार", "family_home"],
  health: ["Health and energy", "स्वास्थ्य और ऊर्जा", "health_energy"],
  education: ["Education", "शिक्षा", "education_learning"],
  children: ["Children and creativity", "संतान और सृजन", "children_creativity"],
};

function monthBoundaries(year: number) {
  return Array.from({ length: 13 }, (_, i) => Date.UTC(year, i, 1) - 19_800_000);
}

export function deriveReadings(year: number, events: EventRow[]) {
  const months = monthBoundaries(year);
  const window = editionWindow(year);
  const start = window.startUtc.getTime(),
    end = window.endUtc.getTime();
  const boundaries = [
    ...new Set([
      start,
      end,
      ...months,
      ...events.flatMap((e) => [
        Date.parse(e.start_utc),
        ...(e.end_utc ? [Date.parse(e.end_utc)] : []),
      ]),
    ]),
  ]
    .filter((t) => t >= start && t <= end)
    .sort((a, b) => a - b);
  const signData = Object.fromEntries(
    HOROSCOPE_SIGNS.map((sign) => [
      sign,
      {
        monthly: months.slice(0, 12).map(() => ({
          weight: 0,
          totals: Object.fromEntries(areas.map((area) => [area, 0])) as Record<string, number>,
          drivers: Object.fromEntries(areas.map((area) => [area, {}])) as Record<
            string,
            Record<string, number>
          >,
        })),
        periods: [] as Array<{
          start_utc: string;
          end_utc: string;
          positions: Array<{
            planet: PlanetName;
            house: number;
            quality: string;
            retrograde: boolean;
          }>;
        }>,
      },
    ]),
  ) as Record<
    HoroscopeSign,
    {
      monthly: Array<{
        weight: number;
        totals: Record<string, number>;
        drivers: Record<string, Record<string, number>>;
      }>;
      periods: Array<{
        start_utc: string;
        end_utc: string;
        positions: Array<{
          planet: PlanetName;
          house: number;
          quality: string;
          retrograde: boolean;
        }>;
      }>;
    }
  >;
  for (let i = 0; i < boundaries.length - 1; i++) {
    const left = boundaries[i]!,
      right = boundaries[i + 1]!;
    const snap = snapshotAt(new Date(Math.floor((left + right) / 2)));
    const month = months.findIndex((m, j) => left >= m && left < months[j + 1]!);
    const duration = right - left;
    for (const sign of HOROSCOPE_SIGNS) {
      const item = signData[sign],
        bucket = item.monthly[month]!;
      bucket.weight += duration;
      for (const area of areas) {
        const score = categoryScore(area, sign, snap);
        bucket.totals[area] = (bucket.totals[area] ?? 0) + score.score * duration;
        const drivers = bucket.drivers[area]!;
        for (const part of score.contributions) {
          const key = part.planet.toLowerCase() + "." + part.house;
          drivers[key] = (drivers[key] ?? 0) + part.value * duration;
        }
      }
      item.periods.push({
        start_utc: new Date(left).toISOString(),
        end_utc: new Date(right).toISOString(),
        positions: PLANETS.map((planet) => {
          const ben = planetBenefit(planet, sign, snap);
          return {
            planet,
            house: ben.house,
            quality: ben.b > 0 ? "supportive" : ben.b < 0 ? "challenging" : "neutral",
            retrograde: ben.retroReview,
          };
        }),
      });
    }
  }
  return signData;
}
type Readings = ReturnType<typeof deriveReadings>;

export function composeSnapshot(
  year: number,
  lang: Locale,
  events: EventRow[],
  saturnSegments: Row[],
  library: CopyLibrary,
  readings: Readings,
  editionCopy: Record<string, string> = {},
) {
  const hi = lang === "hi";
  const copy = Object.fromEntries(Object.entries(library).map(([key, pair]) => [key, pair[lang]]));
  const driver = (buckets: Array<Record<string, number>>) => {
    const totals: Record<string, number> = {};
    for (const bucket of buckets)
      for (const [key, value] of Object.entries(bucket)) totals[key] = (totals[key] ?? 0) + value;
    const strongest = Object.entries(totals).sort(
      (a, b) => Math.abs(b[1]) - Math.abs(a[1]) || a[0].localeCompare(b[0]),
    )[0];
    if (!strongest || strongest[1] === 0) return { driver_label: "", driver_meaning: "" };
    const [planet, house] = strongest[0].split(".");
    return {
      driver_label: planetLabel(planet!, lang) + " · " + (hi ? "भाव " : "House ") + house,
      driver_meaning: copy["lib.planet_house." + strongest[0]] ?? "",
    };
  };
  const allEvents = events.map((event) => localizeEvent(event, lang, copy));
  const signs = Object.fromEntries(
    HOROSCOPE_SIGNS.map((sign) => {
      const data = readings[sign];
      const monthly = data.monthly.map((month, i) => ({
        month: i + 1,
        areas: areas.map((area) => {
          const [en, hin, theme] = areaNames[area]!;
          const rating = ratingFromScore((month.totals[area] ?? 0) / month.weight);
          return {
            key: area,
            label: hi ? hin : en,
            rating,
            rating_label: RATING_LABEL[rating][lang],
            meaning: copy["lib.life_area." + theme],
            ...driver([month.drivers[area] ?? {}]),
          };
        }),
      }));
      const annual = areas.map((area) => {
        const [en, hin, theme] = areaNames[area]!;
        const score =
          data.monthly.reduce((acc, m) => acc + (m.totals[area] ?? 0), 0) /
          data.monthly.reduce((acc, m) => acc + m.weight, 0);
        const rating = ratingFromScore(score);
        return {
          key: area,
          label: hi ? hin : en,
          rating,
          rating_label: RATING_LABEL[rating][lang],
          meaning: copy["lib.life_area." + theme],
          ...driver(data.monthly.map((m) => m.drivers[area] ?? {})),
        };
      });
      const periods = data.periods.map((period) => ({
        start_utc: period.start_utc,
        end_utc: period.end_utc,
        positions: period.positions.map((p) => [
          p.planet.toLowerCase(),
          p.house,
          p.quality,
          p.retrograde,
        ]),
      }));
      return [sign, { sign, label: (hi ? SIGN_HI : SIGN_EN)[sign], annual, monthly, periods }];
    }),
  );
  const saturn = saturnSegments.map((segment) => ({
    start_utc: segment.start_utc,
    end_utc: segment.end_utc,
    saturn_sign: segment.saturn_sign,
    signs: (segment.signs as Row[]).map((item) => {
      const phase =
        item.phase === 1
          ? "rising"
          : item.phase === 2
            ? "peak"
            : item.phase === 3
              ? "setting"
              : item.dhaiya_house === 4
                ? "dhaiya_4"
                : item.dhaiya_house === 8
                  ? "dhaiya_8"
                  : "none";
      return {
        moon_sign_index: item.moon_sign_index,
        moon_sign: signLabel(item.moon_sign_index, lang),
        sade_sati: item.sade_sati,
        dhaiya: item.dhaiya,
        retrograde_gap: item.retrograde_gap,
        phase,
        phase_label: copy["ui.gochar.phase." + phase],
        meaning: copy["lib.saturn_phase." + phase] ?? "",
      };
    }),
  }));
  return {
    schema_version: 2,
    year,
    lang,
    events: allEvents,
    signs,
    saturn,
    copy,
    edition_copy: editionCopy,
    planet_labels: Object.fromEntries(
      PLANETS.map((p) => [p.toLowerCase(), planetLabel(p.toLowerCase(), lang)]),
    ),
    sign_labels: hi ? SIGN_HI : SIGN_EN,
    meta: { canonical: (hi ? "/hi" : "") + "/gochar/" + year + "/" },
  };
}
