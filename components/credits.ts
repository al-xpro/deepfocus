// Third-party work used on the page, shown in the Credits panel. Keep it in
// sync with CREDITS.md, which also lists what was changed.

export interface Credit {
  title: string;
  author: string;
  source: string;
  license: string;
  licenseUrl?: string;
}

const CC_BY = "https://creativecommons.org/licenses/by/4.0/";

export const CREDITS: Array<{ group: string; items: Credit[] }> = [
  {
    group: "Sea and sky",
    items: [
      {
        title: "vgpu: realistic ocean",
        author: "Vercel",
        source: "https://vgpu.sh/examples/realistic-ocean",
        license: "MIT",
        licenseUrl: "https://github.com/vercel-labs/vgpu/blob/canary/LICENSE",
      },
    ],
  },
  {
    group: "3D models",
    items: [
      {
        title: "Rock, reef, promontory, mountain, coast, seaside",
        author: "Metazeon",
        source: "https://sketchfab.com/3d-models/rock-reef-promontory-mountain-coast-seaside-545fb84cd03b48bc8823475a0c620b8d",
        license: "CC BY 4.0",
        licenseUrl: CC_BY,
      },
      {
        title: "Beach 003",
        author: "DEEP C",
        source: "https://sketchfab.com/3d-models/beach-003-64d8bce9b0c44075ad58c597ed5feb79",
        license: "Sketchfab Standard",
        licenseUrl: "https://sketchfab.com/licenses",
      },
      {
        title: "Free cliff rock",
        author: "Kwinto",
        source: "https://sketchfab.com/3d-models/free-cliff-rock-75fb6b34dc0d46259dedc8c7cd94e7b7",
        license: "CC BY 4.0",
        licenseUrl: CC_BY,
      },
      {
        title: "Cliffs",
        author: "DJMaesen",
        source: "https://sketchfab.com/3d-models/cliffs-14fe5023840146179c8515093e88fae0",
        license: "CC BY 4.0",
        licenseUrl: CC_BY,
      },
      {
        title: "Cliff",
        author: "DJMaesen",
        source: "https://sketchfab.com/3d-models/cliff-082da1166a814c6e9c9e6c1b38159e4e",
        license: "CC BY 4.0",
        licenseUrl: CC_BY,
      },
      {
        title: "Volcano",
        author: "k3ddesign",
        source: "https://sketchfab.com/3d-models/volcano-0aa90a20d5cb47de90ec5d1bcd5aff31",
        license: "CC BY 4.0",
        licenseUrl: CC_BY,
      },
      {
        title: "Palm Trees",
        author: "ElectroNick",
        source: "https://sketchfab.com/3d-models/palm-trees-20f8a8d5054b4191afb7cf3270dbd586",
        license: "CC BY 4.0",
        licenseUrl: CC_BY,
      },
      {
        title: "Dolphin model (with easy texture)",
        author: "Sky4gj",
        source: "https://sketchfab.com/3d-models/dolphin-model-with-easy-texture-ece0cd544108424ba1e665db2149d74d",
        license: "CC BY 4.0",
        licenseUrl: CC_BY,
      },
      {
        title: "seagull v1",
        author: "Julian Johnson-Mortimer",
        source: "https://sketchfab.com/3d-models/seagull-v1-f3fa166ff6bd4ffe8133f6f6eed74d64",
        license: "CC BY 4.0",
        licenseUrl: CC_BY,
      },
    ],
  },
  {
    group: "Data",
    items: [
      {
        title: "Weather data",
        author: "Open-Meteo.com",
        source: "https://open-meteo.com/",
        license: "CC BY 4.0",
        licenseUrl: CC_BY,
      },
    ],
  },
  {
    group: "Sound",
    items: [
      {
        title: "Oceanic Stillness, the album",
        author: "AlxPro, created in collaboration with ElevenLabs (Eleven Music)",
        source: "https://elevenlabs.io",
        license: "ElevenLabs Music Terms",
        licenseUrl: "https://elevenlabs.io/eleven-music-model-specific-terms",
      },
    ],
  },
  {
    group: "Water, sky, code and type",
    items: [
      {
        title: "Sky and its clouds",
        author: "three.js authors",
        source: "https://github.com/mrdoob/three.js",
        license: "MIT",
        licenseUrl: "https://github.com/mrdoob/three.js/blob/dev/LICENSE",
      },
      {
        title: "Sun position formulas (SunCalc)",
        author: "Vladimir Agafonkin",
        source: "https://github.com/mourner/suncalc",
        license: "BSD 2-Clause",
        licenseUrl: "https://github.com/mourner/suncalc/blob/master/LICENSE",
      },
      {
        title: "Draco decoder",
        author: "Google",
        source: "https://github.com/google/draco",
        license: "Apache 2.0",
        licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
      },
      {
        title: "DM Sans",
        author: "Colophon Foundry",
        source: "https://fonts.google.com/specimen/DM+Sans",
        license: "SIL OFL 1.1",
        licenseUrl: "https://openfontlicense.org",
      },
    ],
  },
];
