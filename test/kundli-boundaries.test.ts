import { expect, test } from "bun:test";
import { DASHA_ORDER, DASHA_YEARS, vimshottari } from "../src/engine/dasha";
import { nakshatraOf, navamshaSignIndex, signOf } from "../src/engine/kundli";

const birth = new Date("2000-01-01T12:00:00Z");

function adjacentPositiveFloat(value: number, direction: -1n | 1n): number {
  const floats = new Float64Array([value]);
  const bits = new BigUint64Array(floats.buffer);
  bits[0] = bits[0]! + direction;
  return floats[0]!;
}

function expectPada(longitude: number, section: number): void {
  const nakshatraIndex = Math.floor(section / 4);
  const pada = (section % 4) + 1;
  const placement = nakshatraOf(longitude);
  const dasha = vimshottari(longitude, birth);

  expect(placement).toMatchObject({ nakshatraIndex, pada });
  expect(signOf(longitude).signIndex).toBe(Math.floor(section / 9));
  expect(navamshaSignIndex(longitude)).toBe(section % 12);
  expect(dasha.moon_nakshatra).toBe(placement.nakshatra);
  expect(dasha.moon_nakshatra_lord).toBe(DASHA_ORDER[nakshatraIndex % 9]!);
}

test("all 108 exact pada boundaries agree across D1, D9, nakshatra and Vimshottari", () => {
  for (let section = 0; section < 108; section++) {
    const boundary = (section * 10) / 3;
    expectPada(boundary, section);
    expectPada(adjacentPositiveFloat(boundary, 1n), section);
    if (section > 0) {
      expectPada(adjacentPositiveFloat(boundary, -1n), section - 1);
    }
    if (section % 4 === 0) {
      const expectedLord = DASHA_ORDER[(section / 4) % 9]!;
      expect(vimshottari(boundary, birth).balance_at_birth_years).toBe(DASHA_YEARS[expectedLord]);
    }
  }
});

test("a lunar longitude just before the zodiac wrap stays in Revati", () => {
  expectPada(adjacentPositiveFloat(360, -1n), 107);
  expectPada(-Number.EPSILON, 107);
  expectPada(360, 0);
  expectPada(-360, 0);
});
