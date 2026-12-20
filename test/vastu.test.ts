import { describe, expect, test } from "bun:test";
import app from "../src/app";
import {
  classifyDirection,
  evaluateCheck,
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
      { method: "POST", headers: { "X-Vastu-Consent": "vastu-plan-v1" }, body: "fixture" },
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
    storageWrites = 0;
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input),
      method = init?.method ?? "GET";
    if (url.includes("/vastu_plan_uploads") && method === "GET")
      return Response.json(
        state === "invited"
          ? [{ id: "00000000-0000-4000-8000-000000000001", object_key: "fixture/object" }]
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
            "X-Vastu-Consent": "vastu-plan-v1",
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
    const result = await send(png);
    expect(result.status).toBe(201);
    expect(((await result.json()) as any).data.state).toBe("quarantine");
    expect(state).toBe("quarantine");
    expect(storageWrites).toBe(1);
    expect((await send(png)).status).toBe(403);
    expect(storageWrites).toBe(1);
  } finally {
    globalThis.fetch = original;
  }
});
