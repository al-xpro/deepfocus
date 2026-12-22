import type { Metadata } from "next";
import Link from "next/link";
import ExternalLink from "@/components/ExternalLink";
import { Logo } from "@/components/Logo";
import SiteFooter from "@/components/SiteFooter";
import { SITE_NAME } from "../site";
import { PRIVACY, type Block, type Inline } from "./privacy";

const GUTTER = "px-5 sm:px-10";
const BODY = "mx-auto w-full max-w-[45rem]";
const LINK = "rounded-sm text-white underline decoration-white/40 underline-offset-4 hover:decoration-white";

const title = `${PRIVACY.title} · ${SITE_NAME}`;
const { description } = PRIVACY;

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "website", url: "/privacy" },
  twitter: { card: "summary_large_image", title, description },
  alternates: { canonical: "/privacy" },
};

function Run({ content }: { content: Inline[] }) {
  return content.map((part, i) => {
    if (typeof part === "string") return part;
    if (part.href.startsWith("mailto:")) {
      return (
        <a key={i} href={part.href} className={LINK}>
          {part.text}
        </a>
      );
    }
    return (
      <ExternalLink key={i} href={part.href} className={LINK}>
        {part.text}
      </ExternalLink>
    );
  });
}

function TextBlock({ block }: { block: Block }) {
  if (Array.isArray(block)) {
    return (
      <p>
        <Run content={block} />
      </p>
    );
  }
  return (
    <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-white/40">
      {block.list.map((item, i) => (
        <li key={i} className="pl-1">
          <Run content={item} />
        </li>
      ))}
    </ul>
  );
}

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * The Privacy page: in the field guide's type and on its ink, without the
 * scene, so it opens at once and reads the same everywhere.
 */
export default function PrivacyPage() {
  return (
    <div className="flex min-h-dvh min-w-[320px] flex-col bg-ink text-text">
      <header className={`${GUTTER} py-5 sm:py-8`}>
        <div className={BODY}>
          <Link href="/" className="inline-flex items-center gap-2.5 rounded-sm text-[1.0625rem] font-normal tracking-[-0.01em]">
            <Logo className="h-7 w-7 text-accent" />
            {SITE_NAME}
          </Link>
        </div>
      </header>

      <main className={`${GUTTER} flex-1 pb-20 pt-[clamp(3rem,9vw,7rem)]`}>
        <hgroup className={BODY}>
          <h1 className="text-[clamp(2.75rem,8vw,5rem)] font-normal leading-[0.95] tracking-[-0.045em]">{PRIVACY.title}</h1>
          <p className="mt-6 max-w-[34ch] text-[clamp(1.25rem,2.4vw,1.5rem)] font-extralight leading-snug text-white/85">{PRIVACY.lead}</p>
          <p className="mt-5 text-[0.8125rem] font-light text-white/60">
            Updated <time dateTime={PRIVACY.updated}>{DATE.format(new Date(PRIVACY.updated))}</time>
          </p>
        </hgroup>
        {PRIVACY.sections.map((section) => (
          <section key={section.title} className={`${BODY} mt-12 sm:mt-14`}>
            <h2 className="rule-t rule-strong pt-6 text-[1.375rem] font-normal leading-snug tracking-[-0.015em]">{section.title}</h2>
            <div className="mt-4 flex flex-col gap-4 text-[1.0625rem] font-light leading-relaxed text-white/80">
              {section.blocks.map((block, i) => (
                <TextBlock key={i} block={block} />
              ))}
            </div>
          </section>
        ))}
      </main>

      <div className={GUTTER}>
        <SiteFooter current="/privacy" className={`${BODY} py-5 text-white/70 sm:py-8`} />
      </div>
    </div>
  );
}
