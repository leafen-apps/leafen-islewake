// Measures the pictures and writes ui/boxes.js:  node tests/boxes.mjs
// Run it whenever a picture in ui/art changes. It needs Playwright's Chromium.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const folder = new URL("../ui/art/", import.meta.url), browser = await chromium.launch(), page = await browser.newPage(), boxes = {};
for (const file of readdirSync(folder).filter((each) => each.endsWith(".webp")).sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
  boxes[file.slice(0, -5)] = await page.evaluate(async (address) => {
    const image = new Image(); image.src = address; await image.decode();
    const { naturalWidth: w, naturalHeight: h } = image, canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), pen = canvas.getContext("2d");
    pen.drawImage(image, 0, 0);
    const { data } = pen.getImageData(0, 0, w, h), rows = [];
    for (let y = 0; y < h; y++) { let from = -1, to = -1; for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24) { if (from < 0) from = x; to = x + 1; } rows.push([from, to]); }
    const full = rows.map((row, y) => [...row, y]).filter(([from]) => from >= 0), left = Math.min(...full.map(([from]) => from)), right = Math.max(...full.map(([, to]) => to)), top = full[0][2], bottom = full.at(-1)[2] + 1, wide = right - left, high = bottom - top;
    // The base is the widest row of the lowest part; an ellipse goes from there to the bottom.
    const low = full.filter(([, , y]) => y > bottom - wide * .34), base = low.reduce((most, row) => (row[1] - row[0] > most[1] - most[0] ? row : most));
    const part = (value) => Math.round(value * 1e4) / 1e4;
    return [left / w, top / h, right / w, bottom / h, ((base[0] + base[1]) / 2 - left) / wide, (base[1] - base[0]) / 2 / wide, Math.max(.12, (bottom - base[2]) / wide)].map(part);
  }, `data:image/webp;base64,${readFileSync(new URL(file, folder)).toString("base64")}`);
}
await browser.close();
writeFileSync(new URL("../ui/boxes.js", import.meta.url), `// Made by tests/boxes.mjs: where in each picture its drawing is, as parts of the
// picture's width and height (left, top, right, bottom), and then its base as
// parts of the drawing's width: the middle, half as wide, half as deep.
export const BOXES = {\n${Object.entries(boxes).map(([name, box]) => `  "${name}": [${box.join(", ")}],`).join("\n")}\n};\n`);
