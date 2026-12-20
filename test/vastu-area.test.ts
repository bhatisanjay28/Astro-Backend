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
  rules: [],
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
      expect(
        result.findings
          .filter((f) => f.evidence_status !== "VERIFIED")
          .every((f) => f.recommendation === null && f.comparison === "unavailable"),
      ).toBe(true);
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
