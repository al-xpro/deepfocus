// The opening view as a picture, while the 3D scene starts. Runs inline on the
// home page, before the first paint (like loaderTone.ts): it works out roughly
// where the sun will be in the visitor's sky (their chosen time and season, or
// now; the time zone's city, as /api/sky falls back to), picks the picture of
// the opening view taken under the closest sky, and starts downloading it.
// The page shows it under the interface until the scene has drawn its first
// frame, then crossfades into the scene (components/FirstView.tsx).
//
// No imports: `pickFirstView` and `showFirstView` are serialized into the page.
// The pictures are taken in the scene by scripts/first-view.mjs, under the
// skies in FIRST_VIEW_SKIES.

export interface FirstViewInput {
  /** The moment the scene shows, ms since 1970 (UTC). */
  time: number;
  latitude: number;
  longitude: number;
  /** The weather chosen in the time panel ("live" or null: unknown, taken as clear). */
  weather: string | null;
}

/**
 * The picture for a sky. The opening view faces west: the evening sun is in
 * front, to the left (north) in summer and to the right (south) in winter; the
 * morning sun is behind the viewer.
 */
export function pickFirstView(input: FirstViewInput) {
  const rad = Math.PI / 180;
  // The sun, from the usual low-precision equations (within about a degree).
  const days = input.time / 86_400_000 - 10_957.5; // since 1 January 2000, noon UTC
  const meanLongitude = 280.46 + 0.9856474 * days;
  const meanAnomaly = (357.528 + 0.9856003 * days) * rad;
  const longitude = (meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * rad;
  const obliquity = (23.439 - 0.0000004 * days) * rad;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitude));
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(longitude), Math.cos(longitude));
  const hourAngle = (280.46061837 + 360.98564736629 * days + input.longitude) * rad - rightAscension;
  const latitude = input.latitude * rad;
  const elevation =
    Math.asin(Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle)) / rad;
  const azimuth =
    (Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(latitude) - Math.tan(declination) * Math.cos(latitude)) / rad + 540) % 360;
  // Where the sun stands from the view's center: + to the left (north), − to the right (south).
  const side = ((azimuth - 270 + 540) % 360) - 180;
  const third = side > 12 ? "left" : side < -12 ? "right" : "center";
  const morning = Math.sin(hourAngle) < 0;
  const grey = /^(cloudy|fog|rain|storm|snow|hail)$/.test(input.weather ?? "");

  let name: string;
  if (elevation < -9) name = "night";
  else if (grey) name = elevation < 0 ? "night" : "grey";
  else if (morning) name = elevation < -1 ? "dawn" : elevation < 4 ? "sunrise" : elevation < 12 ? "morning" : "day";
  else if (elevation < -1) name = `dusk-${third}`;
  else if (elevation < 4) name = `sunset-${third}`;
  else if (elevation < 12) name = `evening-${third}`;
  // Higher, or well off to the side (a winter noon), the sun is out of the view.
  else if (elevation < 25 && Math.abs(side) < 45) name = side > 0 ? "afternoon-left" : "afternoon-right";
  else name = "day";
  return { name, elevation, azimuth };
}

/**
 * Picks the picture and starts its download; `--first-view` holds its address,
 * and `data-first-view="shown"` on the root says it has arrived. Sets the
 * interface's light for that sky too. `zones`: a city for common time zones,
 * [latitude, longitude].
 */
function showFirstView(pick: typeof pickFirstView, zones: Record<string, [number, number]>) {
  try {
    const now = new Date();
    let hour = -1;
    let season: string | null = null;
    let weather: string | null = null;
    try {
      const saved = localStorage.getItem("deepfocus:time");
      if (saved !== null && isFinite(Number(saved)) && Number(saved) >= 0 && Number(saved) < 24) hour = Number(saved);
      season = localStorage.getItem("deepfocus:season");
      weather = localStorage.getItem("deepfocus:weather");
    } catch {}
    const known = zones[Intl.DateTimeFormat().resolvedOptions().timeZone];
    // Elsewhere: the time zone's standard meridian, at the scene's default latitude.
    const standard = Math.max(new Date(now.getFullYear(), 0, 1).getTimezoneOffset(), new Date(now.getFullYear(), 6, 1).getTimezoneOffset());
    const latitude = known ? known[0] : 40;
    const longitude = known ? known[1] : -standard / 4;
    const date = new Date(now.getTime());
    // A chosen season shows its solstice or equinox, for the hemisphere (season.ts).
    const south = latitude < 0;
    const days: Record<string, [number, number]> = {
      spring: south ? [8, 22] : [2, 20],
      summer: south ? [11, 21] : [5, 21],
      autumn: south ? [2, 20] : [8, 22],
      winter: south ? [5, 21] : [11, 21],
    };
    if (season !== null && days[season]) date.setMonth(days[season][0], days[season][1]);
    if (hour >= 0) date.setHours(Math.floor(hour), Math.round((hour - Math.floor(hour)) * 60), 0, 0);
    const sky = pick({ time: date.getTime(), latitude, longitude, weather });
    const url = `/first-view/${sky.name}.webp`;
    const root = document.documentElement;
    root.style.setProperty("--first-view", `url(${url})`);
    // The interface's light, as the scene will set it (sceneTone.ts), from the first paint.
    const light = Math.min(1, Math.max(0, (sky.elevation + 6) / 10));
    root.style.setProperty("--sky-light", (light * light * (3 - 2 * light)).toFixed(2));
    root.dataset.glass = sky.elevation > 10 ? "light" : "dark";
    const image = new Image();
    image.fetchPriority = "high";
    image.onload = () => root.setAttribute("data-first-view", "shown");
    image.src = url;
  } catch {}
}

/** The inline script, with the time zones' cities. */
export function firstViewScript(zones: Record<string, [number, number]>) {
  return `(${showFirstView.toString()})(${pickFirstView.toString()},${JSON.stringify(zones)});`;
}

/**
 * The sky each picture is taken under (scripts/first-view.mjs): an hour in
 * Rome on a season's day (the panel's season preview), clear unless said.
 * firstView.test.ts checks that each sky picks its own picture.
 */
export const FIRST_VIEW_SKIES: Record<string, { season: "spring" | "summer" | "autumn" | "winter"; hour: number; weather?: string }> = {
  night: { season: "autumn", hour: 23 },
  dawn: { season: "autumn", hour: 6.6 },
  sunrise: { season: "autumn", hour: 7.25 },
  morning: { season: "autumn", hour: 8 },
  day: { season: "autumn", hour: 12.5 },
  grey: { season: "autumn", hour: 12.5, weather: "cloudy" },
  "afternoon-left": { season: "summer", hour: 18.75 },
  "afternoon-right": { season: "autumn", hour: 17.1 },
  "evening-left": { season: "summer", hour: 19.85 },
  "evening-center": { season: "autumn", hour: 18.2 },
  "evening-right": { season: "winter", hour: 15.6 },
  "sunset-left": { season: "summer", hour: 20.6 },
  "sunset-center": { season: "autumn", hour: 18.95 },
  "sunset-right": { season: "winter", hour: 16.45 },
  "dusk-left": { season: "summer", hour: 21.2 },
  "dusk-center": { season: "autumn", hour: 19.55 },
  "dusk-right": { season: "winter", hour: 17.05 },
};
