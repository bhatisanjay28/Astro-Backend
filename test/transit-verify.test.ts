import { describe, expect, it } from "bun:test";
import { verifyAgainstLedger } from "../src/transit/verify";

describe("transit verify", () => {
  it("passes when ledger matches", () => {
    const gen = [
      {
        id: "ING-2027-001",
        kind: "sign_ingress",
        planet: "sun",
        startUtc: new Date("2027-01-14T15:40:27.978Z"),
        endUtc: null,
      },
    ];
    const ledger = [
      {
        year: 2027,
        event_id: "ING-2027-001",
        kind: "sign_ingress",
        planet: "sun",
        expected_start_utc: "2027-01-14T15:40:27.978Z",
        tolerance_seconds: 900,
        all_pass: true,
      },
    ];
    const r = verifyAgainstLedger(2027, gen, ledger);
    expect(r.ok).toBe(true);
  });
  it("blocks missing ledger", () => {
    const r = verifyAgainstLedger(2027, [], []);
    expect(r.ok).toBe(false);
    expect(r.reasons).toContain("verification_ledger_missing");
  });
  it("blocks drift", () => {
    const gen = [
      {
        id: "ING-2027-001",
        kind: "sign_ingress",
        planet: "sun",
        startUtc: new Date("2027-01-15T00:00:00Z"),
        endUtc: null,
      },
    ];
    const ledger = [
      {
        year: 2027,
        event_id: "ING-2027-001",
        kind: "sign_ingress",
        planet: "sun",
        expected_start_utc: "2027-01-14T15:40:27.978Z",
        tolerance_seconds: 10,
        all_pass: true,
      },
    ];
    const r = verifyAgainstLedger(2027, gen, ledger);
    expect(r.ok).toBe(false);
  });
  it("blocks missing generated event", () => {
    const gen: any[] = [];
    const ledger = [
      {
        year: 2027,
        event_id: "ING-2027-001",
        kind: "sign_ingress",
        planet: "sun",
        expected_start_utc: "2027-01-14T15:40:27.978Z",
        tolerance_seconds: 10,
        all_pass: true,
      },
    ];
    const r = verifyAgainstLedger(2027, gen, ledger);
    expect(r.ok).toBe(false);
    expect(r.reasons.some((x) => x.startsWith("generated_missing_event"))).toBe(true);
  });
});
