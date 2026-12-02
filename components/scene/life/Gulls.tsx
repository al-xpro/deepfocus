"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { whenFirstViewReady } from "../loadStage";
import * as THREE from "three";
import { waterFx } from "../fx/waterPools";
import { OBSTACLES } from "../landscape";
import { mayBeIce } from "../ice";
import { frozen, getFrameSnapshot, getWeather, lifeMode, lifeWelcome, quickLife, view } from "../sceneFrame";
import type { Obstacle } from "../dolphins/brain";
import { gullsOnWater } from "./lifeZones";
import { poseGull, rigGull, type GullRig, type PreenSpot } from "./gullPose";
import { precompile } from "../precompile";

// Seagulls (Julian Johnson-Mortimer's "seagull v1", CC BY: CREDITS.md; posed in
// code, gullPose.ts). One episode at a time, between sunrise and sunset, in
// clear or partly cloudy weather: when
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
// the dolphins keep away from where they float (lifeZones.ts). They never hover: a landing
// glides in, brakes with a few beats, flares (the body up, the legs reaching
// forward) and touches down with the wings held up a moment before they fold;
// a take-off crouches, opens the wings up high and leaves on a deep
// downstroke, pattering off the water, the way the gull is facing. In flight a
// spell of beats ends as a downstroke passes level, and the wings hold there
// to glide; gliding, they open and close a little, slowly, and their tips
// flutter in the wind; beating, the body rises and falls with each stroke.
// At rest the wings are folded along the sides; feeding gulls dip their
// heads, resting ones look round, and perched gulls (on the flat tops of the
// rocks) now and then preen: into a wing, along the back or into the breast.
// Resting, the wings stay folded.
//
// The model faces its local +z (checked by rendering it beside labelled axes),
// so a heading h becomes a yaw of π − h, as for the dolphins.

const URL = "/models/seagull.glb";
const POOL = 16;
const TAU = Math.PI * 2;

/**
 * Culling: three can't cull the gulls itself (their wings move in the shader,
 * outside the mesh's bounds), so each frame a gull out on an episode is hidden only when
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
/** Wingbeats a second: cruising, and taking off. */
const BEAT = 1.7;
const STRONG_BEAT = 2.4;
/** Seconds spent crouching and opening the wings before lifting off. */
const SPREAD = 0.8;
/** Seconds the wings stay up after touching down, before they fold. */
const WINGS_UP = 0.45;
const MAX_PITCH = 0.65;
const MAX_BANK = 0.5;
/**
 * Below the model's origin, at scale 1: the soles when standing and the belly
 * with the legs tucked (measured from the model once it loads, gullPose.ts;
 * these are the fallbacks).
 */
const measured = { feet: 0.85, belly: 0.65 };
/** How far the feet settle into the rock's surface, at scale 1: they grip it rather than touch it. */
const FOOTING = 0.04;

interface Preen {
  at: number;
  length: number;
  side: 1 | -1;
  spot: PreenSpot;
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
  preenSpot: PreenSpot;
  flex: number; // gliding: 0 wings open … 1 swept back
  flexRate: number; // how fast this gull's wings open and close
  rate: number; // wingbeats a second right now
  wingPhase: number; // where in the wingbeat (radians; π/2 the top of the stroke)
  flap: number; // 0 gliding (the glide pose) … 1 a full wingbeat
  flapping: boolean; // beating, or finishing a stroke before a glide
  strong: number; // 0 … 1: the deep strokes of a take-off
  raise: number; // 0 … 1: the wings held up
  reach: number; // 0 … 1: the legs swung forward to land
  stand: number; // 0 … 1: standing, the feet flat
  rest: number; // 0 … 1: resting, the head up
  headLook: number; // the head turned (radians)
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

/** Where the viewer stands on the water, and how high the eye is; updated each frame from the camera. */
const eye = new THREE.Vector3();
let eyeHeight = 22;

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

/**
 * A smooth path through the points (it passes through each of them). Its
 * parameter runs evenly over each stretch between two points, however long:
 * a flock's are 500 to 2,000 units, a landing's last one 110. With three's
 * default 200 samples of its length, a gull moving along it at a steady pace
 * slowed to half speed and then rushed at each join (measured: the flock
 * "stopped" as it passed the viewer). Sampled every unit and a half, the pace holds.
 */
function path(...points: THREE.Vector3[]) {
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
  let span = 0;
  for (let i = 1; i < points.length; i++) span += points[i].distanceTo(points[i - 1]);
  curve.arcLengthDivisions = Math.max(200, Math.ceil(span / 1.5));
  return curve;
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
    preenSpot: 0,
    flex: 0,
    flexRate: random(1.5, 2.4),
    rate: BEAT,
    wingPhase: Math.random() * TAU,
    flap: 1,
    flapping: true,
    strong: 0,
    raise: 0,
    reach: 0,
    stand: 0,
    rest: 0,
    headLook: 0,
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
 * in from the distance and pass out of view beside the viewer. At its closest
 * the flock is 11° to 17° above the eye (8° to 15° when far): high in the view,
 * under its top edge; out in the distance it is higher still, well clear of
 * the sea (10° to 16° up at the haze).
 */
function flyBy(): Gull[] {
  const count = Math.floor(random(FLOCK.min, FLOCK.max + 0.99));
  const near = Math.random() < 0.5;
  for (let attempt = 0; attempt < 30; attempt++) {
    const distance = near ? random(110, 240) : random(320, 700);
    const elevation = near ? random(0.19, 0.3) : random(0.14, 0.26);
    const altitude = eyeHeight + distance * Math.tan(elevation);
    const closest = polar(view.bearing + random(-0.3, 0.3), distance, altitude);
    const heading = view.bearing + (Math.random() < 0.5 ? -1 : 1) * random(0.35, 0.8);
    const beside = along(closest, heading + Math.PI, 500, altitude + random(0, 20));
    // Behind the viewer, past the haze: where a flock from beside comes from, or goes on to.
    const behind = along(closest, heading + Math.PI, FAR + distance, altitude + random(60, 120));
    const far = along(closest, heading, FAR, eyeHeight + FAR * Math.tan(random(0.17, 0.28)));
    if (Math.abs(wrap(bearingOf(beside) - view.bearing)) < 1) continue; // passes beside, out of view
    const curve = Math.random() < 0.7 ? path(behind, beside, closest, far) : path(far, closest, beside, behind);
    if (closestToEye(curve) < 60) continue;
    // The whole flock clear of the rocks: as wide as the formation.
    if (hitsRock(curve, null, FLOCK_HALF_WIDTH)) continue;
    return flockPlaces(count).map((offset) =>
      newGull([
        { kind: "wait", duration: random(0, 0.6) },
        { kind: "fly", duration: curve.getLength() / CRUISE, curve, offset },
      ])
    );
  }
  return [];
}

/**
 * Arrive from far off and high, gliding down a long, low final approach to a
 * spot. Never through a rock: if the way in from that bearing meets one, it
 * comes in from a little further round, and further, or not at all (null).
 */
function arrival(at: THREE.Vector3, bearing: number, finalLength: number, finalHeight: number) {
  for (let attempt = 0; attempt < 14; attempt++) {
    const swing = attempt === 0 ? 0 : (attempt % 2 ? 1 : -1) * Math.ceil(attempt / 2) * 0.2;
    const from = polar(bearing + swing, FAR, random(170, 260));
    const final = along(at, headingFrom(from, at) + Math.PI, finalLength, finalHeight);
    const curve = path(from, final, at);
    if (!hitsRock(curve, at)) return curve;
  }
  return null;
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
  for (let attempt = 0; attempt < 24; attempt++) {
    // Gently bent at first; then more; last, turned well round and climbing steeply (a rock ahead).
    const wide = attempt >= 14;
    const bend = wide ? (attempt % 2 ? 1 : -1) * random(0.8, 2.6) : random(-0.35, 0.35) * (attempt < 7 ? 1 : 2.2);
    const turn = wide ? bend * 0.8 : 0;
    const ahead = along(at, heading + turn, wide ? 35 : 60, at.y + (wide ? 22 : 5));
    const climb = along(ahead, heading + turn + bend * 0.5, 220, at.y + random(wide ? 60 : 30, wide ? 80 : 50));
    const to = along(climb, heading + bend, FAR, random(180, 280));
    const curve = path(at, ahead, climb, to);
    const clear = !hitsRock(curve, at);
    if (clear) fallback ??= curve;
    if (clear && clearOfRocks(curve, at) && closestToEye(curve) > 45) return curve;
  }
  // Nothing better: straight up off the spot and away over the top.
  return fallback ?? path(at, at.clone().setY(at.y + 70), along(at, heading, 300, at.y + 140), along(at, heading, FAR, 260));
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
  return spots.flatMap((place, i) => {
    // Riding high, the belly a little under the surface.
    const at = place.clone().setY(measured.belly * SCALE - 0.4);
    const approach = arrival(at, inbound + random(-0.05, 0.05), 130, 22);
    if (!approach) return [];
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

/**
 * Most perched gulls preen while they rest, in bouts of a few seconds: mostly
 * into a wing, sometimes along the back or into the breast; one side, then
 * perhaps the other.
 */
function preening(stay: number): Preen[] {
  const preens: Preen[] = [];
  if (Math.random() < 0.2) return preens;
  let at = random(2, 4.5);
  while (at + 3 < stay - 1.5 && preens.length < 3) {
    const length = random(2.8, 5);
    const roll = Math.random();
    preens.push({ at, length, side: Math.random() < 0.5 ? -1 : 1, spot: roll < 0.6 ? 0 : roll < 0.8 ? 1 : 2 });
    at += length + random(1.5, 4);
  }
  return preens;
}

/** Mode 3: land on the rocks, rest, leave. `feet`: how far below its origin the standing gull's feet are. */
function perch(points: THREE.Vector3[], feet: number): Gull[] {
  const count = Math.min(points.length, pick([1, 1, 2, 3]));
  const chosen = [...points].sort(() => Math.random() - 0.5).slice(0, count);
  const side = Math.random() < 0.5 ? -1 : 1;
  return chosen.flatMap((point, i) => {
    const at = point.clone();
    at.y += (feet - FOOTING) * SCALE; // standing on its feet
    const b = bearingOf(at);
    const approach = arrival(at, b + side * random(0.2, 0.5), 110, at.y + 14);
    if (!approach) return [];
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
 * The rocks' heights, on a grid around each (from rays cast down onto them as
 * they arrive): what gulls' paths are kept clear of, the stacks being taller
 * than the circles on the water the dolphins use. Each cell holds the highest
 * rock within ROCK_MARGIN of it, so a point tested against it keeps a whole
 * gull clear, wings and all.
 */
interface RockField {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  heights: Float32Array;
}
const ROCK_STEP = 2;
const ROCK_MARGIN = 10;
/** How far a flock spreads to either side of its leader's path (flockPlaces), plus a margin. */
const FLOCK_HALF_WIDTH = 36;
const rockFields: RockField[] = [];
let rockTop = -Infinity;

function mapRocks(rocks: THREE.Object3D[]) {
  rockFields.length = 0;
  rockTop = -Infinity;
  const raycaster = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const origin = new THREE.Vector3();
  const box = new THREE.Box3();
  const reach = Math.ceil(ROCK_MARGIN / ROCK_STEP);
  for (const rock of rocks) {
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
    rockFields.push({ x0, z0, nx, nz, heights });
    rockTop = Math.max(rockTop, box.max.y);
  }
}

/** How high rock stands at a point, widened by ROCK_MARGIN (−∞ clear of every rock). */
function rockHeightAt(x: number, z: number) {
  let top = -Infinity;
  for (const field of rockFields) {
    const i = Math.round((x - field.x0) / ROCK_STEP);
    const j = Math.round((z - field.z0) / ROCK_STEP);
    if (i < 0 || j < 0 || i >= field.nx || j >= field.nz) continue;
    top = Math.max(top, field.heights[j * field.nx + i]);
  }
  return top;
}

const probe = new THREE.Vector3();
const probeTangent = new THREE.Vector3();

/**
 * Whether a path passes through a rock, or skims it (a few units over its
 * top): checked every 3 units along it, `lateral` to either side as well (a
 * flock's width). The spot a gull lands on or leaves from is left out.
 */
function hitsRock(curve: THREE.Curve<THREE.Vector3>, spot: THREE.Vector3 | null, lateral = 0) {
  if (rockFields.length === 0) return false;
  const steps = Math.ceil(curve.getLength() / 3);
  for (let k = 0; k <= steps; k++) {
    curve.getPointAt(k / steps, probe);
    if (probe.y > rockTop + 6) continue;
    if (spot && Math.hypot(probe.x - spot.x, probe.z - spot.z) < 14) continue;
    curve.getTangentAt(Math.min(k / steps, 0.999), probeTangent);
    const across = Math.hypot(probeTangent.x, probeTangent.z) || 1;
    for (const side of lateral > 0 ? [-1, -0.5, 0, 0.5, 1] : [0]) {
      const x = probe.x - (probeTangent.z / across) * side * lateral;
      const z = probe.z + (probeTangent.x / across) * side * lateral;
      if (rockHeightAt(x, z) > probe.y - 5) return true;
    }
  }
  return false;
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
        if (!normal || normal.y < 0.9) continue;
        hits.push(hit.point.clone());
      }
    }
    if (hits.length === 0) continue;
    const summit = Math.max(...hits.map((hit) => hit.y));
    let added = 0;
    for (const hit of hits.sort((a, b) => b.y - a.y)) {
      if (hit.y < summit - 3) break;
      // Room for the feet, whichever way the gull turns: the ground a little way
      // off on every side is about as high (a gull on a slope or a ledge's edge
      // stood with a foot in the air).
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
        const around = groundAt(rock, hit.x + dx, hit.z + dz, box.max.y);
        return around !== undefined && Math.abs(around.point.y - hit.y) < 0.55;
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

export default function Gulls({ rocks }: { rocks: THREE.Object3D[] }) {
  const { scene } = useGLTF(URL, false);
  const groups = useRef<Array<THREE.Group | null>>([]);
  const gulls = useRef<Array<Gull | null>>(Array.from({ length: POOL }, () => null));
  const perches = useRef<THREE.Vector3[]>([]);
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

  // Each gull is its own copy, posed through its rig (gullPose.ts), with its own
  // materials so it can fade into the distance on its own. The rig is kept on
  // the model: in development React runs this memo twice and keeps the first
  // result, so a ref filled here would hold the other run's.
  const models = useMemo(
    () =>
      Array.from({ length: POOL }, () => {
        const clone = scene.clone(true);
        clone.userData.rig = rigGull(clone);
        return clone;
      }),
    [scene]
  );

  // Their shaders compiled now, both kinds (solid, and blended to fade in the
  // haze), for the screen and the sea's reflection: compiled on a gull's first
  // appearance instead, they stalled the frame and the flock stopped dead.
  const gl = useThree((three) => three.gl);
  const world = useThree((three) => three.scene);
  const camera = useThree((three) => three.camera);
  // (Started once mounting has settled: in development React mounts twice, and
  // the first unmount disposes the materials; they're disposed only once their
  // compiling is done, or three would keep polling programs that are gone.)
  useEffect(() => {
    const materials = models.flatMap((model) => (model.userData.rig as GullRig).materials);
    const blended = (on: boolean) => {
      for (const material of materials) {
        material.transparent = on;
        material.needsUpdate = true;
      }
    };
    let ready: Promise<unknown> = Promise.resolve();
    const start = setTimeout(() => {
      const solid = precompile(gl, world, camera, models);
      blended(true);
      const faded = precompile(gl, world, camera, models);
      // Back to solid; the frame loop sets each gull's own as it fades.
      blended(false);
      ready = Promise.all([solid, faded]);
    }, 0);
    return () => {
      clearTimeout(start);
      void ready.then(() => {
        for (const material of materials) material.dispose();
      });
    };
  }, [models, gl, world, camera]);

  // The pool, for uncullGulls (a wallpaper shows every gull out).
  useEffect(() => {
    pooled.push(...models);
    return () => {
      for (const model of models) pooled.splice(pooled.indexOf(model), 1);
    };
  }, [models]);

  useEffect(() => {
    const rig = models[0]?.userData.rig as GullRig | undefined;
    if (rig) {
      measured.feet = rig.feet;
      measured.belly = rig.belly;
    }
  }, [models]);

  useEffect(() => {
    if (rocks.length > 0) {
      perches.current = findPerches(rocks);
      mapRocks(rocks);
    }
  }, [rocks]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const time = state.clock.elapsedTime;
    const s = scratch.current;
    const weather = getWeather();
    // Out between sunrise and sunset, in clear or partly cloudy weather; otherwise everyone leaves.
    const welcome = lifeWelcome(getFrameSnapshot());
    eye.set(state.camera.position.x, 0, state.camera.position.z);
    eyeHeight = state.camera.position.y;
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
        const episode = mode === "fly" ? flyBy() : mode === "feed" ? feed() : perch(visiblePerches, measured.feet);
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
      const rig = models[i]?.userData.rig as GullRig | undefined;
      if (!group || !rig) return;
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
      let targetFold = 0;
      let targetRaise = 0;
      let targetReach = 0;
      let targetStand = 0;
      let targetRest = 0;
      let targetStrong = 0;
      let shiver = 0;
      let turning = 0;
      let lift = 0; // crouching, rocking on the water (scene units)
      let rockPitch = 0;
      let rockRoll = 0;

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

        // Gliding, the wings open and close a little, slowly, each gull at its own pace.
        const breathe = 0.5 - 0.5 * Math.cos(time * gull.flexRate + gull.phase);
        if (leg.kind === "fly") {
          wings = rhythm(gull, dt);
          targetFlex = 0.15 + 0.45 * breathe;
        } else if (leg.kind === "land") {
          // A long glide in; braking beats as the legs come down; then the flare:
          // the body up, deep strokes held high, the legs reaching for the ground.
          const left = leg.duration - gull.t;
          if (left > 2.4) {
            wings = "glide";
            targetFlex = 0.25 + 0.35 * breathe;
          } else {
            wings = "beat";
            targetLegs = THREE.MathUtils.smoothstep(2.4 - left, 0, 0.8);
            const flare = THREE.MathUtils.smoothstep(1.1 - left, 0, 0.7);
            targetReach = 0.4 + 0.6 * flare;
            targetRaise = 0.9 * flare;
            targetStrong = 0.7 * flare;
            targetPitch = Math.max(targetPitch, 0.6 * flare);
          }
        } else {
          // Crouch and open the wings up high, still standing (or sitting on the
          // water); then leave on a deep downstroke, pushing off, the feet
          // pattering on the water, the legs tucked once clear; then the usual rhythm.
          const flying = gull.t - SPREAD;
          if (flying < 0) {
            wings = "rest";
            targetRaise = 1;
            targetLegs = gull.perched ? 1 : 0;
            targetStand = gull.perched ? 1 : 0;
            targetRest = 1;
            const crouch = THREE.MathUtils.smoothstep(gull.t, 0.15, SPREAD);
            lift = -0.09 * SCALE * crouch;
            targetPitch = -0.1 * crouch;
          } else {
            wings = flying < 1.8 ? "strong" : rhythm(gull, dt);
            targetStrong = flying < 1.8 ? 1 : 0;
            targetLegs = flying < 0.7 ? 1 : 0;
            targetStand = gull.perched && flying < 0.12 ? 1 : 0;
            targetFlex = flying > 1.8 ? 0.15 + 0.45 * breathe : 0;
            if (flying < 1.2) targetPitch = Math.max(targetPitch, 0.35);
            // Off the water: a footfall every eighth of a second (lookAt is free while flying).
            if (!gull.perched && flying < 0.75 && time >= gull.lookAt) {
              gull.lookAt = time + 0.13;
              waterFx.ripple(group.position.x, group.position.z, 2.2, 0.45);
            }
          }
        }
      } else {
        // Floating or perched: wings up a moment after touching down, then
        // folded; bobbing on the water or standing still on the rock.
        const rest = leg as Extract<Leg, { kind: "float" | "perch" }>;
        wings = "rest";
        targetFold = gull.t < WINGS_UP ? 0 : 1;
        targetRaise = gull.t < WINGS_UP ? 1 : 0;
        targetLegs = rest.kind === "perch" ? 1 : 0;
        targetStand = rest.kind === "perch" ? 1 : 0;
        targetRest = 1;
        group.position.copy(rest.at);
        if (rest.kind === "float") {
          group.position.y = rest.at.y + Math.sin(time * 1.4 + gull.phase) * 0.15;
          rockPitch = 0.05 * Math.sin(time * 1.4 + gull.phase + 1.2);
          rockRoll = 0.045 * Math.sin(time * 1.1 + gull.phase * 1.9);
        }
        // Preening (perched): the head carried round into the feathers for a few
        // seconds, the wing lifted a little from the side for it; the body leans
        // a touch toward that side.
        let preening = false;
        for (const p of rest.preens) {
          const into = gull.t - p.at;
          if (into < 0 || into > p.length) continue;
          preening = true;
          gull.preenSide = p.side;
          gull.preenSpot = p.spot;
          targetPreen = THREE.MathUtils.smoothstep(into, 0, 0.7) * (1 - THREE.MathUtils.smoothstep(into, p.length - 0.7, p.length));
          shiver = 0.07 * targetPreen * Math.sin(time * 13 + gull.phase) * (0.6 + 0.4 * Math.sin(time * 2.3));
        }
        if (gull.preenSpot !== 2) rockRoll += gull.preenSide * 0.07 * gull.preen;
        // Looking round: the head turns in quick glances; the body shifts only now and then.
        if (time >= gull.lookAt) {
          gull.lookAt = time + random(1.2, 3.8);
          gull.look = Math.random() < 0.3 ? 0 : random(-0.8, 0.8);
          if (Math.random() < 0.18 && !preening) gull.heading = wrap(gull.heading + random(-0.5, 0.5));
        }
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
        if (preening || targetDip > 0) gull.look = 0;
      }

      // Lean into turns (a positive bank lowers the right wing, and a right turn
      // raises the heading); ease the pitch, the wings, the legs and the head.
      gull.bank += (THREE.MathUtils.clamp(turning * 0.6, -MAX_BANK, MAX_BANK) - gull.bank) * Math.min(1, dt * 2.5);
      gull.pitch += (THREE.MathUtils.clamp(targetPitch, -MAX_PITCH, MAX_PITCH) - gull.pitch) * Math.min(1, dt * 3);
      gull.fold += (targetFold - gull.fold) * Math.min(1, dt * (targetFold > gull.fold ? 2.4 : 5));
      gull.raise += (targetRaise - gull.raise) * Math.min(1, dt * 4);
      gull.reach += (targetReach - gull.reach) * Math.min(1, dt * 3);
      gull.stand += (targetStand - gull.stand) * Math.min(1, dt * 6);
      gull.rest += (targetRest - gull.rest) * Math.min(1, dt * 2);
      gull.strong += (targetStrong - gull.strong) * Math.min(1, dt * 4);
      gull.legsDown += (targetLegs - gull.legsDown) * Math.min(1, dt * 4);
      gull.dip += (targetDip - gull.dip) * Math.min(1, dt * 8);
      gull.preen += (targetPreen - gull.preen) * Math.min(1, dt * 6);
      gull.flex += ((wings === "glide" ? targetFlex : 0) - gull.flex) * Math.min(1, dt * 2.5);
      gull.headLook += (gull.look - gull.headLook) * Math.min(1, dt * 7);

      // The wingbeat. A spell of beats ends when a stroke passes the pose the
      // wings will hold (level on the downstroke to glide, the top of the stroke
      // to land with them up): the wings stop there and the beat fades out in a
      // moment, never frozen mid-stroke. The next spell starts from that pose.
      const wantsBeat = wings === "beat" || wings === "strong";
      const before = gull.wingPhase;
      gull.wingPhase += dt * gull.rate * TAU;
      if (wantsBeat) {
        if (!gull.flapping && gull.flap < 0.08) gull.wingPhase = gull.raise > 0.5 ? Math.PI / 2 : Math.PI;
        gull.flapping = true;
      } else if (gull.flapping) {
        const hold = targetRaise > 0.5 ? Math.PI / 2 : Math.PI;
        const passed = Math.floor((gull.wingPhase - hold) / TAU) > Math.floor((before - hold) / TAU);
        if (passed || gull.flap < 0.08) gull.flapping = false;
      }
      gull.flap += ((gull.flapping ? 1 : 0) - gull.flap) * (1 - Math.exp(-dt * (gull.flapping ? 5 : 8)));
      if (gull.flapping) gull.rate += ((wings === "strong" ? STRONG_BEAT : BEAT) - gull.rate) * Math.min(1, dt * 3);
      else gull.rate += (0.25 - gull.rate) * Math.min(1, dt * 8);
      const beat = gull.flap * gull.flap * (3 - 2 * gull.flap);
      const still = 1 - beat;
      // Each downstroke lifts the body a little, each upstroke lets it sink.
      const stroke = beat * (1 + 0.6 * gull.strong);
      group.position.y += lift - 0.05 * SCALE * stroke * Math.sin(gull.wingPhase);

      // Gliding, the air is never quite still: gusts rock the body a little.
      const gliding = still * (1 - gull.fold);
      const gustiness = (0.55 + 0.45 * Math.sin(time * 0.83 + gull.phase)) * (0.7 + 0.6 * weather.wind);
      const sway = gliding * gustiness;
      group.rotation.set(
        -gull.pitch + 0.018 * sway * Math.sin(time * 1.9 + gull.phase) - 0.035 * stroke * Math.cos(gull.wingPhase) - rockPitch,
        Math.PI - gull.heading,
        gull.bank * (1 - gull.fold) + 0.03 * sway * Math.sin(time * 1.37 + gull.phase * 1.7) + rockRoll
      );

      // The poses go on top (gullPose.ts).
      const ripple = sway > 0.01 ? 0.04 * sway * (0.65 * Math.sin(time * 5.1 + gull.phase) + 0.35 * Math.sin(time * 8.7 + gull.phase * 1.3)) : 0;
      poseGull(rig, {
        beat,
        phase: gull.wingPhase,
        strong: gull.strong,
        raise: gull.raise,
        fold: gull.fold * still,
        flex: gull.flex * still,
        ripple,
        legs: gull.legsDown,
        reach: gull.reach,
        stand: gull.stand,
        dip: gull.dip,
        preen: gull.preen,
        preenSide: gull.preenSide,
        preenSpot: gull.preenSpot,
        // Working through the feathers: small quick turns and twists of the head,
        // and a slower reach along the wing and back.
        nibble:
          gull.preen > 0.01
            ? gull.preen * (0.08 * Math.sin(time * 5.3 + gull.phase) + 0.05 * Math.sin(time * 8.1 + gull.phase * 1.7) + 0.22 * Math.sin(time * 0.9 + gull.phase))
            : 0,
        shiver,
        rest: gull.rest,
        look: gull.headLook,
      });

      // Far out, the gull fades into the haze.
      const distance = Math.hypot(group.position.x - eye.x, group.position.z - eye.z);
      const opacity = 1 - THREE.MathUtils.smoothstep(distance, FADE_FROM, FAR * 0.97);
      // Drawn solid until it starts to fade: blended, the feathers' soft edges let the body show through.
      const fading = opacity < 0.995;
      for (const material of rig.materials) {
        material.opacity = opacity;
        if (material.transparent !== fading) {
          material.transparent = fading;
          material.needsUpdate = true;
        }
      }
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
