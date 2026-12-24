import { AUTHOR, REPOSITORY, SITE_NAME } from "../site";
import type { Section, WordsPage } from "../words";

// The About page's content, drawn by page.tsx as a dive: each section lies at a depth, and
// the page darkens on the way down as the sea does. Written as Markdown by app/markdown.ts.

export interface DiveSection extends Section {
  /** Meters under the surface. */
  depth: number;
  /** What the light does there. */
  light: string;
}

const studio = { text: AUTHOR.name, href: AUTHOR.url };

export const ABOUT = {
  title: "About",
  description: `What ${SITE_NAME} is, what in it is invented, how its ocean is made, and who made it.`,
  lead: `${SITE_NAME} is a concept: a quiet place for deep work, over an ocean that keeps your hours.`,
  sections: [
    {
      title: "What it is",
      depth: 5,
      light: "Every color still gets here, but red is already fading.",
      blocks: [
        [
          "A landing page for a focus app, set over a real-time 3D ocean. When the sun goes down where you are, it goes down here. Rain on your window is rain on this water, and the wind you feel outside raises its waves.",
        ],
        [
          "The idea is simple: the page about concentration should be a place you can concentrate in. So the focus timer works, the album plays, and nothing asks for your attention. The ",
          { text: "field guide", href: "/guide" },
          " says what to look out for, and when.",
        ],
      ],
    },
    {
      title: "What is invented",
      depth: 30,
      light: "No red or orange left. A red fish looks black.",
      blocks: [
        [
          `The product. There is no ${SITE_NAME} app to install or pay for, and the waiting list is part of the concept: the address you type is sent to no one and kept nowhere. The `,
          { text: "privacy page", href: "/privacy" },
          " says what little the page does know.",
        ],
        ["Everything else is what it seems. The sky is worked out for your place and hour, the weather is the real one, and the constellations have their real shapes."],
      ],
    },
    {
      title: "How the sea is made",
      depth: 200,
      light: "Only blue, and too little of it for anything green to grow.",
      blocks: [
        [
          "No film, no photograph of water. Your graphics card adds up thousands of waves many times a second, sized by the wind the way oceanographers describe them, and works out the sky from how sunlight scatters in the air. The clouds have volume, and cast their shadows on the sea.",
        ],
        [
          "It's built with Next.js, React Three Fiber and three.js. The dolphins, the gulls, the rocks and the palms are models by other artists, credited in the footer of every page. The ",
          { text: "source code", href: REPOSITORY },
          " is open to read.",
        ],
      ],
    },
    {
      title: "Who made it",
      depth: 1000,
      light: "The last of the sunlight ends here. From now on, life makes its own.",
      blocks: [
        [studio, `, the studio of ${AUTHOR.owner}, a full stack developer in Italy: design and development of websites, web apps and AI solutions, for clients worldwide.`],
        [`${SITE_NAME} was made to show how far a landing page can go and still be calm, quick to open and easy to read. If you have a place like this in mind, `, { text: "say hello", href: "/contact" }, "."],
      ],
    },
  ],
} satisfies WordsPage & { sections: DiveSection[] };
