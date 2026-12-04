import { ascendantSidereal } from "./ascendant";
import { type KundliInput, navamshaSignIndex, planetaryPositions } from "./kundli";
import {
  BHAKOOT_DOSHA,
  ENEMIES,
  FRIENDS,
  GANA_BY_NAKSHATRA,
  GANA_POINTS,
  GANAS,
  type Gana,
  KOOTA_ORDER,
  type KootaName,
  type Lord,
  MAITRI_POINTS,
  MANGLIK_HOUSE_SIGN_RELIEF,
  MANGLIK_HOUSES,
  NADI_BY_NAKSHATRA,
  type Nadi,
  RASHI_LORDS,
  TARA_GOOD,
  TARA_NAMES,
  VARNA_BY_ELEMENT,
  VARNA_RANK,
  VASHYA_BY_SIGN,
  VASHYA_GROUPS,
  VASHYA_POINTS,
  type VashyaGroup,
  YONI_ANIMALS,
  YONI_ORDER,
  YONI_POINTS,
  type YoniAnimal,
} from "./matching-data";
import { SIGNS } from "./names";

export type { KootaName, VashyaGroup, YoniAnimal } from "./matching-data";
export { KOOTA_ORDER, RASHI_LORDS } from "./matching-data";

export const ASHTAKOOTA_MAX = 36;
export const ASHTAKOOTA_THRESHOLD = 18;

export interface MatchProfile {
  moon_sign: string;
  moon_sign_index: number;
  moon_nakshatra: string;
  moon_nakshatra_index: number;
  moon_pada: number;
  moon_lon: number;
  rashi_lord: Lord;
  varna: (typeof VARNA_BY_ELEMENT)[number];
  vashya: VashyaGroup;
  yoni: YoniAnimal;
  gana: Gana;
  nadi: Nadi;
}

type Grahas = ReturnType<typeof planetaryPositions>;

function profileFromPositions(grahas: Grahas): MatchProfile {
  const moon = grahas.find((p) => p.planet === "Moon");
  if (!moon) throw new Error("Moon position unavailable");
  const sign = moon.signIndex;
  const star = moon.nakshatraIndex;
  const groups = VASHYA_BY_SIGN[sign]!;
  const vashya = moon.lon >= sign * 30 + 15 ? (groups[1] ?? groups[0]) : groups[0];
  return {
    moon_sign: moon.sign,
    moon_sign_index: sign,
    moon_nakshatra: moon.nakshatra,
    moon_nakshatra_index: star,
    moon_pada: moon.pada,
    moon_lon: moon.lon,
    rashi_lord: RASHI_LORDS[sign]!,
    varna: VARNA_BY_ELEMENT[sign % 4]!,
    vashya,
    yoni: YONI_ANIMALS[star]!,
    gana: GANA_BY_NAKSHATRA[star]!,
    nadi: NADI_BY_NAKSHATRA[star]!,
  };
}

export function matchProfile(input: KundliInput): MatchProfile {
  return profileFromPositions(planetaryPositions(input));
}

type Relation = "friend" | "neutral" | "enemy";

function relation(from: Lord, to: Lord): Relation {
  if (FRIENDS[from].includes(to)) return "friend";
  return ENEMIES[from].includes(to) ? "enemy" : "neutral";
}

function mutualFriends(a: Lord, b: Lord): boolean {
  return relation(a, b) === "friend" && relation(b, a) === "friend";
}

function rulerRelief(a: Lord, b: Lord): boolean {
  return a === b || mutualFriends(a, b);
}

function taraBetween(from: MatchProfile, to: MatchProfile) {
  const count = ((to.moon_nakshatra_index - from.moon_nakshatra_index + 27) % 27) + 1;
  const position = ((count - 1) % 9) + 1;
  return { name: TARA_NAMES[position - 1]!, count, points: TARA_GOOD.has(position) ? 1.5 : 0 };
}

type Cancellation =
  | "same_sign_different_stars"
  | "same_star_different_signs"
  | "same_star_different_padas"
  | "same_sign_lord"
  | "friendly_sign_lords"
  | "moon_d9_lords";

const CANCELLATION_TEXT: Record<Cancellation, string> = {
  same_sign_different_stars: "Same Moon sign with different nakshatras.",
  same_star_different_signs: "Same nakshatra in different Moon signs.",
  same_star_different_padas: "Same nakshatra with different padas.",
  same_sign_lord: "Both Moon signs have the same ruler.",
  friendly_sign_lords: "The Moon-sign rulers are mutual friends.",
  moon_d9_lords: "The Moon Navamsha rulers are the same or mutual friends.",
};

export interface KootaResult {
  koota: KootaName;
  points: number;
  max: number;
  detail: string;
  dosha: boolean;
  boy_attribute: string;
  girl_attribute: string;
  dosha_status?: "absent" | "present" | "cancelled";
  cancellation_code?: Cancellation;
  sign_distance?: string;
  ruler_relations?: [Relation, Relation];
}

export interface AshtakootaResult {
  boy: MatchProfile;
  girl: MatchProfile;
  kootas: KootaResult[];
  total: number;
  max: number;
  threshold: number;
  acceptable: boolean;
  score_band: "below_18" | "from_18" | "from_25" | "from_33";
  verified: false;
}

export function ashtakoota(boyInput: KundliInput, girlInput: KundliInput): AshtakootaResult {
  return scoreProfiles(matchProfile(boyInput), matchProfile(girlInput));
}

function scoreProfiles(boy: MatchProfile, girl: MatchProfile): AshtakootaResult {
  const boyTara = taraBetween(boy, girl);
  const girlTara = taraBetween(girl, boy);
  const tara = boyTara.points + girlTara.points;
  const sameLord = boy.rashi_lord === girl.rashi_lord;
  const friendlyLords = mutualFriends(boy.rashi_lord, girl.rashi_lord);
  const boyRelation = relation(boy.rashi_lord, girl.rashi_lord);
  const girlRelation = relation(girl.rashi_lord, boy.rashi_lord);
  const maitri = sameLord ? 5 : MAITRI_POINTS[boyRelation][girlRelation];
  const gana = GANA_POINTS[GANAS.indexOf(girl.gana)]![GANAS.indexOf(boy.gana)]!;
  const nadi = boy.nadi === girl.nadi ? 0 : 8;
  const offsets = [
    houseFrom(boy.moon_sign_index, girl.moon_sign_index),
    houseFrom(girl.moon_sign_index, boy.moon_sign_index),
  ];
  const bhakootPair = `${Math.min(...offsets)}/${Math.max(...offsets)}`;
  const bhakoot = BHAKOOT_DOSHA.has(bhakootPair) ? 0 : 7;

  const sameSign = boy.moon_sign_index === girl.moon_sign_index;
  const sameStar = boy.moon_nakshatra_index === girl.moon_nakshatra_index;
  const signStarRelief =
    sameSign && !sameStar
      ? "same_sign_different_stars"
      : sameStar && !sameSign
        ? "same_star_different_signs"
        : undefined;
  const nadiRelief =
    signStarRelief ??
    (sameStar && boy.moon_pada !== girl.moon_pada ? "same_star_different_padas" : undefined);
  const bhakootRelief = sameLord
    ? "same_sign_lord"
    : friendlyLords && nadi === 8 && tara === 3
      ? "friendly_sign_lords"
      : undefined;
  const boyD9Lord = RASHI_LORDS[navamshaSignIndex(boy.moon_lon)]!;
  const girlD9Lord = RASHI_LORDS[navamshaSignIndex(girl.moon_lon)]!;
  const ganaRelief =
    signStarRelief ??
    (sameLord
      ? "same_sign_lord"
      : friendlyLords
        ? "friendly_sign_lords"
        : rulerRelief(boyD9Lord, girlD9Lord)
          ? "moon_d9_lords"
          : undefined);

  const varna = Number(VARNA_RANK[boy.varna] >= VARNA_RANK[girl.varna]);
  const vashya =
    VASHYA_POINTS[VASHYA_GROUPS.indexOf(girl.vashya)]![VASHYA_GROUPS.indexOf(boy.vashya)]!;
  const yoni = YONI_POINTS[YONI_ORDER.indexOf(girl.yoni)]![YONI_ORDER.indexOf(boy.yoni)]!;

  const rows: Array<Omit<KootaResult, "koota" | "max">> = [
    {
      points: varna,
      dosha: varna === 0,
      boy_attribute: boy.varna,
      girl_attribute: girl.varna,
      detail: varna
        ? "The groom's traditional Moon-sign rank meets the bride's."
        : "The bride's traditional Moon-sign rank is higher.",
    },
    {
      points: vashya,
      dosha: vashya === 0,
      boy_attribute: boy.vashya,
      girl_attribute: girl.vashya,
      detail: "The bride's and groom's Moon-sign groups are compared in order.",
    },
    {
      points: tara,
      dosha: tara < 3,
      boy_attribute: `${boyTara.name} (${boyTara.count})`,
      girl_attribute: `${girlTara.name} (${girlTara.count})`,
      detail: "Each favorable inclusive nakshatra count earns 1.5 points in that direction.",
    },
    {
      points: yoni,
      dosha: yoni === 0,
      boy_attribute: boy.yoni,
      girl_attribute: girl.yoni,
      detail: "The two nakshatra animals are compared in the 14-animal table.",
    },
    {
      points: maitri,
      dosha: maitri <= 1,
      boy_attribute: boy.rashi_lord,
      girl_attribute: girl.rashi_lord,
      ruler_relations: sameLord ? undefined : [boyRelation, girlRelation],
      detail: sameLord
        ? "Both Moon signs have the same ruler."
        : `The groom's ruler regards the bride's as ${boyRelation}, and the reverse is ${girlRelation}.`,
    },
    doshaRow(
      gana,
      gana <= 1,
      boy.gana,
      girl.gana,
      "The nakshatra groups are compared in bride–groom order.",
      ganaRelief,
    ),
    {
      ...doshaRow(
        bhakoot,
        bhakoot === 0,
        boy.moon_sign,
        girl.moon_sign,
        `The inclusive Moon-sign relationship is ${bhakootPair}.`,
        bhakootRelief,
        bhakootRelief === "friendly_sign_lords"
          ? "Both Tara directions earn points and Nadis differ."
          : undefined,
      ),
      sign_distance: bhakootPair,
    },
    doshaRow(
      nadi,
      nadi === 0,
      boy.nadi,
      girl.nadi,
      nadi === 0 ? "Both nakshatras have the same Nadi." : "The nakshatras have different Nadis.",
      nadiRelief,
    ),
  ];
  const kootas = KOOTA_ORDER.map((koota, index) => ({ ...rows[index]!, koota, max: index + 1 }));
  const total = kootas.reduce((sum, k) => sum + k.points, 0);
  return {
    boy,
    girl,
    kootas,
    total,
    max: ASHTAKOOTA_MAX,
    threshold: ASHTAKOOTA_THRESHOLD,
    acceptable: total >= ASHTAKOOTA_THRESHOLD,
    score_band:
      total < 18 ? "below_18" : total < 25 ? "from_18" : total < 33 ? "from_25" : "from_33",
    verified: false,
  };
}

function doshaRow(
  points: number,
  pattern: boolean,
  boy: string,
  girl: string,
  explanation: string,
  candidate?: Cancellation,
  qualifier?: string,
): Omit<KootaResult, "koota" | "max"> {
  const cancellation = pattern ? candidate : undefined;
  const detail = cancellation
    ? [explanation, CANCELLATION_TEXT[cancellation], qualifier].filter(Boolean).join(" ")
    : explanation;
  return {
    points,
    dosha: pattern && !cancellation,
    boy_attribute: boy,
    girl_attribute: girl,
    detail,
    dosha_status: cancellation ? "cancelled" : pattern ? "present" : "absent",
    cancellation_code: cancellation,
  };
}

export interface ManglikResult {
  is_manglik: boolean;
  from_lagna: boolean;
  from_moon: boolean;
  from_venus: boolean;
  mars_houses: { lagna: number; moon: number; venus: number };
  cancelled: boolean;
  cancellation_reason: string | null;
  detail: string;
  verified: false;
}

/** Whole-sign house of a planet's sign counted from a reference sign (1..12). */
function houseFrom(refSignIndex: number, targetSignIndex: number): number {
  return ((targetSignIndex - refSignIndex + 12) % 12) + 1;
}

export function manglik(input: KundliInput): ManglikResult {
  return manglikFromPositions(input, planetaryPositions(input));
}

function manglikFromPositions(
  input: KundliInput,
  grahas: ReturnType<typeof planetaryPositions>,
): ManglikResult {
  const mars = grahas.find((p) => p.planet === "Mars");
  const venus = grahas.find((p) => p.planet === "Venus");
  if (!mars || !venus) throw new Error("Mars/Venus position unavailable");
  const asc = lagnaFor(input);
  const marsSign = mars.signIndex;

  const houseFromLagna = houseFrom(asc, marsSign);
  const houseFromMoon = houseFrom(
    grahas.find((p) => p.planet === "Moon")?.signIndex ?? 0,
    marsSign,
  );
  const houseFromVenus = houseFrom(venus.signIndex, marsSign);

  const fromLagna = MANGLIK_HOUSES.has(houseFromLagna);
  const fromMoon = MANGLIK_HOUSES.has(houseFromMoon);
  const fromVenus = MANGLIK_HOUSES.has(houseFromVenus);

  // Cancellation: Mars in own sign (Aries/Scorpio) or exaltation (Capricorn).
  // QB-05: the raw from_* flags report the RAW placements — cancellation is a
  // separate flag, never folded into the placement booleans (the UI can then
  // show "placement present + cancelled" instead of silently hiding it).
  const ownSign = marsSign === 0 || marsSign === 7;
  const exalted = marsSign === 9;
  const hasDoshaPlacement = fromLagna || fromMoon || fromVenus;
  const cancelled = hasDoshaPlacement && (ownSign || exalted);
  const cancellationReason = cancelled
    ? `Mars in ${SIGNS[marsSign] ?? "Aries"} (${ownSign ? "own sign" : "exaltation"}) — classical cancellation.`
    : null;

  const isManglik = hasDoshaPlacement && !cancelled;
  return {
    is_manglik: isManglik,
    from_lagna: fromLagna,
    from_moon: fromMoon,
    from_venus: fromVenus,
    mars_houses: { lagna: houseFromLagna, moon: houseFromMoon, venus: houseFromVenus },
    cancelled,
    cancellation_reason: cancellationReason,
    detail: `Mars in house ${houseFromLagna} from Lagna, ${houseFromMoon} from Moon, ${houseFromVenus} from Venus.`,
    verified: false,
  };
}

const HOUSE_REFERENCES = ["lagna", "moon", "venus"] as const;

function matchingManglik(input: KundliInput, grahas: Grahas) {
  const result = manglikFromPositions(input, grahas);
  const mars = grahas.find((p) => p.planet === "Mars")!;
  const placements = HOUSE_REFERENCES.filter((ref) => MANGLIK_HOUSES.has(result.mars_houses[ref]));
  const houseRelief = placements.filter((ref) =>
    MANGLIK_HOUSE_SIGN_RELIEF[result.mars_houses[ref]]?.includes(mars.signIndex),
  );
  const allRelieved = houseRelief.length > 0 && houseRelief.length === placements.length;
  const cancellationCode = result.cancelled
    ? mars.signIndex === 9
      ? "exalted"
      : "own_sign"
    : allRelieved
      ? "house_sign"
      : null;
  return {
    ...result,
    is_manglik: result.is_manglik && !allRelieved,
    cancelled: result.cancelled || allRelieved,
    cancellation_reason:
      result.cancellation_reason ??
      (allRelieved ? "Each flagged Mars house has a sign exception." : null),
    cancellation_code: cancellationCode,
    mars_sign: mars.sign,
    house_sign_relief: houseRelief,
  };
}

export function matchCharts(boy: KundliInput, girl: KundliInput) {
  const boyGrahas = planetaryPositions(boy);
  const girlGrahas = planetaryPositions(girl);
  return {
    ashtakoota: scoreProfiles(profileFromPositions(boyGrahas), profileFromPositions(girlGrahas)),
    boyManglik: matchingManglik(boy, boyGrahas),
    girlManglik: matchingManglik(girl, girlGrahas),
  };
}

// Retain the Kundli Manglik calculation's existing ascendant classification.
function lagnaFor(input: KundliInput): number {
  const lon = ascendantSidereal(input.datetime, input.latitude, input.longitude);
  return Math.floor((((lon % 360) + 360) % 360) / 30);
}
