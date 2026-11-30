import type { Obstacle } from "../dolphins/brain";

// Where the gulls are on the water right now, for the dolphins to keep away
// from: a pod surfacing or leaping among floating gulls looked wrong. Rebuilt
// each frame by Gulls.tsx from preallocated entries; read by Dolphins.tsx.

/** One entry per gull landing on or floating on the water. */
export const gullsOnWater: Obstacle[] = [];
