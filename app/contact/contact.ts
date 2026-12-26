import { AUTHOR, SITE_NAME } from "../site";
import type { WordsPage } from "../words";

// The Contact page's content, drawn by page.tsx and written as Markdown by app/markdown.ts.

/** A profile's name, as people know it. */
const NAMES: Record<string, string> = { "github.com": "GitHub", "www.linkedin.com": "LinkedIn", "x.com": "X" };
const PROFILES = AUTHOR.profiles.map((href) => ({ href, text: NAMES[new URL(href).hostname] ?? new URL(href).hostname }));

export const CONTACT = {
  title: "Contact",
  description: `How to reach ${AUTHOR.owner}, who made ${SITE_NAME}: by email, or through the contact form of ${AUTHOR.name}.`,
  lead: `Write to ${AUTHOR.owner}, who made ${SITE_NAME}. An email is enough.`,
  sections: [
    {
      title: "What to write about",
      blocks: [
        {
          list: [
            ["A project: a website, a web app, or a place like this one."],
            ["Something that doesn't work here. Say which browser and device, and what you saw."],
            ["A model, a track or a credit of yours that should be changed."],
            ["Your data. The ", { text: "privacy page", href: "/privacy" }, " says what there is, which isn't much."],
          ],
        },
        [`${SITE_NAME} itself is a concept: there is no product to get support for, and no account to recover.`],
      ],
    },
    {
      title: "Other ways",
      blocks: [
        ["If you'd rather fill in a form, ", { text: `${AUTHOR.name} has one`, href: AUTHOR.contact }, ". Elsewhere: ", ...PROFILES.flatMap((profile, i) => [...(i ? [", "] : []), profile]), "."],
        [`${AUTHOR.owner} works in Italy as `, { text: AUTHOR.name, href: AUTHOR.url }, `, VAT ${AUTHOR.vat}. More `, { text: "about the project", href: "/about" }, "."],
      ],
    },
  ],
} satisfies WordsPage;
