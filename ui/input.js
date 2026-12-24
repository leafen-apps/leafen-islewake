// Reads a push from where a finger or a mouse goes, apart from the screen:
// a quick one counts the moment it is far enough, a slow one is given room to
// look first, and going back takes it back.
import { DOWN, LEFT, RIGHT, UP } from "./rules.js";

const START = 8, FAR = 26, SLOW_FAR = 56, SLOW = 180, BACK = 8, FLICK = 12, FAST = .4, LEAN = 1.3, WINDOW = 80;

/** Tells `push(direction)`, `follow(direction, how far in pixels, 0…1 of the look ahead)` and `release()`. */
export function pushReader({ push, follow, release }) {
  let on = null;
  const directionOf = (x, y) => (Math.abs(x) >= Math.abs(y) ? (x > 0 ? RIGHT : LEFT) : y > 0 ? DOWN : UP);
  const along = (direction, x, y) => [-y, x, y, -x][direction];
  const across = (direction, x, y) => Math.abs(direction === UP || direction === DOWN ? x : y);
  const speed = (direction, time) => {
    const from = on.path.find((each) => time - each.time <= WINDOW) ?? on.path[0], to = on.path.at(-1);
    return to.time > from.time ? along(direction, to.x - from.x, to.y - from.y) / (to.time - from.time) : 0;
  };
  const letGo = () => { if (on.following) release(); on.following = false; };
  const done = (direction) => { on.done = true; push(direction); };
  const look = (time) => Math.min(1, Math.max(0, (time - on.since - 90) / 100));
  return {
    down(x, y, time) { on = { first: { x, y }, x, y, path: [{ x, y, time }], since: 0, direction: -1, peak: 0, slow: false, back: -1, following: false, done: false }; },
    move(x, y, time) {
      if (!on || on.done) return;
      on.path.push({ x, y, time });
      while (on.path.length > 2 && time - on.path[1].time > WINDOW) on.path.shift();
      // Taken back: the innermost point it came to is where the next push begins, no further than where the finger first was.
      if (on.back >= 0) {
        const inward = -along(on.back, x - on.x, y - on.y), room = along(on.back, on.x - on.first.x, on.y - on.first.y);
        if (inward > 0 && room > 0) { const by = Math.min(inward, room); if (on.back === UP || on.back === DOWN) on.y += on.back === UP ? by : -by; else on.x += on.back === LEFT ? by : -by; }
      }
      const dx = x - on.x, dy = y - on.y, direction = directionOf(dx, dy), far = along(direction, dx, dy);
      if (far <= START) { letGo(); on.direction = -1; on.peak = 0; on.since = 0; on.slow = false; return; }
      if (direction !== on.direction) { on.direction = direction; on.peak = far; on.since = time; on.slow = false; }
      on.peak = Math.max(on.peak, far);
      if (on.peak - far >= BACK) { letGo(); on.back = direction; on.x = x; on.y = y; on.direction = -1; on.peak = 0; on.slow = false; return; }
      const straight = far >= across(direction, dx, dy) * LEAN;
      if (far >= FAR && straight) {
        if (!on.slow && time - on.since > SLOW) on.slow = true;
        if (!on.slow || far >= SLOW_FAR || speed(direction, time) > FAST) return done(direction);
      }
      on.following = true;
      follow(direction, far - START, look(time));
    },
    /** Time goes on under a finger that rests. */
    tick(time) {
      if (!on || on.done || !on.following) return;
      const { x, y } = on.path.at(-1);
      follow(on.direction, along(on.direction, x - on.x, y - on.y) - START, look(time));
    },
    up(time) {
      if (!on) return;
      if (!on.done && on.direction >= 0) {
        const { x, y } = on.path.at(-1), far = along(on.direction, x - on.x, y - on.y), straight = far >= across(on.direction, x - on.x, y - on.y) * LEAN;
        if (straight && (far >= FAR || (far >= FLICK && speed(on.direction, time) >= FAST))) { const { direction } = on; on = null; return push(direction); }
      }
      if (!on.done) letGo();
      on = null;
    },
    /** The touch was taken away: nothing was pushed. */
    cancel() { if (on && !on.done) letGo(); on = null; },
    held: () => on !== null,
  };
}

const KEYS = { ArrowUp: UP, KeyW: UP, ArrowRight: RIGHT, KeyD: RIGHT, ArrowDown: DOWN, KeyS: DOWN, ArrowLeft: LEFT, KeyA: LEFT };
export const directionOfKey = (event) => KEYS[event.code] ?? KEYS[event.key];
