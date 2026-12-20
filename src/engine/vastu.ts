/** Vastu geometry and source-scoped observations; no outcome scoring. */
export const VASTU_ENGINE_VERSION = "1.0.0-draft";
const COMPASS_16 = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
] as const;
export type CompassZone = (typeof COMPASS_16)[number];
export type CompassModel = "compass8" | "compass16";

type DirectionInput = {
  model: CompassModel;
  reference: "true" | "magnetic" | "unknown";
  bearing: number | null;
  uncertainty?: number;
  declination?: number;
};

const normalize = (angle: number) => ((angle % 360) + 360) % 360;
const zonesFor = (model: CompassModel): readonly CompassZone[] =>
  model === "compass8" ? COMPASS_16.filter((_, index) => index % 2 === 0) : COMPASS_16;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

export function parseDirection(value: unknown): DirectionInput | null {
  if (!record(value)) return null;
  const { model, reference, bearing, uncertainty, declination } = value;
  if (
    (model !== "compass8" && model !== "compass16") ||
    (reference !== "true" && reference !== "magnetic" && reference !== "unknown") ||
    !(
      (reference === "unknown" && (bearing === undefined || bearing === null)) ||
      (finiteRange(bearing, 0, 360) && bearing !== 360)
    ) ||
    (uncertainty !== undefined && !finiteRange(uncertainty, 0, 180)) ||
    (declination !== undefined &&
      (!finiteRange(declination, -180, 180) || reference !== "magnetic"))
  )
    return null;
  return {
    model,
    reference,
    bearing: typeof bearing === "number" ? bearing : null,
    uncertainty,
    declination,
  };
}

/** Sector boundaries are centred on cardinal/intercardinal bearings. */
export function classifyDirection(input: DirectionInput) {
  const zones = zonesFor(input.model);
  const width = 360 / zones.length;
  if (
    input.reference === "unknown" ||
    input.bearing === null ||
    (input.reference === "magnetic" && input.declination === undefined)
  ) {
    return {
      model: input.model,
      true_bearing: null,
      uncertainty: input.uncertainty ?? null,
      candidates: [] as CompassZone[],
      confidence: "unknown" as const,
    };
  }

  const bearing = normalize(input.bearing + (input.declination ?? 0));
  const idx = Math.floor((bearing + width / 2) / width) % zones.length;
  const primary = zones[idx] as CompassZone;
  if (input.uncertainty === undefined) {
    return {
      model: input.model,
      true_bearing: bearing,
      uncertainty: null,
      candidates: [primary],
      confidence: "unknown" as const,
    };
  }
  const uncertainty = input.uncertainty;
  const candidates =
    uncertainty === 0
      ? [primary]
      : zones.filter((_, n) => {
          const centre = n * width;
          const distance = Math.abs(normalize(bearing - centre + 180) - 180);
          // Closed uncertainty interval includes both sides when it meets a boundary.
          return distance <= uncertainty + width / 2;
        });
  return {
    model: input.model,
    true_bearing: bearing,
    uncertainty,
    candidates,
    confidence: candidates.length === 1 ? ("resolved" as const) : ("ambiguous" as const),
  };
}

type Source = {
  work_key: string;
  title: string;
  edition: string;
  locator: string;
  url: string;
  is_primary: true;
  verified: true;
};
type Copy = { aligned: string; different: string; practical: string };
type Rule = {
  rule_key: string;
  revision: number;
  property_type: string;
  space_type: string;
  evidence_status: "VERIFIED";
  purpose: "evaluation";
  school: string;
  predicate: { kind: "preferred_zones"; model: CompassModel; zones: CompassZone[] };
  copy: { en: Copy; hi: Copy };
  sources: Source[];
};
export type Release = {
  schema_version: 1;
  version: string;
  property_types: string[];
  space_types: string[];
  rules: Rule[];
  report_template?: {
    key: string;
    version: number;
    sections: { key: string; en: string; hi: string }[];
  };
};

const slug = (v: unknown): v is string => typeof v === "string" && /^[a-z][a-z0-9-]{0,62}$/.test(v);
const text = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= 4000;
const listOfSlugs = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= 200 && v.every(slug) && new Set(v).size === v.length;
function validCopy(v: unknown): v is Copy {
  return record(v) && text(v.aligned) && text(v.different) && text(v.practical);
}
function validSource(v: unknown): v is Source {
  if (
    !record(v) ||
    v.is_primary !== true ||
    v.verified !== true ||
    !text(v.work_key) ||
    !text(v.title) ||
    !text(v.edition) ||
    !text(v.locator) ||
    !text(v.url)
  )
    return false;
  try {
    return new URL(v.url).protocol === "https:";
  } catch {
    return false;
  }
}

/** Fail closed if a release contains a malformed or unsupported evaluation rule. */
export function parseRelease(value: unknown): Release | null {
  if (
    !record(value) ||
    value.schema_version !== 1 ||
    !text(value.version) ||
    !listOfSlugs(value.property_types) ||
    !listOfSlugs(value.space_types) ||
    !Array.isArray(value.rules) ||
    value.rules.length > 500
  )
    return null;
  const properties = value.property_types;
  const spaces = value.space_types;
  if (value.report_template !== undefined) {
    const template = value.report_template;
    if (
      !record(template) ||
      !slug(template.key) ||
      !Number.isSafeInteger(template.version) ||
      !Array.isArray(template.sections) ||
      template.sections.length > 12 ||
      !template.sections.every(
        (section) => record(section) && slug(section.key) && text(section.en) && text(section.hi),
      )
    )
      return null;
  }
  const seen = new Set<string>();
  for (const r of value.rules) {
    if (
      !record(r) ||
      !text(r.rule_key) ||
      seen.has(r.rule_key) ||
      !finiteRange(r.revision, 1, Number.MAX_SAFE_INTEGER) ||
      !Number.isInteger(r.revision) ||
      !slug(r.property_type) ||
      !properties.includes(r.property_type) ||
      !slug(r.space_type) ||
      !spaces.includes(r.space_type) ||
      r.evidence_status !== "VERIFIED" ||
      r.purpose !== "evaluation" ||
      !text(r.school) ||
      !record(r.predicate) ||
      r.predicate.kind !== "preferred_zones" ||
      (r.predicate.model !== "compass8" && r.predicate.model !== "compass16") ||
      !Array.isArray(r.predicate.zones) ||
      !r.predicate.zones.length ||
      !r.predicate.zones.every((z) => COMPASS_16.includes(z)) ||
      (r.predicate.model === "compass8" &&
        !r.predicate.zones.every((z) => zonesFor("compass8").includes(z))) ||
      !record(r.copy) ||
      !validCopy(r.copy.en) ||
      !validCopy(r.copy.hi) ||
      !Array.isArray(r.sources) ||
      !r.sources.every(validSource) ||
      new Set(r.sources.map((s) => s.work_key)).size < 2
    )
      return null;
    seen.add(r.rule_key);
  }
  return value as Release;
}

export type CheckInput = {
  property_type: string;
  scope: "plot" | "building" | "unit" | "property" | "site";
  lang: "en" | "hi";
  floors: {
    key: string;
    spaces: { key: string; type: string; direction: DirectionInput | null }[];
  }[];
};
export function parseCheck(value: unknown, release: Release): CheckInput | null {
  if (
    !record(value) ||
    !slug(value.property_type) ||
    !release.property_types.includes(value.property_type) ||
    !["plot", "building", "unit", "property", "site"].includes(String(value.scope)) ||
    (value.lang !== "en" && value.lang !== "hi") ||
    !Array.isArray(value.floors) ||
    value.floors.length < 1 ||
    value.floors.length > 20
  )
    return null;
  const floors: CheckInput["floors"] = [];
  const floorKeys = new Set<string>();
  const spaceKeys = new Set<string>();
  let count = 0;
  for (const floor of value.floors) {
    if (
      !record(floor) ||
      !slug(floor.key) ||
      floorKeys.has(floor.key) ||
      !Array.isArray(floor.spaces)
    )
      return null;
    floorKeys.add(floor.key);
    const spaces: CheckInput["floors"][number]["spaces"] = [];
    for (const space of floor.spaces) {
      count += 1;
      if (
        count > 100 ||
        !record(space) ||
        !slug(space.key) ||
        spaceKeys.has(space.key) ||
        !slug(space.type) ||
        !release.space_types.includes(space.type)
      )
        return null;
      const direction = space.direction === null ? null : parseDirection(space.direction);
      if (space.direction !== null && direction === null) return null;
      spaceKeys.add(space.key);
      spaces.push({ key: space.key, type: space.type, direction });
    }
    floors.push({ key: floor.key, spaces });
  }
  return {
    property_type: value.property_type,
    scope: value.scope as CheckInput["scope"],
    lang: value.lang,
    floors,
  };
}

export function evaluateCheck(input: CheckInput, release: Release) {
  const findings = input.floors.flatMap((floor) =>
    floor.spaces.map((space) => {
      const measurement = space.direction ? classifyDirection(space.direction) : null;
      const base = {
        floor_key: floor.key,
        space_key: space.key,
        space_type: space.type,
        measurement,
      };
      if (!measurement || measurement.confidence !== "resolved") {
        return { ...base, status: "uncertain" as const, observations: [] };
      }
      // Exact scope matters: the current evaluator supports unit/building room preferences only.
      const rules =
        input.scope === "plot"
          ? []
          : release.rules.filter(
              (r) =>
                r.property_type === input.property_type &&
                r.space_type === space.type &&
                space.direction !== null &&
                classifyDirection({ ...space.direction, model: r.predicate.model }).confidence ===
                  "resolved",
            );
      const observations = rules.map((r) => {
        const ruleMeasurement = classifyDirection({
          ...space.direction!,
          model: r.predicate.model,
        });
        const aligned = r.predicate.zones.includes(ruleMeasurement.candidates[0] as CompassZone);
        const copy = r.copy[input.lang];
        return {
          rule_key: r.rule_key,
          revision: r.revision,
          school: r.school,
          evidence_status: r.evidence_status,
          result: aligned
            ? "aligns_with_traditional_preference"
            : "different_from_traditional_preference",
          explanation: aligned ? copy.aligned : copy.different,
          practical: copy.practical,
          sources: r.sources,
        };
      });
      return {
        ...base,
        status: observations.length ? ("assessed" as const) : ("not_assessed" as const),
        observations,
      };
    }),
  );
  const assessed = findings.filter((f) => f.status === "assessed").length;
  return {
    schema_version: 1,
    release_version: release.version,
    engine_version: VASTU_ENGINE_VERSION,
    report_template: release.report_template ?? null,
    assessed_count: assessed,
    unassessed_count: findings.length - assessed,
    findings,
  };
}

type RoomGuidance = {
  space_type: string;
  text: string;
  recommendation?: { zones: CompassZone[]; basis: string; remedy: string };
};

/** Compare customary guidance independently from classical rule evaluation. */
export function evaluateRoomGuidance(input: CheckInput, release: Release, sections: unknown) {
  const guidance = new Map<string, RoomGuidance>();
  if (Array.isArray(sections)) {
    for (const section of sections) {
      if (!record(section) || !slug(section.space_type) || !text(section.text)) continue;
      const row: RoomGuidance = { space_type: section.space_type, text: section.text };
      const rec = section.recommendation;
      if (
        record(rec) &&
        Array.isArray(rec.zones) &&
        rec.zones.length > 0 &&
        rec.zones.every((zone) => zonesFor("compass8").includes(zone)) &&
        new Set(rec.zones).size === rec.zones.length &&
        text(rec.basis) &&
        text(rec.remedy)
      ) {
        row.recommendation = { zones: rec.zones, basis: rec.basis, remedy: rec.remedy };
      }
      guidance.set(row.space_type, row);
    }
  }
  const evaluation = evaluateCheck(input, release);
  const spaces = new Map(
    input.floors.flatMap((floor) => floor.spaces.map((space) => [space.key, space] as const)),
  );
  const summary = { aligns: 0, different: 0, uncertain: 0, unavailable: 0 };
  const findings = evaluation.findings.map((finding) => {
    const row = guidance.get(finding.space_type);
    const direction = spaces.get(finding.space_key)?.direction;
    const measurement = direction ? classifyDirection({ ...direction, model: "compass8" }) : null;
    const recommendation = row?.recommendation;
    const comparison = !recommendation
      ? "unavailable"
      : input.scope === "plot" || measurement?.confidence !== "resolved"
        ? "uncertain"
        : recommendation.zones.includes(measurement.candidates[0]!)
          ? "aligns"
          : "different";
    summary[comparison] += 1;
    return {
      ...finding,
      guidance: row?.text ?? null,
      recommendation: recommendation ? { ...recommendation, comparison } : null,
      visual_zone:
        input.scope !== "plot" && measurement?.confidence === "resolved"
          ? measurement.candidates[0]
          : null,
      comparison,
    };
  });
  return { ...evaluation, findings, summary };
}

