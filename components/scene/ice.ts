import type { Obstacle } from "./dolphins/brain";

// Where the sea freezes in winter: a frozen bay behind the starting view,
// around the sea stacks and the beach (pack ice that breaks into floes toward
// its edge, drawn by the water's shader, Ocean.tsx). Small floes drift near
// the viewer too (fx/SeasonDrift.tsx).

/**
 * Winter's ice, adrift or frozen into the bay: clear, the color of the water it
 * floats in (opaque white looked like plates laid on the ocean), the sea
 * showing through it.
 */
export const ICE_TINTS = ["#9fd4dc", "#b3dee4", "#8cc6d2"];
export const ICE_OPACITY = 0.55;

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
