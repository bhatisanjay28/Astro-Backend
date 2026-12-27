import { describe, expect, it } from "bun:test";
import { generateYearEvents } from "../src/transit/generator";

describe("transit generator golden counts", () => {
  it("matches verified 2027 counts", () => {
    const events = generateYearEvents(2027);
    const counts = events.reduce<Record<string, number>>((acc, e) => {
      acc[e.kind] = (acc[e.kind] || 0) + 1;
      return acc;
    }, {});
    expect(counts.sign_ingress).toBe(55);
    expect(counts.nakshatra_ingress).toBe(10);
    expect(counts.station).toBe(11);
    expect(counts.combustion).toBe(10);
    expect(counts.eclipse).toBe(5);
  }, 30_000);

  it("matches verified 2028 counts", () => {
    const events = generateYearEvents(2028);
    const counts = events.reduce<Record<string, number>>((acc, e) => {
      acc[e.kind] = (acc[e.kind] || 0) + 1;
      return acc;
    }, {});
    expect(counts.sign_ingress).toBe(49);
    expect(counts.nakshatra_ingress).toBe(10);
    expect(counts.station).toBe(11);
    expect(counts.combustion).toBe(11);
    expect(counts.eclipse).toBe(5);
  }, 30_000);

  it("is deterministic", () => {
    const a = generateYearEvents(2027).map((e) => `${e.id}:${e.startUtc.toISOString()}`);
    const b = generateYearEvents(2027).map((e) => `${e.id}:${e.startUtc.toISOString()}`);
    expect(a).toEqual(b);
  }, 30_000);
});
