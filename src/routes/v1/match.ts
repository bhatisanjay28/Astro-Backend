/**
 * POST /api/v1/kundli/match — Epic 4.1 (uses the Epic 1.8 Ashtakoota engine).
 *
 * Body: { boy: {date,time,lat,lng,tz,time_disambiguation?}, girl: {same}, options? } — engine
 * options strict-validated (Epic 1.9).
 *
 * PRIVACY (PRD §10): birth details are processed for this calculation without
 * application storage. Ashtakoota/Manglik responses carry `verified: false` pending
 * Jyotishi review (P11).
 */
import { Hono } from "hono";
import { ashtakoota, ENGINE_VERSION, engineConfigProblems, manglik } from "../../engine";
import type { AppEnv } from "../../env";
import { type BirthValidation, validateBirth } from "../../lib/birth";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateMatchBirth(value: unknown): BirthValidation {
  if (!isRecord(value)) {
    return { ok: false, message: "birth details object is required" };
  }
  if (typeof value.time !== "string") {
    return { ok: false, message: "birth time is required in HH:mm (24h)" };
  }
  return validateBirth(value);
}

export const matchRoute = new Hono<AppEnv>();

matchRoute.post("/kundli/match", async (c) => {
  c.header("Cache-Control", "no-store");
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: { code: "validation_error", message: "Body must be JSON" } }, 400);
  }
  if (!isRecord(body)) {
    return c.json(
      { error: { code: "validation_error", message: "Body must be a JSON object" } },
      400,
    );
  }
  const { options } = body;
  if (options !== undefined && !isRecord(options)) {
    return c.json(
      { error: { code: "validation_error", message: "options must be an object" } },
      400,
    );
  }

  const optionProblems = engineConfigProblems(options);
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

  const boyBirth = validateMatchBirth(body.boy);
  if (!boyBirth.ok) {
    return c.json(
      {
        error: {
          code: "validation_error",
          message: `boy: ${boyBirth.message}`,
          details: boyBirth.reason ? { person: "boy", reason: boyBirth.reason } : undefined,
        },
      },
      400,
    );
  }
  const girlBirth = validateMatchBirth(body.girl);
  if (!girlBirth.ok) {
    return c.json(
      {
        error: {
          code: "validation_error",
          message: `girl: ${girlBirth.message}`,
          details: girlBirth.reason ? { person: "girl", reason: girlBirth.reason } : undefined,
        },
      },
      400,
    );
  }

  try {
    const boyInput = {
      datetime: boyBirth.instant,
      latitude: boyBirth.spec.lat,
      longitude: boyBirth.spec.lng,
    };
    const girlInput = {
      datetime: girlBirth.instant,
      latitude: girlBirth.spec.lat,
      longitude: girlBirth.spec.lng,
    };

    const ashtakootaResult = ashtakoota(boyInput, girlInput);
    const manglikBoy = manglik(boyInput);
    const manglikGirl = manglik(girlInput);

    // is_manglik is the result after applying the individual cancellation rule.
    const activeManglikCount = Number(manglikBoy.is_manglik) + Number(manglikGirl.is_manglik);
    let manglik_note: string;
    if (activeManglikCount === 2) {
      manglik_note =
        "Both charts have an uncancelled Manglik placement. This matching tradition treats the two placements as balancing.";
    } else if (activeManglikCount === 1) {
      manglik_note = "One chart has an uncancelled Manglik placement under the selected rules.";
    } else {
      manglik_note = "Neither chart has an uncancelled Manglik placement under the selected rules.";
    }

    return c.json({
      data: {
        ashtakoota: {
          boy: ashtakootaResult.boy,
          girl: ashtakootaResult.girl,
          kootas: ashtakootaResult.kootas,
          total: ashtakootaResult.total,
          max: ashtakootaResult.max,
          threshold: ashtakootaResult.threshold,
          acceptable: ashtakootaResult.acceptable,
          verified: ashtakootaResult.verified,
        },
        manglik: { boy: manglikBoy, girl: manglikGirl, note: manglik_note },
        engine_version: ENGINE_VERSION,
      },
      meta: {
        consent_note:
          "Birth details are used to calculate this request and are not stored by the application.",
        verification_note:
          "This report uses the documented Vyotish Ashtakoota and Manglik rules. Scoring and cancellation rules vary across traditions. Specialist review is pending (P11).",
      },
    });
  } catch {
    console.error("[kundli/match] Match computation failed");
    return c.json({ error: { code: "internal_error", message: "Match computation failed" } }, 500);
  }
});
