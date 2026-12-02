// The dolphins' behavior: pure state and math, no three.js and no React, so it
// can be tested on its own (brain.test.ts) and drawn by anything (Dolphins.tsx).
//
// Conventions: positions in scene units on the water plane (x, z), y up with the
// surface at 0. A heading h points along (sin h, −cos h). Pitch is nose up.
//
// A dolphin cruises under the surface, steering to waypoints, around obstacles
// and its pod-mates, and now and then rolls up through the surface to breathe:
// the head and blowhole first, then the back and fin arching over, then down
// again. When it leaps it bursts to speed, dipping a little deeper for its run
// and sweeping up on one smooth curve that leaves the water at the speed and
// angle of the leap; it flies a ballistic arc (y = v₀t − ½gt², v₀ = √(2gh) for
// an apex height h), meets the water again and dives back to cruising depth.
// Porpoising strings short leaps together; a breach is a rare high one that
// twists in the air and comes down on its side. Activity follows the sun: they swim all night but
// rarely leap, and never leap under reduced motion. When the world isn't calm
// (bad weather, night), they stay down: no leaps and no breaths at the surface.

export type Phase = "cruise" | "burst" | "airborne" | "dive";
export type LeapKind = "leap" | "porpoise" | "breach";

export interface Dolphin {
  id: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  turnRate: number;
  speed: number;
  vy: number;
  pitch: number;
  bank: number;
  phase: Phase;
  phaseTime: number;
  cruiseDepth: number;
  targetX: number;
  targetZ: number;
  retargetAt: number;
  nextActionAt: number;
  breathAt: number;
  wakeAt: number;
  leapsLeft: number;
  kind: LeapKind;
  burstFrom: number;
  /** The leader this dolphin is leaping with, in sync, or -1. */
  syncWith: number;
  /** How many leaps this run started with (porpoising strings several). */
  runLength: number;
  /** The vertical speed when the burst began: its curve starts from it. */
  burstVy: number;
  /** This leap's roll in the air (radians): a little for a leap, onto its side for a breach. */
  twist: number;
  /** Seconds into a roll at the surface to breathe, or −1. */
  rollTime: number;
  rollFrom: number;
  breathed: boolean;
  /** How far the nose still is from its path, settling (followPath). */
  pitchOffset: number;
}

export interface Obstacle {
  x: number;
  z: number;
  radius: number;
}

export interface World {
  /** Seconds since the pod was created. */
  time: number;
  /** 0 at night to 1 by day. */
  daylight: number;
  reducedMotion: boolean;
  /** False in bad weather or at night: the pod keeps out of sight, deep (default true). */
  calm?: boolean;
  obstacles: Obstacle[];
  minRadius: number;
  maxRadius: number;
  /**
   * Where the viewer stands and looks (a bearing, as the headings), when known:
   * the pod then swims in the water in view, so its leaps are seen.
   */
  view?: { bearing: number; x: number; z: number };
}

export interface DolphinEvents {
  exit?(d: Dolphin): void;
  entry?(d: Dolphin): void;
  breath?(d: Dolphin): void;
  wake?(d: Dolphin): void;
}

export const GRAVITY = 60;
export const LEAP_HEIGHT: Record<LeapKind, number> = { leap: 13, porpoise: 6.5, breach: 22 };
/**
 * A breath: a roll up through the surface and down again over ROLL_TIME seconds,
 * the body's middle rising to ROLL_PEAK (the back and the fin out of the water,
 * the blowhole clear just before the top, when the breath is taken).
 */
export const ROLL_TIME = 2.4;
export const ROLL_PEAK = -1.5;
const BREATH_AT = 0.42;

const CRUISE_SPEED: [number, number] = [26, 40];
const BURST_SPEED = 66;
const BURST_TIME = 1.3;
const PORPOISE_BURST_TIME = 0.45;
const CRUISE_DEPTH: [number, number] = [-8, -5.5];
const MAX_TURN = 1.1; // rad/s while cruising
const OBSTACLE_CLEARANCE = 90;
const SOCIAL_DISTANCE = 16; // dolphins swim close: about a body length

const TAU = Math.PI * 2;
/** How wide a fan of water in front of the viewer the pod keeps to: ±40°, about the view's width. */
const VIEW_SPREAD = 1.4;

function between(random: () => number, [min, max]: [number, number]) {
  return min + (max - min) * random();
}

function wrapAngle(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function headingTo(dx: number, dz: number) {
  return Math.atan2(dx, -dz);
}

/** Seconds until the next leap: often by day, rarely at night. */
function restBeforeLeap(world: World, random: () => number) {
  const base = 7 + (1 - world.daylight) * 38;
  return base * (0.7 + 0.6 * random());
}

export function chooseTarget(d: Dolphin, world: World, random: () => number) {
  const view = world.view;
  for (let attempt = 0; attempt < 40; attempt++) {
    // Anywhere around, or in the fan of water the viewer is looking at.
    const angle = view ? view.bearing + (random() - 0.5) * VIEW_SPREAD : random() * TAU;
    // Even over the radius, not the area: nearer water is visited as often as farther.
    const radius = world.minRadius + (world.maxRadius - world.minRadius) * random();
    const x = (view ? view.x : 0) + Math.sin(angle) * radius;
    const z = (view ? view.z : 0) - Math.cos(angle) * radius;
    if (view && Math.hypot(x, z) > world.maxRadius) continue;
    const blocked = world.obstacles.some(
      (o) => Math.hypot(x - o.x, z - o.z) < o.radius + OBSTACLE_CLEARANCE
    );
    if (!blocked) {
      d.targetX = x;
      d.targetZ = z;
      d.retargetAt = world.time + 14 + random() * 12;
      return;
    }
  }
  d.targetX = 0;
  d.targetZ = -world.minRadius * 2;
}

export function createPod(count: number, world: World, random: () => number): Dolphin[] {
  const pod: Dolphin[] = [];
  const angle = random() * TAU;
  const radius = (world.minRadius + world.maxRadius) * 0.35;
  for (let id = 0; id < count; id++) {
    const d: Dolphin = {
      id,
      x: Math.sin(angle) * radius + (id - 1) * 40,
      y: between(random, CRUISE_DEPTH),
      z: -Math.cos(angle) * radius + id * 25,
      heading: random() * TAU,
      turnRate: 0,
      speed: between(random, CRUISE_SPEED),
      vy: 0,
      pitch: 0,
      bank: 0,
      phase: "cruise",
      phaseTime: 0,
      cruiseDepth: between(random, CRUISE_DEPTH),
      targetX: 0,
      targetZ: 0,
      retargetAt: 0,
      // The leader leaps first; followers mostly leap with it.
      nextActionAt: world.time + (id === 0 ? 3 + random() * 5 : 25 + random() * 20),
      breathAt: world.time + 4 + random() * 10,
      wakeAt: 0,
      leapsLeft: 0,
      kind: "leap",
      burstFrom: 0,
      syncWith: -1,
      runLength: 1,
      burstVy: 0,
      twist: 0,
      rollTime: -1,
      rollFrom: 0,
      breathed: false,
      pitchOffset: 0,
    };
    chooseTarget(d, world, random);
    pod.push(d);
  }
  return pod;
}

/** The heading a dolphin wants: its waypoint, bent away from obstacles, pod-mates and the edge. */
function desiredHeading(d: Dolphin, pod: Dolphin[], world: World) {
  let dx = d.targetX - d.x;
  let dz = d.targetZ - d.z;
  const toTarget = Math.hypot(dx, dz) || 1;
  dx /= toTarget;
  dz /= toTarget;

  // Formation by steering: followers hold a slot on the leader's flank, a
  // little behind, so the pod travels (and leaps) together.
  const leader = pod[0];
  if (d !== leader) {
    const [slotX, slotZ] = formationSlot(d, leader);
    const toSlot = Math.hypot(slotX - d.x, slotZ - d.z) || 1;
    const pull = Math.min(1, toSlot / 40);
    dx = dx * (1 - pull) * 0.2 + ((slotX - d.x) / toSlot) * pull + Math.sin(leader.heading) * (1 - pull);
    dz = dz * (1 - pull) * 0.2 + ((slotZ - d.z) / toSlot) * pull - Math.cos(leader.heading) * (1 - pull);
  }

  // Obstacles: felt from where the dolphin is and from where it will be in two
  // seconds, so it turns early instead of brushing the rock.
  const aheadX = d.x + Math.sin(d.heading) * d.speed * 2;
  const aheadZ = d.z - Math.cos(d.heading) * d.speed * 2;
  for (const o of world.obstacles) {
    for (const [px, pz] of [[d.x, d.z], [aheadX, aheadZ]]) {
      const ox = px - o.x;
      const oz = pz - o.z;
      const dist = Math.hypot(ox, oz) || 1;
      const reach = o.radius + OBSTACLE_CLEARANCE * 1.5;
      if (dist < reach) {
        const push = ((reach - dist) / reach) * 4;
        dx += (ox / dist) * push;
        dz += (oz / dist) * push;
      }
    }
  }

  for (const other of pod) {
    if (other === d) continue;
    const ox = d.x - other.x;
    const oz = d.z - other.z;
    const dist = Math.hypot(ox, oz) || 1;
    if (dist < SOCIAL_DISTANCE) {
      const push = ((SOCIAL_DISTANCE - dist) / SOCIAL_DISTANCE) * 1.5;
      dx += (ox / dist) * push;
      dz += (oz / dist) * push;
    }
  }

  const r = Math.hypot(d.x, d.z);
  if (r > world.maxRadius * 0.92) {
    dx -= (d.x / r) * 2;
    dz -= (d.z / r) * 2;
  } else if (r < world.minRadius) {
    dx += (d.x / (r || 1)) * 2;
    dz += (d.z / (r || 1)) * 2;
  }

  return headingTo(dx, dz);
}

/** A follower's place in the pod: alternating sides of the leader, slightly behind. */
export function formationSlot(d: Dolphin, leader: Dolphin): [number, number] {
  const side = d.id % 2 === 0 ? -1 : 1;
  const rank = Math.ceil(d.id / 2);
  const lateral = side * 24 * rank;
  const behind = 14 * rank;
  return [
    leader.x + Math.cos(leader.heading) * lateral - Math.sin(leader.heading) * behind,
    leader.z + Math.sin(leader.heading) * lateral + Math.cos(leader.heading) * behind,
  ];
}

function steer(d: Dolphin, pod: Dolphin[], world: World, dt: number, maxTurn: number) {
  const wanted = desiredHeading(d, pod, world);
  const delta = wrapAngle(wanted - d.heading);
  const turn = Math.max(-maxTurn, Math.min(maxTurn, delta * 1.6));
  d.turnRate += (turn - d.turnRate) * Math.min(1, dt * 3);
  d.heading = wrapAngle(d.heading + d.turnRate * dt);
  // Lean into the turn: a right turn (heading rising) lowers the right flank (positive bank).
  d.bank += (d.turnRate * 0.55 - d.bank) * Math.min(1, dt * 3);
}

function moveAlongHeading(d: Dolphin, dt: number, obstacles: Obstacle[]) {
  d.x += Math.sin(d.heading) * d.speed * dt;
  d.z += -Math.cos(d.heading) * d.speed * dt;
  // Nothing swims through rock: if steering wasn't enough, slide along it.
  for (const o of obstacles) {
    const ox = d.x - o.x;
    const oz = d.z - o.z;
    const dist = Math.hypot(ox, oz) || 1;
    if (dist < o.radius + 1) {
      d.x = o.x + (ox / dist) * (o.radius + 1);
      d.z = o.z + (oz / dist) * (o.radius + 1);
    }
  }
}

function startingLeaps(d: Dolphin) {
  return d.kind === "porpoise" ? d.runLength : 1;
}

function startLeap(d: Dolphin, kind: LeapKind, random: () => number) {
  d.kind = kind;
  d.runLength = kind === "porpoise" ? 3 + Math.floor(random() * 3) : 1;
  d.leapsLeft = d.runLength;
  d.syncWith = -1;
  d.phase = "burst";
  d.phaseTime = 0;
  d.burstFrom = d.y;
  d.burstVy = d.vy;
  d.rollTime = -1;
  d.twist = pickTwist(kind, random);
  d.nextActionAt = Infinity;
}

/** How far a leap rolls in the air: a breach throws itself onto its side. */
function pickTwist(kind: LeapKind, random: () => number) {
  const side = random() < 0.5 ? -1 : 1;
  if (kind === "breach") return side * (1.2 + 0.5 * random());
  if (kind === "leap") return side * 0.3 * random();
  return 0;
}

/** A leap needs open water from here to where it lands (about 260 units ahead). */
function canLeap(d: Dolphin, world: World) {
  if (world.reducedMotion) return false;
  for (let ahead = 0; ahead <= 260; ahead += 65) {
    const x = d.x + Math.sin(d.heading) * ahead;
    const z = d.z - Math.cos(d.heading) * ahead;
    if (world.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.radius + OBSTACLE_CLEARANCE)) return false;
  }
  return true;
}

function pickKind(random: () => number): LeapKind {
  const roll = random();
  if (roll < 0.1) return "breach";
  if (roll < 0.5) return "porpoise";
  return "leap";
}

function cruise(d: Dolphin, pod: Dolphin[], world: World, dt: number, random: () => number, events: DolphinEvents) {
  if (world.time >= d.retargetAt || Math.hypot(d.targetX - d.x, d.targetZ - d.z) < 110) {
    chooseTarget(d, world, random);
  }
  steer(d, pod, world, dt, MAX_TURN);

  // Speed: cruising pace for the leader; followers catch up with their slot
  // (faster when behind it, slower when ahead).
  const leader = pod[0];
  let wantSpeed = (CRUISE_SPEED[0] + CRUISE_SPEED[1]) / 2;
  if (d !== leader) {
    const [slotX, slotZ] = formationSlot(d, leader);
    const along = (slotX - d.x) * Math.sin(d.heading) - (slotZ - d.z) * Math.cos(d.heading);
    wantSpeed = leader.speed + Math.max(-14, Math.min(34, along * 0.9));
  }
  d.speed += (wantSpeed - d.speed) * Math.min(1, dt * 1.6);
  moveAlongHeading(d, dt, world.obstacles);

  // Depth: a slow swell around cruising depth; now and then a roll up through
  // the surface to breathe (unless out of sight).
  const away = world.calm === false;
  const swell = d.cruiseDepth + Math.sin(world.time * 0.7 + d.id) * 0.8;
  const previousY = d.y;
  if (d.rollTime < 0 && !away && world.time >= d.breathAt) {
    d.rollTime = 0;
    d.rollFrom = d.y;
    d.breathed = false;
  }
  if (d.rollTime >= 0) {
    d.rollTime += dt;
    const u = d.rollTime / ROLL_TIME;
    if (u >= 1 || away) {
      d.rollTime = -1;
      d.breathAt = world.time + 12 + random() * 14;
    } else {
      // From where it was back toward its swell, with an arch up through the surface on top.
      const base = d.rollFrom + (swell - d.rollFrom) * u;
      const arch = Math.sin(Math.PI * u) ** 2;
      d.y = base + (ROLL_PEAK - base) * arch;
      if (!d.breathed && u >= BREATH_AT) {
        d.breathed = true;
        events.breath?.(d);
      }
    }
  }
  if (d.rollTime < 0) d.y += (swell - d.y) * Math.min(1, dt * 0.8);
  d.vy = (d.y - previousY) / Math.max(dt, 1e-3);
  d.pitch += (Math.atan2(d.y - previousY, Math.max(d.speed * dt, 1e-3)) - d.pitch) * Math.min(1, dt * (d.rollTime >= 0 ? 10 : 4));

  if (world.time >= d.nextActionAt) {
    if (away || !canLeap(d, world)) {
      d.nextActionAt = world.time + 3;
      return;
    }
    const kind = pickKind(random);
    startLeap(d, kind, random);
    // The leader takes the pod with it nearly every time: followers close to
    // their slot leap at the same moment, the same leap, side by side.
    if (d === leader && random() < 0.9) {
      for (const other of pod) {
        if (other === d || other.phase !== "cruise") continue;
        const [slotX, slotZ] = formationSlot(other, d);
        if (Math.hypot(other.x - slotX, other.z - slotZ) > 70) continue;
        startLeap(other, kind, random);
        other.runLength = d.runLength;
        other.leapsLeft = d.leapsLeft;
        other.syncWith = d.id;
        other.burstFrom = other.y;
        other.burstVy = other.vy;
      }
    }
  }
}

function burst(d: Dolphin, pod: Dolphin[], world: World, dt: number, events: DolphinEvents) {
  const leader = d.syncWith >= 0 ? pod[d.syncWith] : null;
  const duration = d.kind === "porpoise" && d.leapsLeft < startingLeaps(d) ? PORPOISE_BURST_TIME : BURST_TIME;
  if (leader) {
    // In sync: parallel to the leader, at its speed.
    d.heading += Math.atan2(Math.sin(leader.heading - d.heading), Math.cos(leader.heading - d.heading)) * Math.min(1, dt * 4);
    d.speed += (leader.speed - d.speed) * Math.min(1, dt * 4);
  } else {
    steer(d, pod, world, dt, MAX_TURN * 0.35);
    d.speed += (BURST_SPEED - d.speed) * Math.min(1, dt * 2.4);
  }
  moveAlongHeading(d, dt, world.obstacles);
  // One smooth curve (cubic Hermite) from where and how fast it was moving to
  // the surface, arriving at the leap's own launch speed: a little deeper for
  // the run first, then a steepening sweep up and out. No pause under the surface.
  const launch = Math.sqrt(2 * GRAVITY * LEAP_HEIGHT[d.kind]);
  const t = Math.min(1, d.phaseTime / duration);
  const t2 = t * t;
  const t3 = t2 * t;
  d.y = (2 * t3 - 3 * t2 + 1) * d.burstFrom + (t3 - 2 * t2 + t) * duration * d.burstVy + (t3 - t2) * duration * launch;
  d.vy = ((6 * t2 - 6 * t) * d.burstFrom) / duration + (3 * t2 - 4 * t + 1) * d.burstVy + (3 * t2 - 2 * t) * launch;
  followPath(d, dt);
  if (t >= 1) {
    d.phase = "airborne";
    d.phaseTime = 0;
    d.y = 0;
    d.vy = launch;
    events.exit?.(d);
  }
  if (d.y > -2.5 && world.time >= d.wakeAt) {
    events.wake?.(d);
    d.wakeAt = world.time + 0.12;
  }
}

/**
 * Under water the nose points along the path (its velocity). A phase that
 * begins at another angle (a breach comes down flat; the cruise eases its
 * pitch) starts from it and settles onto the path within a moment: never a snap.
 */
function followPath(d: Dolphin, dt: number) {
  const along = Math.atan2(d.vy, d.speed);
  if (d.phaseTime <= dt * 1.5) d.pitchOffset = d.pitch - along;
  else d.pitchOffset *= Math.exp(-dt * 6);
  d.pitch = along + d.pitchOffset;
}

function airborne(d: Dolphin, world: World, dt: number, events: DolphinEvents) {
  // Ballistic: constant forward speed, gravity on the vertical.
  d.y += d.vy * dt - 0.5 * GRAVITY * dt * dt;
  d.vy -= GRAVITY * dt;
  moveAlongHeading(d, dt, world.obstacles);
  // The nose follows the arc; a breach turns over onto its side as it falls
  // and comes down flatter, to land on it with a slap.
  const launch = Math.sqrt(2 * GRAVITY * LEAP_HEIGHT[d.kind]);
  const falling = Math.min(1, Math.max(0, (launch * 0.35 - d.vy) / (launch * 1.1)));
  const roll = falling * falling * (3 - 2 * falling);
  d.pitch = Math.atan2(d.vy, d.speed) * (d.kind === "breach" ? 1 - 0.5 * roll : 1);
  d.bank += (d.twist * roll - d.bank) * Math.min(1, dt * 6);
  if (d.y <= 0 && d.vy < 0) {
    d.y = 0;
    d.leapsLeft -= 1;
    d.phase = "dive";
    d.phaseTime = 0;
    events.entry?.(d);
  }
}

function dive(d: Dolphin, pod: Dolphin[], world: World, dt: number, random: () => number) {
  // Water drag slows the plunge; buoyancy brings it back to cruising depth.
  d.vy *= Math.exp(-3.2 * dt);
  d.vy += (d.cruiseDepth - d.y) * 2.2 * dt;
  d.y = Math.min(0, d.y + d.vy * dt);
  steer(d, pod, world, dt, MAX_TURN * 0.5);
  moveAlongHeading(d, dt, world.obstacles);
  // The nose follows the plunge as it levels out.
  followPath(d, dt);

  if (d.leapsLeft > 0 && d.phaseTime > 0.35) {
    d.phase = "burst";
    d.phaseTime = 0;
    d.burstFrom = d.y;
    d.burstVy = d.vy;
    return;
  }
  if (d.phaseTime > 2.2) {
    d.phase = "cruise";
    d.phaseTime = 0;
    d.vy = 0;
    // Followers leap with the leader; on their own only now and then.
    const follower = d !== pod[0];
    d.nextActionAt = world.time + restBeforeLeap(world, random) * (follower ? 3.5 : 1);
    d.syncWith = -1;
  }
}

export function stepDolphin(
  d: Dolphin,
  pod: Dolphin[],
  world: World,
  dt: number,
  random: () => number,
  events: DolphinEvents = {}
) {
  d.phaseTime += dt;
  switch (d.phase) {
    case "cruise":
      cruise(d, pod, world, dt, random, events);
      break;
    case "burst":
      burst(d, pod, world, dt, events);
      break;
    case "airborne":
      airborne(d, world, dt, events);
      break;
    case "dive":
      dive(d, pod, world, dt, random);
      break;
  }
}

/** Advances the whole pod by `dt` seconds; `world.time` should already include it. */
export function stepPod(pod: Dolphin[], world: World, dt: number, random: () => number, events: DolphinEvents = {}) {
  for (const d of pod) stepDolphin(d, pod, world, dt, random, events);
}
