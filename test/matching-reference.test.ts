import { expect, test } from "bun:test";
import { nakshatraOf, planetaryPositions, signOf } from "../src/engine/kundli";
import { matchCharts } from "../src/engine/matching";
import fixtures from "./fixtures/matching-reference.json";

const birth = (utc: string) => ({
  datetime: new Date(utc),
  latitude: 28.6139,
  longitude: 77.209,
});

for (const sample of fixtures) {
  test(`dated Gun Milan reference: ${sample.id}`, () => {
    const boy = birth(sample.boy);
    const girl = birth(sample.girl);
    const { ashtakoota: score, boyManglik, girlManglik } = matchCharts(boy, girl);
    for (const [input, person, snapshot] of [
      [boy, score.boy, sample.boyMoon],
      [girl, score.girl, sample.girlMoon],
    ] as const) {
      const moon = planetaryPositions(input).find((position) => position.planet === "Moon")!;
      expect([person.moon_sign_index, person.moon_nakshatra_index, person.moon_pada]).toEqual(
        snapshot.slice(0, 3),
      );
      expect(person.moon_lon).toBeCloseTo(snapshot[3]!, 7);
      expect(person.moon_lon).toBe(moon.lon);
      expect(person.moon_sign_index).toBe(moon.signIndex);
      expect(person.moon_nakshatra_index).toBe(moon.nakshatraIndex);
      expect(person.moon_pada).toBe(moon.pada);
    }
    expect<unknown>([score.boy.vashya, score.girl.vashya]).toEqual(sample.vashya);
    expect(score.kootas.map((koota) => koota.points)).toEqual(sample.points);
    expect(score.total).toBe(sample.points.reduce((sum, points) => sum + points, 0));
    expect<unknown>(
      score.kootas.slice(5).map((koota) => [koota.dosha_status, koota.cancellation_code ?? null]),
    ).toEqual(sample.doshas);
    expect<unknown>(
      [boyManglik, girlManglik].map((chart) => [
        chart.is_manglik,
        chart.cancellation_code,
        chart.mars_houses,
        chart.house_sign_relief,
      ]),
    ).toEqual(sample.manglik);
    const swapped = matchCharts(girl, boy);
    for (const index of [2, 3, 4, 6, 7]) {
      expect(swapped.ashtakoota.kootas[index]?.points).toBe(score.kootas[index]?.points);
    }
  });
}

test("the shared Kundli classifiers assign exact cusps to the incoming sign and nakshatra", () => {
  expect(signOf(210 - 1e-9).signIndex).toBe(6);
  expect(signOf(210).signIndex).toBe(7);
  expect(signOf(360).signIndex).toBe(0);
  expect(nakshatraOf(200 - 1e-9)).toMatchObject({ nakshatraIndex: 14, pada: 4 });
  expect(nakshatraOf(200)).toMatchObject({ nakshatraIndex: 15, pada: 1 });
  expect(nakshatraOf(360)).toMatchObject({ nakshatraIndex: 0, pada: 1 });
});
