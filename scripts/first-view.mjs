// Takes the pictures of the opening view that the home page shows while the 3D
// scene starts (app/firstView.ts, components/FirstView.tsx): one per sky in
// FIRST_VIEW_SKIES, in the scene itself, saved as WebP in public/first-view/.
// Retake them when the scene's look changes.
//
//   npm run build && npm start          (in another terminal)
//   node scripts/first-view.mjs         (PORT=3000 by default; names to retake only those)
//
// Wide (2.4:1) with the scene's own lens: the page crops it like the scene, by
// its height, so it lines up with the scene on any screen up to that width.
// The season's drift is gathered far away (?drift), so the water near the
// viewer shows nothing of a season: the scene adds its own as it crossfades in.

import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { FIRST_VIEW_SKIES } from "../app/firstView.ts";

const PORT = process.env.PORT ?? "3000";
const WIDTH = 1920;
const HEIGHT = 800;
const QUALITY = 72;
const only = process.argv.slice(2);
const out = new URL("../public/first-view/", import.meta.url);
await mkdir(out, { recursive: true });

// A real GPU where there is one (Metal on a Mac): software rendering takes minutes a picture.
const args = ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])];
const browser = await chromium.launch({ args });
for (const [name, sky] of Object.entries(FIRST_VIEW_SKIES)) {
  if (only.length > 0 && !only.includes(name)) continue;
  // Rome: the skies are chosen for its sun (firstView.test.ts).
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, reducedMotion: "reduce", timezoneId: "Europe/Rome" });
  await page.addInitScript(([hour, season, weather]) => {
    localStorage.setItem("deepfocus:looked", "1");
    localStorage.setItem("deepfocus:time", String(hour));
    localStorage.setItem("deepfocus:season", season);
    localStorage.setItem("deepfocus:weather", weather);
  }, [sky.hour, sky.season, sky.weather ?? "clear"]);
  await page.goto(`http://localhost:${PORT}/?drift=0,9000`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.documentElement.dataset.scene === "live", null, { timeout: 120_000 });
  // The scene alone: no interface, no veil, no picture of itself.
  await page.addStyleTag({ content: "nav, main, footer, .ocean-veil, [data-first-view-layer], nextjs-portal { visibility: hidden !important }" });
  await page.waitForTimeout(3000);
  const png = await page.screenshot();
  await sharp(png).webp({ quality: QUALITY, effort: 6 }).toFile(new URL(`${name}.webp`, out).pathname);
  console.log(name);
  await page.close();
}
await browser.close();
