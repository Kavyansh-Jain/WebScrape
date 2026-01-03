import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const root = path.resolve(__dirname, "..");
const src = path.join(root, "src", "runners", "pin", "pagehook.js");
const dstDir = path.join(root, "dist", "runners", "pin");
const dst = path.join(dstDir, "pagehook.js");

if (!fs.existsSync(src)) {
  console.warn(`[postbuild] Missing ${src}; skipping.`);
  process.exit(0);
}

fs.mkdirSync(dstDir, { recursive: true });
fs.copyFileSync(src, dst);
console.log(`[postbuild] Copied pagehook.js to dist.`);
