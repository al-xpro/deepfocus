import { describe, expect, it } from "vitest";
import { applySeason, conditionAllowed, dayOfYear, fallbackCondition, frozenFor, sceneSeasonName, SEASON_COLORS, seasonalFeatures, seasonDate, seasonOf, seasonStrength } from "./season";
import { getSceneDate, sceneParams, setSceneSeason } from "./sceneParams";
import { getSceneSnapshot } from "./timeUtils";
import { CLEAR, PRESETS } from "./weather";

const january = new Date(Date.UTC(2027, 0, 15, 12));
const july = new Date(Date.UTC(2027, 6, 15, 12));

describe("the season at a place", () => {
  it("is winter in January in the north and in July in the south", () => {
    expect(seasonOf(january, 60).name).toBe("winter");
    expect(seasonOf(january, -34).name).toBe("summer");
    expect(seasonOf(july, -34).name).toBe("winter");
    expect(seasonOf(january, 60).winter).toBeGreaterThan(0.95);
    expect(seasonOf(july, -34).winter).toBeGreaterThan(0.95);
  });

  it("is only cold where winters are cold: a tropical sea stays warm all year", () => {
    expect(seasonOf(january, 21.3).cold).toBeLessThan(0.01); // Honolulu
    expect(seasonOf(january, 21.3).warmth).toBeGreaterThan(0.9);
    expect(seasonOf(january, 41.9).cold).toBeLessThan(0.3); // Rome
    expect(seasonOf(january, 64.1).cold).toBeGreaterThan(0.9); // Reykjavík
  });

  it("freezes the sea in winter, whatever the weather, and covers the land only while it snows", () => {
    const winter = seasonOf(january, 41.9);
    expect(frozenFor(winter, CLEAR).ice).toBe(1);
    expect(frozenFor(winter, CLEAR).snowCover).toBe(0);
    expect(frozenFor(seasonOf(january, 21.3), CLEAR).ice).toBe(1);
    expect(frozenFor(winter, PRESETS.snow).snowCover).toBe(1);
    const spring = seasonOf(new Date(Date.UTC(2027, 3, 10, 12)), 41.9);
    expect(frozenFor(spring, CLEAR).ice).toBe(0);
    expect(frozenFor(seasonOf(july, 64.1), CLEAR).ice).toBe(0);
  });

  it("gives each season its own feature: blossoms in spring, seaweed in summer, leaves in fall, floes in winter", () => {
    const spring = seasonalFeatures(seasonOf(new Date(Date.UTC(2027, 3, 10, 12)), 41.9));
    expect(spring).toEqual({ blossoms: 1, seaweed: 0, leaves: 0, floes: 0 });
    expect(seasonalFeatures(seasonOf(july, 41.9))).toEqual({ blossoms: 0, seaweed: 1, leaves: 0, floes: 0 });
    expect(seasonalFeatures(seasonOf(new Date(Date.UTC(2026, 9, 20, 12)), 41.9))).toEqual({ blossoms: 0, seaweed: 0, leaves: 1, floes: 0 });
    expect(seasonalFeatures(seasonOf(january, 41.9))).toEqual({ blossoms: 0, seaweed: 0, leaves: 0, floes: 1 });
    // July is winter in the south: floes there, no seaweed.
    expect(seasonalFeatures(seasonOf(july, -34))).toEqual({ blossoms: 0, seaweed: 0, leaves: 0, floes: 1 });
  });

  it("keeps a chosen season at every hour of its first day", () => {
    // The winter solstice at 00:30 in Rome is still 20 December in UTC: by the
    // day alone it's fall (the aurora and the ice vanished until 01:00).
    const justAfterMidnight = new Date(Date.UTC(2026, 11, 20, 23, 30));
    expect(seasonOf(justAfterMidnight, 41.9).name).toBe("autumn");
    expect(seasonOf(justAfterMidnight, 41.9, "winter").name).toBe("winter");
    // The spring equinox at 00:30 in Tokyo.
    expect(seasonOf(new Date(Date.UTC(2027, 2, 19, 15, 30)), 35.7, "spring").name).toBe("spring");
  });

  it("shows the chosen season, or today's in the place's hemisphere", () => {
    const november = new Date(Date.UTC(2026, 10, 28, 12));
    expect(sceneSeasonName("winter", 41.9, november)).toBe("winter");
    expect(sceneSeasonName(null, 41.9, november)).toBe("autumn");
    expect(sceneSeasonName(null, 41.9, january)).toBe("winter");
    expect(sceneSeasonName(null, -34, january)).toBe("summer");
    expect(sceneSeasonName(null, -34, july)).toBe("winter");
  });

  it("offers snow only in winter, hail only in summer, and no fog in summer", () => {
    expect(conditionAllowed("snow", "winter")).toBe(true);
    expect(conditionAllowed("snow", "autumn")).toBe(false);
    expect(conditionAllowed("hail", "summer")).toBe(true);
    expect(conditionAllowed("hail", "spring")).toBe(false);
    expect(conditionAllowed("fog", "summer")).toBe(false);
    expect(conditionAllowed("fog", "winter")).toBe(true);
    expect(conditionAllowed("rain", "summer")).toBe(true);
  });

  it("turns an out-of-season preview into the weather outside, or clear", () => {
    expect(fallbackCondition("cloudy", "summer")).toBe("cloudy");
    expect(fallbackCondition("snow", "summer")).toBe("clear");
    expect(fallbackCondition("fog", "summer")).toBe("clear");
  });

  it("cools a cold winter's light by day", () => {
    const noon = new Date(Date.UTC(2027, 0, 15, 13, 0)); // Reykjavík's midday (UTC)
    const place = { latitude: 64.1, longitude: -21.9 };
    const base = getSceneSnapshot(noon, place);
    const winter = applySeason(getSceneSnapshot(noon, place), seasonOf(noon, place.latitude));
    const blue = (hex: number) => (hex & 255) / Math.max(1, (hex >> 16) & 255);
    expect(blue(winter.lightColorHex)).toBeGreaterThan(blue(base.lightColorHex));
  });
});

describe("each season's colors", () => {
  /** How warm a color is: its red against its blue. */
  const warmth = ([red, , blue]: readonly number[]) => red / blue;

  it("run from copper in fall to silver in winter, in the sun and its path", () => {
    const { spring, summer, autumn, winter } = SEASON_COLORS;
    expect(warmth(autumn.sun)).toBeGreaterThan(warmth(summer.sun));
    expect(warmth(summer.sun)).toBeGreaterThan(warmth(spring.sun));
    expect(warmth(spring.sun)).toBeGreaterThan(warmth(winter.sun));
  });

  it("are all there with the sun low, and mostly gone at noon", () => {
    expect(seasonStrength(2)).toBe(1);
    expect(seasonStrength(9)).toBeGreaterThan(0.8);
    expect(seasonStrength(60)).toBeCloseTo(0.25);
  });
});

describe("previewing a season", () => {
  it("shows each season's solstice or equinox for the place's hemisphere", () => {
    expect(seasonDate("winter", 50, 2027)).toEqual({ year: 2027, month: 11, day: 21 });
    expect(seasonDate("winter", -34, 2027)).toEqual({ year: 2027, month: 5, day: 21 });
    expect(seasonDate("spring", -34, 2027)).toEqual({ year: 2027, month: 8, day: 22 });
  });

  it("keeps the chosen time on the season's day", () => {
    const location = sceneParams.location;
    sceneParams.location = { latitude: -34, longitude: 18.4 };
    sceneParams.timeOverrideHour = 18.5;
    setSceneSeason("winter");
    const date = getSceneDate(new Date(2027, 2, 3, 9, 0));
    expect([date.getMonth(), date.getDate(), date.getHours(), date.getMinutes()]).toEqual([5, 21, 18, 30]);
    expect(dayOfYear(date)).toBeGreaterThan(160);
    setSceneSeason(null);
    sceneParams.timeOverrideHour = null;
    sceneParams.location = location;
  });
});
