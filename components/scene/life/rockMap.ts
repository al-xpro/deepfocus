import * as THREE from "three";
import measured from "./rockMap.json";

// The gulls' map of the rocks: where rock stands (so their paths keep clear of
// the stacks, which are taller than the circles on the water the dolphins
// use), and where they can perch. Measured once from the models by casting
// rays down onto them (rockMap.test.ts writes rockMap.json); the page only
// reads the numbers. Measured in the browser, the rays held the page for
// about 0.7 s on a phone as the rocks arrived.

export type RockName = "cliffRock" | "seaStacks" | "seaStacksSmall";

/** A rock's heights on a square grid: the highest rock within ROCK_MARGIN of each cell (null: none). */
export interface RockField {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  /** Its highest point. */
  top: number;
  heights: Array<number | null>;
  /** Spots to perch on: [x, y, z], the ground a gull's feet stand on. */
  perches: Array<[number, number, number]>;
}

/** Cell size, in scene units. */
export const ROCK_STEP = 2;
/** Each cell holds the highest rock within this reach, so a point tested against it keeps a whole gull clear, wings and all. */
export const ROCK_MARGIN = 10;

// ── Measuring (in the test, from the models) ────────────────────────────────

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

/** The rock's heights, cast straight down every ROCK_STEP across its bounds, widened by ROCK_MARGIN. */
function measureHeights(rock: THREE.Object3D) {
  const raycaster = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const origin = new THREE.Vector3();
  const box = new THREE.Box3();
  const reach = Math.ceil(ROCK_MARGIN / ROCK_STEP);
  rock.updateWorldMatrix(true, true);
  box.setFromObject(rock);
  const x0 = box.min.x - ROCK_MARGIN;
  const z0 = box.min.z - ROCK_MARGIN;
  const nx = Math.ceil((box.max.x - box.min.x + 2 * ROCK_MARGIN) / ROCK_STEP) + 1;
  const nz = Math.ceil((box.max.z - box.min.z + 2 * ROCK_MARGIN) / ROCK_STEP) + 1;
  const raw = new Float32Array(nx * nz).fill(-Infinity);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * ROCK_STEP;
      const z = z0 + j * ROCK_STEP;
      if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
      raycaster.set(origin.set(x, box.max.y + 10, z), down);
      const hit = raycaster.intersectObject(rock, true)[0];
      if (hit) raw[j * nx + i] = hit.point.y;
    }
  }
  // Widened: the highest within reach, along x and then along z (a square, on the safe side).
  const rows = new Float32Array(nx * nz).fill(-Infinity);
  const heights = new Float32Array(nx * nz).fill(-Infinity);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++)
      for (let k = Math.max(0, i - reach); k <= Math.min(nx - 1, i + reach); k++) rows[j * nx + i] = Math.max(rows[j * nx + i], raw[j * nx + k]);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++)
      for (let k = Math.max(0, j - reach); k <= Math.min(nz - 1, j + reach); k++) heights[j * nx + i] = Math.max(heights[j * nx + i], rows[k * nx + i]);
  return { x0, z0, nx, nz, top: box.max.y, heights };
}

/** How level the ground must be for a gull: how upright, and how much higher or lower a step away. */
const FLAT = { steps: 18, upright: 0.9, uneven: 0.55 };
/** On a rock with no flat top (the tall stack in the middle), the gentle saddle by its summit will do. */
const SADDLE = { steps: 42, upright: 0.76, uneven: 0.98 };

/** Where gulls perch on a rock: its flat top, or else the gentlest place by its summit. */
function measurePerches(rock: THREE.Object3D) {
  const flat = perchesWithin(rock, FLAT);
  return flat.length > 0 ? flat : perchesWithin(rock, SADDLE);
}

/**
 * Only near the rock's summit, with room for the feet all round (a gull on a
 * steep ledge stood half in the air beside the rock). At most two, a body
 * length apart.
 */
function perchesWithin(rock: THREE.Object3D, { steps, upright, uneven }: typeof FLAT) {
  const raycaster = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const box = new THREE.Box3();
  const origin = new THREE.Vector3();
  const points: THREE.Vector3[] = [];
  const groundAt = (x: number, z: number, top: number) => {
    raycaster.set(origin.set(x, top + 50, z), down);
    return raycaster.intersectObject(rock, true)[0];
  };
  rock.updateWorldMatrix(true, true);
  box.setFromObject(rock);
  const hits: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps; j++) {
      const x = box.min.x + ((box.max.x - box.min.x) * i) / steps;
      const z = box.min.z + ((box.max.z - box.min.z) * j) / steps;
      const hit = groundAt(x, z, box.max.y);
      if (!hit || hit.point.y < 4) continue;
      const normal = hit.face?.normal.clone().transformDirection(hit.object.matrixWorld);
      if (!normal || normal.y < upright) continue;
      hits.push(hit.point.clone());
    }
  }
  if (hits.length === 0) return points;
  const summit = Math.max(...hits.map((hit) => hit.y));
  for (const hit of hits.sort((a, b) => b.y - a.y)) {
    if (hit.y < summit - 4) break;
    // Room for the feet, whichever way the gull turns: the ground a little way
    // off on every side is about as high.
    const level = [
      [1.6, 0],
      [-1.6, 0],
      [0, 1.6],
      [0, -1.6],
      [1.1, 1.1],
      [-1.1, 1.1],
      [1.1, -1.1],
      [-1.1, -1.1],
    ].every(([dx, dz]) => {
      const around = groundAt(hit.x + dx, hit.z + dz, box.max.y);
      return around !== undefined && Math.abs(around.point.y - hit.y) < uneven;
    });
    if (!level) continue;
    if (points.some((p) => p.distanceTo(hit) < 9)) continue; // a body length apart
    points.push(hit);
    if (points.length === 2) break;
  }
  return points;
}

/** A rock's map, from the model in its place (its parents carry the placement). */
export function measureRock(rock: THREE.Object3D): RockField {
  const field = measureHeights(rock);
  return {
    x0: round(field.x0, 4),
    z0: round(field.z0, 4),
    nx: field.nx,
    nz: field.nz,
    top: round(field.top, 3),
    heights: Array.from(field.heights, (h) => (Number.isFinite(h) ? round(h, 1) : null)),
    perches: measurePerches(rock).map((p) => [round(p.x, 3), round(p.y, 3), round(p.z, 3)]),
  };
}

// ── Reading (in the page) ───────────────────────────────────────────────────

const ROCKS = measured.rocks as unknown as Record<RockName, RockField>;

/** The rocks in the scene so far (they arrive in the second loading stage). */
const present: RockField[] = [];
let presentTop = -Infinity;

/** Which rocks have arrived: only those are flown around and perched on. */
export function setRocksPresent(names: readonly RockName[]) {
  present.length = 0;
  presentTop = -Infinity;
  for (const name of names) {
    const field = ROCKS[name];
    if (!field || present.includes(field)) continue;
    present.push(field);
    presentTop = Math.max(presentTop, field.top);
  }
}

/** The highest rock in the scene (−∞ before any has arrived). */
export function rockTop() {
  return presentTop;
}

/** How high rock stands at a point, widened by ROCK_MARGIN (−∞ clear of every rock). */
export function rockHeightAt(x: number, z: number) {
  let top = -Infinity;
  for (let n = 0; n < present.length; n++) {
    const field = present[n];
    const i = Math.round((x - field.x0) / ROCK_STEP);
    const j = Math.round((z - field.z0) / ROCK_STEP);
    if (i < 0 || j < 0 || i >= field.nx || j >= field.nz) continue;
    const height = field.heights[j * field.nx + i];
    if (height !== null && height > top) top = height;
  }
  return top;
}

/** The perches on the rocks that have arrived. */
export function perchesOn(names: readonly RockName[]) {
  return names.flatMap((name) => (ROCKS[name]?.perches ?? []).map(([x, y, z]) => new THREE.Vector3(x, y, z)));
}
