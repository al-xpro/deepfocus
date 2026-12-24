import { AUTHOR, SITE_NAME } from "../site";

// The Privacy page's content, drawn for people by page.tsx and written as
// Markdown for agents by app/markdown.ts, so the two never disagree. It
// describes what the code does: change it together with api/sky, skyStore.ts,
// sw.js, anything kept in the browser, or the analytics.

/** A run of text, or a link. */
export type Inline = string | { text: string; href: string };
/** A paragraph, or a list of them. */
export type Block = Inline[] | { list: Inline[][] };

interface PrivacyContent {
  title: string;
  description: string;
  lead: string;
  updated: string;
  sections: Array<{ title: string; blocks: Block[] }>;
}

const email = { text: AUTHOR.email, href: `mailto:${AUTHOR.email}` };
const studio = { text: AUTHOR.name, href: AUTHOR.url };

export const PRIVACY = {
  title: "Privacy",
  description: `What ${SITE_NAME} knows about a visit: a rough place for the sky and a cookieless page count. No cookies, no trackers, no accounts.`,
  lead: "No cookies, no trackers, no accounts. A rough idea of where you are, for your sky, and a cookieless count of pages read.",
  updated: "2026-12-22",
  sections: [
    {
      title: "Who is responsible",
      blocks: [
        [
          `The data controller is ${AUTHOR.owner}, a sole trader in Italy working as `,
          studio,
          `, VAT ${AUTHOR.vat}. For any question or request about your data, write to `,
          email,
          ".",
        ],
      ],
    },
    {
      title: "Your place, for your sky",
      blocks: [
        [
          "To draw the sun, the moon and the weather where you are, the page asks this site's own server for your sky. The server takes the approximate place of your connection, or a main city in your browser's time zone, and rounds it to about 11 km.",
        ],
        [
          "It sends only those rounded coordinates to ",
          { text: "Open-Meteo", href: "https://open-meteo.com/" },
          ", the weather service: never your IP address. The place isn't stored: the weather there is kept for ten minutes, with nothing about who asked for it. Your IP address is held in the server's memory only to limit how many requests it can make.",
        ],
        [
          "Your exact position is used only if you press “Use my location” and your browser's own prompt allows it. It's rounded in the same way, and never stored: the browser remembers that you shared it, not where you were. You can take the permission back in your browser's settings.",
        ],
      ],
    },
    {
      title: "The waiting list",
      blocks: [["It's part of the concept. The address you type stays in the page and disappears: it isn't sent to anyone, and it isn't kept."]],
    },
    {
      title: "Page views",
      blocks: [
        [
          "Vercel Web Analytics counts page views without cookies. With each it keeps the time, the page, the site you came from, the city or region of your connection, and your kind of device, system and browser. Visits are told apart by a hash made from the request, and a visit's session is discarded after 24 hours, so nobody can be followed from one day to the next, or to other websites.",
        ],
      ],
    },
    {
      title: "What stays in your browser",
      blocks: [
        ["Your choices are kept in your browser's local storage, on your device, and are never sent anywhere:"],
        {
          list: [
            ["the hour, the season, the weather and the wind you chose;"],
            ["whether you shared your position;"],
            ["a focus session that's running, so it survives a reload;"],
            ["whether you've already looked around, so the hint doesn't come back."],
          ],
        },
        [
          "A track of the album is downloaded when you play it, from this site's storage on Vercel Blob, and kept by your browser so it's downloaded only once. Clearing this site's data in your browser removes all of it.",
        ],
      ],
    },
    {
      title: "Who else is involved",
      blocks: [
        [
          "Vercel, in the United States, hosts the site, its analytics and the album. Like any host, it handles your IP address to deliver the pages and to keep them secure (",
          { text: "its privacy notice", href: "https://vercel.com/legal/privacy-notice" },
          `). ${AUTHOR.name} sells nothing about you, and shares nothing for advertising.`,
        ],
      ],
    },
    {
      title: "Your rights",
      blocks: [
        [
          "The approximate place and the page count rest on a legitimate interest, showing the page as it's meant to be and knowing which pages are read (GDPR, article 6(1)(f)); your exact position rests on your consent (article 6(1)(a)).",
        ],
        [
          "You can ask to see, correct or delete data about you, or object to its use, by writing to ",
          email,
          ". You can also complain to your data protection authority: in Italy, the ",
          { text: "Garante per la protezione dei dati personali", href: "https://www.garanteprivacy.it/" },
          ".",
        ],
      ],
    },
  ],
} satisfies PrivacyContent;
