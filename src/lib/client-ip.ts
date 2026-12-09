/**
 * Client IP for rate-limit keys (AUD-036). `cf-connecting-ip` is set by
 * Cloudflare at the edge and cannot be spoofed by callers; `x-forwarded-for`
 * is attacker-controllable. In production a missing cf header therefore
 * resolves to "unknown" — never to a spoofable value. Dev keeps the xff
 * fallback so local `wrangler dev` and the test harness still vary clients.
 */
export function clientIp(
  header: (name: string) => string | undefined,
  env?: { ENV?: string },
): string {
  const cf = header("cf-connecting-ip");
  if (cf) return cf;
  if (env?.ENV === "production") return "unknown";
  return header("x-forwarded-for") ?? "unknown";
}
