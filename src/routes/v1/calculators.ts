/**
 * POST and legacy GET /api/v1/calculators/{tool} — Epic 4.4 (Tier 1) + Epic 14 output expansion.
 *
 * Birth-instant tools use the same no-PII birth spec as POST /kundli; every
 * route carries a deterministic `interpretation` block (see engine/
 * interpretations.ts). Astrological verdicts keep the P11 verified:false flags.
 * Quick numerology/fun tools live in calculators-quick.ts.
 */
import { Hono } from "hono";
import {
  antardashasOf,
  destinyNumber,
  ENGINE_VERSION,
  ishtaDevata,
  jaiminiKarakas,
  KARAKA_SCHEME,
  type KundliInput,
  kaalSarp,
  lagna,
  manglik,
  moonPhaseDetails,
  planetaryPositions,
  RASHI_LORDS,
  rashiAndNakshatra,
  sadeSati,
  sunSignDetails,
  vimshottariCurrent,
  vimshottariFromMoon,
} from "../../engine";
import * as ENI from "../../engine/interpretations";
import * as HII from "../../engine/interpretations-hi";
import type { AppEnv } from "../../env";
import { birthDateProblem, isCalendarDate, validateBirth } from "../../lib/birth";
import { localizeCalcValues } from "../../lib/localize";
import { type CalculatorParam, calculatorLang, registerCalculator } from "./calculator-request";

export const calculatorsRoute = new Hono<AppEnv>();

const interp = (lang: "hi" | "en"): typeof ENI => (lang === "hi" ? (HII as typeof ENI) : ENI);

function badRequest(c: any, message: string, details?: unknown) {
  return c.json({ error: { code: "validation_error", message, details } }, 400);
}

/** Interpret the same birth fields for JSON requests and legacy API clients. */
function coordinate(value: string | undefined): number {
  return value?.trim() ? Number(value) : Number.NaN;
}

function birthFromParams(
  param: CalculatorParam,
  requireTime: boolean,
  needsAscendant = false,
): ReturnType<typeof validateBirth> {
  const time = param("time");
  if (requireTime && !time) return { ok: false, message: "Enter your birth time" };
  const birth = validateBirth({
    date: param("date"),
    time: time || undefined,
    time_disambiguation: param("time_disambiguation"),
    lat: coordinate(param("lat")),
    lng: coordinate(param("lng")),
    tz: param("tz"),
  });
  if (!birth.ok) return birth;
  if (birth.instant.getTime() > Date.now()) {
    return { ok: false, message: "Birth time is in the future" };
  }
  if (needsAscendant && Math.abs(birth.spec.lat) === 90) {
    return { ok: false, message: "The ascendant is undefined at the poles" };
  }
  return birth;
}

function kundliInput(birth: { instant: Date; spec: { lat: number; lng: number } }): KundliInput {
  return { datetime: birth.instant, latitude: birth.spec.lat, longitude: birth.spec.lng };
}

const DATE_Q_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_Q_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
function requireDate(param: CalculatorParam): string | null {
  const date = param("date");
  if (!date || !DATE_Q_RE.test(date) || !isCalendarDate(date)) return null;
  return date;
}

const CONSENT_META = { consent_note: "Birth details are processed on request and are not stored." };

// ---------------------------------------------------------------------------
// Birth-chart Tier 1
// ---------------------------------------------------------------------------

/** GET /calculators/rashi?date&time&lat&lng&tz — Moon sign + nakshatra + meaning. */
registerCalculator(calculatorsRoute, "/calculators/rashi", (c, param) => {
  const lang = calculatorLang(param);
  const birth = birthFromParams(param, c.req.method === "POST");
  if (!birth.ok)
    return badRequest(c, birth.message, birth.reason ? { reason: birth.reason } : undefined);
  const result = rashiAndNakshatra(birth.instant);
  const dasha = vimshottariFromMoon(birth.instant);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        lord: RASHI_LORDS[result.rashiIndex] ?? "Mars",
        nakshatra_lord: dasha.moon_nakshatra_lord,
        interpretation: interp(lang).interpretNakshatra(
          result.nakshatra,
          dasha.moon_nakshatra_lord,
          result.pada,
        ),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
    meta: CONSENT_META,
  });
});

/** GET /calculators/nakshatra?birth= — Moon's nakshatra focus + dasha anchor. */
registerCalculator(calculatorsRoute, "/calculators/nakshatra", (c, param) => {
  const lang = calculatorLang(param);
  const birth = birthFromParams(param, c.req.method === "POST");
  if (!birth.ok)
    return badRequest(c, birth.message, birth.reason ? { reason: birth.reason } : undefined);
  const result = rashiAndNakshatra(birth.instant);
  const dasha = vimshottariFromMoon(birth.instant);
  return c.json({
    data: localizeCalcValues(
      {
        nakshatra: result.nakshatra,
        nakshatra_index: result.nakshatraIndex,
        pada: result.pada,
        moon_sign: result.rashi,
        nakshatra_lord: dasha.moon_nakshatra_lord,
        balance_at_birth_years: dasha.balance_at_birth_years,
        interpretation: interp(lang).interpretNakshatra(
          result.nakshatra,
          dasha.moon_nakshatra_lord,
          result.pada,
        ),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
    meta: CONSENT_META,
  });
});

/** GET /calculators/lagna?birth= — rising sign (ascendant) + meaning. */
registerCalculator(calculatorsRoute, "/calculators/lagna", (c, param) => {
  const lang = calculatorLang(param);
  const birth = birthFromParams(param, c.req.method === "POST", true);
  if (!birth.ok)
    return badRequest(c, birth.message, birth.reason ? { reason: birth.reason } : undefined);
  const input = kundliInput(birth);
  const asc = lagna(input);
  const lord = RASHI_LORDS[asc.signIndex] ?? "Mars";
  return c.json({
    data: localizeCalcValues(
      {
        lagna: asc.sign,
        sign_index: asc.signIndex,
        nakshatra: asc.nakshatra,
        pada: asc.pada,
        lord,
        interpretation: interp(lang).interpretLagna(asc.sign, lord),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
    meta: CONSENT_META,
  });
});

/** GET /calculators/vimshottari-dasha?birth= — mahadashas + antardashas + now. */
registerCalculator(calculatorsRoute, "/calculators/vimshottari-dasha", (c, param) => {
  const lang = calculatorLang(param);
  const birth = birthFromParams(param, c.req.method === "POST");
  if (!birth.ok)
    return badRequest(c, birth.message, birth.reason ? { reason: birth.reason } : undefined);
  const result = vimshottariFromMoon(birth.instant);
  const now = new Date();
  const current = vimshottariCurrent(result.mahadashas, now);
  const activeMaha = current
    ? (result.mahadashas.find((m) => m.lord === current.mahadasha_lord) ?? null)
    : null;
  return c.json({
    data: localizeCalcValues(
      {
        moon_nakshatra: result.moon_nakshatra,
        moon_nakshatra_lord: result.moon_nakshatra_lord,
        balance_at_birth_years: result.balance_at_birth_years,
        mahadashas: result.mahadashas,
        current,
        active_antardashas: activeMaha ? antardashasOf(activeMaha) : [],
        interpretation: current
          ? interp(lang).interpretCurrentDasha(current.mahadasha_lord, current.antardasha_lord)
          : null,
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
    meta: { ...CONSENT_META, as_of: now.toISOString() },
  });
});

/** GET /calculators/sade-sati?birth=[&as_of=YYYY-MM-DD] — Saturn transit status. */
registerCalculator(calculatorsRoute, "/calculators/sade-sati", (c, param) => {
  const lang = calculatorLang(param);
  const birth = birthFromParams(param, c.req.method === "POST");
  if (!birth.ok)
    return badRequest(c, birth.message, birth.reason ? { reason: birth.reason } : undefined);
  const asOfRaw = param("as_of");
  let asOf = new Date();
  if (asOfRaw) {
    if (!DATE_Q_RE.test(asOfRaw) || !isCalendarDate(asOfRaw)) {
      return badRequest(c, "as_of must be YYYY-MM-DD");
    }
    asOf = new Date(`${asOfRaw}T12:00:00Z`);
  }
  const result = sadeSati(kundliInput(birth), asOf);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        interpretation: interp(lang).interpretSadeSati(
          result.in_sade_sati,
          result.phase,
          result.dhaiya_house,
          result.retrograde_gap,
        ),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
    meta: CONSENT_META,
  });
});

/** GET /calculators/kaal-sarp?birth= — hemming check with per-planet table. */
registerCalculator(calculatorsRoute, "/calculators/kaal-sarp", (c, param) => {
  const lang = calculatorLang(param);
  const birth = birthFromParams(param, c.req.method === "POST", true);
  if (!birth.ok)
    return badRequest(c, birth.message, birth.reason ? { reason: birth.reason } : undefined);
  const input = kundliInput(birth);
  const positions = planetaryPositions(input);
  const asc = lagna(input);
  const result = kaalSarp(positions, asc.lon);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        interpretation: interp(lang).interpretKaalSarp(
          result.present,
          result.type,
          result.rahu_house,
        ),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
    meta: CONSENT_META,
  });
});

/** GET /calculators/mangal-dosha?birth=[&gender=] — Manglik check (raw + cancelled). */
registerCalculator(calculatorsRoute, "/calculators/mangal-dosha", (c, param) => {
  const lang = calculatorLang(param);
  const birth = birthFromParams(param, c.req.method === "POST", true);
  if (!birth.ok)
    return badRequest(c, birth.message, birth.reason ? { reason: birth.reason } : undefined);
  const gender = param("gender");
  if (gender && !["male", "female", "other"].includes(gender)) {
    return badRequest(c, "gender must be male, female or other (optional, informational)");
  }
  const result = manglik(kundliInput(birth));
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        gender: gender ?? null,
        interpretation: interp(lang).interpretManglik(
          result.is_manglik,
          result.cancelled,
          result.cancellation_reason,
        ),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
    meta: CONSENT_META,
  });
});

/** GET /calculators/karakas?birth= — Jaimini char karakas + scheme disclosure. */
registerCalculator(calculatorsRoute, "/calculators/karakas", (c, param) => {
  const lang = calculatorLang(param);
  const birth = birthFromParams(param, c.req.method === "POST");
  if (!birth.ok)
    return badRequest(c, birth.message, birth.reason ? { reason: birth.reason } : undefined);
  const positions = planetaryPositions(kundliInput(birth));
  const karakas = jaiminiKarakas(positions);
  const atma = karakas.find((k) => k.is_atmakaraka) ?? null;
  return c.json({
    data: localizeCalcValues(
      {
        scheme: KARAKA_SCHEME,
        karakas,
        atmakaraka: atma ? atma.planet : null,
        interpretation: atma ? interp(lang).interpretAtmakaraka(atma.planet) : null,
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
    meta: CONSENT_META,
  });
});

/** GET /calculators/ishta-devata?birth= — deity via 12th-from-Karakamsha (P11). */
registerCalculator(calculatorsRoute, "/calculators/ishta-devata", (c, param) => {
  const lang = calculatorLang(param);
  const birth = birthFromParams(param, c.req.method === "POST");
  if (!birth.ok)
    return badRequest(c, birth.message, birth.reason ? { reason: birth.reason } : undefined);
  const positions = planetaryPositions(kundliInput(birth));
  const result = ishtaDevata(positions);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        interpretation: interp(lang).interpretIshtaDevata(
          result.ishta_devata,
          result.derivation_source,
        ),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
    meta: CONSENT_META,
  });
});

/** GET /calculators/moon-phase?date&[time=HH:MM UTC] — phase, illumination, neighbours. */
registerCalculator(calculatorsRoute, "/calculators/moon-phase", (c, param) => {
  const date = requireDate(param);
  if (!date) return badRequest(c, "date must be a valid YYYY-MM-DD calendar date");
  const time = param("time") || "12:00";
  if (!TIME_Q_RE.test(time)) return badRequest(c, "time must be HH:MM (24h, UTC)");
  const instant = new Date(`${date}T${time}:00Z`);
  if (Number.isNaN(instant.getTime())) return badRequest(c, "Invalid date");
  const result = moonPhaseDetails(instant);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        interpretation: interp(calculatorLang(param)).interpretMoonPhase(result.phase),
        engine_version: ENGINE_VERSION,
      },
      calculatorLang(param),
    ),
    meta: { note: "date and time are interpreted in UTC; time defaults to 12:00 UTC" },
  });
});

/** GET /calculators/sun-sign?date=[&time&lat&lng&tz] — tropical + Vedic sun sign. */
registerCalculator(calculatorsRoute, "/calculators/sun-sign", (c, param) => {
  const date = requireDate(param);
  if (!date) return badRequest(c, "date must be a valid YYYY-MM-DD calendar date");
  const hasPlace = param("lat") || param("lng") || param("tz") || param("time");
  let instant: Date | undefined;
  if (hasPlace) {
    const birth = birthFromParams(param, c.req.method === "POST");
    if (!birth.ok)
      return badRequest(c, birth.message, birth.reason ? { reason: birth.reason } : undefined);
    instant = birth.instant;
  } else {
    const dateProblem = birthDateProblem(date, param("date_zone"));
    if (dateProblem) return badRequest(c, dateProblem);
  }
  const result = sunSignDetails(date, instant);
  const lang = calculatorLang(param);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        interpretation: interp(lang).interpretSunSign(result.tropical_sign, result.element),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
  });
});

/** GET /calculators/destiny-number?date= — Bhagyank + Mulank with lords. */
registerCalculator(calculatorsRoute, "/calculators/destiny-number", (c, param) => {
  const date = requireDate(param);
  if (!date) return badRequest(c, "date must be a valid YYYY-MM-DD calendar date");
  const dateProblem = birthDateProblem(date, param("date_zone"));
  if (dateProblem) return badRequest(c, dateProblem);
  const result = destinyNumber(date);
  const lang = calculatorLang(param);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        interpretation: interp(lang).interpretRoot(
          result.destiny,
          lang === "hi" ? "भाग्यांक" : "Bhagyank",
        ),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
  });
});

// ---------------------------------------------------------------------------
// Transits (no birth needed beyond place)
// ---------------------------------------------------------------------------

/** GET /calculators/transits?lat&lng&tz — planetary positions right now. */
registerCalculator(calculatorsRoute, "/calculators/transits", (c, param) => {
  const tz = param("tz");
  if (!tz) return badRequest(c, "tz must be a valid IANA timezone");
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    return badRequest(c, "tz must be a valid IANA timezone");
  }
  const lat = coordinate(param("lat"));
  const lng = coordinate(param("lng"));
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return badRequest(c, "lat must be a number in [-90,90]");
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return badRequest(c, "lng must be a number in [-180,180]");
  }
  const now = new Date();
  const input = { datetime: now, latitude: lat, longitude: lng };
  const grahas = planetaryPositions(input).map((g) => ({
    ...g,
    degree_in_sign: Math.round((((g.lon % 30) + 30) % 30) * 100) / 100,
  }));
  return c.json({
    data: {
      as_of: now.toISOString(),
      timezone: tz,
      grahas,
      engine_version: ENGINE_VERSION,
    },
    meta: { cache: "short-lived; positions move continuously" },
  });
});
