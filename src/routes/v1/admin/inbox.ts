/**
 * S29 inbox revamp — the request-management inbox API (story:
 * docs/plan/inbox-revamp.md). Evolves Admin Phase 2 in place, additively.
 *
 * What changed from Phase 2 (owner decisions D1–D3):
 *  - the status model is CONFIG-DRIVEN (site_settings.inbox.workflow via
 *    lib/inbox-flow.ts) — 5 statuses, verify-before-close RETIRED,
 *    resolved/closed can re-open (inbox.reopen capability);
 *  - GET /admin/inbox — ONE unified list across consultation + puja +
 *    message kinds (the admin_inbox_requests view), with cross-kind
 *    search/filter/sort/pagination;
 *  - GET /admin/inbox/counters — status tabs that also filter;
 *  - POST /admin/inbox/bulk — ≤100 per-item results;
 *  - GET /admin/inbox/activity — the append-only audit timeline;
 *  - optimistic locking via an `updated_at` echo → 409 conflict (the
 *    *_touch DB trigger keeps the token honest for out-of-route writes);
 *  - priority (low/normal/high/urgent) + read-marking (read_at/read_by)
 *    + attachments list + assignee embed on every detail;
 *  - notes: author-only edit + soft delete + @mention notifications
 *    (message-kind notes are legal too);
 *  - GET /admin/notifications + POST …/read — the in-app notification feed;
 *  - POST /admin/requests/:id/reply — emails the client when the
 *    SEND_EMAIL binding exists, honest 503 when it does not.
 *
 * Unchanged invariants: PII masking for roles without inbox.read_pii is
 * enforced HERE (service-role bypasses RLS); booking_manager (the staff
 * tier) may only touch rows where assignee_id IS NULL or is themselves —
 * enforced server-side on list, detail, PATCH, bulk and notes; every
 * full-PII read, mutation, export and reply is audited (append-only).
 */
import { type Context, Hono } from "hono";
import type { AppEnvWithAdmin } from "../../../env";
import { type AdminContext, requireCapability } from "../../../lib/admin-auth";
import { diffBeforeAfter, writeAudit } from "../../../lib/audit";
import {
  allowedTransitions,
  assertTransition,
  CLOSED_STATUS,
  isReopenTransition,
  isResolutionStatus,
  loadWorkflow,
  OPEN_STATUS,
  TransitionError,
  type WorkflowConfig,
} from "../../../lib/inbox-flow";
import {
  fetchNotifiableAdmins,
  type NotifyRequestKind,
  notifyAssignment,
  notifyMentions,
  notifyStatusChange,
} from "../../../lib/inbox-notify";
import { maskRequestRow } from "../../../lib/mask";
import { adminActionLimited } from "../../../lib/rate-limit";
import { rest, restList, type SupabaseCreds, storage, supabaseCreds } from "../../../lib/supabase";

type Env = AppEnvWithAdmin;

export const adminInboxRoute = new Hono<Env>();

/** Workflow columns present on both request tables (0015 + 20261204120000). */
const WORKFLOW_COLUMNS =
  "scheduled_for,assignee_id,is_test,archived_at,verified_at,verified_by,closed_reason,closed_at,read_at,read_by";

/** Per-table shape map — the single place that knows each table's columns. */
interface RequestKindSpec {
  table: string;
  kind: NotifyRequestKind;
  /** PostgREST select for list + detail reads */
  columns: string;
  /** the submitted preferred date (per-table: phase-2 review #6) */
  dateColumn: string;
  /** which mask.ts fields apply to this table */
  mask: { phone?: string; email?: string; birth?: string; consent?: string };
  /** the human label for notifications (kept in the pre-read select) */
  labelSelect: string;
}

const REQUEST_KINDS: Record<"consultation" | "puja", RequestKindSpec> = {
  consultation: {
    table: "consultation_requests",
    kind: "consultation",
    columns: `id,name,phone,email,topic,preferred_date,preferred_time,birth_details,birth_details_consent,vastu_details,message,status,priority,created_at,updated_at,${WORKFLOW_COLUMNS}`,
    dateColumn: "preferred_date",
    mask: {
      phone: "phone",
      email: "email",
      birth: "birth_details",
      consent: "birth_details_consent",
    },
    labelSelect: "id,name,topic",
  },
  puja: {
    table: "puja_requests",
    kind: "puja",
    columns: `id,name,phone,email,puja_id,gotra,date,location,language,message,status,priority,created_at,updated_at,${WORKFLOW_COLUMNS},puja:pujas(name)`,
    dateColumn: "date",
    mask: { phone: "phone", email: "email" },
    labelSelect: "id,name,puja:pujas(name)",
  },
};

const MESSAGE_COLUMNS = `id,name,email,subject,message,status,priority,created_at,updated_at,assignee_id,is_test,archived_at,closed_reason,closed_at,read_at,read_by`;

/** Label used in notifications / audit details for a request row. */
function labelOf(kind: NotifyRequestKind, row: Record<string, unknown>): string {
  if (kind === "consultation") return String(row.topic ?? row.name ?? "Consultation request");
  if (kind === "puja") {
    const puja = row.puja as { name?: unknown } | undefined;
    return String(puja?.name ?? row.name ?? "Puja request");
  }
  return String(row.subject ?? row.name ?? "Contact message");
}

const PRIORITY_VALUES = ["low", "normal", "high", "urgent"] as const;

const VIEW_COLUMNS =
  "kind,id,name,phone,email,subject,priority,status,assignee_id,read_at,is_test,archived_at,created_at,updated_at";

/** request_kind → backing table (the view never carries the raw columns). */
const KIND_TABLES: Record<NotifyRequestKind, string> = {
  consultation: "consultation_requests",
  puja: "puja_requests",
  message: "contact_messages",
};

function credsMissing(c: { json: (body: unknown, status?: number) => Response }) {
  return c.json(
    {
      error: {
        code: "service_unavailable",
        message: "Admin endpoints require backend auth credentials.",
      },
    },
    503,
  );
}

function badRequest(c: { json: (body: unknown, status?: number) => Response }, message: string) {
  return c.json({ error: { code: "validation_error", message } }, 400);
}

function forbidden(c: { json: (body: unknown, status?: number) => Response }, message: string) {
  return c.json({ error: { code: "forbidden", message } }, 403);
}

function paginate(q: Record<string, string>) {
  const page = Math.max(1, Number(q.page ?? "1") || 1);
  const perPage = Math.min(100, Math.max(1, Number(q.per_page ?? "25") || 25));
  return { page, perPage, offset: (page - 1) * perPage };
}

/** The caller's role decides masking; capabilities come from requireAdmin. */
function fullPii(admin: AdminContext): boolean {
  return admin.capabilities.includes("inbox.read_pii");
}

function canReopen(admin: AdminContext): boolean {
  return admin.capabilities.includes("inbox.reopen");
}

/**
 * Staff scoping (AC 8): booking_manager works only rows that are
 * unassigned or assigned to them. Server-enforced on list, detail, PATCH,
 * bulk and notes — never just hidden in the UI.
 */
function isStaffScoped(admin: AdminContext): boolean {
  return admin.role === "booking_manager";
}

function canAccessRow(admin: AdminContext, row: Record<string, unknown>): boolean {
  if (!isStaffScoped(admin)) return true;
  const assignee = row.assignee_id;
  return assignee === null || assignee === undefined || assignee === admin.userId;
}

/** Free-text search token — strip characters that break PostgREST or() lists. */
function safeQuery(raw: string): string {
  return raw
    .replace(/[(),*\\]/g, " ")
    .trim()
    .slice(0, 80);
}

function isIsoDate(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function requestKindOf(type: unknown): "consultation" | "puja" {
  return type === "puja" ? "puja" : "consultation";
}

/** All three kinds share the notes/attachments/unified surfaces. */
function anyKindOf(type: unknown): NotifyRequestKind {
  return type === "puja" ? "puja" : type === "message" ? "message" : "consultation";
}

function isPriority(v: unknown): v is (typeof PRIORITY_VALUES)[number] {
  return typeof v === "string" && (PRIORITY_VALUES as readonly string[]).includes(v);
}

/* ---------------------------------------------------------------------------
 * Shared list-filter builder for the per-kind tables (GET /admin/requests +
 * export.csv must match exactly). Test/archive semantics (phase-2 review #5):
 *   default        → is_test=false AND archived_at IS NULL
 *   include_test=1 → the is_test filter is dropped (flagged rows shown)
 *   is_test=true   → ONLY flagged rows (implies include)
 *   archived=true  → ONLY archived; archived=any → both; default → live only
 * ------------------------------------------------------------------------- */
function applyRequestFilters(
  params: URLSearchParams,
  kind: RequestKindSpec,
  q: Record<string, string>,
  canSeePii: boolean,
  workflow: WorkflowConfig,
  admin?: AdminContext,
): { ok: true } | { ok: false; message: string } {
  const status = q.status ?? "";
  if (status) {
    if (!workflow.statuses.includes(status as never)) {
      return { ok: false, message: `status must be one of: ${workflow.statuses.join(", ")}` };
    }
    params.set("status", `eq.${status}`);
  }
  if (q.priority) {
    if (!isPriority(q.priority)) {
      return { ok: false, message: `priority must be one of: ${PRIORITY_VALUES.join(", ")}` };
    }
    params.set("priority", `eq.${q.priority}`);
  }
  if (q.date_from || q.date_to) {
    if (q.date_from && !isIsoDate(q.date_from))
      return { ok: false, message: "date_from must be YYYY-MM-DD" };
    if (q.date_to && !isIsoDate(q.date_to))
      return { ok: false, message: "date_to must be YYYY-MM-DD" };
    if (q.date_from) params.set(kind.dateColumn, `gte.${q.date_from}`);
    if (q.date_to) params.append(kind.dateColumn, `lte.${q.date_to}`);
  }
  if (q.topic) {
    // consultation-only filter (phase-2 review #8); ignored on the puja tab
    if (kind.kind === "consultation") params.set("topic", `eq.${safeQuery(q.topic)}`);
  }
  if (q.puja_id) {
    if (kind.kind === "puja") params.set("puja_id", `eq.${safeQuery(q.puja_id)}`);
  }
  if (q.older_than === "24h") {
    // SLA view: awaiting first action for more than a day (matches /admin/stats
    // older_24h). An explicit status filter wins when both are given.
    if (!status) params.set("status", `in.(${OPEN_STATUS})`);
    params.set("created_at", `lt.${new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()}`);
  }
  if (q.is_test === "true") {
    params.set("is_test", "eq.true");
  } else if (q.include_test !== "true") {
    params.set("is_test", "eq.false");
  }
  if (q.archived === "true") {
    params.set("archived_at", "not.is.null");
  } else if (q.archived !== "any") {
    params.set("archived_at", "is.null");
  }
  const search = safeQuery(q.q ?? "");
  if (search) {
    // Existence-oracle guard (phase-2 review #7): phone/email search is
    // limited to inbox.read_pii holders — a masked role searching "98765"
    // must not be able to probe which phone numbers exist.
    if (canSeePii) {
      params.set("or", `(name.ilike.*${search}*,phone.ilike.*${search}*,email.ilike.*${search}*)`);
    } else {
      params.set("name", `ilike.*${search}*`);
    }
  }
  if (admin && isStaffScoped(admin)) {
    params.set("assignee_id", `or.(is.null,eq.${admin.userId})`);
  }
  return { ok: true };
}

/* ---------------------------------------------------------------------------
 * Unified-view filters (GET /admin/inbox + counters share this). PostgREST
 * allows one or= param per query, so staff scoping + search nest into a
 * single and=(or(…),or(…)) expression when both apply.
 * ------------------------------------------------------------------------- */
function applyUnifiedFilters(
  params: URLSearchParams,
  q: Record<string, string>,
  canSeePii: boolean,
  workflow: WorkflowConfig,
  admin: AdminContext,
): { ok: true } | { ok: false; message: string } {
  const status = q.status ?? "";
  if (status) {
    if (!workflow.statuses.includes(status as never)) {
      return { ok: false, message: `status must be one of: ${workflow.statuses.join(", ")}` };
    }
    params.set("status", `eq.${status}`);
  }
  const type = q.type ?? "";
  if (type && !["consultation", "puja", "message"].includes(type)) {
    return { ok: false, message: "type must be one of: consultation, puja, message" };
  }
  if (type) params.set("kind", `eq.${type}`);
  if (q.priority) {
    if (!isPriority(q.priority)) {
      return { ok: false, message: `priority must be one of: ${PRIORITY_VALUES.join(", ")}` };
    }
    params.set("priority", `eq.${q.priority}`);
  }
  const assignee = q.assignee ?? "";
  if (assignee === "me") params.set("assignee_id", `eq.${admin.userId}`);
  else if (assignee === "unassigned") params.set("assignee_id", "is.null");
  else if (assignee) {
    if (assignee.length > 64)
      return { ok: false, message: "assignee must be me, unassigned or a staff id" };
    params.set("assignee_id", `eq.${safeQuery(assignee)}`);
  }
  if (q.date_from || q.date_to) {
    if (q.date_from && !isIsoDate(q.date_from))
      return { ok: false, message: "date_from must be YYYY-MM-DD" };
    if (q.date_to && !isIsoDate(q.date_to))
      return { ok: false, message: "date_to must be YYYY-MM-DD" };
    if (q.date_from) params.set("created_at", `gte.${q.date_from}`);
    if (q.date_to) params.append("created_at", `lte.${q.date_to}T23:59:59.999Z`);
  } else if (q.older_than === "24h") {
    // Dashboard SLA deep-link (?older_than=24h): awaiting a first action for
    // more than a day — phase-2 semantics kept (an explicit status filter
    // wins; a date range, when present, replaces the SLA cutoff entirely).
    if (!status) params.set("status", `in.(${OPEN_STATUS})`);
    params.set("created_at", `lt.${new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()}`);
  }
  if (q.is_test === "true") params.set("is_test", "eq.true");
  else if (q.include_test !== "true") params.set("is_test", "eq.false");
  if (q.archived === "true") params.set("archived_at", "not.is.null");
  else if (q.archived !== "any") params.set("archived_at", "is.null");

  const search = safeQuery(q.q ?? "");
  const scoped = isStaffScoped(admin);
  const scopeOr = scoped ? `assignee_id.is.null,assignee_id.eq.${admin.userId}` : "";
  let searchOr = "";
  if (search) {
    // Existence-oracle guard (phase-2 review #7) on the unified view too.
    searchOr = canSeePii
      ? `name.ilike.*${search}*,phone.ilike.*${search}*,email.ilike.*${search}*,subject.ilike.*${search}*`
      : `name.ilike.*${search}*,subject.ilike.*${search}*`;
  }
  if (scopeOr && searchOr) params.set("and", `(or(${scopeOr}),or(${searchOr}))`);
  else if (scopeOr) params.set("or", `(${scopeOr})`);
  else if (searchOr) params.set("or", `(${searchOr})`);
  return { ok: true };
}

/* ----------------------------- per-kind list ------------------------------ */

adminInboxRoute.get("/admin/requests", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const q = c.req.query();
  const kind = REQUEST_KINDS[requestKindOf(q.type)];
  const workflow = await loadWorkflow(creds);
  const { page, perPage, offset } = paginate(q);
  const params = new URLSearchParams({
    select: kind.columns,
    order: "created_at.desc",
    limit: String(perPage),
    offset: String(offset),
  });
  const filters = applyRequestFilters(params, kind, q, fullPii(admin), workflow, admin);
  if (!filters.ok) return badRequest(c, filters.message);
  const listing = await restList(creds, `${kind.table}?${params.toString()}`);
  if (!listing.ok)
    return c.json({ error: { code: "internal_error", message: "Request listing failed" } }, 500);
  const pii = fullPii(admin);
  return c.json({
    data: {
      type: kind.kind,
      requests: listing.rows.map((r) => maskRequestRow(r, pii, kind.mask)),
    },
    meta: { page, per_page: perPage, total: listing.total, workflow },
  });
});

/* --------------------- static paths BEFORE :id --------------------------- */

/** Staff directory for the drawer's assignee select. booking_manager assigns
 * requests but holds no users.manage, so the panel needs an inbox-scoped read
 * of active staff (names + emails only). */
adminInboxRoute.get("/admin/requests/assignees", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const listing = await restList(
    creds,
    "admin_users?select=user_id,display_name,email,role&is_active=eq.true&order=display_name.asc",
  );
  if (!listing.ok)
    return c.json({ error: { code: "internal_error", message: "Staff listing failed" } }, 500);
  return c.json({ data: listing.rows });
});

// The subtree GET gate is inbox.read — but the export carries FULL PII for
// every role, so it needs its own stricter capability (inbox.export is held
// by booking_manager/admin/super_admin only; viewer reads masked lists).
adminInboxRoute.get("/admin/requests/export.csv", requireCapability("inbox.export"), async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  if (adminActionLimited("admin:export", admin.userId, c.env)) {
    return c.json(
      {
        error: {
          code: "rate_limited",
          message: "Export limit reached (5 per minute). Try again shortly.",
        },
      },
      429,
    );
  }
  const q = c.req.query();
  const kind = REQUEST_KINDS[requestKindOf(q.type)];
  const workflow = await loadWorkflow(creds);
  // Export ignores pagination and carries FULL PII for every role — the
  // export action itself is the PII grant, and it is audited below.
  const EXPORT_CAP = 10000;
  const params = new URLSearchParams({
    select: kind.columns,
    order: "created_at.desc",
    limit: String(EXPORT_CAP),
  });
  const filters = applyRequestFilters(params, kind, q, true, workflow);
  if (!filters.ok) return badRequest(c, filters.message);
  const listing = await restList(creds, `${kind.table}?${params.toString()}`);
  if (!listing.ok)
    return c.json({ error: { code: "internal_error", message: "Export failed" } }, 500);
  // Hitting the cap exactly means PostgREST stopped at it — the export is
  // likely truncated, so flag it instead of failing silently (phase-2 review P3).
  const capped = listing.rows.length >= EXPORT_CAP;

  const cell = (v: unknown): string => {
    if (v === null || v === undefined) return "";
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const header = Object.keys(listing.rows[0] ?? { id: "" });
  const lines = [header.join(",")];
  for (const row of listing.rows) {
    lines.push(header.map((h) => cell(row[h])).join(","));
  }

  await writeAudit(creds, {
    actor: admin.userId,
    action: `${kind.table}.export`,
    entity: kind.table,
    details: { type: kind.kind, count: listing.rows.length, capped, filters: q },
  });

  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(`\uFEFF${lines.join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind.kind}-requests-${stamp}.csv"`,
      ...(capped ? { "X-Export-Capped": "true" } : {}),
    },
  });
});

/* ------------------------- unified inbox endpoints ------------------------ */

const INBOX_SORTS: Record<string, string> = {
  created_at: "created_at",
  updated_at: "updated_at",
  priority: "priority_rank",
  status: "status",
};

adminInboxRoute.get("/admin/inbox", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const q = c.req.query();
  const workflow = await loadWorkflow(creds);
  const pii = fullPii(admin);
  const { page, perPage, offset } = paginate(q);
  const sortKey = INBOX_SORTS[q.sort ?? ""] ?? "created_at";
  const dir = q.order === "asc" ? "asc" : "desc";
  const params = new URLSearchParams({
    select: VIEW_COLUMNS,
    order: `${sortKey}.${dir},created_at.desc`,
    limit: String(perPage),
    offset: String(offset),
  });
  const filters = applyUnifiedFilters(params, q, pii, workflow, admin);
  if (!filters.ok) return badRequest(c, filters.message);
  const listing = await restList(creds, `admin_inbox_requests?${params.toString()}`);
  if (!listing.ok)
    return c.json({ error: { code: "internal_error", message: "Inbox listing failed" } }, 500);
  const rows = listing.rows.map((r) => ({
    ...maskRequestRow(r, pii, { phone: "phone", email: "email" }),
    unread: r.read_at === null || r.read_at === undefined,
  }));
  return c.json({
    data: { requests: rows },
    meta: {
      page,
      per_page: perPage,
      total: listing.total,
      sort: q.sort && INBOX_SORTS[q.sort] ? q.sort : "created_at",
      order: dir,
      workflow,
    },
  });
});

adminInboxRoute.get("/admin/inbox/counters", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const q = c.req.query();
  const workflow = await loadWorkflow(creds);
  // Counters reflect the current filter scope EXCEPT the status filter
  // (they ARE the per-status counts) — AC 12.
  const scopedQ: Record<string, string> = { ...q };
  delete scopedQ.status;
  const base = new URLSearchParams();
  const filters = applyUnifiedFilters(base, scopedQ, fullPii(admin), workflow, admin);
  if (!filters.ok) return badRequest(c, filters.message);
  const shared = base.toString();

  // One exact count per bucket, all in parallel; limit=1 keeps payloads tiny.
  const count = async (extra: string): Promise<number> => {
    const listing = await restList(
      creds,
      `admin_inbox_requests?${shared}&select=id&${extra}&limit=1`,
    );
    return listing.ok ? listing.total : -1;
  };
  const statusEntries = await Promise.all(
    workflow.statuses.map(async (s) => [s, await count(`status=eq.${s}`)] as const),
  );
  const [all, unassigned, mine] = await Promise.all([
    count(""),
    count("assignee_id=is.null"),
    count(`assignee_id=eq.${admin.userId}`),
  ]);
  const data: Record<string, number> = {
    all,
    ...Object.fromEntries(statusEntries),
    unassigned,
    mine,
  };
  if (Object.values(data).some((n) => n === -1)) {
    return c.json({ error: { code: "internal_error", message: "Counter fetch failed" } }, 500);
  }
  return c.json({ data, meta: { workflow } });
});

/** Append-only activity timeline for one request (AC 7): audit rows on the
 * request entity PLUS note-level events (whose entity_id is the note id, so
 * they are found through details->>request_id, with an id-list fallback). */
adminInboxRoute.get("/admin/inbox/activity", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const kind = anyKindOf(c.req.query("kind"));
  const id = c.req.query("id") ?? "";
  if (!id || id.length > 64) return badRequest(c, "id is required");
  const table = KIND_TABLES[kind];
  const cols = "id,actor,action,entity,entity_id,details,created_at";
  const order = "order=created_at.asc&limit=500";

  const main = await restList(
    creds,
    `audit_log?entity=eq.${table}&entity_id=eq.${encodeURIComponent(id)}&select=${cols}&${order}`,
  );
  if (!main.ok)
    return c.json({ error: { code: "internal_error", message: "Activity lookup failed" } }, 500);

  let noteEvents: Record<string, unknown>[] = [];
  const viaJsonPath = await restList(
    creds,
    `audit_log?entity=eq.request_notes&details-%3E%3Erequest_id=eq.${encodeURIComponent(id)}&select=${cols}&${order}`,
  );
  if (viaJsonPath.ok) {
    noteEvents = viaJsonPath.rows;
  } else {
    // Fallback for PostgREST builds without json-path filters: collect the
    // note ids first, then match entity_id against them.
    const notes = await restList(
      creds,
      `request_notes?request_kind=eq.${kind}&request_id=eq.${encodeURIComponent(id)}&select=id`,
    );
    const ids = notes.ok ? notes.rows.map((n) => String(n.id)) : [];
    if (ids.length > 0) {
      const chunk = await restList(
        creds,
        `audit_log?entity=eq.request_notes&entity_id=in.(${ids.map(encodeURIComponent).join(",")})&select=${cols}&${order}`,
      );
      if (chunk.ok) noteEvents = chunk.rows;
    }
  }

  const merged = [...main.rows, ...noteEvents]
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .slice(0, 500);

  // Embed display names (the audit page shows actor ids; the timeline is
  // human-facing).
  const actorIds = [...new Set(merged.map((r) => String(r.actor ?? "")).filter(Boolean))];
  const names = new Map<string, string>();
  if (actorIds.length > 0) {
    const staff = await restList(
      creds,
      `admin_users?user_id=in.(${actorIds.map(encodeURIComponent).join(",")})&select=user_id,display_name`,
    );
    if (staff.ok) {
      for (const row of staff.rows) names.set(String(row.user_id), String(row.display_name ?? ""));
    }
  }
  return c.json({
    data: {
      events: merged.map((r) => ({ ...r, actor_name: names.get(String(r.actor ?? "")) ?? null })),
    },
  });
});

/** Bulk ops (AC 10): ≤100 {kind,id} pairs, one op, per-item results. */
adminInboxRoute.post("/admin/inbox/bulk", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  if (adminActionLimited("admin:write", admin.userId, c.env)) {
    return c.json(
      { error: { code: "rate_limited", message: "Too many admin writes — slow down." } },
      429,
    );
  }
  const body = (await c.req.json().catch(() => ({}))) as {
    ids?: unknown;
    op?: unknown;
    value?: unknown;
    closed_reason?: unknown;
  };
  const ids = Array.isArray(body.ids) ? body.ids : [];
  if (ids.length < 1 || ids.length > 100) {
    return badRequest(c, "ids must be an array of 1–100 {kind, id} pairs");
  }
  for (const entry of ids) {
    if (
      !entry ||
      typeof entry !== "object" ||
      !["consultation", "puja", "message"].includes((entry as { kind?: unknown }).kind as string) ||
      typeof (entry as { id?: unknown }).id !== "string" ||
      (entry as { id?: string }).id!.length < 8 ||
      (entry as { id?: string }).id!.length > 64
    ) {
      return badRequest(c, "each ids entry needs kind (consultation|puja|message) and id");
    }
  }
  const op = body.op;
  if (op !== "status" && op !== "assignee" && op !== "priority") {
    return badRequest(c, "op must be one of: status, assignee, priority");
  }
  const workflow = await loadWorkflow(creds);
  const now = new Date().toISOString();

  let value: unknown = body.value;
  if (op === "status") {
    if (typeof value !== "string" || !workflow.statuses.includes(value as never)) {
      return badRequest(c, `status must be one of: ${workflow.statuses.join(", ")}`);
    }
  } else if (op === "priority") {
    if (!isPriority(value)) {
      return badRequest(c, `priority must be one of: ${PRIORITY_VALUES.join(", ")}`);
    }
  } else if (value !== null && typeof value !== "string") {
    return badRequest(c, "assignee must be a staff id or null");
  }
  if (
    body.closed_reason !== undefined &&
    body.closed_reason !== null &&
    (typeof body.closed_reason !== "string" || body.closed_reason.length > 500)
  ) {
    return badRequest(c, "closed_reason must be at most 500 characters.");
  }

  // assignee targets must be active inbox staff (directory check, once)
  let staffMap: Map<string, { display_name: string | null; email: string | null }> | null = null;
  if (op === "assignee" && typeof value === "string") {
    const staff = await fetchNotifiableAdmins(creds);
    staffMap = new Map(staff.map((s) => [s.user_id, s]));
    if (!staffMap.has(value)) {
      return badRequest(c, "assignee must be an active staff member");
    }
  }

  // Group by kind → one pre-read per table.
  const grouped = new Map<NotifyRequestKind, string[]>();
  for (const entry of ids as Array<{ kind: NotifyRequestKind; id: string }>) {
    grouped.set(entry.kind, [...(grouped.get(entry.kind) ?? []), entry.id]);
  }
  const rowsByKind = new Map<NotifyRequestKind, Map<string, Record<string, unknown>>>();
  for (const [kind, kindIds] of grouped) {
    const table = KIND_TABLES[kind];
    const listing = await restList(
      creds,
      `${table}?id=in.(${kindIds.map(encodeURIComponent).join(",")})&select=id,status,assignee_id,updated_at,name,topic,subject,priority${
        kind === "puja" ? ",puja:pujas(name)" : ""
      }`,
    );
    if (!listing.ok)
      return c.json({ error: { code: "internal_error", message: "Bulk lookup failed" } }, 500);
    rowsByKind.set(kind, new Map(listing.rows.map((r) => [String(r.id), r])));
  }

  const failed: Array<{ id: string; error: string }> = [];
  let succeeded = 0;
  for (const entry of ids as Array<{ kind: NotifyRequestKind; id: string }>) {
    const rows = rowsByKind.get(entry.kind);
    const row = rows?.get(entry.id);
    if (!row) {
      failed.push({ id: entry.id, error: "not found" });
      continue;
    }
    if (!canAccessRow(admin, row)) {
      failed.push({ id: entry.id, error: "forbidden (assigned to someone else)" });
      continue;
    }
    const patch: Record<string, unknown> = {};
    let event = "updated";
    if (op === "status") {
      const to = value as string;
      const from = String(row.status);
      if (from !== to) {
        if (isReopenTransition(from, to) && !canReopen(admin)) {
          failed.push({ id: entry.id, error: "reopening requires admin privileges" });
          continue;
        }
        try {
          assertTransition(workflow, from, to, entry.kind);
        } catch (err) {
          failed.push({
            id: entry.id,
            error: err instanceof TransitionError ? err.message : "invalid transition",
          });
          continue;
        }
        patch.status = to;
        event = isReopenTransition(from, to) ? "reopened" : "status_changed";
        if (to === CLOSED_STATUS && from !== CLOSED_STATUS) patch.closed_at = now;
        if (isResolutionStatus(to) && typeof body.closed_reason === "string") {
          patch.closed_reason = body.closed_reason.slice(0, 500);
        }
      }
    } else if (op === "assignee") {
      if (row.assignee_id !== value) {
        patch.assignee_id = value;
        event = "assigned";
      }
    } else {
      if (row.priority !== value) {
        patch.priority = value;
        event = "priority_changed";
      }
    }
    if (Object.keys(patch).length === 0) {
      // nothing to change for this row — count as success (idempotent no-op)
      succeeded += 1;
      continue;
    }
    const table = KIND_TABLES[entry.kind];
    const res = await rest(creds, `${table}?id=eq.${encodeURIComponent(entry.id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      failed.push({ id: entry.id, error: `update failed (${res.status})` });
      continue;
    }
    succeeded += 1;
    await writeAudit(creds, {
      actor: admin.userId,
      action: `${table}.update`,
      entity: table,
      entity_id: entry.id,
      details: { type: entry.kind, event, bulk: true, changes: diffBeforeAfter(row, patch) },
    });
    if (op === "assignee" && typeof value === "string" && staffMap?.has(value)) {
      await notifyAssignment(
        c.env,
        creds,
        { kind: entry.kind, requestId: entry.id, requestLabel: labelOf(entry.kind, row) },
        value,
        admin.userId,
      );
    }
    if (op === "status" && typeof value === "string") {
      await notifyStatusChange(
        c.env,
        creds,
        { kind: entry.kind, requestId: entry.id, requestLabel: labelOf(entry.kind, row) },
        (row.assignee_id as string | null) ?? null,
        String(row.status),
        value,
        admin.userId,
      );
    }
  }
  return c.json({ data: { succeeded, failed } });
});

/* --------------------------- detail + workflow ---------------------------- */

function notesPath(kind: string, id: string): string {
  return (
    `request_notes?request_kind=eq.${kind}&request_id=eq.${encodeURIComponent(id)}` +
    `&deleted_at=is.null&select=id,body,created_at,updated_at,author_id,author:admin_users(display_name)&order=created_at.asc`
  );
}

async function attachmentsFor(
  creds: SupabaseCreds,
  kind: NotifyRequestKind,
  id: string,
): Promise<Record<string, unknown>[]> {
  try {
    const res = await rest(
      creds,
      `request_attachments?request_kind=eq.${kind}&request_id=eq.${encodeURIComponent(id)}&select=id,file_name,mime,size_bytes,storage_path,uploaded_by,created_at&order=created_at.asc`,
    );
    return res.ok ? ((await res.json()) as Record<string, unknown>[]) : [];
  } catch {
    return [];
  }
}

async function fetchStaffRow(
  creds: SupabaseCreds,
  userId: string,
): Promise<Record<string, unknown> | null> {
  try {
    const res = await rest(
      creds,
      `admin_users?user_id=eq.${encodeURIComponent(userId)}&select=user_id,display_name,email,role`,
    );
    const rows = res.ok ? ((await res.json()) as Record<string, unknown>[]) : [];
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

async function requestDetailResponse(
  c: Context<Env>,
  creds: SupabaseCreds,
  admin: AdminContext,
  kind: NotifyRequestKind,
  spec: { table: string; mask: RequestKindSpec["mask"] },
  row: Record<string, unknown>,
): Promise<Response> {
  const id = String(row.id);
  const workflow = await loadWorkflow(creds);
  const pii = fullPii(admin);

  const notes = await restList(creds, notesPath(kind, id));
  const noteRows = notes.ok ? notes.rows : [];
  const attachments = await attachmentsFor(creds, kind, id);
  if (pii && kind === "consultation" && row.vastu_details) {
    const plans = await restList(
      creds,
      `vastu_plan_uploads?request_id=eq.${encodeURIComponent(id)}&select=id,state,mime,size_bytes,created_at&order=created_at.desc`,
    );
    row.vastu_plan_uploads = plans.ok ? plans.rows : [];
  }
  const assignee = row.assignee_id ? await fetchStaffRow(creds, String(row.assignee_id)) : null;

  // First read marks read (AC 1) — the *_touch trigger bumps updated_at, so
  // concurrent editors get an honest 409 after the token changes under them.
  if (!row.read_at) {
    const now = new Date().toISOString();
    const mark = await rest(creds, `${spec.table}?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ read_at: now, read_by: admin.userId }),
    });
    if (mark.ok) {
      row.read_at = now;
      row.read_by = admin.userId;
      await writeAudit(creds, {
        actor: admin.userId,
        action: `${spec.table}.viewed`,
        entity: spec.table,
        entity_id: id,
        details: { type: kind, event: "viewed" },
      });
    }
  }

  const hasRawPii = pii && Boolean(row.phone || row.email || row.birth_details);
  if (hasRawPii) {
    // Every unmasked detail read is on the trail (phase-2 story review #4).
    await writeAudit(creds, {
      actor: admin.userId,
      action: `${spec.table}.read_pii`,
      entity: spec.table,
      entity_id: id,
      details: { type: kind },
    });
  }
  const from = String(row.status);
  return c.json({
    data: {
      type: kind,
      request: maskRequestRow(row, pii, spec.mask),
      notes: noteRows,
      attachments,
      assignee,
      workflow: {
        statuses: workflow.statuses,
        transitions: allowedTransitions(workflow, from),
        can_reopen: canReopen(admin) && allowedTransitions(workflow, from).includes(OPEN_STATUS),
      },
    },
  });
}

adminInboxRoute.get("/admin/requests/:id", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const spec = REQUEST_KINDS[requestKindOf(c.req.query("type"))];
  const id = c.req.param("id");
  const listing = await restList(
    creds,
    `${spec.table}?id=eq.${encodeURIComponent(id)}&select=${spec.columns}`,
  );
  if (!listing.ok)
    return c.json({ error: { code: "internal_error", message: "Request lookup failed" } }, 500);
  const row = listing.rows[0];
  if (!row) return c.json({ error: { code: "not_found", message: "Request not found" } }, 404);
  if (!canAccessRow(admin, row)) {
    return forbidden(c, "This request is assigned to another team member.");
  }
  return requestDetailResponse(
    c,
    creds,
    admin,
    spec.kind,
    { table: spec.table, mask: spec.mask },
    row,
  );
});

/** Shared mutation core for both booking tables + messages: validation,
 * staff scoping, optimistic lock (409), transition/reopen rules, closed_*
 * stamps, structured audit event and notifications. */
async function patchWorkflowRow(
  c: Context<Env>,
  creds: SupabaseCreds,
  admin: AdminContext,
  kind: NotifyRequestKind,
  opts: { table: string; select: string; mask: Record<string, string>; responseKey: string },
  id: string,
  body: {
    status?: unknown;
    priority?: unknown;
    assignee_id?: unknown;
    scheduled_for?: unknown;
    archived?: unknown;
    is_test?: unknown;
    closed_reason?: unknown;
    updated_at?: unknown;
  },
): Promise<Response> {
  const workflow = await loadWorkflow(creds);
  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !workflow.statuses.includes(body.status as never)) {
      return badRequest(c, `status must be one of: ${workflow.statuses.join(", ")}`);
    }
  }
  if (body.priority !== undefined && !isPriority(body.priority)) {
    return badRequest(c, `priority must be one of: ${PRIORITY_VALUES.join(", ")}`);
  }
  if (
    body.assignee_id !== undefined &&
    body.assignee_id !== null &&
    !(typeof body.assignee_id === "string" && body.assignee_id.length <= 64)
  ) {
    return badRequest(c, "assignee_id must be a staff user id or null.");
  }
  if (
    body.scheduled_for !== undefined &&
    body.scheduled_for !== null &&
    (typeof body.scheduled_for !== "string" || Number.isNaN(Date.parse(body.scheduled_for)))
  ) {
    return badRequest(c, "scheduled_for must be an ISO datetime or null.");
  }
  if (
    body.closed_reason !== undefined &&
    body.closed_reason !== null &&
    (typeof body.closed_reason !== "string" || body.closed_reason.length > 500)
  ) {
    return badRequest(c, "closed_reason must be at most 500 characters.");
  }
  if (body.updated_at !== undefined && typeof body.updated_at !== "string") {
    return badRequest(c, "updated_at (optimistic-lock token) must be an ISO datetime string.");
  }

  // Current row: transition + lock + scoping + the audit diff all read from
  // the pre-change values (label columns included for notifications).
  const currentRes = await restList(
    creds,
    `${opts.table}?id=eq.${encodeURIComponent(id)}&select=${opts.select}`,
  );
  if (!currentRes.ok)
    return c.json({ error: { code: "internal_error", message: "Request lookup failed" } }, 500);
  const current = currentRes.rows[0];
  if (!current) return c.json({ error: { code: "not_found", message: "Request not found" } }, 404);
  if (!canAccessRow(admin, current)) {
    return forbidden(c, "This request is assigned to another team member.");
  }
  const label = labelOf(kind, current);

  // Optimistic locking (AC 9): when the client echoes a stale updated_at,
  // the write itself is guarded below (updated_at=eq.<token> in the PATCH
  // filter), so a row changed between our read and write still fails.
  const lockToken = typeof body.updated_at === "string" ? body.updated_at : null;
  if (lockToken && current.updated_at !== lockToken) {
    return c.json(
      {
        error: {
          code: "conflict",
          message: "This request changed since you opened it — refresh and retry.",
          current_updated_at: current.updated_at,
        },
      },
      409,
    );
  }

  const from = String(current.status);
  const to = typeof body.status === "string" ? body.status : from;
  if (body.scheduled_for !== undefined && from === CLOSED_STATUS && to === CLOSED_STATUS) {
    return c.json(
      {
        error: {
          code: "invalid_transition",
          message: "Reopen this request before scheduling it.",
        },
      },
      409,
    );
  }
  if (typeof body.status === "string" && body.status !== from) {
    if (isReopenTransition(from, to) && !canReopen(admin)) {
      return forbidden(c, "Reopening requires admin privileges.");
    }
    try {
      assertTransition(workflow, from, to, kind);
    } catch (err) {
      if (err instanceof TransitionError) {
        return c.json({ error: { code: err.code, message: err.message } }, 409);
      }
      throw err;
    }
  }

  const patch: Record<string, unknown> = {};
  let event = "updated";
  if (typeof body.status === "string" && body.status !== from) {
    patch.status = body.status;
    event = isReopenTransition(from, to) ? "reopened" : "status_changed";
    if (to === CLOSED_STATUS) patch.closed_at = new Date().toISOString();
    if (isResolutionStatus(to)) {
      if (body.closed_reason !== undefined) {
        patch.closed_reason =
          body.closed_reason === null ? null : String(body.closed_reason).slice(0, 500);
      } else if (!current.closed_reason) {
        patch.closed_reason = null;
      }
      // else keep the existing resolution note (resolved → closed hand-off)
    }
  } else if (body.closed_reason !== undefined) {
    patch.closed_reason =
      body.closed_reason === null ? null : String(body.closed_reason).slice(0, 500);
  }
  if (body.scheduled_for !== undefined) {
    patch.scheduled_for =
      body.scheduled_for === null ? null : new Date(String(body.scheduled_for)).toISOString();
  }
  if (body.assignee_id !== undefined) {
    if (current.assignee_id !== body.assignee_id) {
      patch.assignee_id = body.assignee_id;
      event = event === "updated" ? "assigned" : event;
    } else {
      patch.assignee_id = body.assignee_id; // explicit no-op write stays allowed
    }
  }
  if (body.priority !== undefined && current.priority !== body.priority) {
    patch.priority = body.priority;
    if (event === "updated") event = "priority_changed";
  }
  if (typeof body.archived === "boolean") {
    patch.archived_at = body.archived ? new Date().toISOString() : null;
  }
  if (typeof body.is_test === "boolean") patch.is_test = body.is_test;
  if (Object.keys(patch).length === 0) {
    return badRequest(c, "Nothing to update — send at least one changeable field.");
  }

  // The lock token rides in the filter (atomic optimistic lock — AC 9).
  const filter = lockToken
    ? `${opts.table}?id=eq.${encodeURIComponent(id)}&updated_at=eq.${encodeURIComponent(lockToken)}`
    : `${opts.table}?id=eq.${encodeURIComponent(id)}`;
  const res = await rest(creds, filter, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(patch),
  });
  if (!res.ok)
    return c.json({ error: { code: "internal_error", message: "Request update failed" } }, 500);
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  if (rows.length === 0) {
    // With a lock token this is a lost race; without one the row vanished.
    if (lockToken) {
      return c.json(
        {
          error: {
            code: "conflict",
            message: "This request changed since you opened it — refresh and retry.",
            current_updated_at: current.updated_at,
          },
        },
        409,
      );
    }
    return c.json({ error: { code: "not_found", message: "Request not found" } }, 404);
  }

  await writeAudit(creds, {
    actor: admin.userId,
    action: `${opts.table}.update`,
    entity: opts.table,
    entity_id: id,
    details: {
      type: kind,
      event,
      ...(patch.status ? { from, to: String(patch.status) } : {}),
      changes: diffBeforeAfter(current, patch),
    },
  });

  const requestId = id;
  if (patch.assignee_id !== undefined && typeof patch.assignee_id === "string") {
    await notifyAssignment(
      c.env,
      creds,
      { kind, requestId, requestLabel: label },
      patch.assignee_id,
      admin.userId,
    );
  }
  if (patch.status !== undefined && typeof patch.status === "string") {
    await notifyStatusChange(
      c.env,
      creds,
      { kind, requestId, requestLabel: label },
      (typeof patch.assignee_id === "string"
        ? patch.assignee_id
        : (current.assignee_id as string | null)) ?? null,
      from,
      String(patch.status),
      admin.userId,
    );
  }

  const pii = fullPii(admin);
  return c.json({
    data: {
      [opts.responseKey]: maskRequestRow(rows[0] as Record<string, unknown>, pii, opts.mask),
    },
  });
}

adminInboxRoute.patch("/admin/requests/:id", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = requestKindOf(body.type);
  const spec = REQUEST_KINDS[kind];
  return patchWorkflowRow(
    c,
    creds,
    admin,
    spec.kind,
    { table: spec.table, select: spec.columns, mask: spec.mask, responseKey: "request" },
    id,
    body,
  );
});

/** Stamp verified_at/verified_by. The verify-before-close GATE is retired
 * (D1), but the stamp stays as a record-keeping action. Idempotent:
 * re-verify returns the existing stamp without a second audit row. */
adminInboxRoute.post("/admin/requests/:id/verify", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { type?: unknown };
  const kind = REQUEST_KINDS[requestKindOf(body.type)];

  const currentRes = await restList(
    creds,
    `${kind.table}?id=eq.${encodeURIComponent(id)}&select=id,verified_at,verified_by`,
  );
  if (!currentRes.ok)
    return c.json({ error: { code: "internal_error", message: "Request lookup failed" } }, 500);
  const current = currentRes.rows[0];
  if (!current) return c.json({ error: { code: "not_found", message: "Request not found" } }, 404);
  if (current.verified_at) {
    return c.json({
      data: {
        id,
        verified_at: current.verified_at,
        verified_by: current.verified_by,
        already_verified: true,
      },
    });
  }

  const now = new Date().toISOString();
  const res = await rest(creds, `${kind.table}?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ verified_at: now, verified_by: admin.userId }),
  });
  if (!res.ok) return c.json({ error: { code: "internal_error", message: "Verify failed" } }, 500);
  const rows = (await res.json()) as Array<{ verified_at: string; verified_by: string }>;
  await writeAudit(creds, {
    actor: admin.userId,
    action: `${kind.table}.verify`,
    entity: kind.table,
    entity_id: id,
    details: { type: kind.kind },
  });
  return c.json({
    data: {
      id,
      verified_at: rows[0]?.verified_at ?? now,
      verified_by: rows[0]?.verified_by ?? admin.userId,
      already_verified: false,
    },
  });
});

/** Append an internal note (multi-note history, never a mutable column).
 * Works for all three kinds now ('message' was always legal in the table). */
adminInboxRoute.post("/admin/requests/:id/notes", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { type?: unknown; body?: unknown };
  const kind = anyKindOf(body.type);
  const table = KIND_TABLES[kind];
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (text.length < 1 || text.length > 2000) {
    return badRequest(c, "A note must be between 1 and 2000 characters.");
  }

  const exists = await restList(
    creds,
    `${table}?id=eq.${encodeURIComponent(id)}&select=id,assignee_id,name,topic,subject${kind === "puja" ? ",puja:pujas(name)" : ""}`,
  );
  const existing = exists.ok ? exists.rows[0] : undefined;
  if (!existing) return c.json({ error: { code: "not_found", message: "Request not found" } }, 404);
  if (!canAccessRow(admin, existing)) {
    return forbidden(c, "This request is assigned to another team member.");
  }

  const res = await rest(creds, "request_notes", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      request_kind: kind,
      request_id: id,
      author_id: admin.userId,
      body: text,
    }),
  });
  if (!res.ok)
    return c.json({ error: { code: "internal_error", message: "Could not save the note." } }, 500);
  const note = ((await res.json()) as Array<Record<string, unknown>>)[0];
  await writeAudit(creds, {
    actor: admin.userId,
    action: "request_notes.create",
    entity: "request_notes",
    entity_id: note ? String(note.id) : null,
    details: { request_kind: kind, request_id: id, event: "note_added" },
  });
  await notifyMentions(
    c.env,
    creds,
    { kind, requestId: id, requestLabel: labelOf(kind, existing) },
    text,
    admin.userId,
  );
  return c.json({ data: note }, 201);
});

/* ------------------------------ notes edit/delete -------------------------- */

async function loadOwnedNote(
  c: Context<Env>,
  creds: SupabaseCreds,
  admin: AdminContext,
  id: string,
): Promise<{ ok: true; note: Record<string, unknown> } | { ok: false; response: Response }> {
  const listing = await restList(
    creds,
    `request_notes?id=eq.${encodeURIComponent(id)}&select=id,body,author_id,request_kind,request_id,deleted_at`,
  );
  if (!listing.ok)
    return {
      ok: false,
      response: c.json({ error: { code: "internal_error", message: "Note lookup failed" } }, 500),
    };
  const note = listing.rows[0];
  if (!note || note.deleted_at)
    return {
      ok: false,
      response: c.json({ error: { code: "not_found", message: "Note not found" } }, 404),
    };
  if (note.author_id !== admin.userId) {
    return {
      ok: false,
      response: forbidden(c, "Only the note's author can edit or delete it."),
    };
  }
  return { ok: true, note };
}

adminInboxRoute.patch("/admin/notes/:id", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { body?: unknown };
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (text.length < 1 || text.length > 2000) {
    return badRequest(c, "A note must be between 1 and 2000 characters.");
  }
  const owned = await loadOwnedNote(c, creds, admin, id);
  if (!owned.ok) return owned.response;
  const note = owned.note;

  const res = await rest(creds, `request_notes?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ body: text, updated_at: new Date().toISOString() }),
  });
  if (!res.ok)
    return c.json({ error: { code: "internal_error", message: "Could not save the note." } }, 500);
  await writeAudit(creds, {
    actor: admin.userId,
    action: "request_notes.update",
    entity: "request_notes",
    entity_id: id,
    details: {
      request_kind: note.request_kind,
      request_id: note.request_id,
      event: "note_edited",
      changes: diffBeforeAfter({ body: note.body }, { body: text }),
    },
  });
  await notifyMentions(
    c.env,
    creds,
    {
      kind: note.request_kind as NotifyRequestKind,
      requestId: String(note.request_id),
      requestLabel: String(note.request_id).slice(0, 8),
    },
    text,
    admin.userId,
  );
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  return c.json({ data: rows[0] ?? { id, body: text } });
});

adminInboxRoute.delete("/admin/notes/:id", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const id = c.req.param("id");
  const owned = await loadOwnedNote(c, creds, admin, id);
  if (!owned.ok) return owned.response;
  const note = owned.note;

  // SOFT delete (owner rule: nothing is ever hard-deleted; the audit layer
  // keeps the trail — AC 7).
  const res = await rest(creds, `request_notes?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ deleted_at: new Date().toISOString() }),
  });
  if (!res.ok)
    return c.json(
      { error: { code: "internal_error", message: "Could not delete the note." } },
      500,
    );
  await writeAudit(creds, {
    actor: admin.userId,
    action: "request_notes.delete",
    entity: "request_notes",
    entity_id: id,
    details: {
      request_kind: note.request_kind,
      request_id: note.request_id,
      event: "note_deleted",
    },
  });
  return c.json({ data: { id, deleted: true } });
});

/* ------------------------------- messages -------------------------------- */

adminInboxRoute.get("/admin/messages", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const q = c.req.query();
  const workflow = await loadWorkflow(creds);
  const { page, perPage, offset } = paginate(q);
  const params = new URLSearchParams({
    select: MESSAGE_COLUMNS,
    order: "created_at.desc",
    limit: String(perPage),
    offset: String(offset),
  });
  const filters = applyRequestFilters(
    params,
    {
      table: "contact_messages",
      kind: "message",
      columns: MESSAGE_COLUMNS,
      dateColumn: "created_at",
      mask: { email: "email" },
      labelSelect: "id,subject",
    },
    q,
    fullPii(admin),
    workflow,
    admin,
  );
  if (!filters.ok) return badRequest(c, filters.message);
  const listing = await restList(creds, `contact_messages?${params.toString()}`);
  if (!listing.ok)
    return c.json({ error: { code: "internal_error", message: "Message listing failed" } }, 500);
  const pii = fullPii(admin);
  return c.json({
    data: {
      messages: listing.rows.map((r) => maskRequestRow(r, pii, { email: "email" })),
    },
    meta: { page, per_page: perPage, total: listing.total, workflow },
  });
});

adminInboxRoute.get("/admin/messages/:id", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const id = c.req.param("id");
  const listing = await restList(
    creds,
    `contact_messages?id=eq.${encodeURIComponent(id)}&select=${MESSAGE_COLUMNS}`,
  );
  if (!listing.ok)
    return c.json({ error: { code: "internal_error", message: "Message lookup failed" } }, 500);
  const row = listing.rows[0];
  if (!row) return c.json({ error: { code: "not_found", message: "Message not found" } }, 404);
  if (!canAccessRow(admin, row)) {
    return forbidden(c, "This message is assigned to another team member.");
  }
  return requestDetailResponse(
    c,
    creds,
    admin,
    "message",
    { table: "contact_messages", mask: { email: "email" } },
    row,
  );
});

adminInboxRoute.patch("/admin/messages/:id", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  return patchWorkflowRow(
    c,
    creds,
    admin,
    "message",
    {
      table: "contact_messages",
      select: MESSAGE_COLUMNS,
      mask: { email: "email" },
      responseKey: "message",
    },
    id,
    body,
  );
});

/* --------------------------- reply + notifications ------------------------ */

/** Email the client from inside the request (AC 14). Honest 503 while the
 * SEND_EMAIL binding is absent (declared in wrangler.jsonc since 2026-12-04). */
adminInboxRoute.post("/admin/requests/:id/reply", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const id = c.req.param("id");
  const send = c.env?.SEND_EMAIL;
  if (!send) {
    return c.json(
      {
        error: {
          code: "email_unconfigured",
          message: "Email sending is not configured on this deployment. The reply was NOT sent.",
        },
      },
      503,
    );
  }
  const body = (await c.req.json().catch(() => ({}))) as {
    type?: unknown;
    subject?: unknown;
    body?: unknown;
  };
  const kind = requestKindOf(body.type);
  const spec = REQUEST_KINDS[kind];
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (subject.length < 1 || subject.length > 200) {
    return badRequest(c, "subject must be between 1 and 200 characters");
  }
  if (text.length < 1 || text.length > 5000) {
    return badRequest(c, "body must be between 1 and 5000 characters");
  }

  const listing = await restList(
    creds,
    `${spec.table}?id=eq.${encodeURIComponent(id)}&select=id,email,assignee_id${kind === "consultation" ? ",topic" : ""}${kind === "puja" ? ",puja:pujas(name)" : ""}`,
  );
  if (!listing.ok)
    return c.json({ error: { code: "internal_error", message: "Request lookup failed" } }, 500);
  const row = listing.rows[0];
  if (!row) return c.json({ error: { code: "not_found", message: "Request not found" } }, 404);
  if (!canAccessRow(admin, row)) {
    return forbidden(c, "This request is assigned to another team member.");
  }
  const to = row.email ? String(row.email) : null;
  if (!to) return badRequest(c, "This request has no email address to reply to.");

  try {
    await send.send({ from: "notifications@vyotish.com", to, subject, text });
  } catch {
    return c.json(
      { error: { code: "internal_error", message: "The email could not be sent." } },
      500,
    );
  }
  await writeAudit(creds, {
    actor: admin.userId,
    action: `${spec.table}.reply_sent`,
    entity: spec.table,
    entity_id: id,
    // never the address itself — it lives on the row (DPDP pattern)
    details: { type: kind, subject, event: "reply_sent" },
  });
  const pii = fullPii(admin);
  return c.json({
    data: { sent: true, to: pii ? to : to.replace(/^(.).*(@.*)$/, "$1••••$2") },
  });
});

adminInboxRoute.get("/admin/notifications", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const limit = Math.min(100, Math.max(1, Number(c.req.query("limit") ?? "50") || 50));
  const listing = await restList(
    creds,
    `admin_notifications?user_id=eq.${encodeURIComponent(admin.userId)}&select=id,kind,request_kind,request_id,payload,read_at,created_at&order=read_at.asc.nullsfirst,created_at.desc&limit=${limit}`,
  );
  if (!listing.ok)
    return c.json({ error: { code: "internal_error", message: "Notification fetch failed" } }, 500);
  const unread = await restList(
    creds,
    `admin_notifications?user_id=eq.${encodeURIComponent(admin.userId)}&read_at=is.null&select=id`,
  );
  return c.json({
    data: {
      notifications: listing.rows,
      unread: unread.ok ? unread.total : 0,
    },
  });
});

/** Mark my notifications read — {ids: [...]} or {all: true}. */
adminInboxRoute.post("/admin/notifications/read", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const admin = c.get("admin") as AdminContext;
  const body = (await c.req.json().catch(() => ({}))) as { ids?: unknown; all?: unknown };
  let filter = `admin_notifications?user_id=eq.${encodeURIComponent(admin.userId)}&read_at=is.null`;
  if (Array.isArray(body.ids) && body.ids.length > 0) {
    const ids = body.ids
      .filter((v) => typeof v === "string" && v.length >= 8 && v.length <= 64)
      .slice(0, 100)
      .map(encodeURIComponent);
    if (ids.length === 0) return badRequest(c, "ids must be notification ids");
    filter += `&id=in.(${ids.join(",")})`;
  } else if (body.all !== true) {
    return badRequest(c, "send ids: [...] or all: true");
  }
  const res = await rest(creds, filter, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ read_at: new Date().toISOString() }),
  });
  if (!res.ok)
    return c.json({ error: { code: "internal_error", message: "Could not mark read." } }, 500);
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  return c.json({ data: { marked: rows.length } });
});

/** Signed preview/download URL for an attachment (D3: render-ready admin
 * read; the upload story lands later). storage_path is "<bucket>/<path>". */
adminInboxRoute.get("/admin/attachments/:id/url", async (c) => {
  const creds = supabaseCreds(c);
  if (!creds) return credsMissing(c);
  const id = c.req.param("id");
  const listing = await restList(
    creds,
    `request_attachments?id=eq.${encodeURIComponent(id)}&select=id,file_name,mime,storage_path`,
  );
  if (!listing.ok)
    return c.json({ error: { code: "internal_error", message: "Attachment lookup failed" } }, 500);
  const row = listing.rows[0];
  if (!row) return c.json({ error: { code: "not_found", message: "Attachment not found" } }, 404);
  const storagePath = String(row.storage_path ?? "");
  const slash = storagePath.indexOf("/");
  if (slash <= 0) {
    return c.json(
      { error: { code: "storage_unconfigured", message: "Attachment storage is not set up yet." } },
      503,
    );
  }
  const bucket = storagePath.slice(0, slash);
  const objectPath = storagePath.slice(slash + 1);
  const res = await storage(
    creds,
    `object/sign/${encodeURIComponent(bucket)}/${objectPath
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expiresIn: 3600 }),
    },
  );
  if (!res.ok) {
    return c.json(
      { error: { code: "storage_unconfigured", message: "Could not create a signed URL." } },
      503,
    );
  }
  const data = (await res.json()) as { signedURL?: string };
  if (!data.signedURL) {
    return c.json(
      { error: { code: "storage_unconfigured", message: "Could not create a signed URL." } },
      503,
    );
  }
  return c.json({
    data: {
      id: row.id,
      url: `${creds.url}/storage/v1${data.signedURL}`,
      expires_in: 3600,
      file_name: row.file_name,
      mime: row.mime,
    },
  });
});

/* ------------------------- reopen helper (exported shape) ------------------ */
// (reopen authorization rides on the capability list via canReopen(); the
// workflow's own transitions gate whether "new" is reachable at all.)

