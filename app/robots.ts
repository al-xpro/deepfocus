import type { MetadataRoute } from "next";
import { SITE_URL } from "./site";

/** Everything may be read, except the sky route (it answers the page, not people). */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
