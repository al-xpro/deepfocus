import { sunElevationAt, type SceneLocation } from "./scene/timeUtils";

// The time scrubber's track, colored like the sky through the day the scene
// shows: deep blue while the sun is well down, violet through twilight, amber
// at sunrise and sunset, pale blue by day. It follows the place and the date
// (the chosen season's solstice or equinox), so a winter night fills most of
// the track with blue and a summer day most of it with light.

/** Sky colors by the sun's elevation in degrees, in the scene's own hues. */
const RAMP: Array<[elevation: number, color: [number, number, number]]> = [
  [-14, [0x1c, 0x2a, 0x4d]],
  [-9, [0x2a, 0x33, 0x55]],
  [-4, [0x3a, 0x35, 0x57]],
  [0.5, [0xf0, 0xa1, 0x6a]],
  [9, [0x9f, 0xd0, 0xef]],
  [28, [0xd8, 0xee, 0xff]],
];

function colorAt(elevation: number) {
  if (elevation <= RAMP[0][0]) return RAMP[0][1];
  for (let i = 1; i < RAMP.length; i++) {
    const [to, b] = RAMP[i];
    if (elevation <= to) {
      const [from, a] = RAMP[i - 1];
      const t = (elevation - from) / (to - from);
      return a.map((c, k) => Math.round(c + (b[k] - c) * t)) as [number, number, number];
    }
  }
  return RAMP[RAMP.length - 1][1];
}

const STEP = 20; // minutes between stops

/** The track's CSS gradient for a day (local midnight to midnight) at a place, or the reference sky. */
export function dayTrack(day: Date, location: SceneLocation | null) {
  const start = new Date(day);
  start.setHours(0, 0, 0, 0);
  const stops: string[] = [];
  for (let minute = 0; minute <= 1440; minute += STEP) {
    const [r, g, b] = colorAt(sunElevationAt(new Date(start.getTime() + minute * 60_000), location));
    stops.push(`rgb(${r} ${g} ${b}) ${((minute / 1440) * 100).toFixed(2)}%`);
  }
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}
