// Shared by games, with nothing of this one in it: what a person plays and
// played, between this screen and the server.
//
// A run is a ticket the worker gave (its seed) and the moves made on it; the
// worker plays them again to know what they came to. The run that is going is
// saved as it goes, by the screen that was opened last. A run that ended while
// the connection was gone waits here, and in the browser in case the page
// closes, and goes to the server when it is back.
import { recall, remember, run as ask } from "../leafen.js";

const soonest = 3000, latest = 60000, idle = 1200, every = 10;

/** `changed()` after anything new is known; `stopped(why)` where another screen goes on, or the run is over or split there. */
export function openStore({ changed, stopped }) {
  let screen = "", tickets = [], opening = null, rest = soonest, retry = 0, sending = false, saveTimer = 0, saving = null;
  const told = { records: null, trouble: false, elsewhere: false, waiting: [] };
  const games = { run: null, sea: null };     // what is being played here: { ticket, seed, lesson, moves, day }
  const saved = { run: "", sea: "" };         // the moves the server is known to have

  const heard = (answer) => {
    if (!answer) return;
    if (answer.tickets) tickets.push(...answer.tickets.filter((each) => !tickets.some((have) => have.ticket === each.ticket)));
    if (answer.records) { told.records = answer.records; void remember("records", answer.records); }
  };
  const failed = () => {
    told.trouble = true;
    clearTimeout(retry);
    retry = setTimeout(() => void send(), rest);
    rest = Math.min(rest * 2, latest);
    changed();
  };
  const reached = () => { rest = soonest; if (!told.trouble) return; told.trouble = false; changed(); void send(); };   // back again: what waited goes at once
  const keepHere = (which) => void remember(which, games[which]);

  /** Makes this the screen that goes on, and answers what was going: { run, sea }. */
  const open = () => opening ??= ask("open", {}).then((answer) => {
    screen = answer.screen;
    tickets = [];
    told.elsewhere = false;
    heard(answer);
    reached();
    saved.run = answer.run?.moves ?? ""; saved.sea = answer.sea?.moves ?? "";
    void send();
    return { run: answer.run ?? null, sea: answer.sea ?? null };
  }).finally(() => { opening = null; });

  // Everything that waits goes in its order: runs that ended, then those going.
  async function send() {
    if (sending || !screen) return;
    sending = true;
    clearTimeout(retry); clearTimeout(saveTimer);
    try {
      while (told.waiting.length) {
        const next = told.waiting[0], { heardBy, ...line } = next;
        const answer = await ask("finish", { screen, ...line });
        told.waiting = told.waiting.filter((each) => each !== next);
        void remember("waiting", told.waiting.map(({ heardBy: _, ...each }) => each));
        heard(answer);
        reached();
        next.heardBy?.(answer);
        changed();
      }
      for (const which of ["run", "sea"]) {
        const game = games[which];
        if (!game || told.elsewhere || !game.moves || game.moves === saved[which]) continue;
        const moves = game.moves, answer = await ask("save", { screen, ticket: game.ticket, lesson: game.lesson ?? 0, moves });
        reached();
        if (answer.ok) { if (games[which]?.ticket === game.ticket) saved[which] = moves; }
        else { if (answer.stopped === "elsewhere") told.elsewhere = true; stopped(answer.stopped, which); }
      }
    } catch { failed(); } finally { sending = false; }
    if (!told.trouble && !told.elsewhere && ["run", "sea"].some((which) => games[which] && games[which].moves.length >= saved[which].length + every)) void send();
  }
  addEventListener("online", () => void send());

  return {
    told, open, send, games,
    reached: () => screen !== "",
    ticketsLeft: () => tickets.length,
    /** A ticket for a new run, at once where one is in hand; an error where none can be had. */
    async ticket() {
      if (!tickets.length) await open();
      return tickets.shift();
    },
    /** Takes up a run to keep: `which` is "run", or "sea" for the day's one. */
    play(which, game, known = "") { games[which] = game; saved[which] = known; keepHere(which); },
    moved(which, moves) {
      const game = games[which];
      if (!game) return;
      game.moves = moves;
      keepHere(which);
      clearTimeout(saveTimer);
      if (told.elsewhere) return;
      if (which === "sea" || moves.length - saved[which].length >= every) { if (!told.trouble) void send(); }
      if (!told.trouble) saveTimer = setTimeout(() => void send(), idle);
    },
    /** A run is over, or left: its line goes to the server, now or once it can. */
    finish(which, line = games[which]) {
      if (games[which]?.ticket === line.ticket) { games[which] = null; saved[which] = ""; void remember(which, null); }
      if (!line.moves) return Promise.resolve(null);
      return new Promise((heardBy) => {
        told.waiting.push({ ticket: line.ticket, lesson: line.lesson ?? 0, moves: line.moves, heardBy });
        void remember("waiting", told.waiting.map(({ heardBy: _, ...each }) => each));
        void send();
      });
    },
    async takeSea() { const answer = await ask("sea", { screen }); heard(answer); reached(); saved.sea = answer.sea?.moves ?? ""; return answer.sea; },
    async set(what) { try { heard(await ask("set", { screen, ...what })); reached(); changed(); return true; } catch { told.trouble = true; changed(); return false; } },
    async clear() { heard(await ask("clear", { screen })); changed(); },
    look: () => (screen ? ask("look", { screen }).then((answer) => { heard(answer); reached(); changed(); }).catch(() => {}) : undefined),
    /** What the last visit left in the browser, till the server answers. */
    async left() {
      const [records, waiting, run, sea] = await Promise.all(["records", "waiting", "run", "sea"].map((each) => recall(each).catch(() => undefined)));
      if (records && !told.records) told.records = records;
      if (waiting?.length) told.waiting.unshift(...waiting);
      return { run: run ?? null, sea: sea ?? null };
    },
  };
}

/** Which of two lines of one ticket goes on: the server's, or the one here where it only goes further. */
export const longer = (there, here) => (here && there && here.ticket === there.ticket && here.moves.startsWith(there.moves) ? { ...there, moves: here.moves } : there);
