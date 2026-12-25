// Clocks and the sun, for the Contact page's drawing (ItalyNow.tsx). Pure, tested.

const RAD = Math.PI / 180;
/** The middle of Italy, near enough for where its sun is. */
const ITALY = { latitude: 42.5, longitude: 12.5 };

/** The wall clock of a time zone, as if it were UTC. */
function wallClock(now: Date, timeZone?: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
}

/** How far into its day a time zone is, 0 midnight … 1. */
export function dayFraction(now: Date, timeZone: string) {
  return (wallClock(now, timeZone) % 86_400_000) / 86_400_000;
}

/** How many minutes a time zone is ahead of another (the visitor's own, unless given). */
export function offsetMinutes(now: Date, timeZone: string, from?: string) {
  return Math.round((wallClock(now, timeZone) - wallClock(now, from)) / 60_000);
}

/** The sun's height over the horizon in Italy, degrees (NOAA's short formulas, good to about half a degree). */
export function sunHeight(now: Date, { latitude, longitude } = ITALY) {
  const days = now.getTime() / 86_400_000 - 10_957.5; // since noon on 2000-01-01
  const anomaly = (357.529 + 0.98560028 * days) * RAD;
  const lambda = (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const tilt = (23.439 - 0.00000036 * days) * RAD;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(lambda));
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(lambda), Math.cos(lambda));
  const sidereal = (280.46061837 + 360.98564736629 * days + longitude) * RAD;
  const hour = sidereal - ascension;
  return Math.asin(Math.sin(latitude * RAD) * Math.sin(declination) + Math.cos(latitude * RAD) * Math.cos(declination) * Math.cos(hour)) / RAD;
}
