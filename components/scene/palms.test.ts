import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { shapeBeach } from "./beachShape";
import { PALMS, palmAt } from "./palms";
import { SPOTS } from "./placements";
import { placedModel } from "./placedModel.fixture";

// The sand under each palm is measured here, on the beach's model in its place, and kept in
// palmGround.json for the page. A palm or the beach moved: `npx vitest run -u` measures it again.

describe("the palms on the beach", () => {
  it("stand on the sand, above the water (npx vitest run -u measures it again)", async () => {
    const beach = await placedModel(SPOTS.beach, shapeBeach);
    beach.updateWorldMatrix(true, true);
    const down = new THREE.Raycaster();
    const ground = PALMS.map((palm) => {
      down.set(palmAt(palm).setY(400), new THREE.Vector3(0, -1, 0));
      return down.intersectObject(beach, true)[0]?.point.y ?? -Infinity;
    });
    // Higher than the flats the tide wets.
    ground.forEach((y, i) => expect(y, `palm ${i}`).toBeGreaterThan(1));
    await expect(`[${ground.map((y) => y.toFixed(2)).join(", ")}]\n`).toMatchFileSnapshot("./palmGround.json");
  }, 60_000);

  it("don't look planted: uneven gaps, and neither the tall ones nor the short ones side by side in step", () => {
    const seen = [...PALMS].sort((a, b) => a.across - b.across);
    const gaps = seen.slice(1).map((palm, i) => palm.across - seen[i].across);
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeGreaterThan(3);
    expect(new Set(PALMS.map(({ size }) => size)).size).toBe(PALMS.length);
  });
});
