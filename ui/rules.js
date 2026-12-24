// The rules of a run, apart from drawing. worker/rules.go has the same ones,
// and tests/runs.json holds both to each other.
//
// The sea has 4 by 5 places, counted from the top left. A place is
//   0         open water
//   1 … 14    an island, by how far it has grown
//   -1        a rock, which stays where it is while the tide is out
//   below -15 a boat: -(room * 16 + crates it still waits for)
export const WIDE = 4, TALL = 5, PLACES = WIDE * TALL, TOP = 14;
/** What an island is worth as it comes to be; the last is for two of TOP, which rise to the sky. */
export const POINTS = [0, 0, 2, 5, 10, 20, 45, 90, 180, 380, 800, 1700, 3500, 20000, 50000, 120000];
/** Moves till the first boat, and from one boat to the next. */
export const FIRST_BOAT = 6, NEXT_BOAT = 8;
/** An island a boat makes grow is worth this many times what a merge to it is. */
export const GIFT = 5;
/** Boats bring what builds islands up to this level; past it, only two alike make a larger one. */
export const GIFT_TOP = 12;
/**
 * Weather comes and goes, in an order of each run's own, and is told ahead:
 * a swell brings one island more every move, an ebb lays rocks bare, and a sea
 * lane brings small boats one after another. Moves till the first, and between two.
 */
export const SWELL = 1, EBB = 2, LANE = 4;
export const KINDS = [SWELL, EBB, LANE];
export const FIRST_WEATHER = 20, NEXT_WEATHER = 8;
/** From this many weathers on, two come together. */
export const DOUBLE = 6;
export const lasts = (weather, count) => (weather === SWELL ? Math.min(14 + count * 4, 60) : weather & SWELL ? 16 : 8);
export const ROCKS = 2, LANE_BOAT = 3;
/** A boat that sails washes away the islands up to this level, but for those it made grow. */
export const WASHED = 3;
export const MOST_MOVES = 20000;
/**
 * Someone new meets the game over a few short runs, one new thing at a time,
 * each of which ends well as soon as that was done:
 *   1 islands and boats, where nothing washes away and no run is lost before a boat was sent
 *   2 the wake that washes small islands away, then the sea lane
 *   3 the ebb, then the swell
 *   0 everything
 */
export const LESSONS = 3, FULL = 0;
/** In the first lesson the boat waits till this many islands were merged. */
export const MERGED_FIRST = 6;
/** In the second, the first weather leaves time for the wake. */
export const LANE_FIRST = 32;
/** The first lesson is over with this many boats sent. */
export const BOATS_FIRST = 3;
/** Whether a run taught what its lesson is for. */
export const learned = (run) => {
  const passed = run.weathers - (run.weather ? 1 : 0);
  return run.lesson === 1 ? run.sent > 0 : run.lesson === 2 ? run.washed > 0 && passed > 0 : passed > 1;
};

export const UP = 0, RIGHT = 1, DOWN = 2, LEFT = 3;
const beside = Array.from({ length: PLACES }, (_, at) => [
  at >= WIDE ? at - WIDE : -1, at % WIDE < WIDE - 1 ? at + 1 : -1, at + WIDE < PLACES ? at + WIDE : -1, at % WIDE > 0 ? at - 1 : -1,
].filter((each) => each >= 0));
export const neighbours = (at) => beside[at];

// The places of each row or column, from the side the tide runs to.
const lines = [
  Array.from({ length: WIDE }, (_, x) => Array.from({ length: TALL }, (_, y) => y * WIDE + x)),
  Array.from({ length: TALL }, (_, y) => Array.from({ length: WIDE }, (_, x) => y * WIDE + WIDE - 1 - x)),
  Array.from({ length: WIDE }, (_, x) => Array.from({ length: TALL }, (_, y) => (TALL - 1 - y) * WIDE + x)),
  Array.from({ length: TALL }, (_, y) => Array.from({ length: WIDE }, (_, x) => y * WIDE + x)),
];

export const ROCK = -1;
export const isBoat = (cell) => cell < -15;
export const roomOf = (cell) => -cell >> 4;
export const waitsFor = (cell) => -cell & 15;
const boat = (room, waits) => -(room * 16 + waits);
/** How many crates the boat that comes as the count-th takes: 2, 3, 4, then 5. */
export const roomFor = (count) => Math.min(2 + count, 5);
/** How many boats there may be at once, by how many were sent off. */
export const boatsAtOnce = (sent, weather) => (sent >= 10 ? 3 : sent >= 4 ? 2 : 1) + (weather & LANE ? 1 : 0);

// Two rows of chance from one seed: what comes and where, and the weather's
// own, so that its order is the same however a seed is played.
function random(run, below, row = "random") {
  run[row] = (run[row] + 0x6D2B79F5) | 0;
  let t = run[row];
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) % below;
}

export function newRun(seed, lesson = FULL) {
  const run = {
    seed, lesson, merged: 0, washed: 0, kind: 0, boats: 0, bestBoat: 0, random: seed | 0, skies: ~seed, cells: new Array(PLACES).fill(0), moves: "", score: 0,
    largest: 1, came: 0, sent: 0, nextBoat: lesson === 1 ? 1 : FIRST_BOAT,
    weather: 0, left: 0, coming: 0, comingIn: lesson === 1 ? 0 : lesson === 2 ? LANE_FIRST : FIRST_WEATHER, weathers: 0, done: false, ended: false,
  };
  // The first lesson opens with two alike in one row: any push along it merges them.
  if (lesson === 1) for (const at of [1, 9, 11]) run.cells[at] = 1;
  else for (let index = 0; index < 3; index++) newIsland(run);
  if (run.comingIn) nextWeather(run);
  return run;
}

// Says what weather comes next: another than the last, and later on, two at once.
function nextWeather(run) {
  if (run.lesson === 2) run.coming = LANE;
  else if (run.lesson === 3 && run.weathers < 2) { run.kind = 1 - run.weathers; run.coming = KINDS[run.kind]; }
  else {
    run.kind = run.weathers === 0 ? random(run, 3, "skies") : (run.kind + 1 + random(run, 2, "skies")) % 3;
    run.coming = run.weathers < DOUBLE ? KINDS[run.kind] : 7 - KINDS[run.kind];
  }
}

function openPlace(run) {
  const open = [];
  run.cells.forEach((cell, at) => { if (cell === 0) open.push(at); });
  return open[random(run, open.length)];
}

function newIsland(run) {
  const at = openPlace(run);
  run.cells[at] = random(run, 10) === 0 ? 2 : 1;
  run.largest = Math.max(run.largest, run.cells[at]);
  return at;
}

/** Where a tide would take everything: { cells, glides, merges }, or null where nothing would move. */
export function tide(cells, direction) {
  const after = new Array(PLACES).fill(0), glides = [], merges = [];
  let moved = false;
  for (const line of lines[direction]) {
    let next = 0, open = false;      // open: the last one set down can still take one like it
    for (const from of line) {
      const cell = cells[from];
      if (cell === 0) continue;
      if (cell === ROCK) { after[from] = ROCK; next = line.indexOf(from) + 1; open = false; continue; }
      const last = line[next - 1];
      if (open && cell > 0 && after[last] === cell) {
        after[last] = cell + 1;       // TOP + 1 for now: it rises in step
        merges.push(last);
        glides.push({ from, to: last, cell });
        moved = true;
        open = false;
      } else {
        const to = line[next++];
        after[to] = cell;
        glides.push({ from, to, cell });
        moved ||= to !== from;
        open = cell > 0;
      }
    }
  }
  return moved ? { cells: after, glides, merges } : null;
}

/**
 * One move. Answers what happened, for the screen to show, or null where
 * nothing would move:
 *   glides [{ from, to, cell }], merges [{ at, level }], loads [{ from, to }],
 *   sent [{ at, room, gifts: [{ at, level }], worth }], washed: places,
 *   turned: { from, to } | null (weather), rocks: places,
 *   rescued: places a wave cleared in the first lesson,
 *   came: a place or -1 (a boat's), fresh: places (new islands'), points
 */
export function step(run, direction) {
  if (run.ended) return null;
  const now = tide(run.cells, direction);
  if (!now) return null;
  const { cells } = now;
  const merges = now.merges.map((at) => ({ at, level: cells[at] }));
  let points = 0;
  for (const { at, level } of merges) {
    points += POINTS[level];
    if (level > TOP) cells[at] = 0;
  }
  run.merged += merges.length;
  // An island that grew beside a boat loads a crate.
  const loads = [], sent = [];
  for (let at = 0; at < PLACES; at++) {
    if (!isBoat(cells[at])) continue;
    const from = beside[at].filter((each) => now.merges.includes(each));
    if (from.length === 0) continue;
    loads.push(...from.map((each) => ({ from: each, to: at })));
    const room = roomOf(cells[at]), waits = waitsFor(cells[at]) - from.length;
    cells[at] = waits > 0 ? boat(room, waits) : 0;
    if (waits > 0) continue;
    // Full: it sails, and every island beside it, up to GIFT_TOP, grows once more.
    const gifts = [];
    let worth = 0;
    for (const each of beside[at]) {
      if (cells[each] <= 0 || cells[each] >= GIFT_TOP) continue;
      cells[each]++;
      gifts.push({ at: each, level: cells[each] });
      worth += POINTS[cells[each]] * GIFT;
    }
    points += worth;
    run.boats += worth;
    run.bestBoat = Math.max(run.bestBoat, worth);
    sent.push({ at, room, gifts, worth });
  }
  // The wake of one that sailed washes the small islands away.
  const washed = [], grown = new Set(sent.flatMap(({ gifts }) => gifts.map((each) => each.at)));
  if (sent.length && run.lesson !== 1) cells.forEach((cell, at) => { if (cell > 0 && cell <= WASHED && !grown.has(at)) { cells[at] = 0; washed.push(at); } });
  run.washed += washed.length;
  run.cells = cells;
  run.score += points;
  run.sent += sent.length;
  run.moves += direction;
  for (const cell of cells) run.largest = Math.max(run.largest, cell);
  // Something new comes: a boat when one is due, or else an island. Moves count
  // towards the next boat only while the sea has room for one more.
  let turned = null;
  const rocks = [];
  if (run.weather) {
    if (--run.left === 0) {
      turned = { from: run.weather, to: 0 };
      cells.forEach((cell, at) => { if (cell === ROCK) cells[at] = 0; });
      nextWeather(run);
      run.weather = 0;
      run.comingIn = NEXT_WEATHER;
    }
  } else if (run.comingIn && --run.comingIn === 0) {
    run.weather = run.coming;
    run.left = lasts(run.weather, run.weathers++);
    turned = { from: 0, to: run.weather };
    if (run.weather & LANE) run.nextBoat = 1;
    for (let index = 0; run.weather & EBB && index < ROCKS && cells.filter((cell) => cell === 0).length > 1; index++) {
      const at = openPlace(run);
      cells[at] = ROCK;
      rocks.push(at);
    }
  }
  let came = -1;
  const fresh = [];
  const boats = cells.filter(isBoat).length, taught = run.lesson !== 1 || run.merged >= MERGED_FIRST;
  if (taught && boats < (run.lesson === 1 ? 1 : boatsAtOnce(run.sent, run.weather)) && --run.nextBoat <= 0) {
    came = openPlace(run);
    const room = run.weather & LANE ? 2 : Math.min(roomFor(run.came++), run.lesson === 1 ? 4 : 5);
    cells[came] = boat(room, room);
    run.nextBoat = run.weather & LANE ? LANE_BOAT : NEXT_BOAT;
  } else fresh.push(newIsland(run));
  if (run.weather & SWELL && cells.includes(0)) fresh.push(newIsland(run));
  const stuck = () => ![UP, RIGHT, DOWN, LEFT].some((each) => tide(cells, each));
  // Nobody loses before they have sent their first boat: a wave makes room.
  const rescued = [];
  if (run.lesson === 1 && run.sent === 0 && stuck()) {
    const islands = cells.filter((cell) => cell > 0), low = Math.max(2, Math.min(...islands));
    cells.forEach((cell, at) => { if (cell > 0 && cell <= low) { cells[at] = 0; rescued.push(at); } });
  }
  // A lesson that was learned ends with a boat that sails.
  run.done = run.lesson !== FULL && sent.length > 0 && learned(run) && (run.lesson !== 1 || run.sent >= BOATS_FIRST);
  run.ended = run.done || run.moves.length >= MOST_MOVES || stuck();
  return { rescued, glides: now.glides, merges, loads, sent, washed, turned, rocks, came, fresh, points };
}

/** The first weathers a seed brings, however it is played. */
export function forecast(seed, count = 4) {
  const run = newRun(seed), kinds = [];
  while (kinds.length < count) { kinds.push(run.coming); run.weathers++; nextWeather(run); }
  return kinds;
}

/** Plays moves again from a seed; null where a move could not have been made. */
export function replay(seed, moves, lesson = FULL) {
  const run = newRun(seed, lesson);
  for (const move of moves) if (!"0123".includes(move) || !step(run, Number(move))) return null;
  return run;
}
