import { expect, test } from "bun:test";
import app from "../src/app";

test("calculator POST matches legacy GET without sending birth details in the URL", async () => {
  const data = {
    date: "1990-05-15",
    time: "10:00",
    lat: "28.6139",
    lng: "77.209",
    tz: "Asia/Kolkata",
    lang: "hi",
  };
  const path = "/api/v1/calculators/lagna";
  const legacy = await app.request(path + "?" + new URLSearchParams(data));
  const privateRequest = await app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...data, lat: Number(data.lat), lng: Number(data.lng) }),
  });
  expect(legacy.status).toBe(200);
  expect(privateRequest.status).toBe(200);
  expect(legacy.headers.get("Cache-Control")).toBe("no-store");
  expect(privateRequest.headers.get("Cache-Control")).toBe("no-store");
  expect(await privateRequest.json()).toEqual(await legacy.json());
});

test("quick tools accept POST and reject invalid JSON bodies", async () => {
  const path = "/api/v1/calculators/flames";
  const post = (body: string) =>
    app.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
  const result = await post(JSON.stringify({ a: "Sita", b: "Ravi" }));
  const legacy = await app.request(path + "?a=Sita&b=Ravi");
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual(await legacy.json());
  for (const invalid of ["null", "[]", "{", '{"a":{},"b":"Ravi"}']) {
    const response = await post(invalid);
    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  }
});

const birth = { date: "1990-06-15", time: "00:00", lat: "0", lng: "0", tz: "UTC" };
const birthTools = [
  "rashi",
  "nakshatra",
  "lagna",
  "vimshottari-dasha",
  "sade-sati",
  "mangal-dosha",
  "kaal-sarp",
  "karakas",
  "ishta-devata",
];

const validationCases: Array<[string, Record<string, string>, Record<string, string>]> = [
  ...birthTools.map((tool): [string, Record<string, string>, Record<string, string>] => [
    tool,
    birth,
    { date: "2025-02-30", time: "24:00", lat: "91", lng: "-181", tz: "Wrong/Timezone" },
  ]),
  ["transits", { lat: "0", lng: "0", tz: "UTC" }, { lat: "NaN", lng: "181", tz: "Wrong/Zone" }],
  ["moon-phase", { date: birth.date }, { date: "2025-02-30", time: "24:00" }],
  ["sun-sign", { date: birth.date }, { date: "2025-02-30", time: "12:00" }],
  ["destiny-number", { date: birth.date }, { date: "9999-01-01" }],
  ["numerology", { date: birth.date }, { date: "9999-01-01", name: "01" }],
  ["lo-shu", { date: birth.date }, { date: "9999-01-01" }],
  [
    "vehicle-plate",
    { date: birth.date, plate: "DL8CAF1234" },
    { date: "9999-01-01", plate: "DL8@1234" },
  ],
  ["name-numerology", { name: "A" }, { name: "12", date: "9999-01-01" }],
  ["mobile-numerology", { digits: "+12025550100" }, { digits: "155" }],
  ["age", { date: birth.date }, { date: "9999-01-01", now: "1990-06-14" }],
  ...["name-compatibility", "love", "friendship", "flames"].map(
    (tool): [string, Record<string, string>, Record<string, string>] => [
      tool,
      { a: "Ann", b: "Lee" },
      { a: "   ", b: "123" },
    ],
  ),
];

test.each([
  ...validationCases.map(([tool, input]) => [tool, input] as const),
  ["vehicle-number", { date: birth.date }] as const,
])("%s keeps editorial references out of English and Hindi results", async (tool, input) => {
  const path = `/api/v1/calculators/${tool}`;
  const internalCopy =
    /\bP11\b|research\s*§|अनुसंधान\s*§|शोध\s*§|Jyotishi review|specialist review is pending|ज्योतिषी की समीक्षा|ज्योतिषी-समीक्षित/i;
  for (const lang of ["en", "hi"]) {
    const fields = { ...input, lang };
    const legacy = await app.request(`${path}?${new URLSearchParams(fields)}`);
    const browser = await app.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    });
    expect(legacy.status, `${tool} ${lang} GET`).toBe(200);
    expect(browser.status, `${tool} ${lang} POST`).toBe(200);
    expect(await legacy.text(), `${tool} ${lang} GET`).not.toMatch(internalCopy);
    expect(await browser.text(), `${tool} ${lang} POST`).not.toMatch(internalCopy);
  }
});

test.each(validationCases)(
  "%s rejects incomplete or invalid JSON fields",
  async (tool, required, invalid) => {
    async function status(fields: Record<string, string>) {
      const response = await app.request(`/api/v1/calculators/${tool}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      return response.status;
    }
    expect(await status(required)).toBe(200);
    for (const [key, value] of Object.entries(invalid)) {
      expect(await status({ ...required, [key]: value })).toBe(400);
    }
    for (const key of Object.keys(required)) {
      const { [key]: omitted, ...remaining } = required;
      expect(omitted).toBeTruthy();
      expect(await status(remaining)).toBe(400);
    }
  },
);
