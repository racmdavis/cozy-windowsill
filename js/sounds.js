// Little sounds for the mugs: made in the app with Web Audio, like the purr (no sound files).
// A soft ceramic "tink" for every cup; when a mug is picked, that mug's animal says hello once.
// Soft by design, and muted by the same sound button as the purr (settings.purrMuted).
// iOS: sound may only start from a tap, so these are only ever called from tap handlers.

const SOFT = 0.16;   // overall loudness (the purr is 0.22 and lasts longer)

export class Sounds {
  // getCtx: returns a ready AudioContext (shared with the purr, so the phone only ever has one)
  constructor(getCtx) {
    this.getCtx = getCtx;
    this.muted = false;
    this.live = [];
  }

  setMuted(m) {
    this.muted = m;
    if (m) this.stop();
  }

  stop() {
    const old = this.live;
    this.live = [];
    for (const g of old) {
      try { g.gain.cancelScheduledValues(0); g.gain.value = 0; g.disconnect(); } catch (e) { /* already gone */ }
    }
  }

  _out(ctx, vol, length) {
    const g = ctx.createGain();
    g.gain.value = vol * SOFT;
    g.connect(ctx.destination);
    this.live.push(g);
    setTimeout(() => { this.live = this.live.filter((x) => x !== g); try { g.disconnect(); } catch (e) {} }, (length + 0.3) * 1000);
    return g;
  }

  _start() {
    if (this.muted) return null;
    const ctx = this.getCtx && this.getCtx();
    return ctx || null;
  }

  // one soft voice: an oscillator through an optional filter, with a quick attack and a gentle fade
  _voice(ctx, out, { type = 'sine', at = 0, dur = 0.3, vol = 1, freq, filter = null, q = 1, attack = 0.012, vibrato = 0, trill = 0 }) {
    const t = ctx.currentTime + 0.02 + at;
    const o = ctx.createOscillator();
    o.type = type;
    const f = Array.isArray(freq) ? freq : [[0, freq]];
    o.frequency.setValueAtTime(f[0][1], t);
    for (const [when, hz] of f.slice(1)) o.frequency.exponentialRampToValueAtTime(hz, t + when);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let head = o;
    if (vibrato) {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = vibrato; depth.gain.value = f[0][1] * 0.03;
      lfo.connect(depth).connect(o.frequency);
      lfo.start(t); lfo.stop(t + dur + 0.05);
    }
    if (filter) {
      const bq = ctx.createBiquadFilter();
      bq.type = filter.type || 'lowpass';
      const ff = Array.isArray(filter.freq) ? filter.freq : [[0, filter.freq]];
      bq.frequency.setValueAtTime(ff[0][1], t);
      for (const [when, hz] of ff.slice(1)) bq.frequency.linearRampToValueAtTime(hz, t + when);
      bq.Q.value = q;
      head.connect(bq); head = bq;
    }
    if (trill) {   // a soft flutter in loudness ("brrr")
      const am = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
      am.gain.value = 0.55; lfo.frequency.value = trill; depth.gain.value = 0.45;
      lfo.connect(depth).connect(am.gain);
      lfo.start(t); lfo.stop(t + dur + 0.05);
      head.connect(am); head = am;
    }
    head.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // a tiny soft click (a rat's tooth-chatter is a run of these)
  _click(ctx, out, { at = 0, vol = 0.2, freq = 3200 }) {
    const t = ctx.currentTime + 0.02 + at;
    const len = Math.ceil(ctx.sampleRate * 0.02);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.003));
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bq = ctx.createBiquadFilter(); bq.type = 'bandpass'; bq.frequency.value = freq; bq.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(bq).connect(g).connect(out);
    src.start(t); src.stop(t + 0.03);
  }

  // a breath of soft noise (for "hoo" and "boof")
  _breath(ctx, out, { at = 0, dur = 0.3, vol = 0.3, freq = 600, q = 1.2 }) {
    const t = ctx.currentTime + 0.02 + at;
    const len = Math.ceil(ctx.sampleRate * (dur + 0.05));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bq = ctx.createBiquadFilter(); bq.type = 'bandpass'; bq.frequency.value = freq; bq.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.08, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bq).connect(g).connect(out);
    src.start(t); src.stop(t + dur + 0.05);
  }

  // a soft ceramic "tink": a few bell-like partials, a tiny bit different each time
  tink() {
    const ctx = this._start();
    if (!ctx) return false;
    const out = this._out(ctx, 0.75, 0.7);
    const base = 1900 + Math.random() * 160;
    [[1, 0.55, 0.45], [2.71, 0.22, 0.28], [5.18, 0.09, 0.16]].forEach(([r, v, d]) =>
      this._voice(ctx, out, { freq: base * r, vol: v, dur: d, attack: 0.003 }));
    return true;
  }

  // a familiar's soft rough-day sound, when it curls up by you; Grimalkin's is the purr (purr.js)
  familiar(id) {
    const ctx = this._start();
    if (!ctx || !FAMILIAR_SOUNDS[id]) return false;
    return FAMILIAR_SOUNDS[id](this, ctx, this._out(ctx, 1, 1.6)) > 0;
  }

  // each mug's animal says hello, once
  animal(id) {
    const ctx = this._start();
    if (!ctx) return false;
    const fn = ANIMALS[id] || ANIMALS.cow;
    const len = fn(this, ctx, this._out(ctx, 1, 1.6));
    return len > 0;
  }
}

// Sounds, all soft and short. Each returns its length in seconds.
const ANIMALS = {
  // a gentle calf "mooo": a warm hum that opens up and settles
  cow(s, ctx, out) {
    s._voice(ctx, out, { type: 'sawtooth', freq: [[0, 150], [0.35, 185], [1.0, 135]], dur: 1.1, vol: 0.5, attack: 0.12,
      filter: { type: 'lowpass', freq: [[0, 380], [0.35, 950], [1.0, 420]] }, q: 2.5, vibrato: 5 });
    return 1.1;
  },
  // "rib-bit": two little croaky bursts
  frog(s, ctx, out) {
    for (const [at, d, hz] of [[0, 0.1, 360], [0.17, 0.13, 300]]) {
      s._voice(ctx, out, { type: 'square', freq: [[0, hz], [d, hz * 0.8]], at, dur: d, vol: 0.35, attack: 0.008,
        filter: { type: 'bandpass', freq: 900 }, q: 3, vibrato: 38 });
    }
    return 0.35;
  },
  // a soft happy chirp-trill
  penguin(s, ctx, out) {
    [0, 0.11, 0.2].forEach((at, i) => s._voice(ctx, out, { freq: [[0, 900 + i * 80], [0.08, 1500 + i * 100]], at, dur: 0.1, vol: 0.4, attack: 0.01 }));
    return 0.35;
  },
  // a small "mew"
  cat(s, ctx, out) {
    s._voice(ctx, out, { type: 'triangle', freq: [[0, 620], [0.14, 880], [0.45, 560]], dur: 0.5, vol: 0.5, attack: 0.04,
      filter: { type: 'lowpass', freq: [[0, 1200], [0.15, 2600], [0.45, 1100]] }, q: 1.5, vibrato: 7 });
    return 0.5;
  },
  // a sleepy "hoo... hoo"
  owl(s, ctx, out) {
    for (const [at, hz] of [[0, 390], [0.5, 360]]) {
      s._voice(ctx, out, { freq: [[0, hz], [0.32, hz * 0.94]], at, dur: 0.36, vol: 0.55, attack: 0.07 });
      s._breath(ctx, out, { at, dur: 0.3, vol: 0.05, freq: hz * 2, q: 3 });
    }
    return 0.9;
  },
  // a few tiny bubbles
  axolotl(s, ctx, out) {
    [0, 0.09, 0.2].forEach((at, i) => s._voice(ctx, out, { freq: [[0, 500 + i * 140], [0.06, 1100 + i * 160]], at, dur: 0.07, vol: 0.35, attack: 0.004 }));
    return 0.3;
  },
  // a quick little "twee-twee"
  redpanda(s, ctx, out) {
    [0, 0.12].forEach((at) => s._voice(ctx, out, { type: 'triangle', freq: [[0, 1300], [0.07, 1750], [0.1, 1450]], at, dur: 0.1, vol: 0.35, attack: 0.008 }));
    return 0.25;
  },
  // a tiny "eep"
  bunny(s, ctx, out) {
    s._voice(ctx, out, { freq: [[0, 1500], [0.06, 2100], [0.12, 1900]], dur: 0.13, vol: 0.35, attack: 0.006 });
    return 0.15;
  },
  // a calm "hm-hmm"
  capybara(s, ctx, out) {
    [[0, 210], [0.22, 190]].forEach(([at, hz]) => s._voice(ctx, out, { type: 'triangle', freq: [[0, hz], [0.15, hz * 1.05]], at, dur: 0.18, vol: 0.5, attack: 0.03,
      filter: { type: 'lowpass', freq: 700 }, q: 1 }));
    return 0.42;
  },
  // a bright little "eek-eek"
  otter(s, ctx, out) {
    [0, 0.13].forEach((at) => s._voice(ctx, out, { type: 'triangle', freq: [[0, 1700], [0.05, 2300], [0.09, 1800]], at, dur: 0.09, vol: 0.32, attack: 0.006 }));
    return 0.25;
  },
  // a soft puppy "boof"
  dog(s, ctx, out) {
    s._voice(ctx, out, { type: 'sawtooth', freq: [[0, 420], [0.12, 260]], dur: 0.17, vol: 0.38, attack: 0.012, filter: { type: 'lowpass', freq: 900 }, q: 1.2 });
    s._breath(ctx, out, { dur: 0.14, vol: 0.12, freq: 700, q: 1 });
    return 0.2;
  },
  // a happy little "hehe"
  quokka(s, ctx, out) {
    [[0, 820], [0.12, 900]].forEach(([at, hz]) => s._voice(ctx, out, { type: 'triangle', freq: [[0, hz], [0.07, hz * 1.12]], at, dur: 0.08, vol: 0.35, attack: 0.006,
      filter: { type: 'lowpass', freq: 2400 }, q: 1 }));
    return 0.22;
  },
};
export const ANIMAL_IDS = Object.keys(ANIMALS);

// Familiars' rough-day sounds: soft and short, made here like the purr (no sound files).
const FAMILIAR_SOUNDS = {
  // a sleepy, low "hoo... hoo"
  owl(s, ctx, out) {
    for (const [at, hz] of [[0, 300], [0.62, 272]]) {
      s._voice(ctx, out, { freq: [[0, hz], [0.42, hz * 0.93]], at, dur: 0.5, vol: 0.55, attack: 0.13 });
      s._voice(ctx, out, { freq: [[0, hz * 2], [0.42, hz * 1.86]], at, dur: 0.42, vol: 0.06, attack: 0.13 });
      s._breath(ctx, out, { at, dur: 0.4, vol: 0.04, freq: hz * 2.2, q: 3 });
    }
    return 1.15;
  },
  // a slow, gentle "brrrup" trill
  frog(s, ctx, out) {
    s._voice(ctx, out, { type: 'triangle', freq: [[0, 190], [0.42, 205]], dur: 0.46, vol: 0.55, attack: 0.05, trill: 19,
      filter: { type: 'lowpass', freq: 900 }, q: 1.2 });
    s._voice(ctx, out, { type: 'triangle', freq: [[0, 210], [0.12, 330]], at: 0.44, dur: 0.15, vol: 0.45, attack: 0.02,
      filter: { type: 'lowpass', freq: 1200 }, q: 1 });
    return 0.62;
  },
  // a tiny tooth-chatter (a happy pet rat) and a little squeak
  rat(s, ctx, out) {
    for (let i = 0; i < 7; i++) s._click(ctx, out, { at: i * 0.065 + Math.random() * 0.012, vol: 0.5, freq: 2800 + Math.random() * 900 });
    s._voice(ctx, out, { freq: [[0, 2500], [0.06, 3200], [0.12, 2900]], at: 0.55, dur: 0.13, vol: 0.3, attack: 0.008 });
    return 0.7;
  },
  // a soft, happy chirp-trill
  penguin(s, ctx, out) {
    [0, 0.1, 0.19, 0.27, 0.34].forEach((at, i) =>
      s._voice(ctx, out, { type: 'triangle', freq: [[0, 950 + i * 70], [0.06, 1350 + i * 90]], at, dur: 0.08, vol: 0.38, attack: 0.008, vibrato: 30 }));
    return 0.45;
  },
  // axolotl, red panda, highland calf: soft and short, like the others
  // a soft, low "mmm-oo": a hummed "mmm" (filter nearly closed) that opens gently into "oo" and settles
  calf(s, ctx, out) {
    s._voice(ctx, out, { type: 'sawtooth', freq: [[0, 176], [0.3, 184], [0.45, 202], [0.78, 210], [1.0, 172]], dur: 1.0, vol: 0.42, attack: 0.14,
      filter: { type: 'lowpass', freq: [[0, 300], [0.3, 330], [0.48, 760], [0.78, 640], [1.0, 340]] }, q: 1.8, vibrato: 4.5 });
    return 1.0;
  },
  // a little high chirp-twitter: three quick soft notes, each one a touch lower
  redpanda(s, ctx, out) {
    [[0, 1450], [0.1, 1380], [0.19, 1300]].forEach(([at, hz]) =>
      s._voice(ctx, out, { type: 'triangle', freq: [[0, hz], [0.035, hz * 1.28], [0.075, hz * 1.1]], at, dur: 0.08, vol: 0.3, attack: 0.008, vibrato: 24 }));
    return 0.3;
  },
  // a soft bubble "blip ... blip": two round little pops, the second a bit higher
  axolotl(s, ctx, out) {
    [[0, 360, 900], [0.17, 430, 1080]].forEach(([at, lo, hi]) =>
      s._voice(ctx, out, { freq: [[0, lo], [0.06, hi]], at, dur: 0.09, vol: 0.42, attack: 0.005, filter: { type: 'lowpass', freq: 1600 }, q: 0.7 }));
    return 0.28;
  },
};
export const FAMILIAR_SOUND_IDS = Object.keys(FAMILIAR_SOUNDS);
