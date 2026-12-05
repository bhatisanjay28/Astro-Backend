/**
 * POST and legacy GET /api/v1/calculators/{quick-tool} — Epic 4.6 (Tier 2) + Epic 14 (S14-1b).
 *
 * Numerology, Lo Shu, vehicle/mobile readings, age and the "for fun" name
 * games. Split from calculators.ts to keep both files small; mounted in
 * app.ts alongside the birth-chart module. Shared name/date validation.
 */
import { Hono } from "hono";
import {
  ageOn,
  ENGINE_VERSION,
  flames,
  friendshipCompatibility,
  loShuGrid,
  loveCompatibility,
  mobileNumerology,
  nameCompatibility,
  nameNumerology,
  numberCompatibility,
  vehicleLuckyNumber,
  vehiclePlateAnalyser,
} from "../../engine";
import { civilDateInZone } from "../../engine/civil-date";
import * as ENI from "../../engine/interpretations";
import * as HII from "../../engine/interpretations-hi";
import { digitalRoot, pythagoreanExpression } from "../../engine/tools";
import type { AppEnv } from "../../env";
import { birthDateProblem, isCalendarDate } from "../../lib/birth";
import { localizeCalcValues } from "../../lib/localize";
import { parseValidatedPhone } from "../../lib/phone";
import { type CalculatorParam, calculatorLang, registerCalculator } from "./calculator-request";

export const calculatorsQuickRoute = new Hono<AppEnv>();

const interp = (lang: "hi" | "en"): typeof ENI => (lang === "hi" ? (HII as typeof ENI) : ENI);

function badRequest(c: any, message: string, details?: unknown) {
  return c.json({ error: { code: "validation_error", message, details } }, 400);
}

const DATE_Q_RE = /^\d{4}-\d{2}-\d{2}$/;
function requireDate(param: CalculatorParam, key = "date"): string | null {
  const date = param(key);
  if (!date || !DATE_Q_RE.test(date) || !isCalendarDate(date)) return null;
  return date;
}

/** Names: letters/spaces/hyphen/apostrophe, 1–60 chars, must start with a letter. */
const NAME_RE = /^[A-Za-z][A-Za-z\s'-]{0,59}$/;
function requireName(param: CalculatorParam, key = "name"): string | null {
  const v = param(key)?.trim();
  return v && NAME_RE.test(v) ? v : null;
}

const FOR_FUN_META = { note: "Entertainment only — a paper game with no astrological claim." };

// ---------------------------------------------------------------------------
// Numerology
// ---------------------------------------------------------------------------

/** GET /calculators/numerology?date=[&name=] — Mulank/Bhagyank/Namank full shape. */
registerCalculator(calculatorsQuickRoute, "/calculators/numerology", (c, param) => {
  const lang = calculatorLang(param);
  const I = interp(lang);
  const date = requireDate(param);
  if (!date) return badRequest(c, "date must be a valid YYYY-MM-DD calendar date");
  const dateProblem = birthDateProblem(date, param("date_zone"));
  if (dateProblem) return badRequest(c, dateProblem);
  const nameParam = param("name");
  let nameResult: ReturnType<typeof nameNumerology> | null = null;
  if (nameParam) {
    const name = requireName(param);
    if (!name) return badRequest(c, "name must be 1–60 letters (spaces/hyphens allowed)");
    nameResult = nameNumerology(name);
  }
  const label = (en: string, hi: string): string => (lang === "hi" ? hi : en);
  const destiny = (n: number, label: string) => ({
    value: n,
    ...I.interpretRoot(n, label),
  });
  const day = Number(date.slice(8, 10));
  const digits = date.replace(/\D/g, "").split("").map(Number);
  const mulank = digitalRoot(day);
  const bhagyank = digitalRoot(digits.reduce((a, x) => a + x, 0));
  return c.json({
    data: localizeCalcValues(
      {
        mulank: destiny(mulank, label("Mulank", "मूलांक")),
        bhagyank: destiny(bhagyank, label("Bhagyank", "भाग्यांक")),
        name: nameResult
          ? {
              sum: nameResult.sum,
              root: nameResult.root,
              lord: nameResult.lord,
              ...I.interpretRoot(nameResult.root, label("Namank", "नामांक")),
            }
          : null,
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
  });
});

/** GET /calculators/lo-shu?date= — 3×3 grid, missing/repeated, 8 lines. */
registerCalculator(calculatorsQuickRoute, "/calculators/lo-shu", (c, param) => {
  const lang = calculatorLang(param);
  const date = requireDate(param);
  if (!date) return badRequest(c, "date must be a valid YYYY-MM-DD calendar date");
  const dateProblem = birthDateProblem(date, param("date_zone"));
  if (dateProblem) return badRequest(c, dateProblem);
  const result = loShuGrid(date);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        interpretation: interp(lang).interpretLoShu(result.missing, result.repeated),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
  });
});

/** GET /calculators/vehicle-number?date= — lucky vehicle numbers + friend/enemy matrix. */
registerCalculator(calculatorsQuickRoute, "/calculators/vehicle-number", (c, param) => {
  const lang = calculatorLang(param);
  const date = requireDate(param);
  if (!date) return badRequest(c, "date must be a valid YYYY-MM-DD calendar date");
  const dateProblem = birthDateProblem(date, param("date_zone"));
  if (dateProblem) return badRequest(c, dateProblem);
  const result = vehicleLuckyNumber(date);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        interpretation: interp(lang).interpretVehicle(
          lang === "hi" ? "शुभ वाहन अंक" : "Lucky vehicle numbers",
        ),
        verified: false,
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
  });
});

/** GET /calculators/vehicle-plate?plate=&date= — dual-school plate analysis (D-QN03). */
registerCalculator(calculatorsQuickRoute, "/calculators/vehicle-plate", (c, param) => {
  const date = requireDate(param);
  if (!date) return badRequest(c, "date must be a valid YYYY-MM-DD calendar date");
  const dateProblem = birthDateProblem(date, param("date_zone"));
  if (dateProblem) return badRequest(c, dateProblem);
  const plate = param("plate")?.replace(/[ -]/g, "");
  if (!plate || !/^[A-Za-z0-9]{4,12}$/.test(plate) || !/[0-9]/.test(plate)) {
    return badRequest(
      c,
      "Enter 4–12 plate letters and digits, with at least one digit (e.g. DL8CAF1234)",
    );
  }
  const result = vehiclePlateAnalyser(plate, date);
  const lang = calculatorLang(param);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        interpretation: interp(lang).interpretVehicle(result.verdict),
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
  });
});

/** GET /calculators/mobile-numerology?digits= — Chaldean digit sum (prefix stripped). */
registerCalculator(calculatorsQuickRoute, "/calculators/mobile-numerology", (c, param) => {
  const digits = param("digits") ?? "";
  const phone = parseValidatedPhone(digits);
  if (!phone) return badRequest(c, "Enter a valid phone number");
  const result = mobileNumerology(digits, phone.nationalNumber);
  if (result.sum === 0) return badRequest(c, "digits must sum to a positive value");
  const lang = calculatorLang(param);
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        interpretation: interp(lang).interpretRoot(
          result.root,
          lang === "hi" ? "मोबाइल अंक" : "Mobile root",
        ),
        for_fun: true,
        engine_version: ENGINE_VERSION,
      },
      lang,
    ),
  });
});

/** Name reading. The default Chaldean mode also accepts an optional owner birth date. */
registerCalculator(calculatorsQuickRoute, "/calculators/name-numerology", (c, param) => {
  const name = requireName(param);
  if (!name) return badRequest(c, "name must be 1–60 letters (spaces/hyphens allowed)");
  const system = param("system") ?? "chaldean";
  if (system === "pythagorean") {
    return c.json({ data: { ...pythagoreanExpression(name), engine_version: ENGINE_VERSION } });
  }
  if (system !== "chaldean") return badRequest(c, "Choose Chaldean or Pythagorean numerology");
  const result = nameNumerology(name);
  const dateParam = param("date");
  let ownerCompatibility: ReturnType<typeof numberCompatibility> | null = null;
  if (dateParam) {
    if (!DATE_Q_RE.test(dateParam) || !isCalendarDate(dateParam)) {
      return badRequest(c, "date must be a valid YYYY-MM-DD calendar date");
    }
    const dateProblem = birthDateProblem(dateParam, param("date_zone"));
    if (dateProblem) return badRequest(c, dateProblem);
    ownerCompatibility = numberCompatibility(result.root, dateParam);
  }
  return c.json({
    data: localizeCalcValues(
      {
        ...result,
        owner_compatibility: ownerCompatibility,
        interpretation: interp(calculatorLang(param)).interpretRoot(
          result.root,
          calculatorLang(param) === "hi" ? "नाम अंक" : "Name root",
        ),
        engine_version: ENGINE_VERSION,
      },
      calculatorLang(param),
    ),
  });
});

/** GET /calculators/age?date=&[now=] — exact age with totals + next birthday. */
registerCalculator(calculatorsQuickRoute, "/calculators/age", (c, param) => {
  const date = requireDate(param);
  if (!date) return badRequest(c, "date must be a valid YYYY-MM-DD calendar date");
  const dateProblem = birthDateProblem(date, param("date_zone"));
  if (dateProblem) return badRequest(c, dateProblem);
  const now = param("now") ?? civilDateInZone(new Date(), param("date_zone") ?? "UTC");
  if (!DATE_Q_RE.test(now) || !isCalendarDate(now)) {
    return badRequest(c, "now must be a valid YYYY-MM-DD calendar date");
  }
  if (now < date) return badRequest(c, "now must not be before the birth date");
  const result = ageOn(date, now);
  return c.json({ data: { ...result, engine_version: ENGINE_VERSION }, meta: { as_of: now } });
});

// ---------------------------------------------------------------------------
// Name games (for fun)
// ---------------------------------------------------------------------------

function twoNames(param: CalculatorParam): { a: string; b: string } | null {
  const a = requireName(param, "a");
  const b = requireName(param, "b");
  return a && b ? { a, b } : null;
}

registerCalculator(calculatorsQuickRoute, "/calculators/name-compatibility", (c, param) => {
  const names = twoNames(param);
  if (!names) return badRequest(c, "a and b names must be 1–60 letters each");
  const lang = calculatorLang(param);
  return c.json({
    data: localizeCalcValues(
      { ...nameCompatibility(names.a, names.b), for_fun: true, engine_version: ENGINE_VERSION },
      lang,
    ),
    meta: FOR_FUN_META,
  });
});

registerCalculator(calculatorsQuickRoute, "/calculators/flames", (c, param) => {
  const names = twoNames(param);
  if (!names) return badRequest(c, "a and b names must be 1–60 letters each");
  return c.json({
    data: { ...flames(names.a, names.b), for_fun: true, engine_version: ENGINE_VERSION },
    meta: FOR_FUN_META,
  });
});

registerCalculator(calculatorsQuickRoute, "/calculators/love", (c, param) => {
  const names = twoNames(param);
  if (!names) return badRequest(c, "a and b names must be 1–60 letters each");
  return c.json({
    data: { ...loveCompatibility(names.a, names.b), for_fun: true, engine_version: ENGINE_VERSION },
    meta: FOR_FUN_META,
  });
});

registerCalculator(calculatorsQuickRoute, "/calculators/friendship", (c, param) => {
  const names = twoNames(param);
  if (!names) return badRequest(c, "a and b names must be 1–60 letters each");
  return c.json({
    data: {
      ...friendshipCompatibility(names.a, names.b),
      for_fun: true,
      engine_version: ENGINE_VERSION,
    },
    meta: FOR_FUN_META,
  });
});
