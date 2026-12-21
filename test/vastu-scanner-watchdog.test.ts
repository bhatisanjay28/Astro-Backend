import { afterEach, describe, expect, it, mock } from "bun:test";
import { runVastuScannerWatchdog } from "../src/lib/vastu-scanner-watchdog";

const originalFetch = globalThis.fetch;
const now = Date.parse("2026-12-21T12:00:00Z");
const env = {
  ENV: "production",
  VASTU_UPLOADS_ENABLED: "true",
  SUPABASE_URL: "https://fixture.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "fixture-service-key",
  VASTU_SCANNER_GITHUB_TOKEN: "fixture-actions-key",
};

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function responses(...results: Response[]) {
  const mockedFetch = mock(async (_url: string | URL | Request, _init?: RequestInit) => {
    const result = results.shift();
    if (!result) throw new Error("Unexpected request");
    return result;
  });
  globalThis.fetch = mockedFetch as unknown as typeof fetch;
  return mockedFetch;
}

describe("production scanner watchdog", () => {
  it("does not dispatch when maintenance is recent", async () => {
    const fetcher = responses(Response.json([{ id: "heartbeat" }]));
    await runVastuScannerWatchdog(env, now);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("2026-12-21T11%3A30%3A00.000Z");
  });

  it("dispatches stale maintenance independently of the GitHub schedule", async () => {
    const fetcher = responses(
      Response.json([]),
      Response.json({ workflow_runs: [] }),
      new Response(null, { status: 204 }),
    );
    await runVastuScannerWatchdog(env, now);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(String(fetcher.mock.calls[2]?.[0])).toEndWith("vastu-scan.yml/dispatches");
    expect(fetcher.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ ref: "main" }));
    expect(new Headers(fetcher.mock.calls[2]?.[1]?.headers).get("Authorization")).toBe(
      "Bearer fixture-actions-key",
    );
    expect(new Headers(fetcher.mock.calls[1]?.[1]?.headers).get("Authorization")).toBe(
      "Bearer fixture-actions-key",
    );
  });

  it("does not queue duplicates while a recent scan is pending or running", async () => {
    const fetcher = responses(
      Response.json([]),
      Response.json({
        workflow_runs: [{ status: "in_progress", created_at: "2026-12-21T11:50:00Z" }],
      }),
    );
    await runVastuScannerWatchdog(env, now);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("retries a completed failure or an abandoned older run", async () => {
    const fetcher = responses(
      Response.json([]),
      Response.json({
        workflow_runs: [
          { status: "completed", created_at: "2026-12-21T11:45:00Z" },
          { status: "queued", created_at: "2026-12-21T10:50:00Z" },
        ],
      }),
      new Response(null, { status: 204 }),
    );
    await runVastuScannerWatchdog(env, now);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("does not dispatch or fake a heartbeat when a dependency is unavailable", async () => {
    const fetcher = responses(new Response(null, { status: 503 }));
    await expect(runVastuScannerWatchdog(env, now)).rejects.toThrow("heartbeat query failed (503)");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("reports workflow API failures without leaking credentials", async () => {
    const fetcher = responses(
      Response.json([]),
      Response.json({ workflow_runs: [] }),
      new Response(null, { status: 403 }),
    );
    await expect(runVastuScannerWatchdog(env, now)).rejects.toThrow("dispatch failed (403)");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("skips development and disabled uploads", async () => {
    const fetcher = responses();
    await runVastuScannerWatchdog({ ...env, ENV: "development" }, now);
    await runVastuScannerWatchdog({ ...env, VASTU_UPLOADS_ENABLED: "false" }, now);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
