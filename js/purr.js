// Grimalkin's purr: made in the app with Web Audio (no downloaded or licensed sound files).
// Swappable: set PURR_FILE to a recording (e.g. 'assets/purr.m4a', and add it to sw.js PRECACHE)
// and that file plays instead of the synth, with the same volume, length and fade.
// iOS: audio may only start from a tap, so play() must be called inside a tap handler.

export const PURR_FILE = null;

const VOLUME = 0.22;      // soft by default
const LENGTH = 6.5;       // seconds, including the fade-out
const FADE_OUT = 2.0;

export class Purr {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.nodes = [];
    this.fileBuffer = null;
    this.muted = false;
  }

  // Must run inside a user gesture the first time (iOS unlocks audio on a tap).
  _ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try { this.ctx = new AC(); } catch (e) { return false; }
    }
    if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  setMuted(m) {
    this.muted = m;
    if (m) this.stop(0.3);
  }

  stop(fade = 0.4) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const g = this.master.gain;
    try {
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + fade);
    } catch (e) { /* ignore */ }
    const old = this.nodes;
    this.nodes = [];
    setTimeout(() => old.forEach((n) => { try { n.stop && n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} }), (fade + 0.1) * 1000);
    this.master = null;
  }

  play() {
    if (this.muted || !this._ensure()) return false;
    this.stop(0.15);
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.05;
    const master = ctx.createGain();
    master.gain.value = 0;                      // silent from the start: a stop() in the first 50 ms can't start loud
    master.gain.setValueAtTime(0, ctx.currentTime);
    master.gain.setValueAtTime(0, t0);
    master.gain.linearRampToValueAtTime(VOLUME, t0 + 0.6);
    master.gain.setValueAtTime(VOLUME, t0 + LENGTH - FADE_OUT);
    master.gain.linearRampToValueAtTime(0, t0 + LENGTH);
    master.connect(ctx.destination);
    this.master = master;

    if (PURR_FILE && this.fileBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.fileBuffer;
      src.loop = true;
      src.connect(master);
      src.start(t0);
      src.stop(t0 + LENGTH + 0.1);
      this.nodes.push(src);
      return true;
    }
    if (PURR_FILE && !this.fileBuffer) this._loadFile();   // next tap uses the file; synth this time

    // --- synth: low rumble (filtered noise) pulsed ~26 times a second, louder on the "out" breath ---
    const len = Math.ceil(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {             // brown-ish noise: soft and low
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = last * 3.5;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;

    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 380;
    low.Q.value = 0.7;

    const pulse = ctx.createGain();             // amplitude pulses = the purr flutter
    pulse.gain.value = 0.55;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(26, t0);
    const depth = ctx.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth).connect(pulse.gain);

    const body = ctx.createOscillator();        // a little chest tone under the noise
    body.type = 'sine';
    body.frequency.value = 52;
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.18;
    body.connect(bodyGain).connect(pulse);

    const breath = ctx.createGain();            // in-breath softer, out-breath fuller (~2.2 s cycle)
    breath.gain.setValueAtTime(0.5, t0);
    for (let t = t0; t < t0 + LENGTH; t += 2.2) {
      breath.gain.linearRampToValueAtTime(0.55, t + 0.9);     // in
      breath.gain.linearRampToValueAtTime(1.0, t + 1.2);      // turn
      breath.gain.linearRampToValueAtTime(0.85, t + 2.0);     // out
      breath.gain.linearRampToValueAtTime(0.5, t + 2.2);
      lfo.frequency.setValueAtTime(24, t);                    // the flutter is a bit slower breathing in
      lfo.frequency.setValueAtTime(27, t + 1.0);
    }

    noise.connect(low).connect(pulse).connect(breath).connect(master);
    const end = t0 + LENGTH + 0.1;
    for (const n of [noise, lfo, body]) { n.start(t0); n.stop(end); }
    this.nodes.push(noise, lfo, body, low, pulse, depth, bodyGain, breath);
    return true;
  }

  async _loadFile() {
    if (this._loading || !PURR_FILE || !this.ctx) return;
    this._loading = true;
    try {
      const res = await fetch(PURR_FILE);
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      this.fileBuffer = await new Promise((ok, bad) => this.ctx.decodeAudioData(arr, ok, bad));
    } catch (e) {
      /* keep using the synth */
    } finally {
      this._loading = false;
    }
  }
}
