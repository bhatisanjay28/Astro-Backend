/**
 * Free-text search terms fed into PostgREST `ilike.*…*` filters —
 * inbox-style sanitisation shared across admin and public lists (phase-3
 * review P2, AUD-020): operator/wildcard characters `( ) * , \ %` would
 * otherwise change filter semantics or amplify pattern scans
 * (encodeURIComponent does not escape them), and the length cap keeps long
 * probes out of the query string.
 */
export function safeQuery(raw: string | undefined): string {
  let clean = "";
  for (const ch of raw ?? "") {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 32 && code !== 127) clean += ch;
  }
  return clean
    .replace(/[(),*\\%]/g, " ")
    .trim()
    .slice(0, 80);
}
