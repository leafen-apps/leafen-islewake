// The cards and sheets: the day's sea and the week on the first screen, how a
// run ended, the records, and how to play.
import { SWELL, EBB, LANE, KINDS } from "./rules.js";
import { namesOf } from "./teach.js";
import { drawRanking } from "./shared/ranking.js";
import { BOAT_WIDTHS } from "./art.js";
import { boatKind } from "./scene.js";

const make = (tag, text, kind) => { const each = document.createElement(tag); if (text !== undefined) each.textContent = text; if (kind) each.className = kind; return each; };

export function openPanels({ $, picture, store, end, words, relearn, press }) {
  let tab = "today", opened = null, all = false, last = null, wasDaily = false, back = null;
  const say = (...of) => words().say(...of), number = (value) => words().number(value);
  const isle = (level, size) => { const canvas = make("canvas"); picture(canvas, `isle-${level}${end()}`, size, size); return canvas; };
  const icons = (weather, size) => namesOf(weather).map((name) => { const canvas = make("canvas"); picture(canvas, name, size, size); return canvas; });
  const nameOf = (placed) => placed.name || say(placed.mine ? "you" : "nameless");
  const left = (seconds) => (seconds < 3600 ? say("daily.leftSoon") : say("daily.left", { count: Math.floor(seconds / 3600) }));

  // Monday first, a letter or two each, in whatever language the page is.
  const weekday = (day) => new Intl.DateTimeFormat(document.documentElement.lang || "en", { weekday: "narrow", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + day)));
  function weekIsles(list, told) {
    const today = (new Date(`${told.today.day}T00:00:00Z`).getUTCDay() + 6) % 7;
    list.replaceChildren(...told.isles.map((level, day) => { const item = make("li"); if (day === today) item.className = "today"; if (level) { item.append(isle(level, 32)); item.title = say("isle")[level - 1]; } else item.append(weekday(day)); return item; }));
  }
  function ranking(list, of, most, note) {
    drawRanking(list, of, { say, number }, most);
    if (!note) return;
    const told = store.told.records, alone = of.ranking.every((each) => each.mine);
    note.textContent = !of.ranking.length ? say("week.none") : alone ? `${say("week.alone")} ${told.lastWeek ? say("week.aloneLast", { score: number(told.lastWeek) }) : say("week.aloneBest", { score: number(told.best) })}` : told.lastWeek ? say("week.last", { score: number(told.lastWeek) }) : "";
  }

  function draw() {
    const told = store.told.records;
    if (!told || !opened) return;
    if (opened.id === "how") return drawHow(told);
    for (const button of $("records").querySelectorAll("[data-tab]")) button.setAttribute("aria-selected", String(button.dataset.tab === tab));
    for (const panel of $("records").querySelectorAll("[data-panel]")) panel.hidden = panel.dataset.panel !== tab;
    const { today, yesterday } = told;
    drawRanking($("today-list"), today, { say, number });
    $("today-note").textContent = today.ranking.length ? "" : say("records.noToday");
    $("yesterday").textContent = yesterday.first ? [say("daily.first", { name: nameOf(yesterday.first), score: number(yesterday.first.score) }), yesterday.mine ? say("daily.firstMine", { place: number(yesterday.mine.place) }) : ""].filter(Boolean).join(" · ") : say("records.noYesterday");
    ranking($("week-list"), { ranking: told.week, mine: told.mine }, 10, $("week-note"));
    $("facts").replaceChildren(...[["best", told.best], ["runs", told.runs], ["sent", told.sent], ["bestBoat", told.bestBoat]].map(([key, value]) => { const each = make("div"); each.append(make("dt", say(`records.${key}`)), make("dd", number(value))); return each; }));
    const top = Math.max(0, ...told.last.filter((each) => !each.lesson).map((each) => each.score));
    $("last").replaceChildren(...told.last.map((each) => { const item = make("li", number(each.score), each.lesson ? "lesson" : each.score === top ? "top" : ""); if (each.lesson) item.title = say("records.lesson"); return item; }));
    $("median").textContent = !told.last.length ? say("records.noRuns") : told.median ? say("records.median", { score: number(told.median) }) : "";
    $("book").replaceChildren(...say("isle").map((name, index) => { const level = index + 1, seen = level <= told.largest, item = make("li", undefined, seen ? "" : "unseen"); item.append(isle(level, 58), make("b", number(level))); if (seen) item.append(make("span", name)); return item; }));
    $("nameless").checked = told.nameless;
    if ($("clear").textContent === "" || !$("clear").dataset.asked) $("clear").textContent = say("records.clear");
  }
  function drawHow(told) {
    const seen = new Set(told.seen), full = told.lesson === 0 || all, known = { push: true, merge: true, boat: told.runs > 0, full: told.sent > 0, arrow: told.sent > 0, wash: seen.has("wash"), lane: seen.has("lane"), ebb: seen.has("ebb"), swell: seen.has("swell"), ahead: seen.has("tight") || seen.has("ahead"), end: told.runs > 0 };
    const pictures = { push: "arrows", merge: 2, boat: `boat-1${end()}`, full: `boat-2${end()}`, arrow: "arrow", wash: 1, lane: "lane", ebb: "ebb", swell: "swell", ahead: "gift", end: 3 };
    $("how-list").replaceChildren(...Object.keys(known).filter((key) => full || known[key]).map((key) => {
      const item = make("li"), box = make("div", undefined, "picture"), text = make("div"), of = pictures[key];
      if (key === "merge") box.append(isle(2, 30), isle(2, 30)); else if (of === "arrows") box.innerHTML = `<svg viewBox="0 0 48 48" style="width:52px;height:52px" fill="#fff" stroke="#14284b" stroke-width="1.500" stroke-linejoin="round"><path d="M24 3l7 9H17zM24 45l7-9H17zM3 24l9-7v14zM45 24l-9-7v14z"/><circle cx="24" cy="24" r="7" fill="#fff6e2"/></svg>`;
      else if (of === "arrow") box.innerHTML = `<svg viewBox="0 0 24 24" style="width:40px;height:40px"><path d="M20 12 7 4.500q3 7.500 0 15z" fill="#ffc83d" stroke="#6b4200" stroke-width="2"/></svg>`;
      else { const canvas = make("canvas"); picture(canvas, typeof of === "number" ? `isle-${of}${end()}` : of, 52, 50); box.append(canvas); }
      text.append(make("b", say(`how.${key}`)), make("p", say(`how.${key}Text`)));
      item.append(box, text);
      return item;
    }));
    $("how-all").hidden = full;
    if (!$("relearn").dataset.asked) $("relearn").textContent = say("how.relearn");
  }
  function show(name, which) {
    if (which) tab = which;
    opened = $(name); back = document.activeElement;
    $("sheet-shade").hidden = opened.hidden = false;
    draw(); opened.querySelector(".scroll").scrollTop = 0; opened.querySelector(".close").focus();
    if (name === "records") void store.look();
  }
  function close() { if (!opened) return; opened.hidden = $("sheet-shade").hidden = true; opened = null; all = false; back?.focus?.(); }

  $("records-open").addEventListener("click", () => show("records", store.told.records?.lesson === 0 ? tab : "me"));
  $("daily-open").addEventListener("click", () => show("records", "today"));
  $("week-open").addEventListener("click", () => show("records", "week"));
  $("how-open").addEventListener("click", () => show("how"));
  $("sheet-shade").addEventListener("click", close);
  for (const button of document.querySelectorAll(".close")) button.addEventListener("click", close);
  for (const button of $("records").querySelectorAll("[data-tab]")) button.addEventListener("click", () => { tab = button.dataset.tab; draw(); });
  $("nameless").addEventListener("change", () => void store.set({ nameless: $("nameless").checked }));
  const asked = (button, sure, act) => { button.dataset.asked = "1"; press(button, sure, async () => { delete button.dataset.asked; await act(); }); setTimeout(() => { delete button.dataset.asked; }, 4100); };
  $("clear").addEventListener("click", () => asked($("clear"), say("records.clearSure"), async () => { try { await store.clear(); } catch { $("clear").textContent = say("trouble"); } }));
  $("how-all").addEventListener("click", () => { all = true; draw(); });
  $("relearn").addEventListener("click", () => asked($("relearn"), say("how.relearnSure"), async () => { if (await store.set({ lesson: 1 })) { close(); await relearn(); } }));

  return {
    ranking, close, open: () => opened !== null, redraw: draw,
    home({ told, sea, full, scoreOf }) {
      $("daily").hidden = $("week").hidden = !full;
      if (!full) return;
      if (!wasDaily) { wasDaily = true; if (!told.seen.includes("sea") && !told.isles.some(Boolean)) { $("daily").classList.add("rise"); void store.set({ seen: "sea" }); } }
      const { today, yesterday } = told, now = sea && sea.day === today.day ? sea : null, old = sea && sea.day !== today.day ? sea : null, done = today.state === "done", go = $("daily-go");
      $("daily-state").textContent = done ? (today.mine ? `${say("daily.done", { score: number(today.score) })} · ${say("daily.placeOf", { place: number(today.mine.place), count: number(today.of) })}` : say("daily.cleared")) : say("daily.about");
      const names = today.weathers.map((weather) => namesOf(weather).map((name) => say(`weather.${name}`)).join(" + ")).join(", ");
      $("daily-sky").replaceChildren(...today.weathers.map((weather) => { const each = make("span"); each.append(...icons(weather, 24)); return each; }));
      $("daily-sky").title = say("daily.weathers", { names }); $("daily-sky").setAttribute("role", "img"); $("daily-sky").setAttribute("aria-label", $("daily-sky").title);
      go.hidden = done; if (!done) go.textContent = now ? say("daily.on", { score: number(scoreOf(now)?.score ?? 0) }) : say("daily.go");
      $("daily-old").hidden = !old; $("daily-old").textContent = say("daily.old");
      weekIsles($("week-isles"), told);
      $("daily-first").textContent = done ? left(today.left) : yesterday.first ? [say("daily.first", { name: nameOf(yesterday.first), score: number(yesterday.first.score) }), yesterday.mine && !yesterday.mine.mine ? "" : ""].filter(Boolean).join(" · ") : "";
      if (done && yesterday.first) $("daily-first").textContent += ` · ${say("daily.first", { name: nameOf(yesterday.first), score: number(yesterday.first.score) })}`;
      $("daily-first").style.display = done ? "block" : "";
      $("daily-open").setAttribute("aria-label", say("records.today")); $("week-open").setAttribute("aria-label", say("records.week"));
      $("week-line").textContent = told.mine ? say("week.mine", { place: number(told.mine.place), score: number(told.mine.score) }) : told.week.length ? "" : say("week.none");
      drawRanking($("week-top"), { ranking: told.week, mine: told.mine }, { say, number }, 3);
    },
    /** How a run ended: first by itself, then with what the server made of it. */
    end({ run, which, before, waiting, low, result, late }) {
      const told = store.told.records ?? {}, sea = which === "sea", lesson = run.lesson > 0, short = waiting.find((each) => each.waits === 1), card = $("end");
      card.classList.toggle("isle-first", lesson);
      $("end-why").textContent = sea ? say("daily.title") : say(run.done ? "end.done" : "end.why");
      $("end-more").textContent = low || run.done ? "" : waiting.length ? say("end.boats", { count: waiting.length }) : say("end.apart");
      const shortBox = $("end-short"); shortBox.hidden = !short || run.done || low || card.classList.contains("beside");
      if (!shortBox.hidden && !last) { const canvas = make("canvas"); picture(canvas, `boat-${boatKind(short.room)}${end()}`, 34, 30); shortBox.replaceChildren(canvas); }
      const crowned = !card.classList.contains("beside") && innerHeight >= 640; picture($("end-isle"), `isle-${run.largest}${end()}`, crowned ? 158 : 92, crowned ? 150 : 88); $("end-isle").hidden = low;
      $("end-kind").textContent = lesson ? say("isle")[run.largest - 1] : say("end.score");
      const best = result?.before ?? before, bestLine = $("end-best"), bar = $("end-bar"), newBest = !lesson && !sea && run.score > best && best > 0;
      bestLine.className = newBest ? "new" : ""; bar.hidden = true;
      if (late) bestLine.textContent = say("end.later");
      else if (sea) bestLine.textContent = result?.place ? say("daily.placeOf", { place: number(result.place), count: number(told.today?.of ?? result.place) }) : "";
      else if (lesson) bestLine.textContent = "";
      else if (newBest || (!best && run.score)) { bestLine.textContent = say("end.new"); bestLine.className = "new"; }
      else { bestLine.textContent = run.score >= best ? "" : say("end.toBest", { score: number(best - run.score) }); bar.hidden = low; bar.firstElementChild.style.width = `${Math.round(run.score / Math.max(1, best) * 100)}%`; }
      if (!sea && !lesson && result?.place && result.place <= 10 && told.week?.length > 1 && told.mine?.score === run.score) bestLine.append(make("small", say("end.place", { place: number(result.place) })));
      const boats = $("end-boats");
      boats.replaceChildren();
      if (!low) { if (sea && told.today) boats.append(left(told.today.left)); else if (run.sent) { boats.append(`${say("end.sent", { count: run.sent })}, `, make("b", say("end.earned", { score: number(run.boats) }))); } }
      $("end-week").hidden = !sea; if (sea && told.isles) weekIsles($("end-week"), told);
      const next = lesson && result ? told.lesson : -1; $("end-next").hidden = low || !(lesson && next !== 1 && next >= 0);
      if (!$("end-next").hidden) { picture($("end-next").querySelector("canvas"), next === 2 ? `boat-1${end()}` : next === 3 ? "ebb" : `isle-${Math.max(8, told.largest)}${end()}`, 40, 36); $("end-next").querySelector("span").textContent = `${say("end.next")}: ${say(`teach.${next}`)}`; }
      $("again").textContent = say(sea ? "daily.normal" : "end.again");
    },
  };
}
