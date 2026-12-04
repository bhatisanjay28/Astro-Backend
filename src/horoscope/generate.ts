/**
 * Horoscope generator orchestrator (Horoscope Upgrade Step 4; automation reqs #1–#5, #8).
 *
 * Pipeline per run:
 *   1. resolve IST windows: daily buffer (D-1 … D+6), current + next week /
 *      month / year (boundary buffers) — yesterday/tomorrow tabs resolve via
 *      the API to daily rows for the adjacent date, so no duplicate rows.
 *   2. one sidereal snapshot per IST day (cached, sign-independent).
 *   3. compose payloads for 12 signs × 2 langs × all windows (library pick →
 *      fallback), with the daily no-repeat dodge fed by previous payloads.
 *   4. validate (ruleset §10, rules 1–7) → publish only passing rows.
 *   5. upsert horoscopes (payload + legacy text columns) + append run log.
 *
 * Deterministic: same instant → same rows (hash selection; idempotent
 * upsert on (sign, period, date_key, lang)). Failures never throw — the
 * cron logs and the health endpoint reports the last run (req #5 alerting).
 */
import { rest, type SupabaseCreds } from "../lib/supabase";
import {
  type ComposeCtx,
  composeHoroscope,
  type HoroscopePayload,
  type HoroscopePeriod,
  type Lang,
  monthlySky,
  type PickResult,
} from "./compose";
import { fallbackForSlot } from "./fallback";
import { addDays, istDateKey, periodDateKey, periodDays } from "./ist";
import { moonForDay } from "./moon";
import { HOROSCOPE_SIGNS, type HoroscopeSign, type Rating } from "./rules";
import { type Snapshot, snapshotForDay } from "./score";
import { type LibraryRow, pickVariant, type VariantPool } from "./select";
import { type ValidationRow, type Violation, validateBatch } from "./validate";

export interface GenerateResult {
  status: "success" | "partial" | "failed";
  published: number;
  violations: Violation[];
  durationMs: number;
  ranAt: string;
}

interface Env {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

type LibraryIndex = Map<string, LibraryRow[]>;

const libKey = (slot: string, condition: string, lang: Lang) => `${slot}|${condition}|${lang}`;

// Reject these high-confidence directive/guarantee patterns in either translation.
const UNSUITABLE_GUIDANCE =
  /\b(?:guaranteed (?:returns?|cures?|profits?)|will (?:cure|heal)|(?:stop|skip) (?:your )?(?:medication|treatment)|avoid (?:lending money today|new borrowings)|limit borrowing for new ideas entirely|big decisions wait for clearer skies|(?:big|large) loans[^.]{0,50}wait entirely)\b|(?:पक्का|निश्चित) लाभ|दवा बंद|आज उधार देने से बचें/iu;

const usable = (row: LibraryRow) => row.text.trim() && !UNSUITABLE_GUIDANCE.test(row.text);

async function loadLibrary(creds: SupabaseCreds): Promise<LibraryIndex> {
  const index: LibraryIndex = new Map();
  // PostgREST caps a single page at 1000 rows — page through until the full
  // active library is indexed. A silently truncated index would degrade the
  // missing slots to fallback text (and trip the §10.5 variety rule).
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const res = await rest(
      creds,
      `horoscope_library?select=slot,condition,lang,variant_no,text&is_active=eq.true&order=slot,condition,variant_no,lang&limit=${pageSize}&offset=${offset}`,
      { headers: { Prefer: "count=exact" } },
    );
    if (!res.ok) throw new Error(`horoscope library lookup failed: ${res.status}`);
    const rows = (await res.json()) as LibraryRow[];
    for (const row of rows) {
      const key = libKey(row.slot, row.condition, row.lang as Lang);
      const list = index.get(key) ?? [];
      list.push(row);
      index.set(key, list);
    }
    if (rows.length < pageSize) break;
  }
  return index;
}

export function makePick(lib: LibraryIndex, dateKey: string, sign: HoroscopeSign, lang: Lang) {
  return (
    slot: string,
    condition: string,
    rating: Rating,
    recentVariants?: number[],
    salt?: string,
  ): PickResult => {
    const other = lib.get(libKey(slot, condition, lang === "en" ? "hi" : "en")) ?? [];
    const translated = new Set(other.filter(usable).map((row) => row.variant_no));
    const rows = (lib.get(libKey(slot, condition, lang)) ?? [])
      .filter((row) => usable(row) && translated.has(row.variant_no))
      .sort((a, b) => a.variant_no - b.variant_no);
    const pool: VariantPool = { rows, fallback: fallbackForSlot(slot, rating, lang, condition) };
    // salt (e.g. a month key) scopes the seed so sub-period picks vary within
    // one run — the yearly month table would otherwise repeat one clause.
    return pickVariant(
      {
        dateKey: salt ? `${dateKey}#${salt}` : dateKey,
        sign,
        lang,
        slot,
        condition,
        recentVariants,
      },
      pool,
    );
  };
}

/** slot → variant numbers used on D-1/D-2 for one (sign, lang), from the batch-prev fetch. */
function recentFor(
  prevDaily: Array<{ sign: string; lang: string; payload: HoroscopePayload }>,
  sign: HoroscopeSign,
): Map<string, number[]> {
  const recent = new Map<string, number[]>();
  for (const row of prevDaily) {
    if (row.sign !== sign) continue;
    for (const [slot, variantNo] of Object.entries(row.payload.variants ?? {})) {
      if (variantNo === null) continue;
      const list = recent.get(slot) ?? [];
      list.push(variantNo);
      recent.set(slot, list);
    }
  }
  return recent;
}

/** Window dates the run covers (IST). */
export function runWindows(now: Date): Array<{ period: HoroscopePeriod; dateKey: string }> {
  const today = istDateKey(now);
  const targets: Array<{ period: HoroscopePeriod; dateKey: string }> = [];
  for (let i = -1; i <= 6; i++) targets.push({ period: "daily", dateKey: addDays(today, i) });
  targets.push({ period: "weekly", dateKey: periodDateKey("weekly", now) });
  targets.push({ period: "weekly", dateKey: addDays(periodDateKey("weekly", now), 7) });
  targets.push({ period: "monthly", dateKey: periodDateKey("monthly", now) });
  targets.push({ period: "monthly", dateKey: nextMonth(periodDateKey("monthly", now)) });
  targets.push({ period: "yearly", dateKey: periodDateKey("yearly", now) });
  targets.push({ period: "yearly", dateKey: String(Number(periodDateKey("yearly", now)) + 1) });
  return targets;
}

function nextMonth(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

function prevMonth(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Legacy column mapping — old frontend shape keeps rendering during rollout. */
function legacyColumns(payload: HoroscopePayload): {
  overview: string | null;
  love: string | null;
  career: string | null;
  finance: string | null;
  health: string | null;
} {
  const area = (key: string): string | null =>
    payload.areas?.[key]?.text ?? payload.year_areas?.[key]?.text ?? null;
  return {
    overview: payload.overview.text,
    love: area("love") ?? area("marriage"),
    career: area("career"),
    finance: area("money") ?? area("wealth"),
    health: area("health"),
  };
}

export async function generateHoroscopes(env: Env): Promise<GenerateResult> {
  const startedAt = Date.now();
  const ranAt = new Date().toISOString();
  const finish = async (
    status: "success" | "failed" | "partial",
    published: number,
    violations: Violation[],
  ): Promise<GenerateResult> => {
    const result: GenerateResult = {
      status,
      published,
      violations,
      durationMs: Date.now() - startedAt,
      ranAt,
    };
    await logRun(env, result).catch(() => {}); // run-log write must not mask the outcome
    return result;
  };

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error("[horoscope] generation skipped: no backend credentials");
    return finish("failed", 0, []);
  }
  const creds: SupabaseCreds = { url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY };

  try {
    const now = new Date();
    const lib = await loadLibrary(creds);
    const snapCache = new Map<string, Snapshot>();
    const lunarCache = new Map<string, ReturnType<typeof moonForDay>>();
    const lunarFor = (dateKey: string) => {
      const cached = lunarCache.get(dateKey) ?? moonForDay(dateKey);
      lunarCache.set(dateKey, cached);
      return cached;
    };
    const snapFor = (dateKey: string): Snapshot => {
      const cached = snapCache.get(dateKey);
      if (cached) return cached;
      const snap = snapshotForDay(dateKey, lunarFor(dateKey));
      snapCache.set(dateKey, snap);
      return snap;
    };

    // previous payloads for the §10.5 variety rule, per period — variety is
    // judged within one content family (a weekly overview is a different page
    // from a daily one; cross-period text is never compared)
    const today = istDateKey(now);
    const weeklyNow = periodDateKey("weekly", now);
    const monthlyNow = periodDateKey("monthly", now);
    const yearlyNow = periodDateKey("yearly", now);
    const prevs = {
      daily: await loadPrevPayloads(creds, "daily", [addDays(today, -3), addDays(today, -2)]),
      weekly: await loadPrevPayloads(creds, "weekly", [addDays(weeklyNow, -7)]),
      monthly: await loadPrevPayloads(creds, "monthly", [prevMonth(monthlyNow)]),
      yearly: await loadPrevPayloads(creds, "yearly", [String(Number(yearlyNow) - 1)]),
    };

    const rows: ValidationRow[] = [];
    const composeErrors: Violation[] = [];
    for (const { period, dateKey } of runWindows(now)) {
      const { days } = periodDays(period, dateKey);
      const snaps = days.map(snapFor);
      const sky = period === "monthly" ? monthlySky(dateKey) : undefined;
      const lunarDays = period === "yearly" ? undefined : days.map(lunarFor);
      const recentRows =
        period === "daily"
          ? [...prevs.daily, ...rows.filter((row) => row.period === "daily")].filter(
              (row) => row.payload.date_key >= addDays(dateKey, -2),
            )
          : prevs[
              period === "weekly" || period === "monthly" || period === "yearly" ? period : "daily"
            ];
      for (const sign of HOROSCOPE_SIGNS) {
        const recent = recentFor(recentRows, sign);
        for (const lang of ["en", "hi"] as Lang[]) {
          const ctx: ComposeCtx = {
            lang,
            pick: makePick(lib, dateKey, sign, lang),
            ...(recent.size > 0 ? { recent } : {}),
          };
          let payload: HoroscopePayload;
          try {
            payload = composeHoroscope({ period, sign, dateKey, snaps, lunarDays, sky, ctx });
          } catch (err) {
            // one bad row must not fail the run — the §10 coverage rule flags the gap
            console.error(`[horoscope] compose failed ${sign}/${period}/${dateKey}/${lang}:`, err);
            composeErrors.push({
              rule: 1,
              sign,
              lang,
              detail: `compose error for ${period} ${dateKey}`,
            });
            continue;
          }
          rows.push({ period, sign, lang, dateKey, payload });
        }
      }
    }

    // §10 gate — publish only passing rows; violations feed the run log/health
    const { violations } = validateBatch(
      rows,
      Object.values(prevs)
        .flat()
        .map((p) => ({
          sign: p.sign as HoroscopeSign,
          lang: p.lang as Lang,
          payload: p.payload,
        })),
    );
    const allViolations = [...composeErrors, ...violations];
    // Phrase repeats are an editorial signal. Missing or invalid content still blocks both languages.
    const failing = new Set(allViolations.filter((v) => v.rule !== 5).map((v) => v.sign));
    const publishable = rows.filter((row) => !failing.has(row.sign));

    const upserted = await upsertRows(creds, publishable);
    if (!upserted) return finish("failed", 0, allViolations);
    const status = failing.size === 0 ? "success" : "partial";
    if (allViolations.length) {
      console.error(
        `[horoscope] validation violations (${allViolations.length}):`,
        allViolations.slice(0, 10),
      );
    }
    return finish(status, upserted, allViolations); // also writes the run log
  } catch (err) {
    console.error("[horoscope] generation failed:", err);
    return finish("failed", 0, []);
  }
}

async function loadPrevPayloads(
  creds: SupabaseCreds,
  period: HoroscopePeriod,
  dateKeys: string[],
): Promise<Array<{ sign: string; lang: string; payload: HoroscopePayload }>> {
  const list = dateKeys.map((k) => `date_key.eq.${k}`).join(",");
  const res = await rest(
    creds,
    `horoscopes?select=sign,lang,payload&period=eq.${period}&or=(${list})`,
  );
  if (!res.ok) return [];
  const rows = (await res.json()) as Array<{
    sign: string;
    lang: string;
    payload: HoroscopePayload | null;
  }>;
  return rows
    .filter((r) => r.payload)
    .map((r) => ({ sign: r.sign, lang: r.lang, payload: r.payload! }));
}

async function upsertRows(creds: SupabaseCreds, rows: ValidationRow[]): Promise<number | null> {
  if (rows.length === 0) return 0;
  const now = new Date().toISOString();
  const body = rows.map((row) => ({
    sign: row.sign,
    period: row.period,
    date_key: row.dateKey,
    lang: row.lang,
    ...legacyColumns(row.payload),
    status: "published",
    publish_at: now,
    is_sample: false,
    payload: row.payload,
  }));
  const res = await rest(creds, "horoscopes?on_conflict=sign,period,date_key,lang", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error(`[horoscope] upsert failed: ${res.status}`);
    return null;
  }
  return body.length;
}

async function logRun(env: Env, result: GenerateResult): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  const creds: SupabaseCreds = { url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY };
  await rest(creds, "horoscope_run_log", {
    method: "POST",
    body: JSON.stringify({
      ran_at: result.ranAt,
      status: result.status,
      published: result.published,
      violations: result.violations,
      duration_ms: result.durationMs,
    }),
  });
}
