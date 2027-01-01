// Windowsill quick tour: a few short steps that point at the real room. A soft ring of light around each part, the rest
// dimmed, one parchment note with very few words, and Skip on every step. Calm motion (or the phone's Reduce Motion) =
// no pulsing, no sliding. The tour never changes any entries. The setup (setup.js) draws its notes in the same layer.

const SVGNS = 'http://www.w3.org/2000/svg';

// The steps. `targets` are the real parts of the room that get a ring; `dot` adds a soft fingertip: 'tap' (a ripple) or
// 'hold' (a press that stays down). Only what this windowsill keeps is shown; words: as few as possible.
export function tourSteps(a) {   // a: { mood, water, plants: [{ btn, called }], familiar: "Grimalkin" / "the owl" }
  const list = (w) => (w.length < 3 ? w.join(' or ') : `${w.slice(0, -1).join(', ')} or ${w[w.length - 1]}`);
  const plants = a.plants || [], some = plants.length > 0, many = plants.length > 1, spots = plants.map((p) => p.btn);   // every plant gets its light
  return [
    a.mood && { id: 'window', targets: ['#window'], dot: 'tap', text: 'Tap the window to set your mood.' },
    // (the mug isn't in this one: a tap on the mug also adds a cup, which is a later step)
    (a.mood || some) && { id: 'cards', targets: [a.mood && '#slots', ...spots].filter(Boolean), floor: true,
      text: `Tap ${list([a.mood && 'a charm', some && (many ? 'a plant' : plants[0].called)].filter(Boolean))} to open its card.` },
    (a.mood || some) && { id: 'notes', sample: true, text: a.mood ? 'When something\u2019s due, a note pops up. Do it, or Skip.' : 'When something\u2019s due, a note pops up.' },
    a.water && { id: 'cup', targets: ['#mug-btn'], dot: 'tap', text: 'Tap the mug to add a cup.' },
    { id: 'swap', targets: [a.water && '#mug-btn', ...spots, '#cat-btn'].filter(Boolean), dot: 'hold',
      text: `Press and hold ${list([a.water && 'the mug', some && (many ? 'a pot' : 'the pot'), a.familiar].filter(Boolean))} to swap ${a.water || some ? 'them' : 'your familiar'}.` },
    (a.mood || a.water || some) && { id: 'trends', targets: ['#open-trends'], text: 'Your Trends notebook: a gentle look back.' },
    { id: 'sounds', targets: ['#sound-btn'], text: 'Sounds on or off.' },
    { id: 'settings', targets: ['#open-settings'], text: `Settings: ${some ? 'your plants, ' : ''}window weather, backups and this tour.` },
  ].filter(Boolean);
}

// how each part is outlined: [top, right, bottom, left] extra room (negative = tighter), corner radius
const SHAPES = {
  '#window': { pad: [4, 4, 2, 4], r: 16 },
  '#slots': { pad: [2, 8, 6, 8], r: 18 },
  '#plant-btn': { pad: [2, 2, 6, 2], r: 22 },
  '#plant2-btn': { pad: [4, 0, 6, 0], r: 18 },        // on the swing
  '#plant3-btn': { pad: [4, 0, 6, 0], r: 18 },
  '#mug-btn': { pad: [16, 6, 6, 6], r: 22 },          // the steam sits above the mug
  '#cat-btn': { pad: [-4, -20, 4, -20], r: 26 },      // the familiar fills the middle of its box
  '#open-trends': { pad: [0, 0, 0, 0], r: 22 },
  '#sound-btn': { pad: [0, 0, 0, 0], r: 22 },
  '#open-settings': { pad: [0, 0, 0, 0], r: 22 },
};
// a tall plant on the swing: the light takes in its leaves, which reach past its button
function plantBox(t) {
  const b = t.getBoundingClientRect(), art = t.dataset.tall === 'true' && t.querySelector('.hang-plant');
  if (!art) return b;
  const a = art.getBoundingClientRect(), side = a.width * .02;
  const left = Math.min(b.left, a.left + side), right = Math.max(b.right, a.right - side), top = Math.min(b.top, a.top);
  return { left, top, width: right - left, height: Math.max(b.bottom, a.bottom) - top };
}
// neighbours' lights never cross: the later one in this list makes room
const ROOM = ['#cat-btn', '#swing', '#plant2-btn', '#plant3-btn', '#mug-btn'];
function apart(boxes) {
  const near = ROOM.map((sel) => boxes.find((b) => b.sel === sel)).filter(Boolean);
  near.forEach((b, n) => { for (const a of near.slice(0, n)) {
    const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + 4, y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + 4;   // 4 px between them
    if (x <= 0 || y <= 0) continue;
    if (x < y) { if (b.x > a.x) b.x += x; b.w -= x; } else { if (b.y > a.y) b.y += y; b.h -= y; }
  } });
}
const GAP = 12;      // between the note and what it points at
const EDGE = 8;      // from the screen's edges

export class Tour {
  // app: { info(), reduced(), onStart(), onEnd(how), sample() }
  constructor(app) {
    this.app = app;
    this.root = null;
    this.i = 0;
    this.steps = [];
    this.onResize = () => this.place();
    this.onKey = (e) => {
      if (!this.root) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.escape(); }
      else if (e.key === 'Tab') this.trapTab(e);
    };
  }
  get open() { return !!this.root; }

  escape() { this.end('skip'); }

  start() {
    if (this.root) return;
    this.mount();
    this.steps = tourSteps(this.app.info());
    this.show(0);
  }

  // the dimmed layer over the room, with its note
  mount() {
    this.app.onStart();
    this.build();
    window.addEventListener('resize', this.onResize);
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', this.onResize); window.visualViewport.addEventListener('scroll', this.onResize); }
    document.addEventListener('keydown', this.onKey, true);
  }

  build() {
    const r = document.createElement('div');
    r.className = 'tour';
    r.id = 'tour';
    r.setAttribute('role', 'dialog');
    r.setAttribute('aria-modal', 'true');
    r.setAttribute('aria-label', 'Quick tour');
    // taps anywhere but the note's own buttons do nothing (the real scene sleeps under the dimmed layer)
    const block = document.createElement('div');
    block.className = 'tour-block';
    block.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.classList.add('tour-dim');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<defs><mask id="tour-mask" maskUnits="userSpaceOnUse"><rect class="tour-all" fill="#fff"/><g class="tour-holes"></g></mask></defs>' +
      '<rect class="tour-shade" mask="url(#tour-mask)"/>';
    const rings = document.createElement('div');
    rings.className = 'tour-rings';
    rings.setAttribute('aria-hidden', 'true');
    const sample = document.createElement('section');
    sample.className = 'paper mood-note tour-sample';
    sample.setAttribute('aria-hidden', 'true');
    sample.inert = true;
    sample.hidden = true;
    const card = document.createElement('section');
    card.className = 'paper tour-card';
    card.id = 'tour-card';
    r.append(block, svg, rings, sample, card);
    document.body.append(r);
    this.root = r; this.svg = svg; this.rings = rings; this.sample = sample; this.card = card;
  }

  show(i) {
    this.i = i;
    const step = this.steps[i];
    const last = i === this.steps.length - 1;
    const c = this.card;
    c.className = 'paper tour-card';
    c.innerHTML = '';
    const text = el('p', 'tour-text', step.text);
    text.id = 'tour-text';
    text.setAttribute('aria-live', 'polite');
    const dots = this.dots(i, this.steps.length);
    const foot = el('div', 'tour-foot');
    const skip = button('chip ghost', 'Skip tour', 'tour-skip');
    const next = button('chip main', last ? 'Done' : 'Next', 'tour-next');
    skip.addEventListener('click', () => this.end('skip'));
    next.addEventListener('click', () => (last ? this.end('done') : this.show(i + 1)));
    foot.append(skip, next);
    c.append(text, dots, foot);
    c.dataset.step = step.id;
    this.root.dataset.step = step.id;
    this.root.setAttribute('aria-labelledby', 'tour-text');
    this.root.removeAttribute('aria-label');
    // the example note (step 3): a real-looking check-in note, just for show
    this.sample.hidden = !step.sample;
    if (step.sample) this.sample.innerHTML = this.app.sample();
    this.place();
    if (!this.app.reduced()) { c.classList.remove('step-in'); void c.offsetWidth; c.classList.add('step-in'); }
    next.focus({ preventScroll: true });
  }

  dots(i, of) {   // where you are
    const dots = el('div', 'tour-dots');
    dots.setAttribute('role', 'img');
    dots.setAttribute('aria-label', `Step ${i + 1} of ${of}`);
    for (let n = 0; n < of; n++) dots.append(el('i', n === i ? 'on' : n < i ? 'seen' : ''));
    return dots;
  }

  // where everything goes on this screen right now (called again on any resize or when the keyboard opens)
  place() {
    if (!this.root) return;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = window.innerHeight;
    const vv = window.visualViewport;
    const visTop = vv ? Math.max(0, vv.offsetTop) : 0;
    const visBottom = vv ? Math.min(vh, vv.offsetTop + vv.height) : vh;   // above the keyboard, when it's up
    const step = this.i >= 0 ? this.steps[this.i] : null;
    const sels = (step && step.targets) || [];
    const boxes = [];
    for (const sel of sels) {
      const t = document.querySelector(sel);
      if (!t || t.hidden || !t.getClientRects().length) continue;
      const b = plantBox(t);
      const sh = SHAPES[sel] || { pad: [4, 4, 4, 4], r: 18 };
      const box = { sel, x: b.left - sh.pad[3], y: b.top - sh.pad[0], w: b.width + sh.pad[1] + sh.pad[3], h: b.height + sh.pad[0] + sh.pad[2], r: sh.r };
      boxes.push(box);
    }
    // two plants on the swing: one light around both (each pot still gets its own fingertip)
    const hung = boxes.filter((b) => b.sel === '#plant2-btn' || b.sel === '#plant3-btn');
    if (hung.length > 1) {
      const x = Math.min(...hung.map((b) => b.x)), y = Math.min(...hung.map((b) => b.y));
      for (const b of hung) boxes.splice(boxes.indexOf(b), 1);
      boxes.push({ sel: '#swing', x, y, w: Math.max(...hung.map((b) => b.x + b.w)) - x, h: Math.max(...hung.map((b) => b.y + b.h)) - y, r: 22, parts: hung });
    }
    apart(boxes);
    // the example note sits where real notes come up (on the wall under the sill)
    if (step && step.sample) {
      const notes = document.getElementById('notes').getBoundingClientRect();
      const w = Math.min(340, vw - 36);
      const top = Math.max(notes.top + 34, EDGE);
      Object.assign(this.sample.style, { left: `${Math.round((vw - w) / 2)}px`, top: `${Math.round(top)}px`, width: `${w}px` });
      const s = this.sample.getBoundingClientRect();
      boxes.push({ sel: 'sample', x: s.left - 6, y: s.top - 6, w: s.width + 12, h: s.height + 12, r: 14, above: true });
    }
    this.boxes = boxes;
    // the dimmed room with a hole of light around each part
    this.svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    for (const r of this.svg.querySelectorAll('.tour-all, .tour-shade')) { r.setAttribute('width', vw); r.setAttribute('height', vh); }
    const holes = this.svg.querySelector('.tour-holes');
    holes.innerHTML = boxes.filter((b) => !b.above).map((b) =>
      `<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" rx="${b.r}" fill="#000"/>`).join('');
    // soft rings, and a fingertip where to tap or hold
    this.rings.textContent = '';
    for (const b of boxes) {
      const ring = el('i', 'tour-ring');
      Object.assign(ring.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, borderRadius: `${b.r}px` });
      ring.dataset.for = b.sel;
      this.rings.append(ring);
    }
    if (step && step.dot) {
      const at = (step.dot === 'hold' ? boxes : boxes.slice(0, 1)).flatMap((b) => b.parts || [b]);
      for (const b of at) {
        const dot = el('i', `tour-dot ${step.dot}${hung.length > 1 && hung.includes(b) ? ' small' : ''}`);
        // on the window: a spot of open sky (lower right pane, above the sun), not on the familiar or a charm
        const x = b.sel === '#window' ? b.x + b.w * 0.64 : b.x + b.w / 2;
        // on a plant: the pot (that's what a press-and-hold changes)
        const y = b.y + b.h * (b.sel === '#window' ? 0.55 : b.sel === '#cat-btn' ? 0.62 : /^#plant/.test(b.sel) ? 0.8 : 0.58);
        Object.assign(dot.style, { left: `${x}px`, top: `${y}px` });
        this.rings.append(dot);
      }
    }
    // the note: under what it points at if it fits there, else above it, else at the bottom of what's visible
    const c = this.card;
    const w = Math.min(340, vw - 2 * EDGE);
    c.style.width = `${w}px`;
    c.style.left = `${Math.round((vw - w) / 2)}px`;
    const h = c.offsetHeight;
    let top;
    if (boxes.length) {
      const u = { top: Math.min(...boxes.map((b) => b.y)), bottom: Math.max(...boxes.map((b) => b.y + b.h)) };
      // under the sill too for a step that asks (the charms alone would put it over the window), and clear of the
      // little cup counter under the sill when there's room (else the note's tape sits on the cups)
      const sill = document.querySelector('.sill-row');
      const base = Math.max(u.bottom, step && step.floor && sill ? sill.getBoundingClientRect().bottom : -Infinity);
      const cups = document.getElementById('cups');
      const cr = cups && !cups.hidden && cups.getClientRects().length ? cups.getBoundingClientRect() : null;
      const clear = cr && cr.bottom > base && cr.top < base + GAP + h ? cr.bottom : base;
      const fits = (y) => y + h <= visBottom - EDGE;
      if (fits(clear + GAP)) top = clear + GAP;
      else if (fits(base + GAP)) top = base + GAP;
      else if (u.top - GAP - h >= visTop + EDGE) top = u.top - GAP - h;
      else top = visBottom - EDGE - h;
    } else {   // nothing to point at: on the wall under the sill, like a real note
      const sill = document.querySelector('.sill-row');
      const under = sill ? sill.getBoundingClientRect().bottom + GAP : visTop + (visBottom - visTop - h) * 0.62;
      top = under + h <= visBottom - EDGE ? under : visBottom - EDGE - h;
    }
    top = Math.max(visTop + EDGE, Math.min(top, visBottom - EDGE - h));
    c.style.top = `${Math.round(top)}px`;
  }

  trapTab(e) {   // keyboard focus stays on the note's controls
    const f = [...this.card.querySelectorAll('button, input')].filter((n) => !n.disabled && n.getClientRects().length);
    if (!f.length) return;
    const at = f.indexOf(document.activeElement);
    const next = e.shiftKey ? (at <= 0 ? f.length - 1 : at - 1) : (at === f.length - 1 ? 0 : at + 1);
    e.preventDefault();
    f[next].focus();
  }

  end(how) {
    if (!this.root) return;
    window.removeEventListener('resize', this.onResize);
    if (window.visualViewport) { window.visualViewport.removeEventListener('resize', this.onResize); window.visualViewport.removeEventListener('scroll', this.onResize); }
    document.removeEventListener('keydown', this.onKey, true);
    this.root.remove();
    this.root = null;
    this.app.onEnd(how);
  }
}

export function el(tag, cls = '', text = '') {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}
export function button(cls, text, id) {
  const b = el('button', cls, text);
  b.type = 'button';
  b.id = id;
  return b;
}
