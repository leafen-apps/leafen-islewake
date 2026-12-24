import assert from "node:assert/strict";
import test from "node:test";
import { DOWN, LEFT, RIGHT, UP } from "../ui/rules.js";
import { directionOfKey, pushReader } from "../ui/input.js";

/** Plays points [x, y, time] and says what was told; the last lifts the finger unless told not to. */
function drag(points, { lift = true, tick } = {}) {
  const told = [], reader = pushReader({ push: (way) => told.push(["push", way]), follow: (way, far, look) => told.push(["follow", way, Math.round(far), Math.round(look * 100)]), release: () => told.push(["release"]) });
  reader.down(...points[0]);
  for (const point of points.slice(1)) reader.move(...point);
  if (tick) reader.tick(tick);
  if (lift) reader.up(points.at(-1)[2] + 5);
  return { told, pushes: told.filter(([what]) => what === "push").map(([, way]) => way), reader };
}
const line = (dx, dy, lasts, steps = 12) => Array.from({ length: steps + 1 }, (_, index) => [100 + dx * index / steps, 100 + dy * index / steps, index * lasts / steps]);

test("a quick push counts before the finger is lifted, in each direction", () => {
  for (const [dx, dy, way] of [[0, -40, UP], [40, 0, RIGHT], [0, 40, DOWN], [-40, 0, LEFT]]) assert.deepEqual(drag(line(dx, dy, 90), { lift: false }).pushes, [way]);
});
test("one touch is one push, however far it goes", () => assert.deepEqual(drag(line(300, 0, 200)).pushes, [RIGHT]));
test("a tap and a small move are nothing", () => {
  assert.deepEqual(drag([[100, 100, 0]]).pushes, []);
  assert.deepEqual(drag(line(7, 0, 100)).told, []);
  assert.deepEqual(drag(line(20, 0, 400)).pushes, []);
});
test("a short flick counts as it is lifted", () => assert.deepEqual(drag(line(16, 0, 30, 4)).pushes, [RIGHT]));
test("between two directions it waits", () => assert.deepEqual(drag(line(40, 38, 90)).pushes, []));
test("a slow push has room to look, and counts when lifted or further on", () => {
  const slow = drag(line(45, 0, 900), { lift: false });
  assert.deepEqual(slow.pushes, []);
  assert.equal(slow.told.at(-1)[3], 100);
  assert.deepEqual(drag(line(45, 0, 900)).pushes, [RIGHT]);
  assert.deepEqual(drag(line(60, 0, 900), { lift: false }).pushes, [RIGHT]);
});
test("a rest before the push doesn't make it slow", () => assert.deepEqual(drag([[100, 100, 0], [101, 100, 1500], [112, 100, 1510], [128, 100, 1525]], { lift: false }).pushes, [RIGHT]));
test("going back takes it back, and from there it can be pushed again", () => {
  const out = [...line(40, 0, 700), [130, 100, 760], [118, 100, 820]];
  assert.deepEqual(drag(out).pushes, []);
  assert.deepEqual(drag([...out, [130, 100, 840], [146, 100, 855]], { lift: false }).pushes, [RIGHT]);
});
test("going back past the start is no push the other way till it is far enough there", () => {
  const out = [...line(40, 0, 700), [100, 100, 760]];
  assert.deepEqual(drag([...out, [90, 100, 775]], { lift: false }).pushes, []);
  assert.deepEqual(drag([...out, [84, 100, 775], [70, 100, 785]], { lift: false }).pushes, [LEFT]);
});
test("looking ahead comes on while the finger rests", () => {
  const { told } = drag([[100, 100, 0], [115, 100, 20]], { lift: false, tick: 400 });
  assert.deepEqual(told.at(-1), ["follow", RIGHT, 7, 100]);
});
test("a touch taken away is nothing", () => {
  const { reader, told } = drag(line(45, 0, 900), { lift: false });
  reader.cancel();
  assert.deepEqual(told.at(-1), ["release"]);
  assert.ok(!told.some(([what]) => what === "push"));
});
test("keys go by where they are", () => {
  assert.equal(directionOfKey({ code: "KeyW", key: "ц" }), UP);
  assert.equal(directionOfKey({ code: "ArrowLeft", key: "ArrowLeft" }), LEFT);
  assert.equal(directionOfKey({ code: "KeyQ", key: "q" }), undefined);
});
