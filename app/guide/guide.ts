import type { StaticImageData } from "next/image";
import type { SeasonName } from "@/components/scene/season";
import type { Condition } from "@/components/scene/weather";
import aurora from "./photos/aurora.webp";
import bioluminescence from "./photos/bioluminescence.webp";
import blossoms from "./photos/blossoms.webp";
import floes from "./photos/floes.webp";
import frozenBay from "./photos/frozen-bay.webp";
import leaves from "./photos/leaves.webp";
import rainbow from "./photos/rainbow.webp";
import seaweed from "./photos/seaweed.webp";

// The field guide (/guide, and /guide/llms.txt for agents): what the ocean
// behind DeepFocus shows, and when and where to see it. Kept in step with the
// scene's own rules: landscape.tsx (where each landmark stands), skyLights.ts
// (rainbow, aurora, heat shimmer, bioluminescence), season.ts (each season's
// drift and weathers), sceneFrame.ts (life is out by day in calm weather). The
// pictures are taken in the scene itself (photo mode: `?camera=`, `?drift=`);
// the setting, the dolphins, the gulls, the night sky and the heat shimmer are
// drawn instead. Distances are in metres: one scene unit is about a metre.

export interface GuidePhoto {
  src: StaticImageData;
  alt: string;
  caption: string;
}

export interface GuideEntry {
  id: string;
  name: string;
  /** A few lines in the guide's voice. */
  story: string;
  /** When or where to look: a short sentence. */
  look: string;
  /** A picture, shown after the text. */
  photo?: GuidePhoto;
  /** The caption of the drawing or table shown after the text, if it has one. */
  figure?: string;
}

export interface GuideChapter {
  id: string;
  title: string;
  intro: string;
  entries: GuideEntry[];
}

/** The first chapter: what stands around you, drawn as a plan (BayPlan). */
export const SETTING: GuideChapter = {
  id: "setting",
  title: "The setting",
  intro:
    "You float on open water, just over the waves. Everything stays where it is: turn, and it's all there, at every hour, in every weather. Bearings are given as on a clock face, with the starting view at twelve.",
  entries: [
    {
      id: "promontory",
      name: "The promontory",
      story:
        "A high, wooded island about 2 km out, the first thing you see. Its forest takes the light: green by day, gold at sunset, a dark green outline under the moon.",
      look: "Ahead, just before one o'clock.",
    },
    {
      id: "sea-stacks",
      name: "The sea stacks",
      story:
        "Three rocks stand close behind you, 170 to 230 m away: a tall pointed stack, a shorter one next to it, and a low cluster of basalt columns. The gulls like their flat tops.",
      look: "Behind you, between six and seven o'clock. Drag, or press an arrow key, to turn.",
    },
    {
      id: "beach",
      name: "The beach and its palms",
      story:
        "About 900 m out, a low island of sand some 170 m across, running down into the sea at its edges, with four palms moving in the wind. Seen against the morning sun, light comes through the fronds; in snow they turn white.",
      look: "Behind you, at five o'clock.",
    },
    {
      id: "volcano",
      name: "The volcano",
      story:
        "An island volcano 18.5 km away, so far that it's always a silhouette in the color of the sky behind it. By day it breathes a thin plume of steam; at night a faint glow sits over its crater.",
      look: "At nine o'clock, by day and by night.",
    },
  ],
};

export const SETTING_CAPTION =
  "The bay from above: you at the centre, the starting view facing up. The rings are 200 m, 1 km, 5 km and 20 km out, each five times the last.";

export const LIFE: GuideChapter = {
  id: "life",
  title: "Life on the water",
  intro: "Two kinds of regulars, both keeping fair-weather hours: they leave when the sky turns, and at sunset.",
  entries: [
    {
      id: "dolphins",
      name: "Dolphins",
      story:
        "A pod of three works this stretch of ocean. They surface together, breathing in turn, and now and then the whole pod clears the water at once, the leader first, landing in a crown of spray.",
      look: "By day, in clear or partly cloudy weather, anywhere in view.",
      figure: "The pod leaps together, each on its own ballistic arc, the leader landing first; between leaps they breathe at the surface in turn.",
    },
    {
      id: "gulls",
      name: "Gulls",
      story:
        "Gulls pass in loose groups of a few. Some drop onto the water to feed, heads under, then go; others land on the flat tops of the sea stacks and stand a while, preening a wing before they leave.",
      look: "By day, in calm weather. Watch the sea stacks.",
      figure: "Gulls pass in a loose group, feed on the water with their heads under, and rest on the flat top of a sea stack.",
    },
  ],
};

/** A weather in the guide's table: what it looks like here. Which seasons bring it comes from season.ts. */
export interface GuideWeather {
  condition: Condition;
  line: string;
}

export const WEATHERS: GuideWeather[] = [
  { condition: "clear", line: "Open sky, the far islands sharp." },
  { condition: "partly-cloudy", line: "Clouds drifting across; at night they hide some of the stars." },
  { condition: "cloudy", line: "A grey deck, the horizon softened." },
  { condition: "fog", line: "It closes in fast: the rocks turn to ghosts, the horizon goes." },
  { condition: "rain", line: "Steady and straight, rings on the water near you." },
  { condition: "hail", line: "White stones hopping off the sea, distant thunder." },
  { condition: "storm", line: "A downpour in gusts, curtains of rain, lightning far off." },
  { condition: "snow", line: "Flakes driven sideways, settling on rocks, palms, and the promontory." },
];

export const SKY: GuideChapter = {
  id: "sky",
  title: "The sky",
  intro:
    "The sun and the moon are yours: where they are now for where you are, the moon in its real phase. So is the weather, until you choose another.",
  entries: [
    {
      id: "weather",
      name: "Weather",
      story:
        "Eight weathers, from clear to snow. The light, the sea and the air change with each, and the dolphins and gulls keep to the calm ones. Most come in any season; a few belong to one.",
      look: "Your own weather is live; any other is a click away in the time panel.",
    },
    {
      id: "rainbow",
      name: "Rainbow",
      story:
        "When the rain clears and the sun breaks through low, a single bow stands opposite it, the sky a shade brighter inside, and lingers for a minute or two before it fades.",
      look: "Morning or late afternoon, as rain gives way to sun. Keep your back to the sun.",
      photo: {
        src: rainbow,
        alt: "A rainbow arching over the three sea stacks after rain, palms on a low beach to the left",
        caption: "A bow over the sea stacks as a shower clears in the late afternoon, the beach's palms on the left.",
      },
    },
    {
      id: "night-sky",
      name: "Stars and shooting stars",
      story:
        "On clear nights the stars come all the way down to the horizon, with constellations drawn among them, and every half minute or so a shooting star crosses part of the sky. Clouds hide both: on a partly cloudy night some constellations show between them.",
      look: "On clear nights, once the last light has gone. Look up.",
      figure:
        "The night sky all the way round, as the scene draws it, and a shooting star.",
    },
  ],
};

export interface GuideSeason {
  season: SeasonName;
  id: string;
  title: string;
  entries: GuideEntry[];
  /** Pictures at the bottom of the season. */
  photos: GuidePhoto[];
}

export const SEASONS_INTRO =
  "The season follows your date and your hemisphere: spring comes in March up north and in September down south. Each sets something of its own on the water, and a few weathers belong to one.";

export const SEASONS_CHAPTER = { id: "seasons", title: "The seasons" } as const;

/** What each season sets adrift, side by side at the top of the chapter. */
export const SEASON_DRIFT: GuidePhoto[] = [
  { src: blossoms, alt: "Cherry and plum blossoms and a red hibiscus floating on blue water", caption: "Spring: blossoms" },
  { src: seaweed, alt: "Kelp and golden clumps of sargassum drifting on blue water", caption: "Summer: seaweed" },
  { src: leaves, alt: "Maple, birch and ginkgo leaves floating on the ocean, the promontory beyond", caption: "Fall: leaves" },
  { src: floes, alt: "Clear pancakes of ice floating on dark blue water", caption: "Winter: pancake ice" },
];

export const GUIDE_SEASONS: GuideSeason[] = [
  {
    season: "spring",
    id: "spring",
    title: "Spring",
    entries: [
      {
        id: "blossoms",
        name: "Blossoms",
        story: "Rafts of cherry, plum and frangipani flowers drift by, a red hibiscus among them. On windy days loose petals blow across the water and settle.",
        look: "At any hour; windier days for falling petals.",
      },
    ],
    photos: [],
  },
  {
    season: "summer",
    id: "summer",
    title: "Summer",
    entries: [
      {
        id: "bioluminescence",
        name: "Bioluminescence",
        story: "On dark nights the plankton lights up blue wherever the water moves: sparks on the crests, glowing surf around the rocks.",
        look: "Summer nights, brightest without a moon.",
      },
      {
        id: "heat-shimmer",
        name: "Heat shimmer",
        story:
          "On sunny days the warm air over the sea bends the light: everything far off trembles, the islands, the volcano, the line of the horizon, while the rocks near you stand still.",
        look: "Sunny days, looking far out.",
        figure: "Heat shimmer: the far island and the horizon waver in the warm air; the stack nearby stands still.",
      },
      {
        id: "seaweed",
        name: "Seaweed and foam",
        story: "Strands of kelp and golden clumps of sargassum drift past, and long, lacy lines of foam lie along the current.",
        look: "On the water near you.",
      },
      {
        id: "hail",
        name: "Hail",
        story: "Summer's own storm: a dark sky, white stones hopping off the sea.",
        look: "Only in summer.",
      },
    ],
    photos: [
      {
        src: bioluminescence,
        alt: "Blue glowing surf around the three sea stacks at night, sparks of light on the sea",
        caption: "Bioluminescence in the surf around the sea stacks, on a summer night.",
      },
    ],
  },
  {
    season: "autumn",
    id: "fall",
    title: "Fall",
    entries: [
      {
        id: "leaves",
        name: "Leaves",
        story: "Maple, birch, oak and ginkgo leaves come down on the wind, tumbling, settle on the water, float a while and sink.",
        look: "On a breezy day.",
      },
      {
        id: "fog",
        name: "Fog",
        story: "The light goes low and golden, and fog comes back after the summer.",
        look: "Any season but summer.",
      },
    ],
    photos: [],
  },
  {
    season: "winter",
    id: "winter",
    title: "Winter",
    entries: [
      {
        id: "frozen-bay",
        name: "The frozen bay",
        story: "The bay behind you freezes into a sheet of clear ice the color of the sea, cracked into plates and breaking into floes toward its ragged edge, the water showing through; nearer, pancakes of the same ice drift on open water.",
        look: "In any weather, behind you.",
      },
      {
        id: "aurora",
        name: "Aurora",
        story: "Curtains of green light, violet at their tops, fold slowly low over the pole: at nine o'clock, by the volcano, up north; at three o'clock down south. The farther from the equator, the brighter; in the tropics, never.",
        look: "Clear winter nights, far from the equator.",
      },
      {
        id: "snow",
        name: "Snow",
        story: "Thick flakes driven sideways, settling white on the rocks and the palms, the light gone grey and low.",
        look: "Only in winter.",
      },
    ],
    photos: [
      {
        src: frozenBay,
        alt: "The bay around the sea stacks frozen into plates of clear, pale blue-green ice, the sea showing through them",
        caption: "The frozen bay around the sea stacks, on a winter afternoon.",
      },
      {
        src: aurora,
        alt: "Green curtains of aurora over a dark sea under the stars",
        caption: "The aurora on a clear winter night, far from the equator.",
      },
    ],
  },
];

/** The table of contents: every chapter and what's in it, in page order. */
export const CONTENTS = [
  { id: SETTING.id, title: SETTING.title, entries: SETTING.entries.map(({ id, name }) => ({ id, name })) },
  { id: LIFE.id, title: LIFE.title, entries: LIFE.entries.map(({ id, name }) => ({ id, name })) },
  { id: SKY.id, title: SKY.title, entries: SKY.entries.map(({ id, name }) => ({ id, name })) },
  { id: SEASONS_CHAPTER.id, title: SEASONS_CHAPTER.title, entries: GUIDE_SEASONS.map(({ id, title }) => ({ id, name: title })) },
];

export const GUIDE_TITLE = "The DeepFocus ocean";
export const GUIDE_LEAD = "A field guide to what happens on the water, and when to see it.";
export const GUIDE_COVER_CAPTION = "The basalt columns and the promontory as the sun meets the sea, at the autumn equinox.";
export const GUIDE_VISIT =
  "This ocean keeps your hours: its sun, moon and weather are yours, for where you are. To visit another hour, season or weather, open the clock on the ocean page; Live brings back your own sky. Drag, or press the arrow keys, to look around.";
