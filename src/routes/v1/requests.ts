/**
 * POST /api/v1/requests/consultation and POST /api/v1/requests/puja —
 * Epic 5.2/5.3 booking-request endpoints. Anon inserts into the
 * consultation_requests / puja_requests tables (RLS: anon can insert own).
 * Phone/email validation + same-isolate throttle + Turnstile bot check
 * (admin brief; skipped while TURNSTILE_SECRET_KEY is unset). After a saved
 * insert, S29's inbox hook notifies staff and (when site_settings
 * inbox.auto_assignment is enabled) round-robin assigns the new request —
 * best-effort via waitUntil, never part of the visitor's response.
 */
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { clientIp } from "../../lib/client-ip";
import { onNewPublicRequest } from "../../lib/inbox-notify";
import { parseValidatedPhone } from "../../lib/phone";
import { fetchWithTimeout, supabaseCreds } from "../../lib/supabase";
import { captchaRequired, verifyTurnstile } from "../../lib/turnstile";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_MESSAGE_LEN = 2000;

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const recent = new Map<string, number[]>();

function throttled(ip: string): boolean {
  const now = Date.now();
  const hits = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) return true;
  hits.push(now);
  recent.set(ip, hits);
  if (recent.size > 5000) {
    for (const [k, v] of recent) {
      if (v.every((t) => now - t >= WINDOW_MS)) recent.delete(k);
    }
  }
  return false;
}

interface PersonBody {
  name?: unknown;
  phone?: unknown;
  email?: unknown;
  message?: unknown;
}

function personProblems(body: PersonBody, phone: string | null): string[] {
  const problems: string[] = [];
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (name.length < 2 || name.length > 120) problems.push("name must be 2–120 characters");
  if (!phone) problems.push("phone must be a valid phone number");
  if (email && !EMAIL_RE.test(email)) problems.push("email must be a valid email address");
  if (message.length > MAX_MESSAGE_LEN) {
    problems.push(`message must be ${MAX_MESSAGE_LEN} characters or fewer`);
  }
  return problems;
}

function personFields(body: PersonBody): {
  name: string;
  email: string | null;
  message: string | null;
} {
  return {
    name: (typeof body.name === "string" ? body.name : "").trim(),
    email: typeof body.email === "string" && body.email.trim() ? body.email.trim() : null,
    message: typeof body.message === "string" && body.message.trim() ? body.message.trim() : null,
  };
}

function parseVastuDetails(value: unknown) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.property_type !== "string" ||
    !["residential", "industrial", "office"].includes(v.property_type) ||
    (v.lang !== "en" && v.lang !== "hi") ||
    typeof v.city !== "string" ||
    v.city.trim().length < 2 ||
    v.city.length > 100 ||
    v.privacy_consent !== true ||
    v.notice_version !== "vastu-enquiry-v1"
  )
    return null;
  return {
    property_type: v.property_type,
    city: v.city.trim(),
    lang: v.lang,
    privacy_consent: true,
    notice_version: "vastu-enquiry-v1",
  };
}
export const requestsRoute = new Hono<AppEnv>();

requestsRoute.post("/requests/consultation", async (c) => {
  const ip = clientIp((name) => c.req.header(name), c.env);
  if (!c.env?.RATE_LIMIT_DISABLED && throttled(ip)) {
    return c.json(
      { error: { code: "rate_limited", message: "Too many requests. Try again later." } },
      429,
    );
  }
  let body: PersonBody & {
    turnstile_token?: unknown;
    astrologer_slug?: unknown;
    topic?: unknown;
    preferred_date?: unknown;
    preferred_time?: unknown;
    birth_details_consent?: unknown;
    vastu_details?: unknown;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: { code: "validation_error", message: "Body must be JSON" } }, 400);
  }
  const phone = parseValidatedPhone(body?.phone)?.number ?? null;
  const problems = personProblems(body ?? {}, phone);
  const vastu =
    body?.vastu_details === undefined ? undefined : parseVastuDetails(body.vastu_details);
  if (vastu === null) problems.push("Invalid Vastu property details or missing privacy consent.");
  const topic = vastu
    ? "Vastu consultation"
    : typeof body?.topic === "string"
      ? body.topic.trim()
      : "";
  if (topic.length < 2 || topic.length > 200) problems.push("topic is required (2–200 characters)");
  if (!phone || problems.length > 0) {
    return c.json(
      { error: { code: "validation_error", message: "Validation failed", details: problems } },
      400,
    );
  }
  if (!(await verifyTurnstile(body.turnstile_token, ip, c.env?.TURNSTILE_SECRET_KEY, c.env?.ENV))) {
    return c.json(captchaRequired(), 400);
  }

  const supabaseUrl = c.env?.SUPABASE_URL;
  const serviceKey = c.env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return c.json(
      {
        error: {
          code: "service_unavailable",
          message:
            "Booking requests require backend database credentials, which are not configured yet.",
        },
      },
      503,
    );
  }

  const p = personFields(body);
  let astrologerId: string | null = null;
  if (!vastu && typeof body.astrologer_slug === "string" && body.astrologer_slug.trim()) {
    const res = await fetchWithTimeout(
      `${supabaseUrl}/rest/v1/astrologers?slug=eq.${encodeURIComponent(body.astrologer_slug.trim())}&is_active=eq.true&deleted_at=is.null&select=id`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
    );
    if (res.ok) {
      const rows = (await res.json()) as Array<{ id: string }>;
      astrologerId = rows[0]?.id ?? null;
    }
  }

  const insert = {
    astrologer_id: astrologerId,
    name: p.name,
    phone,
    email: p.email,
    topic,
    preferred_date:
      typeof body.preferred_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.preferred_date)
        ? body.preferred_date
        : null,
    preferred_time:
      typeof body.preferred_time === "string" && body.preferred_time.trim()
        ? body.preferred_time.trim().slice(0, 60)
        : null,
    birth_details: null,
    birth_details_consent: !vastu && body.birth_details_consent === true,
    ...(vastu ? { vastu_details: { ...vastu, consent_at: new Date().toISOString() } } : {}),
    message: p.message,
  };
  const res = await fetchWithTimeout(`${supabaseUrl}/rest/v1/consultation_requests`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(insert),
  });
  if (!res.ok) {
    console.error("[consultation] insert failed:", res.status);
    return c.json(
      {
        error: { code: "internal_error", message: "Could not save the request. Please try again." },
      },
      500,
    );
  }
  const rows = (await res.json()) as Array<{ id: string }>;
  const requestId = rows[0]?.id ?? null;
  if (requestId) {
    const creds = supabaseCreds(c);
    if (creds) {
      // off the response path (Workers keeps it alive via waitUntil; plain
      // Bun/test runtimes fall back to a floating promise — the hook never
      // throws)
      try {
        c.executionCtx.waitUntil(
          onNewPublicRequest(c.env, creds, {
            kind: "consultation",
            requestId,
            requestLabel: topic,
            ...(vastu ? { manualAssignment: true } : {}),
          }),
        );
      } catch {
        void onNewPublicRequest(c.env, creds, {
          kind: "consultation",
          requestId,
          requestLabel: topic,
          ...(vastu ? { manualAssignment: true } : {}),
        });
      }
    }
  }
  return c.json(
    {
      data: {
        id: requestId,
        status: "received",
        note: vastu
          ? "Your Vastu enquiry is saved and available for staff review."
          : "Your consultation request is saved and routed to the admin inbox. Astrologers respond personally — expect contact within 24–48 hours.",
      },
      meta: {
        no_pii:
          "Stored: contact + request only. Birth details are NOT stored (consent flow lands with 6.4).",
      },
    },
    201,
  );
});

requestsRoute.post("/requests/puja", async (c) => {
  const ip = clientIp((name) => c.req.header(name), c.env);
  if (!c.env?.RATE_LIMIT_DISABLED && throttled(ip)) {
    return c.json(
      { error: { code: "rate_limited", message: "Too many requests. Try again later." } },
      429,
    );
  }
  let body: PersonBody & {
    turnstile_token?: unknown;
    puja_slug?: unknown;
    gotra?: unknown;
    date?: unknown;
    location?: unknown;
    language?: unknown;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: { code: "validation_error", message: "Body must be JSON" } }, 400);
  }
  const phone = parseValidatedPhone(body?.phone)?.number ?? null;
  const problems = personProblems(body ?? {}, phone);
  if (!phone || problems.length > 0) {
    return c.json(
      { error: { code: "validation_error", message: "Validation failed", details: problems } },
      400,
    );
  }
  if (!(await verifyTurnstile(body.turnstile_token, ip, c.env?.TURNSTILE_SECRET_KEY, c.env?.ENV))) {
    return c.json(captchaRequired(), 400);
  }

  const supabaseUrl = c.env?.SUPABASE_URL;
  const serviceKey = c.env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return c.json(
      {
        error: {
          code: "service_unavailable",
          message:
            "Booking requests require backend database credentials, which are not configured yet.",
        },
      },
      503,
    );
  }

  const p = personFields(body);
  let pujaId: string | null = null;
  if (typeof body.puja_slug === "string" && body.puja_slug.trim()) {
    const res = await fetchWithTimeout(
      `${supabaseUrl}/rest/v1/pujas?slug=eq.${encodeURIComponent(body.puja_slug.trim())}&is_active=eq.true&deleted_at=is.null&select=id`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
    );
    if (res.ok) {
      const rows = (await res.json()) as Array<{ id: string }>;
      pujaId = rows[0]?.id ?? null;
    }
  }

  const insert = {
    puja_id: pujaId,
    name: p.name,
    gotra:
      typeof body.gotra === "string" && body.gotra.trim() ? body.gotra.trim().slice(0, 80) : null,
    phone,
    email: p.email,
    date: typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null,
    location:
      typeof body.location === "string" && body.location.trim()
        ? body.location.trim().slice(0, 200)
        : null,
    language:
      typeof body.language === "string" && body.language.trim()
        ? body.language.trim().slice(0, 60)
        : null,
    message: p.message,
  };
  const res = await fetchWithTimeout(`${supabaseUrl}/rest/v1/puja_requests`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(insert),
  });
  if (!res.ok) {
    console.error("[puja] insert failed:", res.status);
    return c.json(
      {
        error: { code: "internal_error", message: "Could not save the request. Please try again." },
      },
      500,
    );
  }
  const rows = (await res.json()) as Array<{ id: string }>;
  const requestId = rows[0]?.id ?? null;
  if (requestId) {
    const creds = supabaseCreds(c);
    if (creds) {
      const pujaLabel =
        typeof body.puja_slug === "string" && body.puja_slug.trim()
          ? body.puja_slug.trim()
          : "Puja request";
      try {
        c.executionCtx.waitUntil(
          onNewPublicRequest(c.env, creds, { kind: "puja", requestId, requestLabel: pujaLabel }),
        );
      } catch {
        void onNewPublicRequest(c.env, creds, {
          kind: "puja",
          requestId,
          requestLabel: pujaLabel,
        });
      }
    }
  }
  return c.json(
    {
      data: {
        id: requestId,
        status: "received",
        note: "Your poojan request is saved and routed to the admin inbox. The team confirms muhurat, samagri and mode personally.",
      },
    },
    201,
  );
});
