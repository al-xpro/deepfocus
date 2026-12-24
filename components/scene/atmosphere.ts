import * as THREE from "three";
import type { Weather } from "./weather";

// The atmosphere: one haze for the whole scene, whose color is the sky's own
// horizon, measured from the sky shader whenever the sky changes. It's mixed
// in before tone mapping, in the same light as the sky, so a distant island
// fades into exactly the color of the sky behind it at every hour and in every
// weather (a fixed haze color, mixed in after tone mapping, turned the
// promontory white under a dark storm sky).
//
// Two kinds of air, both read from the weather:
//   - haze: clear distance air, thickening with the square of the distance;
//   - mist: fog, rain, snow and hail, which closes in quickly and then slowly:
//     in fog the rocks nearby are faint, the islands barely there, the far sea
//     gone.
// The sea and the sky take the same color through their own shaders (sea/sea.ts,
// skyLight.ts, which also measures it): the sea fogs over by distance, the sky's lower band fills in.

/** How many directions around the horizon the haze is measured in. */
export const HAZE_RING = 8;

/** Uniforms shared by the sea and the sky shaders. */
export const atmosphere = {
  /** The haze color: the sky's horizon all around, averaged; linear and in the sky's own range. */
  uHazeColor: { value: new THREE.Color(0.6, 0.7, 0.8) },
  /**
   * The horizon's color in eight directions (index i faces the bearing
   * atan2(z, x) = i × 45°): brighter toward the sun, darker away from it.
   */
  uHazeRing: { value: Array.from({ length: HAZE_RING }, () => new THREE.Color(0.6, 0.7, 0.8)) },
  /** The sea's fog density (exp²): low in clear air, high in fog, so the horizon disappears. */
  uSeaFog: { value: 0 },
  /** The mist density (as the Haze's): the sea near the viewer fogs over as the rocks do. */
  uMist: { value: 0 },
  /** How much of the sky's lower band fills with the haze (fog, storms, snow). */
  uSkyFog: { value: 0 },
  /** How high that band reaches, as the sine of the elevation. */
  uSkyFogTop: { value: 0.05 },
  /** Summer's heat shimmer, 0 … 1 (skyLights.ts): the far sea's reflection and the far land waver. */
  uHeat: { value: 0 },
  /** Seconds, for the shimmer. */
  uHeatClock: { value: 0 },
};

/** Whether the haze has its first color (measured, or the fallback): the scene isn't drawn before. */
export const hazeMeasure = { settled: false };

/** At most this many landmarks can ask for the sky right behind them. */
const MAX_BEHIND = 4;

/**
 * The sky measured right behind a landmark, at its own height above the
 * horizon, for the few that need more than the haze ring: the ring is eight
 * directions blended over half the horizon, and at sunrise and sunset it
 * carried the sun's narrow red glow round to the volcano, 60° away, which
 * then glowed orange against a blue-grey sky.
 */
export const skyBehind: Array<{ bearing: number; low: number; high: number; color: THREE.Color }> = [];

/**
 * Asks the horizon probe to measure the sky toward a point on the water,
 * between two elevations (degrees). Returns the color it keeps up to date.
 */
export function watchSkyBehind(x: number, z: number, low: number, high: number) {
  const bearing = Math.atan2(z, x);
  const found = skyBehind.find((entry) => Math.abs(entry.bearing - bearing) < 1e-4 && entry.low === low && entry.high === high);
  if (found) return found.color;
  if (skyBehind.length >= MAX_BEHIND) throw new Error("watchSkyBehind: too many landmarks");
  const entry = { bearing, low, high, color: new THREE.Color(0.6, 0.7, 0.8) };
  hazeToward(x, z, entry.color);
  skyBehind.push(entry);
  return entry.color;
}

/** The horizon's color toward a point on the water, from the viewer's pivot (the haze ring, as the shader reads it). */
export function hazeToward(x: number, z: number, target: THREE.Color) {
  const ring = atmosphere.uHazeRing.value;
  const bearing = Math.atan2(z, x);
  const f = ((bearing < 0 ? bearing + Math.PI * 2 : bearing) / (Math.PI * 2)) * HAZE_RING;
  const i = Math.floor(f);
  const t = f - i;
  // Called every frame: plain numbers, nothing allocated.
  const a = ring[(i + HAZE_RING - 1) % HAZE_RING];
  const b = ring[i % HAZE_RING];
  const c = ring[(i + 1) % HAZE_RING];
  const d = ring[(i + 2) % HAZE_RING];
  const w0 = (1 - t) ** 3 / 6;
  const w1 = (3 * t ** 3 - 6 * t * t + 4) / 6;
  const w2 = (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6;
  const w3 = t ** 3 / 6;
  target.r = a.r * w0 + b.r * w1 + c.r * w2 + d.r * w3;
  target.g = a.g * w0 + b.g * w1 + c.g * w2 + d.g * w3;
  target.b = a.b * w0 + b.b * w1 + c.b * w2 + d.b * w3;
  return target;
}

export interface HazeParams {
  density: number;
  mist: number;
  seaFog: number;
  skyFog: number;
  skyFogTop: number;
}

/**
 * The air for a weather: pure, so it's tested with the weather model. `heat`
 * is summer's heat shimmer (skyLights.ts): a milkier horizon, the far sea
 * paling into it.
 */
export function hazeFor(weather: Weather, target: HazeParams, heat = 0): HazeParams {
  const { cloud, rain, snow, fog, storm, hail } = weather;
  target.density = (0.000042 + cloud * 0.000014 + rain * 0.00003 + snow * 0.00004 + hail * 0.00003) * (1 + 0.35 * heat);
  // Mist densities: 1 / the distance where the air is about two thirds there.
  // Fog counts more the thicker it is (a little haze in rain, a wall in fog).
  target.mist = Math.pow(fog, 1.5) / 200 + rain / 15000 + storm / 2500 + snow / 2000 + hail / 3000;
  target.seaFog = 0.000018 + fog * 0.0009 + rain * 0.00005 + storm * 0.00012 + snow * 0.00014 + hail * 0.0001 + heat * 0.000014;
  // Under a cloud deck the horizon's bright band fills in too: the sea meets grey air, not a white line.
  const deck = Math.min(1, Math.max(0, (cloud - 0.6) / 0.4));
  target.skyFog = Math.min(1, fog + 0.45 * storm + 0.4 * snow + 0.35 * rain + 0.4 * hail + 0.35 * deck + 0.3 * heat);
  // In fog the haze climbs far up the sky: no blue, no cloud shapes, just grey air.
  target.skyFogTop = 0.04 + 0.6 * fog + 0.08 * storm + 0.07 * snow + 0.06 * hail + 0.02 * heat;
  return target;
}
