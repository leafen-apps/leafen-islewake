// The sounds of the sea, made here with Web Audio alone: no files, no fetch.
// Every note is one of C D E G A. Nothing is told by sound only.

const VOICES = 16;      // notes at once; past that the oldest gives way
const LET_GO = 0.04;    // how fast it does, in seconds
const DOOR = 0.08;      // turning the sound off
const AHEAD = 0.012;    // a sound asked for now starts this much later, so its first moment is whole
const SEA = 0.05, TUNE = 0.06;

// How loud each is made, set so that alone it peaks at what tests/sound.test.mjs asks.
const LOUD = {
  push: 0.23, merge: 0.335, load: 0.21, sail: 0.355, gift: 0.35, wash: 0.265, isle: 0.085, boat: 0.103, weather: 0.2,
  clear: 0.106, danger: 0.16, relief: 0.122, found: 0.29, palace: 0.42, rise: 0.36, blocked: 0.23, over: 0.168, best: 0.263, button: 0.135,
};
const WAVES = 1;        // the same for the waves
const MAKEUP = 0.716;       // takes back what the compressor adds to a soft sound

const SWELL = 1, EBB = 2, LANE = 4;

// The nth note of C D E G A, counted from middle C.
const note = (n) => 261.63 * 2 ** (Math.floor(n / 5) + [0, 2, 4, 7, 9][((n % 5) + 5) % 5] / 12);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const pinkFrom = (random) => {
  let a = 0, b = 0, c = 0;
  return () => {
    const white = random() * 2 - 1;
    a = 0.99765 * a + white * 0.099046;
    b = 0.963 * b + white * 0.2965164;
    c = 0.57 * c + white * 1.0526913;
    return a + b + c + white * 0.1848;
  };
};

// Noise that loops without a seam, with no offset and a peak of 1.
function noise(context, seconds, pink, random) {
  const rate = context.sampleRate, length = Math.floor(rate * seconds), seam = Math.floor(rate * 0.25);
  const buffer = context.createBuffer(2, length, rate);
  for (let side = 0; side < 2; side++) {
    const next = pink ? pinkFrom(random) : () => random() * 2 - 1;
    const raw = Float32Array.from({ length: length + seam }, next), data = buffer.getChannelData(side);
    for (let i = 0; i < length; i++) {
      const part = (i / seam) * Math.PI / 2;
      data[i] = i < seam ? raw[i] * Math.sin(part) + raw[length + i] * Math.cos(part) : raw[i];
    }
    const mean = data.reduce((sum, each) => sum + each, 0) / length;
    let most = 0;
    for (let i = 0; i < length; i++) most = Math.max(most, Math.abs(data[i] -= mean));
    for (let i = 0; i < length; i++) data[i] /= most;
  }
  return buffer;
}

// A dark room: 1.6 seconds of noise that fades, and loses its highs as it does.
function room(context, random) {
  const rate = context.sampleRate, length = Math.floor(rate * 1.6), buffer = context.createBuffer(2, length, rate);
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side);
    let low = 0, lower = 0, energy = 0;
    for (let i = 0; i < length; i++) {
      const time = i / rate, soft = 1 - Math.exp(-2 * Math.PI * (500 + 3500 * Math.exp(-time * 4)) / rate);
      low += (random() * 2 - 1 - low) * soft;
      lower += (low - lower) * soft;
      data[i] = lower * Math.min(1, time / 0.012) * Math.exp(-time * 4.3) * Math.min(1, (1.6 - time) / 0.2);
      energy += data[i] ** 2;
    }
    for (let i = 0; i < length; i++) data[i] /= Math.sqrt(energy);
  }
  return buffer;
}

// Straight up to `knee`, then bending so that it never passes `top`. It takes
// in -4 to 4.
function bend(context, knee, top) {
  const shaper = context.createWaveShaper(), before = context.createGain(), curve = new Float32Array(8193);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 4096 - 1) * 4, size = Math.abs(x);
    curve[i] = size < knee ? x : Math.sign(x) * (knee + (top - knee) * Math.tanh((size - knee) / (top - knee)));
  }
  shaper.curve = curve;
  before.gain.value = 1 / 4;
  before.connect(shaper);
  return { input: before, output: shaper };
}

// The whole instrument on a context, live or offline.
export function build(context, random = Math.random) {
  const gain = (value, to) => {
    const node = context.createGain();
    node.gain.value = value;
    if (to) node.connect(to);
    return node;
  };
  const filter = (type, hz, q, to) => {
    const node = context.createBiquadFilter();
    node.type = type; node.frequency.value = hz; node.Q.value = q;
    if (to) node.connect(to);
    return node;
  };

  // bus -> no rumble -> warmth -> compressor -> ceiling -> door -> out
  const door = gain(0, context.destination), ceiling = bend(context, 0.6, 0.86), warmth = bend(context, 0.3, 1.6);
  ceiling.output.connect(door);
  const press = context.createDynamicsCompressor();
  press.threshold.value = -9; press.knee.value = 6; press.ratio.value = 4;
  press.attack.value = 0.003; press.release.value = 0.2;
  press.connect(gain(MAKEUP, ceiling.input));
  warmth.output.connect(press);
  const bus = filter("highpass", 30, 0.7, warmth.input);
  const echo = context.createConvolver();
  echo.normalize = false;
  echo.buffer = room(context, random);
  echo.connect(gain(0.18, bus));

  const white = noise(context, 2, false, random), pink = noise(context, 9, true, random);

  // A boat leaving halves the sea and its tune for a while; two do no more.
  const quiet = context.createWaveShaper(), sea = gain(1, bus);
  quiet.curve = Float32Array.from({ length: 257 }, (_, i) => Math.max(-0.5, Math.min(0, i / 128 - 1)));
  quiet.connect(sea.gain);
  const seaEcho = gain(1, echo);
  sea.connect(seaEcho);

  // Where the door is on its way, since not every browser tells.
  let doorway = { at: 0, now: 0, to: 0, takes: DOOR };
  const doorAt = () => doorway.now + (doorway.to - doorway.now) * clamp((context.currentTime - doorway.at) / doorway.takes, 0, 1);

  let voices = [];

  function voice(at, { pan = 0, far = 1, dark = 9000, to = bus } = {}) {
    const out = gain(1), place = context.createStereoPanner(), input = filter("lowpass", dark, 0.5, out);
    place.pan.value = clamp(pan, -1, 1) * 0.7;
    out.connect(place);
    place.connect(to);
    const send = to === bus ? gain(far, echo) : null;
    if (send) place.connect(send);
    const made = { at, end: at, out, place, send, input, sources: [], cut: Infinity };
    voices.push(made);
    return made;
  }

  function shape(param, at, { level, rise, fall, hold = 0 }) {
    // `fall` is the time to a hundredth; the rest dies away under it.
    const top = at + rise, end = top + hold + fall * 1.5;
    param.setValueAtTime(0, at);
    param.linearRampToValueAtTime(level, top);
    if (hold) param.setValueAtTime(level, top + hold);
    param.exponentialRampToValueAtTime(level / 1000, end);
    param.linearRampToValueAtTime(0, end + 0.015);
    return end + 0.015;
  }

  function sound(made, source, at, end, offset) {
    if (offset === undefined) source.start(at); else source.start(at, offset);
    source.stop(end + 0.005);
    made.sources.push(source);
    made.end = Math.max(made.end, end + 0.005);
  }

  function tone(made, hz, { wave = "sine", from, slide = 0.03, cents = 0, at = made.at, ...env }) {
    const source = context.createOscillator(), level = gain(0, made.input);
    source.type = wave;
    source.detune.value = cents;
    source.frequency.setValueAtTime(from ?? hz, at);
    if (from) source.frequency.exponentialRampToValueAtTime(hz, at + slide);
    source.connect(level);
    sound(made, source, at, shape(level.gain, at, env));
    return source;
  }

  // Two of a tone a hair apart, one softer, so that it lives and never cancels.
  function pair(made, hz, { level, cents = 3, ...rest }) {
    tone(made, hz, { ...rest, level: level * 0.7, cents: -cents });
    tone(made, hz, { ...rest, level: level * 0.3, cents: cents * 1.4 });
  }

  // Noise through a filter whose place moves: path is [[seconds, hz], ...].
  function breath(made, buffer, { type = "lowpass", q = 0.6, path, ...env }) {
    const source = context.createBufferSource(), level = gain(0, made.input), sieve = filter(type, path[0][1], q, level);
    source.buffer = buffer;
    source.loop = true;
    source.connect(sieve);
    sieve.frequency.setValueAtTime(path[0][1], made.at);
    for (const [time, hz] of path.slice(1)) sieve.frequency.exponentialRampToValueAtTime(hz, made.at + time);
    sound(made, source, made.at, shape(level.gain, made.at, env), random() * buffer.duration);
  }

  const bell = (at, hz, level, fall, pan) => {
    const made = voice(at, { pan, dark: 6500, far: 1.3 });
    pair(made, hz, { level: level * 0.74, rise: 0.003, fall });
    tone(made, hz / 2, { level: level * 0.1, rise: 0.012, fall: fall * 0.8 });
    tone(made, hz * 2.76, { level: level * 0.17, rise: 0.003, fall: fall * 0.4 });
    tone(made, hz * 5.4, { level: level * 0.06, rise: 0.003, fall: fall * 0.16 });
  };
  const glass = (at, hz, level, fall, pan) => {
    const made = voice(at, { pan, dark: 7000, far: 1.6 });
    pair(made, hz, { level: level * 0.8, rise: 0.003, fall, cents: 4 });
    tone(made, hz * 2, { level: level * 0.13, rise: 0.006, fall: fall * 0.6 });
    tone(made, hz * 4.02, { level: level * 0.07, rise: 0.003, fall: fall * 0.25 });
  };
  const pad = (at, hz, level, { rise, hold = 0, fall, pan = 0 }) => {
    const made = voice(at, { pan, dark: 1800, far: 1.6 });
    pair(made, hz, { level: level * 0.75, rise, hold, fall, cents: 5 });
    tone(made, hz, { wave: "triangle", level: level * 0.2, rise: rise * 1.4, hold, fall: fall * 0.8 });
    tone(made, hz * 2, { level: level * 0.08, rise: rise * 1.8, hold, fall: fall * 0.6 });
  };
  const horn = (at, hz, level, { rise, hold, fall, pan }) => {
    const made = voice(at, { pan, dark: 600, far: 3 });
    for (const cents of [-6, 5]) {
      tone(made, hz, { wave: "sawtooth", from: hz * 0.985, slide: 0.16, cents, level: level * (cents < 0 ? 0.5 : 0.3), rise, hold, fall });
    }
    tone(made, hz, { level: level * 0.35, rise, hold, fall });
  };
  const brass = (at, hz, level, fall, pan) => {
    const made = voice(at, { pan, dark: 3400, far: 1.3 });
    pair(made, hz, { wave: "triangle", level: level * 0.72, rise: 0.008, hold: 0.05, fall });
    tone(made, hz * 2, { level: level * 0.12, rise: 0.012, fall: fall * 0.7 });
    tone(made, hz * 2.76, { level: level * 0.1, rise: 0.003, fall: fall * 0.35 });
    tone(made, hz * 5.4, { level: level * 0.04, rise: 0.003, fall: fall * 0.15 });
  };
  const harp = (at, hz, level, pan) => {
    const made = voice(at, { pan, dark: 5000, far: 1.6 });
    pair(made, hz, { level: level * 0.7, rise: 0.005, fall: 1.1 });
    tone(made, hz, { wave: "triangle", level: level * 0.2, rise: 0.005, fall: 0.35 });
    tone(made, hz * 2, { level: level * 0.12, rise: 0.005, fall: 0.4 });
  };
  const drop = (at, from, hz, level, fall, pan) => {
    const made = voice(at, { pan, dark: 4000 });
    tone(made, hz, { from, slide: 0.03, level: level * 0.86, rise: 0.003, fall });
    tone(made, hz * 2, { from: from * 2, slide: 0.03, level: level * 0.14, rise: 0.003, fall: fall * 0.6 });
  };
  const spread = (i, count) => (count > 1 ? (i / (count - 1)) * 2 - 1 : 0);
  const CHORD = [0, 3, 5, 8];

  function hush(at) {
    const source = context.createConstantSource(), level = gain(0, quiet);
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(-0.5, at + 0.08);
    level.gain.setValueAtTime(-0.5, at + 0.6);
    level.gain.linearRampToValueAtTime(0, at + 1.1);
    source.connect(level);
    source.start(at);
    source.stop(at + 1.15);
    return source;
  }

  // Each takes its time, its level and what play was given.
  const recipes = {
    push(at, loud, { pan }) {
      breath(voice(at, { pan, dark: 2500 }), white, { type: "bandpass", q: 0.9, path: [[0, 900], [0.13, 400]], level: loud, rise: 0.01, fall: 0.12 });
    },
    merge(at, loud, { pan, level, index }) {
      const size = clamp(level || 2, 2, 14), big = clamp((size - 5) / 5, 0, 1);
      const hz = note(size - 2) * (1 + (random() - 0.5) * 0.01), fall = 0.26 + 0.34 * big, top = loud * 0.9 ** index * (size >= 6 ? 0.68 : 1);
      const made = voice(at, { pan, dark: 2600 + hz * 2, far: 0.8 + 0.7 * big });
      const env = { from: hz * 0.7, rise: 0.004, hold: 0.025, fall };
      pair(made, hz, { ...env, level: top * 0.78, cents: 2 });
      tone(made, hz, { ...env, wave: "triangle", level: top * 0.2, fall: fall * 0.7 });
      if (size >= 6) tone(made, hz / 2, { level: top * 0.2, rise: 0.012, fall: fall * 1.2 });
      if (size >= 10) tone(made, hz * 3, { level: top * 0.09, rise: 0.003, fall: fall * 0.8 });
    },
    load(at, loud, { pan, index }) {
      const hz = note(2 + clamp(index, 1, 5)), made = voice(at, { pan, dark: 1800, far: 0.7 });
      pair(made, hz, { wave: "triangle", level: loud * 0.8, rise: 0.002, fall: 0.09 });
      tone(made, hz * 2.4, { level: loud * 0.16, rise: 0.002, fall: 0.03 });
      breath(made, white, { path: [[0, 1800], [0.02, 900]], level: loud * 0.7, rise: 0.002, fall: 0.008 });
    },
    sail(at, loud, { pan }) {
      bell(at, note(5), loud, 1.1, pan);
      bell(at + 0.09, note(8), loud * 0.8, 1.1, pan);
    },
    gift(at, loud, { pan, index }) {
      bell(at, note(7 + clamp(index, 0, 3)), loud, 0.4, pan);
    },
    wash(at, loud, { pan }) {
      breath(voice(at, { pan, far: 1.5 }), pink, { path: [[0, 300], [0.28, 2400], [1.05, 300]], level: loud * 1.3, rise: 0.12, hold: 0.12, fall: 0.8 });
      [0, 3, 7].forEach((n, i) => pad(at, note(n), loud * 0.26, { rise: 0.12, hold: 0.1, fall: 0.9, pan: pan + spread(i, 3) * 0.4 }));
    },
    isle(at, loud, { pan }) {
      drop(at, 500, 800, loud, 0.06, pan);
    },
    boat(at, loud, { pan }) {
      horn(at, note(-4), loud * 0.62, { rise: 0.08, hold: 0.3, fall: 0.5, pan });
      horn(at, note(-2), loud * 0.44, { rise: 0.1, hold: 0.28, fall: 0.5, pan });
    },
    weather(at, loud, { level }) {
      const rolling = (level & SWELL ? 1 : 0) + (level & EBB ? 1 : 0) + (level & LANE ? 1 : 0), each = loud / Math.sqrt(rolling || 1);
      if (level & SWELL) {
        const made = voice(at, { pan: -0.8, far: 1.5 });
        made.place.pan.setValueAtTime(-0.56, at);
        made.place.pan.linearRampToValueAtTime(0.3, at + 1.6);
        breath(made, pink, { path: [[0, 140], [1, 620], [2, 200]], level: each * 1.75, rise: 1, fall: 0.7 });
      }
      if (level & EBB) {
        const made = voice(at, { far: 1.8 });
        made.place.pan.setValueAtTime(0, at);
        made.place.pan.linearRampToValueAtTime(0.6, at + 1.6);
        breath(made, pink, { path: [[0, 1300], [1.5, 220]], level: each * 2.05, rise: 0.09, fall: 1.1 });
      }
      if (level & LANE) {
        horn(at, note(-4), each * 0.72, { rise: 0.08, hold: 0.22, fall: 0.4, pan: -0.6 });
        horn(at + 0.55, note(-2), each * 0.72, { rise: 0.08, hold: 0.3, fall: 0.5, pan: 0.6 });
      }
    },
    clear(at, loud, { pan }) {
      [8, 10].forEach((n, i) => glass(at + i * 0.14, note(n), loud, 0.7, pan + spread(i, 2) * 0.3));
    },
    danger(at, loud, { pan }) {
      // The upper two let a phone's small speaker say it too.
      const made = voice(at, { pan, dark: 700, far: 1.4 });
      pair(made, note(-5), { level: loud * 0.8, rise: 0.04, hold: 0.08, fall: 0.5, cents: 5 });
      tone(made, note(0), { level: loud * 0.22, rise: 0.05, hold: 0.05, fall: 0.4 });
      tone(made, note(3), { level: loud * 0.08, rise: 0.06, fall: 0.35 });
    },
    relief(at, loud, { pan }) {
      [5, 7, 8].forEach((n, i) => glass(at + i * 0.11, note(n), loud, 0.5, pan + spread(i, 3) * 0.3));
    },
    found(at, loud, { pan, level }) {
      // The bigger the island, the longer the last note rings.
      const ring = 0.5 + 0.08 * clamp(level - 8, 0, 5);
      [5, 7, 8, 10].forEach((n, i) => brass(at + i * 0.09, note(n), loud * (i === 3 ? 1 : 0.85), i === 3 ? ring : 0.4, pan + spread(i, 4) * 0.25));
    },
    palace(at, loud) {
      [5, 7, 8, 10].forEach((n, i) => {
        brass(at + i * 0.09, note(n), loud * 0.5, i === 3 ? 1.1 : 0.4, -0.35);
        brass(at + i * 0.09 + 0.012, note(n - 5), loud * 0.4, i === 3 ? 1.1 : 0.4, 0.35);
      });
      CHORD.forEach((n, i) => pad(at + 0.27, note(n), loud * 0.34, { rise: 0.14, hold: 0.7, fall: 1.15, pan: spread(i, 4) * 0.8 }));
    },
    rise(at, loud) {
      [0, 2, 3, 5, 7, 8, 10, 12, 13, 15].forEach((n, i) => harp(at + i * 0.1, note(n), loud * (0.62 - i * 0.022), spread(i, 10) * 0.7));
      CHORD.forEach((n, i) => pad(at + 0.1, note(n), loud * 0.17, { rise: 0.7, hold: 0.5, fall: 2.1, pan: spread(i, 4) }));
    },
    blocked(at, loud, { pan }) {
      const made = voice(at, { pan, dark: 600, far: 0.5 });
      tone(made, note(-6), { level: loud * 0.85, rise: 0.004, fall: 0.09 });
      tone(made, note(-1), { level: loud * 0.28, rise: 0.004, fall: 0.06 });
    },
    over(at, loud, { pan }) {
      [4, 3, 2].forEach((n, i) => {
        const made = voice(at + i * 0.3, { pan, dark: 1600, far: 1.8 });
        pair(made, note(n), { level: loud * 0.75, rise: 0.02, fall: 0.7 });
        tone(made, note(n), { wave: "triangle", level: loud * 0.2, rise: 0.02, fall: 0.5 });
        tone(made, note(n - 5), { level: loud * 0.15, rise: 0.04, fall: 0.7 });
      });
    },
    best(at, loud, { pan }) {
      [5, 6, 7, 8, 10].forEach((n, i) => bell(at + i * 0.1, note(n), loud * (0.72 + i * 0.07), 0.7, pan + spread(i, 5) * 0.4));
    },
    button(at, loud, { pan }) {
      drop(at, 560, 700, loud, 0.05, pan);
    },
  };

  const stop = (made) => {
    for (const source of made.sources) source.stop(0);
    made.out.disconnect();
    made.place.disconnect();
  };

  // Lets go of what has ended, and of the oldest where too many would sound.
  function settle() {
    const now = context.currentTime;
    voices = voices.filter((each) => {
      if (Math.min(each.end, each.cut) + 0.05 > now) return true;
      stop(each);
      return false;
    }).sort((a, b) => a.at - b.at);
    voices.forEach((late, i) => {
      const sounding = voices.slice(0, i).filter((each) => Math.min(each.end, each.cut) > late.at);
      for (const old of sounding.slice(0, Math.max(0, sounding.length - VOICES + 1))) {
        const from = Math.max(now, late.at - LET_GO);
        if (old.cut <= from + LET_GO) continue;
        old.cut = from + LET_GO;
        old.out.gain.cancelScheduledValues(0);
        old.out.gain.setValueAtTime(1, from);
        old.out.gain.linearRampToValueAtTime(0, old.cut);
        for (const source of old.sources) source.stop(old.cut + 0.005);
      }
    });
  }

  function make(at, work) {
    const before = new Set(voices);
    work();
    const mine = voices.filter((each) => !before.has(each));
    settle();
    return mine;
  }

  // pan: -1 to 1. level: the island's, or the weather's bits. index: the place
  // among the merges or gifts of one move, from 0, or the filled crates, from 1.
  // count: how many alike sound in this move. many: how much of it there is,
  // such as islands pushed. delay: seconds from now. Gives back what cancels it
  // before it begins.
  function play(name, { pan = 0, level = 0, index = 0, count = 1, delay = 0, many = 0 } = {}) {
    if (!Object.hasOwn(recipes, name)) return () => {};
    const at = context.currentTime + Math.max(AHEAD, delay);
    // Several alike in one move are each a little softer; more of one is a little fuller.
    const loud = LOUD[name] * Math.max(1, count) ** -0.3 * (1 + 0.05 * clamp(many, 0, 6));
    const mine = make(at, () => recipes[name](at, loud, { pan, level, index }));
    const dip = name === "sail" || name === "palace" ? hush(at) : null;
    return () => {
      if (context.currentTime >= at) return;
      dip?.stop(0);
      mine.forEach(stop);
      voices = voices.filter((each) => !mine.includes(each));
    };
  }

  // The waves: a low roll, and a thin foam that follows it.
  let waves = null, bits = 0;
  function startWaves() {
    const all = gain(0, sea);
    const layer = (sieve, swing, late) => {
      const source = context.createBufferSource(), level = gain(0, all), slow = context.createOscillator(), depth = gain(0, level.gain);
      source.buffer = pink;
      source.loop = true;
      source.connect(sieve).connect(level);
      source.start(0, late * 2);
      slow.connect(depth);
      slow.start(context.currentTime + late);
      return { sieve, swing, level, slow, depth };
    };
    waves = { all, layers: [layer(filter("lowpass", 500, 0.5), 0.55, 0), layer(filter("bandpass", 1500, 0.5), 0.8, 1.1)] };
  }
  function weather(now, fast = false) {
    bits = now;
    if (!waves) return;
    const swell = bits & SWELL, ebb = bits & EBB, lane = bits & LANE, at = context.currentTime;
    const to = (param, value) => (fast ? param.setValueAtTime(value, at) : param.setTargetAtTime(value, at, 0.8));
    const size = SEA * (swell ? 1.45 : 1) * (ebb ? 0.65 : 1), period = 7 * (swell ? 0.75 : 1) * (ebb ? 1.35 : 1);
    const hz = [500 * (swell ? 1.15 : 1) * (ebb ? 0.75 : 1), 1500 * (lane ? 1.35 : 1)], part = [WAVES, WAVES * (lane ? 0.5 : 0.32)];
    waves.layers.forEach(({ sieve, swing, level, slow, depth }, i) => {
      to(sieve.frequency, hz[i]);
      to(level.gain, size * part[i]);
      to(depth.gain, size * part[i] * swing);
      to(slow.frequency, 1 / period);
    });
  }

  return {
    play,
    weather,
    // The sea comes in over two seconds.
    sea() {
      const at = context.currentTime, fresh = !waves;
      if (fresh) startWaves();
      weather(bits, fresh);
      waves.all.gain.cancelScheduledValues(0);
      waves.all.gain.setValueAtTime(0, at);
      waves.all.gain.linearRampToValueAtTime(1, at + 2);
    },
    // One short line of the tune: low in a swell, sparse at ebb, high in a lane.
    tune() {
      const from = context.currentTime + AHEAD, low = (bits & LANE ? 5 : 0) - (bits & SWELL ? 5 : 0), slow = bits & EBB ? 1.7 : 1;
      make(from, () => {
        let at = from, n = low + 2 + Math.floor(random() * 5);
        for (let left = bits & EBB ? 4 : 4 + Math.floor(random() * 2); left > 0; left--) {
          const made = voice(at, { pan: (random() - 0.5) * 0.8, dark: 2200, to: sea });
          pair(made, note(n), { level: TUNE * 0.8, rise: 0.06, fall: 1.8 });
          tone(made, note(n) * 2, { level: TUNE * 0.16, rise: 0.08, fall: 1.1 });
          at += slow * (0.45 + 0.225 * Math.floor(random() * 3));
          n = clamp(n + [-2, -1, -1, 1, 1, 2][Math.floor(random() * 6)], low, low + 8);
        }
      });
    },
    // Opens or closes everything, from wherever it is.
    door(open) {
      const at = context.currentTime, now = doorAt(), to = open ? 1 : 0, takes = open ? 0.01 : DOOR;
      doorway = { at, now, to, takes };
      door.gain.cancelScheduledValues(0);
      door.gain.setValueAtTime(now, at);
      door.gain.linearRampToValueAtTime(to, at + takes);
    },
    // Forgets every sound, begun or not.
    drop() {
      voices.forEach(stop);
      voices = [];
    },
    // How many notes sound at a time.
    sounding: (time = context.currentTime) => voices.filter((each) => each.at <= time && Math.min(each.end, each.cut) > time).length,
  };
}

export function openSound() {
  let wanted = false, hidden = false, context = null, engine = null, bits = 0, closing = 0, singing = 0, open = false, held = [];

  const sing = (seconds) => {
    clearTimeout(singing);
    singing = setTimeout(() => { engine.tune(); sing(8 + Math.random() * 6); }, seconds * 1000);
  };
  // Until someone has pressed something, nothing sounds.
  const pressed = () => globalThis.navigator?.userActivation?.hasBeenActive ?? true;

  function begin() {
    if (open || context.state !== "running") return;
    if (!wanted || hidden) return void (closing || context.suspend().catch(() => {}));
    open = true;
    engine.sea();
    engine.door(true);
    sing(3 + Math.random() * 3);
    // What was asked for while the sound was waking, if it is still of the moment.
    const now = performance.now();
    for (const each of held) if (now - each.when < 400) each.cancel = engine.play(each.name, { ...each.options, delay: Math.max(0, (each.options.delay ?? 0) - (now - each.when) / 1000) });
    held = [];
  }

  function start() {
    if (!wanted || hidden || !context || !pressed()) return;
    if (closing) {
      clearTimeout(closing);
      closing = 0;
    }
    if (context.state === "running") begin();
    else context.resume().then(begin, () => {});
  }

  function end() {
    held = [];
    clearTimeout(singing);
    if (!open) return;
    open = false;
    engine.door(false);
    closing = setTimeout(() => {
      closing = 0;
      engine.drop();
      context.suspend().then(start, () => {}); // unless it was turned on again meanwhile
    }, DOOR * 1000 + 40);
  }

  return {
    on(yes) {
      wanted = !!yes;
      if (!wanted) return end();
      if (!context) {
        const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!Context) return;
        context = new Context({ latencyHint: "interactive" });
        engine = build(context);
        engine.weather(bits);
        // A call or another app may stop it; the next press brings it back.
        context.addEventListener("statechange", () => {
          if (context.state === "running") begin();
          else if (open) { open = false; clearTimeout(singing); engine.drop(); }
        });
      }
      start();
    },
    wake() {
      hidden = false;
      if (!open) start();
    },
    rest() {
      hidden = true;
      end();
    },
    play(name, options = {}) {
      if (!wanted || hidden || !context || !pressed()) return () => {};
      if (open) return engine.play(name, options);
      const each = { name, options, when: performance.now(), cancel: null };
      held = held.filter((old) => each.when - old.when < 400).concat(each);
      return () => {
        each.cancel?.();
        held = held.filter((old) => old !== each);
      };
    },
    weather(now) {
      bits = now;
      engine?.weather(now);
    },
  };
}
