import { SWELL_WAY } from "./sea/shore";

// The wind, for everything it moves besides the sea: the clouds, the rain and the snow,
// what blows about each season, the volcano's plume, the gulls. The visitor's slider or
// the place's own wind (windPreference.ts), easing; it blows the way the swell runs.

export const breeze = {
  /** 0 calm … 1 a gale. */
  strength: 0.2,
  /** The gusts, 0 … 1: they swell and ease every few seconds. */
  gust: 0.5,
  x: SWELL_WAY.x,
  z: SWELL_WAY.y,
  /** How far it has carried the air near the sea so far, meters: moved by it, nothing jumps as the wind changes. */
  carried: 0,
};

/** Meters a second, near the sea. */
const SPEED = (strength: number) => 1.5 + 17 * strength;

/** Once a frame (world.ts). */
export function stepBreeze(dt: number, time: number, strength: number, reduced: boolean) {
  breeze.strength = strength;
  breeze.gust = reduced ? 0.4 : 0.5 + 0.3 * Math.sin(time * 0.61) * Math.sin(time * 0.23 + 1.3) + 0.2 * Math.sin(time * 1.13 + 0.7);
  breeze.carried += dt * SPEED(strength) * (0.75 + 0.5 * breeze.gust) * (reduced ? 0.3 : 1);
}
