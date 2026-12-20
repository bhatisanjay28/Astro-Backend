/** Vastu plan retention sweep. Dry-run by default; execute only through the
 * approved backend maintenance workflow with VASTU_RETENTION_EXECUTE=true.
 * Never print object keys, request IDs, tokens or client details.
 */
import { rest, storage } from "../src/lib/supabase";
import { VASTU_PLAN_BUCKET } from "../src/lib/vastu-upload";

const url = process.env.SUPABASE_URL,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Missing backend credentials.");
const creds = { url: url.replace(/\/$/, ""), key };
const now = encodeURIComponent(new Date().toISOString());
const resp = await rest(
  creds,
  `vastu_plan_uploads?state=neq.deleted&or=(retention_until.lt.${now},and(state.eq.invited,expires_at.lt.${now}),and(state.eq.uploading,expires_at.lt.${now}))&select=id,object_key,state&limit=100`,
);
if (!resp.ok) throw new Error("Retention candidates could not be loaded.");
const rows = (await resp.json()) as Array<{ id: string; object_key: string; state: string }>;
console.log(`Vastu retention candidates: ${rows.length}`);
if (process.env.VASTU_RETENTION_EXECUTE === "true") {
  let deleted = 0,
    failed = 0;
  for (const row of rows) {
    const lock = await rest(
      creds,
      `vastu_plan_uploads?id=eq.${row.id}&state=eq.${encodeURIComponent(row.state)}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ state: "rejected" }),
      },
    ).catch(() => null);
    if (!lock?.ok || !((await lock.json()) as unknown[]).length) {
      failed++;
      continue;
    }
    const removal = await storage(creds, `object/${VASTU_PLAN_BUCKET}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: [row.object_key] }),
    }).catch(() => null);
    if (!removal?.ok) {
      failed++;
      continue;
    }
    const final = await rest(creds, `vastu_plan_uploads?id=eq.${row.id}&state=eq.rejected`, {
      method: "PATCH",
      body: JSON.stringify({ state: "deleted" }),
    }).catch(() => null);
    if (final?.ok) deleted++;
    else failed++;
  }
  console.log(`Vastu retention: ${deleted} deleted, ${failed} failed (retry required)`);
  if (failed) process.exitCode = 1;
}
