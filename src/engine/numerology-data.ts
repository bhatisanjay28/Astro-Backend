// Cheiro, Book of Numbers, chapter on the numerical value of letters.
// https://archive.org/details/cheirosbookofnum00chei
export const CHALDEAN: Record<string, number> = {
  A: 1,
  B: 2,
  C: 3,
  D: 4,
  E: 5,
  F: 8,
  G: 3,
  H: 5,
  I: 1,
  J: 1,
  K: 2,
  L: 3,
  M: 4,
  N: 5,
  O: 7,
  P: 8,
  Q: 1,
  R: 2,
  S: 3,
  T: 4,
  U: 6,
  V: 6,
  W: 6,
  X: 5,
  Y: 1,
  Z: 7,
};

// Hans Decoz's Expression Number letter chart, A–I repeat through Z.
// https://www.worldnumerology.com/numerology-expression/
export const PYTHAGOREAN = Object.fromEntries(
  Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ", (letter, index) => [letter, (index % 9) + 1]),
);
export const MASTER_NUMBERS = new Set([11, 22, 33]);

// Indian associations adopted in Epic 14, research/vedic-numerology.md §3.
export const NUMBER_LORDS = [
  "Sun",
  "Moon",
  "Jupiter",
  "Rahu",
  "Mercury",
  "Venus",
  "Ketu",
  "Saturn",
  "Mars",
] as const;

// Historical Lo Shu square. Birth-date placement is a numerology convention.
// https://www.math.ru.nl/lo_shu_tot_sudoku/chapters/Holmes.pdf
export const LO_SHU_POSITIONS = [4, 9, 2, 3, 5, 7, 8, 1, 6];

// Vyotish relationship table adopted in Epic 14, research/vedic-numerology.md §3.5.
export const NUMBER_MATRIX: Record<
  number,
  { friends: number[]; neutral: number[]; enemies: number[] }
> = {
  1: { friends: [2, 3, 5, 9], neutral: [4, 7], enemies: [6, 8] },
  2: { friends: [1, 3, 5], neutral: [6, 7, 9], enemies: [4, 8] },
  3: { friends: [1, 2, 9], neutral: [4, 7, 8], enemies: [5, 6] },
  4: { friends: [5, 6, 8], neutral: [3], enemies: [1, 2, 9] },
  5: { friends: [1, 2, 3, 4, 6], neutral: [7, 8, 9], enemies: [] },
  6: { friends: [4, 5, 8], neutral: [2, 9], enemies: [1, 3] },
  7: { friends: [4, 5, 6], neutral: [2, 3, 8, 9], enemies: [] },
  8: { friends: [4, 5, 6], neutral: [3], enemies: [1, 2, 9] },
  9: { friends: [1, 3, 5], neutral: [4, 6, 7], enemies: [8] },
};
