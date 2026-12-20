import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { classifyDirection, parseCheck, parseDirection, parseRelease } from "../../engine/vastu";
import { type AreaRow, allowedAreas, evaluateAreas, planCheckInput } from "../../engine/vastu-area";
import type { AppEnv } from "../../env";
import { rest, supabaseCreds } from "../../lib/supabase";

export const vastuRoute = new Hono<AppEnv>();

vastuRoute.use("/vastu/*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
vastuRoute.use(
  "/vastu/*",
  bodyLimit({
    maxSize: 64 * 1024,
    onError: (c) =>
      c.json(
        { error: { code: "payload_too_large", message: "Vastu request exceeds 64 KiB." } },
        413,
      ),
  }),
);

vastuRoute.post("/vastu/direction", async (c) => {
  const input = parseDirection(await c.req.json().catch(() => null));
  if (!input)
    return c.json(
      { error: { code: "validation_error", message: "Invalid direction measurement." } },
      400,
    );
  return c.json({ data: classifyDirection(input) });
});

vastuRoute.post("/vastu/evaluate", async (c) => {
  const raw = await c.req.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return c.json({ error: { code: "validation_error", message: "Invalid property input." } }, 400);
  }
  const creds = supabaseCreds(c);
  if (!creds)
    return c.json(
      {
        error: {
          code: "service_unavailable",
          message: "No published Vastu rule release is available.",
        },
      },
      503,
    );
  // Pointer + immutable snapshot in one REST query. Never fall back to draft rules.
  const response = await rest(
    creds,
    "vastu_active_release?singleton=eq.true&select=vastu_releases(snapshot)&limit=1",
  ).catch(() => null);
  if (!response?.ok)
    return c.json(
      { error: { code: "service_unavailable", message: "Vastu rule release is unavailable." } },
      503,
    );
  const rows = (await response.json().catch(() => null)) as Array<{
    vastu_releases?: { snapshot?: unknown };
  }> | null;
  const release = parseRelease(rows?.[0]?.vastu_releases?.snapshot);
  if (!release)
    return c.json(
      {
        error: {
          code: "service_unavailable",
          message: "No published Vastu rule release is available.",
        },
      },
      503,
    );
  const record = raw as Record<string, unknown>;
  const input = parseCheck(record.plan === undefined ? raw : planCheckInput(record), release);
  if (!input)
    return c.json(
      { error: { code: "validation_error", message: "Invalid property, floor or room input." } },
      400,
    );
  const areasResponse = await rest(
    creds,
    `vastu_area_catalog?enabled=eq.true&property_type=eq.${input.property_type}&select=*`,
  ).catch(() => null);
  if (!areasResponse?.ok)
    return c.json(
      { error: { code: "service_unavailable", message: "Area catalogue unavailable." } },
      503,
    );
  const areas = (await areasResponse.json()) as AreaRow[];
  if (!allowedAreas(input, areas))
    return c.json(
      {
        error: {
          code: "validation_error",
          message: "Area is not available for this property or scope.",
        },
      },
      400,
    );
  return c.json({ data: evaluateAreas(input, release, areas) });
});

vastuRoute.get("/vastu/pages/:slug", async (c) => {
  const slug = c.req.param("slug");
  const lang = c.req.query("lang") ?? "en";
  if (!/^[a-z][a-z0-9-]{0,62}$/.test(slug) || !["en", "hi"].includes(lang))
    return c.json(
      { error: { code: "validation_error", message: "Invalid page or language." } },
      400,
    );
  const creds = supabaseCreds(c);
  if (!creds)
    return c.json(
      { error: { code: "service_unavailable", message: "Vastu content is unavailable." } },
      503,
    );
  const response = await rest(
    creds,
    `vastu_pages?slug=eq.${slug}&lang=eq.${lang}&status=eq.published&select=slug,lang,title,description,sections&limit=1`,
  ).catch(() => null);
  if (!response?.ok)
    return c.json(
      { error: { code: "service_unavailable", message: "Vastu content is unavailable." } },
      503,
    );
  const result = (await response.json().catch(() => null)) as Record<string, unknown>[] | null;
  if (slug === "room-guide" && result?.[0]) {
    const areasResponse = await rest(
      creds,
      "vastu_area_catalog?enabled=eq.true&select=*&order=property_type,sort_order",
    ).catch(() => null);
    if (!areasResponse?.ok)
      return c.json(
        { error: { code: "service_unavailable", message: "Area guide unavailable." } },
        503,
      );
    const areas = (await areasResponse.json()) as AreaRow[];
    result[0].title = lang === "hi" ? "वास्तु क्षेत्र मार्गदर्शिका" : "Vastu area guide";
    result[0].sections = areas.map((a) => ({
      property_type: a.property_type,
      title: lang === "hi" ? a.label_hi : a.label_en,
      text: lang === "hi" ? a.guidance_hi : a.guidance_en,
      status: a.status,
      school: a.school,
      remedy: lang === "hi" ? a.remedy_hi : a.remedy_en,
      sources: a.source_refs,
      ...(a.status === "VERIFIED"
        ? {
            recommendation: {
              zones: a.directions,
              basis: a.school,
              remedy: lang === "hi" ? a.remedy_hi : a.remedy_en,
            },
          }
        : {}),
    }));
  }
  return result?.[0]
    ? c.json({ data: result[0] })
    : c.json({ error: { code: "not_found", message: "No published Vastu content." } }, 404);
});
vastuRoute.get("/vastu/catalog", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds)
    return c.json(
      { error: { code: "service_unavailable", message: "Vastu catalog is unavailable." } },
      503,
    );
  const [properties, spaces, areas] = await Promise.all([
    rest(
      creds,
      "vastu_property_types?enabled=eq.true&select=slug,parent_slug,label_en,label_hi,subtypes&order=sort_order",
    ).catch(() => null),
    rest(
      creds,
      "vastu_space_types?enabled=eq.true&select=slug,label_en,label_hi,safety_sensitive&order=slug",
    ).catch(() => null),
    rest(
      creds,
      "vastu_area_catalog?enabled=eq.true&select=property_type,space_type,label_en,label_hi,scopes,status,sort_order&order=sort_order",
    ).catch(() => null),
  ]);
  if (!properties?.ok || !spaces?.ok || !areas?.ok)
    return c.json(
      { error: { code: "service_unavailable", message: "Vastu catalog is unavailable." } },
      503,
    );
  return c.json({
    data: {
      property_types: await properties.json(),
      space_types: await spaces.json(),
      areas: await areas.json(),
    },
  });
});

vastuRoute.get("/vastu/release", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds)
    return c.json(
      { error: { code: "service_unavailable", message: "Vastu release is unavailable." } },
      503,
    );
  const response = await rest(
    creds,
    "vastu_active_release?singleton=eq.true&select=vastu_releases(snapshot)&limit=1",
  ).catch(() => null);
  if (!response?.ok)
    return c.json(
      { error: { code: "service_unavailable", message: "Vastu release is unavailable." } },
      503,
    );
  const result = (await response.json().catch(() => null)) as Array<{
    vastu_releases?: { snapshot?: unknown };
  }> | null;
  const release = parseRelease(result?.[0]?.vastu_releases?.snapshot);
  return release
    ? c.json({ data: { version: release.version } })
    : c.json({ error: { code: "not_found", message: "No active Vastu release." } }, 404);
});

