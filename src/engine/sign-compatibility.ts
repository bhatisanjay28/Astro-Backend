/**
 * Zodiac Sign Compatibility (Western sun-sign pairs) — Epic ZC / S-ZC-2.
 *
 * Deterministic scoring per _bmad-output/zodiac-compatibility/research/
 * pair-matrix.md (Mary, 2026-11-22; source register in research/sources.md):
 * the wheel-geometry method — aspect base + element modifier + bounded
 * dignity modifier + shared-ruler bonus, clamped to the honest 35–95 range
 * (no fake 0/100 extremes; sun-sign is one lens of a whole-chart picture).
 *
 * Canonical-formula note (decisions.md D-ZC8): a full 78-row re-verification
 * confirms the research table matches the §2 formula for 77/78 rows — the one
 * slip is row 22 Taurus–Aquarius (table 45 → formula 42; earth–air contrary
 * missed). Dignity precedence: exaltation is counted even where the ruler is
 * also in domicile (the single dual case, Mercury in Virgo → Gemini–Virgo 47
 * per §6.7). Tests assert the formula-derived distribution (Excellent 10 /
 * Strong 26 / Mixed 6 / Challenging 33 / Very challenging 3).
 *
 * Interpretive tradition, not a scientific measure. Content SIGNED OFF by the
 * owner 2026-11-22 → verified:true (the P11-class gate for this set; Ashtakoota
 * matching/muhurat/transits keep their own verified:false pending their review).
 * Vedic Graha Maitri is deliberately NOT mixed in (research §2.5); cross-link to
 * /matching for the Vedic method instead.
 *
 * Symmetry: pair(A,B) ≡ pair(B,A) by construction — one canonical record per
 * unordered pair; 78 unique pairs cover all 144 ordered lookups. Pair
 * editorial content lives in src/data/sign-compatibility/pairs.json (Epic ZC
 * content pipeline); missing keys throw loudly — no runtime filler copy.
 */

import hindiPairsData from "../data/sign-compatibility/pairs.hi.json";
import pairsData from "../data/sign-compatibility/pairs.json";
import {
  ASPECT_BASE,
  ASPECT_DEGREES,
  ASPECTS,
  type Aspect,
  DETRIMENT_IN,
  ELEMENT_MODIFIER,
  type Element,
  type ElementRelation,
  EXALTED_IN,
  FALL_IN,
  SCORE_CEILING,
  SCORE_FLOOR,
  SHARED_RULER,
  SIGN_META,
  ZODIAC_SIGNS,
  type ZodiacSign,
} from "../data/sign-compatibility/reference";
import { PLANETS_HI, SIGNS_HI } from "./names";

export {
  ASPECTS,
  type Aspect,
  type Element,
  type ElementRelation,
  type Modality,
  type Polarity,
  SIGN_META,
  type SignMeta,
  ZODIAC_SIGNS,
  type ZodiacSign,
} from "../data/sign-compatibility/reference";

export function isZodiacSign(value: unknown): value is ZodiacSign {
  return typeof value === "string" && (ZODIAC_SIGNS as readonly string[]).includes(value);
}

/** Canonical (wheel-order sorted) unordered pair key, e.g. "aries-taurus". */
export function canonicalPairSlug(a: ZodiacSign, b: ZodiacSign): string {
  const [x, y] = wheelOrder(a, b);
  return `${x}-${y}`;
}

function wheelOrder(a: ZodiacSign, b: ZodiacSign): [ZodiacSign, ZodiacSign] {
  return ZODIAC_SIGNS.indexOf(a) <= ZODIAC_SIGNS.indexOf(b) ? [a, b] : [b, a];
}

export function aspectFor(a: ZodiacSign, b: ZodiacSign): Aspect {
  const diff = Math.abs(ZODIAC_SIGNS.indexOf(a) - ZODIAC_SIGNS.indexOf(b));
  return ASPECTS[Math.min(diff, 12 - diff)]!;
}

// ---------------------------------------------------------------------------
// Scoring (pair-matrix §2) — canonical formula
// ---------------------------------------------------------------------------

/** Classical contrariety mapping (research §2.1/§3): complementary fire–air and earth–water; contrary fire–water and earth–air; the rest cross. */
export function elementRelation(a: Element, b: Element): ElementRelation {
  if (a === b) return "same";
  const fireAir = (a === "Fire" && b === "Air") || (a === "Air" && b === "Fire");
  const earthWater = (a === "Earth" && b === "Water") || (a === "Water" && b === "Earth");
  if (fireAir || earthWater) return "complementary";
  const fireWater = (a === "Fire" && b === "Water") || (a === "Water" && b === "Fire");
  const earthAir = (a === "Earth" && b === "Air") || (a === "Air" && b === "Earth");
  if (fireWater || earthAir) return "contrary";
  return "cross";
}

function clampScore(value: number): number {
  return Math.min(SCORE_CEILING, Math.max(SCORE_FLOOR, value));
}

/**
 * One direction of the dignity lens: A's classical ruler placed in B's sign.
 * Exaltation is checked FIRST: for the one dual case (Mercury is both
 * domicile and exalted in Virgo) the research table counts the +3
 * (pair-matrix §4 row 27 / §6.7). A plain domicile hit → shared ruler
 * (step 4), never a modifier.
 */
function dignityOfDirection(rulerSign: ZodiacSign, inSign: ZodiacSign): number {
  const ruler = SIGN_META[rulerSign].ruler;
  if (EXALTED_IN[ruler] === inSign) return 3;
  if (ruler === SIGN_META[inSign].ruler) return 0; // domicile-in-partner → shared ruler (step 4)
  if ((DETRIMENT_IN[ruler] ?? []).includes(inSign) || (FALL_IN[ruler] ?? []).includes(inSign)) {
    return -4;
  }
  return 0;
}

export interface PairFacts {
  aspect: Aspect;
  degrees: number;
  element_pair: string;
  modality_pair: string;
  polarity_pair: string;
  rulers: string;
  ruler_note: string;
  shared_ruler: { planet: string; disputed: boolean } | null;
}

export interface PairScores {
  score: number;
  band: string;
  band_note: string;
  categories: Record<CategoryKey, number>;
  factors: {
    aspect_base: number;
    element_relation: ElementRelation;
    element_points: number;
    ruler_points: number;
  };
}

export type CategoryKey =
  | "love"
  | "sexual"
  | "friendship"
  | "communication"
  | "trust"
  | "emotional";

export const BAND_NOTES: Record<string, string> = {
  Excellent: "easy flow — the work is not taking it for granted",
  Strong: "natural rapport with clear, workable edges",
  Mixed: "workable with effort",
  Challenging: "growth through friction — different tempos to reconcile",
  "Very challenging": "growth-intensive — both partners must stretch",
};

type CompatibilityLanguage = "en" | "hi";

const BAND_NOTES_HI: Record<string, string> = {
  Excellent: "तालमेल सहज है। उसकी कद्र करते रहें।",
  Strong: "स्वाभाविक तालमेल है। जहाँ मतभेद हैं, वहाँ मिलकर रास्ता निकाला जा सकता है।",
  Mixed: "कोशिश से तालमेल बन सकता है।",
  Challenging: "अलग-अलग रफ़्तार को समझना और टकराव से सीखना मदद कर सकता है।",
  "Very challenging": "एक-दूसरे के साथ ढलने में दोनों को अधिक प्रयास करना पड़ सकता है।",
};

function bandFor(score: number): string {
  if (score >= 85) return "Excellent";
  if (score >= 70) return "Strong";
  if (score >= 55) return "Mixed";
  if (score >= 40) return "Challenging";
  return "Very challenging";
}

/** Ruler-affinity display note for the facts chips (pair-matrix §4 'ruler affinity note' logic, derived not copied). */
function rulerNote(
  a: ZodiacSign,
  b: ZodiacSign,
  shared: { planet: string; disputed: boolean } | null,
  lang: CompatibilityLanguage,
): string {
  const parts: string[] = [];
  if (shared) {
    const modern = shared.disputed ? " (modern rulers differ)" : "";
    parts.push(
      lang === "hi"
        ? `पारंपरिक ज्योतिष में दोनों राशियों के स्वामी ${PLANETS_HI[shared.planet]} हैं।${shared.disputed ? " आधुनिक राशि स्वामी अलग हैं।" : ""}`
        : `Both signs are traditionally ruled by ${shared.planet}${modern}.`,
    );
  }
  if (a !== b) {
    for (const [source, target] of [
      [a, b],
      [b, a],
    ] as const) {
      const ruler = SIGN_META[source].ruler;
      const points = dignityOfDirection(source, target);
      if (points === 0) continue;
      const fall = FALL_IN[ruler]?.includes(target);
      const name = SIGN_META[target].name;
      const nameHi = SIGNS_HI[ZODIAC_SIGNS.indexOf(target)];
      const english = points > 0 ? "exalted" : fall ? "in fall" : "in detriment";
      const hindi = points > 0 ? "उच्च" : fall ? "नीच" : "अपनी राशि के ठीक सामने";
      parts.push(
        lang === "hi"
          ? `पारंपरिक ज्योतिष में ${PLANETS_HI[ruler]} ${nameHi} राशि में ${hindi} माने जाते हैं।`
          : `${ruler} is traditionally ${english} in ${name}.`,
      );
    }
  }
  return parts.join(" ");
}

/**
 * The canonical deterministic score for an unordered sign pair (pair-matrix
 * §2). Same-sign pairs short-circuit to the conjunction base 80 (dignity lens
 * skipped — a ruler in its own sign is a property of the sign, not a pair
 * interaction).
 */
export function signCompatibilityScores(a: ZodiacSign, b: ZodiacSign): PairScores {
  const aspect = aspectFor(a, b);
  const base = ASPECT_BASE[aspect];
  const elRel = elementRelation(SIGN_META[a].element, SIGN_META[b].element);

  let dignityTotal = 0;
  if (a !== b) {
    dignityTotal = dignityOfDirection(a, b) + dignityOfDirection(b, a);
    dignityTotal = Math.min(5, Math.max(-6, dignityTotal));
  }

  const shared = a === b ? null : (SHARED_RULER[canonicalPairSlug(a, b)] ?? null);
  const sharedBonus = shared?.bonus ?? 0;
  const elementPoints = ELEMENT_MODIFIER[elRel];
  const rulerPoints = dignityTotal + sharedBonus;
  const score = clampScore(base + elementPoints + rulerPoints);
  const band = bandFor(score);

  const chemistry =
    aspect === "conjunction" ||
    aspect === "trine" ||
    aspect === "sextile" ||
    aspect === "opposition";
  const talkFriction = aspect === "square" || aspect === "quincunx" || aspect === "semisextile";
  const axisFriction = aspect === "opposition" || aspect === "square";
  const waterInvolving = SIGN_META[a].element === "Water" || SIGN_META[b].element === "Water";
  const friendlyBond =
    elRel === "same" || elRel === "complementary" ? 2 : elRel === "contrary" ? -2 : 0;

  return {
    score,
    band,
    band_note: BAND_NOTES[band]!,
    factors: {
      aspect_base: base,
      element_relation: elRel,
      element_points: elementPoints,
      ruler_points: rulerPoints,
    },
    categories: {
      love: clampScore(score + 4),
      sexual: clampScore(score + (chemistry ? 6 : 2)),
      friendship: clampScore(score + friendlyBond),
      communication: clampScore(score + (talkFriction ? -6 : 0)),
      trust: clampScore(score + (axisFriction ? -8 : -2)),
      emotional: clampScore(score + (waterInvolving ? 2 : 0)),
    },
  };
}

/** Facts block for the UI chips (pure display; canonical sign order keeps it symmetric). */
export function signCompatibilityFacts(
  a: ZodiacSign,
  b: ZodiacSign,
  lang: CompatibilityLanguage = "en",
): PairFacts {
  const [x, y] = wheelOrder(a, b);
  const aspect = aspectFor(x, y);
  const A = SIGN_META[x];
  const B = SIGN_META[y];
  const shared = x === y ? null : (SHARED_RULER[canonicalPairSlug(x, y)] ?? null);
  return {
    aspect,
    degrees: ASPECT_DEGREES[aspect],
    element_pair: `${A.element} × ${B.element}`,
    modality_pair: `${A.modality} × ${B.modality}`,
    polarity_pair: `${A.polarity} × ${B.polarity}`,
    rulers: `${A.ruler} / ${B.ruler}`,
    ruler_note: rulerNote(x, y, shared, lang),
    shared_ruler: shared ? { planet: shared.planet, disputed: shared.disputed } : null,
  };
}

// ---------------------------------------------------------------------------
// Pair content (editorial) — src/data/sign-compatibility/pairs.json
// ---------------------------------------------------------------------------

export interface PairContentRecord {
  pair: string;
  aspect: Aspect;
  overall: { verdict: string };
  categories: Record<CategoryKey, string>;
  tips: string[];
}

const PAIR_CONTENT = {
  en: new Map((pairsData as PairContentRecord[]).map((record) => [record.pair, record])),
  hi: new Map((hindiPairsData as PairContentRecord[]).map((record) => [record.pair, record])),
};

export const PAIR_CONTENT_COUNT = PAIR_CONTENT.en.size;

/** Editorial content for a canonical pair slug. Missing keys throw — callers must never render filler. */
export function pairContent(
  pairSlug: string,
  lang: CompatibilityLanguage = "en",
): PairContentRecord {
  const record = PAIR_CONTENT[lang].get(pairSlug);
  if (!record) throw new Error(`no compatibility content for pair "${pairSlug}" (${lang})`);
  return record;
}

// ---------------------------------------------------------------------------
// Full result shape (route payload, D12)
// ---------------------------------------------------------------------------

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  love: "Love Compatibility",
  sexual: "Sexual Compatibility",
  friendship: "Friendship Compatibility",
  communication: "Communication Compatibility",
  trust: "Trust Compatibility",
  emotional: "Emotional Compatibility",
};

const CATEGORY_LABELS_HI: Record<CategoryKey, string> = {
  love: "प्रेम",
  sexual: "यौन अनुकूलता",
  friendship: "मैत्री",
  communication: "संवाद",
  trust: "विश्वास",
  emotional: "भावनात्मक अनुकूलता",
};

export const COMPATIBILITY_DISCLAIMER =
  "This Sun-sign reading is for general guidance and entertainment. Use Kundli Matching to compare birth charts in the Vedic tradition. Relationship decisions depend on the people involved.";

export const COMPATIBILITY_METHOD_NOTE =
  "Vyotish uses Western tropical Sun signs. The sign distance starts the score at 45–88 points. Element combinations and traditional rulers adjust that base. The editorial scale runs from 35 to 95 points. Modality and polarity describe the pairing.";

export interface SignPairResult {
  pair: string;
  language: CompatibilityLanguage;
  requested: { sign1: ZodiacSign; sign2: ZodiacSign };
  facts: PairFacts;
  overall: { score: number; band: string; band_note: string; verdict: string };
  score_factors: PairScores["factors"];
  /** Legacy category scores are kept for API clients. The reading displays prose only. */
  categories: Array<{ key: string; label: string; score: number; explanation: string }>;
  tips: string[];
  disclaimer: string;
  method_note: string;
  /** Owner-approved English and Hindi editorial editions. */
  verified: boolean;
}

export class UnknownSignError extends Error {
  constructor(sign: unknown) {
    super(`unknown zodiac sign: ${String(sign)}`);
  }
}

/**
 * Full symmetric result for two signs (any order; canonicalised internally).
 * Throws UnknownSignError for invalid slugs and Error for missing content.
 */
export function signPairResult(
  sign1: string,
  sign2: string,
  lang: CompatibilityLanguage = "en",
): SignPairResult {
  if (!isZodiacSign(sign1)) throw new UnknownSignError(sign1);
  if (!isZodiacSign(sign2)) throw new UnknownSignError(sign2);
  const a = sign1 as ZodiacSign;
  const b = sign2 as ZodiacSign;
  const slug = canonicalPairSlug(a, b);
  const content = pairContent(slug, lang);
  const facts = signCompatibilityFacts(a, b, lang);
  const scores = signCompatibilityScores(a, b);

  const categories = (Object.keys(CATEGORY_LABELS) as Array<keyof typeof CATEGORY_LABELS>).map(
    (key) => ({
      key,
      label: (lang === "hi" ? CATEGORY_LABELS_HI : CATEGORY_LABELS)[key],
      score: scores.categories[key],
      explanation: content.categories[key],
    }),
  );

  return {
    pair: slug,
    language: lang,
    requested: { sign1: a, sign2: b },
    facts,
    overall: {
      score: scores.score,
      band: scores.band,
      band_note: lang === "hi" ? BAND_NOTES_HI[scores.band]! : scores.band_note,
      verdict: content.overall.verdict,
    },
    score_factors: scores.factors,
    categories,
    tips: content.tips,
    disclaimer:
      lang === "hi"
        ? "यह सूर्य-राशि की व्याख्या सामान्य मार्गदर्शन और मनोरंजन के लिए है। वैदिक परंपरा में जन्म-कुंडलियों की तुलना के लिए कुंडली मिलान का उपयोग करें। रिश्ते के फैसले दोनों लोगों पर निर्भर करते हैं।"
        : COMPATIBILITY_DISCLAIMER,
    method_note:
      lang === "hi"
        ? "Vyotish पाश्चात्य ट्रॉपिकल सूर्य राशियों का उपयोग करता है। राशि की दूरी से 45–88 के बीच आधार अंक मिलते हैं। तत्व और पारंपरिक राशि स्वामी इन अंकों को बदलते हैं। संपादकीय पैमाना 35–95 अंक है। राशि के गुण और ध्रुवीयता जोड़ी का वर्णन करते हैं।"
        : COMPATIBILITY_METHOD_NOTE,
    verified: true,
  };
}

/** All 78 canonical pair slugs, wheel order (for sitemaps/getStaticPaths). */
export function allCanonicalPairs(): string[] {
  const slugs: string[] = [];
  for (let i = 0; i < ZODIAC_SIGNS.length; i++) {
    for (let j = i; j < ZODIAC_SIGNS.length; j++) {
      slugs.push(`${ZODIAC_SIGNS[i]}-${ZODIAC_SIGNS[j]}`);
    }
  }
  return slugs;
}
