import { describe, expect, it } from "bun:test";
import { currentEditionYear, isLeapYear, toIstDate } from "../src/transit/time";

describe("transit time", () => {
  it("currentEditionYear December rolls", () => {
    expect(currentEditionYear(new Date("2026-12-24T00:00:00+05:30"))).toBe(2027);
    expect(currentEditionYear(new Date("2028-02-29T00:00:00+05:30"))).toBe(2028);
    expect(currentEditionYear(new Date("2028-12-01T00:00:00+05:30"))).toBe(2029);
    expect(currentEditionYear(new Date("2026-11-30T23:59:59+05:30"))).toBe(2026);
  });
  it("leap years", () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2027)).toBe(false);
    expect(isLeapYear(2100)).toBe(false);
  });
  it("toIstDate", () => {
    const d = toIstDate(new Date("2026-12-01T18:30:00Z"));
    expect(d.year).toBe(2026);
    expect(d.month).toBe(12);
    expect(d.day).toBe(2);
  });
});
