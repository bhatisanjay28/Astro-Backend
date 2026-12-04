import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import app from "../src/app";
import {
  assertTransition,
  DEFAULT_WORKFLOW,
  invalidateWorkflowCache,
  TransitionError,
  validateWorkflowConfig,
} from "../src/lib/inbox-flow";

/**
 * Admin Phase 2 — dashboard stats + inbox workflow (story: phase-2-dashboard-
 * inbox; ACs 1–7), REVISED for the S29 revamp (docs/plan/inbox-revamp.md):
 * the status model is the config-driven 5-status workflow (verify-before-
 * close RETIRED — a close is direct), while the phase-2 invariants this
 * suite guards stay exactly as reviewed: PII masking per role + the read_pii
 * audit trail, stats accuracy (the dashboard must not lie), filter semantics
 * (test/archive/per-table date columns — regression for the live puja-tab
 * 500), CSV export (inbox.export gate, audit, rate limit) and the 5-role 403
 * matrix. The NEW revamp surfaces (unified list/counters/bulk/notes/
 * notifications/reply) live in admin-inbox-revamp.test.ts.
 */

const BINDINGS = {
  SUPABASE_URL: "https://fake-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
  RATE_LIMIT_DISABLED: "1",
};

const NO_LIMIT_BINDINGS = {
  SUPABASE_URL: BINDINGS.SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: BINDINGS.SUPABASE_SERVICE_ROLE_KEY,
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
  /** rows served for the staff-directory lookups (notify pool, assignee
   * checks) — the per-user auth lookup always answers with the actor row */
  staff?: Row[];
  handle?: (url: string, method: string, body: Row | undefined) => Response | undefined;
}

interface AuditCapture {
  /** action strings in write order */
  actions: string[];
  /** full audit bodies (action + details) in write order */
  rows: Row[];
}

/** Installs a fetch mock that resolves identity + captures audit entries. */
function installBackend(spec: BackendSpec = {}): AuditCapture {
  const capture: AuditCapture = { actions: [], rows: [] };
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
    if (url.includes("/auth/v1/user")) {
      return json({ id: spec.userId ?? "user-1", email: "staff@vyotish.com" });
    }
    if (url.includes("/rest/v1/admin_users")) {
      // requireAdmin filters by user_id=eq.<self>; the staff directory
      // (fetchNotifiableAdmins / assignees list) has no user_id filter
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
  // module-level caches would leak a mocked site_settings value across tests
  invalidateWorkflowCache();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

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

const PUJA = (over: Row = {}): Row => ({
  id: "p1",
  name: "Puja Seeker",
  phone: "9811111111",
  email: "puja@gmail.com",
  puja_id: "puja-1",
  gotra: "Kashyap",
  date: "2026-12-05",
  location: "Jaipur",
  language: "Hindi",
  message: "Book a puja.",
  status: "new",
  priority: "normal",
  created_at: "2026-11-26T09:00:00Z",
  updated_at: "2026-11-26T09:00:00Z",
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

const MESSAGE = (over: Row = {}): Row => ({
  id: "m1",
  name: "Mailer",
  email: "mailer@gmail.com",
  subject: "Question",
  message: "How do I book?",
  status: "new",
  priority: "normal",
  created_at: "2026-11-26T08:00:00Z",
  updated_at: "2026-11-26T08:00:00Z",
  assignee_id: null,
  is_test: false,
  archived_at: null,
  closed_reason: null,
  closed_at: null,
  read_at: "2026-11-26T09:00:00Z",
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

/** Same, for the contact_messages table (PATCH /admin/messages/:id). */
const CURRENT_M = (status: string, over: Row = {}): Row[] => [
  {
    id: "m1",
    name: "Mailer",
    subject: "Question",
    status,
    priority: "normal",
    updated_at: "2026-11-26T08:30:00Z",
    assignee_id: null,
    is_test: false,
    archived_at: null,
    closed_reason: null,
    closed_at: null,
    read_at: "2026-11-26T09:00:00Z",
    read_by: "user-9",
    ...over,
  },
];

let lastUrl = "";
function captureConsultList(
  rows: Row[],
): (url: string, method: string, body: Row | undefined) => Response | undefined {
  return (url: string, method: string) => {
    if (url.includes("/rest/v1/consultation_requests?") && method === "GET") {
      lastUrl = url;
      return json(rows, 200, { "content-range": `0-${rows.length - 1}/${rows.length}` });
    }
    return undefined;
  };
}

/* ------------------------------------------------------------------------ */

describe("workflow config (unit — inbox-flow)", () => {
  it("the default workflow is the owner-approved 5-status model (D1)", () => {
    expect(DEFAULT_WORKFLOW.statuses).toEqual([
      "new",
      "in_progress",
      "waiting_on_client",
      "resolved",
      "closed",
    ]);
    expect(DEFAULT_WORKFLOW.transitions.new).toEqual(["in_progress", "closed"]);
    expect(DEFAULT_WORKFLOW.transitions.in_progress).toEqual([
      "waiting_on_client",
      "resolved",
      "closed",
    ]);
    expect(DEFAULT_WORKFLOW.transitions.resolved).toEqual(["closed", "new"]);
    expect(DEFAULT_WORKFLOW.transitions.closed).toEqual(["new"]);
  });

  it("assertTransition allows forward moves, no-ops same-status, and blocks off-map edges with the allowed list", () => {
    expect(() =>
      assertTransition(DEFAULT_WORKFLOW, "new", "in_progress", "consultation"),
    ).not.toThrow();
    expect(() => assertTransition(DEFAULT_WORKFLOW, "new", "closed", "consultation")).not.toThrow();
    expect(() => assertTransition(DEFAULT_WORKFLOW, "new", "new", "consultation")).not.toThrow();
    try {
      assertTransition(DEFAULT_WORKFLOW, "new", "resolved", "consultation");
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(TransitionError);
      if (err instanceof TransitionError) {
        expect(err.code).toBe("invalid_transition");
        expect(err.message).toContain("Allowed: in_progress, closed");
      }
    }
    expect(() => assertTransition(DEFAULT_WORKFLOW, "bogus", "new", "consultation")).toThrow(
      TransitionError,
    );
  });

  it("validateWorkflowConfig rejects malformed configs and accepts a valid custom one", () => {
    expect(validateWorkflowConfig(null).ok).toBe(false);
    expect(validateWorkflowConfig("nope").ok).toBe(false);
    expect(validateWorkflowConfig({ statuses: ["new"], transitions: {} }).ok).toBe(false);
    expect(
      validateWorkflowConfig({
        statuses: ["new", "closed"],
        transitions: { new: ["closed"], closed: ["nope"] },
      }).ok,
    ).toBe(false);
    const check = validateWorkflowConfig({
      statuses: ["new", "closed"],
      transitions: { new: ["closed"], closed: ["new"] },
    });
    expect(check.ok).toBe(true);
    if (check.ok) expect(check.config.transitions.closed).toEqual(["new"]);
  });
});

describe("request workflow (HTTP)", () => {
  it("new → in_progress succeeds and audits consultation_requests.update with from/to", async () => {
    let seenPatch: Row | undefined;
    const audits = installBackend({
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("new"));
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH") {
          seenPatch = body;
          return json([CONSULT({ status: "in_progress" })]);
        }
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", status: "in_progress" }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(seenPatch?.status).toBe("in_progress");
    expect(audits.actions).toEqual(["consultation_requests.update"]);
    const details = audits.rows[0]?.details as { event: string; from: string; to: string };
    expect(details.event).toBe("status_changed");
    expect(details.from).toBe("new");
    expect(details.to).toBe("in_progress");
  });

  it("an off-map transition (new → resolved) is 409 invalid_transition", async () => {
    installBackend({
      handle: (url, method) =>
        url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET"
          ? json(CURRENT("new"))
          : undefined,
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", status: "resolved" }),
      BINDINGS,
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("invalid_transition");
  });

  it("close is DIRECT now — the verify gate is retired; closed_at + resolution note stamp on the way", async () => {
    let seenPatch: Row | undefined;
    const audits = installBackend({
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("new"));
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH") {
          seenPatch = body;
          return json([
            CONSULT({
              status: "closed",
              closed_at: patch_closed_at(body),
              closed_reason: "Handled on call",
            }),
          ]);
        }
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", {
        type: "consultation",
        status: "closed",
        closed_reason: "Handled on call",
      }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { request: Row } };
    expect(body.data.request.closed_at).toBeString();
    expect(body.data.request.closed_reason).toBe("Handled on call");
    expect(seenPatch?.closed_at).toBeString();
    expect(seenPatch?.closed_reason).toBe("Handled on call");
    expect(audits.actions).toEqual(["consultation_requests.update"]);

    function patch_closed_at(b: Row | undefined): string {
      return String((b as Row | undefined)?.closed_at ?? "");
    }
  });

  it("verify still works as record-keeping, then close succeeds in any order", async () => {
    let verified = false;
    const audits = installBackend({
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=id,verified_at"))
          return json([
            {
              id: "c1",
              verified_at: verified ? "2026-11-26T11:00:00Z" : null,
              verified_by: verified ? "user-1" : null,
            },
          ]);
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH") {
          const patch = body as Row;
          if (patch.verified_at) {
            verified = true;
            return json([{ id: "c1", verified_at: patch.verified_at }]);
          }
          return json([CONSULT({ status: "closed", closed_at: patch.closed_at as string })]);
        }
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("new", { verified_at: verified ? "2026-11-26T11:00:00Z" : null }));
        return undefined;
      },
    });
    const v = await app.request(
      "/api/v1/admin/requests/c1/verify",
      jsonReq("POST", { type: "consultation" }),
      BINDINGS,
    );
    expect(v.status).toBe(200);
    const vBody = (await v.json()) as { data: { already_verified: boolean } };
    expect(vBody.data.already_verified).toBe(false);

    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", status: "closed" }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    // exact audit order: verify first, then the (now unconditional) close
    expect(audits.actions).toEqual([
      "consultation_requests.verify",
      "consultation_requests.update",
    ]);
  });

  it("verify is idempotent — a re-verify writes no new audit row", async () => {
    const audits = installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=id,verified_at"))
          return json([{ id: "c1", verified_at: "2026-11-26T11:00:00Z", verified_by: "user-9" }]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1/verify",
      jsonReq("POST", { type: "consultation" }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { already_verified: boolean; verified_by: string } };
    expect(body.data.already_verified).toBe(true);
    expect(body.data.verified_by).toBe("user-9");
    expect(audits.actions).toEqual([]);
  });

  it("reschedule patches only scheduled_for, keeps status, and the audit shows old → new", async () => {
    let seenPatch: Row | undefined;
    const audits = installBackend({
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("in_progress", { scheduled_for: "2026-12-01T10:00:00Z" }));
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH") {
          seenPatch = body;
          return json([CONSULT({ status: "in_progress", scheduled_for: "2026-12-02T15:30:00Z" })]);
        }
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", scheduled_for: "2026-12-02T15:30:00Z" }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(seenPatch?.status).toBeUndefined();
    // the route normalises to full ISO before writing (pins that behaviour)
    expect(seenPatch?.scheduled_for).toBe("2026-12-02T15:30:00.000Z");
    expect(seenPatch?.closed_at).toBeUndefined();
    // the audit details diff carries the old → new scheduled_for (AC 6)
    expect(audits.actions).toEqual(["consultation_requests.update"]);
    const changes = (audits.rows[0]?.details as { changes: Row } | undefined)?.changes;
    expect(changes?.scheduled_for).toEqual({
      from: "2026-12-01T10:00:00Z",
      to: "2026-12-02T15:30:00.000Z",
    });
  });

  it("a closed request cannot be rescheduled — reopen first (409, exact message)", async () => {
    installBackend({
      handle: (url, method) =>
        url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET"
          ? json(CURRENT("closed", { closed_at: "2026-11-26T12:00:00Z" }))
          : undefined,
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", scheduled_for: "2026-12-02T15:30:00Z" }),
      BINDINGS,
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("invalid_transition");
    expect(body.error.message).toBe("Reopen this request before scheduling it.");
  });

  it("a closed request CAN still be reassigned (terminal rows are no longer frozen)", async () => {
    let seenPatch: Row | undefined;
    const audits = installBackend({
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET")
          return json(CURRENT("closed", { closed_at: "2026-11-26T12:00:00Z" }));
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1") && method === "PATCH") {
          seenPatch = body;
          return json([CONSULT({ status: "closed", assignee_id: "user-2" })]);
        }
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation", assignee_id: "user-2" }),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(seenPatch?.assignee_id).toBe("user-2");
    const details = audits.rows[0]?.details as { event: string };
    expect(details.event).toBe("assigned");
  });

  it("notes round-trip: create is audited request_notes.create and detail lists the note", async () => {
    const audits = installBackend({
      handle: (url, method, body) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=id")) {
          return json([{ id: "c1" }]);
        }
        if (url.includes("/rest/v1/request_notes") && method === "POST") {
          return json([{ id: 7, ...(body as Row) }]);
        }
        if (url.includes("/rest/v1/request_notes") && method === "GET") {
          return json([
            {
              id: 7,
              body: "Called seeker",
              created_at: "2026-11-26T11:00:00Z",
              updated_at: null,
              deleted_at: null,
              author_id: "user-1",
              author: { display_name: "Staff" },
            },
          ]);
        }
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select=")) {
          return json([CONSULT()]);
        }
        return undefined;
      },
    });
    const create = await app.request(
      "/api/v1/admin/requests/c1/notes",
      jsonReq("POST", { type: "consultation", body: "Called seeker" }),
      BINDINGS,
    );
    expect(create.status).toBe(201);
    expect(audits.actions).toEqual(["request_notes.create"]);

    const detail = await app.request(
      "/api/v1/admin/requests/c1?type=consultation",
      authed(),
      BINDINGS,
    );
    const dBody = (await detail.json()) as { data: { notes: Array<{ body: string }> } };
    expect(dBody.data.notes[0]?.body).toBe("Called seeker");
  });

  it("an empty PATCH is a 400, not a silent success", async () => {
    installBackend({
      handle: (url, method) =>
        url.includes("/rest/v1/consultation_requests?id=eq.c1&select=") && method === "GET"
          ? json(CURRENT("new"))
          : undefined,
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1",
      jsonReq("PATCH", { type: "consultation" }),
      BINDINGS,
    );
    expect(res.status).toBe(400);
  });
});

describe("PII masking (02 §C)", () => {
  it("viewer list reads are masked (phone/email/birth) with pii_masked flag", async () => {
    // viewer holds inbox.read but NOT inbox.read_pii — content_editor cannot
    // reach the inbox at all (403, pinned in the role matrix below)
    installBackend({
      role: "viewer",
      userId: "user-view",
      handle: captureConsultList([CONSULT()]),
    });
    const res = await app.request(
      "/api/v1/admin/requests?type=consultation",
      authed(fakeJwt("user-view")),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { requests: Array<Row & { pii_masked?: boolean }> };
    };
    const row = body.data.requests[0] ?? {};
    expect(row.pii_masked).toBe(true);
    expect(row.phone).toBe("•••• 4255");
    expect(row.email).toBe("s••••@gmail.com");
    expect(row.birth_details).toBeNull();
  });

  it("booking_manager detail reads get full PII and the read is audited read_pii", async () => {
    const audits = installBackend({
      role: "booking_manager",
      userId: "user-bm",
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select="))
          return json([CONSULT()]);
        if (url.includes("/rest/v1/request_notes") && method === "GET") return json([]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1?type=consultation",
      authed(fakeJwt("user-bm")),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { request: Row } };
    expect(body.data.request.phone).toBe("9164754255");
    expect(body.data.request.birth_details).toEqual({
      date: "1990-01-01",
      time: "06:00",
      place: "Jaipur",
    });
    expect(audits.actions).toEqual(["consultation_requests.read_pii"]);
  });

  it("masked-role detail reads leak nothing and write no read_pii audit", async () => {
    const audits = installBackend({
      role: "viewer",
      userId: "user-view",
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?id=eq.c1&select="))
          return json([CONSULT()]);
        if (url.includes("/rest/v1/request_notes") && method === "GET") return json([]);
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/c1?type=consultation",
      authed(fakeJwt("user-view")),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { request: Row } };
    expect(body.data.request.phone).toBe("•••• 4255");
    expect(body.data.request.birth_details).toBeNull();
    expect(body.data.request.pii_masked).toBe(true);
    expect(audits.actions).toEqual([]);
  });

  it("search is name-only for masked roles — the upstream query never probes phone/email", async () => {
    installBackend({
      role: "viewer",
      userId: "user-view",
      handle: captureConsultList([CONSULT()]),
    });
    await app.request(
      "/api/v1/admin/requests?type=consultation&q=9164754255",
      authed(fakeJwt("user-view")),
      BINDINGS,
    );
    expect(lastUrl).toContain("name=ilike.");
    // the select list legitimately names the phone/email columns — the point
    // is that no ilike probe or or= filter ever targets them for a masked role
    expect(lastUrl).not.toContain("phone.ilike");
    expect(lastUrl).not.toContain("email.ilike");
    expect(lastUrl).not.toContain("or=");
  });

  it("read_pii roles search name+phone+email", async () => {
    installBackend({ role: "admin", handle: captureConsultList([CONSULT()]) });
    await app.request("/api/v1/admin/requests?type=consultation&q=9164", authed(), BINDINGS);
    expect(lastUrl).toContain("or=");
    expect(lastUrl).toContain("phone.ilike");
    expect(lastUrl).toContain("email.ilike");
  });
});

describe("list filters (story review #5/#6 semantics)", () => {
  it("type=puja lists against the REAL columns (regression: live 500)", async () => {
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/puja_requests?") && method === "GET") {
          return json([PUJA()], 200, { "content-range": "0-0/1" });
        }
        return undefined;
      },
    });
    const res = await app.request("/api/v1/admin/requests?type=puja", authed(), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { type: string; requests: Array<Row> } };
    expect(body.data.type).toBe("puja");
    expect(body.data.requests[0]?.gotra).toBe("Kashyap");
    expect(body.data.requests[0]?.location).toBe("Jaipur");
    expect(body.data.requests[0]?.language).toBe("Hindi");
  });

  it("test/archive defaults and overrides produce the pinned upstream filters", async () => {
    installBackend({ role: "admin", handle: captureConsultList([CONSULT()]) });
    const call = (qs: string) =>
      app.request(`/api/v1/admin/requests?type=consultation${qs}`, authed(), BINDINGS);

    await call("");
    expect(lastUrl).toContain("is_test=eq.false");
    expect(lastUrl).toContain("archived_at=is.null");

    await call("&include_test=true");
    expect(lastUrl).not.toContain("is_test=");
    expect(lastUrl).toContain("archived_at=is.null");

    await call("&is_test=true");
    expect(lastUrl).toContain("is_test=eq.true");

    await call("&archived=true");
    expect(lastUrl).toContain("archived_at=not.is.null");

    await call("&archived=any");
    expect(lastUrl).not.toContain("archived_at=");

    await call("&older_than=24h");
    // S29: awaiting-first-action now means status=new (D2 vocabulary);
    // PostgREST params travel URL-encoded (parens → %28/%29)
    expect(decodeURIComponent(lastUrl)).toContain("status=in.(new)");
    expect(lastUrl).toContain("created_at=lt.");
  });

  it("date filters hit the per-table columns (preferred_date vs date)", async () => {
    installBackend({ role: "admin", handle: captureConsultList([CONSULT()]) });
    await app.request(
      "/api/v1/admin/requests?type=consultation&date_from=2026-12-01&date_to=2026-12-31",
      authed(),
      BINDINGS,
    );
    expect(lastUrl).toContain("preferred_date=gte.2026-12-01");
    expect(lastUrl).toContain("preferred_date=lte.2026-12-31");

    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/puja_requests?") && method === "GET") {
          lastUrl = url;
          return json([], 200, { "content-range": "*/0" });
        }
        return undefined;
      },
    });
    await app.request("/api/v1/admin/requests?type=puja&date_from=2026-12-05", authed(), BINDINGS);
    expect(lastUrl).toContain("date=gte.2026-12-05");
    expect(lastUrl).not.toContain("preferred_date");
  });

  it("priority filter pins eq.<value> and rejects non-enum values", async () => {
    installBackend({ role: "admin", handle: captureConsultList([CONSULT()]) });
    await app.request(
      "/api/v1/admin/requests?type=consultation&priority=urgent",
      authed(),
      BINDINGS,
    );
    expect(lastUrl).toContain("priority=eq.urgent");
    const bad = await app.request(
      "/api/v1/admin/requests?type=consultation&priority=asap",
      authed(),
      BINDINGS,
    );
    expect(bad.status).toBe(400);
  });

  it("bogus status / retired status / malformed dates are 400", async () => {
    installBackend({ role: "admin", handle: captureConsultList([]) });
    const bad1 = await app.request(
      "/api/v1/admin/requests?type=consultation&status=nope",
      authed(),
      BINDINGS,
    );
    expect(bad1.status).toBe(400);
    // D2: the old vocabulary is gone — a retired status is just unknown now
    const bad2 = await app.request(
      "/api/v1/admin/requests?type=consultation&status=contacted",
      authed(),
      BINDINGS,
    );
    expect(bad2.status).toBe(400);
    const bad3 = await app.request(
      "/api/v1/admin/requests?type=consultation&date_from=01-12-2026",
      authed(),
      BINDINGS,
    );
    expect(bad3.status).toBe(400);
  });
});

describe("CSV export", () => {
  it("streams full-PII CSV, respects filters, and audits <table>.export", async () => {
    const audits = installBackend({
      role: "booking_manager",
      userId: "user-bm",
      handle: (url, method) => {
        if (url.includes("/rest/v1/puja_requests?") && method === "GET") {
          lastUrl = url;
          return json([PUJA()], 200, { "content-range": "0-0/1" });
        }
        return undefined;
      },
    });
    const res = await app.request(
      "/api/v1/admin/requests/export.csv?type=puja&status=new",
      authed(fakeJwt("user-bm")),
      BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const csv = await res.text();
    expect(csv).toContain("9811111111"); // full PII regardless of caller
    expect(csv).toContain("Kashyap");
    expect(lastUrl).toContain("status=eq.new");
    expect(lastUrl).toContain("is_test=eq.false");
    expect(audits.actions).toEqual(["puja_requests.export"]);
  });

  it("viewer holds inbox.read but NOT inbox.export — export is 403", async () => {
    installBackend({ role: "viewer", userId: "user-view" });
    const res = await app.request(
      "/api/v1/admin/requests/export.csv?type=consultation",
      authed(fakeJwt("user-view")),
      BINDINGS,
    );
    expect(res.status).toBe(403);
  });

  it("the admin:export bucket limits a user to 5 exports per minute", async () => {
    installBackend({
      role: "booking_manager",
      userId: "user-export",
      handle: (url, method) =>
        url.includes("/rest/v1/consultation_requests?") && method === "GET"
          ? json([], 200, { "content-range": "*/0" })
          : undefined,
    });
    let last: Response | undefined;
    for (let i = 0; i < 6; i++) {
      last = await app.request(
        "/api/v1/admin/requests/export.csv?type=consultation",
        authed(fakeJwt("user-export")),
        NO_LIMIT_BINDINGS,
      );
    }
    expect(last?.status).toBe(429);
  });
});

describe("GET /admin/stats (the dashboard stops lying)", () => {
  it("counts the right sets and sums ALL THREE request kinds (S29 shape)", async () => {
    const urls: string[] = [];
    installBackend({
      role: "viewer",
      userId: "user-view",
      handle: (url, method) => {
        if (method !== "GET") return undefined;
        const respond = (total: number): Response =>
          json([], 200, { "content-range": `*/${total}` });
        if (url.includes("/rest/v1/blog_posts?")) {
          urls.push(url);
          if (url.includes("status=eq.published")) return respond(7);
          if (url.includes("status=eq.draft")) return respond(2);
          return respond(1); // trashed
        }
        if (url.includes("/rest/v1/learn_articles?")) {
          if (url.includes("status=eq.published")) return respond(14);
          if (url.includes("status=eq.draft")) return respond(1);
          return respond(0); // trashed
        }
        if (url.includes("/rest/v1/astrologers?")) {
          // closeout C1: the unconsented query also contains is_active=eq.true —
          // branch on the consent param FIRST
          if (url.includes("listing_consent_confirmed_at=is.null")) {
            urls.push(url);
            return respond(2); // distinct from active=3 (review #3: self-diagnostic)
          }
          return url.includes("is_active=eq.true") ? respond(3) : respond(1);
        }
        if (url.includes("/rest/v1/pujas?")) return respond(5);
        // per-table branch order matters: older_24h carries BOTH status=eq.new
        // and created_at=lt.; scheduled-today carries or=(…) with NO status
        const inboxBranch = (table: string, counts: Row): Response | undefined => {
          if (!url.includes(`/rest/v1/${table}?`)) return undefined;
          urls.push(url);
          if (String(url).includes("created_at=lt.")) return respond(Number(counts.older));
          if (String(url).includes("or=%28") || String(url).includes("or=("))
            return respond(Number(counts.today));
          if (url.includes("status=eq.new")) return respond(Number(counts.new_));
          if (url.includes("status=in.(in_progress,waiting_on_client)"))
            return respond(Number(counts.progress));
          if (url.includes("status=eq.closed")) return respond(Number(counts.closed));
          return respond(0);
        };
        const c = inboxBranch("consultation_requests", {
          older: 1,
          today: 1,
          new_: 2,
          progress: 1,
          closed: 2,
        });
        if (c) return c;
        const p = inboxBranch("puja_requests", {
          older: 0,
          today: 1,
          new_: 1,
          progress: 0,
          closed: 0,
        });
        if (p) return p;
        const m = inboxBranch("contact_messages", {
          older: 0,
          today: 0,
          new_: 1,
          progress: 1,
          closed: 1,
        });
        if (m) return m;
        if (url.includes("/rest/v1/newsletter_subscribers?")) {
          return url.includes("confirmed_at") ? respond(9) : respond(1);
        }
        if (url.includes("/rest/v1/media?")) return respond(4);
        return undefined;
      },
    });
    const res = await app.request("/api/v1/admin/stats", authed(fakeJwt("user-view")), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Record<string, Record<string, number>> };
    expect(body.data.posts).toEqual({ published: 7, draft: 2, trashed: 1 });
    expect(body.data.learn).toEqual({ published: 14, draft: 1, trashed: 0 });
    expect(body.data.astrologers).toEqual({ active: 3, inactive: 1, unconsented: 2 });
    expect(body.data.pujas).toEqual({ active: 5 });
    // S29 shape: new / in_progress / older_24h / scheduled_today / closed_7d,
    // summed over consultation + puja + message
    expect(body.data.inbox).toEqual({
      new: 4,
      in_progress: 2,
      older_24h: 1,
      scheduled_today: 2,
      closed_7d: 3,
    });
    expect(body.data.subscribers).toEqual({ confirmed: 9, unsubscribed: 1, active: 1 });
    expect(body.data.media).toEqual({ count: 4 });
    // messages are now part of every status bucket (except scheduled_today)
    expect(urls.some((u) => u.includes("/rest/v1/contact_messages?"))).toBe(true);
    // scheduled_today queries the scheduled_for window and the RETIRED
    // status=eq.scheduled is never queried again
    const consultToday = urls.find(
      (u) => u.includes("/rest/v1/consultation_requests?") && u.includes("or="),
    );
    expect(consultToday).toContain("or=");
    expect(decodeURIComponent(consultToday ?? "")).toContain("scheduled_for");
    expect(urls.every((u) => !u.includes("status=eq.scheduled"))).toBe(true);
    expect(urls.every((u) => !u.includes("status=eq.contacted"))).toBe(true);
    // in_progress = in_progress + waiting_on_client
    const progress = urls.find((u) => u.includes("status=in."));
    expect(decodeURIComponent(progress ?? "")).toContain(
      "status=in.(in_progress,waiting_on_client)",
    );
    // closed_7d uses the closed_at stamp
    const closed = urls.find((u) => u.includes("status=eq.closed"));
    expect(closed).toContain("closed_at=gte.");
  });

  it("a failed upstream count is a 500, never a silent zero", async () => {
    installBackend({
      handle: (url, method) =>
        url.includes("/rest/v1/blog_posts?") && method === "GET"
          ? new Response("boom", { status: 500 })
          : undefined,
    });
    const res = await app.request("/api/v1/admin/stats", authed(), BINDINGS);
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("Could not compute stats");
  });
});

describe("message workflow", () => {
  it("new → in_progress succeeds; in_progress → new is 409 (reopen-capable roles still need the edge)", async () => {
    installBackend({
      handle: (url, method) => {
        if (url.includes("/rest/v1/contact_messages?id=eq.m1&select=") && method === "GET")
          return json(CURRENT_M("new"));
        if (url.includes("/rest/v1/contact_messages?id=eq.m1") && method === "PATCH")
          return json([MESSAGE({ status: "in_progress" })]);
        return undefined;
      },
    });
    const ok = await app.request(
      "/api/v1/admin/messages/m1",
      jsonReq("PATCH", { status: "in_progress" }),
      BINDINGS,
    );
    expect(ok.status).toBe(200);
    const okBody = (await ok.json()) as { data: { message: Row } };
    expect(okBody.data.message.status).toBe("in_progress");

    installBackend({
      handle: (url, method) =>
        url.includes("/rest/v1/contact_messages?id=eq.m1&select=") && method === "GET"
          ? json(CURRENT_M("in_progress"))
          : undefined,
    });
    const back = await app.request(
      "/api/v1/admin/messages/m1",
      jsonReq("PATCH", { status: "new" }),
      BINDINGS,
    );
    expect(back.status).toBe(409);
    const backBody = (await back.json()) as { error: { code: string } };
    expect(backBody.error.code).toBe("invalid_transition");
  });

  it("a closed message cannot go back to in_progress (409)", async () => {
    installBackend({
      handle: (url, method) =>
        url.includes("/rest/v1/contact_messages?id=eq.m1&select=") && method === "GET"
          ? json(CURRENT_M("closed", { closed_at: "2026-11-26T09:00:00Z" }))
          : undefined,
    });
    const res = await app.request(
      "/api/v1/admin/messages/m1",
      jsonReq("PATCH", { status: "in_progress" }),
      BINDINGS,
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("invalid_transition");
  });

  it("message list masks email for masked roles", async () => {
    installBackend({
      role: "viewer",
      userId: "user-view",
      handle: (url, method) =>
        url.includes("/rest/v1/contact_messages?") && method === "GET"
          ? json([MESSAGE()], 200, { "content-range": "0-0/1" })
          : undefined,
    });
    const res = await app.request("/api/v1/admin/messages", authed(fakeJwt("user-view")), BINDINGS);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { messages: Array<Row> } };
    expect((body.data.messages[0] ?? {}).email).toBe("m••••@gmail.com");
    expect((body.data.messages[0] ?? {}).pii_masked).toBe(true);
  });
});

describe("role matrix on the new endpoints (AC 7)", () => {
  it("viewer reads masked lists + stats, cannot write or export", async () => {
    const t = fakeJwt("user-view");
    installBackend({
      role: "viewer",
      userId: "user-view",
      handle: (url, method) => {
        if (url.includes("/rest/v1/consultation_requests?") && !url.includes("select=id&"))
          return json([CONSULT()], 200, { "content-range": "0-0/1" });
        // stats: every count query (select=id&…) answers with a fixed total
        if (method === "GET" && url.includes("/rest/v1/"))
          return json([], 200, { "content-range": "*/7" });
        return undefined;
      },
    });
    expect(
      (await app.request("/api/v1/admin/requests?type=consultation", authed(t), BINDINGS)).status,
    ).toBe(200);
    expect((await app.request("/api/v1/admin/stats", authed(t), BINDINGS)).status).toBe(200);
    installBackend({ role: "viewer", userId: "user-view" });
    expect(
      (
        await app.request(
          "/api/v1/admin/requests/c1",
          jsonReq("PATCH", { type: "consultation", status: "in_progress" }, t),
          BINDINGS,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          "/api/v1/admin/requests/c1/verify",
          jsonReq("POST", { type: "consultation" }, t),
          BINDINGS,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          "/api/v1/admin/requests/c1/notes",
          jsonReq("POST", { type: "consultation", body: "x" }, t),
          BINDINGS,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          "/api/v1/admin/requests/export.csv?type=consultation",
          authed(t),
          BINDINGS,
        )
      ).status,
    ).toBe(403);
  });

  it("content_editor has NO inbox access at all (403 on list)", async () => {
    installBackend({ role: "content_editor", userId: "user-editor" });
    const res = await app.request(
      "/api/v1/admin/requests?type=consultation",
      authed(fakeJwt("user-editor")),
      BINDINGS,
    );
    expect(res.status).toBe(403);
  });

  it("an unknown/legacy role is 403 everywhere (fail-safe)", async () => {
    installBackend({ role: "editor", userId: "user-legacy" });
    const t = fakeJwt("user-legacy");
    expect(
      (await app.request("/api/v1/admin/requests?type=consultation", authed(t), BINDINGS)).status,
    ).toBe(403);
    expect((await app.request("/api/v1/admin/stats", authed(t), BINDINGS)).status).toBe(403);
    expect((await app.request("/api/v1/admin/messages", authed(t), BINDINGS)).status).toBe(403);
  });
});
