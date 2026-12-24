// Makes tests/runs.json, the runs both sides of the rules are checked by:
//   node tests/record.mjs
import { writeFileSync } from "node:fs";
import { DOUBLE, forecast, learned, newRun, step, tide } from "../ui/rules.js";
import { play } from "./players.mjs";

/** What a run came to, as runs.json has it. */
export const outcome = (run) => {
  const { score, largest, sent, boats, bestBoat, weathers, washed, merged, ended, random, skies, cells } = run;
  return { score, largest, sent, boats, bestBoat, weathers, washed, merged, ended, random, skies, cells, learned: learned(run), forecast: forecast(run.seed) };
};

// Fills the sea on purpose: looks two moves ahead for the fewest merges and open places.
export function clumsy(seed) {
  const run = newRun(seed, 1);
  let waves = 0;
  while (!run.ended && run.moves.length < 300) {
    const full = (now, deep) => {
      let most = -1000;
      for (let way = 0; way < 4; way++) {
        if (!tide(now.cells, way)) continue;
        const then = { ...now, cells: [...now.cells] }, was = step(then, way);
        most = Math.max(most, was.rescued.length ? 1000 : -50 * then.sent - 3 * was.merges.length - 10 * was.loads.length + (deep ? full(then, deep - 1) : then.cells.filter((cell) => cell !== 0).length));
      }
      return most;
    };
    let best = -1, most = -Infinity;
    for (let way = 0; way < 4; way++) {
      if (!tide(run.cells, way)) continue;
      const then = { ...run, cells: [...run.cells] }, was = step(then, way);
      const is = was.rescued.length ? 2000 : -50 * then.sent - 3 * was.merges.length - 10 * was.loads.length + full(then, 2);
      if (is > most) [best, most] = [way, is];
    }
    if (step(run, best).rescued.length) waves++;
    if (waves && run.sent) break;
  }
  return { run, waves };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const runs = [];
  const add = (name, run) => { runs.push({ name, seed: run.seed, lesson: run.lesson, moves: run.moves, out: outcome(run) }); return run; };
  // The first seed from one on whose run is as wanted.
  const look = (from, make, wanted, most = 4000) => {
    for (let seed = from; seed < from + most; seed++) { const run = make(seed); if (wanted(run)) return run; }
    throw new Error("no such run");
  };
  add("no move at all", newRun(1));
  add("the largest seed", play(4294967295, "beginner boats"));
  add("past half of all seeds", play(2147483648, "usual boats"));
  add("a few moves", play(20261223, "usual boats", { until: 25 }));
  add("any way at all", play(7, "random"));
  add("one way round", play(3000000019, "corner"));
  add("a usual run", play(42, "usual boats"));
  add("two weathers together", look(100, (seed) => play(seed, "usual boats"), (run) => run.weathers > DOUBLE + 2 && run.ended));
  add("level 13", look(500, (seed) => play(seed, "expert boats"), (run) => run.largest >= 13));
  add("two of the top rise", look(1000, (seed) => {
    let risen = false;
    const run = play(seed, "expert boats", { seen: () => {} }), again = newRun(seed);
    for (const move of run.moves) if (step(again, Number(move)).merges.some((each) => each.level > 14)) risen = true;
    return { ...run, risen };
  }, (run) => run.risen, 3000));
  add("first lesson", play(11, "beginner boats", { lesson: 1 }));
  add("second lesson", play(12, "usual boats", { lesson: 2 }));
  add("third lesson", play(4000000000, "beginner boats", { lesson: 3 }));
  add("third lesson, given up", play(13, "random", { lesson: 3, until: 30 }));
  let rescued;
  for (let seed = 1; seed < 3000 && !rescued; seed++) { const { run, waves } = clumsy(seed); if (waves) rescued = run; }
  if (!rescued) throw new Error("no wave rescued");
  add("first lesson, rescued by a wave", rescued);
  writeFileSync(new URL("runs.json", import.meta.url), "[\n" + runs.map((each) => JSON.stringify(each)).join(",\n") + "\n]\n");
  for (const { name, seed, moves, out } of runs) console.log(`${name}: seed ${seed}, ${moves.length} moves, score ${out.score}, largest ${out.largest}, ${out.weathers} weathers, sent ${out.sent}, learned ${out.learned}`);
}
