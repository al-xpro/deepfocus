import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The shapes that drift on the water, built in code (no download), about a
// unit across, with vertex colors that the instances tint (white where the
// instance's own color shows, warmer or darker where it shouldn't). Spring's
// blossoms, summer's seaweed and fall's leaves are flat, lying in the water's
// plane (normal +y, the length along +x); winter's ice is solid and floats
// awash, its top just above the water.

/** A flat outline (x along the length, z across) turned into a slightly cupped mesh, lighter at its edge. */
function fromOutline(points: THREE.Vector2[], options: { cup?: number; base?: THREE.Color; edge?: THREE.Color } = {}) {
  const shape = new THREE.Shape(points);
  const geometry = new THREE.ShapeGeometry(shape, 6);
  // ShapeGeometry is in the xy plane: lay it in xz, facing up.
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const cup = options.cup ?? 0.08;
  const base = options.base ?? new THREE.Color(0.82, 0.82, 0.82);
  const edge = options.edge ?? new THREE.Color(1, 1, 1);
  let reach = 0;
  for (let i = 0; i < position.count; i++) reach = Math.max(reach, Math.hypot(position.getX(i), position.getZ(i)));
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getZ(i)) / (reach || 1);
    // Cupped: the edge lifts a little, so it catches the light like a real petal or leaf.
    position.setY(i, cup * r * r);
    color.copy(base).lerp(edge, Math.min(1, r * 1.4));
    colors.set([color.r, color.g, color.b], i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Points around a polar outline r(θ), from θ0 to θ1. */
function polar(r: (theta: number) => number, steps: number, from = 0, to = Math.PI * 2) {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i < steps; i++) {
    const theta = from + ((to - from) * i) / steps;
    const radius = r(theta);
    points.push(new THREE.Vector2(Math.cos(theta) * radius, Math.sin(theta) * radius));
  }
  return points;
}

/** Five rounded petals around a warm heart (cherry, plum, frangipani, hibiscus, by the instance's color and size). */
export function flowerGeometry() {
  const petals = 5;
  const outline = polar((theta) => {
    const lobe = Math.abs(Math.cos((theta * petals) / 2));
    return 0.18 + 0.32 * Math.pow(lobe, 0.6);
  }, 80);
  return fromOutline(outline, { cup: 0.12, base: new THREE.Color(1, 0.78, 0.42), edge: new THREE.Color(1, 1, 1) });
}

/** One petal, fallen from its flower: a rounded teardrop. */
export function petalGeometry() {
  const points: THREE.Vector2[] = [];
  const steps = 24;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    // Narrow at the base (x = -0.5), round at the tip, a small notch at its end.
    const x = Math.cos(t) * 0.5;
    const width = 0.3 * Math.sqrt(Math.max(0, 1 - Math.cos(t) ** 2)) * (0.55 + 0.45 * (x + 0.5));
    const fromTip = Math.min(t, Math.PI * 2 - t);
    const notch = 1 - 0.18 * Math.exp(-(fromTip ** 2) / 0.05);
    points.push(new THREE.Vector2(x * notch, Math.sin(t) >= 0 ? width : -width));
  }
  return fromOutline(points, { cup: 0.1, base: new THREE.Color(0.95, 0.88, 0.85) });
}

/** Angular distance, wrapped to −π … π. */
const turn = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const lobe = (theta: number, at: number, width: number) => Math.exp(-((turn(theta, at) / width) ** 2));

/**
 * A maple leaf: three big pointed lobes and two small lower ones, deep notches
 * between them, a toothed edge, and its stalk.
 */
export function mapleGeometry() {
  const outline = polar((theta) => {
    const lobes =
      0.36 * lobe(theta, 0, 0.24) +
      0.3 * (lobe(theta, 0.98, 0.22) + lobe(theta, -0.98, 0.22)) +
      0.14 * (lobe(theta, 1.95, 0.2) + lobe(theta, -1.95, 0.2));
    const teeth = 1 + 0.06 * Math.sin(theta * 34) * (lobes > 0.08 ? 1 : 0.3);
    const stalk = 0.3 * lobe(theta, Math.PI, 0.035);
    return (0.15 + lobes) * teeth + stalk;
  }, 160);
  return fromOutline(outline, { cup: 0.06, base: new THREE.Color(0.7, 0.7, 0.7) });
}

/** A birch leaf: an oval with a pointed tip and a finely toothed edge. */
export function birchGeometry() {
  const outline = polar((theta) => {
    const tip = 1 + 0.35 * Math.max(0, Math.cos(theta)) ** 6;
    const teeth = 1 + 0.035 * Math.sin(theta * 22);
    return 0.28 * tip * teeth * (1 / Math.sqrt(Math.cos(theta) ** 2 / 1.9 + Math.sin(theta) ** 2));
  }, 90);
  return fromOutline(outline, { cup: 0.05, base: new THREE.Color(0.78, 0.78, 0.72) });
}

/** An oak leaf: long, with rounded lobes down each side. */
export function oakGeometry() {
  const outline = polar((theta) => {
    const ellipse = 1 / Math.sqrt(Math.cos(theta) ** 2 / 2.6 + Math.sin(theta) ** 2);
    const lobes = 1 + 0.2 * Math.sin(theta * 9);
    return 0.2 * ellipse * lobes;
  }, 100);
  return fromOutline(outline, { cup: 0.05, base: new THREE.Color(0.72, 0.7, 0.66) });
}

/** A ginkgo leaf: a fan, split a little in the middle of its outer edge. */
export function ginkgoGeometry() {
  const spread = 1.1;
  const points: THREE.Vector2[] = [new THREE.Vector2(-0.38, 0)];
  const steps = 30;
  for (let i = 0; i <= steps; i++) {
    const a = -spread + (2 * spread * i) / steps;
    const split = 1 - 0.22 * Math.exp(-(a * a) / 0.004);
    const wave = 1 + 0.03 * Math.sin(a * 14);
    const r = 0.62 * split * wave;
    points.push(new THREE.Vector2(-0.38 + Math.cos(a) * r, Math.sin(a) * r));
  }
  return fromOutline(points, { cup: 0.06, base: new THREE.Color(0.8, 0.8, 0.7) });
}

// ── Summer: seaweed adrift ─────────────────────────────────────────────────

/** A ribbon along a centerline, as an outline: one side out, the other back. */
function ribbon(center: (t: number) => THREE.Vector2, width: (t: number) => number, steps: number) {
  const left: THREE.Vector2[] = [];
  const right: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = center(t);
    const ahead = center(Math.min(1, t + 0.01)).sub(center(Math.max(0, t - 0.01))).normalize();
    const w = width(t);
    left.push(new THREE.Vector2(c.x - ahead.y * w, c.y + ahead.x * w));
    right.push(new THREE.Vector2(c.x + ahead.y * w, c.y - ahead.x * w));
  }
  return [...left, ...right.reverse()];
}

/**
 * Kelp torn loose and adrift: three long, ruffled fronds fanning from one
 * holdfast, with small gas bladders along them, darker at the base. About a
 * unit long (the instance scales it to several).
 */
export function kelpGeometry() {
  const fronds = [-0.32, 0.05, 0.38].map((spread, f) => {
    const length = [0.95, 1, 0.82][f];
    const outline = ribbon(
      (t) => {
        const x = -0.5 + t * length;
        const z = spread * t * 0.35 + 0.05 * Math.sin(t * 7 + f * 2);
        return new THREE.Vector2(x, z);
      },
      (t) => {
        const blade = 0.022 + 0.05 * Math.sin(Math.PI * Math.min(1, t * 1.25)) ** 0.7;
        const ruffle = 1 + 0.22 * Math.sin(t * 70 + f);
        const bladder = 0.03 * Math.exp(-((((t * 6 + f * 0.37) % 1) - 0.5) ** 2) / 0.006) * (t < 0.7 ? 1 : 0);
        return blade * ruffle + bladder;
      },
      90
    );
    return fromOutline(outline, { cup: 0.02, base: new THREE.Color(0.62, 0.55, 0.42), edge: new THREE.Color(1, 1, 0.92) });
  });
  const merged = mergeGeometries(fronds);
  fronds.forEach((frond) => frond.dispose());
  return merged;
}

/**
 * A clump of sargassum: a tangle of small, narrow leaflets and round floats
 * (berries) on a few branching stems, golden brown. About a unit across.
 */
export function sargassumGeometry() {
  const random = mulberry(7);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 26; i++) {
    const berry = i % 3 === 0;
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * 0.42;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const turnBy = random() * Math.PI;
    const outline = berry
      ? polar(() => 0.045 + random() * 0.015, 8)
      : polar((theta) => 0.13 / Math.sqrt(Math.cos(theta) ** 2 + (Math.sin(theta) / 0.32) ** 2), 10);
    const part = fromOutline(outline, {
      cup: berry ? 0.03 : 0.015,
      base: berry ? new THREE.Color(0.86, 0.78, 0.58) : new THREE.Color(0.8, 0.74, 0.6),
      edge: berry ? new THREE.Color(1.05, 0.98, 0.8) : new THREE.Color(1, 0.96, 0.82),
    });
    part.rotateY(turnBy);
    part.translate(x, 0.004 * i, z);
    parts.push(part);
  }
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

// ── Winter: small floes of ice ─────────────────────────────────────────────

/** A small seeded random, so every visitor sees the same shapes. */
function mulberry(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Smooth noise around a circle: `waves` bumps, 0 … 1, the same each time for a seed. */
function around(random: () => number, waves: number) {
  const values = Array.from({ length: waves }, random);
  return (theta: number) => {
    const at = ((theta / (Math.PI * 2) + 1) % 1) * waves;
    const i = Math.floor(at);
    const t = at - i;
    return THREE.MathUtils.lerp(values[i % waves], values[(i + 1) % waves], t * t * (3 - 2 * t));
  };
}

/** Smooth noise on a plane, 0 … 1. */
function patches(random: () => number) {
  const values = Array.from({ length: 256 }, random);
  const at = (x: number, y: number) => values[(((x * 57 + y * 131) % 256) + 256) % 256];
  return (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(i, j), at(i + 1, j), u), THREE.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
  };
}

const SNOW = new THREE.Color(0.7, 0.75, 0.77);
const BARE = new THREE.Color(0.27, 0.36, 0.4);
const WET = new THREE.Color(0.08, 0.17, 0.2);

/**
 * A plate of ice about a unit across, floating awash: rings of points out to
 * its edge, then down its side and under the water. `reach`, its outline;
 * `rim`, how high the slush pushed up along its edge stands; `rough`, its hummocks.
 */
function icePlate(seed: number, reach: (theta: number, random: () => number) => number, { rim, rough, snow }: { rim: number; rough: number; snow: number }) {
  const random = mulberry(seed);
  const segments = 44;
  const noise = patches(random);
  const outline = Array.from({ length: segments }, (_, i) => reach((i / segments) * Math.PI * 2, random));
  const lip = around(random, 9);
  // How far out, and how high there: a low middle, a raised rim, its outer slope into the water.
  const profile: Array<[number, number]> = [[0.25, 0], [0.5, 0], [0.68, 0.05], [0.8, 0.5], [0.88, 1], [0.94, 0.86], [0.985, 0.1], [1, -0.8], [0.97, -2.4]];
  const vertices: number[] = [0, 0.01 + rough * noise(0, 0), 0];
  const colors: number[] = [];
  const color = new THREE.Color();
  const paint = (x: number, z: number, height: number, out: number) => {
    const powder = THREE.MathUtils.smoothstep(noise(x * 5 + 9, z * 5) * 0.6 + noise(x * 13, z * 13 + 4) * 0.4 + snow + 0.25 * height, 0.35, 0.75);
    color.copy(BARE).lerp(SNOW, powder);
    // Wet where the water washes it: its side, up to the lip.
    if (out > 0.9) color.lerp(WET, THREE.MathUtils.smoothstep(-height, -0.95, 0.1));
    colors.push(color.r, color.g, color.b);
  };
  paint(0, 0, 0, 0);
  for (const [out, height] of profile) {
    for (let i = 0; i < segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      const r = outline[i] * out;
      const [x, z] = [Math.cos(theta) * r, Math.sin(theta) * r];
      const bumps = rough * (noise(x * 6, z * 6) + 0.5 * noise(x * 15 + 3, z * 15)) * (out < 0.96 ? 1 : 0.2);
      vertices.push(x, 0.008 + height * rim * (height > 0 ? 0.55 + 0.75 * lip(theta) : 1) + bumps, z);
      paint(x, z, height, out);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    index.push(0, 1 + next, 1 + i);
    for (let ring = 0; ring < profile.length - 1; ring++) {
      const a = 1 + ring * segments;
      const b = a + segments;
      index.push(a + i, a + next, b + i, a + next, b + next, b + i);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Pancake ice: worn round by knocking against its neighbors, which pushed up its rim of slush. */
export function pancakeGeometry() {
  const wide = around(mulberry(11), 5);
  const fine = around(mulberry(12), 17);
  return icePlate(13, (theta) => 0.4 + 0.075 * wide(theta) + 0.03 * fine(theta), { rim: 0.026, rough: 0.013, snow: -0.13 });
}

/** A broken floe: straight, broken sides with worn corners, snow on its uneven top. */
export function floeGeometry() {
  const random = mulberry(23);
  const sides = Array.from({ length: 6 }, (_, i) => ({ facing: (i / 6) * Math.PI * 2 + (random() - 0.5) * 0.7, away: 0.3 + random() * 0.16 }));
  const chips = around(mulberry(24), 26);
  return icePlate(
    25,
    (theta) => {
      let nearest = 0.5;
      for (const { facing, away } of sides) {
        const toward = Math.cos(theta - facing);
        if (toward > 0.2) nearest = Math.min(nearest, away / toward);
      }
      return nearest * (0.94 + 0.08 * chips(theta));
    },
    { rim: 0.02, rough: 0.026, snow: 0.05 }
  );
}

/** A growler: a worn lump, about a third of it above the water, snow on its back, dark and wet at the waterline. */
export function iceChunkGeometry() {
  const random = mulberry(41);
  const noise = patches(random);
  const indexed = new THREE.IcosahedronGeometry(0.5, 5);
  indexed.deleteAttribute("uv");
  indexed.deleteAttribute("normal");
  const geometry = mergeVertices(indexed);
  indexed.dispose();
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    // Broad facets melted round, and the ribs the water cut into it.
    const wide = noise(p.x * 3.1 + p.y * 2, p.z * 3.1 - p.y * 1.3 + 7);
    const ribs = Math.abs(noise(p.x * 8 + 3, p.z * 8 + p.y * 7) * 2 - 1);
    p.multiplyScalar(0.66 + 0.5 * wide + 0.09 * ribs);
    p.y = p.y * 0.72 - 0.1;
    position.setXYZ(i, p.x, p.y, p.z);
    const powder = THREE.MathUtils.smoothstep(p.y + 0.1 * noise(p.x * 9, p.z * 9 + 2), 0.06, 0.2);
    color.copy(BARE).lerp(SNOW, powder).lerp(WET, 1 - THREE.MathUtils.smoothstep(p.y, -0.04, 0.045));
    colors.set([color.r, color.g, color.b], i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
