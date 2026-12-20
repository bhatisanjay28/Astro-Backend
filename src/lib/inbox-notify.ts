/**
 * S29 inbox revamp — in-app admin notifications, the optional email
 * side-channel, and public-request auto-assignment.
 *
 * Rules (owner decisions / story docs/plan/inbox-revamp.md):
 *  - in-app notifications ALWAYS record (admin_notifications rows);
 *  - email only when site_settings.inbox.email_notify is true AND the
 *    SEND_EMAIL binding exists — silently skipped otherwise (watchdog
 *    pattern; binding declared in wrangler.jsonc since 2026-12-04);
 *  - never notify the actor about their own action;
 *  - every writer here is best-effort: a failed notification must never
 *    fail the operation that triggered it.
 *
 * Targets: "notifiable staff" = ACTIVE admin_users whose role holds
 * inbox.write (super_admin / admin / booking_manager) — resolved through
 * rbac.ts so a future role change flows through automatically.
 */
import { ADMIN_ROLES, roleCan } from "./rbac";
import type { SupabaseCreds } from "./supabase";
import { rest } from "./supabase";

export type NotifyKind = "assigned" | "mentioned" | "new_request" | "status";
export type NotifyRequestKind = "consultation" | "puja" | "message";

export interface NotifyEnv {
  SEND_EMAIL?: { send: (message: Record<string, string>) => Promise<void> };
}

export interface AdminStaffRow {
  user_id: string;
  email: string | null;
  display_name: string | null;
  role: string;
}

/** Roles that hold inbox.write today — computed, not hardcoded. */
export function inboxWriterRoles(): string[] {
  return ADMIN_ROLES.filter((role) => roleCan(role, "inbox.write"));
}

/** Active staff whose role can work the inbox (the assignee + notify pool). */
export async function fetchNotifiableAdmins(creds: SupabaseCreds): Promise<AdminStaffRow[]> {
  try {
    const res = await rest(
      creds,
      `admin_users?select=user_id,email,display_name,role&is_active=eq.true&order=display_name.asc`,
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as AdminStaffRow[];
    const writers = new Set(inboxWriterRoles());
    return rows.filter((r) => writers.has(r.role));
  } catch {
    return [];
  }
}

function insertNotifications(
  creds: SupabaseCreds,
  rows: Array<{
    user_id: string;
    kind: NotifyKind;
    request_kind?: NotifyRequestKind | null;
    request_id?: string | null;
    payload?: Record<string, unknown>;
  }>,
): void {
  if (rows.length === 0) return;
  rest(creds, "admin_notifications", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(
      rows.map((r) => ({
        user_id: r.user_id,
        kind: r.kind,
        request_kind: r.request_kind ?? null,
        request_id: r.request_id ?? null,
        payload: r.payload ?? {},
      })),
    ),
  }).catch((err) => console.error("[inbox-notify] insert failed:", err));
}

/* ----------------------------- email side-channel ------------------------- */

const NOTIFY_CACHE_MS = 60_000;
let emailNotifyCache: { value: boolean; at: number } | null = null;

/** Test hook — the fetch-mock harness swaps responses between tests. */
export function invalidateNotifySettingsCache(): void {
  emailNotifyCache = null;
}

/** site_settings.inbox.email_notify (60s cache; anything non-true = off). */
export async function emailNotifyEnabled(creds: SupabaseCreds): Promise<boolean> {
  if (emailNotifyCache && Date.now() - emailNotifyCache.at < NOTIFY_CACHE_MS) {
    return emailNotifyCache.value;
  }
  let value = false;
  try {
    const res = await rest(creds, `site_settings?key=eq.inbox.email_notify&select=value`);
    if (res.ok) {
      const rows = (await res.json()) as Array<{ value?: unknown }>;
      value = rows[0]?.value === true;
    }
  } catch {
    // stay off
  }
  emailNotifyCache = { value, at: Date.now() };
  return value;
}

/** Send only when the setting is on AND the binding exists; never throws. */
async function maybeEmail(
  env: NotifyEnv,
  creds: SupabaseCreds,
  to: string,
  subject: string,
  text: string,
): Promise<void> {
  if (!env.SEND_EMAIL || !to) return;
  try {
    if (!(await emailNotifyEnabled(creds))) return;
    await env.SEND_EMAIL.send({ from: "notifications@vyotish.com", to, subject, text });
  } catch (err) {
    console.error("[inbox-notify] email failed:", err);
  }
}

function excerpt(text: string, max = 140): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/* ------------------------------- writers ---------------------------------- */

export interface NotifyEvent {
  /** Specialized service requires qualified manual assignment. */
  manualAssignment?: boolean;
  kind: NotifyRequestKind;
  requestId: string | null;
  requestLabel: string;
}

/** A request was assigned to someone (single PATCH or bulk). */
export async function notifyAssignment(
  env: NotifyEnv,
  creds: SupabaseCreds,
  event: NotifyEvent,
  assigneeId: string,
  actorId: string,
): Promise<void> {
  if (!event.requestId || assigneeId === actorId) return;
  const staff = await fetchNotifiableAdmins(creds);
  const assignee = staff.find((s) => s.user_id === assigneeId);
  if (!assignee) return;
  insertNotifications(creds, [
    {
      user_id: assigneeId,
      kind: "assigned",
      request_kind: event.kind,
      request_id: event.requestId,
      payload: { label: event.requestLabel, by: actorId },
    },
  ]);
  await maybeEmail(
    env,
    creds,
    assignee.email ?? "",
    `[Vyotish inbox] A ${event.kind} request was assigned to you`,
    `"${event.requestLabel}" was assigned to you in the admin inbox.`,
  );
}

/**
 @-mentions in a note: match "@<display_name>" against ACTIVE admins
 (display names may contain spaces — longest name wins so "@Sanjay B" does
 not half-match "@Sanjay"). The author never mentions themselves by writing
 their own name.
 */
export async function notifyMentions(
  env: NotifyEnv,
  creds: SupabaseCreds,
  event: NotifyEvent,
  noteBody: string,
  actorId: string,
): Promise<void> {
  if (!event.requestId) return;
  const staff = await fetchNotifiableAdmins(creds);
  const matched: AdminStaffRow[] = [];
  const taken = staff
    .filter((s) => s.user_id !== actorId)
    .sort((a, b) => (b.display_name ?? "").length - (a.display_name ?? "").length);
  let rest_ = noteBody;
  for (const s of taken) {
    const name = s.display_name ?? "";
    if (!name) continue;
    const token = `@${name}`;
    const at = rest_.indexOf(token);
    if (at !== -1) {
      matched.push(s);
      rest_ = rest_.slice(0, at) + rest_.slice(at + token.length);
    }
  }
  if (matched.length === 0) return;
  insertNotifications(
    creds,
    matched.map((s) => ({
      user_id: s.user_id,
      kind: "mentioned" as NotifyKind,
      request_kind: event.kind,
      request_id: event.requestId,
      payload: { label: event.requestLabel, by: actorId, excerpt: excerpt(noteBody) },
    })),
  );
  for (const s of matched) {
    await maybeEmail(
      env,
      creds,
      s.email ?? "",
      `[Vyotish inbox] You were mentioned on a ${event.kind} request`,
      `You were @mentioned on "${event.requestLabel}": ${excerpt(noteBody)}`,
    );
  }
}

/** A public form created a new request — notify all notifiable staff. */
export async function notifyNewRequest(
  env: NotifyEnv,
  creds: SupabaseCreds,
  event: NotifyEvent,
): Promise<void> {
  if (!event.requestId) return;
  const staff = await fetchNotifiableAdmins(creds);
  insertNotifications(
    creds,
    staff.map((s) => ({
      user_id: s.user_id,
      kind: "new_request" as NotifyKind,
      request_kind: event.kind,
      request_id: event.requestId,
      payload: { label: event.requestLabel },
    })),
  );
  const first = staff[0];
  if (staff.length > 0 && first?.email) {
    // one representative email (alerts@vyotish.com precedent — no fan-out
    // spam until a real digest story lands)
    await maybeEmail(
      env,
      creds,
      first.email,
      `[Vyotish inbox] New ${event.kind} request`,
      `New ${event.kind} request "${event.requestLabel}" is waiting in the admin inbox.`,
    );
  }
}

/** A status changed — tell the assignee (unless they made the change). */
export async function notifyStatusChange(
  env: NotifyEnv,
  creds: SupabaseCreds,
  event: NotifyEvent,
  assigneeId: string | null,
  from: string,
  to: string,
  actorId: string,
): Promise<void> {
  if (!event.requestId || !assigneeId || assigneeId === actorId) return;
  const staff = await fetchNotifiableAdmins(creds);
  const assignee = staff.find((s) => s.user_id === assigneeId);
  if (!assignee) return;
  insertNotifications(creds, [
    {
      user_id: assigneeId,
      kind: "status",
      request_kind: event.kind,
      request_id: event.requestId,
      payload: { label: event.requestLabel, from, to, by: actorId },
    },
  ]);
  await maybeEmail(
    env,
    creds,
    assignee.email ?? "",
    `[Vyotish inbox] ${event.requestLabel}: ${from} → ${to}`,
    `"${event.requestLabel}" moved from ${from} to ${to} in the admin inbox.`,
  );
}

/* --------------------------- public-request hook -------------------------- */

export interface AutoAssignConfig {
  enabled: boolean;
  strategy: "round_robin";
}

const AUTO_ASSIGN_CACHE_MS = 60_000;
let autoAssignCache: { value: AutoAssignConfig; at: number } | null = null;

/** Test hook. */
export function invalidateAutoAssignCache(): void {
  autoAssignCache = null;
}

/** site_settings.inbox.auto_assignment — default OFF (zero behavior change). */
export async function loadAutoAssignConfig(creds: SupabaseCreds): Promise<AutoAssignConfig> {
  if (autoAssignCache && Date.now() - autoAssignCache.at < AUTO_ASSIGN_CACHE_MS) {
    return autoAssignCache.value;
  }
  let value: AutoAssignConfig = { enabled: false, strategy: "round_robin" };
  try {
    const res = await rest(creds, `site_settings?key=eq.inbox.auto_assignment&select=value`);
    if (res.ok) {
      const rows = (await res.json()) as Array<{ value?: unknown }>;
      const raw = rows[0]?.value;
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        const rec = raw as { enabled?: unknown; strategy?: unknown };
        value = {
          enabled: rec.enabled === true,
          // round_robin is the only strategy today (config value is future-proofing)
          strategy: "round_robin",
        };
      }
    }
  } catch {
    // stay off
  }
  autoAssignCache = { value, at: Date.now() };
  return value;
}

/**
 * Round-robin = least currently-assigned wins (tie → display-name order).
 * Returns the chosen assignee id, or null when the feature is off / no
 * eligible staff / the assignment write fails. Callers audit the change.
 */
export async function pickAutoAssignee(
  creds: SupabaseCreds,
  kind: NotifyRequestKind,
): Promise<string | null> {
  const config = await loadAutoAssignConfig(creds);
  if (!config.enabled) return null;
  const staff = await fetchNotifiableAdmins(creds);
  if (staff.length === 0) return null;
  const ids = staff.map((s) => s.user_id);
  const inList = `in.(${ids.join(",")})`;
  const tally = new Map<string, number>(staff.map((s) => [s.user_id, 0]));
  const tables: Record<NotifyRequestKind, string> = {
    consultation: "consultation_requests",
    puja: "puja_requests",
    message: "contact_messages",
  };
  try {
    for (const table of Object.values(tables)) {
      const res = await rest(creds, `${table}?select=assignee_id&assignee_id=${inList}`);
      if (!res.ok) continue;
      for (const row of (await res.json()) as Array<{ assignee_id: string | null }>) {
        if (row.assignee_id) tally.set(row.assignee_id, (tally.get(row.assignee_id) ?? 0) + 1);
      }
    }
  } catch {
    return null;
  }
  let best: AdminStaffRow | null = null;
  let bestCount = Number.POSITIVE_INFINITY;
  for (const s of staff) {
    const count = tally.get(s.user_id) ?? 0;
    if (count < bestCount) {
      best = s;
      bestCount = count;
    }
  }
  return best?.user_id ?? null;
}

/**
 * The public-forms hook (requests.ts): notify staff about the new request,
 * then auto-assign when enabled (off by default). Never throws — the
 * visitor's 201 must not depend on any of this.
 */
export async function onNewPublicRequest(
  env: NotifyEnv,
  creds: SupabaseCreds,
  event: NotifyEvent,
): Promise<void> {
  try {
    await notifyNewRequest(env, creds, event);
    if (event.manualAssignment) return;
    const assigneeId = await pickAutoAssignee(creds, event.kind);
    if (!assigneeId || !event.requestId) return;
    const table =
      event.kind === "consultation"
        ? "consultation_requests"
        : event.kind === "puja"
          ? "puja_requests"
          : "contact_messages";
    const res = await rest(creds, `${table}?id=eq.${encodeURIComponent(event.requestId)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ assignee_id: assigneeId }),
    });
    if (!res.ok) return;
    await notifyAssignment(env, creds, event, assigneeId, "system");
  } catch (err) {
    console.error("[inbox-notify] onNewPublicRequest failed:", err);
  }
}
