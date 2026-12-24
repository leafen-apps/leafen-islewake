// Whether everything fits, on each size of screen, in a browser. It needs Playwright.
// LANGUAGES=de,ar WIDTHS=360,1024 node --test tests/fit.test.mjs looks at those alone.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { after, before } from "node:test";
import { serve } from "./serve.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
let served, browser;
before(async () => {
  served = await serve(0); browser = await chromium.launch();
  const { output } = await served.run("open", {}, "dana");
  for (const seen of ["wash", "sea"]) await served.run("set", { screen: output.screen, lesson: 0, seen }, "dana");
});
after(async () => { await browser.close(); served.server.close(); });

const LANGUAGES = (process.env.LANGUAGES ?? "ko").split(",");
for (const language of LANGUAGES) for (const [width, height] of [[360, 568], [390, 844], [768, 1024], [740, 360], [1024, 700], [1920, 1080]].filter(([wide]) => !process.env.WIDTHS || process.env.WIDTHS.split(",").includes(String(wide)))) test(`${language} ${width}x${height}`, async () => {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, reducedMotion: "reduce" }), page = await context.newPage();
  await page.goto(`${served.address}?test=1&plain=1&language=${language}&theme=${width % 3 ? "dark" : "light"}`);
  const frame = await (await page.waitForSelector("iframe")).contentFrame();
  await frame.waitForFunction(() => document.body.dataset.state === "home" && globalThis.islewake?.store.reached());
  await page.waitForTimeout(300);
  const look = () => frame.evaluate(() => {
    const shown = (kinds) => [...document.querySelectorAll(kinds)].filter((each) => each.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !each.closest("[hidden]")), called = (each) => each.id || each.className || each.tagName;
    return {
      spills: shown("button, h1, h2, h3, p, dt, dd, li, #board, .stone, .pebble, output").filter((each) => { const { left, right, width: w } = each.getBoundingClientRect(); return w > 0 && (left < -1 || right > innerWidth + 1 || each.scrollWidth > each.clientWidth + 2); }).map(called),
      small: shown("button").filter((each) => { const { width: w, height: h } = each.getBoundingClientRect(); return w < 43.9 || h < 43.9; }).map(called),
    };
  });
  const fits = async (where) => assert.deepEqual(await look(), { spills: [], small: [] }, where);
  await fits("first screen");
  await frame.click("#records-open");
  for (const tab of ["today", "week", "me"]) { await frame.click(`[data-tab=${tab}]`); await fits(tab); }
  await frame.click("#records .close"); await frame.click("#how-open"); await fits("how"); await frame.click("#how .close");
  await frame.click("#start"); await page.waitForTimeout(400); await fits("a run");
  const board = await frame.evaluate(() => { const { top, bottom } = document.getElementById("board").getBoundingClientRect(); return Math.min(top, innerHeight - bottom); });
  assert.ok(board >= 0, `the board is off by ${board}`);
  // Every line that can stand under the board.
  const lines = await frame.evaluate(async () => {
    const { words } = await import("./leafen.js"), say = await words(), over = [], hint = document.getElementById("hint"), under = document.getElementById("under"), board = document.getElementById("board").getBoundingClientRect();
    under.classList.add("hinted");
    hint.style.transition = "none";
    for (const [key, text] of Object.entries(say("hint"))) { hint.textContent = text; hint.style.fontSize = ""; for (let size = parseFloat(getComputedStyle(hint).fontSize) - 1; size >= 13 && hint.offsetHeight > under.clientHeight; size--) hint.style.fontSize = `${size}px`; const { top, bottom, left, right } = hint.getBoundingClientRect(); if (left < 0 || right > innerWidth + 1 || bottom > innerHeight + 1 || (innerWidth < innerHeight && top < board.bottom - 6)) over.push(key); }
    return over;
  });
  assert.deepEqual(lines, []);
  await context.close();
});
