// Character sprite animator: steps background-position over a sprite sheet (Grimalkin by default).
// Any character with the same state names (idle, waving, ... curl-up) can be swapped in via setArt().

export class Grimalkin {
  constructor(el, art) {
    this.el = el;
    this.mode = 'normal';      // 'normal' | 'cozy' (low-mood comfort: curled up close)
    this.reduced = false;
    this.timer = null;
    this.idleTimer = null;
    this.busy = false;         // playing a one-off reaction
    this.setArt(art);
  }

  setArt(art) {
    if (this.art === art) return;
    const swapped = !!this.art;
    this.art = art;
    const { sheet } = art;
    this.el.style.backgroundImage = `url("${sheet.url}")`;
    this.el.style.backgroundSize = `${sheet.cols * 100}% ${sheet.rows * 100}%`;
    // v1.7.1: a sheet whose cells have empty room on top (sheet.pad px, Grimalkin: 40) draws that room above the
    // familiar's box, so a hop can rise past it; the feet stay on the same spot and the tap area is unchanged.
    const pad = sheet.pad || 0;
    this.el.style.top = pad ? `${(-100 * pad) / (sheet.ch - pad)}%` : '';
    this.show('idle', 0);
    if (swapped) { this.stop(); this.busy = false; this.rest(); }   // a new familiar: start its own loop
  }

  has(s) { return Object.prototype.hasOwnProperty.call(this.art.states, s); }

  show(state, frame) {
    const { sheet, states } = this.art;
    const s = states[state] || states.idle;
    const x = sheet.cols > 1 ? (frame / (sheet.cols - 1)) * 100 : 0;
    const y = sheet.rows > 1 ? (s.row / (sheet.rows - 1)) * 100 : 0;
    this.el.style.backgroundPosition = `${x}% ${y}%`;
    this.el.dataset.state = state;
    this.el.dataset.frame = String(frame);
  }

  stop() {
    clearTimeout(this.timer);
    clearTimeout(this.idleTimer);
    this.timer = this.idleTimer = null;
  }

  // Play frames [from..to] of a state. loopFrom: index to loop back to (null = play once).
  run(state, { fps = 6, from = 0, to = null, loopFrom = null, hold = null, onDone = null } = {}) {
    this.stop();
    const s = this.art.states[state] || this.art.states.idle;
    const last = to === null ? s.frames - 1 : Math.min(to, s.frames - 1);
    if (this.reduced) {
      this.show(state, loopFrom !== null ? loopFrom : from);
      if (onDone) this.timer = setTimeout(onDone, 600);
      return;
    }
    let f = from;
    const step = () => {
      this.show(state, f);
      let delay = 1000 / fps;
      if (hold && hold[f]) delay = hold[f];
      if (f >= last) {
        if (loopFrom !== null) {
          f = loopFrom;
        } else {
          this.timer = setTimeout(() => onDone && onDone(), delay);
          return;
        }
      } else {
        f++;
      }
      this.timer = setTimeout(step, delay);
    };
    step();
  }

  // Resting loop for the current mode, with gentle random looks around.
  rest() {
    this.busy = false;
    if (this.mode === 'cozy') {
      if (this.has('curl-up')) {
        // settle down once, then breathe slowly while curled up
        const st = this.art.states['curl-up'];
        const loopStart = Math.min(4, st.frames - 1);
        this.run('curl-up', { fps: 3, from: this.el.dataset.state === 'curl-up' ? loopStart : 0, loopFrom: loopStart });
      } else {
        this.run('waiting', { fps: 3, loopFrom: 0, hold: { 0: 900, 3: 900 } });
      }
      return;
    }
    // idle: blink/breathe with a long pause on the first frame (familiars: frames 1-6; their 7th is a still portrait)
    const idleTo = this.art.idleFrames ? this.art.idleFrames - 1 : null;
    this.run('idle', { fps: 6, to: idleTo, loopFrom: 0, hold: { 0: 2200 } });
    if (!this.reduced) {
      this.idleTimer = setTimeout(() => {
        if (this.busy || this.mode !== 'normal' || document.hidden) return this.rest();
        const pick = Math.random() < 0.5 ? 'look' : 'review';
        this.react(pick, { fps: 5 });
      }, 9000 + Math.random() * 9000);
    }
  }

  // One-off reaction, then back to resting.
  react(state, opts = {}) {
    if (!this.has(state)) state = 'waving';
    this.busy = true;
    const done = () => this.rest();
    const repeat = opts.repeat || 1;
    let n = 0;
    const once = () => {
      n++;
      this.run(state, { fps: opts.fps || 7, onDone: n < repeat ? once : done });
    };
    once();
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (!this.busy) this.rest();
  }

  setReduced(r) {
    this.reduced = r;
    this.rest();
  }

  pause() { this.stop(); }
  resume() { this.rest(); }
}

