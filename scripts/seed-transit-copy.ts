import { readFileSync } from "node:fs";
import { supabaseCreds, rest } from "../src/lib/supabase";

const lib = JSON.parse(readFileSync("../../_bmad-output/transit/09-content-library-en-hi.json", "utf8"));

async function main() {
  const creds = supabaseCreds({ env: { SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY } });
  if (!creds) throw new Error("missing creds");
  const entries = Object.entries(lib.interpretation || {}).concat(Object.entries(lib.templates || {}), Object.entries(lib.ui || {}));
  const rows = entries.map(([key, v]: any) => ({ copy_key: key, family: key.split(".")[1] || "ui", placeholders: [] }));
  // upsert library keys
  await rest(creds, "transit_copy_library", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(rows) });
  console.log("seeded", rows.length, "keys");
}

main().catch((e) => { console.error(e); process.exit(1); });
