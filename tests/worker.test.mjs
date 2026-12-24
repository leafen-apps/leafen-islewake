// The built worker, with tests/host.mjs around it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MOST_MOVES, forecast, learned, replay } from "../ui/rules.js";
import { manifest, openHost } from "./host.mjs";
import { play } from "./players.mjs";

const recorded = JSON.parse(readFileSync(new URL("runs.json", import.meta.url)));
const people = Object.fromEntries(["dana", "min", ...Array.from({ length: 12 }, (_, index) => `p${index}`)].map((id) => [id, id.toUpperCase()]));
const WEDNESDAY = "2026-12-23T09:00:00Z";
const start = async (options) => {
  const host = await openHost({ people, now: WEDNESDAY, ...options });
  const does = async (action, input = {}, person = "dana") => { const answer = await host.run(action, input, person); assert.ok(answer.ok, answer.message); return answer.output; };
  const refuses = async (...asked) => { const answer = await host.run(...asked); assert.equal(answer.ok, false, JSON.stringify(asked).slice(0, 100)); return answer.message; };
  const count = (table) => host.data.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
  let made = 0;
  /** A ticket with a seed of the test's choosing. */
  const ticket = (seed, person = "dana") => { const name = `t${++made}`; host.data.prepare("INSERT INTO tickets (ticket, person, seed) VALUES (?, ?, ?)").run(name, person, seed); return name; };
  /** Plays a ticket for so many moves and finishes it. */
  const plays = async ({ person = "dana", seed = 42, until = 30, lesson = 0, screen = "" } = {}) => {
    const run = play(seed, "usual boats", { until, lesson }), name = ticket(seed, person);
    return { run, ticket: name, ...await does("finish", { screen, ticket: name, lesson, moves: run.moves }, person) };
  };
  return { ...host, does, refuses, count, ticket, plays };
};
const line = (seed, until, lesson = 0) => play(seed, "usual boats", { until, lesson }).moves;
const shown = (run) => ({ score: run.score, largest: run.largest, lesson: run.lesson });
/** A line that parts from the end of another after all but its last moves. */
const parting = (seed, moves, more = 6) => {
  let other = moves.slice(0, -1);
  for (const way of "0123") if (way !== moves.at(-1) && replay(seed, other + way)) { other += way; break; }
  assert.ok(other.length === moves.length);
  for (let index = 0; index < more; index++) other += [..."0123"].find((way) => replay(seed, other + way));
  return other;
};

test("the recorded runs come out the same in the worker", async () => {
  const { does, ticket } = await start();
  await does("open");
  for (const { name, seed, lesson, moves, out } of recorded.filter((each) => each.moves)) {
    const { kept, result, records } = await does("finish", { ticket: ticket(seed), lesson, moves });
    assert.ok(kept, name);
    const { score, largest, sent, boats, bestBoat } = result;
    assert.deepEqual({ score, largest, sent, boats, bestBoat, learned: result.learned }, { score: out.score, largest: out.largest, sent: out.sent, boats: out.boats, bestBoat: out.bestBoat, learned: lesson > 0 && out.learned }, name);
    assert.deepEqual(records.last[0], { score, largest, lesson }, name);
  }
});

test("someone new opens with five tickets, the first lesson and nothing else", async () => {
  const { does, data } = await start();
  const { screen, tickets, run, sea, records } = await does("open");
  assert.ok(screen);
  assert.equal(new Set(tickets.map((each) => each.ticket)).size, 5);
  assert.ok(tickets.every(({ seed }) => Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32));
  const { seed } = data.prepare("SELECT seed FROM days WHERE day = '2026-12-23'").get();
  assert.deepEqual({ run, sea, records }, { run: null, sea: null, records: {
    best: 0, runs: 0, last: [], median: 0, nameless: false, largest: 0, sent: 0, bestBoat: 0, lesson: 1, seen: [], sound: false, night: "",
    week: [], mine: null, lastWeek: 0,
    today: { day: "2026-12-23", weathers: forecast(seed), state: "open", score: 0, largest: 0, left: 15 * 3600, of: 0, ranking: [], mine: null },
    yesterday: { first: null, mine: null, going: false }, isles: [0, 0, 0, 0, 0, 0, 0], elsewhere: false,
  } });
});

test("an account is needed, and input of the right shape", async () => {
  const { refuses } = await start();
  for (const action of manifest.actions) await refuses(action, {}, null);
  await refuses("save", { screen: 5 });
  await refuses("list", {});
});

test("at most fifty tickets are kept of a person", async () => {
  const { does, count } = await start();
  for (let index = 0; index < 13; index++) await does("open");
  assert.equal(count("tickets"), 50);
});

test("a run in the middle is kept, and goes on at the next opening, on any device", async () => {
  const { does, data } = await start();
  const { screen, tickets: [one] } = await does("open");
  const moves = line(one.seed, 40);
  assert.deepEqual(await does("save", { screen, ticket: one.ticket, lesson: 0, moves: moves.slice(0, 10) }), { ok: true });
  assert.deepEqual(await does("save", { screen, ticket: one.ticket, lesson: 0, moves }), { ok: true });
  assert.deepEqual((await does("open")).run, { ...one, lesson: 0, moves, day: "" });
  assert.equal((await does("open", {}, "min")).run, null);
  assert.equal(data.prepare("SELECT count(*) AS n FROM results").get().n, 0);
});

test("save refuses moves that don't replay, and tickets of nobody or of another", async () => {
  const { does, refuses, ticket, count } = await start();
  const { screen, tickets: [one] } = await does("open");
  const moves = line(one.seed, 10), save = (more) => refuses("save", { screen, ticket: one.ticket, lesson: 0, moves, ...more });
  await save({ moves: moves + "9" });
  await save({ moves: "0".repeat(MOST_MOVES + 1) });
  await save({ moves: 7 });
  await save({ moves: undefined });
  await save({ lesson: 4 });
  await save({ lesson: -1 });
  await save({ ticket: "made-up" });
  await save({ ticket: ticket(5, "min") });
  assert.equal(count("going"), 0);
  // A ticket is played in one lesson from its beginning to its end.
  assert.ok((await does("save", { screen, ticket: one.ticket, lesson: 0, moves })).ok);
  await save({ lesson: 3, moves: "" });
});

test("only the screen opened last can save; the other hears so", async () => {
  const { does, count } = await start();
  const first = await does("open"), second = await does("open");
  const save = ({ screen, tickets: [one] }) => does("save", { screen, ticket: one.ticket, lesson: 0, moves: line(one.seed, 5) });
  assert.deepEqual(await save(first), { stopped: "elsewhere" });
  assert.deepEqual(await save({ ...first, screen: "" }), { stopped: "elsewhere" });
  assert.equal(count("going"), 0);
  assert.deepEqual(await save(second), { ok: true });
  assert.equal((await does("look", { screen: first.screen })).records.elsewhere, true);
  assert.equal((await does("look", { screen: second.screen })).records.elsewhere, false);
  assert.equal((await does("look")).records.elsewhere, false);
});

test("a screen opened while another saves stops that save", async () => {
  let opened = false;
  const { does, count } = await start({ watch: (asked, data) => {
    if (opened && asked.kind === "batch") { data.exec("UPDATE players SET screen = 'later'"); opened = false; }
  } });
  const { screen, tickets: [one] } = await does("open");
  opened = true;
  assert.deepEqual(await does("save", { screen, ticket: one.ticket, lesson: 0, moves: line(one.seed, 5) }), { stopped: "elsewhere" });
  assert.equal(count("going"), 0);
});

test("saving another run keeps the one before as far as it came", async () => {
  const { does, ticket, count } = await start();
  const { screen } = await does("open");
  const save = (ticket, moves) => does("save", { screen, ticket, lesson: 0, moves });
  const [empty, one, two] = [ticket(1), ticket(42), ticket(43)];
  await save(empty, "");
  await save(one, line(42, 30));
  assert.equal(count("results"), 0);                          // nothing was played of the first
  await save(two, line(43, 12));
  const { records } = await does("look"), run = replay(42, line(42, 30));
  assert.deepEqual([records.runs, records.last, records.best, records.sent, records.mine.score], [1, [shown(run)], run.score, run.sent, run.score]);
  assert.equal((await does("open")).run.ticket, two);
  // It can still go on, and its one row with it.
  assert.deepEqual(await does("save", { screen: (await does("open")).screen, ticket: one, lesson: 0, moves: line(42, 60) }), { ok: true });
  assert.equal((await does("look")).records.runs, 2);
});

test("a finished run is kept, with its result and a new ticket", async () => {
  const { does, ticket } = await start();
  const { screen } = await does("open");
  const run = play(42), name = ticket(42);
  await does("save", { screen, ticket: name, lesson: 0, moves: run.moves.slice(0, 50) });
  const { kept, records, tickets, result } = await does("finish", { screen, ticket: name, lesson: 0, moves: run.moves });
  assert.ok(kept);
  assert.equal(tickets.length, 1);
  assert.deepEqual(result, { score: run.score, largest: run.largest, sent: run.sent, boats: run.boats, bestBoat: run.bestBoat, newBest: true, before: 0, place: 1, learned: false });
  assert.deepEqual([records.best, records.runs, records.median, records.largest, records.sent, records.bestBoat], [run.score, 1, run.score, run.largest, run.sent, run.bestBoat]);
  assert.deepEqual([records.week, records.mine], [[{ place: 1, name: "DANA", score: run.score, mine: true }], { place: 1, name: "DANA", score: run.score, mine: true }]);
  assert.equal((await does("open")).run, null);
  // A save that was on its way comes too late.
  const now = await does("open");
  assert.deepEqual(await does("save", { screen: now.screen, ticket: name, lesson: 0, moves: run.moves.slice(0, 60) }), { stopped: "over" });
  // A lower one is no new best, and knows the one before.
  const next = await does("finish", { screen, ticket: ticket(43), lesson: 0, moves: line(43, 20) });
  assert.deepEqual([next.result.newBest, next.result.before, next.records.best], [false, run.score, run.score]);
});

test("finish keeps nothing of moves no run can have, or of another's ticket", async () => {
  const { does, ticket, count } = await start();
  const { screen } = await does("open");
  const name = ticket(42), over = play(42).moves;
  const no = async (more, person) => {
    const { kept, records, tickets, result } = await does("finish", { screen, ticket: name, lesson: 0, moves: line(42, 20), ...more }, person);
    assert.deepEqual([kept, records.runs, tickets, result], [false, 0, [], null], JSON.stringify(more).slice(0, 80));
  };
  await no({ moves: "4" });
  await no({ moves: "01x" });
  await no({ moves: over + "0" });
  await no({ moves: "01".repeat(MOST_MOVES) });
  await no({ moves: null });
  await no({ moves: ["0"] });
  await no({ lesson: 9 });
  await no({ ticket: "made-up" });
  await no({ ticket: undefined, score: 99999 });
  await no({}, "min");
  assert.equal(count("results") + count("weeks"), 0);
  // A score beside a run isn't read.
  const { result } = await does("finish", { screen, ticket: name, lesson: 0, moves: line(42, 20), score: 999999, seed: 1 });
  assert.equal(result.score, replay(42, line(42, 20)).score);
});

test("finishing without a move counts nothing", async () => {
  const { does, ticket, count } = await start();
  const { screen } = await does("open"), name = ticket(42);
  await does("save", { screen, ticket: name, lesson: 0, moves: "" });
  const { kept, records, result } = await does("finish", { screen, ticket: name, lesson: 0, moves: "" });
  assert.deepEqual([kept, records.runs, result.score, result.place, count("going"), count("results")], [true, 0, 0, 0, 0, 0]);
});

test("one result a ticket: a higher score replaces it, the same or a lower one changes nothing", async () => {
  const { does, ticket, count } = await start();
  const { screen } = await does("open"), name = ticket(42);
  const finish = (moves) => does("finish", { screen, ticket: name, lesson: 0, moves });
  const some = replay(42, line(42, 60)), all = play(42);
  await finish(some.moves);
  await does("finish", { screen, ticket: ticket(43), lesson: 0, moves: line(43, 20) });
  const before = (await does("look")).records;
  for (const moves of [some.moves, line(42, 30)]) {
    const again = await finish(moves);
    assert.deepEqual([again.kept, again.records, again.result.newBest], [true, before, false]);
  }
  const { records, result } = await finish(all.moves), other = replay(43, line(43, 20));
  assert.deepEqual([records.runs, records.best, records.sent, records.mine.score], [2, all.score, all.sent + other.sent, all.score]);
  assert.deepEqual(records.last, [shown(all), shown(other)]);       // it is the newest now
  assert.deepEqual([result.newBest, result.before], [true, some.score]);
  assert.equal(count("results"), 2);
  // In another lesson it isn't the same run.
  assert.equal((await does("finish", { screen, ticket: name, lesson: 1, moves: "" })).kept, false);
});

test("the same run sent twice at once counts once", async () => {
  let once;
  const { does, ticket, data } = await start({ watch: (asked) => { if (asked.kind === "batch") { const now = once; once = null; now?.(); } } });
  const { screen } = await does("open"), name = ticket(42), moves = line(42, 30), run = replay(42, moves);
  // The other one is kept between what this one read and what it writes.
  once = () => {
    data.prepare("INSERT INTO results (ticket, person, seed, lesson, day, ended, score, largest, sent, boats, best_boat) VALUES (?, 'dana', 42, 0, '', 0, ?, ?, ?, ?, ?)").run(name, run.score, run.largest, run.sent, run.boats, run.bestBoat);
    data.prepare("UPDATE players SET runs = 1, best = ?").run(run.score);
  };
  const { kept, records } = await does("finish", { screen, ticket: name, lesson: 0, moves });
  assert.deepEqual([kept, records.runs, records.last.length], [true, 1, 1]);
});

test("a stopped screen's result leaves alone the run that goes on elsewhere", async () => {
  const { does, ticket } = await start();
  const first = await does("open"), name = ticket(42), shared = line(42, 20);
  await does("save", { screen: first.screen, ticket: name, lesson: 0, moves: shared });
  const second = await does("open");
  const on = line(42, 40), away = play(42).moves;
  // The second screen plays its own way; the first ends its line, cut off.
  const own = parting(42, on);
  assert.deepEqual(await does("save", { screen: second.screen, ticket: name, lesson: 0, moves: own }), { ok: true });
  const { kept, records } = await does("finish", { screen: first.screen, ticket: name, lesson: 0, moves: away });
  assert.deepEqual([kept, records.runs, records.best], [true, 1, replay(42, away).score]);
  assert.equal((await does("open")).run.moves, own);
  const third = await does("open");
  assert.deepEqual(await does("save", { screen: third.screen, ticket: name, lesson: 0, moves: own }), { ok: true });
  // Its end takes it away, and adds no second row.
  const last = await does("finish", { screen: third.screen, ticket: name, lesson: 0, moves: own });
  assert.deepEqual([last.kept, last.records.runs, last.records.best], [true, 1, replay(42, away).score]);
  assert.equal((await does("open")).run, null);
});

test("a result as far as a run came doesn't end it", async () => {
  const { does, ticket } = await start();
  const { screen } = await does("open"), name = ticket(42);
  await does("finish", { screen, ticket: name, lesson: 0, moves: line(42, 30) });
  assert.deepEqual(await does("save", { screen, ticket: name, lesson: 0, moves: line(42, 50) }), { ok: true });
});

test("the last ten, fifty kept, and the median without lessons", async () => {
  const { does, plays, count } = await start();
  await does("open");
  const scores = [];
  for (let index = 0; index < 52; index++) scores.unshift((await plays({ seed: 100 + index, until: 10 + index })).run.score);
  await plays({ lesson: 1, until: 40 });
  const { records } = await does("look");
  assert.deepEqual([records.runs, records.last.length, records.last[0].lesson, count("results")], [53, 10, 1, 50]);
  assert.deepEqual(records.last.slice(1).map((each) => each.score), scores.slice(0, 9));
  const ten = scores.slice(0, 10).sort((a, b) => a - b);
  assert.equal(records.median, Math.floor((ten[4] + ten[5]) / 2));
  assert.equal(records.best, Math.max(...scores));
});

test("lessons go one on where they were learned, and stay out of best, week and median", async () => {
  const { does, plays } = await start();
  await does("open");
  let done = await plays({ lesson: 1, until: 3 });
  assert.deepEqual([done.result.learned, done.records.lesson], [false, 1]);
  // Another lesson than the one that is next moves nothing on.
  done = await plays({ lesson: 3, until: 100 });
  assert.deepEqual([done.result.learned, done.records.lesson], [true, 1]);
  for (const [lesson, next] of [[1, 2], [2, 3], [3, 0]]) {
    done = await plays({ lesson, until: Infinity });
    assert.ok(learned(done.run));
    assert.deepEqual([done.result.learned, done.records.lesson, done.result.newBest, done.result.place], [true, next, false, 0]);
  }
  const { records } = done;
  assert.deepEqual([records.best, records.week, records.mine, records.median, records.runs, records.last.length], [0, [], null, 0, 5, 5]);
  assert.ok(records.largest > 1 && records.sent > 0 && records.bestBoat > 0);
});

test("a lesson learned in a move worth nothing goes on, though the result stays as it was", async () => {
  const { does, ticket } = await start();
  await does("open");
  // The first seed whose swell passes with such a move.
  let seed = 0, at = 0, moves;
  for (; !at; seed++) {
    moves = line(seed, 60, 3);
    const passed = [...moves].findIndex((_, index) => learned(replay(seed, moves.slice(0, index + 1), 3))) + 1;
    if (passed && replay(seed, moves.slice(0, passed), 3).score === replay(seed, moves.slice(0, passed - 1), 3).score) at = passed;
  }
  const name = ticket(--seed), finish = (until) => does("finish", { ticket: name, lesson: 3, moves: moves.slice(0, until) });
  await does("set", { lesson: 1 });
  await does("open");
  assert.equal((await finish(at - 1)).result.learned, false);
  const { result, records } = await finish(at);
  assert.deepEqual([result.learned, records.lesson, records.runs], [true, 1, 1]);
  const second = ticket(seed), again = (until) => does("finish", { ticket: second, lesson: 3, moves: moves.slice(0, until) });
  // Where the third is the one that is next, that ends the lessons.
  for (const lesson of [1, 2]) await does("finish", { ticket: ticket(12), lesson, moves: play(12, "usual boats", { lesson }).moves });
  assert.equal((await again(at - 1)).records.lesson, 3);
  assert.equal((await again(at)).records.lesson, 0);
});

test("a run another took the place of teaches its lesson too", async () => {
  const { does, ticket } = await start();
  const { screen } = await does("open");
  await does("save", { screen, ticket: ticket(11), lesson: 1, moves: line(11, 60, 1) });
  await does("save", { screen, ticket: ticket(12), lesson: 2, moves: "" });
  assert.equal((await does("look")).records.lesson, 2);
});

test("the week's ranking: the first ten, one's own place, shared places, and no ID", async () => {
  const { does, plays, data } = await start();
  for (let index = 0; index < 12; index++) { await does("open", {}, `p${index}`); await plays({ person: `p${index}` }); }
  data.exec("UPDATE weeks SET score = 100 - CAST(substr(person, 2) AS INTEGER)");
  data.exec("UPDATE weeks SET score = 99 WHERE person = 'p2'");
  await does("open", {}, "min");
  await plays({ person: "min", until: 12 });
  data.exec("UPDATE weeks SET score = 1 WHERE person = 'min'");
  const { week, mine } = (await does("look", {}, "min")).records;
  assert.deepEqual(week.map(({ place }) => place), [1, 2, 2, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(mine, { place: 13, name: "MIN", score: 1, mine: true });
  assert.deepEqual(Object.keys(week[0]).sort(), ["mine", "name", "place", "score"]);
  assert.ok(!/"p\d/.test(JSON.stringify(week)));
});

test("a name can be left out everywhere, and put back", async () => {
  const { does, plays } = await start();
  const { screen } = await does("open");
  await plays();
  const { sea } = await does("sea", { screen });
  await does("finish", { screen, ticket: sea.ticket, lesson: 0, moves: line(sea.seed, 30) });
  const names = async () => { const { week, today } = (await does("look", {}, "min")).records; return [week[0].name, today.ranking[0].name]; };
  assert.deepEqual(await names(), ["DANA", "DANA"]);
  assert.ok((await does("set", { nameless: true })).records.nameless);
  assert.deepEqual(await names(), ["", ""]);
  await does("set", { nameless: false });
  assert.deepEqual(await names(), ["DANA", "DANA"]);
});

test("a new week begins anew; last week's own score is told, and older ones go", async () => {
  const { does, plays, at, data, count } = await start();
  await does("open");
  const { run, ticket } = await plays({ until: 40 });
  at("2026-12-27T23:59:59Z");
  assert.equal((await does("look")).records.mine.score, run.score);
  at("2026-12-28T00:00:00Z");
  const { records } = await does("look");
  assert.deepEqual([records.week, records.mine, records.lastWeek, records.best], [[], null, run.score, run.score]);
  // Raised now, it goes in this week, and the last one's stays.
  const more = replay(42, line(42, 90)), raised = await does("finish", { ticket, lesson: 0, moves: more.moves });
  assert.deepEqual([raised.records.mine.score, raised.records.lastWeek, raised.records.runs], [more.score, run.score, 1]);
  at("2027-01-05T10:00:00Z");
  await plays({ until: 12 });
  assert.equal(count("weeks"), 2);
  assert.deepEqual(data.prepare("SELECT week FROM weeks ORDER BY week").all().map(({ week }) => week), ["2026-12-28", "2027-01-04"]);
});

test("today's sea: one a day, the same for all, beside the ordinary run", async () => {
  const { does, ticket } = await start();
  const { screen } = await does("open"), other = await does("open", {}, "min");
  const own = ticket(42);
  await does("save", { screen, ticket: own, lesson: 0, moves: line(42, 20) });
  const { sea, records } = await does("sea", { screen });
  assert.deepEqual([sea.lesson, sea.moves, sea.day, records.today.state], [0, "", "2026-12-23", "going"]);
  assert.deepEqual(records.today.weathers, forecast(sea.seed));
  assert.deepEqual((await does("sea", { screen })).sea, sea);
  const theirs = (await does("sea", { screen: other.screen }, "min")).sea;
  assert.equal(theirs.seed, sea.seed);
  assert.notEqual(theirs.ticket, sea.ticket);
  const moves = line(sea.seed, 30);
  assert.deepEqual(await does("save", { screen, ticket: sea.ticket, lesson: 0, moves }), { ok: true });
  const now = await does("open");
  assert.deepEqual([now.run.ticket, now.sea], [own, { ...sea, moves }]);
  const run = replay(sea.seed, moves);
  assert.deepEqual([now.records.today.score, now.records.today.largest, now.records.today.of, now.records.isles], [run.score, run.largest, 0, [0, 0, 0, 0, 0, 0, 0]]);

  const all = play(sea.seed), done = await does("finish", { screen: now.screen, ticket: sea.ticket, lesson: 0, moves: all.moves });
  assert.deepEqual([done.kept, done.result.place, done.result.newBest], [true, 1, true]);
  const { today, isles, best, runs, mine } = done.records;
  assert.deepEqual([today.state, today.score, today.largest, today.of, isles], ["done", all.score, all.largest, 1, [0, 0, all.largest, 0, 0, 0, 0]]);
  assert.deepEqual([best, runs, mine.score, done.records.median], [all.score, 1, all.score, all.score]);
  assert.equal((await does("sea", { screen: now.screen })).sea, null);
  assert.equal((await does("open")).run.ticket, own);
  // The other one's place, below or above.
  const few = replay(sea.seed, line(sea.seed, 12)), second = await does("finish", { screen: other.screen, ticket: theirs.ticket, lesson: 0, moves: few.moves }, "min");
  assert.equal(second.result.place, 2);
  assert.deepEqual(second.records.today.ranking.map(({ place, name, mine }) => [place, name, mine]), [[1, "DANA", false], [2, "MIN", true]]);
  assert.equal(second.records.today.of, 2);
});

test("a sea takes only what goes on from the moves kept, and its end is final", async () => {
  const { does, refuses } = await start();
  const { screen } = await does("open"), { sea: { ticket, seed } } = await does("sea", { screen });
  const moves = line(seed, 30), other = parting(seed, moves);
  const save = (moves, lesson = 0) => ({ screen, ticket, lesson, moves });
  await does("save", save(moves));
  assert.deepEqual(await does("save", save(other)), { stopped: "split" });
  assert.deepEqual(await does("save", save(moves.slice(0, 20))), { stopped: "split" });
  assert.deepEqual(await does("save", save(moves)), { ok: true });
  await refuses("save", save(moves, 1));
  const split = await does("finish", save(other));
  assert.deepEqual([split.kept, split.records.today.state, split.records.runs], [false, "going", 0]);
  assert.equal((await does("finish", save(moves, 1))).kept, false);
  const done = await does("finish", save(moves));
  assert.ok(done.kept);
  // Neither more points nor another way changes it.
  for (const again of [line(seed, 80), other, moves]) {
    const { kept, records, result } = await does("finish", save(again));
    assert.deepEqual([kept, records, result.score, result.place, result.newBest], [true, done.records, done.result.score, 1, false]);
  }
  assert.deepEqual(await does("save", save(line(seed, 40))), { stopped: "over" });
});

test("a sea is saved by the latest screen only, but ends from any", async () => {
  const { does } = await start();
  const first = await does("open"), { sea } = await does("sea", { screen: first.screen });
  const second = await does("open"), moves = line(sea.seed, 20);
  assert.deepEqual(await does("save", { screen: first.screen, ticket: sea.ticket, lesson: 0, moves }), { stopped: "elsewhere" });
  assert.equal((await does("sea", { screen: first.screen })).sea.ticket, sea.ticket);
  assert.ok((await does("finish", { screen: first.screen, ticket: sea.ticket, lesson: 0, moves })).kept);
  assert.equal((await does("look", { screen: second.screen })).records.today.state, "done");
});

test("a stopped screen doesn't take the day's sea", async () => {
  const { does, count } = await start();
  const first = await does("open");
  await does("open");
  const { sea, records } = await does("sea", { screen: first.screen });
  assert.deepEqual([sea, records.today.state, records.elsewhere, count("seas")], [null, "open", true, 0]);
});

test("yesterday's sea can still be ended, and counts for its own day", async () => {
  const { does, at } = await start();
  const { screen } = await does("open"), { sea } = await does("sea", { screen });
  const moves = line(sea.seed, 30);
  await does("save", { screen, ticket: sea.ticket, lesson: 0, moves });
  at("2026-12-24T00:00:10Z");
  let now = await does("open");
  assert.deepEqual([now.sea.ticket, now.records.today.state, now.records.today.score, now.records.yesterday.going, now.records.today.left], [sea.ticket, "open", 0, true, 86390]);
  const all = play(sea.seed), done = await does("finish", { screen: now.screen, ticket: sea.ticket, lesson: 0, moves: all.moves });
  assert.deepEqual([done.result.place, done.records.today.of, done.records.today.state], [1, 0, "open"]);
  const mine = { place: 1, name: "DANA", score: all.score, mine: true };
  assert.deepEqual([done.records.yesterday, done.records.isles], [{ first: mine, mine, going: false }, [0, 0, all.largest, 0, 0, 0, 0]]);
  assert.deepEqual((await does("look", {}, "min")).records.yesterday, { first: { ...mine, mine: false }, mine: null, going: false });
});

test("taking today's sea scores yesterday's as far as it came", async () => {
  const { does, at } = await start();
  const { screen } = await does("open"), { sea } = await does("sea", { screen });
  const moves = line(sea.seed, 30), run = replay(sea.seed, moves);
  await does("save", { screen, ticket: sea.ticket, lesson: 0, moves });
  at("2026-12-24T08:00:00Z");
  const next = await does("sea", { screen });
  assert.deepEqual([next.sea.day, next.sea.moves, next.records.yesterday.mine.score, next.records.yesterday.going, next.records.runs], ["2026-12-24", "", run.score, false, 1]);
  assert.notEqual(next.sea.ticket, sea.ticket);
  // The screen that still had it hears what was kept.
  const late = await does("finish", { screen, ticket: sea.ticket, lesson: 0, moves: line(sea.seed, 60) });
  assert.deepEqual([late.kept, late.result.score, late.records.runs], [true, run.score, 1]);
});

test("a sea left for two days is scored on its own day at the next opening; one without a move has no place", async () => {
  const { does, at, count } = await start();
  const { screen } = await does("open"), { sea } = await does("sea", { screen });
  const moves = line(sea.seed, 30), run = replay(sea.seed, moves);
  await does("save", { screen, ticket: sea.ticket, lesson: 0, moves });
  const other = await does("open", {}, "min");
  await does("sea", { screen: other.screen }, "min");
  at("2026-12-25T00:00:00Z");
  const now = await does("open"), theirs = await does("open", {}, "min");
  assert.deepEqual([now.sea, now.records.runs, now.records.best, now.records.isles[2], now.records.yesterday.mine], [null, 1, run.score, run.largest, null]);
  assert.deepEqual([theirs.sea, theirs.records.runs, count("going")], [null, 0, 0]);
  at("2026-12-24T12:00:00Z");
  const { yesterday } = (await does("look")).records;
  assert.equal(yesterday.mine.score, run.score);
  assert.equal((await does("look", {}, "min")).records.yesterday.mine, null);
});

test("a sea of last week ended this week: its own day, and this week's ranking", async () => {
  const { does, at } = await start({ now: "2026-12-27T22:00:00Z" });
  const { screen } = await does("open"), { sea } = await does("sea", { screen });
  at("2026-12-28T01:00:00Z");
  const { records, result } = await does("finish", { screen, ticket: sea.ticket, lesson: 0, moves: line(sea.seed, 30) });
  assert.deepEqual([records.mine.score, records.lastWeek, records.yesterday.mine.score, records.isles], [result.score, 0, result.score, [0, 0, 0, 0, 0, 0, 0]]);
});

test("each day has a seed of its own, told ahead to those who only read; old days go", async () => {
  const { does, at, data } = await start();
  const { screen } = await does("open");
  const { sea } = await does("sea", { screen });
  await does("finish", { screen, ticket: sea.ticket, lesson: 0, moves: line(sea.seed, 20) });
  const seeds = data.prepare("SELECT day, seed FROM days ORDER BY day").all();
  assert.equal(new Set(seeds.map(({ seed }) => seed)).size, seeds.length);
  at("2026-12-24T00:00:00Z");
  assert.deepEqual((await does("look")).records.today.weathers, forecast(seeds[1].seed));
  assert.equal((await does("sea", { screen })).sea.seed, seeds[1].seed);
  at("2027-01-07T12:00:00Z");
  await does("open");
  const days = () => data.prepare("SELECT day FROM seas ORDER BY day").all().map(({ day }) => day);
  assert.deepEqual(days(), ["2026-12-23", "2026-12-24"]);           // fifteen days ago
  at("2027-01-08T12:00:00Z");
  await does("open");
  assert.deepEqual(days(), ["2026-12-24"]);
  assert.equal(data.prepare("SELECT min(day) AS day FROM days").get().day, "2026-12-24");
});

test("what a person sets is kept, and nothing else is taken", async () => {
  const { does, refuses } = await start();
  const { screen } = await does("open");
  const set = async (more) => (await does("set", { screen, ...more })).records;
  let now = await set({ sound: true, night: "dark", seen: "wake" });
  assert.deepEqual([now.sound, now.night, now.seen, now.lesson, now.nameless, now.elsewhere], [true, "dark", ["wake"], 1, false, false]);
  now = await set({ seen: "swell" });
  now = await set({ seen: "wake", lesson: 0 });
  assert.deepEqual([now.sound, now.seen, now.lesson], [true, ["wake", "swell"], 0]);
  assert.deepEqual([(await set({ lesson: 1 })).lesson, (await set({ night: "", sound: false })).night], [1, ""]);
  for (const bad of [{ night: "blue" }, { lesson: 2 }, { lesson: -1 }, { seen: "" }, { seen: "Two words" }, { seen: "a".repeat(25) }, { sound: "yes" }, { sound: true, seen: "9" }]) await refuses("set", { screen, ...bad });
  assert.equal((await does("look")).records.sound, false);
  for (let index = 0; index < 50; index++) await set({ seen: "a".repeat(index % 24 + 1) + (index < 24 ? "" : "b").slice(0, index % 24 < 23 ? 1 : 0) });
  assert.equal((await does("look")).records.seen.length, 40);
  // Someone who never opened it can set too, and is told their own.
  assert.equal((await does("set", { sound: true }, "min")).records.sound, true);
  assert.deepEqual((await does("look", {}, "min")).records.seen, []);
});

test("clearing takes one's results and no one else's; what is going, what was set and today's sea stay", async () => {
  const { does, plays, ticket, at } = await start({ now: "2026-12-22T09:00:00Z" });
  let { screen } = await does("open");
  const { sea: old } = await does("sea", { screen });
  await does("finish", { screen, ticket: old.ticket, lesson: 0, moves: line(old.seed, 20) });
  at(WEDNESDAY);
  const other = await does("open", {}, "min");
  await plays({ person: "min" });
  await plays();
  await does("set", { sound: true, nameless: true, seen: "wake", lesson: 0 });
  const { sea } = await does("sea", { screen });
  await does("finish", { screen, ticket: sea.ticket, lesson: 0, moves: line(sea.seed, 30) });
  const own = ticket(43);
  await does("save", { screen, ticket: own, lesson: 0, moves: line(43, 20) });
  const { records } = await does("clear", { screen });
  assert.deepEqual([records.best, records.runs, records.last, records.median, records.largest, records.sent, records.bestBoat, records.mine, records.week.length, records.isles], [0, 0, [], 0, 0, 0, 0, null, 1, [0, 0, 0, 0, 0, 0, 0]]);
  assert.deepEqual([records.today.state, records.today.score, records.today.mine, records.today.of, records.yesterday.mine], ["done", 0, null, 0, null]);
  assert.deepEqual([records.sound, records.nameless, records.seen, records.lesson], [true, true, ["wake"], 0]);
  assert.equal((await does("sea", { screen })).sea, null);
  assert.equal((await does("open")).run.ticket, own);
  assert.equal((await does("look", {}, "min")).records.runs, 1);
  // A sea in the middle stays there, too.
  const { sea: theirs } = await does("sea", { screen: other.screen }, "min");
  await does("save", { screen: other.screen, ticket: theirs.ticket, lesson: 0, moves: line(theirs.seed, 20) }, "min");
  assert.equal((await does("clear", {}, "min")).records.today.state, "going");
  assert.ok((await does("finish", { ticket: theirs.ticket, lesson: 0, moves: line(theirs.seed, 40) }, "min")).kept);
});

test("a person's agent can read the ranking and the records, and nothing more", async () => {
  assert.deepEqual(manifest.agent.actions.map(({ action }) => action), manifest.reads);
  const { does, plays } = await start();
  await does("open");
  await plays();
  const { records } = await does("look", undefined);
  assert.deepEqual([records.week[0].name, records.elsewhere], ["DANA", false]);
});
