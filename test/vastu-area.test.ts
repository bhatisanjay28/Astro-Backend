import { expect, test } from "bun:test";
import app from "../src/app";
import { parseCheck, type Release } from "../src/engine/vastu";
import {
  type AreaRow,
  allowedAreas,
  evaluateAreas,
  planCheckInput,
} from "../src/engine/vastu-area";

const release: Release = {
  schema_version: 1,
  version: "test",
  property_types: ["residential", "industrial", "office"],
  space_types: ["kitchen", "bedroom", "boiler", "reception"],
  rules: [
    {
      rule_key: "R03",
      revision: 1,
      property_type: "residential",
      space_type: "kitchen",
      evidence_status: "VERIFIED",
      purpose: "evaluation",
      school: "Internal classification",
      predicate: { kind: "preferred_zones", model: "compass8", zones: ["SE"] },
      copy: {
        en: { aligned: "Matches", different: "Different", practical: "Observe layout" },
        hi: { aligned: "मेल", different: "भिन्न", practical: "विन्यास देखें" },
      },
      sources: ["first", "second"].map((work_key) => ({
        work_key,
        title: "Internal source",
        edition: "Internal edition",
        locator: "53.118",
        url: "https://example.com/",
        is_primary: true,
        verified: true,
      })),
    },
  ],
};
const area = (
  property_type: string,
  space_type: string,
  status: AreaRow["status"],
  directions: AreaRow["directions"],
): AreaRow => ({
  property_type,
  space_type,
  status,
  directions,
  label_en: space_type,
  label_hi: space_type,
  scopes: ["unit", "building"],
  school: "fixture",
  guidance_en: "Example",
  guidance_hi: "उदाहरण",
  remedy_en: "Keep orderly",
  remedy_hi: "व्यवस्थित रखें",
  source_refs: [],
  sort_order: 1,
});
const catalog = [
  area("residential", "kitchen", "VERIFIED", ["SE"]),
  area("residential", "bedroom", "DISPUTED", []),
  area("industrial", "boiler", "UNSOURCED", []),
  area("office", "reception", "UNSOURCED", []),
];

test("property and scope catalogue rejects unrelated areas and does not score unsourced areas", () => {
  for (const property of release.property_types) {
    for (const scope of ["unit", "building"]) {
      const valid = catalog.filter((a) => a.property_type === property);
      expect(valid.length).toBeGreaterThan(0);
      const input = parseCheck(
        {
          property_type: property,
          scope,
          lang: "en",
          floors: [
            {
              key: "floor",
              spaces: valid.map((a, i) => ({
                key: `area-${i}`,
                type: a.space_type,
                direction: { model: "compass16", reference: "true", bearing: 135, uncertainty: 0 },
              })),
            },
          ],
        },
        release,
      )!;
      expect(allowedAreas(input, catalog)).toBe(true);
      const result = evaluateAreas(input, release, catalog);
      expect(result.findings.length).toBe(valid.length);
      for (const finding of result.findings) {
        if (property === "residential" && finding.space_type === "kitchen") {
          expect(finding.recommendation?.zones).toEqual(["SE"]);
          expect(finding.comparison).toBe("aligns");
        } else {
          expect(finding.recommendation).toBeNull();
          expect(finding.comparison).toBe("unavailable");
        }
        expect(finding).not.toHaveProperty("evidence_status");
        expect(finding).not.toHaveProperty("references");
        expect(finding).not.toHaveProperty("observations");
        expect(finding).not.toHaveProperty("school");
      }
      expect(JSON.stringify(result)).not.toContain("Internal source");
    }
  }
  const invalid = parseCheck(
    {
      property_type: "industrial",
      scope: "unit",
      lang: "en",
      floors: [{ key: "floor", spaces: [{ key: "area", type: "bedroom", direction: null }] }],
    },
    release,
  )!;
  expect(allowedAreas(invalid, catalog)).toBe(false);
});

test("non-square raster plan uses true north, validated rectangles and centre geometry", () => {
  const raw = {
    property_type: "residential",
    scope: "unit",
    lang: "hi",
    plan: {
      width: 1200,
      height: 800,
      north: 90,
      uncertainty: 0,
      model: "compass16",
      property: { x: 0, y: 0, width: 1, height: 1 },
      areas: [
        { key: "area", type: "kitchen", rect: { x: 0.7, y: 0.3, width: 0.1, height: 0.1 } },
        { key: "center", type: "bedroom", rect: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 } },
      ],
    },
  };
  const input = parseCheck(planCheckInput(raw), release)!;
  expect(input.floors[0]?.spaces[0]?.direction?.bearing).toBeCloseTo(338.1986, 3);
  expect(input.floors[0]?.spaces[1]?.direction).toBeNull();
  expect(allowedAreas(input, catalog)).toBe(true);
  expect(
    planCheckInput({
      ...raw,
      plan: {
        ...raw.plan,
        areas: [
          { key: "area", type: "kitchen", rect: { x: 0.9, y: 0.9, width: 0.2, height: 0.1 } },
        ],
      },
    }),
  ).toBeNull();
  expect(planCheckInput({ ...raw, plan: { ...raw.plan, north: undefined } })).toBeNull();
});

test("downgraded direction text is suppressed while neutral plan observations remain", () => {
  const downgraded = {
    ...area("residential", "kitchen", "UNSOURCED", []),
    guidance_en: "Southeast is preferred",
    remedy_en: "Arrange utensils",
    detail_en: {
      reason: "Traditional southeast placement",
      observation: "Mark the stove",
      mistake: "Omitting the sink",
      faq_question: "Where is the cooktop?",
      faq_answer: "Mark its position",
    },
  };
  const input = parseCheck(
    {
      property_type: "residential",
      scope: "unit",
      lang: "en",
      floors: [
        {
          key: "floor",
          spaces: [
            {
              key: "kitchen",
              type: "kitchen",
              direction: { model: "compass8", reference: "true", bearing: 135, uncertainty: 0 },
            },
          ],
        },
      ],
    },
    release,
  )!;
  const finding = evaluateAreas(input, release, [downgraded]).findings[0]!;
  expect(finding.recommendation).toBeNull();
  expect(finding.guidance).toBeNull();
  expect(finding.detail?.reason).toBe("");
  expect(finding.detail?.observation).toBe("Mark the stove");
});

test("area editor validates bilingual content and immutable directional approval", async () => {
  const original = globalThis.fetch;
  const admin = "10000000-0000-4000-8000-000000000001";
  const releaseId = "10000000-0000-4000-8000-000000000002";
  let writes = 0;
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    if (path === "/auth/v1/user") return Response.json({ id: admin });
    switch (path.split("/").at(-1)) {
      case "admin_users":
        return Response.json([
          { user_id: admin, role: "admin", is_active: true, must_change_password: false },
        ]);
      case "vastu_active_release":
        return Response.json([{ release_id: releaseId }]);
      case "vastu_releases":
        return Response.json([{ snapshot: release }]);
      case "vastu_area_catalog":
        if (init?.method === "PATCH") {
          writes++;
          return Response.json([JSON.parse(String(init.body))]);
        }
        return Response.json([]);
      case "audit_log":
        return Response.json([]);
      default:
        throw Error("Unexpected fixture path: " + path);
    }
  }) as typeof fetch;
  try {
    const detail = {
      reason: "Layout",
      observation: "Mark the counter",
      mistake: "Ignore facing",
      faq_question: "How?",
      faq_answer: "Use the plan",
    };
    const value = {
      label_en: "Kitchen",
      label_hi: "रसोई",
      guidance_en: "Cooking space",
      guidance_hi: "रसोई का स्थान",
      remedy_en: "Arrange utensils",
      remedy_hi: "बर्तन व्यवस्थित करें",
      detail_en: detail,
      detail_hi: {
        reason: "विन्यास",
        observation: "चूल्हा चिह्नित करें",
        mistake: "मुख को भूलना",
        faq_question: "कैसे?",
        faq_answer: "योजना देखें",
      },
      status: "VERIFIED",
      school: "Private context",
      directions: ["SE"],
      alternatives: [],
      avoid_directions: [],
      source_refs: [{ title: "One" }, { title: "Two" }],
    };
    const call = (body: unknown, path = "residential/kitchen") =>
      app.request(
        "/api/v1/admin/vastu/areas/" + path,
        {
          method: "PATCH",
          headers: { Authorization: "Bearer " + admin, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        {
          SUPABASE_URL: "https://mock.example",
          SUPABASE_SERVICE_ROLE_KEY: "fixture",
          RATE_LIMIT_DISABLED: true,
        },
      );
    expect((await call(value)).status).toBe(200);
    expect(
      (await call({ ...value, detail_hi: { ...value.detail_hi, observation: "" } })).status,
    ).toBe(400);
    expect((await call({ ...value, guidance_en: "See Housing.com" })).status).toBe(400);
    expect((await call({ ...value, directions: ["NW"] })).status).toBe(400);
    expect((await call({ ...value, alternatives: ["E"] })).status).toBe(400);
    expect((await call(value, "industrial/boiler")).status).toBe(400);
    expect((await call({ ...value, status: "UNSOURCED", directions: [] })).status).toBe(200);
    expect(writes).toBe(2);
  } finally {
    globalThis.fetch = original;
  }
});

test("consented structured enquiry mints a private one-time plan token after save", async () => {
  const original = globalThis.fetch;
  const id = "00000000-0000-4000-8000-000000000011";
  let saved: Record<string, unknown> | null = null;
  let invite: Record<string, unknown> | null = null;
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("vastu_property_types"))
      return Response.json([{ subtypes: [{ slug: "flat" }] }]);
    if (url.includes("consultation_requests") && init?.method === "POST") {
      saved = JSON.parse(String(init.body));
      return Response.json([{ id }]);
    }
    if (url.includes("audit_log")) return Response.json([{ id: "heartbeat" }]);
    if (url.includes("vastu_plan_uploads") && init?.method === "POST") {
      invite = JSON.parse(String(init.body));
      return Response.json([{ id }]);
    }
    return Response.json([]);
  }) as typeof fetch;
  try {
    const response = await app.request(
      "/api/v1/requests/consultation",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test Fixture",
          phone: "+919876543210",
          vastu_details: {
            property_type: "residential",
            property_subtype: "flat",
            city: "Delhi",
            lang: "hi",
            purpose: "existing",
            consultation_mode: "phone",
            privacy_consent: true,
            notice_version: "vastu-enquiry-v2",
          },
          plan_upload_consent: true,
        }),
      },
      {
        SUPABASE_URL: "https://mock.example",
        SUPABASE_SERVICE_ROLE_KEY: "fixture",
        VASTU_UPLOADS_ENABLED: "true",
        RATE_LIMIT_DISABLED: true,
      },
    );
    expect(response.status).toBe(201);
    const data = ((await response.json()) as { data: { plan_upload: { token: string } } }).data;
    expect(data.plan_upload.token).toMatch(/^[a-f0-9]{64}$/);
    expect(saved).not.toBeNull();
    expect(invite).not.toBeNull();
    expect((invite as unknown as Record<string, unknown>).intake_channel).toBe("public_enquiry");
    expect((invite as unknown as Record<string, unknown>).invite_hash).not.toBe(
      data.plan_upload.token,
    );
  } finally {
    globalThis.fetch = original;
  }
});
