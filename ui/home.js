// The first screen's picture: a painted sky down to the horizon, and on the
// near water the largest island its person has grown, with small company.
import { beam, LIGHTS, baseOf, glow, sprite } from "./art.js";
import { heightAt } from "./sea.js";
import { swayed, wind } from "./wind.js";
import { BOXES } from "./boxes.js";

const clamp = (value) => Math.min(1, Math.max(0, value));
const smoothed = (part) => { const t = clamp(part); return t * t * (3 - 2 * t); };
export const horizonOf = (wide) => (wide ? .40 : .33);

export function openHome(canvas) {
  const pen = canvas.getContext("2d");
  let place = null, night = 0, level = 8, spot = null, company = [], sky = null, still = false, puffs = null;
  const image = { src: "", ready: false, element: null };

  function backdrop() {
    const name = `sea-${place.width > place.height ? "wide" : "tall"}${night > .5 ? "-night" : ""}`;
    if (!BOXES[name]) return null;
    if (image.src !== name) { image.src = name; image.ready = false; const element = new Image(); element.onload = () => { if (image.src === name) { image.ready = true; image.element = element; } }; element.src = new URL(`./art/${name}.webp`, import.meta.url).href; }
    return image.ready ? image.element : null;
  }
  // Clouds of our own till a painted sky is here, and drifting before it.
  function cloud(seed) {
    const each = Object.assign(document.createElement("canvas"), { width: 420, height: 170 }), p = each.getContext("2d");
    for (let index = 0; index < 13; index++) {
      const at = index / 12, x = 50 + at * 320, r = 26 + Math.sin(at * Math.PI) * 44 * (.7 + .5 * Math.abs(Math.sin(seed * 7 + index * 2.3))), y = 122 - r * .55, fall = p.createRadialGradient(x - r * .3, y - r * .4, r * .1, x, y, r);
      const [top, low] = night > .5 ? ["70,92,150", "34,48,100"] : ["255,255,255", "214,232,244"];
      fall.addColorStop(0, `rgba(${top},.98)`); fall.addColorStop(.7, `rgba(${low},.9)`); fall.addColorStop(1, `rgba(${low},0)`);
      p.fillStyle = fall; p.beginPath(); p.arc(x, y, r, 0, 7); p.fill();
    }
    return each;
  }
  const nameOf = (each) => `${each.boat ? `boat-${each.boat}` : `isle-${each.level}`}${night > .5 ? "-night" : ""}`;
  // Its picture at its size here, no higher than there is room.
  function pictured(each) {
    const { ratio } = place, name = nameOf(each);
    let one = sprite(name, each.size * ratio);
    if (one && each.main && one.h > place.hero.high * ratio) one = sprite(name, each.size * place.hero.high * ratio * ratio / one.h) ?? one;
    const grow = each.grow ?? 1;
    return one && { one, w: one.w / ratio * grow, h: one.h / ratio * grow };
  }
  // As the eye goes out over the sea and looks down, what was near passes below it.
  const standing = (view) => [...company, { level, x: spot.x, y: spot.y, size: spot.size, main: true }].map((each) => {
    const gone = view * view * 2.6, from = place.height * place.horizon;
    // The least of them goes ahead to where the run begins; the large one draws away as it goes.
    if (each.level === 1 && led) { const part = view * view * (3 - 2 * view); return { ...each, x: each.x + (led[0] - each.x) * part, y: each.y + (led[1] - each.y) * part, grow: 1 + (led[2] / each.size - 1) * part }; }
    return { ...each, grow: each.main ? 1 - .45 * view * view : 1, x: place.width / 2 + (each.x - place.width / 2) * (1 + gone * .5), y: each.y + (each.y - from * .4) * gone };
  });
  const rims = new Map();
  function rimmed(one) {
    if (rims.has(one.canvas)) return rims.get(one.canvas);
    const each = Object.assign(document.createElement("canvas"), { width: one.w, height: one.h }), p = each.getContext("2d"), thin = Math.max(2, one.w * .014);
    p.drawImage(one.canvas, 0, 0); p.globalCompositeOperation = "source-in"; p.fillStyle = night > .5 ? "#a9c8ff" : "#ffc890"; p.fillRect(0, 0, one.w, one.h); p.globalCompositeOperation = "destination-out"; p.drawImage(one.canvas, thin, thin * .6);
    if (rims.size > 12) rims.clear();
    rims.set(one.canvas, each);
    return each;
  }
  let led = null;
  return {
    /** Where the shell isle goes as a run begins: [x, y, wide], or null. */
    lead(to) { led = to; },
    lay(next) {
      place = next;
      const wide = Math.round(place.width * place.ratio), high = Math.round(place.height * place.ratio);
      if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; }
      sky = null;
      const { x, y, size } = spot = place.hero;
      const s = size;
      company = [{ level: 2, x: x - s * .86, y: y - s * .16, size: s * .28 }, { level: 4, x: x + s * .80, y: y - s * .34, size: s * .26 }, { level: 1, x: x + s * .62, y: y + s * .16, size: s * .24 }, { boat: 2, x: x - s * .50, y: y + s * .20, size: s * .44 }];
      company = company.filter((each) => each.y < place.height + 40);
    },
    dress({ dark, calm }) { if (dark !== undefined && (dark ? 1 : 0) !== night) { night = dark ? 1 : 0; sky = puffs = null; } if (calm !== undefined) still = calm; },
    show(largest) { level = largest; },
    /** What the water is told: the base of each. */
    floats(now, seconds, view) {
      return standing(view).map((each) => {
        const one = pictured(each), [mid, half, deep] = baseOf(nameOf(each)), wide = one ? one.w : each.size * (each.grow ?? 1), flat = each.boat ? -2.6 : half / deep, reach = wide * half * (each.boat ? .86 : 1), x = each.x + (mid - .5) * wide, y = each.y - wide * deep * (each.boat ? .92 : 1), light = night > .5 && each.level ? LIGHTS[each.level] : null;
        return { x, y, reach, flat, there: 1, light };
      });
    },
    draw(top, now, seconds, view) {
      const there = 1;
      const { unit } = place;
      for (const each of standing(view).sort((a, b) => a.y - b.y)) {
        const of = pictured(each);
        if (!of || each.y - of.h > place.height) continue;
        const { one, w, h } = of;
        const phase = each.x * .05, blow = still ? 0 : wind(seconds, each.x / place.width), lift = still ? 0 : Math.sin(seconds * 1.85 + phase) * (each.boat ? 4 : 2.5) + heightAt(each.x, each.y, seconds, unit, 0) * 1.5, tilt = still ? 0 : Math.sin(seconds * 1.85 + phase + 1) * (each.boat ? .035 : .010) + (each.boat ? blow * .07 : 0);
        // What the water gives back: the picture upside down, in strips that sway.
        const deep = Math.round(h * .42), tall = 2, strips = Math.floor(deep / tall), from = Math.round(each.y - w * .10 + lift * .3);
        for (let index = 0; index < strips; index++) {
          const part = index / strips, sway = still ? 0 : Math.sin(seconds * 2.6 + index * .42) * (1 + part * 5);
          top.globalAlpha = there * .46 * (1 - part) ** 1.1 * (.84 + .16 * Math.sin(index * .9 - seconds * 1.4));
          top.drawImage(one.canvas, 0, one.h * (.93 - part * .55), one.w, Math.max(1, one.h * .55 / strips), each.x - w / 2 + sway, from + index * tall, w, tall);
        }
        if (each.main && level === 8 && !still && view < .6 && night > .5) for (const side of [0, Math.PI]) {       // its beam goes round, once in eight seconds
          const long = Math.min(place.width, 700) * 1.1; top.save(); top.globalCompositeOperation = "lighter"; top.translate(each.x, each.y - lift - h * .85); top.scale(1, .34); top.rotate(seconds * .785 + side); top.globalAlpha = .8 * (1 - view / .6); top.drawImage(beam(), 0, -long / 2, long, long); top.restore();
        }
        top.save(); top.globalAlpha = there; top.translate(each.x, each.y - lift); top.rotate(tilt); const crown = still ? 0 : { 4: .62, 13: .66 }[each.level] ?? (each.boat ? .55 : 0); if (crown) swayed(top, one.canvas, one.w, one.h, -w / 2, -h, w, h, crown, w * (each.boat ? .05 * blow : .13 * blow + .02 * Math.sin(seconds * 1.7 + phase))); else top.drawImage(one.canvas, -w / 2, -h, w, h);
        // The low sun warms its left side, or the moon silvers it.
        top.globalCompositeOperation = "lighter"; top.globalAlpha = crown ? 0 : night > .5 ? .35 : .55; top.drawImage(rimmed(one), -w / 2, -h, w, h); top.restore();
        if (each.main && night > .5 && LIGHTS[level]?.[3] > .5) { const [r, g, b] = LIGHTS[level], s = w * .9, beat = .5 + .12 * Math.sin(seconds * 2.7); top.globalCompositeOperation = "lighter"; top.globalAlpha = there * beat; top.drawImage(glow([r, g, b].map((part) => Math.round(part * 255)).join()), each.x - s / 2, each.y - h * .75 - s / 2, s, s); top.globalCompositeOperation = "source-over"; }
        top.globalAlpha = 1;
      }
      // Right before the eye: a dark corner of some shore.
      const corner = `front${night > .5 ? "-night" : ""}`, near = BOXES[corner] && sprite(corner, Math.min(place.width * .50, 420) * place.ratio);
      if (near) { const w = near.w / place.ratio, h = near.h / place.ratio, sway = still ? 0 : Math.sin(seconds * .9) * w * .012 + wind(seconds, 0) * w * .15; swayed(top, near.canvas, near.w, near.h, -6 - view * 60, place.height - h + 6 + smoothed(view * 1.6) * place.height * .8, w, h, .60, sway); }
      // The lamp of a lighthouse breathes, and the water under it with it.
      if (level === 8 && night <= .5 && !still && view < .5) { const [each] = standing(view).filter((one) => one.main), of = pictured(each), beat = .32 + .22 * Math.sin(seconds * 1.57), s = of ? of.w * .8 : 0; if (of) { top.globalCompositeOperation = "lighter"; top.globalAlpha = beat; top.drawImage(glow("255,190,80"), each.x - s / 2, each.y - of.h * .84 - s / 2, s, s); top.globalAlpha = beat * .5; top.drawImage(glow("255,190,80"), each.x - s * .35, each.y - s * .05, s * .7, of.h * .42); const bloom = Math.max(0, Math.sin(seconds * 1.1)) ** 5, wide_ = s * (1.1 + bloom * .7); top.globalAlpha = bloom * .7; top.drawImage(glow("255,232,170"), each.x - wide_, each.y - of.h * .84 - wide_ * .22, wide_ * 2, wide_ * .44); top.globalCompositeOperation = "source-over"; top.globalAlpha = 1; } }
      // Far out, now and then, a whale.
      if (!still && view < .05) { const past = (seconds % 11) - 3, leap = past / 1.7, one = leap > 0 && leap < 1 && sprite("whale", 46 * place.ratio); if (one) { const w = one.w / place.ratio, h = one.h / place.ratio, wx = place.width * (place.width > 900 ? .92 : .20), wy = place.height * place.horizon + place.height * .085, up = Math.sin(leap * Math.PI) * h * 1.05; top.save(); top.beginPath(); top.rect(wx - w, wy - h * 2, w * 2, h * 2); top.clip(); top.translate(wx + (leap - .5) * w * .5, wy - up + h / 2); top.rotate((leap - .5) * .9); top.globalAlpha = night > .5 ? .6 : .9; top.drawImage(one.canvas, -w / 2, -h / 2, w, h); top.restore(); const foam_ = Math.max(0, 1 - Math.min(leap, 1 - leap) * 5); top.globalAlpha = foam_ * .9; top.fillStyle = "#fff"; for (let index = 0; index < 6; index++) { top.beginPath(); top.ellipse(wx + (index - 2.5) * w * .11 + (leap - .5) * w * .5, wy, w * .06, w * .03, 0, 0, 7); top.fill(); } top.globalAlpha = 1; } }
    },
    /** The sky; `view` 1 has it gone up out of sight. */
    frame(seconds, view) {
      if (view >= 1) { if (canvas.style.visibility !== "hidden") canvas.style.visibility = "hidden"; return; }
      canvas.style.visibility = "";
      const { width, height, ratio } = place, line = height * place.horizon, up = view * height * .8;
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      const painted = backdrop();
      if (painted) {
        // It covers the screen, its horizon on ours.
        const size = Math.max(width / painted.naturalWidth, line / (painted.naturalHeight * place.painted), .001) * (night > .5 && width < 600 ? 1.3 : 1), w = painted.naturalWidth * size, h = painted.naturalHeight * size;
        pen.fillStyle = night > .5 ? "#0b1534" : "#7fc8dc"; pen.fillRect(0, 0, width, height);
        pen.drawImage(painted, (width - w) * (night > .5 && width < 600 ? .99 : .5), line - h * place.painted - up, w, h);
        // Clouds of two depths go over it, the near ones faster.
        const end = night > .5 ? "-night" : "";
        for (const [name, at, y, wide, speed] of [["cloud-2", .1, .60, .42, 4], ["cloud-2", .72, .76, .30, 3], ["cloud-1", .55, .30, .74, 9]]) {
          const one = BOXES[name + end] && sprite(name + end, Math.min(wide * width, wide * 760) * ratio);
          if (!one) continue;
          const cw = one.w / ratio, ch = one.h / ratio, x = ((at * (width + cw) + (still ? 0 : seconds * speed)) % (width + cw)) - cw;
          pen.globalAlpha = night > .5 ? .8 : .94; pen.drawImage(one.canvas, x, line * y - ch * .6 - up * (speed > 4 ? 1.5 : 1.15), cw, ch);
        }
        pen.globalAlpha = 1;
      } else {
        sky ??= (() => { const fall = pen.createLinearGradient(0, 0, 0, line); for (const [at, color] of night > .5 ? [[0, "#0a1338"], [.6, "#1b2c66"], [1, "#46518f"]] : [[0, "#48b3da"], [.6, "#9fdcec"], [1, "#ffe9cf"]]) fall.addColorStop(at, color); return fall; })();
        pen.fillStyle = sky; pen.fillRect(0, 0, width, height);
        const [sx, sy] = [width * .24, line * .34 - up], glare = pen.createRadialGradient(sx, sy, 0, sx, sy, line);
        glare.addColorStop(0, night > .5 ? "rgba(225,235,255,.55)" : "rgba(255,250,220,.95)"); glare.addColorStop(.12, night > .5 ? "rgba(170,190,255,.22)" : "rgba(255,244,200,.5)"); glare.addColorStop(1, "rgba(255,255,255,0)");
        pen.fillStyle = glare; pen.fillRect(0, 0, width, line);
        pen.fillStyle = night > .5 ? "#f2f4ff" : "#fffbe6"; pen.beginPath(); pen.arc(sx, sy, line * .075, 0, 7); pen.fill();
        if (night > .5) for (let index = 0; index < 90; index++) { const x = (index * 137.5) % width, y = (index * index * 7.3) % (line * .85) - up; pen.globalAlpha = .3 + .5 * Math.abs(Math.sin(seconds * .8 + index)); pen.fillStyle = "#fff"; pen.fillRect(x, y, index % 7 ? 1.3 : 2.2, index % 7 ? 1.3 : 2.2); }
        pen.globalAlpha = 1;
        puffs ??= [1, 2, 3].map(cloud);
        [[.1, .62, .9, 5], [.55, .42, .6, 3], [.85, .72, 1.1, 7]].forEach(([x, y, size, speed], index) => { const w = 420 * size * Math.max(.6, width / 900), at = ((x * width + seconds * speed * (still ? 0 : 1)) % (width + w)) - w * .6; pen.globalAlpha = .9; pen.drawImage(puffs[index], at, line * y - up * .6 - w * .2, w, w * .4); });
        pen.globalAlpha = 1;
        pen.fillStyle = night > .5 ? "#263a72" : "#79bfc9"; for (const [x, w, h] of [[.12, .22, .05], [.78, .3, .075], [.62, .12, .035]]) { pen.beginPath(); pen.ellipse(width * x, line + 2 - up, width * w / 2, height * h, 0, Math.PI, 0); pen.fill(); }
      }
    },
    spot: () => spot,
  };
}
