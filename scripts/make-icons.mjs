// Regenerates the PWA icons in public/icons from the business wordmark.
// Run: node scripts/make-icons.mjs   (needs sharp; output is committed)
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const BG = "#0f0e0e"; // default Darkroom theme background (src/lib/themes.ts)
const SRC = "db/imagegnation-logo.png";
const OUT = "public/icons";

// [file, canvas size, wordmark width as a share of the canvas]
// Maskable icons keep the mark inside the ~80% safe circle, so it is narrower.
const ICONS = [
  ["icon-192.png", 192, 0.8],
  ["icon-512.png", 512, 0.8],
  ["icon-maskable-512.png", 512, 0.6],
  ["apple-touch-icon.png", 180, 0.8],
];

mkdirSync(OUT, { recursive: true });
const mark = await sharp(SRC).trim().toBuffer();

for (const [file, size, share] of ICONS) {
  const logo = await sharp(mark).resize({ width: Math.round(size * share) }).toBuffer();
  await sharp({ create: { width: size, height: size, channels: 3, background: BG } })
    .composite([{ input: logo, gravity: "center" }])
    .png()
    .toFile(`${OUT}/${file}`);
  console.log("wrote", `${OUT}/${file}`);
}
