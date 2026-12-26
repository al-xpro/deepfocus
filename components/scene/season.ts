import * as THREE from "three";
import type { SceneSnapshot } from "./timeUtils";
import type { Condition, Weather } from "./weather";

// The seasons: what the date and the place's latitude change in the look,
// beyond the sun's path (which timeUtils already follows). Pure and tested
// (season.test.ts).
//
// - winter: how deep in its winter the place is, 0 … 1. It peaks about three
//   weeks after the winter solstice (the sea and the air lag behind the sun),
//   in January in the north and in July in the south.
// - cold: winter where winters are cold: nothing in the tropics, all of it at
//   high latitudes. A tropical sea stays tropical all year (in its light).
// - Every season has its own sun and water (SEASON_COLORS), wherever the place is.
// - Winter freezes part of the sea (a frozen bay, small floes) wherever it is:
//   the scene's own winter. Snow lies on the land while it snows.

export type SeasonName = "spring" | "summer" | "autumn" | "winter";

export const SEASONS: SeasonName[] = ["spring", "summer", "autumn", "winter"];

export const SEASON_LABELS: Record<SeasonName, string> = {
  spring: "Spring",
  summer: "Summer",
  autumn: "Fall",
  winter: "Winter",
};

export interface Season {
  name: SeasonName;
  /** 0 … 1: how deep in its winter the place is. */
  winter: number;
  /** 0 … 1: how deep in its summer. */
  summer: number;
  /** 0 … 1: winter, where winters are cold (latitude). */
  cold: number;
  /** 0 … 1: how warm the sea is (tropical, or summer at mid latitudes). */
  warmth: number;
}

const DAY_MS = 86_400_000;

/** Day of the year, 0 = 1 January, in UTC (the place's own day is close enough for a season). */
export function dayOfYear(date: Date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.floor((date.getTime() - start) / DAY_MS);
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** The astronomical season of a day, for a hemisphere. */
export function seasonName(day: number, latitude: number): SeasonName {
  // Northern dates: spring from 20 March (day 78), summer 21 June (171), autumn 22 September (264), winter 21 December (354).
  const north: SeasonName = day >= 354 || day < 78 ? "winter" : day < 171 ? "spring" : day < 264 ? "summer" : "autumn";
  if (latitude >= 0) return north;
  return ({ winter: "summer", spring: "autumn", summer: "winter", autumn: "spring" } as const)[north];
}

/**
 * The season at a place on a date. `chosen` is a season picked to preview: its
 * name holds whatever the hour. The preview shows the season's first day (its
 * solstice or equinox), and the day here is counted in UTC, so east of
 * Greenwich the first hour after local midnight still fell on the season
 * before: a winter preview lost its aurora and its ice from 00:00 to 01:00 in
 * Rome.
 */
export function seasonOf(date: Date, latitude: number, chosen: SeasonName | null = null): Season {
  const day = dayOfYear(date);
  // Coldest about 15 January in the north; the south is half a year out.
  const north = (1 + Math.cos((2 * Math.PI * (day - 15)) / 365.25)) / 2;
  const winter = latitude >= 0 ? north : 1 - north;
  const summer = 1 - winter;
  const polar = smoothstep(33, 66, Math.abs(latitude));
  const cold = winter * polar;
  const tropical = 1 - smoothstep(18, 38, Math.abs(latitude));
  const warmth = Math.min(1, tropical + summer * (1 - polar) * 0.6);
  return {
    name: chosen ?? seasonName(day, latitude),
    winter,
    summer,
    cold,
    warmth,
  };
}

/**
 * The day shown for a season chosen in the time panel: its solstice or
 * equinox, for the place's hemisphere (winter is in July in the south).
 */
export function seasonDate(name: SeasonName, latitude: number, year: number) {
  const southern = latitude < 0;
  const months: Record<SeasonName, [number, number]> = {
    spring: southern ? [8, 22] : [2, 20],
    summer: southern ? [11, 21] : [5, 21],
    autumn: southern ? [2, 20] : [8, 22],
    winter: southern ? [5, 21] : [11, 21],
  };
  const [month, day] = months[name];
  return { year, month, day };
}

const COLD_LIGHT = new THREE.Color(0xdfe9ff);
const WARM_LIGHT = new THREE.Color(0xfff0d8);
const scratch = new THREE.Color();
const tint = new THREE.Color();

/**
 * The season's effect on the scene's state for this frame: a cooler, clearer
 * light in a cold winter, a warmer one where the water is warm. Only by day: night
 * stays night.
 */
export function applySeason(snapshot: SceneSnapshot, season: Season) {
  const daylight = 1 - snapshot.nightFactor;
  const cold = season.cold * daylight;
  const warm = season.warmth * (1 - season.cold) * daylight;
  scratch.setHex(snapshot.lightColorHex);
  scratch.lerp(tint.copy(COLD_LIGHT), 0.35 * cold).lerp(tint.copy(WARM_LIGHT), 0.18 * warm * (1 - snapshot.twilightFactor));
  snapshot.lightColorHex = scratch.getHex();
  return snapshot;
}

/**
 * Each season's own colors, times what the air and the sea give by themselves (linear light;
 * the brightness stays: tinted). `sun`: its light, its path on the water and the sky around it,
 * most of all when it's low. `water`: the light that comes back from inside the sea.
 */
export const SEASON_COLORS: Record<SeasonName, { sun: Tint; water: Tint }> = {
  /** Rose gold, over a sea a little green. */
  spring: { sun: [1.06, 0.9, 1.9], water: [0.95, 1.06, 0.98] },
  /** Amber, over turquoise. */
  summer: { sun: [1.24, 0.91, 0.74], water: [0.8, 1.32, 1.12] },
  /** Copper, over a deep, dark blue. */
  autumn: { sun: [1.52, 0.72, 0.78], water: [1.15, 0.84, 0.9] },
  /** Pale silver, over steel grey. */
  winter: { sun: [0.82, 1.02, 2.1], water: [2.1, 0.92, 0.78] },
};
export type Tint = [red: number, green: number, blue: number];

/** How much of the season's color the sun's light takes, 0 … 1: all of it low over the sea, a fifth at noon. */
export function seasonStrength(sunElev: number) {
  return 1 - 0.8 * smoothstep(4, 26, sunElev);
}

/** The season the scene shows: the one chosen to preview, or today's at the place. */
export function sceneSeasonName(chosen: SeasonName | null, latitude: number, today: Date): SeasonName {
  return chosen ?? seasonName(dayOfYear(today), latitude);
}

/**
 * The conditions that belong to a season, for previews: snow only in winter,
 * hail only in summer, and no fog in summer. The rest in any season.
 */
export function conditionAllowed(condition: Condition, season: SeasonName) {
  if (condition === "snow") return season === "winter";
  if (condition === "hail") return season === "summer";
  if (condition === "fog") return season !== "summer";
  return true;
}

/**
 * What a preview turns into when the season changes under it and it doesn't
 * belong to the new one: the weather outside, if that one belongs, else clear.
 * Chosen, not live, so its button shows as chosen.
 */
export function fallbackCondition(live: Condition, season: SeasonName): Condition {
  return conditionAllowed(live, season) ? live : "clear";
}

/** Why a condition can't be previewed in a season, for its button's name (null when it can). */
export function conditionNote(condition: Condition, season: SeasonName) {
  if (conditionAllowed(condition, season)) return null;
  if (condition === "snow") return "in winter only";
  if (condition === "hail") return "in summer only";
  return "not in summer";
}

/**
 * What each season adds on the water, 0 … 1 (eased in the scene frame). The
 * sky's seasonal lights (summer's heat shimmer and bioluminescence, winter's
 * aurora) are in skyLights.ts.
 */
export interface SeasonalFeatures {
  /** Spring: blossoms floating on the water, petals in the wind. */
  blossoms: number;
  /** Summer: kelp and sargassum adrift, and lines of foam. */
  seaweed: number;
  /** Fall: leaves drifting down and floating. */
  leaves: number;
  /** Winter: small floes and pancakes of ice adrift near the viewer (the frozen bay is `ice`). */
  floes: number;
}

/** The season's own features on the water: one per season. */
export function seasonalFeatures(season: Season): SeasonalFeatures {
  return {
    blossoms: season.name === "spring" ? 1 : 0,
    seaweed: season.name === "summer" ? 1 : 0,
    leaves: season.name === "autumn" ? 1 : 0,
    floes: season.name === "winter" ? 1 : 0,
  };
}

/**
 * How much of the sea is frozen and how much snow lies on the land, 0 … 1.
 * Winter freezes the bay, whatever the weather; snow
 * lies on the land only while it snows (lying snow under a clear winter sky
 * turned the distant volcano a glowing white).
 */
export function frozenFor(season: Season, weather: Weather) {
  return {
    ice: season.name === "winter" ? 1 : 0,
    snowCover: smoothstep(0.15, 0.6, weather.snow),
  };
}
