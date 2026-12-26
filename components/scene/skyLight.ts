import * as THREE from "three/webgpu";
import { acos, asin, atan, cameraPosition, clamp, cos, dot, exp, float, floor, Fn, fract, If, int, length, max, min, mix, normalize, positionWorld, pow, sin, smoothstep, sqrt, step, sub, texture, textureLoad, ivec2, uniform, uniformArray, uv, vec2, vec3, vec4 } from "three/tsl";
import { daylightOf, seasonColors } from "./sceneFrame";
import { atmosphere, HAZE_RING, hazeMeasure, skyBehind } from "./atmosphere";
import type { SceneSnapshot } from "./timeUtils";
import type { Weather } from "./weather";
import { Air } from "./air";
import { breeze } from "./breeze";
import { Clouds, cloudsAt, fineCloudsAt } from "./clouds";
import { motionPrefs } from "./motionPrefs";
import { luma, noise as smooth, type Node } from "./nodes";
import { pass, type Pass } from "./pass";

// The sky, written once as a function of a direction: the dome draws it, the sea
// reflects it, the land is lit by it, and the haze takes its color from it. By day,
// the light in a real atmosphere (air.ts); over it the live scene's own clouds, cloud
// decks, fog and night (OceanScene.tsx, patchSky).
//
// The air's light is relative to the sun's. `gain` brings it into the units the land's
// lights were tuned in, with the realistic-ocean example's exposure: a camera's, open
// for the light there is, but not fully, so a sunset stays darker than noon.

const EXPOSURE = 3.4;
/** By day the picture opens up more: at noon the example's own exposure is a moody, dark blue. */
const DAY_LIFT = 2.6;
/** How far the exposure follows the light, and the least light it opens up for (night stays night). */
const ADAPTATION = 1 / 3;
const DARKEST = 0.0016;
/** And through dusk and dawn, when the eye opens up faster than a camera. */
const DUSK_LIFT = 2.2;
/** The moon's own brightness on screen, at most (times the exposure). */
const MOON_BRIGHTEST = 1.1;

const u = {
  sun: uniform(new THREE.Vector3(0, 1, 0)),
  gain: uniform(6),
  /** The sun's light through the air, in the scene's units. */
  light: uniform(new THREE.Vector3()),
  /** The season's color for the sky around the sun (season.ts), and how much of it at the sun's height. */
  season: uniform(new THREE.Vector3(1, 1, 1)),
  golden: uniform(0),
  /** The sun behind a deck: how much of its disc is hidden, and how much shows as a pale one. */
  veil: uniform(0),
  pale: uniform(0),
  coverage: uniform(0),
  elevation: uniform(0.5),
  overcast: uniform(0),
  moonOnClouds: uniform(0),
  fog: uniform(0),
  fogTop: uniform(0.05),
  dome: uniform(0),
  /** 0 by day … 1 at night; and through dusk and dawn. */
  night: uniform(0),
  dusk: uniform(0),
  /** The moon: where, which way is up on it, its light through the air, and how much it lights the sky. */
  moon: uniform(new THREE.Vector3(0, 1, 0)),
  moonAcross: uniform(new THREE.Vector3(1, 0, 0)),
  moonUp: uniform(new THREE.Vector3(0, 0, 1)),
  moonLight: uniform(new THREE.Vector3()),
  moonlit: uniform(0),
  storm: uniform(0),
  /** The storm's lightning: how bright, and toward where it strikes. */
  flash: uniform(0),
  strike: uniform(new THREE.Vector3(0, 1, 0)),
  /** Rain hanging from the clouds far off: how much, and how far the wind has swept it. */
  shafts: uniform(0),
  sweep: uniform(0),
  aurora: uniform(0),
  auroraClock: uniform(0),
  /** Toward the pole the aurora stands over. */
  pole: uniform(new THREE.Vector3(-1, 0, 0)),
  rainbow: uniform(0),
};
/** What the frame sets directly (world.ts). */
export const skyLights = { aurora: u.aurora, auroraClock: u.auroraClock, pole: u.pole, rainbow: u.rainbow, flash: u.flash, strike: u.strike, shafts: u.shafts, sweep: u.sweep, night: u.night };

const ring: Node = uniformArray(atmosphere.uHazeRing.value.map((c) => new THREE.Vector3(c.r, c.g, c.b)));

/** The horizon's color toward a direction (atmosphere.ts, the haze ring). */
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

/** How the clouds fade at the horizon, where there's more air than cloud. */
const cloudHorizon = (direction: Node): Node => smoothstep(float(0), u.elevation.mul(0.06).add(0.03), direction.y);

/** How much a cloud hides what's behind it in a direction: the stars, a shooting star. A thin veil dims a star a lot. */
export const cloudCover: Node = Fn(([direction]: Node[]) => {
  const cover = float(0).toVar();
  If(direction.y.greaterThan(0.0001).and(u.coverage.greaterThan(0)), () => {
    cover.assign(clamp(sqrt(cloudsAt(direction).w).mul(cloudHorizon(direction)).mul(1.1), 0, 1));
  });
  return cover;
});

/** The moon is drawn a little larger than it is (0.27° across its half): small as the sun, and its phase still reads. */
const MOON_RADIUS = 0.0062;

/** The moon's face, a sphere lit from where the sun really is, its seas darker; and the glow of the air around it. */
const moonAt = (direction: Node): Node => {
  const from = direction.sub(u.moon).toVar();
  const apart = length(from).toVar();
  const x = dot(from, u.moonAcross).div(MOON_RADIUS).toVar();
  const y = dot(from, u.moonUp).div(MOON_RADIUS).toVar();
  const toward = max(x.mul(x).add(y.mul(y)).oneMinus(), 0).sqrt();
  const surface = u.moonAcross.mul(x).add(u.moonUp.mul(y)).sub(u.moon.mul(toward));
  const lit = smoothstep(-0.03, 0.16, dot(surface, u.sun)).toVar();
  // Its seas: soft blots, their edges wandering, set askew so no grid shows.
  const face2 = vec2(x.mul(0.8).add(y.mul(0.6)), y.mul(0.8).sub(x.mul(0.6))).toVar();
  const wander = vec2(smooth(face2.mul(2.3).add(5.2)), smooth(face2.mul(2.3).add(17.9))).sub(0.5).mul(0.9);
  const blot = face2.add(wander).toVar();
  const seas = smoothstep(0.36, 0.72, smooth(blot.mul(1.5).add(3.1)).mul(0.6).add(smooth(blot.mul(3.7).add(9.7)).mul(0.28)).add(smooth(blot.mul(9.1).add(1.3)).mul(0.12)));
  const face = lit.mul(seas.mul(-0.38).add(1)).add(0.012);
  const disc = clamp(float(MOON_RADIUS).sub(apart).div(MOON_RADIUS * 0.12), 0, 1);
  const glow = exp(apart.div(-0.011)).mul(0.05).add(exp(apart.div(-0.05)).mul(0.012)).mul(u.moonlit);
  return u.moonLight.mul(face.mul(disc).add(glow)).mul(step(0, dot(direction, u.moon)));
};

/**
 * Winter's aurora: curtains of green light low over the pole, violet toward their
 * tops, folding and rippling slowly, with fine rays running up them.
 */
const auroraAt = (direction: Node): Node => {
  const flat = direction.xz.div(max(length(direction.xz), 1e-4)).toVar();
  const pole = u.pole;
  const around = atan(flat.x.mul(pole.z).sub(flat.y.mul(pole.x)), flat.x.mul(pole.x).add(flat.y.mul(pole.z)));
  // Across: 80° to each side of the pole. Up: from 5° to 52° above the horizon.
  const across = around.div((160 * Math.PI) / 180).add(0.5).toVar();
  const up = asin(clamp(direction.y, -1, 1)).mul(180 / Math.PI).sub(5).div(47).toVar();
  const curtain = (shiftX: number, shiftY: number, offset: number, pace: number) => {
    const t = u.auroraClock.mul(pace).toVar();
    const x = across.add(shiftX).toVar();
    const fold = smooth(vec2(x.mul(5).add(offset), t.mul(0.07))).mul(0.6).add(smooth(vec2(x.mul(13).sub(offset), t.mul(0.11))).mul(0.4)).toVar();
    const above = up.add(shiftY).sub(fold.mul(0.32).add(0.08)).toVar();
    const rays = smooth(vec2(x.mul(90).add(offset * 7).add(t.mul(0.25)), t.mul(0.15))).mul(0.55).add(0.45);
    const pulse = smooth(vec2(x.mul(2.5).sub(t.mul(0.05)), offset)).mul(0.35).add(0.65);
    return smoothstep(-0.025, 0.02, above).mul(exp(max(above, 0).mul(fold.mul(2).add(3.2)).negate())).mul(rays).mul(pulse);
  };
  const light = curtain(0, 0, 0, 1).add(curtain(0.07, 0.06, 3.7, 0.8).mul(0.6));
  const tint = mix(vec3(0.1, 1, 0.45), vec3(0.5, 0.16, 0.85), smoothstep(0.25, 0.75, up));
  const ends = smoothstep(0, 0.2, across).mul(smoothstep(0.8, 1, across).oneMinus());
  return tint.mul(light).mul(ends).mul(smoothstep(0, 0.06, direction.y)).mul(smoothstep(0.85, 1.05, up).oneMinus());
};

/** One bow, 40–42° around the point opposite the sun, violet inside and red outside, the sky a little brighter within. */
const rainbowAt = (direction: Node): Node => {
  const angle = acos(clamp(dot(direction, u.sun).negate(), -1, 1)).mul(180 / Math.PI).toVar();
  const p = angle.sub(40.4).div(2).toVar();
  const t = clamp(p, 0, 1).toVar();
  const spectrum = vec3(
    smoothstep(0.45, 0.85, t).add(smoothstep(0, 0.2, t).oneMinus().mul(0.3)),
    smoothstep(0.12, 0.42, t).mul(smoothstep(0.6, 0.88, t).oneMinus()),
    smoothstep(0.25, 0.55, t).oneMinus()
  ).mul(0.85).add(0.15);
  const band = smoothstep(-0.18, 0.15, p).mul(smoothstep(0.85, 1.18, p).oneMinus());
  return spectrum.mul(band).add(smoothstep(25, 40.4, angle).oneMinus().mul(0.16)).mul(smoothstep(0, 0.08, direction.y));
};

/** Lightning in the clouds: brightest where it strikes, fading around it, more through the thin places. */
const flashAt = (direction: Node, thick: Node, billow: Node): Node => {
  const apart = acos(clamp(dot(direction, u.strike), -1, 1)).toVar();
  const around = exp(apart.mul(apart).mul(-14)).mul(2.6).add(exp(apart.mul(-2.4)).mul(0.5)).add(0.05);
  // The eye, used to the dark, takes it harder at night.
  return vec3(0.74, 0.84, 1).mul(u.flash).mul(u.night.mul(1.6).add(1)).mul(around).mul(mix(float(1.2), float(0.75), thick)).mul(mix(float(0.22), float(1.75), billow));
};

/** Curtains of rain under the clouds, far off: how much of the sky behind them they take. */
const shaftsAt = (direction: Node): Node => {
  const flat = normalize(direction.xz.add(vec2(1e-5, 0))).add(direction.y.mul(0.22)).toVar();
  const wide = smoothstep(0.32, 0.8, smooth(flat.mul(3.3).add(u.sweep)));
  const fine = smooth(flat.mul(17).add(u.sweep.mul(1.6))).mul(0.6).add(smooth(flat.mul(41).sub(u.sweep)).mul(0.4));
  // They end in the mist over the sea, higher than the land stands.
  const hangs = smoothstep(0.42, 0.14, direction.y).mul(smoothstep(0.035, 0.13, direction.y));
  return wide.mul(fine.mul(0.75).add(0.45)).mul(hangs).mul(u.shafts);
};

/** The sky's light from a direction. `disc`: with the sun's disc; `fogged`: with the weather's fog at the horizon. */
function skyFunction(air: Air, { disc, fogged, lights = 0 }: { disc: boolean; fogged: boolean; lights?: number }): Node {
  return Fn(([direction]: Node[]) => {
    const found = air.sample(direction, u.sun).toVar();
    const Fex = vec3(found.a).toVar();
    const day = found.rgb.mul(u.gain).toVar();
    const cosTheta = dot(direction, u.sun).toVar();
    // Through dusk and dawn the last light is all red: softened toward rose and amber, as the eye sees it.
    const low = smoothstep(0.02, 0.4, direction.y).oneMinus();
    day.assign(mix(day, mix(vec3(1.05, 0.98, 1.06), vec3(1.5, 0.95, 0.62), low).mul(luma(day)), u.dusk.mul(0.72)));

    // The season's color, as bright as the air's own: at the horizon and around the sun, more as it sets.
    const seasonal = day.mul(u.season).toVar();
    seasonal.mulAssign(luma(day).div(max(luma(seasonal), 1e-6)));
    day.assign(mix(day, seasonal, pow(u.golden, 2).mul(low.mul(0.55).add(pow(max(cosTheta, 0), 6).mul(0.45)))));

    // The night's own light: nearly black, so the constellations stand out, a little paler
    // toward the horizon, more under a moon; and the
    // blue hour, on the side away from the sun.
    const high = smoothstep(0, 0.55, direction.y).toVar();
    const L0 = mix(vec3(0.017, 0.026, 0.044), vec3(0.006, 0.01, 0.02), high).mul(u.night).mul(u.moonlit.mul(0.35).add(1)).toVar();
    L0.addAssign(mix(vec3(0.17, 0.25, 0.36), vec3(0.08, 0.15, 0.3), high).mul(u.dusk).mul(smoothstep(-0.4, 0.95, cosTheta).mul(-0.6).add(1)));

    // As bright as the buffer holds, all colors together: clipped one by one, a golden sun turned white.
    const brightest = max(u.light.x, max(u.light.y, max(u.light.z, 1e-6)));
    const sunDisc = disc ? u.light.mul(min(Air.disc(direction, u.sun), float(45000).div(brightest))).mul(pow(u.veil.oneMinus(), 4)).toVar() : vec3(0);
    const moon: Node = disc ? moonAt(direction).toVar() : vec3(0);
    const color = day.add(L0).add(sunDisc).add(moon).toVar();
    if (lights > 0) {
      If(u.aurora.greaterThan(0.004), () => {
        color.addAssign(auroraAt(direction).mul(u.aurora).mul(lights));
      });
    }
    const deckNoise = float(1).toVar();
    const thick = float(0.5).toVar();
    const billow = float(0.5).toVar();

    If(direction.y.greaterThan(0.0001).and(u.coverage.greaterThan(0)), () => {
      // What the light does in the clouds there (clouds.ts); the light itself is given here.
      const clouds: Node = (disc ? fineCloudsAt(direction) : cloudsAt(direction)).toVar();
      const alpha = clouds.w.mul(cloudHorizon(direction)).toVar();
      const inside = max(clouds.w, 1e-3).toVar();
      const lit = clouds.x.div(inside).toVar();
      const open = clouds.y.div(inside).toVar();
      // A deck isn't one grey: thicker and thinner places drift through it.
      // Under a storm the whole deck is thick: its underside heaves and hangs in folds.
      If(u.storm.greaterThan(0.01), () => {
        const place = direction.xz.div(direction.y.add(0.16)).toVar();
        place.addAssign(vec2(smooth(place.mul(1.3).add(u.sweep)), smooth(place.mul(1.3).add(41))).mul(0.9));
        billow.assign(smoothstep(0.24, 0.78, smooth(place.mul(1.9).add(u.sweep.mul(1.4))).mul(0.56).add(smooth(place.mul(4.7).sub(u.sweep)).mul(0.29)).add(smooth(place.mul(11)).mul(0.15))));
      });
      deckNoise.assign(mix(float(1), mix(float(0.66), float(1.28), billow), u.storm.mul(0.9)).mul(mix(mix(float(1.3), float(1.12), u.storm), mix(float(0.66), float(0.5), u.storm), clouds.z)));

      const sunColor = u.light.mul(mix(float(0.36), float(0.24), u.overcast)).toVar();
      const ambient = day.mul(0.8).add(vec3(luma(day)).mul(0.35)).add(L0.mul(0.5));
      // Toward the sun a cloud's thin edges shine: its light goes on, mostly, the way it was going.
      const silver = clamp(float(0.51).div(pow(sub(1.49, cosTheta.mul(1.4)), 1.5)), 0, 3);
      const cloud = ambient.mul(open).add(sunColor.mul(lit).mul(silver.mul(0.55).mul(sub(1.25, clouds.w)).add(0.86))).toVar();
      cloud.mulAssign(max(smoothstep(-0.08, 0.3, u.sun.y), 0.03));
      // At night: skyglow and moonlight on the clouds.
      cloud.addAssign(L0.mul(0.9).add(vec3(0.009, 0.011, 0.016)).mul(open.mul(0.6).add(lit.mul(u.moonOnClouds).mul(2)).add(0.3)).mul(u.night));
      thick.assign(clouds.z);
      cloud.addAssign(flashAt(direction, thick, billow));

      // The sun's disc is thousands of times brighter than a cloud: a tenth of it through a
      // cloud's edge was still a hard white ball.
      color.subAssign(sunDisc.mul(pow(alpha.oneMinus(), 3).oneMinus())).subAssign(moon.mul(alpha));
      color.assign(mix(color, mix(color, cloud, Fex), alpha));
    });

    if (lights === 1) {
      If(u.rainbow.greaterThan(0.004), () => {
        color.addAssign(rainbowAt(direction).mul(u.rainbow).mul(luma(day).add(0.25)));
      });
    }

    // An overcast sky: a grey of its own brightness, darkest at the horizon.
    // Its light is the sun's too, sifted through the deck, not only the blue sky's.
    const sifted = dot(u.light, vec3(0.2126, 0.7152, 0.0722)).mul(max(u.sun.y, 0)).mul(0.15);
    const luminance = dot(color, vec3(0.2126, 0.7152, 0.0722)).mul(mix(float(0.6), float(2.1), u.night)).add(sifted);
    const deck = mix(float(0.5), float(1), smoothstep(0, 0.45, direction.y));
    color.assign(mix(color, mix(vec3(0.95, 0.97, 1), vec3(0.76, 0.9, 0.88), u.storm).mul(luminance).mul(0.82).mul(deck).mul(deckNoise).add(flashAt(direction, thick, billow)), u.overcast));
    if (disc) {
      // Behind a deck the sun is a brighter place in it; under dry clouds, a pale disc too.
      If(u.veil.greaterThan(0.01), () => {
        const apart = length(direction.sub(u.sun)).toVar();
        const patch = exp(apart.mul(apart).div(-0.035)).mul(0.3).add(exp(apart.mul(apart).div(-0.0022)).mul(u.pale).mul(0.34));
        const ball = smoothstep(0.0135, 0.006, apart).mul(u.pale).mul(0.6);
        color.mulAssign(patch.add(ball).mul(mix(float(1.15), float(0.35), thick)).mul(u.veil).mul(u.storm.mul(-0.6).add(1)).mul(smoothstep(-0.02, 0.06, u.sun.y)).add(1));
      });
    }
    if (fogged) {
      color.assign(mix(color, hazeToward(direction), u.fog.mul(smoothstep(float(0), max(u.fogTop, 0.001), direction.y).oneMinus())));
      If(u.shafts.greaterThan(0.01), () => {
        color.mulAssign(shaftsAt(direction).mul(-0.38).add(1));
      });
    }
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
const NIGHT_COLOR = new THREE.Color("#0f141f");
const NIGHT_DOME: Node = vec3(NIGHT_COLOR.r, NIGHT_COLOR.g, NIGHT_COLOR.b);
/** Directions read back for the page: the haze ring (two heights each), the landmarks' own skies, the dome's average. */
const RING_READS = HAZE_RING * 2;
const BEHIND_READS = 8;
const DOME_READS = 32;
const READS = RING_READS + BEHIND_READS + DOME_READS;

export class SkyLight {
  readonly dome: THREE.Mesh;
  private readonly air = new Air();
  private readonly clouds = new Clouds();
  /** The sky as the eye sees it; as the sea mirrors it; as it lights things (its own horizon, no fog). */
  private readonly visible = skyFunction(this.air, { disc: true, fogged: true, lights: 1 });
  private readonly mirroredSky = skyFunction(this.air, { disc: false, fogged: true, lights: 0.6 });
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
  private readonly tinted = new THREE.Vector3();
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

  update(renderer: THREE.WebGPURenderer, scene: SceneSnapshot, sun: THREE.Vector3, moon: THREE.Vector3, dt: number, now: number, weather: Weather, dimming: number) {
    const { cloud, storm } = weather;
    u.storm.value = storm;
    u.sun.value.copy(sun);
    u.dusk.value = THREE.MathUtils.smoothstep(-scene.sunElev, -3, 2) * (1 - THREE.MathUtils.smoothstep(-scene.sunElev, 7, 13));
    this.air.update(renderer, sun.y);
    Air.sunlight(sun.y, this.direct);
    const luma = (v: THREE.Vector3) => v.x * 0.2126 + v.y * 0.7152 + v.z * 0.0722;
    const arriving = luma(this.direct) * Math.max(0, sun.y) + Math.PI * luma(this.skylight);
    const open = EXPOSURE * (1 + DAY_LIFT * THREE.MathUtils.smoothstep(scene.sunElev, 5, 34) + DUSK_LIFT * u.dusk.value) * Math.pow(Math.max(arriving, DARKEST), -ADAPTATION);
    // The weather's own dimming (weather.ts) stays; the rest of the live scene's exposure is undone.
    u.gain.value = (open * 0.6) / Math.max(0.02, scene.exposure / dimming);
    // The season's color in the sun's light, as bright as before.
    u.golden.value = seasonColors.strength;
    u.season.value.copy(seasonColors.sun);
    this.tinted.copy(this.direct).multiply(seasonColors.sun);
    this.tinted.multiplyScalar(luma(this.direct) / Math.max(luma(this.tinted), 1e-6));
    u.light.value.copy(this.direct).lerp(this.tinted, seasonColors.strength).multiplyScalar(u.gain.value);
    u.veil.value = THREE.MathUtils.smoothstep(cloud, 0.5, 0.88);
    u.pale.value = 1 - Math.min(1, 2.6 * weather.rain + 1.3 * weather.snow + storm + weather.hail + 0.5 * weather.fog);
    u.coverage.value = scene.cloudCoverage;
    u.elevation.value = scene.cloudElevation;
    u.overcast.value = scene.overcast;
    u.night.value = 1 - THREE.MathUtils.smoothstep(scene.sunElev, -13, -3);
    this.placeMoon(scene, moon);
    u.moonOnClouds.value = THREE.MathUtils.smoothstep(scene.moonElev, -1, 8) * scene.moonFraction;
    u.fog.value = atmosphere.uSkyFog.value;
    u.fogTop.value = atmosphere.uSkyFogTop.value;
    u.dome.value = THREE.MathUtils.smoothstep(1 - daylightOf(scene), 0.15, 0.85) * 0.95;
    atmosphere.uHazeRing.value.forEach((color, i) => (ring.array[i] as THREE.Vector3).set(color.r, color.g, color.b));

    // The sun's light on things, once the clouds have had their share.
    // Clouds lit from inside by lightning light everything under them.
    this.sunlight.value.copy(u.light.value).multiplyScalar(1 - 0.97 * THREE.MathUtils.smoothstep(cloud, 0.4, 0.95));

    const target = renderer.getRenderTarget();
    // Lit by the sun until it's well down, then by the moon. High up, the wind blows harder.
    const { strength, x, z } = breeze;
    const pace = (10 + 52 * strength) * (motionPrefs.reduced ? 0.3 : 1);
    this.clouds.update(renderer, dt, cloud, scene.sunElev > -8 || moon.y < 0.05 ? sun : moon, x * pace, z * pace);
    renderer.setRenderTarget(this.reflected);
    this.drawReflected.render(renderer);
    // The land's light and the haze: only when the sky changes, eight times a second at most.
    const step = (value: number, size: number) => Math.round(value / size);
    const key = [step(scene.sunElev, 0.25), step(scene.sunAz, 0.25), Math.round(Math.log(u.gain.value) * 40), step(u.season.value.x, 0.05), step(u.season.value.z, 0.1), step(u.night.value, 0.04), step(u.moonlit.value, 0.05), step(u.dusk.value, 0.05), step(scene.cloudCoverage, 0.03), step(scene.overcast, 0.03), skyBehind.length].join("|");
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

  /** The moon where it is, lit as brightly as sunlit rock is, through the same air as the sun: gold as it rises. */
  private placeMoon(scene: SceneSnapshot, moon: THREE.Vector3) {
    u.moon.value.copy(moon);
    u.moonAcross.value.set(-moon.z, 0, moon.x).normalize();
    u.moonUp.value.crossVectors(u.moonAcross.value, moon).normalize();
    const up = THREE.MathUtils.smoothstep(scene.moonElev, -0.6, 0.6);
    // By night the picture opens up: the moon is held under white, so its seas and its phase show.
    const bright = Math.min(0.05 * u.gain.value, MOON_BRIGHTEST / Math.max(0.05, scene.exposure));
    Air.sunlight(moon.y, u.moonLight.value).multiplyScalar(bright * up * 1.25);
    u.moonlit.value = up * scene.moonFraction * u.night.value;
  }

  /** Its passes, the air's and the clouds', to compile ahead. */
  passes(): Pass[] {
    return [...this.air.passes(), ...this.clouds.passes(), [this.drawReflected, this.reflected], [this.drawEnvironment, this.environment], [this.drawProbe, this.probe]];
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
    this.clouds.dispose();
    for (const made of [this.environment, this.reflected, this.probe, this.directions]) made.dispose();
    for (const quad of [this.drawReflected, this.drawEnvironment, this.drawProbe]) (quad.material as THREE.Material).dispose();
    this.dome.geometry.dispose();
    (this.dome.material as THREE.Material).dispose();
  }
}
