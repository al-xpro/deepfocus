import { describe, expect, it } from "vitest";
import { ARROW, panelPath } from "./panelShape";

const panel = { width: 336, height: 400, radius: 28 };

/** Every point the path passes through or is pulled toward. */
function points(path: string) {
  return [...path.replace(/A[\d.]+ [\d.]+ 0 0 1 /g, "L").matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);
}

describe("panelPath", () => {
  it("stands the arrow on the top edge, pointing up at its trigger", () => {
    const path = points(panelPath({ ...panel, arrowX: 200, edge: "top" }));
    expect(path).toContainEqual([200, 0]);
    expect(Math.max(...path.map(([, y]) => y))).toBe(ARROW.height + panel.height);
  });

  it("stands the arrow on the bottom edge, pointing down", () => {
    const path = points(panelPath({ ...panel, arrowX: 200, edge: "bottom" }));
    expect(path).toContainEqual([200, panel.height + 2 * ARROW.height]);
    expect(Math.min(...path.map(([, y]) => y))).toBe(ARROW.height);
  });

  it("is a plain rounded rectangle without an arrow", () => {
    expect(panelPath({ ...panel, arrowX: null, edge: "top" })).not.toContain("Q");
  });

  it("keeps the arrow off the rounded corners", () => {
    const near = points(panelPath({ ...panel, arrowX: 2, edge: "top" }));
    const tip = near.find(([, y]) => y === 0);
    expect(tip?.[0]).toBeGreaterThanOrEqual(panel.radius + ARROW.width / 2);
  });

  it("draws one closed line", () => {
    const path = panelPath({ ...panel, arrowX: 100, edge: "top" });
    expect(path.match(/M/g)).toHaveLength(1);
    expect(path.endsWith("Z")).toBe(true);
  });
});
