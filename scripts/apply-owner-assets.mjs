#!/usr/bin/env node
// Applies the owner's brand files (the originals are only read, never changed):
//   node scripts/apply-owner-assets.mjs <mark.png> [<square.jpg>] [<banner.jpg>]
// <mark.png> is the transparent mark (any aspect ratio; trimmed and padded to a square, never stretched). Writes:
//   public/brand/collatra-mark.webp        the mark padded to a square, 512 px, in its own colours
//   public/brand/collatra-mark-trim.webp   the mark trimmed to its artwork, 256 px high (CSS mask in the header and footer)
//   public/brand/collatra-logo.webp        the owner's square logo, 1024 px (from <square.jpg>)
//   public/brand/collatra-banner.webp      the owner's 3:1 banner, 1500x500 (from <banner.jpg>)
//   src/app/icon.png, src/app/apple-icon.png, src/app/favicon.ico (16/32/48), the mark on the site's dark tile
//   src/app/opengraph-image.jpg         the share image: the owner's mark, the wordmark and the question the site answers
// and writes OG_V in src/lib/seo.ts (first 8 hex of the share image's sha256) for cache busting.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const [markSrc, squareSrc, bannerSrc] = process.argv.slice(2);
if (!markSrc) {
  console.log("usage: apply-owner-assets.mjs <mark.png> [<square.jpg>] [<banner.jpg>]");
  process.exit(2);
}
const p = (x) => fileURLToPath(new URL(`../${x}`, import.meta.url));
const NIGHT = "#01040e";
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };
const hash = (b) => createHash("sha256").update(b).digest("hex").slice(0, 8);
mkdirSync(p("public/brand"), { recursive: true });

// Trim the transparent margin, then pad (not stretch) to a square.
// sharp's trim() compares against the top-left pixel, which removes artwork that touches the corner, so the box is measured
// on the alpha channel instead.
async function alphaBox(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (data[(y * info.width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
const markBuf = readFileSync(markSrc);
const box = await alphaBox(markBuf);
const trimmed = await sharp(markBuf).ensureAlpha().extract(box).png().toBuffer();
// A trimmed copy (no padding) for the header/footer CSS mask.
writeFileSync(p("public/brand/collatra-mark-trim.webp"), await sharp(trimmed).resize({ height: 256 }).webp({ quality: 92, alphaQuality: 100 }).toBuffer());
const tm = await sharp(trimmed).metadata();
const side = Math.max(tm.width, tm.height);
const square = await sharp(trimmed)
  .extend({
    top: Math.floor((side - tm.height) / 2),
    bottom: Math.ceil((side - tm.height) / 2),
    left: Math.floor((side - tm.width) / 2),
    right: Math.ceil((side - tm.width) / 2),
    background: CLEAR,
  })
  .png()
  .toBuffer();

writeFileSync(p("public/brand/collatra-mark.webp"), await sharp(square).resize(512, 512).webp({ quality: 92, alphaQuality: 100 }).toBuffer());
if (squareSrc) writeFileSync(p("public/brand/collatra-logo.webp"), await sharp(readFileSync(squareSrc)).resize(1024, 1024).webp({ quality: 88 }).toBuffer());
if (bannerSrc) writeFileSync(p("public/brand/collatra-banner.webp"), await sharp(readFileSync(bannerSrc)).resize(1500, 500).webp({ quality: 86 }).toBuffer());

// App icons: the mark on the site's dark tile, about 72 % of the tile (86 % at 16 and 32 px, so the C stays readable).
const tile = async (size) =>
  sharp({ create: { width: size, height: size, channels: 4, background: NIGHT } })
    .composite([{ input: await sharp(square).resize(Math.round(size * (size <= 32 ? 0.86 : 0.72)), Math.round(size * (size <= 32 ? 0.86 : 0.72))).png().toBuffer(), gravity: "center" }])
    .png()
    .toBuffer();
writeFileSync(p("src/app/icon.png"), await tile(192));
writeFileSync(p("src/app/apple-icon.png"), await tile(180));

// favicon.ico: 16, 32 and 48 px RGBA PNG entries in one ICO container.
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map(async (s) => sharp(await tile(s)).ensureAlpha().png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s, o);
  head.writeUInt8(s, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, ...pngs]));

// Share image 1200x630: the dark-blue field of the first share image with the owner's mark, the wordmark and the question the
// site answers. No number, no address.
let ogBuf = null;
{
  const sans = "Manrope, Helvetica Neue, Arial, sans-serif";
  const field = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs>
    <radialGradient id="a" cx="78%" cy="70%" r="55%"><stop offset="0" stop-color="#3f63e0" stop-opacity=".75"/><stop offset="1" stop-color="#3f63e0" stop-opacity="0"/></radialGradient>
    <radialGradient id="b" cx="62%" cy="18%" r="50%"><stop offset="0" stop-color="#2b2a8f" stop-opacity=".9"/><stop offset="1" stop-color="#2b2a8f" stop-opacity="0"/></radialGradient>
    <radialGradient id="c" cx="95%" cy="100%" r="45%"><stop offset="0" stop-color="#3a93bd" stop-opacity=".55"/><stop offset="1" stop-color="#3a93bd" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1200" height="630" fill="#01040e"/>
  <rect width="1200" height="630" fill="url(#b)"/><rect width="1200" height="630" fill="url(#a)"/><rect width="1200" height="630" fill="url(#c)"/>
  <text x="182" y="146" font-family="${sans}" font-weight="700" font-size="60" fill="#ffffff" letter-spacing="1">collatra</text>
  <text x="80" y="300" font-family="${sans}" font-weight="700" font-size="48" fill="#ffffff">Borrow against TSLA on Robinhood Chain?</text>
  <text x="80" y="372" font-family="${sans}" font-size="30" fill="#b2b3b6">Every Morpho market that takes a stock token as collateral:</text>
  <text x="80" y="414" font-family="${sans}" font-size="30" fill="#b2b3b6">loan-to-value, oracle, liquidity and rate, in one table.</text>
  <rect x="80" y="486" width="300" height="56" rx="28" fill="#2f68f5"/>
  <text x="230" y="522" text-anchor="middle" font-family="${sans}" font-weight="700" font-size="22" fill="#ffffff">Data, not advice</text>
</svg>`;
  ogBuf = await sharp(Buffer.from(field))
    .composite([{ input: await sharp(square).resize(84, 84).png().toBuffer(), top: 84, left: 80 }])
    .jpeg({ quality: 88 })
    .toBuffer();
  writeFileSync(p("src/app/opengraph-image.jpg"), ogBuf);
}

if (ogBuf) {
  const seo = p("src/lib/seo.ts");
  writeFileSync(seo, readFileSync(seo, "utf8").replace(/OG_V = "[0-9a-f]{8}"/, `OG_V = "${hash(ogBuf)}"`));
  console.log(`OG_V = "${hash(ogBuf)}"`);
}
console.log("owner assets applied");
