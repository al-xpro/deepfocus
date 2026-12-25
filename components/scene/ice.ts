import type { Obstacle } from "./dolphins/brain";

// Where the sea freezes in winter: a frozen bay behind the starting view,
// around the sea stacks and the beach (pack ice that breaks into floes toward
// its edge, drawn by the water's shader, sea/extras.ts). Small floes drift near
// the viewer too (fx/SeasonDrift.tsx).

/**
 * The eye turns around the scene's middle, up to 91 units from it: no ice within this
 * distance of the middle, frozen (sea/extras.ts) or adrift (fx/SeasonDrift.tsx). Kept
 * away only from where the eye was, a block waited right under the view as it turned.
 */
export const NO_ICE_WITHIN = 145;

/** The frozen areas: centers on the water and radii, before their ragged edge. */
export const ICE_LOBES: Array<{ x: number; z: number; radius: number }> = [
  // Kept behind the camera's reach when it faces ahead: no floe under the starting view.
  { x: -40, z: 310, radius: 150 }, // around the sea stacks
  { x: 170, z: 470, radius: 220 },
  { x: 430, z: 730, radius: 290 }, // around the beach
];

/** What the dolphins steer around while the sea is frozen. */
export const ICE_OBSTACLES: Obstacle[] = ICE_LOBES.map((lobe) => ({ x: lobe.x, z: lobe.z, radius: lobe.radius + 60 }));

/** True where a point on the water may be frozen (inside a lobe, with room for the ragged edge). */
export function mayBeIce(x: number, z: number) {
  return ICE_LOBES.some((lobe) => Math.hypot(x - lobe.x, z - lobe.z) < lobe.radius + 90);
}
