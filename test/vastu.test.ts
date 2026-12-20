import { describe, expect, test } from "bun:test";
import app from "../src/app";
import {
  classifyDirection,
  evaluateCheck,
  evaluateRoomGuidance,
  parseCheck,
  parseDirection,
  parseRelease,
} from "../src/engine/vastu";

const measurement = (bearing: number, uncertainty = 0, model = "compass8") => ({
  model,
  reference: "true",
  bearing,
  uncertainty,
});
function direction(value: unknown) {
  const input = parseDirection(value);
  if (!input) throw new Error("invalid fixture");
  return classifyDirection(input);
}

function snapshot() {
  const copy = {
    aligned: "Traditional preference",
    different: "Different direction",
    practical: "Safe choices",
  };
  return {
    schema_version: 1,
    version: "test",
    property_types: ["residential", "industrial", "office"],
    space_types: ["kitchen", "worship", "toilet", "boiler"],
    rules: [
      {
        rule_key: "R03",
        revision: 1,
        property_type: "residential",
        space_type: "kitchen",
        evidence_status: "VERIFIED",
        purpose: "evaluation",
        school: "Classical",
        predicate: { kind: "preferred_zones", model: "compass8", zones: ["SE"] },
        copy: { en: copy, hi: copy },
        sources: ["brihat-samhita", "agni-purana"].map((work_key) => ({
          work_key,
          title: work_key,
          edition: "fixture",
          locator: "fixture",
          url: "https://example.com/source",
          is_primary: true,
          verified: true,
        })),
      },
    ],
  };
}

describe("Vastu neutral geometry", () => {
  test("centred and half-open sectors", () => {
    expect(direction(measurement(0)).candidates).toEqual(["N"]);
    expect(direction(measurement(359)).candidates).toEqual(["N"]);
    expect(direction(measurement(22.5)).candidates).toEqual(["NE"]);
    expect(direction(measurement(11.25, 0, "compass16")).candidates).toEqual(["NNE"]);
  });
  test("wraps magnetic declination and preserves ambiguity", () => {
    expect(
      direction({ ...measurement(359), reference: "magnetic", declination: 2 }).true_bearing,
    ).toBe(1);
    expect(
      direction({ ...measurement(1), reference: "magnetic", declination: -3 }).true_bearing,
    ).toBe(358);
    expect(direction(measurement(22.5, 1)).candidates).toEqual(["N", "NE"]);
    expect(direction(measurement(359, 30)).candidates).toEqual(["N", "NE", "NW"]);
    expect(direction(measurement(90, 180)).candidates).toHaveLength(8);
  });
  test("unknown and invalid references", () => {
    expect(direction({ ...measurement(90), reference: "magnetic" }).confidence).toBe("unknown");
    expect(direction({ ...measurement(90), uncertainty: undefined }).confidence).toBe("unknown");
    expect(parseDirection(measurement(360))).toBeNull();
    expect(parseDirection(measurement(-1))).toBeNull();
    expect(parseDirection(measurement(Number.NaN))).toBeNull();
    expect(parseDirection({ ...measurement(5), declination: 2 })).toBeNull();
  });
});

describe("Scoped rule release", () => {
  test("customary recommendations compare resolved sectors, preserve missing measurements, and retain classical provenance", () => {
    const release = parseRelease(snapshot())!;
    const input = parseCheck(
      {
        property_type: "residential",
        scope: "unit",
        lang: "en",
        floors: [
          {
            key: "floor-one",
            spaces: [
              { key: "match", type: "kitchen", direction: measurement(135) },
              { key: "difference", type: "kitchen", direction: measurement(0) },
              { key: "unknown", type: "kitchen", direction: null },
              { key: "ambiguous", type: "kitchen", direction: measurement(22.5, 5) },
              { key: "invalid", type: "toilet", direction: measurement(270) },
            ],
          },
        ],
      },
      release,
    )!;
    const result = evaluateRoomGuidance(input, release, [
      {
        space_type: "kitchen",
        text: "Kitchen guidance",
        recommendation: {
          zones: ["SE", "NW"],
          basis: "Customary",
          remedy: "Organize movable items",
        },
      },
      {
        space_type: "toilet",
        text: "Washroom guidance",
        recommendation: { zones: ["invalid"], basis: "Customary", remedy: "Invalid data" },
      },
    ]);
    expect(result.summary).toEqual({ aligns: 1, different: 1, uncertain: 2, unavailable: 1 });
    expect(result.findings.map((f) => f.visual_zone)).toEqual(["SE", "N", null, null, "W"]);
    expect(result.findings[2]?.recommendation?.remedy).toBe("Organize movable items");
    expect(result.findings[0]?.observations[0]?.evidence_status).toBe("VERIFIED");
    expect(result.findings[4]?.recommendation).toBeNull();
  });
  test("rejects weak and malformed evidence", () => {
    const data = snapshot();
    expect(parseRelease(data)).not.toBeNull();
    const rule = data.rules[0]!;
    rule.evidence_status = "UNVERIFIED";
    expect(parseRelease(data)).toBeNull();
    rule.evidence_status = "VERIFIED";
    rule.sources[1]!.work_key = rule.sources[0]!.work_key;
    expect(parseRelease(data)).toBeNull();
  });
  test("aligned, differing, unknown and irrelevant spaces", () => {
    const release = parseRelease(snapshot())!;
    const base = {
      property_type: "residential",
      scope: "unit",
      lang: "en",
      floors: [
        {
          key: "floor-one",
          spaces: [
            { key: "kitchen", type: "kitchen", direction: measurement(135) },
            { key: "kitchen-two", type: "kitchen", direction: measurement(0) },
            { key: "toilet", type: "toilet", direction: measurement(315) },
            { key: "worship", type: "worship", direction: null },
          ],
        },
      ],
    };
    const output = evaluateCheck(parseCheck(base, release)!, release);
    expect(output.assessed_count).toBe(2);
    expect(output.findings[0]?.observations[0]?.result).toBe("aligns_with_traditional_preference");
    expect(output.findings[1]?.observations[0]?.result).toBe(
      "different_from_traditional_preference",
    );
    expect(output.findings[2]?.status).toBe("not_assessed");
    expect(output.findings[3]?.status).toBe("uncertain");
    for (const property_type of ["office", "industrial"]) {
      const result = evaluateCheck(parseCheck({ ...base, property_type }, release)!, release);
      expect(result.assessed_count).toBe(0);
    }
    expect(parseCheck({ ...base, floors: [base.floors[0], base.floors[0]] }, release)).toBeNull();
  });
});

describe("Vastu API", () => {
  test("direction returns no-store and invalid input is 400", async () => {
    const request = (input: unknown) =>
      app.request(
        "/api/v1/vastu/direction",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
        { RATE_LIMIT_DISABLED: true },
      );
    const res = await request(measurement(135));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(((await res.json()) as any).data.candidates).toEqual(["SE"]);
    expect((await request(measurement(360))).status).toBe(400);
  });
  test("no credentials means no active rule result", async () => {
    const res = await app.request(
      "/api/v1/vastu/evaluate",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      },
      { RATE_LIMIT_DISABLED: true },
    );
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("Private plan intake", () => {
  test("disabled service and missing consent fail before storage", async () => {
    const disabled = await app.request(
      "/api/v1/vastu/uploads",
      { method: "POST", body: "fixture" },
      { RATE_LIMIT_DISABLED: true },
    );
    expect(disabled.status).toBe(503);
    const missingConsent = await app.request(
      "/api/v1/vastu/uploads",
      { method: "POST", body: "fixture" },
      {
        VASTU_UPLOADS_ENABLED: "true",
        SUPABASE_URL: "https://example.com",
        SUPABASE_SERVICE_ROLE_KEY: "fixture",
        RATE_LIMIT_DISABLED: true,
      },
    );
    expect(missingConsent.status).toBe(400);
    const noToken = await app.request(
      "/api/v1/vastu/uploads",
      { method: "POST", headers: { "X-Vastu-Consent": "vastu-plan-v2" }, body: "fixture" },
      {
        VASTU_UPLOADS_ENABLED: "true",
        SUPABASE_URL: "https://example.com",
        SUPABASE_SERVICE_ROLE_KEY: "fixture",
        RATE_LIMIT_DISABLED: true,
      },
    );
    expect(noToken.status).toBe(401);
  });
  test("magic detection rejects unsupported, truncated and oversized input", async () => {
    const { planMime, VASTU_MAX_PLAN_BYTES } = await import("../src/lib/vastu-upload");
    expect(planMime(new Uint8Array([37, 80, 68, 70]))).toBeNull();
    expect(planMime(new Uint8Array(VASTU_MAX_PLAN_BYTES + 1))).toBeNull();
    expect(planMime(new Uint8Array([255, 216, 255, 0, 0, 0, 0, 0, 0, 0, 255, 217]))).toBe(
      "image/jpeg",
    );
    expect(
      planMime(
        new Uint8Array([
          137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
        ]),
      ),
    ).toBe("image/png");
  });
});

describe("Vastu publication boundary and role gates", () => {
  test("draft data is inaccessible anonymously and reviewer rights are separate", async () => {
    const { roleCan } = await import("../src/lib/rbac");
    expect(roleCan("content_editor", "vastu.edit")).toBe(true);
    expect(roleCan("content_editor", "vastu.review")).toBe(false);
    expect(roleCan("content_editor", "vastu.publish")).toBe(false);
    expect(roleCan("booking_manager", "vastu.edit")).toBe(false);
    const res = await app.request(
      "/api/v1/admin/vastu/rules",
      { method: "GET" },
      {
        SUPABASE_URL: "https://example.com",
        SUPABASE_SERVICE_ROLE_KEY: "fixture",
        RATE_LIMIT_DISABLED: true,
      },
    );
    expect(res.status).toBe(401);
  });
});

test("one-time plan invitation validates content, quarantines a valid upload and rejects replay", async () => {
  const original = globalThis.fetch;
  let state = "invited",
    storageWrites = 0,
    assignedActive = true,
    channel = "staff_invite",
    scannerReady = true;
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input),
      method = init?.method ?? "GET";
    if (url.includes("/audit_log"))
      return Response.json(scannerReady ? [{ id: "synthetic-heartbeat" }] : []);
    if (url.includes("/consultation_requests"))
      return Response.json([
        { assignee_id: "synthetic-staff", vastu_details: { property_type: "residential" } },
      ]);
    if (url.includes("/admin_users"))
      return Response.json(
        assignedActive ? [{ user_id: "synthetic-staff", role: "booking_manager" }] : [],
      );
    if (url.includes("/vastu_plan_uploads") && method === "GET")
      return Response.json(
        state === "invited"
          ? [
              {
                id: "00000000-0000-4000-8000-000000000001",
                object_key: "fixture/object",
                request_id: "00000000-0000-4000-8000-000000000002",
                intake_channel: channel,
              },
            ]
          : [],
      );
    if (url.includes("/vastu_plan_uploads") && method === "PATCH") {
      state = JSON.parse(String(init?.body)).state;
      return Response.json([{ id: "00000000-0000-4000-8000-000000000001" }]);
    }
    if (url.includes("/storage/v1/object/vastu-plans/")) {
      storageWrites++;
      return Response.json({ key: "fixture/object" });
    }
    return new Response("unexpected fixture request", { status: 500 });
  }) as typeof fetch;
  try {
    const env = {
      SUPABASE_URL: "https://mock.example",
      SUPABASE_SERVICE_ROLE_KEY: "fixture",
      VASTU_UPLOADS_ENABLED: "true",
      RATE_LIMIT_DISABLED: true,
    };
    const send = (data: Uint8Array) =>
      app.request(
        "/api/v1/vastu/uploads",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${"a".repeat(64)}`,
            "X-Vastu-Consent": "vastu-plan-v2",
            "Content-Type": "image/png",
          },
          body: data,
        },
        env,
      );
    expect((await send(new Uint8Array([1, 2, 3]))).status).toBe(415);
    expect(state).toBe("invited");
    expect(storageWrites).toBe(0);
    const png = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ]);
    assignedActive = false;
    expect((await send(png)).status).toBe(403);
    expect(state).toBe("invited");
    expect(storageWrites).toBe(0);
    assignedActive = true;
    const result = await send(png);
    expect(result.status).toBe(201);
    expect(((await result.json()) as any).data.state).toBe("quarantine");
    expect(state).toBe("quarantine");
    expect(storageWrites).toBe(1);
    expect((await send(png)).status).toBe(403);
    expect(storageWrites).toBe(1);
    state = "invited";
    channel = "public_enquiry";
    assignedActive = false;
    scannerReady = false;
    expect((await send(png)).status).toBe(503);
    expect(storageWrites).toBe(1);
    scannerReady = true;
    expect((await send(png)).status).toBe(201);
    expect(state).toBe("quarantine");
    expect(storageWrites).toBe(2);
    expect((await send(png)).status).toBe(403);
  } finally {
    globalThis.fetch = original;
  }
});

test("authenticated expert case lifecycle isolates cases, requires independent approval and pins issued reports", async () => {
  const original = globalThis.fetch;
  const makeId = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const approver = makeId(1),
    expert = makeId(2),
    outsider = makeId(3),
    editor = makeId(4);
  const requestId = makeId(10),
    propertyId = makeId(11),
    reviewId = makeId(12),
    releaseId = makeId(13),
    templateId = makeId(14),
    reportId = makeId(15);
  const users = new Map([
    [approver, "admin"],
    [expert, "admin"],
    [outsider, "booking_manager"],
    [editor, "content_editor"],
  ]);
  const request = {
    id: requestId,
    assignee_id: null as string | null,
    updated_at: "2026-12-19T00:00:00Z",
    vastu_details: { property_type: "industrial" },
  };
  let eligibility = false;
  let property: Record<string, unknown> | null = null;
  let review: Record<string, unknown> | null = null;
  let report: Record<string, unknown> | null = null;
  let active = false;
  const actions: string[] = [];
  const release = {
    ...snapshot(),
    report_template: {
      key: "standard",
      version: 1,
      sections: [{ key: "findings", en: "Findings", hi: "अवलोकन" }],
    },
  };
  const response = (rows: unknown[]) => Response.json(rows);
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const data = init?.body ? JSON.parse(String(init.body)) : {};
    const query = (key: string) => url.searchParams.get(key)?.replace(/^eq\./, "");
    if (url.pathname === "/auth/v1/user") {
      const actor = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
      return users.has(actor) ? Response.json({ id: actor }) : new Response(null, { status: 401 });
    }
    const table = url.pathname.split("/").at(-1);
    switch (table) {
      case "admin_users": {
        const actor = query("user_id") ?? "";
        return response(
          users.has(actor)
            ? [
                {
                  user_id: actor,
                  email: "qa@example.invalid",
                  role: users.get(actor),
                  is_active: true,
                  must_change_password: false,
                },
              ]
            : [],
        );
      }
      case "vastu_expert_assignments":
        if (method === "POST") {
          eligibility = data.eligible;
          return response([data]);
        }
        return response(
          eligibility && query("expert_id") === expert && query("property_type") === "industrial"
            ? [{ expert_id: expert }]
            : [],
        );
      case "consultation_requests":
        if (query("id") !== requestId) return response([]);
        if (method === "PATCH") {
          if (query("updated_at") !== request.updated_at) return response([]);
          request.assignee_id = data.assignee_id;
          request.updated_at = "2026-12-19T00:01:00Z";
        }
        return response([request]);
      case "vastu_properties":
        if (method === "POST") property = { id: propertyId, ...data, version: 1 };
        return response(property ? [property] : []);
      case "vastu_expert_reviews":
        if (method === "POST") review = { id: reviewId, state: "draft", revision: 1, ...data };
        if (
          !review ||
          (query("state") && review.state !== query("state")) ||
          (query("revision") && String(review.revision) !== query("revision"))
        )
          return response([]);
        if (method === "PATCH") review = { ...review, ...data };
        return response([review]);
      case "vastu_active_release":
        return response(
          active
            ? [{ release_id: releaseId, vastu_releases: { snapshot: release } }]
            : [{ release_id: null, vastu_releases: null }],
        );
      case "vastu_report_templates":
        return response([{ id: templateId }]);
      case "vastu_reports":
        if (method === "POST")
          report = { id: reportId, issued_at: "2026-12-19T00:02:00Z", ...data };
        return response(report ? [report] : []);
      case "admin_audit_log":
      case "audit_log":
        actions.push(data.action);
        return response([data]);
      default:
        throw new Error("Unexpected QA table: " + table);
    }
  }) as typeof fetch;
  try {
    const env = {
      SUPABASE_URL: "https://mock.example",
      SUPABASE_SERVICE_ROLE_KEY: "fixture",
      RATE_LIMIT_DISABLED: true,
    };
    const call = (actor: string, path: string, data?: unknown) =>
      app.request(
        "/api/v1/admin/vastu/" + path,
        {
          method: data === undefined ? "GET" : "POST",
          headers: { Authorization: "Bearer " + actor, "Content-Type": "application/json" },
          body: data === undefined ? undefined : JSON.stringify(data),
        },
        env,
      );
    const casePath = "requests/" + requestId;
    const details = {
      extent: "building",
      observations: "Synthetic industrial observation.",
      referrals: "Qualified engineering review.",
    };
    const credentials = {
      expert_id: expert,
      property_type: "industrial",
      credential_ref: "synthetic QA only",
      eligible: true,
    };
    expect((await call(editor, "experts", credentials)).status).toBe(403);
    expect((await call(approver, "experts", { ...credentials, expert_id: approver })).status).toBe(
      400,
    );
    expect((await call(approver, casePath + "/assign", { expert_id: expert })).status).toBe(400);
    expect((await call(approver, "experts", credentials)).status).toBe(200);
    expect((await call(approver, casePath + "/assign", { expert_id: expert })).status).toBe(200);
    expect((await call(outsider, casePath + "/reviews")).status).toBe(404);
    expect((await call(outsider, casePath + "/reviews", details)).status).toBe(403);
    expect((await call(expert, casePath + "/reviews", details)).status).toBe(201);
    expect(
      (
        await call(expert, "reviews/" + reviewId + "/approve", {
          revision: 1,
          attestation: "Synthetic approval",
        })
      ).status,
    ).toBe(403);
    const selfApproval = await call(expert, "reviews/" + reviewId + "/approve", {
      revision: 1,
      attestation: "Synthetic self-approval",
    });
    expect(selfApproval.status).toBe(403);
    expect(await selfApproval.text()).toContain("An independent approver is required.");
    expect((await call(approver, "reviews/" + reviewId + "/report", { lang: "en" })).status).toBe(
      404,
    );
    expect(
      (
        await call(approver, "reviews/" + reviewId + "/approve", {
          revision: 1,
          attestation: "Synthetic independent approval",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(approver, "reviews/" + reviewId + "/approve", {
          revision: 1,
          attestation: "Stale revision",
        })
      ).status,
    ).toBe(409);
    expect((await call(approver, "reviews/" + reviewId + "/report", { lang: "en" })).status).toBe(
      503,
    );
    active = true;
    expect((await call(approver, "reviews/" + reviewId + "/report", { lang: "en" })).status).toBe(
      201,
    );
    expect((await call(approver, "reviews/" + reviewId + "/report", { lang: "en" })).status).toBe(
      200,
    );
    const read = await call(expert, "reports/" + reportId);
    expect(read.status).toBe(200);
    expect(((await read.json()) as any).data.release_id).toBe(releaseId);
    expect((await call(outsider, "reports/" + reportId)).status).toBe(404);
    expect(actions).toContain("vastu.review.approve");
    expect(actions).toContain("vastu.report.issue");
  } finally {
    globalThis.fetch = original;
  }
});

test("admin publication rejects unverified evidence and stale activation, and can reactivate a pinned release", async () => {
  const original = globalThis.fetch;
  const makeId = (n: number) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const editor = makeId(1),
    reviewer = makeId(2),
    ruleId = makeId(3),
    sourceA = makeId(4),
    sourceB = makeId(5),
    releaseId = makeId(6);
  const sample = snapshot();
  let revision = {
    ...sample.rules[0],
    id: ruleId,
    author_id: editor,
    workflow_status: "in_review",
    lock_version: 1,
    source_ids: [sourceA, sourceB],
  };
  let verified = false,
    generation = 0;
  let stored: Record<string, unknown> | null = null;
  let activeId: string | null = null;
  const response = (rows: unknown[]) => Response.json(rows);
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input)),
      method = init?.method ?? "GET";
    const data = init?.body ? JSON.parse(String(init.body)) : {};
    const query = (key: string) => url.searchParams.get(key)?.replace(/^eq\./, "");
    if (url.pathname === "/auth/v1/user") {
      const actor = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
      return [editor, reviewer].includes(actor)
        ? Response.json({ id: actor })
        : new Response(null, { status: 401 });
    }
    switch (url.pathname.split("/").at(-1)) {
      case "admin_users": {
        const actor = query("user_id");
        return response([
          {
            user_id: actor,
            email: "fixture@example.invalid",
            role: actor === editor ? "content_editor" : "admin",
            is_active: true,
            must_change_password: false,
          },
        ]);
      }
      case "vastu_rule_revisions":
        if (
          (query("workflow_status") && revision.workflow_status !== query("workflow_status")) ||
          (query("lock_version") && String(revision.lock_version) !== query("lock_version"))
        )
          return response([]);
        if (method === "PATCH") revision = { ...revision, ...data };
        return response([revision]);
      case "vastu_property_types":
        return response(sample.property_types.map((slug) => ({ slug })));
      case "vastu_space_types":
        return response(
          sample.space_types.map((slug) => ({ slug, safety_sensitive: slug === "boiler" })),
        );
      case "vastu_sources":
        return response(
          sample.rules[0]!.sources.map((source, i) => ({
            ...source,
            id: i === 0 ? sourceA : sourceB,
            verified_at: verified ? "2026-12-19T00:00:00Z" : null,
            verified_by: verified ? reviewer : null,
          })),
        );
      case "vastu_report_templates":
        return response([
          {
            template_key: "room-report",
            version: 1,
            sections: [{ key: "findings", en: "Findings", hi: "अवलोकन" }],
          },
        ]);
      case "vastu_releases":
        if (method === "POST") stored = { id: releaseId, ...data };
        return response(stored ? [stored] : []);
      case "vastu_active_release":
        if (method === "PATCH") {
          if (Number(query("generation")) !== generation) return response([]);
          generation = data.generation;
          activeId = data.release_id;
        }
        return response([{ generation, release_id: activeId, vastu_releases: stored }]);
      case "audit_log":
        return response([data]);
      default:
        throw new Error("Unexpected QA table " + url.pathname);
    }
  }) as typeof fetch;
  try {
    const env = {
      SUPABASE_URL: "https://mock-release.example",
      SUPABASE_SERVICE_ROLE_KEY: "fixture",
      RATE_LIMIT_DISABLED: true,
    };
    const action = (actor: string, path: string, data: unknown) =>
      app.request(
        "/api/v1/admin/vastu/" + path,
        {
          method: "POST",
          headers: { Authorization: "Bearer " + actor, "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
        env,
      );
    const reviewPath = "rules/" + ruleId + "/review";
    const approve = { lock_version: 1, decision: "approved", review_note: "Synthetic attestation" };
    expect((await action(editor, reviewPath, approve)).status).toBe(403);
    expect((await action(reviewer, reviewPath, approve)).status).toBe(400);
    expect(revision.workflow_status).toBe("in_review");
    verified = true;
    expect((await action(reviewer, reviewPath, approve)).status).toBe(200);
    expect((await action(reviewer, reviewPath, approve)).status).toBe(409);
    const publication = { version: "qa-release", generation: 0, revision_ids: [ruleId] };
    expect((await action(editor, "releases", publication)).status).toBe(403);
    expect((await action(reviewer, "releases", publication)).status).toBe(200);
    expect(generation).toBe(1);
    expect(activeId as string | null).toBe(releaseId);
    expect((await action(reviewer, "releases", publication)).status).toBe(409);
    expect(generation).toBe(1);
    expect(
      (await action(reviewer, "releases/" + releaseId + "/activate", { generation: 0 })).status,
    ).toBe(409);
    expect(
      (await action(reviewer, "releases/" + releaseId + "/activate", { generation: 1 })).status,
    ).toBe(200);
    expect(generation).toBe(2);
  } finally {
    globalThis.fetch = original;
  }
});

test("private plan download checks quarantine, expiry, assigned staff, and failed deletion retry", async () => {
  const original = globalThis.fetch;
  const uploadId = "20000000-0000-4000-8000-000000000001",
    requestId = "20000000-0000-4000-8000-000000000002";
  const assigned = "20000000-0000-4000-8000-000000000003",
    outsider = "20000000-0000-4000-8000-000000000004";
  const upload = {
    id: uploadId,
    request_id: requestId,
    object_key: requestId + "/" + uploadId,
    state: "quarantine",
    scanner_result: null as string | null,
    retention_until: new Date(Date.now() + 600_000).toISOString(),
  };
  let signCalls = 0,
    deleteCalls = 0,
    failDelete = true;
  const response = (rows: unknown[]) => Response.json(rows);
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input)),
      method = init?.method ?? "GET",
      data = init?.body ? JSON.parse(String(init.body)) : {};
    const query = (key: string) => url.searchParams.get(key)?.replace(/^eq\./, "");
    if (url.pathname === "/auth/v1/user") {
      const actor = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
      return [assigned, outsider].includes(actor)
        ? Response.json({ id: actor })
        : new Response(null, { status: 401 });
    }
    if (url.pathname.includes("/storage/v1/object/sign/")) {
      signCalls++;
      expect(data.expiresIn).toBe(60);
      return Response.json({ signedURL: "/object/sign/vastu-plans/synthetic?token=fixture" });
    }
    if (url.pathname === "/storage/v1/object/vastu-plans" && method === "DELETE") {
      deleteCalls++;
      expect(data.prefixes).toEqual([upload.object_key]);
      return failDelete ? new Response(null, { status: 503 }) : Response.json([]);
    }
    switch (url.pathname.split("/").at(-1)) {
      case "admin_users":
        return response([
          {
            user_id: query("user_id"),
            email: "qa@example.invalid",
            role: "booking_manager",
            is_active: true,
            must_change_password: false,
          },
        ]);
      case "consultation_requests":
        return response([
          { id: requestId, assignee_id: assigned, vastu_details: { property_type: "residential" } },
        ]);
      case "vastu_plan_uploads": {
        if (query("state") && upload.state !== query("state")) return response([]);
        if (query("scanner_result") && upload.scanner_result !== query("scanner_result"))
          return response([]);
        const retention = url.searchParams.get("retention_until");
        if (retention && Date.parse(upload.retention_until) <= Date.parse(retention.slice(3)))
          return response([]);
        if (method === "PATCH") Object.assign(upload, data);
        return response([upload]);
      }
      case "audit_log":
        return response([data]);
      default:
        throw new Error("Unexpected QA request");
    }
  }) as typeof fetch;
  try {
    const env = {
      SUPABASE_URL: "https://mock-download.example",
      SUPABASE_SERVICE_ROLE_KEY: "fixture",
      RATE_LIMIT_DISABLED: true,
    };
    const call = (actor: string, method = "GET") =>
      app.request(
        "/api/v1/admin/vastu/uploads/" + uploadId + (method === "GET" ? "/download" : ""),
        { method, headers: { Authorization: "Bearer " + actor } },
        env,
      );
    expect((await call(assigned)).status).toBe(404);
    upload.state = "clean";
    expect((await call(assigned)).status).toBe(404);
    upload.scanner_result = "clean";
    upload.retention_until = new Date(Date.now() - 1000).toISOString();
    expect((await call(assigned)).status).toBe(404);
    upload.retention_until = new Date(Date.now() + 600_000).toISOString();
    expect((await call(outsider)).status).toBe(404);
    expect(signCalls).toBe(0);
    const signed = await call(assigned);
    expect(signed.status).toBe(200);
    expect(((await signed.json()) as any).data.expires_in).toBe(60);
    expect(signCalls).toBe(1);
    expect((await call(outsider, "DELETE")).status).toBe(404);
    expect(deleteCalls).toBe(0);
    expect((await call(assigned, "DELETE")).status).toBe(503);
    expect(upload.state).toBe("rejected");
    expect((await call(assigned)).status).toBe(404);
    failDelete = false;
    expect((await call(assigned, "DELETE")).status).toBe(200);
    expect(upload.state).toBe("deleted");
    expect((await call(assigned, "DELETE")).status).toBe(200);
    expect(deleteCalls).toBe(2);
  } finally {
    globalThis.fetch = original;
  }
});

test("plan scanner freshness is mandatory and fails closed on a missing or unavailable heartbeat", async () => {
  const { vastuScannerReady } = await import("../src/lib/vastu-upload");
  const original = globalThis.fetch;
  let response: "fresh" | "stale" | "unavailable" = "fresh";
  globalThis.fetch = (async (input: unknown) => {
    const path = new URL(String(input));
    expect(path.pathname).toBe("/rest/v1/audit_log");
    const cutoff = path.searchParams.get("created_at");
    expect(cutoff?.startsWith("gt.")).toBe(true);
    expect(Math.abs(Date.now() - Date.parse(cutoff!.slice(3)) - 2 * 60 * 60 * 1000)).toBeLessThan(
      5000,
    );
    if (response === "unavailable") return new Response(null, { status: 503 });
    return Response.json(response === "fresh" ? [{ id: "fixture-heartbeat" }] : []);
  }) as typeof fetch;
  try {
    const creds = { url: "https://fixture.example", key: "fixture" };
    expect(await vastuScannerReady(creds)).toBe(true);
    response = "stale";
    expect(await vastuScannerReady(creds)).toBe(false);
    response = "unavailable";
    expect(await vastuScannerReady(creds)).toBe(false);
  } finally {
    globalThis.fetch = original;
  }
});

