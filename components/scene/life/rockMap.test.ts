import { describe, expect, it } from "vitest";
import { SPOTS } from "../placements";
import { placedModel } from "../placedModel.fixture";
import { frontArcPosition } from "../random";
import { measureRock, perchesOn, rockHeightAt, rockTop, setRocksPresent, type RockField, type RockName } from "./rockMap";

// The gulls' map of the rocks is measured here, from the models in their places,
// and kept in rockMap.json for the page. A rock model or its place changed:
// `npx vitest run -u` measures it again.

const NAMES: RockName[] = ["cliffRock", "seaStacks", "seaStacksSmall"];

/** One rock a line. */
function format(fields: Record<RockName, RockField>) {
  const lines = NAMES.map((name) => `    "${name}": ${JSON.stringify(fields[name])}`);
  return `{\n  "rocks": {\n${lines.join(",\n")}\n  }\n}\n`;
}

describe("the gulls' map of the rocks", () => {
  it("is measured from the rock models in their places (npx vitest run -u measures it again)", async () => {
    const fields = {} as Record<RockName, RockField>;
    for (const name of NAMES) fields[name] = measureRock(await placedModel(SPOTS[name]));
    await expect(format(fields)).toMatchFileSnapshot("./rockMap.json");
  }, 60_000);

  it("has a spot to perch on each of the three stacks, the tall one in the middle too", () => {
    for (const name of NAMES) {
      const perches = perchesOn([name]);
      expect(perches.length).toBeGreaterThanOrEqual(1);
      for (const perch of perches) expect(perch.y).toBeGreaterThan(4);
    }
  });

  it("knows where rock stands, only for the rocks that have arrived", () => {
    setRocksPresent([]);
    const spot = SPOTS.cliffRock;
    const at = frontArcPosition(spot.radius, spot.angle, spot.y);
    expect(rockHeightAt(at.x, at.z)).toBe(-Infinity);
    setRocksPresent(NAMES);
    expect(rockHeightAt(at.x, at.z)).toBeGreaterThan(10);
    expect(rockTop()).toBeGreaterThan(10);
    // Open water, far from every rock.
    expect(rockHeightAt(0, -500)).toBe(-Infinity);
  });
});
