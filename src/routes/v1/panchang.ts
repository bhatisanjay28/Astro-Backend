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
import { civilDateInZone, isCivilDate } from "../../engine/civil-date";
import { activePanchangLimbs, type Panchang, VedicDayUnavailable } from "../../engine/panchang";
import type { AppEnv } from "../../env";
import { localizeNames } from "../../lib/localize";
import { getCachedPanchang, storePanchang } from "../../lib/panchang-cache";

function badRequest(c: any, message: string, details?: unknown) {
  return c.json({ error: { code: "validation_error", message, details } }, 400);
}

export const panchangRoute = new Hono<AppEnv>();

panchangRoute.onError((error, c) => {
  if (!(error instanceof VedicDayUnavailable)) throw error;
  return c.json({ error: { code: "vedic_day_unavailable", message: error.message } }, 422);
});

panchangRoute.get("/panchang", async (c) => {
  const q = c.req.query();
  if (q.date !== undefined && !isCivilDate(q.date)) {
    return badRequest(c, "date must be a valid calendar date in YYYY-MM-DD", { received: q.date });
  }

  const lat = q.lat !== undefined ? Number(q.lat) : undefined;
  const lng = q.lng !== undefined ? Number(q.lng) : undefined;
  const tz = q.tz;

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
    const res = await fetch(url, {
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
    const creds = { url: supabaseUrl, key: serviceKey };
    const lang = q.lang;
    const cached = await getCachedPanchang(creds, city.id, date);
    if (cached) {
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
    return c.json({ data: localizeNames(data, lang), meta: { cache: "miss" } });
  }

  if (lat === undefined || lng === undefined || !tz) {
    return badRequest(
      c,
      "Provide either ?city={slug} or ?lat&lng&tz (plus optional ?date=YYYY-MM-DD)",
    );
  }
  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180
  ) {
    return badRequest(c, "lat must be in [-90,90] and lng in [-180,180]");
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    return badRequest(c, "tz must be a valid IANA timezone", { received: tz });
  }

  const date = q.date ?? civilDateInZone(new Date(), tz);
  const data = computePanchang({ date, latitude: lat, longitude: lng, timezone: tz });
  return c.json({ data: localizeNames(data, q.lang) });
});
