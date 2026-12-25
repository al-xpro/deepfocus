import Link from "next/link";
import type { ReactNode } from "react";
import type { Block, Inline } from "@/app/words";
import { SITE_NAME } from "@/app/site";
import ExternalLink from "./ExternalLink";
import { Logo } from "./Logo";
import SiteFooter from "./SiteFooter";

// What the pages of words share (about, contact, privacy): the field guide's type on its
// ink, without the scene, so they open at once and read the same everywhere.

export const GUTTER = "px-5 sm:px-10";
export const BODY = "mx-auto w-full max-w-[45rem]";
export const LINK = "rounded-sm text-white underline decoration-white/40 underline-offset-4 hover:decoration-white";

function Run({ content }: { content: Inline[] }) {
  return content.map((part, i) => {
    if (typeof part === "string") return part;
    if (part.href.startsWith("/")) {
      return (
        <Link key={i} href={part.href} className={LINK}>
          {part.text}
        </Link>
      );
    }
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

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="mt-4 flex flex-col gap-4 text-[1.0625rem] font-light leading-relaxed text-white/80">
      {blocks.map((block, i) =>
        Array.isArray(block) ? (
          <p key={i}>
            <Run content={block} />
          </p>
        ) : (
          <ul key={i} className="flex list-disc flex-col gap-2 pl-5 marker:text-white/40">
            {block.list.map((item, j) => (
              <li key={j} className="pl-1">
                <Run content={item} />
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}

/** A section's title, under a line like the horizon. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="rule-t rule-strong pt-6 text-[1.375rem] font-normal leading-snug tracking-[-0.015em]">{children}</h2>;
}

/** What a picture or a drawing says, under it. */
export function Caption({ children }: { children: ReactNode }) {
  return <figcaption className="mx-auto mt-4 max-w-[60ch] text-center text-[0.8125rem] font-light leading-relaxed text-white/60">{children}</figcaption>;
}

/** The page's name, large, and what it says in a sentence. */
export function PageTitle({ title, lead, children }: { title: string; lead: string; children?: ReactNode }) {
  return (
    <hgroup className={BODY}>
      <h1 className="text-[clamp(2.75rem,8vw,5rem)] font-normal leading-[0.95] tracking-[-0.045em]">{title}</h1>
      <p className="mt-6 max-w-[34ch] text-[clamp(1.25rem,2.4vw,1.5rem)] font-extralight leading-snug text-white/85">{lead}</p>
      {children}
    </hgroup>
  );
}

export function WordsShell({ current, children }: { current: string; children: ReactNode }) {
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
      <main className={`${GUTTER} flex-1 pb-20 pt-[clamp(3rem,9vw,7rem)]`}>{children}</main>
      <div className={GUTTER}>
        <SiteFooter current={current} className={`${BODY} py-5 text-white/70 sm:py-8`} />
      </div>
    </div>
  );
}
