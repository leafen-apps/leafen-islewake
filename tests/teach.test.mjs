import assert from "node:assert/strict";
import test from "node:test";
import { DOWN, LEFT, RIGHT, UP, newRun, step } from "../ui/rules.js";
import { openTeacher } from "../ui/teach.js";

/** Plays a lesson with simple hands and writes down every line in the order it came. */
function lesson(number, seed, seen = [], moves = 260) {
  const learned = [], teacher = openTeacher({ seen, learn: (word) => learned.push(word) }), run = newRun(seed, number), lines = [];
  teacher.begin(run);
  const hear = (told) => { const key = told?.key; if (key && lines.at(-1)?.key !== key) lines.push({ key, move: run.moves.length }); return told; };
  hear(teacher.after(run, null));
  while (run.moves.length < moves && !run.ended) {
    let best = null;
    for (const way of [LEFT, DOWN, RIGHT, UP]) {
      const copy = { ...run, cells: [...run.cells] }, result = step(copy, way);
      if (!result) continue;
      const worth = result.sent.length * 50 + result.loads.length * 9 + result.merges.length * 2 + copy.cells.filter((cell) => cell === 0).length;
      if (!best || worth > best.worth) best = { way, worth };
    }
    hear(teacher.after(run, step(run, best.way)));
  }
  return { lines, learned, run };
}
const firstOf = (lines, key) => lines.findIndex((each) => each.key === key);

test("the first run: push, merge, the boat, and the last crate, one after another", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { lines, run } = lesson(1, seed);
    assert.deepEqual(lines.slice(0, 3).map((each) => each.key), ["hint.push", "hint.merge", "hint.boat"]);
    const last = firstOf(lines, "hint.last"), sent = firstOf(lines, "hint.sent");   // both crates of a small boat may come at once
    assert.ok(last === -1 || (last > 2 && last < sent));
    assert.ok(sent > 2);
    assert.ok(run.sent > 0);
    // Nothing of what comes in later runs is told of.
    assert.ok(lines.every(({ key }) => ["hint.push", "hint.merge", "hint.boat", "hint.last", "hint.sent", "hint.twelve"].includes(key)), JSON.stringify(lines));
  }
});
test("the first push is shown where it merges two", () => {
  const run = newRun(5, 1), { hand } = openTeacher({ seen: [], learn() {} }).after(run, null);
  assert.equal(step(run, hand.direction).merges.length, 1);
});
test("the second run: the wave, then the lane, and nothing else", () => {
  let whole = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { lines, learned } = lesson(2, seed);
    for (const key of ["hint.swell", "hint.swellSoon", "hint.ebb", "hint.ebbSoon"]) assert.equal(firstOf(lines, key), -1);
    if (firstOf(lines, "hint.lane") < 0) continue;
    whole++;
    assert.ok(firstOf(lines, "hint.washed") < firstOf(lines, "hint.lane"), JSON.stringify(lines));
    assert.ok(learned.includes("wash"));
  }
  assert.ok(whole > 30);
});
test("the third run tells of the ebb, then of the swell, each three moves ahead", () => {
  const { lines } = lesson(3, 7, ["wash", "lane"]);
  for (const name of ["ebb", "swell"]) {
    const soon = lines.find((each) => each.key === `hint.${name}Soon`), now = lines.find((each) => each.key === `hint.${name}`);
    assert.ok(now.move - soon.move >= 1 && now.move - soon.move <= 3);
  }
  assert.ok(firstOf(lines, "hint.ebb") < firstOf(lines, "hint.swellSoon"));
});
test("what was learned isn't told again", () => {
  const { lines } = lesson(0, 7, ["wash", "lane", "ebb", "swell", "tight", "ahead", "twelve"]);
  assert.deepEqual(lines, []);
});
