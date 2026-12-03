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
