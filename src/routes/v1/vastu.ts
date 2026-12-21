import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { classifyDirection, parseCheck, parseDirection, parseRelease } from "../../engine/vastu";
import {
  type AreaRow,
  allowedAreas,
  areaRecommendation,
  evaluateAreas,
  planCheckInput,
  publicAreaDetail,
  publicAreaText,
  publicVastuText,
} from "../../engine/vastu-area";
import type { AppEnv } from "../../env";
import { rest, supabaseCreds } from "../../lib/supabase";

export const vastuRoute = new Hono<AppEnv>();

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const internalLink = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\/(?!\/)[a-zA-Z0-9/_?&=.#%-]*$/.test(value) &&
  !value.includes("//");

// Project only presentation fields. Private provenance can exist in stored sections
// and reports, but must never be included in a public JSON response.
function publicSections(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((section) => {
    if (!object(section) || !publicVastuText(section.title)) return [];
    const { title, text, href, diagram, diagram_alt, items, faq, links } = section;
    return [
      {
        title,
        text: publicVastuText(text) ? text : "",
        ...(internalLink(href) ? { href } : {}),
        ...(typeof diagram === "string" && /^[a-z0-9-]+$/.test(diagram) ? { diagram } : {}),
        ...(publicVastuText(diagram_alt) ? { diagram_alt } : {}),
        ...(Array.isArray(items) ? { items: items.filter(publicVastuText) } : {}),
        ...(Array.isArray(faq)
          ? {
              faq: faq.flatMap((item) =>
                object(item) && publicVastuText(item.question) && publicVastuText(item.answer)
                  ? [{ question: item.question, answer: item.answer }]
                  : [],
              ),
            }
          : {}),
        ...(Array.isArray(links)
          ? {
              links: links.flatMap((item) =>
                object(item) && publicVastuText(item.label) && internalLink(item.href)
                  ? [{ label: item.label, href: item.href }]
                  : [],
              ),
            }
          : {}),
      },
    ];
  });
}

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
  if (!/^[a-z][a-z0-9-]{0,62}$/.test(slug) || (lang !== "en" && lang !== "hi"))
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
  const stored = result?.[0];
  if (!stored)
    return c.json({ error: { code: "not_found", message: "No published Vastu content." } }, 404);
  const page = {
    slug,
    lang,
    title: publicVastuText(stored.title) ? stored.title : lang === "hi" ? "वास्तु" : "Vastu",
    description: publicVastuText(stored.description) ? stored.description : "",
    sections: publicSections(stored.sections),
  };
  if (slug === "room-guide") {
    const [areasResponse, releaseResponse] = await Promise.all([
      rest(
        creds,
        "vastu_area_catalog?enabled=eq.true&select=*&order=property_type,sort_order",
      ).catch(() => null),
      rest(
        creds,
        "vastu_active_release?singleton=eq.true&select=vastu_releases(snapshot)&limit=1",
      ).catch(() => null),
    ]);
    if (!areasResponse?.ok)
      return c.json(
        { error: { code: "service_unavailable", message: "Area guide unavailable." } },
        503,
      );
    const areas = (await areasResponse.json()) as AreaRow[];
    const releaseRows = releaseResponse?.ok
      ? ((await releaseResponse.json().catch(() => null)) as Array<{
          vastu_releases?: { snapshot?: unknown };
        }> | null)
      : null;
    const release = parseRelease(releaseRows?.[0]?.vastu_releases?.snapshot);
    const sections = areas.map((a) => {
      const title = lang === "hi" ? a.label_hi : a.label_en;
      const text = lang === "hi" ? a.guidance_hi : a.guidance_en;
      const remedy = lang === "hi" ? a.remedy_hi : a.remedy_en;
      const recommendation = areaRecommendation(a, release);
      return {
        property_type: a.property_type,
        space_type: a.space_type,
        title: publicVastuText(title) ? title : a.space_type,
        text: publicAreaText(text, !!recommendation) ? text : "",
        remedy: publicAreaText(remedy, !!recommendation) ? remedy : "",
        detail: publicAreaDetail(a, lang, !!recommendation),
        ...(recommendation
          ? { recommendation: { ...recommendation, remedy: publicVastuText(remedy) ? remedy : "" } }
          : {}),
      };
    });
    return c.json({ data: { ...page, sections } });
  }
  return c.json({ data: page });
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
      "vastu_area_catalog?enabled=eq.true&select=property_type,space_type,label_en,label_hi,scopes,sort_order&order=sort_order",
    ).catch(() => null),
  ]);
  if (!properties?.ok || !spaces?.ok || !areas?.ok)
    return c.json(
      { error: { code: "service_unavailable", message: "Vastu catalog is unavailable." } },
      503,
    );
  const catalogAreas = (await areas.json()) as AreaRow[];
  return c.json({
    data: {
      property_types: await properties.json(),
      space_types: await spaces.json(),
      areas: catalogAreas.map(
        ({ property_type, space_type, label_en, label_hi, scopes, sort_order }) => ({
          property_type,
          space_type,
          label_en,
          label_hi,
          scopes,
          sort_order,
        }),
      ),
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
