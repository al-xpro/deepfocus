# Changelog

All notable changes to this project, newest first. Versions follow
[semver](https://semver.org).

## v2.0 · 2026-12-26

A real ocean. The whole scene moved to WebGPU (and by itself to WebGL 2 where there's
none), and everything in it takes its light and its motion from one sky and one wind.

### Added

- A simulated sea: thousands of waves added up on the graphics card, with foam where they
  break. What floats rides it and leans with it.
- A wind slider, calm to choppy, whatever the weather; until it's moved, the place's own wind.
  It moves the waves, the clouds, the rain, the leaves, the palms, the plume and the gulls.
- Surf where the sea meets the land: breakers and wet sand at the beach, water climbing the
  rocks, spray in a strong wind.
- Clouds with volume, their soft shadows on the sea, and the land's own shadows.
- Storms with lightning that lights the clouds from inside and glints on the waves, bolts that
  branch, curtains of rain far off. Never more than three flashes a second.
- A color for each season, in the sun's light, its path on the water and the sea: rose gold in
  spring, amber over turquoise in summer, copper in fall, pale silver over steel grey in winter.
- An About page that says first what's invented and who made it, then guides through the ocean. It
  takes the place of the field guide (`/guide`), with a new chapter on the water, the
  color of each season, a table of the weathers whose rows change the picture above it, and every
  picture taken again in the new scene.
- A Contact page: the address, and the day as a line of water, with your time and mine on it.
- A drawing of what leaves the browser on the Privacy page.
- A Privacy page: what the site knows about a visit (a rough place for the sky, a
  cookieless page count), and who to write to.
- Markdown for agents: every page answers in Markdown at its own address when it's asked
  for with `Accept: text/markdown`, a missing one with a Markdown 404. `llms.txt` says
  when to send someone here, and when not to.
- The studio behind the site, in the structured data (description, contact, address, VAT
  number) and in every footer, with its VAT number.
- The left and right arrow keys look around, for whoever doesn't drag.
- High contrast mode (`forced-colors`): the glass gets edges, and what's chosen or marked
  takes the system's highlight.

### Changed

- The sky, worked out from how sunlight scatters in the air; a small, realistic moon; a nearly
  black night with clearer constellations; a shooting star only every few minutes.
- The frozen bay and the ice adrift: floes, snow and wet edges. None where the view can go.
- Bioluminescence lives in wide shoals that light up as waves pass, thickest at the rocks.
- Touch devices start with lighter settings, and any device that can't hold 60 frames a second
  steps down once, to a softer picture: tried behind the loading panel, so it's settled when the
  ocean appears.
- The palms on the beach stand as palms grow: a close group, tall and short, leaning their own ways,
  and one alone. They stood in an even row.
- The loading bar fills at an even pace and is full as the ocean opens. It counted files: it stood
  still, jumped, and then waited full.
- Without a GPU the page no longer stands still while the ocean is drawn, and everywhere the scene's
  passes are compiled ahead, one after the other. In a PageSpeed-like Lighthouse run the score goes
  from 70 to between 85 and 89 on a phone (blocked time from 3.5 s to about 0.5 s) and from 74 to 100
  on a desktop.
- The sun behind clouds: a pale disc when it's cloudy, a brighter place in the clouds in rain,
  storms, snow and hail. It was a hard white ball in every weather.
- Without a GPU (as on PageSpeed's servers) the sea is drawn softer and with fewer points, and
  the page gets a rest between frames: about 230 ms a frame instead of 740.
- The glass turns dark with white text under a dim sky by day too (overcast, fog, rain,
  snow), not only at dusk and night; panels have a little more body, and their quieter
  text is stronger. The dock, the panels and the email field now keep a contrast of 4.5:1
  or more in the 16 skies they were measured in (at worst, the typed email had 1.7:1, on a
  cloudy winter noon).
- The email field is dark glass at every hour: it sits on the shade behind the headline.
- The guide gives bearings as on a clock face ("at five o'clock"), not by left and
  right alone.

### Fixed

- The 404 page is open sea in the visitor's own weather, rain and snow included. It kept the frozen
  bay and the calm water of rocks that weren't there.
- The first turn toward the sea stacks, the beach or the volcano no longer freezes: what stands
  behind the viewer is made ready ahead too (it froze for 1.3 s on a processor slowed four times).
- The arrow of each panel: it was a second piece of glass laid over a gap in the panel's
  edge, a slightly different color, its edges not meeting the panel's, and in Safari the
  gap never opened, so a line crossed its foot. Panel and arrow are now cut from one piece,
  to one outline.
- A panel's edges as it opens: for a moment the top one was twice as thick and the bottom one
  missing, on screens at one pixel to the point. The rim is a line of its own now, and the glass
  fades in where it stands. Going from one panel of the dock to another no longer shows both.
- The Join button keeps its color while a panel is open. Dark glass shades itself a little where it
  lies over the button, so the words there keep 4.5:1.
- What IBM's Equal Access checker found: content outside landmarks, names that didn't
  match their visible labels, an unnamed complementary region, redundant table roles,
  definition lists, links that opened a new tab without saying so, and a canvas without a
  description.

## v1.4 · 2026-12-05

Fast and findable.

### Added

- Findable: canonical links, an Open Graph image for the home page, robots,
  sitemap and a web manifest from the app, structured data for the site, the concept
  and its author.
- Security headers: a Content Security Policy with no `'unsafe-inline'` for
  scripts (the pages' own inline scripts allowed by hash after the build), framing
  refused, HSTS, `nosniff`, a referrer policy, and a permissions policy that allows only
  geolocation, on this site.
- Vercel Web Analytics: page views, cookieless, on the site's own origin.
- End-to-end smoke tests on the production build (Playwright, desktop and phone): the
  pages, the canvas, the keyboard, the files for search engines and agents, the headers.
  CI runs them after the unit tests.

### Changed

- The frozen bay is clear ice the color of the water, like the pancakes and floes
  adrift nearer: plates of the floes' own pale blue-green, as see-through as they are,
  paler along each rim, with thin seams of new ice between them instead of black
  cracks. The field guide's picture of it is retaken.
- No stall the first time something shows: every shader the scene can draw (the
  islands behind the starting view, rain, snow, hail and lightning, each season's drift,
  the rainbow, the aurora) is compiled at once, side by side, before the first frame,
  and a model arriving later stays hidden until its own are ready. Shader error checks
  are on in development only. With a desktop GPU in a phone-sized window, the scene is
  ready in 0.7 s instead of 3.7 s, waiting 24 ms on the compiler instead of 1.9 s, and
  the first drag, season and weather compile nothing (the first winter froze a frame for
  0.3 s).
- The horizon's color is read back without stopping the page (into a buffer, picked up
  a frame or two later), at most eight times a second while the weather changes: a
  change of weather spent up to 1.5 s waiting on the GPU, now a few milliseconds.
- A change of weather no longer stutters on a phone. The sky's light on the land and
  the animals (the environment map) was rebuilt whole, up to eight times a second for
  the few seconds the clouds take to fade in, and each rebuild was about fifteen frames'
  worth of GPU work in one frame (measured with an Apple GPU: up to 38 ms in a frame
  against 1.2 ms for the whole scene). It is now built one draw per frame into a texture
  of its own, and the light the models read eases toward each new one: under 4 ms of
  GPU work in any frame, two to four times less in all, the same light at rest, and the
  light on the land follows the clouds as smoothly as before. A sky that jumps (another
  time, season or place) still gets its map whole on the same frame, so the light on the
  land never trails the sun.
- On a computer without a GPU, where the browser draws WebGL in software (as
  PageSpeed's servers do), the scene asks for its next frame only once the last one is
  done, instead of at every refresh, and starts at 1× the screen's pixels: the page no
  longer stops for each frame. In a PageSpeed-like Lighthouse run (mobile, software
  WebGL) the blocking time falls from 145 s to about 16 s, the Speed Index holds at
  8 s (it swung between 13 and 22 s), and the run always finishes (it timed out every
  time). Devices with a GPU are unchanged.
- The gulls' map of the rocks and their perches are measured ahead, from the models
  (`life/rockMap.json`, written by a test), instead of by casting rays in the page as the
  rocks arrived (about 0.7 s on a slow phone).
- The view opens still and starts its slow turn 15 seconds after the scene is shown
  (as it picks up again after a drag).
- The dolphin and the seagull are new models under CC BY (Sky4gj's dolphin, Julian
  Johnson-Mortimer's "seagull v1"), in place of the NonCommercial ones, so the scene can
  be shown in a studio's portfolio. Both come still; they move in code. The dolphins bend
  along the curve they travel, sweep up out of the water on one smooth curve (dipping for
  a run first), arch over the top of a leap with water streaming off the flukes, and a
  breach twists onto its side; to breathe they roll up through the surface, head, back and
  fin. The gulls fold their wings along their sides as birds do, flare to land with their
  wings held up a moment, crouch and open them high to take off (pattering off the water),
  stop a spell of beats on a level downstroke, fly higher in flocks, stand flat-footed on
  level rock, and lift a wing to preen it, the head turned round into it; their feathers
  are matte, their wings a gull's pale grey with dark tips. Their paths keep clear of the
  rocks (checked against the rocks' real shapes, not circles on the water).
- Faster on a phone: the loading panel waits only for the first view (the sea,
  the promontory, the volcano); the beach, the stacks, the dolphins and the gulls load
  after it and fade in. On a slow 4G phone profile the panel leaves after 11 s instead of
  21.5 s, on 4G after 3.0 s instead of 4.8 s; the page's largest paint comes at 0.7 s
  instead of 4.5 s.
- Lighter models: the volcano (10K to 2.6K triangles, 286 to 92 KB), the palms (12K to
  5.1K), and the promontory without its base under the sea, which the water always hid
  (70K to 59K triangles, 1.11 to 1.02 MB; everything above the water as it was). The
  scene's models are 2.7 MB in all (were 3.0).
- One light fewer (the ambient folded into the sky's light, the same image); gulls out of
  view and out of the sea's reflection aren't drawn; a device that can't hold about 45
  frames a second gets a lighter resolution, decided once a few seconds after the scene
  appears and never changed while looking around.
- The README's picture: the page at summer dusk. The field guide's rainbow, retaken with
  the smaller beach.

### Fixed

- Without WebGL (turned off, a privacy mode, or a GPU the browser won't use with no
  software fallback) the page gave way to the browser's "This page couldn't load": the
  scene's renderer couldn't be created. The page now opens over a still night-blue
  backdrop instead of the scene, the 404 page too, and an end-to-end test checks it.
- On phones the first panel opened flew up to the top of the screen and fell back into
  place: the sheet's spring started with a fling. Later opens were already smooth.
- The field guide put the aurora "to your right up north": north is on the left of the
  starting view, beside the volcano (south of the equator, on the right).
- Gulls in a flock no longer slow to half speed and rush as they pass the viewer: their
  paths' length is sampled finely enough for a steady pace across joins of very different
  lengths (landings and take-offs too).
- The gulls' and dolphins' shaders compile as they load, for the screen and the sea's
  reflection, instead of on their first appearance: a flock entering the view stalled
  the frame for a third of a second.
- No dolphin stands at the viewer's spot for a moment as the second stage loads: each is
  hidden until the pod has placed it.
- v1.4 didn't deploy: on Vercel, Next builds through Vercel's adapter, which writes
  the pages and the headers to `.next/output` before the build's last step, so the CSP's
  script hashes found no pages and the build failed. The hashes are now read from those
  pages and added to the headers Vercel deploys, as well as to those `next start` serves.
- The promontory's reflection flickered while dragging the view, most on calm, sunny
  days: the sea's mirror was drawn at a fixed 512 × 512 with no anti-aliasing, and the
  canopy's coarse, jagged texels jumped from one frame to the next as the view turned.
  The mirror is now half the canvas's resolution with 4× multisampling, and the
  reflection moves as steadily as the land.

## v1.3 · 2026-12-01

Real sky.

### Added

- Each album track is downloaded once per visitor: a service worker (`public/sw.js`)
  downloads it in full on its first play, streaming it to the player as it arrives,
  keeps it, and answers every later request (seeks, replays, next visits) from it.
- A beach in place of the rock reef: DEEP C's "Beach 003" (Sketchfab Standard), a scan of
  sand, simplified from 365K to 20K triangles (12 MB to 0.38 MB) and made lit: a low island
  about 170 m across, its hollows lifted out of the sea and its edge running down under
  it like a shore (shaped in the scene; the file is untouched); four palms stand on it.
  It's dark at night.
- The field guide's Open Graph image: its cover, with its title and lead.
- An album in the dock, "Oceanic Stillness": thirteen calm pieces of about ten minutes
  each, made with Eleven Music, streamed from Vercel Blob (AAC, 9–10 MB a track) only
  when the visitor picks one, with the system's media controls.
- The field guide as Markdown for agents (`/guide/llms.txt`): "For agents" on the guide
  opens it, and `llms.txt` lists it.
- Seasons: the date and the place's latitude set a season. A cold winter cools
  the light and turns the sea steel grey; a warm sea turns turquoise. Each season adds
  its own on the water, a few of each around the viewer (the ocean stays clear): spring,
  blossoms of cherry, plum, frangipani and hibiscus floating in loose rafts, with petals
  blowing in the wind; summer, a few strands of kelp and clumps of sargassum and long,
  broken lines of foam along the current;
  fall, maple, birch, oak and ginkgo leaves drifting down and floating; winter, a frozen
  bay behind the starting view (pack ice breaking into floes toward its edge, drawn in the
  water's shader), whatever the weather, and a few clear pancakes, floes and growlers
  of ice adrift nearer, the color of the water. Snow settles on the land while it snows. The dolphins and the gulls keep
  off the ice. The time panel previews any
  season (spring, summer, fall, winter): its solstice or equinox for the place's
  hemisphere. Snow can be previewed only in winter, hail only in summer, and fog in any
  season but summer.
- A rainbow when rain clears with the sun under 42°: one bow, opposite the sun,
  lingering a minute or two.
- The aurora on clear winter nights: curtains of green and violet low over the pole,
  strongest at high latitudes, faint at mid ones, none in the tropics, behind the clouds.
- Summer's heat shimmer: on sunny summer days everything far off wavers (the promontory,
  the reef and its palms, the volcano, the far ocean) in a milkier haze, while the rocks
  near the viewer stay still.
- Summer's bioluminescence: on dark summer nights the water lights up blue where it
  moves: sparks on the crests, the surf around the rocks, a little in the rain's rings.
- A field guide (`/guide`, linked from the footer): a travel guide to the ocean as a photo
  essay, one entry per thing it can show, each with a picture taken in the scene from
  somewhere other than the visitor's spot, and when it's best seen. Photo mode
  (`?camera=`, `?drift=`) takes the pictures.
- Hail, a summer weather: a dark sky, a little rain, white stones falling fast
  that hop once off the sea, rings on the water, now and then distant thunder. Live
  weather with hail (WMO 96, 99) shows it too.
- Snow falls as snowflakes: small six-armed crystals turning as they fall (a soft dot
  when only a few pixels across); snowflakes and hailstones are translucent, in the air's
  own color.
- Stars and constellations hide behind the clouds, and clouds show at night (faintly lit
  by skyglow, more by the moon): in a partly cloudy night they drift across the stars and
  cover about half of them; under overcast or in fog no star shows. A partly cloudy sky
  has more cloud, overhead too.
- The gulls and the dolphins leave when the sky turns (cloudy, fog, rain, storm, snow,
  hail) and as the sun sets: resting gulls take off, arriving ones turn away, the pod
  dives out of sight. They come back with calm weather by day.
- A zen bell rings as a focus session starts and as it ends, with or without the ocean
  sound (which dips under it); the end bell is set on the audio clock, so it rings on
  time in a background tab. Sessions can also be 5 minutes.
- "Save this sky": a dock button saves the scene as it is, without the interface,
  with a small DeepFocus mark in the corner, at the screen's size, a phone's (1290 ×
  2796), a desktop's (2880 × 1800) or 4K; one frame rendered on demand, so the drawing
  buffer is never kept. Phones get the share sheet.
- A haze for the whole scene in the color of the sky's own horizon, measured from the
  sky shader in eight directions whenever the sky changes and mixed in before tone
  mapping; each island takes the haze of the sky behind it. In fog the islands and rocks
  stay faint and the sea's horizon disappears into the lower sky.
- Rain and snow on the water: tiny rings near the viewer.
- Gulls preen on the rocks (the head turned back into a wing, nibbling); gliding, their
  wings open and close a little and their tips flutter faintly in the wind, and gusts rock
  the body.
- `?life=perch`, `?life=feed` or `?life=fly` shows only that kind of gull episode, for
  review.
- At night the promontory, the rocks, the reef, the palms and the volcano were pure black
  while their reflections kept their color: the night's exposure put them under the toe
  of the tone curve, which maps the darkest values to zero, and the palms and the volcano
  were capped to a black sky. They now keep a dark version of their own color, and their
  reflections are unchanged. The volcano, 18.5 km out, stays a silhouette just off black
  (fainter still in fog, rain, snow and storms).
- In development (`npm run dev`) the volcano was bright at sunrise and sunset, and the
  haze was a hand-tuned table rather than the sky: React runs each memo twice there, and
  the scene the horizon is measured in lost its sky to the second run, so the probe read
  an empty sky. The volcano is now about a third as bright as the sky behind it around
  sunrise and sunset.
- Shooting stars crossed in front of the clouds: they now pass behind them, like the
  stars.
- Nothing on the page could stick to the top while scrolling (`overflow-x: hidden` on
  both the root and the body made the body a scroll container that never scrolls).
- A previewed season fell back to the one before from midnight to 1 a.m. east of
  Greenwich (the aurora and the ice vanished in a winter preview in Rome): the day was
  counted in UTC, and the preview shows the season's first day.
- The volcano glowed orange at sunrise and sunset, and stood out as a lit brown or pale
  cone for hours after sunrise and before sunset: its haze came from eight directions
  blended over half the horizon (which carried the sun's red glow round to it), its
  crater glow came on with the sun's height rather than the dark, and its "never brighter
  than its sky" cap was set before tone mapping, which squeezed it up to nearly the sky's
  own brightness on a bright day. It now takes the sky measured right behind it, is drawn
  in that sky's color, about half as bright as its sky at every hour, its steam never
  brighter than the sky, and it glows only after dusk.
- The palms glowed, washed out, at night: their colors were lifted on the model's shared
  materials, so the lift compounded on every mount (twice in development, again on each
  hot reload). They now have their own materials and the model's own colors, are never
  brighter than the sky behind them, and turn white only where snow settles on them.
- Winter's floating ice flickered: it bobbed by more than it stood above the water.
- Floating blossoms and leaves flickered, half hidden, and seemed to hover: they rocked
  through the water's surface and were mirrored in the sea right under themselves. They
  now lie just above the water, barely rocking, and stay out of the reflection; there are
  fewer of them, and none in the foreground.
- The moon was drawn on the sea after it had set; it now sets, and the islands pass in
  front of it. The sun's disc no longer shows under the horizon either.
- Red streaks on the sea at dusk and a maroon cast at night (three's water squared the
  sunset color; the night sky took the color of the air's extinction).
- The promontory and the volcano turned white in fog, rain, storms, snow and under cloud
  (a fixed haze color was mixed in after tone mapping, brighter than the dark sky).
- The puff of mist when a dolphin surfaced looked like a gas flame: removed.
- Dolphins leapt among gulls floating on the water: the pod now keeps away from them.
- The reef's palms turned into white ghosts in fog and storms (they took the average
  haze, not the sky behind the reef).
- A seam in thick fog where the horizon's measured colors met (they're now joined by a
  smooth curve).
- Stars for a real place follow its sun, not a fixed evening schedule.
- A real sky: the sun, the moon and its phase for the visitor's place, and the
  weather there now (clouds, an overcast deck, fog, rain, storms with lightning, snow),
  fading in over a few seconds. The place comes from the connection (no prompt), the
  time zone, or a precise position the visitor chooses to share; our own route
  (`/api/sky`) validates it, rounds it to about 11 km, asks Open-Meteo (cached ten
  minutes) and is rate-limited. The time panel shows the place, the weather and the
  real sunrise, noon and sunset, and previews any condition. Daylight now counts from
  30° of sun, so a low winter sun reads as day, not as a long sunset.

### Changed

- Panels on desktop have a caret pointing at the button that opened them. The dock's
  panels line up with the dock's right edge; the credits open centered on their link.
- The sea stacks keep their rock's color in the low sun: lit head-on by the sunset's
  orange, they glowed a flat orange-brown with no detail. Their own color is held under
  a saturation ceiling (warm, but rock).
- The field guide's night sky is a keyboard stop only on narrow screens, where it pans,
  and its focus outline shows.
- The field guide, redesigned: four chapters (the setting, life on the water, the sky,
  the seasons), a contents list that stays beside the text on large screens and a bar of
  chapters at the top on small ones, both scrolling inside with fades when they don't
  fit. Six captioned pictures instead of nineteen; the setting is a plan of the bay
  (you at the centre, each landmark at its bearing and distance), life on the water a
  drawing (the pod on its arcs, the gulls passing, feeding and resting), the weathers a
  table by season, the night sky the constellations all the way round. The text keeps a
  reading width while pictures and drawings take the whole column; on phones they run
  edge to edge. Dividers fade out at both ends; captions are centered. A new cover with
  the sun's disc on the sea (at least 450 px tall), the main page's footer, and 320 px
  wide at the least.
- Weathers that don't belong to the chosen season show a not-allowed cursor.
- The field guide, a second pass: the text in one column with pictures and drawings a
  little wider, the contents in the right margin on wide screens; a line above each
  chapter's title, none between entries; the dolphins and the gulls each drawn; the
  night sky taller, with the landmarks on its horizon; the seasons one after another,
  with what each sets adrift in a row of four, bioluminescence and heat shimmer for
  summer, the frozen bay and the aurora for winter; pictures come into focus as they
  load; a centered button back to the ocean.
- The clock is on 12 hours everywhere (the dock, the time panel, its presets).
- The time scrubber is colored by the day it shows, for the place and the season: a
  winter day is mostly blue night, a summer day mostly light, and it changes with the
  season and with Live. Sunrise and sunset are marked on it, each with its own icon,
  where they fall, instead of "06" and "18".
- The palms read green by day: their textures were far darker than leaves and bark;
  each is raised to a leaf's or bark's brightness, light shines through the fronds
  against the sun, and far off they're never darker than about half their sky.
- Panels never reach past the visible window (measured against the dynamic viewport,
  for a phone held sideways), and their scrollbar stays inside the glass, short of the
  rounded corners.
- "For agents" opens in a new tab.
- The ocean sound and its button are gone: the album replaces them. The focus bell
  stays, synthesized in the browser.
- The time panel: "Live" at the top brings back the live time, season and weather at
  once (the season's "Today" and the weather's "Live" are gone); while everything is
  live, today's season and the live weather are ringed in their rows. The place and
  "Use my location" are at the top. Hail sits between rain and storm. A preview that
  doesn't belong to a newly chosen season becomes the weather outside (or clear), shown
  as chosen. On a short window every panel (and the phone's sheet) scrolls inside,
  fading at the edge that has more.
- The focus bar keeps one width while choosing, running and done: starting or stopping
  a session no longer makes it jump.
- Fog is thick and lasting: the rocks nearby faint, the islands barely there, the sky
  closed down to the sea; the near sea fogs over as the rocks do.
- Wet rock: in rain, storms, hail, fog and snow the rocks darken (they stood out pale
  and bright under a storm sky), and the light from the viewer's side dims.
- The volcano is farther out (18,500 units).
- Storms are a downpour, not stronger rain: more than three times the drops, longer and
  faster, slanting in gusts, in curtains that sweep past. Rain is lighter and straighter.
- Snow is bad weather: a dark, windy sky and dense flakes driven sideways.
- Gulls at rest fold their wings along the back instead of holding them raised; they glide
  on level wings, and the wingbeat dies away into the glide (and swells out of it) instead
  of stopping dead; they take off the way they face and fly on with only a gentle bend,
  instead of turning on the spot or looping back; they perch only on the flat tops of the
  rocks (on steep ledges they stood half in the air), feet on the rock (measured from the
  posed model; they stood a little above it); a flock passing beside the viewer flies on
  into the haze behind instead of vanishing in view; they never land on ice.
- A dolphin's leap leaves rings that spread, lengthen and ebb away with the swell, and
  foam that breaks up as it fades.
- The sea stacks and the reef are lit from the viewer's side, more when the view faces
  the sun: by day they read as light rock instead of dark shapes.
- The volcano is dark basalt in the haze: a silhouette at every hour, never a bright cone.
  It's never brighter than about 60% of the sky behind it (a low sun lit its face at
  sunrise and sunset, and all day in winter), nor white in winter (snow lies on the land
  only while it snows).
- Dusk lasts: the sky keeps its light through civil twilight (it went black within
  minutes of sunset), with a deep blue glow away from the sun.

### Fixed

- The frozen bay was black at night: the ice now keeps a dim grey-blue of its own.
- At sunrise and sunset the sea stacks turned a flat, glowing orange-brown with no
  relief: the night look's cap set every lit face to the same brightness, and the light
  from the viewer's side lit them head-on in the sunset's orange. The cap is a soft knee
  that keeps the relief, the night look is half its color, and in twilight the
  viewer-side light is weaker and closer to white.
- The field guide's pictures looked soft and jagged: retaken at twice the size and
  scaled down, and served sharper.
- The sea stacks went completely black for the hour around sunset in bad weather: the
  sky behind them tone-mapped to exactly zero, and a cap meant for the palms and the
  volcano ("never brighter than the sky behind") multiplied them by it. Rocks without
  a cap skip it, a cap never goes below about 6/255, and under a dark sky the land's
  night look starts while the sun is still up.

## v1.2 · 2026-11-27

Living ocean.

### Added

- A living sea (#31, #32, #34, #38): dolphins driven by a pure, tested behavior
  module (ballistic leaps, porpoising, breaches, breathing, formation by steering, active
  by day) that leap together, facing the way they move, in the water the visitor is
  looking at; spray and foam where they meet the water, and ripples in the water
  itself (they bend its reflection, so they stay transparent and take its color);
  seagulls, from sunrise to sunset: a flock of eight to twelve passing high over the sea,
  and ones to threes landing on the water to feed or standing on the rocks, all coming
  from and leaving for the far distance; palms on the reef that move in the wind. The
  dolphins and gulls show only while the sun is up. `?life` in the URL brings the gulls
  on quickly.
- Round, twinkling stars; a haze tinted by the sky.
- Tests (Vitest) in CI.

### Changed

- Lighter models (#30): from 9.5 MB and 2.26M triangles to 2.8 MB (brotli) and about 146K,
  simplified and compressed with meshopt by `scripts/optimize-models.mjs`. No Draco decoder
  any more.
- The volcano is far out on the horizon and active: a small plume of pale steam in the
  color of the air, and a dim glow over the crater at night. The promontory keeps its
  texture (70K triangles) with no holes to the sky: the scan's pieces are joined and its
  near-identical vertices snapped before simplifying, and a solid core sits under the
  canopy. Sunlight fades as the sun sets, so nothing is lit by a sun below the horizon. Material values sit inside their real
  ranges (the sea stacks are light grey by day), and the dolphins avoid the models' real
  footprints. The scene's state is computed once per frame.

### Removed

- The unused bloom settings and the `postprocessing` and `lil-gui` packages.
- `turtle.glb` (unused, non-commercial), the Draco decoder, and the unused
  `scripts/generate-scene-models.mjs`.

## v1.1 · 2026-11-26

Interface.

### Added

- README, license, code of conduct, contributing guide, security policy, support and
  credits for every third-party asset.
- Issue and pull request templates, Dependabot (security fixes grouped into one pull
  request), Dependabot auto-merge for minor and patch updates, and CI (typecheck, lint,
  build).
- A control dock: the scene time, the ocean sound and focus mode.
- Panels: a Radix popover on desktop; on phones a bottom sheet that follows the field
  drawer on alxpro.com (drag anywhere, a short flick dismisses, focus stays inside).
  Escape closes both and focus returns to the trigger.
- A time panel with Live and Custom, a 24-hour scrubber and four presets.
- Focus mode (`F`) and focus sessions of 15, 30 or 60 minutes, shown as a progress bar
  (the countdown fades after a moment and returns on hover).
- A self-hosted CC0 ocean ambience, played through Web Audio, loaded on demand.
- A credits panel whose text fades at the edges while there's more to scroll; "Drag to look around", once; the view turns
  slowly and endlessly, pausing while dragged.
- A 404 page ("Lost at sea") over the night sea, and `llms.txt` for agents.
- Reduced motion: no entrance animations, a fade instead of the particles, no shooting
  stars, no leaps, no camera easing.

### Changed

- Next.js 16.2.1 → 16.4.5 (security fixes).
- A new interface (#12–#18): Apple-style glass in sync with the scene (white by
  day, black at dawn, dusk and night, tinted by the scene's light), DM Sans throughout,
  ultra-minimal copy, one keyboard focus ring, text contrast AA at every time of day, and
  the DeepFocus name and a new mark everywhere.
- A new loading panel, "Loading the ocean", on a soft gradient in the colors of the
  visitor's time (set before the first paint), until the whole scene has arrived.
- The scene fills the page: at least the screen and 34rem, so a phone held sideways
  scrolls a whole landscape instead of squashing it.
- The time choice (live or custom) is remembered, and the 404 page shows it too.

### Fixed

- Lint errors: typed the YouTube player instead of `any`, and the time panel no longer
  sets state inside effects.

### Removed

- The hidden YouTube player and its music (third-party requests on page load).
- The white loading overlay.
- `README_DETAILED.md`, replaced by `README.md`.

## v1.0 · 2026-11-25

The baseline: DeepFocus as it was built by hand, without AI coding agents, from 22 to 31
March 2026.

### Included

- A real-time 3D ocean in React Three Fiber: three.js water with reflections, a physically
  based sky, and an environment map that follows it.
- Time of day from the visitor's clock: day, twilight and night blend the sky, light,
  water and exposure. A time panel sets any hour.
- A night sky drawn from canvas textures: about 3,700 stars, constellation lines, shooting
  stars, a moon and a sun glow.
- Three dolphins with a behavior system: steering around rocks and each other, surface
  approaches, six kinds of leap, and pods that jump in sync.
- Coastal landmarks from Sketchfab models (a promontory, sea stacks, a reef, a volcano).
- A waitlist form whose text dissolves into particles on submit. It's a concept: nothing
  is sent.
- An ambient music toggle; the headline fades out while it plays.
- A loading screen with real progress.
