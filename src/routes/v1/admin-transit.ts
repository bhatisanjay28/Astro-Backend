import { Hono } from "hono";
import type { AppEnvWithAdmin } from "../../env";
import { requireCapability } from "../../lib/admin-auth";
import { writeAudit } from "../../lib/audit";
import { supabaseCreds } from "../../lib/supabase";
import { ensureCurrentAndNext } from "../../transit/ensure";
import { publishEdition } from "../../transit/publish";
import { listAlerts } from "../../transit/repository";

export const adminTransitRoute = new Hono<AppEnvWithAdmin>();

adminTransitRoute.get("/admin/transit/overview", requireCapability("transit.read"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds)
    return c.json(
      { error: { code: "service_unavailable", message: "Transit data unavailable" } },
      503,
    );
  const alerts = await listAlerts(c.env);
  return c.json({ data: { alerts } });
});

adminTransitRoute.post("/admin/transit/runs", requireCapability("transit.generate"), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const result = await ensureCurrentAndNext(c.env);
  await writeAudit(supabaseCreds(c)!, {
    actor: c.get("admin").userId,
    action: "transit.generate",
    entity: "transit_generation",
    details: {
      years: result.years,
      blocked: result.blocked,
      dry_run: (body as any)?.dry_run ?? false,
    },
  });
  return c.json({ data: result });
});

adminTransitRoute.post(
  "/admin/transit/editions/:year/publish",
  requireCapability("transit.publish"),
  async (c) => {
    const year = Number(c.req.param("year"));
    if (!Number.isInteger(year))
      return c.json({ error: { code: "validation_error", message: "Invalid year" } }, 400);
    const result = await publishEdition(c.env, year, c.get("admin").userId);
    if (!result.ok)
      return c.json(
        { error: { code: "publish_failed", message: (result.reasons || []).join(",") } },
        400,
      );
    const creds = supabaseCreds(c);
    if (creds)
      await writeAudit(creds, {
        actor: c.get("admin").userId,
        action: "transit.publish",
        entity: "transit_editions",
        entity_id: null,
        details: { year, revision: result.revision },
      });
    return c.json({ data: result });
  },
);
