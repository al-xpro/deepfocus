import { AUTHOR, REPOSITORY, SITE_NAME } from "../site";
import type { WordsPage } from "../words";

// The Contact page's content, drawn by page.tsx and written as Markdown by app/markdown.ts.

/** The last part of a profile's address, as people know it. */
const names: Record<string, string> = { "github.com": "GitHub", "www.linkedin.com": "LinkedIn", "x.com": "X" };
export const PROFILES = AUTHOR.profiles.map((href) => ({ href, text: names[new URL(href).hostname] ?? new URL(href).hostname }));

export const CONTACT = {
  title: "Contact",
  description: `How to reach ${AUTHOR.name}, the studio behind ${SITE_NAME}: by email or through its contact form.`,
  lead: "Every dolphin has a whistle of its own, and the others copy it to call that one by name. Ours is an email address.",
  /** Under the drawing. */
  caption: "A signature whistle as a line: up is higher, right is later. This one is drawn, not recorded; it plays three octaves lower than a dolphin would whistle it.",
  sections: [
    {
      title: "What to write about",
      blocks: [
        {
          list: [
            [`A project: a website, a web app, or a place like this one. ${AUTHOR.name} also has a `, { text: "contact form", href: AUTHOR.contact }, "."],
            ["Something that doesn't work here. Your browser, your device and what you saw are enough."],
            ["A model, a track or a credit of yours that should be changed."],
            ["Your data. The ", { text: "privacy page", href: "/privacy" }, " says what there is, which isn't much."],
          ],
        },
        [`${SITE_NAME} itself is a concept: there's no product to get support for, and no account to recover.`],
      ],
    },
    {
      title: "Who answers",
      blocks: [
        [{ text: AUTHOR.name, href: AUTHOR.url }, `, the studio of ${AUTHOR.owner}, a sole trader in Italy. VAT ${AUTHOR.vat}. There is more `, { text: "about the project", href: "/about" }, "."],
        ["Elsewhere: ", ...PROFILES.flatMap((profile, i) => [...(i ? [", "] : []), profile]), ". The code of this page is ", { text: "on GitHub", href: REPOSITORY }, " too."],
      ],
    },
  ],
} satisfies WordsPage & { caption: string };
