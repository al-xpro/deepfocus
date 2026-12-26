import { createContext, useContext } from "react";
import * as THREE from "three/webgpu";
import { float, fog, positionView, uniform } from "three/tsl";
import { markLoad } from "../loadMarks";
import { getWind } from "../windPreference";
import { atmosphere, hazeFor, type HazeParams } from "./atmosphere";
import { breeze, stepBreeze } from "./breeze";
import { MAX_RINGS, rings, seaCurrent } from "./fx/waterPools";
import { hazeAt, land } from "./landMaterial";
import { castShadows, landShade, updateShadows, type LandRegion } from "./landShadows";
import { motionPrefs } from "./motionPrefs";
import { live, type Node } from "./nodes";
import { compilePasses } from "./pass";
import { Picture } from "./picture";
import { frozen, getFrameSnapshot, getSeason, getWeather, lightning, seasonal, seasonColors, summerLights, view } from "./sceneFrame";
import { sceneParams } from "./sceneParams";
import { publishSceneTone } from "./sceneTone";
import { SeaSurface } from "./sea/sea";
import { land as landNear } from "./sea/shelter";
import { SWELL_WAY } from "./sea/shore";
import { surf } from "./sea/shoreNodes";
import { Waves } from "./sea/waves";
import { auroraStrength, rainbowStrength } from "./skyLights";
import { SkyLight, skyLights } from "./skyLight";
import { vecFromSpherical } from "./timeUtils";

// The sky, the sea and the picture they make, moved on once a frame from the
// scene's own state: the time, the season, the weather, and the visitor's wind.

/** The sky's own layer: the camera sees it, the sea's mirror doesn't (it looks the sky up). */
export const SKY_LAYER = 1;
const MOONLIGHT = new THREE.Color(0xc7dbff);
/** The share of the sunlight that lights the land besides the scene's lights (the sun's disc, which the sky's map leaves out). */
const DISC_LIGHT = 0.3;
/** How dark the land's shadows are: the sky lights them too. */
const SHADOWS = 0.85;
const LOWEST = Math.sin(THREE.MathUtils.degToRad(4));
/** Seconds the rain's memory takes to fade once it stops, for the rainbow. */
const AFTER_RAIN = 110;

/** `?sun=elevation,azimuth` (degrees) sets the sun by hand, to compare pictures. */
const sunByHand = (() => {
  const given = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("sun");
  const [elevation, azimuth] = (given ?? "").split(",").map(Number);
  return given && Number.isFinite(elevation) && Number.isFinite(azimuth) ? { elevation, azimuth } : null;
})();

export class World {
  readonly sky = new SkyLight();
  readonly waves = new Waves(SWELL_WAY.clone());
  readonly sea = new SeaSurface(this.waves, this.sky);
  readonly sun = new THREE.DirectionalLight(0xffffff, DISC_LIGHT);
  /** The wind on the water now, 0 … 1: it follows the live wind or the visitor's slider, easing. */
  wind = getWind();

  private waits = 0;
  /** Its own passes (pass.ts) are compiled: nothing moves before. */
  private prepared = false;
  private preparing = false;
  private halfWaves = false;
  private held = 0;
  private even = false;
  private picture: Picture | null = null;
  private afterRain = 0;
  private readonly toSun = new THREE.Vector3();
  private readonly toMoon = new THREE.Vector3();
  private readonly shadowWay = new THREE.Vector3();
  private readonly moonlight = new THREE.Color();
  private readonly haze: HazeParams = { density: 0, mist: 0, seaFog: 0, skyFog: 0, skyFogTop: 0 };

  /** `land`: false on the open sea of the 404 page: no rocks and no beach, so no surf, no calm water around them and no frozen bay. */
  constructor(private readonly land = true) {
    // Out of the sea's mirror: in it, the sun's disc is a few pixels wide and thousands of times
    // brighter than the rest, and the sun's path flickered as the view turned.
    this.sky.dome.layers.set(SKY_LAYER);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow, { shadowNode: landShade });
  }

  attach(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera) {
    camera.layers.enable(SKY_LAYER);
    // On WebGL three makes an image's smaller levels before it's resolved its samples: with
    // more than one, the mirror's blurred levels were a frame old.
    if ("isWebGLBackend" in renderer.backend) this.sea.mirrorSamples(0);
    this.sea.mirrorOnly(camera, 0);
    scene.environment = this.sky.environment.texture;
    // The air between the eye and everything that isn't the land (landMaterial.ts has its own).
    const color = uniform(atmosphere.uHazeColor.value) as Node;
    scene.fogNode = fog(color, hazeAt((positionView as Node).z.negate(), land.density, live(atmosphere.uMist)).mul(float(1)));
    if (process.env.NODE_ENV !== "production") Object.assign(window, { world: this, sceneCamera: camera });
    return () => {
      scene.environment = null;
      scene.fogNode = null;
    };
  }

  /** Every other frame, on a device that can't keep up (quality.ts). */
  moveWaves(everyOther: boolean) {
    this.halfWaves = everyOther;
  }

  private prepare(renderer: THREE.WebGPURenderer) {
    if (this.preparing) return;
    this.preparing = true;
    markLoad("passes");
    const passes = [...this.sky.passes(), ...this.waves.passes(), ...this.pictureOf(renderer).passes()];
    void compilePasses(renderer, passes)
      .catch((error) => console.warn("The scene's passes couldn't be compiled ahead", error))
      .then(() => {
        this.prepared = true;
        markLoad("prepared");
      });
  }

  /** Draws nothing for this many frames (softwareGpu.ts). */
  wait(frames: number) {
    this.waits = frames;
  }

  update(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, delta: number, now: number) {
    if (this.waits > 0) {
      this.waits--;
      return;
    }
    if (!this.prepared) {
      this.prepare(renderer);
      return;
    }
    const scene = getFrameSnapshot();
    const weather = getWeather();
    const dt = Math.min(delta, 0.1);
    vecFromSpherical(scene.sunElev, scene.sunAz, this.toSun);
    if (sunByHand) {
      const [e, a] = [sunByHand.elevation, sunByHand.azimuth].map(THREE.MathUtils.degToRad);
      this.toSun.set(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a));
    }
    vecFromSpherical(scene.moonElev, scene.moonAz, this.toMoon);

    const haze = hazeFor(weather, this.haze, summerLights.heat);
    atmosphere.uSeaFog.value = haze.seaFog;
    atmosphere.uMist.value = haze.mist;
    atmosphere.uSkyFog.value = haze.skyFog;
    atmosphere.uSkyFogTop.value = haze.skyFogTop;
    atmosphere.uHeat.value = summerLights.heat;
    atmosphere.uHeatClock.value += dt * (motionPrefs.reduced ? 0.25 : 1);
    land.density.value = haze.density;
    land.exposure.value = scene.exposure;
    land.wind.value = this.wind * (motionPrefs.reduced ? 0.25 : 1);
    land.sunWay.value.copy(this.toSun);
    land.clock.value = now;

    this.updateLights(dt);
    stepBreeze(dt, now, this.wind, motionPrefs.reduced);
    const { cloud, rain, snow, storm, hail } = weather;
    const grey = THREE.MathUtils.smoothstep(cloud, 0.5, 1);
    this.sky.update(renderer, scene, this.toSun, this.toMoon, dt, now, weather, 1 - 0.28 * grey - 0.1 * rain - 0.14 * snow - 0.2 * storm - 0.12 * hail);
    // The sun as the land's lights have it, never quite level (SceneEncounters.tsx).
    this.shadowWay.copy(this.toSun);
    this.shadowWay.y = Math.max(this.shadowWay.y, LOWEST);
    this.shadowWay.normalize();
    updateShadows(renderer, this.shadowWay, SHADOWS * THREE.MathUtils.smoothstep(scene.sunElev, -1.5, 3) * (1 - THREE.MathUtils.smoothstep(cloud, 0.45, 0.85)), dt);
    // The wind is live or the visitor's own (windPreference.ts), whatever the weather; it rises and falls, never jumps.
    this.wind += (getWind() - this.wind) * (1 - Math.exp(-dt * 1.6));
    surf.clock.value += dt * (motionPrefs.reduced ? 0.5 : 1);
    surf.grey.value = grey;
    surf.power.value = (0.16 + 0.84 * Math.pow(this.wind, 1.2)) * (1 - 0.9 * frozen.ice) * (this.land ? 1 : 0);
    landNear.value = this.land ? 1 : 0;
    this.waves.eye.value.set(camera.position.x, camera.position.z);
    // On a device that can't keep up (quality.ts), the waves move every other frame, twice as far.
    this.held += Math.min(delta, 1 / 20);
    this.even = !this.even;
    if (!this.halfWaves || this.even) {
      this.waves.update(renderer, this.held * (motionPrefs.reduced ? 0.5 : 1), this.wind);
      this.held = 0;
    }

    // The glitter: the sun's while it's up, then the moon's.
    const { sea, sky, sun } = this;
    if (scene.sunElev > -1.2 || sunByHand) {
      sea.toLight.value.copy(this.toSun);
      sea.light.value.copy(sky.sunlight.value);
    } else {
      const up = THREE.MathUtils.smoothstep(scene.moonElev, -1, 4) * (0.2 + 0.8 * scene.moonFraction) * (1 - 0.95 * cloud);
      const { r, g, b } = this.moonlight.copy(MOONLIGHT).multiplyScalar(0.4 * up * THREE.MathUtils.smoothstep(-scene.sunElev, 1.2, 8));
      sea.toLight.value.copy(this.toMoon);
      sea.light.value.set(r, g, b);
    }
    land.sunLight.value.copy(sky.sunlight.value);
    sea.season.value.copy(seasonColors.water);
    sea.seaFog.value = haze.seaFog;
    sea.mist.value = haze.mist;
    sea.lens.value = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    this.updateExtras(scene.exposure, now);

    sun.position.copy(this.toSun).multiplyScalar(300);
    sun.color.setRGB(sky.sunlight.value.x, sky.sunlight.value.y, sky.sunlight.value.z, THREE.LinearSRGBColorSpace);
    const { x, y, z } = sky.ambient.value;
    publishSceneTone(scene, (0.2126 * x + 0.7152 * y + 0.0722 * z) * scene.exposure, this.glareAhead(camera));
  }

  /** How much of the sun's path on the water is in the view, 0 … 1: for the text that lies over it. */
  private glareAhead(camera: THREE.PerspectiveCamera) {
    const { x, y, z } = this.toSun;
    if (y < -0.02) return 0;
    const { x: r, y: g, z: b } = this.sky.sunlight.value;
    const strong = THREE.MathUtils.smoothstep(0.2126 * r + 0.7152 * g + 0.0722 * b, 0.4, 4);
    // Between the way the view faces and the sun's, on the level; the path is wide, more so under a high sun.
    const apart = Math.abs(Math.atan2(Math.sin(view.bearing - Math.atan2(x, -z)), Math.cos(view.bearing - Math.atan2(x, -z))));
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) + 0.25 + 0.35 * y;
    return strong * (1 - THREE.MathUtils.smoothstep(apart, half - 0.2, half + 0.12)) * (1 - THREE.MathUtils.smoothstep(y, 0.86, 0.97));
  }

  /** The sky's rarer lights: when each shows is decided in skyLights.ts. */
  private updateLights(dt: number) {
    const scene = getFrameSnapshot();
    const { cloud, fog: mist, rain, storm } = getWeather();
    const latitude = sceneParams.location?.latitude ?? 40;
    skyLights.aurora.value = 0.5 * auroraStrength({ sunElev: scene.sunElev, winter: getSeason().name === "winter", cloud, fog: mist, latitude });
    skyLights.auroraClock.value += dt * (motionPrefs.reduced ? 0.2 : 1);
    vecFromSpherical(0, latitude >= 0 ? 0 : 180, skyLights.pole.value);
    const raining = THREE.MathUtils.smoothstep(rain, 0.05, 0.25);
    this.afterRain = Math.max(raining, this.afterRain - dt / AFTER_RAIN);
    skyLights.rainbow.value = 0.45 * rainbowStrength({ afterRain: this.afterRain, cloud, fog: mist, sunElev: scene.sunElev });
    skyLights.flash.value = lightning.flash * lightning.near;
    skyLights.strike.value.copy(lightning.way);
    skyLights.shafts.value = Math.min(1, storm + 0.45 * THREE.MathUtils.smoothstep(rain, 0.15, 0.5));
    skyLights.sweep.value = breeze.carried / 5200;
    this.sea.storm.value = storm;
  }

  /** What lies on the water: rings from splashes, rain, ice, summer's foam and plankton. */
  private updateExtras(exposure: number, now: number) {
    const { extras } = this.sea;
    const weather = getWeather();
    let ringing = 0;
    for (let i = 0; i < MAX_RINGS; i++) {
      const t = rings.life[i] > 0 ? rings.age[i] / rings.life[i] : 1;
      if (t >= 1) {
        extras.rings[i].w = 0;
        continue;
      }
      ringing = 1;
      // The front spreads quickly, then slows; its strength comes in at once and ebbs away.
      const front = 1.5 + rings.size[i] * 0.9 * Math.pow(rings.age[i], 0.8);
      const fade = THREE.MathUtils.smoothstep(t, 0, 0.04) * (1 - t) * (1 - t) * (1 - THREE.MathUtils.smoothstep(t, 0.7, 1));
      extras.rings[i].set(rings.x[i], rings.z[i], front, (rings.strength[i] * fade * 0.5) / Math.sqrt(1 + front * 0.06));
    }
    extras.ringing.value = ringing;
    extras.rain.value = Math.min(1, weather.rain + weather.snow * 0.35 + weather.hail * 0.9);
    extras.clock.value = now;
    extras.frozen.value = this.land ? frozen.ice : 0;
    extras.foam.value = seasonal.seaweed;
    extras.drift.value.set(seaCurrent.offsetX, seaCurrent.offsetZ);
    const flow = Math.hypot(seaCurrent.x, seaCurrent.z);
    if (flow > 1e-4) extras.flow.value.set(seaCurrent.x / flow, seaCurrent.z / flow);
    extras.glow.value = (summerLights.glow * 0.5) / Math.max(exposure, 0.05);
    surf.glow.value = extras.glow.value;
    extras.iceSun.value.copy(this.sky.sunlight.value).multiplyScalar(0.3);
    extras.iceSunWay.value.copy(this.toSun);
  }

  private pictureOf(renderer: THREE.WebGPURenderer) {
    return (this.picture ??= new Picture(renderer));
  }

  /** Draws the frame: the scene, the sun's glare, the grade. `present`: false to leave it off the canvas until `present` (softwareGpu.ts). */
  render(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number, present = true) {
    // The camera as it is now: the controls moved it after `update`.
    this.waves.eye.value.set(camera.position.x, camera.position.z);
    const picture = this.pictureOf(renderer);
    picture.exposure.value = getFrameSnapshot().exposure * (1 + lightning.flash * 0.5);
    if (present) picture.render(renderer, scene, camera, width, height);
    else picture.draw(renderer, scene, camera, width, height);
  }

  /** Puts the last picture drawn on the canvas. */
  present(renderer: THREE.WebGPURenderer) {
    this.pictureOf(renderer).present(renderer);
  }

  /** Compiles what's under `roots` ahead, shown or not, for the picture they'll be drawn into. */
  compile(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, roots: THREE.Object3D[], onProgress?: (share: number) => void) {
    return this.pictureOf(renderer).compile(renderer, scene, camera, roots, this.sea.mirrorView(camera), onProgress);
  }

  /** Its shadows, once it stands in its place (landShadows.ts). */
  castShadows(renderer: THREE.WebGPURenderer, region: LandRegion, land: THREE.Object3D) {
    return castShadows(region, land, (scene, camera, target) => this.pictureOf(renderer).compileFor(renderer, scene, camera, target));
  }

  dispose() {
    this.sky.dispose();
    this.waves.dispose();
    this.sea.dispose();
    this.picture?.dispose();
  }
}

export const WorldContext = createContext<World | null>(null);

export function useWorld() {
  const world = useContext(WorldContext);
  if (!world) throw new Error("useWorld: outside the scene");
  return world;
}
