// What to tell someone, and when: one new thing at a time, the next only once
// the one before was done by themselves. Apart from the screen, so that it can
// be tested: it is told what happened, and says which line stands now.
import { DOWN, EBB, FULL, KINDS, LANE, LEFT, RIGHT, SWELL, UP, isBoat, learned, neighbours, step, waitsFor } from "./rules.js";

const NAMES = { [SWELL]: "swell", [EBB]: "ebb", [LANE]: "lane" };
export const namesOf = (weather) => KINDS.filter((kind) => weather & kind).map((kind) => NAMES[kind]);

export function openTeacher({ seen, learn }) {
  let knows = new Set(seen), said = {}, quiet = 0, atMove = 0, lastBoat = 0;
  const know = (word) => { if (!knows.has(word)) { knows.add(word); learn(word); } };
  const try_ = (run, direction) => { const copy = { ...run, cells: [...run.cells] }; return step(copy, direction); };
  /** The way that merges beside a boat, if there is one: where a finger could go. */
  function toBoat(run) {
    for (const direction of [LEFT, RIGHT, UP, DOWN]) {
      const result = try_(run, direction);
      if (!result?.loads.length) continue;
      const met = result.loads[0].from, pair = result.glides.filter((each) => each.to === met).sort((a, b) => Math.abs(b.from - b.to) - Math.abs(a.from - a.to));
      if (pair.length) return { direction, from: pair[0].from, to: pair[0].from === met ? pair[1]?.from ?? met : met };
    }
    return null;
  }
  const pairIn = (run) => { for (let at = 0; at < run.cells.length; at++) if (run.cells[at] > 0) for (const to of neighbours(at)) if (to > at && run.cells[to] === run.cells[at]) return [at, to]; return null; };
  // A line stays for some moves from when it came, then makes room, and may come again.
  const stays = (word, run, moves = 6, again = Infinity) => {
    const now = run.moves.length;
    if (said[word] === undefined) said[word] = now;
    const passed = now - said[word];
    if (passed < moves) return true;
    if (passed >= moves + again) said[word] = now;
    return false;
  };
  return {
    begin(run) { said = {}; quiet = 0; atMove = run.moves.length; lastBoat = 0; },
    knows: (word) => knows.has(word),
    learn: know,
    reset(words) { knows = new Set(words); },
    /** After a move settled: `result` is what it did, null as a run is shown. Answers { key, hand, pair, bright } or null. */
    after(run, result) {
      const { lesson, cells } = run, now = run.moves.length;
      if (run.ended) return null;
      if (result) {
        quiet = result.merges.length ? 0 : quiet + 1;
        if (result.loads.length) lastBoat = now;
        if (result.washed.length) { if (!knows.has("wash")) said.washed = now; know("wash"); }
        if (result.turned?.to === 0) for (const name of namesOf(result.turned.from)) know(name);
        if (result.merges.some((each) => each.level === 12) || result.sent.some((each) => each.gifts.some((gift) => gift.level === 12))) if (!knows.has("twelve")) { said.twelve = now; know("twelve"); }
      }
      const boats = cells.map((cell, at) => ({ cell, at })).filter((each) => isBoat(each.cell)), last = boats.find((each) => waitsFor(each.cell) === 1);
      if (lesson === 1 && run.sent === 0) {
        if (now === 0) return { key: "hint.push", hand: { direction: RIGHT, from: 9, to: 11 } };
        if (!boats.length) {
          const pair = quiet >= 5 ? pairIn(run) : null;
          return { key: "hint.merge", pair };
        }
        if (said.boat === undefined) { said.boat = now; lastBoat = now; }
        const waiting = now - lastBoat, way = waiting < 1 || waiting % 8 < 3 ? toBoat(run) : null;
        return { key: last ? "hint.last" : "hint.boat", hand: way, bright: boats[0].at };
      }
      if (lesson === 1 && result?.sent.length && run.sent === result.sent.length) said.sent = now;
      if (said.sent !== undefined && now - said.sent < 6) return { key: "hint.sent" };
      if (said.twelve !== undefined && now - said.twelve < 6) return { key: "hint.twelve" };
      if (lesson !== 1) {
        if (said.washed !== undefined && now - said.washed < 5) return { key: "hint.washed" };
        const open = cells.filter((cell) => cell === 0).length;
        if (open <= 2 && run.sent > 0 && !knows.has("tight")) { said.tight ??= now; return { key: boats.length ? "hint.tight" : "hint.tightNoBoat" }; }     // what is urgent goes first
        if (!knows.has("wash") && last) return { key: "hint.wave", bright: last.at };
        // Weather is told of three moves before, and while it is new.
        const soon = !run.weather && run.comingIn <= 3 ? run.coming : 0;
        for (const name of namesOf(soon)) if (!knows.has(name)) return { key: `hint.${name}Soon`, weather: true };
        for (const name of namesOf(run.weather)) if (!knows.has(name) && stays(name, run, 6)) return { key: `hint.${name}`, weather: true };
        if (said.tight !== undefined && open >= 5) know("tight");
        if (lesson > 1 && learned(run)) return { key: "hint.oneMore" };     // what is left to do in a lesson
        if (lesson === FULL && !knows.has("ahead") && knows.has("wash") && last && stays("ahead", run, 4, 30)) return { key: "hint.ahead" };
      }
      return null;
    },
  };
}
