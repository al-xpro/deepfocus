import * as THREE from "three/webgpu";
import { atan, clamp, dot, exp, float, Fn, length, materialColor, materialRoughness, max, min, mix, modelWorldMatrix, normalWorld, output, positionLocal, positionView, pow, saturate, select, sin, smoothstep, sqrt, uniform, vec3, vec4 } from "three/tsl";
import { atmosphere } from "../scene/atmosphere";
import { landNight } from "../scene/landscape";
import { landSnow, landWet } from "../scene/models";

// The land's materials for the WebGPU renderer: the live scene's own haze, night
// look, snow and wind (landscape.tsx, models.ts), which change WebGL shader text
// and so do nothing here, written as nodes. The numbers are the live scene's: read
// each frame from the same objects.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;
interface LandHaze {
  haze: { value: THREE.Color };
  cap: { value: number };
  ceiling: { value: number };
  silhouette: { value: number };
  night: { value: number };
  floor: { value: number };
  nightCap: { value: number };
  chroma: { value: number };
}

/** A number or a color the live scene keeps in `{ value }`, read each time it's drawn. */
const live = (source: { value: number }): Node => (uniform(source.value) as Node).onRenderUpdate(() => source.value);

export const land = { exposure: uniform(0.3), density: uniform(0), wind: uniform(0.2), clock: uniform(0) };
const gain = live(landNight.gain);
const nightHaze = live(landNight.haze);
const snow = live(landSnow);
const wet = live(landWet);
const mist = live(atmosphere.uMist);

const luma = (color: Node): Node => dot(color, vec3(0.2126, 0.7152, 0.0722));

/**
 * How bright a grey looks on screen after three's ACES tone mapping, and the
 * light that looks that bright. The live scene limits the land's brightness after
 * tone mapping; here tone mapping comes last, on the whole picture, so the same
 * limits are worked out backwards.
 */
const seen: Node = Fn(([light]: Node[]) => {
  const x = light.mul(land.exposure).div(0.6).toVar();
  return saturate(x.mul(x.add(0.0245786)).sub(0.000090537).div(x.mul(x.mul(0.983729).add(0.432951)).add(0.238081)));
});
const lightFor: Node = Fn(([bright]: Node[]) => {
  const y = min(bright, 0.98).toVar();
  const a = y.mul(-0.983729).add(1);
  const b = y.mul(-0.432951).add(0.0245786).toVar();
  const c = y.mul(0.238081).add(0.000090537);
  return sqrt(b.mul(b).add(a.mul(c).mul(4))).sub(b).div(a.mul(2)).mul(0.6).div(land.exposure);
});

/** The haze between the eye and a depth, 0 … 1 (atmosphere.ts, HAZE_GLSL). */
export const hazeAt: Node = Fn(([depth, density, fog]: Node[]) => exp(density.mul(depth).pow(2).negate()).mul(exp(pow(fog.mul(depth), 0.6).negate())).oneMinus());

function landOutput({ haze, cap, ceiling, silhouette, night, floor, nightCap, chroma }: LandHaze) {
  const sky = (uniform(new THREE.Color()) as Node).onRenderUpdate(() => haze.value);
  const uCap = live(cap), uCeiling = live(ceiling), uShape = live(silhouette), uNight = live(night), uFloor = live(floor), uNightCap = live(nightCap), uChroma = live(chroma);
  return Fn(() => {
    const lit = (output as Node).rgb.toVar();
    // Its own color held back in the low sun (ROCK_CHROMA).
    const own = luma(lit).toVar();
    const most = max(lit.r, max(lit.g, lit.b)).toVar();
    const range = most.sub(min(lit.r, min(lit.g, lit.b))).toVar();
    const keep = uChroma.mul(own).div(max(range.sub(uChroma.mul(most.sub(own))), 1e-6));
    lit.assign(select(range.greaterThan(uChroma.mul(most)), mix(vec3(own), lit, clamp(keep, 0, 1)), lit));

    const air = min(hazeAt(positionView.z.negate(), land.density, mist), uCap).toVar();
    const skyLuma = max(luma(sky), 1e-5).toVar();
    const shade = exp(luma(lit).div(skyLuma).div(-0.22)).oneMinus().mul(0.22);
    const shape = sky.mul(mix(shade.add(0.38), float(1), air.mul(air)));
    const color = mix(mix(lit, sky, air), shape, uShape).toVar();

    // Never brighter than a share of the sky behind it, never darker than another.
    const skySeen = seen(skyLuma).toVar();
    const brightest = lightFor(max(skySeen.mul(pow(uCeiling, 2.2)), 0.002));
    const now = max(luma(color), 1e-6).toVar();
    color.mulAssign(select(uCeiling.lessThan(50), min(float(1), brightest.div(now)), float(1)));
    const least = lightFor(skySeen.mul(pow(max(uFloor, 1e-4), 2.2))).toVar();
    color.mulAssign(select(uFloor.greaterThan(0), clamp(least.div(max(luma(color), 1e-6)), 1, 2.5), float(1)));
    const short = saturate(least.sub(luma(color)).div(max(skyLuma.sub(luma(color)), 1e-5)));
    color.assign(select(uFloor.greaterThan(0), mix(color, sky, short), color));

    // At night: its own color, dark, as the eye adapts.
    const adapted = mix(lit.mul(gain.sub(1).mul(uNight).add(1)), sky, air.mul(nightHaze)).toVar();
    const adaptedLuma = max(luma(adapted), 1e-6).toVar();
    const knee = uNightCap.mul(exp(seen(adaptedLuma).div(uNightCap).negate()).oneMinus());
    const nightLight = lightFor(knee).toVar();
    const dim = mix(vec3(nightLight), adapted.mul(nightLight.div(adaptedLuma)), 0.5).toVar();
    dim.assign(mix(dim, vec3(0.8, 0.88, 1).mul(nightLight), uShape));
    color.assign(select(gain.greaterThan(1), max(color, dim), color));
    return vec4(color, (output as Node).a);
  })();
}

const converted = new WeakMap<THREE.Material, THREE.Material>();

function toNodes(source: THREE.MeshStandardMaterial) {
  const known = converted.get(source);
  if (known) return known;
  const material = new THREE.MeshStandardNodeMaterial();
  const from = source as unknown as Record<string, unknown>;
  const to = material as unknown as Record<string, unknown>;
  for (const key in from) {
    if (["uuid", "type", "userData", "onBeforeCompile", "customProgramCacheKey"].includes(key)) continue;
    to[key] = from[key];
  }
  material.fog = false;
  const { snow: weathered, wind, landHaze } = source.userData as { snow?: boolean; wind?: boolean; landHaze?: LandHaze };
  if (weathered) {
    const base = materialColor as Node;
    const settled = Fn(() => {
      const speckle = saturate(dot(base.rgb, vec3(0.3, 0.59, 0.11)));
      return smoothstep(snow.mul(-0.45).add(0.8), snow.mul(-0.35).add(0.95), normalWorld.y.add(speckle.mul(0.12))).mul(smoothstep(0, 0.35, snow));
    })();
    material.colorNode = mix(base.rgb.mul(wet.mul(-0.5).add(1)), vec3(0.86, 0.89, 0.93), settled) as Node;
    material.roughnessNode = mix(materialRoughness as Node, float(0.9), settled) as Node;
  }
  if (wind) {
    // The palms bend with the weather's wind (landscape.tsx, addWind: there it's always the same).
    material.positionNode = Fn(() => {
      const p = (positionLocal as Node).toVar();
      const h = clamp(p.z.div(2450), 0, 1).toVar();
      const root = (modelWorldMatrix as Node).mul(vec4(0, 0, 0, 1));
      const phase = root.x.mul(0.031).add(root.z.mul(0.017)).toVar();
      const gust = sin(land.clock.mul(0.31).add(phase)).mul(0.4).add(0.6).mul(land.wind.mul(3).add(0.4)).toVar();
      const bend = h.mul(h).mul(gust).toVar();
      const reach = clamp(length(p.xy).div(320), 0, 1);
      const around = atan(p.y, p.x);
      return p.add(
        vec3(
          sin(land.clock.mul(0.8).add(phase)).mul(28).mul(bend),
          sin(land.clock.mul(0.63).add(phase.mul(1.7))).mul(12).mul(bend),
          sin(land.clock.mul(1.9).add(around.mul(2)).add(phase)).mul(16).mul(reach).mul(reach).mul(h).mul(gust)
        )
      );
    })();
  }
  if (landHaze) material.outputNode = landOutput(landHaze);
  converted.set(source, material);
  converted.set(material, material);
  return material;
}

/** Gives every model under `root` its WebGPU material (once each: call it as often as you like). */
export function dressLand(root: THREE.Object3D) {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const material = mesh.material as THREE.MeshStandardMaterial;
    // Its haze is set in an effect, after it mounts: not before.
    if (material.isMeshStandardMaterial && material.userData.landHaze) mesh.material = toNodes(material);
  });
}
