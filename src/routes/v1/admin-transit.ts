import { Hono } from "hono";
import type { AppEnvWithAdmin, Bindings } from "../../env";
import { requireCapability } from "../../lib/admin-auth";
import { writeAudit } from "../../lib/audit";
import { dispatchGochar } from "../../transit/alerts";
import { type CopyKey, freezeLibrary, type Translation, validateCopy } from "../../transit/content";
import { requiredYears } from "../../transit/ensure";
import { restoreEdition } from "../../transit/publish";
import {
  eq,
  hash,
  type Locale,
  listAlerts,
  type Row,
  TransitDataError,
  TransitStore,
} from "../../transit/repository";

export const adminTransitRoute = new Hono<AppEnvWithAdmin>();
const prefix = "/admin/transit";
const read = requireCapability("transit.read"),
  review = requireCapability("transit.review");
const yearOf = (raw: string = "") => {
  const year = Number(raw);
  if (!/^\d{4}$/.test(raw) || year < 1900 || year > 2100)
    throw new TransitDataError("invalid_year", 400);
  return year;
};
const keyOf = (raw: string = "") => {
  if (!/^[a-z0-9_.-]{1,120}$/.test(raw)) throw new TransitDataError("invalid_key", 400);
  return raw;
};
const langOf = (raw: string = ""): Locale => {
  if (raw !== "en" && raw !== "hi") throw new TransitDataError("invalid_locale", 400);
  return raw;
};
const versionOf = (value: unknown) => {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1)
    throw new TransitDataError("invalid_version", 400);
  return value;
};

adminTransitRoute.onError((error, c) => {
  const status = error instanceof TransitDataError ? error.status : 503;
  c.header("Cache-Control", "private, no-store");
  return c.json(
    {
      error: {
        code: error instanceof TransitDataError ? error.message : "transit_operation_failed",
        message:
          error instanceof TransitDataError ? error.message : "Transit operation unavailable",
      },
    },
    status === 400 ? 400 : status === 404 ? 404 : status === 409 ? 409 : 503,
  );
});
adminTransitRoute.use(prefix + "/*", async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  await next();
});
adminTransitRoute.get(prefix + "/overview", read, async (c) => {
  const store = new TransitStore(c.env);
  const editions = await store.all<Row>("transit_editions?order=year.desc");
  const runs = await store.select<Row>("transit_generation_runs?order=started_at.desc&limit=30");
  return c.json({
    data: { editions, runs, alerts: await listAlerts(c.env), requiredYears: requiredYears() },
  });
});
adminTransitRoute.get(prefix + "/runs", read, async (c) =>
  c.json({
    data: await new TransitStore(c.env).select<Row>(
      "transit_generation_runs?order=started_at.desc&limit=50",
    ),
  }),
);
adminTransitRoute.get(prefix + "/alerts", read, async (c) =>
  c.json({ data: await listAlerts(c.env) }),
);
adminTransitRoute.get(prefix + "/editions/:year", read, async (c) => {
  const store = new TransitStore(c.env),
    year = yearOf(c.req.param("year"));
  const edition = await store.edition(year);
  if (!edition) throw new TransitDataError("edition_missing", 404);
  const snapshots = await store.select<Row>(
    "transit_edition_snapshots?year=" +
      eq(year) +
      "&select=revision,lang,candidate_id,library_revision,created_at,payload_hash&order=created_at.desc&limit=100",
  );
  const copy = await store.all<Row>(
    "transit_edition_copy?year=" + eq(year) + "&order=section_key.asc,lang.asc",
  );
  return c.json({ data: { edition, snapshots, copy } });
});
adminTransitRoute.get(prefix + "/library", read, async (c) => {
  const store = new TransitStore(c.env);
  const keys = await store.all<CopyKey>("transit_copy_library?order=copy_key.asc");
  return c.json({ data: keys });
});
adminTransitRoute.get(prefix + "/library/:key", read, async (c) => {
  const store = new TransitStore(c.env),
    key = keyOf(c.req.param("key"));
  const rows = await store.select<Translation>(
    "transit_copy_translations?copy_key=" + eq(key) + "&order=lang.asc",
  );
  return c.json({ data: rows });
});
adminTransitRoute.patch(prefix + "/library/:key/:lang", review, async (c) => {
  const store = new TransitStore(c.env),
    key = keyOf(c.req.param("key")),
    lang = langOf(c.req.param("lang"));
  const body = await c.req.json<Row>(),
    version = versionOf(body.lock_version);
  const meta = (
    await store.select<CopyKey>("transit_copy_library?copy_key=" + eq(key) + "&limit=1")
  )[0];
  if (!meta || typeof body.body !== "string") throw new TransitDataError("invalid_copy", 400);
  validateCopy(body.body, lang, meta.placeholders);
  const bodyHash = await hash(body.body);
  const rows = await store.patch<Translation>(
    "transit_copy_translations?copy_key=" +
      eq(key) +
      "&lang=" +
      eq(lang) +
      "&lock_version=" +
      eq(version),
    {
      body: body.body,
      body_hash: bodyHash,
      status: "draft",
      lock_version: version + 1,
      reviewed_at: null,
      reviewed_by: null,
      updated_by: c.get("admin").userId,
      updated_at: new Date().toISOString(),
    },
  );
  if (rows.length !== 1) throw new TransitDataError("version_conflict", 409);
  await writeAudit(store.creds, {
    actor: c.get("admin").userId,
    action: "transit.copy.edit",
    entity: "transit_copy_translations",
    details: { key, lang, body_hash: bodyHash },
  });
  return c.json({ data: rows[0] });
});
adminTransitRoute.post(prefix + "/library/review", review, async (c) => {
  const store = new TransitStore(c.env),
    body = await c.req.json<Row>(),
    actor = c.get("admin").userId;
  if (body.freeze === true) {
    const lib = await freezeLibrary(store, actor);
    await writeAudit(store.creds, {
      actor,
      action: "transit.library.approve",
      entity: "transit_library_revisions",
      details: { revision: lib.revision },
    });
    return c.json({ data: { revision: lib.revision } });
  }
  const key = keyOf(String(body.key ?? "")),
    lang = langOf(String(body.lang ?? "")),
    version = versionOf(body.lock_version);
  if (typeof body.body_hash !== "string") throw new TransitDataError("hash_required", 400);
  const rows = await store.patch<Translation>(
    "transit_copy_translations?copy_key=" +
      eq(key) +
      "&lang=" +
      eq(lang) +
      "&lock_version=" +
      eq(version) +
      "&body_hash=" +
      eq(body.body_hash),
    {
      status: "approved",
      reviewed_by: actor,
      reviewed_at: new Date().toISOString(),
      lock_version: version + 1,
    },
  );
  if (rows.length !== 1) throw new TransitDataError("version_conflict", 409);
  await writeAudit(store.creds, {
    actor,
    action: "transit.copy.review",
    entity: "transit_copy_translations",
    details: { key, lang, hash: body.body_hash },
  });
  return c.json({ data: rows[0] });
});
adminTransitRoute.patch(prefix + "/editions/:year/copy/:section/:lang", review, async (c) => {
  const store = new TransitStore(c.env),
    year = yearOf(c.req.param("year")),
    section = keyOf(c.req.param("section")),
    lang = langOf(c.req.param("lang")),
    body = await c.req.json<Row>();
  if (typeof body.text !== "string") throw new TransitDataError("invalid_copy", 400);
  validateCopy(body.text, lang, []);
  const data = { text: body.text },
    content_hash = await hash(data),
    actor = c.get("admin").userId;
  const existing = await store.select<Row>(
    "transit_edition_copy?year=" +
      eq(year) +
      "&section_key=" +
      eq(section) +
      "&lang=" +
      eq(lang) +
      "&limit=1",
  );
  const values = {
    body: data,
    content_hash,
    origin: "editorial",
    review_status: "draft",
    updated_by: actor,
    updated_at: new Date().toISOString(),
    reviewed_at: null,
    reviewed_by: null,
  };
  if (existing.length) {
    const version = versionOf(body.lock_version);
    const updated = await store.patch<Row>(
      "transit_edition_copy?year=" +
        eq(year) +
        "&section_key=" +
        eq(section) +
        "&lang=" +
        eq(lang) +
        "&lock_version=" +
        eq(version),
      { ...values, lock_version: version + 1 },
    );
    if (updated.length !== 1) throw new TransitDataError("version_conflict", 409);
  } else
    await store.insert("transit_edition_copy", [{ year, section_key: section, lang, ...values }]);
  await writeAudit(store.creds, {
    actor,
    action: "transit.edition_copy.edit",
    entity: "transit_edition_copy",
    details: { year, section, lang, content_hash },
  });
  return c.json({ data: { content_hash } });
});
adminTransitRoute.post(prefix + "/editions/:year/review", review, async (c) => {
  const store = new TransitStore(c.env),
    year = yearOf(c.req.param("year")),
    body = await c.req.json<Row>(),
    section = keyOf(String(body.section ?? "")),
    lang = langOf(String(body.lang ?? "")),
    version = versionOf(body.lock_version);
  if (typeof body.content_hash !== "string") throw new TransitDataError("hash_required", 400);
  const rows = await store.patch<Row>(
    "transit_edition_copy?year=" +
      eq(year) +
      "&section_key=" +
      eq(section) +
      "&lang=" +
      eq(lang) +
      "&lock_version=" +
      eq(version) +
      "&content_hash=" +
      eq(body.content_hash),
    {
      review_status: "approved",
      reviewed_at: new Date().toISOString(),
      reviewed_by: c.get("admin").userId,
      lock_version: version + 1,
    },
  );
  if (rows.length !== 1) throw new TransitDataError("version_conflict", 409);
  await writeAudit(store.creds, {
    actor: c.get("admin").userId,
    action: "transit.edition_copy.review",
    entity: "transit_edition_copy",
    details: { year, section, lang, content_hash: body.content_hash },
  });
  return c.json({ data: rows[0] });
});
adminTransitRoute.get(prefix + "/editions/:year/preview", read, async (c) => {
  const store = new TransitStore(c.env),
    year = yearOf(c.req.param("year")),
    lang = langOf(c.req.query("lang") ?? "en"),
    revision = c.req.query("revision");
  const edition = await store.edition(year);
  if (!edition || !edition.candidate_id) throw new TransitDataError("candidate_missing", 404);
  const snap = (
    await store.select<{
      revision: string;
      payload_hash: string | null;
      events: unknown;
      copy: unknown;
      edition_copy: unknown;
    }>(
      "transit_edition_snapshots?year=" +
        eq(year) +
        "&lang=" +
        eq(lang) +
        "&candidate_id=" +
        eq(edition.candidate_id) +
        (revision ? "&revision=" + eq(keyOf(revision)) : "") +
        "&select=revision,payload_hash,events:payload->events,copy:payload->copy,edition_copy:payload->edition_copy&order=created_at.desc&limit=1",
    )
  )[0];
  if (!snap || !snap.payload_hash) throw new TransitDataError("preview_unavailable", 404);
  return c.json({
    data: {
      revision: snap.revision,
      payload: { events: snap.events, copy: snap.copy, edition_copy: snap.edition_copy },
    },
  });
});

async function queue(
  env: Bindings,
  store: TransitStore,
  actor: string,
  year?: number,
  publish = false,
  revision?: string,
  lock?: number,
) {
  const requestKey = crypto.randomUUID(),
    runId = crypto.randomUUID();
  const years = year ? [year] : requiredYears();
  await store.insert("transit_generation_runs", [
    {
      id: runId,
      request_key: requestKey,
      trigger: "admin",
      years,
      status: "running",
      actor_id: actor,
      counts: { requested_revision: revision ?? null, expected_lock: lock ?? null },
      heartbeat_at: new Date().toISOString(),
    },
  ]);
  try {
    await dispatchGochar(env, requestKey, year, publish);
  } catch (error) {
    await store.patch("transit_generation_runs?id=" + eq(runId), {
      status: "failed",
      message: error instanceof Error ? error.message : "dispatch_failed",
      finished_at: new Date().toISOString(),
    });
    throw new TransitDataError("dispatch_failed", 503);
  }
  await writeAudit(store.creds, {
    actor,
    action: publish ? "transit.publish.request" : "transit.generate.request",
    entity: "transit_generation_runs",
    entity_id: runId,
    details: { years, revision },
  });
  return { runId, years };
}
adminTransitRoute.post(prefix + "/runs", requireCapability("transit.generate"), async (c) => {
  const body = await c.req.json<Row>().catch(() => ({}) as Row);
  const year = body.year === undefined ? undefined : yearOf(String(body.year));
  if (body.dry_run === true)
    return c.json({ data: { dry_run: true, years: year ? [year] : requiredYears() } });
  return c.json(
    { data: await queue(c.env, new TransitStore(c.env), c.get("admin").userId, year) },
    202,
  );
});
adminTransitRoute.post(
  prefix + "/editions/:year/publish",
  requireCapability("transit.publish"),
  async (c) => {
    const store = new TransitStore(c.env),
      year = yearOf(c.req.param("year")),
      body = await c.req.json<Row>(),
      version = versionOf(body.lock_version);
    const revision = keyOf(String(body.revision ?? ""));
    const edition = await store.edition(year);
    if (!edition || edition.lock_version !== version)
      throw new TransitDataError("version_conflict", 409);
    const pair = await store.snapshotHeaders(year, revision);
    if (
      pair.length !== 2 ||
      pair.some((s) => !s.payload_hash || s.candidate_id !== edition.candidate_id)
    )
      throw new TransitDataError("preview_pair_missing", 409);
    return c.json(
      { data: await queue(c.env, store, c.get("admin").userId, year, true, revision, version) },
      202,
    );
  },
);
adminTransitRoute.post(
  prefix + "/editions/:year/restore",
  requireCapability("transit.publish"),
  async (c) => {
    const body = await c.req.json<Row>(),
      revision = keyOf(String(body.revision ?? "")),
      year = yearOf(c.req.param("year"));
    return c.json({
      data: {
        revision: await restoreEdition(
          new TransitStore(c.env),
          year,
          revision,
          c.get("admin").userId,
        ),
      },
    });
  },
);
adminTransitRoute.post(
  prefix + "/alerts/:id/resolve",
  requireCapability("transit.manage"),
  async (c) => {
    const store = new TransitStore(c.env),
      id = keyOf(c.req.param("id")),
      actor = c.get("admin").userId;
    await store.patch("transit_alerts?id=" + eq(id) + "&resolved_at=is.null", {
      resolved_at: new Date().toISOString(),
      resolved_by: actor,
    });
    await writeAudit(store.creds, {
      actor,
      action: "transit.alert.resolve",
      entity: "transit_alerts",
      entity_id: id,
    });
    return c.json({ data: { resolved: true } });
  },
);

adminTransitRoute.get(prefix + "/editions/:year/overrides", read, async (c) => {
  const year = yearOf(c.req.param("year"));
  return c.json({
    data: await new TransitStore(c.env).all<Row>(
      "transit_overrides?year=" + eq(year) + "&order=created_at.desc,id.asc",
    ),
  });
});
adminTransitRoute.post(
  prefix + "/editions/:year/overrides",
  requireCapability("transit.override"),
  async (c) => {
    const store = new TransitStore(c.env),
      year = yearOf(c.req.param("year")),
      body = await c.req.json<Row>(),
      actor = c.get("admin").userId;
    if (
      body.field !== "annotation" ||
      typeof body.en !== "string" ||
      typeof body.hi !== "string" ||
      typeof body.reason !== "string" ||
      !body.reason.trim() ||
      body.reason.length > 1000
    )
      throw new TransitDataError("annotation_only", 400);
    validateCopy(body.en, "en", []);
    validateCopy(body.hi, "hi", []);
    const id = crypto.randomUUID(),
      value = { en: body.en, hi: body.hi },
      content_hash = await hash(value);
    await store.insert("transit_overrides", [
      {
        id,
        year,
        field: "annotation",
        override_value: value,
        reason: body.reason,
        created_by: actor,
        content_hash,
      },
    ]);
    await writeAudit(store.creds, {
      actor,
      action: "transit.annotation.create",
      entity: "transit_overrides",
      entity_id: id,
      details: { year, content_hash },
    });
    return c.json({ data: { id, content_hash } }, 201);
  },
);
adminTransitRoute.post(prefix + "/overrides/:id/review", review, async (c) => {
  const store = new TransitStore(c.env),
    id = keyOf(c.req.param("id")),
    body = await c.req.json<Row>(),
    actor = c.get("admin").userId;
  if (typeof body.content_hash !== "string") throw new TransitDataError("hash_required", 400);
  const rows = await store.patch<Row>(
    "transit_overrides?id=" +
      eq(id) +
      "&field=eq.annotation&revoked_at=is.null&content_hash=" +
      eq(body.content_hash),
    { reviewed_by: actor, reviewed_at: new Date().toISOString() },
  );
  if (rows.length !== 1) throw new TransitDataError("annotation_version_conflict", 409);
  await writeAudit(store.creds, {
    actor,
    action: "transit.annotation.review",
    entity: "transit_overrides",
    entity_id: id,
    details: { content_hash: body.content_hash },
  });
  return c.json({ data: rows[0] });
});
adminTransitRoute.post(
  prefix + "/overrides/:id/revoke",
  requireCapability("transit.override"),
  async (c) => {
    const store = new TransitStore(c.env),
      id = keyOf(c.req.param("id")),
      body = await c.req.json<Row>(),
      actor = c.get("admin").userId;
    if (typeof body.reason !== "string" || !body.reason.trim() || body.reason.length > 1000)
      throw new TransitDataError("reason_required", 400);
    const rows = await store.patch<Row>(
      "transit_overrides?id=" + eq(id) + "&field=eq.annotation&revoked_at=is.null",
      { revoked_by: actor, revoked_at: new Date().toISOString(), revoked_reason: body.reason },
    );
    if (rows.length !== 1) throw new TransitDataError("annotation_not_active", 409);
    await writeAudit(store.creds, {
      actor,
      action: "transit.annotation.revoke",
      entity: "transit_overrides",
      entity_id: id,
    });
    return c.json({ data: rows[0] });
  },
);
