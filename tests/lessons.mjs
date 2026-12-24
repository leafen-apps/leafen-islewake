// How the first runs of someone new go: node tests/lessons.mjs [runs]
import { learned, newRun, step } from "../ui/rules.js";
import { chance, choose, play, players } from "./players.mjs";
const count = Number(process.argv[2] ?? 500);
const of = (values, part) => [...values].sort((a, b) => a - b)[Math.floor(values.length * part)] ?? "-";
const three = (values) => [0.1, 0.5, 0.9].map((part) => of(values, part)).join(" / ");
for (const who of ["random", "beginner", "usual boats"]) for (const lesson of [1, 2, 3, 0]) {
  const runs = [], came = [], load = [], sent = [], done = [];
  let rescues = 0;
  for (let index = 0; index < count; index++) {
    const seed = 4000 + index * 7919, [kind, boats] = who.split(" "), player = players[kind](!!boats), any = chance(seed), run = newRun(seed, lesson);
    let b = 0, l = 0, s = 0, d = 0;
    while (!run.ended) {
      const now = step(run, choose(run, player, any)), at = run.moves.length;
      if (now.came >= 0) b ||= at; if (now.loads.length) l ||= at; if (now.sent.length) s ||= at; if (learned(run)) d ||= at; rescues += now.rescued.length > 0;
    }
    runs.push(run); if (b) came.push(b); if (l) load.push(l); if (s) sent.push(s); if (d) done.push(d);
  }
  console.log(`${who}, lesson ${lesson}: moves ${three(runs.map((run) => run.moves.length))} | score ${three(runs.map((run) => run.score))} | boat comes ${three(came)}, first crate ${three(load)}, sails ${three(sent)} | learned at ${three(done)} in ${Math.round(100 * done.length / count)}% | waves ${(rescues / count).toFixed(2)} a run`);
}
