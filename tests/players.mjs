// Players that measure the game: node tests/players.mjs [name] [runs]
// Without a name, all of them. "boats" minds the boats; the others play as if
// boats were only in the way.
import { GIFT, GIFT_TOP, PLACES, POINTS, TALL, TOP, WASHED, WIDE, isBoat, neighbours, newRun, step, tide, waitsFor } from "../ui/rules.js";

export function chance(seed) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A cheap look at a move: where all goes, with boats loaded and gifts given.
function outcome(cells, direction) {
  const now = tide(cells, direction);
  if (!now) return null;
  let points = 0, gifts = 0, gift = 0, loaded = 0, sailed = false;
  const grown = new Set();
  for (const at of now.merges) { points += POINTS[now.cells[at]]; if (now.cells[at] > TOP) now.cells[at] = 0; }
  for (let at = 0; at < PLACES; at++) {
    if (!isBoat(now.cells[at])) continue;
    const loads = neighbours(at).filter((each) => now.merges.includes(each)).length;
    if (!loads) continue;
    loaded += loads;
    if (waitsFor(now.cells[at]) > loads) { now.cells[at] += loads; continue; }
    now.cells[at] = 0;
    sailed = true;
    for (const each of neighbours(at)) {
      if (now.cells[each] <= 0 || now.cells[each] >= GIFT_TOP) continue;
      gifts += POINTS[++now.cells[each]] * GIFT;
      gift += now.cells[each];
      grown.add(each);
    }
  }
  if (sailed) now.cells = now.cells.map((cell, at) => (cell > 0 && cell <= WASHED && !grown.has(at) ? 0 : cell));
  return { cells: now.cells, merges: now.merges.length, points, gifts, gift, sails: sailed, loads: loaded };
}

function worth(cells, boats) {
  let open = 0, sum = 0, big = 0, where = 0;
  for (let at = 0; at < PLACES; at++) {
    const cell = cells[at];
    if (!cell) { open++; continue; }
    if (boats && isBoat(cell)) sum -= waitsFor(cell);
    if (cell > big) { big = cell; where = at; }
    for (const other of [at % WIDE < WIDE - 1 ? cells[at + 1] : 0, at + WIDE < PLACES ? cells[at + WIDE] : 0]) {
      if (!other || other === -1 || cell === -1) continue;
      if (cell > 0 && other > 0) {
        const apart = Math.abs(cell - other);
        sum += apart ? -apart * Math.min(4, Math.max(cell, other)) * 0.35 : cell * 0.8 + 1;
      } else if (boats && (cell > 0 || other > 0)) sum += 0.1 * Math.max(cell, other) * Math.max(0.5, 5 - waitsFor(Math.min(cell, other)));
    }
  }
  const x = where % WIDE, y = Math.floor(where / WIDE);
  if ((x === 0 || x === WIDE - 1) && (y === 0 || y === TALL - 1)) sum += big * 1.2;
  return sum + Math.min(open, 8) * 2.6 - (open < 2 ? 8 : 0);
}
// Without "boats", what a boat gives isn't seen coming.
const gain = ({ points, gifts, gift }, boats) => Math.sqrt(points + (boats ? gifts : 0)) * 0.25 + (boats ? gift : 0);

export const players = {
  // The usual one, but it fills a boat as soon as it can, or else holds back
  // until the gift is a large one or the sea is nearly full.
  eager: () => (run, ways, any) => {
    const now = ways.filter((each) => each.sails);
    return now.length ? now.sort((a, b) => b.gifts - a.gifts)[0].way : players.usual(true)(run, ways, any);
  },
  holder: () => (run, ways, any) => {
    const open = run.cells.filter((cell) => cell === 0).length, later = ways.filter((each) => !each.sails || each.gift >= run.largest * 2 || open <= 3);
    return players.usual(true)(run, later.length ? later : ways, any);
  },
  random: () => (run, ways, any) => ways[Math.floor(any() * ways.length)].way,
  corner: () => (run, ways) => [3, 2, 1, 0].find((way) => ways.some((each) => each.way === way)),
  beginner: (boats) => (run, ways, any) => {
    if (any() < 0.35) return ways[Math.floor(any() * ways.length)].way;
    return ways.map((each) => ({ ...each, is: each.merges * 3 + each.points * 0.02 + any() + (boats ? each.loads * 2 + each.gift * 0.5 : 0) })).sort((a, b) => b.is - a.is)[0].way;
  },
  usual: (boats) => (run, ways, any) => ways.map((each) => ({ way: each.way, is: gain(each, boats) + worth(each.cells, boats) + any() * 5 })).sort((a, b) => b.is - a.is)[0].way,
  expert: (boats) => (run, ways) => ways.map((each) => {
    const open = [];
    each.cells.forEach((cell, at) => { if (!cell) open.push(at); });
    const looks = Math.min(4, open.length);
    let sum = 0;
    for (let index = 0; index < looks; index++) {
      const cells = [...each.cells];
      cells[open[Math.floor(index * open.length / looks)]] = 1;
      let best = -60;
      for (let way = 0; way < 4; way++) { const then = outcome(cells, way); if (then) best = Math.max(best, gain(then, boats) + worth(then.cells, boats)); }
      sum += best;
    }
    return { way: each.way, is: gain(each, boats) + (looks ? sum / looks : -60) };
  }).sort((a, b) => b.is - a.is)[0].way,
};

export function choose(run, player, any) {
  const ways = [0, 1, 2, 3].map((way) => ({ way, ...outcome(run.cells, way) })).filter((each) => each.cells);
  return ways.length === 1 ? ways[0].way : player(run, ways, any);
}

export function play(seed, name = "usual boats", { until = Infinity, seen, lesson = 0 } = {}) {
  const [kind, boats] = name.split(" "), player = players[kind](boats === "boats"), any = chance(seed * 31 + 5), run = newRun(seed, lesson);
  while (!run.ended && run.moves.length < until) { step(run, choose(run, player, any)); seen?.(run); }
  return run;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [only, count] = process.argv.slice(2);
  for (const name of only ? [only] : ["random", "corner", "beginner", "beginner boats", "usual", "usual boats", "expert", "expert boats"]) {
    const runs = [], open = [], firstSent = [];
    let tight = 0, all = 0;
    for (let index = 0; index < Number(count ?? 100); index++) {
      let gone = 0;
      runs.push(play(1000 + index * 7919, name, { seen: (run) => {
        const part = Math.floor(run.moves.length / 50);
        (open[part] ??= []).push(run.cells.filter((cell) => cell === 0).length);
        all++;
        if (!run.ended && [0, 1, 2, 3].filter((way) => tide(run.cells, way)).length === 1) tight++;
        if (run.sent && !gone) firstSent.push(gone = run.moves.length);
      } }));
    }
    const of = (values, part) => [...values].sort((a, b) => a - b)[Math.floor(values.length * part)];
    const spread = (what) => [0.1, 0.5, 0.9].map((part) => of(runs.map(what), part)).join(" / ");
    const largest = {};
    for (const run of runs) largest[run.largest] = (largest[run.largest] ?? 0) + 1;
    console.log(`${name.padEnd(13)} ${runs.length} runs | moves ${spread((run) => run.moves.length)} | score ${spread((run) => run.score)} | boats sent ${spread((run) => run.sent)}, the first at move ${of(firstSent, 0.5)} | largest ${JSON.stringify(largest)}`);
    console.log(`              open places by 50 moves: ${open.slice(0, 10).map((each) => (each.reduce((a, b) => a + b) / each.length).toFixed(1)).join(" ")} | one way left: ${(100 * tight / all).toFixed(1)}% of moves | mean of logs ${Math.round(Math.exp(runs.reduce((sum, run) => sum + Math.log(run.score), 0) / runs.length))}`);
  }
}
