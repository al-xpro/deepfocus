import { describe, expect, it } from "vitest";
import { getSceneSnapshot } from "../components/scene/timeUtils";
import { FIRST_VIEW_SKIES, pickFirstView } from "./firstView";

const ROME = { latitude: 41.9, longitude: 12.5 };
/** A season's day in the time panel's preview (season.ts), and Rome's offset from UTC that day. */
const DAYS = { spring: [2, 20, 1], summer: [5, 21, 2], autumn: [8, 22, 2], winter: [11, 21, 1] } as const;

function romeTime(season: keyof typeof DAYS, hour: number) {
  const [month, day, offset] = DAYS[season];
  return Date.UTC(2026, month, day, 0, 0) + (hour - offset) * 3_600_000;
}

describe("the first view's picture", () => {
  it("finds the sun where the scene puts it (within a degree or so)", () => {
    for (const season of Object.keys(DAYS) as Array<keyof typeof DAYS>) {
      for (let hour = 0; hour < 24; hour += 1.5) {
        const time = romeTime(season, hour);
        const scene = getSceneSnapshot(new Date(time), ROME);
        const ours = pickFirstView({ time, ...ROME, weather: null });
        expect(Math.abs(ours.elevation - scene.sunElev)).toBeLessThan(1.5);
        if (scene.sunElev > 0) expect(Math.abs(((ours.azimuth - scene.sunAz + 540) % 360) - 180)).toBeLessThan(2);
      }
    }
  });

  it("is taken under a sky that picks it", () => {
    for (const [name, sky] of Object.entries(FIRST_VIEW_SKIES)) {
      expect(pickFirstView({ time: romeTime(sky.season, sky.hour), ...ROME, weather: sky.weather ?? null }).name, `${name} at ${sky.hour}`).toBe(name);
    }
  });

  it("follows a chosen grey weather by day, and is night after dark whatever the weather", () => {
    const noon = romeTime("autumn", 12.5);
    expect(pickFirstView({ time: noon, ...ROME, weather: "rain" }).name).toBe("grey");
    expect(pickFirstView({ time: noon, ...ROME, weather: "live" }).name).toBe("day");
    expect(pickFirstView({ time: romeTime("autumn", 23), ...ROME, weather: "snow" }).name).toBe("night");
  });

  it("shows a plain day when a low winter sun is out of the view, to the south", () => {
    // 5 December, 12:44 in Rome: the sun about 25° up, near due south.
    expect(pickFirstView({ time: Date.UTC(2026, 11, 5, 11, 44), ...ROME, weather: null }).name).toBe("day");
  });

  it("puts the evening sun to the left in the southern winter, as in the northern summer", () => {
    const sydney = { latitude: -33.9, longitude: 151.2 };
    // 21 June, 16:45 in Sydney (UTC+10): the winter sun sets in the north-west.
    const time = Date.UTC(2026, 5, 21, 6, 45);
    expect(pickFirstView({ time, ...sydney, weather: null }).name).toMatch(/-left$/);
  });
});
