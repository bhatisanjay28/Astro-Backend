import { Hono } from "hono";
import { civilDateInZone, isCivilDate } from "../../engine/civil-date";
import { findMuhurats, muhuratRangeDays } from "../../engine/muhurat";
import { dailyBrahmaMuhurta, muhuratAvoidances } from "../../engine/muhurat-daily";
import {
  MUHURAT_EVENT_TYPES,
  type MuhuratEventType,
  parseMuhuratRules,
} from "../../engine/muhurat-rules";
import { computePanchang, VedicDayUnavailable } from "../../engine/panchang";
import type { AppEnv } from "../../env";
import { parsePanchangLocation } from "../../lib/panchang-location";
import { rest, supabaseCreds } from "../../lib/supabase";

export const muhuratRoute = new Hono<AppEnv>();

muhuratRoute.get("/muhurat/today", (c) => {
  const { lat, lng, tz, date } = c.req.query();
  const location = parsePanchangLocation(lat, lng, tz);
  if (!location || (date !== undefined && !isCivilDate(date))) {
    return c.json(
      {
        error: {
          code: "validation_error",
          message: "Enter valid coordinates, IANA timezone and date",
        },
      },
      400,
    );
  }

  try {
    const p = computePanchang({
      date: date ?? civilDateInZone(new Date(), location.timezone),
      ...location,
    });
    const avoidances = Object.values(muhuratAvoidances(p)).flat();
    const choghadiya = [...p.choghadiya.day, ...p.choghadiya.night];
    const slots = choghadiya.map((slot) => ({
      ...slot,
      name: `Choghadiya: ${slot.name}`,
      name_hi: `चौघड़िया · ${slot.name_hi}`,
      verified: false,
      source: "https://www.drikpanchang.com/muhurat/choghadiya.html",
    }));
    const byStart = (a: { start: string }, b: { start: string }) => a.start.localeCompare(b.start);
    const abhijit = p.vaar.name === "Budhavara" ? [] : [p.abhijit];
    return c.json({
      data: {
        date: p.date,
        timezone: p.timezone,
        auspicious: [
          ...abhijit,
          ...dailyBrahmaMuhurta(p, location),
          ...slots.filter((s) => s.nature === "auspicious"),
        ].sort(byStart),
        inauspicious: [...avoidances, ...slots.filter((s) => s.nature === "inauspicious")].sort(
          byStart,
        ),
        vaar: p.vaar,
        engine_version: p.engine_version,
      },
      meta: { verified: false },
    });
  } catch (error) {
    if (!(error instanceof VedicDayUnavailable)) throw error;
    return c.json({ error: { code: "vedic_day_unavailable", message: error.message } }, 422);
  }
});

function invalid(message: string) {
  return { error: { code: "validation_error", message } };
}

const rulesUnavailable = {
  error: {
    code: "muhurat_rules_unavailable",
    message: "Muhurat rules are temporarily unavailable",
  },
};

muhuratRoute.post("/muhurat/find", async (c) => {
  let payload: unknown;
  try {
    payload = await c.req.json();
  } catch {
    return c.json(invalid("Body must be a JSON object"), 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return c.json(invalid("Body must be a JSON object"), 400);
  }
  const { event, from, to, lat, lng, tz } = payload as Record<string, unknown>;
  if (typeof event !== "string" || !MUHURAT_EVENT_TYPES.includes(event as MuhuratEventType)) {
    return c.json(invalid(`event must be one of: ${MUHURAT_EVENT_TYPES.join(", ")}`), 400);
  }
  const range = typeof from === "string" && typeof to === "string" ? muhuratRangeDays(from, to) : 0;
  if (typeof from !== "string" || typeof to !== "string" || range < 1 || range > 62) {
    return c.json(invalid("Enter a valid inclusive date range of 1 to 62 days"), 400);
  }
  const location =
    typeof lat === "number" && typeof lng === "number" && typeof tz === "string"
      ? parsePanchangLocation(String(lat), String(lng), tz)
      : null;
  if (!location) return c.json(invalid("Enter valid coordinates and IANA timezone"), 400);

  const creds = supabaseCreds(c);
  if (!creds) return c.json(rulesUnavailable, 503);
  const query = new URLSearchParams({
    event_type: `eq.${event}`,
    rule_name: "eq.calendar-screen-v1",
    is_active: "eq.true",
    select: "conditions",
    limit: "2",
  });
  let rules: ReturnType<typeof parseMuhuratRules>;
  let rulesReviewed = false;
  try {
    const response = await rest(creds, `muhurat_rules?${query}`);
    if (!response.ok) return c.json(rulesUnavailable, 503);
    const rows = (await response.json()) as Array<{
      conditions?: {
        review?: { reviewer?: string; date?: string; revision?: string };
        rules?: unknown;
      };
    }>;
    const profile = rows.length === 1 ? rows[0]?.conditions : undefined;
    rules = parseMuhuratRules(profile);
    const review = profile?.review;
    rulesReviewed = Boolean(
      review?.reviewer && review.date && isCivilDate(review.date) && review.revision === "db84c37",
    );
  } catch {
    return c.json(rulesUnavailable, 503);
  }
  if (!rules) return c.json(rulesUnavailable, 503);
  return c.json({
    data: findMuhurats({
      ...location,
      event: event as MuhuratEventType,
      from,
      to,
      rules,
      rulesReviewed,
    }),
  });
});
