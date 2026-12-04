// Ordered tables for the documented North Indian Gun Milan profile.
export const KOOTA_ORDER = [
  "varna",
  "vashya",
  "tara",
  "yoni",
  "graha_maitri",
  "gana",
  "bhakoot",
  "nadi",
] as const;
export type KootaName = (typeof KOOTA_ORDER)[number];

// Muhurta Chintamani 6.22: sign elements from Aries repeat fire, earth, air and water.
// https://vedicpupil.in/library/books/muhurta-chintamani/chapter-6
export const VARNA_BY_ELEMENT = ["Kshatriya", "Vaishya", "Shudra", "Brahmin"] as const;
export const VARNA_RANK = { Brahmin: 4, Kshatriya: 3, Vaishya: 2, Shudra: 1 };

// Rows are bride and columns are groom, in the order below.
// https://saravali.github.io/astrology/koota_vashya.html
export const VASHYA_GROUPS = ["chatushpada", "manava", "jalachara", "vanachara", "keeta"] as const;
export type VashyaGroup = (typeof VASHYA_GROUPS)[number];
export const VASHYA_POINTS = [
  [2, 0, 0, 0.5, 0],
  [1, 2, 1, 0.5, 1],
  [0.5, 1, 2, 1, 1],
  [0, 0, 0, 2, 0],
  [1, 1, 1, 0, 2],
] as const;

// Aries to Pisces. Sagittarius and Capricorn change group at 15°.
// https://github.com/naturalstupid/PyJHora/blob/main/src/jhora/horoscope/match/compatibility.py
export const VASHYA_BY_SIGN: ReadonlyArray<readonly [VashyaGroup, VashyaGroup?]> = [
  ["chatushpada"],
  ["chatushpada"],
  ["manava"],
  ["jalachara"],
  ["vanachara"],
  ["manava"],
  ["manava"],
  ["keeta"],
  ["manava", "chatushpada"],
  ["chatushpada", "jalachara"],
  ["manava"],
  ["jalachara"],
];

// Muhurta Chintamani 6.24 and https://saravali.github.io/astrology/koota_dina.html
export const TARA_NAMES = [
  "Janma",
  "Sampat",
  "Vipat",
  "Kshema",
  "Pratyari",
  "Sadhaka",
  "Vadha",
  "Mitra",
  "Ati-mitra",
] as const;
export const TARA_GOOD = new Set([1, 2, 4, 6, 8, 9]);

// Muhurta Chintamani 6.25–26, Ashwini to Revati.
export type YoniAnimal =
  | "Ashwa"
  | "Gaja"
  | "Mesha"
  | "Sarpa"
  | "Shwan"
  | "Marjara"
  | "Mushaka"
  | "Gau"
  | "Mahisha"
  | "Vyaghra"
  | "Mriga"
  | "Vanara"
  | "Nakula"
  | "Simha";

export const YONI_ANIMALS: readonly YoniAnimal[] = [
  "Ashwa", // 0 Ashwini
  "Gaja", // 1 Bharani
  "Mesha", // 2 Krittika
  "Sarpa", // 3 Rohini
  "Sarpa", // 4 Mrigashira
  "Shwan", // 5 Ardra
  "Marjara", // 6 Punarvasu
  "Mesha", // 7 Pushya
  "Marjara", // 8 Ashlesha
  "Mushaka", // 9 Magha
  "Mushaka", // 10 Purva Phalguni
  "Gau", // 11 Uttara Phalguni
  "Mahisha", // 12 Hasta
  "Vyaghra", // 13 Chitra
  "Mahisha", // 14 Swati
  "Vyaghra", // 15 Vishakha
  "Mriga", // 16 Anuradha
  "Mriga", // 17 Jyeshtha
  "Shwan", // 18 Mula
  "Vanara", // 19 Purva Ashadha
  "Nakula", // 20 Uttara Ashadha (the unpaired yoni)
  "Vanara", // 21 Shravana
  "Simha", // 22 Dhanishta
  "Ashwa", // 23 Shatabhisha
  "Simha", // 24 Purva Bhadrapada
  "Gau", // 25 Uttara Bhadrapada
  "Gaja", // 26 Revati
];

// Symmetric North matrix. Bride rows and groom columns in YONI_ORDER.
// https://github.com/naturalstupid/PyJHora/blob/main/src/jhora/horoscope/match/compatibility.py
export const YONI_ORDER = [
  "Ashwa",
  "Gaja",
  "Mesha",
  "Sarpa",
  "Shwan",
  "Marjara",
  "Mushaka",
  "Gau",
  "Mahisha",
  "Vyaghra",
  "Mriga",
  "Vanara",
  "Nakula",
  "Simha",
] as const;
export const YONI_POINTS = [
  [4, 2, 2, 3, 2, 2, 2, 1, 0, 1, 1, 3, 2, 1],
  [2, 4, 3, 3, 2, 2, 2, 2, 3, 1, 2, 3, 2, 0],
  [2, 3, 4, 2, 1, 2, 1, 3, 3, 1, 2, 0, 3, 1],
  [3, 3, 2, 4, 2, 1, 1, 1, 1, 2, 2, 2, 0, 2],
  [2, 2, 1, 2, 4, 2, 1, 2, 2, 1, 0, 2, 1, 1],
  [2, 2, 2, 1, 2, 4, 0, 2, 2, 1, 3, 3, 2, 1],
  [2, 2, 1, 1, 1, 0, 4, 2, 2, 2, 2, 2, 1, 2],
  [1, 2, 3, 1, 2, 2, 2, 4, 3, 0, 3, 2, 2, 1],
  [0, 3, 3, 1, 2, 2, 2, 3, 4, 1, 2, 2, 2, 1],
  [1, 1, 1, 2, 1, 1, 2, 0, 1, 4, 1, 1, 2, 1],
  [1, 2, 2, 2, 0, 3, 2, 3, 2, 1, 4, 2, 2, 1],
  [3, 3, 0, 2, 2, 3, 2, 2, 2, 1, 2, 4, 3, 2],
  [2, 2, 3, 0, 1, 2, 1, 2, 2, 2, 2, 3, 4, 2],
  [1, 0, 1, 2, 1, 1, 2, 1, 1, 1, 1, 2, 2, 4],
] as const;

// Muhurta Chintamani 6.27–29 and 6.37. All unlisted pairs are neutral.
export const RASHI_LORDS = [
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
] as const;

export type Lord = (typeof RASHI_LORDS)[number];

export const FRIENDS: Record<Lord, Lord[]> = {
  Sun: ["Moon", "Mars", "Jupiter"],
  Moon: ["Sun", "Mercury"],
  Mars: ["Sun", "Moon", "Jupiter"],
  Mercury: ["Sun", "Venus"],
  Jupiter: ["Sun", "Moon", "Mars"],
  Venus: ["Mercury", "Saturn"],
  Saturn: ["Mercury", "Venus"],
};
export const ENEMIES: Record<Lord, Lord[]> = {
  Sun: ["Venus", "Saturn"],
  Moon: [],
  Mars: ["Mercury"],
  Mercury: ["Moon"],
  Jupiter: ["Mercury", "Venus"],
  Venus: ["Sun", "Moon"],
  Saturn: ["Sun", "Moon", "Mars"],
};

// https://saravali.github.io/astrology/koota_graha.html
export const MAITRI_POINTS = {
  friend: { friend: 5, neutral: 4, enemy: 2 },
  neutral: { friend: 4, neutral: 3, enemy: 1 },
  enemy: { friend: 2, neutral: 1, enemy: 0 },
} as const;

// https://saravali.github.io/astrology/koota_gana.html
export const GANAS = ["Deva", "Manushya", "Rakshasa"] as const;
export type Gana = (typeof GANAS)[number];
export const GANA_POINTS = [
  [6, 6, 0],
  [5, 6, 0],
  [1, 0, 6],
] as const;
export const GANA_BY_NAKSHATRA: readonly Gana[] = [
  "Deva", // 0 Ashwini
  "Manushya", // 1 Bharani
  "Rakshasa", // 2 Krittika
  "Manushya", // 3 Rohini
  "Deva", // 4 Mrigashira
  "Manushya", // 5 Ardra
  "Deva", // 6 Punarvasu
  "Deva", // 7 Pushya
  "Rakshasa", // 8 Ashlesha
  "Rakshasa", // 9 Magha
  "Manushya", // 10 Purva Phalguni
  "Manushya", // 11 Uttara Phalguni
  "Deva", // 12 Hasta
  "Rakshasa", // 13 Chitra
  "Deva", // 14 Swati
  "Rakshasa", // 15 Vishakha
  "Deva", // 16 Anuradha
  "Rakshasa", // 17 Jyeshtha
  "Rakshasa", // 18 Mula
  "Manushya", // 19 Purva Ashadha
  "Manushya", // 20 Uttara Ashadha
  "Deva", // 21 Shravana
  "Rakshasa", // 22 Dhanishta
  "Rakshasa", // 23 Shatabhisha
  "Manushya", // 24 Purva Bhadrapada
  "Manushya", // 25 Uttara Bhadrapada
  "Deva", // 26 Revati
];

// Muhurta Chintamani 6.31 and https://saravali.github.io/astrology/koota_rasi.html
export const BHAKOOT_DOSHA = new Set(["2/12", "5/9", "6/8"]);

// Muhurta Chintamani 6.34 and https://saravali.github.io/astrology/koota_nadi.html
export type Nadi = "Adi" | "Madhya" | "Antya";
export const NADI_BY_NAKSHATRA: readonly Nadi[] = [
  "Adi", // 0 Ashwini
  "Madhya", // 1 Bharani
  "Antya", // 2 Krittika
  "Antya", // 3 Rohini
  "Madhya", // 4 Mrigashira
  "Adi", // 5 Ardra
  "Adi", // 6 Punarvasu
  "Madhya", // 7 Pushya
  "Antya", // 8 Ashlesha
  "Antya", // 9 Magha
  "Madhya", // 10 Purva Phalguni
  "Adi", // 11 Uttara Phalguni
  "Adi", // 12 Hasta
  "Madhya", // 13 Chitra
  "Antya", // 14 Swati
  "Antya", // 15 Vishakha
  "Madhya", // 16 Anuradha
  "Adi", // 17 Jyeshtha
  "Adi", // 18 Mula
  "Madhya", // 19 Purva Ashadha
  "Antya", // 20 Uttara Ashadha
  "Antya", // 21 Shravana
  "Madhya", // 22 Dhanishta
  "Adi", // 23 Shatabhisha
  "Adi", // 24 Purva Bhadrapada
  "Madhya", // 25 Uttara Bhadrapada
  "Antya", // 26 Revati
];

// Drik Panchang's Mangal Dosha calculator (Lagna, Moon and Venus).
export const MANGLIK_HOUSES = new Set([1, 2, 4, 7, 8, 12]);

// B. V. Raman, Muhurta, Marriage, printed page 41. Mars sign per reference house.
// https://www.panchanga.lv/wp-content/uploads/2020/06/Muhurta_Raman.pdf#page=45
export const MANGLIK_HOUSE_SIGN_RELIEF: Readonly<Partial<Record<number, readonly number[]>>> = {
  2: [2, 5], // Gemini or Virgo
  4: [0, 7], // Aries or Scorpio
  7: [3, 9], // Cancer or Capricorn
  8: [8, 11], // Sagittarius or Pisces
  12: [1, 6], // Taurus or Libra
};
