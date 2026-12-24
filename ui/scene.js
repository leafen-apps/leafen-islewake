// Draws a run and all that happens in it: the water below (sea.js), and on a
// canvas over it the islands, boats, crates, light and what flies about.
//
// The rules are always ahead: a move is settled as it starts, and the scene
// follows with a list of things to come. When the next move starts, what is
// left of the list happens at once, so what is seen never falls behind.
import { DOWN, EBB, LANE, LEFT, PLACES, POINTS, RIGHT, ROCK, SWELL, TALL, TOP, UP, WIDE, isBoat, neighbours, roomOf, step, tide, waitsFor } from "./rules.js";
import { heightAt, openSea } from "./sea.js";
import { swayed, wind } from "./wind.js";
import { beam, BOAT_WIDTHS, CHIPS, LIGHTS, WIDTHS, baseOf, glow, hasPicture, sprite } from "./art.js";

const GLIDE = 130, IMPACT = 100, HURRY = 40;
const MOST_BITS = 220;
const dx = [0, 1, 0, -1], dy = [-1, 0, 1, 0];
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (part) => { const t = clamp(part); return t * t * (3 - 2 * t); };
const out = (part) => 1 - (1 - clamp(part)) ** 3;
const lerp = (from, to, part) => from + (to - from) * part;
const through = (keys, at) => {   // a line through [when, value] points, eased between each two
  if (at <= keys[0][0]) return keys[0][1];
  for (let index = 1; index < keys.length; index++) if (at < keys[index][0]) return lerp(keys[index - 1][1], keys[index][1], smooth((at - keys[index - 1][0]) / (keys[index][0] - keys[index - 1][0])));
  return keys.at(-1)[1];
};
const WAVE = 1500;                // the wave of a boat that sails: fast at first, and then long in going
const POP = [[0, .92], [80, 1.16], [170, .97], [260, 1]];
const POP_BIG = [[0, .92], [40, .92], [150, 1.2], [290, .96], [420, 1]];
const POP_GIFT = [[0, .8], [100, 1.24], [220, .96], [320, 1]];
const RISE = [[0, .3], [110, 1.08], [160, 1]], BREAK = [[0, .84], [110, 1.1], [170, 1]];
const NAVY = "#14284b", GOLD = "#ffc83d", GOLD_EDGE = "#6b4200", CREAM = "#fff6e2";
const FONT = `Fredoka, ui-rounded, "Segoe UI", system-ui, sans-serif`;

export const boatKind = (room) => Math.min(3, room - 1);
const flying = (from, to, lift, part) => [lerp(from[0], to[0], part), lerp(from[1], to[1], part) - Math.sin(part * Math.PI) * lift];

/** `heard(what, details)` is told as things happen: a sound to play, points that came in, an island first seen. */
export function openScene(waterCanvas, canvas, heard = () => {}, number = String, plain = false) {
  const sea = openSea(waterCanvas, plain), pen = canvas.getContext("2d");
  let place = { left: 0, top: 0, unit: 80, width: 360, height: 568, ratio: 1 };
  let night = 0, still = false, washKnown = true, wideKeys = false;
  let cells = new Array(PLACES).fill(0), run = null;
  let actors = new Map();           // place → what is seen there
  let ghosts = [], bits = [], rings = [], flyers = [], words = [], trails = [], marks = [], comes = [];
  let slideEnd = 0, shake = null, puff = null, flash = -1e9, sunset = -1e9, golden = -1e9;
  let drag = null, dragged = 0, dragShown = null, preview = 0, previewed = null, arrows = [], arrowsAt = 0;
  let sky = { swell: 0, ebb: 0, lane: 0 }, wanted = 0, danger = 0, dangerWanted = 0, over = 0, overWanted = 0, links = 0;
  let view = 1, viewFrom = 1, viewTo = 1, viewAt = -1e9, hero = null;
  let hand = null, pair = null, spot = null, short = new Set();
  let last = 0, seconds = 40, fish = null, gull = null, nextFish = 4000, nextGull = 9000, whale = null, water = 1, slow = 0, quality = 0, born = 0;
  let glideId = 0;
  let wakes = [], foams = [], comets = [], star = null, most = 1, called = [], sweep = null, nextSweep = 0;
  let bulged = { way: 0, start: -1e9 }, drawing = false;
  let led = null, set = -1e9, shadows = [], gust = 0;
  const drift = [0, 0], driftTo = [0, 0];

  // ——— Where things are
  const shift = [0, 0]; let grown = 1;
  const unitOf = (part) => place.unit * part;
  const X = (x) => place.left + place.unit * WIDE / 2 + (x + .5 - WIDE / 2) * place.unit * grown + shift[0];
  const Y = (y) => place.top + place.unit * TALL / 2 + (y - TALL / 2) * place.unit * grown + shift[1];
  const pan = (at) => ((at % WIDE) - 1.5) / 2.2;
  const middle = (at) => [X(at % WIDE), Y(Math.floor(at / WIDE) + .55)];

  function make(cell, at, more = {}) {
    return { id: ++born, cell, room: isBoat(cell) ? roomOf(cell) : 0, loaded: isBoat(cell) ? roomOf(cell) - waitsFor(cell) : 0, x: at % WIDE, y: Math.floor(at / WIDE), glide: null, pop: null, phase: (born * 2.399) % 6.283, lean: 0, dip: 0, ...more };
  }
  function whereabouts(actor, now) {
    const { glide } = actor;
    if (!glide) return [actor.x, actor.y];
    const part = clamp((now - glide.start) / glide.lasts), eased = glide.how === "crash" ? part ** 1.7 : glide.how === "even" ? part : glide.how === "behind" ? smooth(part) : out(part);
    if (part >= 1) { const [sx_, sy_] = [Math.sign(glide.x - glide.fromX), Math.sign(glide.y - glide.fromY)]; if (sx_ || sy_) actor.halted = { sx: sx_, sy: sy_, start: glide.start + glide.lasts }; actor.x = glide.x; actor.y = glide.y; actor.glide = null; return [actor.x, actor.y]; }
    return [lerp(glide.fromX, glide.x, eased), lerp(glide.fromY, glide.y, eased)];
  }
  function send(actor, to, now, lasts, how) {
    const [fromX, fromY] = whereabouts(actor, now), [ox, oy] = dragOffset(actor);
    actor.glide = { fromX: fromX + ox, fromY: fromY + oy, x: to % WIDE, y: Math.floor(to / WIDE), start: now, lasts, how };
  }
  const dragOffset = (actor) => {
    if (!dragShown || !dragShown.movers.has(actor.id)) return [0, 0];
    return [dx[dragShown.direction] * dragged, dy[dragShown.direction] * dragged];
  };

  // ——— Small things that fly
  const bit = (each) => { if (bits.length < (quality > 2 ? MOST_BITS / 2 : MOST_BITS)) bits.push(each); };
  // What an island throws up as it comes to be is what it is made of.
  const MADE_OF = [, "sand", "blade", "petal", "leaf", "ember", "chip", "straw", "chip", "chip", "chip", "ember", "shard", "leaf", "gold"];
  function burst(x, y, level, count, power = 1, now = last) {
    const what = MADE_OF[level] ?? "chip", colors = { sand: ["#f3dca6", "#d9b673"], blade: ["#8fce3a", "#4f9a2a"], petal: ["#ff8fb8", "#ffd0e2"], leaf: level === 13 ? ["#e8382d", "#ff7a4d"] : ["#3f9e3a", "#7cc24a"], ember: ["#ffb347", "#ff6a2b"], straw: ["#f2bd3c", "#ffe08a"], shard: ["#8fdcff", "#e6f8ff"], gold: ["#ffd75e", "#fff2b8"] }[what] ?? [CHIPS[level], "#fff3dc"];
    for (let index = 0; index < count; index++) {
      const way = Math.random() * 6.283, speed = (60 + Math.random() * 130) * power * place.unit / 80;
      bit({ kind: what, x: x + Math.cos(way) * place.unit * .22, y: y + Math.sin(way) * place.unit * .12, vx: Math.cos(way) * speed, vy: Math.sin(way) * speed * .6 - 130 * power, size: (3 + Math.random() * 3.5) * place.unit / 80, color: colors[index % 2], start: now, lasts: 520 + Math.random() * 380, turn: Math.random() * 6, spin: (Math.random() - .5) * 14 });
    }
  }
  /** Foam left on the water: it widens, tears and goes. */
  const foam = (x, y, size, lasts = 900, now = last, strong = 1, aside = 0, along = 0) => { if (foams.length < 110) foams.push({ aside, along, which: 1 + Math.floor(Math.random() * 3), turn: Math.random() < .5 ? -1 : 1, x: x + (Math.random() - .5) * size * .5, y: y + (Math.random() - .5) * size * .25, size, lasts, start: now, strong, seed: Math.random() * 9 }); };
  function splash(x, y, count, now = last, power = 1) {
    for (let index = 0; index < count; index++) {
      const way = Math.random() * 6.283;
      bit({ kind: "drop", x: x + Math.cos(way) * place.unit * .3, y: y + Math.sin(way) * place.unit * .18, vx: Math.cos(way) * 60 * power, vy: -90 * power - Math.random() * 90, size: [1.6, 2.5, 4][Math.floor(Math.random() * 2.6)] * place.unit / 80, start: now, lasts: 420 + Math.random() * 240 });
    }
  }
  function gold(x, y, count, now = last, spread = 1) {
    for (let index = 0; index < count; index++) {
      const way = Math.random() * 6.283, speed = (50 + Math.random() * 110) * spread;
      bit({ kind: "gold", x: x + Math.cos(way) * place.unit * .42 * spread, y: y + Math.sin(way) * place.unit * .30 * spread, vx: Math.cos(way) * speed, vy: Math.sin(way) * speed - 60, size: (2 + Math.random() * 3) * place.unit / 80, start: now, lasts: 600 + Math.random() * 500, turn: Math.random() * 6 });
    }
  }
  function confetti(now, count = 70, colors = ["#ff8fb8", "#ffc83d", "#8fdc4f", "#8fdcff", "#9b6be0", "#ffffff"]) {
    if (still) return;
    for (let index = 0; index < count; index++) bit({ kind: "paper", x: Math.random() * place.width, y: -10 - Math.random() * place.height * .16, vx: (Math.random() - .5) * 60, vy: 260 + Math.random() * 200, size: 5 + Math.random() * 5, color: colors[index % colors.length], start: now, lasts: 2600 + Math.random() * 1200, turn: Math.random() * 6, spin: 3 + Math.random() * 6 });
  }
  const ring = (x, y, reach, lasts, strong, now = last, from = 0) => rings.push({ x, y, from, reach, lasts, strong, start: now });
  const shaken = (power, now = last) => { if (!still && (!shake || power >= shake.power || now - shake.start > 200)) shake = { power, start: now }; };
  const say = (text, x, y, size, color, edge, lasts, now = last, rise = .16) => words.push({ text, x, y: Math.max(y, Y(0) + place.unit * rise), size, color, edge, lasts, start: now, rise });

  // ——— What is to come
  const comeAt = (time, act) => comes.push({ time, act });
  function settle(now) {          // everything left happens now
    const left = comes.sort((a, b) => a.time - b.time);
    comes = [];
    for (const { act } of left) act(now, true);
    marks = []; star = null;
    // The scene must be where the rules are. Should it ever not be, it is put right.
    cells.forEach((cell, at) => {
      const actor = actors.get(at);
      if (cell === 0) { if (actor) actors.delete(at); return; }
      if (!actor) actors.set(at, make(cell, at));
      else if (actor.cell !== cell) Object.assign(actor, { cell, room: isBoat(cell) ? roomOf(cell) : 0, loaded: isBoat(cell) ? roomOf(cell) - waitsFor(cell) : 0 });
    });
  }

  function appear(at, cell, now, quick) {
    const actor = make(cell, at, { pop: { keys: marks.some((each) => each.at === at && now > each.from + 200) ? BREAK : RISE, start: now } });
    actors.set(at, actor);
    if (isBoat(cell)) {
      actor.pop = null;
      actor.glide = { fromX: -1.6 - at % WIDE * .2, fromY: actor.y, x: actor.x, y: actor.y, start: now, lasts: quick ? HURRY : 420, how: "out" };
      heard("sound", { name: "boat", pan: -.8 });
    } else {
      const [x, y] = middle(at);
      ring(x, y + place.unit * .15, place.unit * .8, 420, .35, now);
      heard("sound", { name: "isle", pan: pan(at) });
    }
  }

  function grow(at, level, now, kind) {
    const actor = make(level, at), big = level >= 8, [x, y] = middle(at);
    actor.phase = actors.get(at)?.phase ?? actor.phase;
    actor.pop = { keys: kind === "gift" ? POP_GIFT : big ? POP_BIG : POP, start: now, small: still };
    actor.lit = { start: now, color: kind === "gift" ? "255,205,80" : "255,255,255", lasts: kind === "gift" ? 520 : 380 };
    actor.shine = now + 90;
    const old = actors.get(at);
    if (old && kind === "gift") { const [ox, oy] = whereabouts(old, now); Object.assign(actor, { glide: old.glide }); if (!old.glide) { actor.x = ox; actor.y = oy; } }
    actors.set(at, actor);
    return [x, y, big];
  }

  /** A move the rules have made: `result` is what step() told, `was` the cells before it. */
  function move(next, result, now) {
    settle(now);
    run = next;
    glideId++;
    const start = now, before = actors, arrows_ = arrows;
    arrows = []; pair = null; hand = null;
    actors = new Map();
    const pairs = new Map(), across = result.glides.find((each) => each.from !== each.to), sideways = across && Math.floor(across.from / WIDE) === Math.floor(across.to / WIDE);
    const line = (at) => (sideways ? Math.floor(at / WIDE) : at % WIDE), lines = new Set(result.merges.map((each) => line(each.at)));   // where two meet, those behind don't run into them
    for (const { from, to } of result.glides) {
      const actor = before.get(from) ?? make(cells[from], from), met = result.merges.some((each) => each.at === to);
      const far = Math.abs(from % WIDE - to % WIDE) + Math.abs(Math.floor(from / WIDE) - Math.floor(to / WIDE));
      send(actor, to, now, met ? IMPACT : GLIDE, met ? "crash" : lines.has(line(to)) ? "behind" : "out");
      if (far && !still) trails.push({ actor, x: actor.glide.fromX, y: actor.glide.fromY, tx: to % WIDE, ty: Math.floor(to / WIDE), start: now });
      if (met) { if (pairs.has(to)) pairs.get(to).push(actor); else pairs.set(to, [actor]); }
      actors.set(to, actor);
    }
    before.forEach((actor, at) => { if (actor.cell === ROCK) actors.set(at, actor); });
    for (const list of pairs.values()) list.forEach((actor) => { actor.crash = true; });
    crashing = [...pairs.values()].map((list) => list[0]);
    dragShown = null; dragged = 0; drag = null; preview = 0; previewed = null;
    slideEnd = now + GLIDE; bulged = { way: +next.moves.at(-1), start: now + GLIDE * .7 };
    heard("sound", { name: "push" });

    // An island larger than any of this run is a moment of its own; what follows waits for it.
    const stars = (list) => list.reduce((found, each) => (each.level >= 8 && each.level <= TOP && each.level > (found?.level ?? most) ? each : found), null), long = (each) => (each.level >= 12 ? 1500 : 1150);
    const born_ = still ? null : stars(result.merges), held = born_ ? long(born_) - 150 : 0;
    most = Math.max(most, ...result.merges.map((each) => Math.min(TOP, each.level)));
    const given_ = still ? null : stars(result.sent.flatMap((each) => each.gifts)), kept = given_ ? long(given_) - 100 : 0;
    most = Math.max(most, next.largest);
    driftTo[0] = dx[+next.moves.at(-1)] * place.unit * .06; driftTo[1] = dy[+next.moves.at(-1)] * place.unit * .06;
    result.merges.forEach(({ at, level }, index) => comeAt(start + IMPACT, (at_, quick) => {
      crashing = [];
      if (born_?.at === at && born_.level === level && !quick) star = { at, level, start: at_, lasts: long(born_) };
      const points = POINTS[level];
      if (level > TOP) {
        actors.delete(at);
        const [x, y] = middle(at);
        ghosts.push({ kind: "sky", start: at_, x, y });
        sunset = at_; flash = at_; confetti(at_, 90, [GOLD, "#fff0b8", "#ffe07a"]);
        ring(x, y, place.unit * 9, 1600, 1.6, at_); shaken(6, at_);
        heard("sound", { name: "rise" });
        heard("points", { at, points });
        return;
      }
      const [x, y, big] = grow(at, level, at_, "merge");
      ring(x, y + place.unit * .12, place.unit * 1.5, 620, big ? 1 : .7, at_);
      if (big) { ring(x, y + place.unit * .12, place.unit * 2.6, 900, .7, at_); shaken(3, at_); }
      burst(x, y, level, Math.min(20, 8 + level), big ? 1.25 : 1, at_);
      splash(x, y + place.unit * .2, 8, at_);
      heard("sound", { name: "merge", pan: pan(at), level, index, count: result.merges.length });
      heard("points", { at, points });
      if (!result.sent.length) say(`+${number(points)}`, x, y - place.unit * .16, Math.round(clamp(place.unit * .19, 15, 24)), "#ffffff", "#0b4a62", 560, at_, .14);
      heard("grown", { level, at });
    }));

    // Crates go to the boats, a moment after the islands met.
    result.loads.forEach(({ from, to }, index) => {
      const lands = start + held + 330 + Math.min(index, 3) * 20;
      comeAt(start + held + GLIDE, (at_, quick) => { if (!quick) flyers.push({ picture: "crate", from, to, start: at_, lasts: lands - at_, lift: .7, size: .26 }); });
      comeAt(lands, (at_, quick) => {
        const boat = actors.get(to);
        if (!boat) return;
        boat.loaded++;
        if (-boat.cell - 1 >= boat.room * 16) boat.cell++;
        boat.landed = at_; boat.dip = at_;
        const [x, y] = middle(to);
        ring(x, y + place.unit * .2, place.unit * .9, 420, .45, at_);
        heard("sound", { name: "load", pan: pan(to), index: boat.loaded });
        heard("loaded", { at: to });
      });
    });

    // Boats that are full: gifts to the islands beside them, then the wake.
    const late = Math.min(240, Math.max(0, result.sent.length - 1) * 120), sails = result.sent.length > 0;
    result.sent.forEach((each, nth) => {
      const { at, gifts, worth } = each, bell = start + held + 390 + Math.min(240, nth * 120);
      comeAt(bell, (at_, quick) => {
        const [x, y] = middle(at);
        const boat = actors.get(at);
        if (boat) { boat.loaded = boat.room; boat.full = at_; }
        shaken([3.5, 4, 4.7, 5.4, 6][gifts.length], at_);
        heard("sound", { name: "sail", pan: pan(at), count: gifts.length });
        if (!quick) gifts.forEach((gift, index) => flyers.push({ picture: "gift", from: at, to: gift.at, start: at_ + index * 45, lasts: 125, lift: .55, size: .30 }));
      });
      gifts.forEach((gift, index) => comeAt(bell + 125 + index * 45, (at_, quick_) => {
        const [x, y] = grow(gift.at, gift.level, at_, "gift");
        ring(x, y + place.unit * .1, place.unit * 1.2, 520, .8, at_);
        ring(x, y + place.unit * .1, place.unit * 1.9, 760, .5, at_);
        gold(x, y, 14, at_);
        if (given_?.at === gift.at && given_.level === gift.level && !quick_) star = { at: gift.at, level: gift.level, start: at_, lasts: long(given_) };
        heard("sound", { name: "gift", pan: pan(gift.at), index });
        heard("grown", { level: gift.level, at: gift.at });
      }));
      comeAt(bell + 260 + kept, (at_, quick) => {
        const boat = actors.get(at), [x, y] = middle(at), wave = at_ + (quick ? 40 : 420);          // it draws back, runs, and only then the sea follows
        actors.delete(at);
        ghosts.push({ kind: "sail", actor: boat ?? make(-(each.room * 16 + 1), at), x: at % WIDE, y: Math.floor(at / WIDE), start: at_ });
        rings.push({ x, y, from: 0, reach: place.unit * 9.5, lasts: WAVE, strong: 1.8, start: wave, wave: true });
        flash = wave; puff = wave;
        
        const grand = worth >= 2000 ? 2 : worth >= 500 ? 1 : 0;
        say(`+${number(worth)}`, x, y + place.unit * .08, [28, 38, 52][grand], GOLD, GOLD_EDGE, [620, 720, 900][grand], at_ + (quick ? 0 : 560), .16);   // where it lay, once it has gone
        const drops = [4, 9, 22][grand], lands = at_ + 560 + [560, 640, 800][grand];
        for (let index = 0; index < drops && place.score && !still; index++) comets.push({ x: x + (Math.random() - .5) * place.unit * .6, y, start: lands - 100 + index * 34, lasts: 460, bend: (Math.random() - .5) * place.unit * 2.2 });
        if (grand === 2 && !still) comeAt(at_ + 560, (now__) => { golden = now__; gold(x, y, 26, now__, 1.8); });
        const tell_ = () => heard("points", { at, points: worth, gold: true });
        if (quick || still || !place.score) tell_(); else comeAt(lands + 340, tell_);
        heard("sound", { name: "wash", pan: pan(at) });
        if (nth !== result.sent.length - 1) return;
        if (next.cells.filter((cell) => cell === 0).length > 2) dangerWanted = 0;
        for (const gone of result.washed) {
          const actor = actors.get(gone);
          if (!actor) continue;
          const reached = wave + WAVE * (1 - (1 - Math.min(.96, apart(at, gone) / 9.5)) ** (1 / 2.6));
          actor.leaving = true;
          const sink = (when) => { if (actors.get(gone) === actor) actors.delete(gone); const [ax, ay] = whereabouts(actor, when); ghosts.push({ kind: "sink", actor, x: ax, y: ay, start: Math.max(when, reached), lasts: 320, from: [at % WIDE, Math.floor(at / WIDE)] }); heard("washed", { at: gone }); };
          if (quick) sink(at_); else comeAt(reached, sink);
        }
      });
    });
    for (const at of result.rescued) comeAt(start + GLIDE, (at_) => { const actor = actors.get(at); if (actor) { actors.delete(at); ghosts.push({ kind: "sink", actor, x: actor.x, y: actor.y, start: at_ }); } });
    if (result.rescued.length) comeAt(start + GLIDE, (at_) => ring(place.left - 60, Y(2.5), place.unit * 8, 900, 1.4, at_));

    // What is new, and the weather after it.
    const fresh = start + held + kept + (sails ? 1560 + late : GLIDE), now_ = [...result.fresh];
    now_.forEach((at, index) => {
      if (sails) marks.push({ at, cell: next.cells[at], from: fresh - 260 });
      comeAt(fresh + index * 80, (at_, quick) => appear(at, next.cells[at], at_, quick));
    });
    if (result.came >= 0) {
      if (sails) marks.push({ at: result.came, cell: next.cells[result.came], from: fresh - 260 });
      comeAt(fresh, (at_, quick) => appear(result.came, next.cells[result.came], at_, quick));
    }
    const over_ = fresh + 160 + (now_.length > 1 ? 80 : 0);
    if (result.turned) comeAt(over_, (at_, quick) => turn(result.turned, result.rocks, at_, quick));
    comeAt(over_, (at_) => { marks = []; look(at_); heard("settled", {}); });
    cells = [...next.cells];
    if (result.merges.some((each) => each.level > TOP)) heard("sky", {});
  }
  let crashing = [];
  const apart = (a, b) => Math.hypot(a % WIDE - b % WIDE, Math.floor(a / WIDE) - Math.floor(b / WIDE));

  function turn({ to }, rocks, now, quick) {
    wanted = to;
    const away = place.width * 3, speed = place.width + 200;
    set = now;
    // A swell rolls in aslant, crest after crest; the ebb draws the water back; a lane opens from the left. What passes, passes once.
    if (to & SWELL) for (let index = 0; index < 3; index++) { const wide = away * 1.6; rings.push({ x: -wide * .82, y: Y(2.5) - wide * .5, from: wide * .96 - 200, reach: wide * .96 + place.width + place.height * .7, lasts: 1500, strong: 2.3 - index * .5, start: now + index * 420 }); }
    else if (!to) ring(-away, Y(2.5), away + speed, 900, .7, now, away - 80);
    if (to & LANE && !still) { for (let index = 0; index < 2; index++) shadows.push({ start: now + 1500 + index * 900, lasts: 2600, y: index ? .18 : -.22, size: index ? .8 : 1 }); if (place.top >= 150) gull = { start: now, y: place.top - 86, calm: true, size: place.unit * .6, many: 2 }; }
    heard("sound", { name: to ? "weather" : "clear", level: to });
    heard("weather", { to });
    if (!to) for (const [at, actor] of [...actors]) if (actor.cell === ROCK) { actors.delete(at); ghosts.push({ kind: "sink", actor, x: actor.x, y: actor.y, start: now, lasts: 260 }); }
    rocks.forEach((at, nth) => {
      const rise = (when) => { actors.set(at, make(ROCK, at, { bared: when })); const [x, y] = middle(at); for (const late_ of [260, 420, 600]) splash(x, y - place.unit * .1, 3, when + late_, .25); };
      if (quick) rise(now); else comeAt(now + 420 + nth * 160, rise);
    });
  }

  /** What can be seen at rest: the ways that fill a boat, danger, pairs. */
  function look(now) {
    if (!run) return;
    const open = cells.filter((cell) => cell === 0).length;
    const was = dangerWanted;
    if (open <= 2) dangerWanted = 1; else if (open >= 5) dangerWanted = 0; else if (dangerWanted) dangerWanted = .5;
    if (run.ended) dangerWanted = 0;
    if (dangerWanted === 1 && was === 0) heard("danger", { open }); 
    if (!dangerWanted && was && !run.ended) { ring(X(1.5), Y(2.5), place.unit * 5, 500, .7, now); heard("relief", {}); }
    links = open === 0 && !run.ended ? 1 : 0;
    arrows = []; arrowsAt = now;
    if (!run.ended) for (const direction of [UP, RIGHT, DOWN, LEFT]) {
      const tried = ahead(direction);
      if (!tried) continue;
      for (const { at } of tried.result.sent) { const from = tried.result.glides.find((each) => each.to === at)?.from; if (from !== undefined) arrows.push({ at: from, direction }); }
    }
    heard("arrows", { arrows });
  }
  function ahead(direction) {
    const copy = { ...run, cells: [...cells] }, result = step(copy, direction);
    return result && { result, copy };
  }

  // ——— Being pushed
  /** Follows a finger: how far, in cells, everything that can go that way is drawn along; `slowly` 0 to 1 shows what the move would do. */
  function follow(direction, part, slowly, now) {
    if (now < slideEnd) return;
    if (!drag || drag.direction !== direction) {
      const now_ = tide(cells, direction), movers = new Set();
      now_?.glides.forEach(({ from, to }) => { if (from !== to && actors.has(from)) movers.add(actors.get(from).id); });
      drag = { direction, movers };
      dragShown = drag; dragged = 0;
      previewed = null;
      const tried = now_ && ahead(direction);
      if (tried) {
        const from = new Map();
        for (const each of tried.result.glides) from.set(each.to, [...(from.get(each.to) ?? []), each.from]);
        const grows = new Set(tried.result.sent.flatMap((each) => each.gifts.flatMap((gift) => from.get(gift.at) ?? []))), goes = new Set(tried.result.washed.flatMap((at) => from.get(at) ?? []));
        previewed = { grows, goes, boats: new Set(tried.result.sent.flatMap((each) => from.get(each.at) ?? [])) };
      }
    }
    dragged = part; drag.back = 0;
    preview = slowly;
  }
  function release(now) { if (drag) { drag.back = now; drag.backFrom = dragged; drag = null; } else if (dragShown && !dragShown.back) { dragShown.back = now; dragShown.backFrom = dragged; } }

  // ——— Drawing
  const NIGHT_LIGHTS = { 5: [[.50, .66, .5, "255,140,60"]], 6: [[.36, .62, .3, "255,180,90"], [.68, .62, .3, "255,180,90"]], 8: [[.5, .12, .55, "255,205,120"]], 9: [[.3, .6, .28, "255,190,110"], [.6, .45, .28, "255,190,110"], [.75, .65, .24, "255,190,110"]], 10: [[.35, .5, .3, "255,185,110"], [.66, .5, .3, "255,185,110"], [.5, .35, .26, "255,185,110"]], 11: [[.5, .22, .5, "255,90,30"], [.5, .55, .4, "255,90,30"]], 12: [[.5, .45, .8, "120,205,255"]], 14: [[.5, .35, .9, "255,200,90"], [.25, .5, .3, "255,200,110"], [.75, .5, .3, "255,200,110"]] };
  function pictureOf(actor) {
    const end = night > .5 ? "-night" : "";
    if (actor.cell === ROCK) return { name: `rock${end}`, wide: .8, base: .82 };
    if (isBoat(actor.cell)) { const kind = boatKind(actor.room); return { name: `boat-${kind}${end}`, wide: BOAT_WIDTHS[kind], base: .76, boat: true }; }
    return { name: `isle-${actor.cell}${end}`, wide: WIDTHS[actor.cell], base: .88 };
  }
  // The picture at its size, never higher than a little over its cell.
  function sized(name, wide, unit) {
    let one = sprite(name, wide * unit * place.ratio);
    if (!one) return null;
    const most = .90 * unit * place.ratio;
    if (one.h > most) one = sprite(name, wide * unit * place.ratio * most / one.h) ?? one;
    return one;
  }
  function pops(actor, now) {
    if (!actor.pop) return 1;
    const { keys, start, small } = actor.pop, at = now - start;
    if (at >= keys.at(-1)[0]) { actor.pop = null; return 1; }
    const value = through(keys, at);
    return small ? 1 + (value - 1) * .3 : value;
  }

  // A place on the board: a clear shallow, lit in its middle, deeper at its edge.
  const shoals = new Map();
  function shoalOf(size) {
    const key = `${size}.${night > .5}`;
    if (shoals.has(key)) return shoals.get(key);
    const each = Object.assign(document.createElement("canvas"), { width: size, height: size }), p = each.getContext("2d"), dark = night > .5, r = size * .23;
    p.beginPath(); p.roundRect(0, 0, size, size, r); p.clip();
    const fall = p.createRadialGradient(size * .46, size * .42, size * .08, size * .5, size * .5, size * .72);
    for (const [at, color] of dark ? [[0, "rgba(78,140,206,.20)"], [.55, "rgba(40,86,160,.10)"], [1, "rgba(5,14,52,.46)"]] : [[0, "rgba(168,255,236,.30)"], [.55, "rgba(120,236,220,.10)"], [1, "rgba(6,104,122,.34)"]]) fall.addColorStop(at, color);
    p.fillStyle = fall; p.fillRect(0, 0, size, size);
    const shade = p.createLinearGradient(0, 0, 0, size); shade.addColorStop(0, dark ? "rgba(2,8,34,.30)" : "rgba(4,78,96,.20)"); shade.addColorStop(.16, "rgba(4,78,96,0)"); p.fillStyle = shade; p.fillRect(0, 0, size, size);
    p.lineWidth = Math.max(1.5, size * .02); p.strokeStyle = dark ? "rgba(150,200,255,.10)" : "rgba(236,255,250,.16)"; p.beginPath(); p.moveTo(r * .8, size - p.lineWidth / 2); p.lineTo(size - r * .8, size - p.lineWidth / 2); p.stroke();
    if (shoals.size > 6) shoals.clear();
    shoals.set(key, each);
    return each;
  }
  const seats = [];
  // Beside a boat that sails off, isles are pushed aside a little, and their numbers let it by.
  const passing = (x, y) => { let near = 0; for (const each of ghosts) if (each.kind === "sail" && each.at) near = Math.max(near, clamp(1.15 - Math.hypot(each.at[0] - x, (each.at[1] - y) * 1.1))); return near; };
  function seat(actor, now, x, y, extra = {}) {
    const unit = place.unit, picture = pictureOf(actor), cx = X(x), base = Y(y + picture.base);
    const lift = still || actor.cell === ROCK ? 0 : heightAt(cx, base, seconds, unit, sky.swell, live);
    const side = still || actor.cell === ROCK ? 0 : heightAt(cx + unit * .4, base, seconds, unit, sky.swell, live) - heightAt(cx - unit * .4, base, seconds, unit, sky.swell, live);
    const bob = -lift * unit * (.022 + sky.swell * .058) + Math.sin(seconds * (1.9 + (actor.phase % 1) * .5) + actor.phase) * unit * .020 * (still ? 0 : 1);
    const most = .045 + sky.swell * (picture.boat ? .10 : .055); let tilt = clamp(side * (.026 + sky.swell * .06), -most, most);
    if (picture.boat && sky.ebb > .01 && (x < .6 || x > WIDE - 1.6 || y < .6 || y > TALL - 1.6)) tilt += .12 * sky.ebb;      // aground
    if (picture.boat && !still) tilt += (1 - sky.ebb * .8) * Math.sin(seconds * 1.5 + actor.phase) * .028 + wind(seconds, cx / place.width) * .05;
    let sink = 0;
    // On its way it leans back; as it stops it swings forward, light ones quickly, heavy ones slowly and less.
    if (!still && actor.glide && actor.glide.how !== "even") { const part = clamp((now - actor.glide.start) / actor.glide.lasts), way = Math.sign(actor.glide.x - actor.glide.fromX), up = Math.sign(actor.glide.y - actor.glide.fromY); tilt -= way * .075 * Math.sin(Math.min(1, part * 1.4) * Math.PI * .5); sink -= up * .02 * part; }
    else if (!still && actor.halted) { const past = now - actor.halted.start, heavy = actor.cell >= 8, slow_ = heavy ? 150 : 95; if (past > slow_ * 5) actor.halted = null; else { const swing = Math.exp(-past / slow_) * Math.cos(past / (heavy ? 78 : 50)) * (heavy ? .045 : .08); tilt += actor.halted.sx * swing; sink += actor.halted.sy * swing * .6; } }
    if (picture.boat) { sink = (actor.loaded / actor.room) * .035; if (actor.dip) { const t = (now - actor.dip) / 420; if (t < 1) sink += Math.sin(t * Math.PI * 2.5) * (1 - t) * .05; else actor.dip = 0; } }
    seats.push({ actor, picture, x, y, cx, base: base + bob + (sink + (extra.low ?? 0)) * unit, scale: pops(actor, now) * (extra.grow ?? 1), alpha: 1, down: 0, ...extra, tilt: tilt + (extra.lean ?? 0) });
  }
  // What the water gives back of it: upside down below its base, fainter with depth.
  const mirrors = new Map();
  function mirrored(one, w, h, base, alpha) {
    if (quality > 2) return;
    let each = mirrors.get(one.canvas);
    if (!each) {
      each = Object.assign(document.createElement("canvas"), { width: one.w, height: Math.max(1, Math.round(one.h * .5)) });
      const p = each.getContext("2d"), fall = p.createLinearGradient(0, 0, 0, each.height);
      p.save(); p.scale(1, -1); p.drawImage(one.canvas, 0, -one.h, one.w, one.h); p.restore();
      fall.addColorStop(0, "rgba(0,0,0,.55)"); fall.addColorStop(1, "rgba(0,0,0,0)"); p.globalCompositeOperation = "destination-in"; p.fillStyle = fall; p.fillRect(0, 0, each.width, each.height);
      if (mirrors.size > 60) mirrors.clear();
      mirrors.set(one.canvas, each);
    }
    pen.globalAlpha = alpha * (night > .5 ? .42 : .5); pen.drawImage(each, -w / 2, -h * base, w, h * .5); pen.globalAlpha = alpha;
  }
  // A thin light along the upper left edge, and a band of light that runs over it once.
  const rims = new Map(), scratch = document.createElement("canvas");
  function rimOf(one, color) {
    const key = color; let kept = rims.get(one.canvas);
    if (!kept) { if (rims.size > 60) rims.clear(); rims.set(one.canvas, kept = {}); }
    if (kept[key]) return kept[key];
    const each = kept[key] = Object.assign(document.createElement("canvas"), { width: one.w, height: one.h }), p = each.getContext("2d"), thin = Math.max(1.5, one.w * .022);
    p.drawImage(one.canvas, 0, 0); p.globalCompositeOperation = "source-in"; p.fillStyle = color; p.fillRect(0, 0, one.w, one.h);
    p.globalCompositeOperation = "destination-out"; p.drawImage(one.canvas, thin, thin * 1.2);
    return each;
  }
  // The whole of it in one color.
  function inked(one, color) {
    const key = `all${color}`; let kept = rims.get(one.canvas);
    if (!kept) rims.set(one.canvas, kept = {});
    if (!kept[key]) { const each = kept[key] = Object.assign(document.createElement("canvas"), { width: one.w, height: one.h }), p = each.getContext("2d"); p.drawImage(one.canvas, 0, 0); p.globalCompositeOperation = "source-in"; p.fillStyle = color; p.fillRect(0, 0, one.w, one.h); }
    return kept[key];
  }
  const shadowOf = (one) => inked(one, night > .5 ? "#0c2a63" : "#128089");
  function shineOn(one, part, x, y, w, h, alpha) {
    if (scratch.width < one.w || scratch.height < one.h) { scratch.width = Math.max(scratch.width, one.w); scratch.height = Math.max(scratch.height, one.h); }
    const p = scratch.getContext("2d"), at = lerp(-.35, 1.35, part) * (one.w + one.h), band = one.w * .30, fall = p.createLinearGradient((at - band) / 2, (at - band) / 2, (at + band) / 2, (at + band) / 2);
    p.globalCompositeOperation = "source-over"; p.clearRect(0, 0, scratch.width, scratch.height);
    fall.addColorStop(0, "rgba(255,246,214,0)"); fall.addColorStop(.5, "rgba(255,246,214,.75)"); fall.addColorStop(1, "rgba(255,246,214,0)");
    p.fillStyle = fall; p.fillRect(0, 0, one.w, one.h); p.globalCompositeOperation = "destination-in"; p.drawImage(one.canvas, 0, 0);
    pen.globalCompositeOperation = "lighter"; pen.globalAlpha = alpha; pen.drawImage(scratch, 0, 0, one.w, one.h, x, y, w, h); pen.globalCompositeOperation = "source-over";
  }
  // Crowns sway: the picture in strips, the higher the further.
  const SWAYS = { 4: .62, 13: .66 };
  function drawIsle(each, now) {
    const { actor, picture, cx, base, tilt, scale, alpha, down } = each, unit = place.unit;
    if (star && actors.get(star.at) === actor) return;
    const one = sized(each.name ?? picture.name, picture.wide, unit) ?? sized(picture.name, picture.wide, unit);
    if (!one || alpha <= 0) return;
    const w = one.w / place.ratio * grown, h = one.h / place.ratio * grown;
    each.w = w; each.h = h;
    pen.save();
    pen.translate(cx, base);
    pen.rotate(tilt);
    pen.scale(scale, scale);
    pen.globalAlpha = alpha;
    if (down > 0) {       // going under: cut at the waterline as it sinks
      pen.beginPath(); pen.rect(-w, -h * 2, w * 2, h * 2 - h * .05); pen.clip();
      pen.translate(0, down * h);
    }
    if (actor.lit) {     // the light stands behind it, so that what it became can be seen at once
      const part = clamp((now - actor.lit.start) / actor.lit.lasts), r = w * (.8 + part * .4);
      pen.globalCompositeOperation = "lighter"; pen.globalAlpha = (1 - part) * alpha; pen.drawImage(glow(actor.lit.color), -r, -h * .45 - r, r * 2, r * 2); pen.globalCompositeOperation = "source-over"; pen.globalAlpha = alpha;
    }
    if (!down && scale > .5) mirrored(one, w, h, picture.boat ? .24 : .12, alpha);
    if (!still && quality < 3 && SWAYS[actor.cell] && !down) swayed(pen, one.canvas, one.w, one.h, -w / 2, -h, w, h, SWAYS[actor.cell], w * (.022 * Math.sin(seconds * 1.7 + actor.phase) + .11 * wind(seconds, cx / place.width)) * (1 + sky.swell * .6));
    else pen.drawImage(one.canvas, -w / 2, -h, w, h);
    if (down > 0) { pen.globalAlpha = alpha * clamp(down * 1.3) * .62; pen.drawImage(shadowOf(one), -w / 2, -h, w, h); pen.globalAlpha = alpha; }
    if (actor.lit) {
      const past = now - actor.lit.start, part = past / actor.lit.lasts;
      if (part >= 1) actor.lit = null;
      else {
        pen.globalCompositeOperation = "lighter";
        if (past < 60) { pen.globalAlpha = .4 * alpha; pen.drawImage(one.canvas, -w / 2, -h, w, h); }
        pen.globalAlpha = (1 - part) * alpha; pen.drawImage(rimOf(one, `rgb(${actor.lit.color})`), -w / 2, -h, w, h);
        pen.globalCompositeOperation = "source-over";
      }
    }
    if (actor.warm && now - actor.warm < 300) { pen.globalCompositeOperation = "lighter"; pen.globalAlpha = (1 - (now - actor.warm) / 300) * alpha; pen.drawImage(rimOf(one, "rgb(255,214,130)"), -w / 2, -h, w, h); pen.globalCompositeOperation = "source-over"; }
    if (actor.shine) { const part = (now - actor.shine) / 380; if (part >= 1) actor.shine = 0; else if (part > 0 && !still) shineOn(one, part, -w / 2, -h, w, h, .85 * alpha); }
    pen.restore();
  }
  // What lives on the islands: windows and fires at night, smoke, the lighthouse's beam, fireflies.
  function life(each, now) {
    const { actor, cx, base, w, h, alpha } = each, level = actor.cell;
    if (!w || level < 1 || alpha < .9) return;
    const at = (x, y) => [cx + (x - .5) * w, base - h + y * h];
    if (night > .5) {
      pen.globalCompositeOperation = "lighter";
      for (const [x, y, size, color] of NIGHT_LIGHTS[level] ?? []) {
        const [gx, gy] = at(x, y), flicker = .8 + .2 * Math.sin(seconds * 7 + actor.phase * 9 + x * 30) * Math.sin(seconds * 3.1 + actor.phase);
        pen.globalAlpha = .55 * flicker; const r = size * w * .6; pen.drawImage(glow(color), gx - r, gy - r, r * 2, r * 2);
      }
      if ((level <= 4 || level === 13) && !still) for (let index = 0; index < 3; index++) {
        const turn = seconds * (.35 + index * .11) + actor.phase * (index + 1), [gx, gy] = at(.5 + Math.cos(turn) * .42, .35 + Math.sin(turn * 1.7) * .3);
        pen.globalAlpha = .5 + .5 * Math.sin(seconds * 2.4 + index * 2 + actor.phase); pen.drawImage(glow("225,255,130"), gx - 5, gy - 5, 10, 10);
      }
      if (level === 8 && !still) {
        const [gx, gy] = at(.5, .13), way = seconds * 1.047 + actor.phase;
        for (const side of [0, Math.PI]) {
          const long = w * 2.5, turn = way + side;
          pen.save(); pen.translate(gx, gy); pen.scale(1, .5); pen.rotate(turn); pen.globalAlpha = .95; pen.drawImage(beam(), 0, -long * .5, long, long); pen.restore();
          for (const other of actors.values()) {       // whom it brushes, it lights for a moment
            const dx_ = (other.x - actor.x) * place.unit, dy_ = (other.y - actor.y) * place.unit * 2, far = Math.hypot(dx_, dy_);
            if (other !== actor && far > 1 && far < long * 1.1 && (dx_ * Math.cos(turn) + dy_ * Math.sin(turn)) / far > .985) other.warm = last;
          }
        }
      }
      pen.globalCompositeOperation = "source-over";
    }
    if (!still && night <= .5 && (level === 5 || level === 11)) {     // the fire glows by day too
      const [gx, gy] = level === 5 ? at(.5, .74) : at(.5, .22), beat = .30 + .14 * Math.sin(seconds * 9 + actor.phase * 7) * Math.sin(seconds * 4.3 + actor.phase), r = w * (level === 5 ? .26 : .40);
      pen.globalCompositeOperation = "lighter"; pen.globalAlpha = beat; pen.drawImage(glow("255,140,50"), gx - r, gy - r, r * 2, r * 2); pen.globalCompositeOperation = "source-over";
    }
    if (!still && level === 3) {                                     // now and then a petal lets go
      const age = (seconds * .16 + actor.phase * .37) % 1;
      if (age < .34) { const u = age / .34, [px, py] = at(.62 + u * .34 + Math.sin(u * 9) * .05, .22 + u * .74); pen.globalAlpha = clamp(u * 6) * clamp((1 - u) * 4); pen.fillStyle = "#ff9cc4"; pen.save(); pen.translate(px, py); pen.rotate(u * 7); pen.beginPath(); pen.ellipse(0, 0, w * .045, w * .028, 0, 0, 7); pen.fill(); pen.restore(); }
    }
    if (!still && (level === 5 || level === 6 || level === 11)) {
      const [sx, sy] = level === 11 ? at(.5, .14) : level === 5 ? at(.55, .7) : at(.7, .16);
      for (let index = 0; index < 4; index++) {
        const age = (seconds * .32 + index / 4 + actor.phase) % 1, r = w * (.035 + age * .085);
        pen.globalAlpha = Math.sin(age * Math.PI) * (night > .5 ? .35 : .75);
        const px = sx + Math.sin(age * 5 + actor.phase) * w * .04 + age * w * .1, py = sy - age * h * .24, soft = r * 2.1;
        pen.drawImage(glow(level === 11 ? "96,80,92" : "255,255,255"), px - soft, py - soft, soft * 2, soft * 2);
      }
    }
    pen.globalAlpha = 1;
  }

  // ——— Numbers and crates, over all islands
  const tags = new Map();
  function tag(level, size) {
    const kind = level >= 10 ? 2 : level <= 3 && washKnown ? 0 : 1, dim = night > .5, key = `${level}.${kind}.${size}.${dim}`;
    if (tags.has(key)) return tags.get(key);
    const ratio = place.ratio, each = Object.assign(document.createElement("canvas"), { width: Math.ceil((size + 4) * ratio), height: Math.ceil((size + 6) * ratio) }), p = each.getContext("2d"), r = size / 2, c = r + 2;
    p.scale(ratio, ratio);
    p.beginPath();
    if (kind === 1) p.arc(c, c + 1, r - .5, 0, 7);
    else if (kind === 2) for (let index = 0; index < 6; index++) p.lineTo(c + Math.cos(index * Math.PI / 3) * (r + .5), c + 1 + Math.sin(index * Math.PI / 3) * (r + .5));
    else { p.arc(c, c + 2, r - 1, -.62, Math.PI + .62); p.quadraticCurveTo(c - r * .35, c - r * .55, c, c - r - 1); p.quadraticCurveTo(c + r * .35, c - r * .55, c + (r - 1) * Math.cos(-.62), c + 2 + (r - 1) * Math.sin(-.62)); }
    p.closePath();
    p.fillStyle = kind === 1 ? (dim ? ["#d6dbe3", "#e2d3a2", "#e6b88e"] : ["#ffffff", "#ffeeb0", "#ffd0a3"])[level < 6 ? 0 : level < 8 ? 1 : 2] : (dim ? ["#7eaecd", "", "#b3a4dc"] : ["#8fc6de", "", "#d9c8ff"])[kind];
    p.fill(); p.lineJoin = "round"; p.lineWidth = 1; p.strokeStyle = NAVY; p.stroke();
    p.fillStyle = NAVY; p.textAlign = "center"; p.textBaseline = "alphabetic";
    p.font = `700 ${Math.max(11, Math.round(size * .64))}px ${FONT}`;
    const box = p.measureText(String(level));
    p.fillText(String(level), c - (box.actualBoundingBoxRight - box.actualBoundingBoxLeft) / 2 + 0, c + (kind === 0 ? 2 : 1) + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
    if (tags.size > 80) tags.clear();
    tags.set(key, each);
    return each;
  }
  function drawTag(level, x, y, scale = 1, alpha = 1) {
    const size = Math.round(Math.max(19, place.unit * .275)), each = tag(level, size), w = each.width / place.ratio, h = each.height / place.ratio;
    const tx = X(x) + place.unit * .5 - 1 - size / 2, ty = Y(y + 1) - 1 - size / 2;
    pen.globalAlpha = alpha;
    pen.drawImage(each, tx - w / 2 * scale, ty - h / 2 * scale, w * scale, h * scale);
    pen.globalAlpha = 1;
  }
  function plaque(actor, x, y, now, alpha = 1, up = 0) {
    const unit = place.unit, w = unit * .86, h = Math.max(13, unit * .17), box = Math.max(8, unit * .11), gap = unit * .035, left = X(x) - w / 2, top = Y(y + 1) - h - 1 - up;
    pen.globalAlpha = alpha * .96; pen.fillStyle = night > .5 ? "#3a2a26" : "#6a4527"; pen.beginPath(); pen.roundRect(left, top, w, h, h * .36); pen.fill(); pen.globalAlpha = alpha * .5; pen.strokeStyle = night > .5 ? "#7e6048" : "#a9774a"; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(left + h * .4, top + .9); pen.lineTo(left + w - h * .4, top + .9); pen.stroke();
    pen.globalAlpha = alpha;
    const all = actor.room * box + (actor.room - 1) * gap;
    for (let index = 0; index < actor.room; index++) {
      const bx = X(x) - all / 2 + index * (box + gap), by = top + (h - box) / 2, full = index < actor.loaded, lastOne = !full && actor.loaded === actor.room - 1;
      const fresh = full && index === actor.loaded - 1 && actor.landed ? clamp((now - actor.landed) / 260) : 1;
      pen.save(); pen.translate(bx + box / 2, by + box / 2);
      if (full) { const s = through([[0, 1.8], [.5, .9], [1, 1]], fresh); pen.scale(s, s); }
      pen.beginPath(); pen.roundRect(-box / 2, -box / 2, box, box, box * .24);
      if (full) { pen.fillStyle = "#e2703a"; pen.fill(); pen.strokeStyle = "#ffb48a"; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(-box * .3, 0); pen.lineTo(box * .3, 0); pen.stroke(); }
      else if (lastOne) { pen.fillStyle = GOLD; pen.globalAlpha = alpha * (still ? .7 : .45 + .4 * Math.sin(seconds * 4)); pen.fill(); pen.globalAlpha = alpha; pen.strokeStyle = GOLD; pen.lineWidth = 1.5; pen.stroke(); }
      else { pen.fillStyle = night > .5 ? "#1d1414" : "#3b2413"; pen.fill(); pen.strokeStyle = "#e9cfa4"; pen.lineWidth = 1.2; pen.stroke(); }
      pen.restore();
    }
    pen.globalAlpha = 1;
  }
  function chevron(x, y, direction, now) {
    const size = place.unit * .20, part = out((now - arrowsAt) / 200), swing = still ? 0 : Math.sin(seconds * 5) * place.unit * .02;
    pen.save();
    pen.translate(clamp(X(x) + dx[direction] * (place.unit * .53 + swing), size * .7 + 3, place.width - size * .7 - 3), Y(y + .5) + dy[direction] * (place.unit * (direction === UP ? .60 : .64) + swing));
    pen.rotate([-Math.PI / 2, 0, Math.PI / 2, Math.PI][direction]);
    pen.scale(part, part); pen.globalAlpha = part;
    pen.beginPath(); pen.moveTo(size * .62, 0); pen.lineTo(-size * .38, -size * .62); pen.quadraticCurveTo(-size * .12, 0, -size * .38, size * .62); pen.closePath();
    pen.lineJoin = "round"; pen.lineWidth = 5; pen.strokeStyle = GOLD_EDGE; pen.stroke(); pen.lineWidth = 1.5; pen.fillStyle = GOLD; pen.strokeStyle = GOLD; pen.fill(); pen.stroke();
    pen.restore();
  }
  function outlined(text, x, y, size, color, edge, alpha = 1, weight = 700) {
    pen.globalAlpha = alpha; pen.font = `${weight} ${size}px ${FONT}`; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.lineJoin = "round";
    const half = pen.measureText(text).width / 2 + 6;
    x = clamp(x, half + (size > 40 ? 18 : 0), place.width - half - (size > 40 ? 18 : 0));
    pen.lineWidth = size * .22; pen.strokeStyle = edge; pen.strokeText(text, x, y); pen.fillStyle = color; pen.fillText(text, x, y); pen.globalAlpha = 1;
  }
  function drawHand(now) {
    if (!hand) return;
    const { direction, from, to, start } = hand, cycle = ((now - start) % (hand.every ?? 2600)) / 1000;
    if (cycle < 0 || cycle > 1.7) return;
    const part = still ? .5 : smooth((cycle - .35) / .8), show = clamp(cycle / .25) * clamp((1.7 - cycle) / .3), press = clamp((cycle - .2) / .12) * clamp((1.35 - cycle) / .15);
    const [ax, ay] = middle(from), [bx, by] = middle(to), x = lerp(ax, bx, part), y = lerp(ay, by, part) + place.unit * .1, u = place.unit / 80;
    pen.save(); pen.globalAlpha = show * .35 * press; pen.strokeStyle = "#fff"; pen.lineWidth = 16 * u; pen.lineCap = "round"; pen.beginPath(); pen.moveTo(ax, ay + place.unit * .1); pen.lineTo(x, y); pen.stroke();
    pen.globalAlpha = show * press * .5; pen.fillStyle = "#fff"; pen.beginPath(); pen.arc(x, y, 22 * u, 0, 7); pen.fill();
    pen.globalAlpha = show * .96; pen.translate(x, y + (1 - press) * 6); pen.scale(u * 1.15, u * 1.15); pen.rotate(-.25);
    pen.fillStyle = "#fffaf0"; pen.strokeStyle = NAVY; pen.lineWidth = 3; pen.lineJoin = "round";
    pen.beginPath(); pen.moveTo(-7, 2); pen.quadraticCurveTo(-7, -7, 0, -7); pen.quadraticCurveTo(7, -7, 7, 2); pen.lineTo(7, 20); pen.quadraticCurveTo(18, 18, 26, 24); pen.quadraticCurveTo(31, 28, 29, 38); pen.quadraticCurveTo(27, 54, 14, 58); pen.lineTo(-6, 58); pen.quadraticCurveTo(-14, 52, -22, 38); pen.quadraticCurveTo(-24, 30, -17, 30); pen.quadraticCurveTo(-11, 32, -7, 38); pen.closePath(); pen.fill(); pen.stroke();
    pen.restore();
    if (wideKeys) {
      const kx = X(1.5), ky = Y(TALL) - place.unit * .55, s = place.unit * .42;
      pen.save(); pen.globalAlpha = show; pen.translate(kx, ky + press * 3);
      pen.fillStyle = "#c9b48a"; pen.beginPath(); pen.roundRect(-s / 2, -s / 2 + 5 - press * 3, s, s, s * .24); pen.fill();
      pen.fillStyle = CREAM; pen.strokeStyle = NAVY; pen.lineWidth = 2; pen.beginPath(); pen.roundRect(-s / 2, -s / 2, s, s, s * .24); pen.fill(); pen.stroke();
      pen.rotate([-Math.PI / 2, 0, Math.PI / 2, Math.PI][direction]); pen.lineWidth = s * .1; pen.lineCap = "round"; pen.lineJoin = "round"; pen.beginPath(); pen.moveTo(-s * .2, 0); pen.lineTo(s * .2, 0); pen.moveTo(s * .04, -s * .16); pen.lineTo(s * .2, 0); pen.lineTo(s * .04, s * .16); pen.stroke();
      pen.restore();
    }
  }

  // ——— One frame
  let live = [];
  const decor = [];
  function frame(now) {
    const passed = Math.min(100, Math.max(0, now - last || 16));
    if (last && now - last < 80) { slow = now - last > 24 ? slow + 1 : Math.max(0, slow - .5); if (slow > 45 && quality < 4) { quality++; slow = 0; } }
    last = now;
    seconds += passed / 1000 * (still ? .3 : 1);
    // What is due.
    while (true) {
      let next = -1;
      comes.forEach((each, index) => { if (each.time <= now && (next < 0 || each.time < comes[next].time)) next = index; });
      if (next < 0) break;
      const [{ act }] = comes.splice(next, 1);
      act(now, false);
    }
    if (dragShown?.back) { const part = (now - dragShown.back) / 120; dragged = dragShown.backFrom * (1 - out(part)); preview = Math.max(0, preview - passed / 100); if (part >= 1) { dragShown = null; dragged = 0; preview = 0; previewed = null; } }
    const ease = 1 - Math.exp(-passed / 330);
    for (const [name, kind] of [["swell", SWELL], ["ebb", EBB], ["lane", LANE]]) sky[name] += ((wanted & kind ? 1 : 0) - sky[name]) * ease;
    danger += (dangerWanted - danger) * (1 - Math.exp(-passed / 160));
    over += (overWanted - over) * (1 - Math.exp(-passed / 220));
    view = lerp(viewFrom, viewTo, smooth((now - viewAt) / 700));

    // The board shakes, and swells a little as the wake goes through it.
    shift[0] = shift[1] = 0; grown = 1;
    if (shake) { const t = now - shake.start; if (t > 260) shake = null; else { const fade = (1 - t / 260) ** 2; shift[1] = Math.cos(t / 21) * shake.power * fade; shift[0] = Math.sin(t / 27) * shake.power * .45 * fade; } }
    if (puff !== null && !still) { const t = (now - puff) / 420; if (t > 1) puff = null; else grown = 1 + Math.sin(t * Math.PI) * .02; }
    if (nudged) { const t = Math.max(0, now - nudged.start) / 230; if (t > 1) nudged = null; else { const by = Math.sin(t ** .6 * Math.PI) * unitOf(.13); shift[0] += dx[nudged.direction] * by; shift[1] += dy[nudged.direction] * by; } }

    for (const side of [0, 1]) { drift[side] += (driftTo[side] - drift[side]) * (1 - Math.exp(-passed / 120)); driftTo[side] *= Math.exp(-passed / 500); }
    rings = rings.filter((each) => now - each.start < each.lasts);
    live = rings.filter((each) => now >= each.start).map((each) => { const t = (now - each.start) / each.lasts; return [each.x, each.y, each.from + (each.reach - each.from) * (each.wave ? 1 - (1 - t) ** 2.6 : 1 - (1 - t) ** 1.6), each.strong * (1 - t) ** (each.wave ? .8 : 1.2) * (still ? .5 : 1)]; });

    const { unit } = place, swell_ = (now - bulged.start) / 300, bulge = swell_ > 0 && swell_ < 1 && !still ? [dx[bulged.way] * Math.sin(swell_ * Math.PI) * unit * .07, dy[bulged.way] * Math.sin(swell_ * Math.PI) * unit * .07] : [0, 0];
    if (view >= .995) drawing = false;
    seats.length = 0;
    const board = clamp((view - .30) / .45);
    if (board > 0) {
      for (const actor of crashing) seat(actor, now, ...whereabouts(actor, now));
      const sailing = !still && ghosts.some((each) => each.kind === "sail" && each.at);
      for (const [at, actor] of actors) {
        const [x, y] = whereabouts(actor, now), [ox, oy] = dragOffset(actor), extra = {};
        if (sailing) { const near = passing(x, y); if (near > 0) { extra.lean = near * .07; extra.low = -near * .05; extra.aside = near; } }
        if (previewed && preview > 0) { if (previewed.goes.has(at)) { extra.alpha = 1 - .5 * preview; extra.under = preview; } if (previewed.grows.has(at)) extra.halo = preview; }
        if (actor.bared) { const t = (now - actor.bared) / 760; if (t >= 1 || still) actor.bared = 0; else { extra.down = 1 - smooth(t); extra.there = smooth(t * 1.4 - .2); } }
        seat(actor, now, x + ox, y + oy, extra);
      }
      for (const each of ghosts) {
        if (now < each.start) { if (each.kind === "sink") seat(each.actor, now, each.x, each.y, { fading: true }); continue; }
        if (each.kind === "sink") {
          const t = (now - each.start) / (each.lasts ?? 180);
          if (t < 1) {
            // The wave reaches it: it is pushed off, leans over, and goes under.
            const [ox, oy] = each.from ? [each.x - each.from[0], each.y - each.from[1]] : [0, 0], away = Math.hypot(ox, oy) || 1, by = each.from ? out(t) * .14 : 0, side = ox < 0 ? -1 : 1;
            seat(each.actor, now, each.x + ox / away * by, each.y + oy / away * by, { down: smooth(clamp(t * 1.25 - .25)) * .95, fading: true, there: 1 - t, lean: each.from ? side * out(t) * .24 : 0 });
            if (!each.told && t > .3) { each.told = true; const [x, y] = [X(each.x), Y(each.y + .8)]; splash(x, y, 7, now, .8); ring(x, y, place.unit * .62, 620, .5, now); ring(x, y, place.unit * .50, 700, .4, now + 130); for (let index = 0; index < 5; index++) bit({ kind: "bubble", x: x + (Math.random() - .5) * place.unit * .42, y: y + (Math.random() - .3) * place.unit * .16, vx: 0, vy: -16 - Math.random() * 16, size: (2 + Math.random() * 2.5) * place.unit / 80, start: now + 120 + index * 90, lasts: 420 + Math.random() * 200, turn: 0 }); }
          }
        }
        if (each.kind === "sail") {
          const past = now - each.start, out_ = place.left > 200 ? 900 : 640, way = Math.max(5.6, (place.width - X(each.x)) / place.unit + 1.2), back = clamp(past / 210), t = clamp((past - 210) / out_), kind = boatKind(each.actor.room), end = night > .5 ? "-night" : "";
          // It draws back, sinks a little and leans, and then runs off with its bow up.
          const x = each.x - Math.sin(back * Math.PI / 2) * .13 * (1 - smooth(t * 3)) + t ** 2.1 * way, y = each.y + smooth(t * 2.6) * .5;
          each.at = [x, y];
          if (past < 210 + out_) seat(each.actor, now, x, y, { over: true, grow: 1 + .28 * smooth(t * 2.2), lean: -.10 * smooth(back) + (t > 0 ? .02 - .10 * smooth(t * 2.5) + .07 * smooth(t * 5) : 0), low: smooth(back) * .06 * (1 - smooth(t * 4)), name: past > 150 && hasPicture(`boat-${kind}-away${end}`) ? `boat-${kind}-away${end}` : undefined });
          if (t > 0 && t < 1) {
            const sy = Y(y + .70), u = place.unit;
            // What it leaves: two lines that part, and stirred water between them.
            if (hasPicture("wake")) { if (!each.trail) { each.trail = true; wakes.push({ ghost: each, start: now, y: sy }); } } else while ((each.left ?? 0) < x - each.x) { each.left = (each.left ?? 0) + .26; const at = X(each.x + each.left) - u * .30; for (const side of [-1, 1]) foam(at, sy + side * u * .05, u * .27, 1250, now, 1, side * u * .30, -u * .10); foam(at, sy, u * .36, 700, now, .7); }
            splash(X(x) + u * .36, sy, t < .3 ? 2 : 1, now, .9);        // and what its bow throws up
          }
          if (kind === 3 && past > (each.puffs ?? 0) * 130 && (each.puffs ?? 0) < 5) { each.puffs = (each.puffs ?? 0) + 1; bit({ kind: "smoke", x: X(x) - place.unit * .22, y: Y(y) + place.unit * .05, vx: -20, vy: -46, size: place.unit * .09, start: now, lasts: 700, turn: 0 }); }
        }
      }
      if (led) { if (view > .985) led = null; else for (const each of seats) if (each.actor === led) each.alpha = 0; }
      if (board < 1) for (const each of seats) { const there = smooth((board - .55) * 2.6 - each.y * .05); each.alpha *= there; each.scale *= .7 + .3 * there; }
    }
    ghosts = ghosts.filter((each) => now - each.start < (each.kind === "sky" ? 1800 : each.kind === "sail" ? 1100 : each.lasts ?? 180));
    seats.sort((a, b) => (a.over ? 1 : 0) - (b.over ? 1 : 0) || a.y - b.y || a.x - b.x);

    // The water, with everything that floats told to it.
    const floats = seats.filter((each) => !(star && actors.get(star.at) === each.actor && now < star.start + star.lasts * .97)).map((each) => {
      const one = sized(each.picture.name, each.picture.wide, unit), wide = (one ? one.w / place.ratio : each.picture.wide * unit) * each.scale * grown, [mid, half, deep] = baseOf(each.picture.name), light = night > .5 && each.actor.cell > 0 ? LIGHTS[each.actor.cell] : null;
      const boat = each.picture.boat, reach = wide * half * (boat ? .86 : 1), flat = boat ? -2.6 : half / deep;
      return { tall: one ? one.h / place.ratio / unit * .9 : .5, x: each.cx + (mid - .5) * wide - (boat ? wide * .02 : 0), y: each.base - wide * deep * (boat ? .92 : 1), reach, flat, there: clamp((each.there ?? 1) * (1 - (each.under ?? 0) * .4)) * (each.under ? 1 : each.alpha) * clamp(each.scale * 4 - 1), light: light && [...light.slice(0, 3), light[3] * (.85 + .15 * Math.sin(seconds * 3 + each.actor.phase)) * each.alpha] };
    });
    const heroes = view < 1 && hero ? hero.floats(now, seconds, view) : [];
    for (const each of decor) floats.push({ x: each.x, y: each.y - each.wide / 3 + each.wide * .02, reach: each.wide * each.base, there: board, flat: 2.2 });
    floats.push(...heroes);
    const homely = (1 - view) ** 1.6, near = place.height * place.near, flashed = clamp(1 - (now - flash) / 700) * clamp((now - flash) / 60);
    sea.draw({
      width: place.width, height: place.height, ratio: Math.min(1, place.ratio) * (quality > 0 ? .6 : 1), time: seconds, night,
      swell: sky.swell * view, ebb: sky.ebb * view, lane: sky.lane * view, danger: danger * (still ? .8 : .80 + .20 * Math.sin(now / 1200 * 6.283)) * board,
      gleam: Math.max(clamp((now - sunset) / 200) * clamp(1 - (now - sunset - 900) / 900) * .8, clamp((now - golden) / 120) * clamp(1 - (now - golden - 150) / 650) * .38, 0), glow: Math.max(flashed, 0) * (still ? .3 : .8),
      bend: homely < .002 ? 0 : homely / (near - place.height * place.horizon), near, unit, edge: smooth(board),
      board: [X(-.5) - unit * .04 + Math.min(0, bulge[0]), Y(0) - unit * .04 + Math.min(0, bulge[1]), unit * WIDE * grown + unit * .08 + Math.abs(bulge[0]), unit * TALL * grown + unit * .08 + Math.abs(bulge[1])], drawn: led || drawing ? smooth((view - .34) / .56) * 1.1 : 1.2, rings: live, floats, drift, drain: sky.ebb > .001 ? (wanted & EBB && !still ? through([[0, -.45], [520, .62], [900, .34], [1500, 1.0]], now - set) : 1.0 - (wanted & EBB ? 0 : (1 - sky.ebb) * 1.4)) : 1, opened: wanted & LANE && !still && now - set < 1500 ? clamp((now - set - 120) / 1250) * 1.25 - .12 : 1.2,
    });

    // Over the water.
    const { ratio } = place;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, place.width, place.height);
    if (over > .01) canvas.style.setProperty("--over", over.toFixed(3));
    below(now, board);
    // The board's places, as faint patches in the shallows.
    if (board > 0) {
      const one = shoalOf(Math.round(unit * .93 * ratio)), wide = unit * .93 * grown;
      pen.globalAlpha = board;
      for (let at = 0; at < PLACES; at++) pen.drawImage(one, X(at % WIDE) - wide / 2, Y(Math.floor(at / WIDE) + .035), wide, wide);
      pen.globalAlpha = 1;
    }
    if (view < 1 && hero) hero.draw(pen, now, seconds, view);
    for (const each of decor) { const one = sprite(each.name + (night > .5 ? "-night" : ""), each.wide * ratio); if (one) { pen.globalAlpha = board; const up = heightAt(each.x, each.y, seconds, unit, sky.swell, live); pen.drawImage(one.canvas, each.x - one.w / ratio / 2, each.y - one.h / ratio - up * (each.floats ? 3 : 0), one.w / ratio, one.h / ratio); pen.globalAlpha = 1; } }
    shadows = shadows.filter((each) => now < each.start + each.lasts);
    for (const each of shadows) if (now > each.start) {      // sails go by along the lane, far below the light
      const part = (now - each.start) / each.lasts, one = sprite("boat-2", unit * .9 * each.size * ratio); if (!one) continue;
      const w = one.w / ratio, h = one.h / ratio, x = lerp(-w, place.width + w, part), y = Y(2.5 + each.y) + Math.sin(part * 9) * 4;
      pen.globalAlpha = Math.sin(part * Math.PI) * .30; pen.drawImage(shadowOf(one), x - w / 2, y - h * .5, w, h);
    }
    pen.globalAlpha = 1;
    drawTrails(now); drawWakes(now); drawFoams(now);
    let opened = false;
    for (const each of seats) {
      if (each.over) continue;
      if (!opened && each.y > 2.5) { opened = true; drawOpener(now); }
      if (each.halo) { pen.globalCompositeOperation = "lighter"; pen.globalAlpha = each.halo * .9; const r = unit * .68; pen.drawImage(glow("255,200,61"), each.cx - r, each.base - unit * .4 - r, r * 2, r * 2); pen.globalCompositeOperation = "source-over"; pen.globalAlpha = 1; }
      drawIsle(each, now);
    }
    if (!opened) drawOpener(now);
    // The low sun warms what stands to the upper left, and the far corner lies in the cool.
    if (board > 0 && night <= .5) {
      const bx = X(-.5), by = Y(0), wide = unit * WIDE, tall = unit * TALL;
      pen.globalCompositeOperation = "source-atop"; pen.globalAlpha = board;
      const sun = pen.createLinearGradient(bx, by, bx + wide, by + tall); sun.addColorStop(0, "rgba(255,196,120,.20)"); sun.addColorStop(.45, "rgba(255,210,150,0)"); sun.addColorStop(.62, "rgba(10,70,120,0)"); sun.addColorStop(1, "rgba(10,70,120,.20)");
      pen.fillStyle = sun; pen.fillRect(bx - unit * .3, by - unit * .4, wide + unit * .6, tall + unit * .6); pen.globalCompositeOperation = "source-over"; pen.globalAlpha = 1;
    }
    // The weather's light lies on all that floats.
    if (sky.swell > .02 || sky.ebb > .02 || over > .02 || now - sunset < 1800) {
      pen.globalCompositeOperation = "source-atop";
      const lay = (color, alpha) => { if (alpha > .003) { pen.globalAlpha = alpha; pen.fillStyle = color; pen.fillRect(0, 0, place.width, place.height); } };
      lay("#1d3c66", sky.swell * .17 * view); lay("#ffb45c", sky.ebb * .10 * view); lay(night > .5 ? "#10284a" : "#5a3a6a", over * .26); lay("#ff9a3c", clamp(1 - (now - sunset) / 1800) * clamp((now - sunset) / 200) * .22);
      pen.globalCompositeOperation = "source-over"; pen.globalAlpha = 1;
    }
    if (!still && quality < 2 && now > nextSweep) {       // now and then the light runs over one of them
      nextSweep = now + 2600 + Math.random() * 1800;
      const list = [...actors.values()].filter((each) => each.cell > 0 && !each.shine); if (list.length) list[Math.floor(Math.random() * list.length)].shine = now;
    }
    for (const each of seats) if (!each.fading) life(each, now);

    if (view > .02 && view < .98 && !still) {       // a breath of mist as the eye goes down to the sea
      pen.globalAlpha = Math.sin(clamp((view - .2) / .6) * Math.PI) * (night > .5 ? .5 : .6); const wide = place.width * 2.2; for (const [u, v] of [[.2, .35], [.8, .55]]) pen.drawImage(glow(night > .5 ? "60,90,170" : "225,250,250"), place.width * u - wide / 2, place.height * v - wide * .3, wide, wide * .6); pen.globalAlpha = 1;
    }
    if (view > .12 && view < .95 && !still) {      // the lighthouse's last sweep goes over the sea, and the board lights up behind it
      const part = clamp((view - .12) / .83), long = place.height * 1.25; pen.save(); pen.globalCompositeOperation = "lighter"; pen.translate(place.width * .5, place.height * (.62 + part * .8)); pen.rotate(lerp(-2.75, -.35, smooth(part))); pen.globalAlpha = Math.sin(part * Math.PI) * (night > .5 ? .9 : .55); pen.drawImage(beam(), 0, -long / 2, long, long); pen.restore();
    }
    // The top layer: marks, numbers, crates.
    if (board > .5) {
      for (const each of marks) if (now > each.from && !actors.has(each.at)) mark(each, now);
      if (links) drawLinks(now);
      if (pair) for (const at of pair) { const [x, y] = middle(at), r = unit * .62; pen.globalCompositeOperation = "lighter"; pen.globalAlpha = .35 + .3 * Math.sin(seconds * 4.5); pen.drawImage(glow("255,255,235"), x - r, y - r, r * 2, r * 2); pen.globalCompositeOperation = "source-over"; pen.globalAlpha = 1; }
      const lowered = new Set(arrows.filter((each) => each.direction === DOWN).map((each) => each.at));
      for (const each of seats) {
        const { actor } = each;
        if (each.fading || each.over || crashing.includes(actor) || (star && actors.get(star.at) === actor)) continue;
        if (short.has(actor.id)) { pen.globalCompositeOperation = "lighter"; const r = unit * .7; pen.globalAlpha = .5 + .3 * Math.sin(seconds * 4); pen.drawImage(glow("255,200,61"), each.cx - r, each.base - unit * .3 - r, r * 2, r * 2); pen.globalCompositeOperation = "source-over"; }
        if (led && actor === led) continue;
        const seen_ = 1 - clamp((each.aside ?? 0) * 2.2);
        if (isBoat(actor.cell)) plaque(actor, each.x, each.y, now, clamp(each.alpha * 2 - 1) * seen_ * (star ? .35 : 1), 0);
        else if (actor.cell > 0) drawTag(actor.cell, each.x, each.y, actor.pop ? clamp(each.scale, .6, 1.3) : 1, clamp(each.alpha) * seen_ * (star ? .25 : 1));
      }
      const moving = now < slideEnd || dragged > .02;
      if (!moving) for (const { at, direction } of arrows) { const actor = actors.get(at); if (actor && !(actor.glide)) chevron(actor.x, actor.y, direction, now); }
      if (previewed && preview > 0 && dragged > .02) for (const at of previewed.goes) { const actor = actors.get(at); if (actor) bubbles(...middle(at), preview); }
    }
    for (const each of seats) if (each.over) {
      pen.globalAlpha = .26; pen.fillStyle = night > .5 ? "#020a26" : "#04485a"; pen.beginPath(); pen.ellipse(each.cx + unit * .14, each.base + unit * .02, unit * .42 * each.scale, unit * .16 * each.scale, .12, 0, 7); pen.fill(); pen.globalAlpha = 1;
      drawIsle(each, now);
    }
    flyers = flyers.filter((each) => now < each.start + each.lasts);
    for (const each of flyers) {
      if (now < each.start) continue;
      const part = (now - each.start) / each.lasts, [x, y] = flying(middle(each.from), middle(each.to), unit * each.lift, part), one = sprite(each.picture, unit * each.size * ratio);
      if (!one) continue;
      const grow_ = 1 + Math.sin(part * Math.PI) * .35, w = one.w / ratio * grow_, h = one.h / ratio * grow_;
      pen.save(); pen.translate(x, y); pen.rotate(Math.sin(part * Math.PI * 2) * .25); pen.drawImage(one.canvas, -w / 2, -h / 2, w, h); pen.restore();
      if (each.picture === "gift" && Math.random() < .6) bit({ kind: "gold", x, y, vx: 0, vy: 0, size: 2.5, start: now, lasts: 300, turn: 0 });
    }
    drawBits(now, passed / 1000);
    for (const each of ghosts) if (each.kind === "sky") rising(each, now);
    words = words.filter((each) => now - each.start < each.lasts);
    for (const each of words) { if (now < each.start) continue; const t = (now - each.start) / each.lasts; outlined(each.text, each.x, each.y - out(t) * unit * each.rise, each.size * through([[0, .4], [.14, 1.2], [.30, 1]], t), each.color, each.edge, clamp((1 - t) * 3)); }
    drawComets(now);
    drawStar(now);
    above(now, board);
    drawHand(now);
  }

  // What a boat earned goes up to the score, drop by drop.
  function drawComets(now) {
    comets = comets.filter((each) => now < each.start + each.lasts);
    if (!place.score) return;
    for (const each of comets) {
      const part = (now - each.start) / each.lasts;
      if (part < 0) continue;
      const at = (value) => { const eased = clamp(value) ** 1.7, [tx, ty] = place.score; return [lerp(each.x, tx, eased) + Math.sin(clamp(value) * Math.PI) * each.bend, lerp(each.y, ty, eased)]; };
      pen.globalCompositeOperation = "lighter";
      for (let index = 0; index < 5; index++) { const [x, y] = at(part - index * .045), r = place.unit * (.17 - index * .024); pen.globalAlpha = (1 - index * .18) * clamp(part * 8); pen.drawImage(glow("255,205,90"), x - r, y - r, r * 2, r * 2); }
      pen.globalCompositeOperation = "source-over"; const [x, y] = at(part); pen.globalAlpha = 1; pen.fillStyle = "#fff3c4"; pen.beginPath(); pen.arc(x, y, place.unit * .032, 0, 7); pen.fill();
    }
    pen.globalAlpha = 1;
  }
  // An island larger than any before: the rest steps back, it rises out of the water before rays of light, says its name, and takes its place.
  const rays_ = new Map();
  function ray(color) {
    if (rays_.has(color)) return rays_.get(color);
    const each = Object.assign(document.createElement("canvas"), { width: 160, height: 48 }), p = each.getContext("2d"), data = p.createImageData(160, 48), [red, green, blue] = color.split(",").map(Number);
    for (let y = 0; y < 48; y++) for (let x = 0; x < 160; x++) { const u = x / 160, wide = .12 + u * .8, v = Math.abs((y - 23.5) / 24) / wide, at = (y * 160 + x) * 4; data.data[at] = red; data.data[at + 1] = green; data.data[at + 2] = blue; data.data[at + 3] = 255 * clamp(1 - v) ** 1.4 * (1 - u) ** 1.5; }
    p.putImageData(data, 0, 0); rays_.set(color, each);
    return each;
  }
  function drawStar(now) {
    if (!star) return;
    const { at, level, lasts } = star, past = now - star.start, t = past / lasts;
    if (t >= 1) { const [x, y] = middle(at), actor = actors.get(at); star = null; ring(x, y + place.unit * .15, place.unit * 3.2, 700, 1, now); ring(x, y + place.unit * .15, place.unit * 2.4, 760, .7, now + 120); for (const each of actors.values()) if (each !== actors.get(at) && Math.hypot(each.x - at % WIDE, each.y - Math.floor(at / WIDE)) < 1.6) each.halted = { sx: Math.sign(each.x - at % WIDE), sy: Math.sign(each.y - Math.floor(at / WIDE)), start: now }; splash(x, y + place.unit * .3, 12, now, 1.1); if (actor) { actor.pop = { keys: [[0, 1.12], [120, .95], [240, 1]], start: now }; actor.shine = now; } return; }
    const picture = `isle-${level}${night > .5 ? "-night" : ""}`, [hx, hy] = [X(at % WIDE), Y(Math.floor(at / WIDE) + .88)], unit = place.unit, big = Math.min(1.95, (place.width - 40) / unit / 1.3), leave = smooth((t - .78) / .22), show = smooth(t / .10) * (1 - leave);
    const size = through([[0, .7], [.22, big * 1.12], [.32, big * .97], [.42, big], [.78, big], [1, 1]], t), one = sprite(picture, WIDTHS[level] * big * unit * place.ratio);
    if (!one) return;
    const w = one.w / place.ratio * size / big, h = one.h / place.ratio * size / big, sx = clamp(lerp(hx, place.left + unit * WIDE / 2, .30), w / 2 + 18, place.width - w / 2 - 18), arc = Math.sin(leave * Math.PI) * unit * .35, x = lerp(sx, hx, leave), rise = clamp(t / .22), y = lerp(clamp(hy + h * .16, place.top + h + unit * .2, place.top + unit * TALL - unit * .5), hy, leave) - arc;
    // It grows dark towards the corners alone; round it the sea takes its color.
    const tint = { 8: "255,190,90", 9: "255,196,150", 10: "190,130,255", 11: "255,90,40", 12: "110,205,255", 13: "255,90,70", 14: "255,214,110" }[level] ?? "255,214,120", far_ = Math.hypot(place.width, place.height) * .62;
    const dusk = pen.createRadialGradient(x, y - h * .4, h * .55, x, y - h * .4, far_), deep_ = night > .5 ? "2,8,36" : "6,30,84"; dusk.addColorStop(0, `rgba(${deep_},0)`); dusk.addColorStop(.32, `rgba(${deep_},.54)`); dusk.addColorStop(1, `rgba(${deep_},.80)`);
    pen.globalAlpha = show; pen.fillStyle = dusk; pen.fillRect(0, 0, place.width, place.height);
    pen.globalCompositeOperation = "lighter"; pen.globalAlpha = show * .55; pen.drawImage(glow(tint), x - w * 1.25, y - w * .55, w * 2.5, w * 1.1); pen.globalCompositeOperation = "source-over";
    for (let index = 0; index < 12 && t < .16; index++) { const u = clamp(t / .15 - (index % 3) * .12), way = index / 12 * 6.283 + index, away = unit * 1.9 * (1 - u * u), r = unit * .10; pen.globalAlpha = clamp(u * 5) * (1 - u * .4); pen.globalCompositeOperation = "lighter"; pen.drawImage(glow("255,205,90"), x + Math.cos(way) * away - r, y - h * .4 + Math.sin(way) * away * .7 - r, r * 2, r * 2); pen.globalCompositeOperation = "source-over"; }
    pen.save(); pen.translate(x, y - h * .48); pen.globalCompositeOperation = "lighter";
    const color = level === 12 ? "150,220,255" : level === 11 ? "255,150,80" : "255,214,120", reach = Math.max(w, h) * 1.15 * smooth(clamp((t - .06) / .2));
    if (reach > 1) {
      pen.globalAlpha = show * .42; pen.drawImage(glow(color), -reach, -reach, reach * 2, reach * 2);
      // Two rounds of rays, long and short, broad and thin, that turn against each other.
      for (const [many, turn, far, seed] of [[9, .22, 1.5, 1.7], [13, -.15, 1.05, 4.1]]) {
        pen.save(); pen.rotate(seconds * turn);
        for (let index = 0; index < many; index++) {
          const way = index / many * 6.283 + Math.sin(index * seed) * .16, long = reach * far * (.72 + .28 * Math.sin(index * seed * 3)), thick = long * (.16 + .08 * Math.sin(index * seed * 5));
          pen.save(); pen.rotate(way); pen.globalAlpha = show * (.42 + .22 * Math.sin(index * 2.7 + seconds * 3)); pen.drawImage(ray(color), 0, -thick / 2, long, thick); pen.restore();
        }
        pen.restore();
      }
    }
    pen.restore();
    // A crown of water goes up behind and before it, and falls.
    const up_ = clamp((t - .05) / .13) * (1 - smooth((t - .24) / .22)), crowns = hasPicture("crown-back"), end_ = night > .5 ? "-night" : "", wide_ = w * (1.30 + .34 * smooth((t - .05) / .4));
    const crown_ = (which) => { const water_ = crowns && up_ > .01 && sprite(`crown-${which}${end_}`, unit * big * 1.5 * place.ratio); if (!water_) return; const ch = wide_ * water_.h / water_.w, foot = y + w * .06, lift_ = (1 - out(up_)) * ch; pen.save(); pen.beginPath(); pen.rect(0, 0, place.width, foot); pen.clip(); pen.globalAlpha = clamp(up_ * 3); pen.drawImage(water_.canvas, x - wide_ / 2, foot - ch + lift_, wide_, ch); pen.restore(); };
    if (t < .10) { const under = clamp(t / .08); pen.globalAlpha = .5 * under; pen.drawImage(inked(one, night > .5 ? "#0a1c4c" : "#0a5668"), x - w * .4, y - h * .55, w * .8, h * .8); }      // first a shape under the water
    crown_("back");
    // Foam at its foot as it rises.
    pen.save(); if (rise < 1) { pen.beginPath(); pen.rect(0, 0, place.width, y + h * .02); pen.clip(); }
    pen.globalAlpha = 1; pen.drawImage(one.canvas, x - w / 2, y - h + (1 - out(rise)) * h * .9, w, h);
    pen.globalCompositeOperation = "lighter"; pen.globalAlpha = show * .22; pen.drawImage(rimOf(one, "rgb(255,225,150)"), x - w / 2, y - h + (1 - out(rise)) * h * .9, w, h);
    // Each has a gesture of its own: windows that light up from the ground, a beam round the whole sea, fire on the water, colors that wander.
    const doing = clamp((t - .30) / .40), px = (u) => x + (u - .5) * w, py = (v) => y - h + v * h;
    pen.globalCompositeOperation = "lighter";
    if ((level === 9 || level === 10) && doing > 0) for (const [u, v, size_, color_] of [...NIGHT_LIGHTS[level]].sort((a, b) => b[1] - a[1])) { const on = clamp(doing * 3 - (1 - v) * 2); const rr = size_ * w * .55; pen.globalAlpha = on * .85 * (1 - leave); pen.drawImage(glow(color_), px(u) - rr, py(v) - rr, rr * 2, rr * 2); }
    if (level === 8 && doing > 0) for (const side of [0, Math.PI]) { const long = place.width * 1.5; pen.save(); pen.translate(px(.5), py(.13)); pen.scale(1, .5); pen.rotate(doing * 6.283 + side); pen.globalAlpha = Math.sin(doing * Math.PI) * .95; pen.drawImage(beam(), 0, -long / 2, long, long); pen.restore(); }
    if (level === 11 && doing > 0) { const rr = w * (.9 + .1 * Math.sin(seconds * 9)); pen.globalAlpha = .6 * (1 - leave); pen.drawImage(glow("255,80,20"), x - rr, y - rr * .35, rr * 2, rr * .8); if (Math.random() < .7) bit({ kind: "ember", x: px(.4 + Math.random() * .2), y: py(.08), vx: (Math.random() - .5) * 160, vy: -200 - Math.random() * 160, size: 3 + Math.random() * 3, start: now, lasts: 900, turn: 0 }); }
    if (level >= 12 && doing > 0) for (let index = 0; index < 9; index++) { const way = index / 9 * 6.283 + seconds * .9, rr = w * .16; pen.globalAlpha = .55 * (1 - leave) * Math.sin(doing * Math.PI); pen.drawImage(glow(["120,220,255", "190,150,255", "255,170,220", "160,255,220"][index % 4]), x + Math.cos(way) * w * .72 - rr, y - h * .3 + Math.sin(way) * h * .42 - rr, rr * 2, rr * 2); }
    pen.globalCompositeOperation = "source-over";
    if (t > .30 && t < .62) shineOn(one, (t - .30) / .32, x - w / 2, y - h, w, h, .8);
    pen.restore();
    crown_("front");
    // Then foam lies round its foot, before it, and slowly parts.
    if (t > .16 && t < .82 && hasPicture("foam-1")) for (let index = 0; index < 7; index++) {
      const way = .35 + index / 6 * 2.44, age = clamp((t - .16) / .5), one_ = sprite(`foam-${1 + Math.min(2, Math.floor(age * 2 + (index % 3) * .4))}`, unit * .7 * place.ratio), fw = w * (.30 + .06 * Math.sin(index * 5)), away = 1 + age * .16;
      if (one_) { pen.globalAlpha = clamp((.62 - t) * 5) * clamp((t - .16) * 12) * .7; pen.drawImage(night > .5 ? inked(one_, "#bcd6ff") : one_.canvas, x + Math.cos(way) * w * .50 * away - fw / 2, y - w * .12 + Math.sin(way) * w * .17 * away - fw * .3, fw, fw * one_.h / one_.w); }
    }
    if (!star.told && t > .16) {
      star.told = true; const foot = y - h * .1;
      for (let index = 0; index < 16; index++) splash(x + (index / 15 - .5) * w, foot, 1, now, 1.9);
      burst(x, foot - h * .4, level, 34, 2.1, now); gold(x, foot - h * .3, 12, now, 2);
      for (let index = 0; index < 16; index++) bit({ kind: "paper", x: x + (Math.random() - .5) * w * .6, y: foot - h * .5, vx: (Math.random() - .5) * 420, vy: -260 - Math.random() * 260, size: 8 + Math.random() * 8, color: [CHIPS[level], "#fff3dc", GOLD, CHIPS[level]][index % 4], start: now, lasts: 1300 + Math.random() * 500, turn: Math.random() * 6, spin: 3 + Math.random() * 6 });
    }
    const name = called[level - 1], write = smooth((t - .26) / .10) * (1 - smooth((t - .72) / .12));
    if (name && write > 0) { const wide__ = unit * 1.9; pen.globalAlpha = write * .75; const shade_ = pen.createRadialGradient(0, 0, 0, 0, 0, 1); shade_.addColorStop(0, "rgba(4,24,70,.8)"); shade_.addColorStop(1, "rgba(4,24,70,0)"); pen.save(); pen.translate(x, y + unit * .44); pen.scale(wide__, unit * .42); pen.fillStyle = shade_; pen.fillRect(-1, -1, 2, 2); pen.restore(); }
    if (name && write > 0) outlined(name, x, y + unit * .44, Math.round(clamp(unit * .46, 30, 48) * (.8 + .2 * out((t - .26) / .16))), "#fff6dc", "#6b4200", write);
  }
  // The sail that opens a lane goes between two rows: before the one behind it, behind the one before it.
  function drawOpener(now) {
    const { unit } = place;
    if (wanted & LANE && !still && now - set < 1500) {
      const part = clamp((now - set - 120) / 1250), end = night > .5 ? "-night" : "", one = sprite(`${hasPicture("boat-2-away") ? "boat-2-away" : "boat-2"}${end}`, unit * 1.05 * place.ratio), x = place.width * (part * 1.25 - .06);
      if (one && part > 0 && part < 1) { const w = one.w / place.ratio, h = one.h / place.ratio, y = Y(2.86); pen.save(); pen.translate(x, y + unit * .28 + Math.sin(part * 16) * 3); pen.rotate(-.05 + Math.sin(part * 16 + 1) * .04); pen.drawImage(one.canvas, -w * .5, -h, w, h); pen.restore(); splash(x + w * .3, y + unit * .2, 1, now, .8); }
    }
  }
  // What an isle leaves as it is pushed along: water heaped before it, and two arms that open behind.
  function drawTrails(now) {
    trails = trails.filter((each) => now - each.start < 400);
    pen.lineCap = "round"; pen.lineJoin = "round";
    const white = night > .5 ? "190,215,255" : "255,253,242", unit = place.unit;
    for (const each of trails) {
      const [x, y] = each.actor.glide ? whereabouts(each.actor, now) : [each.tx, each.ty], t = (now - each.start) / 400, fade = 1 - t, bx = X(x), by = Y(y + .72), gone = Math.hypot(bx - X(each.x), by - Y(each.y + .72));
      if (gone < 6) continue;
      const ux = (bx - X(each.x)) / gone, uy = (by - Y(each.y + .72)) / gone, long = Math.min(gone, unit * 1.5), wide = unit * (.34 + .26 * t), flat = .62;
      for (const side of [-1, 1]) {
        const nx = -uy * side * wide, ny = ux * side * wide * flat, sx = bx + nx * .82, sy = by + ny * .82, ex = bx - ux * long + nx * 1.7, ey = by - uy * long + ny * 1.7, fall = pen.createLinearGradient(sx, sy, ex, ey);
        fall.addColorStop(0, `rgba(${white},${(night > .5 ? .5 : .85) * fade})`); fall.addColorStop(1, `rgba(${white},0)`);
        pen.fillStyle = fall; pen.beginPath(); pen.moveTo(sx, sy); pen.quadraticCurveTo(bx - ux * long * .45 + nx * 1.02, by - uy * long * .45 + ny * 1.02, ex, ey); pen.quadraticCurveTo(bx - ux * long * .35 + nx * .72, by - uy * long * .35 + ny * .72, sx - nx * .16, sy - ny * .16); pen.closePath(); pen.fill();
      }
      if (each.actor.glide) { pen.strokeStyle = `rgba(${white},${night > .5 ? .35 : .55})`; pen.lineWidth = unit * .035; pen.beginPath(); const way = Math.atan2(uy, ux); pen.ellipse(bx, by, unit * .47, unit * .31, 0, way - .85, way + .85); pen.stroke(); }
    }
  }
  // Foam on the water: soft heaps that widen, with holes that grow in them, over water that is still stirred.
  function drawWakes(now) {
    wakes = wakes.filter((each) => now - each.start < 1500);
    for (const each of wakes) {
      const t = (now - each.start) / 1500, one = sprite(`wake${night > .5 ? "-night" : ""}`, place.unit * 3 * place.ratio), from = X(each.ghost.x), to = Math.min(place.width + place.unit, X((each.ghost.at ?? [each.ghost.x])[0])) - place.unit * .1;
      if (!one || to - from < place.unit * .2) continue;
      // Its head goes with the boat; its arms open, and fade from where it began.
      const w = Math.min(place.unit * 3.4, to - from + place.unit * .45), h = w * one.h / one.w * (.8 + .5 * out(t * 1.3));
      pen.globalAlpha = clamp((1 - t) * 1.7) * (night > .5 ? .8 : 1);
      pen.drawImage(one.canvas, to - w, each.y - h / 2, w, h);
    }
    pen.globalAlpha = 1;
  }
  function drawFoams(now) {
    foams = foams.filter((each) => now - each.start < each.lasts);
    const white = night > .5 ? "190,215,255" : "255,255,255", green = night > .5 ? "70,130,170" : "150,240,222";
    for (const each of foams) {
      const t = (now - each.start) / each.lasts;
      if (t < 0) continue;
      const size = each.size * (.55 + out(t) * 1.15), fade = clamp((1 - t) * 1.6) * clamp(t * 12) * each.strong, x = each.x + each.along * out(t), y = each.y + each.aside * out(t);
      pen.globalAlpha = fade * .42; pen.drawImage(glow(green), x - size * .8, y - size * .42, size * 1.6, size * .84);
      // It is whole at first, then torn, and at last a few threads.
      const at = Math.min(3, 1 + Math.floor(t * 2 + (each.which - 1) * .5)), one = hasPicture("foam-1") && sprite(`foam-${at}`, place.unit * .7 * place.ratio);
      if (one) { const w = size * 1.35, h = w * one.h / one.w; pen.globalAlpha = fade * (night > .5 ? .42 : .80); pen.save(); pen.translate(x, y); pen.scale(each.turn, 1); pen.drawImage(night > .5 ? inked(one, "#9cc4ff") : one.canvas, -w / 2, -h / 2, w, h); pen.restore(); continue; }
      pen.fillStyle = `rgb(${white})`;
      for (let index = 0; index < 7; index++) {      // the bubbles it is made of go apart, one after another
        const way = index * 2.4 + each.seed, away = size * (.12 + (index % 3) * .15) * (.7 + t), r = size * (.15 - (index % 4) * .022) * clamp(1.25 - t * (1 + (index % 3) * .35));
        if (r < .4) continue;
        pen.globalAlpha = fade * .8; pen.beginPath(); pen.ellipse(x + Math.cos(way) * away, y + Math.sin(way) * away * .5, r, r * .62, 0, 0, 7); pen.fill();
      }
    }
    pen.globalAlpha = 1;
  }
  const bubbles = (x, y, strong) => { for (let index = 0; index < 5; index++) { const age = (seconds * .9 + index * .21) % 1; pen.globalAlpha = Math.sin(age * Math.PI) * .7 * strong; pen.strokeStyle = "#fff"; pen.lineWidth = 1.5; pen.beginPath(); pen.arc(x + Math.sin(index * 2.4) * place.unit * .24, y + place.unit * .2 - age * place.unit * .35, place.unit * (.025 + .02 * (index % 3)), 0, 7); pen.stroke(); } pen.globalAlpha = 1; };
  // Something is on its way up: its own shape under the water, nearer and clearer till it breaks the surface.
  function mark({ at, cell, from }, now) {
    const part = clamp((now - from) / 260), end = night > .5 ? "-night" : "", boat = isBoat(cell), kind = boat ? boatKind(roomOf(cell)) : 0, [x, y] = middle(at);
    const one = sized(boat ? `boat-${kind}${end}` : `isle-${cell}${end}`, boat ? BOAT_WIDTHS[kind] : WIDTHS[cell], place.unit);
    bubbles(x, y, part);
    if (!one || boat) return;       // a boat comes in from the side
    const scale = .5 + .34 * smooth(part), w = one.w / place.ratio * scale, h = one.h / place.ratio * scale;
    pen.globalAlpha = .62 * smooth(part); pen.drawImage(one.canvas, x - w / 2, Y(Math.floor(at / WIDE) + .88) - h, w, h); pen.globalAlpha = 1;
  }
  function drawLinks() {
    const lit = new Set(), r = place.unit * .6;
    cells.forEach((cell, at) => { if (cell > 0) for (const to of neighbours(at)) if (to > at && cells[to] === cell) lit.add(at).add(to); });
    pen.globalCompositeOperation = "lighter"; pen.globalAlpha = still ? .4 : .34 + .2 * Math.sin(seconds * 4);
    for (const at of lit) { const [x, y] = middle(at); pen.drawImage(glow("255,250,215"), x - r, y - r, r * 2, r * 2); }
    pen.globalCompositeOperation = "source-over"; pen.globalAlpha = 1;
  }
  function drawBits(now, passed) {
    bits = bits.filter((each) => now - each.start < each.lasts);
    for (const each of bits) {
      const t = (now - each.start) / each.lasts;
      if (t < 0) continue;
      each.x += each.vx * passed; each.y += each.vy * passed;
      const { kind, size: s } = each;
      each.vy += (kind === "bubble" ? 0 : kind === "smoke" ? -10 : kind === "gold" ? 120 : kind === "paper" ? (each.vy > 170 ? 0 : 420) : kind === "ember" ? 160 : kind === "petal" || kind === "leaf" ? 300 : 520) * passed;
      if (kind === "paper" || kind === "petal") each.vx *= 1 - 1.4 * passed;
      pen.globalAlpha = clamp((1 - t) * 2.2);
      if (kind === "drop") {       // longer the faster it goes, white above and sea-green below
        const long = clamp(Math.hypot(each.vx, each.vy) / 150, 1, 2.3);
        pen.save(); pen.translate(each.x, each.y); pen.rotate(Math.atan2(each.vy, each.vx) - Math.PI / 2);
        pen.fillStyle = night > .5 ? "#3f7fae" : "#38a9b4"; pen.beginPath(); pen.ellipse(0, 0, s * .95, s * long, 0, 0, 7); pen.fill();
        pen.fillStyle = night > .5 ? "#cfe4ff" : "#ffffff"; pen.beginPath(); pen.ellipse(-s * .12, -s * .15, s * .62, s * long * .72, 0, 0, 7); pen.fill(); pen.restore();
      } else if (kind === "gold" || kind === "ember") {
        pen.globalCompositeOperation = "lighter"; const r = s * (2.2 + Math.sin(t * 20 + each.turn) * .8); pen.drawImage(glow(kind === "ember" ? "255,130,50" : "255,205,90"), each.x - r, each.y - r, r * 2, r * 2); pen.globalCompositeOperation = "source-over";
        pen.fillStyle = kind === "ember" ? "#ffd9a0" : "#fff3c4"; pen.beginPath(); pen.arc(each.x, each.y, s * .34, 0, 7); pen.fill();
      } else if (kind === "bubble") { pen.strokeStyle = night > .5 ? "#bcd8ff" : "#ffffff"; pen.lineWidth = 1.3; pen.beginPath(); pen.arc(each.x, each.y, s * (1 + t * .5), 0, 7); pen.stroke(); }
      else if (kind === "smoke") { const r = s * (2 + t * 3.4); pen.globalAlpha = (1 - t) * .8; pen.drawImage(glow(night > .5 ? "159,176,204" : "255,255,255"), each.x - r, each.y - r, r * 2, r * 2); }
      else {
        const turn = each.turn + (each.spin ?? 0) * t * (kind === "paper" ? 3 : 1);
        pen.save(); pen.translate(each.x + (kind === "paper" ? Math.sin(turn) * 8 : 0), each.y); pen.rotate(turn); if (kind === "paper" || kind === "petal") pen.scale(1, .35 + .65 * Math.abs(Math.cos(turn * 1.3))); pen.fillStyle = each.color; pen.beginPath();
        if (kind === "sand") pen.arc(0, 0, s * .42, 0, 7);
        else if (kind === "blade" || kind === "straw") pen.ellipse(0, 0, s * .22, s * 1.15, 0, 0, 7);
        else if (kind === "petal") pen.ellipse(0, 0, s * .8, s * .55, 0, 0, 7);
        else if (kind === "leaf") { pen.moveTo(0, -s * 1.3); pen.quadraticCurveTo(s * .8, 0, 0, s * 1.3); pen.quadraticCurveTo(-s * .8, 0, 0, -s * 1.3); }
        else if (kind === "shard") { pen.moveTo(0, -s * 1.2); pen.lineTo(s * .5, 0); pen.lineTo(0, s * 1.2); pen.lineTo(-s * .5, 0); }
        else pen.roundRect(-s / 2, -s / 2, s, s * (kind === "paper" ? .6 : 1), s * .3);
        pen.closePath(); pen.fill(); pen.restore();
      }
    }
    pen.globalAlpha = 1;
  }
  // Two palaces become one light and go up to the sky.
  function rising({ x, y, start }, now) {
    const t = (now - start) / 1800, up = y - (t * t) * (y + place.unit * 2), one = sprite(`isle-14${night > .5 ? "-night" : ""}`, place.unit * .8 * place.ratio), r = place.unit * (1 + Math.sin(t * 3) * 1.2);
    if (one) for (const side of [0, Math.PI]) { const a = t * 11 + side, w = one.w / place.ratio * (1 - t * .6), away = place.unit * .5 * (1 - t); pen.globalAlpha = clamp(1.4 - t * 1.6); pen.drawImage(one.canvas, x + Math.cos(a) * away - w / 2, up + Math.sin(a) * away * .5 - w * .5, w, w * one.h / one.w); }
    pen.globalCompositeOperation = "lighter"; pen.globalAlpha = clamp((1 - t) * 3); pen.drawImage(glow("255,215,110"), x - r, up - r, r * 2, r * 2);
    const fall = pen.createLinearGradient(0, up, 0, y); fall.addColorStop(0, "rgba(255,220,120,.6)"); fall.addColorStop(1, "rgba(255,220,120,0)"); pen.fillStyle = fall; pen.fillRect(x - place.unit * .18, up, place.unit * .36, y - up);
    pen.globalCompositeOperation = "source-over"; pen.globalAlpha = 1;
    if (Math.random() < .8) gold(x, up, 2, now, .8);
  }

  // ——— What passes by
  function below(now, board) {
    if (still || quality > 1) return;
    if (now > nextFish) { nextFish = now + 15000 + Math.random() * 15000; const right = Math.random() < .5; fish = { start: now, right, y: place.height * (view < .5 ? .7 : .2 + Math.random() * .65), lean: (Math.random() - .5) * .4, many: 7 + Math.floor(Math.random() * 6) }; }
    if (!fish) return;
    const t = (now - fish.start) / 9000;
    if (t > 1) { fish = null; return; }
    pen.fillStyle = night > .5 ? "#050c2c" : "#053f4d"; pen.globalAlpha = .26;
    const side = fish.right ? 1 : -1, x0 = fish.right ? -90 + t * (place.width + 260) : place.width + 90 - t * (place.width + 260);
    for (let index = 0; index < fish.many; index++) {
      const back = (index % 4) * 21 + (index * 7) % 11, off = ((index * 37) % 60) - 30, fx = x0 - side * back, fy = fish.y + off + fish.lean * (x0 - place.width / 2) + Math.sin(seconds * 1.7 + index) * 4, wag = Math.sin(seconds * 13 + index * 2) * .35;
      pen.save(); pen.translate(fx, fy); pen.rotate(Math.atan(fish.lean) * 1); pen.scale(side, 1); pen.beginPath(); pen.ellipse(0, 0, 8, 3.1, 0, 0, 7); pen.moveTo(-6, 0); pen.lineTo(-13, -4 + wag * 6); pen.lineTo(-13, 4 + wag * 6); pen.closePath(); pen.fill(); pen.restore();
    }
    pen.globalAlpha = 1;
  }
  function above(now, board) {
    if (still || quality > 1) return;
    if (view > .5 && place.top < 150) { gull = null; nextGull = Math.max(nextGull, now + 1500); }
    if (now > nextGull) { nextGull = now + 20000 + Math.random() * 20000; gull = { start: now, y: view > .5 ? place.top - 86 : place.height * (.12 + Math.random() * .1), calm: view > .5, size: place.unit * (.5 + Math.random() * .2), many: Math.random() < .4 ? 2 : 1 }; }
    if (gull) {
      const t = (now - gull.start) / 7000;
      if (t > 1) gull = null;
      else for (let index = 0; index < gull.many; index++) {
        const x = t * (place.width + 160) - 80 - index * gull.size * 1.1, y = gull.y + Math.sin(t * 5 + index) * (gull.calm ? 5 : 16) + index * gull.size * (gull.calm ? .15 : .5) - (gull.calm ? 0 : t * 30), beat = Math.sin(seconds * 8 + index * 1.3) * (Math.sin(seconds * .9 + index) > -.2 ? 1 : .2);
        const one = sprite(hasPicture("gull-mid") && Math.abs(beat) < .42 ? "gull-mid" : beat > 0 ? "gull-up" : "gull-down", gull.size * place.ratio);
        if (!one) continue;
        const w = one.w / place.ratio, h = one.h / place.ratio;
        if (view > .5) { pen.globalAlpha = .16; pen.fillStyle = "#04303c"; pen.beginPath(); pen.ellipse(x + 46, y + 70, w * .34, w * .09, -.1, 0, 7); pen.fill(); }
        pen.globalAlpha = night > .5 ? .75 : 1; pen.drawImage(one.canvas, x - w / 2, y - h / 2, w, h); pen.globalAlpha = 1;
      }
    }
    if (whale) {
      const t = (now - whale.start) / 2200, one = sprite("whale", place.unit * 1.7 * place.ratio);
      if (t > 1) whale = null;
      else if (one && t > 0) { const w = one.w / place.ratio, h = one.h / place.ratio, up = Math.sin(t * Math.PI) * h * 1.02; pen.save(); pen.beginPath(); pen.rect(whale.x - w, whale.y - h * 2, w * 2, h * 2); pen.clip(); pen.translate(whale.x + (t - .5) * w * .5, whale.y - up + h / 2); pen.rotate((t - .5) * .9); pen.drawImage(one.canvas, -w / 2, -h / 2, w, h); pen.restore(); if (Math.abs(t - .08) < .02 || Math.abs(t - .9) < .02) { splash(whale.x, whale.y, 6, now, 1.8); ring(whale.x, whale.y, place.unit * 3, 900, .5, now); } }
    }
  }
  let nudged = null;

  return {
    waters: (name, image) => sea.picture(name, image),
    frame, move, follow, release, ahead, settle,
    /** Lays the picture out: the board's corner and cell size, the window, device pixels a pixel. */
    lay(next) {
      place = { near: .8, horizon: .33, ...next };
      const wide = Math.round(place.width * place.ratio), high = Math.round(place.height * place.ratio);
      if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; }
      tags.clear();
      decor.length = 0;
      decor.push(...(place.decor ?? []));
    },
    /** Shows a run as it stands. */
    show(next, now = last) {
      comes = []; ghosts = []; flyers = []; marks = []; words = []; crashing = []; actors = new Map(); short.clear(); foams = []; wakes = []; comets = []; star = null; most = Math.max(1, next.largest);
      run = next; cells = [...next.cells]; wanted = next.weather; slideEnd = 0; dragShown = drag = null; dragged = 0; overWanted = 0; dangerWanted = 0; hand = pair = null;
      cells.forEach((cell, at) => { if (cell) actors.set(at, make(cell, at)); });
      const open = cells.filter((cell) => cell === 0).length;
      dangerWanted = !next.ended && open <= 2 ? 1 : 0;
      look(now);
    },
    sliding: (now) => now < slideEnd,
    /** Ends what is left of a slide in a moment, as the next move waits. */
    hurry(now) {
      if (now >= slideEnd - HURRY) return;
      const end = now + HURRY;
      for (const actor of [...actors.values(), ...crashing]) if (actor.glide) { const [x, y] = whereabouts(actor, now); if (actor.glide) Object.assign(actor.glide, { fromX: x, fromY: y, start: now, lasts: HURRY, how: "even" }); }
      for (const each of comes) if (each.time < slideEnd) each.time = Math.min(each.time, end);
      slideEnd = end;
    },
    nudge(direction, now) {
      nudged = still ? null : { direction, start: now };
      // The sea slaps against the side that gives no way.
      if (!still) for (let index = 0; index < 4; index++) splash(dx[direction] ? X(direction === RIGHT ? WIDE - .5 : -.5) : X(index), dy[direction] ? Y(direction === DOWN ? TALL : 0) : Y(index * 1.2 + .7), 3, now, .7);
      heard("sound", { name: "blocked" }); },
    look,
    dress({ dark, calm, wash, keys, names }) { if (names) called = names; if (dark !== undefined) { if ((dark ? 1 : 0) !== night) tags.clear(); night = dark ? 1 : 0; } if (calm !== undefined) still = calm; if (wash !== undefined && wash !== washKnown) { washKnown = wash; tags.clear(); } if (keys !== undefined) wideKeys = keys; },
    view(home, now, at_once = false) {
      // The shell isle of the first screen goes ahead and becomes the run's first.
      drawing = !home && !at_once;
      led = !home && !at_once && !still ? [...actors.values()].find((each) => each.cell === 1) ?? null : null;
      hero?.lead(led ? [X(led.x), Y(led.y + .88), place.unit * WIDTHS[1]] : null);
      viewFrom = at_once ? (home ? 0 : 1) : view; viewTo = home ? 0 : 1; viewAt = at_once ? -1e9 : now; if (at_once) view = viewTo; },
    hero(next) { hero = next; },
    point(next) { hand = next; }, pairs(next) { pair = next; },
    over(yes) { overWanted = yes ? 1 : 0; short.clear(); if (yes) for (const actor of actors.values()) if (isBoat(actor.cell) && actor.loaded === actor.room - 1) short.add(actor.id); },
    confetti: (now, count) => confetti(now, count),
    feast(now) { sunset = now; confetti(now, 60, [GOLD, "#fff0b8", "#ffab7a", "#ffffff"]); whale = { x: place.left > 260 ? place.left / 2 + (place.panel ?? 0) / 2 : place.width * .78, y: place.left > 260 ? place.height * .62 : place.height - 30, start: now + 350 }; },
    chevrons: () => arrows,
    boatsWaiting: () => cells.filter(isBoat).map((cell) => ({ room: roomOf(cell), waits: waitsFor(cell) })),
    seen: () => view, place: () => place, seconds: () => seconds, night: () => night, still: () => still,
    /** For the tests: whether what is seen is what the rules say. */
    same: () => cells.every((cell, at) => { const actor = actors.get(at); return cell === 0 ? !actor : actor && (isBoat(cell) ? actor.room === roomOf(cell) && actor.loaded === roomOf(cell) - waitsFor(cell) : actor.cell === cell); }),
    counts: () => ({ actors: actors.size, bits: bits.length, rings: rings.length, comes: comes.length, quality }),
  };
}
