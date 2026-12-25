import type { SceneSnapshot } from "./timeUtils";

// Publishes the scene's light to the page, so the interface stays in sync with
// the sky that's on screen (see "The scene's light" in app/globals.css):
//
//   --sky-light   0 at night to 1 by day
//   --scene-tint  the scene's light color
//   --glare       0 to 1: how much of the sun's path runs behind the page's text
//   data-glass    "light" under a bright sky; "dark" at dawn, dusk and night, and
//                 by day under a dim one (a low sun, overcast, fog, rain, snow),
//                 where ink text on clear glass can't be read
//
// Called from the frame loop; it only touches the DOM when a value changes.

const GLASS_LIGHT_ABOVE = 10; // sun elevation, degrees
const GLASS_LIGHT_UNDER = 0.35; // overcast, 0 … 1: past it the day is dim
/**
 * The sky's own brightness on screen (its average light by the exposure) that ink text
 * needs behind it, measured in 19 skies: 4.5 to 1 from about 0.13. Two numbers, so the
 * glass doesn't waver between its tones around one.
 */
const BRIGHT = 0.15;
const DIM = 0.13;

let last = "";
let light = false;

/** `brightness`: the sky's, on screen; `glare`: see above. */
export function publishSceneTone(snapshot: SceneSnapshot, brightness: number, glare: number) {
  const t = Math.min(1, Math.max(0, (snapshot.sunElev + 6) / 10));
  const skyLight = (t * t * (3 - 2 * t)).toFixed(2);
  const tint = `#${snapshot.lightColorHex.toString(16).padStart(6, "0")}`;
  light = snapshot.sunElev > GLASS_LIGHT_ABOVE && snapshot.overcast < GLASS_LIGHT_UNDER && brightness > (light ? DIM : BRIGHT);
  const glass = light ? "light" : "dark";
  // In steps: it follows the view as it turns.
  const dazzle = (Math.round(glare * 12) / 12).toFixed(2);

  const key = `${skyLight}|${tint}|${glass}|${dazzle}`;
  if (key === last) return;
  last = key;

  const root = document.documentElement;
  root.style.setProperty("--sky-light", skyLight);
  root.style.setProperty("--scene-tint", tint);
  root.style.setProperty("--glare", dazzle);
  root.dataset.glass = glass;
}
