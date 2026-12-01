import { describe, expect, it } from "vitest";
import { auroraStrength, bioluminescence, heatShimmer, rainbowStrength } from "./skyLights";

describe("the rainbow", () => {
  const afterRain = { afterRain: 1, cloud: 0.4, fog: 0, sunElev: 15 };

  it("shows when rain clears with a low sun", () => {
    expect(rainbowStrength(afterRain)).toBeGreaterThan(0.9);
  });

  it("needs the sun on the rain, the sun under 42°, recent rain and no fog", () => {
    expect(rainbowStrength({ ...afterRain, cloud: 1 })).toBe(0);
    expect(rainbowStrength({ ...afterRain, sunElev: 50 })).toBe(0);
    expect(rainbowStrength({ ...afterRain, sunElev: -3 })).toBe(0);
    expect(rainbowStrength({ ...afterRain, afterRain: 0 })).toBe(0);
    expect(rainbowStrength({ ...afterRain, fog: 1 })).toBe(0);
  });
});

describe("the aurora", () => {
  const night = { sunElev: -30, winter: true, cloud: 0, fog: 0, latitude: 64 };

  it("shows on a clear winter night, strongest near the polar circle", () => {
    expect(auroraStrength(night)).toBeGreaterThan(0.95);
    expect(auroraStrength({ ...night, latitude: 42 })).toBeGreaterThan(0.5);
    expect(auroraStrength({ ...night, latitude: 42 })).toBeLessThan(auroraStrength(night));
    expect(auroraStrength({ ...night, latitude: -64 })).toBeGreaterThan(0.95);
  });

  it("never in the tropics, by day or twilight, outside winter, under cloud or in fog", () => {
    expect(auroraStrength({ ...night, latitude: 18 })).toBe(0);
    expect(auroraStrength({ ...night, sunElev: -5 })).toBe(0);
    expect(auroraStrength({ ...night, winter: false })).toBe(0);
    expect(auroraStrength({ ...night, cloud: 1 })).toBe(0);
    expect(auroraStrength({ ...night, fog: 1 })).toBe(0);
  });
});

describe("summer's heat shimmer", () => {
  const noon = { summer: 1, warmth: 0.6, sunElev: 60, cloud: 0, rain: 0, fog: 0, hail: 0 };

  it("wavers on a sunny summer day", () => {
    expect(heatShimmer(noon)).toBeGreaterThan(0.85);
    expect(heatShimmer({ ...noon, cloud: 0.45 })).toBeGreaterThan(0.8);
  });

  it("never outside summer, at night or with a low sun, under a cloud deck, in rain, hail or fog", () => {
    expect(heatShimmer({ ...noon, summer: 0 })).toBe(0);
    expect(heatShimmer({ ...noon, sunElev: -10 })).toBe(0);
    expect(heatShimmer({ ...noon, sunElev: 4 })).toBe(0);
    expect(heatShimmer({ ...noon, cloud: 1 })).toBe(0);
    expect(heatShimmer({ ...noon, rain: 0.42 })).toBe(0);
    expect(heatShimmer({ ...noon, hail: 1 })).toBe(0);
    expect(heatShimmer({ ...noon, fog: 1 })).toBe(0);
  });
});

describe("summer's bioluminescence", () => {
  const night = { summer: 1, sunElev: -30, moonLight: 0 };

  it("glows on a dark summer night, a little less under a bright moon", () => {
    expect(bioluminescence(night)).toBe(1);
    expect(bioluminescence({ ...night, moonLight: 1 })).toBeGreaterThan(0.5);
    expect(bioluminescence({ ...night, moonLight: 1 })).toBeLessThan(1);
  });

  it("never by day or in twilight, never outside summer", () => {
    expect(bioluminescence({ ...night, sunElev: 10 })).toBe(0);
    expect(bioluminescence({ ...night, sunElev: -5 })).toBe(0);
    expect(bioluminescence({ ...night, summer: 0 })).toBe(0);
  });
});
