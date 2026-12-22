import { conditionAllowed, SEASON_LABELS, SEASONS } from "@/components/scene/season";
import { CONDITION_LABELS } from "@/components/scene/weather";
import {
  GUIDE_LEAD,
  GUIDE_SEASONS,
  GUIDE_TITLE,
  GUIDE_VISIT,
  LIFE,
  SEASONS_CHAPTER,
  SEASON_DRIFT,
  SEASONS_INTRO,
  SETTING,
  SETTING_CAPTION,
  SKY,
  WEATHERS,
  type GuideChapter,
  type GuideEntry,
} from "./guide";
import { SITE_URL } from "../site";

// The field guide for agents: the same content as the page, as Markdown, from
// the same data (guide.ts). Served at /guide/llms.txt ("For agents" on /guide),
// and at /guide itself when it's asked for as Markdown (app/markdown.ts).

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
    `# ${GUIDE_TITLE}: a field guide`,
    "",
    `> ${GUIDE_LEAD} DeepFocus is a concept landing page by AlxPro for a fictional focus app; this ocean is drawn live, in real time, in the visitor's browser. Distances are in metres.`,
    "",
    GUIDE_VISIT,
    "",
    `- [The field guide for people](${SITE_URL}/guide)`,
    `- [The ocean](${SITE_URL}/)`,
    `- [About DeepFocus, for agents](${SITE_URL}/llms.txt)`,
    "",
    chapter(SETTING).replace(SETTING.intro, `${SETTING.intro}\n\nDrawing: ${SETTING_CAPTION}`),
    "",
    chapter(LIFE),
    "",
    chapter(SKY, { weather: weatherTable() }),
    "",
    `## ${SEASONS_CHAPTER.title}`,
    "",
    SEASONS_INTRO,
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
