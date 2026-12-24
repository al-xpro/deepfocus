import { describe, expect, it } from "vitest";
import { PRESETS } from "../weather";
import { PATCHES, seaFor, windFor, windSpeedOf } from "./spectrum";

describe("the sea for a wind", () => {
  it("grows with the wind, all the way", () => {
    let last = 0;
    for (let wind = 0; wind <= 1; wind += 0.05) {
      const { height } = seaFor(wind);
      expect(height).toBeGreaterThan(last);
      last = height;
    }
  });

  it("is gentle on a clear day and rough in a storm", () => {
    expect(seaFor(PRESETS.clear.wind).height).toBeLessThan(0.8);
    expect(seaFor(PRESETS.storm.wind).height).toBeGreaterThan(2.5);
    expect(seaFor(PRESETS.storm.wind).height).toBeLessThan(5);
  });

  it("changes smoothly: no jump a weather fade would show", () => {
    for (let wind = 0; wind < 1; wind += 0.01) {
      expect(seaFor(wind + 0.01).height - seaFor(wind).height).toBeLessThan(0.08);
    }
  });

  it("has slopes a real sea has (Cox and Munk, 1954)", () => {
    const { slopeVariance } = seaFor(1);
    const total = 2 * slopeVariance.reduce((sum, value) => sum + value, 0);
    const measured = 0.003 + 0.00512 * windSpeedOf(1);
    expect(total).toBeGreaterThan(measured * 0.35);
    expect(total).toBeLessThan(measured * 1.2);
  });

  it("finds the slider's place for a real wind, and back", () => {
    for (const speed of [2, 5, 9, 14, 19]) expect(windSpeedOf(windFor(speed))).toBeCloseTo(speed, 5);
    expect(windFor(0)).toBe(0);
    expect(windFor(40)).toBe(1);
  });

  it("keeps the swell and the waves tiling together, for the foam", () => {
    expect(PATCHES[0] % PATCHES[1]).toBe(0);
  });
});
