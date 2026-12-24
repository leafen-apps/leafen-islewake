// Tries the app here without a Leafen:  node tests/serve.mjs [port]
// The screen runs in a sealed frame, with the SDK's own ui/leafen.js in it; the
// page around it (tests/page.html) answers as Leafen's would, and the built
// worker runs behind it with its data in memory. ?language=ko&person=min&theme=dark
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, normalize } from "node:path";
import { openHost } from "./host.mjs";

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".webm": "audio/webm" };
/** A browser test has the worker (run), its data, its clock (at) and the address. options are openHost's. */
export async function serve(port = 8017, options = {}) {
  const host = await openHost({ people: { dana: "Dana", min: "민서", jo: "Jo" }, ...options });
  const server = createServer(async (asked, answer) => {
    const { pathname } = new URL(asked.url, "http://here");
    if (pathname === "/run") {
      let text = "";
      for await (const piece of asked) text += piece;
      const { action, input, person } = JSON.parse(text);
      answer.setHeader("content-type", "application/json");
      return answer.end(JSON.stringify(await host.run(action, input, person).catch((error) => ({ ok: false, error: "app_failed", message: error.message }))));
    }
    const name = pathname === "/" ? "tests/page.html" : normalize(pathname).slice(1);
    try {
      if (name !== "tests/page.html" && !name.startsWith("ui/")) throw new Error();
      const file = readFileSync(new URL(`../${name}`, import.meta.url));
      answer.setHeader("content-type", types[extname(name)] ?? "application/octet-stream");
      if (name.startsWith("ui/")) {
        answer.setHeader("access-control-allow-origin", "*");
        answer.setHeader("content-security-policy", "sandbox allow-scripts; default-src 'none'; script-src http: 'unsafe-inline'; style-src http: 'unsafe-inline'; img-src http: data: blob:; font-src http: data:; media-src http: data: blob:; connect-src 'none'");
      }
      answer.end(file);
    } catch { answer.statusCode = 404; answer.end(); }
  });
  await new Promise((done) => server.listen(port, done));
  return { ...host, server, address: `http://localhost:${server.address().port}/` };
}
if (process.argv[1] === new URL(import.meta.url).pathname) console.log((await serve(Number(process.argv[2]) || 8017)).address);
