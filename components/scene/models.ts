import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three/webgpu";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { ShoreKind } from "./sea/shoreNodes";

// Models are meshopt-compressed by scripts/optimize-models.mjs; the decoder ships
// with three, so loading them never calls a third-party CDN. No Draco.

export interface MaterialTuning {
  envMapIntensity: number;
  roughness?: number;
  metalness?: number;
  colorBoost?: number;
  /**
   * How much a baked occlusion map darkens the indirect light (1 = fully). Faces
   * turned from the sun get almost only indirect light, so a strong map keeps
   * them dark whatever the color.
   */
  aoIntensity?: number;
  /**
   * Drops the roughness map: the roughness value is multiplied by it, and a dark
   * map leaves a rock shiny (mirroring the white sky) whatever the value.
   */
  matte?: boolean;
  /** Multiplies the base color: shifts a model's palette. */
  tint?: string;
  /** Weather on the land: snow settles on its upward faces while it snows, rain and fog darken it (wet rock). */
  snow?: boolean;
  /** It stands in the sea: the surf wets it and breaks on it (sea/shoreNodes.ts). */
  shore?: ShoreKind;
  /** How much light comes through its leaves, seen against the sun. */
  translucent?: number;
}

/** How much snow lies on the land, 0 … 1 (set each frame from the weather). */
export const landSnow = { value: 0 };
/**
 * How wet the land is, 0 … 1 (rain, storms, hail, fog, falling snow): wet rock
 * is darker. The rocks' colors are lifted for a sunny day (they face away from
 * the sun), and under a storm sky they stood out pale and bright.
 */
export const landWet = { value: 0 };

function enhanceMaterials(model: THREE.Object3D, tuning: MaterialTuning) {
  model.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const materials = source.map((material) => material?.clone());
    mesh.material = Array.isArray(mesh.material) ? materials : materials[0];

    for (const material of materials) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
      if (material.emissiveMap) material.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      material.envMapIntensity = tuning.envMapIntensity;
      if (tuning.roughness !== undefined) material.roughness = tuning.roughness;
      if (tuning.metalness !== undefined) material.metalness = tuning.metalness;
      if (tuning.colorBoost !== undefined) material.color.multiplyScalar(tuning.colorBoost);
      if (tuning.aoIntensity !== undefined) material.aoMapIntensity = tuning.aoIntensity;
      if (tuning.matte) material.roughnessMap = null;
      if (tuning.tint !== undefined) material.color.multiply(new THREE.Color(tuning.tint));
      // Snow and rain on it: its land material's (landMaterial.ts).
      if (tuning.snow) material.userData.snow = true;
      if (tuning.shore) material.userData.shore = tuning.shore;
      if (tuning.translucent) material.userData.translucent = tuning.translucent;
      material.needsUpdate = true;
    }
  });
}

/** A model of our own (cloned with its skeleton, materials tuned), and its animations. */
export function useClonedModel(url: string, tuning: MaterialTuning) {
  const { scene, animations } = useGLTF(url, false);
  const model = useMemo(() => {
    const clone = cloneSkeleton(scene) as THREE.Group;
    enhanceMaterials(clone, tuning);
    return clone;
  }, [scene, tuning]);
  return { model, animations };
}

/** How long a model of the second loading stage takes to fade in (loadStage.ts). */
const FADE_IN = 1.2;

/**
 * Fades the models in `objects` in when they arrive after the first view (the
 * second loading stage): turned round early on a slow connection, the visitor
 * would otherwise see them pop in. Opaque materials dither by their opacity
 * (alpha hash: still drawn as opaque, and at full opacity nothing changes; set
 * before the first draw, so no second shader compile); alpha-tested leaves fade
 * through their own alpha (alpha to coverage). Without `enabled`, nothing. The
 * fade begins with `start` (once its shaders are ready: useWarmed).
 */
export function useFadeIn(objects: readonly (THREE.Object3D | null | undefined)[], enabled: boolean, start = true) {
  const materials = useRef<THREE.Material[]>([]);
  const started = useRef(-1);

  useLayoutEffect(() => {
    if (!enabled) return;
    const found = new Set<THREE.Material>();
    for (const object of objects) {
      object?.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) found.add(material);
      });
    }
    for (const material of found) {
      if (material.alphaTest === 0 && !material.alphaHash) {
        material.alphaHash = true;
        material.needsUpdate = true;
      }
      material.opacity = 0;
    }
    materials.current = [...found];
    started.current = -1;
    return () => {
      for (const material of materials.current) material.opacity = 1;
      materials.current = [];
    };
    // The list's contents, not its identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...objects]);

  useFrame((state) => {
    const list = materials.current;
    if (list.length === 0 || !start) return;
    const now = state.clock.elapsedTime;
    if (started.current < 0) started.current = now;
    const t = Math.min(1, (now - started.current) / FADE_IN);
    const opacity = t * t * (3 - 2 * t);
    for (let i = 0; i < list.length; i++) list[i].opacity = opacity;
    if (t >= 1) materials.current = [];
  });
}

export function preloadModel(url: string) {
  useGLTF.preload(url, false);
}

/** A soft, round sprite texture drawn once, with an optional shaded base (clouds, smoke). */
export function createSoftTexture(shadedBase = false) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.4, "rgba(255,255,255,0.5)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    if (shadedBase) {
      ctx.globalCompositeOperation = "source-atop";
      const shade = ctx.createLinearGradient(0, 0, 0, size);
      shade.addColorStop(0.3, "#ffffff");
      shade.addColorStop(1, "#8e98a6");
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, size, size);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
