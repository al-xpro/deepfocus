import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Blocks, BODY, Caption, PageTitle, SectionTitle, WordsShell } from "@/components/Words";
import GuideImage from "../guide/GuideImage";
import { SITE_NAME } from "../site";
import { ABOUT, HOURS, HOURS_ALT, HOURS_CAPTION, MAKING_CAPTION } from "./about";
import fourHours from "./four-hours.webp";
import Making from "./Making";

const title = `${ABOUT.title} · ${SITE_NAME}`;
const { description } = ABOUT;

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "website", url: "/about" },
  twitter: { card: "summary_large_image", title, description },
  alternates: { canonical: "/about" },
};

/** What each section shows under its words. */
const FIGURES: Record<string, ReactNode> = {
  "The setting": (
    <figure>
      <GuideImage src={fourHours} alt={HOURS_ALT} sizes="(min-width: 800px) 720px, 100vw" placeholder="blur" className="h-auto w-full" />
      <p aria-hidden="true" className="mt-3 grid grid-cols-4 text-center text-[0.8125rem] font-light text-white/80">
        {HOURS.map((hour) => (
          <span key={hour}>{hour}</span>
        ))}
      </p>
      <Caption>{HOURS_CAPTION}</Caption>
    </figure>
  ),
  "The making": (
    <figure>
      <Making titleId="making-title" />
      <Caption>{MAKING_CAPTION}</Caption>
    </figure>
  ),
};

/** The About page: the setting, with a picture from the scene; the making, drawn; what's invented; who made it. */
export default function AboutPage() {
  return (
    <WordsShell current="/about">
      <PageTitle title={ABOUT.title} lead={ABOUT.lead} />
      {ABOUT.sections.map((section) => (
        <section key={section.title} className={`${BODY} mt-12 sm:mt-14`}>
          <SectionTitle>{section.title}</SectionTitle>
          <Blocks blocks={section.blocks} />
          {FIGURES[section.title] ? <div className="mt-8 sm:mt-10">{FIGURES[section.title]}</div> : null}
        </section>
      ))}
    </WordsShell>
  );
}
