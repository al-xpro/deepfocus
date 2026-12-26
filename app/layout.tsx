import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { DM_Sans } from "next/font/google";
import "./globals.css";
import { loaderToneScript } from "./loaderTone";
import { AUTHOR, SITE_DESCRIPTION, SITE_KEYWORDS, SITE_NAME, SITE_URL } from "./site";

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
  keywords: SITE_KEYWORDS,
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
 * AlxPro), and its field guide; and the studio, under the same `@id` and with the
 * same details as on alxpro.com. Data, not a script: a CSP doesn't apply to it.
 */
const STUDIO_ID = `${AUTHOR.url}/#business`;
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: SITE_NAME,
      description,
      inLanguage: "en",
      keywords: SITE_KEYWORDS,
      publisher: { "@id": STUDIO_ID },
    },
    {
      "@type": "Organization",
      "@id": STUDIO_ID,
      name: AUTHOR.name,
      url: AUTHOR.url,
      description: AUTHOR.description,
      email: AUTHOR.email,
      vatID: AUTHOR.vat,
      founder: { "@type": "Person", "@id": `${AUTHOR.url}/#person`, name: AUTHOR.owner, url: AUTHOR.url },
      address: { "@type": "PostalAddress", addressCountry: AUTHOR.country },
      contactPoint: { "@type": "ContactPoint", contactType: "business enquiries", email: AUTHOR.email, url: AUTHOR.contact },
      sameAs: AUTHOR.profiles,
    },
    {
      "@type": "CreativeWork",
      "@id": `${SITE_URL}/#concept`,
      name: `${SITE_NAME}, a concept landing page`,
      description: "A concept landing page for a fictional focus app, over a real-time 3D ocean whose sky follows the visitor's clock, place and weather.",
      url: `${SITE_URL}/`,
      keywords: SITE_KEYWORDS,
      creator: { "@id": STUDIO_ID },
      isAccessibleForFree: true,
      hasPart: { "@type": "WebPage", name: "Field guide — the DeepFocus ocean", url: `${SITE_URL}/guide` },
    },
    {
      "@type": "AboutPage",
      "@id": `${SITE_URL}/about`,
      url: `${SITE_URL}/about`,
      name: `About ${SITE_NAME}`,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      about: { "@id": `${SITE_URL}/#concept` },
    },
    {
      "@type": "ContactPage",
      "@id": `${SITE_URL}/contact`,
      url: `${SITE_URL}/contact`,
      name: `Contact ${AUTHOR.name}`,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      mainEntity: { "@id": STUDIO_ID },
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
        {/* Colors the loading panel for the visitor's time before the first paint. */}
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
