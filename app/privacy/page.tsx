import type { Metadata } from "next";
import { Blocks, BODY, PageTitle, SectionTitle, WordsShell } from "@/components/Words";
import { SITE_NAME } from "../site";
import Carried from "./Carried";
import { PRIVACY } from "./privacy";

const title = `${PRIVACY.title} · ${SITE_NAME}`;
const { description } = PRIVACY;

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "website", url: "/privacy" },
  twitter: { card: "summary_large_image", title, description },
  alternates: { canonical: "/privacy" },
};

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The Privacy page: one drawing of what travels and how far, then the words. */
export default function PrivacyPage() {
  return (
    <WordsShell current="/privacy">
      <PageTitle title={PRIVACY.title} lead={PRIVACY.lead}>
        <p className="mt-5 text-[0.8125rem] font-light text-white/60">
          Updated <time dateTime={PRIVACY.updated}>{DATE.format(new Date(PRIVACY.updated))}</time>
        </p>
      </PageTitle>
      <div className={`${BODY} mt-10 sm:mt-12`}>
        <Carried titleId="carried-title" />
      </div>
      {PRIVACY.sections.map((section) => (
        <section key={section.title} className={`${BODY} mt-12 sm:mt-14`}>
          <SectionTitle>{section.title}</SectionTitle>
          <Blocks blocks={section.blocks} />
        </section>
      ))}
    </WordsShell>
  );
}
