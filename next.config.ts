import type { NextConfig } from "next";

/** The album's storage (Vercel Blob): the only other origin the page talks to, and only when a track is picked. */
const ALBUM_ORIGIN = "https://uenlwfg6hnx1nqe1.public.blob.vercel-storage.com";

/**
 * The Content Security Policy, for production (development needs eval for fast
 * refresh). Scripts: the site's own, plus WebAssembly for the models' meshopt
 * decoder; the pages' inline scripts are added by their hashes after the build
 * (scripts/csp-hashes.mjs), so there's no 'unsafe-inline' for scripts. Styles
 * inline: React writes style attributes. Images and fetches from blob: URLs: the
 * model loader decodes its textures that way. Media and fetches
 * from the album's storage; the album's service worker is the site's own.
 */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' blob: ${ALBUM_ORIGIN}`,
  `media-src 'self' blob: ${ALBUM_ORIGIN}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // A precise place only when the visitor asks for it, on this site; nothing else.
  { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  turbopack: {
    // This folder is the project (a lockfile higher up in the home folder confused it).
    root: process.cwd(),
  },
  transpilePackages: ["three"],
  images: {
    // The About page's pictures are served sharper (88) than the default (75), in AVIF where supported.
    qualities: [75, 88],
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    if (process.env.NODE_ENV !== "production") return [];
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  /** The field guide was at /guide until it became the About page. */
  async redirects() {
    return [
      { source: "/guide", destination: "/about", permanent: true },
      { source: "/guide/llms.txt", destination: "/about/llms.txt", permanent: true },
    ];
  },
  /**
   * Markdown for whoever asks for it: a request with `Accept: text/markdown` (an
   * agent's; browsers never send it) gets the page at that address as Markdown,
   * or a Markdown 404 (app/markdown/). Decided in the routing, before the static
   * pages, which stay static. Next's and Vercel's own paths, the API and anything
   * with a file extension (llms.txt, robots.txt, images) are left alone.
   */
  async rewrites() {
    const has = [{ type: "header" as const, key: "accept", value: ".*text/markdown.*" }];
    return {
      beforeFiles: [
        { source: "/", has, destination: "/markdown" },
        { source: "/:path((?!_next/|_vercel/|api/|markdown(?:/|$))(?!.*\\.\\w+$).+)", has, destination: "/markdown/:path" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
