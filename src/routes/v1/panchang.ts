/**
 * GET /api/v1/panchang — Epic 3.1 (engine-backed, contract v1 envelope).
 *
 * Modes:
 *  - `?city={slug}&date={YYYY-MM-DD}`  → city lookup in Supabase `cities`
 *    (requires backend service credentials; clear 503 until they are set)
 *  - `?lat={..}&lng={..}&tz={IANA}&date={YYYY-MM-DD}` → direct coordinates
 *
 * Deterministic per (location, date) → edge-cacheable (panchang_cache lands
 * with the Supabase credential wiring).
 */
import { Hono } from "hono";
import { computePanchang } from "../../engine";
import { civilDateInZone, isCivilDate, shiftCivilDate } from "../../engine/civil-date";
import {
  activePanchangLimbs,
  type Panchang,
  panchangCalendarDay,
  VedicDayUnavailable,
} from "../../engine/panchang";
import type { AppEnv } from "../../env";
import { localizeNames } from "../../lib/localize";
import { getCachedPanchang, storePanchang } from "../../lib/panchang-cache";
import { parsePanchangLocation } from "../../lib/panchang-location";
import { fetchWithTimeout } from "../../lib/supabase";

/** AUD-015: reject extreme historical/far-future dates while keeping birth-date & upcoming panchang lookups valid. */
const MIN_PANCHANG_YEAR = 1900;
function maxPanchangYear(): number {
  return new Date().getUTCFullYear() + 2;
}
function isPanchangYearInRange(year: number): boolean {
  return Number.isInteger(year) && year >= MIN_PANCHANG_YEAR && year <= maxPanchangYear();
}

function badRequest(c: any, message: string, details?: unknown) {
  return c.json({ error: { code: "validation_error", message, details } }, 400);
}

export const panchangRoute = new Hono<AppEnv>();

panchangRoute.onError((error, c) => {
  if (!(error instanceof VedicDayUnavailable)) throw error;
  return c.json({ error: { code: "vedic_day_unavailable", message: error.message } }, 422);
});

panchangRoute.get("/panchang/month", async (c) => {
  const q = c.req.query();
  const month = q.month ?? "";
  const first = `${month}-01`;
  if (!/^\d{4}-\d{2}$/.test(month) || !isCivilDate(first)) {
    return badRequest(c, "month must be a valid YYYY-MM");
  }
  if (!isPanchangYearInRange(Number(month.slice(0, 4)))) {
    return badRequest(
      c,
      `month must be between ${MIN_PANCHANG_YEAR}-01 and ${maxPanchangYear()}-12`,
      {
        received: month,
      },
    );
  }

  let location = parsePanchangLocation(q.lat, q.lng, q.tz);
  if (q.city) {
    const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = c.env ?? {};
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return c.json(
        { error: { code: "service_unavailable", message: "City lookup is unavailable" } },
        503,
      );
    }
    const response = await fetchWithTimeout(
      `${SUPABASE_URL}/rest/v1/cities?slug=eq.${encodeURIComponent(q.city)}&select=latitude,longitude,timezone&limit=1`,
      {
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        },
      },
    );
    if (!response.ok) {
      return c.json({ error: { code: "internal_error", message: "City lookup failed" } }, 500);
    }
    const cities = (await response.json()) as NonNullable<typeof location>[];
    location = cities[0] ?? null;
    if (!location) return c.json({ error: { code: "not_found", message: "Unknown city" } }, 404);
  }
  if (!location)
    return badRequest(c, "Provide a city or valid latitude, longitude, and IANA timezone");

  const days = [];
  for (let date = first; date.startsWith(`${month}-`); date = shiftCivilDate(date, 1)) {
    try {
      days.push(panchangCalendarDay(date, location));
    } catch (error) {
      if (!(error instanceof VedicDayUnavailable)) throw error;
      days.push({ date, tithi: null, nakshatra: null });
    }
  }
  c.header("Cache-Control", "public, max-age=3600");
  return c.json({ data: { month, days: localizeNames(days, q.lang) } });
});

panchangRoute.get("/panchang", async (c) => {
  const q = c.req.query();
  if (q.date !== undefined) {
    if (!isCivilDate(q.date)) {
      return badRequest(c, "date must be a valid calendar date in YYYY-MM-DD", {
        received: q.date,
      });
    }
    if (!isPanchangYearInRange(Number(q.date.slice(0, 4)))) {
      return badRequest(
        c,
        `date must be between ${MIN_PANCHANG_YEAR}-01-01 and ${maxPanchangYear()}-12-31`,
        { received: q.date },
      );
    }
  }

  if (q.city) {
    const supabaseUrl = c.env?.SUPABASE_URL;
    const serviceKey = c.env?.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return c.json(
        {
          error: {
            code: "service_unavailable",
            message:
              "City lookup requires backend database credentials, which are not configured on this deployment yet. Use lat/lng/tz parameters meanwhile.",
          },
        },
        503,
      );
    }
    // City-mode: deterministic per (city, date) → panchang_cache write-through
    // (Epic 3.1b). Cache hit returns the stored payload; miss computes + stores.
    // S24: payloads are language-neutral (both names) — ?lang=hi localizes at
    // read time, so one cache row serves both page languages.
    const url = `${supabaseUrl}/rest/v1/cities?slug=eq.${encodeURIComponent(q.city)}&select=id,slug,name,name_hi,latitude,longitude,timezone`;
    const res = await fetchWithTimeout(url, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
    if (!res.ok) {
      return c.json({ error: { code: "internal_error", message: "City lookup failed" } }, 500);
    }
    const rows = (await res.json()) as Array<{
      id: string;
      slug: string;
      name: string;
      name_hi?: string | null;
      latitude: number;
      longitude: number;
      timezone: string;
    }>;
    const city = rows[0];
    if (!city) {
      return c.json({ error: { code: "not_found", message: `Unknown city: ${q.city}` } }, 404);
    }
    const now = new Date();
    const today = civilDateInZone(now, city.timezone);
    const date = q.date ?? today;
    const cacheControl = `public, max-age=${date === today ? 300 : 3600}`;
    const creds = { url: supabaseUrl, key: serviceKey };
    const lang = q.lang;
    const cached = await getCachedPanchang(creds, city.id, date);
    if (cached) {
      c.header("Cache-Control", cacheControl);
      const payload = cached.payload as unknown as Panchang;
      const data =
        date === today
          ? { ...payload, active: activePanchangLimbs(payload, now.toISOString()) }
          : payload;
      return c.json({
        data: localizeNames(data, lang),
        meta: { cache: "hit", computed_at: cached.computedAt },
      });
    }
    const data = computePanchang({
      date,
      latitude: city.latitude,
      longitude: city.longitude,
      timezone: city.timezone,
      city: { slug: city.slug, name: city.name, name_hi: city.name_hi ?? undefined },
    });
    await storePanchang(
      creds,
      city.id,
      date,
      city.timezone,
      data as unknown as Record<string, unknown>,
    );
    c.header("Cache-Control", cacheControl);
    return c.json({ data: localizeNames(data, lang), meta: { cache: "miss" } });
  }

  const location = parsePanchangLocation(q.lat, q.lng, q.tz);
  if (!location) {
    return badRequest(
      c,
      "Provide a city or valid latitude [-90,90], longitude [-180,180], and IANA timezone",
    );
  }
  const now = new Date();
  const today = civilDateInZone(now, location.timezone);
  const date = q.date ?? today;
  const data = computePanchang({ date, ...location });
  c.header("Cache-Control", `public, max-age=${date === today ? 300 : 3600}`);
  return c.json({ data: localizeNames(data, q.lang) });
});
