<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# DeepFocus: rules for agents

DeepFocus is a concept landing page for a **fictional** focus app, over a real-time 3D
ocean whose sky follows the clock. Designed and developed by AlxPro. Never present the
product, its waitlist or its copy as real.

## Commands

```bash
npm run dev         # http://localhost:3000
npm run typecheck   # next typegen && tsc --noEmit
npm run lint
npm test            # unit tests (Vitest, *.test.ts)
npm run build       # next build, then the CSP's script hashes (scripts/csp-hashes.mjs)
npm run test:e2e    # end-to-end smoke tests on the build (Playwright, e2e/*.e2e.ts)
```

Run typecheck, lint, the unit tests and the build before every commit. CI runs them,
then the end-to-end tests.

## Where things live

```text
app/                    layout, metadata (site.ts: the address and author; JSON-LD in the
                        layout), robots, sitemap, manifest, the Open Graph image, the page;
                        loaderTone.ts colors the loading panel (components/SceneLoader.tsx)
                        for the visitor's hour before the first paint
app/about/              the About page: first what DeepFocus is (fictional) and who made it, then a
                        field guide to the ocean. Its content is in guide.ts (also served as Markdown
                        by llms.txt/route.ts); the plan of the bay, the waves, the dolphins, the gulls,
                        the night sky and the heat shimmer are drawn; Weathers.tsx, the table whose
                        rows change its picture (still ones), from the scene's own rules; pictures
                        (photos/) taken in photo mode (?camera=, ?drift=); the Open Graph image is the
                        hero (opengraph-image.jpg)
app/contact/            the Contact page: the address, one day drawn as a line of water with the
                        visitor's time and Alex's on it (OneDay.tsx; hours.ts, tested), and where else
                        to go. app/privacy/ the Privacy page. Their words are data (contact.ts,
                        privacy.ts; words.ts the types), drawn by components/Words.tsx and written as
                        Markdown by app/markdown.ts
app/markdown.ts         the site as Markdown for agents: /llms.txt, and every page at its own
                        address for `Accept: text/markdown` (rewrites in next.config.ts, to
                        app/markdown/)
app/api/sky/            the visitor's place and weather (validated, cached, rate-limited)
public/sw.js            the service worker that keeps each album track after its one download
components/             interface: page, panels, the album (album.ts), the focus bell (bell.ts),
                        loader; timeTrack.ts colors the time scrubber by the day's light
  Scene.tsx             the scene, or a still backdrop where the browser has no WebGPU or WebGL 2
  SceneLoader.tsx       the loading panel; its bar fills at an even pace, by the time that's left
                        (loadPlan.ts, tested), from the stages the scene reports (loadMarks.ts)
  WindControl.tsx       the wind slider, calm to choppy, whatever the weather (windPreference.ts)
  skyStore.ts           the live sky: place, weather, the condition chosen to preview
  GlassPanel.tsx        the panels: a popover on desktop, a sheet on phones; the popover's glass
                        and its arrow are one outline (panelShape.ts, tested); GlassShade.tsx darkens
                        dark glass where it lies over the white Join button
  SiteFooter.tsx        every page's footer, with the studio's VAT number
components/scene/       the 3D scene (React Three Fiber, on three's WebGPURenderer: WebGPU, or by
                        itself WebGL 2 where there's none; `?webgl` in the URL forces that)
  world.ts              the sky, the sea and the picture, moved on once a frame; useWorld()
  OceanScene.tsx        what the scene is made of: stars, constellations, comets, camera
  nodes.ts              what the shaders share. They're all written in TSL (three's nodes)
  sea/spectrum.ts       the waves a wind raises (pure, tested); waves.ts moves them on the GPU
                        (a Fourier transform in ordinary passes) and says how high the water
                        is: heightAt() in a shader, buoy() on the page
  sea/sea.ts            the water's surface and color; extras.ts what lies on it: ripples, rain
                        rings, ice, foam lines, plankton; shelter.ts calm water by the land
  sea/shore.ts          where the sea meets the land: the waterlines' map, measured from the models
                        by shore.test.ts into shore.json (`npx vitest run -u` again when a model
                        or its place changes), and the surge that moves all the surf;
                        shoreNodes.ts the surf in the shaders: foam, breakers, wet rock, swash
  air.ts                sunlight in a real atmosphere (Hillaire), and the sun's disc
  clouds.ts             the clouds, with their volume: marched into a map of the sky a strip a frame;
                        their shadows on the sea
  breeze.ts             the wind for everything airborne: clouds, rain, petals, the plume, the gulls
  skyLight.ts           the sky as one function of a direction: air, clouds, moon, aurora,
                        rainbow, night. The dome, the reflections, the land's light and the
                        haze all read it
  picture.ts            the finished picture: full-range light, the sun's glare, the grade, the
                        heat shimmer; compiles shaders ahead
  quality.ts            what's drawn on each device, and what gives way, one way, on one that can't
                        hold 60 frames a second: tried behind the loading panel, then watched (tested)
  softwareGpu.ts        no GPU (software WebGL): a lighter picture, drawn off the canvas and put on it once
                        it's done, each frame asked for after the page has had a rest
  constellations.ts     the constellations the night sky draws (the About page draws them too)
  skyLights.ts          when the rainbow, the aurora, the heat shimmer and the bioluminescence
                        show (tested)
  atmosphere.ts         the haze's thickness for a weather (tested), and its colors
  SceneEncounters.tsx   lights; mounts the landscape, the dolphins, the gulls, the water effects
  landMaterial.ts       the land's look: haze, night, snow and rain on it, wind in the palms
  landShadows.ts        the land's shadows, on itself and on the sea: drawn from the sun when it has moved
  landscape.tsx         placed models: promontory, beach and its palms, rocks, the volcano
  palms.ts              where each palm stands on the beach, by hand; the sand under them is measured
                        by palms.test.ts into palmGround.json (`npx vitest run -u` again)
  beachShape.ts         the beach's sand, shaped into a shore as it arrives
  dolphins/             the pod: brain.ts (pure behavior, tested) and Dolphins.tsx
  life/Gulls.tsx        seagulls: fly-bys, feeding on the water, perching on the rocks
  life/gullPose.ts      the gull's poses without a rig: its wings in a shader, head, legs, feet
  life/rockMap.ts       the rocks' heights and the gulls' perches, measured from the models
                        by rockMap.test.ts into rockMap.json (`npx vitest run -u` again
                        when a rock or its place changes)
  life/lifeZones.ts     where gulls float, for the dolphins to keep away
  fx/                   water contact (spray, foam, ripples), the surf's spray; rain, snow, hail, lightning;
                        what drifts on the water each season: blossoms, seaweed, leaves,
                        floes (SeasonDrift.tsx, seasonShapes.ts)
  sceneFrame.ts         the snapshot for this frame, where the view looks, the haze color
  loadStage.ts          two loading stages: the first view's models, then the rest
  pass.ts               the full-target passes the waves, the air, the clouds and the picture are made of,
                        compiled ahead before anything moves
  precompile.ts         shaders compiled ahead: the whole scene before its first frame
                        (SceneStart in OceanCanvas.tsx), later models before they show (useWarmed)
  placements.ts         where each model sits (landscape.tsx adds its look)
  sceneConfig.ts        day, twilight and night values for every scene parameter
  timeUtils.ts          sun position and the scene snapshot for a moment
  sceneParams.ts        the time override, the place, the weather the scene fades toward
  weather.ts            the weather model: observations and presets to intensities (tested)
  season.ts             the seasons; the color each gives the sun and the water; which weathers
                        each allows; ice and snow (tested)
  ice.ts                winter: the frozen bay's place
components/wallpaper.ts "Save this sky": captures a frame (scene/WallpaperCapture.tsx)
public/models/          glTF models (third-party, see CREDITS.md)
```

## Rules

- **Third-party assets:** add only assets whose license allows a public repository and a
  portfolio site. Prefer CC0 and CC BY; never add NonCommercial (NC) or "editorial use"
  assets: the site is shown in a studio's portfolio. There are none (the dolphin and the
  seagull were replaced with CC BY models, brought to life in code). List every asset in
  `CREDITS.md`: title, author, source URL, license, and what was changed.
- **Nature only:** the scene shows the sea, the sky, the land and its flora and fauna.
  No buildings, boats, lighthouses or other man-made objects.
- **Models:** give every model a budget in `scripts/optimize-models.mjs` and run it
  (simplify, meshopt, WebP) before adding the model; state its triangle count and size in
  the pull request. Distant objects need a few percent of a source model's triangles.
  The scene is about 2.7 MB of models (brotli) and 120K triangles in the files; most of
  it is the promontory, which keeps its texture and its full resolution (only its base
  under the sea is cut off: `cutBelow`). Anything new has to justify its weight.
  A model that isn't in the starting view loads in the second stage (`loadStage.ts`).
- **The frame loop:** no allocations inside `useFrame` (reuse vectors, colors and
  arrays), and no React state updates per frame. Read the scene snapshot; don't recompute
  it per component.
- **Both renderers:** write shaders in TSL (`nodes.ts`), never GLSL or WGSL, and no compute:
  WebGL 2 has none. Check every change with and without `?webgl`. Tone mapping comes last, on
  the whole picture (`picture.ts`): `toneMapped: false` does nothing, and light is in the
  scene's own units, the sky's.
- **No stalls:** nothing may compile a shader on its first draw. Anything mounted from the
  start is compiled with the scene; a model that arrives later is hidden until its shaders
  are ready (`useWarmed`), also what stands behind the viewer (three leaves it out of a
  compilation: picture.ts), and on WebGL it's drawn once, unseen; new variants of a material (`transparent`) are
  compiled ahead too. No synchronous reads from the GPU (`readPixels` into a buffer with
  a fence instead), and no geometry work in the page that can be measured ahead
  (rockMap.ts). Nothing is read back from the GPU every frame (Waves.askHeights): on WebGL it
  stalls. Measure a change's GPU time per frame with timer queries, not only
  its frame rate on a fast GPU.
- **No third-party requests before the visitor acts:** no trackers, no embeds, no CDN
  scripts on load. Self-host fonts, decoders and media. The page talks only to our own
  `/api/sky` and to Vercel Web Analytics on the site's own `/_vercel/insights` (page
  views, cookieless: the only analytics); the server asks the weather service. The
  visitor's place is approximate, used only for their sky, and never stored.
- **Security headers:** the Content Security Policy lives in `next.config.ts` (production
  only). A new origin needs its own line there; inline scripts are allowed only by their
  hashes, added after `next build` by `scripts/csp-hashes.mjs`: never `'unsafe-inline'`
  for scripts.
- **Accessibility:** one focus style on `:focus-visible`; every control has a name that
  says what it does; panels close on Escape and return focus; respect
  `prefers-reduced-motion`; text contrast AA in day and night states and in every weather
  (measure it over the scene: a checker can't see through the glass); a state shown as a
  fill also shows in high contrast mode (`forced-colors` in globals.css).
- **The Privacy page says what the code does:** a change to what's asked, sent or kept
  (`api/sky`, `skyStore.ts`, `sw.js`, local storage, analytics) changes
  `app/privacy/privacy.ts` too.
- **Interface copy and comments in English.**
- **Secrets:** environment variable names only, never values. `.env*` files are never
  committed.

## How changes are made

- Every change goes through a pull request; nothing is pushed to `main` directly, and
  nothing is force-pushed. Only the maintainer merges, by squash (the ruleset on `main`
  allows nothing else).
- Branch per issue: `feat/12-control-dock`, `fix/18-time-panel-escape`.
- Conventional Commits (`feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`,
  `style`), with a `Co-Authored-By` trailer on commits drafted with an agent.
- Pull requests use the template (What, Why, How to test, Screenshots) and `Closes #n`.
