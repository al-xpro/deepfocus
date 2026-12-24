import Link from "next/link";
import { AUTHOR, SITE_NAME } from "@/app/site";
import CreditsPanel from "./CreditsPanel";
import ExternalLink from "./ExternalLink";

const PAGES = [
  { href: "/", label: "The ocean" },
  { href: "/guide", label: "Field guide" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
  { href: "/privacy", label: "Privacy" },
];

const link = "rounded-sm hover:text-text";

/**
 * Every page's footer: whose site this is, with the studio's VAT number, and the
 * other pages. `current` is the page it's on, left out of its own links;
 * `agents` is that page as Markdown.
 */
export default function SiteFooter({ current, agents = "/llms.txt", className = "" }: { current: string; agents?: string; className?: string }) {
  return (
    <footer className={`flex w-full select-none flex-wrap items-center justify-between gap-x-5 gap-y-3 text-[0.8125rem] font-light ${className}`}>
      <p>
        © 2026 {SITE_NAME} · <span className="select-text">VAT {AUTHOR.vat}</span>
      </p>
      <nav aria-label="Footer">
        <ul className="flex flex-wrap items-center gap-x-3.5 gap-y-2 sm:gap-x-5">
          {PAGES.filter((page) => page.href !== current).map((page) => (
            <li key={page.href}>
              <Link href={page.href} className={link}>
                {page.label}
              </Link>
            </li>
          ))}
          <li>
            <CreditsPanel />
          </li>
          <li>
            <ExternalLink href={AUTHOR.url} className={link}>
              {AUTHOR.name}
            </ExternalLink>
          </li>
          {/* Agents read it wherever it is; on a phone its room goes to the pages for people. */}
          <li className="max-sm:hidden">
            <ExternalLink href={agents} className={link}>
              For agents
            </ExternalLink>
          </li>
        </ul>
      </nav>
    </footer>
  );
}
