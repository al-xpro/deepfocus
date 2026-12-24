import * as THREE from "three";
import measured from "./shore.json";

// Where the sea meets the land: how far each point of the water is from the nearest
// waterline, and which way it lies. Measured ahead from the models in their places
// (shore.test.ts writes shore.json), so the page only reads numbers.
//
// And the surge: the swell arriving at the land, one after another, stronger in sets.
// One function of a place and a time, here for the spray and in shoreNodes.ts for the
// shaders, so the foam, the water on the rock and the spray all rise together.

/** The distances around one stretch of land, on a square grid: metres, negative inside the land. */
export interface ShoreField {
  x0: number;
  z0: number;
  step: number;
  nx: number;
  nz: number;
  /** One byte a cell (`encode`), in base64. */
  cells: string;
}

/** Points along a waterline, for the spray: [x, z, and the way out to sea]. */
export type Foot = [number, number, number, number];

export type ShoreName = "stacks" | "beach";

/** The distances kept: from this far inside the land … */
const DEEPEST = -6;
/** … in steps of this many metres, 255 of them. */
const GRAIN = 0.25;
/** As far from any land as the map goes. */
export const FAR = DEEPEST + 255 * GRAIN;

const encode = (distance: number) => Math.round((Math.min(FAR, Math.max(DEEPEST, distance)) - DEEPEST) / GRAIN);
export const decode = (byte: number) => DEEPEST + byte * GRAIN;

// ── The surge ───────────────────────────────────────────────────────────────

/** Where the swell runs to (x, z): toward the viewer from ahead, a little across. */
export const SWELL_WAY = new THREE.Vector2(0.55, 0.83).normalize();
/** The swell's length and pace where it meets the land: a crest about every seven seconds. */
export const SURGE = { k: (2 * Math.PI) / 78, omega: 0.88, set: 0.105 } as const;

/** How big the swells of this set are, 0.44 … 1: the top a surge reaches. */
export const setAt = (x: number, clock: number) => 0.72 + 0.28 * Math.sin(clock * SURGE.set + x * 0.011);

/** The surge at a place, 0 (the water drawn back) … 1 (a big one at its height). The same as shoreNodes.ts. */
export function surgeAt(x: number, z: number, clock: number) {
  const phase = (x * SWELL_WAY.x + z * SWELL_WAY.y) * SURGE.k - clock * SURGE.omega + 1.1 * Math.sin(x * 0.071 + 1.7) + 0.9 * Math.sin(z * 0.083 + x * 0.037);
  return Math.pow(0.5 + 0.5 * Math.sin(phase), 1.7) * setAt(x, clock);
}

/** How much of the swell a shore takes, by the way it faces: all of it to windward, a little in the lee. */
export function exposure(outX: number, outZ: number) {
  const facing = -(outX * SWELL_WAY.x + outZ * SWELL_WAY.y);
  return 0.3 + 0.7 * THREE.MathUtils.smoothstep(facing, -0.35, 0.75);
}

// ── The map ─────────────────────────────────────────────────────────────────

export const shores = measured as unknown as { fields: Record<ShoreName, ShoreField>; feet: { stacks: Foot[]; promontory: Foot[] } };

const unpacked = new Map<ShoreName, Uint8Array>();
export function cellsOf(name: ShoreName) {
  let cells = unpacked.get(name);
  if (!cells) unpacked.set(name, (cells = Uint8Array.from(atob(shores.fields[name].cells), (c) => c.charCodeAt(0))));
  return cells;
}

/** Metres to the nearest waterline (up to FAR; negative on the land). */
export function shoreDistance(x: number, z: number) {
  for (const name of ["stacks", "beach"] as const) {
    const { x0, z0, step, nx, nz } = shores.fields[name];
    const u = (x - x0) / step, v = (z - z0) / step;
    if (u < 0 || v < 0 || u >= nx - 1 || v >= nz - 1) continue;
    const i = Math.floor(u), j = Math.floor(v), cells = cellsOf(name);
    const at = (a: number, b: number) => decode(cells[(j + b) * nx + i + a]);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(0, 0), at(1, 0), u - i), THREE.MathUtils.lerp(at(0, 1), at(1, 1), u - i), v - j);
  }
  return FAR;
}

// ── Measuring (in the test, from the models) ────────────────────────────────

/** The distances around some land, on a grid of `step` metres that reaches `reach` past it. */
function measure(land: THREE.Object3D[], step: number, reach: number) {
  const triangles: number[] = [];
  const p = new THREE.Vector3();
  for (const object of land) {
    object.updateWorldMatrix(true, true);
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const position = mesh.geometry.getAttribute("position");
      const index = mesh.geometry.getIndex();
      for (let i = 0; i < (index?.count ?? position.count); i++) {
        p.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
        triangles.push(p.x, p.y, p.z);
      }
    });
  }
  // The waterline: where each triangle crosses the sea at rest.
  const line: number[] = [];
  const box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (let t = 0; t < triangles.length; t += 9) {
    const cut: number[] = [];
    for (let a = 0; a < 3; a++) {
      const i = t + a * 3, j = t + ((a + 1) % 3) * 3;
      const [ya, yb] = [triangles[i + 1], triangles[j + 1]];
      if (ya > 0 === yb > 0) continue;
      const s = ya / (ya - yb);
      cut.push(triangles[i] + (triangles[j] - triangles[i]) * s, triangles[i + 2] + (triangles[j + 2] - triangles[i + 2]) * s);
    }
    if (cut.length !== 4) continue;
    line.push(...cut);
    for (const [x, z] of [[cut[0], cut[1]], [cut[2], cut[3]]]) {
      box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
      box.z0 = Math.min(box.z0, z); box.z1 = Math.max(box.z1, z);
    }
  }
  const x0 = Math.floor(box.x0 - reach), z0 = Math.floor(box.z0 - reach);
  const nx = Math.ceil((box.x1 + reach - x0) / step) + 1, nz = Math.ceil((box.z1 + reach - z0) / step) + 1;
  // Land: the cells with some of it above them, over the sea.
  const dry = new Uint8Array(nx * nz);
  for (let t = 0; t < triangles.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = triangles.slice(t, t + 9);
    if (Math.max(ay, by, cy) <= 0) continue;
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area) < 1e-9) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / step)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / step));
    const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / step)), j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / step));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = x0 + i * step, z = z0 + j * step;
        const v = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
        const w = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
        if (v < 0 || w < 0 || v + w > 1) continue;
        if (ay + (by - ay) * v + (cy - ay) * w > 0) dry[j * nx + i] = 1;
      }
    }
  }
  const distances = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      let least = Infinity;
      for (let s = 0; s < line.length; s += 4) {
        const dx = line[s + 2] - line[s], dz = line[s + 3] - line[s + 1];
        const along = Math.min(1, Math.max(0, ((x - line[s]) * dx + (z - line[s + 1]) * dz) / Math.max(dx * dx + dz * dz, 1e-9)));
        least = Math.min(least, (x - line[s] - dx * along) ** 2 + (z - line[s + 1] - dz * along) ** 2);
      }
      distances[j * nx + i] = (dry[j * nx + i] ? -1 : 1) * Math.sqrt(least);
    }
  }
  return { x0, z0, step, nx, nz, distances };
}

export function measureField(land: THREE.Object3D[], step: number, reach: number): ShoreField {
  const { distances, ...grid } = measure(land, step, reach);
  let bytes = "";
  for (const distance of distances) bytes += String.fromCharCode(encode(distance));
  return { ...grid, cells: btoa(bytes) };
}

/** Points along the waterline that the swell reaches, at least `apart` from each other. */
export function measureFeet(land: THREE.Object3D[], step: number, apart: number): Foot[] {
  const { x0, z0, nx, nz, distances } = measure(land, step, step * 3);
  const at = (i: number, j: number) => distances[j * nx + i];
  const feet: Foot[] = [];
  const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;
  for (let j = 1; j < nz - 1; j++) {
    for (let i = 1; i < nx - 1; i++) {
      const here = at(i, j);
      if (here < 0 || Math.min(at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)) >= 0) continue;
      const gx = at(i + 1, j) - at(i - 1, j), gz = at(i, j + 1) - at(i, j - 1);
      const long = Math.hypot(gx, gz);
      if (long < 1e-6) continue;
      const [outX, outZ] = [gx / long, gz / long];
      if (exposure(outX, outZ) < 0.55) continue;
      const [x, z] = [x0 + i * step - outX * here, z0 + j * step - outZ * here];
      if (feet.some(([fx, fz]) => Math.hypot(fx - x, fz - z) < apart)) continue;
      feet.push([round(x, 1), round(z, 1), round(outX, 2), round(outZ, 2)]);
    }
  }
  return feet;
}
