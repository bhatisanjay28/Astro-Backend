import { Hono } from "hono";
import { cors } from "hono/cors";
import type { AppEnv } from "./env";
import { panchangEdgeCache } from "./lib/panchang-edge-cache";
import { publicGetRateLimitExceeded, rateLimitExceeded } from "./lib/rate-limit";
import { apiRoute } from "./routes/api";
import { healthRoute } from "./routes/health";
import { v1Route } from "./routes/v1";
import { adminRoute } from "./routes/v1/admin";
import { authRoute } from "./routes/v1/auth";
import { blogRoute } from "./routes/v1/blog";
import { calculatorsRoute } from "./routes/v1/calculators";
import { calculatorsQuickRoute } from "./routes/v1/calculators-quick";
import { citiesRoute } from "./routes/v1/cities";
import { compatibilityRoute } from "./routes/v1/compatibility";
import { contentRoute } from "./routes/v1/content";
import { directoryRoute } from "./routes/v1/directory";
import { horoscopeRoute } from "./routes/v1/horoscope";
import { kundliRoute } from "./routes/v1/kundli";
import { learnRoute } from "./routes/v1/learn";
import { matchRoute } from "./routes/v1/match";
import { muhuratRoute } from "./routes/v1/muhurat";
import { newsletterRoute } from "./routes/v1/newsletter";
import { panchangRoute } from "./routes/v1/panchang";
import { placesRoute } from "./routes/v1/places";
import { requestsRoute } from "./routes/v1/requests";
import { settingsRoute } from "./routes/v1/settings";
import { transitRoute } from "./routes/v1/transit";
import { vastuRoute } from "./routes/v1/vastu";
import { vastuUploadRoute } from "./routes/v1/vastu-upload";

const app = new Hono<AppEnv>();

/**
 * CORS: production site origins only. Local Bun enables its own loopback
 * frontend. Authenticated editors retain the write methods their API needs.
 */
const PROD_ORIGINS = new Set(["https://vyotish.com", "https://www.vyotish.com"]);
const LOCAL_ORIGIN_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const allowedOrigin = (origin: string, allowLocalDev: boolean): boolean =>
  PROD_ORIGINS.has(origin) || (allowLocalDev && LOCAL_ORIGIN_PATTERN.test(origin));

app.use("/api/*", async (c, next) => {
  const allowLocalDev = c.env?.ALLOW_LOCALHOST_CORS === "true";
  return cors({
    origin: (origin) => (allowedOrigin(origin, allowLocalDev) ? origin : null),
    allowMethods: c.req.path.startsWith("/api/v1/admin/")
      ? ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
      : ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "X-Vastu-Consent"],
    exposeHeaders: ["X-RateLimit-Limit", "X-RateLimit-Window", "Retry-After", "Server-Timing"],
  })(c, next);
});

/**
 * Security headers on every API response (Epic 7.2, PRD §14). The API never
 * frames anything, so X-Frame-Options DENY is safe; the TLS termination is
 * Cloudflare's, which already enforces HTTPS on the workers.dev/vyotish.com.
 */
app.use("/api/*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});

/** DB-backed public GET endpoint groups covered by PUBLIC_GET_RATE_LIMIT (AUD-016). */
const PUBLIC_GET_GROUPS: ReadonlyArray<readonly [string, string]> = [
  ["/api/v1/horoscope", "horoscope"],
  ["/api/v1/blog", "blog"],
  ["/api/v1/cities", "cities"],
  ["/api/v1/compatibility", "compatibility"],
  ["/api/v1/learn", "learn"],
  ["/api/v1/content", "content"],
  ["/api/v1/settings", "settings"],
  ["/api/v1/vastu", "vastu"],
  ["/api/v1/transit", "transit"],
  ["/api/v1/astrologers", "directory"],
  ["/api/v1/pujas", "directory"],
  ["/api/v1/festivals", "directory"],
];

function publicGetGroup(method: string, path: string): string | null {
  if (method !== "GET") return null;
  for (const [prefix, group] of PUBLIC_GET_GROUPS) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return group;
  }
  return null;
}

/**
 * Edge + per-isolate rate limiting across calculation routes, DB-backed public
 * GET groups (AUD-016), and abuse-prone POST endpoints (Epic 7.2).
 */
app.use("/api/*", async (c, next) => {
  const ip = c.req.header("cf-connecting-ip") ?? "local";
  const path = c.req.path.replace(/\/+$/, "");
  const envObj = (c.env ?? {}) as Record<string, unknown>;
  const calculation =
    /^(?:\/api\/v1\/(?:panchang(?:\/month)?|kundli(?:\/match)?|muhurat\/[^/]+|calculators\/[^/]+|vastu\/(?:direction|evaluate)))$/.test(
      path,
    );
  const limiter = c.env?.CALCULATION_RATE_LIMIT;
  let edgeLimited = false;
  if (calculation && limiter && !c.env?.RATE_LIMIT_DISABLED) {
    // These values describe the CALCULATION_RATE_LIMIT binding in wrangler.jsonc.
    c.header("X-RateLimit-Limit", "60");
    c.header("X-RateLimit-Window", "60");
    edgeLimited = !(await limiter.limit({ key: `${path}:${ip}` })).success;
  }
  const getGroup = !calculation ? publicGetGroup(c.req.method, path) : null;
  if (getGroup && !c.env?.RATE_LIMIT_DISABLED) {
    const publicLimiter = c.env?.PUBLIC_GET_RATE_LIMIT;
    if (publicLimiter) {
      // Matches PUBLIC_GET_RATE_LIMIT in wrangler.jsonc (240 req / 60s per group).
      c.header("X-RateLimit-Limit", "240");
      c.header("X-RateLimit-Window", "60");
      edgeLimited = !(await publicLimiter.limit({ key: `${getGroup}:${ip}` })).success;
    } else {
      edgeLimited = publicGetRateLimitExceeded(getGroup, ip, envObj);
    }
  }
  if (edgeLimited || rateLimitExceeded(path, ip, envObj)) {
    c.header("Retry-After", "60");
    c.header("Cache-Control", "no-store");
    return c.json(
      { error: { code: "rate_limited", message: "Too many requests — try again in a minute." } },
      429,
    );
  }
  await next();
});

app.get("/api/v1/panchang", panchangEdgeCache);
app.get("/api/v1/panchang/month", panchangEdgeCache);

app.route("/", healthRoute);
app.route("/", apiRoute);
app.route("/api/v1", v1Route);
app.route("/api/v1", panchangRoute);
app.route("/api/v1", muhuratRoute);
app.route("/api/v1", kundliRoute);
app.route("/api/v1", matchRoute);
app.route("/api/v1", calculatorsRoute);
app.route("/api/v1", calculatorsQuickRoute);
app.route("/api/v1", horoscopeRoute);
app.route("/api/v1", newsletterRoute);
app.route("/api/v1", citiesRoute);
app.route("/api/v1", compatibilityRoute);
app.route("/api/v1", contentRoute);
app.route("/api/v1", transitRoute);
app.route("/api/v1", settingsRoute);
app.route("/api/v1", directoryRoute);
app.route("/api/v1", requestsRoute);
app.route("/api/v1", authRoute);
app.route("/api/v1", blogRoute);
app.route("/api/v1", learnRoute);
app.route("/api/v1", placesRoute);
app.route("/api/v1", adminRoute);
app.route("/api/v1", vastuUploadRoute);
app.route("/api/v1", vastuRoute);

/**
 * Contract v1 (docs/plan/epics.md): success `{ data, meta? }`;
 * error `{ error: { code, message, details? } }` with correct HTTP status.
 */
app.notFound((c) =>
  c.json(
    {
      error: {
        code: "not_found",
        message: `No route for ${c.req.method} ${c.req.path}`,
      },
    },
    404,
  ),
);

app.onError((err, c) => {
  // Never leak internals/secrets to clients (PRD §14); log details server-side.
  console.error(`[error] ${c.req.method} ${c.req.path}:`, err);
  return c.json(
    {
      error: {
        code: "internal_error",
        message: "Something went wrong. Please try again.",
      },
    },
    500,
  );
});

export default app;
