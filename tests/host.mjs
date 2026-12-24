// A small stand-in for Leafen around the built worker: the Extism calls, the
// app's SQLite file and people's names, as docs/leafen-guide.md describes them.
// It is for trying the worker here; it is no Leafen, and never in the package.
import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { WASI } from "node:wasi";

const here = (name) => new URL(`../${name}`, import.meta.url);
const reasons = { 1555: "unique", 2067: "unique", 8: "changes_something" };   // SQLite's own numbers
export const manifest = JSON.parse(readFileSync(here("leafen-service-app.json")));

/** What a run of Leafen's may take. */
const MOST_CALLS = 200, MOST_ROWS = 1000, MOST_BYTES = 1 << 20;

/**
 * `now` is where the clock begins, and stands still there: at(time) moves it. Without it, the time is the real one.
 * `watch` is told each call for the app's data before it is made, and may change what is there meanwhile.
 */
export async function openHost({ people = { dana: "Dana" }, now, watch } = {}) {
  let clock = now === undefined ? null : new Date(now);
  const time = () => clock ?? new Date();
  if (!existsSync(here("workers/main.wasm"))) throw new Error("Build the worker first: AGENTS.md says how.");
  const module = await WebAssembly.compile(readFileSync(here("workers/main.wasm")));
  const data = new DatabaseSync(":memory:");
  data.exec(readFileSync(here("data/1.sql"), "utf8"));

  const one = ({ kind, sql, args, expectChanges }) => {
    if (args.some((each) => typeof each === "boolean")) throw new Error("a value that isn't one of SQLite's");
    if (args.some((each) => typeof each === "string" && each.length > MOST_BYTES)) throw Object.assign(new Error("a value too large"), { reason: "size" });
    const statement = data.prepare(sql);
    if (kind === "query") {
      statement.setReturnArrays(true);
      const rows = statement.all(...args);
      if (rows.length > MOST_ROWS) throw Object.assign(new Error("too many rows"), { reason: "size" });
      return { rows };
    }
    const { changes, lastInsertRowid } = statement.run(...args);
    if (expectChanges !== undefined && changes !== expectChanges) throw Object.assign(new Error("changes"), { reason: "changes" });
    return { changes, lastInsertId: lastInsertRowid };
  };
  const sql = (asked) => {
    watch?.(asked, data);
    if (asked.kind !== "batch") return one(asked);
    data.exec("BEGIN");
    let at = 0;
    try {
      const results = asked.statements.map((each, index) => { at = index; return one(each); });
      data.exec("COMMIT");
      return { results };
    } catch (error) {
      data.exec("ROLLBACK");
      throw Object.assign(error, { statement: at });
    }
  };

  /** Runs an action: { ok, output } or { ok: false, error, message }. */
  async function run(action, input, person = "dana") {
    if (!manifest.actions.includes(action)) return { ok: false, error: "unknown_action", message: "No such action." };
    const kept = new Map();
    let top = 8n, output = null, refusal = null, calls = 0;
    const keep = (bytes) => { const at = top; kept.set(at, bytes); top += BigInt(bytes.length) + 8n; return at; };
    const block = (offset) => { for (const [at, bytes] of kept) if (offset >= at && offset < at + BigInt(bytes.length || 1)) return [bytes, Number(offset - at)]; throw new Error("no such memory"); };
    const view = (offset) => { const [bytes, at] = block(offset); return [new DataView(bytes.buffer, bytes.byteOffset), at]; };
    const told = new TextEncoder().encode(JSON.stringify({
      action, input, by: "person", now: time().toISOString(), language: "ko",
      ...(person ? { person: { id: person, name: people[person] } } : {}),
    }));
    const answering = (does) => (offset) => {
      let answer;
      try {
        if (++calls > MOST_CALLS) throw new Error("too many host calls");
        answer = does(JSON.parse(new TextDecoder().decode(kept.get(offset))));
      } catch (error) { answer = { error: error.message, reason: error.reason ?? reasons[error.errcode] ?? (error.errcode % 256 === 19 ? "constraint" : "sql"), statement: error.statement }; }
      return keep(new TextEncoder().encode(JSON.stringify(answer)));
    };
    const env = {
      input_length: () => BigInt(told.length),
      input_load_u8: (at) => told[Number(at)],
      alloc: (length) => keep(new Uint8Array(Number(length))),
      free: (at) => void kept.delete(at),
      length: (at) => BigInt(kept.get(at)?.length ?? 0),
      store_u8: (at, value) => { const [bytes, index] = block(at); bytes[index] = value; },
      load_u8: (at) => { const [bytes, index] = block(at); return bytes[index]; },
      store_u64: (at, value) => { const [bytes, index] = view(at); bytes.setBigUint64(index, BigInt.asUintN(64, value), true); },
      load_u64: (at) => { const [bytes, index] = view(at); return bytes.getBigUint64(index, true); },
      output_set: (at) => { output = kept.get(at); },
      error_set: (at) => { refusal = kept.get(at); },
    };
    const user = {
      leafen_sql: answering(sql),
      leafen_people: answering(({ people: asked }) => ({
        may: Object.fromEntries(asked.map((id) => [id, id in people])),
        names: Object.fromEntries(asked.filter((id) => id in people).map((id) => [id, people[id]])),
      })),
    };
    const wasi = new WASI({ version: "preview1" });
    // The worker's own clock tells the same time as the platform does.
    const { wasi_snapshot_preview1: system } = wasi.getImportObject();
    const clock_time_get = (id, precision, at) => {
      if (id !== 0 || !clock) return system.clock_time_get(id, precision, at);
      new DataView(instance.exports.memory.buffer).setBigUint64(at, BigInt(clock.getTime()) * 1000000n, true);
      return 0;
    };
    const instance = await WebAssembly.instantiate(module, {
      wasi_snapshot_preview1: { ...system, clock_time_get }, "extism:host/env": env,
      "extism:host/user": new Proxy(user, { get: (has, name) => has[name] ?? (() => { throw new Error(`${name} isn't here`); }), has: () => true }),
    });
    wasi.initialize(instance);
    // An action of the manifest's reads can change nothing.
    data.exec(`PRAGMA query_only = ${manifest.reads.includes(action) ? 1 : 0}`);
    const code = instance.exports[action]();
    data.exec("PRAGMA query_only = 0");
    if (code !== 0) return { ok: false, error: "app_refused", message: new TextDecoder().decode(refusal) };
    return { ok: true, output: JSON.parse(new TextDecoder().decode(output)) };
  }
  return { run, data, people, at: (time) => { clock = time === undefined ? null : new Date(time); } };
}
