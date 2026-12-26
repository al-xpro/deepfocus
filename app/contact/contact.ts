import { AUTHOR, REPOSITORY, SITE_NAME } from "../site";
import type { Inline, WordsPage } from "../words";

// The Contact page's content, drawn by page.tsx and written as Markdown by app/markdown.ts.

/** Where to go instead, for whoever doesn't need to write: a place, and what's there. */
export interface Way {
  title: string;
  href: string;
  line: string;
}

export const WAYS: Way[] = [
  { title: "Work with me", href: AUTHOR.contact, line: "For a website, a web app or a place like this one: the contact form on alxpro.com." },
  { title: "How it was made", href: AUTHOR.caseStudy, line: `The ${SITE_NAME} case study on alxpro.com, from the brief to the bugs.` },
  { title: "The code", href: REPOSITORY, line: "The repository on GitHub. If something doesn't work, open an issue there: say which browser and device, and what you saw." },
  { title: "What to find here", href: "/about", line: "A field guide to the ocean: what happens on the water, and when to see it." },
];

/** Last, what there isn't. */
export const NOTE: Inline[] = [
  `${SITE_NAME} is a fictional product, so there's no support to ask for and no account to recover. For anything about your data, see the `,
  { text: "privacy page", href: "/privacy" },
  ".",
];

export const CONTACT = {
  title: "Contact",
  description: `How to reach ${AUTHOR.owner}, who designed and built ${SITE_NAME}: by email, or through the contact form on alxpro.com. And where to find its case study and its code.`,
  lead: `I'm ${AUTHOR.owner}. I designed and built ${SITE_NAME}. An email is enough.`,
  sections: [
    {
      title: "Or go straight there",
      blocks: [{ list: WAYS.map(({ title, href, line }): Inline[] => [{ text: title, href }, `. ${line}`]) }, NOTE],
    },
  ],
} satisfies WordsPage;
