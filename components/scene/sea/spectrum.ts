// The sea for a wind: pure numbers, tested (spectrum.test.ts). The waves are a
// JONSWAP sea (Hasselmann et al., 1973: what a wind raises over a stretch of
// water) plus a low swell from far away, always there, so a calm day still
// breathes. waves.ts turns these numbers into moving water on the GPU.

export const GRAVITY = 9.81;

/**
 * Three fields of waves, each tiling over its own size (metres): the swell, the
 * waves, the ripples. 125 divides 1000, so the first two repeat together (the
 * foam's map covers both).
 */
export const PATCHES = [1000, 125, 15] as const;

/** Where one field hands over to the next (radians per metre): each wave belongs to one field only. */
export const BANDS = [0.003, 0.3, 2.5, 42] as const;

/** The stretch of water the wind blows over: a coast's, not an ocean's. */
const FETCH = 100_000;
const SWELL_LENGTH = 110;
const SWELL_HEIGHT = 0.45;
const PEAKEDNESS = 3.3;

export interface Sea {
  /** Wind, metres per second. */
  windSpeed: number;
  alpha: number;
  peak: number;
  swellK: number;
  swellWidth: number;
  swellVariance: number;
  /** How much of the short waves there is: a light air barely wrinkles the water. */
  shortGain: number;
  /** How far the crests are pinched. */
  choppy: number;
  /** Significant wave height, metres. */
  height: number;
  /** The slopes' variance along one axis, for each field. */
  slopeVariance: [number, number, number];
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The weather's wind (0 calm … 1 gale) in metres per second: a clear day is a light breeze, a storm 20 m/s. */
export function windSpeedOf(wind: number) {
  return 1.2 + 18.8 * Math.pow(Math.min(1, Math.max(0, wind)), 1.6);
}

/** The slider's place for a real wind, metres per second (the other way round). */
export function windFor(speed: number) {
  return Math.pow(Math.min(1, Math.max(0, (speed - 1.2) / 18.8)), 1 / 1.6);
}

/** The waves' energy per wavenumber (all directions together), before the bands. */
export function energy(sea: Omit<Sea, "height" | "slopeVariance">, k: number) {
  const omega = Math.sqrt(GRAVITY * k);
  const spread = (omega - sea.peak) / (0.08 * sea.peak);
  const wind =
    ((sea.alpha * GRAVITY * GRAVITY) / omega ** 5) *
    Math.exp(-1.25 * (sea.peak / omega) ** 4) *
    Math.pow(PEAKEDNESS, Math.exp(-0.5 * spread * spread)) *
    (GRAVITY / (2 * omega)) *
    (1 + (sea.shortGain - 1) * smoothstep(0.15, 2.5, k));
  const off = (k - sea.swellK) / sea.swellWidth;
  return wind + (sea.swellVariance / (Math.sqrt(2 * Math.PI) * sea.swellWidth)) * Math.exp(-0.5 * off * off);
}

export function seaFor(wind: number): Sea {
  const windSpeed = windSpeedOf(wind);
  const swellK = (2 * Math.PI) / SWELL_LENGTH;
  const base = {
    windSpeed,
    alpha: 0.076 * Math.pow((windSpeed * windSpeed) / (FETCH * GRAVITY), 0.22),
    peak: 22 * Math.cbrt((GRAVITY * GRAVITY) / (windSpeed * FETCH)),
    swellK,
    swellWidth: swellK * 0.2,
    swellVariance: (SWELL_HEIGHT / 4) ** 2,
    shortGain: 0.42 + 0.58 * smoothstep(2, 8, windSpeed),
    choppy: 0.9 + 0.35 * smoothstep(4, 14, windSpeed),
  };
  let variance = 0;
  const slopes: [number, number, number] = [0, 0, 0];
  for (let band = 0; band < 3; band++) {
    const steps = 48;
    const ratio = Math.pow(BANDS[band + 1] / BANDS[band], 1 / steps);
    let k = BANDS[band] * Math.sqrt(ratio);
    for (let i = 0; i < steps; i++, k *= ratio) {
      const e = energy(base, k) * k * Math.log(ratio);
      variance += e;
      slopes[band] += (e * k * k) / 2;
    }
  }
  return { ...base, height: 4 * Math.sqrt(variance), slopeVariance: slopes };
}
