import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { HOROSCOPE_SIGNS } from "../../horoscope/rules";
import {
  calendarCacheKey,
  calendarFilename,
  calendarSelection,
  type PublicEvent,
  selectCalendarEvents,
} from "../../transit/calendar";
import { formatIstIso, localizedDate, planetLabel } from "../../transit/compose";
import { TRANSIT_PLANETS } from "../../transit/constants";
import {
  initialStates,
  planetEffects,
  type ReadingPeriod,
  readingPeriods,
} from "../../transit/projections";
import {
  getSnapshot,
  type Locale,
  type Row,
  resolveCurrentEdition,
  TransitDataError,
} from "../../transit/repository";
import { buildIcs } from "../../transit/serialize";

export const transitRoute = new Hono<AppEnv>();
const validPlanets = new Set<string>(TRANSIT_PLANETS),
  validSigns = new Set<string>(HOROSCOPE_SIGNS);
function language(value: string | undefined): Locale {
  if (value && value !== "en" && value !== "hi") throw new TransitDataError("invalid_locale", 400);
  return value === "hi" ? "hi" : "en";
}
function integer(value: string | undefined, fallback: number, min: number, max: number) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!/^\d+$/.test(value) || n < min || n > max) throw new TransitDataError("invalid_filter", 400);
  return n;
}

transitRoute.onError((error, c) => {
  const status = error instanceof TransitDataError ? error.status : 503;
  c.header("Cache-Control", "no-store");
  return c.json(
    {
      error: {
        code:
          status === 400
            ? "validation_error"
            : status === 404
              ? "not_found"
              : "service_unavailable",
        message:
          status === 400
            ? "Invalid transit request"
            : status === 404
              ? "Edition unavailable"
              : "Transit data temporarily unavailable",
      },
    },
    status === 400 ? 400 : status === 404 ? 404 : 503,
  );
});
transitRoute.use("/transit/*", async (c, next) => {
  if (c.env.ENV === "production" && c.env.GOCHAR_PUBLIC_ENABLED !== "true") {
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        error: { code: "service_unavailable", message: "Transit edition temporarily unavailable" },
      },
      503,
    );
  }
  await next();
  const tag = c.res.headers.get("ETag");
  if (c.res.status === 200 && tag && c.req.header("If-None-Match") === tag) {
    c.res = new Response(null, { status: 304, headers: c.res.headers });
  }
});
transitRoute.get("/transit/editions", async (c) => {
  language(c.req.query("lang"));
  const data = await resolveCurrentEdition(c.env);
  c.header("Cache-Control", "public, max-age=0, s-maxage=30");
  return c.json({ data });
});

async function load(
  env: AppEnv["Bindings"],
  raw: string,
  lang: Locale,
  sign?: string,
  projection?: "initial" | "periods",
) {
  if (raw !== "current" && !/^\d{4}$/.test(raw)) throw new TransitDataError("invalid_year", 400);
  const resolution = await resolveCurrentEdition(env),
    year = raw === "current" ? resolution.year : Number(raw);
  const edition = resolution.editions.find((e) => e.year === year);
  if (!edition || !year || !edition.revision) throw new TransitDataError("edition_not_found", 404);
  const snap = await getSnapshot(env, year, lang, edition.revision, sign, projection);
  if (!snap) throw new TransitDataError("snapshot_unavailable", 503);
  const payload = snap.payload;
  const shared = {
    year,
    lang,
    revision: snap.revision,
    edition: {
      year,
      is_fallback: resolution.isFallback && year === resolution.year,
      archive: edition.isArchive,
    },
    copy: payload.copy,
    edition_copy: payload.edition_copy,
    planet_labels: payload.planet_labels,
    sign_labels: payload.sign_labels,
    meta: payload.meta,
    publishedYears: resolution.publishedYears,
  };
  return {
    shared,
    events: payload.events as PublicEvent[],
    reading: payload.reading as Row | undefined,
    initial: payload.initial_period as ReadingPeriod | undefined,
    ariesPeriods: (payload.aries_periods ?? []) as ReadingPeriod[],
    saturn: payload.saturn,
    snap,
    cacheRevision:
      snap.revision + "-" + resolution.targetYear + "-" + resolution.publishedYears.join("."),
  };
}
function cache(
  c: { header: (k: string, v: string) => void },
  revision: string,
  lang: Locale,
  section: string,
) {
  c.header("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=60");
  c.header("ETag", '"' + revision + "-" + lang + "-" + section + '"');
}
transitRoute.get("/transit/editions/:year", async (c) => {
  const lang = language(c.req.query("lang"));
  const result = await load(c.env, c.req.param("year"), lang, undefined, "initial");
  cache(c, result.cacheRevision, lang, "overview-v2");
  return c.json({
    data: {
      ...result.shared,
      events: result.events.filter((e) => e.annual),
      saturn: result.saturn,
      initial_states: initialStates(result.initial),
    },
  });
});
transitRoute.get("/transit/editions/:year/events", async (c) => {
  const lang = language(c.req.query("lang"));
  const result = await load(c.env, c.req.param("year"), lang);
  const planet = c.req.query("planet"),
    kind = c.req.query("kind"),
    scope = c.req.query("scope");
  if (
    (planet && !validPlanets.has(planet)) ||
    (kind &&
      !["sign_ingress", "nakshatra_ingress", "station", "combustion", "eclipse"].includes(kind)) ||
    (scope && scope !== "all" && scope !== "annual")
  )
    throw new TransitDataError("invalid_filter", 400);
  const month = integer(c.req.query("month"), 0, 1, 12),
    page = integer(c.req.query("page"), 1, 1, 10000),
    limit = integer(c.req.query("limit"), 100, 1, 100);
  const start = Date.UTC(result.shared.year, month - 1, 1) - 19_800_000,
    end = Date.UTC(result.shared.year, month, 1) - 19_800_000;
  const events = result.events.filter(
    (e) =>
      (scope === "all" || planet === "moon" || e.annual) &&
      (!planet || e.planet === planet) &&
      (!kind || e.kind === kind) &&
      (!month ||
        (Date.parse(e.start_utc) < end &&
          (e.end_utc ? Date.parse(e.end_utc) > start : Date.parse(e.start_utc) >= start))),
  );
  cache(
    c,
    result.cacheRevision,
    lang,
    ["events", planet ?? "", kind ?? "", scope ?? "", month, page, limit].join("-"),
  );
  return c.json({
    data: {
      year: result.shared.year,
      revision: result.snap.revision,
      total: events.length,
      page,
      limit,
      events: events.slice((page - 1) * limit, page * limit),
    },
  });
});
transitRoute.get("/transit/editions/:year/planets/:planet", async (c) => {
  const planet = c.req.param("planet");
  if (!validPlanets.has(planet)) throw new TransitDataError("invalid_planet", 400);
  const lang = language(c.req.query("lang")),
    result = await load(c.env, c.req.param("year"), lang, undefined, "periods");
  const states = initialStates(result.ariesPeriods[0]);
  cache(c, result.cacheRevision, lang, "planet-v2-" + planet);
  return c.json({
    data: {
      ...result.shared,
      planet,
      events: result.events.filter((e) => e.planet === planet),
      initial_state: states[planet],
      initial_states: states,
      sign_effects: planetEffects(planet, result.ariesPeriods),
    },
  });
});
transitRoute.get("/transit/editions/:year/moon-signs/:sign", async (c) => {
  const sign = c.req.param("sign");
  if (!validSigns.has(sign)) throw new TransitDataError("invalid_sign", 400);
  const lang = language(c.req.query("lang")),
    result = await load(c.env, c.req.param("year"), lang, sign);
  cache(c, result.cacheRevision, lang, "sign-" + sign);
  return c.json({
    data: {
      ...result.shared,
      sign,
      reading: result.reading,
      saturn: result.saturn,
      events: result.events.filter((e) => e.annual),
    },
  });
});
transitRoute.get("/transit/editions/:year/sade-sati", async (c) => {
  const lang = language(c.req.query("lang")),
    result = await load(c.env, c.req.param("year"), lang);
  cache(c, result.cacheRevision, lang, "sade-sati");
  return c.json({
    data: {
      ...result.shared,
      saturn: result.saturn,
      events: result.events.filter((e) => e.planet === "saturn"),
    },
  });
});
transitRoute.get("/transit/editions/:year/eclipses", async (c) => {
  const lang = language(c.req.query("lang")),
    result = await load(c.env, c.req.param("year"), lang);
  cache(c, result.cacheRevision, lang, "eclipses");
  return c.json({
    data: { ...result.shared, events: result.events.filter((e) => e.kind === "eclipse") },
  });
});
transitRoute.get("/transit/editions/:year/calendar.ics", async (c) => {
  const lang = language(c.req.query("lang")),
    selection = calendarSelection(new URL(c.req.url).searchParams);
  const format = c.req.query("format") ?? "ics";
  if (!["ics", "count", "summary"].includes(format))
    throw new TransitDataError("invalid_calendar_format", 400);
  const result = await load(
    c.env,
    c.req.param("year"),
    lang,
    selection.sign,
    selection.sign ? undefined : "initial",
  );
  const periods = readingPeriods(result.reading);
  const initial = selection.sign
    ? initialStates(periods[0], selection.sign)
    : initialStates(result.initial);
  const events = selectCalendarEvents(
    result.shared.year,
    lang,
    selection,
    result.events,
    periods,
    (result.saturn ?? []) as Row[],
    initial,
    result.shared.copy as Record<string, string>,
  );
  const filename = calendarFilename(result.shared.year, lang, selection);
  cache(c, result.cacheRevision, lang, "calendar-" + format + "-" + calendarCacheKey(selection));
  const details = {
    year: result.shared.year,
    revision: result.shared.revision,
    lang,
    scope: selection.scope,
    planet: selection.planet,
    sign: selection.sign,
    types: selection.types,
    total: events.length,
    filename,
  };
  if (format === "count") return c.json({ data: details });
  if (format === "summary") {
    const originals = new Map(result.events.map((event) => [event.id, event]));
    return c.json({
      data: {
        ...details,
        events: events.map((event) => {
          const original = originals.get(event.id);
          return (
            original ?? {
              id: event.id,
              kind: event.kind,
              planet: event.planet,
              annual: true,
              start_utc: event.startUtc,
              end_utc: event.endUtc ?? null,
              start_ist: formatIstIso(event.startUtc),
              end_ist: event.endUtc ? formatIstIso(event.endUtc) : null,
              date_label: localizedDate(event.startUtc, lang),
              end_label: event.endUtc ? localizedDate(event.endUtc, lang) : null,
              label: event.label,
              detail: event.description ?? "",
              planet_label: planetLabel(event.planet, lang),
              facts: {},
            }
          );
        }),
      },
    });
  }
  c.header("Content-Type", "text/calendar; charset=utf-8");
  c.header("Content-Disposition", 'attachment; filename="' + filename + '"');
  const scopeLabel = selection.planet
    ? planetLabel(selection.planet, lang)
    : selection.sign
      ? (result.shared.sign_labels as Record<string, string>)[selection.sign]
      : selection.scope === "sade-sati"
        ? lang === "hi"
          ? "साढ़े साती और ढैया"
          : "Sade Sati and Dhaiya"
        : selection.scope === "eclipses"
          ? lang === "hi"
            ? "ग्रहण"
            : "Eclipses"
          : "";
  const calendarName = [
    lang === "hi" ? "ग्रह गोचर" : "Planetary Transit",
    result.shared.year,
    scopeLabel,
  ]
    .filter(Boolean)
    .join(" · ");
  return c.body(buildIcs(result.shared.year, events, lang, result.snap.created_at, calendarName));
});
