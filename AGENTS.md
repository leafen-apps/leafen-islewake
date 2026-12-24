# Working on this code

An app for [Leafen](https://github.com/leafen-org/leafen), on its app platform.

- `leafen-service-app.json` says what it is and what it may reach. `ui/` is its
  screen, `worker/` what runs on the server, `data/` the steps of its database.
- `worker/host.go`, `ui/leafen.js` and `ui/leafen-doc.js` are copies of Leafen's
  SDK. Don't change them here.
- Every word people read is in `ui/locales/`, English first.
- A step in `data/` that went out never changes: add the next.
- Keep the rules apart from drawing, and test them.
- Build the worker, which needs only Go:

      cd worker && GOOS=wasip1 GOARCH=wasm go build -buildmode=c-shared -o ../workers/main.wasm .

- `ui/rules.js` and `worker/rules.go` are the same rules twice: the worker plays a
  run's moves again before its score counts. After a change to them, `node
  tests/record.mjs` writes `tests/runs.json`, which holds each to the other.
- `ui/scene.js` draws the board and `ui/sea.js` the water, `ui/home.js` the first
  screen, `ui/teach.js` says what is told when, `ui/sound.js` makes every sound.
  After a new picture in `ui/art`: `node tests/boxes.mjs`.
- `node --test tests/*.test.mjs` tests all of it, with Node 22 or later and, for
  `screen` and `fit`, Playwright; `cd worker && go test ./...` the worker's rules.
  `node tests/serve.mjs` opens the game in a browser without Leafen.
- `leafen app build` packs the app, and `leafen app dev` tries it on a Leafen of
  its own.
- Say what you tried and what you did not.
