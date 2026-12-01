// After `next build`: allows the pages' own inline scripts in the Content
// Security Policy by their hashes, so `script-src` needs no 'unsafe-inline'
// while every page stays static.
//
// Next writes a few inline scripts into each prerendered page (its data for
// hydration, and our loading panel's colors in the layout); a nonce would make
// every page dynamic. This reads every prerendered HTML file, hashes each inline
// script (SHA-256), and adds the hashes to `script-src` in the CSP headers of
// `.next/routes-manifest.json`, which `next start` serves the headers from. It
// fails the build if it can't find what it patches.
//
// On Vercel, Next hands its build to Vercel's adapter (`NEXT_ENABLE_ADAPTER`)
// inside `next build`: the adapter writes the pages and the routes, headers
// included, in the Build Output API's layout to `.next/output`, which Vercel
// deploys, before this script runs. There the pages are
// `functions/*.prerender-fallback.html` and `static/*.html`, and the headers are
// patched in `.next/output/config.json` as well.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const NEXT = path.resolve(".next");
const MANIFEST = path.join(NEXT, "routes-manifest.json");
const OUTPUT = path.join(NEXT, "output");
const OUTPUT_CONFIG = path.join(OUTPUT, "config.json");
const PAGES = [path.join(NEXT, "server", "app"), path.join(OUTPUT, "functions"), path.join(OUTPUT, "static")];

function htmlFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(file);
    return entry.name.endsWith(".html") ? [file] : [];
  });
}

const hashes = new Set();
const files = PAGES.flatMap(htmlFiles);
for (const file of files) {
  const html = fs.readFileSync(file, "utf8");
  for (const [, attributes, body] of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
    if (/\ssrc=/.test(attributes ?? "")) continue; // external: allowed by 'self'
    if (/type="application\/ld\+json"/.test(attributes ?? "")) continue; // data, not run
    if (!body) continue;
    hashes.add(`'sha256-${crypto.createHash("sha256").update(body, "utf8").digest("base64")}'`);
  }
}
if (files.length === 0 || hashes.size === 0) throw new Error("csp-hashes: no prerendered pages or inline scripts found");

const allowed = [...hashes].join(" ");
const withHashes = (value) => value.replace(/script-src ([^;]*)/, (_, sources) => `script-src ${sources} ${allowed}`);

// `next start`: the headers in the routes manifest, as `{ key, value }` pairs.
const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
let patched = 0;
for (const rule of manifest.headers ?? []) {
  for (const header of rule.headers ?? []) {
    if (header.key.toLowerCase() !== "content-security-policy") continue;
    header.value = withHashes(header.value);
    patched++;
  }
}
if (patched === 0) throw new Error("csp-hashes: no Content-Security-Policy header in routes-manifest.json");
fs.writeFileSync(MANIFEST, JSON.stringify(manifest));

// Vercel's adapter: the headers in the Build Output config's routes, as an object.
let deployed = 0;
if (fs.existsSync(OUTPUT_CONFIG)) {
  const config = JSON.parse(fs.readFileSync(OUTPUT_CONFIG, "utf8"));
  for (const route of config.routes ?? []) {
    for (const key of Object.keys(route.headers ?? {})) {
      if (key.toLowerCase() !== "content-security-policy") continue;
      route.headers[key] = withHashes(route.headers[key]);
      deployed++;
    }
  }
  if (deployed === 0) throw new Error("csp-hashes: no Content-Security-Policy header in .next/output/config.json");
  fs.writeFileSync(OUTPUT_CONFIG, JSON.stringify(config));
}
console.log(
  `csp-hashes: ${hashes.size} inline scripts from ${files.length} pages allowed by hash in ${patched} header(s)` +
    (deployed ? `, and ${deployed} in Vercel's build output` : "")
);
