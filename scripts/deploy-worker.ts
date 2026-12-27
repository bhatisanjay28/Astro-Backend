/**
 * Deploy the Worker, then verify the result instead of trusting one API call.
 *
 * Cloudflare's deployments endpoint sometimes answers HTTP 500 "code 10013"
 * after the new version was already uploaded (seen 2026-12-15). wrangler then
 * exits 1, although the deployment may or may not have been created. This
 * script retries and, after every attempt, asks the API whether the version
 * this run uploaded is the one serving all traffic. A run that failed before
 * it uploaded anything can therefore never pass as a successful deploy.
 *
 *   bun scripts/deploy-worker.ts           deploy (CI; needs CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID)
 *   bun scripts/deploy-worker.ts --check   only report whether the newest version is live
 */

const SCRIPT = "astro-backend";
/** Deploy attempts: the first failure is usually enough for a retry to succeed. */
const ATTEMPTS = 4;
const RETRY_DELAY_SECONDS = 15;
/** The deployments list can lag a moment behind a successful deploy. */
const CONFIRM_POLLS = 6;
const CONFIRM_DELAY_SECONDS = 5;
/** wrangler prints this once its deploy call returned. */
const VERSION_ID = /Current Version ID:\s*([0-9a-f-]{36})/i;

interface CfEnvelope<T> {
  success: boolean;
  result: T;
}
interface VersionList {
  items?: Array<{ id: string }>;
}
interface VersionRef {
  version_id: string;
  percentage: number;
}
interface DeploymentList {
  deployments?: Array<{ versions?: VersionRef[] }>;
}

/** True when `versionId` serves 100 % of traffic in the newest deployment. */
export function versionIsLive(deployments: DeploymentList, versionId: string | null): boolean {
  if (!versionId) return false;
  return (deployments.deployments?.[0]?.versions ?? []).some(
    (version) => version.version_id === versionId && version.percentage === 100,
  );
}

/**
 * Used when wrangler did not report a version id (its deploy call failed): a
 * version other than the one live before the attempt must be serving — so a
 * failure before the upload, such as a bundling error, never passes. Without
 * the previous id there is nothing to compare with, so this never claims live.
 */
export function newVersionIsLive(
  versions: VersionList,
  deployments: DeploymentList,
  previous: string | null,
): boolean {
  const newest = versions.items?.[0]?.id;
  if (!newest || !previous || newest === previous) return false;
  return versionIsLive(deployments, newest);
}

const { CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID } = process.env;

/** `null` when the endpoint cannot be read — the caller then trusts wrangler's exit code. */
async function get<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/workers/scripts/${SCRIPT}/${path}`,
      {
        headers: { Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}` },
        signal: AbortSignal.timeout(30_000),
      },
    );
    const body = (await response.json()) as CfEnvelope<T>;
    return body.success ? body.result : null;
  } catch {
    return null;
  }
}

async function newestVersionId(): Promise<string | null> {
  return (await get<VersionList>("versions?per_page=1"))?.items?.[0]?.id ?? null;
}

/** `true` / `false` when verified, `null` when the lists are unreadable. */
async function readState(
  uploaded: string | null,
  previous: string | null,
): Promise<boolean | null> {
  const deployments = await get<DeploymentList>("deployments");
  if (!deployments) return null;
  if (uploaded) return versionIsLive(deployments, uploaded);
  if (!previous) return null;
  const versions = await get<VersionList>("versions?per_page=1");
  return versions ? newVersionIsLive(versions, deployments, previous) : null;
}

async function confirmLive(
  uploaded: string | null,
  previous: string | null,
): Promise<boolean | null> {
  let state: boolean | null = null;
  for (let poll = 0; poll < CONFIRM_POLLS; poll++) {
    if (poll > 0) await Bun.sleep(CONFIRM_DELAY_SECONDS * 1000);
    state = await readState(uploaded, previous);
    if (state !== false) break;
  }
  return state;
}

/** Runs wrangler with its output echoed live and collected. */
async function runWrangler(): Promise<{ exitCode: number; output: string }> {
  const publicGochar = process.env.GOCHAR_PUBLIC_ENABLED === "true" ? "true" : "false";
  const automaticGochar = process.env.GOCHAR_AUTOMATION_ENABLED === "true" ? "true" : "false";
  const proc = Bun.spawn(["bunx", "wrangler", "deploy", "--var", "ENV:production", "--var", `GOCHAR_PUBLIC_ENABLED:${publicGochar}`, "--var", `GOCHAR_AUTOMATION_ENABLED:${automaticGochar}`], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const decoder = new TextDecoder();
  let output = "";
  const echo = async (stream: ReadableStream<Uint8Array>, write: (text: string) => void) => {
    for await (const chunk of stream) {
      const text = decoder.decode(chunk, { stream: true });
      output += text;
      write(text);
    }
  };
  await Promise.all([
    echo(proc.stdout, (text) => process.stdout.write(text)),
    echo(proc.stderr, (text) => process.stderr.write(text)),
  ]);
  return { exitCode: await proc.exited, output };
}

if (import.meta.main) {
  if (!CLOUDFLARE_API_TOKEN || !CLOUDFLARE_ACCOUNT_ID) {
    throw new Error("Deploying requires CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID");
  }
  if (process.argv.includes("--check")) {
    const newest = await newestVersionId();
    const deployments = await get<DeploymentList>("deployments");
    const live = deployments ? versionIsLive(deployments, newest) : null;
    console.log(
      live === null
        ? "deployments list unreadable"
        : `newest version ${newest ?? "(none)"} is ${live ? "" : "NOT "}live`,
    );
    process.exit(live ? 0 : 1);
  }
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const previous = await newestVersionId();
    const { exitCode, output } = await runWrangler();
    const uploaded = VERSION_ID.exec(output)?.[1] ?? null;
    const live = await confirmLive(uploaded, previous);
    if (live) {
      console.log(
        `Deployed: version ${uploaded ?? "(newest)"} serves 100 % of traffic (attempt ${attempt}, wrangler exit ${exitCode}).`,
      );
      process.exit(0);
    }
    if (live === null && exitCode === 0) {
      console.log("wrangler exited 0; the deployments list could not be read to confirm it.");
      process.exit(0);
    }
    if (attempt < ATTEMPTS) {
      console.warn(
        `Attempt ${attempt}: wrangler exited ${exitCode}; retrying in ${RETRY_DELAY_SECONDS}s.`,
      );
      await Bun.sleep(RETRY_DELAY_SECONDS * 1000);
    }
  }
  console.error(
    `Deploy failed after ${ATTEMPTS} attempts: the uploaded version is not serving traffic.`,
  );
  process.exit(1);
}
