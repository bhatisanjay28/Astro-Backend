import { ensureCurrentAndNext } from "../src/transit/ensure";
const year = process.env.GOCHAR_YEAR ? Number(process.env.GOCHAR_YEAR) : undefined;
const requestKey =
  process.env.GOCHAR_REQUEST_KEY ||
  [process.env.GITHUB_RUN_ID, process.env.GITHUB_RUN_ATTEMPT].filter(Boolean).join(":") ||
  crypto.randomUUID();
const result = await ensureCurrentAndNext(process.env, {
  year,
  publish:
    (!year && !process.env.GOCHAR_REQUEST_KEY && process.env.GOCHAR_AUTOPUBLISH === "true") ||
    process.env.GOCHAR_MANUAL_PUBLISH === "true",
  requestKey,
  trigger: process.env.GOCHAR_REQUEST_KEY ? "admin" : "cron",
  force: !!year,
});
console.log(JSON.stringify(result));
if (result.blocked.length) process.exitCode = 1;
