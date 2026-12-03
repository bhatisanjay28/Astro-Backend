import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = new URL("../supabase/migrations/20261203170000_hindi_learn_articles.sql", import.meta.url);
const source = await readFile(migration, "utf8");
const editions = new Map(
  [...source.matchAll(/\('([^']+)', \$hi\$\r?\n([\s\S]*?)\r?\n\$hi\$, (\d+)\)/g)].map(
    ([, slug, body, minutes]) => [slug, { content_md: body.replaceAll("\r\n", "\n"), reading_minutes: Number(minutes) }],
  ),
);
assert.equal(editions.size, 7);
for (const [slug, { content_md: body, reading_minutes: minutes }] of editions) {
  assert.ok(body.length >= 900 && body.match(/^## /gm)?.length >= 3 && /\p{Script=Devanagari}/u.test(body), slug);
  assert.ok(minutes >= 2 && minutes <= 3, slug);
  for (const [, href] of body.matchAll(/\]\(([^)]+)\)/g)) {
    assert.ok(/^\/(?:kundli|matching|muhurat|panchang|calculators\/[a-z-]+)$/.test(href), href);
  }
}
if (process.argv.includes("--validate-only")) {
  console.log("Validated all seven Hindi bodies and internal link formats.");
  process.exit(0);
}

const origin = new URL(process.env.SUPABASE_URL || "https://invalid.invalid");
assert.equal(origin.origin, "https://owgszyhxvyomxyxhoeed.supabase.co");
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.ok(service, "Supabase service credential unavailable");
const headers = {
  apikey: service,
  Authorization: "Bearer " + service,
  "Content-Type": "application/json",
  Prefer: "return=representation",
};
async function articles(query, { method = "GET", body } = {}) {
  const url = new URL("/rest/v1/learn_articles", origin);
  url.search = new URLSearchParams(query).toString();
  const response = await fetch(url, {
    method,
    body: body && JSON.stringify(body),
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error("Supabase Learn " + method + " returned HTTP " + response.status);
  return response.json();
}
async function getEditions(lang) {
  const rows = await articles({
    slug: "in.(" + [...editions.keys()].join(",") + ")",
    status: "eq.published",
    deleted_at: "is.null",
    lang: "eq." + lang,
    select: "slug,translation_group_id,content_md",
  });
  const found = new Map(rows.map((row) => [row.slug, row]));
  assert.equal(found.size, editions.size, "Incomplete published Learn set in " + lang);
  return found;
}
const [english, hindi] = await Promise.all([getEditions("en"), getEditions("hi")]);

// Validate every pair before issuing the first write.
for (const slug of editions.keys()) {
  const en = english.get(slug);
  const hi = hindi.get(slug);
  assert.ok(en?.translation_group_id && en.content_md.trim(), slug + " has no published English body");
  assert.equal(en.translation_group_id, hi?.translation_group_id, slug + " translation group mismatch");
}
for (const [slug, content] of editions) {
  const hi = hindi.get(slug);
  if (hi.content_md.trim()) {
    console.log("Kept existing Hindi body for " + slug);
    continue;
  }
  const rows = await articles({
    slug: "eq." + slug,
    lang: "eq.hi",
    status: "eq.published",
    deleted_at: "is.null",
    translation_group_id: "eq." + hi.translation_group_id,
    content_md: "eq." + hi.content_md,
    select: "slug",
  }, {
    method: "PATCH",
    body: { ...content, updated_at: new Date().toISOString() },
  });
  assert.equal(rows.length, 1, slug + " changed during release");
  console.log("Published " + slug);
}
const result = await getEditions("hi");
assert.ok([...result.values()].every(row => row.content_md.trim()), "Some Hindi bodies are empty");
console.log("Verified seven full published Hindi editions.");
