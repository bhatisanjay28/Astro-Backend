import { afterEach, describe, expect, it, mock } from "bun:test";
import app from "../src/app";
import { sha256Hex } from "../src/lib/audit";
import { clientIp } from "../src/lib/client-ip";

/**
 * Audit fix batch 3 pins:
 * - AUD-027/044: auth login (success + failure) audits store the attempted
 *   email as `email_sha256` — never raw.
 * - AUD-034: malformed JSON bodies on all four auth routes answer 400
 *   validation_error ("Body must be JSON") with no downstream calls.
 * - AUD-036: `clientIp` drops the attacker-controllable x-forwarded-for
 *   fallback in production.
 */

const BINDINGS = {
  SUPABASE_URL: "https://fake-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
  RATE_LIMIT_DISABLED: "1",
};

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

type Handler = (url: string, init?: RequestInit) => Response | undefined;

function mockFetch(handler: Handler) {
  globalThis.fetch = mock(async (input: unknown, init?: RequestInit) => {
    return handler(String(input), init ?? {}) ?? json({ unmocked: String(input) }, 599);
  }) as unknown as typeof fetch;
}

type AuditRow = { action?: string; details?: Record<string, unknown> | null };

function captureAudits(rows: AuditRow[]): Handler {
  return (url, init) => {
    if (url.includes("/rest/v1/audit_log")) {
      rows.push(JSON.parse(String(init?.body ?? "{}")) as AuditRow);
      return json([], 201);
    }
    return undefined;
  };
}

const post = (path: string, body: string) =>
  app.request(
    path,
    { method: "POST", headers: { "content-type": "application/json" }, body },
    BINDINGS as never,
  );

describe("AUD-027/044 — auth audits hash attempted emails", () => {
  it("login_failed stores email_sha256, never raw email", async () => {
    const rows: AuditRow[] = [];
    mockFetch((url, init) => {
      if (url.includes("/auth/v1/token?grant_type=password")) {
        return json({ msg: "Invalid login credentials" }, 400);
      }
      return captureAudits(rows)(url, init);
    });

    const res = await post(
      "/api/v1/auth/login",
      JSON.stringify({ email: "  Admin@Vyotish.COM ", password: "wrong-pass" }),
    );
    expect(res.status).toBe(401);
    await res.json();

    expect(rows).toHaveLength(1);
    expect(rows[0]?.action).toBe("auth.login_failed");
    expect(rows[0]?.details?.email).toBeUndefined();
    expect(rows[0]?.details?.email_sha256).toBe(await sha256Hex("admin@vyotish.com"));
  });

  it("successful login stores email_sha256, never raw email", async () => {
    const rows: AuditRow[] = [];
    mockFetch((url, init) => {
      if (url.includes("/auth/v1/token?grant_type=password")) {
        return json(
          { access_token: "a.b.c", refresh_token: "r", expires_in: 3600, user: { id: "u1" } },
          200,
        );
      }
      return captureAudits(rows)(url, init);
    });

    const res = await post(
      "/api/v1/auth/login",
      JSON.stringify({ email: "Owner@vyotish.com", password: "correct-horse" }),
    );
    expect(res.status).toBe(200);
    await res.json();

    expect(rows).toHaveLength(1);
    expect(rows[0]?.action).toBe("auth.login");
    expect(rows[0]?.details?.email).toBeUndefined();
    expect(rows[0]?.details?.email_sha256).toBe(await sha256Hex("owner@vyotish.com"));
  });
});

describe("AUD-034 — auth routes reject malformed JSON bodies", () => {
  const paths = [
    "/api/v1/auth/login",
    "/api/v1/auth/logout",
    "/api/v1/auth/change-password",
    "/api/v1/auth/refresh",
  ];

  for (const path of paths) {
    it(`400 on non-JSON body for ${path}`, async () => {
      let downstream = 0;
      mockFetch((url) => {
        if (url.includes("/auth/v1/")) downstream += 1;
        return json({ ok: true });
      });
      const res = await post(path, "this is not json{");
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe("validation_error");
      expect(body.error.message).toBe("Body must be JSON");
      expect(downstream).toBe(0);
    });
  }
});

describe("AUD-036 — clientIp drops x-forwarded-for in production", () => {
  const header = (headers: Record<string, string>) => (name: string) => headers[name];

  it("cf-connecting-ip wins whenever present", () => {
    expect(
      clientIp(header({ "cf-connecting-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9" }), {
        ENV: "production",
      }),
    ).toBe("1.2.3.4");
    expect(clientIp(header({ "cf-connecting-ip": "1.2.3.4" }))).toBe("1.2.3.4");
  });

  it("production: no cf header → unknown, xff ignored", () => {
    expect(clientIp(header({ "x-forwarded-for": "9.9.9.9" }), { ENV: "production" })).toBe(
      "unknown",
    );
    expect(clientIp(header({}), { ENV: "production" })).toBe("unknown");
  });

  it("dev keeps the x-forwarded-for fallback for local harnesses", () => {
    expect(clientIp(header({ "x-forwarded-for": "10.0.0.7" }))).toBe("10.0.0.7");
    expect(clientIp(header({ "x-forwarded-for": "10.0.0.7" }), { ENV: "development" })).toBe(
      "10.0.0.7",
    );
  });
});
