// The screen in a browser, with the built worker behind it. It needs Playwright.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { after, before } from "node:test";
import { serve } from "./serve.mjs";
import { play } from "./players.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
let served, browser;
const errors = [];
before(async () => { served = await serve(0, { people: Object.fromEntries("abcdefghijklmnopqrst".split("").map((each) => [each, each.toUpperCase()])) }); browser = await chromium.launch(); });
after(async () => { await browser.close(); served.server.close(); });

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
async function open(person, { options = phone, query = "&plain=1", context } = {}) {
  context ??= await browser.newContext(options);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (told) => { if (told.type() === "error") errors.push(told.text()); });
  await page.goto(`${served.address}?test=1&person=${person}${query}`);
  const frame = await (await page.waitForSelector("iframe")).contentFrame();
  await frame.waitForFunction(() => document.body.dataset.state === "home" && globalThis.islewake?.store.reached());
  return { page, frame, context };
}
const known = async (person, more = {}) => { const { output } = await served.run("open", {}, person); return (await served.run("set", { screen: output.screen, lesson: 0, ...more }, person)).output; };
const moves = (frame) => frame.evaluate(() => islewake.game?.run.moves);
const swipe = async (page, dx, dy, at = [195, 430]) => { await page.mouse.move(...at); await page.mouse.down(); for (let part = 1; part <= 4; part++) await page.mouse.move(at[0] + dx * part / 4, at[1] + dy * part / 4); await page.mouse.up(); };
const saved = (person) => served.run("open", {}, person).then(({ output }) => output);

test("someone new sees one thing to press, and nothing not met yet", async () => {
  const { frame, page, context } = await open("a", { query: "" });   // this one with the whole of the water, the others with a plain one, which is quicker
  await frame.waitForFunction(() => document.getElementById("start").checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  const seen = await frame.evaluate(() => [...document.querySelectorAll("button")].filter((each) => each.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !each.closest("[hidden]")).map((each) => each.id || each.className));
  assert.deepEqual(seen, ["round sound", "start", "skip"]);
  await frame.click("#start");
  await page.waitForTimeout(900);
  assert.equal(await frame.textContent("#hint"), "Push!");
  for (const id of ["next-boat", "weather", "best"]) assert.ok(await frame.evaluate((name) => document.getElementById(name).hidden, id), id);
  await swipe(page, 60, 0);
  assert.equal(await moves(frame), "1");
  await context.close();
});

test("fast pushes are all taken in their order, and what is seen is what the rules say", async () => {
  await known("b");
  const { frame, page, context } = await open("b", { options: { viewport: { width: 1280, height: 800 } } });
  await frame.click("#start");
  await page.waitForTimeout(500);
  const wrong = await frame.evaluate(async () => {
    const rest = (ms) => new Promise((done) => setTimeout(done, ms)), { scene } = islewake;
    islewake.show({ ...islewake.game, seed: 4 }, "");       // a run these pushes go on in for long, whatever ticket was given
    let bad = 0;
    for (let index = 0; index < 160 && !islewake.game.run.ended; index++) {
      islewake.push([3, 2, 1, 2][index % 4]); await rest([10, 45, 130, 400][index % 4 === 3 && index % 20 === 19 ? 3 : index % 3]);
      if (index % 20 === 19) { scene.settle(performance.now()); if (!scene.same()) bad++; }
    }
    return bad;
  });
  assert.equal(wrong, 0);
  assert.ok((await moves(frame)).length > 60);
  await context.close();
});

test("a run left goes on where it was, on another device too", async () => {
  await known("c");
  const { frame, page, context } = await open("c");
  await frame.click("#start");
  await page.waitForTimeout(400);
  for (const key of ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowDown", "ArrowLeft"]) { await page.keyboard.press(key); await page.waitForTimeout(180); }
  const made = await moves(frame);
  await page.waitForTimeout(1700);
  const other = await open("c", { options: { viewport: { width: 1280, height: 800 } } });
  assert.match(await other.frame.textContent("#start"), /Go on/);
  await other.frame.click("#start");
  assert.equal(await moves(other.frame), made);
  // The first one stops as it tries to save.
  await page.keyboard.press("ArrowUp"); await page.waitForTimeout(200); await page.keyboard.press("ArrowRight");
  await frame.waitForSelector("#elsewhere:not([hidden])");
  await frame.click("#here");
  await frame.waitForFunction(() => document.getElementById("elsewhere").hidden);
  assert.ok((await moves(frame)).startsWith(made));
  await context.close(); await other.context.close();
});

test("it plays on without a connection, and is saved once that is back", async () => {
  await known("d");
  const { frame, page, context } = await open("d");
  await frame.click("#start");
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.cut = true; });
  for (let index = 0; index < 12; index++) { await page.keyboard.press(["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowDown"][index % 4]); await page.waitForTimeout(170); }
  await page.waitForTimeout(1500);
  assert.match(await frame.textContent("#net"), /Not connected/);
  const made = await moves(frame);
  await page.evaluate(() => { window.cut = false; });
  await frame.waitForFunction(() => !islewake.store.told.trouble, null, { timeout: 26000 });       // it tries again after 3 seconds, 6, 12 …
  // The server has it soon after, with nothing more done here.
  const kept = () => served.data.prepare("SELECT moves FROM going WHERE person = 'd'").get()?.moves;
  for (let tries = 0; tries < 30 && kept() !== made; tries++) await page.waitForTimeout(100);
  assert.equal(kept(), made);
  await context.close();
});

test("a run that ends is kept, ranked, and the next one begins at once", async () => {
  await known("e");
  const { frame, page, context } = await open("e");
  await frame.click("#start");
  const seed = await frame.evaluate(() => islewake.game.seed), whole = play(seed, "corner");
  await frame.evaluate((line) => { const { game } = islewake; islewake.show({ which: "run", ticket: game.ticket, seed: game.seed, lesson: 0 }, line.slice(0, -1)); islewake.push(Number(line.at(-1))); }, whole.moves);
  await frame.waitForFunction(() => document.body.dataset.state === "end");
  await page.waitForTimeout(1500);
  assert.equal(await frame.textContent("#end-score"), whole.score.toLocaleString("en"));
  const { records } = await saved("e");
  assert.equal(records.best, whole.score);
  assert.equal(records.mine.score, whole.score);
  await frame.click("#again");
  await frame.waitForFunction(() => document.body.dataset.state === "play" && islewake.game.run.moves === "");
  await context.close();
});

test("leaving and starting anew keeps the run left, after asking", async () => {
  await known("f");
  const { frame, page, context } = await open("f");
  await frame.click("#start"); await page.waitForTimeout(300);
  for (const key of ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowDown"]) { await page.keyboard.press(key); await page.waitForTimeout(200); }
  await frame.click("#leave");
  await frame.waitForSelector("#anew:not([hidden])");
  await frame.click("#anew");
  assert.equal(await frame.evaluate(() => document.body.dataset.state), "home");
  await frame.click("#anew");
  await frame.waitForFunction(() => islewake.game?.run.moves === "");
  await page.waitForTimeout(400);
  assert.equal((await saved("f")).records.runs, 1);
  await context.close();
});

test("the day's sea: once a day, and left and gone on with", async () => {
  await known("g");
  const { frame, page, context } = await open("g");
  await frame.click("#daily-go");
  await frame.waitForFunction(() => islewake.game?.which === "sea");
  for (const key of ["ArrowLeft", "ArrowDown", "ArrowRight"]) { await page.keyboard.press(key); await page.waitForTimeout(250); }
  await page.waitForTimeout(300);
  const made = await moves(frame);
  await frame.click("#leave");
  await frame.waitForFunction(() => /Go on/.test(document.getElementById("daily-go").textContent));
  await frame.click("#daily-go");
  assert.equal(await moves(frame), made);
  await context.close();
});

test("skipping the lessons begins a whole run, and sound is off till it is pressed", async () => {
  const { frame, page, context } = await open("h");
  assert.equal(await frame.getAttribute("#home .sound", "aria-pressed"), "false");
  await frame.click("#home .sound"); await page.waitForTimeout(300);
  await frame.click("#skip");
  await frame.waitForFunction(() => islewake.game?.lesson === 0);
  const { records } = await saved("h");
  assert.equal(records.lesson, 0); assert.equal(records.sound, true);
  await context.close();
});

test("a first run left after a boat was sent isn't the first again", async () => {
  const { frame, page, context } = await open("j");
  await frame.click("#start"); await page.waitForTimeout(300);
  const seed = await frame.evaluate(() => islewake.game.seed), whole = play(seed, "beginner boats", { lesson: 1 });
  let sent = 0; const run = { moves: "" };
  play(seed, "beginner boats", { lesson: 1, seen: (now) => { if (!sent && now.sent) { sent = now.sent; run.moves = now.moves; } } });
  await frame.evaluate((line) => { const { game } = islewake; islewake.show({ which: "run", ticket: game.ticket, seed: game.seed, lesson: 1 }, line); }, run.moves);
  await frame.click("#leave"); await frame.waitForSelector("#anew:not([hidden])"); await frame.click("#anew"); await frame.click("#anew");
  await frame.waitForFunction(() => islewake.game?.lesson === 2);
  // And one that was learned to its end goes on to the next.
  await context.close();
  assert.ok(whole.done);
});

test("no errors were written on the way", () => assert.deepEqual(errors, []));
