import type { MaterialTuning } from "./models";

// Where each model of the landscape sits, as plain numbers: the scene
// (landscape.tsx) adds each one's materials and night look; the gulls' map of
// the rocks (life/rockMap.ts) is measured from the same places.

/**
 * `radius` and `angle` place a model on the water (0° straight ahead of the
 * starting view, 90° to its right). `halfExtent` is half the model's widest
 * horizontal size at scale 1 (measured), so the dolphins' obstacles come from
 * the real footprint.
 */
export interface Spot {
  url: string;
  radius: number;
  angle: number;
  y: number;
  scale: number;
  rotationY: number;
  halfExtent: number;
}

/**
 * A model in its place, as the scene draws it. `night` scales how much its
 * color is raised at night (landNight): the promontory's canopy faces the sky
 * and gathers more of its light than the steep rocks; the volcano is far out in
 * the haze.
 */
export interface Placement extends Spot {
  tuning: MaterialTuning;
  night?: number;
  /** The most saturated its own lit color may be (LocalHazeOptions.chroma). */
  chroma?: number;
}

export const SPOTS = {
  // Its base under the sea is cut off in the file at 7 of its units, where y −14 and
  // scale 2 put the sea (optimize-models.mjs, cutBelow): move one, move the other.
  promontory: { url: "/models/promontory.glb", radius: 2000, angle: 20, y: -14, scale: 2, rotationY: -0.2, halfExtent: 190 },
  // DEEP C's "Beach 003": a round scan 0.69 units across, about 175 m here. A bare
  // sheet of sand (no sides), its dunes 0.008–0.026 above its lowest point, its rim
  // as high as its middle: shapeBeach lifts its hollows out of the sea and runs its
  // edge down under it. `y` puts the sea at BEACH_WATERLINE on it. Its pale sand is
  // kept darker than the rocks at night.
  beach: { url: "/models/beach.glb", radius: 900, angle: 150, y: -2.75, scale: 250, rotationY: 1, halfExtent: 0.35 },
  // The stacks near the viewer. Gulls perch on them: moving one means measuring the
  // gulls' map of the rocks again (life/rockMap.test.ts).
  cliffRock: { url: "/models/cliff_rock.glb", radius: 200, angle: 200, y: -2, scale: 1, rotationY: 0, halfExtent: 12 },
  seaStacks: { url: "/models/group_of_cliff_1.glb", radius: 170, angle: 210, y: 0, scale: 0.01, rotationY: 0, halfExtent: 1200 },
  seaStacksSmall: { url: "/models/group_of_cliff_2.glb", radius: 230, angle: 180, y: 0, scale: 0.01, rotationY: 1, halfExtent: 1370 },
  // An active volcano very far out, a small silhouette in the haze (the camera sees 20,000 units).
  volcano: { url: "/models/volcano.glb", radius: 18500, angle: 275, y: -2, scale: 22, rotationY: 0.6, halfExtent: 50 },
} satisfies Record<string, Spot>;
