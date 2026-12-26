import { conditionAllowed, SEASON_LABELS, SEASONS } from "@/components/scene/season";
import { CONDITION_LABELS } from "@/components/scene/weather";
import {
  GUIDE_CONCEPT,
  GUIDE_LEAD,
  GUIDE_SEASONS,
  GUIDE_VISIT,
  LIFE,
  SEASONS_CHAPTER,
  SEASON_AFLOAT,
  SEASON_DRIFT,
  SEASON_LIGHT,
  SEASON_SUNS,
  SEASONS_INTRO,
  SETTING,
  SETTING_CAPTION,
  SKY,
  WATER,
  WATER_PHOTO,
  WEATHERS,
  WINDS,
  type GuideChapter,
  type GuideEntry,
} from "./guide";
import { SITE_URL } from "../site";

// The About page for agents: the same content as the page, as Markdown, from
// the same data (guide.ts). Served at /about/llms.txt ("For agents" on /about),
// and at /about itself when it's asked for as Markdown (app/markdown.ts).

function entry(item: GuideEntry, level = "###") {
  const lines = [`${level} ${item.name}`, "", item.story, "", `Where and when: ${item.look}`];
  if (item.photo) lines.push("", `Picture: ${item.photo.caption}`);
  if (item.figure) lines.push("", `Drawing: ${item.figure}`);
  return lines.join("\n");
}

function chapter(item: GuideChapter, extra: Record<string, string> = {}) {
  return [
    `## ${item.title}`,
    "",
    item.intro,
    ...item.entries.flatMap((each) => ["", entry(each), ...(extra[each.id] ? ["", extra[each.id]] : [])]),
  ].join("\n");
}

function weatherTable() {
  const head = `| Weather | ${SEASONS.map((season) => SEASON_LABELS[season]).join(" | ")} |`;
  const rule = `|---|${SEASONS.map(() => "---").join("|")}|`;
  const rows = WEATHERS.map(
    (weather) =>
      `| ${CONDITION_LABELS[weather.condition]}: ${weather.line} | ${SEASONS.map((season) => (conditionAllowed(weather.condition, season) ? "yes" : "no")).join(" | ")} |`
  );
  return [head, rule, ...rows].join("\n");
}

export function guideMarkdown() {
  return [
    "# About DeepFocus: a field guide to its ocean",
    "",
    `> ${GUIDE_LEAD} The ocean is drawn live, in real time, in the visitor's browser. Distances are in metres.`,
    "",
    GUIDE_CONCEPT.map((part) => (typeof part === "string" ? part : `[${part.text}](${part.href})`)).join(""),
    "",
    GUIDE_VISIT,
    "",
    `- [This page for people](${SITE_URL}/about)`,
    `- [The ocean](${SITE_URL}/)`,
    `- [The site, for agents](${SITE_URL}/llms.txt)`,
    "",
    chapter(SETTING).replace(SETTING.intro, `${SETTING.intro}\n\nDrawing: ${SETTING_CAPTION}`),
    "",
    chapter(WATER).replace(WATER.intro, `${WATER.intro}\n\nPicture: ${WATER_PHOTO.caption}`),
    "",
    `Pictures, the same place in two winds: ${WINDS.map((photo) => photo.caption).join("; ")}.`,
    "",
    chapter(LIFE),
    "",
    chapter(SKY, { weather: weatherTable() }),
    "",
    `## ${SEASONS_CHAPTER.title}`,
    "",
    SEASONS_INTRO,
    "",
    entry(SEASON_LIGHT),
    "",
    `Pictures: ${SEASON_SUNS.map((photo) => photo.caption).join("; ")}.`,
    "",
    entry(SEASON_AFLOAT),
    "",
    `Pictures: ${SEASON_DRIFT.map((photo) => photo.caption).join("; ")}.`,
    ...GUIDE_SEASONS.flatMap((season) => [
      "",
      `### ${season.title}`,
      ...season.entries.flatMap((each) => ["", entry(each, "####")]),
      ...season.photos.flatMap((photo) => ["", `Picture: ${photo.caption}`]),
    ]),
    "",
  ].join("\n");
}
