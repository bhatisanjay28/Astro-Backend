import { createMiddleware } from "hono/factory";
import { isCivilDate } from "../engine/civil-date";
import { ENGINE_VERSION } from "../engine/panchang";
import type { AppEnv } from "../env";
import { parsePanchangLocation } from "./panchang-location";

interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

const worker = globalThis as typeof globalThis & { caches?: { default?: EdgeCache } };

/** Quantize coordinates to 0.1° (~11 km) so nearby lat/lng calls share edge cache entries (AUD-015). */
function quantizeCoord(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return (Object.is(rounded, -0) ? 0 : rounded).toFixed(1);
}

export const panchangEdgeCache = createMiddleware<AppEnv>(async (c, next) => {
  if (c.req.method !== "GET") return next();
  if (
    c.req.header("Authorization") !== undefined ||
    c.req.header("Cookie") !== undefined ||
    c.req.header("Cf-Access-Jwt-Assertion") !== undefined
  ) {
    await next();
    c.header("Cache-Control", "private, no-store");
    return;
  }
  const url = new URL(c.req.url);
  const city = url.searchParams.get("city");
  const monthly = c.req.path === "/api/v1/panchang/month";
  const period = monthly ? "month" : "date";
  const date = url.searchParams.get(period);
  const lang = url.searchParams.get("lang");

  if (
    !date ||
    !isCivilDate(monthly ? date + "-01" : date) ||
    (lang !== null && lang !== "en" && lang !== "hi")
  ) {
    return next();
  }

  const keys = [...url.searchParams.keys()];
  if (city !== null) {
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(city) ||
      keys.some(
        (key) =>
          !["city", period, "lang"].includes(key) || url.searchParams.getAll(key).length !== 1,
      )
    ) {
      return next();
    }
    url.search = "";
    url.searchParams.set("city", city);
  } else {
    const location = parsePanchangLocation(
      url.searchParams.get("lat") ?? undefined,
      url.searchParams.get("lng") ?? undefined,
      url.searchParams.get("tz") ?? undefined,
    );
    if (
      !location ||
      keys.some(
        (key) =>
          !["lat", "lng", "tz", period, "lang"].includes(key) ||
          url.searchParams.getAll(key).length !== 1,
      )
    ) {
      return next();
    }
    url.search = "";
    url.searchParams.set("lat", quantizeCoord(location.latitude));
    url.searchParams.set("lng", quantizeCoord(location.longitude));
    url.searchParams.set("tz", location.timezone);
  }

  url.searchParams.set(period, date);
  url.searchParams.set("lang", lang ?? "en");
  url.searchParams.set("_vyotish_cache", `panchang-v1-${ENGINE_VERSION}`);
  const key = new Request(url.href);
  let cache: EdgeCache | undefined;
  try {
    cache = worker.caches?.default;
    const hit = await cache?.match(key);
    if (hit?.body) {
      c.header("Server-Timing", 'vyotish-panchang;desc="HIT"');
      const ttl = Number(hit.headers.get("Cache-Control")?.match(/max-age=(\d+)/)?.[1]);
      const age = Number(hit.headers.get("Age") ?? 0);
      c.header("Cache-Control", "public, max-age=" + Math.max(0, ttl - age));
      return c.body(hit.body, 200, { "Content-Type": "application/json; charset=UTF-8" });
    }
  } catch {
    // Cache availability must not affect calculations.
    cache = undefined;
  }
  await next();
  const res = c.res;
  if (!cache || res.status !== 200 || res.headers.has("Set-Cookie")) return;
  if (!res.headers.get("Cache-Control")?.startsWith("public, max-age=")) return;

  // Calendar months are immutable over this window. A dated daily response
  // can include live active limbs, so use a short shared TTL across midnight.
  const ttl = monthly ? 3600 : 60;
  const headers = { "Cache-Control": "public, max-age=" + ttl };
  try {
    await cache.put(key, new Response(res.clone().body, { headers }));
    c.header("Server-Timing", 'vyotish-panchang;desc="MISS"');
  } catch {
    // A failed shared-cache write does not change the API response.
  }
});
