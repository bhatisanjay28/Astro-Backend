import { Hono } from "hono";
import type { AppEnv } from "../../env";
import {
  composeEclipsesPayload,
  composeMoonSignPayload,
  composePlanetPayload,
  composeSadeSatiPayload,
  composeYearPayload,
} from "../../transit/compose";
import { generateYearEvents } from "../../transit/generator";
import { getEdition, getSnapshot, resolveCurrentEdition } from "../../transit/repository";
import { buildIcs } from "../../transit/serialize";

const VALID_PLANETS = new Set([
  "sun",
  "moon",
  "mars",
  "mercury",
  "jupiter",
  "venus",
  "saturn",
  "rahu",
  "ketu",
]);
const VALID_SIGNS = new Set([
  "aries",
  "taurus",
  "gemini",
  "cancer",
  "leo",
  "virgo",
  "libra",
  "scorpio",
  "sagittarius",
  "capricorn",
  "aquarius",
  "pisces",
]);

export const transitRoute = new Hono<AppEnv>();

transitRoute.get("/transit/editions", async (c) => {
  const resolved = await resolveCurrentEdition(c.env);
  return c.json({ data: resolved });
});

async function resolveYear(c: any): Promise<number | null> {
  const raw = c.req.param("year");
  if (raw === "current") return (await resolveCurrentEdition(c.env)).year;
  const y = Number(raw);
  if (!Number.isInteger(y)) return null;
  return y;
}

transitRoute.get("/transit/editions/:year", async (c) => {
  const year = await resolveYear(c);
  if (year === null)
    return c.json({ error: { code: "validation_error", message: "Invalid edition year" } }, 400);
  const edition = await getEdition(c.env, year);
  if (!edition || edition.status !== "published")
    return c.json({ error: { code: "not_found", message: "Edition not found" } }, 404);
  const lang = c.req.query("lang") === "hi" ? "hi" : "en";
  const snap = await getSnapshot(c.env, year, lang, edition.published_revision);
  if (!snap) return c.json({ error: { code: "not_found", message: "Snapshot not found" } }, 404);
  return c.json({ data: snap.payload });
});

transitRoute.get("/transit/editions/:year/events", async (c) => {
  const year = await resolveYear(c);
  if (year === null)
    return c.json({ error: { code: "validation_error", message: "Invalid edition year" } }, 400);
  const edition = await getEdition(c.env, year);
  if (!edition || edition.status !== "published")
    return c.json({ error: { code: "not_found", message: "Edition not found" } }, 404);
  const events = generateYearEvents(year);
  return c.json({
    data: {
      year,
      events: events.map((e) => ({
        id: e.id,
        kind: e.kind,
        planet: e.planet,
        start_utc: e.startUtc.toISOString(),
        end_utc: e.endUtc?.toISOString() ?? null,
        public_payload: e.publicPayload,
      })),
    },
  });
});

transitRoute.get("/transit/editions/:year/planets/:planet", async (c) => {
  const year = await resolveYear(c);
  const planet = c.req.param("planet");
  if (year === null)
    return c.json({ error: { code: "validation_error", message: "Invalid edition year" } }, 400);
  if (!VALID_PLANETS.has(planet))
    return c.json({ error: { code: "validation_error", message: "Invalid planet" } }, 400);
  const edition = await getEdition(c.env, year);
  if (!edition || edition.status !== "published")
    return c.json({ error: { code: "not_found", message: "Edition not found" } }, 404);
  const lang = c.req.query("lang") === "hi" ? "hi" : "en";
  const events = generateYearEvents(year);
  return c.json({
    data: composePlanetPayload(
      year,
      lang,
      planet,
      events.map((e) => ({
        id: e.id,
        kind: e.kind,
        planet: e.planet,
        start_utc: e.startUtc.toISOString(),
        end_utc: e.endUtc?.toISOString() ?? null,
        public_payload: e.publicPayload,
      })),
    ),
  });
});

transitRoute.get("/transit/editions/:year/moon-signs/:sign", async (c) => {
  const year = await resolveYear(c);
  const sign = c.req.param("sign").toLowerCase();
  if (year === null)
    return c.json({ error: { code: "validation_error", message: "Invalid edition year" } }, 400);
  if (!VALID_SIGNS.has(sign))
    return c.json({ error: { code: "validation_error", message: "Invalid sign" } }, 400);
  const edition = await getEdition(c.env, year);
  if (!edition || edition.status !== "published")
    return c.json({ error: { code: "not_found", message: "Edition not found" } }, 404);
  const lang = c.req.query("lang") === "hi" ? "hi" : "en";
  return c.json({ data: composeMoonSignPayload(year, lang, sign, []) });
});

transitRoute.get("/transit/editions/:year/sade-sati", async (c) => {
  const year = await resolveYear(c);
  if (year === null)
    return c.json({ error: { code: "validation_error", message: "Invalid edition year" } }, 400);
  const edition = await getEdition(c.env, year);
  if (!edition || edition.status !== "published")
    return c.json({ error: { code: "not_found", message: "Edition not found" } }, 404);
  const lang = c.req.query("lang") === "hi" ? "hi" : "en";
  return c.json({ data: composeSadeSatiPayload(year, lang) });
});

transitRoute.get("/transit/editions/:year/eclipses", async (c) => {
  const year = await resolveYear(c);
  if (year === null)
    return c.json({ error: { code: "validation_error", message: "Invalid edition year" } }, 400);
  const edition = await getEdition(c.env, year);
  if (!edition || edition.status !== "published")
    return c.json({ error: { code: "not_found", message: "Edition not found" } }, 404);
  const lang = c.req.query("lang") === "hi" ? "hi" : "en";
  const events = generateYearEvents(year);
  return c.json({
    data: composeEclipsesPayload(
      year,
      lang,
      events.map((e) => ({
        id: e.id,
        kind: e.kind,
        planet: e.planet,
        start_utc: e.startUtc.toISOString(),
        end_utc: e.endUtc?.toISOString() ?? null,
        public_payload: e.publicPayload,
      })),
    ),
  });
});

transitRoute.get("/transit/editions/:year/calendar.ics", async (c) => {
  const year = await resolveYear(c);
  if (year === null)
    return c.json({ error: { code: "validation_error", message: "Invalid edition year" } }, 400);
  const edition = await getEdition(c.env, year);
  if (!edition || edition.status !== "published")
    return c.json({ error: { code: "not_found", message: "Edition not found" } }, 404);
  const events = generateYearEvents(year);
  const ics = buildIcs(
    year,
    events.map((e) => ({
      id: e.id,
      kind: e.kind,
      planet: e.planet,
      startUtc: e.startUtc.toISOString(),
      endUtc: e.endUtc?.toISOString() ?? null,
    })),
    c.req.query("lang") === "hi" ? "hi" : "en",
  );
  c.header("Content-Type", "text/calendar; charset=utf-8");
  c.header("Content-Disposition", `attachment; filename="gochar-${year}.ics"`);
  return c.text(ics);
});
