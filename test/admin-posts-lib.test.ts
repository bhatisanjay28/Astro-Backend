import { describe, expect, it } from "bun:test";
import {
  canTransition,
  isHindiPublishBlocked,
  readingMinutes,
  SLUG_UNICODE_RE,
  sanitizeDeep,
  sanitizeMarkdown,
  slugify,
  slugifyUnicode,
  validatePostInput,
} from "../src/lib/posts";

/** QA-mindset: boundaries (empty/zero/one/many), malformed input, transitions. */

describe("slugify", () => {
  it("lowercases, folds accents and collapses separators", () => {
    expect(slugify("Hello World!")).toBe("hello-world");
    expect(slugify("  Vedic -- Astrology 101 ")).toBe("vedic-astrology-101");
    expect(slugify("Crème brûlée")).toBe("creme-brulee");
    expect(slugify("Shani's Sade Sati")).toBe("shanis-sade-sati");
  });

  it("returns empty for non-Latin input (callers fall back)", () => {
    expect(slugify("राशिफल आज")).toBe("");
    expect(slugify("")).toBe("");
    expect(slugify("---")).toBe("");
  });

  it("truncates very long input", () => {
    const out = slugify("a".repeat(300));
    expect(out.length).toBeLessThanOrEqual(96);
  });
});

describe("readingMinutes", () => {
  it("minimum 1 minute even for empty/near-empty content", () => {
    expect(readingMinutes("")).toBe(1);
    expect(readingMinutes("one two three")).toBe(1);
  });
  it("200 words ≈ 1 minute, 600 ≈ 3", () => {
    const w200 = Array.from({ length: 200 }, (_, i) => `w${i}`).join(" ");
    const w600 = Array.from({ length: 600 }, (_, i) => `w${i}`).join(" ");
    expect(readingMinutes(w200)).toBe(1);
    expect(readingMinutes(w600)).toBe(3);
  });
});

describe("validatePostInput", () => {
  const good = {
    title: "A Post",
    content_md: "# Hi\n\nBody text here.",
  };

  it("create: title+content are required; status defaults to draft", () => {
    const ok = validatePostInput(good, "create");
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.fields.status).toBe("draft");
  });

  it("create: missing title fails; omitted content_md is an empty DRAFT, but publish still requires content", () => {
    const noTitle = { content_md: "# Hi" } as Record<string, unknown>;
    const resTitle = validatePostInput(noTitle, "create");
    expect(resTitle.ok).toBe(false);
    if (!resTitle.ok) expect(resTitle.errors.some((e) => e.field === "title")).toBe(true);

    // bilingual redesign: empty DRAFT bodies are legitimate (HI drafts ship empty)
    const okEmpty = validatePostInput({ title: "A Post" }, "create");
    expect(okEmpty.ok).toBe(true);
    if (okEmpty.ok) expect(okEmpty.fields.content_md).toBe("");

    // ...but publishing requires content
    const resBad = validatePostInput({ title: "A Post", status: "published" }, "create");
    expect(resBad.ok).toBe(false);
    if (!resBad.ok) expect(resBad.errors.some((e) => e.field === "content_md")).toBe(true);
  });

  it("rejects malformed slug, bad URLs, overlong excerpt, bad status, bad publish_at", () => {
    const res = validatePostInput(
      {
        ...good,
        slug: "Not A Slug!",
        status: "scheduled",
        publish_at: "not-a-date",
        excerpt: "x".repeat(501),
        canonical_url: "ftp://nope",
      },
      "create",
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const fields = res.errors.map((e) => e.field);
      for (const f of ["slug", "status", "publish_at", "excerpt", "canonical_url"]) {
        expect(fields).toContain(f);
      }
    }
  });

  it("rejects publishing with future publish_at (schedule instead)", () => {
    const res = validatePostInput(
      { ...good, status: "published", publish_at: new Date(Date.now() + 86_400_000).toISOString() },
      "create",
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.some((e) => e.field === "publish_at")).toBe(true);
  });

  it("dedupes tags, enforces max 10 and slug shape", () => {
    const ok = validatePostInput({ ...good, tags: ["vedic", "vedic", "panchang"] }, "create");
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.fields.tags).toEqual(["vedic", "panchang"]);

    const tooMany = validatePostInput(
      { ...good, tags: Array.from({ length: 11 }, (_, i) => `t${i}`) },
      "create",
    );
    expect(tooMany.ok).toBe(false);

    const badShape = validatePostInput({ ...good, tags: ["Vedic!"] }, "create");
    expect(badShape.ok).toBe(false);
  });

  it("update: only provided fields are returned", () => {
    const res = validatePostInput({ excerpt: "new excerpt" }, "update");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(Object.keys(res.fields)).toEqual(["excerpt"]);
    }
  });
});

describe("canTransition", () => {
  it("allows the editorial flow and blocks the rest", () => {
    expect(canTransition("draft", "published")).toBe(true);
    expect(canTransition("draft", "archived")).toBe(true);
    expect(canTransition("published", "draft")).toBe(true); // unpublish
    expect(canTransition("published", "archived")).toBe(true);
    expect(canTransition("archived", "published")).toBe(true);
    expect(canTransition("archived", "draft")).toBe(false);
  });
});

describe("sanitizeMarkdown (save-time scrub — owner brief)", () => {
  it("strips scriptable tags outright", () => {
    expect(sanitizeMarkdown("hello <script>alert(1)</script> world")).toBe("hello  world");
    expect(sanitizeMarkdown('<iframe src="https://x.example"></iframe>')).toBe("");
    expect(sanitizeMarkdown("<object></object><embed><form></form>")).toBe("");
    // closing tag without an opening one is removed too
    expect(sanitizeMarkdown("</script>text")).toBe("text");
  });

  it("strips on* event-handler attributes", () => {
    expect(sanitizeMarkdown('<img src="a.png" onerror="alert(1)">')).toBe('<img src="a.png">');
    expect(sanitizeMarkdown("<b onclick='x()'>hi</b>")).toBe("<b>hi</b>");
    expect(sanitizeMarkdown('<a href="#" onmouseover = "p()">x</a>')).toBe('<a href="#">x</a>');
  });

  it("neutralises javascript:/vbscript: URLs", () => {
    expect(sanitizeMarkdown("[x](javascript:alert(1))")).toBe("[x](javascript:alert(1))"); // md syntax is inert — render layer handles it
    expect(sanitizeMarkdown('<a href="javascript:alert(1)">x</a>')).toBe('<a href="#">x</a>');
    expect(sanitizeMarkdown("<a href='vbscript:x'>y</a>")).toBe('<a href="#">y</a>');
    expect(sanitizeMarkdown("<img src=javascript:alert(1)>")).toBe('<img src="#">');
  });

  it("leaves normal Markdown and benign inline HTML untouched", () => {
    const md = [
      "# Heading",
      "",
      "A [link](https://vyotish.com) and **bold** text.",
      "",
      "```html",
      "<b>code fence content is NOT executable</b>",
      "```",
      "",
      "- item one",
      "- item two",
      "",
      'Inline <em>emphasis</em> and <img src="/media/x.png" alt="x"> stay.',
    ].join("\n");
    expect(sanitizeMarkdown(md)).toBe(md);
  });

  it("runs inside validatePostInput so create and update both sanitise", () => {
    const res = validatePostInput(
      { title: "t", content_md: "<script>x</script>body", status: "draft" },
      "create",
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.fields.content_md).toBe("body");
  });
});

describe("sanitizeDeep (phase-3 story [R9])", () => {
  it("scrubs string values at any depth, keys untouched", () => {
    const out = sanitizeDeep({
      title: "<script>alert(1)</script>Safe",
      nested: { body: "<iframe src=javascript:x></iframe>text", keep: 5 },
      arr: ["<b>ok</b>", { deep: "onerror=payload" }],
    }) as Record<string, unknown>;
    expect(out.title).toBe("Safe");
    expect((out.nested as Record<string, unknown>).keep).toBe(5);
    expect((out.nested as Record<string, unknown>).body).toBe("text");
    expect((out.arr as string[])[0]).toBe("<b>ok</b>");
  });

  it("passes through non-strings (numbers, booleans, nulls)", () => {
    expect(sanitizeDeep({ n: 3, b: true, z: null })).toEqual({ n: 3, b: true, z: null });
    expect(sanitizeDeep("plain")).toBe("plain");
  });
});

describe("lang validation (migration 0017, story [R2])", () => {
  it("accepts en/hi and rejects anything else", () => {
    const en = validatePostInput({ title: "t", content_md: "c", lang: "en" }, "update");
    expect(en.ok).toBe(true);
    if (en.ok) expect(en.fields.lang).toBe("en");
    const hi = validatePostInput({ title: "t", content_md: "c", lang: "hi" }, "update");
    expect(hi.ok).toBe(true);
    if (hi.ok) expect(hi.fields.lang).toBe("hi");
    const bad = validatePostInput({ title: "t", content_md: "c", lang: "fr" }, "update");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors[0]?.field).toBe("lang");
  });

  it("omitting lang on create leaves it to the DB default", () => {
    const res = validatePostInput({ title: "t", content_md: "c" }, "create");
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.fields.lang).toBeUndefined();
  });
});

describe("publish_at explicit clear (phase-3 review P2)", () => {
  it('maps "" and null to an explicit null so the editor can unschedule', () => {
    for (const cleared of ["", null]) {
      const res = validatePostInput({ publish_at: cleared }, "update");
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.fields.publish_at).toBeNull();
    }
  });

  it("still validates real timestamps and rejects garbage", () => {
    const good = validatePostInput({ publish_at: "2026-01-01T10:00:00Z" }, "update");
    expect(good.ok).toBe(true);
    if (good.ok) expect(good.fields.publish_at).toBe("2026-01-01T10:00:00.000Z");
    const bad = validatePostInput({ publish_at: "not-a-date" }, "update");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors[0]?.field).toBe("publish_at");
  });

  it("omitting publish_at still means undefined (no change)", () => {
    const res = validatePostInput({}, "update");
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.fields.publish_at).toBeUndefined();
  });
});

describe("bilingual redesign — lib helpers", () => {
  it("slugifyUnicode keeps Devanagari (incl. matras) and collapses separators", () => {
    expect(slugifyUnicode("रोहिणी नक्षत्र: वृद्धि")).toBe("रोहिणी-नक्षत्र-वृद्धि");
    expect(slugifyUnicode("वैदिक-ज्योतिष-की-मूल-बातें")).toBe("वैदिक-ज्योतिष-की-मूल-बातें");
    expect(slugifyUnicode("---")).toBe("");
    expect(SLUG_UNICODE_RE.test("रोहिणी-नक्षत्र-वृद्धि")).toBe(true);
    expect(SLUG_UNICODE_RE.test("has spaces")).toBe(false);
    expect(SLUG_UNICODE_RE.test("Trailing-")).toBe(false);
  });

  it("isHindiPublishBlocked: only hi × published × empty body blocks", () => {
    expect(isHindiPublishBlocked("hi", "published", "")).toBe(true);
    expect(isHindiPublishBlocked("hi", "published", "   ")).toBe(true);
    expect(isHindiPublishBlocked("hi", "published", "कंटेंट")).toBe(false);
    expect(isHindiPublishBlocked("hi", "draft", "")).toBe(false);
    expect(isHindiPublishBlocked("en", "published", "")).toBe(false);
    expect(isHindiPublishBlocked("hi", undefined, "")).toBe(false);
  });

  it("update: empty body blocked on published, allowed on draft (currentStatus)", () => {
    const asPublished = validatePostInput({ content_md: "" }, "update", {
      currentStatus: "published",
    });
    expect(asPublished.ok).toBe(false);
    const asArchived = validatePostInput({ content_md: "" }, "update", {
      currentStatus: "archived",
    });
    expect(asArchived.ok).toBe(false);
    const asDraft = validatePostInput({ content_md: "" }, "update", { currentStatus: "draft" });
    expect(asDraft.ok).toBe(true);
    if (asDraft.ok) expect(asDraft.fields.content_md).toBe("");
    // status flip in the same payload overrides the stored status
    const flip = validatePostInput({ content_md: "", status: "published" }, "update", {
      currentStatus: "draft",
    });
    expect(flip.ok).toBe(false);
    // flip to draft in the same payload allows the clear
    const unflip = validatePostInput({ content_md: "", status: "draft" }, "update", {
      currentStatus: "published",
    });
    expect(unflip.ok).toBe(true);
  });

  it("new editorial fields (0021) validate and flow through", () => {
    const ok = validatePostInput(
      {
        title: "t",
        content_md: "x",
        author_name: "Team Vyotish",
        intro_md: "lead text",
        is_featured: true,
        reading_minutes_override: 8,
        translation_group_id: "9b2f6a5e-1c3d-4e5f-8a9b-0c1d2e3f4a5b",
      },
      "create",
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.fields.author_name).toBe("Team Vyotish");
      expect(ok.fields.intro_md).toBe("lead text");
      expect(ok.fields.is_featured).toBe(true);
      expect(ok.fields.reading_minutes_override).toBe(8);
      expect(ok.fields.translation_group_id).toBe("9b2f6a5e-1c3d-4e5f-8a9b-0c1d2e3f4a5b");
    }

    const bad = validatePostInput(
      {
        title: "t",
        content_md: "x",
        is_featured: "yes",
        reading_minutes_override: -1,
        translation_group_id: "nope",
        author_name: "x".repeat(121),
        intro_md: "y".repeat(10_001),
      },
      "create",
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      const fields = bad.errors.map((e) => e.field);
      for (const f of [
        "is_featured",
        "reading_minutes_override",
        "translation_group_id",
        "author_name",
        "intro_md",
      ]) {
        expect(fields).toContain(f);
      }
    }

    // null clears the override (back to auto-computed)
    const cleared = validatePostInput({ reading_minutes_override: null }, "update");
    expect(cleared.ok).toBe(true);
    if (cleared.ok) expect(cleared.fields.reading_minutes_override).toBeNull();
  });

  it("Devanagari post slugs are accepted on the wire", () => {
    const ok = validatePostInput({ title: "t", content_md: "x", slug: "रोहिणी-नक्षत्र" }, "create");
    expect(ok.ok).toBe(true);
  });
});
