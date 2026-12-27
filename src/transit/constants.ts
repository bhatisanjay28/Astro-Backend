export const TRANSIT_PLANETS = [
  "sun",
  "moon",
  "mars",
  "mercury",
  "jupiter",
  "venus",
  "saturn",
  "rahu",
  "ketu",
] as const;
export type TransitPlanet = (typeof TRANSIT_PLANETS)[number];

export const TRANSIT_PLANET_HI: Record<TransitPlanet, string> = {
  sun: "सूर्य",
  moon: "चंद्र",
  mars: "मंगल",
  mercury: "बुध",
  jupiter: "गुरु",
  venus: "शुक्र",
  saturn: "शनि",
  rahu: "राहु",
  ketu: "केतु",
};

export const PUBLIC_SIGN_INGRESS_PLANETS = [
  "sun",
  "mars",
  "mercury",
  "jupiter",
  "venus",
  "saturn",
  "rahu",
  "ketu",
] as const;
export const NAKSHATRA_INGRESS_PLANETS = ["jupiter", "saturn", "rahu", "ketu"] as const;
export const STATION_PLANETS = ["mercury", "venus", "mars", "jupiter", "saturn"] as const;
export const PUBLIC_COMBUSTION_PLANETS = ["mars", "mercury", "jupiter", "venus", "saturn"] as const;

export const TRANSIT_SLUGS = {
  year: (year: number) => `/gochar/${year}/`,
  planet: (year: number, planet: TransitPlanet) => `/gochar/${year}/${planet}/`,
  moonSign: (year: number, sign: string) => `/gochar/${year}/moon-sign/${sign}/`,
  sadeSati: (year: number) => `/gochar/${year}/sade-sati/`,
  eclipses: (year: number) => `/gochar/${year}/eclipses/`,
  archive: () => `/gochar/archive/`,
  print: (year: number) => `/gochar/${year}/print/`,
} as const;

export const GENERATOR_VERSION = "gochar-generator-2.0.0";
export const ENGINE_VERSION = "shared-kundli-2";
export const COMPOSER_VERSION = "gochar-content-2.1";
