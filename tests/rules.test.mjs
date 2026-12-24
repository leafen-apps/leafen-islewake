// The rules, and the recorded runs that worker/rules.go is held to as well.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DOUBLE, DOWN, EBB, FIRST_WEATHER, GIFT, GIFT_TOP, KINDS, LANE, LANE_FIRST, LEFT, MERGED_FIRST, MOST_MOVES, NEXT_WEATHER, PLACES, POINTS, RIGHT, ROCK, SWELL, TOP, UP,
  boatsAtOnce, forecast, isBoat, lasts, learned, neighbours, newRun, replay, roomFor, roomOf, step, tide, waitsFor,
} from "../ui/rules.js";
import { play } from "./players.mjs";
import { outcome } from "./record.mjs";

const recorded = JSON.parse(readFileSync(new URL("runs.json", import.meta.url)));
const boat = (room, waits = room) => -(room * 16 + waits);
/** A sea by its rows, and a run in the middle on it, far from any weather or boat. */
const sea = (...rows) => rows.flat();
const none = [0, 0, 0, 0];
const on = (cells, more = {}) => ({ ...newRun(1), cells, comingIn: 1000, nextBoat: 1000, ...more });
/** The sea without what came new. */
const settled = (run, { fresh, came }) => run.cells.map((cell, at) => (fresh.includes(at) || at === came ? 0 : cell));

test("the recorded runs come out the same", () => {
  assert.ok(recorded.length >= 14);
  assert.deepEqual([...new Set(recorded.map(({ lesson }) => lesson))].sort(), [0, 1, 2, 3]);
  for (const { name, seed, lesson, moves, out } of recorded) assert.deepEqual(outcome(replay(seed, moves, lesson)), out, name);
  assert.ok(recorded.some(({ out }) => out.weathers > DOUBLE) && recorded.some(({ out }) => out.largest >= 13) && recorded.some(({ seed }) => seed === 4294967295));
});

test("everything slides, and two alike merge once a move, the first ones the tide comes to", () => {
  const row = (cells, way) => tide(sea(cells, none, none, none, none), way)?.cells.slice(0, 4) ?? null;
  assert.deepEqual(row([0, 1, 0, 2], LEFT), [1, 2, 0, 0]);
  assert.deepEqual(row([0, 1, 0, 2], RIGHT), [0, 0, 1, 2]);
  assert.deepEqual(row([1, 1, 1, 1], LEFT), [2, 2, 0, 0]);
  assert.deepEqual(row([1, 1, 2, 0], LEFT), [2, 2, 0, 0]);
  assert.deepEqual(row([1, 1, 1, 0], RIGHT), [0, 0, 1, 2]);
  assert.equal(row([1, 2, 1, 2], LEFT), null);
  const { cells, merges } = tide(sea([3, 0, 0, 0], none, [3, 0, 0, 0], none, [1, 0, 0, 0]), DOWN);
  assert.deepEqual([cells[12], cells[16], merges], [4, 1, [12]]);
  assert.equal(tide(sea([3, 0, 0, 0], none, none, none, none), UP), null);
});

test("a move that moves nothing isn't one", () => {
  const run = on(sea([1, 0, 0, 0], none, none, none, none));
  assert.equal(step(run, LEFT), null);
  assert.deepEqual([run.moves, run.score], ["", 0]);
  assert.ok(step(run, RIGHT));
  assert.equal(run.moves, "1");
});

test("a merge is worth its points, and one new island comes a move", () => {
  const run = on(sea([4, 4, 0, 0], [2, 2, 0, 0], none, none, none)), was = step(run, LEFT);
  assert.equal(was.points, POINTS[5] + POINTS[3]);
  assert.deepEqual([run.score, run.merged, run.largest, was.fresh.length, was.came], [was.points, 2, 5, 1, -1]);
});

test("two of the top rise and leave their place open", () => {
  const run = on(sea([TOP, TOP, 0, 0], none, none, none, none)), was = step(run, LEFT);
  assert.equal(was.points, POINTS[TOP + 1]);
  assert.ok(settled(run, was).every((cell) => cell === 0));
});

test("boats slide, never merge, and take a crate from each island that grew beside them", () => {
  assert.deepEqual(tide(sea([0, boat(2), 0, boat(2)], none, none, none, none), LEFT).cells.slice(0, 4), [boat(2), boat(2), 0, 0]);
  const run = on(sea([5, 5, boat(4), 0], none, none, none, none)), was = step(run, LEFT);
  assert.deepEqual(was.loads, [{ from: 0, to: 1 }]);
  assert.deepEqual([roomOf(run.cells[1]), waitsFor(run.cells[1]), was.sent.length], [4, 3, 0]);
  // Two at once, from two sides.
  const two = on(sea([5, 5, 0, 0], [boat(4), 0, 0, 0], [6, 6, 0, 0], none, none)), then = step(two, LEFT);
  assert.equal(then.loads.length, 2);
  assert.equal(waitsFor(two.cells[4]), 2);
});

test("a full boat sails: islands beside it grow, small ones elsewhere wash away", () => {
  const run = on(sea([5, 5, 0, 0], [boat(2, 1), 1, 0, 0], [3, 7, 0, 0], [4, 2, 0, 0], none)), was = step(run, LEFT);
  const worth = (POINTS[7] + POINTS[2] + POINTS[4]) * GIFT;
  assert.deepEqual(was.sent, [{ at: 4, room: 2, gifts: [{ at: 0, level: 7 }, { at: 5, level: 2 }, { at: 8, level: 4 }], worth }]);
  assert.deepEqual([run.sent, run.boats, run.bestBoat, was.points], [1, worth, worth, POINTS[6] + worth]);
  // What it made grow stays, even a small one; the 2 further off goes, the 4 and the 7 stay.
  assert.deepEqual([was.washed, run.washed], [[13], 1]);
  assert.deepEqual(settled(run, was), sea([7, 0, 0, 0], [0, 2, 0, 0], [4, 7, 0, 0], [4, 0, 0, 0], none));
});

test("a boat makes islands grow up to the level past which only two alike do", () => {
  const run = on(sea([5, 5, 0, 0], [boat(2, 1), GIFT_TOP, 0, 0], [GIFT_TOP - 1, 0, 0, 0], none, none)), was = step(run, LEFT);
  assert.deepEqual(was.sent[0].gifts.map(({ at, level }) => [at, level]), [[0, 7], [8, GIFT_TOP]]);
  assert.equal(run.cells[5], GIFT_TOP);
});

test("boats come when due, with more room each, and only so many at once", () => {
  assert.deepEqual([0, 1, 2, 3, 9].map(roomFor), [2, 3, 4, 5, 5]);
  assert.deepEqual([[0, 0], [4, 0], [10, 0], [0, LANE], [10, LANE | SWELL], [4, SWELL]].map((each) => boatsAtOnce(...each)), [1, 2, 3, 2, 4, 2]);
  const run = on(sea([5, 0, 0, 0], none, none, none, none), { nextBoat: 1 }), was = step(run, RIGHT);
  assert.deepEqual([run.cells[was.came], was.fresh.length], [boat(2), 0]);
  const full = on(sea([5, boat(3), 0, 0], none, none, none, none), { nextBoat: 1 }), then = step(full, RIGHT);
  assert.deepEqual([then.came, full.nextBoat], [-1, 1]);
});

test("a rock stops what slides, and stays", () => {
  assert.deepEqual(tide(sea([0, ROCK, 0, 2], none, none, none, none), LEFT).cells.slice(0, 4), [0, ROCK, 2, 0]);
  assert.deepEqual(tide(sea([2, ROCK, 2, 0], none, none, none, none), RIGHT).cells.slice(0, 4), [2, ROCK, 0, 2]);
  assert.equal(tide(sea([2, ROCK, 2, 0], none, none, none, none), LEFT), null);
});

test("weather comes as told, lasts, and goes: rocks, two islands a move, small boats", () => {
  const start = (coming) => on(sea([5, 0, 0, 0], none, none, none, none), { coming, comingIn: 1, weathers: 0 });
  const back = (run) => step(run, run.moves.length % 2 ? LEFT : RIGHT) ?? step(run, DOWN) ?? step(run, UP);
  const ebb = start(EBB), was = back(ebb);
  assert.deepEqual([was.turned, was.rocks.length, ebb.cells.filter((cell) => cell === ROCK).length], [{ from: 0, to: EBB }, 2, 2]);
  let last;
  for (let index = 0; index < lasts(EBB, 0); index++) last = back(ebb);
  assert.deepEqual([last.turned, ebb.weather, ebb.cells.includes(ROCK), ebb.comingIn], [{ from: EBB, to: 0 }, 0, false, NEXT_WEATHER]);
  const swell = start(SWELL);
  assert.equal(back(swell).fresh.length, 2);
  assert.equal(back(swell).fresh.length, 2);
  const lane = start(LANE), first = back(lane);
  assert.deepEqual([lane.cells[first.came], first.turned.to], [boat(2), LANE]);
  assert.deepEqual([[SWELL, 0], [SWELL, 30], [EBB, 3], [LANE, 3], [EBB | SWELL, 7], [EBB | LANE, 7]].map((each) => lasts(...each)), [14, 60, 8, 8, 16, 8]);
});

test("the forecast is the weather that comes, however the seed is played", () => {
  for (const seed of [1, 42, 3000000019, 4294967295]) {
    const told = forecast(seed, 9), seen = [];
    play(seed, "usual boats", { seen: (run) => { if (run.weather && run.weathers > seen.length) seen.push(run.weather); } });
    assert.ok(seen.length >= 2);
    assert.deepEqual(seen.slice(0, 9), told.slice(0, seen.length));
    told.forEach((each, index) => {
      assert.ok(index < DOUBLE ? KINDS.includes(each) : [3, 5, 6].includes(each));
      if (index) assert.notEqual(each, told[index - 1]);
    });
  }
  assert.equal(newRun(5).comingIn, FIRST_WEATHER);
});

test("the first lesson: no weather, no wake, the boat after some merges, and no end before one sailed", () => {
  const run = newRun(9, 1);
  assert.deepEqual([run.cells.filter(Boolean).length, run.comingIn], [3, 0]);
  assert.ok([UP, RIGHT, DOWN, LEFT].some((way) => tide(run.cells, way).merges.length));
  const all = play(9, "usual boats", { lesson: 1, seen: (now) => { if (now.merged < MERGED_FIRST) assert.ok(!now.cells.some(isBoat)); assert.ok(now.cells.filter(isBoat).length <= 1); } });
  assert.deepEqual([all.weathers, all.washed, learned(all)], [0, 0, true]);
  // A wave makes room where nothing would move: this one was played to fill the sea.
  const { seed, moves } = recorded.find(({ name }) => name.includes("wave")), again = newRun(seed, 1);
  let waves = 0;
  for (const move of moves) {
    const was = step(again, Number(move));
    if (!was.rescued.length) continue;
    waves++;
    assert.ok(was.rescued.every((at) => again.cells[at] === 0));
    assert.ok(!again.ended);
  }
  assert.ok(waves > 0);
});

test("the second lesson has sea lanes, the third the ebb and then the swell", () => {
  const second = newRun(9, 2), seen = [];
  assert.deepEqual([second.coming, second.comingIn], [LANE, LANE_FIRST]);
  play(12, "usual boats", { lesson: 2, seen: (run) => { if (run.weather && run.weathers > seen.length) seen.push(run.weather); } });
  assert.ok(seen.length && seen.every((each) => each === LANE));
  for (const seed of [1, 2, 3, 4, 5]) {
    const kinds = [];
    play(seed, "usual boats", { lesson: 3, seen: (run) => { if (run.weather && run.weathers > kinds.length) kinds.push(run.weather); } });
    assert.deepEqual(kinds.slice(0, 2), [EBB, SWELL]);
  }
});

test("a lesson ends well once it was learned, with a boat that sails", () => {
  for (const [lesson, most] of [[1, 90], [2, 80], [3, 110]]) for (let seed = 1; seed <= 25; seed++) {
    let sent = 0;
    const run = play(seed, "beginner boats", { lesson, seen: (now) => { if (!now.ended) sent = now.sent; } });
    assert.ok(run.ended);
    if (!run.done) continue;
    assert.ok(learned(run) && run.sent > sent && run.moves.length < most * 2, `${lesson} ${seed} ${run.moves.length}`);
    assert.equal(step(run, UP), null);
  }
});

test("what a lesson takes to be learned", () => {
  const run = (lesson, more) => learned({ lesson, sent: 0, washed: 0, weathers: 0, weather: 0, ...more });
  assert.deepEqual([run(1), run(1, { sent: 1 })], [false, true]);
  assert.deepEqual([run(2, { washed: 1, weathers: 1, weather: LANE }), run(2, { weathers: 1 }), run(2, { washed: 1, weathers: 1 })], [false, false, true]);
  assert.deepEqual([run(3, { weathers: 2, weather: SWELL }), run(3, { weathers: 2 })], [false, true]);
});

test("a run ends where nothing would move, and at the most moves; replay refuses the rest", () => {
  const { seed, moves, lesson } = recorded.find(({ out, lesson }) => out.ended && !lesson), run = replay(seed, moves, lesson);
  assert.ok([UP, RIGHT, DOWN, LEFT].every((way) => !tide(run.cells, way)));
  for (const way of "0123") assert.equal(replay(seed, moves + way, lesson), null);
  assert.equal(replay(seed, "4", lesson), null);
  assert.equal(replay(seed, "x", lesson), null);
  const long = on(sea([1, 0, 0, 0], none, none, none, none), { moves: "0".repeat(MOST_MOVES - 1) });
  step(long, RIGHT);
  assert.ok(long.ended);
  assert.equal(neighbours(0).length + neighbours(PLACES - 1).length + neighbours(5).length, 8);
});
