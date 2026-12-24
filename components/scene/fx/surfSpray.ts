import * as THREE from "three";
import { exposure, setAt, shores, surgeAt, SWELL_WAY, type Foot } from "../sea/shore";
import { waterFx } from "./waterPools";

// Spray where the sea strikes the land: as a surge rises against a point of the rocks'
// foot (the one that lifts the foam and the white water there, sea/shore.ts), and the
// sea is strong enough, it goes up in a burst and the wind carries it off.

/** The weakest blow that throws spray. */
const LEAST = 0.2;
/** It strikes when the surge is this far up. */
const STRIKES = 0.5;

interface Strand {
  feet: Foot[];
  exposed: number[];
  /** How far up its set's height the surge was at each foot in the last frame. */
  last: Float32Array;
  /** How big its bursts are: the promontory's are seen from two kilometers away. */
  size: number;
}

const strand = (feet: Foot[], size: number): Strand => ({ feet, exposed: feet.map(([, , x, z]) => exposure(x, z)), last: new Float32Array(feet.length).fill(1), size });

const strands = [
  strand(shores.feet.stacks, 1),
  // Only the sides the viewer sees.
  strand(shores.feet.promontory.filter(([, , , outZ]) => outZ > -0.35), 4.2),
];

/** Once a frame: `clock` and `power` are the surf's (sea/shoreNodes.ts), `wind` 0 … 1. */
export function stepSurfSpray(clock: number, power: number, wind: number) {
  for (const { feet, exposed, last, size } of strands) {
    for (let i = 0; i < feet.length; i++) {
      const [x, z, outX, outZ] = feet[i];
      const set = setAt(x, clock);
      const now = surgeAt(x, z, clock) / set;
      if (last[i] < STRIKES && now >= STRIKES) {
        const blow = set * exposed[i] * power * THREE.MathUtils.lerp(0.7, 1.25, Math.random());
        if (blow > LEAST) waterFx.burst(x, z, outX, outZ, Math.min(1, blow), size, SWELL_WAY.x * wind, SWELL_WAY.y * wind);
      }
      last[i] = now;
    }
  }
}
