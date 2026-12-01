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
} from "../guide";

// The field guide for agents ("For agents" on /guide): the same content as the
// page, as Markdown, built at build time from the same data (guide.ts).

export const dynamic = "force-static";

const SITE = "https://deepfocus.alxpro.com";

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

function guide() {
  return [
    `# ${GUIDE_TITLE}: a field guide`,
    "",
    `> ${GUIDE_LEAD} DeepFocus is a concept landing page by AlxPro for a fictional focus app; this ocean is drawn live, in real time, in the visitor's browser. Distances are in metres.`,
    "",
    GUIDE_VISIT,
    "",
    `- [The field guide for people](${SITE}/guide)`,
    `- [The ocean](${SITE}/)`,
    `- [About DeepFocus, for agents](${SITE}/llms.txt)`,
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

export function GET() {
  return new Response(guide(), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
