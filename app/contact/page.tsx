import type { Metadata } from "next";
import { Blocks, BODY, LINK, PageTitle, SectionTitle, WordsShell } from "@/components/Words";
import { AUTHOR, SITE_NAME } from "../site";
import { CONTACT } from "./contact";
import CopyEmail from "./CopyEmail";
import Whistle from "./Whistle";

const title = `${CONTACT.title} · ${SITE_NAME}`;
const { description } = CONTACT;

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "website", url: "/contact" },
  twitter: { card: "summary_large_image", title, description },
  alternates: { canonical: "/contact" },
};

/** The Contact page: an address, under a whistle that can be played. No form here: nothing to send, nothing to keep. */
export default function ContactPage() {
  return (
    <WordsShell current="/contact">
      <PageTitle title={CONTACT.title} lead={CONTACT.lead} />
      <div className={`${BODY} mt-12 sm:mt-14`}>
        <p className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
          <a href={`mailto:${AUTHOR.email}`} className={`${LINK} break-all text-[clamp(1.375rem,4.4vw,2.25rem)] font-normal tracking-[-0.02em]`}>
            {AUTHOR.email}
          </a>
          <CopyEmail email={AUTHOR.email} />
        </p>
        <div className="mt-12">
          <Whistle titleId="whistle-title" caption={CONTACT.caption} />
        </div>
      </div>
      {CONTACT.sections.map((section) => (
        <section key={section.title} className={`${BODY} mt-12 sm:mt-14`}>
          <SectionTitle>{section.title}</SectionTitle>
          <Blocks blocks={section.blocks} />
        </section>
      ))}
    </WordsShell>
  );
}
