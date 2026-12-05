import { expect, test } from "bun:test";
import app from "../src/app";

async function request(tool: string, fields: Record<string, string>) {
  return app.request(`/api/v1/calculators/${tool}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
}

async function read(tool: string, fields: Record<string, string>) {
  const response = await request(tool, fields);
  const payload = (await response.json()) as { data: any; error?: unknown };
  expect(response.status, JSON.stringify(payload.error ?? {})).toBe(200);
  return payload.data;
}

// Cheiro, Book of Numbers, alphabet key grouped by value.
const LETTERS = ["AIJQY", "BKR", "CGLS", "DMT", "EHNX", "UVW", "OZ", "FP"];
const digitSum = (value: string) => [...value].reduce((sum, char) => sum + Number(char), 0);
const root = (n: number) => (n === 0 ? 0 : 1 + ((n - 1) % 9));
const chaldean = (word: string) =>
  [...word.toUpperCase()].reduce(
    (sum, char) => sum + LETTERS.findIndex((letters) => letters.includes(char)) + 1,
    0,
  );

const dates = [
  { date: "2000-01-01", now: "2000-01-01", age: [0, 0, 0], plate: "DL8CAF1234", number: "1234" },
  {
    date: "2000-02-29",
    now: "2025-02-28",
    age: [24, 11, 30],
    plate: "MH 12 AB 0045",
    number: "0045",
  },
  { date: "2000-02-29", now: "2025-03-01", age: [25, 0, 0], plate: "KA-01-X-0099", number: "0099" },
  { date: "2000-02-29", now: "2027-04-01", age: [27, 1, 0], plate: "TN01F6", number: "6" },
  {
    date: "2000-02-29",
    now: "2028-02-28",
    age: [27, 11, 27],
    plate: "GJ01AA0011",
    number: "0011",
    birthday: "2028-02-29",
  },
  { date: "1990-01-31", now: "2025-03-01", age: [35, 1, 1], plate: "UP9A9999", number: "9999" },
  { date: "1990-01-31", now: "2024-03-01", age: [34, 1, 1], plate: "RJ10CC1999", number: "1999" },
  { date: "1990-08-31", now: "2025-10-01", age: [35, 1, 1], plate: "AS01A12", number: "12" },
  { date: "2022-02-28", now: "2022-03-31", age: [0, 1, 3], plate: "dl8caf1234", number: "1234" },
  { date: "1927-12-31", now: "2100-01-01", age: [172, 0, 1], plate: "21BH9999AA", number: "9999" },
];

test.each(dates)("$date to $now, date tools and plate $plate", async (entry) => {
  const { date, now, age, plate, number } = entry;
  const digits = date.replaceAll("-", "");
  const total = digitSum(digits);
  const dayRoot = root(Number(date.slice(-2)));
  const elapsed = (Date.parse(now) - Date.parse(date)) / 86_400_000;

  const dateAge = await read("age", { date, now });
  expect([dateAge.years, dateAge.months, dateAge.days]).toEqual(age);
  expect(dateAge.total_days).toBe(elapsed);
  expect(dateAge.total_weeks).toBe(Math.floor(elapsed / 7));
  expect(dateAge.total_hours).toBe(elapsed * 24);
  if (entry.birthday) expect(dateAge.next_birthday.date).toBe(entry.birthday);

  const destiny = await read("destiny-number", { date });
  expect(destiny).toMatchObject({
    destiny: root(total),
    destiny_sum: total,
    mulank: dayRoot,
    master: [11, 22, 33].includes(total),
  });
  const vedic = await read("numerology", { date, name: "John Smith" });
  expect(vedic.mulank.value).toBe(dayRoot);
  expect(vedic.bhagyank.value).toBe(root(total));
  expect(vedic.name.sum).toBe(chaldean("John Smith"));

  const loShu = await read("lo-shu", { date });
  expect(
    loShu.grid.map((cell: { number: number; count: number }) => [cell.number, cell.count]),
  ).toEqual([4, 9, 2, 3, 5, 7, 8, 1, 6].map((n) => [n, digits.split(String(n)).length - 1]));
  const vehicle = await read("vehicle-plate", { date, plate });
  expect(vehicle.owner).toMatchObject({ mulank: dayRoot, bhagyank: root(total) });
  expect(vehicle.number_portion).toBe(number);
  if (number === null) expect(vehicle.verdict).toBe("Unparseable");
  else {
    expect(vehicle.school_a.value).toBe(digitSum(number));
    expect(vehicle.school_b.value).toBe(chaldean(plate) + digitSum(plate.replace(/\D/g, "")));
  }
});

// Love and Friendship scores independently derived from string-based folds
// of the keyword counts, with modular reduction for over-limit rows.
const games: Array<[string, string, number, number]> = [
  ["John Smith", "Jane Doe", 89, 65],
  ["Ann", "Nina", 0, 12],
  ["Ram", "Ram", 0, 82],
  ["A", "B", 0, 0],
  ["Amy", "May", 0, 0],
  ["O'Neil", "Anne-Marie", 81, 43],
  ["A".repeat(60), "B".repeat(60), 0, 0],
  ["Lovelace", "FRIEND", 46, 61],
  ["Romeo", "Juliet", 98, 18],
  ["LOVES".repeat(9), "FRIEND".repeat(9), 99, 99],
];

function flamesReference(a: string, b: string) {
  let letters = 0;
  for (const char of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    letters += Math.abs(a.toUpperCase().split(char).length - b.toUpperCase().split(char).length);
  }
  // Josephus recurrence independently selects the last index.
  let last = 0;
  for (let length = 2; length <= 6; length++) last = (last + letters) % length;
  return ["Friends", "Love", "Affection", "Marriage", "Enemy", "Sibling"][last];
}

test.each(games)("name and game arithmetic for %s / %s", async (a, b, love, friendship) => {
  const names = { a, b };
  const first = await read("name-numerology", { name: names.a });
  const second = await read("name-numerology", { name: names.b });
  const sumA = chaldean(names.a);
  const sumB = chaldean(names.b);
  expect([first.sum, second.sum]).toEqual([sumA, sumB]);
  expect(first.words.reduce((sum: number, word: { sum: number }) => sum + word.sum, 0)).toBe(sumA);
  const compatibility = await read("name-compatibility", names);
  expect(compatibility).toMatchObject({
    a_root: root(sumA),
    b_root: root(sumB),
    combined_root: root(root(sumA) + root(sumB)),
  });
  const flames = await read("flames", names);
  expect(flames.result).toBe(flamesReference(names.a, names.b)!);
  for (const [tool, keyword, expected] of [
    ["love", "LOVES", love],
    ["friendship", "FRIEND", friendship],
  ] as const) {
    const game = await read(tool, names);
    const counts = [...keyword].map(
      (letter) => (names.a + names.b).toUpperCase().split(letter).length - 1,
    );
    expect(game.counts.map((item: { count: number }) => item.count)).toEqual(counts);
    expect(game.steps.length).toBeLessThanOrEqual(51);
    expect(game.score).toBe(expected);
    expect(game.score).toBe(Number(String(game.steps.at(-1)).replaceAll(" ", "")));
    const swapped = await read(tool, { a: names.b, b: names.a });
    expect(swapped.steps).toEqual(game.steps);
  }
});

test.each(Array.from({ length: 10 }, (_, i) => i))(
  "fictional NANP number ending 010%i",
  async (i) => {
    const national = `202555010${i}`;
    const result = await read("mobile-numerology", { digits: `+1 (202) 555-010${i}` });
    expect(result.digits_clean).toBe(national);
    expect(result.sum).toBe(20 + i);
    expect(result.root).toBe(root(20 + i));
  },
);

test("Pythagorean Expression reduces each name part and preserves master numbers", async () => {
  const ordinary = await read("name-numerology", { name: "Tom Cruise", system: "pythagorean" });
  expect(ordinary).toMatchObject({
    expression: 6,
    master: false,
    words: [
      { sum: 12, root: 3 },
      { sum: 30, root: 3 },
    ],
  });
  const master = await read("name-numerology", { name: "Robert", system: "pythagorean" });
  expect(master).toMatchObject({ expression: 33, master: true });
  const finalMaster = await read("name-numerology", { name: "I B", system: "pythagorean" });
  expect(finalMaster).toMatchObject({ expression: 11, master: true });
  expect((await request("name-numerology", { name: "Robert", system: "other" })).status).toBe(400);
});

test("the last supported target year returns a complete next-birthday date", async () => {
  const age = await read("age", { date: "2000-06-15", now: "9999-12-31" });
  expect(age.next_birthday.date).toBe("+010000-06-15");
  expect(age.next_birthday.days_until).toBe(167);
});

test("Bharat-series readings distinguish the serial from the registration year", async () => {
  const result = await read("vehicle-plate", { date: "1990-01-31", plate: "24-bh-0045-a" });
  expect(result).toMatchObject({
    format: "bharat_series",
    registration_year_suffix: "24",
    state_code: null,
    rto_code: null,
    series_letters: "A",
    number_portion: "0045",
    school_a: { value: 9, root: 9 },
    school_b: { value: 23, root: 5 },
  });
  for (const plate of ["24BH0000AB", "24BH0045IO", "24BH045A", "24BH0045ABC", "AB12CDE"]) {
    const invalid = await read("vehicle-plate", { date: "1990-01-31", plate });
    expect(invalid).toMatchObject({ format: null, verdict: "Unparseable", school_a: null });
  }
});
