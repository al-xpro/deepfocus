import { describe, expect, it } from "vitest";
import { shapeBeach } from "../beachShape";
import { placedModel } from "../placedModel.fixture";
import { SPOTS } from "../placements";
import { frontArcPosition } from "../random";
import { exposure, FAR, measureFeet, measureField, shoreDistance, shores, surgeAt, SWELL_WAY } from "./shore";

// The waterlines are measured here, from the models in their places, and kept in shore.json
// for the page. A model or its place changed: `npx vitest run -u` measures them again.

describe("the shore", () => {
  it("is measured from the models in their places (npx vitest run -u measures it again)", async () => {
    const [cliff, stacks, columns, beach, promontory] = await Promise.all([
      placedModel(SPOTS.cliffRock), placedModel(SPOTS.seaStacks), placedModel(SPOTS.seaStacksSmall), placedModel(SPOTS.beach, shapeBeach), placedModel(SPOTS.promontory),
    ]);
    const rocks = [cliff, stacks, columns];
    const fields = { stacks: measureField(rocks, 2, 46), beach: measureField([beach], 3, 57) };
    const feet = { stacks: measureFeet(rocks, 1, 4.5), promontory: measureFeet([promontory], 9, 26) };
    const line = (entries: Record<string, unknown>) => Object.entries(entries).map(([name, value]) => `    "${name}": ${JSON.stringify(value)}`).join(",\n");
    await expect(`{\n  "fields": {\n${line(fields)}\n  },\n  "feet": {\n${line(feet)}\n  }\n}\n`).toMatchFileSnapshot("./shore.json");
  }, 60_000);

  it("knows land from water, and how far the land is", () => {
    for (const name of ["cliffRock", "beach"] as const) {
      const spot = SPOTS[name];
      const { x, z } = frontArcPosition(spot.radius, spot.angle, 0);
      expect(shoreDistance(x, z)).toBeLessThan(0);
      const radius = spot.halfExtent * spot.scale;
      const off = shoreDistance(x + radius + 20, z);
      expect(off).toBeGreaterThan(10);
      expect(off).toBeLessThan(45);
    }
    expect(shoreDistance(0, -500)).toBe(FAR);
  });

  it("sends spray up only where the swell strikes", () => {
    for (const feet of [shores.feet.stacks, shores.feet.promontory]) {
      expect(feet.length).toBeGreaterThan(5);
      for (const [, , outX, outZ] of feet) expect(outX * SWELL_WAY.x + outZ * SWELL_WAY.y).toBeLessThan(0.1);
    }
    expect(exposure(-SWELL_WAY.x, -SWELL_WAY.y)).toBeCloseTo(1);
    expect(exposure(SWELL_WAY.x, SWELL_WAY.y)).toBeCloseTo(0.3);
  });

  it("surges between 0 and 1, about every seven seconds", () => {
    let peaks = 0;
    let [before, now] = [surgeAt(10, 180, 0), surgeAt(10, 180, 0.1)];
    for (let t = 0.2; t < 70; t += 0.1) {
      const next = surgeAt(10, 180, t);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThanOrEqual(1);
      if (now > before && now >= next) peaks++;
      [before, now] = [now, next];
    }
    expect(peaks).toBeGreaterThanOrEqual(8);
    expect(peaks).toBeLessThanOrEqual(12);
  });
});
