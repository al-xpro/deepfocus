"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { Water } from "three/examples/jsm/objects/Water.js";
import * as THREE from "three";
import { frozen, getFrameSnapshot, getWeather, seasonal, summerLights } from "./sceneFrame";
import { MAX_RINGS, rings, seaCurrent } from "./fx/waterPools";
import { vecFromSpherical, type SceneSnapshot } from "./timeUtils";
import { patchWater, waterUniforms } from "./waterShader";

const MOON_GLITTER = new THREE.Color(0xc7dbff);

/**
 * The sea's mirror: the scene drawn upside down into a texture, which the water
 * samples. three's Water draws it at a fixed 512 × 512 with no anti-aliasing: the
 * promontory's canopy fell into coarse, jagged texels that jumped from one frame to
 * the next as the view turned, and its reflection flickered while dragging (most on
 * calm, sunny days, when the reflection is sharp). At half the canvas's resolution,
 * with 4× multisampling, it holds as steady as the land; the full resolution cost a
 * quarter of the frame rate for little more. On a phone held upright, half the
 * canvas is fewer pixels than the 512 × 512 it replaces. The longest side is capped
 * for very large screens.
 */
const MIRROR_SCALE = 0.5;
const MIRROR_SAMPLES = 4;
const MIRROR_MAX = 2048;

interface Scratch {
  sun: THREE.Vector3;
  moon: THREE.Vector3;
  light: THREE.Vector3;
  color: THREE.Color;
  sunColor: THREE.Color;
}

/**
 * The sun's (or by night the moon's) light on the water: the glitter path and a
 * soft diffuse light. Both fade as the light goes below the horizon (a moon
 * under the sea lit the waves from below), and the moon's with its phase and
 * the clouds.
 */
function updateWaterMaterial(material: THREE.ShaderMaterial, scene: SceneSnapshot, step: number, s: Scratch) {
  const uniforms = material.uniforms;
  const cloud = getWeather().cloud;
  const night = scene.nightFactor;
  vecFromSpherical(scene.sunElev, scene.sunAz, s.sun);
  vecFromSpherical(scene.moonElev, scene.moonAz, s.moon);
  const sunUp = THREE.MathUtils.smoothstep(scene.sunElev, -2, 3);
  const moonUp = THREE.MathUtils.smoothstep(scene.moonElev, -1, 4) * (0.2 + 0.8 * scene.moonFraction) * (1 - 0.9 * cloud);

  // Never a light from below the horizon: it would catch the undersides of the waves.
  s.light.copy(s.sun).lerp(s.moon, night);
  s.light.y = Math.max(s.light.y, 0.02);
  s.light.normalize();

  s.color.setHex(scene.sunColorHex).lerp(MOON_GLITTER, night);
  const glitter = THREE.MathUtils.lerp(scene.sunReflectionIntensity * sunUp, 0.95 * moonUp, night);

  uniforms["time"].value += step * scene.waterTimeScale;
  uniforms["distortionScale"].value = scene.waterDistortionScale;
  uniforms["size"].value = scene.waterSize;
  uniforms["alpha"].value = scene.waterAlpha;
  uniforms["waterColor"].value.setHex(scene.waterColorHex);
  uniforms["sunDirection"].value.copy(s.light);
  uniforms["sunColor"].value.copy(s.color).multiplyScalar(glitter);

  // A soft light on the wave faces: the low sun's color, desaturated and dim, or the moon's.
  s.sunColor.setHex(scene.lightColorHex);
  waterUniforms.uWaterLight.value
    .copy(s.sunColor)
    .multiplyScalar(0.05 * sunUp * (1 - night) * (1 - 0.8 * cloud))
    .lerp(s.color.copy(MOON_GLITTER).multiplyScalar(0.025 * moonUp), night);

  // The ice: the sun on it by day, the moon's faint light by night.
  waterUniforms.uIce.value = frozen.ice;
  // Summer: foam lines drifting with the current; by night, the plankton's light,
  // as bright on screen whatever the night's exposure.
  waterUniforms.uFoam.value = seasonal.seaweed;
  waterUniforms.uDrift.value.set(seaCurrent.offsetX, seaCurrent.offsetZ);
  const flow = Math.hypot(seaCurrent.x, seaCurrent.z);
  if (flow > 1e-4) waterUniforms.uFlow.value.set(seaCurrent.x / flow, seaCurrent.z / flow);
  waterUniforms.uGlow.value = (summerLights.glow * 0.5) / Math.max(scene.exposure, 0.05);
  waterUniforms.uIceSunDir.value.copy(s.light);
  // The ice at night: about 25/255 on screen, whatever the night's exposure, from
  // the end of civil twilight (as the land's night look).
  waterUniforms.uIceNight.value = (ICE_NIGHT * THREE.MathUtils.smoothstep(-scene.sunElev, 1, 9)) / Math.max(scene.exposure, 0.05);
  waterUniforms.uIceSun.value
    .copy(s.sunColor)
    .multiplyScalar(0.55 * sunUp * (1 - 0.75 * cloud))
    .lerp(s.color.copy(MOON_GLITTER).multiplyScalar(0.05 * moonUp), night);
}

/** The ice's own light at night, times the exposure (see uIceNight). */
const ICE_NIGHT = 0.03;

/**
 * Uploads the live ripples. The front spreads quickly, then slows; the
 * strength comes in at once and ebbs away slowly, weaker as the ring widens.
 */
function updateRipples() {
  const slots = waterUniforms.uRipples.value;
  for (let i = 0; i < MAX_RINGS; i++) {
    const t = rings.life[i] > 0 ? rings.age[i] / rings.life[i] : 1;
    if (t >= 1) {
      slots[i].w = 0;
      continue;
    }
    const front = 1.5 + rings.size[i] * 0.9 * Math.pow(rings.age[i], 0.8);
    const fadeIn = THREE.MathUtils.smoothstep(t, 0, 0.04);
    const fadeOut = (1 - t) * (1 - t) * (1 - THREE.MathUtils.smoothstep(t, 0.7, 1));
    const spread = 1 / Math.sqrt(1 + front * 0.06);
    slots[i].set(rings.x[i], rings.z[i], front, rings.strength[i] * fadeIn * fadeOut * spread * 1.5);
  }
}

/** The render target three's Water draws its reflection into. */
function mirrorTarget(water: Water) {
  const texture = (water.material as THREE.ShaderMaterial).uniforms.mirrorSampler.value as THREE.Texture;
  return texture.renderTarget as THREE.WebGLRenderTarget;
}

export default function Ocean() {
  const waterNormals = useTexture("/textures/waternormals.jpg");
  const geometry = useMemo(() => new THREE.PlaneGeometry(40_000, 40_000), []);
  const normalTexture = useMemo(() => {
    const texture = waterNormals.clone();
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    return texture;
  }, [waterNormals]);

  const water = useMemo(() => {
    const scene = getFrameSnapshot();
    const created = new Water(geometry, {
      // Sized to the canvas below (MIRROR_SCALE).
      textureWidth: 512,
      textureHeight: 512,
      waterNormals: normalTexture,
      sunDirection: vecFromSpherical(scene.sunElev, scene.sunAz),
      sunColor: scene.sunColorHex,
      waterColor: scene.waterColorHex,
      distortionScale: scene.waterDistortionScale,
      alpha: scene.waterAlpha,
      fog: false,
    });
    patchWater(created.material as THREE.ShaderMaterial);
    mirrorTarget(created).samples = MIRROR_SAMPLES;
    return created;
  }, [geometry, normalTexture]);

  // The mirror follows the canvas: its size, and its resolution (OceanCanvas).
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const dpr = useThree((state) => state.viewport.dpr);
  useEffect(() => {
    const scale = Math.min(dpr * MIRROR_SCALE, MIRROR_MAX / Math.max(width, height, 1));
    mirrorTarget(water).setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  }, [water, width, height, dpr]);

  const scratch = useRef<Scratch>({
    sun: new THREE.Vector3(),
    moon: new THREE.Vector3(),
    light: new THREE.Vector3(),
    color: new THREE.Color(),
    sunColor: new THREE.Color(),
  });

  useFrame((state, delta) => {
    const scene = getFrameSnapshot();
    const step = Math.min(delta, 1 / 30);
    updateWaterMaterial(water.material as THREE.ShaderMaterial, scene, step, scratch.current);
    updateRipples();
    const weather = getWeather();
    waterUniforms.uRain.value = Math.min(1, weather.rain + weather.snow * 0.35 + weather.hail * 0.9);
    waterUniforms.uSeaClock.value = state.clock.elapsedTime;
  });

  return <primitive object={water} rotation={[-Math.PI / 2, 0, 0]} />;
}
