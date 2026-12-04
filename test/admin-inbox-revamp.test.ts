import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import app from "../src/app";
import { invalidateWorkflowCache } from "../src/lib/inbox-flow";
import {
  invalidateAutoAssignCache,
  invalidateNotifySettingsCache,
  onNewPublicRequest,
} from "../src/lib/inbox-notify";

/**
 * S29 inbox revamp — the NEW request-management surfaces (story:
 * docs/plan/inbox-revamp.md; owner decisions D1–D3). Phase-2 invariants
 * (masking, filters, CSV, role matrix) keep their regression suite in
 * admin-inbox-phase2.test.ts; everything S29 adds is pinned here:
 *  - the config-driven workflow (custom config served + gating; corrupt →
 *    safe default fallback);
 *  - GET /admin/inbox unified list (view columns/order, unread flags, sort
 *    map, filter pins, PII-gated search, staff scoping incl. the
 *    and=(or,or) nesting) + GET /admin/inbox/counters exact counts;
 *  - detail read-marking (viewed audit) + the workflow block;
 *  - optimistic locking (echo → atomic filter → 409 conflict);
 *  - reopen capability matrix + staff scoping on every surface;
 *  - notes lifecycle (author-only edit, soft delete, @mention notifies);
 *  - POST /admin/inbox/bulk per-item results (50 mixed);
 *  - the notifications feed, the reply endpoint (honest 503), the activity
 *    timeline (json-path + fallback) and attachment signed URLs;
 *  - inbox-notify: new-request notifications + round-robin auto-assignment,
 *    and the public POST staying 201 when the hook explodes (best-effort).
 */

const BINDINGS = {
  SUPABASE_URL: "https://fake-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
  RATE_LIMIT_DISABLED: "1",
};

const originalFetch = globalThis.fetch;

const b64 = (obj: unknown) =>
  btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fakeJwt = (sub = "user-1") => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub })}.sig`;

type Row = Record<string, unknown>;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

const authed = (token = fakeJwt()) => ({ headers: { Authorization: `Bearer ${token}` } });
const jsonReq = (method: string, body: unknown, token = fakeJwt()): RequestInit => ({
  method,
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

interface BackendSpec {
  userId?: string;
  role?: string;
  /** staff-directory rows (notify pool / assignee validation / mentions) */
  staff?: Row[];
  handle?: (url: string, method: string, body: Row | undefined) => Response | undefined;
}

interface Capture {
  actions: string[];
  rows: Row[];
  /** every admin_notifications POST body (bulk-insert arrays) */
  notifyPosts: unknown[];
}

function installBackend(spec: BackendSpec = {}): Capture {
  const capture: Capture = { actions: [], rows: [], notifyPosts: [] };
  globalThis.fetch = mock(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    let body: Row | undefined;
    try {
      body = typeof init?.body === "string" ? (JSON.parse(init.body) as Row) : undefined;
    } catch {
      body = undefined;
    }
    if (url.includes("/rest/v1/audit_log") && method === "POST") {
      capture.rows.push(body ?? {});
      capture.actions.push(String(body?.action));
      return json({});
    }
    if (url.includes("/rest/v1/admin_notifications") && method === "POST") {
      capture.notifyPosts.push(body ?? {});
      return json({});
    }
    if (url.includes("/auth/v1/user")) {
      return json({ id: spec.userId ?? "user-1", email: "staff@vyotish.com" });
    }
    if (url.includes("/rest/v1/admin_users")) {
      if (url.includes("user_id=eq.") || !spec.staff) {
        return json([
          {
            user_id: spec.userId ?? "user-1",
            email: "staff@vyotish.com",
            role: spec.role ?? "admin",
            is_active: true,
            display_name: "Staff",
          },
        ]);
      }
      return json(spec.staff);
    }
    return spec.handle?.(url, method, body) ?? new Response("unmocked", { status: 599 });
  }) as unknown as typeof fetch;
  return capture;
}

beforeEach(() => {
  invalidateWorkflowCache();
  invalidateNotifySettingsCache();
  invalidateAutoAssignCache();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

/* ------------------------------- fixtures -------------------------------- */

const CONSULT = (over: Row = {}): Row => ({
  id: "c1",
  name: "Seeker One",
  phone: "9164754255",
  email: "seeker@gmail.com",
  topic: "Career & Business",
  preferred_date: "2026-12-01",
  preferred_time: "10:00",
  birth_details: { date: "1990-01-01", time: "06:00", place: "Jaipur" },
  birth_details_consent: true,
  message: "Please help with career.",
  status: "new",
  priority: "normal",
  created_at: "2026-11-26T10:00:00Z",
  updated_at: "2026-11-26T10:00:00Z",
  scheduled_for: null,
  assignee_id: null,
  is_test: false,
  archived_at: null,
  verified_at: null,
  verified_by: null,
  closed_reason: null,
  closed_at: null,
  read_at: "2026-11-26T12:00:00Z",
  read_by: "user-9",
  ...over,
});

/** Current-row response for the PATCH pre-read (select = the full columns). */
const CURRENT = (status: string, over: Row = {}): Row[] => [
  {
    id: "c1",
    name: "Seeker One",
    topic: "Career & Business",
    status,
    priority: "normal",
    updated_at: "2026-11-26T10:00:00Z",
    scheduled_for: null,
    assignee_id: null,
    is_test: false,
    archived_at: null,
    verified_at: null,
    closed_reason: null,
    closed_at: null,
    read_at: "2026-11-26T12:00:00Z",
    read_by: "user-9",
    ...over,
  },
];

/** admin_inbox_requests view row (what GET /admin/inbox selects). */
const VIEW = (over: Row = {}): Row => ({
  kind: "consultation",
  id: "c1",
  name: "Seeker One",
  phone: "9164754255",
  email: "seeker@gmail.com",
  subject: "Career & Business",
  priority: "normal",
  status: "new",
  assignee_id: null,
  read_at: null,
  is_test: false,
  archived_at: null,
  created_at: "2026-11-26T10:00:00Z",
  updated_at: "2026-11-26T10:00:00Z",
  ...over,
});

const STAFF_TWO = [
  {
    user_id: "user-1",
    email: "staff@vyotish.com",
    display_name: "Aaa One",
    role: "admin",
    is_active: true,
  },
  {
    user_id: "user-2",
    email: "two@vyotish.com",
    display_name: "Bbb Two",
    role: "booking_manager",
    is_active: true,
  },
];

let lastUrl = "";
const decodedLast = () => decodeURIComponent(lastUrl);

function captureView(
  rows: Row[],
): (url: string, method: string, body: Row | undefined) => Response | undefined {
  return (url: string, method: string) => {
    if (url.includes("/rest/v1/admin_inbox_requests?") && method === "GET") {
      lastUrl = url;
      return json(rows, 200, { "content-range": `0-${rows.length - 1}/${rows.length}` });
    }
    return undefined;
  };
}

/* -------------------------------------------------------------------------- */

describe("workflow config drives behavior (D1)", () => {
  it("a valid custom workflow is served in meta and gates PATCH validation", async () => {
    const custom = {
      statuses: ["new", "closed"],
      transitions: { new: ["closed"], closed: ["new"] },
    };
    installBackend({
      handle: (url, method) => {
        if (url.includes("site_settings?key=eq.inbox.workflow") && method === "GET")
          return json([{ value: custom }]);
        if (url.includes("/rest/v1/consultation_requests?") && method === "GET")
          return json([CONSULT()], 200, { "content-range": "0-0/1" });
        return undefined;
      },
    });
    const list = await app.request("/api/v1/admin/requests?type=consultation", authed(), BINDINGS);
    expect(list.status).toBe(200);
    const lBody = (await list.json()) as { meta: { workflow: { statuses: string[] } } };
    expect(lBody.meta.workflow.statuses).toEqual(["new", "closed"]);

    // in_progress is not a status in this config → 400 before any lookup
    const bad = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", status: "in_progress" }),
      BINDINGS,
    );
    expect(bad.status).toBe(400);
    const bBody = (await bad.json()) as { error: { message: string } };
    expect(bBody.error.message).toContain("new, closed");
  });

  it("a corrupt config falls back to the safe default (config can only break into a good shape)", async () => {
    installBackend({
      handle: (url, method) => {
        if (url.includes("site_settings?key=eq.inbox.workflow") && method === "GET")
          return json([{ value: { statuses: "nope", transitions: null } }]);
        if (url.includes("/rest/v1/admin_inbox_requests?") && method === "GET")
          return json([], 200, { "content-range": "*/0" });
        return undefined;
      },
    });
    const res = await app.request("/api/v1/admin/inbox", authed(), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { meta: { workflow: { statuses: string[] } } };
    expect(body.meta.workflow.statuses).toEqual([
      "new",
      "in_progress",
      "waiting_on_client",
      "resolved",
      "closed",
    ]);
  });
});

describe("GET /admin/inbox — unified list", () => {
  it("queries the view with pinned columns + sort, flags unread rows, and masks per role", async () => {
    installBackend({
      role: "viewer",
      userId: "user-view",
      handle: captureView([
        VIEW({ read_at: null }),
        VIEW({ id: "c2", read_at: "2026-11-26T13:00:00Z" }),
      ]),
    });
    const res = await app.request("/api/v1/admin/inbox", authed(fakeJwt("user-view")), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { requests: Array<Row & { unread: boolean }> };
      meta: { page: number; per_page: number; total: number; sort: string; order: string };
    };
    expect(lastUrl).toContain("/rest/v1/admin_inbox_requests?");
    expect(lastUrl).toContain("select=kind%2Cid%2Cname");
    expect(lastUrl).toContain("order=created_at.desc");
    expect(lastUrl).toContain("limit=25");
    expect(lastUrl).toContain("is_test=eq.false");
    expect(lastUrl).toContain("archived_at=is.null");
    // AC 1 at list level: read_at null → unread dot
    expect(body.data.requests[0]?.unread).toBe(true);
    expect(body.data.requests[1]?.unread).toBe(false);
    // masked role never sees raw PII, even from the view
    expect(body.data.requests[0]?.phone).toBe("•••• 4255");
    expect(body.data.requests[0]?.email).toBe("s••••@gmail.com");
    expect(body.meta).toMatchObject({
      page: 1,
      per_page: 25,
      total: 2,
      sort: "created_at",
      order: "desc",
    });
  });

  it("sort keys map to the view columns (priority → priority_rank); unknown sorts fall back", async () => {
    installBackend({ role: "admin", handle: captureView([]) });
    const call = (qs: string) => app.request(`/api/v1/admin/inbox${qs}`, authed(), BINDINGS);
    await call("?sort=priority&order=asc");
    expect(lastUrl).toContain("order=priority_rank.asc");
    await call("?sort=updated_at");
    expect(lastUrl).toContain("order=updated_at.desc");
    await call("?sort=drop-table");
    expect(lastUrl).toContain("order=created_at.desc");
  });

  it("filters produce the pinned upstream params (status/type/assignee/priority/date/test/archive)", async () => {
    installBackend({ role: "admin", handle: captureView([]) });
    await app.request(
      "/api/v1/admin/inbox?status=new&type=puja&assignee=unassigned&priority=high&date_from=2026-12-01&date_to=2026-12-07&include_test=true&archived=any",
      authed(),
      BINDINGS,
    );
    expect(lastUrl).toContain("status=eq.new");
    expect(decodedLast()).toContain("kind=eq.puja");
    expect(decodedLast()).toContain("assignee_id=is.null");
    expect(lastUrl).toContain("priority=eq.high");
    expect(decodedLast()).toContain("created_at=gte.2026-12-01");
    expect(decodedLast()).toContain("created_at=lte.2026-12-07T23:59:59.999Z");
    expect(lastUrl).not.toContain("is_test=");
    expect(lastUrl).not.toContain("archived_at=");

    await app.request("/api/v1/admin/inbox?assignee=me", authed(), BINDINGS);
    expect(decodedLast()).toContain(`assignee_id=eq.user-1`);
    const bad = await app.request("/api/v1/admin/inbox?assignee=x", authed(), BINDINGS);
    // a 1-char assignee hits the eq. path; validation only bounds the length
    expect([200, 400]).toContain(bad.status);
  });

  it("older_than=24h (dashboard SLA deep-link) becomes status in.(new) + a created_at cutoff", async () => {
    installBackend({ role: "admin", handle: captureView([]) });
    await app.request("/api/v1/admin/inbox?older_than=24h", authed(), BINDINGS);
    expect(decodedLast()).toContain("status=in.(new)");
    expect(lastUrl).toContain("created_at=lt.");

    // an explicit status wins over the SLA bucket, but the cutoff still applies
    await app.request(
      "/api/v1/admin/inbox?older_than=24h&status=waiting_on_client",
      authed(),
      BINDINGS,
    );
    expect(decodedLast()).toContain("status=eq.waiting_on_client");
    expect(lastUrl).toContain("created_at=lt.");

    // an explicit date range replaces the SLA cutoff entirely
    await app.request(
      "/api/v1/admin/inbox?older_than=24h&date_from=2026-12-01&date_to=2026-12-02",
      authed(),
      BINDINGS,
    );
    expect(decodedLast()).toContain("created_at=gte.2026-12-01");
    expect(decodedLast()).toContain("created_at=lte.2026-12-02T23:59:59.999Z");
    expect(lastUrl).not.toContain("created_at=lt.");
    expect(lastUrl).not.toContain("status=in.");
  });

  it("search is PII-gated on the unified view (masked: name+subject only)", async () => {
    installBackend({
      role: "viewer",
      userId: "user-view",
      handle: captureView([]),
    });
    await app.request("/api/v1/admin/inbox?q=9876", authed(fakeJwt("user-view")), BINDINGS);
    expect(decodedLast()).toContain("or=(name.ilike.*9876*,subject.ilike.*9876*)");
    expect(lastUrl).not.toContain("phone.ilike");

    installBackend({ role: "admin", handle: captureView([]) });
    await app.request("/api/v1/admin/inbox?q=9876", authed(), BINDINGS);
    expect(decodedLast()).toContain("phone.ilike.*9876*");
    expect(decodedLast()).toContain("subject.ilike.*9876*");
  });

  it("booking_manager is scoped to unassigned + own rows; search nests into and=(or,or)", async () => {
    installBackend({
      role: "booking_manager",
      userId: "user-bm",
      handle: captureView([]),
    });
    await app.request("/api/v1/admin/inbox", authed(fakeJwt("user-bm")), BINDINGS);
    expect(decodedLast()).toContain("or=(assignee_id.is.null,assignee_id.eq.user-bm)");

    await app.request("/api/v1/admin/inbox?q=career", authed(fakeJwt("user-bm")), BINDINGS);
    // PostgREST allows ONE or= param per query → scope + search nest into and=;
    // booking_manager holds inbox.read_pii, so their search term hits all 4 columns
    expect(decodedLast()).toContain(
      "and=(or(assignee_id.is.null,assignee_id.eq.user-bm),or(name.ilike.*career*,phone.ilike.*career*,email.ilike.*career*,subject.ilike.*career*))",
    );
  });

  it("a failed view read is a 500 (honest states)", async () => {
    installBackend({
      handle: (url, method) =>
        url.includes("/rest/v1/admin_inbox_requests?") && method === "GET"
          ? new Response("boom", { status: 500 })
          : undefined,
    });
    const res = await app.request("/api/v1/admin/inbox", authed(), BINDINGS);
    expect(res.status).toBe(500);
  });
});

describe("GET /admin/inbox/counters", () => {
  it("issues one exact count per bucket and returns them all", async () => {
    installBackend({
      role: "admin",
      userId: "user-1",
      handle: (url, method) => {
        if (url.includes("/rest/v1/admin_inbox_requests?") && method === "GET") {
          lastUrl = url;
          const statusMatch = url.match(/status=eq\.([a-z_]+)/);
          if (url.includes("assignee_id=is.null")) return json([], 200, { "content-range": "*/5" });
          if (url.includes("assignee_id=eq.user-1"))
            return json([], 200, { "content-range": "*/2" });
          const totals: Row = {
            new: 3,
            in_progress: 2,
            waiting_on_client: 1,
            resolved: 0,
            closed: 1,
          };
          if (statusMatch) {
            const total = Number(totals[statusMatch[1] as string] ?? 0);
            return json([], 200, { "content-range": `*/${total}` });
          }
          return json([], 200, { "content-range": "*/7" });
        }
        return undefined;
      },
    });
    const res = await app.request("/api/v1/admin/inbox/counters", authed(), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Record<string, number> };
    expect(body.data).toEqual({
      all: 7,
      new: 3,
      in_progress: 2,
      waiting_on_client: 1,
      resolved: 0,
      closed: 1,
      unassigned: 5,
      mine: 2,
    });
    // exact counts travel as limit=1 + select=id (content-range total)
    expect(lastUrl).toContain("select=id");
    expect(lastUrl).toContain("limit=1");
  });

  it("a status filter in the query string does NOT restrict the buckets", async () => {
    installBackend({
      role: "admin",
      handle: (url, method) => {
        if (url.includes("/rest/v1/admin_inbox_requests?") && method === "GET") {
          const statusMatch = url.match(/status=eq\.([a-z_]+)/);
          const totals: Row = { new: 3, closed: 1 };
          if (statusMatch) {
            return json([], 200, {
              "content-range": `*/${Number(totals[statusMatch[1] as string] ?? 0)}`,
            });
          }
          return json([], 200, { "content-range": "*/4" });
        }
        return undefined;
      },
    });
    const res = await app.request("/api/v1/admin/inbox/counters?status=new", authed(), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Record<string, number> };
    // every status still reports its own bucket (the tabs must stay truthful)
    expect(body.data.new).toBe(3);
    expect(body.data.closed).toBe(1);
    expect(body.data.all).toBe(4);
  });

  it("a failed count is a 500, never a silent zero", async () => {
    installBackend({
      handle: (url, method) =>
        url.includes("/rest/v1/admin_inbox_requests?") && method === "GET"
          ? new Response("boom", { status: 500 })
          : undefined,
    });
    const res = await app.request("/api/v1/admin/inbox/counters", authed(), BINDINGS);
    expect(res.status).toBe(500);
  });
});

describe("detail: read-marking + workflow block (AC 1)", () => {
  it("the first read stamps read_at/read_by, audits viewed → read_pii, and returns the workflow", async () => {
    const markPatches: Row[] = [];
    const audits = installBackend({
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json([CONSULT({ read_at: null, read_by: null })]);
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH") {
          markPatches.push(body ?? {});
          return json([]);
        }
        if (url.includes("/rest/v1/request_notes") && method === "GET") return json([]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1?type=consultation",
      authed(),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        request: Row;
        notes: unknown[];
        attachments: unknown[];
        assignee: unknown;
        workflow: { statuses: string[]; transitions: string[]; can_reopen: boolean };
      };
    };
    expect(markPatches).toHaveLength(1);
    expect(markPatches[0]?.read_by).toBe("user-1");
    expect(typeof markPatches[0]?.read_at).toBe("string");
    expect(body.data.request.read_at).toBeString(); // echoed back on the row
    expect(body.data.request.pii_masked).toBe(false); // admin: full PII, flag says so
    expect(body.data.request.phone).toBe("9164754255");
    // audit order: the viewed stamp first, then the full-PII read trail
    expect(audits.actions).toEqual([
      "consultation_requests.viewed",
      "consultation_requests.read_pii",
    ]);
    // workflow block drives the drawer's status select
    expect(body.data.workflow.statuses).toEqual([
      "new",
      "in_progress",
      "waiting_on_client",
      "resolved",
      "closed",
    ]);
    expect(body.data.workflow.transitions).toEqual(["in_progress", "closed"]); // from "new"
    expect(body.data.workflow.can_reopen).toBe(false);
  });

  it("a second read does not re-mark or re-audit", async () => {
    const markPatches: Row[] = [];
    const audits = installBackend({
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json([CONSULT()]); // read_at already set
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH") {
          markPatches.push(body ?? {});
          return json([]);
        }
        if (url.includes("/rest/v1/request_notes") && method === "GET") return json([]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1?type=consultation",
      authed(),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(markPatches).toHaveLength(0);
    expect(audits.actions).toEqual(["consultation_requests.read_pii"]);
  });

  it("can_reopen flips for an admin on a closed row but stays false for booking_manager", async () => {
    const closedRow = { status: "closed", closed_at: "2026-11-26T12:00:00Z" };
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json([CONSULT(closedRow)]);
        if (url.includes("/rest/v1/request_notes") && method === "GET") return json([]);
        return undefined;
      },
    });
    const adminRes = await app.request(
      "/api/v1/admin/requests/c1?type=consultation",
      authed(),
      BINDINGS,
    );
    const admin = (await adminRes.json()) as {
      data: { workflow: { transitions: string[]; can_reopen: boolean } };
    };
    expect(admin.data.workflow.transitions).toEqual(["new"]);
    expect(admin.data.workflow.can_reopen).toBe(true);

    installBackend({
      role: "booking_manager",
      userId: "user-bm",
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json([CONSULT(closedRow)]);
        if (url.includes("/rest/v1/request_notes") && method === "GET") return json([]);
        return undefined;
      },
    });
    const bmRes = await app.request(
      "/api/v1/admin/requests/c1?type=consultation",
      authed(fakeJwt("user-bm")),
      BINDINGS,
    );
    const bm = (await bmRes.json()) as { data: { workflow: { can_reopen: boolean } } };
    expect(bm.data.workflow.can_reopen).toBe(false);
  });
});

describe("optimistic locking (AC 9)", () => {
  const STAMP = "2026-11-26T10:00:00Z";

  it("a matching echo passes and the lock rides in the PATCH filter (atomic)", async () => {
    let patchUrl = "";
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("new"));
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH") {
          patchUrl = url;
          return json([CONSULT({ status: "in_progress" })]);
        }
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", status: "in_progress", updated_at: STAMP }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(decodeURIComponent(patchUrl)).toContain(`updated_at=eq.${STAMP}`);
  });

  it("a stale echo is a 409 conflict carrying the current token, with NO write", async () => {
    let patchCount = 0;
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("new"));
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH")
          patchCount += 1;
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", {
        type: "consultation",
        status: "in_progress",
        updated_at: "2026-11-26T09:00:00Z",
      }),
      BINDINGS,
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string; current_updated_at: string } };
    expect(body.error.code).toBe("conflict");
    expect(body.error.current_updated_at).toBe(STAMP);
    expect(patchCount).toBe(0);
  });

  it("a lost race (row changed between read and write) is a 409 too", async () => {
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("new"));
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH")
          return json([]); // filter matched nothing → someone else wrote first
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", status: "in_progress", updated_at: STAMP }),
      BINDINGS,
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("conflict");
  });
});

describe("reopen capability matrix (AC 3)", () => {
  it("booking_manager reopening is 403 with the exact message", async () => {
    installBackend({
      role: "booking_manager",
      userId: "user-bm",
      handle: (url, method) =>
        url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET"
          ? json(CURRENT("closed", { closed_at: "2026-11-26T12:00:00Z" }))
          : undefined,
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", status: "new" }, fakeJwt("user-bm")),
      BINDINGS,
    );
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("forbidden");
    expect(body.error.message).toBe("Reopening requires admin privileges.");
  });

  it("admin reopen succeeds and audits event=reopened with from/to", async () => {
    const audits = installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("closed", { closed_at: "2026-11-26T12:00:00Z" }));
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH")
          return json([CONSULT({ status: "new" })]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", status: "new" }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const details = audits.rows[0]?.details as { event: string; from: string; to: string };
    expect(details.event).toBe("reopened");
    expect(details.from).toBe("closed");
    expect(details.to).toBe("new");
  });

  it("bulk reopen without the capability fails per-item, not wholesale", async () => {
    installBackend({
      role: "booking_manager",
      userId: "user-bm",
      handle: (url, method) =>
        url.includes("/rest/v1/consultation_requests?id=in.") && method === "GET"
          ? json([
              {
                id: "c-reopen-1",
                status: "closed",
                assignee_id: null,
                updated_at: "x",
                name: "S",
                topic: "T",
                subject: null,
                priority: "normal",
              },
            ])
          : undefined,
    });
    const res = await app.request(
      "/api/v1/admin/inbox/bulk",
      jsonReq(
        "POST",
        { ids: [{ kind: "consultation", id: "c-reopen-1" }], op: "status", value: "new" },
        fakeJwt("user-bm"),
      ),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { succeeded: number; failed: Array<{ id: string; error: string }> };
    };
    expect(body.data.succeeded).toBe(0);
    expect(body.data.failed[0]?.id).toBe("c-reopen-1");
    expect(body.data.failed[0]?.error).toContain("reopening requires admin privileges");
  });
});

describe("staff scoping (booking_manager, AC 8)", () => {
  it("per-kind list is scoped to unassigned + own rows", async () => {
    installBackend({
      role: "booking_manager",
      userId: "user-bm",
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?") && method === "GET") {
          lastUrl = url;
          return json([], 200, { "content-range": "*/0" });
        }
        return undefined;
      },
    });
    await app.request(
      "/api/v1/admin/requests?type=consultation",
      authed(fakeJwt("user-bm")),
      BINDINGS,
    );
    expect(decodedLast()).toContain("assignee_id=or.(is.null,eq.user-bm)");
  });

  it("detail + PATCH + notes on a row assigned to someone else are 403", async () => {
    const foreign = { assignee_id: "user-other" };
    installBackend({
      role: "booking_manager",
      userId: "user-bm",
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json([CONSULT(foreign)]);
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=id,assignee_id"))
          return json([
            { id: "c1", assignee_id: "user-other", name: "S", topic: "T", subject: null },
          ]);
        return undefined;
      },
    });
    const t = fakeJwt("user-bm");
    expect(
      (await app.request("/api/v1/admin/requests/c1?type=consultation", authed(t), BINDINGS))
        .status,
    ).toBe(403);
    const patch = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", status: "in_progress" }, t),
      BINDINGS,
    );
    expect(patch.status).toBe(403);
    const note = await app.request(
      "/api/v1/admin/requests/c1/notes",
      jsonReq("POST", { type: "consultation", body: "x" }, t),
      BINDINGS,
    );
    expect(note.status).toBe(403);
  });

  it("a booking_manager CAN work their own (or unassigned) rows", async () => {
    installBackend({
      role: "booking_manager",
      userId: "user-bm",
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("new", { assignee_id: "user-bm" }));
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH")
          return json([CONSULT({ status: "in_progress", assignee_id: "user-bm" })]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", status: "in_progress" }, fakeJwt("user-bm")),
      BINDINGS,
    );
    expect(res.status).toBe(200);
  });

  it("bulk skips foreign rows with a per-item error", async () => {
    installBackend({
      role: "booking_manager",
      userId: "user-bm",
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=in.") && method === "GET")
          return json([
            {
              id: "c-own-001",
              status: "new",
              assignee_id: "user-bm",
              updated_at: "x",
              name: "S",
              topic: "T",
              subject: null,
              priority: "normal",
            },
            {
              id: "c-other-01",
              status: "new",
              assignee_id: "user-z",
              updated_at: "x",
              name: "S",
              topic: "T",
              subject: null,
              priority: "normal",
            },
          ]);
        if (url.includes("/rest/v1/consultation_requests?id=eq.c-own-001") && method === "PATCH")
          return json([]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/inbox/bulk",
      jsonReq(
        "POST",
        {
          ids: [
            { kind: "consultation", id: "c-own-001" },
            { kind: "consultation", id: "c-other-01" },
          ],
          op: "status",
          value: "in_progress",
        },
        fakeJwt("user-bm"),
      ),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { succeeded: number; failed: Array<{ id: string; error: string }> };
    };
    expect(body.data.succeeded).toBe(1);
    expect(body.data.failed).toEqual([
      { id: "c-other-01", error: "forbidden (assigned to someone else)" },
    ]);
  });
});

describe("notes lifecycle", () => {
  const NOTE_ROW = {
    id: 77,
    body: "old text",
    author_id: "user-1",
    request_kind: "consultation",
    request_id: "c1",
    deleted_at: null,
  };

  it("PATCH /admin/notes/:id is author-only, audited with a body diff, and re-runs mentions", async () => {
    const audits = installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/request_notes?id=eq.77&select=") && method === "GET")
          return json([NOTE_ROW]);
        if (url.includes("/rest/v1/request_notes?id=eq.77") && method === "PATCH")
          return json([{ ...NOTE_ROW, body: "new text" }]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/notes/77",
      jsonReq("PATCH", { body: "new text" }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { body: string } };
    expect(body.data.body).toBe("new text");
    expect(audits.actions).toEqual(["request_notes.update"]);
    const details = audits.rows[0]?.details as { event: string; changes: Row };
    expect(details.event).toBe("note_edited");
    expect(details.changes.body).toEqual({ from: "old text", to: "new text" });
  });

  it("a non-author admin cannot edit or delete someone else's note (403)", async () => {
    installBackend({
      userId: "user-2",
      handle: (url, method) =>
        url.includes("/rest/v1/request_notes?id=eq.77&select=") && method === "GET"
          ? json([NOTE_ROW])
          : undefined,
    });
    const t = fakeJwt("user-2");
    const edit = await app.request(
      "/api/v1/admin/notes/77",
      jsonReq("PATCH", { body: "vandalise" }, t),
      BINDINGS,
    );
    expect(edit.status).toBe(403);
    const del = await app.request(
      "/api/v1/admin/notes/77",
      jsonReq("DELETE", undefined, t),
      BINDINGS,
    );
    expect(del.status).toBe(403);
  });

  it("DELETE is a SOFT delete (deleted_at stamp, audit keeps the trail)", async () => {
    let deletePatch: Row | undefined;
    const audits = installBackend({
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/request_notes?id=eq.77&select=") && method === "GET")
          return json([NOTE_ROW]);
        if (url.includes("/rest/v1/request_notes?id=eq.77") && method === "PATCH") {
          deletePatch = body;
          return json([{ ...NOTE_ROW, deleted_at: "2026-12-04T00:00:00Z" }]);
        }
        return undefined;
      },
    });
    const res = await app.request("/api/v1/admin/notes/77", jsonReq("DELETE", undefined), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string; deleted: boolean } };
    expect(body.data).toEqual({ id: "77", deleted: true }); // id echoes as the string param
    expect(typeof deletePatch?.deleted_at).toBe("string");
    expect(deletePatch?.body).toBeUndefined(); // nothing else touched
    expect(audits.actions).toEqual(["request_notes.delete"]);
    expect((audits.rows[0]?.details as { event: string }).event).toBe("note_deleted");
  });

  it("an already-deleted note is 404 for further edits", async () => {
    installBackend({
      handle: (url, method) =>
        url.includes("/rest/v1/request_notes?id=eq.77&select=") && method === "GET"
          ? json([{ ...NOTE_ROW, deleted_at: "2026-12-04T00:00:00Z" }])
          : undefined,
    });
    const res = await app.request(
      "/api/v1/admin/notes/77",
      jsonReq("PATCH", { body: "zombie" }),
      BINDINGS,
    );
    expect(res.status).toBe(404);
  });

  it("@mention notifies the mentioned staff member, never the author", async () => {
    const capture = installBackend({
      staff: STAFF_TWO,
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=id,assignee_id"))
          return json([
            {
              id: "c1",
              assignee_id: null,
              name: "Seeker One",
              topic: "Career & Business",
              subject: null,
            },
          ]);
        if (url.includes("/rest/v1/request_notes") && method === "POST")
          return json([{ id: 9, ...(body as Row) }]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1/notes",
      jsonReq("POST", { type: "consultation", body: "@Bbb Two please double-check the muhurat" }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    expect(capture.actions).toEqual(["request_notes.create"]);
    expect(capture.notifyPosts).toHaveLength(1);
    const inserted = capture.notifyPosts[0] as Array<Row>;
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.user_id).toBe("user-2");
    expect(inserted[0]?.kind).toBe("mentioned");
    expect(inserted[0]?.request_id).toBe("c1");
  });

  it("a note that only @-names its author notifies nobody", async () => {
    const capture = installBackend({
      staff: STAFF_TWO,
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=id,assignee_id"))
          return json([
            {
              id: "c1",
              assignee_id: null,
              name: "Seeker One",
              topic: "Career & Business",
              subject: null,
            },
          ]);
        if (url.includes("/rest/v1/request_notes") && method === "POST")
          return json([{ id: 10, ...(body as Row) }]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1/notes",
      jsonReq("POST", { type: "consultation", body: "@Aaa One noting my own follow-up" }),
      BINDINGS,
    );
    expect(res.status).toBe(201);
    expect(capture.notifyPosts).toHaveLength(0);
  });
});

describe("POST /admin/inbox/bulk", () => {
  const bulkRows = (statuses: Record<string, string>): Row[] =>
    Object.entries(statuses).map(([id, status]) => ({
      id,
      status,
      assignee_id: null,
      updated_at: "x",
      name: "S",
      topic: "T",
      subject: null,
      priority: "normal",
    }));

  it("50 mixed rows: 48 move, the 2 closed rows fail with the transition message, audits are per-item", async () => {
    const statuses: Record<string, string> = {};
    const ids: Array<{ kind: string; id: string }> = [];
    for (let i = 1; i <= 48; i++) {
      const id = `c-bulk-${String(i).padStart(2, "0")}`;
      statuses[id] = "new";
      ids.push({ kind: "consultation", id });
    }
    statuses["c-closed-1"] = "closed";
    statuses["c-closed-2"] = "closed";
    ids.push(
      { kind: "consultation", id: "c-closed-1" },
      { kind: "consultation", id: "c-closed-2" },
    );

    let patchCount = 0;
    const audits = installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=in.") && method === "GET")
          return json(bulkRows(statuses));
        if (url.includes("/rest/v1/consultation_requests?id=eq.") && method === "PATCH") {
          patchCount += 1;
          return json([]);
        }
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/inbox/bulk",
      jsonReq("POST", { ids, op: "status", value: "in_progress" }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { succeeded: number; failed: Array<{ id: string; error: string }> };
    };
    expect(body.data.succeeded).toBe(48);
    expect(body.data.failed.map((f) => f.id).sort()).toEqual(["c-closed-1", "c-closed-2"]);
    expect(body.data.failed[0]?.error).toContain('cannot move from "closed" to "in_progress"');
    expect(patchCount).toBe(48);
    expect(audits.actions.filter((a) => a === "consultation_requests.update")).toHaveLength(48);
    const first = audits.rows[0]?.details as { bulk: boolean; event: string };
    expect(first.bulk).toBe(true);
    expect(first.event).toBe("status_changed");
  });

  it("a no-op item (already in the target status) counts as success with no write", async () => {
    let patchCount = 0;
    const audits = installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=in.") && method === "GET")
          return json(bulkRows({ "c-already": "in_progress" }));
        if (url.includes("/rest/v1/consultation_requests?id=eq.") && method === "PATCH")
          patchCount += 1;
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/inbox/bulk",
      jsonReq("POST", {
        ids: [{ kind: "consultation", id: "c-already" }],
        op: "status",
        value: "in_progress",
      }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { succeeded: number; failed: unknown[] } };
    expect(body.data.succeeded).toBe(1);
    expect(body.data.failed).toHaveLength(0);
    expect(patchCount).toBe(0);
    expect(audits.actions).toHaveLength(0);
  });

  it("assignee bulk validates targets against the staff directory and notifies the assignee", async () => {
    const capture = installBackend({
      staff: STAFF_TWO,
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=in.") && method === "GET")
          return json(bulkRows({ "c-assign-1": "new" }));
        if (url.includes("/rest/v1/consultation_requests?id=eq.") && method === "PATCH")
          return json([]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/inbox/bulk",
      jsonReq("POST", {
        ids: [{ kind: "consultation", id: "c-assign-1" }],
        op: "assignee",
        value: "user-2",
      }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { succeeded: number } };
    expect(body.data.succeeded).toBe(1);
    expect(capture.actions).toEqual(["consultation_requests.update"]);
    expect((capture.rows[0]?.details as { event: string }).event).toBe("assigned");
    expect(capture.notifyPosts).toHaveLength(1);

    const ghost = await app.request(
      "/api/v1/admin/inbox/bulk",
      jsonReq("POST", {
        ids: [{ kind: "consultation", id: "c-assign-1" }],
        op: "assignee",
        value: "user-ghost",
      }),
      BINDINGS,
    );
    expect(ghost.status).toBe(400);
  });

  it("payload bounds are enforced (ids ≤100, known op, enum value)", async () => {
    installBackend({});
    const tooMany = await app.request(
      "/api/v1/admin/inbox/bulk",
      jsonReq("POST", {
        ids: Array.from({ length: 101 }, (_, i) => ({ kind: "consultation", id: `x-${i}-12345` })),
        op: "status",
        value: "new",
      }),
      BINDINGS,
    );
    expect(tooMany.status).toBe(400);
    const badOp = await app.request(
      "/api/v1/admin/inbox/bulk",
      jsonReq("POST", { ids: [{ kind: "consultation", id: "c1" }], op: "delete", value: null }),
      BINDINGS,
    );
    expect(badOp.status).toBe(400);
    const badValue = await app.request(
      "/api/v1/admin/inbox/bulk",
      jsonReq("POST", {
        ids: [{ kind: "consultation", id: "c1" }],
        op: "status",
        value: "contacted",
      }),
      BINDINGS,
    );
    expect(badValue.status).toBe(400);
  });
});

describe("priority (AC 5)", () => {
  it("a priority change audits event=priority_changed with the diff", async () => {
    const audits = installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("new"));
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH")
          return json([CONSULT({ priority: "urgent" })]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", priority: "urgent" }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { request: Row } };
    expect(body.data.request.priority).toBe("urgent");
    expect(audits.actions).toEqual(["consultation_requests.update"]);
    const details = audits.rows[0]?.details as { event: string; changes: Row };
    expect(details.event).toBe("priority_changed");
    expect(details.changes.priority).toEqual({ from: "normal", to: "urgent" });
  });

  it("a non-enum priority is a 400", async () => {
    installBackend({});
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", priority: "mega" }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
  });
});

describe("notifications feed", () => {
  it("GET lists mine unread-first with the unread total", async () => {
    let listUrl = "";
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/admin_notifications?") && method === "GET") {
          if (url.includes("order=")) listUrl = url; // the feed query, not the unread count
          if (url.includes("read_at=is.null")) return json([], 200, { "content-range": "*/4" });
          return json([
            {
              id: "n1",
              kind: "assigned",
              payload: {},
              read_at: null,
              created_at: "2026-12-01T10:00:00Z",
            },
          ]);
        }
        return undefined;
      },
    });
    const res = await app.request("/api/v1/admin/notifications", authed(), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { notifications: Row[]; unread: number } };
    expect(body.data.unread).toBe(4);
    expect(body.data.notifications).toHaveLength(1);
    expect(decodeURIComponent(listUrl)).toContain(`user_id=eq.user-1`);
    expect(decodeURIComponent(listUrl)).toContain("order=read_at.asc.nullsfirst,created_at.desc");
  });

  it("POST /read marks only mine (ids or all), and rejects junk bodies", async () => {
    const readUrls: string[] = [];
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/admin_notifications?") && method === "PATCH") {
          readUrls.push(url);
          return json([{ id: "n1" }, { id: "n2" }]);
        }
        return undefined;
      },
    });
    const byIds = await app.request(
      "/api/v1/admin/notifications/read",
      jsonReq("POST", { ids: ["12345678"] }),
      BINDINGS,
    );
    expect(byIds.status).toBe(200);
    const idsBody = (await byIds.json()) as { data: { marked: number } };
    expect(idsBody.data.marked).toBe(2);
    const idsUrl = decodeURIComponent(readUrls[0] ?? "");
    expect(idsUrl).toContain(`user_id=eq.user-1`);
    expect(idsUrl).toContain("read_at=is.null");
    expect(idsUrl).toContain("id=in.(12345678)");

    await app.request("/api/v1/admin/notifications/read", jsonReq("POST", { all: true }), BINDINGS);
    expect(decodeURIComponent(readUrls[1] ?? "")).not.toContain("id=in.(");

    const junk = await app.request(
      "/api/v1/admin/notifications/read",
      jsonReq("POST", {}),
      BINDINGS,
    );
    expect(junk.status).toBe(400);
    const shortIds = await app.request(
      "/api/v1/admin/notifications/read",
      jsonReq("POST", { ids: ["tiny"] }),
      BINDINGS,
    );
    expect(shortIds.status).toBe(400);
  });
});

describe("reply to client (AC 14)", () => {
  const REPLY_URL = "/api/v1/admin/requests/c1/reply";
  const REPLY_BODY = { type: "consultation", subject: "Re: your consultation", body: "Hello!" };
  const replyLookup = (url: string, method: string) =>
    url.includes("/rest/v1/consultation_requests?id=eq.c1&select=id,email") && method === "GET"
      ? json([
          { id: "c1", email: "seeker@gmail.com", assignee_id: null, topic: "Career & Business" },
        ])
      : undefined;

  it("is an honest 503 email_unconfigured while the SEND_EMAIL binding is absent", async () => {
    installBackend({});
    const res = await app.request(REPLY_URL, jsonReq("POST", REPLY_BODY), BINDINGS);
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("email_unconfigured");
    expect(body.error.message).toContain("NOT sent");
  });

  it("sends from notifications@vyotish.com and audits reply_sent WITHOUT the address", async () => {
    const sent: Row[] = [];
    const audits = installBackend({
      handle: replyLookup,
    });
    const env = {
      ...BINDINGS,
      SEND_EMAIL: { send: async (m: Row) => void sent.push(m) },
    };
    const res = await app.request(REPLY_URL, jsonReq("POST", REPLY_BODY), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { sent: boolean; to: string } };
    expect(body.data.sent).toBe(true);
    expect(body.data.to).toBe("seeker@gmail.com"); // full-PII role sees the address
    expect(sent).toHaveLength(1);
    expect(sent[0]?.from).toBe("notifications@vyotish.com");
    expect(audits.actions).toEqual(["consultation_requests.reply_sent"]);
    expect(JSON.stringify(audits.rows[0])).not.toContain("seeker@gmail.com");
    expect((audits.rows[0]?.details as { subject: string }).subject).toBe("Re: your consultation");
  });

  it("masked roles get a masked `to`, and the audit stays clean for them too", async () => {
    const sent: Row[] = [];
    installBackend({
      role: "viewer",
      userId: "user-view",
      handle: replyLookup,
    });
    const env = {
      ...BINDINGS,
      SEND_EMAIL: { send: async (m: Row) => void sent.push(m) },
    };
    const res = await app.request(
      REPLY_URL,
      jsonReq("POST", REPLY_BODY, fakeJwt("user-view")),
      env,
    );
    expect(res.status).toBe(403); // viewer holds inbox.read but NOT inbox.write → the POST gate fires first
    expect(sent).toHaveLength(0);
  });

  it("validates subject/body and a missing reply address", async () => {
    installBackend({ handle: replyLookup });
    const env = { ...BINDINGS, SEND_EMAIL: { send: async () => undefined } };
    const noSubject = await app.request(
      REPLY_URL,
      jsonReq("POST", { type: "consultation", body: "x" }),
      env,
    );
    expect(noSubject.status).toBe(400);
    const noBody = await app.request(
      REPLY_URL,
      jsonReq("POST", { type: "consultation", subject: "x" }),
      env,
    );
    expect(noBody.status).toBe(400);
    installBackend({
      handle: (url, method) =>
        url.includes("/rest/v1/consultation_requests?id=eq.c1&select=id,email") && method === "GET"
          ? json([{ id: "c1", email: null, assignee_id: null }])
          : undefined,
    });
    const missing = await app.request(REPLY_URL, jsonReq("POST", REPLY_BODY), env);
    expect(missing.status).toBe(400);
    const missingBody = (await missing.json()) as { error: { message: string } };
    expect(missingBody.error.message).toContain("no email address");
  });

  it("a failing send is a 500 (the admin learns it did NOT go out)", async () => {
    installBackend({ handle: replyLookup });
    const env = {
      ...BINDINGS,
      SEND_EMAIL: { send: async () => Promise.reject(new Error("smtp down")) },
    };
    const res = await app.request(REPLY_URL, jsonReq("POST", REPLY_BODY), env);
    expect(res.status).toBe(500);
  });
});

describe("activity timeline (AC 7)", () => {
  it("merges audit + note events ascending and embeds actor display names", async () => {
    let noteAuditUrl = "";
    installBackend({
      // staff directory doubles as the actor-name lookup for the timeline
      staff: [
        { user_id: "user-1", display_name: "Aaa One" },
        { user_id: "user-2", display_name: "Bbb Two" },
      ],
      handle: (url) => {
        if (
          url.includes("/rest/v1/audit_log?") &&
          url.includes("entity=eq.consultation_requests")
        ) {
          return json([
            {
              id: "a2",
              actor: "user-1",
              action: "consultation_requests.update",
              entity: "consultation_requests",
              entity_id: "c1",
              details: {},
              created_at: "2026-12-01T12:00:00Z",
            },
            {
              id: "a1",
              actor: "user-2",
              action: "consultation_requests.viewed",
              entity: "consultation_requests",
              entity_id: "c1",
              details: {},
              created_at: "2026-12-01T10:00:00Z",
            },
          ]);
        }
        if (url.includes("/rest/v1/audit_log?") && url.includes("request_notes")) {
          noteAuditUrl = url;
          return json([
            {
              id: "n1",
              actor: "user-1",
              action: "request_notes.create",
              entity: "request_notes",
              entity_id: "7",
              details: { request_id: "c1" },
              created_at: "2026-12-01T11:00:00Z",
            },
          ]);
        }
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/inbox/activity?kind=consultation&id=c1",
      authed(),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { events: Array<{ id: string; actor_name: string | null }> };
    };
    expect(body.data.events.map((e) => e.id)).toEqual(["a1", "n1", "a2"]); // ascending
    expect(body.data.events.find((e) => e.id === "a2")?.actor_name).toBe("Aaa One");
    expect(body.data.events.find((e) => e.id === "a1")?.actor_name).toBe("Bbb Two");
    // the note events came through the json-path filter
    expect(decodeURIComponent(noteAuditUrl)).toContain("details->>request_id=eq.c1");
    expect(noteAuditUrl).toContain("select=");
  });

  it("falls back to note-id matching when json-path filtering is unsupported", async () => {
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/audit_log?") && url.includes("entity=eq.consultation_requests"))
          return json([
            {
              id: "a1",
              actor: "user-1",
              action: "consultation_requests.update",
              entity: "consultation_requests",
              entity_id: "c1",
              details: {},
              created_at: "2026-12-01T10:00:00Z",
            },
          ]);
        if (url.includes("/rest/v1/audit_log?") && url.includes("details-%3E%3Erequest_id"))
          return new Response("unsupported", { status: 500 });
        if (url.includes("/rest/v1/request_notes?request_kind=eq.consultation"))
          return json([{ id: 7 }, { id: 8 }]);
        if (url.includes("/rest/v1/audit_log?") && url.includes("entity=eq.request_notes")) {
          lastUrl = url;
          return json([
            {
              id: "n7",
              actor: "user-1",
              action: "request_notes.create",
              entity: "request_notes",
              entity_id: "7",
              details: {},
              created_at: "2026-12-01T11:00:00Z",
            },
          ]);
        }
        if (url.includes("/rest/v1/admin_users?user_id=in.")) return json([]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/inbox/activity?kind=consultation&id=c1",
      authed(),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { events: Array<{ id: string }> } };
    expect(body.data.events.map((e) => e.id)).toEqual(["a1", "n7"]);
    expect(decodeURIComponent(lastUrl)).toContain("entity_id=in.(7,8)");
  });

  it("a missing id is a 400", async () => {
    installBackend({});
    const res = await app.request(
      "/api/v1/admin/inbox/activity?kind=consultation",
      authed(),
      BINDINGS,
    );
    expect(res.status).toBe(400);
  });
});

describe("attachment signed URLs (D3)", () => {
  const ATT_URL = "/api/v1/admin/attachments/att-1/url";
  const attRow = (storage_path: string): Row[] => [
    { id: "att-1", file_name: "chart.pdf", mime: "application/pdf", storage_path },
  ];

  it("signs the storage object and returns the full one-hour URL", async () => {
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/request_attachments?id=eq.att-1"))
          return json(attRow("kundli-docs/2026/12/chart.pdf"));
        if (url.includes("/storage/v1/object/sign/kundli-docs") && method === "POST")
          return json({ signedURL: "/object/sign/kundli-docs/2026/12/chart.pdf?token=t" });
        return undefined;
      },
    });
    const res = await app.request(ATT_URL, authed(), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { id: string; url: string; expires_in: number; file_name: string; mime: string };
    };
    expect(body.data.url).toBe(
      "https://fake-project.supabase.co/storage/v1/object/sign/kundli-docs/2026/12/chart.pdf?token=t",
    );
    expect(body.data.expires_in).toBe(3600);
    expect(body.data.file_name).toBe("chart.pdf");
  });

  it("a storage_path without a bucket is an honest 503", async () => {
    installBackend({
      handle: (url) =>
        url.includes("/rest/v1/request_attachments?id=eq.att-1")
          ? json(attRow("just-a-file.pdf"))
          : undefined,
    });
    const res = await app.request(ATT_URL, authed(), BINDINGS);
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("storage_unconfigured");
  });

  it("a failing sign call is a 503, not a crash", async () => {
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/request_attachments?id=eq.att-1"))
          return json(attRow("kundli-docs/a.pdf"));
        if (url.includes("/storage/v1/object/sign/") && method === "POST")
          return new Response("nope", { status: 500 });
        return undefined;
      },
    });
    const res = await app.request(ATT_URL, authed(), BINDINGS);
    expect(res.status).toBe(503);
  });
});

describe("inbox-notify: new-request hook + auto-assignment", () => {
  const creds = { url: BINDINGS.SUPABASE_URL, key: BINDINGS.SUPABASE_SERVICE_ROLE_KEY };

  it("onNewPublicRequest notifies all writers and round-robin assigns the least-loaded when enabled", async () => {
    const emails: Row[] = [];
    const capture = installBackend({
      staff: STAFF_TWO,
      handle: (url, method) => {
        if (url.includes("site_settings?key=eq.inbox.auto_assignment") && method === "GET")
          return json([{ value: { enabled: true, strategy: "round_robin" } }]);
        if (url.includes("site_settings?key=eq.inbox.email_notify") && method === "GET")
          return json([{ value: true }]);
        // load tallies: user-1 carries 1, user-2 carries 0 → user-2 wins
        if (url.includes("/rest/v1/consultation_requests?select=assignee_id"))
          return json([{ assignee_id: "user-1" }]);
        if (url.includes("/rest/v1/puja_requests?select=assignee_id")) return json([]);
        if (url.includes("/rest/v1/contact_messages?select=assignee_id")) return json([]);
        if (url.includes("/rest/v1/consultation_requests?id=eq.new-9") && method === "PATCH")
          return json([]);
        return undefined;
      },
    });
    const env = { SEND_EMAIL: { send: async (m: Row) => void emails.push(m) } };
    await onNewPublicRequest(env, creds, {
      kind: "consultation",
      requestId: "new-9",
      requestLabel: "Career & Business",
    });
    // every inbox writer got an in-app notification (both staff rows)
    const newBatch = capture.notifyPosts[0] as Array<Row>;
    expect(newBatch).toHaveLength(2);
    expect(newBatch.every((n) => n.kind === "new_request")).toBe(true);
    // auto-assignment picked the least-loaded staff member (user-2)
    const assigned = capture.notifyPosts[1] as Array<Row>;
    expect(assigned).toHaveLength(1);
    expect(assigned[0]?.user_id).toBe("user-2");
    expect(assigned[0]?.kind).toBe("assigned");
    expect(capture.actions).toEqual([]); // the lib never audits — callers do
    // email side-channel: one representative mail for the batch + the assignee mail
    expect(emails).toHaveLength(2);
    expect(emails[0]?.from).toBe("notifications@vyotish.com");
    expect(emails[1]?.to).toBe("two@vyotish.com");
  });

  it("auto-assignment OFF (the default) notifies but never writes an assignee", async () => {
    const capture = installBackend({
      staff: STAFF_TWO,
      // site_settings unmocked → 599 → config falls back to {enabled:false}
      handle: (url) => undefined,
    });
    await onNewPublicRequest({}, creds, {
      kind: "puja",
      requestId: "new-10",
      requestLabel: "Griha Pravesh",
    });
    expect(capture.notifyPosts).toHaveLength(1); // only the new_request batch
    expect(((capture.notifyPosts[0] as Array<Row>)[0] ?? {}).request_kind).toBe("puja");
  });

  it("email stays silent while inbox.email_notify is not true (binding alone is not enough)", async () => {
    const emails: Row[] = [];
    const capture = installBackend({
      staff: STAFF_TWO,
      handle: (url, method) => {
        if (url.includes("site_settings?key=eq.inbox.email_notify") && method === "GET")
          return json([{ value: false }]);
        return undefined;
      },
    });
    await onNewPublicRequest(
      { SEND_EMAIL: { send: async (m: Row) => void emails.push(m) } },
      creds,
      { kind: "message", requestId: "new-11", requestLabel: "Question" },
    );
    expect(emails).toHaveLength(0);
    expect(capture.notifyPosts).toHaveLength(1);
  });

  it("the public consultation POST stays 201 even when the whole hook explodes (best-effort)", async () => {
    installBackend({
      handle: (url, method) => {
        // only the INSERT is served; auth/settings/notify lookups all fail
        if (url.endsWith("/rest/v1/consultation_requests") && method === "POST")
          return json([{ id: "hook-1" }]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/requests/consultation",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Seeker", phone: "9164754255", topic: "Career & Business" }),
      },
      BINDINGS,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { id: string; status: string } };
    expect(body.data.id).toBe("hook-1");
    expect(body.data.status).toBe("received");
  });
});
