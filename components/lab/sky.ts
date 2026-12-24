import * as THREE from "three/webgpu";
import { asin, atan, cameraPosition, clamp, cos, dot, exp, float, floor, Fn, fract, If, int, Loop, max, min, mix, normalize, positionWorld, pow, sin, smoothstep, sub, texture, textureLoad, ivec2, uniform, uniformArray, uv, vec2, vec3, vec4 } from "three/tsl";
import { daylightOf } from "../scene/sceneFrame";
import { atmosphere, HAZE_RING, hazeMeasure, skyBehind } from "../scene/atmosphere";
import type { SceneSnapshot } from "../scene/timeUtils";
import { Air } from "./air";
import { pass } from "./waves";

// The sky, written once as a function of a direction: the dome draws it, the sea
// reflects it, the land is lit by it, and the haze takes its color from it. By day,
// the light in a real atmosphere (air.ts); over it the live scene's own clouds, cloud
// decks, fog and night (OceanScene.tsx, patchSky).
//
// The air's light is relative to the sun's. `gain` brings it into the units the land's
// lights were tuned in, with the realistic-ocean example's exposure: a camera's, open
// for the light there is, but not fully, so a sunset stays darker than noon.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;

const EXPOSURE = 3.4;
/** By day the picture opens up more: at noon the example's own exposure is a moody, dark blue. */
const DAY_LIFT = 0.95;
/** How far the exposure follows the light, and the least light it opens up for (night stays night). */
const ADAPTATION = 1 / 3;
const DARKEST = 0.0016;

const u = {
  sun: uniform(new THREE.Vector3(0, 1, 0)),
  gain: uniform(6),
  /** The sun's light through the air, in the scene's units. */
  light: uniform(new THREE.Vector3()),
  time: uniform(0),
  cloudScale: uniform(0),
  cloudSpeed: uniform(0),
  coverage: uniform(0),
  density: uniform(0),
  elevation: uniform(0.5),
  overcast: uniform(0),
  moonOnClouds: uniform(0),
  fog: uniform(0),
  fogTop: uniform(0.05),
  dome: uniform(0),
};

const ring: Node = uniformArray(atmosphere.uHazeRing.value.map((c) => new THREE.Vector3(c.r, c.g, c.b)));

/** The horizon's color toward a direction (atmosphere.ts, HAZE_RING_GLSL). */
export const hazeToward: Node = Fn(([direction]: Node[]) => {
  const turn = fract(atan(direction.z, direction.x).div(Math.PI * 2).add(1)).mul(HAZE_RING).toVar();
  const i = int(floor(turn)).toVar();
  const t = fract(turn).toVar();
  const t2 = t.mul(t).toVar();
  const t3 = t2.mul(t).toVar();
  const at = (offset: number) => ring.element(i.add(offset).mod(HAZE_RING));
  return at(HAZE_RING - 1)
    .mul(pow(t.oneMinus(), 3).div(6))
    .add(at(0).mul(t3.mul(3).sub(t2.mul(6)).add(4).div(6)))
    .add(at(1).mul(t3.mul(-3).add(t2.mul(3)).add(t.mul(3)).add(1).div(6)))
    .add(at(2).mul(t3.div(6)));
});

const gradient: Node = Fn(([i]: Node[]) => {
  const p: Node = (fract(i.xyx.mul(vec3(0.1031, 0.103, 0.0973))) as Node).toVar();
  p.addAssign(dot(p, p.yzx.add(33.33)));
  return fract(p.xx.add(p.yz).mul(p.zy)).mul(2).sub(1);
});

const noise: Node = Fn(([p]: Node[]) => {
  const i = floor(p).toVar();
  const f: Node = (fract(p) as Node).toVar();
  const w = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar();
  const corner = (x: number, y: number) => dot(gradient(i.add(vec2(x, y))), f.sub(vec2(x, y)));
  return mix(mix(corner(0, 0), corner(1, 0), w.x), mix(corner(0, 1), corner(1, 1), w.x), w.y).mul(1.6);
});

const fbm: Node = Fn(([position, drift]: Node[]) => {
  const p = vec2(position).toVar();
  const result = float(0).toVar();
  const amplitude = float(1).toVar();
  Loop(4, () => {
    result.addAssign(amplitude.mul(noise(p)));
    amplitude.mulAssign(0.5);
    p.assign(p.mul(2).add(drift));
  });
  return result;
});

/** The sky's light from a direction. `disc`: with the sun's disc; `fogged`: with the weather's fog at the horizon. */
function skyFunction(air: Air, { disc, fogged }: { disc: boolean; fogged: boolean }): Node {
  return Fn(([direction]: Node[]) => {
    const found = air.sample(direction, u.sun).toVar();
    const Fex = vec3(found.a).toVar();
    const day = found.rgb.mul(u.gain).toVar();
    const cosTheta = dot(direction, u.sun).toVar();

    // The night's own light: a dark blue, brighter at dusk and dawn away from the sun.
    const L0 = vec3(0.3, 0.45, 0.95).mul(0.08).toVar();
    const dusk = smoothstep(-0.19, -0.03, u.sun.y).mul(smoothstep(-0.01, 0.06, u.sun.y).oneMinus());
    L0.mulAssign(dusk.mul(10).mul(smoothstep(-0.5, 0.3, cosTheta).oneMinus()).add(1));

    // As bright as the buffer holds, all colors together: clipped one by one, a golden sun turned white.
    const brightest = max(u.light.x, max(u.light.y, max(u.light.z, 1e-6)));
    const sunDisc = disc ? u.light.mul(min(Air.disc(direction, u.sun), float(45000).div(brightest))).toVar() : vec3(0);
    const color = day.add(L0.mul(0.04)).add(sunDisc).add(vec3(0, 0.0003, 0.00075)).toVar();

    If(direction.y.greaterThan(0.0001).and(u.coverage.greaterThan(0)), () => {
      const at = direction.xz.div(direction.y.mul(mix(float(1), float(0.1), u.elevation))).mul(u.cloudScale).add(u.time.mul(u.cloudSpeed)).toVar();
      const evolve = u.time.mul(u.cloudSpeed).mul(300);
      const thickness = clamp(fbm(at.mul(1000), vec2(evolve)).mul(0.7).add(0.5), 0, 1).toVar();
      const region = noise(at.mul(300)).mul(0.37).add(0.5);
      const threshold = clamp(u.coverage.add(region.sub(0.5).mul(0.6)), 0, 1).oneMinus().toVar();
      const horizonFade = smoothstep(float(0), u.elevation.mul(0.06).add(0.03), direction.y).toVar();
      const mask = smoothstep(threshold, threshold.add(0.3), thickness).mul(horizonFade).toVar();

      const sunColor = u.light.mul(0.28).toVar();
      const ambient = day.add(vec3(0, 0.0003, 0.00075));
      const depth = max(0, thickness.sub(threshold)).toVar();
      const beer = exp(depth.mul(-4)).toVar();
      const shade = mix(float(0.45), float(1), clamp(beer.mul(sub(1, beer.mul(beer))).mul(2.6), 0, 1)).toVar();
      const silver = clamp(float(0.51).div(pow(sub(1.49, cosTheta.mul(1.4)), 1.5)), 0, 3);
      const edge = mask.mul(mask.oneMinus()).mul(4);
      const cloud = ambient.add(sunColor.mul(shade)).add(sunColor.mul(silver).mul(edge).mul(0.6)).toVar();
      cloud.mulAssign(max(smoothstep(-0.08, 0.3, u.sun.y), 0.03));
      // At night: skyglow and moonlight on the clouds.
      const night = smoothstep(-0.12, -0.02, u.sun.y).oneMinus();
      cloud.addAssign(color.mul(1.8).add(vec3(0.024, 0.028, 0.036)).mul(u.moonOnClouds.mul(2).add(1)).mul(night).mul(shade));

      const alpha = exp(depth.mul(u.density).mul(-12)).oneMinus().mul(horizonFade).toVar();
      color.subAssign(L0.mul(0.04).add(sunDisc).mul(alpha));
      color.assign(mix(color, mix(color, cloud, Fex), alpha));
    });

    // An overcast sky: a grey of its own brightness, darkest at the horizon.
    // Its light is the sun's too, sifted through the deck, not only the blue sky's.
    const sifted = dot(u.light, vec3(0.2126, 0.7152, 0.0722)).mul(max(u.sun.y, 0)).mul(0.2);
    const luminance = dot(color, vec3(0.2126, 0.7152, 0.0722)).mul(0.6).add(sifted);
    const deck = mix(float(0.5), float(1), smoothstep(0, 0.45, direction.y));
    color.assign(mix(color, vec3(0.95, 0.97, 1).mul(luminance).mul(0.82).mul(deck), u.overcast));
    if (fogged) color.assign(mix(color, hazeToward(direction), u.fog.mul(smoothstep(float(0), max(u.fogTop, 0.001), direction.y).oneMinus())));
    return max(color, vec3(0));
  });
}

/** A direction for a place on a latitude and longitude map, and back (three's equirectangular convention). */
const mapDirection = (at: Node): Node => {
  const around = at.x.sub(0.5).mul(Math.PI * 2).toVar();
  const up = at.y.sub(0.5).mul(Math.PI).toVar();
  return vec3(cos(around).mul(cos(up)), sin(up), sin(around).mul(cos(up)));
};
const mapPlace = (direction: Node): Node => vec2(atan(direction.z, direction.x).div(Math.PI * 2).add(0.5), asin(clamp(direction.y, -1, 1)).div(Math.PI).add(0.5));

function skyMap(width: number, mips: boolean) {
  const made = new THREE.RenderTarget(width, width / 2, {
    type: THREE.HalfFloatType,
    minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    depthBuffer: false,
    generateMipmaps: mips,
  });
  return made;
}

const REFLECTED_WIDTH = 512;
const NIGHT_COLOR = new THREE.Color("#1c2638");
const NIGHT_DOME: Node = vec3(NIGHT_COLOR.r, NIGHT_COLOR.g, NIGHT_COLOR.b);
/** Directions read back for the page: the haze ring (two heights each), the landmarks' own skies, the dome's average. */
const RING_READS = HAZE_RING * 2;
const BEHIND_READS = 8;
const DOME_READS = 32;
const READS = RING_READS + BEHIND_READS + DOME_READS;

export class SkyLight {
  readonly dome: THREE.Mesh;
  private readonly air = new Air();
  /** The sky as the eye sees it; as the sea mirrors it; as it lights things (its own horizon, no fog). */
  private readonly visible = skyFunction(this.air, { disc: true, fogged: true });
  private readonly mirroredSky = skyFunction(this.air, { disc: false, fogged: true });
  private readonly clearSky = skyFunction(this.air, { disc: false, fogged: false });
  /** Sunlight on a surface facing it, and the sky's light on a level one (over π), in the sky's own units. */
  readonly sunlight = uniform(new THREE.Vector3());
  readonly ambient = uniform(new THREE.Vector3(0.3, 0.4, 0.5));
  readonly sun = u.sun;
  readonly environment = skyMap(256, false);

  private readonly reflected = skyMap(REFLECTED_WIDTH, true);
  private readonly probe = new THREE.RenderTarget(READS, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  private readonly directions = new THREE.DataTexture(new Float32Array(READS * 4), READS, 1, THREE.RGBAFormat, THREE.FloatType);
  private readonly drawReflected = pass(Fn(() => {
    // Below the horizon, the sky mirrored: a blurred reflection never mixes in black.
    const direction: Node = mapDirection(uv() as Node).toVar();
    return (vec4 as Node)(this.mirroredSky(normalize(vec3(direction.x, direction.y.abs(), direction.z))), 1);
  })());
  private readonly drawEnvironment = pass(Fn(() => {
    const color = this.clearSky(mapDirection(uv() as Node));
    // Moonlit blue at night (OceanScene.tsx, createNightDome).
    return (vec4 as Node)(mix(color, NIGHT_DOME, u.dome), 1);
  })());
  private readonly drawProbe = pass(Fn(() => (vec4 as Node)(this.clearSky((textureLoad as Node)(this.directions, (ivec2 as Node)(floor((uv() as Node).mul(vec2(READS, 1))))).xyz), 1))());
  /** Straight from the sun and from the sky, relative to the sun's own light. */
  private readonly direct = new THREE.Vector3();
  private readonly skylight = new THREE.Vector3(0.03, 0.04, 0.06);
  private key = "";
  private builtAt = -Infinity;
  private reading = false;

  constructor() {
    const material = new THREE.NodeMaterial();
    material.side = THREE.BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.colorNode = Fn(() => (vec4 as Node)(this.visible(normalize((positionWorld as Node).sub(cameraPosition))), 1))();
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(9_000, 32, 24), material);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1000;
    this.environment.texture.mapping = THREE.EquirectangularReflectionMapping;
  }

  /** The sky in a direction as the sea mirrors it: `spread`, how far (radians) the light scatters. */
  mirrored(direction: Node, spread: Node): Node {
    const level = max(float(0), spread.mul(REFLECTED_WIDTH / (Math.PI * 2)).log2());
    return (texture(this.reflected.texture, mapPlace(direction)) as Node).level(level).rgb;
  }

  update(renderer: THREE.WebGPURenderer, scene: SceneSnapshot, sun: THREE.Vector3, time: number, now: number, cloud: number, dimming: number) {
    u.sun.value.copy(sun);
    u.time.value = time;
    this.air.update(renderer, sun.y);
    Air.sunlight(sun.y, this.direct);
    const luma = (v: THREE.Vector3) => v.x * 0.2126 + v.y * 0.7152 + v.z * 0.0722;
    const arriving = luma(this.direct) * Math.max(0, sun.y) + Math.PI * luma(this.skylight);
    const open = EXPOSURE * (1 + DAY_LIFT * THREE.MathUtils.smoothstep(scene.sunElev, 8, 42)) * Math.pow(Math.max(arriving, DARKEST), -ADAPTATION);
    // The weather's own dimming (weather.ts) stays; the rest of the live scene's exposure is undone.
    u.gain.value = (open * 0.6) / Math.max(0.02, scene.exposure / dimming);
    u.light.value.copy(this.direct).multiplyScalar(u.gain.value);
    u.cloudScale.value = scene.cloudScale;
    u.cloudSpeed.value = scene.cloudSpeed;
    u.coverage.value = scene.cloudCoverage;
    u.density.value = scene.cloudDensity;
    u.elevation.value = scene.cloudElevation;
    u.overcast.value = scene.overcast;
    u.moonOnClouds.value = THREE.MathUtils.smoothstep(scene.moonElev, -1, 8) * scene.moonFraction;
    u.fog.value = atmosphere.uSkyFog.value;
    u.fogTop.value = atmosphere.uSkyFogTop.value;
    u.dome.value = THREE.MathUtils.smoothstep(1 - daylightOf(scene), 0.15, 0.85) * 0.95;
    atmosphere.uHazeRing.value.forEach((color, i) => (ring.array[i] as THREE.Vector3).set(color.r, color.g, color.b));

    // The sun's light on things, once the clouds have had their share.
    this.sunlight.value.copy(u.light.value).multiplyScalar(1 - 0.97 * THREE.MathUtils.smoothstep(cloud, 0.2, 0.95));

    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(this.reflected);
    this.drawReflected.render(renderer);
    // The land's light and the haze: only when the sky changes, eight times a second at most.
    const step = (value: number, size: number) => Math.round(value / size);
    const key = [step(scene.sunElev, 0.25), step(scene.sunAz, 0.25), Math.round(Math.log(u.gain.value) * 40), step(scene.cloudCoverage, 0.03), step(scene.overcast, 0.03), skyBehind.length].join("|");
    if (key !== this.key && now - this.builtAt >= 0.125 && !this.reading) {
      this.key = key;
      this.builtAt = now;
      renderer.setRenderTarget(this.environment);
      this.drawEnvironment.render(renderer);
      this.environment.texture.needsPMREMUpdate = true;
      this.measure(renderer);
    }
    renderer.setRenderTarget(target);
  }

  private measure(renderer: THREE.WebGPURenderer) {
    const to = this.directions.image.data as Float32Array;
    const aim = (i: number, bearing: number, elevation: number) => {
      to.set([Math.cos(bearing) * Math.cos(elevation), Math.sin(elevation), Math.sin(bearing) * Math.cos(elevation), 0], i * 4);
    };
    const rad = THREE.MathUtils.degToRad;
    for (let i = 0; i < RING_READS; i++) aim(i, ((i % HAZE_RING) / HAZE_RING) * Math.PI * 2, rad(i < HAZE_RING ? 2 : 6));
    const behind = skyBehind.slice(0, BEHIND_READS / 2);
    behind.forEach((entry, i) => {
      aim(RING_READS + i * 2, entry.bearing, rad(entry.low));
      aim(RING_READS + i * 2 + 1, entry.bearing, rad(entry.high));
    });
    // Spread so that each counts the same for a level surface (cosine-weighted).
    for (let i = 0; i < DOME_READS; i++) aim(RING_READS + BEHIND_READS + i, i * 2.399963, Math.asin(Math.sqrt((i + 0.5) / DOME_READS)));
    this.directions.needsUpdate = true;
    renderer.setRenderTarget(this.probe);
    this.drawProbe.render(renderer);
    this.reading = true;
    const gain = u.gain.value;
    renderer
      .readRenderTargetPixelsAsync(this.probe, 0, 0, READS, 1)
      .then((raw) => {
        const half = raw as unknown as Uint16Array;
        const read = (i: number, channel: number) => THREE.DataUtils.fromHalfFloat(half[i * 4 + channel]);
        const average = (color: { setRGB: (r: number, g: number, b: number, space: THREE.ColorSpace) => unknown }, places: number[]) => {
          const mean = (channel: number) => places.reduce((sum, i) => sum + read(i, channel), 0) / places.length;
          color.setRGB(mean(0), mean(1), mean(2), THREE.LinearSRGBColorSpace);
        };
        atmosphere.uHazeRing.value.forEach((color, i) => average(color, [i, i + HAZE_RING]));
        average(atmosphere.uHazeColor.value, Array.from({ length: RING_READS }, (_, i) => i));
        behind.forEach((entry, i) => average(entry.color, [RING_READS + i * 2, RING_READS + i * 2 + 1]));
        const dome = new THREE.Color();
        average(dome, Array.from({ length: DOME_READS }, (_, i) => RING_READS + BEHIND_READS + i));
        this.ambient.value.set(dome.r, dome.g, dome.b);
        this.skylight.set(dome.r, dome.g, dome.b).divideScalar(gain);
        hazeMeasure.settled = true;
      })
      .catch((error) => console.warn("lab: the sky couldn't be read back", error))
      .finally(() => {
        this.reading = false;
      });
  }

  dispose() {
    this.air.dispose();
    for (const made of [this.environment, this.reflected, this.probe, this.directions]) made.dispose();
    for (const quad of [this.drawReflected, this.drawEnvironment, this.drawProbe]) (quad.material as THREE.Material).dispose();
    this.dome.geometry.dispose();
    (this.dome.material as THREE.Material).dispose();
  }
}
