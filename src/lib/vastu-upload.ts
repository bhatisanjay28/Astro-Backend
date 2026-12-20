import { rest, type SupabaseCreds } from "./supabase";
import { fetchNotifiableAdmins } from "./inbox-notify";

/** Private upload primitives. Signatures only establish nominal format, not malware safety. */
export const VASTU_MAX_PLAN_BYTES = 5 * 1024 * 1024;
export const VASTU_PLAN_BUCKET = "vastu-plans";
export function planMime(bytes: Uint8Array): "image/png" | "image/jpeg" | null {
  if (bytes.length < 12 || bytes.length > VASTU_MAX_PLAN_BYTES) return null;
  if (
    [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v) &&
    [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130].every(
      (v, i) => bytes[bytes.length - 12 + i] === v,
    )
  )
    return "image/png";
  if (
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255 &&
    bytes[bytes.length - 2] === 255 &&
    bytes[bytes.length - 1] === 217
  )
    return "image/jpeg";
  return null;
}
export function planInvitationToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
export async function planHash(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A missed scanner/retention run closes intake until a successful run returns. */
export async function vastuScannerReady(creds: SupabaseCreds): Promise<boolean> {
  const cutoff = encodeURIComponent(new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());
  try {
    const response = await rest(
      creds,
      `audit_log?action=eq.vastu.scan.heartbeat&created_at=gt.${cutoff}&select=id&limit=1`,
    );
    return response.ok && ((await response.json()) as unknown[]).length === 1;
  } catch {
    return false;
  }
}

export async function eligibleVastuExpert(
  creds: SupabaseCreds,
  expertId: string,
  propertyType: string,
): Promise<boolean> {
  const now = encodeURIComponent(new Date().toISOString());
  try {
    const response = await rest(
      creds,
      `vastu_expert_assignments?expert_id=eq.${encodeURIComponent(expertId)}&property_type=eq.${encodeURIComponent(propertyType)}&eligible=eq.true&or=(expires_at.is.null,expires_at.gt.${now})&select=expert_id&limit=1`,
    );
    return response.ok && ((await response.json()) as unknown[]).length === 1;
  } catch {
    return false;
  }
}

/** Intake requires an active inbox assignee; private expert review is a separate workflow. */
export async function hasAssignedPlanStaff(
  creds: SupabaseCreds,
  requestId: string,
): Promise<boolean> {
  try {
    const response = await rest(
      creds,
      `consultation_requests?id=eq.${encodeURIComponent(requestId)}&select=assignee_id,vastu_details&limit=1`,
    );
    if (!response.ok) return false;
    const [record] = (await response.json()) as Array<{
      assignee_id?: unknown;
      vastu_details?: { property_type?: unknown };
    }>;
    const staffId = record?.assignee_id,
      propertyType = record?.vastu_details?.property_type;
    return (
      typeof staffId === "string" &&
      typeof propertyType === "string" &&
      (await fetchNotifiableAdmins(creds)).some((staff) => staff.user_id === staffId)
    );
  } catch {
    return false;
  }
}
