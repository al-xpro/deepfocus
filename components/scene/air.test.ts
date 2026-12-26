import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Air } from "./air";

const at = (elevation: number) => Air.sunlight(Math.sin((elevation * Math.PI) / 180), new Vector3() as never) as unknown as Vector3;

describe("sunlight through the air", () => {
  it("is nearly white overhead, and most of it gets through", () => {
    const { x, y, z } = at(80);
    expect(y).toBeGreaterThan(0.7);
    expect(x / z).toBeLessThan(1.45);
  });

  it("turns gold as the sun gets low, then red", () => {
    const low = at(5);
    expect(low.x / low.z).toBeGreaterThan(3);
    expect(at(1).x / at(1).y).toBeGreaterThan(low.x / low.y);
  });

  it("dims all the way down, and is gone once the sun has set", () => {
    let last = Infinity;
    for (let elevation = 80; elevation >= 0; elevation -= 5) {
      const { y } = at(elevation);
      expect(y).toBeLessThan(last);
      last = y;
    }
    expect(at(-2).length()).toBe(0);
  });
});
