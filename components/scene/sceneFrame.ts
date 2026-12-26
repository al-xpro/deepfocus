import * as THREE from "three";
import { getSceneDate, sceneParams } from "./sceneParams";
import { applyWeather, blendWeather, CLEAR, isCalm, type Weather } from "./weather";
import { applySeason, frozenFor, SEASON_COLORS, seasonalFeatures, seasonOf, seasonStrength, type Season } from "./season";
import { getSceneSnapshot, type SceneSnapshot } from "./timeUtils";
import { bioluminescence, heatShimmer } from "./skyLights";

// The scene's state for the current frame: computed once (SceneClock in
// OceanScene, first in the frame loop) and read by everything else, so a change
// of time reaches every part of the scene on the same frame.

let current: SceneSnapshot | null = null;

/** The weather on screen this frame: it fades toward sceneParams.weather over a few seconds. */
const weatherNow: Weather = { ...CLEAR };

export function getWeather(): Weather {
  return weatherNow;
}

/** A lightning flash, 0 … 1, set by the precipitation effect and read by the light and exposure. */
export const lightning = { flash: 0, /** Toward it, up in the clouds. */ way: new THREE.Vector3(0, 0.3, -1).normalize(), /** How close it is, 0 far … 1. */ near: 1 };

/** Latitude for the seasons before the visitor's place is known: a temperate northern coast. */
const REFERENCE_LATITUDE = 40;

let season: Season = seasonOf(new Date(), REFERENCE_LATITUDE);

/** The season on screen this frame (season.ts). */
export function getSeason(): Season {
  return season;
}

/**
 * How much of the sea is frozen and how much snow lies on the land, 0 … 1:
 * from the season and the weather, eased over several seconds (ice doesn't
 * snap into place). Read by the water, the land and the life.
 */
export const frozen = { ice: 0, snowCover: 0, initialized: false };

/** The season's own features on the water, 0 … 1, eased like the ice (season.ts). */
export const seasonal = { blossoms: 0, seaweed: 0, leaves: 0, floes: 0 };

/** The season's own colors (season.ts, SEASON_COLORS), eased from one to the next; and how much of the sun's it takes at this height. */
export const seasonColors = { sun: new THREE.Vector3(1, 1, 1), water: new THREE.Vector3(1, 1, 1), strength: 0 };
const wanted = new THREE.Vector3();

/**
 * Summer's lights this frame, 0 … 1 (skyLights.ts): the heat shimmer at the
 * horizon by day, read by the sea, the far land and the haze; the
 * bioluminescence in the water by night.
 */
export const summerLights = { heat: 0, glow: 0 };

export function updateFrameSnapshot(delta = 0) {
  const step = Math.min(delta, 0.1);
  blendWeather(weatherNow, sceneParams.weather, step * 0.6);
  const date = getSceneDate();
  const snapshot = getSceneSnapshot(date, sceneParams.location);
  // A chosen season holds all day (its first day starts, in UTC, in the season before).
  season = seasonOf(date, sceneParams.location?.latitude ?? REFERENCE_LATITUDE, sceneParams.season);
  applySeason(snapshot, season);
  current = applyWeather(snapshot, weatherNow);
  const target = frozenFor(season, weatherNow);
  const k = frozen.initialized ? 1 - Math.exp(-step * 0.5) : 1;
  frozen.ice += (target.ice - frozen.ice) * k;
  frozen.snowCover += (target.snowCover - frozen.snowCover) * k;
  const features = seasonalFeatures(season);
  seasonal.blossoms += (features.blossoms - seasonal.blossoms) * k;
  seasonal.seaweed += (features.seaweed - seasonal.seaweed) * k;
  seasonal.leaves += (features.leaves - seasonal.leaves) * k;
  seasonal.floes += (features.floes - seasonal.floes) * k;
  const turn = frozen.initialized ? 1 - Math.exp(-step * 2.5) : 1;
  seasonColors.sun.lerp(wanted.set(...SEASON_COLORS[season.name].sun), turn);
  seasonColors.water.lerp(wanted.set(...SEASON_COLORS[season.name].water), turn);
  seasonColors.strength = seasonStrength(current.sunElev);
  frozen.initialized = true;
  // The summer feature's easing carries summer's lights in and out with the season.
  summerLights.heat = heatShimmer({ summer: seasonal.seaweed, warmth: season.warmth, sunElev: current.sunElev, ...weatherNow });
  const moonLight =
    THREE.MathUtils.smoothstep(current.moonElev, -1, 8) * current.moonFraction * (1 - weatherNow.cloud);
  summerLights.glow = bioluminescence({ summer: seasonal.seaweed, sunElev: current.sunElev, moonLight });
  return current;
}

export function getFrameSnapshot(): SceneSnapshot {
  return current ?? updateFrameSnapshot();
}

/**
 * Whether the gulls and the dolphins are out: between sunrise and sunset, in
 * clear or partly cloudy weather. Read from the weather the scene is fading
 * toward, not the one on screen, so they leave as soon as the sky turns, not
 * when the fade is done; they leave too as the sun sets.
 */
export function lifeWelcome(snapshot: SceneSnapshot) {
  return snapshot.sunElev > 0 && isCalm(sceneParams.weather);
}

/** 0 at night to 1 by day, from the sun's height. */
export function daylightOf(snapshot: SceneSnapshot) {
  return THREE.MathUtils.smoothstep(snapshot.sunElev, -2, 15);
}

/**
 * Where the view is looking, as a bearing on the water (radians, same
 * convention as `frontArcPosition`), and which way it's turning. Set by the
 * camera each frame; life that wants to be seen appears ahead of it.
 */
export const view = { bearing: 0, turning: 1 };

const lifeParam = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("life") : null;

/**
 * `?life` in the URL brings the gulls on quickly (an episode within seconds,
 * one after another), for reviewing them without waiting; `?life=perch`,
 * `?life=feed` or `?life=fly` shows only that kind of episode.
 */
export const quickLife = lifeParam !== null;
export const lifeMode = lifeParam === "perch" || lifeParam === "feed" || lifeParam === "fly" ? lifeParam : null;

const HAZE_DAY = new THREE.Color("#d3e2ec");
const HAZE_OVERCAST = new THREE.Color("#b3bcc3");
const HAZE_NIGHT = new THREE.Color("#060a13");
const HAZE_DUSK = new THREE.Color("#8a7f8c");
const scratch = new THREE.Color();

/**
 * The color of distant air at this moment. Its brightness follows the daylight
 * (from the sun's height), so it's as dark as the sky whenever the sky is dark,
 * through dusk, night and dawn; while the sun is low but still up it takes a
 * muted warm tint. Effects drawn without tone mapping take it as their own
 * color (the volcano's plume, spray, rain); the haze itself is the sky's
 * measured horizon (atmosphere.ts).
 */
export function hazeColor(snapshot: SceneSnapshot, target: THREE.Color) {
  const daylight = daylightOf(snapshot);
  target.copy(HAZE_NIGHT).lerp(scratch.copy(HAZE_DAY).lerp(HAZE_OVERCAST, weatherNow.cloud * 0.8), Math.pow(daylight, 0.7));
  const warm = snapshot.twilightFactor * daylight;
  scratch.setHex(snapshot.sunColorHex).lerp(HAZE_DUSK, 0.55).multiplyScalar(0.35 + 0.65 * daylight);
  return target.lerp(scratch, warm * 0.6);
}
