import type { MetadataRoute } from "next";
import { SITE_URL } from "./site";

/** The two pages, and the field guide for agents. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE_URL}/guide`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/guide/llms.txt`, changeFrequency: "monthly", priority: 0.3 },
  ];
}
