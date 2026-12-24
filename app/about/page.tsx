import type { Metadata } from "next";
import { Blocks, BODY, PageTitle, SectionTitle, WordsShell } from "@/components/Words";
import { SITE_NAME } from "../site";
import { ABOUT } from "./about";
import Dive from "./Dive";
import Plankton from "./Plankton";

const title = `${ABOUT.title} · ${SITE_NAME}`;
const { description } = ABOUT;

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "website", url: "/about" },
  twitter: { card: "summary_large_image", title, description },
  alternates: { canonical: "/about" },
};

const depthOf = (meters: number) => `${meters.toLocaleString("en")} m`;

/**
 * The About page, read on the way down: it opens on the lit water under the surface and
 * darkens to the depth where sunlight ends (Dive.tsx has the gauge). The last section,
 * who made it, is in the dark, with the plankton for company.
 */
export default function AboutPage() {
  const last = ABOUT.sections.length - 1;
  return (
    <WordsShell current="/about" className="descent">
      <Dive>
        <PageTitle title={ABOUT.title} lead={ABOUT.lead} />
        {ABOUT.sections.map((section, i) => (
          <section key={section.title} data-depth={section.depth} className={`relative ${i === last ? "mt-24 pb-10 sm:mt-32" : "mt-16 sm:mt-24"}`}>
            {i === last ? <Plankton /> : null}
            <div className={`${BODY} relative`}>
              <SectionTitle>{section.title}</SectionTitle>
              <p className="mt-2 text-[0.875rem] font-light leading-relaxed text-white/60">
                <span className="tabular-nums">{depthOf(section.depth)} down.</span> {section.light}
              </p>
              <Blocks blocks={section.blocks} />
            </div>
          </section>
        ))}
      </Dive>
    </WordsShell>
  );
}
