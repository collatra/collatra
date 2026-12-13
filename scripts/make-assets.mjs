#!/usr/bin/env node
// Brand art drawn here (no third-party art): the mark, the favicon set and the share image. Replaced by the owner's files
// through scripts/apply-owner-assets.mjs once they exist (do not run this script after that: it would overwrite them).
//   node scripts/make-assets.mjs
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const p = (x) => fileURLToPath(new URL(x, root));
mkdirSync(p("public/brand"), { recursive: true });

// The mark (same paths as src/components/site/Mark.tsx): three stacked bars cut into a "C" by a round notch.
const PATHS = [
  "M9 2h14a7 7 0 0 1 6.7 5H21a3 3 0 0 0-3-2.5H9A2.5 2.5 0 0 0 9 9.5h6.4A7 7 0 0 0 14.6 12H9A5 5 0 0 1 9 2z",
  "M9 12.5h5.1a7.2 7.2 0 0 0 0 7H9a3.5 3.5 0 0 1 0-7z",
  "M9 30h14a7 7 0 0 0 6.7-5H21a3 3 0 0 1-3 2.5H9A2.5 2.5 0 0 1 9 22.5h6.4A7 7 0 0 1 14.6 20H9a5 5 0 0 0 0 10z",
];
const GRAD = `<linearGradient id="g" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#a8cfe0"/><stop offset=".45" stop-color="#3f63e0"/><stop offset="1" stop-color="#2b2a8f"/></linearGradient>`;
const glyph = (fill) => `${PATHS.map((d) => `<path d="${d}" fill="${fill}"/>`).join("")}<circle cx="21.5" cy="16" r="4.2" fill="${fill}"/>`;
const mark = (bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="512" height="512"><defs>${GRAD}</defs>
  ${bg ? `<rect width="32" height="32" rx="7" fill="${bg}"/>` : ""}
  <g ${bg ? 'transform="translate(4 4) scale(.75)"' : ""}>${glyph("url(#g)")}</g>
</svg>`;

await sharp(Buffer.from(mark())).resize(512, 512).webp({ quality: 95, alphaQuality: 100 }).toFile(p("public/brand/collatra-mark.webp"));
const tile = Buffer.from(mark("#01040e"));
await sharp(tile).resize(512, 512).webp({ quality: 92 }).toFile(p("public/brand/collatra-logo.webp"));
await sharp(tile).resize(192, 192).png().toFile(p("src/app/icon.png"));
await sharp(tile).resize(180, 180).png().toFile(p("src/app/apple-icon.png"));

// favicon.ico: one 48x48 RGBA PNG inside an ICO container.
const png48 = await sharp(tile).resize(48, 48).ensureAlpha().png().toBuffer();
const head = Buffer.alloc(22);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(1, 4);
head.writeUInt8(48, 6);
head.writeUInt8(48, 7);
head.writeUInt16LE(1, 10);
head.writeUInt16LE(32, 12);
head.writeUInt32LE(png48.length, 14);
head.writeUInt32LE(22, 18);
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, png48]));

// Share image 1200x630: the dark-blue field, mark, wordmark and the question the site answers. No number, no address.
const sans = "Manrope, Helvetica Neue, Arial, sans-serif";
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs>${GRAD}
    <radialGradient id="a" cx="78%" cy="70%" r="55%"><stop offset="0" stop-color="#3f63e0" stop-opacity=".75"/><stop offset="1" stop-color="#3f63e0" stop-opacity="0"/></radialGradient>
    <radialGradient id="b" cx="62%" cy="18%" r="50%"><stop offset="0" stop-color="#2b2a8f" stop-opacity=".9"/><stop offset="1" stop-color="#2b2a8f" stop-opacity="0"/></radialGradient>
    <radialGradient id="c" cx="95%" cy="100%" r="45%"><stop offset="0" stop-color="#3a93bd" stop-opacity=".55"/><stop offset="1" stop-color="#3a93bd" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1200" height="630" fill="#01040e"/>
  <rect width="1200" height="630" fill="url(#b)"/><rect width="1200" height="630" fill="url(#a)"/><rect width="1200" height="630" fill="url(#c)"/>
  <g transform="translate(80 84) scale(2.6)">${glyph("url(#g)")}</g>
  <text x="180" y="146" font-family="${sans}" font-weight="700" font-size="60" fill="#ffffff" letter-spacing="1">collatra</text>
  <text x="80" y="300" font-family="${sans}" font-weight="700" font-size="48" fill="#ffffff">Borrow against TSLA on Robinhood Chain?</text>
  <text x="80" y="372" font-family="${sans}" font-size="30" fill="#b2b3b6">Every Morpho market that takes a stock token as collateral:</text>
  <text x="80" y="414" font-family="${sans}" font-size="30" fill="#b2b3b6">loan-to-value, oracle, liquidity and rate, in one table.</text>
  <rect x="80" y="486" width="300" height="56" rx="28" fill="#2f68f5"/>
  <text x="230" y="522" text-anchor="middle" font-family="${sans}" font-weight="700" font-size="22" fill="#ffffff">Data, not advice</text>
</svg>`;
await sharp(Buffer.from(og)).jpeg({ quality: 88 }).toFile(p("src/app/opengraph-image.jpg"));
const sha8 = createHash("sha256").update(readFileSync(p("src/app/opengraph-image.jpg"))).digest("hex").slice(0, 8);
const seo = p("src/lib/seo.ts");
writeFileSync(seo, readFileSync(seo, "utf8").replace(/OG_V = "[0-9a-f]{8}"/, `OG_V = "${sha8}"`));
console.log(`assets written, share image ?v=${sha8}`);
