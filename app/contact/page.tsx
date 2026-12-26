import type { Metadata } from "next";
import Link from "next/link";
import ExternalLink from "@/components/ExternalLink";
import { Blocks, BODY, LINK, PageTitle, WordsShell } from "@/components/Words";
import { AUTHOR, SITE_NAME } from "../site";
import { CONTACT, NOTE, WAYS, type Way } from "./contact";
import CopyEmail from "./CopyEmail";
import OneDay from "./OneDay";

const title = `${CONTACT.title} · ${SITE_NAME}`;
const { description } = CONTACT;

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "website", url: "/contact" },
  twitter: { card: "summary_large_image", title, description },
  alternates: { canonical: "/contact" },
};

const WAY = "rounded-sm text-[1.375rem] font-normal leading-snug tracking-[-0.015em] text-white underline decoration-transparent underline-offset-4 transition-colors duration-(--duration-fast) after:absolute after:inset-0 hover:decoration-white/60";

/** A place to go: its whole row is the link. */
function Row({ way }: { way: Way }) {
  return (
    <li className="rule-t py-5 sm:grid sm:grid-cols-[15rem_1fr] sm:items-baseline sm:gap-x-8 sm:py-6">
      {way.href.startsWith("/") ? (
        <Link href={way.href} className={WAY}>
          {way.title}
        </Link>
      ) : (
        <ExternalLink href={way.href} className={WAY}>
          {way.title}
        </ExternalLink>
      )}
      <p className="mt-1.5 text-[1.0625rem] font-light leading-relaxed text-white/70 sm:mt-0">{way.line}</p>
    </li>
  );
}

/** The Contact page: the address, what time it is for both of us, and where else to go. No form here: nothing to send, nothing to keep. */
export default function ContactPage() {
  return (
    <WordsShell current="/contact">
      <PageTitle title={CONTACT.title} lead={CONTACT.lead} />
      <div className={`${BODY} mt-10 sm:mt-12`}>
        <p className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
          <a href={`mailto:${AUTHOR.email}`} className={`${LINK} break-all text-[clamp(1.375rem,4.4vw,2.25rem)] font-normal tracking-[-0.02em]`}>
            {AUTHOR.email}
          </a>
          <CopyEmail email={AUTHOR.email} />
        </p>
        <div className="mt-14 sm:mt-20">
          <OneDay titleId="one-day-title" />
        </div>
      </div>
      <section aria-labelledby="ways-title" className={`${BODY} mt-16 sm:mt-24`}>
        <h2 id="ways-title" className="sr-only">
          {CONTACT.sections[0].title}
        </h2>
        <ul className="flex flex-col">
          {WAYS.map((way) => (
            <Row key={way.title} way={way} />
          ))}
        </ul>
        <div className="rule-t pt-2 [&_p]:text-[0.9375rem] [&_p]:text-white/60">
          <Blocks blocks={[NOTE]} />
        </div>
      </section>
    </WordsShell>
  );
}
