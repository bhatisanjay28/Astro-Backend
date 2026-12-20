import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  classifyDirection,
  evaluateCheck,
  parseCheck,
  parseDirection,
  parseRelease,
} from "../../engine/vastu";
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
  const input = parseCheck(raw, release);
  if (!input)
    return c.json(
      { error: { code: "validation_error", message: "Invalid property, floor or room input." } },
      400,
    );
  const guidanceResponse = await rest(
    creds,
    `vastu_pages?slug=eq.room-guide&lang=eq.${input.lang}&status=eq.published&select=sections&limit=1`,
  ).catch(() => null);
  const guidanceRows = guidanceResponse?.ok
    ? ((await guidanceResponse.json().catch(() => [])) as Array<{
        sections?: Array<{ space_type: string; text: string }>;
      }>)
    : [];
  const guidance = new Map(
    (guidanceRows[0]?.sections ?? []).map((section) => [section.space_type, section.text]),
  );
  const evaluation = evaluateCheck(input, release);
  return c.json({
    data: {
      ...evaluation,
      findings: evaluation.findings.map((finding) => ({
        ...finding,
        guidance: guidance.get(finding.space_type) ?? null,
      })),
    },
  });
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
  const result = (await response.json().catch(() => null)) as unknown[] | null;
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
  const [properties, spaces] = await Promise.all([
    rest(
      creds,
      "vastu_property_types?enabled=eq.true&select=slug,parent_slug,label_en,label_hi&order=sort_order",
    ).catch(() => null),
    rest(
      creds,
      "vastu_space_types?enabled=eq.true&select=slug,label_en,label_hi,safety_sensitive&order=slug",
    ).catch(() => null),
  ]);
  if (!properties?.ok || !spaces?.ok)
    return c.json(
      { error: { code: "service_unavailable", message: "Vastu catalog is unavailable." } },
      503,
    );
  return c.json({
    data: { property_types: await properties.json(), space_types: await spaces.json() },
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
