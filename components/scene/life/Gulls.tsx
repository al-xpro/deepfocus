"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { whenFirstViewReady } from "../loadStage";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { waterFx } from "../fx/waterPools";
import { OBSTACLES } from "../landscape";
import { mayBeIce } from "../ice";
import { frozen, getFrameSnapshot, getWeather, lifeMode, lifeWelcome, quickLife, view } from "../sceneFrame";
import type { Obstacle } from "../dolphins/brain";
import { gullsOnWater } from "./lifeZones";

// Seagulls (kenchoo's "Seagull", CC BY-NC-SA: CREDITS.md). One episode at a
// time, between sunrise and sunset, in clear or partly cloudy weather: when
// the sky turns (cloud, fog, rain, storm, snow, hail) or the sun sets, they
// leave at once (resting gulls take off, arriving ones turn away).
//
//   1. Flying: a loose flock of eight to twelve passes high over the sea, near
//      or far, and flies off into the distance.
//   2. Feeding: one to three come in from far off, land on the water, dip their
//      heads to catch a fish, then take off and fly away.
//   3. Perching: one to three come in, land on the rocks, stand a while, and fly
//      away.
//
// Gulls come from and leave for the far distance, fading into the haze out
// there: none appears or vanishes in view (a flock passing beside the viewer
// flies on until it's gone in the haze behind). They don't land on ice, and
// the dolphins keep away from where they float (lifeZones.ts). They never hover: a landing slows to
// a glide, a take-off speeds up from one and sets off the way the gull is
// facing, bending only gently. The wingbeat dies away into a glide and swells
// out of it, never stopping dead; gliding, the wings open and close a little,
// slowly, and their tips flutter in the wind. At rest they're folded along the
// back; feeding gulls dip their heads, and perched gulls (on the flat tops of
// the rocks) now and then preen a wing.
//
// The model faces its local +z (checked by rendering it beside labelled axes),
// so a heading h becomes a yaw of π − h, as for the dolphins.

const URL = "/models/seagull.glb";
const POOL = 16;

/**
 * Culling: the gulls' skinned meshes can't be culled by three (their bounds move
 * with the pose), so each frame a gull out on an episode is hidden only when
 * neither it nor its mirror image under the sea (what the sea's reflection
 * shows) is in the camera's view: nothing visible changes. A sphere wider than
 * the wingspan.
 */
const CULL_RADIUS = 16;
const frustum = new THREE.Frustum();
const viewProjection = new THREE.Matrix4();
const cullSphere = new THREE.Sphere();
/** The pooled gulls, for uncullGulls. */
const pooled: THREE.Object3D[] = [];

/** Shows every pooled gull again until the next frame: a wallpaper is drawn with its own frame. */
export function uncullGulls() {
  for (const model of pooled) model.visible = true;
}

function inView(position: THREE.Vector3) {
  cullSphere.center.copy(position);
  cullSphere.radius = CULL_RADIUS;
  if (frustum.intersectsSphere(cullSphere)) return true;
  // Its reflection: the mirror image below the sea's plane (y = 0).
  cullSphere.center.y = -position.y;
  return frustum.intersectsSphere(cullSphere);
}
const FLOCK = { min: 8, max: 12 };
const SCALE = 4.5; // a wingspan of about 11 units
const CRUISE = 70; // units a second, about 10 m/s at the scene's scale
/** Where gulls come from and leave for; they fade into the haze past FADE_FROM. */
const FAR = 2000;
const FADE_FROM = 1300;
/** The clip is one slow wingbeat (2.08 s); played this much faster, about 1.7 beats a second. */
const BEAT = 3.6;
const STRONG_BEAT = 5;
/** The moment in the wingbeat when the wings are level (a slight droop): gliding, and the base of the other poses. */
const GLIDE_TIME = 2.0;
/** Seconds spent spreading the wings before lifting off. */
const SPREAD = 0.7;
const MAX_PITCH = 0.5;
const MAX_BANK = 0.5;

// Poses on top of the clip's pose at GLIDE_TIME, found by rendering the model
// from the side, above, the front and behind (bone names as three's loader
// sanitizes them, dots removed). The wing bones run shoulder (Wing01), forearm
// (Wing02), hand (Wing02…001) and tip (…002); Bone003 is the neck, Bone011 the head.
type Turn = [bone: string, axis: "x" | "y" | "z", angle: number];
type Offset = [bone: string, quaternion: [number, number, number, number]];

/**
 * Wings folded: each wing bone's turn as a quaternion, solved from where a gull's
 * folded wing lies (upper arm back along the body, forearm forward, hand back
 * with the primaries crossing over the tail, the whole wing laid over the back
 * and sides like a roof).
 */
const FOLD: Offset[] = [
  ["Wing01L_3", [0.7756, -0.1591, -0.3721, 0.4844]],
  ["Wing02L_2", [-0.0521, -0.1608, 0.9765, -0.1337]],
  ["Wing02L001_1", [-0.0983, 0.1334, -0.967, -0.1937]],
  ["Wing02L002_0", [-0.1613, -0.0007, 0.0147, 0.9868]],
  ["Wing01R_9", [-0.7685, -0.1774, -0.3904, -0.475]],
  ["Wing02R_8", [0.0521, -0.1608, 0.9765, 0.1337]],
  ["Wing02R001_7", [0.0983, 0.1334, -0.967, 0.1937]],
  ["Wing02R002_6", [-0.1613, 0.0007, -0.0147, 0.9868]],
];
/** Which side each fold bone is on, for preening (the preened wing lifts a little). */
const FOLD_SIDE = [-1, -1, -1, -1, 1, 1, 1, 1];
/** The shoulders, scaled down as the wing folds: the mesh can't overlap its feathers as a real wing does. */
const SHOULDERS = ["Wing01L_3", "Wing01R_9"];
const FOLDED_SCALE = 0.7;
/** Gliding: the wings sweep back at the wrists and open again (on top of the level glide). */
const FLEX: Turn[] = [
  ["Wing02L_2", "z", 0.35],
  ["Wing02L001_1", "z", 0.6],
  ["Wing02R_8", "z", -0.35],
  ["Wing02R001_7", "z", -0.6],
];
/**
 * Gliding in the wind: the forearm, hand and tip lift and dip a little about
 * their own chord, the tips most, a ripple that runs out along the wing
 * (bone, amplitude in radians, delay along the wing).
 */
const FLUTTER: Array<[bone: string, amplitude: number, delay: number]> = [
  ["Wing02L_2", 0.018, 0],
  ["Wing02L001_1", 0.04, 0.9],
  ["Wing02L002_0", 0.07, 1.8],
  ["Wing02R_8", 0.018, 0],
  ["Wing02R001_7", 0.04, 0.9],
  ["Wing02R002_6", 0.07, 1.8],
];
/** Feeding: the neck bent down, the bill under the water. */
const DIP: Turn[] = [["Bone003_5", "x", -1.2]];
/** Preening (side +1): the neck turned right back over the shoulder, the bill in the wing's feathers. */
const PREEN: Turn[] = [
  ["Bone003_5", "z", 2.6],
  ["Bone003_5", "x", -0.35],
  ["Bone011_4", "z", 0.5],
  ["Bone011_4", "x", -0.7],
];
/**
 * The legs' root bone, which the clip leaves alone (so it's posed from its
 * rest): tucked under the tail in flight, straight down to land and stand.
 */
const LEGS = "Bone004_18";
const LEGS_TUCKED = -0.5;
const LEGS_DOWN = 1.0;
/**
 * Below the model's origin, at scale 1: the feet when standing (measured from
 * the posed mesh once it loads, see standingFeet; this is the fallback), the
 * belly with the legs tucked.
 */
const FEET = 0.69;
const BELLY = 0.32;
/** How far the feet settle into the rock's surface, at scale 1: they grip it rather than touch it. */
const FOOTING = 0.04;
const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const IDENTITY = new THREE.Quaternion();

interface BoneState {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  s: THREE.Vector3;
}

function saveBone(bone: THREE.Object3D, state: BoneState) {
  state.p.copy(bone.position);
  state.q.copy(bone.quaternion);
  state.s.copy(bone.scale);
}

function loadBone(bone: THREE.Object3D, state: BoneState) {
  bone.position.copy(state.p);
  bone.quaternion.copy(state.q);
  bone.scale.copy(state.s);
}

const newBoneState = (bone: THREE.Object3D): BoneState => ({ p: bone.position.clone(), q: bone.quaternion.clone(), s: bone.scale.clone() });

interface Pose {
  fold: Array<THREE.Object3D | null>;
  foldTo: THREE.Quaternion[];
  shoulders: Array<THREE.Object3D | null>;
  shoulderScale: THREE.Vector3[];
  flex: Array<THREE.Object3D | null>;
  dip: Array<THREE.Object3D | null>;
  preen: Array<THREE.Object3D | null>;
  flutter: Array<THREE.Object3D | null>;
  legs: THREE.Object3D | null;
  legsRest: THREE.Quaternion;
  /**
   * Every bone the clip or the poses move, with its pose from the clip and its
   * glide pose (the clip at GLIDE_TIME). The mixer only writes a bone when its
   * animated value changes, so changes made on top would pile up frame after
   * frame: each frame the bones go back to their clip pose before it runs.
   */
  bones: THREE.Object3D[];
  clip: BoneState[];
  glide: BoneState[];
}

function applyTurns(bones: Array<THREE.Object3D | null>, turns: Turn[], amount: number, q: THREE.Quaternion, sign = 1) {
  if (Math.abs(amount) < 0.01) return;
  for (let j = 0; j < turns.length; j++) {
    const bone = bones[j];
    const axis = turns[j][1];
    // Mirroring a turn to the other side flips its sideways parts (about y and z).
    const angle = turns[j][2] * amount * (axis === "x" ? 1 : sign);
    if (bone) bone.quaternion.multiply(q.setFromAxisAngle(AXES[axis], angle));
  }
}

interface Preen {
  at: number;
  length: number;
  side: 1 | -1;
}

type Leg =
  | { kind: "wait"; duration: number }
  | {
      kind: "fly" | "land" | "takeoff";
      duration: number;
      curve: THREE.Curve<THREE.Vector3>;
      offset?: THREE.Vector3;
      /** A take-off's path is drawn when it starts, from the way the gull is facing. */
      fromFacing?: boolean;
    }
  | { kind: "float" | "perch"; duration: number; at: THREE.Vector3; dips: number[]; preens: Preen[] };

/** What the wings do: beat, beat hard (taking off), glide (held level), or rest (folded). */
type Wings = "beat" | "strong" | "glide" | "rest";

interface Gull {
  legs: Leg[];
  leg: number;
  t: number; // seconds into the current leg
  started: boolean; // has had a heading yet
  heading: number;
  pitch: number;
  bank: number;
  fold: number; // 0 wings open, 1 folded
  legsDown: number; // 0 tucked, 1 down
  dip: number; // 0 head up, 1 under the water
  preen: number; // 0 … 1, turned back to the wing
  preenSide: 1 | -1;
  flex: number; // gliding: 0 wings open … 1 swept back
  flexRate: number; // how fast this gull's wings open and close
  rate: number; // wingbeat speed, in clip seconds per second
  flap: number; // 0 gliding (the glide pose) … 1 a full wingbeat
  gliding: boolean; // in a glide spell (else beating)
  spell: number; // seconds left in the spell
  perched: boolean;
  /** Leaving early: the weather turned or the sun set. */
  leaving: boolean;
  dipped: Set<number>;
  lookAt: number;
  look: number;
  phase: number;
}

const random = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)];
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Where the viewer stands on the water; updated each frame from the camera. */
const eye = new THREE.Vector3();

/** A point at a bearing from the viewer (radians, 0 = north, as `view.bearing`), a distance and a height. */
function polar(bearing: number, distance: number, y: number) {
  return new THREE.Vector3(eye.x + Math.sin(bearing) * distance, y, eye.z - Math.cos(bearing) * distance);
}

/** The bearing of a point from the viewer. */
function bearingOf(point: THREE.Vector3) {
  return Math.atan2(point.x - eye.x, -(point.z - eye.z));
}

function headingFrom(a: THREE.Vector3, b: THREE.Vector3) {
  return Math.atan2(b.x - a.x, -(b.z - a.z));
}

/** A point some distance from another along a heading, at a height. */
function along(origin: THREE.Vector3, heading: number, distance: number, y: number) {
  return new THREE.Vector3(origin.x + Math.sin(heading) * distance, y, origin.z - Math.cos(heading) * distance);
}

/** A smooth path through the points (it passes through each of them). */
function path(...points: THREE.Vector3[]) {
  return new THREE.CatmullRomCurve3(points, false, "centripetal");
}

/** How close a path comes to the viewer, on the water's plane. */
function closestToEye(curve: THREE.Curve<THREE.Vector3>) {
  let closest = Infinity;
  for (const point of curve.getSpacedPoints(60)) closest = Math.min(closest, Math.hypot(point.x - eye.x, point.z - eye.z));
  return closest;
}

/**
 * A loose flock: places in the leader's frame (x to its right, z behind it, y
 * up), spread wide and deep, at least a wingspan and a half apart.
 */
function flockPlaces(count: number) {
  const places = [new THREE.Vector3(0, 0, 0)];
  for (let attempt = 0; places.length < count && attempt < 400; attempt++) {
    const place = new THREE.Vector3(random(-32, 32), random(-7, 7), random(-6, 48));
    if (places.every((other) => other.distanceTo(place) > 16)) places.push(place);
  }
  return places;
}

function newGull(legs: Leg[]): Gull {
  return {
    legs,
    leg: 0,
    t: 0,
    started: false,
    heading: 0,
    pitch: 0,
    bank: 0,
    fold: 0,
    legsDown: 0,
    dip: 0,
    preen: 0,
    preenSide: 1,
    flex: 0,
    flexRate: random(1.5, 2.4),
    rate: BEAT,
    flap: 1,
    gliding: Math.random() < 0.5,
    spell: random(0.5, 2.5),
    perched: false,
    leaving: false,
    dipped: new Set(),
    lookAt: 0,
    look: 0,
    phase: Math.random() * 10,
  };
}

/**
 * Mode 1: a formation passes high over the sea. Most come from beside or behind
 * the viewer (out of view) and fly off into the distance, climbing; some come
 * in from the distance and pass out of view beside the viewer.
 */
function flyBy(): Gull[] {
  const count = Math.floor(random(FLOCK.min, FLOCK.max + 0.99));
  const near = Math.random() < 0.5;
  for (let attempt = 0; attempt < 30; attempt++) {
    const distance = near ? random(110, 240) : random(320, 700);
    const altitude = 22 + distance * random(near ? 0.16 : 0.08, near ? 0.32 : 0.24);
    const closest = polar(view.bearing + random(-0.3, 0.3), distance, altitude);
    const heading = view.bearing + (Math.random() < 0.5 ? -1 : 1) * random(0.35, 0.8);
    const beside = along(closest, heading + Math.PI, 500, altitude - random(0, 12));
    // Behind the viewer, past the haze: where a flock from beside comes from, or goes on to.
    const behind = along(closest, heading + Math.PI, FAR + distance, altitude + random(40, 90));
    const far = along(closest, heading, FAR, altitude + random(110, 220));
    if (Math.abs(wrap(bearingOf(beside) - view.bearing)) < 1) continue; // passes beside, out of view
    const curve = Math.random() < 0.7 ? path(behind, beside, closest, far) : path(far, closest, beside, behind);
    if (closestToEye(curve) < 60) continue;
    return flockPlaces(count).map((offset) =>
      newGull([
        { kind: "wait", duration: random(0, 0.6) },
        { kind: "fly", duration: curve.getLength() / CRUISE, curve, offset },
      ])
    );
  }
  return [];
}

/** Arrive from far off and high, gliding down a long, low final approach to a spot. */
function arrival(at: THREE.Vector3, bearing: number, finalLength: number, finalHeight: number) {
  const from = polar(bearing, FAR, random(170, 260));
  const final = along(at, headingFrom(from, at) + Math.PI, finalLength, finalHeight);
  return path(from, final, at);
}

/** Leave from a spot, climbing away into the distance. */
function departure(at: THREE.Vector3, bearing: number, climbHeight: number) {
  const to = polar(bearing, FAR, random(180, 280));
  const climb = along(at, headingFrom(at, to), 150, climbHeight);
  return path(at, climb, to);
}

/** Whether a path's low part keeps clear of the rocks and islands (other than the one it starts from). */
function clearOfRocks(curve: THREE.Curve<THREE.Vector3>, start: THREE.Vector3) {
  const near = OBSTACLES.filter((o) => Math.hypot(start.x - o.x, start.z - o.z) > o.radius);
  for (const point of curve.getSpacedPoints(40).slice(0, 12)) {
    if (point.y > 120) continue;
    if (near.some((o) => Math.hypot(point.x - o.x, point.z - o.z) < o.radius)) return false;
  }
  return true;
}

/**
 * Leave from a spot the way the gull is facing: straight out, low, then
 * climbing away into the distance on a gentle bend (it doesn't spin round on
 * the spot, nor loop back once airborne). If that way is blocked by a rock or
 * passes over the viewer, it bends a little more.
 */
function departureFacing(at: THREE.Vector3, heading: number) {
  let fallback: THREE.Curve<THREE.Vector3> | null = null;
  for (let attempt = 0; attempt < 14; attempt++) {
    const bend = random(-0.35, 0.35) * (attempt < 7 ? 1 : 2.2);
    const ahead = along(at, heading, 60, at.y + 5);
    const climb = along(ahead, heading + bend * 0.5, 220, at.y + random(30, 50));
    const to = along(climb, heading + bend, FAR, random(180, 280));
    const curve = path(at, ahead, climb, to);
    fallback ??= curve;
    if (clearOfRocks(curve, at) && closestToEye(curve) > 45) return curve;
  }
  return fallback as THREE.Curve<THREE.Vector3>;
}

/** Mode 2: land on the water, feed, leave. */
function feed(): Gull[] {
  const count = pick([1, 1, 2, 2, 3]);
  // Open water ahead, clear of the rocks and of the ice.
  let spot: THREE.Vector3 | null = null;
  for (let attempt = 0; attempt < 30 && !spot; attempt++) {
    const candidate = polar(view.bearing + random(-0.3, 0.3), random(170, 340), 0);
    if (OBSTACLES.some((o) => Math.hypot(candidate.x - o.x, candidate.z - o.z) < o.radius + 30)) continue;
    if (frozen.ice > 0.05 && mayBeIce(candidate.x, candidate.z)) continue;
    spot = candidate;
  }
  if (!spot) return [];
  const side = Math.random() < 0.5 ? -1 : 1;
  const inbound = view.bearing + side * random(0.15, 0.5);
  const outbound = view.bearing - side * random(0.1, 0.5);
  // A body length or more apart.
  const spots: THREE.Vector3[] = [];
  for (let attempt = 0; spots.length < count && attempt < 200; attempt++) {
    const candidate = spot.clone().add(new THREE.Vector3(random(-16, 16), 0, random(-16, 16)));
    if (spots.every((other) => other.distanceTo(candidate) > 9)) spots.push(candidate);
  }
  return spots.map((place, i) => {
    // Riding high, the belly a little under the surface.
    const at = place.clone().setY(BELLY * SCALE - 0.4);
    const approach = arrival(at, inbound + random(-0.05, 0.05), 130, 22);
    const bearing = outbound + random(-0.05, 0.05);
    const leave = departure(at, bearing, 26);
    const stay = random(10, 18);
    const dips = Array.from({ length: Math.floor(random(2, 4.99)) }, () => random(2, stay - 2)).sort((a, z) => a - z);
    return newGull([
      { kind: "wait", duration: i * random(1.5, 3) },
      { kind: "land", duration: approach.getLength() / CRUISE, curve: approach },
      { kind: "float", duration: stay, at, dips, preens: [] },
      { kind: "takeoff", duration: SPREAD + leave.getLength() / CRUISE, curve: leave, fromFacing: true },
    ]);
  });
}

/** Most perched gulls preen once or twice while they rest: a wing, one side, then perhaps the other. */
function preening(stay: number): Preen[] {
  const preens: Preen[] = [];
  if (Math.random() < 0.25) return preens;
  let at = random(2, 5);
  while (at + 3 < stay - 1.5 && preens.length < 2) {
    const length = random(2.6, 4.5);
    preens.push({ at, length, side: Math.random() < 0.5 ? -1 : 1 });
    at += length + random(2, 5);
  }
  return preens;
}

/** Mode 3: land on the rocks, rest, leave. `feet`: how far below its origin the standing gull's feet are. */
function perch(points: THREE.Vector3[], feet: number): Gull[] {
  const count = Math.min(points.length, pick([1, 1, 2, 3]));
  const chosen = [...points].sort(() => Math.random() - 0.5).slice(0, count);
  const side = Math.random() < 0.5 ? -1 : 1;
  return chosen.map((point, i) => {
    const at = point.clone();
    at.y += (feet - FOOTING) * SCALE; // standing on its feet
    const b = bearingOf(at);
    const approach = arrival(at, b + side * random(0.2, 0.5), 110, at.y + 14);
    const bearing = b - side * random(0.2, 0.6);
    const leave = departure(at, bearing, at.y + 18);
    const stay = random(12, 22);
    return newGull([
      { kind: "wait", duration: i * random(1.5, 3) },
      { kind: "land", duration: approach.getLength() / CRUISE, curve: approach },
      { kind: "perch", duration: stay, at, dips: [], preens: preening(stay) },
      { kind: "takeoff", duration: SPREAD + leave.getLength() / CRUISE, curve: leave, fromFacing: true },
    ]);
  });
}

/**
 * Where gulls perch: the flat tops of the sea stacks and the cliff rock, found
 * by casting rays down onto them. Only near each rock's summit, on ground that
 * is nearly level, with room for the feet all round (a gull on a steep ledge
 * stood half in the air beside the rock).
 */
function findPerches(rocks: THREE.Object3D[]) {
  const raycaster = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const box = new THREE.Box3();
  const origin = new THREE.Vector3();
  const points: THREE.Vector3[] = [];
  const groundAt = (rock: THREE.Object3D, x: number, z: number, top: number) => {
    raycaster.set(origin.set(x, top + 50, z), down);
    return raycaster.intersectObject(rock, true)[0];
  };
  for (const rock of rocks) {
    rock.updateWorldMatrix(true, true);
    box.setFromObject(rock);
    const hits: THREE.Vector3[] = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        const x = box.min.x + ((box.max.x - box.min.x) * i) / steps;
        const z = box.min.z + ((box.max.z - box.min.z) * j) / steps;
        const hit = groundAt(rock, x, z, box.max.y);
        if (!hit || hit.point.y < 4) continue;
        const normal = hit.face?.normal.clone().transformDirection(hit.object.matrixWorld);
        if (!normal || normal.y < 0.85) continue;
        hits.push(hit.point.clone());
      }
    }
    if (hits.length === 0) continue;
    const summit = Math.max(...hits.map((hit) => hit.y));
    let added = 0;
    for (const hit of hits.sort((a, b) => b.y - a.y)) {
      if (hit.y < summit - 3) break;
      // Room for the feet: the ground a little way off on every side is about as high.
      const level = [
        [1.4, 0],
        [-1.4, 0],
        [0, 1.4],
        [0, -1.4],
      ].every(([dx, dz]) => {
        const around = groundAt(rock, hit.x + dx, hit.z + dz, box.max.y);
        return around !== undefined && Math.abs(around.point.y - hit.y) < 0.9;
      });
      if (!level) continue;
      if (points.some((p) => p.distanceTo(hit) < 9)) continue; // a body length apart
      points.push(hit);
      if (++added === 2) break;
    }
  }
  return points;
}

/** How far along its path a gull is, as a fraction of the path's length. */
function progress(leg: Extract<Leg, { kind: "fly" | "land" | "takeoff" }>, t: number) {
  if (leg.kind === "fly") return Math.min(1, t / leg.duration);
  if (leg.kind === "land") {
    // Comes in at 1.6× cruising speed and touches down at 0.4×.
    const k = Math.min(1, t / leg.duration);
    return k * (1.6 - 0.6 * k);
  }
  // Takes off: wings spread first, then leaves at 0.4× and speeds up.
  if (t < SPREAD) return 0;
  const k = Math.min(1, (t - SPREAD) / (leg.duration - SPREAD));
  return k * (0.4 + 0.6 * k);
}

/** Flapping flight: spells of beating and gliding. */
function rhythm(gull: Gull, dt: number): Wings {
  gull.spell -= dt;
  if (gull.spell <= 0) {
    gull.gliding = !gull.gliding;
    gull.spell = gull.gliding ? random(1.5, 4) : random(1.2, 3);
  }
  return gull.gliding ? "glide" : "beat";
}

/**
 * The weather turned or the sun set: the gull leaves now. Resting, it takes off
 * within a moment or two (each in its own time); arriving, it turns away the
 * way it's flying and climbs off into the distance; not yet in view, it never
 * comes. A gull already flying off just goes on.
 */
function evacuate(gull: Gull, from: THREE.Vector3) {
  if (gull.leaving) return;
  gull.leaving = true;
  const leg = gull.legs[gull.leg];
  if (!leg || leg.kind === "wait") {
    gull.legs = [];
    return;
  }
  if (leg.kind === "float" || leg.kind === "perch") {
    leg.duration = Math.min(leg.duration, gull.t + random(0.2, 1.8));
    // Cut short any dip or preen that hasn't begun.
    leg.dips = leg.dips.filter((at) => at < gull.t);
    leg.preens = leg.preens.filter((p) => p.at < gull.t);
    return;
  }
  if (leg.kind === "land") {
    const away = departureFacing(from.clone(), gull.heading);
    gull.legs = [...gull.legs.slice(0, gull.leg), { kind: "fly", duration: away.getLength() / CRUISE, curve: away }];
    gull.t = 0;
  }
}

/**
 * How far below the model's origin the feet are when the gull stands (wings
 * folded, legs down), at scale 1: measured once from the skinned mesh in that
 * pose, so a perched gull stands on the rock instead of a little above it.
 */
function standingFeet(model: THREE.Object3D, pose: Pose) {
  const holder = model.parent;
  if (!holder) return null;
  const q = new THREE.Quaternion();
  pose.bones.forEach((bone, j) => loadBone(bone, pose.glide[j]));
  pose.fold.forEach((bone, j) => bone?.quaternion.multiply(q.copy(pose.foldTo[j])));
  pose.shoulders.forEach((bone, j) => bone?.scale.copy(pose.shoulderScale[j]).multiplyScalar(FOLDED_SCALE));
  if (pose.legs) pose.legs.quaternion.copy(pose.legsRest).multiply(q.setFromAxisAngle(AXES.z, LEGS_DOWN));
  holder.updateMatrixWorld(true);
  const toHolder = holder.matrixWorld.clone().invert();
  const vertex = new THREE.Vector3();
  let lowest = Infinity;
  model.traverse((child) => {
    const mesh = child as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const count = mesh.geometry.getAttribute("position").count;
    for (let i = 0; i < count; i++) {
      mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld).applyMatrix4(toHolder);
      lowest = Math.min(lowest, vertex.y);
    }
  });
  // Back to the clip's pose (the frame loop restores the bones each frame too).
  pose.bones.forEach((bone, j) => loadBone(bone, pose.clip[j]));
  pose.shoulders.forEach((bone, j) => bone?.scale.copy(pose.shoulderScale[j]));
  return Number.isFinite(lowest) && lowest < 0 && lowest > -2 ? -lowest : null;
}

export default function Gulls({ rocks }: { rocks: THREE.Object3D[] }) {
  const { scene, animations } = useGLTF(URL, false);
  const groups = useRef<Array<THREE.Group | null>>([]);
  const mixers = useRef<THREE.AnimationMixer[]>([]);
  const actions = useRef<THREE.AnimationAction[]>([]);
  const materials = useRef<THREE.Material[][]>([]);
  const poses = useRef<Pose[]>([]);
  const gulls = useRef<Array<Gull | null>>(Array.from({ length: POOL }, () => null));
  const perches = useRef<THREE.Vector3[]>([]);
  const feet = useRef(FEET);
  const zones = useRef<Obstacle[]>(Array.from({ length: POOL }, () => ({ x: 0, z: 0, radius: 0 })));
  const nextEpisodeAt = useRef(-1);
  const wasBusy = useRef(false);
  const scratch = useRef({
    point: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    back: new THREE.Vector3(),
    q: new THREE.Quaternion(),
  });

  // Each gull has its own materials, so it can fade into the distance on its own.
  const models = useMemo(
    () =>
      Array.from({ length: POOL }, () => {
        const clone = cloneSkeleton(scene) as THREE.Group;
        clone.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.frustumCulled = false;
          const material = (mesh.material as THREE.Material).clone();
          material.transparent = true;
          mesh.material = material;
        });
        return clone;
      }),
    [scene]
  );

  // The pool, for uncullGulls (a wallpaper shows every gull out).
  useEffect(() => {
    pooled.push(...models);
    return () => {
      for (const model of models) pooled.splice(pooled.indexOf(model), 1);
    };
  }, [models]);

  useEffect(() => {
    const clip = animations[0];
    mixers.current = models.map((model) => new THREE.AnimationMixer(model));
    actions.current = clip ? mixers.current.map((mixer) => mixer.clipAction(clip).play()) : [];
    materials.current = models.map((model) => {
      const list: THREE.Material[] = [];
      model.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) list.push(mesh.material as THREE.Material);
      });
      return list;
    });
    const tracked = clip ? [...new Set(clip.tracks.map((track) => THREE.PropertyBinding.parseTrackName(track.name).nodeName))] : [];
    poses.current = models.map((model, m) => {
      const find = (names: Array<[string, ...unknown[]]>) => names.map(([name]) => model.getObjectByName(name) ?? null);
      const legs = model.getObjectByName(LEGS) ?? null;
      if (legs) legs.userData.rest ??= legs.quaternion.clone();
      const fold = find(FOLD);
      const shoulders = SHOULDERS.map((name) => model.getObjectByName(name) ?? null);
      const flex = find(FLEX);
      const dip = find(DIP);
      const preen = find(PREEN);
      const flutter = find(FLUTTER);
      const animated = tracked.map((name) => model.getObjectByName(name) ?? null);
      const bones = [...new Set([...animated, ...fold, ...flex, ...dip, ...preen, ...flutter].filter((bone): bone is THREE.Object3D => bone !== null))];
      // The glide pose: the clip at the moment the wings are level. Then each gull starts at its own point in the wingbeat.
      const mixer = mixers.current[m];
      mixer.setTime(GLIDE_TIME);
      const glide = bones.map(newBoneState);
      mixer.setTime(Math.random() * (clip?.duration ?? 1));
      return {
        fold,
        foldTo: FOLD.map(([, q]) => new THREE.Quaternion(...q)),
        shoulders,
        shoulderScale: shoulders.map((bone) => bone?.scale.clone() ?? new THREE.Vector3(1, 1, 1)),
        flex,
        dip,
        preen,
        flutter,
        legs,
        legsRest: legs?.userData.rest ?? new THREE.Quaternion(),
        bones,
        clip: bones.map(newBoneState),
        glide,
      };
    });
    const measured = poses.current[0] ? standingFeet(models[0], poses.current[0]) : null;
    if (measured !== null) feet.current = measured;
    return () => {
      mixers.current.forEach((mixer) => mixer.stopAllAction());
      materials.current.flat().forEach((material) => material.dispose());
    };
  }, [models, animations]);

  useEffect(() => {
    if (rocks.length > 0) perches.current = findPerches(rocks);
  }, [rocks]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const time = state.clock.elapsedTime;
    const s = scratch.current;
    const weather = getWeather();
    // Out between sunrise and sunset, in clear or partly cloudy weather; otherwise everyone leaves.
    const welcome = lifeWelcome(getFrameSnapshot());
    eye.set(state.camera.position.x, 0, state.camera.position.z);
    if (!welcome) {
      gulls.current.forEach((gull, i) => {
        if (gull) evacuate(gull, groups.current[i]?.position ?? s.point);
      });
    }

    // One episode at a time, by day: the next may begin once the last is flying off.
    if (nextEpisodeAt.current < 0) nextEpisodeAt.current = time + (quickLife ? 1.5 : random(6, 12));
    const busy = gulls.current.some(
      (gull) => gull !== null && !(gull.leg === gull.legs.length - 1 && gull.t > gull.legs[gull.leg].duration * 0.35)
    );
    if (wasBusy.current && !busy) nextEpisodeAt.current = time + (quickLife ? 2 : random(12, 30));
    wasBusy.current = busy;
    if (!busy && time >= nextEpisodeAt.current && welcome) {
      const free = gulls.current.flatMap((gull, i) => (gull ? [] : [i]));
      // Perching only when the rocks are in view, or turning into it.
      const visiblePerches = perches.current.filter((p) => {
        const ahead = wrap(bearingOf(p) - view.bearing);
        return ahead * view.turning > -0.5 && Math.abs(ahead) < 1.3;
      });
      const roll = Math.random();
      const chosen = roll < 0.45 ? "fly" : roll < 0.72 ? "feed" : "perch";
      const wanted = lifeMode ?? chosen;
      const mode = wanted === "perch" && visiblePerches.length === 0 ? (lifeMode ? "none" : "feed") : wanted;
      // A whole flock or none: wait while the last one is still flying off.
      if (mode === "none" || free.length < (mode === "fly" ? FLOCK.max : 3)) {
        nextEpisodeAt.current = time + 2;
      } else {
        const episode = mode === "fly" ? flyBy() : mode === "feed" ? feed() : perch(visiblePerches, feet.current);
        episode.forEach((gull, i) => (gulls.current[free[i]] = gull));
        if (episode.length > 0) wasBusy.current = true;
      }
    }

    // Where gulls are landing on or floating on the water: the dolphins keep away.
    gullsOnWater.length = 0;
    gulls.current.forEach((gull, i) => {
      const leg = gull?.legs[gull.leg];
      const next = gull?.legs[gull.leg + 1];
      const rest = leg?.kind === "float" ? leg : leg?.kind === "land" && next?.kind === "float" ? next : null;
      if (!rest || rest.kind !== "float") return;
      const zone = zones.current[i];
      zone.x = rest.at.x;
      zone.z = rest.at.z;
      zone.radius = 30;
      gullsOnWater.push(zone);
    });

    gulls.current.forEach((gull, i) => {
      const group = groups.current[i];
      const mixer = mixers.current[i];
      const action = actions.current[i];
      if (!group || !mixer || !action) return;
      if (!gull) {
        group.visible = false;
        return;
      }

      let leg = gull.legs[gull.leg];
      gull.t += dt;
      while (leg && gull.t >= leg.duration) {
        gull.t -= leg.duration;
        const done = leg;
        gull.leg += 1;
        gull.dipped.clear();
        leg = gull.legs[gull.leg];
        // Touching down on the water, and leaving it: a ripple.
        if (done.kind === "land" && leg?.kind === "float") waterFx.ripple(leg.at.x, leg.at.z, 4, 0.6);
        if (done.kind === "float") waterFx.ripple(done.at.x, done.at.z, 4, 0.7);
        if (leg?.kind === "perch") gull.perched = true;
        // Taking off the way it faces.
        if (leg?.kind === "takeoff" && leg.fromFacing && (done.kind === "float" || done.kind === "perch")) {
          leg.curve = departureFacing(done.at, gull.heading);
          leg.duration = SPREAD + leg.curve.getLength() / CRUISE;
        }
      }
      if (!leg) {
        gulls.current[i] = null;
        group.visible = false;
        return;
      }
      if (leg.kind === "wait") {
        group.visible = false;
        return;
      }
      group.visible = true;

      let wings: Wings = "beat";
      let targetPitch = 0;
      let targetLegs = 0;
      let targetDip = 0;
      let targetPreen = 0;
      let targetFlex = 0;
      let turning = 0;

      if (leg.kind === "fly" || leg.kind === "land" || leg.kind === "takeoff") {
        const u = progress(leg, gull.t);
        leg.curve.getPointAt(u, s.point);
        leg.curve.getTangentAt(THREE.MathUtils.clamp(u, 0.001, 0.999), s.tangent);
        const heading = Math.atan2(s.tangent.x, -s.tangent.z);
        if (!gull.started) {
          gull.heading = heading;
          gull.started = true;
        }
        // Turn toward the path smoothly: never a snap, whatever the path does.
        const turn = wrap(heading - gull.heading) * Math.min(1, dt * 5);
        turning = turn / Math.max(dt, 1e-3);
        gull.heading = wrap(gull.heading + turn);
        targetPitch = THREE.MathUtils.clamp(Math.atan2(s.tangent.y, Math.hypot(s.tangent.x, s.tangent.z)), -0.3, 0.3);
        if (leg.kind === "fly" && leg.offset) {
          // Hold a place in the flock (right, behind and above the leader's path), drifting a little.
          s.right.set(Math.cos(heading), 0, Math.sin(heading));
          s.back.set(-Math.sin(heading), 0, Math.cos(heading));
          s.point.addScaledVector(s.right, leg.offset.x + Math.sin(time * 0.45 + gull.phase) * 3);
          s.point.addScaledVector(s.back, leg.offset.z + Math.sin(time * 0.31 + gull.phase * 1.7) * 4);
          s.point.y += leg.offset.y + Math.sin(time * 0.6 + gull.phase * 2.3) * 1.5;
        }
        group.position.copy(s.point);

        const k = gull.t / leg.duration;
        // Gliding, the wings open and close a little, slowly, each gull at its own pace.
        const breathe = 0.5 - 0.5 * Math.cos(time * gull.flexRate + gull.phase);
        if (leg.kind === "fly") {
          wings = rhythm(gull, dt);
          targetFlex = 0.15 + 0.45 * breathe;
        } else if (leg.kind === "land") {
          // A long glide in, a few braking beats with the legs down, a flare, touch down.
          wings = k < 0.8 ? "glide" : k < 0.96 ? "beat" : "glide";
          targetLegs = THREE.MathUtils.smoothstep(k, 0.72, 0.9);
          targetFlex = k < 0.8 ? 0.25 + 0.35 * breathe : 0;
          if (k > 0.86) targetPitch = 0.35 * Math.min(1, (k - 0.86) / 0.1);
        } else {
          // Spread the wings (still standing), then strong beats as it lifts off,
          // the legs tucked once clear, then the usual rhythm.
          const flying = gull.t - SPREAD;
          wings = flying < 0 ? "glide" : flying < 2.5 ? "strong" : rhythm(gull, dt);
          targetLegs = gull.perched && flying < 0.6 ? 1 : 0;
          targetFlex = flying > 2.5 ? 0.15 + 0.45 * breathe : 0;
          if (flying < 1.5) targetPitch = Math.max(targetPitch, 0.2);
        }
      } else {
        // Floating or perched: wings folded, bobbing on the water or still on the rock.
        const rest = leg as Extract<Leg, { kind: "float" | "perch" }>;
        wings = "rest";
        targetLegs = rest.kind === "perch" ? 1 : 0;
        group.position.copy(rest.at);
        if (rest.kind === "float") group.position.y = rest.at.y + Math.sin(time * 1.4 + gull.phase) * 0.15;
        // Preening (perched): the head turned back into one wing for a few seconds.
        let preening = false;
        for (const p of rest.preens) {
          const into = gull.t - p.at;
          if (into < 0 || into > p.length) continue;
          preening = true;
          gull.preenSide = p.side;
          targetPreen = THREE.MathUtils.smoothstep(into, 0, 0.6) * (1 - THREE.MathUtils.smoothstep(into, p.length - 0.6, p.length));
        }
        // Looking around now and then (not while preening).
        if (time >= gull.lookAt && !preening) {
          gull.lookAt = time + random(1.5, 3.5);
          gull.look = gull.heading + random(-0.7, 0.7);
        }
        if (!preening) gull.heading += wrap(gull.look - gull.heading) * Math.min(1, dt * 1.5);
        // Feeding: the head and neck go under for a moment, the body tipping forward a little.
        for (const at of rest.dips) {
          const into = gull.t - at;
          if (into >= 0 && into < 1.3) {
            const down = Math.sin((into / 1.3) * Math.PI);
            targetDip = Math.min(1, down * 1.6);
            targetPitch = -0.3 * down;
            group.position.y -= 0.25 * down;
            if (!gull.dipped.has(at)) {
              gull.dipped.add(at);
              waterFx.ripple(rest.at.x + Math.sin(gull.heading) * 2, rest.at.z - Math.cos(gull.heading) * 2, 3, 0.6);
            }
          }
        }
      }

      // Lean into turns (a positive bank lowers the right wing, and a right turn
      // raises the heading); ease the pitch, the wings, the legs and the head.
      gull.bank += (THREE.MathUtils.clamp(turning * 0.6, -MAX_BANK, MAX_BANK) - gull.bank) * Math.min(1, dt * 2.5);
      gull.pitch += (THREE.MathUtils.clamp(targetPitch, -MAX_PITCH, MAX_PITCH) - gull.pitch) * Math.min(1, dt * 3);
      gull.fold += ((wings === "rest" ? 1 : 0) - gull.fold) * Math.min(1, dt * 4);
      gull.legsDown += (targetLegs - gull.legsDown) * Math.min(1, dt * 4);
      gull.dip += (targetDip - gull.dip) * Math.min(1, dt * 8);
      gull.preen += (targetPreen - gull.preen) * Math.min(1, dt * 6);
      gull.flex += ((wings === "glide" ? targetFlex : 0) - gull.flex) * Math.min(1, dt * 2.5);

      // The wingbeat dies away into the glide pose, slowing as it goes, and swells
      // out of it again: never a dead stop.
      const flapping = wings === "beat" || wings === "strong" ? 1 : 0;
      gull.flap += (flapping - gull.flap) * (1 - Math.exp(-dt * (flapping ? 3.5 : 2)));
      const beat = gull.flap * gull.flap * (3 - 2 * gull.flap);
      const still = 1 - beat;
      gull.rate += ((flapping ? (wings === "strong" ? STRONG_BEAT : BEAT) : BEAT * 0.55) - gull.rate) * Math.min(1, dt * 2.5);

      // Gliding, the air is never quite still: gusts rock the body a little.
      const gliding = still * (1 - gull.fold);
      const gustiness = (0.55 + 0.45 * Math.sin(time * 0.83 + gull.phase)) * (0.7 + 0.6 * weather.wind);
      const sway = gliding * gustiness;
      group.rotation.set(
        -gull.pitch + 0.018 * sway * Math.sin(time * 1.9 + gull.phase),
        Math.PI - gull.heading,
        gull.bank * (1 - gull.fold) + 0.03 * sway * Math.sin(time * 1.37 + gull.phase * 1.7)
      );

      // The clip plays on; the wings are blended from its wingbeat toward the
      // glide pose as the beat dies away, then the poses go on top.
      const pose = poses.current[i];
      if (pose) {
        pose.bones.forEach((bone, j) => loadBone(bone, pose.clip[j]));
        pose.shoulders.forEach((bone, j) => bone?.scale.copy(pose.shoulderScale[j]));
      }
      mixer.update(dt * gull.rate);
      if (pose) {
        pose.bones.forEach((bone, j) => {
          saveBone(bone, pose.clip[j]);
          if (still < 0.001) return;
          const glide = pose.glide[j];
          bone.position.lerp(glide.p, still);
          bone.quaternion.slerp(glide.q, still);
          bone.scale.lerp(glide.s, still);
        });
        const fold = gull.fold * still;
        if (fold > 0.01) {
          pose.fold.forEach((bone, j) => {
            // The preened wing lifts a little from the body.
            const amount = fold * (FOLD_SIDE[j] === gull.preenSide ? 1 - 0.18 * gull.preen : 1);
            bone?.quaternion.multiply(s.q.copy(IDENTITY).slerp(pose.foldTo[j], amount));
          });
          const scale = THREE.MathUtils.lerp(1, FOLDED_SCALE, fold);
          pose.shoulders.forEach((bone, j) => bone?.scale.copy(pose.shoulderScale[j]).multiplyScalar(scale));
        }
        applyTurns(pose.flex, FLEX, gull.flex * still, s.q);
        // The wind in the wings: a faint ripple running out to the tips, each side on its own.
        if (sway > 0.01) {
          pose.flutter.forEach((bone, j) => {
            if (!bone) return;
            const [, amplitude, delay] = FLUTTER[j];
            const side = j < 3 ? gull.phase : gull.phase + 2.1;
            const ripple = 0.65 * Math.sin(time * 5.1 + side - delay) + 0.35 * Math.sin(time * 8.7 + side * 1.3 - delay * 1.4);
            bone.quaternion.multiply(s.q.setFromAxisAngle(AXES.x, amplitude * sway * ripple));
          });
        }
        applyTurns(pose.dip, DIP, gull.dip, s.q);
        if (gull.preen > 0.01) {
          applyTurns(pose.preen, PREEN, gull.preen, s.q, gull.preenSide);
          // Nibbling: small quick movements of the head in the feathers.
          const head = pose.preen[3];
          if (head) head.quaternion.multiply(s.q.setFromAxisAngle(AXES.x, 0.14 * gull.preen * Math.sin(time * 9 + gull.phase)));
          const neck = pose.preen[0];
          if (neck) neck.quaternion.multiply(s.q.setFromAxisAngle(AXES.z, 0.07 * gull.preen * gull.preenSide * Math.sin(time * 4.3)));
        }
        if (pose.legs) {
          const angle = THREE.MathUtils.lerp(LEGS_TUCKED, LEGS_DOWN, gull.legsDown);
          pose.legs.quaternion.copy(pose.legsRest).multiply(s.q.setFromAxisAngle(AXES.z, angle));
        }
      }

      // Far out, the gull fades into the haze.
      const distance = Math.hypot(group.position.x - eye.x, group.position.z - eye.z);
      const opacity = 1 - THREE.MathUtils.smoothstep(distance, FADE_FROM, FAR * 0.97);
      for (const material of materials.current[i] ?? []) material.opacity = opacity;
    });

    // Out of view and out of the sea's reflection: not drawn (see CULL_RADIUS).
    const camera = state.camera;
    camera.updateMatrixWorld();
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection);
    groups.current.forEach((group, i) => {
      const model = models[i];
      if (group && model) model.visible = !group.visible || inView(group.position);
    });
  });

  return (
    <>
      {models.map((model, i) => (
        <group
          key={i}
          ref={(group) => {
            groups.current[i] = group;
            if (group) group.rotation.order = "YXZ";
          }}
          visible={false}
        >
          <group scale={SCALE}>
            <primitive object={model} />
          </group>
        </group>
      ))}
    </>
  );
}

// After the first view is in (loadStage.ts).
whenFirstViewReady(() => useGLTF.preload(URL, false));
