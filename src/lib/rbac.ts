/**
 * Admin Phase 1 — capability-based RBAC (single source of truth).
 *
 * Design of record: _bmad-output/admin/03-winston-architecture.md §1–2;
 * permission matrix: _bmad-output/admin/02-mary-gap-analysis.md §C.
 *
 * Roles live in admin_users.role (migration 0014 widened the CHECK). This
 * module maps role → capabilities; routes declare the capability they need
 * and requireCapability enforces it. RLS (migration 0014) enforces only
 * coarse floors — fine-grained control is here, in the backend, which is
 * the real boundary (D3).
 *
 * Fail-safe: unknown/legacy roles map to NO capabilities.
 */

export const ADMIN_ROLES = [
  "super_admin",
  "admin",
  "content_editor",
  "booking_manager",
  "viewer",
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export const CAPABILITIES = [
  "stats.read",
  "users.manage",
  "audit.read",
  // blog
  "posts.read",
  "posts.write",
  "posts.publish",
  "posts.purge",
  "taxonomy.read",
  "taxonomy.write",
  "tags.merge",
  "media.read",
  "media.write",
  "media.delete",
  // hard-delete of a media object still referenced by posts — above
  // media.delete (content_editor keeps media.delete for orphan cleanup)
  "media.force_delete",
  "blocks.read",
  "blocks.write",
  // horoscope content
  "horoscope.read",
  "horoscope.write",
  "horoscope.regenerate",
  // astrologers & poojas
  "catalog.read",
  "catalog.write",
  // irreversible catalog hard-delete — super_admin only (posts.purge precedent)
  "catalog.purge",
  // inbox (requests + messages)
  "inbox.read",
  "inbox.write",
  "inbox.read_pii",
  "inbox.export",
  // S29: move a resolved/closed request back to new (super_admin/admin only —
  // booking_manager works scoped rows but cannot reopen)
  "inbox.reopen",
  // settings & site
  "settings.read",
  "settings.write",
  "settings.engine",
  "nav.write",
  // newsletter subscribers
  "newsletter.read",
  "newsletter.write",
  "newsletter.export",
  "newsletter.delete",
  // horoscope row delete (content regeneration makes soft delete unnecessary,
  // but dropping a row is irreversible) — admin+ only, NOT content_editor
  "horoscope.delete",
  "vastu.read",
  "vastu.edit",
  "vastu.review",
  "vastu.publish",
  // transit (Gochar)
  "transit.read",
  "transit.review",
  "transit.generate",
  "transit.override",
  "transit.publish",
  "transit.manage",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

const EDITOR_TIER: readonly Capability[] = [
  "stats.read",
  "audit.read",
  "posts.read",
  "posts.write",
  "posts.publish", // owner decision D1: content_editor may publish (tighten later if a review gate is wanted)
  "taxonomy.read",
  "taxonomy.write",
  "media.read",
  "media.write",
  "media.delete", // unreferenced deletes; force-delete of referenced media stays admin+ ([R4])
  "blocks.read",
  "blocks.write",
  "horoscope.read",
  "horoscope.write",
  "nav.write",
  "vastu.read",
  "vastu.edit",
  "transit.read",
  "transit.review",
];

/** Role → capabilities. Order matters only for readability. */
export const ROLE_CAPABILITIES: Record<AdminRole, readonly Capability[]> = {
  super_admin: CAPABILITIES,
  // admin = everything operational EXCEPT user management, engine settings
  // and irreversible purges (owner rule: irreversible deletion is
  // super_admin-only — phase-3 story [R4]; phase-4 [R6] extends it to
  // catalog.purge).
  admin: CAPABILITIES.filter(
    (cap) =>
      cap !== "users.manage" &&
      cap !== "settings.engine" &&
      cap !== "posts.purge" &&
      cap !== "catalog.purge",
  ),
  content_editor: EDITOR_TIER,
  booking_manager: [
    "stats.read",
    "audit.read",
    "catalog.read",
    "catalog.write",
    "inbox.read",
    "inbox.write",
    "inbox.read_pii",
    "inbox.export",
    "newsletter.read",
    "newsletter.write",
    "newsletter.export",
  ],
  viewer: ["stats.read", "inbox.read", "horoscope.read", "transit.read"],
};

/** True when the role holds the capability. Unknown roles never do (fail-safe). */
export function roleCan(role: string, capability: Capability): boolean {
  const caps = ROLE_CAPABILITIES[role as AdminRole];
  return Array.isArray(caps) && caps.includes(capability);
}

/** Capabilities for a role — used by GET /admin/me so the UI can hide (never as the gate). */
export function capabilitiesOf(role: string): Capability[] {
  const caps = ROLE_CAPABILITIES[role as AdminRole];
  return Array.isArray(caps) ? [...caps] : [];
}
