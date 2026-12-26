// Clocks, for the Contact page's drawing (OneDay.tsx). Pure, tested.

const DAY = 86_400_000;

/** The wall clock of a time zone (the visitor's own, unless given), as if it were UTC. */
function wallClock(now: Date, timeZone?: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
}

/** How far into its day a time zone is, 0 midnight … 1. */
export function dayFraction(now: Date, timeZone?: string) {
  return (wallClock(now, timeZone) % DAY) / DAY;
}

/** How many minutes a time zone is ahead of another (the visitor's own, unless given). */
export function offsetMinutes(now: Date, timeZone: string, from?: string) {
  return Math.round((wallClock(now, timeZone) - wallClock(now, from)) / 60_000);
}

/** How many dates a time zone is ahead of another: 1, it's tomorrow there; -1, still yesterday. */
export function datesAhead(now: Date, timeZone: string, from?: string) {
  return Math.floor(wallClock(now, timeZone) / DAY) - Math.floor(wallClock(now, from) / DAY);
}

/** "6 hours ahead of you", "30 minutes behind you, still yesterday"; null when the two clocks agree. */
export function apart(minutes: number, dates: number) {
  if (minutes === 0) return null;
  const [h, m] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
  const parts = [h ? `${h} hour${h > 1 ? "s" : ""}` : "", m ? `${m} minutes` : ""].filter(Boolean).join(" and ");
  return `${parts} ${minutes > 0 ? "ahead of" : "behind"} you${dates > 0 ? ", already tomorrow" : dates < 0 ? ", still yesterday" : ""}`;
}
