import { describe, expect, it, mock } from "bun:test";
import { dispatchGochar } from "../src/transit/alerts";
import { validateCandidate } from "../src/transit/candidate";
import { initialLibrary, validateCopy } from "../src/transit/content";
import { requiredYears } from "../src/transit/ensure";
import { generateEdition } from "../src/transit/generator";
import { isVedhaBlocked, qualityLabel } from "../src/transit/rules";

describe("Gochar approved preparation", () => {
  it("uses the existing repository-scoped dispatch credential when Gochar has no dedicated key", async () => {
    const original = globalThis.fetch;
    const fetcher = mock(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        new Response(null, { status: 204 }),
    );
    globalThis.fetch = fetcher as unknown as typeof fetch;
    try {
      await dispatchGochar({ VASTU_SCANNER_GITHUB_TOKEN: "fixture-actions-key" });
      expect(String(fetcher.mock.calls[0]?.[0])).toEndWith("gochar-ensure.yml/dispatches");
      expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("Authorization")).toBe(
        "Bearer fixture-actions-key",
      );
    } finally {
      globalThis.fetch = original;
    }
  });
  for (const [year, count] of [
    [2027, 264],
    [2028, 259],
  ] as const) {
    it(`reproduces all approved ${year} dates and validates boundaries`, () => {
      const edition = generateEdition(year);
      const events = [
        ...edition.publicEvents.map((e) => ({ ...e, annual: true })),
        ...edition.internalEvents.map((e) => ({ ...e, annual: false })),
      ].map((e) => ({
        id: e.id,
        kind: e.kind,
        planet: e.planet,
        start_utc: e.startUtc.toISOString(),
        end_utc: e.endUtc?.toISOString() ?? null,
        facts: e.publicPayload,
        annual: e.annual,
      }));
      expect(events.length).toBe(count);
      expect(edition.gridDrift).toBe(0);
      expect(() => validateCandidate(year, events, edition.saturnSegments)).not.toThrow();
    }, 30000);
  }
  it("checks each of the 461 bilingual copy pairs", () => {
    expect(Object.keys(initialLibrary).length).toBe(461);
    for (const entry of Object.values(initialLibrary))
      for (const lang of ["en", "hi"] as const)
        expect(() => validateCopy(entry[lang], lang, entry.placeholders)).not.toThrow();
  });
  it("reuses the D17 Vedha and favorability rules", () => {
    expect(qualityLabel("sun", 1)).toBe("Challenging");
    expect(qualityLabel("sun", 3, true)).toBe("Neutral");
    expect(isVedhaBlocked("sun", 3, { Saturn: 9, Mars: 9 })).toBe(true);
    expect(isVedhaBlocked("saturn", 3, { Sun: 12 })).toBe(false);
    expect(isVedhaBlocked("sun", 3, { Rahu: 9 })).toBe(false);
  });
  it("prepares next year before the December rollover", () => {
    expect(requiredYears(new Date("2027-10-31T18:29:59Z"))).toEqual([2027, 2028]);
    expect(requiredYears(new Date("2027-10-31T18:30:00Z"))).toEqual([2027, 2028, 2029]);
    expect(requiredYears(new Date("2027-11-30T18:30:00Z"))).toEqual([2028, 2029]);
    expect(requiredYears(new Date("2027-12-31T18:30:00Z"))).toEqual([2028, 2029]);
  });
});
