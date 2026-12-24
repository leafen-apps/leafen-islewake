// The pictures, each cut to its drawing and brought once to the size it is
// seen at, so that it is sharp and quick to draw.
import { BOXES } from "./boxes.js";

/** How wide each island is, in cells, from the first level on. None is wider than .88: water stays between any two. */
export const WIDTHS = [0, .62, .66, .70, .72, .76, .78, .82, .80, .86, .86, .87, .87, .88, .88];
export const BOAT_WIDTHS = [0, .76, .82, .86];
/** What shines of each island at night: red, green, blue, how strongly. */
export const LIGHTS = [null, [.55, .75, 1, .25], null, [1, .5, .6, .2], [1, .7, .4, .35], [1, .52, .22, .8], [1, .70, .36, .7], [1, .66, .34, .4], [1, .82, .48, 1.1], [1, .72, .40, .85], [1, .72, .42, .9], [1, .36, .12, 1.2], [.45, .80, 1, 1], [1, .70, .40, .6], [1, .80, .42, 1.4]];
/** The color its splinters fly in as it is made. */
export const CHIPS = [null, "#f3e2bd", "#8fdc4f", "#ff8fb8", "#2f9d5b", "#ff9440", "#e5483f", "#f7c93e", "#35529a", "#ffb68a", "#9b6be0", "#ff6a2b", "#8fdcff", "#e0334a", "#ffd34d"];

const pictures = new Map();
const picture = (name) => {
  if (!pictures.has(name)) {
    const image = new Image();
    pictures.set(name, { image, ready: false, failed: !BOXES[name] });
    if (BOXES[name]) {
      image.decoding = "async";
      if (name === "floor" || name === "foam") image.crossOrigin = "anonymous";      // the water reads it as a texture; where that isn't given, it paints a floor of its own
      image.onload = () => { pictures.get(name).ready = true; for (const heard of ready) heard(name); };
      image.onerror = () => { pictures.get(name).failed = true; };
      image.src = new URL(`./art/${name}.webp`, import.meta.url).href;
    }
  }
  return pictures.get(name);
};
/** The whole of a picture once it is here, for what takes it as it is. */
export const whole = (name) => { const one = BOXES[name] && picture(name); return one?.ready ? one.image : null; };
const ready = new Set();
export const whenReady = (heard) => ready.add(heard);
/** A picture's base: its middle, half its width and half its depth, as parts of the drawing's width. */
export const baseOf = (name) => (BOXES[name] ?? [0, 0, 1, 1, .5, .49, .30]).slice(4);
export const names = (night) => {
  const end = night ? "-night" : "";
  return [...Array.from({ length: 14 }, (_, index) => `isle-${index + 1}${end}`), ...[1, 2, 3].map((each) => `boat-${each}${end}`), `rock${end}`, ...["reef", "wreck", "coral", "buoy"].map((each) => each + end), ...[1, 2, 3].map((each) => `boat-${each}-away${end}`), "foam-1", "foam-2", "foam-3", `wake${end}`, `crown-back${end}`, `crown-front${end}`, `cloud-1${end}`, `cloud-2${end}`, `front${end}`, "gull-up", "gull-mid", "gull-down", "whale", "gift", "crate", "swell", "ebb", "lane"].filter((each) => BOXES[each]);
};
export const preload = (night) => names(night).forEach(picture);

const canvas = (wide, high) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.ceil(wide)), height: Math.max(1, Math.ceil(high)) });
const made = new Map();

/** A picture's drawing `wide` device pixels across, or null till it is here: { canvas, w, h }. */
// Dark land on a dark sea takes a little more of the moon.
const MOONLIT = { "isle-2-night": .55, "isle-4-night": .15, "rock-night": .2, "foam-1": .35, "foam-2": .35, "foam-3": .35 };
export const hasPicture = (name) => !!BOXES[name];
export function sprite(name, wide) {
  wide = Math.max(2, Math.round(wide));
  const key = `${name}@${wide}`;
  if (made.has(key)) return made.get(key);
  const { image, ready: here, failed } = picture(name);
  if (!here && !failed) return null;
  let source, box;
  if (failed) { source = sketch(name); box = [0, 0, source.width, source.height]; }
  else {
    const [left, top, right, bottom] = BOXES[name];
    box = [left * image.naturalWidth, top * image.naturalHeight, (right - left) * image.naturalWidth, (bottom - top) * image.naturalHeight];
  }
  const high = wide * box[3] / box[2];
  // Halved step by step: one long step down would leave out most of the picture.
  let from = source ?? image, [x, y, w, h] = box;
  while (w > wide * 2) {
    const half = canvas(w / 2, h / 2);
    const pen = half.getContext("2d");
    pen.imageSmoothingQuality = "high";
    pen.drawImage(from, x, y, w, h, 0, 0, half.width, half.height);
    [from, x, y, w, h] = [half, 0, 0, half.width, half.height];
  }
  const out = canvas(wide, high), pen = out.getContext("2d");
  pen.imageSmoothingQuality = "high";
  pen.drawImage(from, x, y, w, h, 0, 0, out.width, out.height);
  if (MOONLIT[name]) { pen.globalCompositeOperation = "lighter"; pen.globalAlpha = MOONLIT[name]; pen.drawImage(from, x, y, w, h, 0, 0, out.width, out.height); }
  const sized = { canvas: out, w: out.width, h: out.height };
  if (made.size > 260) made.delete(made.keys().next().value);
  made.set(key, sized);
  return sized;
}
export const forget = () => made.clear();

/** A soft round light of a color, to be added to what is under it. */
const glows = new Map();
export function glow(color) {
  if (!glows.has(color)) {
    const each = canvas(128, 128), pen = each.getContext("2d"), fall = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
    fall.addColorStop(0, `rgba(${color},1)`); fall.addColorStop(.25, `rgba(${color},.5)`); fall.addColorStop(.6, `rgba(${color},.12)`); fall.addColorStop(1, `rgba(${color},0)`);
    pen.fillStyle = fall; pen.fillRect(0, 0, 128, 128);
    glows.set(color, each);
  }
  return glows.get(color);
}

// Stands in for a picture that isn't here: plain shapes in its colors.
function sketch(name) {
  const night = name.endsWith("-night"), kind = name.replace("-night", ""), [what, number] = kind.split("-"), level = Number(number);
  const w = 400, tall = { 4: 1.15, 8: 1.35, 12: 1.15, 10: 1.05, 13: 1.05, 14: 1.0, 11: .95, 5: .95, 6: .95 }[level] ?? .8, h = what === "isle" ? w * Math.max(tall, .7) : w * .85;
  const out = canvas(w, h), pen = out.getContext("2d");
  const shape = (color, draw) => { pen.fillStyle = color; pen.beginPath(); draw(); pen.fill(); };
  const oval = (x, y, a, b) => pen.ellipse(x, y, a, b, 0, 0, 7), poly = (...at) => { pen.moveTo(at[0], at[1]); for (let i = 2; i < at.length; i += 2) pen.lineTo(at[i], at[i + 1]); pen.closePath(); };
  const cy = h - 135;
  if (what === "isle") {
    const top = { 1: "#f6e7c3", 2: "#8ddc4a", 3: "#8fce6a", 4: "#f0dca8", 5: "#efd9a3", 6: "#86c95a", 7: "#e9c65a", 8: "#b9b3a6", 9: "#e8dcc4", 10: "#9fc26c", 11: "#4a4450", 12: "#c6d3dc", 13: "#9dbb55", 14: "#f7ecd2" }[level];
    shape("#a98a62", () => oval(200, cy + 12, 198, 121)); shape(top, () => oval(200, cy - 6, 194, 116));
    const c = cy - 10;
    if (level === 1) { shape("#fffaf0", () => oval(210, c - 14, 54, 40)); shape("#e0c9a0", () => oval(222, c - 10, 24, 18)); }
    if (level === 2) shape("#a5ec5c", () => oval(200, c - 40, 140, 90));
    if (level === 3) for (const [x, y] of [[100, 0], [160, -45], [235, -50], [300, -5], [200, 10], [140, 45], [255, 45]]) { shape("#ff86b4", () => oval(x, c + y, 58, 50)); shape("#ffb9d3", () => oval(x - 12, c + y - 14, 26, 20)); }
    if (level === 4) { shape("#a5713f", () => poly(185, c, 215, c, 235, c - 260, 215, c - 260)); for (let i = 0; i < 7; i++) { pen.save(); pen.translate(224, c - 262); pen.rotate(i * .9 + .3); shape(i % 2 ? "#1f8a4c" : "#2ba35d", () => oval(66, 0, 72, 24)); pen.restore(); } }
    if (level === 5) { shape("#e06a1c", () => poly(70, c + 30, 215, c - 210, 330, c + 30)); shape("#ff9a42", () => poly(70, c + 30, 215, c - 210, 225, c + 48)); shape("#7a3b12", () => poly(130, c + 40, 180, c - 60, 200, c + 46)); }
    if (level === 6) { shape("#f6e6c8", () => pen.rect(105, c - 110, 190, 140)); shape("#d8392f", () => poly(75, c - 100, 200, c - 220, 325, c - 100)); shape("#7a4a2a", () => pen.rect(180, c - 40, 40, 70)); shape("#ffd66b", () => pen.rect(125, c - 80, 34, 34)); shape("#ffd66b", () => pen.rect(242, c - 80, 34, 34)); }
    if (level === 7) for (const [x, y] of [[125, 0], [275, 0], [200, 40]]) { shape("#e8b526", () => oval(x, c + y - 30, 72, 66)); shape("#ffdc63", () => oval(x - 14, c + y - 46, 40, 32)); }
    if (level === 8) { shape("#ffffff", () => poly(150, c + 20, 250, c + 20, 228, c - 290, 172, c - 290)); for (const at of [0, 110, 220]) shape("#2c4688", () => poly(152 + at * .07, c - at, 248 - at * .07, c - at, 244 - at * .07, c - at - 55, 156 + at * .07, c - at - 55)); shape("#ff9a3c", () => pen.rect(172, c - 350, 56, 60)); shape("#2c4688", () => poly(160, c - 350, 200, c - 390, 240, c - 350)); }
    if (level === 9) for (const [x, y] of [[90, 20], [300, 20], [145, -40], [255, -40], [200, -90], [200, 30]]) { shape("#ffffff", () => pen.rect(x - 38, c + y - 46, 76, 70)); shape("#ffab7a", () => oval(x, c + y - 46, 38, 34)); }
    if (level === 10) { shape("#e7e1f0", () => pen.rect(110, c - 130, 180, 160)); for (const [x, y] of [[95, 0], [305, 0], [200, -90]]) { shape("#f6f2fb", () => pen.rect(x - 32, c - 190 + y / 2, 64, 200)); shape("#7a45cf", () => poly(x - 46, c - 185 + y / 2, x, c - 285 + y / 2, x + 46, c - 185 + y / 2)); } }
    if (level === 11) { shape("#38323f", () => poly(20, c + 40, 145, c - 230, 255, c - 230, 380, c + 40)); shape("#ff6a1f", () => oval(200, c - 230, 56, 18)); shape("#ff7a26", () => poly(185, c - 225, 215, c - 225, 240, c + 40, 200, c + 40)); }
    if (level === 12) for (const [x, y, s] of [[90, 30, 130], [310, 30, 140], [140, 10, 210], [265, 10, 220], [200, 30, 310]]) { shape("#7fd3fb", () => poly(x - 40, c + y, x, c + y - s, x + 40, c + y)); shape("#d9f5ff", () => poly(x - 40, c + y, x, c + y - s, x - 6, c + y)); }
    if (level === 13) { shape("#7a4a30", () => pen.rect(176, c - 90, 48, 110)); for (const [x, y] of [[90, -140], [310, -140], [200, -90], [140, -210], [260, -210], [200, -170]]) shape("#d32a44", () => oval(x, c + y, 90, 72)); shape("#f0566a", () => oval(160, c - 220, 60, 40)); }
    if (level === 14) { shape("#fff6e2", () => pen.rect(70, c - 110, 260, 140)); for (const [x, y, a] of [[90, -110, 44], [310, -110, 44], [200, -130, 96]]) { shape("#ffc93c", () => oval(x, c + y, a, a * .95)); shape("#ffe99a", () => oval(x - a * .3, c + y - a * .35, a * .36, a * .3)); } }
  } else if (what === "boat") {
    shape(level === 3 ? "#1d8a8f" : "#b0703a", () => poly(20, h - 150, 380, h - 150, 330, h - 20, 80, h - 20)); shape("#f1d9a8", () => oval(200, h - 150, 180, 36));
    if (level === 2) { shape("#7a4a26", () => pen.rect(190, 10, 14, h - 160)); shape("#fff6e2", () => poly(210, 20, 350, h - 180, 210, h - 180)); }
    if (level === 3) { shape("#fbeecb", () => pen.rect(70, h - 235, 130, 90)); shape("#d8392f", () => pen.rect(110, h - 310, 46, 80)); }
  } else if (what === "rock") for (const [x, y, a] of [[90, -40, 80], [300, -40, 90], [190, -80, 110], [220, -20, 80]]) { shape("#6f675f", () => oval(x, h - 60 + y, a, a * .7)); shape("#9a9086", () => oval(x - 12, h - 78 + y, a * .7, a * .4)); }
  else if (what === "gift" || what === "crate") { shape(what === "gift" ? "#e0a94e" : "#c4713a", () => pen.rect(60, 60, 280, 250)); shape(what === "gift" ? "#ffd34d" : "#8a4a22", () => { pen.rect(180, 60, 40, 250); pen.rect(60, 160, 280, 36); }); }
  else if (what === "gull") { const up = number === "up" ? -90 : 60; shape("#fff", () => oval(200, 170, 80, 30)); shape("#fff", () => poly(180, 165, 60, 170 + up, 220, 150)); shape("#dfe8ee", () => poly(200, 165, 330, 170 + up, 240, 155)); }
  else if (what === "whale") { shape("#3b78b8", () => oval(200, 190, 180, 110)); shape("#dcebf5", () => oval(230, 240, 120, 50)); }
  else if (what === "swell") { shape("#2f74b8", () => { pen.moveTo(10, 320); pen.quadraticCurveTo(60, 40, 250, 40); pen.quadraticCurveTo(360, 60, 330, 170); pen.quadraticCurveTo(260, 90, 220, 190); pen.quadraticCurveTo(230, 300, 390, 320); }); }
  else if (what === "ebb") { shape("#edcf8e", () => oval(200, 270, 190, 66)); shape("#7a6f66", () => oval(150, 200, 90, 80)); shape("#ff8a3c", () => oval(290, 240, 50, 40)); }
  else if (what === "lane") { shape("#4fd6c4", () => poly(10, 250, 290, 250, 290, 210, 390, 280, 290, 335, 290, 310, 10, 310)); shape("#fff", () => poly(190, 30, 320, 210, 190, 210)); shape("#b0703a", () => poly(110, 215, 330, 215, 290, 260, 150, 260)); }
  else { shape("#8d857b", () => oval(200, h - 80, 170, 76)); shape("#c9785a", () => oval(200, h - 150, 90, 90)); }
  if (night) { pen.globalCompositeOperation = "source-atop"; pen.fillStyle = "rgba(16,28,84,.55)"; pen.fillRect(0, 0, w, h); if (LIGHTS[level] && what === "isle") { pen.globalCompositeOperation = "lighter"; pen.globalAlpha = .5; pen.drawImage(glow(LIGHTS[level].slice(0, 3).map((each) => Math.round(each * 255)).join()), 90, cy - 200, 220, 220); } }
  return out;
}

// A lighthouse's beam: bright where it begins, and wide and soft where it ends.
let beamed = null;
export function beam() {
  if (beamed) return beamed;
  const size = 192; beamed = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const p = beamed.getContext("2d"), data = p.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx_ = x + .5, dy_ = y - size / 2, far = Math.hypot(dx_, dy_) / size, way = Math.atan2(dy_, dx_), at = (y * size + x) * 4;
    data.data[at] = 255; data.data[at + 1] = 226; data.data[at + 2] = 150; data.data[at + 3] = 255 * Math.exp(-((way / .19) ** 2)) * Math.max(0, 1 - far) ** 1.3 * Math.min(1, far * 14) * .8;
  }
  p.putImageData(data, 0, 0);
  return beamed;
}
