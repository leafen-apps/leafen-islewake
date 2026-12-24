// How a run's danger goes with time: node tests/flow.mjs [runs] [picture.svg]
// Danger is how full the sea is: 100 where no place is open. A squeeze begins
// at two open places or fewer, and is over at five or more again.
import { writeFileSync } from "node:fs";
import { tide } from "../ui/rules.js";
import { play } from "./players.mjs";

export const TIGHT = 2, EASED = 5;
const [count = 300, picture] = process.argv.slice(2);
const of = (values, part) => [...values].sort((a, b) => a - b)[Math.floor(values.length * part)] ?? 0;
const three = (values) => [0.1, 0.5, 0.9].map((part) => of(values, part)).map((each) => Math.round(each)).join(" / ");
const kinds = ["beginner boats", "usual boats", "expert boats"], drawn = [];

for (const name of kinds) {
  const runs = [];
  for (let index = 0; index < (name.startsWith("expert") ? Math.ceil(count / 4) : Number(count)); index++) {
    const line = [], ways = [], order = [];
    const run = play(1000 + index * 7919, name, { seen: (now) => {
      line.push(now.cells.filter((cell) => cell === 0).length);
      if (now.weather && order.at(-1)?.at !== now.weathers) order.push({ at: now.weathers, is: now.weather });
      ways.push([0, 1, 2, 3].filter((way) => tide(now.cells, way)).length);
    } });
    let tight = 0, eased = 0, inside = false, since = 0, first = 0;
    const calm = [], long = [];
    line.forEach((open, at) => {
      if (!inside && open <= TIGHT) { inside = true; tight++; first ||= at + 1; calm.push(at - since); since = at; }
      else if (inside && open >= EASED) { inside = false; eased++; long.push(at - since); since = at; }
    });
    runs.push({ largest: run.largest, order: order.map((each) => each.is).join(" "), line, tight, eased, first, calm: calm.slice(1), long, last: line.length - since, choices: ways.slice(-11, -1).filter((each) => each > 1).length, moves: line.length, score: run.score });
  }
  drawn.push([name, runs]);
  const share = (part, whole) => `${Math.round(100 * part / whole)}%`;
  const sum = (what) => runs.reduce((all, run) => all + what(run), 0);
  console.log(`${name}: ${runs.length} runs`);
  console.log(`  moves ${three(runs.map((run) => run.moves))}; over before move 40: ${share(runs.filter((run) => run.moves < 40).length, runs.length)}, 60: ${share(runs.filter((run) => run.moves < 60).length, runs.length)}, 100: ${share(runs.filter((run) => run.moves < 100).length, runs.length)}`);
  console.log(`  first squeeze at move ${three(runs.map((run) => run.first))}`);
  console.log(`  squeezes a run ${three(runs.map((run) => run.tight))}, got out of ${share(sum((run) => run.eased), sum((run) => run.tight))}; one lasts ${three(runs.flatMap((run) => run.long))}, the calm between ${three(runs.flatMap((run) => run.calm))}`);
  console.log(`  the last squeeze: ${three(runs.map((run) => run.last))} moves long, with a choice in ${three(runs.map((run) => run.choices))} of the ten moves before the end`);
  const parts = Array.from({ length: 20 }, (_, part) => runs.flatMap((run) => run.line.slice(part * 25, part * 25 + 25)));
  console.log(`  danger by 25 moves: ${parts.map((each) => (each.length ? Math.round(100 - 5 * each.reduce((a, b) => a + b) / each.length) : "-")).join(" ")}`);
}

// Are twenty runs by one player twenty different ones?
for (const [name, runs] of drawn) {
  const some = runs.slice(0, 20), tens = ({ line }) => Array.from({ length: Math.ceil(line.length / 10) }, (_, part) => { const these = line.slice(part * 10, part * 10 + 10); return 100 - 5 * these.reduce((a, b) => a + b) / these.length; });
  const apart = [];
  some.forEach((one, index) => some.slice(index + 1).forEach((other) => {
    const [a, b] = [tens(one), tens(other)], both = Math.min(a.length, b.length);
    apart.push(a.slice(0, both).reduce((sum, each, at) => sum + Math.abs(each - b[at]), 0) / both);
  }));
  const longest = some.map((run) => of(run.long.concat(run.last), 1 - 1e-9));
  console.log(`twenty by ${name}: ${new Set(some.map((run) => run.order.split(" ").slice(0, 4).join())).size} orders of the first four weathers; danger ${three(apart)} points apart at the same time; the first squeeze from move ${Math.min(...some.map((run) => run.first))} to ${Math.max(...some.map((run) => run.first))}, the longest one ${Math.min(...longest)} to ${Math.max(...longest)} moves; the largest at the end ${[...new Set(some.map((run) => run.largest))].sort((a, b) => a - b).join(", ")}`);
}

if (picture) {
  const colors = ["#d1495b", "#00798c", "#edae49"], W = 1100, H = 250, scale = 2.4;
  const parts = drawn.map(([name, runs], row) => {
    const pick = [0.2, 0.5, 0.8].map((part) => [...runs].sort((a, b) => a.moves - b.moves)[Math.floor(runs.length * part)]);
    const y = (open) => H - 30 - (20 - open) * 10;
    const lines = pick.map((run, index) => `<polyline fill="none" stroke="${colors[index]}" stroke-width="2" points="${run.line.map((open, at) => `${60 + at * scale},${y(open)}`).join(" ")}"/><circle cx="${60 + (run.moves - 1) * scale}" cy="${y(0)}" r="5" fill="${colors[index]}"/>`).join("");
    return `<g transform="translate(0 ${row * H + 20})"><rect x="60" y="${y(0)}" width="${W - 80}" height="20" fill="#d1495b" opacity=".15"/><text x="60" y="${y(0) - 14}" font-weight="bold">${name.split(" ")[0]}: three runs, the 20th, 50th and 80th of 100 by length</text>${[0, 5, 10, 15, 20].map((open) => `<text x="52" y="${y(open) + 4}" text-anchor="end">${100 - open * 5}</text><line x1="60" x2="${W - 20}" y1="${y(open)}" y2="${y(open)}" stroke="#ccc"/>`).join("")}${[0, 50, 100, 150, 200, 250, 300, 350, 400].map((move) => `<text x="${60 + move * scale}" y="${H - 12}" text-anchor="middle">${move}</text>`).join("")}${lines}</g>`;
  });
  writeFileSync(picture, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H * 3 + 40}" font-family="sans-serif" font-size="13"><rect width="100%" height="100%" fill="#fff"/>${parts.join("")}<text x="60" y="${H * 3 + 34}">Across: moves. Up: how full the sea is, in %. Red band: two open places or fewer. Dot: the end.</text></svg>`);
}
