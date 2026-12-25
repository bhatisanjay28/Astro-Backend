import { describe, expect, it } from "bun:test";
import { buildIcs } from "../src/transit/serialize";

describe("ICS", () => {
  it("generates valid calendar", () => {
    const ics = buildIcs(
      2027,
      [
        {
          id: "ING-2027-001",
          kind: "sign_ingress",
          planet: "sun",
          startUtc: "2027-01-14T15:40:27.978Z",
          endUtc: null,
        },
      ],
      "en",
    );
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("UID:ING-2027-001@vyotish");
    expect(ics).toContain("DTSTART:20270114T154027Z");
    expect(ics.endsWith("\r\n")).toBe(true);
  });
});
