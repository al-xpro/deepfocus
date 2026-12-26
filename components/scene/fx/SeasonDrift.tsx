"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { cameraPosition, Fn, max, mix, normalize, normalWorld, positionLocal, positionWorld, smoothstep, vec3, vertexColor } from "three/tsl";
import { markDistance, type Node } from "../nodes";
import { seasonal } from "../sceneFrame";
import { iceLight, snowfall } from "../sea/extras";
import { useWorld, type World } from "../world";
import { OBSTACLES } from "../landscape";
import { motionPrefs } from "../motionPrefs";
import { breeze } from "../breeze";
import { NO_ICE_WITHIN } from "../ice";
import { seaCurrent } from "./waterPools";
import {
  birchGeometry,
  flowerGeometry,
  floeGeometry,
  ginkgoGeometry,
  iceChunkGeometry,
  kelpGeometry,
  mapleGeometry,
  oakGeometry,
  pancakeGeometry,
  petalGeometry,
  sargassumGeometry,
} from "./seasonShapes";

// What each season sets adrift on the water, out past the foreground, built in
// code (seasonShapes.ts) and drawn as one instanced mesh per shape. Spring:
// cherry, plum and frangipani flowers, a few red hibiscus, and loose petals.
// Summer: kelp torn loose and clumps of sargassum. Fall: maple, birch, oak and
// ginkgo leaves. Winter: pancakes of ice, broken floes and a few growlers.
//
// Each one lives a small cycle: petals and leaves fall through the air,
// tumbling and drifting with the wind (leaves often, petals on windy days),
// and settle on the water; everything floats a while, rocking a little and
// drifting with the current in loose rafts, then sinks (or melts) away and
// comes back elsewhere. They fade in and out with the season, one by one, and
// keep out of the rocks.
//
// Flat things lie just above the water and barely tilt, so no edge dips under
// it (they flickered, half hidden, as they rocked through the surface); ice is
// solid and floats awash, meeting the sea at its edge. None of it is drawn in
// the sea's reflection: a leaf lying on the water was mirrored right under
// itself and wobbled with the ripples.

type Feature = "blossoms" | "seaweed" | "leaves" | "floes";

interface Kind {
  feature: Feature;
  geometry: () => THREE.BufferGeometry;
  count: number;
  colors: string[];
  /** Size, in scene units (exaggerated: a real petal would be a speck at 50 units). */
  size: [number, number];
  /** The share of them in the air at a time, for a wind of 0 … 1. */
  air: (wind: number) => number;
  /** Falling speed, units a second. */
  fall: [number, number];
  /** Seconds afloat before sinking. */
  float: [number, number];
  /** Solid (ice): it reaches under the water by itself, and bobs; flat things lie on it. */
  solid?: boolean;
}

const KINDS: Kind[] = [
  {
    feature: "blossoms",
    geometry: flowerGeometry,
    count: 22,
    colors: ["#f7c4d3", "#f2aac0", "#fbf2f0", "#f6e1e8", "#fff4da", "#fff0cf"],
    size: [1.3, 2.1],
    air: () => 0,
    fall: [1, 1],
    float: [50, 110],
  },
  {
    feature: "blossoms",
    geometry: flowerGeometry,
    count: 4,
    colors: ["#d82a3e", "#e4485c", "#c91f37"],
    size: [2.6, 3.4],
    air: () => 0,
    fall: [1, 1],
    float: [50, 110],
  },
  {
    feature: "blossoms",
    geometry: petalGeometry,
    count: 45,
    colors: ["#f7c4d3", "#f2aac0", "#fbf2f0", "#f6e1e8", "#fff4da", "#e4485c"],
    size: [0.8, 1.3],
    air: (wind) => 0.05 + 0.22 * wind,
    fall: [1.1, 2],
    float: [25, 60],
  },
  {
    feature: "leaves",
    geometry: mapleGeometry,
    count: 16,
    colors: ["#b33c1e", "#c24f24", "#9e2f1b", "#c6602b"],
    size: [1.7, 2.6],
    air: (wind) => 0.12 + 0.12 * wind,
    fall: [2.2, 3.6],
    float: [25, 50],
  },
  {
    feature: "leaves",
    geometry: birchGeometry,
    count: 12,
    colors: ["#e5b53a", "#d9a52c", "#edc24a"],
    size: [1.2, 1.8],
    air: (wind) => 0.12 + 0.12 * wind,
    fall: [1.8, 3],
    float: [25, 50],
  },
  {
    feature: "leaves",
    geometry: oakGeometry,
    count: 12,
    colors: ["#8c5a2b", "#9e6a33", "#7a4b24", "#a87436"],
    size: [1.6, 2.4],
    air: (wind) => 0.12 + 0.12 * wind,
    fall: [2.4, 3.8],
    float: [25, 50],
  },
  {
    feature: "leaves",
    geometry: ginkgoGeometry,
    count: 12,
    colors: ["#f0c83c", "#e8b830", "#f4d250"],
    size: [1.2, 1.8],
    air: (wind) => 0.12 + 0.12 * wind,
    fall: [1.6, 2.8],
    float: [25, 50],
  },
  {
    feature: "seaweed",
    geometry: kelpGeometry,
    count: 6,
    colors: ["#7a6a2e", "#86733a", "#6a5c28", "#8f7a3c"],
    size: [5, 8],
    air: () => 0,
    fall: [1, 1],
    float: [70, 140],
  },
  {
    feature: "seaweed",
    geometry: sargassumGeometry,
    count: 12,
    colors: ["#94782e", "#9f8236", "#836a28", "#a88c3e"],
    size: [2.2, 3.6],
    air: () => 0,
    fall: [1, 1],
    float: [70, 140],
  },
  {
    feature: "floes",
    geometry: pancakeGeometry,
    count: 30,
    colors: ["#ffffff"],
    size: [1.2, 4],
    air: () => 0,
    fall: [1, 1],
    float: [80, 160],
    solid: true,
  },
  {
    feature: "floes",
    geometry: floeGeometry,
    count: 9,
    colors: ["#ffffff"],
    size: [3, 7],
    air: () => 0,
    fall: [1, 1],
    float: [80, 160],
    solid: true,
  },
  {
    feature: "floes",
    geometry: iceChunkGeometry,
    count: 3,
    colors: ["#ffffff"],
    size: [2, 3.4],
    air: () => 0,
    fall: [1, 1],
    float: [80, 160],
    solid: true,
  },
];

/**
 * How far from the viewer they live, on the water: around the viewer's spot,
 * past the foreground (the view's lower edge meets the water about 30 units
 * out). A few of each, no more: the ocean stays clear.
 */
/**
 * `?drift=x,z` in the URL (photo mode, with `?camera=`): the drift gathers close
 * around that point on the water instead of around the viewer, for the field
 * guide's close-ups. Anything malformed is ignored.
 */
const photoDrift = (() => {
  if (typeof window === "undefined") return null;
  const values = (new URLSearchParams(window.location.search).get("drift") ?? "").split(",").map(Number);
  return values.length === 2 && values.every(Number.isFinite) ? { x: values[0], z: values[1] } : null;
})();

const NEAR = photoDrift ? 3 : 60;
const FAR = photoDrift ? 24 : 230;
/** Loose rafts on the water: floating ones gather around these, which drift with the current. */
const RAFTS = 8;
/** A layer the sea's mirror camera doesn't see (it draws layer 0 only). */
export const DRIFT_LAYER = 2;
/** How far a flat thing rocks, radians: little enough that its edge stays above the water. */
const TILT = 0.035;

/** Ice keeps this far from the middle of the scene, out of the eye's whole reach (ice.ts). */
const CLEAR = photoDrift ? 0 : NO_ICE_WITHIN;

const AIR = 0;
const FLOAT = 1;
const SINK = 2;
const SETTLE = 0.9; // seconds to lie flat after landing
const SINKING = 3;

interface Swarm {
  kind: Kind;
  mesh: THREE.InstancedMesh;
  state: Uint8Array;
  /** x, y, z per item. */
  position: Float32Array;
  /** Seconds in the current state, and how long it lasts. */
  age: Float32Array;
  life: Float32Array;
  speed: Float32Array;
  scale: Float32Array;
  seed: Float32Array;
  yaw: Float32Array;
  /** Tumbling in the air: a turn about an axis (x, y, z) at a rate. */
  axis: Float32Array;
  angle: Float32Array;
  spin: Float32Array;
  /** The orientation when it landed, to settle flat from. */
  landed: Float32Array;
  /** Which items have found a place on the water (0 or 1). */
  placed: Uint8Array;
  /** Placed yet: each swarm is scattered the first time its season shows. */
  ready: boolean;
}

interface Drift {
  swarms: Swarm[];
  rafts: Float32Array; // x, z, heading per raft
  eye: THREE.Vector3;
  current: THREE.Vector2;
  started: boolean;
  scratch: {
    matrix: THREE.Matrix4;
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    flat: THREE.Quaternion;
    tilt: THREE.Euler;
    axis: THREE.Vector3;
    scale: THREE.Vector3;
  };
}

const random = (min: number, max: number) => min + Math.random() * (max - min);
const gaussian = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

function insideRock(x: number, z: number) {
  for (const o of OBSTACLES) if (Math.hypot(x - o.x, z - o.z) < o.radius * 0.85) return true;
  return false;
}

/** Whether a piece of ice there would lie on another. */
function onIce(drift: Drift, mine: Swarm, index: number, x: number, z: number) {
  for (const other of drift.swarms) {
    if (!other.kind.solid || !other.placed) continue;
    for (let j = 0; j < other.kind.count; j++) {
      if (other === mine && j === index) continue;
      if (other.placed[j] === 0) continue;
      const room = (other.scale[j] + mine.scale[index]) * 0.5;
      if (Math.hypot(other.position[j * 3] - x, other.position[j * 3 + 2] - z) < room) return true;
    }
  }
  return false;
}

/** A spot on the water near the viewer, in one of the rafts, out of the rocks. */
function placeAfloat(drift: Drift, swarm: Swarm, i: number) {
  const p = swarm.position;
  // Ice gathers in fewer, tighter rafts, plate against plate; with no room for it, it waits, unseen.
  const solid = swarm.kind.solid === true;
  if (solid) swarm.placed[i] = 0;
  for (let attempt = 0; attempt < (solid ? 40 : 8); attempt++) {
    const r = Math.floor(Math.random() * (solid ? 4 : RAFTS)) * 3;
    const along = gaussian() * (solid ? 19 : 22);
    const across = gaussian() * (solid ? 9 : 7);
    const heading = drift.rafts[r + 2];
    const x = drift.rafts[r] + Math.cos(heading) * along - Math.sin(heading) * across;
    const z = drift.rafts[r + 1] + Math.sin(heading) * along + Math.cos(heading) * across;
    if (insideRock(x, z) || Math.hypot(x - drift.eye.x, z - drift.eye.z) < NEAR - 15) continue;
    if (solid && Math.hypot(x, z) < CLEAR) continue;
    // Ice jostles side by side: it never lies on other ice.
    if (solid && onIce(drift, swarm, i, x, z)) continue;
    p[i * 3] = x;
    p[i * 3 + 2] = z;
    swarm.placed[i] = 1;
    break;
  }
  p[i * 3 + 1] = 0;
}

/** A spot in the air near the viewer, a little upwind, to fall from. */
function placeAloft(drift: Drift, swarm: Swarm, i: number) {
  const angle = Math.random() * Math.PI * 2;
  const distance = NEAR + 6 + Math.pow(Math.random(), 0.8) * (FAR - NEAR - 40);
  const leaves = swarm.kind.feature === "leaves";
  const p = swarm.position;
  p[i * 3] = drift.eye.x + Math.sin(angle) * distance - breeze.x * (6 + 40 * breeze.strength);
  p[i * 3 + 1] = leaves ? random(8, 32) : random(5, 22);
  p[i * 3 + 2] = drift.eye.z - Math.cos(angle) * distance - breeze.z * (6 + 40 * breeze.strength);
}

function respawn(drift: Drift, swarm: Swarm, i: number, wind: number) {
  const { kind } = swarm;
  swarm.age[i] = 0;
  swarm.yaw[i] = Math.random() * Math.PI * 2;
  if (Math.random() < kind.air(wind)) {
    swarm.state[i] = AIR;
    swarm.speed[i] = random(kind.fall[0], kind.fall[1]);
    swarm.angle[i] = Math.random() * Math.PI * 2;
    swarm.spin[i] = random(1.5, 4) * (Math.random() < 0.5 ? -1 : 1);
    placeAloft(drift, swarm, i);
  } else {
    swarm.state[i] = FLOAT;
    swarm.life[i] = random(kind.float[0], kind.float[1]);
    // Already settled: it was there before the viewer looked.
    swarm.age[i] = SETTLE;
    placeAfloat(drift, swarm, i);
  }
}

/**
 * Ice adrift, in the light of the frozen bay's (sea/extras.ts): the sky's and the sun's
 * alone. Lit by the land's lights, it stayed pale at night and in a storm. Its shape's
 * colors say how much snow lies on it (red) and how high it stands (green).
 */
function iceMaterial({ sea, sky }: World) {
  const material = new THREE.MeshBasicNodeMaterial();
  const { iceSun, iceSunWay } = sea.extras;
  material.colorNode = Fn(() => {
    const own = (vertexColor() as Node).toVar();
    const view = normalize((cameraPosition as Node).sub(positionWorld));
    const lit = iceLight({ height: own.g, snowy: max(own.r, (snowfall as Node).mul(smoothstep(0.1, 0.5, own.g)).mul(0.9)), relief: normalWorld, view, ambient: sky.ambient, sun: iceSun, sunWay: iceSunWay });
    // Wet and dark where the water washes it.
    return mix(lit.mul(0.42), lit, smoothstep(0.02, 0.2, own.g));
  })();
  return material;
}

function createSwarm(kind: Kind, world: World): Swarm {
  const { waves } = world;
  const geometry = kind.geometry();
  const material = kind.solid ? iceMaterial(world) : new THREE.MeshStandardNodeMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.8,
    metalness: 0,
    envMapIntensity: 0.9,
  });
  // What's on the water lies on its waves; what's still in the air doesn't feel them.
  markDistance(material);
  material.positionNode = Fn(() => {
    const p = (positionLocal as Node).toVar();
    return p.add(vec3(0, waves.heightAt(p.xz).mul(smoothstep(1.5, 5, p.y).oneMinus()), 0));
  })();
  const mesh = new THREE.InstancedMesh(geometry, material, kind.count);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.layers.set(DRIFT_LAYER);
  const color = new THREE.Color();
  if (!kind.solid) for (let i = 0; i < kind.count; i++) {
    // Each one a little lighter or darker than its kind's color.
    color.set(kind.colors[i % kind.colors.length]).multiplyScalar(random(0.88, 1.05));
    mesh.setColorAt(i, color);
  }
  const n = kind.count;
  const axis = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.set(random(-1, 1), random(-0.4, 0.4), random(-1, 1)).normalize();
    axis.set([v.x, v.y, v.z], i * 3);
  }
  return {
    kind,
    mesh,
    state: new Uint8Array(n),
    position: new Float32Array(n * 3),
    age: new Float32Array(n),
    life: new Float32Array(n),
    speed: new Float32Array(n),
    scale: Float32Array.from({ length: n }, () => random(kind.size[0], kind.size[1])),
    seed: Float32Array.from({ length: n }, () => Math.random()),
    yaw: new Float32Array(n),
    axis,
    angle: new Float32Array(n),
    spin: new Float32Array(n),
    landed: new Float32Array(n * 4),
    placed: new Uint8Array(n),
    ready: false,
  };
}

function createDrift(world: World): Drift {
  return {
    swarms: KINDS.map((kind) => createSwarm(kind, world)),
    rafts: new Float32Array(RAFTS * 3),
    eye: new THREE.Vector3(),
    current: new THREE.Vector2(),
    started: false,
    scratch: {
      matrix: new THREE.Matrix4(),
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      flat: new THREE.Quaternion(),
      tilt: new THREE.Euler(0, 0, 0, "YXZ"),
      axis: new THREE.Vector3(),
      scale: new THREE.Vector3(),
    },
  };
}

function placeRaft(drift: Drift, r: number, anywhere: boolean) {
  const angle = Math.random() * Math.PI * 2;
  // Rafts start anywhere around; later ones come in from upstream.
  const distance = anywhere ? NEAR + 10 + Math.pow(Math.random(), 0.75) * (FAR - NEAR - 30) : FAR - 10;
  const upstream = Math.atan2(-drift.current.y, -drift.current.x);
  const a = anywhere ? angle : upstream + random(-1, 1);
  drift.rafts[r * 3] = drift.eye.x + Math.cos(a) * distance;
  drift.rafts[r * 3 + 1] = drift.eye.z + Math.sin(a) * distance;
  drift.rafts[r * 3 + 2] = Math.random() * Math.PI;
}

/** One frame: the current, the rafts, and every blossom or leaf of the season showing. `blowing`: the wind, 0 … 1. */
function step(drift: Drift, dt: number, time: number, blowing: number) {
  const weather = { wind: blowing };
  const reduced = motionPrefs.reduced;
  const pace = reduced ? 0.35 : 1;
  // The current turns slowly; the wind speeds it.
  const heading = 0.6 + 0.4 * Math.sin(time * 0.01);
  const flow = (0.5 + 1.6 * weather.wind) * pace;
  drift.current.set(Math.cos(heading) * flow, Math.sin(heading) * flow);
  seaCurrent.x = drift.current.x;
  seaCurrent.z = drift.current.y;
  seaCurrent.offsetX += drift.current.x * dt;
  seaCurrent.offsetZ += drift.current.y * dt;
  if (!drift.started) {
    for (let r = 0; r < RAFTS; r++) placeRaft(drift, r, true);
  }
  for (let r = 0; r < RAFTS; r++) {
    drift.rafts[r * 3] += drift.current.x * dt;
    drift.rafts[r * 3 + 1] += drift.current.y * dt;
    if (Math.hypot(drift.rafts[r * 3] - drift.eye.x, drift.rafts[r * 3 + 1] - drift.eye.z) > FAR) placeRaft(drift, r, false);
  }
  const s = drift.scratch;
  for (const swarm of drift.swarms) {
    const presence = seasonal[swarm.kind.feature];
    swarm.mesh.visible = presence > 0.002;
    if (!swarm.mesh.visible) continue;
    const { position: p, state } = swarm;
    if (!swarm.ready) {
      for (let i = 0; i < swarm.kind.count; i++) respawn(drift, swarm, i, weather.wind);
      swarm.ready = true;
    }
    for (let i = 0; i < swarm.kind.count; i++) {
      swarm.age[i] += dt;
      const k = i * 3;
      if (state[i] === AIR) {
        // Falling, tumbling, drifting with the wind and swaying.
        const sway = Math.sin(time * 1.7 + swarm.seed[i] * 20) * (1.2 + 2 * weather.wind);
        const blown = (1.2 + 8.5 * weather.wind) * (0.6 + 0.8 * breeze.gust);
        p[k] += (breeze.x * blown + sway * 0.4) * dt * pace;
        p[k + 1] -= swarm.speed[i] * dt * pace;
        p[k + 2] += (breeze.z * blown + sway * 0.3) * dt * pace;
        swarm.angle[i] += swarm.spin[i] * dt * (reduced ? 0.2 : 1);
        // Reaching the water: it starts lying down while still half its size
        // above it, so no edge cuts through the surface as it settles.
        if (p[k + 1] <= swarm.scale[i] * 0.5) {
          state[i] = FLOAT;
          swarm.age[i] = 0;
          swarm.life[i] = random(swarm.kind.float[0], swarm.kind.float[1]);
          s.axis.set(swarm.axis[k], swarm.axis[k + 1], swarm.axis[k + 2]);
          s.quaternion.setFromAxisAngle(s.axis, swarm.angle[i]);
          const j = i * 4;
          swarm.landed[j] = s.quaternion.x;
          swarm.landed[j + 1] = s.quaternion.y;
          swarm.landed[j + 2] = s.quaternion.z;
          swarm.landed[j + 3] = s.quaternion.w;
        }
      } else {
        // Afloat (or sinking): drifting with the current.
        let [dx, dz] = [drift.current.x * dt, drift.current.y * dt];
        if (swarm.kind.solid && CLEAR > 0) {
          // The current carries ice around the eye's reach, never into it.
          const away = Math.max(1, Math.hypot(p[k], p[k + 2]));
          const inward = (dx * p[k] + dz * p[k + 2]) / away;
          const turned = inward < 0 ? inward * (1 - THREE.MathUtils.smoothstep(away, CLEAR, CLEAR + 30)) : 0;
          dx -= (turned * p[k]) / away;
          dz -= (turned * p[k + 2]) / away;
        }
        p[k] += dx;
        p[k + 2] += dz;
        swarm.yaw[i] += 0.05 * Math.sin(swarm.seed[i] * 40) * dt;
        if (state[i] === FLOAT && (swarm.age[i] > swarm.life[i] || insideRock(p[k], p[k + 2]))) {
          state[i] = SINK;
          swarm.age[i] = 0;
        } else if (state[i] === SINK && swarm.age[i] > SINKING) {
          respawn(drift, swarm, i, weather.wind);
        }
      }
      // Too far behind the current: back near the viewer.
      if (Math.hypot(p[k] - drift.eye.x, p[k + 2] - drift.eye.z) > FAR + 25) respawn(drift, swarm, i, weather.wind);

      // The matrix: tumbling in the air; afloat, lying on the water and rocking a little.
      let size = swarm.scale[i] * THREE.MathUtils.clamp((presence - swarm.seed[i] * 0.85) / 0.15, 0, 1);
      if (state[i] === AIR) {
        s.axis.set(swarm.axis[k], swarm.axis[k + 1], swarm.axis[k + 2]);
        s.quaternion.setFromAxisAngle(s.axis, swarm.angle[i]);
        s.position.set(p[k], p[k + 1], p[k + 2]);
      } else {
        const solid = swarm.kind.solid === true;
        const tilt = solid ? TILT * 0.6 : TILT;
        s.tilt.set(tilt * Math.sin(time * 1.3 + swarm.seed[i] * 9), swarm.yaw[i], tilt * Math.cos(time * 1.05 + swarm.seed[i] * 7));
        s.flat.setFromEuler(s.tilt);
        // Flat things: just above the water, high enough that the rocking never
        // takes an edge under it. Ice: awash, bobbing a little.
        // (Ice bobbed by more than it stands above the water: it kept dipping under and flickered.)
        let y = solid
          ? 0.006 * swarm.scale[i] * Math.sin(time * 0.9 + p[k] * 0.04 + p[k + 2] * 0.03)
          : 0.03 + swarm.scale[i] * (0.5 * TILT + 0.03);
        if (swarm.age[i] < SETTLE && state[i] === FLOAT) {
          const j = i * 4;
          const settled = THREE.MathUtils.smoothstep(swarm.age[i] / SETTLE, 0, 1);
          s.quaternion.set(swarm.landed[j], swarm.landed[j + 1], swarm.landed[j + 2], swarm.landed[j + 3]).slerp(s.flat, settled);
          y = THREE.MathUtils.lerp(p[k + 1], y, settled);
        } else {
          s.quaternion.copy(s.flat);
        }
        if (solid && swarm.placed[i] === 0) {
          size = 0;
          if (swarm.age[i] > SETTLE + 4) respawn(drift, swarm, i, weather.wind);
        }
        // Sinking (or melting): it shrinks where it lies.
        if (state[i] === SINK) size *= 1 - swarm.age[i] / SINKING;
        s.position.set(p[k], y, p[k + 2]);
      }
      s.scale.setScalar(Math.max(size, 1e-4));
      s.matrix.compose(s.position, s.quaternion, s.scale);
      swarm.mesh.setMatrixAt(i, s.matrix);
    }
    swarm.mesh.instanceMatrix.needsUpdate = true;
  }
  drift.started = drift.started || drift.swarms.some((swarm) => swarm.mesh.visible);
}

export default function SeasonDrift() {
  const group = useRef<THREE.Group>(null);
  const drift = useRef<Drift | null>(null);
  const world = useWorld();
  const camera = useThree((state) => state.camera);

  useEffect(() => {
    camera.layers.enable(DRIFT_LAYER);
  }, [camera]);

  useEffect(() => {
    const holder = group.current;
    if (!holder) return;
    const created = createDrift(world);
    for (const swarm of created.swarms) holder.add(swarm.mesh);
    drift.current = created;
    return () => {
      for (const swarm of created.swarms) {
        holder.remove(swarm.mesh);
        swarm.mesh.geometry.dispose();
        (swarm.mesh.material as THREE.Material).dispose();
        swarm.mesh.dispose();
      }
      drift.current = null;
    };
  }, [world]);

  useFrame((state, delta) => {
    const current = drift.current;
    if (!current) return;
    if (photoDrift) current.eye.set(photoDrift.x, 0, photoDrift.z);
    else current.eye.set(state.camera.position.x, 0, state.camera.position.z);
    step(current, Math.min(delta, 0.05), state.clock.elapsedTime, world.wind);
  });

  return <group ref={group} />;
}
