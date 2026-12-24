// Measures the sounds, and says nothing of how they please: node tests/sound.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";

const { chromium } = createRequire(import.meta.url)("playwright");
const source = readFileSync(new URL("../ui/sound.js", import.meta.url), "utf8");
const START = 0.1, CEILING = 0.9;
let browser, page;

before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.evaluate(async (code) => {
    const { build } = await import(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
    const RATE = 48000;
    const seeded = (state) => () => {
      state = (state + 0x6D2B79F5) | 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // asked: { plays: [[name, options]], sea, tune, bits, cancel: [seconds, which], close: seconds, counts: [seconds] }
    window.render = async (asked, seconds) => {
      const context = new OfflineAudioContext(2, seconds * RATE, RATE), engine = build(context, seeded(asked.seed ?? 7));
      engine.door(true);
      engine.weather(asked.bits ?? 0);
      if (asked.sea) engine.sea();
      if (asked.tune) engine.tune();
      const cancels = (asked.plays ?? []).map(([name, options]) => engine.play(name, options));
      const counts = (asked.counts ?? []).map((time) => engine.sounding(time));
      const later = (time, work) => context.suspend(time).then(() => { work(); return context.resume(); });
      if (asked.cancel) later(asked.cancel[0], cancels[asked.cancel[1]]);
      if (asked.close) later(asked.close, () => engine.door(false));
      const heard = await context.startRendering(), sides = [heard.getChannelData(0), heard.getChannelData(1)];
      const most = (from, to) => {
        let peak = 0;
        for (const side of sides) for (let i = Math.round(from * RATE); i < Math.min(side.length, Math.round(to * RATE)); i++) peak = Math.max(peak, Math.abs(side[i]));
        return peak;
      };
      const power = (from, length) => {
        let sum = 0;
        for (const side of sides) for (let i = from; i < from + length; i++) sum += side[i] ** 2;
        return sum / length / 2;
      };
      // Loudness as people hear it at a moment: the loudest 400 ms.
      let loud = 0;
      for (let i = 0; i + 0.4 * RATE <= sides[0].length; i += 0.025 * RATE) loud = Math.max(loud, power(i, 0.4 * RATE));
      // The strongest tone between 200 and 1,500 Hz just after the start.
      const strongest = () => {
        let best = [0, 0];
        for (let hz = 200; hz < 1500; hz *= 1.003) {
          let re = 0, im = 0;
          const from = Math.round(0.14 * RATE), length = Math.round(0.15 * RATE);
          for (let i = 0; i < length; i++) {
            const value = (sides[0][from + i] + sides[1][from + i]) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length)), turn = (2 * Math.PI * hz * i) / RATE;
            re += value * Math.cos(turn);
            im += value * Math.sin(turn);
          }
          best = best[0] > Math.hypot(re, im) ? best : [Math.hypot(re, im), hz];
        }
        return best[1];
      };
      const onset = Math.max(0, Math.min(...sides.map((side) => side.findIndex((each) => Math.abs(each) > 1e-7)))) / RATE;
      return {
        peak: most(0, seconds), loud: Math.sqrt(loud), counts,
        offset: Math.max(...sides.map((side) => Math.abs(side.reduce((sum, each) => sum + each, 0) / side.length))),
        // How far it is after a fifth of a millisecond: a click would be all the way.
        first: most(onset, onset + 0.0002), last: most(seconds - 0.005, seconds), before: most(0, 0.1),
        parts: (asked.parts ?? []).map(([from, to]) => most(from, to)),
        balance: Math.sqrt(sides[0].reduce((s, v) => s + v * v, 0) / sides[1].reduce((s, v) => s + v * v, 0)),
        hz: asked.hz ? strongest() : 0,
      };
    };
  }, source);
});
after(() => browser?.close());
const render = (asked, seconds = 4) => page.evaluate(([what, length]) => window.render(what, length), [asked, seconds]);
const one = (name, options = {}, seconds = 4) => render({ plays: [[name, { ...options, delay: START }]] }, seconds);

// What each peaks at alone, in the middle of the board.
const peaks = [
  ["push", {}, 0.08], ["load", { index: 1 }, 0.18], ["load", { index: 5 }, 0.18], ["sail", {}, 0.35], ["gift", { index: 0 }, 0.22], ["gift", { index: 3 }, 0.22],
  ["wash", {}, 0.25], ["isle", {}, 0.05], ["boat", {}, 0.1], ["weather", { level: 1 }, 0.2], ["weather", { level: 2 }, 0.2], ["weather", { level: 4 }, 0.2],
  ["weather", { level: 3 }, 0.2], ["weather", { level: 6 }, 0.2], ["clear", {}, 0.1], ["danger", {}, 0.12], ["relief", {}, 0.14],
  ["found", { level: 8 }, 0.28], ["palace", {}, 0.35], ["rise", {}, 0.38], ["blocked", {}, 0.12], ["over", {}, 0.18], ["best", {}, 0.28], ["button", {}, 0.08],
  ...Array.from({ length: 13 }, (_, i) => ["merge", { level: i + 2 }, 0.25]),
];

test("each sound is there, as loud as meant, and begins and ends without a click", async () => {
  for (const [name, options, meant] of peaks) {
    const heard = await one(name, options, 6), what = `${name} ${JSON.stringify(options)}: ${JSON.stringify(heard)}`;
    assert.ok(heard.peak > meant * 0.7 && heard.peak < meant * 1.3, what);
    assert.ok(heard.before === 0 && heard.first < heard.peak * 0.12, what);
    assert.ok(heard.last < 0.0005 && heard.offset < 0.0001, what);
  }
});

test("merges rise by the scale", async () => {
  const scale = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880, 1047, 1175, 1319];
  let last = 0;
  for (const [i, hz] of scale.entries()) {
    const heard = await render({ hz: true, plays: [["merge", { level: i + 2, delay: START }]] }, 1);
    assert.ok(Math.abs(heard.hz / hz - 1) < 0.012, `level ${i + 2}: ${heard.hz}, not ${hz}`);
    assert.ok(heard.hz > last);
    last = heard.hz;
  }
});

test("the bigger the event, the louder", async () => {
  const [button, merge, sail, palace] = await Promise.all([one("button"), one("merge", { level: 6 }), one("sail"), one("palace")]);
  assert.ok(button.loud < merge.loud && merge.loud < sail.loud && sail.loud <= palace.loud, JSON.stringify([button.loud, merge.loud, sail.loud, palace.loud]));
});

test("a sound comes from its place on the board", async () => {
  assert.ok((await one("merge", { level: 4, pan: -1 })).balance > 1.5);
  assert.ok((await one("merge", { level: 4, pan: 1 })).balance < 0.67);
});

const busy = [
  ...[3, 5, 8, 11].map((level, index) => ["merge", { level, index, count: 4, pan: index / 2 - 0.75, delay: 0.1 + index * 0.06 }]),
  ["boat", { delay: 0.3, pan: 0.8 }], ["sail", { delay: 0.39, pan: -0.5 }],
  ...[0, 1, 2, 3].map((index) => ["gift", { index, pan: 0.3, delay: 0.6 + index * 0.1 }]),
  ["wash", { delay: 0.65 }], ["found", { level: 9, delay: 1.1 }],
];
const moments = Array.from({ length: 300 }, (_, i) => i / 100);

test("a busy moment stays under the ceiling and in 16 voices", async () => {
  for (const seed of [1, 2, 3]) {
    const heard = await render({ seed, sea: true, tune: true, bits: 5, plays: busy, counts: moments }, 6);
    assert.ok(heard.peak < CEILING && heard.peak > 0.3 && heard.offset < 0.0005, JSON.stringify(heard));
    assert.equal(Math.max(...heard.counts), 16);
  }
  const all = await render({ plays: [...busy, ...peaks.map(([name, options]) => [name, { ...options, delay: START }])], counts: moments }, 6);
  assert.ok(all.peak < CEILING && Math.max(...all.counts) <= 16, JSON.stringify(all));
});

test("the sea and its tune are soft in every weather", async () => {
  for (const bits of [0, 1, 2, 3, 4, 5, 6]) {
    const waves = await render({ bits, sea: true }, 12), tune = await render({ bits, tune: true }, 12);
    assert.ok(waves.peak > 0.02 && waves.peak < 0.12 && waves.offset < 0.0001, `waves ${bits}: ${JSON.stringify(waves)}`);
    assert.ok(tune.peak > 0.03 && tune.peak < 0.1 && tune.last < 0.0005, `tune ${bits}: ${JSON.stringify(tune)}`);
  }
});

test("the sea is halved while a boat leaves, and comes back", async () => {
  // So many alike that the bell itself is next to nothing.
  const parts = [[1.95, 2], [2.2, 2.5], [3.4, 4]], bell = ["sail", { delay: 2, count: 1e12 }];
  const without = await render({ sea: true, parts });
  for (const plays of [[bell], [bell, bell, bell]]) {
    const heard = await render({ sea: true, parts, plays }), ratio = heard.parts.map((each, i) => each / without.parts[i]);
    assert.ok(Math.abs(ratio[0] - 1) < 0.05 && ratio[1] > 0.4 && ratio[1] < 0.65 && Math.abs(ratio[2] - 1) < 0.05, JSON.stringify(ratio));
  }
});

test("a sound that has not begun can be taken back, one that has can not", async () => {
  const plays = [["sail", { delay: 0.5 }]];
  assert.equal((await render({ plays, cancel: [0.3, 0] })).peak, 0);
  assert.ok((await render({ plays, cancel: [0.7, 0] })).peak > 0.2);
});

test("turning it off is silent within 80 ms", async () => {
  const heard = await render({ sea: true, plays: [["palace", {}]], close: 0.5, parts: [[0.4, 0.5], [0.55, 0.57], [0.585, 4]] });
  assert.ok(heard.parts[0] > 0.1 && heard.parts[1] > 0 && heard.parts[1] < heard.parts[0] && heard.parts[2] === 0, JSON.stringify(heard.parts));
});

test("in a sealed frame it waits for a press, rests, wakes and turns off", async () => {
  const sealed = await browser.newPage(), errors = [];
  sealed.on("pageerror", (error) => errors.push(error));
  const inside = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'"><button>x</button><script>
    window.made = [];
    window.AudioContext = class extends AudioContext { constructor(...all) { super(...all); made.push(this); } };
  </script><script type="module">${source}
    window.sound = openSound();
    addEventListener("click", () => sound.wake());
    // Asked before anyone has pressed anything.
    sound.weather(1);
    sound.play("merge", { level: 3 })();
    sound.wake();
    window.early = [made.length];
    sound.on(true);
    sound.wake();
    sound.play("button");
    setTimeout(() => early.push(made.length, made[0].state), 300);
  </script>`;
  await sealed.setContent(`<iframe sandbox="allow-scripts" srcdoc="${inside.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"></iframe>`);
  const frame = await (await sealed.waitForSelector("iframe")).contentFrame();
  await sealed.waitForTimeout(1000); // not by asking the page, which would count as a press
  const until = (state) => frame.waitForFunction((want) => made[0].state === want, state, { timeout: 5000 });

  assert.deepEqual(await frame.evaluate(() => early), [0, 1, "suspended"]);
  await frame.click("button");
  await until("running");
  await frame.evaluate(() => { for (const name of ["push", "merge", "sail", "nothing"]) sound.play(name, { level: 4, delay: 0.05 }); sound.rest(); });
  await until("suspended");
  await frame.evaluate(() => sound.wake());
  await until("running");
  await frame.evaluate(() => sound.on(false));
  await until("suspended");
  // Off and on again quickly ends on, whenever the second press falls.
  for (const wait of [0, 60, 119, 121, 125, 200]) {
    await frame.evaluate(() => sound.on(true));
    await until("running");
    await frame.evaluate(async (pause) => {
      sound.on(false);
      await new Promise((done) => setTimeout(done, pause));
      sound.on(true);
      await new Promise((done) => setTimeout(done, 300));
    }, wait);
    await until("running");
  }
  assert.equal(await frame.evaluate(() => made.length), 1);
  assert.deepEqual(errors, []);
  await sealed.close();
});
