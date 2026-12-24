# Credits

DeepFocus is a fictional product. This concept site was designed and developed by
[AlxPro](https://alxpro.com). The third-party material it uses is listed here, with its
license.

## 3D models

All from [Sketchfab](https://sketchfab.com). Changes to every model, made by
`scripts/optimize-models.mjs` (glTF-Transform and meshoptimizer): simplified to a triangle
budget, geometry compressed with meshopt, textures resized and converted to WebP; then
scaled and placed in the scene, with material color, roughness and environment intensity
adjusted at runtime. Further changes: the beach's material is made lit (the scan ships
unlit, its light baked in) and recentered on its footprint, its sand tinted a little
warmer, and in the scene its hollows are lifted above the sea and its edge lowered under
it, like a shore; the promontory's scan pieces are joined and their near-identical vertices snapped
together before simplifying (closing the gaps between scan patches), its emissive color is
removed and it's drawn double-sided; the volcano is recentered and its emissive color
removed; the palms' fronds are alpha-tested instead of blended; the palms' fronds and
trunks sway in a wind added in a shader. The dolphin and the seagull come as still models
and are brought to life in code: both are turned to face forward and scaled in the file;
the dolphin's body bends in a shader as it swims (a wave down to the flukes) and along the
curve it travels (arched over a leap or a roll at the surface, sideways in a turn); the
seagull's parts are simplified each to its own budget (its feet were most of its
triangles), and in the scene its wings are posed in a shader as a three-bone wing would
be (beating, gliding, held up, folded along the sides), its head, legs and feet move on
pivots, its feathers are drawn matte and its wings tinted a gull's pale grey with dark
tips.

| File | Model | Author | License |
| --- | --- | --- | --- |
| `public/models/promontory.glb` | ["Rock, reef, promontory, mountain, coast, seaside"](https://sketchfab.com/3d-models/rock-reef-promontory-mountain-coast-seaside-545fb84cd03b48bc8823475a0c620b8d) | [Metazeon](https://sketchfab.com/Metazeon) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/beach.glb` | ["Beach 003"](https://sketchfab.com/3d-models/beach-003-64d8bce9b0c44075ad58c597ed5feb79) | [DEEP C](https://sketchfab.com/deepc326) | [Sketchfab Standard](https://sketchfab.com/licenses) |
| `public/models/cliff_rock.glb` | ["Free_cliff_rock"](https://sketchfab.com/3d-models/free-cliff-rock-75fb6b34dc0d46259dedc8c7cd94e7b7) | [Kwinto](https://sketchfab.com/kwinto) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/group_of_cliff_1.glb` | ["Cliffs"](https://sketchfab.com/3d-models/cliffs-14fe5023840146179c8515093e88fae0) | [DJMaesen](https://sketchfab.com/bumstrum) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/group_of_cliff_2.glb` | ["Cliff"](https://sketchfab.com/3d-models/cliff-082da1166a814c6e9c9e6c1b38159e4e) | [DJMaesen](https://sketchfab.com/bumstrum) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/volcano.glb` | ["Volcano"](https://sketchfab.com/3d-models/volcano-0aa90a20d5cb47de90ec5d1bcd5aff31) | [k3ddesign](https://sketchfab.com/K3DDesign) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/palm_trees.glb` | ["Palm Trees"](https://sketchfab.com/3d-models/palm-trees-20f8a8d5054b4191afb7cf3270dbd586) | [ElectroNick](https://sketchfab.com/ElectroNick) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/dolphin.glb` | ["Dolphin model (with easy texture)"](https://sketchfab.com/3d-models/dolphin-model-with-easy-texture-ece0cd544108424ba1e665db2149d74d) | [Sky4gj](https://sketchfab.com/sky4gj) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/seagull.glb` | ["seagull v1"](https://sketchfab.com/3d-models/seagull-v1-f3fa166ff6bd4ffe8133f6f6eed74d64) | [Julian Johnson-Mortimer](https://sketchfab.com/FreddyFoxFreddy) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

The beach is under the Sketchfab Standard license, chosen by the maintainer: it's used in
the scene, not offered on its own or for reuse. Its author asks that it not be used to
train AI models (NoAI); it isn't: it's only placed and shown here.

The water effects (spray, foam, ripples), the volcano's plume and crater glow, the
blossoms, seaweed, leaves and floes, the foam lines, the bioluminescence, the heat
shimmer, the rainbow and the aurora are built in code for this project.

## Data

- The weather for the visitor's place: [Weather data by Open-Meteo.com](https://open-meteo.com/),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), fetched by our own server
  route (`app/api/sky/route.ts`), never by the visitor's browser.

## Sea and sky

The ocean's color, its glitter and the light in its crests, the atmosphere and the final
grading (`components/scene/sea/sea.ts`, `air.ts`, `picture.ts`) are ported to three.js's node
language from the [realistic ocean](https://vgpu.sh/examples/realistic-ocean) example of
[vgpu](https://github.com/vercel-labs/vgpu) and the pieces it's made of. Changed: rewritten
for both of three's renderers, exposed for day, dusk and night, and joined to this scene's
own weather, clouds, haze and reflections. Its license:

```text
MIT License

Copyright (c) 2025 Vercel, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The clouds follow the sky shader of [three.js](https://github.com/mrdoob/three.js) (© three.js
authors, [MIT License](https://github.com/mrdoob/three.js/blob/dev/LICENSE)).

Methods: J. Tessendorf, "Simulating Ocean Water" (the waves); K. Hasselmann et al., 1973 (how
high a wind raises them); S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere
Rendering Technique", EGSR 2020 (the air); J. Jimenez, SIGGRAPH 2014 (the glare); S. Hill's
ACES curve.

## Sound

- The album "Oceanic Stillness" (13 tracks, streamed from Vercel Blob, not in this
  repository): created by AlxPro in collaboration with ElevenLabs, generated with
  [Eleven Music](https://elevenlabs.io) on the Starter plan, under the
  [ElevenLabs Music Terms](https://elevenlabs.io/eleven-music-model-specific-terms)
  (not a Creative Commons license; attribution isn't required on that plan). Changes: each
  track extended to about ten minutes in DaVinci Resolve by looping its refrains, with
  4-second crossfades at the loop points, and its level matched to about −16 LUFS; the
  first, second, third and fifth tracks retitled so none repeats the album's title; encoded
  as AAC at about 130 kbps.
- The bell at the start and the end of a focus session is synthesized in the browser.

## Code

- The sky and the water are three.js's `Sky` and `Water` objects from
  [`three/examples/jsm`](https://github.com/mrdoob/three.js/tree/dev/examples/jsm),
  [MIT License](https://github.com/mrdoob/three.js/blob/dev/LICENSE).
- The sun and moon formulas (position, phase) in `components/scene/timeUtils.ts` follow
  [SunCalc](https://github.com/mourner/suncalc) by Vladimir Agafonkin,
  [BSD 2-Clause License](https://github.com/mourner/suncalc/blob/master/LICENSE).
- `public/draco/`: Google's [Draco](https://github.com/google/draco) decoder, copied
  unchanged from three.js and self-hosted,
  [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) (copy in
  `public/draco/LICENSE.txt`).

## Fonts

- [DM Sans](https://fonts.google.com/specimen/DM+Sans) by Colophon Foundry, under the
  [SIL Open Font License 1.1](https://openfontlicense.org), self-hosted at build time by
  `next/font`.

## Original work

Everything else (the code, the copy, the DeepFocus mark and icons, and the screenshots
in `.github/assets/`) was made for this project by AlxPro.
