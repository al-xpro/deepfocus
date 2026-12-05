import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { DM_Sans } from "next/font/google";
import "./globals.css";
import { loaderToneScript } from "./loaderTone";
import { AUTHOR, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "./site";

// One calm, soft family for everything: titles at normal or medium, body light.
const dmSans = DM_Sans({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-dm-sans",
  display: "swap",
});

const title = "DeepFocus — Deep work sets sail";
const description = SITE_DESCRIPTION;

export const metadata: Metadata = {
  // Links and shared pictures resolve against the live site.
  metadataBase: new URL(SITE_URL),
  title,
  description,
  applicationName: SITE_NAME,
  authors: [{ name: AUTHOR.name, url: AUTHOR.url }],
  creator: AUTHOR.name,
  alternates: { canonical: "/" },
  openGraph: {
    title,
    description,
    type: "website",
    siteName: SITE_NAME,
    url: "/",
  },
  twitter: { card: "summary_large_image", title, description },
};

/**
 * For search engines and agents: the site, a creative work (a concept, made by
 * AlxPro), and its field guide. Data, not a script: a CSP doesn't apply to it.
 */
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: `${SITE_URL}/`, name: SITE_NAME, description, publisher: { "@id": `${AUTHOR.url}/#studio` } },
    { "@type": "Organization", "@id": `${AUTHOR.url}/#studio`, name: AUTHOR.name, url: AUTHOR.url },
    {
      "@type": "CreativeWork",
      "@id": `${SITE_URL}/#concept`,
      name: `${SITE_NAME}, a concept landing page`,
      description: "A concept landing page for a fictional focus app, over a real-time 3D ocean whose sky follows the visitor's clock, place and weather.",
      url: `${SITE_URL}/`,
      creator: { "@id": `${AUTHOR.url}/#studio` },
      isAccessibleForFree: true,
      hasPart: { "@type": "WebPage", name: "Field guide — the DeepFocus ocean", url: `${SITE_URL}/guide` },
    },
  ],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#03070f",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={dmSans.variable} data-glass="dark" suppressHydrationWarning>
      <head>
        {/* The colors of the visitor's time behind the scene while it starts, before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: loaderToneScript }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      </head>
      <body className="font-sans font-light antialiased">
        {children}
        {/* Page views, cookieless, sent to the site's own /_vercel/insights (Vercel Web Analytics). */}
        <Analytics />
      </body>
    </html>
  );
}
