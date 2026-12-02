import { MUHURAT_AVOIDANCES } from "./muhurat-daily";
import { LUNAR_MONTHS } from "./names";

export const MUHURAT_EVENT_TYPES = [
  "marriage",
  "engagement",
  "griha_pravesh",
  "vehicle",
  "property",
  "business",
  "naamkaran",
  "mundan",
  "annaprashan",
  "travel",
] as const;

export type MuhuratEventType = (typeof MUHURAT_EVENT_TYPES)[number];

const RULE_VALUES = {
  weekday: [0, 6],
  tithi: [1, 30],
  nakshatra: [1, 27],
  avoid_yoga: [1, 27],
  solar_sign: [1, 12],
  avoid_karana: ["Vishti", "Shakuni", "Chatushpada", "Naga"],
  lunar_month: LUNAR_MONTHS,
  month_type: ["regular"],
  exclude_season: ["chaturmas"],
  time_band: ["daylight", "before_aparahna", "before_midday"],
  avoid_segment: MUHURAT_AVOIDANCES,
  choghadiya: ["Char", "Shubh", "Labh", "Amrit"],
  clear_planets: ["Jupiter", "Venus"],
} as const;

export type RuleKind = keyof typeof RULE_VALUES;

export interface MuhuratRule {
  id: string;
  kind: RuleKind;
  values: Array<string | number>;
  label: string;
  label_hi: string;
  source: string;
}

export interface RuleEvaluation {
  rule_id: string;
  rule_name: string;
  rule_name_hi: string;
  kind: RuleKind;
  passed: boolean;
  detail: string;
  source: string;
  verified: false;
}

function isRule(value: unknown): value is MuhuratRule {
  if (!value || typeof value !== "object") return false;
  const { id, kind, values, label, label_hi, source } = value as Partial<MuhuratRule>;
  if (
    !id ||
    !label ||
    !label_hi ||
    !source ||
    !kind ||
    !Object.hasOwn(RULE_VALUES, kind) ||
    !Array.isArray(values) ||
    !values.length
  )
    return false;
  const allowed: readonly (string | number)[] = RULE_VALUES[kind];
  const [lower, upper] = allowed;
  return values.every((item) =>
    typeof lower === "number" && typeof upper === "number"
      ? typeof item === "number" && Number.isInteger(item) && item >= lower && item <= upper
      : allowed.includes(item),
  );
}

export function parseMuhuratRules(raw: unknown): MuhuratRule[] | null {
  if (!raw || typeof raw !== "object") return null;
  const { schema, rules } = raw as { schema?: unknown; rules?: unknown };
  if (
    schema !== 1 ||
    !Array.isArray(rules) ||
    !rules.length ||
    !rules.every(isRule) ||
    new Set(rules.map((rule) => rule.id)).size !== rules.length
  )
    return null;
  return rules;
}
