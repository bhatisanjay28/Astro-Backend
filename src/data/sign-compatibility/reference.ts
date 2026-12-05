// Western tropical sign reference tables and Vyotish editorial weights.
// Classical references: https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Ptolemy/Tetrabiblos/1B%2A.html
// Modern aspect labels: https://cafeastrology.com/ariessunsigncompatibility.html
// Graha Maitri and Bhakoot use the sidereal Moon in engine/matching-data.ts.

// ---------------------------------------------------------------------------
// Traditional rulership, modes and polarity: Tetrabiblos I.11–12, I.17.
// Element groups: https://cafeastrology.com/articles/love-in-the-zodiac.html
// Modern rulers and approximate tropical dates are display metadata.
// ---------------------------------------------------------------------------

export const ZODIAC_SIGNS = [
  "aries",
  "taurus",
  "gemini",
  "cancer",
  "leo",
  "virgo",
  "libra",
  "scorpio",
  "sagittarius",
  "capricorn",
  "aquarius",
  "pisces",
] as const;
export type ZodiacSign = (typeof ZODIAC_SIGNS)[number];

export type Element = "Fire" | "Earth" | "Air" | "Water";
export type Modality = "Cardinal" | "Fixed" | "Mutable";
export type Polarity = "Yang" | "Yin";

export interface SignMeta {
  name: string;
  sanskrit: string;
  element: Element;
  modality: Modality;
  polarity: Polarity;
  /** Classical ruler (the only ruler that enters the scoring — D-ZC8 spec). */
  ruler: string;
  /** Modern co-ruler — displayed for transparency, never scored (pair-matrix §2 design choices). */
  coRuler: string | null;
  approxDates: string;
}

export const SIGN_META: Record<ZodiacSign, SignMeta> = {
  aries: {
    name: "Aries",
    sanskrit: "Mesha",
    element: "Fire",
    modality: "Cardinal",
    polarity: "Yang",
    ruler: "Mars",
    coRuler: null,
    approxDates: "Mar 21 – Apr 19",
  },
  taurus: {
    name: "Taurus",
    sanskrit: "Vrishabha",
    element: "Earth",
    modality: "Fixed",
    polarity: "Yin",
    ruler: "Venus",
    coRuler: null,
    approxDates: "Apr 20 – May 20",
  },
  gemini: {
    name: "Gemini",
    sanskrit: "Mithuna",
    element: "Air",
    modality: "Mutable",
    polarity: "Yang",
    ruler: "Mercury",
    coRuler: null,
    approxDates: "May 21 – Jun 20",
  },
  cancer: {
    name: "Cancer",
    sanskrit: "Karka",
    element: "Water",
    modality: "Cardinal",
    polarity: "Yin",
    ruler: "Moon",
    coRuler: null,
    approxDates: "Jun 21 – Jul 22",
  },
  leo: {
    name: "Leo",
    sanskrit: "Simha",
    element: "Fire",
    modality: "Fixed",
    polarity: "Yang",
    ruler: "Sun",
    coRuler: null,
    approxDates: "Jul 23 – Aug 22",
  },
  virgo: {
    name: "Virgo",
    sanskrit: "Kanya",
    element: "Earth",
    modality: "Mutable",
    polarity: "Yin",
    ruler: "Mercury",
    coRuler: null,
    approxDates: "Aug 23 – Sep 22",
  },
  libra: {
    name: "Libra",
    sanskrit: "Tula",
    element: "Air",
    modality: "Cardinal",
    polarity: "Yang",
    ruler: "Venus",
    coRuler: null,
    approxDates: "Sep 23 – Oct 22",
  },
  scorpio: {
    name: "Scorpio",
    sanskrit: "Vrishchika",
    element: "Water",
    modality: "Fixed",
    polarity: "Yin",
    ruler: "Mars",
    coRuler: "Pluto",
    approxDates: "Oct 23 – Nov 21",
  },
  sagittarius: {
    name: "Sagittarius",
    sanskrit: "Dhanu",
    element: "Fire",
    modality: "Mutable",
    polarity: "Yang",
    ruler: "Jupiter",
    coRuler: null,
    approxDates: "Nov 22 – Dec 21",
  },
  capricorn: {
    name: "Capricorn",
    sanskrit: "Makara",
    element: "Earth",
    modality: "Cardinal",
    polarity: "Yin",
    ruler: "Saturn",
    coRuler: null,
    approxDates: "Dec 22 – Jan 19",
  },
  aquarius: {
    name: "Aquarius",
    sanskrit: "Kumbha",
    element: "Air",
    modality: "Fixed",
    polarity: "Yang",
    ruler: "Saturn",
    coRuler: "Uranus",
    approxDates: "Jan 20 – Feb 18",
  },
  pisces: {
    name: "Pisces",
    sanskrit: "Meena",
    element: "Water",
    modality: "Mutable",
    polarity: "Yin",
    ruler: "Jupiter",
    coRuler: "Neptune",
    approxDates: "Feb 19 – Mar 20",
  },
};

// ---------------------------------------------------------------------------
// Sign distances: Tetrabiblos I.13, I.16; modern minor-aspect names follow
// Cafe Astrology's Sun Sign Compatibility guide. Points are Vyotish editorial.
// ---------------------------------------------------------------------------

export const ASPECTS = [
  "conjunction",
  "semisextile",
  "sextile",
  "square",
  "trine",
  "quincunx",
  "opposition",
] as const;
export type Aspect = (typeof ASPECTS)[number];

export const ASPECT_DEGREES: Record<Aspect, number> = {
  conjunction: 0,
  semisextile: 30,
  sextile: 60,
  square: 90,
  trine: 120,
  quincunx: 150,
  opposition: 180,
};
export const ASPECT_BASE: Record<Aspect, number> = {
  trine: 88,
  conjunction: 80,
  sextile: 78,
  opposition: 62,
  semisextile: 54,
  quincunx: 48,
  square: 45,
};

// ---------------------------------------------------------------------------
// Domicile and exaltation: Tetrabiblos I.17, I.19 (Robbins translation).
// Detriment is opposite domicile, fall opposite exaltation.
// The cross-sign weighting and bounded totals are Vyotish editorial rules.
// ---------------------------------------------------------------------------

export const EXALTED_IN: Record<string, ZodiacSign> = {
  Sun: "aries",
  Moon: "taurus",
  Mercury: "virgo",
  Venus: "pisces",
  Mars: "capricorn",
  Jupiter: "cancer",
  Saturn: "libra",
};
export const DETRIMENT_IN: Record<string, ZodiacSign[]> = {
  Sun: ["aquarius"],
  Moon: ["capricorn"],
  Mercury: ["sagittarius", "pisces"],
  Venus: ["scorpio", "aries"],
  Mars: ["libra", "taurus"],
  Jupiter: ["gemini", "virgo"],
  Saturn: ["cancer", "leo"],
};
export const FALL_IN: Record<string, ZodiacSign[]> = {
  Sun: ["libra"],
  Moon: ["scorpio"],
  Mercury: ["pisces"],
  Venus: ["virgo"],
  Mars: ["cancer"],
  Jupiter: ["capricorn"],
  Saturn: ["aries"],
};

// Shared-ruler pairs (pair-matrix §2 step 4). The +2 rows are a ruler's two
// domiciles; the +1 rows are traditional-only (modern co-rulers differ) and
// stay flagged DISPUTED per research §6.9.
export const SHARED_RULER: Record<string, { planet: string; bonus: number; disputed: boolean }> = {
  "gemini-virgo": { planet: "Mercury", bonus: 2, disputed: false },
  "taurus-libra": { planet: "Venus", bonus: 2, disputed: false },
  "aries-scorpio": { planet: "Mars", bonus: 1, disputed: true },
  "sagittarius-pisces": { planet: "Jupiter", bonus: 1, disputed: true },
  "capricorn-aquarius": { planet: "Saturn", bonus: 1, disputed: true },
};

export type ElementRelation = "same" | "complementary" | "cross" | "contrary";

export const ELEMENT_MODIFIER: Record<ElementRelation, number> = {
  same: 0,
  complementary: 3,
  cross: 0,
  contrary: -3,
};

export const SCORE_FLOOR = 35;
export const SCORE_CEILING = 95;
