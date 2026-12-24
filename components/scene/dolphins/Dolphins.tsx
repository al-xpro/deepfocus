"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { whenFirstViewReady } from "../loadStage";
import * as THREE from "three/webgpu";
import { clamp, cos, float, Fn, normalLocal, positionLocal, select, sin, step, vec3 } from "three/tsl";
import { createPod, GRAVITY, LEAP_HEIGHT, stepPod, type Dolphin, type DolphinEvents, type World } from "./brain";
import { waterFx } from "../fx/waterPools";
import { useWarmed } from "../precompile";
import { markDistance, perObject, toNodeMaterial, type Node } from "../nodes";
import { useWorld } from "../world";
import { daylightOf, frozen, getFrameSnapshot, lifeWelcome, view } from "../sceneFrame";
import { ICE_OBSTACLES } from "../ice";
import { motionPrefs } from "../motionPrefs";
import { createSeededRandom, randomSeed } from "../random";
import { OBSTACLES } from "../landscape";
import { gullsOnWater } from "../life/lifeZones";
import type { Obstacle } from "./brain";

const URL = "/models/dolphin.glb";
/** While the sea is frozen, the pod keeps to open water. */
const OBSTACLES_IN_ICE = [...OBSTACLES, ...ICE_OBSTACLES];
const COUNT = 3;
const SCALE = 10;
/** Tail beats a second at cruising speed; faster with speed and in a burst, slow in the air. */
const BEATS = 1.1;
/**
 * How much more than its path the body bends: a dolphin arches into a leap and
 * through a roll at the surface, more than the arc it travels would bend it.
 */
const FOLLOW = 1.8;
/** The most the body bends (the curvature in the model's units). */
const MAX_BEND = 0.35;
/**
 * The body, in the vertex shader: the model has no rig (Sky4gj's dolphin, baked
 * nose to +z, 2.5 units long, by optimize-models.mjs). It bends two ways:
 *
 * - along its path: a body that follows where it goes curves with the curve it
 *   travels, nose and flukes off the line through its middle (arched over the
 *   top of a leap or a roll, the other way as it sweeps up out of a dive,
 *   sideways in a turn);
 * - the swim: up and down along its length, from nothing at the chest to most
 *   at the flukes, a wave travelling back toward the tail.
 *
 * The normals turn with the slope of both, so the light follows the bend.
 */
const swimOf = (object: THREE.Object3D) => object.userData.swim as Swim;

function bodyMaterial(source: THREE.MeshStandardMaterial) {
  const material = toNodeMaterial(source);
  if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
  material.envMapIntensity = 1.1;
  material.roughness = 0.55;
  material.metalness = 0.05;
  const phase = perObject(0, (object) => swimOf(object).phase.value);
  const amp = perObject(1, (object) => swimOf(object).amp.value);
  const bend = perObject(new THREE.Vector2(), (object) => swimOf(object).bend.value);
  // The file's quantized positions carry a scale and an offset on their node: bent in the model's own space.
  const scale = perObject(1, (object) => object.scale.x);
  const offset = perObject(new THREE.Vector3(), (object) => object.position);
  material.positionNode = Fn(() => {
    const p = (positionLocal as Node).mul(scale).add(offset).toVar();
    // The bend is mostly in the tail stock: the head and chest are stiffer.
    const stiff = select(p.z.greaterThan(0), float(0.45), float(1)).toVar();
    // The swim's lift at this point along the body, and its slope there (per unit of z).
    const raw = float(0.35).sub(p.z).div(1.6).toVar();
    const along = clamp(raw, 0, 1).toVar();
    const wave = phase.sub(along.mul(2.6)).toVar();
    const lift = amp.mul(0.2).mul(along).mul(along).mul(sin(wave));
    const slope = amp.mul(0.2).mul(along.mul(sin(wave)).mul(2).sub(along.mul(along).mul(cos(wave)).mul(2.6)));
    const inside = step(0, raw).mul(step(raw, 1));
    const n = (normalLocal as Node).toVar();
    const rise = bend.y.mul(p.z).mul(stiff).sub(slope.div(1.6).mul(inside));
    const side = bend.x.mul(p.z).mul(stiff);
    normalLocal.assign(vec3(n.x, n.y, n.z.sub(rise.mul(n.y)).sub(side.mul(n.x))));
    const k = p.z.mul(p.z).mul(0.5).mul(stiff).toVar();
    p.y.addAssign(bend.y.mul(k).add(lift));
    p.x.addAssign(bend.x.mul(k));
    return p.sub(offset).div(scale);
  })();
  markDistance(material);
  return material;
}

interface Swim {
  phase: { value: number };
  amp: { value: number };
  bend: { value: THREE.Vector2 };
}

/** Each dolphin's pitch and heading last frame, for how its path bends; and when it last shed drops. */
interface Trail {
  pitch: number;
  heading: number;
  dripAt: number;
}
/**
 * The model faces its local +z (checked by rendering it beside labelled axes).
 * A heading h points along (sin h, −cos h); a +z-facing model turned by ψ
 * points along (sin ψ, cos ψ), so ψ = π − h. Pitch is about local x: nose up
 * is negative; bank is about local z, the body's own axis.
 */
function yawFor(heading: number) {
  return Math.PI - heading;
}

/**
 * Which dolphins are shown: only between sunrise and sunset, in calm weather
 * (a leap under way finishes, and one at the surface sinks out of sight first).
 */
const shown: boolean[] = [];
/** This frame's obstacles: the rocks (and the ice), and wherever gulls are on the water. Refilled, never reallocated. */
const obstacles: Obstacle[] = [];

/** Where the flukes are: behind the middle (scene units). */
const FLUKES = 11;

const events: DolphinEvents = {
  exit: (d) => shown[d.id] && waterFx.splash(d.x, d.z, d.kind === "breach" ? 1.5 : d.kind === "porpoise" ? 0.7 : 1, d.heading),
  entry: (d) => shown[d.id] && waterFx.splash(d.x, d.z, d.kind === "breach" ? 2.3 : d.kind === "porpoise" ? 0.8 : 1.2, d.heading),
  wake: (d) => shown[d.id] && waterFx.wake(d.x - Math.sin(d.heading) * 8, d.z + Math.cos(d.heading) * 8),
  // A breath is the roll alone: the back and fin breaking the surface, nothing more drawn.
};

export default function Dolphins() {
  const { scene } = useGLTF(URL, false);
  const groups = useRef<Array<THREE.Group | null>>([]);
  const pod = useRef<Dolphin[] | null>(null);
  const world = useRef<World>({
    time: 0,
    daylight: 1,
    reducedMotion: false,
    obstacles: OBSTACLES,
    // Near enough that a leap reads: a 20-unit dolphin 2,000 units out is a speck.
    minRadius: 150,
    maxRadius: 800,
    view: { bearing: 0, x: 0, z: 0 },
  });
  const random = useRef<() => number>(createSeededRandom(1));
  const trails = useRef<Trail[]>([]);

  // One material for the whole pod: each dolphin's own bend comes with it (perObject).
  const models = useMemo(() => {
    const bodies = new Map<THREE.Material, THREE.Material>();
    scene.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) bodies.set(mesh.material as THREE.Material, bodyMaterial(mesh.material as THREE.MeshStandardMaterial));
    });
    return Array.from({ length: COUNT }, (_, i) => {
        const clone = scene.clone(true);
        // Kept on the model itself: in development React runs this memo twice and
        // keeps the first result, so a ref filled here would hold the other run's.
        const swim: Swim = { phase: { value: i * 2.1 }, amp: { value: 1 }, bend: { value: new THREE.Vector2() } };
        clone.userData.swim = swim;
        clone.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.userData.swim = swim;
          mesh.material = bodies.get(mesh.material as THREE.Material) ?? mesh.material;
        });
        return clone;
      });
  }, [scene]);

  // Shaders compiled ahead: the first leap would otherwise stall a frame.
  useWarmed(models);
  // The pod lives on the real surface: its water is as high as the waves where it is.
  const { waves } = useWorld();
  const buoys = useMemo(() => Array.from({ length: COUNT }, () => waves.buoy()), [waves]);

  useEffect(() => {
    random.current = createSeededRandom(randomSeed());
    pod.current = createPod(COUNT, world.current, random.current);
    trails.current = pod.current.map((d) => ({ pitch: d.pitch, heading: d.heading, dripAt: 0 }));
    for (const group of groups.current) if (group) group.rotation.order = "YXZ";
  }, [models]);

  useFrame((state, delta) => {
    const dolphins = pod.current;
    if (!dolphins) return;
    const dt = Math.min(delta, 0.05);
    const snapshot = getFrameSnapshot();
    const w = world.current;
    w.time += dt;
    w.daylight = daylightOf(snapshot);
    w.reducedMotion = motionPrefs.reduced;
    const welcome = lifeWelcome(snapshot);
    w.calm = welcome;
    obstacles.length = 0;
    for (const o of frozen.ice > 0.2 ? OBSTACLES_IN_ICE : OBSTACLES) obstacles.push(o);
    for (const o of gullsOnWater) obstacles.push(o);
    w.obstacles = obstacles;
    if (w.view) {
      w.view.bearing = view.bearing;
      w.view.x = state.camera.position.x;
      w.view.z = state.camera.position.z;
    }
    stepPod(dolphins, w, dt, random.current, events);

    dolphins.forEach((d, i) => {
      const group = groups.current[i];
      if (!group) return;
      if (d.phase !== "airborne" && (welcome || d.y < -2.5)) shown[d.id] = welcome;
      group.visible = shown[d.id] ?? false;
      group.position.set(d.x, d.y + (shown[d.id] ? buoys[i].at(d.x, d.z) : 0), d.z);
      // Near the surface it goes with the wave: up its face, down its back.
      const { slope } = buoys[i];
      const near = shown[d.id] && d.phase !== "airborne" ? 1 - THREE.MathUtils.smoothstep(Math.abs(d.y), 1, 6) : 0;
      const lean = 0.7 * near * Math.atan(slope.x * Math.sin(d.heading) - slope.z * Math.cos(d.heading));
      group.rotation.set(-d.pitch - lean, yawFor(d.heading), d.bank);

      const swim = models[i]?.userData.swim as Swim | undefined;
      const trail = trails.current[i];
      if (!swim || !trail) return;
      const airborne = d.phase === "airborne";
      const rolling = d.rollTime >= 0;

      // The tail: power strokes in the burst, slower and smaller through a roll,
      // in the air a slow flex of the flukes; otherwise it beats with speed.
      const rate = d.phase === "burst" ? 2.2 : airborne ? 0.4 : d.phase === "dive" ? 1.4 : rolling ? 0.75 : THREE.MathUtils.clamp(d.speed / 34, 0.6, 1.9);
      const amp = d.phase === "burst" ? 1.3 : airborne ? 0.55 : rolling ? 0.7 : 1;
      swim.phase.value += dt * BEATS * rate * Math.PI * 2;
      swim.amp.value += (amp - swim.amp.value) * Math.min(1, dt * 4);

      // The body follows its path: curved as the path curves (its turn per unit
      // of distance), more than that, and arched a little more at the top of a leap.
      const travel = Math.max(Math.hypot(d.speed, d.vy), 1) * dt;
      const pitchBend = (d.pitch - trail.pitch) / travel;
      const turnBend = Math.atan2(Math.sin(d.heading - trail.heading), Math.cos(d.heading - trail.heading)) / travel;
      trail.pitch = d.pitch;
      trail.heading = d.heading;
      const flight = (2 * Math.sqrt(2 * GRAVITY * LEAP_HEIGHT[d.kind])) / GRAVITY;
      const arch = airborne ? -0.06 * Math.sin(Math.PI * Math.min(1, d.phaseTime / flight)) : 0;
      const bendY = THREE.MathUtils.clamp(pitchBend * SCALE * FOLLOW + arch, -MAX_BEND, MAX_BEND);
      // Its right side is the model's −x (it faces +z), and a right turn raises the heading.
      const bendX = THREE.MathUtils.clamp(-turnBend * SCALE * FOLLOW, -MAX_BEND, MAX_BEND);
      swim.bend.value.x += (bendX - swim.bend.value.x) * Math.min(1, dt * 6);
      swim.bend.value.y += (bendY - swim.bend.value.y) * Math.min(1, dt * 8);

      if (!shown[d.id]) return;
      const time = w.time;
      // In the air, water streams off the flukes and the body.
      if (airborne && time >= trail.dripAt) {
        trail.dripAt = time + 0.05;
        const fx = Math.sin(d.heading);
        const fz = -Math.cos(d.heading);
        const behind = FLUKES * Math.cos(d.pitch);
        waterFx.drip(d.x - fx * behind, d.y - FLUKES * Math.sin(d.pitch), d.z - fz * behind, fx * d.speed, d.vy, fz * d.speed);
      }
    });
  });

  return (
    <>
      {models.map((model, i) => (
        <group
          key={i}
          ref={(group) => {
            groups.current[i] = group;
          }}
          scale={SCALE}
          // Hidden until the pod has placed it: otherwise its first frames show it
          // at the scene's origin, right in front of the viewer, out of the water.
          visible={false}
        >
          <primitive object={model} />
        </group>
      ))}
    </>
  );
}

// After the first view is in (loadStage.ts).
whenFirstViewReady(() => useGLTF.preload(URL, false));
