import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppEnv } from "../../env";
import { sha256Hex } from "../../lib/audit";
import { rest, storage, supabaseCreds } from "../../lib/supabase";
import {
  hasAssignedPlanStaff,
  planHash,
  planMime,
  VASTU_MAX_PLAN_BYTES,
  VASTU_PLAN_BUCKET,
  vastuScannerReady,
} from "../../lib/vastu-upload";

export const vastuUploadRoute = new Hono<AppEnv>();
vastuUploadRoute.post(
  "/vastu/uploads",
  bodyLimit({
    maxSize: VASTU_MAX_PLAN_BYTES,
    onError: (c) =>
      c.json({ error: { code: "payload_too_large", message: "Plan exceeds 5 MiB." } }, 413),
  }),
  async (c) => {
    c.header("Cache-Control", "no-store");
    if (c.env?.VASTU_UPLOADS_ENABLED !== "true")
      return c.json(
        { error: { code: "service_unavailable", message: "Secure plan intake is not available." } },
        503,
      );
    const creds = supabaseCreds(c);
    if (!creds)
      return c.json(
        { error: { code: "service_unavailable", message: "Secure plan intake is not available." } },
        503,
      );
    if (c.req.header("X-Vastu-Consent") !== "vastu-plan-v2")
      return c.json(
        { error: { code: "consent_required", message: "Explicit plan consent is required." } },
        400,
      );
    const token = c.req.header("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (!token)
      return c.json(
        { error: { code: "unauthorized", message: "A valid upload invitation is required." } },
        401,
      );
    const hash = await sha256Hex(token);
    const now = new Date().toISOString();
    const lookup = await rest(
      creds,
      `vastu_plan_uploads?invite_hash=eq.${hash}&state=eq.invited&consumed_at=is.null&expires_at=gt.${encodeURIComponent(now)}&select=id,object_key,request_id,intake_channel&limit=1`,
    ).catch(() => null);
    if (!lookup?.ok)
      return c.json(
        { error: { code: "service_unavailable", message: "Upload service unavailable." } },
        503,
      );
    const found = (await lookup.json()) as Array<{
      id: string;
      object_key: string;
      request_id: string;
      intake_channel?: string;
    }>;
    const invite = found[0];
    if (!invite)
      return c.json(
        { error: { code: "invalid_invitation", message: "Invalid or expired upload invitation." } },
        403,
      );
    if (
      invite.intake_channel !== "public_enquiry" &&
      !(await hasAssignedPlanStaff(creds, invite.request_id))
    )
      return c.json(
        {
          error: {
            code: "invalid_invitation",
            message: "This invitation is no longer active. Request a new invitation.",
          },
        },
        403,
      );
    if (!(await vastuScannerReady(creds)))
      return c.json(
        {
          error: {
            code: "service_unavailable",
            message: "Secure plan scanning is temporarily unavailable.",
          },
        },
        503,
      );
    const body = await c.req.arrayBuffer();
    const mime = planMime(new Uint8Array(body));
    if (!mime || c.req.header("Content-Type") !== mime)
      return c.json(
        {
          error: {
            code: "unsupported_file",
            message: "Upload a JPEG or PNG plan (maximum 5 MiB).",
          },
        },
        415,
      );
    const metadata = {
      state: "uploading",
      consumed_at: now,
      consent_at: now,
      notice_version: "vastu-plan-v2",
      mime,
      size_bytes: body.byteLength,
      sha256: await planHash(body),
      retention_until: new Date(Date.now() + 30 * 86400000).toISOString(),
    };
    const claim = await rest(
      creds,
      `vastu_plan_uploads?id=eq.${invite.id}&state=eq.invited&consumed_at=is.null&expires_at=gt.${encodeURIComponent(now)}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(metadata),
      },
    ).catch(() => null);
    if (!claim?.ok)
      return c.json(
        { error: { code: "service_unavailable", message: "Upload service unavailable." } },
        503,
      );
    const claimed = (await claim.json()) as unknown[];
    if (!claimed.length)
      return c.json(
        {
          error: {
            code: "invalid_invitation",
            message: "Upload invitation has already been used.",
          },
        },
        409,
      );
    const object = await storage(
      creds,
      `object/${VASTU_PLAN_BUCKET}/${invite.object_key.split("/").map(encodeURIComponent).join("/")}`,
      {
        method: "POST",
        headers: { "Content-Type": mime, "x-upsert": "false" },
        body,
      },
    ).catch(() => null);
    if (!object?.ok) {
      await rest(creds, `vastu_plan_uploads?id=eq.${invite.id}&state=eq.uploading`, {
        method: "PATCH",
        body: JSON.stringify({ state: "rejected" }),
      }).catch(() => null);
      return c.json(
        {
          error: {
            code: "service_unavailable",
            message: "Plan could not be stored. Request a new invitation.",
          },
        },
        503,
      );
    }
    const accepted = await rest(creds, `vastu_plan_uploads?id=eq.${invite.id}&state=eq.uploading`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ state: "quarantine" }),
    }).catch(() => null);
    if (!accepted?.ok || !((await accepted.json()) as unknown[]).length)
      return c.json(
        {
          error: {
            code: "service_unavailable",
            message: "Plan status is unavailable; contact support.",
          },
        },
        503,
      );
    // Only a separate trusted scanner may transition quarantine to clean. The
    // upload response does not include a URL or imply that the file was scanned.
    return c.json({ data: { id: invite.id, state: "quarantine" } }, 201);
  },
);

