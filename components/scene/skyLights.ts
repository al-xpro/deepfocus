// When the sky's rarer lights show, and how strongly: pure, tested
// (skyLights.test.ts). The rainbow (Rainbow.tsx), winter's aurora (Aurora.tsx),
// summer's heat shimmer by day (HeatShimmer.tsx, and the far sea's reflection
// in waterShader.ts) and bioluminescence by night (waterShader.ts).

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/**
 * The rainbow, 0 … 1: rain lately (`afterRain`, 1 while it rains, fading
 * after), sun on the rain (a sky not overcast), the sun up but under 42° (any
 * higher and the bow is below the horizon), and no fog.
 */
export function rainbowStrength({ afterRain, cloud, fog, sunElev }: { afterRain: number; cloud: number; fog: number; sunElev: number }) {
  const sunOnRain = 1 - smoothstep(0.55, 0.9, cloud);
  const sunLow = smoothstep(1, 5, sunElev) * (1 - smoothstep(32, 42, sunElev));
  return clamp01(afterRain) * sunOnRain * sunLow * (1 - smoothstep(0.1, 0.4, fog));
}

/** How strong the aurora is at a latitude: none in the tropics, faint at mid latitudes, full near the polar circle. */
export function auroraLatitude(latitude: number) {
  const l = Math.abs(latitude);
  return smoothstep(28, 40, l) * (0.6 + 0.4 * smoothstep(50, 65, l));
}

/** The aurora, 0 … 1: a dark winter night, a sky clear enough, and the latitude. */
export function auroraStrength({
  sunElev,
  winter,
  cloud,
  fog,
  latitude,
}: {
  sunElev: number;
  winter: boolean;
  cloud: number;
  fog: number;
  latitude: number;
}) {
  if (!winter) return 0;
  const night = smoothstep(9, 15, -sunElev);
  const clearSky = (1 - smoothstep(0.6, 0.92, cloud)) * (1 - smoothstep(0.1, 0.4, fog));
  return night * clearSky * auroraLatitude(latitude);
}

/**
 * Summer's heat shimmer, 0 … 1: the air over a sun-warmed sea wavers far out,
 * at the horizon. `summer` is how much the scene shows summer (eased, 0 … 1).
 * Needs the sun well up and on the water (a sky not overcast), and nothing
 * falling and no fog; a little stronger over a warm sea.
 */
export function heatShimmer({
  summer,
  warmth,
  sunElev,
  cloud,
  rain,
  fog,
  hail,
}: {
  summer: number;
  warmth: number;
  sunElev: number;
  cloud: number;
  rain: number;
  fog: number;
  hail: number;
}) {
  const sun = smoothstep(6, 24, sunElev) * (1 - smoothstep(0.55, 0.9, cloud));
  const dry = 1 - smoothstep(0.02, 0.2, rain + hail + fog);
  return clamp01(summer) * sun * dry * (0.75 + 0.25 * clamp01(warmth));
}

/**
 * Summer's bioluminescence, 0 … 1: plankton lighting up blue where the water
 * moves, on dark summer nights. `summer` as above; `moonLight` 0 … 1 (a bright
 * moon washes it out a little). Any weather: rain sets it sparkling.
 */
export function bioluminescence({ summer, sunElev, moonLight }: { summer: number; sunElev: number; moonLight: number }) {
  const night = smoothstep(7, 13, -sunElev);
  return clamp01(summer) * night * (1 - 0.45 * clamp01(moonLight));
}
