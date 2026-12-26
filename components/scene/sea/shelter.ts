import { Fn, float, length, min, mix, smoothstep, uniform, vec2 } from "three/tsl";
import { SPOTS } from "../placements";
import { frontArcPosition } from "../random";
import type { Node } from "../nodes";

// Sheltered water: near the rocks and the beach the waves die down, so none
// floods the sand or bares a rock's foot.

const SHELTERS = [
  { placement: SPOTS.cliffRock, reach: 60, left: 0.15 },
  { placement: SPOTS.seaStacks, reach: 60, left: 0.15 },
  { placement: SPOTS.seaStacksSmall, reach: 60, left: 0.15 },
  { placement: SPOTS.beach, reach: 220, left: 0.04 },
].map(({ placement, reach, left }) => {
  const at = frontArcPosition(placement.radius, placement.angle, placement.y);
  return { x: at.x, z: at.z, radius: placement.halfExtent * placement.scale, reach, left };
});

/** 1 where the land stands, 0 on the open sea of the 404 page (world.ts). */
export const land = uniform(1);

/** How much of the waves reaches a point on the water, 0 … 1. */
export const sheltered: Node = Fn(([p]: Node[]) => {
  const open = float(1).toVar();
  for (const { x, z, radius, reach, left } of SHELTERS) {
    open.assign(min(open, mix(float(left), float(1), smoothstep(radius, radius + reach, length(p.sub(vec2(x, z)))))));
  }
  return mix(float(1), open, land);
});
