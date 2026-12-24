// One seed, several players: is today's sea won by skill? And do boats save a
// run that is in a squeeze? node tests/same.mjs [seeds]
import { play } from "./players.mjs";
const count = Number(process.argv[2] ?? 150);
const won = { "usual over beginner": 0, "expert over usual": 0, "expert over beginner": 0 };
for (let index = 0; index < count; index++) {
  const seed = 500009 + index * 104729;
  const [b, u, e] = ["beginner boats", "usual boats", "expert boats"].map((name) => play(seed, name).score);
  won["usual over beginner"] += u > b; won["expert over usual"] += e > u; won["expert over beginner"] += e > b;
}
for (const [what, times] of Object.entries(won)) console.log(`${what}: ${Math.round(100 * times / count)}% of ${count} seas`);
// Put into the same squeeze (played there by a usual one), who gets out of it within 30 moves?
import { newRun, step } from "../ui/rules.js";
import { chance, choose, players } from "./players.mjs";
for (const kind of ["beginner", "usual"]) for (const minds of [false, true]) {
  let out = 0, all = 0;
  for (let index = 0; index < count * 4; index++) {
    const seed = 1000 + index * 7919, any = chance(seed), run = newRun(seed), open = () => run.cells.filter((cell) => cell === 0).length;
    while (!run.ended && !(run.moves.length > 40 && open() <= 2)) step(run, choose(run, players.usual(false), any));
    if (run.ended) continue;
    all++;
    for (let move = 0; move < 30 && !run.ended; move++) { step(run, choose(run, players[kind](minds), any)); if (open() >= 5) { out++; break; } }
  }
  console.log(`${kind}${minds ? " minding boats" : ""}: out of the first squeeze ${Math.round(100 * out / all)}% of ${all}`);
}
