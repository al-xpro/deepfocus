import * as THREE from "three/webgpu";
import { atmosphere, hazeFor, type HazeParams } from "../scene/atmosphere";
import { getFrameSnapshot, getWeather, summerLights } from "../scene/sceneFrame";
import { publishSceneTone } from "../scene/sceneTone";
import { vecFromSpherical } from "../scene/timeUtils";
import { land } from "./land";
import { SeaSurface } from "./sea";
import { Picture } from "./picture";
import { SkyLight } from "./sky";
import { Waves } from "./waves";
import { getWindPreference } from "./windPreference";

// The new sea and its sky, moved on once a frame from the live scene's own state:
// the time of day, the weather and its wind.

/** The sky's own layer: the camera sees it, the sea's mirror doesn't (it looks the sky up). */
export const SKY_LAYER = 1;
const MOONLIGHT = new THREE.Color(0xc7dbff);
/**
 * The sun's disc in the live scene's environment map lights the land too; here the
 * map has no disc, and this share of the sunlight stands in for it.
 */
const DISC_LIGHT = 0.3;

/** `?sun=elevation,azimuth` (degrees) sets the sun by hand, to compare with the example's picture. */
const sunByHand = (() => {
  const given = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("sun");
  const [elevation, azimuth] = (given ?? "").split(",").map(Number);
  return given && Number.isFinite(elevation) && Number.isFinite(azimuth) ? { elevation, azimuth } : null;
})();

export class LabScene {
  readonly sky = new SkyLight();
  /** The waves run toward the viewer from ahead, a little across. */
  readonly waves = new Waves(new THREE.Vector2(0.55, 0.83));
  readonly sea = new SeaSurface(this.waves, this.sky);
  readonly sun = new THREE.DirectionalLight(0xffffff, DISC_LIGHT);

  private picture: Picture | null = null;
  private wind = getWindPreference();
  private time = 0;
  private readonly toSun = new THREE.Vector3();
  private readonly toMoon = new THREE.Vector3();
  private readonly moonlight = new THREE.Color();
  private readonly haze: HazeParams = { density: 0, mist: 0, seaFog: 0, skyFog: 0, skyFogTop: 0 };

  constructor() {
    this.sky.dome.layers.set(SKY_LAYER);
  }

  attach(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera) {
    camera.layers.enable(SKY_LAYER);
    this.sea.mirrorOnly(camera, 0);
    renderer.setClearColor(0x000000, 0);
    scene.environment = this.sky.environment.texture;
    // For measuring the sea from a script (its height, its foam), in development only.
    if (process.env.NODE_ENV !== "production") Object.assign(window, { lab: this, labRenderer: renderer });
    return () => {
      scene.environment = null;
    };
  }

  update(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, pixels: number, delta: number, now: number) {
    const scene = getFrameSnapshot();
    const weather = getWeather();
    this.time += Math.min(delta, 1 / 30);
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
    land.density.value = haze.density;
    land.exposure.value = scene.exposure;
    land.wind.value = this.wind;
    land.clock.value = now;

    const { cloud, rain, snow, storm, hail } = weather;
    this.sky.update(renderer, scene, this.toSun, this.time, now, cloud, 1 - 0.28 * cloud - 0.1 * rain - 0.14 * snow - 0.17 * storm - 0.12 * hail);
    // The wind is the visitor's own (windPreference.ts), whatever the weather; it rises and falls, never jumps.
    this.wind += (getWindPreference() - this.wind) * (1 - Math.exp(-Math.min(delta, 0.1) * 1.6));
    this.waves.update(renderer, Math.min(delta, 1 / 20), this.wind);

    // The glitter: the sun's while it's up, then the moon's.
    const { sea, sky, sun } = this;
    if (scene.sunElev > -1.2 || sunByHand) {
      sea.toLight.value.copy(this.toSun);
      sea.light.value.copy(sky.sunlight.value);
    } else {
      const up = THREE.MathUtils.smoothstep(scene.moonElev, -1, 4) * (0.2 + 0.8 * scene.moonFraction) * (1 - 0.95 * weather.cloud);
      const { r, g, b } = this.moonlight.copy(MOONLIGHT).multiplyScalar(0.3 * up * THREE.MathUtils.smoothstep(-scene.sunElev, 1.2, 8));
      sea.toLight.value.copy(this.toMoon);
      sea.light.value.set(r, g, b);
    }
    sea.seaFog.value = haze.seaFog;
    sea.mist.value = haze.mist;
    sea.lens.value = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    sea.pixels.value = pixels / 2;

    sun.position.copy(this.toSun).multiplyScalar(300);
    sun.color.setRGB(sky.sunlight.value.x, sky.sunlight.value.y, sky.sunlight.value.z, THREE.LinearSRGBColorSpace);
    publishSceneTone(scene);
  }

  /** Draws the frame: the scene, the sun's glare, the grade. */
  render(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, width: number, height: number) {
    this.picture ??= new Picture(renderer);
    this.picture.exposure.value = getFrameSnapshot().exposure;
    this.picture.render(renderer, scene, camera, width, height);
  }
}
