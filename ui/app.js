// The screen: it plays a run by rules.js, shows it with scene.js, and hands
// what was played to shared/store.js.
import { context, on, words } from "./leafen.js";
import { BOATS_FIRST, FULL, LANE, LESSONS, boatsAtOnce, isBoat, learned, newRun, replay, roomFor, step } from "./rules.js";
import { openScene, boatKind } from "./scene.js";
import { openHome, horizonOf } from "./home.js";
import { directionOfKey, pushReader } from "./input.js";
import { namesOf, openTeacher } from "./teach.js";
import { openSound } from "./sound.js";
import { longer, openStore } from "./shared/store.js";
import { openPanels } from "./panels.js";
import { forget, preload, sprite, whenReady, whole } from "./art.js";

const $ = (id) => document.getElementById(id), root = document.documentElement, body = document.body;
const own = new URLSearchParams(location.search);
const endRest = 600, calm = 350;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

let say = (key) => key, number = String;
let game = null;                       // { which: "run" | "sea", ticket, seed, lesson, day, run }
let lastResult = null, queued = null, endAt = 0, shownAt = 0, mostSeen = 0, target = 0, shown = 0, scoreFrom = 0, scoreAt = 0, scoreLasts = 200, hinted = null;
let going = { run: null, sea: null };  // what could be gone on with
let stoppedGame = null, foundUntil = 0, foundWeight = 0, starting = false, wide = false, touch = matchMedia("(pointer: coarse)").matches;

// ——— Pictures within the page, painted again as they come
const painted = new Map();
export function picture(canvas, name, wide_, high = Infinity) { painted.set(canvas, [name, wide_, high]); paint(canvas); }
function paint(canvas) {
  const [name, wide_, high] = painted.get(canvas), ratio = Math.min(3, devicePixelRatio || 1);
  let one = sprite(name, wide_ * ratio);
  if (!one) return;
  if (one.h > high * ratio) one = sprite(name, wide_ * ratio * high * ratio / one.h) ?? one;
  canvas.width = one.w; canvas.height = one.h;
  canvas.style.width = `${one.w / ratio}px`; canvas.style.height = `${one.h / ratio}px`;
  canvas.getContext("2d").drawImage(one.canvas, 0, 0);
}
whenReady((name) => { for (const [canvas, [of]] of painted) if (!canvas.isConnected) painted.delete(canvas); else if (of === name) paint(canvas); });
const end = () => (root.dataset.theme === "dark" ? "-night" : "");

const sound = openSound();
const scene = openScene($("water"), $("top"), heard, (value) => number(value), own.has("plain"));
const home = openHome($("sky"));
scene.hero(home);
const state = () => body.dataset.state;
const enter = (name) => { body.dataset.state = name; shownAt = performance.now(); };

const store = openStore({ changed: refresh, stopped });
const teacher = openTeacher({ seen: [], learn: (word) => { void store.set({ seen: word }); } });
const panels = openPanels({ $, picture, store, end, words: () => ({ say, number }), relearn: () => begin(1), press });

// ——— Light and size
let theme;
const night = matchMedia("(prefers-color-scheme: dark)"), less = matchMedia("(prefers-reduced-motion: reduce)");
function dress() {
  const dark = (theme ?? (night.matches ? "dark" : "light")) === "dark";
  root.dataset.theme = dark ? "dark" : "light";
  forget(); preload(dark);
  scene.dress({ dark, calm: less.matches }); home.dress({ dark, calm: less.matches });
  refresh();
}
night.addEventListener("change", dress); less.addEventListener("change", dress);
on("context", (told) => { if (told.theme) { theme = told.theme; dress(); } });

const seat = (element, left, top, width, height) => Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: height ? `${height}px` : "" });
function lay() {
  const w = innerWidth, h = innerHeight, ratio = Math.min(3, devicePixelRatio || 1);
  const side = w >= 1000 ? 240 : 150, tallCell = Math.min((w - 24) / 4, (h - 168) / 5), wideCell = Math.min((h - 40) / 5, 140, (w - side * 2) / 4);
  wide = wideCell > tallCell;
  const low = wide && h < 480, unit = Math.floor((wide ? wideCell : tallCell) * 2) / 2, bw = unit * 4, bh = unit * 5, left = (w - bw) / 2;
  $("play").classList.toggle("wide", wide);
  let top;
  if (wide) {
    top = (h - bh) / 2;
    const column = side - 24, x = left - column - 22;
    seat($("bar"), x, low ? 12 : top + 8, column);
    seat($("coming"), x, (low ? 12 : top + 8) + (low ? 130 : 138), column);
    seat($("under"), low ? left : x, low ? h - 62 : top + bh - 150, low ? bw : column, low ? 56 : 140);
    seat($("side"), left + bw + 24, top + 8, column);
    seat($("found"), x, top + (low ? 0 : bh * .50), column, 0);
  } else {
    const extra = Math.max(0, h - 168 - bh);
    top = 56 + 36 + 14 + extra * .42;
    seat($("bar"), 12, extra * .16, w - 24, 52);
    seat($("coming"), 0, top - 52, w, 36);
    seat($("under"), 12, top + bh + 8 + Math.min(18, extra * .08), w - 24, 56);
    seat($("found"), 0, 4 + extra * .14 + 54, w, 0);
  }
  seat($("board"), left, top, bw, bh);
  $("side").hidden = !(wide && w >= 1000 && store.told.records && !store.told.records.lesson);
  $("end").classList.toggle("beside", wide);
  if (wide) { const free = w - left - bw - 28, room = Math.min(360, Math.max(280, free)), x = Math.min(w - room - 12, left + bw + 16); $("end").style.cssText = `width:${room}px;left:${x}px;top:${Math.max(8, h / 2 - (low ? 130 : 210))}px`; } else $("end").style.cssText = "";
  const two = w >= 900 && h >= 520, room = $("hero").getBoundingClientRect(), high = two ? h * .55 : Math.max(84, room.height * .80), size = two ? Math.min(400, w * .28) : Math.min(260, w * .62, high * 1.05);
  const hero = two ? { x: w * .72, y: h * .74, size, high } : { x: w / 2, y: room.top + room.height * .94, size, high };
  const horizon = Math.max(.1, Math.min(horizonOf(two), (hero.y - size * .62) / h)), near = Math.max(horizon + .2, Math.min(.98, (hero.y + 20) / h)), painted_ = w > h ? .462 : .2945;
  const decor = [];
  if (wide && !low && w >= 1000) {
    const lx = (left - 240) / 2 + 110, rx = w - (w - left - bw) * .45;
    decor.push({ name: "reef", x: rx, y: h * .88, wide: 170, base: .45 }, { name: "buoy", x: rx + 60, y: h * .64, wide: 70, base: .28, floats: true });
    if (left > 420) decor.push({ name: "wreck", x: lx - 60, y: h * .62, wide: 180, base: .42 }, { name: "coral", x: lx - 90, y: h * .93, wide: 150, base: .42 });
  }
  const told = $("score").getBoundingClientRect(), score = [told.left + told.width / 2, told.top + told.height / 2];
  const place = { score, left, top, unit, width: w, height: h, ratio, near, horizon, hero, painted: painted_, decor };
  scene.lay(place); home.lay(place);
  dirty = true;
}
let dirty = true;
addEventListener("resize", lay);

// ——— What the scene tells
function heard(what, told) {
  if (what === "sound") { const { name, ...how } = told; sound.play(name, how); if (name === "weather" || name === "clear") sound.weather(told.level ?? 0); }
  if (what === "points") raise(told.points, told.gold);
  if (what === "grown") grown(told.level);
  if (what === "danger") sound.play("danger");
  if (what === "relief") sound.play("relief");
  if (what === "weather") { slots(); const names = namesOf(told.to); if (names.length) tell(names.map((name) => say(`weather.${name}`)).join(" + "), null, 1000, 1); }
  if (what === "settled") settled();
}
let beaten = false;
/** The best score over the board, which goes up with this one from the move that passes it. */
function bestLine() {
  const best = records().best ?? 0, run = game?.run;
  $("best").hidden = !run || run.lesson !== FULL || !best;
  if ($("best").hidden) return;
  $("best").classList.toggle("beaten", run.score > best);
  $("best").textContent = run.score > best ? say("end.new") : say("best", { score: number(best) });
  if (run.score > best && !beaten) { beaten = true; pop($("best")); side(); scene.confetti(performance.now()); sound.play("best"); }
}
function raise(points, gold) {
  const now = performance.now();
  scoreFrom = shown; target += points; scoreAt = now; scoreLasts = gold ? 400 : 180;
  if (gold) { $("score").classList.add("gold"); setTimeout(() => $("score").classList.remove("gold"), 700); }
}
/** The largest island of the run so far has just come to be: how much is made of it depends on how rare it is. */
function grown(level) {
  if (level <= mostSeen) return;
  mostSeen = level;
  largest();
  if (level < 5) return;
  const name = say("isle")[level - 1], first = level > (store.told.records?.largest ?? 0);
  if (level >= 8) {          // the scene makes much of it, but where movement is not wanted
    if (level >= 14) { sound.play("palace"); scene.feast(performance.now()); } else { sound.play("found", { level }); if (level >= 12 && first) scene.confetti(performance.now(), 40); }
    if (scene.still()) tell(name, level, 1600, 4, true);
    return;
  }
  tell(name, null, 700, 2);
}
function tell(text, level, lasts, weight, gold = false) {
  const now = performance.now(), box = $("found");
  if (now < foundUntil && weight < foundWeight) return;
  foundUntil = now + lasts; foundWeight = weight;
  box.className = ""; void box.offsetWidth;
  box.style.setProperty("--long", `${lasts}ms`);
  box.querySelector("b").textContent = text;
  const canvas = box.querySelector("canvas");
  canvas.hidden = !level;
  if (level) picture(canvas, `isle-${level}${end()}`, 54, 54);
  box.className = `on${gold ? " gold" : ""}`;
}

// ——— A run
const records = () => store.told.records ?? {};
function slots(now = performance.now()) {
  if (!game) return;
  const { run } = game, boat = $("next-boat"), weather = $("weather"), dark = end();
  const boats = run.cells.filter(isBoat).length, full = boats >= (run.lesson === 1 ? 1 : boatsAtOnce(run.sent, run.weather));
  const first = run.lesson === 1, seen = !first || run.sent > 0;       // the first run counts the boats that are left to send
  if (boat.hidden === seen) { boat.hidden = !seen; if (seen) pop(boat); }
  if (seen) {
    const room = run.weather & LANE ? 2 : Math.min(roomFor(run.came), run.lesson === 1 ? 4 : 5), left = Math.max(1, run.nextBoat);
    put(boat, 0, `boat-${boatKind(room)}${dark}`, 32, 24);
    if (first) count(boat, run.sent, "next.of", BOATS_FIRST); else if (!full) count(boat, left);
    boat.classList.toggle("full", full && !first);
    boat.title = first ? say("next.sent", { count: run.sent, all: number(BOATS_FIRST) }) : full ? say("next.boatFull") : say("next.boat", { count: left }); boat.setAttribute("aria-label", boat.title); boat.setAttribute("role", "img");
  }
  const met = run.comingIn || run.weather ? run.lesson === FULL || run.weather > 0 || run.comingIn <= 3 || namesOf(run.coming).every(teacher.knows) : false;     // never a name without a word on it
  if (weather.hidden === met) { weather.hidden = !met; if (met) pop(weather); }
  if (!met) return;
  const names = namesOf(run.weather || run.coming), left = run.weather ? run.left : run.comingIn, told = names.map((name) => say(`weather.${name}`)).join(" + ");
  weather.classList.toggle("on", run.weather > 0);
  if (run.weather) weather.dataset.kind = names.length > 1 ? "both" : names[0]; else delete weather.dataset.kind;
  put(weather, 0, names[0], 26, 26); weather.children[1].hidden = names.length < 2; if (names[1]) put(weather, 1, names[1], 26, 26);
  count(weather, left, run.weather ? "next.left" : "next.in");
  const span = weather.querySelector("span"), key = `${told}${boat.hidden || boat.classList.contains("full")}${left > 9}${innerWidth}`;
  if (span.dataset.key !== key) { span.dataset.key = key; span.textContent = told; if (names.length > 1 && weather.offsetWidth + (wide || boat.hidden || boat.classList.contains("full") ? 0 : 100) > $("coming").clientWidth - 36) span.textContent = ""; }     // the names, where there is room for them
  weather.title = say(run.weather ? "next.on" : "next.soon", { name: told, count: left }); weather.setAttribute("aria-label", weather.title); weather.setAttribute("role", "img");
}
const put = (box, which, name, wide_, high) => { const canvas = box.querySelectorAll("canvas")[which]; if (canvas.dataset.name !== name) { canvas.dataset.name = name; picture(canvas, name, wide_, high); } };
const pop = (box) => { box.classList.remove("new"); void box.offsetWidth; box.classList.add("new"); };
function count(box, value, how = "next.in", all = 0) { const b = box.querySelector("b"), text = say(how, { count: number(value), all: number(all) }); if (b.textContent === text) return; b.textContent = text; b.className = ""; if (value <= 3 || all) { void b.offsetWidth; b.className = "near"; } }
function largest() {
  const now = Math.max(1, mostSeen), next = Math.min(14, now + 1), [a, b] = $("largest").querySelectorAll("canvas"), known = next <= Math.max(now, records().largest ?? 0);
  picture(a, `isle-${now}${end()}`, 46, 42); $("largest-name").textContent = say("isle")[now - 1];
  picture(b, `isle-${next}${end()}`, 40, 38); b.style.filter = known ? "" : "brightness(0) opacity(.45)"; b.hidden = now >= 14; $("largest").querySelector("svg").style.display = now >= 14 ? "none" : "";
}
function hint(told) {
  hinted = told;
  const key = told?.key === "hint.ahead" && !touch ? "hint.aheadKeys" : told?.key;
  $("under").classList.toggle("hinted", !!key);
  if (key && $("hint").textContent !== say(key)) {
    const line = $("hint"), most = $("under").clientHeight;
    line.textContent = say(key); line.style.fontSize = "";
    for (let size = parseFloat(getComputedStyle(line).fontSize) - 1; size >= 13 && line.offsetHeight > most; size--) line.style.fontSize = `${size}px`;   // some languages say it longer
  }
  const now = performance.now();
  scene.point(told?.hand ? { ...told.hand, start: now + (game.run.moves ? 500 : 700), every: game.run.moves ? 3600 : 2600 } : null);
  scene.pairs(told?.pair ?? null);
}
function settled() {
  if (!game) return;
  const { run } = game;
  slots(); bestLine();
  const told = teacher.after(run, lastResult);
  scene.dress({ wash: washKnown() });
  hint(told);
  lastResult = null;
  if (run.ended && !endAt) { endAt = performance.now() + endRest; hint(null); if (run.done) { scene.confetti(performance.now()); sound.play("best"); } else { scene.over(true); sound.play("over"); } }
}
const washKnown = () => !!game && (game.run.lesson === FULL || game.run.lesson === 3 || teacher.knows("wash"));

function show(next, moves = "") {
  const run = replay(next.seed, moves, next.lesson ?? 0) ?? newRun(next.seed, next.lesson ?? 0);
  game = { ...next, lesson: next.lesson ?? 0, run };
  store.play(game.which, { ticket: game.ticket, seed: game.seed, lesson: game.lesson, moves: run.moves, day: game.day }, next.saved ?? "");
  going[game.which] = null;
  queued = null; lastResult = null; endAt = 0; mostSeen = run.largest; foundUntil = 0;
  target = shown = scoreFrom = run.score; $("score").textContent = number(run.score);
  teacher.begin(run);
  beaten = run.lesson === FULL && run.score > (records().best ?? 0); bestLine();
  scene.dress({ wash: washKnown(), keys: !touch });
  scene.over(false);
  scene.show(run, performance.now());
  sound.weather(run.weather);
  slots(); largest(); hint(teacher.after(run, null)); side();
  if (state() !== "play") { enter("play"); scene.view(false, performance.now()); $("play").classList.add("arriving"); setTimeout(() => $("play").classList.remove("arriving"), 640); }
  $("board").focus({ preventScroll: true });
  if (run.ended) endAt = performance.now() + endRest;
}
/** What comes after a run: the next lesson where it was learned, before the server has said so too. */
const after = (run) => (run?.lesson && learned(run) && run.lesson === records().lesson ? (run.lesson + 1) % (LESSONS + 1) : records().lesson ?? 1);
async function begin(lesson = records().lesson ?? 1) {
  if (starting) return;
  starting = true;
  try {
    const ticket = await store.ticket();
    if (!ticket) throw new Error();
    show({ which: "run", ticket: ticket.ticket, seed: ticket.seed, lesson });
  } catch { note(say("trouble")); } finally { starting = false; }
}
const note = (text) => { $("home-note").textContent = text ?? ""; };

function push(direction) {
  if (state() !== "play" || !game || game.run.ended || panels.open() || !$("elsewhere").hidden) return;
  const now = performance.now();
  if (scene.sliding(now)) { queued = direction; scene.hurry(now); return; }
  scene.settle(now);
  if (game.run.ended) return;
  const result = step(game.run, direction);
  if (!result) { scene.release(now); scene.nudge(direction, now); return; }
  scene.move(game.run, result, now);
  lastResult = result;
  store.moved(game.which, game.run.moves);
}

async function showEnd() {
  const over = game, { run, which, lesson } = over, before = records().best ?? 0;
  enter("end");
  const answer = store.finish(which);
  panels.end({ run, which, before, waiting: scene.boatsWaiting(), low: wide && innerHeight < 480, result: null });
  countUp(run.score);
  const told = await Promise.race([answer, pause(6000).then(() => "late")]);
  if (game !== over || state() !== "end") return;
  panels.end({ run, which, before, waiting: scene.boatsWaiting(), low: wide && innerHeight < 480, result: told === "late" ? null : told?.result, late: told === "late" || store.told.trouble });
  if (told?.result?.newBest && !lesson && before > 0) { sound.play("best"); scene.confetti(performance.now()); }
}
function countUp(score) {
  const from = performance.now(), out = $("end-score");
  const go = () => { const part = Math.min(1, (performance.now() - from) / 800); out.textContent = number(Math.round(score * (1 - (1 - part) ** 3))); if (part < 1 && state() === "end") requestAnimationFrame(go); };
  go();
}

// ——— The first screen
let sure = null;                       // a button that asks to be pressed once more
function press(button, text, act) {
  if (sure?.button === button) { clearTimeout(sure.timer); const { was } = sure; sure = null; button.textContent = was; return act(); }
  if (sure) { clearTimeout(sure.timer); sure.button.textContent = sure.was; }
  const was = button.textContent;
  button.textContent = text;
  sure = { button, was, timer: setTimeout(() => { button.textContent = was; if (sure?.button === button) sure = null; }, 4000) };
}
const scoreOf = (line) => (line ? replay(line.seed, line.moves, line.lesson ?? 0) : null);
function goHome() {
  if (game && !game.run.ended) { going[game.which] = { ticket: game.ticket, seed: game.seed, lesson: game.lesson, moves: game.run.moves, day: game.day }; void store.send(); }
  game = null; hint(null); scene.settle(performance.now()); sound.weather(0);
  enter("home"); scene.view(true, performance.now());
  note(""); refresh(); lay();
  if (store.reached()) void store.look();
  $("start").focus({ preventScroll: true });
}
function side() {
  const { records: told } = store.told;
  if (told) panels.ranking($("side-top"), { ranking: told.week, mine: told.mine }, 6, $("side-note"));
}
function refresh() {
  const { records: told, trouble } = store.told;
  for (const button of document.querySelectorAll(".sound")) { button.querySelector("use").setAttribute("href", told?.sound ? "#i-sound-on" : "#i-sound-off"); button.setAttribute("aria-label", say(told?.sound ? "sound.off" : "sound.on")); button.setAttribute("aria-pressed", String(!!told?.sound)); }
  $("net").textContent = trouble && state() !== "home" ? say("net") : "";
  if (!told) return;
  if (!game) teacher.reset(told.seen);
  sound.on(told.sound);
  const fresh = !told.runs && told.lesson === 1, full = told.lesson === 0, line = going.run;
  home.show(told.largest >= 2 ? told.largest : 8);
  $("how-open").hidden = $("records-open").hidden = fresh && !told.seen.length;
  const start = $("start");
  if (sure?.button !== start) {
    start.textContent = say(line?.moves ? "go" : "start");
    if (line?.moves) { const run = scoreOf(line), small = document.createElement("small"); small.textContent = run?.lesson ? say("isle")[run.largest - 1] : say("goScore", { score: number(run?.score ?? 0) }); start.append(small); }
  }
  if (sure?.button !== $("anew")) $("anew").textContent = say("anew");
  $("anew").hidden = !line?.moves;
  $("skip").hidden = full || !!line?.moves;
  const next = !line?.moves && !fresh && !full ? told.lesson : 0;
  $("teaser").hidden = !next || next === 1;
  if (next > 1) { picture($("teaser").querySelector("canvas"), next === 2 ? `boat-1${end()}` : "ebb", 40, 34); $("teaser").querySelector("span").textContent = say(`teach.${next}`); }
  panels.home({ told, sea: going.sea, full, scoreOf, trouble });
  panels.redraw();
  if (state() === "play") side();
  $("side").hidden = !(wide && innerWidth >= 1000 && full);
}
async function setOut() {
  const { today, yesterday } = records();
  const go = async () => {
    if (starting) return;
    starting = true;
    try {
      const sea = await store.takeSea();
      if (!sea) { await store.look(); return; }
      show({ which: "sea", ...sea, lesson: 0, saved: sea.moves }, sea.moves);
    } catch { note(say("daily.offline")); } finally { starting = false; }
  };
  if (going.sea && going.sea.day === today.day) return show({ which: "sea", ...going.sea, lesson: 0, saved: going.sea.moves }, going.sea.moves);
  if (yesterday?.going || (going.sea && going.sea.day !== today.day)) return press($("daily-go"), say("daily.oldSure"), go);
  return go();
}

// ——— Another screen
function stopped(why, which) {
  if (why === "elsewhere") {
    stoppedGame = store.games.run ? { ...store.games.run } : null;
    $("elsewhere").hidden = false; $("here").focus();
    // What the server doesn't know yet is not lost: it counts as far as it came.
    for (const each of ["run", "sea"]) if (store.games[each]?.moves) void store.finish(each, { ...store.games[each] });
    return;
  }
  if (!game || game.which !== which) return;
  store.games[which] = null; game.run.ended = true;
  goHome();
  note(why === "split" ? say("daily.split") : "");
  void resume();
}
async function resume() {
  const told = await store.open();
  going = { run: told.run, sea: told.sea };
  refresh();
  return told;
}
$("here").addEventListener("click", async () => {
  try {
    const was = game?.which, told = await resume();
    $("elsewhere").hidden = true;
    const mine = stoppedGame; stoppedGame = null;
    if (was === "sea") { if (told.sea) return show({ which: "sea", ...told.sea, lesson: 0, saved: told.sea.moves }, told.sea.moves); if (game) game.run.ended = true; goHome(); return; }
    if (was !== "run") return;
    if (told.run && mine?.moves && mine.ticket !== told.run.ticket) return choose(told.run, mine);
    const line = longer(told.run, mine);
    if (line) return take(line, told.run?.moves ?? "");
    if (mine && !told.run) { game.run.ended = true; }
    goHome();
  } catch { $("elsewhere").querySelector("p").textContent = say("trouble"); }
});
const take = (line, saved = "") => show({ which: "run", ...line, saved }, line.moves);
function choose(there, here) {
  $("choose").hidden = false;
  $("choices").replaceChildren(...[there, here].map((line) => {
    const run = scoreOf(line), button = document.createElement("button"), canvas = document.createElement("canvas"), score = document.createElement("b");
    button.type = "button"; button.className = "small"; score.textContent = number(run.score);
    picture(canvas, `isle-${run.largest}${end()}`, 72, 64);
    button.append(canvas, score);
    button.addEventListener("click", () => {
      $("choose").hidden = true;
      const other = line === there ? here : there;
      if (other.moves) void store.finish("run", { ...other });
      take(line, line === there ? there.moves : "");
    });
    return button;
  }));
  $("choices").firstChild.focus();
}

// ——— Hands and keys
const reader = pushReader({
  push,
  follow: (direction, past, slowly) => { const { unit } = scene.place(), most = unit * .16; scene.follow(direction, most * (1 - Math.exp(-past / most)) / unit, slowly, performance.now()); if (slowly >= 1) teacher.learn("ahead"); },
  release: () => scene.release(performance.now()),
});
let finger = null;
const play = $("play");
play.addEventListener("pointerdown", (event) => {
  touch = event.pointerType !== "mouse";
  if (state() !== "play" || finger !== null || event.target.closest("button") || event.button > 0) return;
  finger = event.pointerId;
  try { play.setPointerCapture(finger); } catch { /* it is gone already */ }
  reader.down(event.clientX, event.clientY, event.timeStamp);
});
play.addEventListener("pointermove", (event) => { if (event.pointerId === finger) for (const each of event.getCoalescedEvents?.().length ? event.getCoalescedEvents() : [event]) reader.move(each.clientX, each.clientY, each.timeStamp); });
play.addEventListener("pointerup", (event) => { if (event.pointerId === finger) { finger = null; reader.up(event.timeStamp); } });
for (const lost of ["pointercancel", "lostpointercapture"]) play.addEventListener(lost, (event) => { if (event.pointerId === finger) { finger = null; reader.cancel(); } });
play.addEventListener("contextmenu", (event) => event.preventDefault());

let looking = -1;
addEventListener("keydown", (event) => {
  sound.wake();
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === "Escape") {
    if (panels.open()) return panels.close();
    if (state() === "play" && $("elsewhere").hidden && $("choose").hidden) return goHome();
    if (state() === "end") return goHome();
    return;
  }
  if (panels.open() || !$("elsewhere").hidden || !$("choose").hidden) return;
  const direction = directionOfKey(event);
  if (state() === "play" && direction !== undefined) {
    event.preventDefault();
    if (event.repeat) return;
    touch = false; scene.dress({ keys: true });
    if (event.shiftKey) { looking = direction; scene.follow(direction, .14, 1, performance.now()); teacher.learn("ahead"); return; }
    return push(direction);
  }
  if ((event.key === "Enter" || event.code === "Space") && !event.repeat && document.activeElement?.tagName !== "BUTTON" && document.activeElement?.tagName !== "INPUT") {
    event.preventDefault();
    if (state() === "home") $("start").click(); else if (state() === "end") $("again").click();
  }
});
addEventListener("keyup", (event) => { if (looking >= 0 && (event.key === "Shift" || directionOfKey(event) === looking)) { looking = -1; scene.release(performance.now()); } });
for (const kind of ["pointerup", "click"]) addEventListener(kind, () => sound.wake());
document.addEventListener("click", (event) => { if (event.target.closest("button") && !event.target.closest(".sound")) sound.play("button"); });

for (const button of document.querySelectorAll(".sound")) button.addEventListener("click", () => {
  const { records: told } = store.told, yes = !told?.sound;
  if (told) told.sound = yes;
  sound.on(yes); sound.wake(); refresh(); sound.play("button");
  void store.set({ sound: yes });
});
$("start").addEventListener("click", () => { const line = going.run; if (line?.moves) take(line, line.saved ?? line.moves); else void begin(); });
$("anew").addEventListener("click", () => press($("anew"), say("anewSure"), async () => { const line = going.run; const next = after(scoreOf(line)); if (line?.moves) { going.run = null; void store.finish("run", line); } await begin(next); }));
$("skip").addEventListener("click", async () => { if (await store.set({ lesson: 0 })) await begin(0); else note(say("trouble")); });
$("daily-go").addEventListener("click", () => void setOut());
$("daily-old").addEventListener("click", () => { const sea = going.sea; if (sea) show({ which: "sea", ...sea, lesson: 0, saved: sea.moves }, sea.moves); });
$("leave").addEventListener("click", goHome);
$("again").addEventListener("click", () => { if (performance.now() - shownAt > calm) void begin(after(game?.which === "run" ? game.run : null)); });
$("end-home").addEventListener("click", () => { if (performance.now() - shownAt > calm) goHome(); });
addEventListener("visibilitychange", () => { if (document.hidden) { void store.send(); sound.rest(); } else { sound.wake(); last = 0; } });
addEventListener("pagehide", () => void store.send());

// ——— Every frame
let last = 0;
function frame() {
  const now = performance.now();
  if (document.hidden) return requestAnimationFrame(frame);
  if (queued !== null && !scene.sliding(now)) { const direction = queued; queued = null; push(direction); }
  if (finger !== null) reader.tick(now);
  if (looking >= 0) scene.follow(looking, .14, 1, now);
  scene.frame(now);
  home.frame(scene.seconds(), scene.seen());
  if (shown !== target || $("score").textContent !== number(target)) { const part = Math.min(1, (now - scoreAt) / scoreLasts); shown = part >= 1 ? target : Math.round(scoreFrom + (target - scoreFrom) * part); $("score").textContent = number(shown); }
  if (endAt && now >= endAt && state() === "play") { endAt = 0; void showEnd(); }
  last = now;
  requestAnimationFrame(frame);
}

async function open() {
  const [told, spoken] = await Promise.all([context, words(), document.fonts?.load("700 20px Fredoka").catch(() => {})]);
  say = spoken; theme = told.theme;
  const format = new Intl.NumberFormat(say.language, { numberingSystem: "latn" }); number = (value) => format.format(value);
  document.title = say("title");
  for (const each of document.querySelectorAll("[data-say]")) each.textContent = say(each.dataset.say);
  for (const each of document.querySelectorAll("[data-say-label]")) each.setAttribute("aria-label", say(each.dataset.sayLabel));
  const left = await store.left().catch(() => ({}));
  going = { run: left.run ?? null, sea: left.sea ?? null };
  scene.dress({ names: say("isle") });
  lay(); dress(); scene.view(true, 0, true);
  const waters = ["floor", "foam"];
  whenReady((name) => { if (waters.includes(name)) scene.waters(name, whole(name)); });
  for (const name of waters) if (whole(name)) scene.waters(name, whole(name));
  if (store.told.records) { enter("home"); refresh(); lay(); }
  requestAnimationFrame(frame);
  while (true) {
    try {
      const there = await store.open();
      const mine = left.run, line = longer(there.run, mine);
      // A run left here that isn't the one going on is kept as far as it came.
      if (mine?.moves && mine.ticket !== there.run?.ticket) void store.finish("run", mine);
      if (!game) { going = { run: line && { ...line, saved: there.run.moves }, sea: longer(there.sea, left.sea) }; }
      break;
    } catch { if (state() === "loading") { enter("home"); note(say("trouble")); } await pause(4000); }
  }
  if (state() === "loading") enter("home");
  note(""); refresh(); lay();
}
// For tests alone: what is played, and the scene.
if (own.has("test")) Object.assign(globalThis, { islewake: { scene, store, teacher, push, get game() { return game; }, show, going: () => going } });
void open();
