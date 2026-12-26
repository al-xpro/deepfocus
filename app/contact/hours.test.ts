import { describe, expect, it } from "vitest";
import { apart, datesAhead, dayFraction, offsetMinutes } from "./hours";

describe("the Contact page's clocks", () => {
  it("knows how far apart two places are, in winter and in summer", () => {
    const [winter, summer] = [new Date("2026-01-15T12:00:00Z"), new Date("2026-07-15T12:00:00Z")];
    expect(offsetMinutes(winter, "Europe/Rome", "America/New_York")).toBe(360);
    expect(offsetMinutes(winter, "Europe/Rome", "Asia/Kolkata")).toBe(-270);
    expect(offsetMinutes(summer, "Europe/Rome", "UTC")).toBe(120);
    expect(offsetMinutes(summer, "Europe/Rome", "Europe/Paris")).toBe(0);
    expect(dayFraction(winter, "Europe/Rome")).toBeCloseTo(13 / 24);
  });

  it("knows when it's another day there", () => {
    const evening = new Date("2026-01-16T03:30:00Z"); // 7:30 PM in Los Angeles, 4:30 AM in Rome
    expect(datesAhead(evening, "Europe/Rome", "America/Los_Angeles")).toBe(1);
    expect(datesAhead(evening, "Europe/Rome", "Asia/Tokyo")).toBe(0);
    expect(datesAhead(new Date("2026-01-15T16:00:00Z"), "Europe/Rome", "Asia/Tokyo")).toBe(-1);
  });

  it("says it in words", () => {
    expect(apart(360, 0)).toBe("6 hours ahead of you");
    expect(apart(540, 1)).toBe("9 hours ahead of you, already tomorrow");
    expect(apart(-270, 0)).toBe("4 hours and 30 minutes behind you");
    expect(apart(-480, -1)).toBe("8 hours behind you, still yesterday");
    expect(apart(60, 0)).toBe("1 hour ahead of you");
    expect(apart(0, 0)).toBeNull();
  });
});
