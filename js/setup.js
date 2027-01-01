// Windowsill setup: a new phone's first minute (hello and what to keep here, the familiar and its name, the mug, the plants),
// and the "Change" buttons in Settings, which open just one part of it.
// Small notes inside the tour's own layer (tour.js): the part being changed is lit, and the real room behind the note
// changes at every tap. Everything is saved at once by the app, so closing Windowsill half-way loses nothing.
import { Tour, el, button } from './tour.js';
import { SKINS, who, potArt } from './skins.js';
import { PLANT_KINDS, plantKind } from './plants.js';
import { SOIL_DAYS_MAX } from './store.js';

export const MAX_PLANTS = 3;
const HELLO = 'A gentle daily check\u2011in for you and your plants.';
const KEEP = [['mood', 'Mood', 'how you feel'], ['water', 'Water', 'cup by cup'], ['plants', 'Plants', 'when to water']];

// Which places to offer: left and right only make sense when another plant shares the swing.
export function placeChoices(list, id) {
  const me = list.find((p) => p.id === id);
  const shared = list.some((p) => p.id !== id && p.place !== 'sill');
  if (shared) return [['sill', 'Windowsill'], ['left', 'Swing left'], ['right', 'Swing right']];
  return [['sill', 'Windowsill'], [me && me.place !== 'sill' ? me.place : 'right', 'Swing']];
}

// The notes, in order. `only`: from Settings, just the familiar, the mug or one plant.
export function setupPages(now, only = null) {
  const plants = now.list.flatMap((p) => ['kind:' + p.id, 'pot:' + p.id]);
  if (only === 'familiar' || only === 'mug') return [only];
  if (only) return plants.filter((p) => p.endsWith(':' + only));
  return [...(now.install ? ['install'] : []), 'keep', 'familiar', ...(now.water ? ['mug'] : []), ...plants, 'city'];
}

export class Setup extends Tour {
  // app: { now(), reduced(), keep(what, on), familiar(id, typed), nameFamiliar(raw), mug(id), kind(id, kind), namePlant(id, raw),
  //        days(id, n, now), pot(id, pot), place(id, place), add() -> id, remove(id), places(text) -> { list, msg }, city(place or null),
  //        backup(), example(on), onStart(), onEnd(how) }
  constructor(app) {
    super(app);
    this.only = null;
    this.page = null;
    this.failed = false;   // the last tap couldn't be saved: said inside the note
    this.marks = [];       // what follows the choices on the note that's up (marks, titles)
    this.onResize = () => { this.lift(); this.place(); };
  }

  // the room moves up a little while the setup is open, so the tallest note still leaves everything on the sill in view
  lift() {
    const room = document.getElementById('scene').style;
    room.removeProperty('--lift');
    const under = window.innerHeight - document.querySelector('.sill-row').getBoundingClientRect().bottom, tallest = window.innerHeight > 700 ? 346 : 326;
    room.setProperty('--lift', `${Math.max(0, Math.min(72, Math.round(tallest + 10 - under)))}px`);
  }

  end(how) {
    if (this.root) { document.getElementById('scene').style.removeProperty('--lift'); this.app.example(false); }
    super.end(how);
  }

  escape() { if (this.only) this.end('done'); }   // a first setup has no Escape; closing the app keeps the choices

  start(only = null) {
    if (this.root) return;
    this.only = only;
    this.failed = false;
    this.mount();
    Object.assign(this.root, { id: 'setup' });
    this.root.classList.add('setup');
    this.lift();
    this.root.setAttribute('aria-labelledby', 'setup-title');
    this.root.removeAttribute('aria-label');
    this.go(setupPages(this.app.now(), only)[0]);
  }

  // the app calls this after every save
  saved(ok) {
    this.failed = !ok;
    this.refresh();
    clearTimeout(this.settle);
    this.settle = setTimeout(() => this.place(), 450);   // the room may still be moving into place
  }

  go(page) {
    if (!this.root) return;
    const now = this.app.now(), all = setupPages(now, this.only);
    if (page && !all.includes(page)) page = all[0];   // (its plant is gone: another window)
    if (!page) { this.end('done'); return; }
    this.page = page;
    this.marks = [];
    this.waiting = null;   // (the city note: something typed that hasn't been looked up yet)
    const [what, id] = page.split(':');
    const c = this.card;
    c.className = 'paper tour-card setup-card';
    c.dataset.page = what;
    c.replaceChildren();
    const title = el('h2', 'tour-title');
    title.id = 'setup-title';
    title.tabIndex = -1;
    title.setAttribute('aria-live', 'polite');
    const body = { keep: () => this.keepNote(title), install: () => this.installNote(title), familiar: () => this.familiarNote(title), mug: () => this.mugNote(title),
      kind: () => this.kindNote(title, id), pot: () => this.potNote(title, id), city: () => this.cityNote(title) }[what]();
    const warn = el('p', 'setup-warn', 'That may not have saved: this phone wouldn\u2019t take it just now.');
    warn.setAttribute('role', 'status');
    this.marks.push(() => { warn.hidden = !this.failed; });
    c.append(title, ...body, warn);
    if (!this.only) c.append(this.dots(all.indexOf(page), all.length));
    c.append(this.foot(what, page, all));
    if (what === 'keep') c.append(this.before());
    // the hello shows the whole room lit, with an example day hung in the window (only drawn, never saved)
    const hello = what === 'keep' || what === 'install';
    this.root.classList.toggle('bright', hello);
    this.app.example(hello);
    this.refresh();
    for (const r of c.querySelectorAll('.setup-row')) this.showPicked(r);
    c.scrollTop = 0;
    if (!this.app.reduced()) { c.classList.remove('step-in'); void c.offsetWidth; c.classList.add('step-in'); }
    title.focus({ preventScroll: true });
  }

  // marks, titles, the lit part and the note's spot follow what's chosen now
  refresh() {
    if (!this.root || !this.page) return;
    const now = this.app.now(), [what, id] = this.page.split(':');
    const mine = now.list.find((p) => p.id === id);
    if (id && !mine) { this.go(this.page); return; }
    for (const mark of this.marks) mark(now);
    const targets = what === 'familiar' ? ['#cat-btn'] : what === 'mug' ? ['#mug-btn'] : what === 'city' ? ['#window'] : mine ? [mine.btn] : [];
    this.steps = [{ targets, floor: true }];
    this.i = 0;
    this.place();
  }

  // the note stays in one spot, on the wall under the sill, so the room above it is free to change
  // (above the keyboard when that's up; a note taller than what's visible scrolls inside)
  place() {
    if (!this.root) return;
    const vv = window.visualViewport, c = this.card;
    const top = vv ? Math.max(0, vv.offsetTop) : 0, bottom = vv ? Math.min(window.innerHeight, vv.offsetTop + vv.height) : window.innerHeight;
    c.style.maxHeight = `${Math.floor(bottom - top - 12)}px`;
    super.place();
    const sill = document.querySelector('.sill-row').getBoundingClientRect().bottom;
    c.style.top = `${Math.round(Math.max(top + 6, Math.min(sill + 10, bottom - 6 - c.offsetHeight)))}px`;
  }

  // ---------- the notes ----------
  // hello: what Windowsill is for, in one line, and what to keep on it
  keepNote(title) {
    const said = this.app.now().install;   // (the hello was on the note before)
    title.textContent = said ? 'What would you like to track?' : 'Welcome to Windowsill';
    const box = el('div', 'setup-keep');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'What would you like to track?');
    for (const [what, word, says] of KEEP) {
      const b = button('keep-opt', '', `keep-${what}`);
      b.append(el('span', 'keep-pic'), el('span', 'keep-word', word), el('span', 'keep-say', says));
      b.addEventListener('click', () => this.app.keep(what, !this.app.now()[what]));
      this.marks.push((n) => {
        b.classList.toggle('on', n[what]);
        b.setAttribute('aria-pressed', String(n[what]));
        const pic = b.firstChild, key = what === 'water' ? n.mug : what;
        if (pic.dataset.key === key) return;
        pic.dataset.key = key;
        pic.replaceChildren(what === 'mood' ? img('assets/charm-4.webp') : what === 'water' ? img(SKINS.mug[n.mug].src) : potted(PLANT_KINDS['prayer-plant'], 'frog'));
      });
      box.append(b);
    }
    return said ? [box] : [el('p', 'setup-hello', HELLO), el('p', 'setup-ask', 'What would you like to track?'), box];
  }
  // under the buttons, for someone with a backup file
  before() {
    const b = button('setup-link', 'Used Windowsill before?', 'setup-backup');
    b.setAttribute('aria-label', 'Used Windowsill before? Bring your entries back');
    b.addEventListener('click', () => { this.end('backup'); this.app.backup(); });
    return b;
  }

  // an iPhone's browser: the app on the Home Screen keeps its own data, so that comes before any choice or backup
  installNote(title) {
    title.textContent = 'Welcome to Windowsill';
    return [el('p', 'setup-hello', HELLO),
      el('p', 'setup-ask', 'First, put it on your Home Screen: tap Share (it may be under \u00b7\u00b7\u00b7), then Add to Home Screen. Open it from there to set it up.'),
      el('p', 'setup-tip', 'The browser keeps its own data, and may clear it after a week without a visit.')];
  }

  familiarNote(title) {
    title.textContent = 'Your familiar';
    let typed = '';   // a name typed here goes along when another familiar is tried
    return [
      this.row('Familiars', Object.entries(SKINS.character).map(([id, m]) => ({ id, label: m.label, pic: img(m.face) })), (n) => n.familiar, (id) => this.app.familiar(id, typed)),
      this.field('setup-familiar-name', (n) => n.familiarName, (n) => (SKINS.character[n.familiar] ? who(n.familiar) : ''), (raw) => { typed = raw; this.app.nameFamiliar(raw); }, (n) => n.familiar),
    ];
  }

  mugNote(title) {
    title.textContent = 'Your mug';
    return [this.row('Mugs', Object.entries(SKINS.mug).map(([id, m]) => ({ id, label: m.label, pic: img(m.src) })), (n) => n.mug, (id) => this.app.mug(id))];
  }

  kindNote(title, id) {
    const at = (n) => n.list.findIndex((p) => p.id === id), mine = (n) => n.list[at(n)];
    this.marks.push((n) => {
      if (!mine(n)) return;
      const text = `${n.list.length < 2 || this.only ? 'Your plant' : `Plant ${at(n) + 1}`}: ${plantKind(mine(n).kind).label}`;
      if (title.textContent !== text) title.textContent = text;
    });
    const pot = mine(this.app.now()).pot;
    return [
      this.row('Kinds of plants', Object.entries(PLANT_KINDS).map(([k, m]) => ({ id: k, label: m.label, pic: potted(m, pot) })), (n) => mine(n) && mine(n).kind, (k) => this.app.kind(id, k)),
      this.field('setup-plant-name', (n) => (mine(n) ? mine(n).name : ''), (n) => (mine(n) && !mine(n).name ? mine(n).called : ''), (raw) => this.app.namePlant(id, raw), () => id),
      this.daysRow(id),
    ];
  }

  potNote(title, id) {
    const mine = (n) => n.list.find((p) => p.id === id);
    this.marks.push((n) => { if (mine(n)) title.textContent = mine(n).called.length > 17 ? 'Its pot and spot' : `${mine(n).called}\u2019s pot and spot`; });
    const spots = el('div', 'setup-spots');
    spots.setAttribute('role', 'group');
    spots.setAttribute('aria-label', 'Where it lives');
    this.marks.push((n) => {
      if (!mine(n)) return;
      const want = placeChoices(n.list, id), key = want.map((w) => w.join()).join('|');
      if (spots.dataset.key !== key) {
        const held = spots.contains(document.activeElement);
        spots.dataset.key = key;
        spots.replaceChildren(...want.map(([place, word]) => {
          const b = button('spot-opt', word, `spot-${place}`);
          b.dataset.place = place;
          b.addEventListener('click', () => { if (mine(this.app.now()).place !== place) this.app.place(id, place); });
          return b;
        }));
        if (held) { const b = spots.querySelector(`[data-place="${mine(n).place}"]`); if (b) b.focus({ preventScroll: true }); }
      }
      for (const b of spots.children) mark(b, b.dataset.place === mine(n).place);
    });
    return [this.row('Pots', Object.entries(SKINS.pot).map(([p, m]) => ({ id: p, label: m.label, pic: img(m.thumb) })), (n) => mine(n) && mine(n).pot, (p) => this.app.pot(id, p)), spots];
  }

  // the last note, optional: one city, so the window follows the real sunrise, sunset and weather there
  cityNote(title) {
    let places = [], msg = '', again = false, asked = 0, sent = '';
    const ask = el('p', 'setup-ask', 'Your window can follow your real sunrise, sunset and weather.');
    const row = el('div', 'setup-city'), list = el('div', 'setup-places'), say = el('p', 'setup-tip'), here = el('div', 'setup-here');
    const input = el('input'), find = button('chip', 'Find', 'setup-city-find');
    Object.assign(input, { type: 'text', id: 'setup-city', maxLength: 80, autocomplete: 'off', spellcheck: false, placeholder: 'City or town' });
    for (const [k, v] of [['autocapitalize', 'words'], ['enterkeyhint', 'search'], ['aria-label', 'City or town']]) input.setAttribute(k, v);
    row.append(input, find);
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Places');
    say.setAttribute('role', 'status');
    const name = el('b', 'here-name'), sun = el('span', 'here-sun'), picks = el('div', 'here-picks');
    const change = button('chip', 'Change', 'setup-city-change'), off = button('chip', 'Remove', 'setup-city-off');
    picks.append(change, off);
    here.append(name, sun, picks);
    const draw = () => { const n = this.app.now(); for (const m of this.marks) m(n); this.place(); };
    const show = (found, words) => {
      places = found;
      msg = words;
      list.replaceChildren(...found.map((pl) => {
        const b = button('place-opt', pl.label, '');
        b.removeAttribute('id');
        b.addEventListener('click', () => use(pl));
        return b;
      }));
      list.scrollTop = 0;
      draw();
    };
    const use = (pl) => {
      asked++;
      const ok = this.app.city(pl);
      if (ok) { again = false; input.value = sent = ''; }
      show([], ok ? '' : 'That place looks odd. Try another.');
      title.focus({ preventScroll: true });   // (puts the phone's keyboard away)
    };
    const look = async () => {
      const mine = ++asked;
      sent = input.value.trim();
      show([], sent ? 'Looking\u2026' : '');
      const r = await this.app.places(sent);
      if (mine !== asked || !list.isConnected) return;   // another search came after this one, or the setup has moved on
      if (r.list.length === 1) { use(r.list[0]); return; }   // just one place by that name: that's it (Change and Remove are right there)
      show(r.list, r.msg);
      if (r.list.length) title.focus({ preventScroll: true });
    };
    find.addEventListener('click', look);
    input.addEventListener('input', () => { asked++; sent = ''; if (msg || places.length) show([], ''); });   // typing on: a search still under way no longer counts
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); look(); } });
    change.addEventListener('click', () => { again = true; show([], ''); input.focus({ preventScroll: true }); });
    off.addEventListener('click', () => use(null));
    // "Start" with a city typed but not looked up yet: that first (a second tap goes on without it)
    this.waiting = () => { const typed = input.value.trim(); if (!typed || typed === sent || row.hidden) return false; look(); return true; };
    this.marks.push((n) => {
      const set = !!n.city && !again, some = !set && places.length > 0;
      const text = some ? 'Which one?' : 'Your city', key = text + set;
      if (title.dataset.key !== key) { title.dataset.key = key; title.replaceChildren(text, ...(some || set ? [] : [el('small', '', 'optional')])); }
      here.hidden = !set;
      row.hidden = set;
      list.hidden = !some;
      ask.hidden = say.hidden = set || some;
      const words = msg || 'Only the city you type (and its spot on the map) goes to Open\u2011Meteo, a free weather service.';
      if (say.textContent !== words) say.textContent = words;
      if (!n.city) return;
      name.textContent = n.city.name;
      sun.textContent = n.city.sun;
      sun.hidden = !n.city.sun;
    });
    return [ask, here, row, list, say];
  }

  // ---------- pieces ----------
  // a row of pictures that scrolls sideways; the one in use is marked
  row(label, items, current, pick) {
    const r = el('div', 'setup-row');
    r.setAttribute('role', 'group');
    r.setAttribute('aria-label', label);
    for (const it of items) {
      const b = button('pick-opt', '', '');
      b.removeAttribute('id');
      b.dataset.id = it.id;
      b.setAttribute('aria-label', it.label);
      b.append(it.pic);
      b.addEventListener('click', () => { pick(it.id); this.reveal(r, b); });
      r.append(b);
    }
    r.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { r.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });   // a plain mouse wheel
    this.marks.push((n) => { for (const b of r.children) mark(b, b.dataset.id === current(n)); });
    return r;
  }
  // a tapped picture at the edge slides fully into view, with half of the next one beside it
  reveal(r, b) {
    const to = Math.max(Math.min(r.scrollLeft, b.offsetLeft - 36), b.offsetLeft + b.offsetWidth + 36 - r.clientWidth);
    r.scrollTo({ left: to, behavior: this.app.reduced() ? 'auto' : 'smooth' });
  }
  showPicked(r) {
    const b = r.querySelector('.on');
    if (b) r.scrollLeft = b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2;
  }

  // how often to check the soil: what this kind usually takes, or any other number
  daysRow(id) {
    const mine = (n) => n.list.find((p) => p.id === id);
    let kind = null, two = false;   // two: winter and summer already have numbers of their own, so only this season's changes here
    const row = el('div', 'setup-days'), say = el('p', 'days-say'), main = el('b'), small = el('span');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'How often to check the soil');
    say.setAttribute('role', 'status');
    say.append(main, small);
    const step = (sign, words, name, d) => {
      const b = button('chip', sign, name);
      b.setAttribute('aria-label', words);
      b.addEventListener('click', () => { const m = mine(this.app.now()), to = m ? m.check.days + d : 0; if (to >= 1 && to <= SOIL_DAYS_MAX) this.app.days(id, to, two); });
      return b;
    };
    row.append(step('\u2212', 'Fewer days', 'setup-days-less', -1), say, step('+', 'More days', 'setup-days-more', 1));
    this.marks.push((n) => {
      if (!mine(n)) return;
      const k = mine(n).check;
      if (mine(n).kind !== kind) { kind = mine(n).kind; two = false; }
      two = two || (!k.own && !k.allYear);
      const text = k.days === 1 ? 'Check soil every day' : `Check soil every ${k.days} days`;
      const note = k.own ? `recommended in ${k.season}` : `${two ? `in ${k.season}; ` : k.allYear ? 'all year; ' : ''}recommended: ${k.usual}`;
      if (main.textContent !== text) main.textContent = text;
      if (small.textContent !== note) small.textContent = note;
    });
    return row;
  }

  // the name: optional; the grey word is what the app says without one. Saved while typing.
  field(id, value, without, save, key) {
    const row = el('label', 'tour-field');
    const input = el('input');
    Object.assign(input, { type: 'text', id, maxLength: 24, autocomplete: 'off', spellcheck: false });
    input.setAttribute('autocapitalize', 'words');
    input.setAttribute('enterkeyhint', 'done');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    input.addEventListener('input', () => save(input.value));
    const word = el('span', 'name-word', 'Name');
    word.append(el('small', '', 'optional'));
    row.append(word, input);
    this.marks.push((n) => {
      const g = without(n);
      if (g) input.placeholder = g.charAt(0).toUpperCase() + g.slice(1);
      const k = key(n);
      if (input.dataset.key === k && document.activeElement === input) return;   // never rewrite what's being typed
      input.dataset.key = k;
      input.value = value(n);
    });
    return row;
  }

  foot(what, page, all) {
    const f = el('div', 'tour-foot');
    const at = all.indexOf(page), last = at === all.length - 1;
    const add = (cls, text, id, fn) => { const b = button(`chip ${cls}`, text, id); b.addEventListener('click', fn); f.append(b); };
    const step = (d) => {
      if (d > 0 && this.waiting && this.waiting()) return;
      const now = setupPages(this.app.now(), this.only);
      this.go(now[now.indexOf(page) + d]);
    };
    if (what === 'install') { add('ghost', 'Stay here instead', 'setup-next', () => step(1)); return f; }
    if (what === 'keep') add('ghost', 'Skip setup', 'setup-skip', () => this.end('done'));   // (what's chosen so far stays)
    else if (at > 0) add('ghost', 'Back', 'setup-back', () => step(-1));
    else if (!last) add('ghost', 'Done', 'setup-done', () => this.end('done'));
    if (!this.only && what === 'kind' && this.app.now().list.findIndex((p) => 'kind:' + p.id === page) > 0) {
      add('ghost', 'Remove', 'setup-remove', () => { this.app.remove(page.slice(5)); this.go(all[at - 1]); });   // (what's noted about it is kept)
    }
    if (!this.only && what === 'pot' && !all.slice(at).some((p) => p.startsWith('kind:')) && this.app.now().list.length < MAX_PLANTS) add('ghost', '+ Plant', 'setup-add', () => { const id = this.app.add(); if (id) this.go('kind:' + id); });
    // (the first note's switches can add or drop notes after it, so "next" is looked up at the tap)
    add('main', last ? (this.only ? 'Done' : 'Start') : 'Next', 'setup-next', () => step(1));
    return f;
  }
}

function img(src) { const i = el('img'); i.src = src; i.alt = ''; i.draggable = false; return i; }
// a little potted plant: the pot's back and soil, the leaves, the pot in front
function potted(kind, pot) {
  const p = potArt(pot), box = el('span', 'mini');
  const leaves = (kind.artIn && kind.artIn[pot]) || kind.art;
  if (p.back) box.append(img(p.back));
  box.append(img(leaves.perky), img(p.src));
  return box;
}
function mark(b, on) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
