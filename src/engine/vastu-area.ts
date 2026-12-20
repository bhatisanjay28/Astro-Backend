import {
  type CheckInput,
  type CompassZone,
  classifyDirection,
  evaluateCheck,
  type Release,
} from "./vastu";

export type AreaRow = {
  property_type: string;
  space_type: string;
  label_en: string;
  label_hi: string;
  scopes: string[];
  status: "VERIFIED" | "DISPUTED" | "UNSOURCED";
  school: string;
  directions: CompassZone[];
  guidance_en: string;
  guidance_hi: string;
  remedy_en: string;
  remedy_hi: string;
  source_refs: { title: string; url?: string }[];
  sort_order: number;
};

export function allowedAreas(input: CheckInput, areas: AreaRow[]) {
  const eligible = new Set(
    areas
      .filter((a) => a.property_type === input.property_type && a.scopes.includes(input.scope))
      .map((a) => a.space_type),
  );
  return input.floors.every((floor) => floor.spaces.every((space) => eligible.has(space.type)));
}

export function evaluateAreas(input: CheckInput, release: Release, areas: AreaRow[]) {
  const evaluation = evaluateCheck(input, release);
  const map = new Map(
    areas
      .filter((area) => area.property_type === input.property_type)
      .map((area) => [area.space_type, area]),
  );
  const spaces = new Map(
    input.floors.flatMap((floor) => floor.spaces.map((space) => [space.key, space] as const)),
  );
  const summary = { aligns: 0, different: 0, uncertain: 0, unavailable: 0 };
  const findings = evaluation.findings.map((finding) => {
    const area = map.get(finding.space_type);
    const direction = spaces.get(finding.space_key)?.direction;
    const eight = direction ? classifyDirection({ ...direction, model: "compass8" }) : null;
    const exact = direction ? classifyDirection(direction) : null;
    const verified =
      area?.status === "VERIFIED" && input.scope !== "plot" && area.directions.length > 0;
    const comparison = !verified
      ? "unavailable"
      : eight?.confidence !== "resolved"
        ? "uncertain"
        : area.directions.includes(eight.candidates[0]!)
          ? "aligns"
          : "different";
    summary[comparison]++;
    const remedy = area ? (input.lang === "hi" ? area.remedy_hi : area.remedy_en) : null;
    const guidance = area ? (input.lang === "hi" ? area.guidance_hi : area.guidance_en) : null;
    return {
      ...finding,
      comparison,
      guidance,
      remedy,
      evidence_status: area?.status ?? "UNSOURCED",
      school: area?.school ?? null,
      references: area?.source_refs ?? [],
      recommendation: verified
        ? { zones: area.directions, basis: area.school, remedy, comparison }
        : null,
      visual_zone: exact?.confidence === "resolved" ? exact.candidates[0] : null,
    };
  });
  return { ...evaluation, findings, summary };
}

type Rect = { x: number; y: number; width: number; height: number };
function rect(value: unknown): Rect | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Rect;
  if (
    ![r.x, r.y, r.width, r.height].every((n) => typeof n === "number" && Number.isFinite(n)) ||
    r.x < 0 ||
    r.y < 0 ||
    r.width <= 0 ||
    r.height <= 0 ||
    r.x + r.width > 1.000001 ||
    r.y + r.height > 1.000001
  )
    return null;
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

/** Convert confirmed rectangles on a raster image into true bearings. The
 * image stays client-side; dimensions correct for a non-square image. */
export function planCheckInput(raw: Record<string, unknown>): Record<string, unknown> | null {
  if (!raw.plan || typeof raw.plan !== "object") return null;
  const p = raw.plan as Record<string, unknown>;
  const property = rect(p.property);
  const w = p.width,
    h = p.height,
    north = p.north,
    uncertainty = p.uncertainty;
  if (
    !property ||
    typeof w !== "number" ||
    typeof h !== "number" ||
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    w < 1 ||
    h < 1 ||
    w > 20000 ||
    h > 20000 ||
    typeof north !== "number" ||
    !Number.isFinite(north) ||
    north < 0 ||
    north >= 360 ||
    typeof uncertainty !== "number" ||
    !Number.isFinite(uncertainty) ||
    uncertainty < 0 ||
    uncertainty > 180 ||
    !Array.isArray(p.areas) ||
    p.areas.length < 1 ||
    p.areas.length > 100 ||
    !["compass8", "compass16"].includes(String(p.model))
  )
    return null;
  const spaces = [];
  const keys = new Set<string>();
  for (const item of p.areas) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.key !== "string" ||
      !/^[a-z][a-z0-9-]{0,62}$/.test(item.key) ||
      keys.has(item.key) ||
      typeof item.type !== "string" ||
      !/^[a-z][a-z0-9-]{0,62}$/.test(item.type)
    )
      return null;
    keys.add(item.key);
    const area = rect(item.rect);
    if (
      !area ||
      area.x < property.x - 0.000001 ||
      area.y < property.y - 0.000001 ||
      area.x + area.width > property.x + property.width + 0.000001 ||
      area.y + area.height > property.y + property.height + 0.000001
    )
      return null;
    const dx = (area.x + area.width / 2 - property.x - property.width / 2) * w;
    const dy = (area.y + area.height / 2 - property.y - property.height / 2) * h;
    const bearing = ((((Math.atan2(dx, -dy) * 180) / Math.PI - north) % 360) + 360) % 360;
    spaces.push({
      key: item.key,
      type: item.type,
      direction:
        Math.hypot(dx, dy) < 0.000001
          ? null
          : { model: p.model, reference: "true", bearing, uncertainty },
    });
  }
  return {
    property_type: raw.property_type,
    scope: raw.scope,
    lang: raw.lang,
    floors: [{ key: "floor-one", spaces }],
  };
}

