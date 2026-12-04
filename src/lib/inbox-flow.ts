/**
 * S29 inbox revamp — the single source of truth for the inbox status
 * workflow, now CONFIG-DRIVEN from site_settings.inbox.workflow (owner
 * decision D1). The Phase-2 verify-before-close gate is RETIRED and the
 * old hardcoded 6-status maps are gone (migration 20261204120000 remapped
 * the stored values per decision D2).
 *
 * Every inbox PATCH validates through here before touching the database.
 * The workflow is loaded with a 60s per-isolate cache; a missing, corrupt
 * or structurally invalid config falls back to DEFAULT_WORKFLOW (the
 * nav_config precedent — config can break behavior only into a safe shape).
 *
 * Canonical status names carry semantics the code keys on:
 *  - "new"    → re-open target (reopen needs the inbox.reopen capability)
 *  - "closed" → closed_at is stamped here; resolution note accepted
 *  - "resolved" → resolution note accepted (reuses closed_reason column)
 * Structural validation does NOT require these names, but the default
 * config uses them and renames drop those behaviors.
 */

import type { SupabaseCreds } from "./supabase";
import { rest } from "./supabase";

export type InboxStatus = "new" | "in_progress" | "waiting_on_client" | "resolved" | "closed";
export type RequestKind = "consultation" | "puja" | "message";

export interface WorkflowConfig {
  statuses: InboxStatus[];
  transitions: Record<string, InboxStatus[]>;
}

/** Owner decision D1 — also seeded to site_settings.inbox.workflow. */
export const DEFAULT_WORKFLOW: WorkflowConfig = {
  statuses: ["new", "in_progress", "waiting_on_client", "resolved", "closed"],
  transitions: {
    new: ["in_progress", "closed"],
    in_progress: ["waiting_on_client", "resolved", "closed"],
    waiting_on_client: ["in_progress", "resolved", "closed"],
    resolved: ["closed", "new"],
    closed: ["new"],
  },
};

export const WORKFLOW_SETTING_KEY = "inbox.workflow";

/** Canonical names the route semantics key on (see module doc). */
export const OPEN_STATUS = "new";
export const CLOSED_STATUS = "closed";
export const RESOLVED_STATUS = "resolved";

const STATUS_SLUG_RE = /^[a-z][a-z0-9_]{0,39}$/;
const MAX_STATUSES = 12;

export type WorkflowCheck = { ok: true; config: WorkflowConfig } | { ok: false; errors: string[] };

/**
 * Structural validation for the inbox.workflow setting (nav_config
 * precedent: the generic settings PUT re-checks shape, so a malformed
 * config can never reach the database). Status slugs are lowercase
 * identifiers; transitions must reference declared statuses and cover
 * every status.
 */
export function validateWorkflowConfig(value: unknown): WorkflowCheck {
  const errors: string[] = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, errors: ["workflow must be an object with statuses + transitions"] };
  }
  const raw = value as { statuses?: unknown; transitions?: unknown };
  if (!Array.isArray(raw.statuses) || raw.statuses.length === 0) {
    errors.push("statuses must be a non-empty array of status slugs");
  } else {
    if (raw.statuses.length > MAX_STATUSES) {
      errors.push(`at most ${MAX_STATUSES} statuses are allowed`);
    }
    const seen = new Set<string>();
    for (const s of raw.statuses) {
      if (typeof s !== "string" || !STATUS_SLUG_RE.test(s)) {
        errors.push(`status "${String(s)}" must match ${STATUS_SLUG_RE.source}`);
        continue;
      }
      if (seen.has(s)) errors.push(`duplicate status "${s}"`);
      seen.add(s);
    }
  }
  if (!raw.transitions || typeof raw.transitions !== "object" || Array.isArray(raw.transitions)) {
    errors.push("transitions must be an object mapping status → allowed statuses");
  }
  if (errors.length > 0) return { ok: false, errors };

  const statuses = raw.statuses as string[];
  const statusSet = new Set(statuses);
  const transitions = raw.transitions as Record<string, unknown>;
  for (const status of statuses) {
    const allowed = transitions[status];
    if (allowed === undefined) {
      errors.push(`transitions is missing an entry for "${status}"`);
      continue;
    }
    if (!Array.isArray(allowed)) {
      errors.push(`transitions["${status}"] must be an array`);
      continue;
    }
    for (const to of allowed) {
      if (typeof to !== "string" || !statusSet.has(to)) {
        errors.push(`transitions["${status}"] references unknown status "${String(to)}"`);
      }
    }
  }
  for (const key of Object.keys(transitions)) {
    if (!statusSet.has(key)) errors.push(`transitions has an entry for undeclared status "${key}"`);
  }
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 25) };
  return {
    ok: true,
    config: {
      statuses: statuses as InboxStatus[],
      transitions: transitions as Record<string, InboxStatus[]>,
    },
  };
}

const WORKFLOW_CACHE_MS = 60_000;
let workflowCache: { config: WorkflowConfig; at: number } | null = null;

/** Test hook — the fetch-mock harness swaps responses between tests. */
export function invalidateWorkflowCache(): void {
  workflowCache = null;
}

/**
 * Load the workflow from site_settings (60s per-isolate cache). Any failure
 * — missing row, fetch error, structurally invalid config — falls back to
 * DEFAULT_WORKFLOW, never throws.
 */
export async function loadWorkflow(creds: SupabaseCreds): Promise<WorkflowConfig> {
  if (workflowCache && Date.now() - workflowCache.at < WORKFLOW_CACHE_MS)
    return workflowCache.config;
  let config = DEFAULT_WORKFLOW;
  try {
    const res = await rest(
      creds,
      `site_settings?key=eq.${encodeURIComponent(WORKFLOW_SETTING_KEY)}&select=value`,
    );
    if (res.ok) {
      const rows = (await res.json()) as Array<{ value?: unknown }>;
      const parsed = validateWorkflowConfig(rows[0]?.value);
      if (parsed.ok) config = parsed.config;
    }
  } catch {
    // fall through to the default
  }
  workflowCache = { config, at: Date.now() };
  return config;
}

/** 409-class failure with a message the admin UI can show as-is. */
export class TransitionError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * Validate a status transition against the CURRENT config. Same-status
 * PATCH stays a no-op (reschedule-in-place precedent). Unknown current
 * status → invalid_status; disallowed edge → invalid_transition with the
 * configured target list so the UI can render what IS allowed.
 */
export function assertTransition(
  workflow: WorkflowConfig,
  from: string,
  to: string,
  what: string,
): void {
  if (
    !workflow.transitions.hasOwnProperty(from) ||
    !workflow.statuses.includes(from as InboxStatus)
  ) {
    throw new TransitionError("invalid_status", `Unknown current status "${from}" on ${what}.`);
  }
  if (from === to) return; // same-status PATCH (e.g. reschedule) is a no-op
  const allowed = workflow.transitions[from] ?? [];
  if (!allowed.includes(to as InboxStatus)) {
    throw new TransitionError(
      "invalid_transition",
      `A ${what} cannot move from "${from}" to "${to}". Allowed: ${allowed.join(", ") || "none"}.`,
    );
  }
}

/**
 * Re-open = a move INTO "new" from anything else. Both config edges that do
 * this (resolved→new, closed→new) are gated on inbox.reopen in the route.
 */
export function isReopenTransition(from: string, to: string): boolean {
  return to === OPEN_STATUS && from !== OPEN_STATUS;
}

/** Statuses where a resolution note is captured (reuses closed_reason). */
export function isResolutionStatus(status: string): boolean {
  return status === RESOLVED_STATUS || status === CLOSED_STATUS;
}

/** Allowed transitions from a status, for the UI select (already validated config). */
export function allowedTransitions(workflow: WorkflowConfig, from: string): string[] {
  return workflow.transitions[from] ?? [];
}
