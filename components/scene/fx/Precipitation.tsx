"use client";

import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { atan, attribute, cameraViewMatrix, clamp, cos, dot, float, Fn, fract, instancedBufferAttribute, length, max, mix, normalize, select, sin, smoothstep, step, uniform, uv, varyingProperty, vec2, vec3, vec4 } from "three/tsl";
import { atmosphere } from "../atmosphere";
import { breeze } from "../breeze";
import { motionPrefs } from "../motionPrefs";
import { points, type Node } from "../nodes";
import { getWeather, lightning } from "../sceneFrame";
import type { Waves } from "../sea/waves";
import { useWorld } from "../world";
import { Lightning } from "./lightning";

// Rain, snow, hail and lightning around the viewer, from the weather on
// screen. They move entirely in the vertex shader (no work per frame on the
// CPU): each drop, flake or stone falls through a box around the camera and
// wraps around. Under reduced motion they fall slower and thinner, and
// lightning doesn't flash.
//
// Rain and a storm are different weathers, not one at two strengths: rain falls
// steady and nearly straight; a storm is a downpour, more than three times the
// drops, longer and faster, slanting in gusts, in curtains that sweep past.
// Snow in a blizzard: dense flakes driven sideways by the wind, each a small
// six-armed crystal turning as it falls (a soft dot when it's only a few
// pixels across). Hail: white stones falling fast and nearly straight, each
// bouncing once off the sea in a little hop before it's gone.

const RAIN = 9000;
const SNOW = 6000;
const HAIL = 3500;
const BOX = 150; // half the width of the box around the camera
const HEIGHT = 95;

/** What the frame sets for one of them. */
const controls = () => ({
  time: uniform(0),
  /** How far they've fallen so far, meters: added up, so nothing jumps as the wind or the rain changes. */
  fallen: uniform(0),
  speed: uniform(70),
  center: uniform(new THREE.Vector3()),
  wind: uniform(new THREE.Vector2()),
  color: uniform(new THREE.Vector3()),
  opacity: uniform(0),
});
type Controls = ReturnType<typeof controls>;

const seedsOf = (count: number): Node => instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds(count, 1), 3));

function rainMaterial(u: Controls, length_: Node, curtains: Node) {
  const material = new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.fog = false;
  const vFade: Node = varyingProperty("float", "vRain");
  material.positionNode = Fn(() => {
    const seed = attribute("aSeed", "vec3") as Node;
    const end = attribute("aEnd", "float") as Node;
    const pace = fract(seed.x.mul(7.13).add(seed.z.mul(3.7))).mul(0.3).add(0.85);
    const y = seed.y.sub((u.fallen as Node).mul(pace)).mod(HEIGHT).toVar();
    const p = vec3((u.center as Node).x.add(seed.x), y, (u.center as Node).z.add(seed.z)).toVar();
    // It falls the way it slants.
    p.xz.addAssign((u.wind as Node).mul(float(HEIGHT * 0.35).sub(y)));
    p.subAssign(normalize(vec3((u.wind as Node).x, -1, (u.wind as Node).y)).mul(end).mul(length_));
    const d = length(p.xz.sub((u.center as Node).xz)).toVar();
    // Curtains: bands of heavier and lighter rain sweeping past with the wind.
    const band = sin(p.x.mul(0.9).add(p.z.mul(0.45)).mul(0.045).sub((u.time as Node).mul(1.6))).mul(sin(p.z.sub(p.x.mul(0.3)).mul(0.021).add((u.time as Node).mul(0.7)))).mul(0.5).add(0.5);
    vFade.assign(
      smoothstep(BOX * 0.55, BOX, d).oneMinus().mul(smoothstep(0, 3, y)).mul(mix(float(1), float(0.15), end)).mul(mix(float(1), band.mul(1.1).add(0.25), curtains))
    );
    return p;
  })();
  material.colorNode = u.color as Node;
  material.opacityNode = (u.opacity as Node).mul(vFade);
  return material;
}

/** A snowflake: six arms, each with two pairs of side branches and a small hexagon at the heart. */
function snowField(u: Controls, drift: Node, scale: Node) {
  const seed = seedsOf(SNOW);
  const vFade: Node = varyingProperty("float", "vSnow");
  const vSpin: Node = varyingProperty("float", "vSnowSpin");
  const vSize: Node = varyingProperty("float", "vSnowSize");
  const time = u.time as Node;
  const at = Fn(() => {
    const phase = fract(seed.x.mul(3.17).add(seed.z.mul(1.31))).mul(6.2831).toVar();
    // Each flake turns slowly as it falls, one way or the other.
    vSpin.assign(phase.add(time.mul(fract(phase.mul(5.3)).sub(0.5)).mul(1.4)));
    const y = seed.y.sub((u.fallen as Node).mul(fract(phase).mul(0.4).add(0.8))).mod(HEIGHT).toVar();
    // Driven sideways by the wind, wrapping around the box.
    const xz = seed.xz.add(BOX).add(drift).mod(BOX * 2).sub(BOX);
    const p = vec3((u.center as Node).x.add(xz.x), y, (u.center as Node).z.add(xz.y)).toVar();
    p.x.addAssign(sin(time.mul(0.7).add(phase)).mul(1.6).add((u.wind as Node).x.mul(float(HEIGHT).sub(y)).mul(0.15)));
    p.z.addAssign(cos(time.mul(0.53).add(phase)).mul(1.6).add((u.wind as Node).y.mul(float(HEIGHT).sub(y)).mul(0.15)));
    const away = (cameraViewMatrix as Node).mul(vec4(p, 1)).z.negate().toVar();
    // Flakes right at the camera would fill the screen: they fade, and no flake grows past a few pixels.
    vFade.assign(smoothstep(BOX * 0.55, BOX, length(p.xz.sub((u.center as Node).xz))).oneMinus().mul(smoothstep(0, 3, y)).mul(smoothstep(6, 16, away)));
    vSize.assign(clamp(scale.mul(0.5).div(max(away, 1)), 1, 16));
    return p;
  })();
  const shape = Fn(() => {
    const p = (uv() as Node).sub(0.5).mul(2).toVar();
    const r = length(p).toVar();
    // Fold the plane into one arm's sector (60°), mirrored across the arm.
    const a = atan(p.y, p.x).add(vSpin).add(0.5236).mod(1.0472).sub(0.5236).toVar();
    const q = vec2(cos(a), sin(a).abs()).mul(r).toVar();
    const segment = (from: number, x: number, y: number, long: number, width: number): Node => {
      const rel = q.sub(vec2(from, 0)).toVar();
      const t = clamp(dot(rel, vec2(x, y)), 0, long);
      return smoothstep(width * 0.35, width, length(rel.sub(vec2(x, y).mul(t)))).oneMinus();
    };
    const twigs = max(segment(0.42, 0.5, 0.866, 0.3, 0.11), segment(0.66, 0.5, 0.866, 0.17, 0.104));
    const crystal = max(max(segment(0, 1, 0, 0.86, 0.13).mul(0.8), smoothstep(0.14, 0.24, r).oneMinus()), twigs.mul(0.7)).mul(smoothstep(0.88, 1, r).oneMinus());
    // Too small to draw its arms: a soft dot.
    return mix(smoothstep(0.3, 1, r).oneMinus(), crystal, smoothstep(5, 10, vSize));
  })();
  return points(SNOW, { at, size: vSize, color: u.color as Node, opacity: (u.opacity as Node).mul(vFade).mul(shape) });
}

/**
 * Hail: stones fall fast (a short streak), hit the sea and hop once, round and
 * fading, before they're gone. Each stone has its own cycle: the fall, then the hop.
 */
function hailField(u: Controls, scale: Node, waves: Waves) {
  const seed = seedsOf(HAIL);
  const vFade: Node = varyingProperty("float", "vHail");
  const vHop: Node = varyingProperty("float", "vHailHop");
  const vSize: Node = varyingProperty("float", "vHailSize");
  const at = Fn(() => {
    const speed = (u.speed as Node).mul(fract(seed.x.mul(5.71).add(seed.z.mul(2.29))).mul(0.3).add(0.85)).toVar();
    const fall = float(HEIGHT).div(speed).toVar();
    const hop = 0.38;
    const t = seed.y.div(HEIGHT).mul(fall.add(hop)).add(u.time).mod(fall.add(hop)).toVar();
    const h = max(t.sub(fall), 0).toVar();
    const falling = t.lessThan(fall);
    // The hop: up a body length or so and down, quick.
    const y = select(falling, float(HEIGHT).sub(speed.mul(t)), max(h.mul(7).sub(h.mul(h).mul(18.5)), 0)).toVar();
    vHop.assign(select(falling, float(0), h.div(hop)));
    const p = vec3((u.center as Node).x.add(seed.x), y, (u.center as Node).z.add(seed.z)).toVar();
    p.addAssign(vec3((u.wind as Node).x, 0, (u.wind as Node).y).mul(float(HEIGHT).sub(y)).mul(0.08));
    p.y.addAssign(waves.heightAt(p.xz).mul(smoothstep(4, 20, y).oneMinus()));
    const away = (cameraViewMatrix as Node).mul(vec4(p, 1)).z.negate().toVar();
    vFade.assign(smoothstep(BOX * 0.45, BOX * 0.9, length(p.xz.sub((u.center as Node).xz))).oneMinus().mul(smoothstep(5, 12, away)).mul(vHop.oneMinus()));
    vSize.assign(clamp(scale.mul(0.42).div(max(away, 1)), 1.5, 12));
    return p;
  })();
  const shape = Fn(() => {
    const p = (uv() as Node).sub(0.5).mul(2).toVar();
    // Falling, a short vertical streak; hopping off the sea, a round stone.
    const d = length(vec2(p.x.mul(mix(float(3.2), float(1), step(0.001, vHop))), p.y));
    return smoothstep(0.45, 1, d).oneMinus().mul(smoothstep(0.7, 1, p.y.abs()).oneMinus());
  })();
  return points(HAIL, { at, size: vSize, color: u.color as Node, opacity: (u.opacity as Node).mul(vFade).mul(shape) });
}

function seeds(count: number, perItem: number) {
  const seed = new Float32Array(count * perItem * 3);
  for (let i = 0; i < count; i++) {
    const x = (Math.random() * 2 - 1) * BOX;
    const y = Math.random() * HEIGHT;
    const z = (Math.random() * 2 - 1) * BOX;
    for (let j = 0; j < perItem; j++) seed.set([x, y, z], (i * perItem + j) * 3);
  }
  return seed;
}

/** The rain, the snow and the hail, and what moves them each frame. */
class Falling {
  readonly rain: THREE.LineSegments;
  readonly snow: THREE.Sprite;
  readonly hail: THREE.Sprite;
  private readonly rainy = controls();
  private readonly snowy = controls();
  private readonly icy = controls();
  private readonly length = uniform(6);
  private readonly curtains = uniform(0);
  private readonly drift = uniform(new THREE.Vector2());
  private readonly scale = uniform(600);
  /** The slant, following the wind slowly: what's falling leans over, it doesn't swing. */
  private slant = 0.15;

  constructor(waves: Waves) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds(RAIN, 2), 3));
    geometry.setAttribute("aEnd", new THREE.BufferAttribute(new Float32Array(RAIN * 2).map((_, i) => i % 2), 1));
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(RAIN * 2 * 3), 3));
    this.rain = new THREE.LineSegments(geometry, rainMaterial(this.rainy, this.length, this.curtains));
    this.snow = snowField(this.snowy, this.drift, this.scale);
    this.hail = hailField(this.icy, this.scale, waves);
    for (const field of [this.rain, this.snow, this.hail]) {
      field.frustumCulled = false;
      field.visible = false;
    }
  }

  update(camera: THREE.PerspectiveCamera, height: number, { time, dt, reduced }: { time: number; dt: number; reduced: boolean }) {
    const weather = getWeather();
    const much = (amount: number) => Math.min(1, reduced ? amount * 0.4 : amount);
    this.scale.value = height / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    this.drift.value.set(breeze.x * breeze.carried, breeze.z * breeze.carried);
    // Its slant: the wind's, more in a gust, most of all in a storm's.
    this.slant += (breeze.strength * (0.6 + (0.25 + 0.55 * weather.storm) * breeze.gust) - this.slant) * (1 - Math.exp(-dt / 2.5));
    const slant = this.slant;
    // They take the air's own color, a little lighter: grey by day, dark at night.
    const { r, g, b } = atmosphere.uHazeColor.value;
    const flash = lightning.flash;
    const set = (u: Controls, light: number, opacity: number, speed: number, leans: number) => {
      u.time.value = time;
      u.fallen.value = (u.fallen.value + speed * dt) % (HEIGHT * 2000);
      u.speed.value = speed;
      u.center.value.copy(camera.position);
      u.wind.value.set(breeze.x, breeze.z).multiplyScalar(slant * leans);
      u.color.value.set(r, g, b).multiplyScalar(light).addScalar(flash * 0.8);
      u.opacity.value = opacity;
    };

    const rain = much(weather.rain);
    const heavy = rain * rain;
    this.rain.visible = rain > 0.02;
    // Light rain: a few thousand drops; a downpour: all of them.
    this.rain.geometry.setDrawRange(0, Math.floor(RAIN * Math.pow(rain, 1.35)) * 2);
    this.length.value = 4 + 10 * heavy;
    this.curtains.value = reduced ? 0 : weather.storm * 0.9;
    set(this.rainy, 1.7, 0.24 + 0.3 * rain + flash * 0.3, reduced ? 28 : 55 + 50 * heavy, 1);

    const snow = much(weather.snow);
    this.snow.visible = snow > 0.02;
    this.snow.count = Math.max(1, Math.floor(SNOW * Math.pow(snow, 1.3)));
    set(this.snowy, 1.6, 0.42 + 0.2 * snow, reduced ? 4 : 8 + 5 * breeze.strength, 0.9);

    const hail = much(weather.hail);
    this.hail.visible = hail > 0.02;
    this.hail.count = Math.max(1, Math.floor(HAIL * Math.pow(hail, 1.2)));
    set(this.icy, 1.7, 0.45 + flash * 0.3, reduced ? 50 : 140, 0.5);
  }

  dispose() {
    this.rain.geometry.dispose();
    for (const field of [this.rain, this.snow, this.hail]) (field.material as THREE.Material).dispose();
  }
}

export default function Precipitation() {
  const world = useWorld();
  const fields = useMemo(() => new Falling(world.waves), [world]);

  const storm = useMemo(() => new Lightning(), []);

  useEffect(
    () => () => {
      fields.dispose();
      storm.dispose();
    },
    [fields, storm]
  );

  useFrame((state, delta) => {
    const weather = getWeather();
    const time = state.clock.elapsedTime;
    const reduced = motionPrefs.reduced;
    fields.update(state.camera as THREE.PerspectiveCamera, state.size.height, { time, dt: Math.min(delta, 0.1), reduced });

    if (reduced) storm.quiet();
    else storm.update(time, weather.storm, state.camera.position);
  });

  return (
    <>
      <primitive object={fields.rain} />
      <primitive object={fields.snow} />
      <primitive object={fields.hail} />
      <primitive object={storm.bolt} />
    </>
  );
}
