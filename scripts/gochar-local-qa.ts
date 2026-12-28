/** Isolated PostgreSQL-WASM QA. Set GOCHAR_PGLITE_MODULE to the installed
 * @electric-sql/pglite dist/index.js; never set production database credentials.
 * The REST adapter is a test-only subset of the queries used by Gochar. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/app";
import { runGocharWatchdog } from "../src/transit/alerts";
import { ensureCurrentAndNext } from "../src/transit/ensure";
import { TransitStore } from "../src/transit/repository";

const modulePath = process.env.GOCHAR_PGLITE_MODULE;
if (!modulePath) throw new Error("Set GOCHAR_PGLITE_MODULE");
const { PGlite } = await import(modulePath);
const db = new PGlite();
await db.exec("create role anon;create role authenticated;create role service_role bypassrls;");
const migration = (name: string) =>
  readFileSync(new URL("../supabase/migrations/" + name, import.meta.url), "utf8");
const cleanDb = new PGlite();
await cleanDb.exec(
  "create role anon;create role authenticated;create role service_role bypassrls;",
);
await cleanDb.exec(migration("20261224120000_gochar_transit_foundation.sql"));
await cleanDb.exec(migration("20261227133428_gochar_recovery.sql"));
assert.equal(
  Number((await cleanDb.query("select count(*) from transit_edition_snapshots")).rows[0].count),
  0,
);
await cleanDb.close();
await db.exec(migration("20261224120000_gochar_transit_foundation.sql"));
await db.exec(
  "insert into transit_editions(year,status,published_revision) values(2027,'published','r1');insert into transit_edition_snapshots(revision,year,lang,payload) values('r1',2027,'en','{\"events\":[]}');",
);
await db.exec(migration("20261227133428_gochar_recovery.sql"));
await db.exec(
  "create table audit_log(id uuid default gen_random_uuid(),actor text,action text,entity text,entity_id text,details jsonb,created_at timestamptz default now());create table admin_users(user_id text primary key,email text,role text,display_name text,is_active boolean,must_change_password boolean);insert into admin_users values('00000000-0000-0000-0000-000000000001','qa@example.invalid','admin','QA',true,false);",
);
const count = async (sql: string) => Number((await db.query(sql)).rows[0].count);
assert.equal(await count("select count(*) from transit_edition_snapshots where revision='r1'"), 1);
assert.equal(
  await count(
    "select count(*) from pg_tables where schemaname='public' and tablename like 'transit_%' and rowsecurity",
  ),
  13,
);
const tables = (
  await db.query(
    "select tablename from pg_tables where schemaname='public' and tablename like 'transit_%'",
  )
).rows.map((row: Record<string, unknown>) => String(row.tablename));
for (const table of tables)
  for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const result = await db.query("select has_table_privilege($1,$2,$3) as allowed", [
        role,
        table,
        privilege,
      ]);
      assert.equal(
        result.rows[0].allowed,
        role === "service_role",
        role + " " + table + " " + privilege,
      );
    }
  }
console.log("Legacy migration, 13 RLS tables and direct access revocation passed.");

const identifier = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error("invalid SQL identifier " + name);
  return '"' + name + '"';
};
function projection(raw: string | null) {
  if (!raw || raw === "*") return "*";
  return raw
    .split(",")
    .map((field) => {
      if (field.includes(":payload->")) {
        const [alias, path] = field.split(":");
        return (
          "payload" +
          path!
            .split("->")
            .slice(1)
            .map((k) =>
              /^\d+$/.test(k) ? "->" + Number(k) : "->'" + identifier(k).slice(1, -1) + "'",
            )
            .join("") +
          " as " +
          identifier(alias!)
        );
      }
      return identifier(field);
    })
    .join(",");
}
function filters(query: URLSearchParams, values: unknown[]) {
  const where: string[] = [];
  for (const [key, raw] of query.entries()) {
    if (["select", "limit", "offset", "order"].includes(key)) continue;
    const col = identifier(key);
    if (raw === "is.null") {
      where.push(col + " is null");
      continue;
    }
    if (raw === "not.is.null") {
      where.push(col + " is not null");
      continue;
    }
    const [op, ...rest] = raw.split(".");
    const val = rest.join(".");
    if (op === "in") {
      const list = val.replace(/^\(|\)$/g, "").split(",");
      where.push(
        col +
          " in (" +
          list
            .map((v) => {
              values.push(v);
              return "$" + values.length;
            })
            .join(",") +
          ")",
      );
      continue;
    }
    values.push(val);
    where.push(
      col +
        (op === "eq" ? "=" : op === "gt" ? ">" : op === "lt" ? "<" : op === "gte" ? ">=" : " = ") +
        "$" +
        values.length,
    );
  }
  return where.length ? " where " + where.join(" and ") : "";
}
const originalFetch = globalThis.fetch;
let dispatches = 0,
  emails = 0;
const env = {
  SUPABASE_URL: "http://gochar-db.test",
  SUPABASE_SERVICE_ROLE_KEY: "qa-local-only",
  ENV: "development",
  ALLOW_LOCALHOST_CORS: "true",
  GOCHAR_WORKFLOW_GITHUB_TOKEN: "qa-token",
  GOCHAR_AUTOMATION_ENABLED: "true",
  ALERT_EMAIL_TO: "qa@example.invalid",
  SEND_EMAIL: {
    send: async () => {
      emails++;
    },
  },
};
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.hostname === "api.github.com") {
    dispatches++;
    return new Response(null, { status: 204 });
  }
  if (url.hostname !== "gochar-db.test") {
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1")
      return originalFetch(input, init);
    return Response.json({ error: "QA isolates network" }, { status: 503 });
  }
  if (url.pathname === "/auth/v1/user")
    return Response.json({
      id: "00000000-0000-0000-0000-000000000001",
      email: "qa@example.invalid",
    });
  const table = identifier(url.pathname.split("/").at(-1)!);
  const method = request.method;
  try {
    if (method === "POST") {
      const raw = await request.json();
      const rows = Array.isArray(raw) ? raw : [raw];
      const keys = Object.keys(rows[0]).map(identifier).join(",");
      const sql =
        "insert into " +
        table +
        "(" +
        keys +
        ") select " +
        keys +
        " from jsonb_populate_recordset(null::" +
        table +
        ",$1::jsonb)" +
        (request.headers.get("prefer")?.includes("ignore-duplicates")
          ? " on conflict do nothing"
          : "");
      await db.query(sql, [JSON.stringify(rows)]);
      return new Response(null, { status: 201 });
    }
    if (method === "PATCH") {
      const row = await request.json();
      const keys = Object.keys(row).map(identifier).join(",");
      const params: unknown[] = [JSON.stringify(row)];
      const sql =
        "update " +
        table +
        " set (" +
        keys +
        ")=(select " +
        keys +
        " from jsonb_populate_record(null::" +
        table +
        ",$1::jsonb))" +
        filters(url.searchParams, params) +
        " returning *";
      return Response.json((await db.query(sql, params)).rows);
    }
    const params: unknown[] = [];
    let sql =
      "select " +
      projection(url.searchParams.get("select")) +
      " from " +
      table +
      filters(url.searchParams, params);
    const order = url.searchParams.get("order");
    if (order)
      sql +=
        " order by " +
        order
          .split(",")
          .map((s) => {
            const [key, dir] = s.split(".");
            return identifier(key!) + " " + (dir === "desc" ? "desc" : "asc");
          })
          .join(",");
    if (url.searchParams.has("limit")) sql += " limit " + Number(url.searchParams.get("limit"));
    if (url.searchParams.has("offset")) sql += " offset " + Number(url.searchParams.get("offset"));
    const rows = (await db.query(sql, params)).rows;
    return Response.json(rows);
  } catch (error) {
    console.error("QA DB", method, table, error instanceof Error ? error.message : error);
    return Response.json(
      { error: "qa_database_error" },
      { status: String(error).includes("duplicate") ? 409 : 500 },
    );
  }
};
const first = await ensureCurrentAndNext(env, {
  now: new Date("2026-12-27T00:00:00Z"),
  publish: true,
  requestKey: "qa-initial",
});
console.log("Initial generation", first);
assert.deepEqual(first.blocked, []);
assert.equal(await count("select count(*) from transit_events"), 177);
assert.equal(await count("select count(*) from transit_internal_events"), 346);
assert.equal(await count("select count(*) from transit_verification_ledger"), 523);
assert.equal(await count("select count(*) from transit_copy_translations"), 922);
assert.equal(await count("select count(*) from transit_edition_snapshots"), 5);
const repeat = await ensureCurrentAndNext(env, {
  now: new Date("2026-12-27T01:00:00Z"),
  publish: true,
  requestKey: "qa-repeat",
});
assert.deepEqual(repeat.blocked, []);
assert.equal(await count("select count(*) from transit_edition_snapshots"), 5);
const store = new TransitStore(env);
const lease = await store.acquire(2027);
await assert.rejects(() => store.acquire(2027), /edition_busy/);
await store.release(lease);
const execCtx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} };
const call = (path: string, init?: RequestInit) =>
  app.fetch(new Request("http://localhost" + path, init), env, execCtx);
const gated = await app.fetch(
  new Request("http://localhost/api/v1/transit/editions"),
  { ...env, ENV: "production" },
  execCtx,
);
assert.equal(gated.status, 503);
const enabled = await app.fetch(
  new Request("http://localhost/api/v1/transit/editions"),
  { ...env, ENV: "production", GOCHAR_PUBLIC_ENABLED: "true" },
  execCtx,
);
assert.equal(enabled.status, 200);
let checked = 0;
for (const year of [2027, 2028])
  for (const lang of ["en", "hi"]) {
    for (const suffix of [
      "",
      ...["sun", "moon", "mars", "mercury", "jupiter", "venus", "saturn", "rahu", "ketu"].map(
        (p) => "/planets/" + p,
      ),
      ...[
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
      ].map((s) => "/moon-signs/" + s),
      "/sade-sati",
      "/eclipses",
      "/events",
      "/calendar.ics",
    ]) {
      const response = await call("/api/v1/transit/editions/" + year + suffix + "?lang=" + lang);
      assert.equal(response.status, 200, suffix + " " + year + " " + lang);
      if (!suffix.endsWith(".ics")) {
        const payload = await response.json();
        assert.ok(payload.data);
        if (!suffix) assert.equal(Object.keys(payload.data.initial_states).length, 9);
        if (suffix.startsWith("/planets/")) {
          assert.ok(payload.data.initial_state);
          assert.equal(payload.data.sign_effects.length, 12);
          assert.ok(
            payload.data.sign_effects.every((item: { periods: unknown[] }) => item.periods.length),
          );
        }
      }
      checked++;
    }
  }
for (const year of [2027, 2028])
  for (const lang of ["en", "hi"]) {
    for (const scope of [
      "scope=all&types=major",
      "scope=planet&planet=jupiter&types=all",
      "scope=sign&sign=aries&types=all",
      "scope=sade-sati&types=all",
      "scope=eclipses&types=all",
    ]) {
      const path = "/api/v1/transit/editions/" + year + "/calendar.ics?lang=" + lang + "&" + scope;
      const countResponse = await call(path + "&format=count");
      assert.equal(countResponse.status, 200);
      const data = (await countResponse.json()).data;
      const summaryResponse = await call(path + "&format=summary");
      assert.equal(summaryResponse.status, 200);
      const summary = (await summaryResponse.json()).data;
      const icsResponse = await call(path);
      assert.equal(icsResponse.status, 200);
      assert.ok(icsResponse.headers.get("content-type")?.startsWith("text/calendar"));
      assert.ok(icsResponse.headers.get("content-disposition")?.includes(data.filename));
      assert.notEqual(icsResponse.headers.get("etag"), countResponse.headers.get("etag"));
      const ics = await icsResponse.text();
      const uids = [...ics.matchAll(/^UID:(.+)\r$/gm)].map((match) => match[1]);
      assert.equal(new Set(uids).size, data.total);
      assert.equal(summary.events.length, data.total);
      assert.equal(summary.revision, data.revision);
      assert.equal(uids.length, data.total);
      checked += 3;
    }
  }
assert.equal((await call("/api/v1/transit/editions/2030")).status, 404);
assert.equal((await call("/api/v1/transit/editions/2027/planets/invalid")).status, 400);
assert.equal((await call("/api/v1/transit/editions/2027?lang=xx")).status, 400);
console.log("Published API and locale checks", checked);
const token = (nonce: string) =>
  "x." + btoa(JSON.stringify({ iat: Math.floor(Date.now() / 1000), aal: "aal2", nonce })) + ".x";
const headers = { Authorization: "Bearer " + token("admin"), "Content-Type": "application/json" };
async function admin(path: string, method = "GET", body?: Record<string, unknown>) {
  const response = await call("/api/v1/admin/transit" + path, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  assert.ok(
    response.ok,
    path + " " + response.status + " " + (response.ok ? "" : await response.text()),
  );
  return (await response.json()).data;
}
const runCount = await count("select count(*) from transit_generation_runs");
await admin("/runs", "POST", { year: 2027, dry_run: true });
assert.equal(await count("select count(*) from transit_generation_runs"), runCount);
const key = "lib.planet_sign.sun.aries";
for (const lang of ["en", "hi"]) {
  const current = (await admin("/library/" + key)).find(
    (item: Record<string, unknown>) => item.lang === lang,
  );
  const text =
    current.body + (lang === "en" ? " Consider a measured pace." : " संतुलित गति पर ध्यान दीजिए।");
  const saved = await admin("/library/" + key + "/" + lang, "PATCH", {
    body: text,
    lock_version: current.lock_version,
  });
  await admin("/library/review", "POST", {
    key,
    lang,
    body_hash: saved.body_hash,
    lock_version: saved.lock_version,
  });
}
await admin("/library/review", "POST", { freeze: true });
const oldRevision = (await admin("/editions/2027")).edition.published_revision;
const annotation = await admin("/editions/2027/overrides", "POST", {
  field: "annotation",
  en: "Use this calendar for planning and reflection.",
  hi: "इस पंचांग का उपयोग योजना और चिंतन के लिए करें।",
  reason: "QA editorial review",
});
await admin("/overrides/" + annotation.id + "/review", "POST", {
  content_hash: annotation.content_hash,
});
const editGeneration = await ensureCurrentAndNext(env, {
  year: 2027,
  force: true,
  publish: false,
  requestKey: "qa-edited-candidate",
});
assert.deepEqual(editGeneration.blocked, []);
const edited = await admin("/editions/2027");
assert.equal(edited.edition.published_revision, oldRevision);
const newRevision = edited.snapshots.find(
  (item: Record<string, unknown>) => item.revision !== oldRevision && item.payload_hash,
).revision;
for (const lang of ["en", "hi"]) {
  const preview = await admin("/editions/2027/preview?lang=" + lang + "&revision=" + newRevision);
  assert.equal(preview.revision, newRevision);
  assert.ok(preview.payload.edition_copy["annotation." + annotation.id]);
}
const request = await admin("/editions/2027/publish", "POST", {
  revision: newRevision,
  lock_version: edited.edition.lock_version,
});
const run = (
  await db.query("select request_key from transit_generation_runs where id=$1", [request.runId])
).rows[0];
const published = await ensureCurrentAndNext(env, {
  year: 2027,
  force: true,
  publish: true,
  requestKey: run.request_key,
});
assert.deepEqual(published.blocked, []);
assert.equal((await admin("/editions/2027")).edition.published_revision, newRevision);
await admin("/editions/2027/restore", "POST", { revision: oldRevision });
assert.equal((await admin("/editions/2027")).edition.published_revision, oldRevision);
await admin("/overrides/" + annotation.id + "/revoke", "POST", { reason: "QA complete" });
await db.exec("update admin_users set role='viewer'");
const viewer = await call("/api/v1/admin/transit/runs", {
  method: "POST",
  headers: { ...headers, Authorization: "Bearer " + token("viewer") },
  body: JSON.stringify({ dry_run: true }),
});
assert.equal(viewer.status, 403);
await db.exec("update admin_users set role='admin'");
console.log(
  "Admin dry-run, bilingual editing/review, private preview, publication, restore and viewer denial passed.",
);
const initialDispatches = dispatches;
await runGocharWatchdog({ ...env, ENV: "production" }, new Date("2027-11-16T05:00:00Z"));
assert.equal(dispatches, initialDispatches + 1);
assert.equal(emails, 1);
await runGocharWatchdog({ ...env, ENV: "production" }, new Date("2027-11-16T05:30:00Z"));
assert.equal(dispatches, initialDispatches + 1);
assert.equal(emails, 1);
console.log("Recovery dispatch and duplicate alert suppression passed.");
if (!process.argv.includes("--serve")) {
  const next = await ensureCurrentAndNext(env, {
    now: new Date("2027-11-16T06:00:00Z"),
    publish: true,
    requestKey: "qa-next-year",
  });
  assert.deepEqual(next.years, [2027, 2028, 2029]);
  assert.deepEqual(next.blocked, []);
  await db.query("update transit_generation_runs set finished_at=$1,started_at=$1 where id=$2", [
    "2027-11-16T06:05:00Z",
    next.runId,
  ]);
  await runGocharWatchdog({ ...env, ENV: "production" }, new Date("2027-11-16T07:00:00Z"));
  assert.equal(await count("select count(*) from transit_alerts where resolved_at is null"), 0);
  console.log("2029 automatic generation, recovery and alert resolution passed.");
}
if (process.argv.includes("--serve")) {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 4390,
    fetch(req) {
      return app.fetch(req, env, execCtx);
    },
  });
  console.log("Local Gochar QA API listening", server.port);
} else await db.close();
