import { rest, type SupabaseCreds } from "./supabase";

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
