import { describe, expect, it } from "vitest";
import { hazeFor, type HazeParams } from "./atmosphere";
import { getSceneSnapshot } from "./timeUtils";
import { PRESETS } from "./weather";

const air = (condition: keyof typeof PRESETS): HazeParams =>
  hazeFor(PRESETS[condition], { density: 0, mist: 0, seaFog: 0, skyFog: 0, skyFogTop: 0 });

/** How much of a landmark's color is air at a distance (the haze chunk's formula). */
function hazeAt(depth: number, { density, mist }: HazeParams) {
  return 1 - Math.exp(-density * density * depth * depth) * Math.exp(-Math.pow(mist * depth, 0.6));
}

describe("the air for each weather", () => {
  it("keeps clear air clear: the rocks untouched, the promontory barely hazed, the horizon sharp", () => {
    const clear = air("clear");
    expect(hazeAt(200, clear)).toBeLessThan(0.01);
    expect(hazeAt(2000, clear)).toBeLessThan(0.05);
    expect(clear.skyFog).toBe(0);
  });

  it("in fog, leaves the rocks faint, the islands barely there, and the sea's horizon gone", () => {
    const fog = air("fog");
    expect(hazeAt(200, fog)).toBeGreaterThan(0.5);
    expect(hazeAt(200, fog)).toBeLessThan(0.75);
    expect(hazeAt(900, fog)).toBeGreaterThan(0.88);
    expect(hazeAt(2000, fog)).toBeGreaterThan(0.95);
    expect(hazeAt(2000, fog)).toBeLessThan(0.995);
    // The sea is all fog well before its far edge (20,000 units out).
    expect(1 - Math.exp(-((fog.seaFog * 6000) ** 2))).toBeGreaterThan(0.99);
    expect(fog.skyFog).toBe(1);
  });

  it("keeps rain's haze light: the rocks clear, the islands softened", () => {
    expect(hazeAt(200, air("rain"))).toBeLessThan(0.25);
    expect(hazeAt(2000, air("rain"))).toBeLessThan(0.6);
  });

  it("closes in more in a storm than in rain", () => {
    expect(air("storm").mist).toBeGreaterThan(air("rain").mist * 2);
    expect(hazeAt(2000, air("storm"))).toBeGreaterThan(hazeAt(2000, air("rain")));
  });
});

describe("dusk", () => {
  it("keeps the scene lit through civil twilight instead of going black after sunset", () => {
    const place = { latitude: 41.9, longitude: 12.5 };
    // Rome, 28 November (UTC+1): sunset about 16:42, civil twilight ends about 17:13.
    const sunset = getSceneSnapshot(new Date(Date.UTC(2026, 10, 28, 15, 42)), place);
    const dusk = getSceneSnapshot(new Date(Date.UTC(2026, 10, 28, 16, 0)), place);
    const night = getSceneSnapshot(new Date(Date.UTC(2026, 10, 28, 18, 0)), place);
    expect(dusk.sunElev).toBeLessThan(-1);
    expect(dusk.exposure).toBeGreaterThan(night.exposure * 1.8);
    expect(dusk.exposure).toBeGreaterThanOrEqual(sunset.exposure);
  });
});
