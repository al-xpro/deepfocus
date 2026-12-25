import { AUTHOR, REPOSITORY, SITE_NAME } from "../site";
import type { WordsPage } from "../words";

// The About page's content, drawn by page.tsx and written as Markdown by app/markdown.ts.

export const HOURS = ["Dawn", "Midday", "Dusk", "Midnight"];
export const HOURS_CAPTION = "One beach at four hours, straight from the scene.";
export const HOURS_ALT = "A beach with palms in four upright strips, each at a different hour: a red dawn, a bright midday with white clouds, an orange dusk, and a black night with stars where the sea glows blue.";
export const MAKING_CAPTION = "Long waves run faster than short ones, here as at sea. Added up, they never repeat.";

export const ABOUT = {
  title: "About",
  description: `What ${SITE_NAME} is, how its ocean is made, what in it is invented, and who made it.`,
  lead: `${SITE_NAME} is a concept: a quiet place for deep work, over an ocean that keeps your hours.`,
  sections: [
    {
      title: "The setting",
      blocks: [
        ["An ocean in real time, under the sky you have now. When the sun goes down where you are, it goes down here. Rain on your window is rain on this water, and the wind outside raises its waves."],
        [
          "The page about concentration should be a place you can concentrate in. So the focus timer works, the album plays, and nothing asks for your attention. The ",
          { text: "field guide", href: "/guide" },
          " says what to look out for, and when.",
        ],
      ],
    },
    {
      title: "The making",
      blocks: [
        ["There is no film and no photograph of water in it. Your graphics card adds up thousands of waves many times a second, sized by the wind the way oceanographers describe them. The sky is worked out from how sunlight scatters in the air, and the clouds have volume and cast their shadows on the sea."],
        [
          "It's built with Next.js, React Three Fiber and three.js. The dolphins, the gulls, the rocks and the palms are models by other artists, credited in the footer of every page. The ",
          { text: "source code", href: REPOSITORY },
          " is open to read.",
        ],
      ],
    },
    {
      title: "What is invented",
      blocks: [
        [
          `The product. There is no ${SITE_NAME} app to install or pay for, and the waiting list is part of the concept: the address you type is sent to no one and kept nowhere. The `,
          { text: "privacy page", href: "/privacy" },
          " says what little the page does know.",
        ],
      ],
    },
    {
      title: "Who made it",
      blocks: [
        [
          `${AUTHOR.owner}, a full stack developer in Italy who works as `,
          { text: AUTHOR.name, href: AUTHOR.url },
          ": design and development of websites, web apps and AI solutions, for clients worldwide. If you have a place like this in mind, ",
          { text: "say hello", href: "/contact" },
          ".",
        ],
      ],
    },
  ],
} satisfies WordsPage;
