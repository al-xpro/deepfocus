<p align="center">
  <a href="https://alxpro.com"><img src=".github/assets/alxpro.png" alt="AlxPro" width="96" height="96"></a>
</p>

<h1 align="center">DeepFocus | Concept landing page</h1>

<p align="center">
  A fictional focus app over a real-time 3D ocean, under the visitor's own sky.
</p>

<p align="center">
  <a href="https://github.com/al-xpro/deepfocus/actions/workflows/ci.yml"><img src="https://github.com/al-xpro/deepfocus/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/al-xpro/deepfocus/releases"><img src="https://img.shields.io/github/v/release/al-xpro/deepfocus?color=0BC6B4" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-all%20rights%20reserved-lightgrey" alt="License: all rights reserved"></a>
  <a href="https://nextjs.org"><img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs" alt="Next.js 16"></a>
  <a href="https://threejs.org"><img src="https://img.shields.io/badge/three.js-r187-000000?logo=threedotjs" alt="three.js r187"></a>
  <a href="https://r3f.docs.pmnd.rs"><img src="https://img.shields.io/badge/React%20Three%20Fiber-9-000000" alt="React Three Fiber 9"></a>
</p>

> `v1.0` is the baseline built by hand in March 2026. `v2.0` moves the whole scene to
> WebGPU, with a simulated ocean. What changed is in the [changelog](CHANGELOG.md).

A landing page for **DeepFocus, a fictional focus app**, designed and developed by
[AlxPro](https://alxpro.com). It's a concept build: the product and its copy are invented
to show how 3D storytelling can carry a landing page. The page sits on a real-time ocean
whose sky, light and water follow the visitor's clock.

**Live:** [deepfocus.alxpro.com](https://deepfocus.alxpro.com)

![The landing page at summer dusk: the headline over a 3D ocean, the sun on the horizon and the promontory to the right, the glass dock at the top](.github/assets/hero.jpg)

<sub>Summer dusk, 8:42 PM.</sub>

## What it does

- A real-time 3D ocean, simulated: thousands of waves added up on the graphics card
  many times a second, as tall as the wind makes them, with foam where they break, surf on
  the rocks and the beach, and spray
- A wind slider, calm to choppy, whatever the weather; until it's moved, the place's own
  wind. It moves everything: waves, clouds, rain, leaves, palms, the volcano's plume
- A sky worked out from how sunlight scatters in the air, clouds with volume that cast
  their shadows on the sea, and the land's own shadows
- WebGPU, and by itself WebGL 2 where the browser has none
- Time of day from the visitor's clock: day, twilight and night blend the sky, light,
  water and exposure, and a time panel sets any hour on a 12-hour clock, its scrubber
  colored by the day's own light (long blue nights in winter), sunrise and sunset marked
- Glass controls in sync with the scene: white under a bright sky, black at dawn, dusk and
  night and under a dim one, tinted by the scene's light, their text at 4.5:1 or better
- A nearly black night sky: about 3,700 stars, constellation lines, a rare shooting star,
  and a moon lit from where the sun really is
- A living sea: a pod of dolphins that cruise, breathe at the surface and leap together on
  real ballistic arcs (porpoising, the occasional breach), with spray, foam and ripples
  in the water itself; seagulls by day in calm weather, a flock passing high or a few
  landing on the water to feed or on the rocks (they and the dolphins leave when the sky
  turns or the sun sets); palms on a small island moving in the wind; and a distant active volcano with a plume of steam
  and a dim crater glow at night
- Focus mode (`F`): the page steps aside for the scene, with 5, 15, 30 or 60-minute focus
  sessions shown as a progress bar; they survive a reload, and a zen bell rings as each
  starts and ends
- The view turns slowly and endlessly; drag, or press the arrow keys, to look around
- A 404 page on the open sea at night
- For agents: an `llms.txt` that says when to use the site, and every page as Markdown at
  its own address (`Accept: text/markdown`), 404s included
- At night the islands and rocks keep a dark version of their own color, never black
- The visitor's real sky: the sun, the moon and its phase, and the weather where they
  are (clouds, overcast, fog, rain, storms with lightning that lights the
  clouds and the waves, snow, hail), from the
  approximate place of their connection, with no prompt, or a precise position if they
  share it; sunrise, noon and sunset presets for their place, and any condition to
  preview; stars hide behind the clouds
- Seasons for that place, each with its own: a few blossoms floating in spring; seaweed
  and lines of foam in summer, the far landscape shimmering in the heat by day and the
  water glowing blue with bioluminescence by night; leaves drifting down in fall; a frozen
  bay, a few floes and the aurora on clear nights in winter; a color of its own for each in
  the low sun, its path and the water; any season to preview, with snow in winter only, hail in summer only and no
  fog in summer
- A rainbow when the rain clears under a low sun
- An About page (`/about`) that says first what's invented, then guides through the ocean: the
  setting (a plan of the bay), the water (its waves drawn, its color, foam and wind), the life on
  it, the sky (a table of the weathers whose rows change its picture, the constellations all the
  way round) and the seasons, with pictures taken in the scene; the same as Markdown for agents
  (`/about/llms.txt`)
- A Contact page where the day is a line of water, with the visitor's time and the author's
  floating on it, and a Privacy page with a drawing of what leaves the browser
- One haze for the whole scene, in the color of the sky's own horizon: islands fade into
  the sky behind them at every hour, and in fog the sea's horizon disappears
- "Save this sky": the scene as it is, without the interface and with a small mark, as a
  wallpaper for the screen, a phone, a desktop or 4K
- An album, "Oceanic Stillness": thirteen calm pieces of about ten minutes each, made
  with Eleven Music, streamed only when the visitor picks one, and downloaded once: a
  service worker keeps each track for later plays and visits
- A waitlist that says it's a concept: the address dissolves into particles and nothing
  is sent
- No third-party requests from the page: fonts are self-hosted, the music streams
  from our own storage only on request, the weather comes through our own route, and
  page views are counted cookieless on the site's own origin (Vercel Web Analytics); the
  place is approximate and never stored
- Fast on a phone: the loading panel waits only for what the first view shows (the
  promontory and the volcano) and loads the rest behind it, fading it in; every shader is
  compiled ahead, side by side, so nothing stalls the first time it shows; models
  simplified to a budget (about 2.7 MB; the promontory's base under the sea is cut off);
  touch devices start with lighter settings, and any device that can't hold 60 frames a
  second steps down once, to a softer picture; gulls out of view aren't drawn
- Findable and hardened: canonical links, Open Graph images, a sitemap, a web manifest,
  structured data, and a Content Security Policy with no inline scripts allowed except
  by hash

## Tech stack

- [Next.js 16](https://nextjs.org) (App Router, statically prerendered) and React 19
- TypeScript and Tailwind CSS 4
- [React Three Fiber](https://r3f.docs.pmnd.rs), [drei](https://drei.docs.pmnd.rs) and
  [three.js](https://threejs.org)'s WebGPU renderer; every shader is written once, in
  three's node language (TSL), for WebGPU and WebGL 2; glTF models simplified and compressed
  with meshopt (`scripts/optimize-models.mjs`)
- Radix primitives for the panels, Framer Motion for the interface
- DM Sans, self-hosted through `next/font`

## Architecture

```text
app/                    layout, metadata, the page; loaderTone.ts colors the loading panel
                        for the visitor's hour before the first paint
app/about/              what this is, and a field guide to the ocean; the same as Markdown (llms.txt/)
app/contact/, privacy/  their words are data, drawn as pages and written as Markdown
app/markdown.ts         the site as Markdown for agents (llms.txt, markdown/)
app/api/sky/            the visitor's place and weather: validated, cached, rate-limited
components/             the page, dock, glass panels, focus mode, the album, credits
  Scene.tsx             the scene, or a still backdrop with neither WebGPU nor WebGL 2
  skyStore.ts           the live sky: place, weather, wind, a condition chosen to preview
components/scene/       the 3D scene
  world.ts              the sky, the sea and the picture, moved on once a frame
  sea/                  the waves a wind raises (spectrum.ts, tested), moved on the GPU
                        (waves.ts), the water's surface (sea.ts), the surf (shore.ts, tested)
  air.ts, skyLight.ts   sunlight in a real atmosphere, and the sky as one function
  clouds.ts             the clouds, marched into a map of the sky a strip a frame
  breeze.ts             the wind for everything airborne
  picture.ts            the finished picture: full-range light, glare, the grade
  landShadows.ts        the land's shadows, drawn from the sun when it has moved
  quality.ts            what's drawn on each device, and what gives way (tested)
  OceanScene.tsx        stars, constellations, comets, the camera
  SceneEncounters.tsx   lights; mounts the landscape, the dolphins, the gulls, the effects
  landscape.tsx         the models in their places, the volcano and its plume, the palms
  timeUtils.ts          sun and moon (position, phase), sun times, the scene snapshot
  weather.ts, season.ts the weather and the seasons, and what each changes (tested)
  dolphins/             the dolphins: a pure, tested behavior module and its renderer
  life/                 seagulls: fly-bys, feeding on the water, perching on the rocks
  fx/                   spray, foam and ripples; rain, snow, hail, lightning; what drifts on
                        the water each season
public/models/          glTF models (see CREDITS.md)
```

**One clock drives the scene.** Every frame, the scene date (the real time, or the hour
picked in the time panel) becomes a snapshot: the sun's elevation, and three factors for
noon, twilight and night. The sky is worked out from it, and everything else takes its
light from the sky: the sea mirrors it, the land is lit by it, the haze is its horizon.

**The sea is added up, not drawn.** A wind speed gives a spectrum: how much energy waves of
each length carry (JONSWAP, as oceanographers measured it). A Fourier transform in ordinary
render passes turns it into moving water, three sizes of waves at once, so it runs on WebGL
2 as well. What floats asks the same water how high it stands and how it leans.

**The dolphins think on their own.** Their behavior is a pure module
(`components/scene/dolphins/brain.ts`) with tests: they cruise under the surface, steer
around the rocks' real footprints and each other, keep formation by steering, and surface
to breathe. A leap is a burst of speed, then a ballistic arc (y = v₀t − ½gt²) to a planned
height, then a dive; pod-mates nearby join a beat apart. They leap often by day, rarely at
night, and never under reduced motion.

## Getting started

Requires Node.js 20.9 or later (CI and production use 24).

```bash
npm install
npm run dev         # http://localhost:3000
npm run typecheck
npm run lint
npm test            # unit tests: the dolphins, the weather, the seasons, the sky (Vitest)
npm run build       # then allows the pages' inline scripts in the CSP by their hashes
npm run test:e2e    # after a build: the pages, the keyboard, the headers (Playwright)
```

No environment variables yet.

## How this was built

I'm the developer on this project. The first version was built by hand, without AI coding
agents, from 22 to 31 March 2026, and published as [`v1.0`](https://github.com/al-xpro/deepfocus/releases/tag/v1.0)
in November 2026.

Since then it's developed in the open with AI coding agents
([Claude Code](https://claude.com/claude-code)), the way a lead works with a pair
programmer. I own the decisions, the specs and the code that ships:

1. **Decide.** Before a milestone, an agent interviews me about every open decision, one
   round at a time, until nothing is left assumed.
2. **Spec.** The decisions become an issue with context, a goal and acceptance criteria,
   split into small slices that each work end to end.
3. **Implement on a branch.** The draft passes typecheck, lint and the build before I see
   it.
4. **Review and change it locally.** I run it on desktop and phone, by day and by night,
   and change the code myself where it needs it. Nothing is pushed before I've used it.
5. **Pull request.** What, Why and How to test, linked to its issue. CI has to pass, and I
   merge.

Commits drafted with an agent carry a `Co-Authored-By` trailer, so the history is honest
about how the work was done. The [project board](https://github.com/users/al-xpro/projects/8)
shows the work in progress.

## Roadmap

- [`v1.1 — Interface`](https://github.com/al-xpro/deepfocus/milestone/1): a modern,
  minimalist interface, one focus style, real dialogs, focus sessions, licensed
  self-hosted sound
- [`v1.2 — Living ocean`](https://github.com/al-xpro/deepfocus/milestone/2): lighter
  models, a pod of dolphins that leap together, seagulls, palms in the wind, an active
  volcano
- [`v1.3 — Real sky`](https://github.com/al-xpro/deepfocus/milestone/3): the real sun,
  moon, seasons and weather for the visitor's place (clouds, fog, rain, storms, snow,
  hail), each season's own on the water, the rainbow and the aurora, the album, any sky
  saved as a wallpaper, and the field guide
- [`v1.4 — Fast and findable`](https://github.com/al-xpro/deepfocus/milestone/4):
  measured speed (staged loading, lighter models), security headers, search and social
  metadata, cookieless analytics, end-to-end tests
- `v2.0 — A real ocean`: the scene on WebGPU, a simulated sea with its own wind, clouds with
  volume, surf, storms, shadows, and About and Contact pages

## Contributing

Issues are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), the
[code of conduct](CODE_OF_CONDUCT.md) and the [security policy](SECURITY.md).

## Credits and license

The 3D models, textures and fonts come from other authors; each is listed with its license
in [CREDITS.md](CREDITS.md).

© AlxPro. All rights reserved. The code is public so it can be read and reviewed. It is not
licensed for reuse or redistribution. See [LICENSE](LICENSE).
