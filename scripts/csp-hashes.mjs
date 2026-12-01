// After `next build`: allows the pages' own inline scripts in the Content
// Security Policy by their hashes, so `script-src` needs no 'unsafe-inline'
// while every page stays static.
//
// Next writes a few inline scripts into each prerendered page (its data for
// hydration, and our loading panel's colors in the layout); a nonce would make
// every page dynamic. This reads every prerendered HTML file, hashes each inline
// script (SHA-256), and adds the hashes to `script-src` in the CSP headers of
// `.next/routes-manifest.json`, which `next start` and Vercel serve the headers
// from. It fails the build if it can't find what it patches.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const NEXT = path.resolve(".next");
const MANIFEST = path.join(NEXT, "routes-manifest.json");
const PAGES = path.join(NEXT, "server", "app");

function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(file);
    return entry.name.endsWith(".html") ? [file] : [];
  });
}

const hashes = new Set();
const files = htmlFiles(PAGES);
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

const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
let patched = 0;
for (const rule of manifest.headers ?? []) {
  for (const header of rule.headers ?? []) {
    if (header.key.toLowerCase() !== "content-security-policy") continue;
    header.value = header.value.replace(/script-src ([^;]*)/, (_, sources) => `script-src ${sources} ${[...hashes].join(" ")}`);
    patched++;
  }
}
if (patched === 0) throw new Error("csp-hashes: no Content-Security-Policy header in routes-manifest.json");
fs.writeFileSync(MANIFEST, JSON.stringify(manifest));
console.log(`csp-hashes: ${hashes.size} inline scripts from ${files.length} pages allowed by hash in ${patched} header(s)`);
