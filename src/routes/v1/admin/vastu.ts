import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { parseRelease } from "../../../engine/vastu";
import { publicAreaText as publicAreaCopyText } from "../../../engine/vastu-area";
import type { AppEnv, AppEnvWithAdmin } from "../../../env";
import { requireCapability } from "../../../lib/admin-auth";
import { sha256Hex, writeAudit } from "../../../lib/audit";
import { rest, type SupabaseCreds, storage, supabaseCreds } from "../../../lib/supabase";
import {
  eligibleVastuExpert,
  hasAssignedPlanStaff,
  planInvitationToken,
  VASTU_PLAN_BUCKET,
  vastuScannerReady,
} from "../../../lib/vastu-upload";

type Row = Record<string, unknown>;
type Ctx = Context<AppEnv & AppEnvWithAdmin>;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const id = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const string = (v: unknown, max = 4000): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;
const obj = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const int = (v: unknown, min = 1): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min;
const slug = (v: unknown): v is string => typeof v === "string" && /^[a-z][a-z0-9-]{0,62}$/.test(v);
const body = async (c: Ctx) => {
  const raw: unknown = await c.req.json().catch(() => null);
  return obj(raw) ? raw : null;
};
const error = (c: Ctx, code: string, message: string, status: 400 | 403 | 404 | 409 | 503) =>
  c.json({ error: { code, message } }, status);
const bad = (c: Ctx, message: string) => error(c, "validation_error", message, 400);
const unavailable = (c: Ctx) => error(c, "service_unavailable", "Vastu data is unavailable.", 503);
const conflict = (c: Ctx) =>
  error(c, "conflict", "The selected revision or release has changed.", 409);
const missing = (c: Ctx) => error(c, "not_found", "Vastu record not found.", 404);

async function rows(creds: SupabaseCreds, path: string, init?: RequestInit): Promise<Row[] | null> {
  const response = await rest(creds, path, init).catch(() => null);
  if (!response?.ok) return null;
  const data: unknown = await response.json().catch(() => null);
  return Array.isArray(data) && data.every(obj) ? data : null;
}
const write = (method: "POST" | "PATCH", data: Row): RequestInit => ({
  method,
  headers: { Prefer: "return=representation" },
  body: JSON.stringify(data),
});
async function audit(
  c: Ctx,
  creds: SupabaseCreds,
  action: string,
  entity: string,
  entityId: unknown,
  details?: Row,
) {
  await writeAudit(creds, {
    actor: c.get("admin").userId,
    action,
    entity,
    entity_id: id(entityId) ? entityId : null,
    details,
  });
}

export const adminVastuRoute = new Hono<AppEnvWithAdmin>();
adminVastuRoute.use("/admin/vastu/*", bodyLimit({ maxSize: 128 * 1024 }));
adminVastuRoute.use("/admin/vastu/*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});

adminVastuRoute.get("/admin/vastu/rules", requireCapability("vastu.read"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const result = await rows(
    creds,
    "vastu_rule_revisions?select=*&order=rule_key.asc,revision.desc&limit=500",
  );
  return result ? c.json({ data: result }) : unavailable(c);
});
adminVastuRoute.get("/admin/vastu/sources", requireCapability("vastu.read"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const result = await rows(
    creds,
    "vastu_sources?select=*&order=work_key.asc,locator.asc&limit=500",
  );
  return result ? c.json({ data: result }) : unavailable(c);
});

function draftFields(raw: Row) {
  const {
    property_type,
    space_type,
    evidence_status,
    purpose,
    school,
    predicate,
    copy,
    source_ids,
  } = raw;
  if (
    !slug(property_type) ||
    (space_type !== null && !slug(space_type)) ||
    !["VERIFIED", "DISPUTED", "UNVERIFIED"].includes(String(evidence_status)) ||
    !["educational", "evaluation", "expert_only"].includes(String(purpose)) ||
    !string(school, 160) ||
    !obj(predicate) ||
    !obj(copy) ||
    !Array.isArray(source_ids) ||
    source_ids.length > 30 ||
    !source_ids.every(id) ||
    new Set(source_ids).size !== source_ids.length
  )
    return null;
  return {
    property_type,
    space_type,
    evidence_status,
    purpose,
    school,
    predicate,
    copy,
    source_ids,
  };
}

adminVastuRoute.post("/admin/vastu/rules", requireCapability("vastu.edit"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const input = await body(c);
  if (
    !input ||
    !string(input.rule_key, 7) ||
    !/^[A-Z][0-9]{2,6}$/.test(input.rule_key) ||
    !int(input.revision)
  )
    return bad(c, "Invalid rule identifier or revision.");
  const fields = draftFields(input);
  if (!fields) return bad(c, "Invalid draft fields.");
  const result = await rows(
    creds,
    "vastu_rule_revisions",
    write("POST", {
      ...fields,
      rule_key: input.rule_key,
      revision: input.revision,
      author_id: c.get("admin").userId,
    }),
  );
  if (!result?.[0]) return conflict(c);
  await audit(c, creds, "vastu.rule.create", "vastu_rule_revisions", result[0].id, {
    rule_key: input.rule_key,
    revision: input.revision,
  });
  return c.json({ data: result[0] }, 201);
});

adminVastuRoute.patch("/admin/vastu/rules/:id", requireCapability("vastu.edit"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const revisionId = c.req.param("id");
  const input = await body(c);
  if (!id(revisionId) || !input || !int(input.lock_version)) return bad(c, "Invalid draft edit.");
  const fields = draftFields(input);
  if (!fields) return bad(c, "Invalid draft fields.");
  const result = await rows(
    creds,
    `vastu_rule_revisions?id=eq.${revisionId}&workflow_status=eq.draft&lock_version=eq.${input.lock_version}`,
    write("PATCH", {
      ...fields,
      author_id: c.get("admin").userId,
      lock_version: input.lock_version + 1,
      updated_at: new Date().toISOString(),
    }),
  );
  if (!result?.[0]) return conflict(c);
  await audit(c, creds, "vastu.rule.edit", "vastu_rule_revisions", revisionId, {
    lock_version: input.lock_version + 1,
  });
  return c.json({ data: result[0] });
});

adminVastuRoute.post(
  "/admin/vastu/rules/:id/submit",
  requireCapability("vastu.edit"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const revisionId = c.req.param("id");
    const input = await body(c);
    if (!id(revisionId) || !input || !int(input.lock_version)) return bad(c, "Invalid revision.");
    const current = await rows(
      creds,
      `vastu_rule_revisions?id=eq.${revisionId}&workflow_status=eq.draft&lock_version=eq.${input.lock_version}&select=author_id`,
    );
    if (!current?.[0]) return conflict(c);
    const result = await rows(
      creds,
      `vastu_rule_revisions?id=eq.${revisionId}&workflow_status=eq.draft&lock_version=eq.${input.lock_version}`,
      write("PATCH", {
        workflow_status: "in_review",
        author_id: current[0].author_id ?? c.get("admin").userId,
        lock_version: input.lock_version + 1,
        updated_at: new Date().toISOString(),
      }),
    );
    if (!result?.[0]) return conflict(c);
    await audit(c, creds, "vastu.rule.submit", "vastu_rule_revisions", revisionId);
    return c.json({ data: result[0] });
  },
);

adminVastuRoute.post("/admin/vastu/sources", requireCapability("vastu.edit"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const input = await body(c);
  if (
    !input ||
    !string(input.work_key, 100) ||
    !string(input.title, 200) ||
    !string(input.edition, 200) ||
    !string(input.locator, 200) ||
    !string(input.url, 1000) ||
    typeof input.is_primary !== "boolean"
  )
    return bad(c, "Invalid source.");
  try {
    if (new URL(input.url).protocol !== "https:") return bad(c, "Use an HTTPS source URL.");
  } catch {
    return bad(c, "Invalid source URL.");
  }
  const result = await rows(
    creds,
    "vastu_sources",
    write("POST", {
      work_key: input.work_key,
      title: input.title,
      edition: input.edition,
      locator: input.locator,
      url: input.url,
      is_primary: input.is_primary,
    }),
  );
  if (!result?.[0]) return conflict(c);
  await audit(c, creds, "vastu.source.create", "vastu_sources", result[0].id);
  return c.json({ data: result[0] }, 201);
});
adminVastuRoute.post(
  "/admin/vastu/sources/:id/verify",
  requireCapability("vastu.review"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const sourceId = c.req.param("id");
    const input = await body(c);
    if (!id(sourceId) || !input || !string(input.attestation, 2000))
      return bad(c, "Source verification attestation is required.");
    const result = await rows(
      creds,
      `vastu_sources?id=eq.${sourceId}&verified_at=is.null&is_primary=eq.true`,
      write("PATCH", {
        verified_at: new Date().toISOString(),
        verified_by: c.get("admin").userId,
        verification_note: input.attestation,
      }),
    );
    if (!result?.[0]) return conflict(c);
    await audit(c, creds, "vastu.source.verify", "vastu_sources", sourceId, {
      attestation: input.attestation,
    });
    return c.json({ data: result[0] });
  },
);

async function snapshotRules(creds: SupabaseCreds, revisions: Row[], version: string) {
  const propertyRows = await rows(creds, "vastu_property_types?enabled=eq.true&select=slug");
  const spaceRows = await rows(
    creds,
    "vastu_space_types?enabled=eq.true&select=slug,safety_sensitive",
  );
  if (!propertyRows || !spaceRows) return null;
  const sourceIds = [
    ...new Set(
      revisions.flatMap((r) => (Array.isArray(r.source_ids) ? r.source_ids.filter(id) : [])),
    ),
  ];
  const sources = sourceIds.length
    ? await rows(creds, `vastu_sources?id=in.(${sourceIds.join(",")})&select=*`)
    : [];
  if (!sources) return null;
  const rules = [];
  for (const revision of revisions) {
    if (
      revision.purpose !== "evaluation" ||
      revision.evidence_status !== "VERIFIED" ||
      spaceRows.find((s) => s.slug === revision.space_type)?.safety_sensitive !== false ||
      !Array.isArray(revision.source_ids)
    )
      return null;
    const references = revision.source_ids
      .map((ref) => sources.find((s) => s.id === ref))
      .filter((s): s is Row => Boolean(s));
    if (
      references.length !== revision.source_ids.length ||
      references.some((s) => s.is_primary !== true || !s.verified_at || !s.verified_by)
    )
      return null;
    rules.push({
      rule_key: revision.rule_key,
      revision: revision.revision,
      property_type: revision.property_type,
      space_type: revision.space_type,
      evidence_status: revision.evidence_status,
      purpose: revision.purpose,
      school: revision.school,
      predicate: revision.predicate,
      copy: revision.copy,
      sources: references.map((s) => ({
        work_key: s.work_key,
        title: s.title,
        edition: s.edition,
        locator: s.locator,
        url: s.url,
        is_primary: true,
        verified: true,
      })),
    });
  }
  return parseRelease({
    schema_version: 1,
    version,
    property_types: propertyRows.map((r) => r.slug),
    space_types: spaceRows.map((r) => r.slug),
    rules,
  });
}

adminVastuRoute.post(
  "/admin/vastu/rules/:id/review",
  requireCapability("vastu.review"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const revisionId = c.req.param("id"),
      input = await body(c),
      reviewer = c.get("admin").userId;
    if (
      !id(revisionId) ||
      !input ||
      !int(input.lock_version) ||
      !["approved", "rejected"].includes(String(input.decision)) ||
      !string(input.review_note, 2000)
    )
      return bad(c, "Invalid review.");
    const found = await rows(creds, `vastu_rule_revisions?id=eq.${revisionId}&select=*&limit=1`);
    if (!found) return unavailable(c);
    const revision = found[0];
    if (!revision) return missing(c);
    if (revision.author_id === reviewer)
      return error(c, "forbidden", "Independent reviewer required.", 403);
    if (revision.workflow_status !== "in_review" || revision.lock_version !== input.lock_version)
      return conflict(c);
    if (input.decision === "approved" && !(await snapshotRules(creds, [revision], "review")))
      return bad(
        c,
        "Approval requires a supported evaluation predicate, bilingual copy and two independently verified primary works.",
      );
    const result = await rows(
      creds,
      `vastu_rule_revisions?id=eq.${revisionId}&workflow_status=eq.in_review&lock_version=eq.${input.lock_version}`,
      write("PATCH", {
        workflow_status: input.decision,
        reviewed_by: reviewer,
        reviewed_at: new Date().toISOString(),
        review_note: input.review_note,
        lock_version: input.lock_version + 1,
        updated_at: new Date().toISOString(),
      }),
    );
    if (!result?.[0]) return conflict(c);
    await audit(c, creds, "vastu.rule.review", "vastu_rule_revisions", revisionId, {
      decision: input.decision,
    });
    return c.json({ data: result[0] });
  },
);

adminVastuRoute.get("/admin/vastu/releases", requireCapability("vastu.read"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const [releases, active] = await Promise.all([
    rows(
      creds,
      "vastu_releases?select=id,version,schema_version,content_hash,created_at&order=created_at.desc&limit=100",
    ),
    rows(creds, "vastu_active_release?singleton=eq.true&select=release_id,generation"),
  ]);
  return releases && active
    ? c.json({ data: { releases, active: active[0] ?? null } })
    : unavailable(c);
});
async function switchRelease(c: Ctx, creds: SupabaseCreds, releaseId: string, generation: number) {
  const active = await rows(
    creds,
    `vastu_active_release?singleton=eq.true&generation=eq.${generation}`,
    write("PATCH", {
      release_id: releaseId,
      generation: generation + 1,
      updated_at: new Date().toISOString(),
    }),
  );
  if (!active?.[0]) return conflict(c);
  await audit(c, creds, "vastu.release.activate", "vastu_releases", releaseId, {
    generation: generation + 1,
  });
  return c.json({ data: active[0] });
}
adminVastuRoute.post("/admin/vastu/releases", requireCapability("vastu.publish"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const input = await body(c);
  if (
    !input ||
    !string(input.version, 80) ||
    !int(input.generation, 0) ||
    !Array.isArray(input.revision_ids) ||
    input.revision_ids.length < 1 ||
    input.revision_ids.length > 500 ||
    !input.revision_ids.every(id) ||
    new Set(input.revision_ids).size !== input.revision_ids.length
  )
    return bad(c, "Invalid release request.");
  const revisions = await rows(
    creds,
    `vastu_rule_revisions?id=in.(${input.revision_ids.join(",")})&workflow_status=eq.approved&select=*&order=rule_key.asc`,
  );
  if (!revisions || revisions.length !== input.revision_ids.length) return conflict(c);
  const rulesSnapshot = await snapshotRules(creds, revisions, input.version);
  if (!rulesSnapshot) return bad(c, "The selected revisions do not form a valid release.");
  const templates = await rows(
    creds,
    "vastu_report_templates?template_key=eq.room-report&status=eq.published&select=template_key,version,sections&order=version.desc&limit=1",
  );
  const template = templates?.[0];
  if (!template) return bad(c, "A published bilingual report template is required.");
  const snapshot = parseRelease({
    ...rulesSnapshot,
    report_template: {
      key: template.template_key,
      version: template.version,
      sections: template.sections,
    },
  });
  if (!snapshot) return bad(c, "The report template is invalid.");
  const contentHash = await sha256Hex(JSON.stringify(snapshot));
  const existing = await rows(
    creds,
    `vastu_releases?content_hash=eq.${contentHash}&select=id&limit=1`,
  );
  if (!existing) return unavailable(c);
  let releaseId = existing[0]?.id;
  if (!id(releaseId)) {
    const created = await rows(
      creds,
      "vastu_releases",
      write("POST", {
        version: input.version,
        schema_version: 1,
        content_hash: contentHash,
        snapshot,
        released_by: c.get("admin").userId,
      }),
    );
    releaseId = created?.[0]?.id;
    if (!id(releaseId)) return conflict(c);
    await audit(c, creds, "vastu.release.create", "vastu_releases", releaseId, {
      version: input.version,
    });
  }
  return switchRelease(c, creds, releaseId, input.generation);
});
adminVastuRoute.post(
  "/admin/vastu/releases/:id/activate",
  requireCapability("vastu.publish"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const releaseId = c.req.param("id"),
      input = await body(c);
    if (!id(releaseId) || !input || !int(input.generation, 0))
      return bad(c, "Invalid release activation.");
    const result = await rows(creds, `vastu_releases?id=eq.${releaseId}&select=snapshot&limit=1`);
    if (!result) return unavailable(c);
    if (!parseRelease(result[0]?.snapshot)) return missing(c);
    return switchRelease(c, creds, releaseId, input.generation);
  },
);

adminVastuRoute.get("/admin/vastu/requests/:id", requireCapability("inbox.read_pii"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const requestId = c.req.param("id");
  if (!id(requestId)) return bad(c, "Invalid enquiry.");
  const result = await rows(
    creds,
    `consultation_requests?id=eq.${requestId}&select=id,assignee_id,vastu_details&limit=1`,
  );
  if (!result) return unavailable(c);
  const row = result[0];
  const admin = c.get("admin");
  if (
    !row?.vastu_details ||
    (admin.role === "booking_manager" &&
      row.assignee_id !== null &&
      row.assignee_id !== admin.userId)
  )
    return missing(c);
  await audit(c, creds, "vastu.request.read_pii", "consultation_requests", requestId);
  return c.json({ data: { id: row.id, vastu_details: row.vastu_details } });
});

adminVastuRoute.get("/admin/vastu/pages", requireCapability("vastu.read"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const result = await rows(creds, "vastu_pages?select=*&order=slug.asc,lang.asc&limit=100");
  return result ? c.json({ data: result }) : unavailable(c);
});
adminVastuRoute.get("/admin/vastu/areas", requireCapability("vastu.read"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const result = await rows(
    creds,
    "vastu_area_catalog?select=*&order=property_type,sort_order&limit=200",
  );
  return result ? c.json({ data: result }) : unavailable(c);
});

const areaTextFields = [
  "label_en",
  "label_hi",
  "guidance_en",
  "guidance_hi",
  "remedy_en",
  "remedy_hi",
] as const;
const areaDetailFields = [
  "reason",
  "observation",
  "mistake",
  "faq_question",
  "faq_answer",
] as const;
const areaDirections = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const publicAreaText = (v: unknown): v is string =>
  string(v) &&
  !/(?:https?:\/\/|www\.|\b[\w-]+\.(?:com|org|net|in|edu)\b|<[^>]+>|\b(?:verified|unverified|unsourced|disputed)\b|needs sourced rule|different traditional views|\b(?:chapter|verse|translator|translated by|edition|Chidambaram|Acharya|Gangadharan|Namieta Modi)\b|अध्याय|श्लोक|अनुवादक|संस्करण|चिदंबरम|आचार्य|housing\.com|aparna|archicrew|appliedvastu|layered vastu|panache architect|kush architects|AD India|ASCC|असत्यापित|अनुमोदित नियम|स्रोत आवश्यक|स्रोत सत्यापित|स्रोतयुक्त नियम|परंपराओं में मतभेद)/iu.test(
    v,
  );
const validAreaDetail = (v: unknown): v is Row =>
  obj(v) &&
  areaDetailFields.every((key) => publicAreaText(v[key])) &&
  Object.keys(v).every((key) => (areaDetailFields as readonly string[]).includes(key));
const validAreaDirections = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.every((zone) => areaDirections.includes(zone)) &&
  new Set(v).size === v.length;
const sameDirections = (a: string[], b: string[]) =>
  a.length === b.length && a.every((zone) => b.includes(zone));

async function approvedAreaDirections(
  creds: SupabaseCreds,
  property: string,
  space: string,
  directions: string[],
) {
  const active = await rows(
    creds,
    "vastu_active_release?singleton=eq.true&select=release_id&limit=1",
  );
  const releaseId = active?.[0]?.release_id;
  if (!id(releaseId)) return false;
  const snapshots = await rows(creds, `vastu_releases?id=eq.${releaseId}&select=snapshot&limit=1`);
  const release = parseRelease(snapshots?.[0]?.snapshot);
  return Boolean(
    release?.rules.some(
      (rule) =>
        rule.property_type === property &&
        rule.space_type === space &&
        rule.predicate.model === "compass8" &&
        sameDirections(directions, rule.predicate.zones),
    ),
  );
}

adminVastuRoute.patch(
  "/admin/vastu/areas/:property/:space",
  requireCapability("vastu.publish"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const property = c.req.param("property"),
      space = c.req.param("space"),
      input = await body(c);
    if (!slug(property) || !slug(space) || !input) return bad(c, "Invalid area.");
    if (!areaTextFields.every((key) => publicAreaText(input[key])))
      return bad(
        c,
        "Complete public bilingual area text is required, without citations or status labels.",
      );
    const data: Row = Object.fromEntries(areaTextFields.map((key) => [key, input[key]]));
    const structuredFields = [
      "detail_en",
      "detail_hi",
      "status",
      "school",
      "directions",
      "alternatives",
      "avoid_directions",
      "source_refs",
    ];
    if (structuredFields.some((key) => key in input)) {
      const {
        detail_en,
        detail_hi,
        status,
        school,
        directions,
        alternatives,
        avoid_directions,
        source_refs,
      } = input;
      if (
        !validAreaDetail(detail_en) ||
        !validAreaDetail(detail_hi) ||
        !["VERIFIED", "DISPUTED", "UNSOURCED"].includes(String(status)) ||
        !string(school, 400) ||
        !validAreaDirections(directions) ||
        !validAreaDirections(alternatives) ||
        !validAreaDirections(avoid_directions) ||
        !Array.isArray(source_refs) ||
        source_refs.length > 30 ||
        !source_refs.every(
          (source) =>
            obj(source) &&
            string(source.title, 500) &&
            (source.url === undefined || string(source.url, 2000)),
        )
      )
        return bad(
          c,
          "Complete bilingual details, evidence fields and valid direction arrays are required.",
        );
      // The existing approved predicate expresses a preference only. Separate reviewed
      // evidence is required before alternatives or exclusions can be published.
      if (alternatives.length || avoid_directions.length)
        return bad(c, "Alternatives and exclusions require their own approved rule.");
      if (status === "VERIFIED") {
        if (
          !directions.length ||
          source_refs.length < 2 ||
          !(await approvedAreaDirections(creds, property, space, directions))
        )
          return bad(c, "Verified directions must match an independently approved area rule.");
      } else if (directions.length) {
        return bad(c, "Only verified directions may be published.");
      } else if (
        ![
          ...areaTextFields.map((field) => input[field]),
          ...Object.values(detail_en),
          ...Object.values(detail_hi),
        ].every((value) => publicAreaCopyText(value, false))
      ) {
        return bad(
          c,
          "Remove directional preferences from public text before changing evidence status.",
        );
      }
      Object.assign(data, {
        detail_en,
        detail_hi,
        status,
        school,
        directions,
        alternatives,
        avoid_directions,
        source_refs,
      });
    }
    const result = await rows(
      creds,
      `vastu_area_catalog?property_type=eq.${property}&space_type=eq.${space}`,
      write("PATCH", data),
    );
    if (!result?.[0]) return missing(c);
    await audit(c, creds, "vastu.area.edit", "vastu_area_catalog", property + "/" + space, {
      fields: Object.keys(data),
    });
    return c.json({ data: result[0] });
  },
);
adminVastuRoute.post(
  "/admin/vastu/pages/:slug/:lang/publish",
  requireCapability("vastu.publish"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const page = c.req.param("slug"),
      lang = c.req.param("lang"),
      input = await body(c);
    if (
      !slug(page) ||
      (lang !== "en" && lang !== "hi") ||
      !input ||
      !string(input.attestation, 2000)
    )
      return bad(c, "Bilingual editorial and source review attestation is required.");
    const result = await rows(
      creds,
      `vastu_pages?slug=eq.${page}&lang=eq.${lang}&status=eq.draft`,
      write("PATCH", {
        status: "published",
        review_method: "staff",
        reviewed_by: c.get("admin").userId,
        reviewed_at: new Date().toISOString(),
        review_note: input.attestation,
      }),
    );
    if (!result?.[0]) return conflict(c);
    await audit(c, creds, "vastu.page.publish", "vastu_pages", null, { slug: page, lang });
    return c.json({ data: result[0] });
  },
);

adminVastuRoute.get("/admin/vastu/templates", requireCapability("vastu.read"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const result = await rows(creds, "vastu_report_templates?select=*&order=version.desc&limit=100");
  return result ? c.json({ data: result }) : unavailable(c);
});
adminVastuRoute.post(
  "/admin/vastu/templates/:id/publish",
  requireCapability("vastu.publish"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const templateId = c.req.param("id"),
      input = await body(c);
    if (!id(templateId) || !input || !string(input.attestation, 2000))
      return bad(c, "Editorial review attestation is required.");
    const found = await rows(
      creds,
      `vastu_report_templates?id=eq.${templateId}&status=eq.draft&select=*&limit=1`,
    );
    const template = found?.[0];
    if (!template) return missing(c);
    if (
      !parseRelease({
        schema_version: 1,
        version: "template-validation",
        property_types: [],
        space_types: [],
        rules: [],
        report_template: {
          key: template.template_key,
          version: template.version,
          sections: template.sections,
        },
      })
    )
      return bad(c, "Invalid template.");
    const result = await rows(
      creds,
      `vastu_report_templates?id=eq.${templateId}&status=eq.draft`,
      write("PATCH", { status: "published" }),
    );
    if (!result?.[0]) return conflict(c);
    await audit(c, creds, "vastu.template.publish", "vastu_report_templates", templateId, {
      attestation: input.attestation,
    });
    return c.json({ data: result[0] });
  },
);

async function caseAllowed(
  c: Ctx,
  creds: SupabaseCreds,
  requestId: string,
  requireAssigned = false,
): Promise<boolean> {
  const found = await rows(
    creds,
    `consultation_requests?id=eq.${requestId}&select=id,assignee_id,vastu_details&limit=1`,
  );
  const row = found?.[0],
    admin = c.get("admin");
  return Boolean(
    row?.vastu_details &&
      (admin.role !== "booking_manager" ||
        (!requireAssigned && row.assignee_id === null) ||
        row.assignee_id === admin.userId),
  );
}

adminVastuRoute.post(
  "/admin/vastu/requests/:id/invitations",
  requireCapability("inbox.read_pii"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds || c.env.VASTU_UPLOADS_ENABLED !== "true") return unavailable(c);
    const requestId = c.req.param("id");
    if (!id(requestId)) return bad(c, "Invalid request.");
    if (!(await caseAllowed(c, creds, requestId, true))) return missing(c);
    if (!(await hasAssignedPlanStaff(creds, requestId)))
      return bad(c, "Assign an active inbox staff member before requesting a private plan.");
    if (!(await vastuScannerReady(creds))) return unavailable(c);
    const token = planInvitationToken(),
      uploadId = crypto.randomUUID();
    const result = await rows(
      creds,
      "vastu_plan_uploads",
      write("POST", {
        id: uploadId,
        request_id: requestId,
        object_key: `${requestId}/${uploadId}`,
        invite_hash: await sha256Hex(token),
        expires_at: new Date(Date.now() + 24 * 3600000).toISOString(),
      }),
    );
    if (!result?.[0]) return unavailable(c);
    await audit(c, creds, "vastu.upload.invite", "vastu_plan_uploads", uploadId, {
      request_id: requestId,
    });
    return c.json({ data: { id: uploadId, token, expires_at: result[0].expires_at } }, 201);
  },
);
adminVastuRoute.get(
  "/admin/vastu/uploads/:id/download",
  requireCapability("inbox.read_pii"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const uploadId = c.req.param("id");
    if (!id(uploadId)) return bad(c, "Invalid upload.");
    const result = await rows(
      creds,
      `vastu_plan_uploads?id=eq.${uploadId}&state=eq.clean&scanner_result=eq.clean&retention_until=gt.${encodeURIComponent(new Date().toISOString())}&select=request_id,object_key&limit=1`,
    );
    const record = result?.[0];
    if (
      !record ||
      !id(record.request_id) ||
      !string(record.object_key) ||
      !(await caseAllowed(c, creds, record.request_id, true))
    )
      return missing(c);
    const signed = await storage(
      creds,
      `object/sign/${VASTU_PLAN_BUCKET}/${record.object_key.split("/").map(encodeURIComponent).join("/")}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresIn: 60 }),
      },
    ).catch(() => null);
    if (!signed?.ok) return unavailable(c);
    const value = (await signed.json()) as { signedURL?: string };
    if (!value.signedURL?.startsWith("/object/sign/")) return unavailable(c);
    await audit(c, creds, "vastu.upload.download", "vastu_plan_uploads", uploadId);
    return c.json({ data: { url: `${creds.url}/storage/v1${value.signedURL}`, expires_in: 60 } });
  },
);
adminVastuRoute.delete("/admin/vastu/uploads/:id", requireCapability("inbox.write"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const uploadId = c.req.param("id");
  if (!id(uploadId)) return bad(c, "Invalid upload.");
  const result = await rows(
    creds,
    `vastu_plan_uploads?id=eq.${uploadId}&select=request_id,object_key,state&limit=1`,
  );
  const record = result?.[0];
  if (
    !record ||
    !id(record.request_id) ||
    !string(record.object_key) ||
    !(await caseAllowed(c, creds, record.request_id))
  )
    return missing(c);
  if (record.state === "deleted") return c.json({ data: { state: "deleted" } });
  if (record.state === "uploading") return conflict(c);
  // Revoke reads before requesting storage deletion. Retry if the storage operation fails.
  const marked = await rows(
    creds,
    `vastu_plan_uploads?id=eq.${uploadId}&state=eq.${encodeURIComponent(String(record.state))}`,
    write("PATCH", { state: "rejected" }),
  );
  if (!marked?.[0]) return conflict(c);
  const deleted = await storage(creds, `object/${VASTU_PLAN_BUCKET}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: [record.object_key] }),
  }).catch(() => null);
  if (!deleted?.ok) return unavailable(c);
  const final = await rows(
    creds,
    `vastu_plan_uploads?id=eq.${uploadId}&state=eq.rejected`,
    write("PATCH", { state: "deleted" }),
  );
  if (!final?.[0]) return conflict(c);
  await audit(c, creds, "vastu.upload.delete", "vastu_plan_uploads", uploadId);
  return c.json({ data: { state: "deleted" } });
});

adminVastuRoute.get("/admin/vastu/experts", requireCapability("vastu.review"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const result = await rows(
    creds,
    "vastu_expert_assignments?select=expert_id,property_type,eligible,expires_at&limit=500",
  );
  return result ? c.json({ data: result }) : unavailable(c);
});
adminVastuRoute.post("/admin/vastu/experts", requireCapability("vastu.review"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const input = await body(c);
  if (
    !input ||
    !id(input.expert_id) ||
    !slug(input.property_type) ||
    !string(input.credential_ref, 1000) ||
    typeof input.eligible !== "boolean" ||
    input.expert_id === c.get("admin").userId
  )
    return bad(c, "Independent credentials approval is required.");
  const users = await rows(
    creds,
    `admin_users?user_id=eq.${input.expert_id}&is_active=eq.true&select=user_id&limit=1`,
  );
  if (!users?.length) return missing(c);
  const result = await rows(creds, "vastu_expert_assignments?on_conflict=expert_id,property_type", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify({
      expert_id: input.expert_id,
      property_type: input.property_type,
      approved_by: c.get("admin").userId,
      credential_ref: input.credential_ref,
      eligible: input.eligible,
    }),
  });
  if (!result?.[0]) return conflict(c);
  await audit(c, creds, "vastu.expert.eligibility", "vastu_expert_assignments", null, {
    expert_id: input.expert_id,
    property_type: input.property_type,
    eligible: input.eligible,
  });
  return c.json({ data: result[0] });
});
adminVastuRoute.post(
  "/admin/vastu/requests/:id/assign",
  requireCapability("inbox.write"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const requestId = c.req.param("id"),
      input = await body(c);
    if (!id(requestId) || !input || !id(input.expert_id))
      return bad(c, "Invalid expert assignment.");
    const found = await rows(
      creds,
      `consultation_requests?id=eq.${requestId}&select=id,assignee_id,updated_at,vastu_details&limit=1`,
    );
    const existing = found?.[0],
      details = existing?.vastu_details,
      admin = c.get("admin");
    if (
      !existing ||
      !obj(details) ||
      !slug(details.property_type) ||
      !string(existing.updated_at) ||
      !(await caseAllowed(c, creds, requestId))
    )
      return missing(c);
    if (!(await eligibleVastuExpert(creds, input.expert_id, details.property_type)))
      return bad(c, "Expert is not approved for this property type.");
    const result = await rows(
      creds,
      `consultation_requests?id=eq.${requestId}&updated_at=eq.${encodeURIComponent(existing.updated_at)}`,
      write("PATCH", { assignee_id: input.expert_id }),
    );
    if (!result?.[0]) return conflict(c);
    await audit(c, creds, "vastu.request.assign", "consultation_requests", requestId, {
      previous: existing.assignee_id,
      assignee_id: input.expert_id,
      actor: admin.userId,
    });
    return c.json({ data: { id: requestId, assignee_id: input.expert_id } });
  },
);
adminVastuRoute.get(
  "/admin/vastu/requests/:id/reviews",
  requireCapability("inbox.read_pii"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const requestId = c.req.param("id");
    if (!id(requestId) || !(await caseAllowed(c, creds, requestId))) return missing(c);
    const result = await rows(
      creds,
      `vastu_expert_reviews?request_id=eq.${requestId}&select=*&order=created_at.desc&limit=100`,
    );
    if (!result) return unavailable(c);
    await audit(c, creds, "vastu.review.read", "consultation_requests", requestId);
    return c.json({ data: result });
  },
);
adminVastuRoute.post(
  "/admin/vastu/requests/:id/reviews",
  requireCapability("inbox.write"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const requestId = c.req.param("id"),
      input = await body(c);
    const reviewer = c.get("admin").userId;
    if (
      !id(requestId) ||
      !input ||
      !["unit", "building", "plot"].includes(String(input.extent)) ||
      !string(input.observations, 4000) ||
      !string(input.referrals, 2000)
    )
      return bad(c, "Provide property scope, observations and professional referral notes.");
    const found = await rows(
      creds,
      `consultation_requests?id=eq.${requestId}&select=assignee_id,vastu_details&limit=1`,
    );
    const existing = found?.[0],
      details = existing?.vastu_details;
    if (
      !existing ||
      existing.assignee_id !== reviewer ||
      !obj(details) ||
      !slug(details.property_type) ||
      !(await eligibleVastuExpert(creds, reviewer, details.property_type))
    )
      return error(c, "forbidden", "Review requires an assigned, eligible Vastu expert.", 403);
    let properties = await rows(
      creds,
      `vastu_properties?request_id=eq.${requestId}&select=id&limit=1`,
    );
    if (!properties) return unavailable(c);
    if (!properties[0]) {
      properties = await rows(
        creds,
        "vastu_properties",
        write("POST", {
          request_id: requestId,
          property_type: details.property_type,
          extent: input.extent,
        }),
      );
    }
    const propertyId = properties?.[0]?.id;
    if (!id(propertyId)) return conflict(c);
    const result = await rows(
      creds,
      "vastu_expert_reviews",
      write("POST", {
        request_id: requestId,
        property_id: propertyId,
        reviewer_id: reviewer,
        findings: [{ text: input.observations }],
        professional_referrals: [{ text: input.referrals }],
      }),
    );
    if (!result?.[0]) return unavailable(c);
    await audit(c, creds, "vastu.review.create", "vastu_expert_reviews", result[0].id, {
      request_id: requestId,
    });
    return c.json({ data: result[0] }, 201);
  },
);
adminVastuRoute.post(
  "/admin/vastu/reviews/:id/approve",
  requireCapability("vastu.review"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const reviewId = c.req.param("id"),
      input = await body(c),
      actor = c.get("admin").userId;
    if (!id(reviewId) || !input || !int(input.revision) || !string(input.attestation, 2000))
      return bad(c, "Independent review attestation required.");
    const found = await rows(creds, `vastu_expert_reviews?id=eq.${reviewId}&select=*&limit=1`);
    const review = found?.[0];
    if (!review || !id(review.request_id) || !(await caseAllowed(c, creds, review.request_id)))
      return missing(c);
    if (review.reviewer_id === actor)
      return error(c, "forbidden", "An independent approver is required.", 403);
    const result = await rows(
      creds,
      `vastu_expert_reviews?id=eq.${reviewId}&state=eq.draft&revision=eq.${input.revision}`,
      write("PATCH", {
        state: "approved",
        revision: input.revision + 1,
        approved_by: actor,
        approval_note: input.attestation,
        approved_at: new Date().toISOString(),
      }),
    );
    if (!result?.[0]) return conflict(c);
    await audit(c, creds, "vastu.review.approve", "vastu_expert_reviews", reviewId, {
      request_id: review.request_id,
    });
    return c.json({ data: result[0] });
  },
);

adminVastuRoute.post(
  "/admin/vastu/reviews/:id/report",
  requireCapability("vastu.review"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const reviewId = c.req.param("id"),
      input = await body(c);
    if (!id(reviewId) || !input || (input.lang !== "en" && input.lang !== "hi"))
      return bad(c, "Request a report language.");
    const reviews = await rows(
      creds,
      `vastu_expert_reviews?id=eq.${reviewId}&state=eq.approved&select=*&limit=1`,
    );
    const review = reviews?.[0];
    if (
      !review ||
      !id(review.request_id) ||
      !id(review.property_id) ||
      !(await caseAllowed(c, creds, review.request_id))
    )
      return missing(c);
    const [properties, active] = await Promise.all([
      rows(
        creds,
        `vastu_properties?id=eq.${review.property_id}&request_id=eq.${review.request_id}&select=property_type,extent,facing,plot_shape,version&limit=1`,
      ),
      rows(
        creds,
        "vastu_active_release?singleton=eq.true&select=release_id,vastu_releases(snapshot)&limit=1",
      ),
    ]);
    const releaseId = active?.[0]?.release_id,
      releaseRow = active?.[0]?.vastu_releases;
    const release = obj(releaseRow) ? parseRelease(releaseRow.snapshot) : null;
    if (!properties?.[0] || !id(releaseId) || !release?.report_template) return unavailable(c);
    const template = release.report_template;
    const templates = await rows(
      creds,
      `vastu_report_templates?template_key=eq.${template.key}&version=eq.${template.version}&select=id&limit=1`,
    );
    if (!id(templates?.[0]?.id)) return unavailable(c);
    const existing = await rows(
      creds,
      `vastu_reports?review_id=eq.${reviewId}&release_id=eq.${releaseId}&template_version_id=eq.${templates[0].id}&lang=eq.${input.lang}&select=id,issued_at&limit=1`,
    );
    if (!existing) return unavailable(c);
    if (existing[0]) return c.json({ data: existing[0] });
    const result = await rows(
      creds,
      "vastu_reports",
      write("POST", {
        request_id: review.request_id,
        review_id: reviewId,
        release_id: releaseId,
        template_version_id: templates[0].id,
        engine_version: "expert-reviewed-v1",
        input_snapshot: properties[0],
        lang: input.lang,
        results_snapshot: {
          findings: review.findings,
          professional_referrals: review.professional_referrals,
          release_version: release.version,
          report_template: template,
        },
      }),
    );
    if (!result?.[0]) return unavailable(c);
    await audit(c, creds, "vastu.report.issue", "vastu_reports", result[0].id, {
      request_id: review.request_id,
    });
    return c.json({ data: { id: result[0].id, issued_at: result[0].issued_at } }, 201);
  },
);
adminVastuRoute.get("/admin/vastu/reports/:id", requireCapability("inbox.read_pii"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return unavailable(c);
  const reportId = c.req.param("id");
  if (!id(reportId)) return bad(c, "Invalid report.");
  const found = await rows(creds, `vastu_reports?id=eq.${reportId}&select=*&limit=1`);
  const report = found?.[0];
  if (!report || !id(report.request_id) || !(await caseAllowed(c, creds, report.request_id)))
    return missing(c);
  await audit(c, creds, "vastu.report.read", "vastu_reports", reportId);
  return c.json({ data: report });
});

adminVastuRoute.get(
  "/admin/vastu/requests/:id/uploads",
  requireCapability("inbox.read_pii"),
  async (c) => {
    const creds = supabaseCreds(c);
    if (!creds) return unavailable(c);
    const requestId = c.req.param("id");
    if (!id(requestId) || !(await caseAllowed(c, creds, requestId, true))) return missing(c);
    const result = await rows(
      creds,
      `vastu_plan_uploads?request_id=eq.${requestId}&select=id,state,mime,size_bytes,created_at,retention_until&order=created_at.desc&limit=100`,
    );
    if (!result) return unavailable(c);
    await audit(c, creds, "vastu.upload.list", "consultation_requests", requestId);
    return c.json({ data: result });
  },
);
