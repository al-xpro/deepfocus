"use client";

import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { attribute, cameraViewMatrix, cos, Fn, instancedDynamicBufferAttribute, length, max, mix, positionLocal, select, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { atmosphere } from "../atmosphere";
import { motionPrefs } from "../motionPrefs";
import { blendOver, luma, noise, points, type Node } from "../nodes";
import { surf } from "../sea/shoreNodes";
import type { Waves } from "../sea/waves";
import { useWorld } from "../world";
import { stepSurfSpray } from "./surfSpray";
import { MAX_FOAM, MAX_PARTICLES, foam, particles, stepWaterFx } from "./waterPools";

// Draws the water-contact pools: droplets, and foam patches lying on the water
// (the ripples are in the water's own shader, sea/extras.ts). All of it is
// water: transparent, in the sea's own color mixed with the air's, a little
// lighter, never white. At night it's as dark as the sea.

const WATER_Y = 0.3;

/** An irregular foam texture: many soft blobs clustered toward the middle (density in alpha). */
function createFoamTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    for (let i = 0; i < 90; i++) {
      const r = Math.pow(Math.random(), 0.7) * size * 0.36;
      const a = Math.random() * Math.PI * 2;
      const x = size / 2 + Math.cos(a) * r;
      const y = size / 2 + Math.sin(a) * r;
      const blob = 3 + Math.random() * 12 * (1 - r / (size * 0.4));
      const g = ctx.createRadialGradient(x, y, 0, x, y, blob);
      g.addColorStop(0, `rgba(255,255,255,${0.35 + Math.random() * 0.4})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - blob, y - blob, blob * 2, blob * 2);
    }
  }
  return new THREE.CanvasTexture(canvas);
}

/** The droplets and the foam patches as they're drawn. */
class Splashes {
  readonly drops: THREE.Sprite;
  readonly patches: THREE.InstancedMesh;
  private readonly position = new THREE.InstancedBufferAttribute(particles.position, 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
  /** Each particle's size, its opacity, and for a veil of spray its own piece of the noise that tears it (0: a drop). */
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
  /** Each patch's strength, age (0 … 1) and seed. */
  private readonly state = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FOAM * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
  private readonly scale = uniform(1);
  private readonly color = uniform(new THREE.Vector3());
  private readonly clock = uniform(0);
  private readonly texture = createFoamTexture();
  private readonly matrix = new THREE.Matrix4();
  private readonly size = new THREE.Vector3();

  constructor(waves: Waves) {
    const at: Node = instancedDynamicBufferAttribute(this.position);
    const look: Node = instancedDynamicBufferAttribute(this.look);
    const place = Fn(() => at.add(vec3(0, waves.heightAt(at.xz), 0)))();
    const away = (cameraViewMatrix as Node).mul(vec4(at, 1)).z.negate();
    this.drops = points(MAX_PARTICLES, {
      at: place,
      size: max(1, look.x.mul(this.scale).div(max(away, 1))),
      // Fine spray is whiter than the drops.
      color: mix(this.color as Node, vec3(luma(this.color as Node)).mul(1.15), look.z.greaterThan(0).select(0.65, 0)),
      opacity: Fn(() => {
        const at = (uv() as Node).sub(0.5).toVar();
        const away = length(at).toVar();
        const drop = smoothstep(0.25, 0.5, away).oneMinus();
        const torn = at.mul(4.2).add(look.z.mul(37)).toVar();
        const veil = smoothstep(0.38, 0.78, noise(torn).mul(0.55).add(noise(torn.mul(2.9)).mul(0.45)).add(away.mul(-0.5)).add(0.12)).mul(smoothstep(0.12, 0.5, away).oneMinus());
        return look.y.mul(select(look.z.greaterThan(0), veil, drop.mul(0.45)));
      })(),
    });

    const geometry = new THREE.PlaneGeometry(1, 1, 6, 6).rotateX(-Math.PI / 2);
    geometry.setAttribute("aFoam", this.state);
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.fog = false;
    blendOver(material);
    // Lying on the waves.
    material.positionNode = Fn(() => {
      const p = (positionLocal as Node).toVar();
      return p.add(vec3(0, waves.heightAt(p.xz), 0));
    })();
    material.colorNode = this.color as Node;
    // The texture drifts and wavers a little with the water, and as the patch ages only its
    // densest parts stay: it breaks up into bits and is gone, rather than fading as one flat decal.
    material.opacityNode = Fn(() => {
      const foam = (attribute("aFoam", "vec3") as Node).toVar();
      const clock = this.clock as Node;
      const p = (uv() as Node).sub(0.5).toVar();
      p.addAssign(vec2(sin(clock.mul(0.9).add(foam.z.mul(6)).add(p.y.mul(9))), cos(clock.mul(0.7).add(foam.z.mul(4)).add(p.x.mul(8)))).mul(0.025));
      const density = (texture(this.texture, p.mul(foam.y.mul(-0.08).add(1)).add(0.5)) as Node).a.toVar();
      const threshold = foam.y.mul(0.75).toVar();
      const left = smoothstep(threshold, threshold.add(0.25), density).mul(density);
      return left.mul(smoothstep(0, 0.08, foam.y)).mul(smoothstep(0.75, 1, foam.y).oneMinus()).mul(foam.x).mul(0.6);
    })();
    this.patches = new THREE.InstancedMesh(geometry, material, MAX_FOAM);
    this.patches.frustumCulled = false;
    this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_FOAM; i++) this.patches.setMatrixAt(i, this.matrix);
  }

  update(height: number, fov: number, time: number) {
    this.scale.value = (height * 0.5) / Math.tan(THREE.MathUtils.degToRad(fov / 2));
    this.clock.value = time;
    // Water's color: the air's light on white water, never brighter than its sky.
    const { r, g, b } = atmosphere.uHazeColor.value;
    this.color.value.set(r, g, b).multiplyScalar(0.95);
    const look = this.look.array as Float32Array;
    let flying = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const life = particles.life[i];
      flying ||= life > 0;
      look[i * 3] = particles.size[i];
      look[i * 3 + 2] = particles.spread[i] > 0 ? 0.01 + ((i * 0.618) % 1) : 0;
      const left = life / particles.maxLife[i];
      // A drop goes at once; a veil of spray comes up faint and thins out as it spreads.
      look[i * 3 + 1] = life <= 0 ? 0 : particles.spread[i] > 0 ? 0.95 * left * Math.min(1, (1 - left) * 9) : Math.min(1, left * 2.5);
    }
    this.drops.visible = flying;
    if (flying) this.position.needsUpdate = this.look.needsUpdate = true;
    let afloat = false;
    for (let i = 0; i < MAX_FOAM; i++) {
      const t = foam.life[i] > 0 ? foam.age[i] / foam.life[i] : 1;
      if (t >= 1) this.matrix.makeScale(0, 0, 0);
      else {
        afloat = true;
        const spread = foam.size[i] * (0.7 + 0.9 * Math.sqrt(t)) * 2;
        this.matrix.makeRotationY(foam.angle[i]).scale(this.size.set(spread, 1, spread)).setPosition(foam.x[i], WATER_Y, foam.z[i]);
        this.state.setXYZ(i, foam.strength[i], t, (i * 0.618) % 1);
      }
      this.patches.setMatrixAt(i, this.matrix);
    }
    this.patches.visible = afloat;
    if (afloat) this.patches.instanceMatrix.needsUpdate = this.state.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    this.patches.geometry.dispose();
    for (const drawn of [this.drops, this.patches]) (drawn.material as THREE.Material).dispose();
  }
}

export default function WaterFx() {
  const world = useWorld();
  const { waves } = world;
  const splashes = useMemo(() => new Splashes(waves), [waves]);
  useEffect(() => () => splashes.dispose(), [splashes]);
  useFrame((state, delta) => {
    if (!motionPrefs.reduced) stepSurfSpray(surf.clock.value, surf.power.value, world.wind);
    stepWaterFx(Math.min(delta, 0.05));
    splashes.update(state.size.height, (state.camera as THREE.PerspectiveCamera).fov, state.clock.elapsedTime);
  });
  return (
    <>
      <primitive object={splashes.patches} />
      <primitive object={splashes.drops} />
    </>
  );
}
