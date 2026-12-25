import * as THREE from "three/webgpu";
import { atan, cameraPosition, clamp, dot, exp, float, Fn, length, materialColor, materialRoughness, max, min, mix, modelWorldMatrix, normalize, normalLocal, normalWorld, output, positionGeometry, positionLocal, positionView, positionWorld, pow, saturate, select, sin, smoothstep, sqrt, transformNormalToView, uniform, vec3, vec4 } from "three/tsl";
import { atmosphere } from "./atmosphere";
import type { LandRegion } from "./landShadows";
import { landSnow, landWet } from "./models";
import { farness, live, luma, noise, toNodeMaterial, type Node } from "./nodes";
import { surf, surfOnLand, underSurf, type ShoreKind } from "./sea/shoreNodes";

// The land's materials: its haze, its night look, the snow and the rain on it, the
// wind in the palms. A landmark takes the haze of the sky behind it, not the average
// all around, and keeps a dark version of its own color at night.

/**
 * The land at night (set each frame by the light rig): `gain` raises its own lit
 * color as the eye adapts (1 by day, no effect); `haze`, how much of the haze it
 * takes then (the night horizon is dark: the full haze made it black again).
 */
export const landNight = { gain: { value: 1 }, haze: { value: 0.6 } };

export interface LocalHazeOptions {
  /** The most haze it takes. */
  cap?: { value: number };
  /** The brightest it may look, as a share of the sky behind it (a distant mountain is never brighter than its sky). */
  ceiling?: { value: number };
  /** How much it's drawn in the sky's own color, only shaded by its light: 0 … 1 (the volcano). */
  silhouette?: { value: number };
  /** Scales the night look for this model. */
  night?: { value: number };
  /** The brightest its night look may be (linear, on screen): 0.012 is about 30/255. */
  nightCap?: { value: number };
  /** The darkest it may look by day, as a share of its sky: far away, air lies between it and the eye. */
  floor?: { value: number };
  /** The most saturated its own lit color may be, before the haze. 1 leaves it as it is. */
  chroma?: { value: number };
}
interface LandHaze extends Required<LocalHazeOptions> {
  haze: { value: THREE.Color };
}

export const land = { exposure: uniform(0.3), density: uniform(0), wind: uniform(0.2), clock: uniform(0), sunWay: uniform(new THREE.Vector3(0, 1, 0)), sunLight: uniform(new THREE.Vector3()) };
const gain = live(landNight.gain);
const nightHaze = live(landNight.haze);
const snow = live(landSnow);
const wet = live(landWet);
const mist = live(atmosphere.uMist);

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

/** The haze between the eye and a depth, 0 … 1 (its thickness: atmosphere.ts, hazeFor). */
export const hazeAt: Node = Fn(([depth, density, fog]: Node[]) => exp(density.mul(depth).pow(2).negate()).mul(exp(pow(fog.mul(depth), 0.6).negate())).oneMinus());

function landOutput(edges: boolean, landHaze: LandHaze, glowing: Node) {
  const { haze, cap, ceiling, silhouette, night, floor, nightCap, chroma } = landHaze;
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
    if (glowing) color.addAssign(glowing.mul(air.oneMinus()));
    // Its alpha says how far it is, for the heat shimmer (picture.ts); in the sea's mirror, that it's there.
    return vec4(color, edges ? (output as Node).a : farness);
  })();
}

function dress(source: THREE.MeshStandardMaterial, haze: LandHaze) {
  const material = toNodeMaterial(source);
  material.fog = false;
  let glowing: Node = null;
  const { snow: weathered, wind, translucent, shore } = source.userData as { snow?: boolean; wind?: boolean; translucent?: number; shore?: ShoreKind };
  if (weathered) {
    // Its alpha too: it cuts the palms' leaves out.
    const base = vec4(materialColor as Node) as Node;
    const settled = Fn(() => {
      const speckle = saturate(dot(base.rgb, vec3(0.3, 0.59, 0.11)));
      // A palm's fronds are thin and hang every way: the snow lies along all but their undersides,
      // heavier on the crown, and rims the trunk on the side it blows from.
      if (wind) {
        const crown = smoothstep(1500, 2300, (positionGeometry as Node).z);
        const lies = smoothstep(-0.35, 0.45, normalWorld.y).mul(crown.mul(0.55).add(0.45));
        const blown = smoothstep(0.1, 0.9, dot(normalWorld, vec3(-0.55, 0.2, -0.8))).mul(0.7);
        return max(lies, blown).mul(smoothstep(0.02, 0.4, snow)).mul(speckle.mul(0.2).add(0.9)).min(0.96);
      }
      return smoothstep(snow.mul(-0.45).add(0.8), snow.mul(-0.35).add(0.95), normalWorld.y.add(speckle.mul(0.12))).mul(smoothstep(0, 0.35, snow));
    })();
    const looks = mix(base.rgb.mul(wet.mul(-0.5).add(1)), vec3(0.86, 0.89, 0.93), settled) as Node;
    const rough = mix(materialRoughness as Node, float(0.9), settled) as Node;
    if (shore) {
      // Where the sea reaches it (sea/shoreNodes.ts): no snow lies there, and it's wet even on a dry day.
      // The water on it shows less at night: alone on a black sea it drew a bright line.
      const water = (surfOnLand(shore) as Node).mul(vec3(1, clamp(gain.sub(1).div(6), 0, 1).mul(-0.6).add(1), 1)).toVar();
      const bare = mix(looks, base.rgb, water.x);
      material.colorNode = vec4(underSurf(bare, water), base.a) as Node;
      if (shore !== "headland") glowing = vec3(0.05, 0.5, 1).mul(water.y).mul(surf.glow).mul(noise((positionWorld as Node).xy.mul(1.7).add((positionWorld as Node).z)).mul(1.3).add(0.35));
      material.roughnessNode = mix(mix(rough, float(shore === "sand" ? 0.28 : 0.42), water.x), float(0.8), water.y) as Node;
    } else {
      material.colorNode = vec4(looks, base.a) as Node;
      material.roughnessNode = rough;
    }
  }
  if (shore === "sand") {
    // Lit from above on both its sides: in the sea's mirror, past the waterline, the sheet's
    // underside shows, and tilted waves picked it up as black scales.
    material.normalNode = normalize(transformNormalToView(normalLocal)) as Node;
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
  if (translucent) {
    // Light through the leaves: a frond between the viewer and the sun glows a little with its color.
    const through = saturate(dot(normalize((positionWorld as Node).sub(cameraPosition)), land.sunWay));
    material.emissiveNode = (materialColor as Node).rgb.mul(land.sunLight).mul(through.mul(through).mul(translucent)) as Node;
  }
  material.outputNode = landOutput(source.alphaToCoverage, haze, glowing);
  return material;
}

const NO_CAP = { value: 1 };
const NO_CEILING = { value: 100 };
const NONE = { value: 0 };
const FULL = { value: 1 };
const NIGHT_CAP = { value: 0.011 };

/** Gives every mesh of a model its land material, once; in `region`, the shadows that fall on it (landShadows.ts). Meshes that share a material go on sharing it. */
export function dressLand(model: THREE.Object3D, haze: { value: THREE.Color }, options: LocalHazeOptions = {}, region?: LandRegion) {
  const all: LandHaze = { haze, cap: NO_CAP, ceiling: NO_CEILING, silhouette: NONE, night: FULL, floor: NONE, nightCap: NIGHT_CAP, chroma: FULL };
  for (const key of Object.keys(options) as Array<keyof LocalHazeOptions>) if (options[key]) all[key] = options[key];
  const made = new Map<THREE.Material, THREE.Material>();
  model.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.dressed) return;
    mesh.userData.dressed = true;
    if (region) {
      mesh.userData.landRegion = region;
      mesh.receiveShadow = true;
    }
    const source = mesh.material as THREE.MeshStandardMaterial;
    if (!made.has(source)) made.set(source, dress(source, all));
    mesh.material = made.get(source)!;
  });
}
