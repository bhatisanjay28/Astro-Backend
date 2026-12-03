/**
 * POST /api/v1/kundli — Epic 4.1 (engine-backed, contract v1 envelope).
 *
 * Body: { date: "YYYY-MM-DD", time: "HH:mm", lat, lng, tz, time_disambiguation? }.
 * ?report=full adds the nested timeline and birth Panchang to the preview.
 * Optional `options` (Epic 1.9, PRD §8): { ayanamsha, house_system,
 * chart_style } — strict-validated; unknown values → 400. Site-wide defaults
 * come from site_settings via GET /api/v1/settings.
 *
 * NO-PII POLICY (PRD §10): birth data is processed and returned — never
 * persisted. Consent note travels with the response meta.
 */
import { Hono } from "hono";
import {
  divisionalsOf,
  ENGINE_CONFIG_ALLOWED,
  ENGINE_VERSION,
  type EngineConfig,
  engineConfigProblems,
  kaalSarp,
  lagna,
  manglik,
  planetaryPositions,
  resolveEngineConfig,
  sadeSati,
  vimshottariCurrent,
  vimshottariFromMoon,
  wholeSignHouses,
} from "../../engine";
import { DASHA_YEAR_DAYS, vimshottariHierarchy } from "../../engine/dasha";
import { COMBUSTION_ORBS, combustionOf } from "../../engine/kundli";
import { panchangAtBirth } from "../../engine/panchang";
import type { AppEnv } from "../../env";
import { validateBirth } from "../../lib/birth";
import { localizeCalcValues, localizeNames } from "../../lib/localize";

interface KundliBody {
  date?: string;
  time?: string;
  lat?: number;
  lng?: number;
  tz?: string;
  time_disambiguation?: "earlier" | "later";
  options?: Partial<EngineConfig>;
}

export const kundliRoute = new Hono<AppEnv>();

kundliRoute.post("/kundli", async (c) => {
  c.header("Cache-Control", "no-store");
  let body: KundliBody;
  try {
    body = (await c.req.json()) as KundliBody;
  } catch {
    return c.json({ error: { code: "validation_error", message: "Body must be JSON" } }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json(
      { error: { code: "validation_error", message: "Body must be a JSON object" } },
      400,
    );
  }
  if (typeof body.time !== "string") {
    return c.json({ error: { code: "validation_error", message: "Birth time is required" } }, 400);
  }
  if (
    body.options !== undefined &&
    (!body.options || typeof body.options !== "object" || Array.isArray(body.options))
  ) {
    return c.json(
      { error: { code: "validation_error", message: "options must be an object" } },
      400,
    );
  }

  // Epic 1.9 — strict engine-option validation (unknown value → 400).
  const optionProblems = engineConfigProblems(body.options as Record<string, unknown> | undefined);
  if (optionProblems.length > 0) {
    return c.json(
      {
        error: {
          code: "validation_error",
          message: "options contains unsupported engine configuration values",
          details: optionProblems,
        },
      },
      400,
    );
  }

  const birth = validateBirth(body as Record<string, unknown>);
  if (!birth.ok) {
    return c.json(
      {
        error: {
          code: "validation_error",
          message: birth.message,
          ...(birth.reason ? { details: { reason: birth.reason } } : {}),
        },
      },
      400,
    );
  }
  const birthInstant = birth.instant;
  const { date, time: birthTime, lat, lng, tz } = birth.spec;
  const now = new Date();
  if (birthInstant > now) {
    return c.json(
      { error: { code: "validation_error", message: "Birth time is in the future" } },
      400,
    );
  }
  if (Math.abs(lat) === 90) {
    return c.json(
      { error: { code: "validation_error", message: "The ascendant is undefined at the poles" } },
      400,
    );
  }

  const input = { datetime: birthInstant, latitude: lat, longitude: lng };
  const grahas = planetaryPositions(input);
  const asc = lagna(input);
  const houses = wholeSignHouses(grahas, asc.lon);
  const timeline = vimshottariFromMoon(birthInstant);
  const fullReport = c.req.query("report") === "full";
  const dasha = {
    ...timeline,
    current: vimshottariCurrent(timeline.mahadashas, now),
    ...(fullReport ? { mahadashas: vimshottariHierarchy(timeline.mahadashas) } : {}),
  };

  // Epic 1.10 — full divisionals (D3/D7/D9/D10/D12) per graha + Lagna, and
  // Sade Sati from the natal Moon vs the current Saturn transit.
  const divisionals = Object.fromEntries(grahas.map((p) => [p.planet, divisionalsOf(p.lon)]));
  divisionals["Lagna"] = divisionalsOf(asc.lon);
  const navamsha = Object.fromEntries(grahas.map((p) => [p.planet, divisionals[p.planet]!.D9]));
  const sunLongitude = grahas[0]!.lon;
  const moonLongitude = grahas[1]!.lon;
  const sadeSatiNow = sadeSati(input, now);
  // Epic 4.4 — Mangal dosha + Kaal Sarp verdicts ride on the same response.
  const manglikNow = manglik(input);
  const kaalSarpNow = kaalSarp(grahas, asc.lon);

  // Epic 1.9 — echo the resolved engine config for the chart renderer.
  const engineConfig = resolveEngineConfig(body.options).config;

  // S24 — ?lang=hi localizes value strings (signs/grahas/nakshatras/verdict
  // words); POST body can't carry it, so callers append it as a query param.
  const lang = c.req.query("lang") === "hi" ? "hi" : "en";

  return c.json({
    data: localizeNames(
      localizeCalcValues(
        {
          birth: {
            datetime_utc: birthInstant.toISOString(),
            date,
            time: birthTime,
            timezone: tz,
            latitude: lat,
            longitude: lng,
          },
          lagna: asc,
          grahas: grahas.map((position) => ({
            ...position,
            id: position.planet,
            combustion: combustionOf(position, sunLongitude),
          })),
          houses,
          navamsha,
          divisionals,
          sade_sati: sadeSatiNow,
          manglik: manglikNow,
          kaal_sarp: kaalSarpNow,
          dasha,
          ...(fullReport
            ? {
                birth_panchang: panchangAtBirth(
                  birthInstant,
                  date,
                  { latitude: lat, longitude: lng, timezone: tz },
                  { sun: sunLongitude, moon: moonLongitude },
                ),
              }
            : {}),
          engine_version: ENGINE_VERSION,
        },
        lang,
      ),
      lang,
    ),
    meta: {
      consent_note:
        "Birth details are processed on request and are not stored in the chart database.",
      chart_styles: ENGINE_CONFIG_ALLOWED.chart_style,
      engine_config: engineConfig,
      ...(fullReport ? { combustion_orbs: COMBUSTION_ORBS, dasha_year_days: DASHA_YEAR_DAYS } : {}),
    },
  });
});
