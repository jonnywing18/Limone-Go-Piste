// One-off icon rasterizer — not part of the build. Run with:
//   npx sharp-cli 2>/dev/null; node scripts/generate-icons.mjs
// (requires `sharp` as a temporary devDependency; safe to remove afterwards)
import sharp from "sharp";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const svg = readFileSync(new URL("../public/icons/icon.svg", import.meta.url));

const sizes = [
  { size: 192, name: "icon-192.png" },
  { size: 512, name: "icon-512.png" },
  { size: 180, name: "apple-touch-icon.png" },
];

for (const { size, name } of sizes) {
  await sharp(svg, { density: 384 })
    .resize(size, size)
    .png()
    .toFile(fileURLToPath(new URL(`../public/icons/${name}`, import.meta.url)));
  console.log(`Wrote public/icons/${name}`);
}
