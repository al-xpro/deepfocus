import { describe, expect, it } from "vitest";
import { sunElevationAt } from "../../components/scene/timeUtils";
import { dayFraction, offsetMinutes, sunHeight } from "./hours";

describe("the Contact page's clocks", () => {
  it("knows how far apart two places are, in winter and in summer", () => {
    const [winter, summer] = [new Date("2026-01-15T12:00:00Z"), new Date("2026-07-15T12:00:00Z")];
    expect(offsetMinutes(winter, "Europe/Rome", "America/New_York")).toBe(360);
    expect(offsetMinutes(winter, "Europe/Rome", "Asia/Kolkata")).toBe(-270);
    expect(offsetMinutes(summer, "Europe/Rome", "UTC")).toBe(120);
    expect(offsetMinutes(summer, "Europe/Rome", "Europe/Paris")).toBe(0);
    expect(dayFraction(winter, "Europe/Rome")).toBeCloseTo(13 / 24);
  });

  it("puts the sun where the ocean's own sky does", () => {
    const place = { latitude: 42.5, longitude: 12.5 };
    for (const at of ["2026-06-21T11:10:00Z", "2026-12-21T07:00:00Z", "2026-03-20T17:30:00Z", "2026-09-01T00:00:00Z"]) {
      const now = new Date(at);
      expect(Math.abs(sunHeight(now, place) - sunElevationAt(now, place))).toBeLessThan(1.2);
    }
  });
});
