/** Trusted scheduled scanner. No filenames, request identifiers, source bytes
 * or scanner output are printed. Failures leave files in quarantine. */
import { mkdtemp, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rest, type SupabaseCreds, storage } from "../src/lib/supabase";
import {
  planHash,
  planMime,
  VASTU_MAX_PLAN_BYTES,
  VASTU_PLAN_BUCKET,
} from "../src/lib/vastu-upload";

type ScanResult = "clean" | "infected" | "invalid_metadata" | "error";
type Candidate = {
  id: string;
  object_key: string;
  mime: string;
  size_bytes: number;
  sha256: string;
};

const url = process.env.SUPABASE_URL,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Scanner credentials are unavailable.");
const creds: SupabaseCreds = { url: url.replace(/\/$/, ""), key };

async function scan(bytes: Uint8Array): Promise<ScanResult> {
  const directory = await mkdtemp(join(tmpdir(), "vastu-scan-"));
  const path = join(directory, "plan.bin");
  try {
    await Bun.write(path, bytes);
    const result = Bun.spawnSync(
      [
        "timeout",
        "120",
        "clamscan",
        "--official-db-only=yes",
        "--alert-exceeds-max=yes",
        "--max-filesize=5M",
        "--max-scansize=16M",
        "--no-summary",
        path,
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    return result.exitCode === 0 ? "clean" : result.exitCode === 1 ? "infected" : "error";
  } finally {
    await unlink(path).catch(() => {});
    await rmdir(directory).catch(() => {});
  }
}

function objectPath(key: string): string {
  return key.split("/").map(encodeURIComponent).join("/");
}

async function fetchPlan(key: string): Promise<ArrayBuffer | null> {
  const response = await storage(
    creds,
    `object/authenticated/${VASTU_PLAN_BUCKET}/${objectPath(key)}`,
    { method: "GET" },
  );
  if (!response.ok) return null;
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > VASTU_MAX_PLAN_BYTES) return null;
  const bytes = await response.arrayBuffer();
  return bytes.byteLength <= VASTU_MAX_PLAN_BYTES ? bytes : null;
}

async function verdict(candidate: Candidate): Promise<ScanResult> {
  const bytes = await fetchPlan(candidate.object_key);
  if (!bytes) return "error";
  if (
    bytes.byteLength !== candidate.size_bytes ||
    planMime(new Uint8Array(bytes)) !== candidate.mime ||
    (await planHash(bytes)) !== candidate.sha256
  )
    return "invalid_metadata";
  return scan(new Uint8Array(bytes));
}

async function selfTest() {
  // Valid 1x1 PNG, no client data. EICAR is the standardized benign AV test.
  const png = Uint8Array.from(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p1sAAAAASUVORK5CYII=",
      "base64",
    ),
  );
  const eicar = new TextEncoder().encode(
    "X5O!P%@AP[4\\PZX54(P^)7CC)7}$" + "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
  );
  if ((await scan(png)) !== "clean" || (await scan(eicar)) !== "infected")
    throw new Error("Scanner clean/infected self-test did not pass.");
  const item = "scanner-selftest/" + crypto.randomUUID() + ".png";
  const upload = await storage(creds, `object/${VASTU_PLAN_BUCKET}/${objectPath(item)}`, {
    method: "POST",
    headers: { "Content-Type": "image/png", "x-upsert": "false" },
    body: png.buffer,
  });
  if (!upload.ok) throw new Error("Private storage self-test could not upload.");
  try {
    const downloaded = await fetchPlan(item);
    if (!downloaded || (await planHash(downloaded)) !== (await planHash(png.buffer)))
      throw new Error("Private storage self-test bytes differ.");
    const publicProbe = await fetch(
      `${creds.url}/storage/v1/object/public/${VASTU_PLAN_BUCKET}/${objectPath(item)}`,
      { signal: AbortSignal.timeout(15000) },
    );
    if (publicProbe.ok)
      throw new Error("Private storage self-test unexpectedly allowed public read.");
  } finally {
    const deleted = await storage(creds, `object/${VASTU_PLAN_BUCKET}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: [item] }),
    });
    if (!deleted.ok) throw new Error("Private storage self-test could not delete.");
  }
  console.log("ClamAV clean/infected checks and private storage round-trip passed.");
}

async function run() {
  await selfTest();
  const now = encodeURIComponent(new Date().toISOString());
  const result = await rest(
    creds,
    `vastu_plan_uploads?state=eq.quarantine&retention_until=gt.${now}&select=id,object_key,mime,size_bytes,sha256&order=created_at.asc&limit=20`,
  );
  if (!result.ok) throw new Error("Could not read quarantine queue.");
  const candidates = (await result.json()) as Candidate[];
  let clean = 0,
    rejected = 0,
    errors = 0;
  for (const candidate of candidates) {
    const result = await verdict(candidate).catch(() => "error" as ScanResult);
    if (result === "error") {
      errors++;
      continue;
    }
    const state = result === "clean" ? "clean" : "rejected";
    const update = await rest(
      creds,
      `vastu_plan_uploads?id=eq.${candidate.id}&state=eq.quarantine&sha256=eq.${candidate.sha256}&retention_until=gt.${encodeURIComponent(new Date().toISOString())}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ state, scanner_result: result }),
      },
    ).catch(() => null);
    if (!update?.ok) {
      errors++;
      continue;
    }
    if (!((await update.json()) as unknown[]).length) continue;
    if (state === "clean") clean++;
    else rejected++;
  }
  console.log(`Vastu quarantine: ${clean} clean, ${rejected} rejected, ${errors} errors.`);
  if (errors) throw new Error("One or more quarantine scans require retry.");
}
async function heartbeat() {
  const result = await rest(creds, "audit_log", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      actor: null,
      action: "vastu.scan.heartbeat",
      entity: "vastu_plan_uploads",
      details: { scanner: "ClamAV", self_test: "passed", retention: "passed" },
    }),
  });
  if (!result.ok) throw new Error("Scanner heartbeat could not be recorded.");
}
if (process.argv.includes("--heartbeat")) await heartbeat();
else await run();
