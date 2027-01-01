// Windowsill app: UI wiring. Data rules live in store.js.
import * as S from './store.js';
import { Grimalkin } from './sprite.js';
import { Purr } from './purr.js';
import { Sounds } from './sounds.js';
import * as W from './weather.js';
import { moonPhase, drawMoon, moonLean } from './moon.js';
import { startClouds, chance } from './clouds.js';
import { skinSrc, characterArt, potArt, SKINS, TAPES, who, Who, She, familiarWords, setFamiliarNames, givenName } from './skins.js';
import { plantKind, PLANT_KINDS } from './plants.js';
import { Tour } from './tour.js';
import { Setup } from './setup.js';

const $ = (id) => document.getElementById(id);

// ---------- storage (falls back to memory if the browser blocks storage) ----------
function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}
// Only a READ decides whether storage is usable. A full phone (writes failing) must still show what's saved;
// failed writes are caught by save() and shown as a warning.
let storage;
let storageBlocked = false;
try {
  storage = window.localStorage;
  storage.getItem(S.STORAGE_KEY);
} catch (e) {
  storage = memoryStorage();
  storageBlocked = true;
}

// ---------- state ----------
let seenRaw = rawSaved();   // the saved text this window last read or wrote (see takeIn)
const loaded = S.load(storage);
let state = loaded.state;
let today = S.dateKey();
let saveFailed = false;
let refreshBlocked = false;   // Refresh was tapped but saving failed: offer a backup first
let refreshAnyway = false;
const unsaved = [];      // what couldn't be saved here when another window's entries came in (as text): kept until a copy is saved
let copyAsk = false;     // "Save a copy" of it was tapped: wait for the word that it landed in Files
const undoStack = [];
const UNDO_MAX = 30;
let pendingImport = null;
let pendingBefore = [];  // (v1.9) the chosen backup is from before these plants (keys): what this phone knows about them stays
// Unreadable old data that could not be copied aside (phone full): never save over it until a copy is kept.
let unrescuedRaw = loaded.problem === 'unreadable' ? loaded.raw : null;
let rescueAsk = false;   // "Save a copy" was tapped: wait for the word that it landed in Files
// getItem failed after all: writing could replace data we never saw, so don't write this session.
if (loaded.problem === 'unavailable') storageBlocked = true;
// saved by a newer Windowsill: this older copy only reads, never writes, until it updates
let newerData = loaded.problem === 'newer';
let renderedDay = null;  // the day the screen is showing (a tap on a stale screen must not land on the new day)
let cozyMoment = null;   // {day, slot, until}: a low check-in in an earlier slot still gets the curl-up for a while
const COZY_MOMENT_MS = 3 * 60 * 1000;
let cozyTimer = null;

const cat = new Grimalkin($('cat'), characterArt(state.settings.skin.character));
const purr = new Purr();
const sounds = new Sounds(() => (purr._ensure() ? purr.ctx : null));   // one audio context for every sound

// ---------- helpers ----------
const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));   // a typed name inside HTML
const fmt = (key, opts = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  S.parseKey(key).toLocaleDateString('en-US', opts);

function persist() {
  if (unrescuedRaw !== null) {
    try {
      storage.setItem(S.RESCUE_PREFIX + Date.now(), unrescuedRaw);   // maybe there is room now
      unrescuedRaw = null;
      rescueAsk = false;
      renderBanners();
    } catch (e) {
      if (!saveFailed) { saveFailed = true; renderBanners(); }
      return false;
    }
  }
  if (!storageBlocked && !newerData && storedIsNewer()) {   // a newer Windowsill saved here meanwhile: hands off
    newerData = true;
    render(); renderBanners(); renderStorageNote();
    return false;
  }
  const ok = !storageBlocked && !newerData && S.save(storage, state);
  if (ok) seenRaw = rawSaved();
  if (ok && refreshBlocked) { refreshBlocked = refreshAnyway = false; renderBanners(); }   // (saving works again: Refresh is just Refresh)
  if (ok !== !saveFailed) {
    saveFailed = !ok;
    renderBanners();
    renderStorageNote();
  }
  return ok;
}

// Another window saved something meanwhile: that's read in before anything changes here, so no window ever saves over another's
// entries. (Windows also tell each other, but a tap can be faster.) True = something came in.
function takeIn() {
  const raw = storageBlocked ? null : rawSaved();
  if (raw === null || raw === seenRaw) return false;
  seenRaw = raw;
  const again = S.load(storage);
  if (saveFailed && (!again.problem || again.problem === 'newer')) { unsaved.push(S.exportText(state)); saveFailed = false; renderBanners(); renderStorageNote(); }
  if (again.problem === 'newer') {   // a newer Windowsill saved in another window: change nothing here from now on
    newerData = true;
    render(); renderBanners(); renderStorageNote();
    return true;
  }
  if (again.problem) return false;
  state = again.state;
  undoStack.length = 0;   // old snapshots would wipe the other window's entries
  if (setupVisit) setupVisit = { from: JSON.stringify(state), undo: [] };
  clearImport();
  render();
  renderUndoLast();
  if (S.hasEntries(state)) setUpElsewhere();
  if (setup.open) setup.refresh();
  if (!$('trends-sheet').hidden) renderTrends();
  return true;
}
function newerSaved() {   // a newer Windowsill saved here meanwhile: from now on this copy changes nothing
  if (!newerData && !storageBlocked && storedIsNewer()) { newerData = true; render(); renderBanners(); renderStorageNote(); }
  return newerData;
}
// Every change goes through here: snapshot for undo, change, save, redraw.
// everything: Erase or Restore. Its Undo brings back exactly what was there, so later swaps don't reach into it or anything older.
function commit(label, change, { undo = true, quiet = false, everything = false } = {}) {
  if (newerSaved()) {   // the real entries were saved by a newer version: change nothing until this copy updates
    toast('Windowsill needs to update before it can change anything. Close it and open it again with internet.', false, 6000);
    return false;
  }
  if (refreshing) { toast('Refreshing…', false, 2000); return false; }   // a tap now would be lost in the reload
  takeIn();
  checkDay();   // a tap just after midnight belongs to the new day
  const before = JSON.stringify(state);
  const result = change(state);
  if (result && typeof result === 'object' && result.app === S.APP_ID) state = result;
  if (undo) {
    undoStack.push({ label, snap: before, everything });
    if (undoStack.length > UNDO_MAX) undoStack.shift();
  } else {   // a change with no Undo of its own (a mug, pot or familiar swap): undoing something older must not take it back
    for (let i = undoStack.length - 1; i >= 0 && !undoStack[i].everything; i--) { const u = undoStack[i], s = JSON.parse(u.snap); change(s); u.snap = JSON.stringify(s); }
  }
  const ok = persist();
  render();
  renderUndoLast();   // quiet changes (cups with the card up) are undoable from Settings too
  if (!quiet || !ok) toast(ok ? label : `${label}, but it may not have saved`, undo, everything ? 15000 : 6000);
  else $('toast').hidden = true;   // an older Undo still showing would now undo THIS change
  askPersistOnce();
  return ok;
}

function storedIsNewer() {
  try {
    const v = JSON.parse(storage.getItem(S.STORAGE_KEY) || 'null');
    return !!v && v.app === S.APP_ID && Number.isInteger(v.schema) && v.schema > S.SCHEMA;   // same rule as the loader
  } catch (e) { return false; }
}
function undo() {
  if (refreshing || newerSaved()) return;   // same rules as any other change
  if (takeIn()) { toast('Something changed in another window, so nothing was undone.', false, 4000); return; }
  const last = undoStack.pop();
  if (!last) return;
  const ui = state.ui;
  state = JSON.parse(last.snap);
  state.ui = { ...ui };            // tip + last-backup date belong to this phone, not to the change being undone
  const ok = persist();
  if (!ok) undoStack.push(last);   // keep it until it really saves: Undo can be tried again, or Back up what's on screen
  render();
  toast(ok ? `Undone: ${last.label.toLowerCase()}`
    : `Undone on screen, but it couldn't be saved yet. Back up to keep it, or try Undo again.${hasSafety() ? ' A safety copy is in Settings.' : ''}`, false, ok ? 2500 : 10000);
  renderUndoLast();
}

let toastTimer = null;
function toast(text, canUndo, ms) {
  $('toast-text').textContent = text;
  $('toast-undo').hidden = !canUndo || undoStack.length === 0;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, ms || (canUndo ? 6000 : 2500));
  renderUndoLast();
}

// Settings keeps an "Undo last change" button for as long as the app is open (the toast's Undo fades).
function renderUndoLast() {
  const b = $('undo-last-btn');
  const last = undoStack[undoStack.length - 1];
  b.hidden = !last;
  if (last) b.textContent = `Undo last change (${last.label.toLowerCase()})`;
}

let persistAsked = false;
async function askPersistOnce() {
  if (persistAsked) return;
  persistAsked = true;
  try {
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
  } catch (e) { /* not supported: fine */ }
  renderStorageNote();
}

function reduced() {
  return state.settings.reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
// ---------- plants on screen ----------
// Up to three plants (store.js). Their cards have their own keys but share one card and one pot picker on the page.
// The page's three plant buttons belong to PLACES: the windowsill, and the right and left side of the swing in the window.
// Whoever lives at a place fills its button. The first record's `shown` means "any plants at all".
const PLANTS = S.PLANT_KEYS;                       // the records' keys, whatever the plants are named
const CARD = { first: 'plant', second: 'plant2', third: 'plant3' };
const POTS = { first: 'pots', second: 'pots2', third: 'pots3' };
const EXTRAS = { second: { n: 2 }, third: { n: 3 } };   // n = the number in the settings' ids
const EXTRA_KEYS = Object.keys(EXTRAS);
const PLACE_BTN = { sill: '#plant-btn', right: '#plant2-btn', left: '#plant3-btn' };
const plantAt = (place) => PLANTS.find((id) => state.plants[id].place === place);
const btnOf = (id) => PLACE_BTN[state.plants[id].place];
const plantShown = (id = 'first') => S.plantShown(state) && S.plantShown(state, id);
const cardPlant = (key) => PLANTS.find((id) => CARD[id] === key || POTS[id] === key) || 'first';
const plantsShown = () => PLANTS.filter((id) => plantShown(id));
const plantName = (id = 'first') => S.plantName(state, id);
const potOf = (id) => {
  const p = id === 'first' ? state.settings.skin.pot : state.plants[id].pot;
  return SKINS.pot[p] ? p : 'frog';
};
const andList = (a) => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
// what this windowsill keeps (setup, or Settings): off = gone from the scene, the notes and Trends; the entries stay
const keepsMood = () => state.settings.trackMood;
const keepsWater = () => state.settings.trackWater;

// ---------- icons ----------
// Feeling word first (what it means), weather word second (the cute part).
const MOODS = [
  null,
  { feel: 'Rough', weather: 'stormy' },
  { feel: 'Low', weather: 'rainy' },
  { feel: 'Okay', weather: 'cloudy' },
  { feel: 'Good', weather: 'partly sunny' },
  { feel: 'Great', weather: 'sunny' },
];
const SLOT_NAMES = { morning: 'Morning', midday: 'Midday', evening: 'Evening' };

function moodIcon(v) {
  const cloud = (fill, x = 0, y = 0) =>
    `<path transform="translate(${x} ${y})" fill="${fill}" d="M13 30h20a7 7 0 0 0 .6-14A9.5 9.5 0 0 0 15.3 14 7.9 7.9 0 0 0 13 30Z"/>`;
  const sun = (r, cx = 24, cy = 22) =>
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffd36b"/>` +
    [0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
      const rad = (a * Math.PI) / 180;
      const x1 = cx + Math.cos(rad) * (r + 3), y1 = cy + Math.sin(rad) * (r + 3);
      const x2 = cx + Math.cos(rad) * (r + 7), y2 = cy + Math.sin(rad) * (r + 7);
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#ffc24a" stroke-width="2.6" stroke-linecap="round"/>`;
    }).join('');
  const drops = '<g stroke="#7fb3e6" stroke-width="2.6" stroke-linecap="round"><line x1="17" y1="35" x2="15" y2="40"/><line x1="25" y1="35" x2="23" y2="40"/><line x1="33" y1="35" x2="31" y2="40"/></g>';
  const spark = (x, y, s) => `<path fill="#f7a8c4" d="M${x} ${y - s}l${s * 0.3} ${s * 0.7} ${s * 0.7} ${s * 0.3}-${s * 0.7} ${s * 0.3}-${s * 0.3} ${s * 0.7}-${s * 0.3}-${s * 0.7}-${s * 0.7}-${s * 0.3} ${s * 0.7}-${s * 0.3}Z"/>`;
  const bolt = '<path fill="#f4c542" d="M25 30l-5 8h4l-2 7 7-10h-4l3-5Z"/>';
  let body = '';
  if (v === 1) body = cloud('#8e9ab3', 0, -4) + bolt + '<g stroke="#7fb3e6" stroke-width="2.4" stroke-linecap="round"><line x1="15" y1="33" x2="13" y2="38"/><line x1="34" y1="33" x2="32" y2="38"/></g>';
  else if (v === 2) body = cloud('#a9b7cf', 0, -2) + drops;
  else if (v === 3) body = cloud('#c3cad8', 0, 2);
  else if (v === 4) body = sun(7, 30, 15) + cloud('#dfe4ee', -3, 6);
  else if (v === 5) body = sun(9) + spark(39, 9, 5) + spark(9, 38, 4);
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
}

// Painted art (assets/charm-*.webp, cup-*.webp); the SVG versions stay as a fallback.
const CHARM_ART = true;
const CUP_ART = true;
function charmArt(v) {
  if (CHARM_ART) return `<img class="charm-img" src="assets/charm-${v || 'empty'}.webp" alt="" draggable="false">${v ? '' : '<span class="charm-plus" aria-hidden="true">+</span>'}`;
  return v ? moodIcon(v) : '<span class="bauble" aria-hidden="true"></span>';
}
const CUP_SVG = (cls) =>
  `<svg viewBox="0 0 32 32" class="${cls}"><path class="handle" d="M23 12h2.5a4 4 0 0 1 0 8H23"/><path class="body" d="M6 9h17v10a7 7 0 0 1-7 7h-3a7 7 0 0 1-7-7Z"/></svg>`;

const HEART = '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.7 1.2 5.4 3.3 1.7-2.1 3.3-3.3 5.4-3.3 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21Z"/></svg>';

// ---------- comfort (shown on a rainy/cloudy mood; one at a time; can be hidden) ----------
// lines that mean the familiar use its own word from skins.js: "She" for Grimalkin, "The owl" for the owl...
const COMFORTS = [
  (she) => `${she}'s right here. Nothing to do.`,
  () => 'Hard days are allowed.',
  () => 'Shoulders down, jaw soft.',
  () => 'One small thing at a time.',
  (she) => `A warm sip? ${she} saved you a spot.`,
  (she, c) => c === 'grimalkin' && !givenName(c) ? 'Watch the clouds with her a minute?' : 'Watch the clouds together a minute?',
];
const familiarId = () => state.settings.skin.character;
function comfortFor(key, slot) {
  let h = 0;
  for (const c of key + slot) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const c = familiarId();
  return COMFORTS[h % COMFORTS.length](She(c), c);
}
// the familiar's rough-day sound: Grimalkin purrs; the others have their own (js/sounds.js). Must be called from a tap (iOS).
function comfortSound() {
  const c = familiarWords(familiarId());
  if (c.sound === 'purr') return purr.play();
  purr.stop(0.2);
  return sounds.familiar(c.sound);
}

// ---------- parchment cards: one at a time, at the bottom ----------
// A card comes up by itself when something is due (this time's check-in, a comfort note, a soil check),
// or when that part of the scene is tapped (a charm, a plant, the mug or the cup row).
// Finishing or closing it updates the scene; with nothing due there are no cards at all.
let cardArrivedAt = 0;
// A tap on a card's button (a mood, Watered, Skip...) can bring the NEXT card up under the same finger: for a moment,
// a quick second tap there is held back. A card opened from the scene (mug, charm, plant) takes taps at once.
let guardNext = false;
let userOpened = false;   // the next card change was asked for (a tap on a charm, plant, mug or the window)
function cardAction() { guardNext = true; }
let openCard = null;    // opened by a tap: {kind:'mood', slot} | {kind:'plant'} | {kind:'cups'} | long-press: {kind:'mugs'|'pots'|'familiars'}
let shownCard = null;   // key of the card on screen now
let renderedSlot = null;
let justSlot = null;    // the charm that was just filled (drops in once)
let newsDue = false;      // the one-time "New things here" note for a phone that already had entries
const NOTNOW_KEY = 'windowsill.notnow';   // due cards closed today, this phone only: {day, keys}
let notNow = readNotNow();
function readNotNow() {
  try {
    const v = JSON.parse(storage.getItem(NOTNOW_KEY) || 'null');
    if (v && typeof v.day === 'string' && Array.isArray(v.keys)) {
      return { day: v.day, keys: v.keys.filter((k) => typeof k === 'string').slice(0, 20) };
    }
  } catch (e) { /* unreadable: start clean */ }
  return { day: '', keys: [] };
}
function isNotNow(key) { return notNow.day === today && notNow.keys.includes(key); }
function setNotNow(key) {
  if (notNow.day !== today) notNow = { day: today, keys: [] };
  if (!notNow.keys.includes(key)) notNow.keys.push(key);
  const text = JSON.stringify(notNow);
  try { storage.setItem(NOTNOW_KEY, text); return storage.getItem(NOTNOW_KEY) === text; } catch (e) { return false; }   // kept for this visit
}
function isStandalone() {
  return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}
function dueCards(day = S.getDay(state, today)) {
  const out = [];
  if (needsInstall() && !state.ui.safariTipDismissed) out.push('tip');   // first: Safari keeps separate data
  if (newsDue) out.push('news');   // a phone with entries from before the tour, once: "New things here. Take the tour?"
  const slot = S.slotForTime();
  if (keepsMood() && day.mood[slot] === null && !isNotNow('mood-' + slot)) out.push('mood-' + slot);
  if (isCozy() && state.settings.showComfort && !day.comfortHidden) out.push('comfort');
  for (const id of plantsShown()) if (S.plantStatus(state.plants[id], today) === 'check') out.push(CARD[id]);   // no plant: no soil checks
  return out;
}
function cardKey(c) { return c.kind === 'mood' ? 'mood-' + c.slot : c.kind; }
function topCard(day = S.getDay(state, today)) {
  return openCard ? cardKey(openCard) : (dueCards(day)[0] || null);
}
function cardEl(key) {
  if (!key) return null;
  if (key.startsWith('mood-')) return $('mood-card');
  return { comfort: $('comfort-card'), plant: $('plant-card'), plant2: $('plant-card'), plant3: $('plant-card'), cups: $('tea-card'), tip: $('safari-tip'), mugs: $('mug-card'),
    pots: $('pot-card'), pots2: $('pot-card'), pots3: $('pot-card'), familiars: $('familiar-card'), news: $('news-card') }[key] || null;
}
// the card that just finished slips away (a copy fades out while the real one is reused)
function leaveGhost(el, copy = null) {   // copy: how a shared card (plants, pots) looked before its words changed
  if (!el || el.hidden || reduced()) return;
  const g = copy || el.cloneNode(true);
  g.removeAttribute('id');
  g.removeAttribute('tabindex');
  g.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  g.setAttribute('aria-hidden', 'true');
  g.inert = true;
  g.classList.remove('arrive');
  g.classList.add('leaving');
  Object.assign(g.style, { top: el.offsetTop + 'px', left: el.offsetLeft + 'px', width: el.offsetWidth + 'px' });
  $('notes').append(g);
  setTimeout(() => g.remove(), 700);
}
// a card for something this windowsill doesn't keep (no such plant, no mood, no water) never opens
function cardAllowed(c) {
  if (/^(plant|pots)/.test(c.kind)) return plantShown(cardPlant(c.kind));
  if (c.kind === 'mood') return keepsMood();
  if (c.kind === 'cups' || c.kind === 'mugs') return keepsWater();
  return true;
}
let openerSel = null;   // what opened the card on screen (focus goes back there)
function openCardFor(c, from = null) {
  checkDay();
  if (!cardAllowed(c)) return;
  if (tour.open || setup.open) return;
  if (openCard && cardKey(openCard) === cardKey(c)) { closeCard(); return; }
  openCard = c;
  openerSel = from;
  userOpened = true;
  render();
  const el = cardEl(cardKey(c));
  if (el) el.focus({ preventScroll: true });
  // a phone held sideways: the notes hang below the edge, so the page moves to this one
  if (el && window.matchMedia('(orientation: landscape) and (max-height: 560px)').matches) el.scrollIntoView({ block: 'end', behavior: reduced() ? 'auto' : 'smooth' });
}
function refocusOpener() {
  const el = openerSel && document.querySelector(openerSel);
  openerSel = null;
  if (el) el.focus({ preventScroll: true });
}
// v1.8.1: when a card closes, focus goes back to what opened it,
// and iPhone Safari can draw the keyboard focus ring (a square outline) around it. After a tap or click, no ring;
// the Tab key brings rings back for keyboard use. Only a class on <html>; nothing is saved.
document.addEventListener('pointerdown', () => document.documentElement.classList.add('touch-input'), true);
document.addEventListener('keydown', (e) => { if (e.key === 'Tab') document.documentElement.classList.remove('touch-input'); }, true);
// Two ways a card goes:
// - a card opened by a tap closes with ×, a swipe down, Escape or a tap elsewhere (if it's due anyway, it just goes
//   back to its usual place in the queue);
// - a card that came up BY ITSELF goes only through its own buttons (Skip, Watered, Still damp, Hide, Got it).
// Both act only on the card that was on screen: if the time of day or the date moved on under it, nothing happens.
function closeCard(seen = { key: shownCard, day: renderedDay }) {
  checkDay();
  const day = S.getDay(state, today);
  const key = topCard(day);
  if (!key || seen.day !== today || key !== seen.key) { render(); return; }
  if (!openCard) return;
  openCard = null;
  render();
  refocusOpener();
}
function skipCheckIn() {
  const seenKey = shownCard, seenDay = renderedDay;
  checkDay();
  const day = S.getDay(state, today);
  const key = topCard(day);
  if (!key || !key.startsWith('mood-') || seenDay !== today || key !== seenKey) { render(); return; }
  openCard = null;
  cardAction();
  if (!setNotNow(key)) toast('Skipped. This phone couldn\'t note it, so it may ask again today.', false, 5000);
  render();
  refocusOpener();
}
// a little joy: when the last card goes, the familiar stretches
let stretchTimer = null;
function maybeStretch() {
  clearTimeout(stretchTimer);
  stretchTimer = setTimeout(() => {
    if (!topCard() && !isCozy() && !reduced()) catReact('stretch');
  }, 1400);
}

// ---------- rendering ----------
function timeOfDay(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 5.5) return 'night';
  if (h < 8) return 'dawn';
  if (h < 16.5) return 'day';
  if (h < 19) return 'dusk';
  if (h < 21.5) return 'evening';
  return 'night';
}

// The sky: with a city set, the real weather and the real sunrise and sunset there; without one, the painted sky
// by the clock. The mood never changes the sky (it only sets the light inside the room).
let weatherCache = null;    // the last answer for the chosen city (this phone only)
let weatherFor = '';        // which city weatherCache belongs to
let weatherBusy = false;
let weatherTried = 0;       // last time the network was asked (at most about every 30 minutes, even after a failure)
let weatherFailed = false;  // the last try didn't get through: coming back online tries again at once
function cityKey(c) { return c ? `${c.lat},${c.lon}` : ''; }
function syncWeatherCity() {
  const c = state.settings.city;
  if (cityKey(c) === weatherFor) return;
  weatherFor = cityKey(c);
  weatherCache = W.readCache(storage, c);
  weatherTried = weatherCache ? weatherCache.tried : 0;
  if (!c) W.clearCache(storage);   // weather off (or erased): forget the old place too
  else setTimeout(() => maybeFetchWeather(), 0);
}
function skyState(now = Date.now()) {
  const c = state.settings.city;
  const sky = c ? W.skyNow(c, weatherCache, now) : null;
  return { phase: (sky && sky.phase) || timeOfDay(new Date(now)), cond: sky ? sky.cond : '' };
}
function renderSky() {
  syncWeatherCity();
  const w = $('window');
  const { phase, cond } = skyState();
  const cls = `window t-${phase}${cond ? ' w-' + cond : ''}`;
  if (w.className !== cls) {
    w.className = cls;
    $('scene').dataset.time = phase;   // the wall's light follows the sky
    $('scene').dataset.weather = cond;
  }
  renderMoon();
}
// the moon: the real one's phase right now (moon.js), drawn again whenever it has moved on a little (about every 3 hours)
const moonPicture = new Image();
let moonShown = '';
function renderMoon(now = Date.now()) {
  if (!moonPicture.complete || !moonPicture.naturalWidth) return;
  const { turn } = moonPhase(now), south = !!state.settings.city && state.settings.city.lat < 0, shown = `${Math.round(turn * 240)} ${south}`;
  if (shown === moonShown) return;
  moonShown = shown;
  drawMoon($('moon'), moonPicture, turn);
  $('moon').style.rotate = `${moonLean(turn, south).toFixed(1)}deg`;
}
moonPicture.addEventListener('load', () => renderMoon());
moonPicture.src = 'assets/sky-moon.webp';
async function maybeFetchWeather(force = false) {
  const c = state.settings.city;
  if (!c || weatherBusy || document.hidden) return;
  if (!force && Date.now() - weatherTried < W.REFRESH_MS) return;
  if (navigator.onLine === false) return;   // offline: the remembered (or painted) sky stays; asked again when back online
  weatherBusy = true;
  weatherTried = Date.now();
  const key = cityKey(c);
  try {
    const w = await W.fetchWeather(c);
    if (cityKey(state.settings.city) === key) {
      weatherCache = { ...w, tried: weatherTried };
      W.writeCache(storage, c, weatherCache);
      weatherFailed = false;
    }
  } catch (e) {
    weatherFailed = true;   // quietly: the remembered (or painted) sky stays; next try in ~30 minutes or when back online
  } finally {
    weatherBusy = false;
  }
  if (cityKey(state.settings.city) !== key) { maybeFetchWeather(true); return; }   // the city was changed meanwhile
  renderSky();
  if (setup.open) setup.refresh();
  if (!$('settings-sheet').hidden) renderWeatherSettings();
}

function setImg(el, src) { if (el.getAttribute('src') !== src) el.setAttribute('src', src); }
function setSrc(id, src) {
  const el = $(id);
  if (el.getAttribute('src') !== src) el.setAttribute('src', src);
}

// the setup's hello shows a windowsill in use: an example day, only drawn, never saved
let example = false;
const EXAMPLE_DAY = { cups: 0, mood: { morning: 2, midday: 4, evening: 5 }, comfortHidden: true };
function render() {
  // three plants share one card and one pot picker: keep how it looked, in case it's about to leave
  const sharedEl = shownCard && /^(plant|pots)/.test(shownCard) && !reduced() ? cardEl(shownCard) : null;
  const before = sharedEl && !sharedEl.hidden ? sharedEl.cloneNode(true) : null;
  renderedDay = today;
  setFamiliarNames(state.settings.names);
  if (openCard && !cardAllowed(openCard)) openCard = null;
  const day = example ? EXAMPLE_DAY : S.getDay(state, today);
  const goal = state.settings.cupGoal;
  document.body.classList.toggle('calm', state.settings.reduceMotion);
  setSrc('mug-img', skinSrc('mug', state.settings.skin.mug));
  // the mug choices (the card that a long-press on the mug opens): pictures only, the one in use marked
  const mugNow = SKINS.mug[state.settings.skin.mug] ? state.settings.skin.mug : 'cow';
  if ($('mug-options').dataset.v !== mugNow) {
    $('mug-options').dataset.v = mugNow;
    $('mug-options').innerHTML = Object.entries(SKINS.mug).map(([id, m]) =>
      `<button class="mug-opt${id === mugNow ? ' on' : ''}" data-mug="${id}" aria-pressed="${id === mugNow}" aria-label="${m.label}"><img src="${m.src}" alt="" draggable="false"></button>`
    ).join('');
  }
  // each place on the page shows the plant that lives there: its pot, the pot's own soil (behind the stems) and its leaves
  for (const [place, sel] of Object.entries(PLACE_BTN)) {
    const id = plantAt(place), btn = document.querySelector(sel), pot = potOf(id), art = potArt(pot), kind = plantKind(state.plants[id].type);
    const leaves = (kind.artIn && kind.artIn[pot]) || kind.art;   // (the frog pot's rim is painted into the prayer plant's own pictures)
    setImg(btn.querySelector('.pot'), art.src);
    const back = btn.querySelector('.pot-back');
    back.hidden = !art.back;
    if (art.back) setImg(back, art.back);
    setImg(btn.querySelector('.perky'), leaves.perky);
    setImg(btn.querySelector('.droopy'), leaves.droopy);
    setImg(btn.querySelector('.folded'), leaves.night);
    Object.assign(btn.dataset, { pot, plant: id, tall: !kind.low, big: !kind.low && kind.size === 'full' });   // tall: its leaves reach above the swing's button; big: drawn a little smaller up there
    btn.hidden = !plantShown(id);
  }
  // an empty spot on the sill (no plant there, or no mug): the others move in, so it still looks balanced
  $('scene').classList.toggle('no-plant', $('plant-btn').hidden);
  $('scene').classList.toggle('no-mug', !keepsWater());
  $('mug-btn').hidden = !keepsWater();
  $('cups').hidden = !keepsWater();
  $('slots').hidden = !keepsMood();
  $('open-trends').hidden = !keepsMood() && !keepsWater() && !plantsShown().length;
  renderSwing();
  // the familiar on the sill, and every label that names it
  const famId = SKINS.character[familiarId()] ? familiarId() : 'grimalkin';
  cat.setArt(characterArt(famId));
  $('cat-btn').setAttribute('aria-label', `Pet ${who(famId)}. Press and hold to choose your familiar.`);
  $('breathe-dialog').setAttribute('aria-label', `Breathing with ${who(famId)}`);
  const potsFor = /^pots/.test(topCard(day) || '') ? cardPlant(topCard(day)) : 'first';
  renderPickers(potOf(potsFor), famId, potsFor);
  const soundOn = !state.settings.purrMuted;
  $('sound-btn').setAttribute('aria-pressed', String(soundOn));
  $('sound-btn').setAttribute('aria-label', soundOn ? 'Sounds are on. Tap to mute.' : 'Sounds are muted. Tap to turn on.');
  purr.setMuted(!soundOn);
  sounds.setMuted(!soundOn);
  $('scene').classList.toggle('labels', !!state.settings.showLabels);
  document.body.dataset.tape = state.settings.tape;

  // the date on the wall: the full month when it fits on one line beside the three icons, else "Wednesday, Dec 23"
  const tl = $('today-label'), full = fmt(today, { weekday: 'long', month: 'long', day: 'numeric' });
  if (tl.dataset.full !== full) {
    tl.dataset.full = full;
    tl.textContent = full;
    if (tl.offsetHeight > 34) tl.textContent = fmt(today, { weekday: 'long', month: 'short', day: 'numeric' });
  }
  renderSky();

  // tea
  const countEl = $('cup-count');
  if (countEl.textContent !== String(day.cups)) {
    const up = Number(countEl.textContent) < day.cups;
    countEl.textContent = day.cups;
    if (up && !reduced()) { countEl.classList.remove('bump'); void countEl.offsetWidth; countEl.classList.add('bump'); }
  }
  $('cup-goal').textContent = goal;
  const cups = $('cups');
  const total = Math.max(goal, day.cups);
  let html = '';
  for (let i = 0; i < total; i++) {
    const cls = i < day.cups ? (i >= goal ? 'full extra' : 'full') : 'empty';
    html += CUP_ART ? `<img class="tok ${cls}" src="assets/cup-${i < day.cups ? 'full' : 'empty'}.webp" alt="" draggable="false">` : CUP_SVG(cls);
  }
  cups.innerHTML = html;
  cups.setAttribute('aria-label', `${day.cups} of ${goal} cups today. Tap to change.`);
  $('cup-minus').disabled = day.cups === 0;

  // mood slots
  const nowSlot = S.slotForTime();
  renderedSlot = nowSlot;
  $('slots').innerHTML = S.SLOTS.map((slot) => {
    const v = day.mood[slot];
    const tag = state.settings.showLabels ? `<span class="charm-tag" aria-hidden="true">${slot}</span>` : '';
    const inner = `<span class="sway"><span class="string" aria-hidden="true"></span>${charmArt(v)}${tag}</span>`;
    const label = v
      ? `${SLOT_NAMES[slot]} check-in: ${MOODS[v].feel.toLowerCase()}, ${MOODS[v].weather}. Tap to change.`
      : `${SLOT_NAMES[slot]} check-in, optional. Tap to add.`;
    return `<button class="slot charm c-${slot}${v ? ' done' : ''}${slot === nowSlot ? ' now' : ''}${slot === justSlot ? ' just' : ''}" data-slot="${slot}" aria-label="${label}">${inner}</button>`;
  }).join('');

  // comfort + cat mode
  const cozy = isCozy();
  $('scene').classList.toggle('cozy', cozy);
  // the room's light follows the latest check-in, 1 to 5 (the sky outside never does); app.css has a light for each
  const lightSlot = cozy ? cozySlot() : keepsMood() ? [...S.SLOTS].reverse().find((sl) => day.mood[sl] !== null) : null;
  $('scene').dataset.mood = lightSlot ? day.mood[lightSlot] : '';
  if (cat.reduced !== reduced()) cat.setReduced(reduced());
  cat.setMode(cozy ? 'cozy' : 'normal');
  if (!cozy) purr.stop(0.6);
  if (cozy) $('comfort-line').textContent = comfortFor(today, cozySlot());

  // plants: each droops (gently) when its own soil check is due
  for (const id of PLANTS) {
    const rec = state.plants[id], due = S.plantStatus(rec, today) === 'check';
    const btn = document.querySelector(btnOf(id));
    btn.classList.toggle('droop', due);
    btn.setAttribute('aria-label', `${rec.name ? `${rec.name} the ${S.plantLabel(rec)}` : plantName(id)}: ${due ? 'would love a soil check' : 'doing fine'}. Press and hold to choose a pot.`);
  }
  // the plant card, for the plant whose card is on top. With more than one plant around, it says whose it is.
  const cardId = cardPlant(topCard(day));
  const p = state.plants[cardId];
  const status = S.plantStatus(p, today);
  const several = plantsShown().length > 1;
  const whose = several ? `${plantName(cardId)}: ` : '';
  if ($('plant-card').dataset.plant !== cardId) { $('plant-tips').hidden = true; $('tips-btn').setAttribute('aria-expanded', 'false'); }
  $('plant-card').dataset.plant = cardId;
  // calm and short, no empty field: one short line on top, then the buttons; when the plant itself was tapped,
  // a quiet last line: "Check soil Thu, Dec 24" (tap the date to change it) or, on a check day, "Last drink Dec 16".
  // no-break spaces keep "Last drink Dec 18" together on one line
  const nb = (s) => s.replace(/ /g, '\u00a0');
  const lastDrink = p.lastWatered && p.lastWatered !== today ? nb(`Last drink ${fmt(p.lastWatered, { month: 'short', day: 'numeric' })}`) : '';
  // no repeat: watered today and nothing due → one short line, no Watered button under it
  const doneToday = status !== 'check' && p.lastWatered === today;
  let text;
  const low = (t) => (whose ? whose + t.charAt(0).toLowerCase() + t.slice(1) : t);
  if (status === 'check') text = low('Soil check today');
  else if (doneToday) text = low('Watered today ✓');
  else text = lastDrink ? low(lastDrink) : plantName(cardId);   // never watered yet: just its name, the Watered button and Tips
  $('plant-status').textContent = text;
  $('water-btn').hidden = doneToday;
  $('plant-btns').hidden = doneToday;
  const isPlantCard = !!openCard && /^plant/.test(openCard.kind);
  const opened = isPlantCard;
  $('plant-more').hidden = !opened;
  // the last line: on a check day, the last watering; otherwise the next check as plain words, or how to set one (never an empty field)
  const showDate = status !== 'check';
  $('plant-last').hidden = !(status === 'check' && lastDrink);
  $('plant-last').textContent = status === 'check' ? lastDrink : '';
  $('next-check').hidden = !showDate;
  $('soil-date').disabled = !showDate;
  if (showDate) {
    const until = p.soilCheck ? S.daysBetween(today, p.soilCheck) : null;
    const when = until === null ? '' : until <= 0 ? 'today' : until === 1 ? 'tomorrow' : nb(fmt(p.soilCheck));
    $('next-check').querySelector('.nc-words').textContent = p.soilCheck ? 'Check soil' : 'Set the next';
    $('next-check-date').textContent = p.soilCheck ? when : 'soil check';
    $('soil-date').setAttribute('aria-label', p.soilCheck ? `Next soil check: ${fmt(p.soilCheck)}. Tap to change.` : 'Set the next soil check');
  }
  $('plant-x').hidden = status === 'check' && !isPlantCard;   // a due soil check goes through Still damp or Watered; × only folds the tapped-open view
  if ($('plant-more').hidden) { $('plant-tips').hidden = true; $('tips-btn').setAttribute('aria-expanded', 'false'); }
  renderTips(p.type);
  $('snooze-btn').hidden = status !== 'check';
  $('plant-steps').hidden = status !== 'check';
  $('soil-date').value = p.soilCheck || '';
  $('plant-card').setAttribute('aria-label', plantName(cardId));

  renderCards(day, before);
  renderSettings();
}

// the swing: one little hanger for one plant, one wider board for two. A baby gets the smaller side; two big ones share evenly.
function renderSwing() {
  const on = ['right', 'left'].filter((place) => plantShown(plantAt(place)));
  const baby = (place) => plantKind(state.plants[plantAt(place)].type).size === 'baby';
  const s = $('swing');
  s.hidden = !on.length;
  $('scene').classList.toggle('no-swing', !on.length);
  s.classList.toggle('both', on.length > 1);
  s.classList.toggle('even', on.length > 1 && baby('left') === baby('right'));
  s.classList.toggle('babies', on.length > 1 && baby('left') && baby('right'));
  s.classList.toggle('flip', on.length > 1 && baby('right') && !baby('left'));
}
// the tips and the "is it dry?" step of this kind of plant (plants.js)
function renderTips(type) {
  const box = $('plant-tips'), k = plantKind(type);
  $('plant-steps').textContent = k.step;
  if (box.dataset.kind === type) return;
  box.dataset.kind = type;
  const ul = document.createElement('ul');
  for (const line of k.tips) { const li = document.createElement('li'); li.textContent = line.replace(/(\d) °/g, '$1\u00a0°'); ul.append(li); }   // (a number stays with its unit)
  box.replaceChildren(ul);
  if (!k.source) return;   // (someone's own kind of plant may have none)
  const fine = document.createElement('p');
  fine.className = 'fine left';
  const link = (s) => Object.assign(document.createElement('a'), { href: s.url, target: '_blank', rel: 'noopener noreferrer', textContent: s.name });
  const pages = (k.daysFrom || []).flatMap((s, i) => (i ? [' and ', link(s)] : [link(s)]));
  fine.append('Tips: ', link(k.source), '. ');
  if (k.stepFrom) fine.append(`${k.stepFrom.says || 'When to water'}: `, link(k.stepFrom), '. ');
  if (k.estimate === 'winter') fine.append(`Soil checks: every ${k.days.summer} days, from `, ...pages, `; in winter every ${k.days.winter}, an estimate. `);
  else if (k.estimate) fine.append(`Soil checks: every ${k.days.summer} days, in winter every ${k.days.winter}: an estimate`, ...(pages.length ? [' between ', ...pages] : []), '. ');
  else if (pages.length) fine.append(`Soil checks: every ${k.days.summer} days, in winter every ${k.days.winter}, from `, ...pages, '. ');
  fine.append(k.note || '');
  box.append(fine);
}

// long-press pickers for the pot and the familiar: pictures only, like the mug card
function renderPickers(potId, famId, potsFor = 'first') {
  const pots = $('pot-options');
  const pk = potId + '|' + Object.keys(SKINS.pot).join();
  if (pots.dataset.v !== pk) {
    pots.dataset.v = pk;
    pots.innerHTML = Object.entries(SKINS.pot).map(([id, m]) =>
      `<button class="pick-opt pot-opt${id === potId ? ' on' : ''}" data-pot="${id}" aria-pressed="${id === potId}" aria-label="${m.label}"><img src="${m.thumb}" alt="" draggable="false"></button>`
    ).join('');
  }
  const fams = $('familiar-options');
  const fk = famId + '|' + Object.keys(SKINS.character).map((id) => Who(id)).join();
  if (fams.dataset.v !== fk) {
    fams.dataset.v = fk;
    fams.innerHTML = Object.entries(SKINS.character).map(([id, m]) =>
      `<button class="pick-opt fam-opt${id === famId ? ' on' : ''}" data-familiar="${id}" aria-pressed="${id === famId}" aria-label="${esc(Who(id))}"><img src="${m.face}" alt="" draggable="false"></button>`
    ).join('');
  }
  $('pot-card').setAttribute('aria-label', `Choose ${plantName(potsFor)}'s pot`);
  $('pot-title').hidden = plantsShown().length < 2;
  $('pot-title').textContent = `${plantName(potsFor)}'s pot`;
}

function renderCards(day, before = null) {
  const top = topCard(day);
  const prev = shownCard;
  const changed = top !== prev;
  if (changed && shownCard) leaveGhost(cardEl(shownCard), before);
  if (top && top.startsWith('mood-')) {
    const slot = top.slice(5);
    const card = $('mood-card');
    const v = day.mood[slot];
    if (card.dataset.slot !== slot || card.dataset.day !== today || card.dataset.v !== String(v)) {
      card.dataset.slot = slot;
      card.dataset.day = today;
      card.dataset.v = String(v);
      $('mood-card-title').textContent = `${SLOT_NAMES[slot]} mood check-in`;
      $('mood-options').innerHTML = [1, 2, 3, 4, 5].map((n) =>
        `<button class="mood-opt${v === n ? ' on' : ''}" data-v="${n}" aria-pressed="${v === n}" aria-label="${MOODS[n].feel} (${MOODS[n].weather})">${charmArt(n)}<span class="w">${MOODS[n].feel}</span></button>`
      ).join('');
    }
    $('mood-clear').hidden = v === null;
    // when it came up by itself: "Skip" (the slot just stays empty today); when it was opened by a tap: ×
    const due = dueCards(day).includes(top);
    $('mood-skip').hidden = !due;
    $('mood-x').hidden = due;
  }
  const topEl = cardEl(top);
  document.querySelectorAll('#notes > .paper:not(.leaving)').forEach((el) => { el.hidden = el !== topEl; });
  if (changed && topEl && !reduced()) {   // it slides up
    topEl.classList.remove('arrive'); void topEl.offsetWidth; topEl.classList.add('arrive');
  }
  if (changed || userOpened) {   // a lock from an earlier arrival never carries over; a card opened by a tap takes taps at once
    document.querySelectorAll('#notes > .paper.guard').forEach((el) => { el.classList.remove('guard'); el.guardToken = null; });
  }
  if (changed && topEl && prev && (guardNext || !userOpened)) {
    topEl.classList.add('guard');
    const token = {};
    topEl.guardToken = token;   // one timer per arrival: an older timer can't unlock a newer arrival early
    cardArrivedAt = Date.now();
    setTimeout(() => { if (topEl.guardToken === token) topEl.classList.remove('guard'); }, 600);
  }
  guardNext = false;
  userOpened = false;
  shownCard = top;
  placePeek(day);
}
// more cards waiting: a corner of the next one peeks out from under this one
function placePeek(day = S.getDay(state, today)) {
  const topEl = cardEl(shownCard);
  const more = shownCard ? dueCards(day).filter((k) => k !== shownCard).length : 0;
  const peek = $('peek');
  peek.hidden = !(topEl && !topEl.hidden && more > 0);
  if (!peek.hidden) {
    Object.assign(peek.style, { top: topEl.offsetTop + 'px', left: topEl.offsetLeft + 'px', width: topEl.offsetWidth + 'px', height: topEl.offsetHeight + 'px' });
  }
}

const monthsOf = (key) => ((key === 'soilDaysWinter') !== S.isSouth(state) ? 'Nov–Mar' : 'Apr–Oct');   // (south of the equator the other way round)
function renderSettings() {
  for (const e of document.querySelectorAll('[data-months]')) e.textContent = `Soil check, ${monthsOf(e.dataset.months)} (days)`;
  $('goal-out').textContent = state.settings.cupGoal;
  $('soil-winter-out').textContent = state.settings.soilDaysWinter;
  $('soil-summer-out').textContent = state.settings.soilDaysSummer;
  $('opt-comfort').checked = state.settings.showComfort;
  $('opt-motion').checked = state.settings.reduceMotion;
  $('opt-purr').checked = !state.settings.purrMuted;
  $('opt-labels').checked = !!state.settings.showLabels;
  document.querySelectorAll('.tape-opt').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tape === state.settings.tape)));
  $('opt-mood').checked = keepsMood();
  $('opt-water').checked = keepsWater();
  $('goal-row').hidden = !keepsWater();
  $('mug-row').hidden = !keepsWater();
  $('comfort-row').hidden = !keepsMood();
  $('labels-row').hidden = !keepsMood();
  $('familiar-now').textContent = Who(familiarId());
  // the plant: "I don't have a plant" folds away its name and soil-check rows (its history is kept)
  const shown = plantShown();
  $('opt-noplant').checked = !shown;
  $('plant-settings').hidden = !shown;
  const kept = ['first', ...EXTRA_KEYS.filter((id) => S.plantShown(state, id))].filter((id) => state.plants[id].waterLog.length).map((id) => `${plantName(id)}'s`);
  $('plant-kept').hidden = shown || !kept.length;   // (only when there is a history)
  $('plant-kept').textContent = `${andList(kept)} watering ${kept.length > 1 ? 'histories are' : 'history is'} kept.`;
  if (document.activeElement !== $('plant-name')) $('plant-name').value = plantName();
  // (v1.9, v1.10) the second and third plants
  for (const id of EXTRA_KEYS) {
    const n = EXTRAS[id].n, rec = state.plants[id], on = S.plantShown(state, id);
    $(`plant${n}-row`).hidden = !shown;
    $(`opt-plant${n}`).checked = on;
    $(`plant${n}-settings`).hidden = !(shown && on);
    if (document.activeElement !== $(`plant${n}-name`)) $(`plant${n}-name`).value = plantName(id);
    $(`soil${n}-winter-out`).textContent = rec.soilDaysWinter;
    $(`soil${n}-summer-out`).textContent = rec.soilDaysSummer;
  }
  renderWeatherSettings();
  const lb = state.ui.lastBackup;
  $('backup-when').textContent = lb && S.isDateKey(lb) ? `Last backup tried ${fmt(lb)} (check it's in Files).` : 'No backup made yet.';
  renderSafety();
  const rescues = S.listRescues(storage);
  const rn = $('rescue-note');
  rn.hidden = rescues.length === 0;
  if (rescues.length) {
    rn.innerHTML = '';
    const p = document.createElement('span');
    p.textContent = `There ${rescues.length === 1 ? 'is 1 rescue copy' : `are ${rescues.length} rescue copies`} of older data that couldn't be read. `;
    const b = document.createElement('button');
    b.className = 'btn soft small';
    b.textContent = 'Save rescue copy';
    b.addEventListener('click', () => shareText(storage.getItem(rescues[rescues.length - 1]) || '', 'windowsill-rescue.json', false));
    rn.append(p, b);
  }
}

async function renderStorageNote() {
  let text = 'Saved on this phone.';
  try {
    if (navigator.storage && navigator.storage.persisted) {
      const p = await navigator.storage.persisted();
      if (!p) text += ' If space runs low the phone may clear it; back up now and then.';
    }
  } catch (e) { /* ignore */ }
  if (storageBlocked) text = 'This browser is blocking storage, so nothing will be kept after you close it.';
  else if (newerData) text = 'Your entries were saved by a newer Windowsill; this copy only reads them until it updates.';
  else if (unrescuedRaw !== null) text = 'Older data couldn\'t be read; nothing is saved until a copy of it is kept (see the banner).';
  else if (saveFailed) text = 'Couldn\'t save the last change. Save a backup file to keep it.';
  if ('serviceWorker' in navigator) {
    text += navigator.serviceWorker.controller ? ' Works offline.'
      : swFailed ? ' The offline copy couldn\'t be set up, so Windowsill needs internet to open.'
      : ' Offline copy not ready yet (needs one open with internet).';
  }
  $('storage-note').textContent = text;
}

const dismissed = new Set();
function renderBanners() {
  const box = $('banners');
  box.innerHTML = '';
  // buttons: [[text, fn], ...]
  const add = (msg, buttons = [], dismissKey = null) => {
    const div = document.createElement('div');
    div.className = 'banner';
    const p = document.createElement('p');
    p.textContent = msg;
    div.append(p);
    for (const [text, fn] of buttons) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = text;
      b.addEventListener('click', fn);
      div.append(b);
    }
    if (dismissKey) {
      const x = document.createElement('button');
      x.className = 'btn';
      x.textContent = 'OK';
      x.addEventListener('click', () => { dismissed.add(dismissKey); renderBanners(); });
      div.append(x);
    }
    box.append(div);
  };
  if (newerData) {
    add('Your entries were saved by a newer Windowsill, so this older copy won\'t touch them. Close the app and open it again with internet to update.');
  } else if (storageBlocked) {
    add('This browser won\'t let Windowsill save, so today\'s taps will vanish when you close it.');
  } else if (saveFailed && unrescuedRaw === null) {
    add('Couldn\'t save on this phone just now. Your last change may not stick. A backup keeps it safe.', [['Back up', () => exportBackup()]]);
  }
  if (unsaved.length) {
    if (!copyAsk) {
      add('Another window saved something, so that shows here now. What couldn\'t be saved in this window is still here: save a copy of it before you close Windowsill.',
        [['Save a copy', async () => { if (await shareText(unsaved[0], S.backupFileName(), false)) { copyAsk = true; renderBanners(); } }]]);
    } else {
      add('Is that copy in Files now?',
        [['Yes, it\'s in Files', () => { unsaved.shift(); copyAsk = false; renderBanners(); }],
         ['Not yet', () => { copyAsk = false; renderBanners(); }]]);
    }
  }
  if (unrescuedRaw !== null) {
    if (!rescueAsk) {
      add('Older saved data couldn\'t be read and the phone is too full to keep a copy. Save a copy first; Windowsill won\'t save over it until then.',
        [['Save a copy', async () => {
          if (!(await shareText(unrescuedRaw, 'windowsill-rescue.json', false))) return;
          rescueAsk = true;   // a share or download can still fail quietly: ask before unlocking
          renderBanners();
        }]]);
    } else {
      add('Is the rescue copy in Files now? Windowsill saves again (over the old data) only after you check.',
        [['Yes, it\'s in Files', () => { unrescuedRaw = null; rescueAsk = false; persist(); renderBanners(); }],
         ['Not yet', () => { rescueAsk = false; renderBanners(); }]]);
    }
  } else if (loaded.problem && loaded.problem.startsWith('unreadable') && !dismissed.has('unreadable')) {
    add(loaded.problem === 'unreadable-rescued'
      ? 'Older saved data couldn\'t be read, so Windowsill started fresh. A rescue copy is kept in Settings.'
      : 'Older saved data couldn\'t be read, so Windowsill started fresh.', [], 'unreadable');
  }
  if (updateReady && !unsaved.length) {   // (a copy that waits above comes first: refreshing would lose it)
    if (!refreshBlocked) {
      add('A fresh version of Windowsill is ready.', [['Refresh', () => {
        takeIn();
        if (unsaved.length) return;
        if (!persist()) { refreshBlocked = true; renderBanners(); return; }   // never reload over unsaved taps
        startRefresh();
      }]]);
    } else {
      add('Saving isn\'t working right now, so refreshing could lose today\'s unsaved taps. Back up first.',
        [['Back up', () => exportBackup()], ['Refresh anyway', () => { refreshAnyway = true; startRefresh(); }]]);
    }
  }
}
let refreshing = false;
let refreshTimer = null;
function startRefresh() {
  if (updateReady && updateReady.waiting) {
    refreshing = true;
    refreshAsked = true;
    updateReady.waiting.postMessage('SKIP_WAITING');
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {   // the new version never took over: unlock, and no surprise reload later
      if (!refreshAsked) return;
      refreshAsked = refreshing = refreshAnyway = false;
      toast('The refresh didn\'t finish. Close Windowsill and open it again to update.', false, 8000);
    }, 10000);
  } else if (refreshAnyway || updateReady) {   // the new version already took over (late): reload to use it
    reloadNow();
  }
}
function reloadNow() {   // if the reload never happens (stopped, stalled), editing unlocks again
  refreshing = true;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshing = refreshAnyway = false;
    toast('The refresh didn\'t finish. Close Windowsill and open it again to update.', false, 8000);
  }, 10000);
  location.reload();
}

// ---------- cat reactions ----------
let bubbleTimer = null;
function say(text) {
  const b = $('bubble');
  b.textContent = text;
  b.classList.add('show');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => b.classList.remove('show'), 1800);
}
function hearts(n = 3) {
  if (reduced()) return;
  const box = $('hearts');
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.innerHTML = HEART;
    s.style.left = `${30 + Math.random() * 40}%`;
    s.style.animationDelay = `${i * 0.18}s`;
    box.append(s);
    setTimeout(() => s.remove(), 2400);
  }
}
function catReact(kind) {
  if (cat.mode === 'cozy') { hearts(2); return; }
  cat.react(kind, { fps: kind === 'stretch' ? 6 : 7 });
}

// ---------- actions ----------
function addCup() {
  // with the cups card up, its count and − are the feedback and the undo, so no toast
  const ok = commit('Added a cup', (s) => { S.ensureDay(s, today).cups = Math.min(99, S.getDay(s, today).cups + 1); },
    { quiet: !!(openCard && openCard.kind === 'cups') });
  if (ok) sounds.tink();   // a soft ceramic tink (muted with the sound button)
  const mug = $('mug-btn');
  mug.classList.remove('clink'); void mug.offsetWidth; mug.classList.add('clink');
  const last = $('cups').children[S.getDay(state, today).cups - 1];
  if (last) last.classList.add('pop');
  const d = S.getDay(state, today);
  if (d.cups === state.settings.cupGoal) { catReact('jumping'); say('goal! ♡'); hearts(4); }
  else catReact(d.cups % 2 ? 'stretch' : 'waving');
}
function removeCup() {
  if (S.getDay(state, today).cups === 0) return;
  commit('Took back a cup', (s) => { const d = S.ensureDay(s, today); d.cups = Math.max(0, d.cups - 1); },
    { quiet: !!(openCard && openCard.kind === 'cups') });
}

function setMood(v) {
  const card = $('mood-card');
  const slot = card.dataset.slot, shownDay = card.dataset.day;
  if (card.hidden || !S.SLOTS.includes(slot)) return;
  checkDay();
  if (shownDay !== today) {   // the card was up across midnight: don't file it under the wrong day
    openCard = null;
    render();
    toast('A new day started, so nothing was saved. Tap a check-in to add one.', false, 5000);
    return;
  }
  const wasCozy = isCozy();
  cozyMoment = null;   // any new check-in replaces an earlier temporary curl-up
  openCard = null;     // the card goes; the charm in the window shows it now
  cardAction();
  if (v !== null) {
    justSlot = slot;
    setTimeout(() => { if (justSlot === slot) justSlot = null; }, 1200);
  }
  commit(v === null ? `${SLOT_NAMES[slot]} check-in cleared` : `${SLOT_NAMES[slot]} check-in: ${MOODS[v].feel.toLowerCase()}`,
    (s) => { S.ensureDay(s, today).mood[slot] = v; });
  focusAfterCard(`[data-slot="${slot}"]`);
  if (v === null) return;
  maybeStretch();
  if (v <= 2 && !isCozy()) {
    // a rough/low check-in in an earlier slot, under a brighter later one: still curl up for a while
    cozyMoment = { day: today, slot, until: Date.now() + COZY_MOMENT_MS };
    clearTimeout(cozyTimer);
    cozyTimer = setTimeout(() => { checkDay(); render(); }, COZY_MOMENT_MS + 100);   // then back to the latest mood
    render();
  }
  if (isCozy()) {
    // show the familiar coming over to curl up (the purr starts from this tap: iOS needs that)
    window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
    hearts(3); say(familiarWords(familiarId()).cozy);
    if (!wasCozy || v <= 2) comfortSound();
  } else if (v >= 4) { catReact(v === 5 ? 'jumping' : 'waving'); hearts(v === 5 ? 4 : 2); }
  else if (v === 3) catReact('waving');
  else hearts(2);   // a low earlier check-in while a later one is brighter: just a little love
}

// Cozy = the latest check-in today is rough or low, OR a rough/low one was just logged in an earlier slot
// (that one still gets the curl-up, purr and comfort for a few minutes).
function cozySlot() {
  if (!keepsMood()) return null;
  const day = S.getDay(state, today);
  const last = [...S.SLOTS].reverse().find((s) => day.mood[s] !== null);
  if (last && day.mood[last] <= 2) return last;
  if (cozyMoment && cozyMoment.day === today && Date.now() < cozyMoment.until) {
    const v = day.mood[cozyMoment.slot];
    if (v !== null && v <= 2) return cozyMoment.slot;
  }
  return null;
}
function isCozy() {
  return cozySlot() !== null;
}

// after a card is finished, focus lands somewhere sensible instead of on a card that's gone
function focusAfterCard(sel) {
  const a = document.activeElement;
  if (!a || a === document.body || $('notes').contains(a)) { const el = document.querySelector(sel); if (el) el.focus({ preventScroll: true }); }
  openerSel = null;
}
function water() {
  const id = cardPlant(shownCard);   // whose card was on screen
  openCard = null;
  cardAction();
  commit(`${plantName(id)} watered`, (s) => S.waterPlant(s, today, id));
  focusAfterCard(btnOf(id));
  perk(id);
  catReact('waving');
  maybeStretch();
}
function snooze() {
  const id = cardPlant(shownCard);
  openCard = null;
  cardAction();
  commit(plantsShown().length > 1 ? `${plantName(id)}: soil check moved to tomorrow` : 'Soil check moved to tomorrow', (s) => S.snoozePlant(s, today, 1, id));
  focusAfterCard(btnOf(id));
  perk(id);
  maybeStretch();
}
function hideComfort() {
  const shown = renderedDay;
  checkDay();
  if (shown !== today) return;   // the card was from yesterday; today's comfort stays available
  cardAction();
  commit('Comfort note hidden for today', (s) => { S.ensureDay(s, today).comfortHidden = true; });
}
function dismissTip() {
  cardAction();
  commit('Tip hidden', (s) => { s.ui.safariTipDismissed = true; }, { undo: false, quiet: true });
}
function perk(id = 'first') {
  const p = document.querySelector(btnOf(id));
  p.classList.remove('perk'); void p.offsetWidth; p.classList.add('perk');
  if (state.plants[id].place !== 'sill') { const s = $('swing'); s.classList.remove('sway'); void s.offsetWidth; s.classList.add('sway'); }   // the swing rocks a little
}

// ---------- breathing ----------
let breatheTimers = [];
function breathe() {
  openSheet('breathe-sheet');
  const c = $('breathe-circle'), w = $('breathe-word');
  breatheTimers.forEach(clearTimeout);
  breatheTimers = [];
  let t = 0;
  for (let i = 0; i < 4; i++) {
    breatheTimers.push(setTimeout(() => { c.className = 'circle in'; w.textContent = 'Breathe in'; }, t + 50));
    t += 4000;
    breatheTimers.push(setTimeout(() => { c.className = 'circle out'; w.textContent = 'And out, slowly'; }, t));
    t += 6000;
  }
  breatheTimers.push(setTimeout(() => { w.textContent = `Lovely. ${She(familiarId())}'s still right here.`; }, t));
}
function stopBreathe() {
  breatheTimers.forEach(clearTimeout);
  $('breathe-circle').className = 'circle';
  closeSheet('breathe-sheet');
}

// ---------- sheets ----------
let lastFocus = null;
function openSheet(id) {
  lastFocus = document.activeElement;
  $('toast').hidden = true;   // never let a toast cover the sheet's buttons
  $(id).hidden = false;
  $('scene').inert = true;
  const first = $(id).querySelector('button, input, textarea');
  if (first) first.focus({ preventScroll: true });
}
function closeSheet(id) {
  $(id).hidden = true;
  if (![...document.querySelectorAll('.sheet-back')].some((b) => !b.hidden)) $('scene').inert = false;
  if (id === 'settings-sheet') { clearImport(); $('paste-box').value = ''; $('erase-confirm').hidden = true; noRoomOK = null; citySeq++; cityFinding = false; showPlaces([]); }
  if (id === 'settings-sheet' && setupWaits) { setupWaits = false; startSetup(); return; }   // no restore after all: back to the setup
  if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}

// ---------- backup ----------
function markBackup() {
  takeIn();
  state.ui.lastBackup = today;
  persist();
  renderSettings();
}

async function shareText(text, name, isBackup = true) {
  if (typeof text !== 'string' || !text) { toast('There\'s nothing to save there.', false); return false; }
  const file = new File([text], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] });
      if (isBackup) markBackup();
      toast(isBackup ? 'Backup shared. Check it landed where you meant (e.g. Files).' : 'Copy shared. Check it landed in Files.', false, 4000);
      return true;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return false;   // the share sheet was closed
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  if (isBackup) markBackup();
  toast(isBackup ? 'Backup file started. Check it\'s in your Files or Downloads.' : 'Copy started. Check it\'s in your Files or Downloads.', false, 4000);
  return true;
}

function rawSaved() {
  try { return storage.getItem(S.STORAGE_KEY); } catch (e) { return null; }
}
function exportBackup() {
  const had = unsaved.length;
  takeIn();   // another window's latest entries belong in it too
  if (unsaved.length > had) return shareText(unsaved[had], S.backupFileName(), false);   // (a backup because saving failed: that's the copy that counts)
  if (newerData) return shareText(rawSaved(), 'windowsill-saved-data.json', false);   // the untouched original
  return shareText(S.exportText(state), S.backupFileName());
}

async function copyBackup() {
  try {
    takeIn();
    const text = newerData ? rawSaved() : S.exportText(state);
    if (!text) { toast('There\'s nothing to copy there.', false); return; }
    await navigator.clipboard.writeText(text);
    markBackup();
    toast('Backup text copied. Paste it somewhere safe (your clipboard may sync to your other devices).', false, 5000);
  } catch (e) {
    toast('Copy didn\'t work here. Try "Save a backup file".', false);
  }
}

let importSeq = 0;
function clearImport() {
  importSeq++;
  noRoomOK = null;
  pendingImport = null;
  $('import-confirm').hidden = true;
}
const hasRecord = (id) => S.hasPlantRecord(state, id);   // anything entered for this plant on this phone
function previewImport(text, seq) {
  if (seq !== importSeq) return;   // a newer file was chosen meanwhile
  try {
    const parsed = S.parseBackup(text);
    const { state: clean, exportedAt } = parsed;
    // a backup from before the second or third plant: their dates on this phone stay as they are (a restore never blanks them)
    pendingImport = clean;
    pendingBefore = parsed.before;
    const keeps = pendingBefore.filter(hasRecord);
    const sum = S.summarize(clean);
    const when = exportedAt && !Number.isNaN(Date.parse(exportedAt))
      ? new Date(exportedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : 'an unknown date';
    const range = sum.first ? ` (${fmt(sum.first)} to ${fmt(sum.last)})` : '';
    $('import-summary').textContent =
      `Backup from ${when}: ${sum.days} day${sum.days === 1 ? '' : 's'}${range}, ${sum.moods} check-in${sum.moods === 1 ? '' : 's'}, ${sum.cups} cup${sum.cups === 1 ? '' : 's'}, ${sum.drinks} plant drink${sum.drinks === 1 ? '' : 's'}. ${keeps.length ? `It's from before ${andList(keeps.map((id) => plantName(id)))}; what this phone knows about ${keeps.length > 1 ? 'them' : 'that plant'} stays. ` : ''}${parsed.unknown.map((u) => `This Windowsill has no \u201c${u.type}\u201d, so that plant will look like a ${plantKind(clean.plants[u.id].type).label}; its name and dates stay. `).join('')}Replace this phone's data?`;
    $('erase-confirm').hidden = true;
    $('import-confirm').hidden = false;
    $('import-confirm').scrollIntoView({ block: 'nearest' });
  } catch (e) {
    pendingImport = null;
    $('import-confirm').hidden = true;
    toast(e.message || 'That backup couldn\'t be read, so nothing changed.', false);
  }
}

function confirmImport() {
  if (!pendingImport) return;
  if (takeIn()) { toast('Something changed in another window, so nothing was replaced. Choose the backup again.', false, 5000); return; }
  // decided and copied NOW, not at the preview (an Undo may have brought a plant's dates back since)
  const kept = pendingBefore.filter(hasRecord);
  for (const id of kept) pendingImport.plants[id] = JSON.parse(JSON.stringify(state.plants[id]));
  S.settlePlaces(pendingImport, [...PLANTS.filter((id) => !pendingBefore.includes(id)), ...kept]);   // the backup's plants keep their places
  if (!keepSafetyCopy('restore', JSON.stringify(pendingImport))) return;
  const next = pendingImport;
  pendingImport = null;
  $('import-confirm').hidden = true;
  next.ui = { ...state.ui };   // tip + last-backup date belong to this phone, not to the backup
  cozyMoment = null;
  if (commit('Backup restored', () => next, { everything: true }) && setupWaits) { setupWaits = false; setSetupFlag('done'); }   // a restore is a setup too
}

// Safety copies: before Erase or Restore, what's on the phone is kept as its OWN copy (windowsill.safety.<time>).
// Copies are never replaced or removed automatically, whatever happens to the change after; Settings shows the
// newest one, and Delete removes exactly that one (two taps). A phone that's still at its defaults needs no copy.
// With no room for a copy: back up first, or tap again (for this same change) to go ahead.
const SAFETY_PREFIX = S.SAFETY_KEY + '.';
let noRoomOK = null;
function safetyKeys() {
  const keys = [];
  try {
    for (let n = 0; n < storage.length; n++) {
      const key = storage.key(n);
      if (key === S.SAFETY_KEY || (key && key.startsWith(SAFETY_PREFIX))) keys.push(key);
    }
  } catch (e) { /* unreadable: none offered */ }
  // oldest first: copies from an older version (no time in the name) before the timed ones (zero-padded, so
  // they sort as text; a same-millisecond copy gets a '1' added and sorts right after its twin)
  const timed = (k) => /^\d{15}/.test(k.slice(SAFETY_PREFIX.length));
  return keys.filter((k) => !timed(k)).sort().concat(keys.filter(timed).sort());
}
function hasSafety() { return safetyKeys().length > 0; }
function newSafetyKey() {
  let key = SAFETY_PREFIX + String(Date.now()).padStart(15, '0');
  try { while (storage.getItem(key) !== null) key += '1'; } catch (e) { /* tried by the caller */ }
  return key;
}
const coreOf = (s) => canon([s.settings, s.days, s.plants]);
// This exact data is already kept (e.g. a restore is tried again): no second copy. A copy counts only if Restore
// would accept it. It moves to the top of the list, since it's now the one that protects this change.
function reuseSafetyCopy() {
  let mine;
  try { mine = coreOf(S.parseBackup(S.exportText(state)).state); } catch (e) { return false; }
  for (const k of safetyKeys().reverse()) {
    let text = null;
    try { text = storage.getItem(k); if (coreOf(S.parseBackup(text).state) !== mine) continue; } catch (e) { continue; }
    if (/^\d{15}/.test(k.slice(SAFETY_PREFIX.length)) && k === safetyKeys().pop()) return true;   // already on top
    const nk = newSafetyKey();
    const fresh = S.exportText(state);   // the same data (checked just above), dated now
    try {
      storage.setItem(nk, fresh);
      if (storage.getItem(nk) === fresh) { try { storage.removeItem(k); } catch (e) { /* two of it: harmless */ } safetyInfo.delete(k); }
    } catch (e) {
      try { if (storage.getItem(nk) !== null) storage.removeItem(nk); } catch (e2) { /* only ever the key just made */ }
    }
    return true;   // re-made on top, or (no room for that) still kept where it was
  }
  return false;
}
const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map((n) => [n, v[n]])) : v));
const safetyInfo = new Map();   // key -> what the list says about it (a copy never changes once made)
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
function describeSafety(key) {
  if (safetyInfo.has(key)) return safetyInfo.get(key);
  let when = null, summary = 'can\'t be read', ok = false;
  const t = key.slice(SAFETY_PREFIX.length);
  if (/^\d{15}/.test(t)) when = new Date(Number(t.slice(0, 15)));
  try {
    const parsed = S.parseBackup(storage.getItem(key));   // the same checks Restore makes
    if (!when && parsed.exportedAt && !isNaN(Date.parse(parsed.exportedAt))) when = new Date(parsed.exportedAt);
    const s = S.summarize(parsed.state);
    summary = `${plural(s.days, 'day')}, ${plural(s.cups, 'cup')}, ${plural(s.moods, 'check-in')}`;
    ok = true;
  } catch (e) { /* tried again next time */ }
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = /^\d{15}/.test(t)
    ? `${S.dateKey(when)}-${p2(when.getHours())}${p2(when.getMinutes())}${p2(when.getSeconds())}${t.length > 15 ? '-' + t.slice(15).length : ''}`
    : `older${t ? '-' + t.replace(/[^a-z0-9]/gi, '') : ''}`;
  const info = { when, summary, file: `windowsill-safety-copy-${stamp}.json` };
  if (ok) safetyInfo.set(key, info);   // a copy never changes once made; a failed read is tried again
  return info;
}
function safetyLabels(keys) {
  const at = (d, sec) => d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', ...(sec ? { second: '2-digit' } : {}) });
  const infos = keys.map(describeSafety);
  const mins = infos.map((i) => (i.when ? at(i.when, false) : 'Older copy'));
  return infos.map((i, n) => {
    const twin = mins.filter((m) => m === mins[n]).length > 1;
    return `${i.when ? at(i.when, twin) : 'Older copy'} \u00b7 ${i.summary}`;
  });
}
let safetySure = null;   // the ONE copy whose Delete was tapped once
let safetySureTimer = null;
let safetyShown = '';
function renderSafety() {
  const keys = safetyKeys();
  if (safetySure && !keys.includes(safetySure)) safetySure = null;
  $('safety-note').hidden = keys.length === 0;
  const sig = keys.join('|') + '#' + safetySure;
  if (sig === safetyShown) return;
  safetyShown = sig;
  const list = $('safety-list');
  const had = list.contains(document.activeElement) ? document.activeElement : null;
  const refocus = had && { key: had.closest('li') && had.closest('li').dataset.key, act: had.dataset.act };
  list.textContent = '';
  const newest = keys.slice().reverse();   // newest first
  const labels = safetyLabels(newest);
  newest.forEach((key, n) => {
    const info = { label: labels[n] };
    const li = document.createElement('li');
    li.dataset.key = key;
    const when = document.createElement('span');
    when.className = 'safety-when';
    when.textContent = info.label;
    const save = document.createElement('button');
    save.className = 'btn soft small'; save.dataset.act = 'save'; save.textContent = 'Save it';
    save.setAttribute('aria-label', `Save the safety copy from ${info.label}`);
    const del = document.createElement('button');
    del.className = 'btn ghost small'; del.dataset.act = 'del';
    del.textContent = safetySure === key ? 'Tap again to delete' : 'Delete';
    del.setAttribute('aria-label', safetySure === key ? `Tap again to delete the safety copy from ${info.label}` : `Delete the safety copy from ${info.label}`);
    li.append(when, save, del);
    list.append(li);
  });
  if (refocus && refocus.key) {
    const li = [...list.children].find((n) => n.dataset.key === refocus.key);
    const b = li && li.querySelector(`[data-act="${refocus.act}"]`);
    if (b) b.focus({ preventScroll: true });
  }
}
function isDefaultState(s) { return S.isUntouched(s); }
function keepSafetyCopy(kind, target = '') {
  if (refreshing) { toast('Refreshing…', false, 2000); return false; }   // the change would be refused: touch no copy
  if (storageBlocked || newerSaved()) return true;   // (the change is then refused or warned about as usual)
  if (isDefaultState(state)) { noRoomOK = null; return true; }   // nothing here yet that a copy would keep
  if (reuseSafetyCopy()) { noRoomOK = null; renderSettings(); return true; }
  const text = S.exportText(state);
  const key = newSafetyKey();
  try {
    storage.setItem(key, text);
    if (storage.getItem(key) === text) { noRoomOK = null; renderSettings(); return true; }
  } catch (e) { /* no room */ }
  try { if (storage.getItem(key) !== null) storage.removeItem(key); } catch (e) { /* only ever the copy THIS tap tried */ }
  const snap = kind + '|' + JSON.stringify({ ...state, ui: null }) + '|' + target;   // (the export text carries a timestamp)
  if (noRoomOK === snap) { noRoomOK = null; return true; }   // tapped again for this same change: go ahead
  noRoomOK = snap;
  toast(`No room for a safety copy. Save a backup first, or tap ${kind === 'erase' ? 'Erase' : 'Replace'} again to go ahead.`, false, 8000);
  return false;
}

// ---------- window weather settings ----------
let cityFinding = false;   // "Change city" tapped: the search row shows even with a city set
let cityPlaces = [];
let citySeq = 0;
function renderWeatherSettings() {
  const c = state.settings.city;
  $('city-now').hidden = !c;
  $('city-find').hidden = !!c && !cityFinding;
  if (c) {
    $('city-name').textContent = c.name;
    const fresh = weatherCache && Date.now() - weatherCache.at < W.FRESH_MS;
    $('weather-when').textContent = fresh
      ? `· weather from ${new Date(weatherCache.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\u00a0')}`
      : weatherBusy ? '· checking the sky…' : '· painted sky until the weather comes in';
  }
}
function showPlaces(list, msg) {
  cityPlaces = list;
  const box = $('city-results');
  box.textContent = '';
  for (const [i, pl] of list.entries()) {
    const b = document.createElement('button');
    b.className = 'btn soft small place';
    b.dataset.i = String(i);
    b.textContent = pl.label;
    box.append(b);
  }
  $('city-msg').hidden = !msg;
  $('city-msg').textContent = msg || '';
}
// the look-up, for Settings and the setup's last note: the places by that name, or a few kind words
async function lookUp(text) {
  const q = text.trim();
  if (!q) return { list: [], msg: 'Type a city first.' };
  let list = null;
  try { list = await W.searchPlaces(q); } catch (e) { list = null; }
  if (list === null) return { list: [], msg: navigator.onLine === false ? 'No internet just now. Try again later.' : 'Couldn\'t reach the weather service. Try again later.' };
  return { list, msg: list.length ? '' : 'No place by that name. Try another spelling, or add the state: "Springfield, Illinois".' };
}
async function findCity() {
  const seq = ++citySeq;
  showPlaces([], $('city-input').value.trim() ? 'Looking…' : '');
  const { list, msg } = await lookUp($('city-input').value);
  if (seq === citySeq) showPlaces(list, list.length > 1 ? 'Which one?' : msg);   // (or a newer search, or a pick, came after this one)
}
function cityChanged() {   // a fresh look-up for the new place
  weatherFor = '__changed__';
  renderSky();
  maybeFetchWeather(true);
  renderWeatherSettings();
}
// today's sunrise and sunset there, on this phone's clock (no words when they don't line up: a city in another time zone, polar days)
function sunWords(city, now = Date.now()) {
  const sun = W.sunNow(city, cityKey(city) === weatherFor ? weatherCache : null, now);
  if (!sun || sun.polar) return '';
  const noon = new Date((sun.rise + sun.set) / 2).getHours();
  if (noon < 10 || noon > 15) return '';
  const at = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\u00a0');
  return `Sunrise ${at(sun.rise)}, sunset ${at(sun.set)}`;
}
function pickCity(i) {
  const pl = cityPlaces[i];
  if (!pl) return;
  let city;
  try { city = S.cleanCity(pl); } catch (e) { showPlaces([], 'That place looks odd. Try another.'); return; }
  citySeq++;
  if (!commit(`Weather for ${city.name}`, (s) => { s.settings.city = city; })) return;
  cityFinding = false;
  $('city-input').value = '';
  showPlaces([]);
  cityChanged();
}
function weatherOff() {
  citySeq++;
  if (!commit('Window weather off', (s) => { s.settings.city = null; })) return;
  cityFinding = false;
  showPlaces([]);
  renderWeatherSettings();
}

// ---------- trends: a gentle look back; read-only, no scores, no streaks, nothing "missed" ----------
const SLOT_PLURAL = { morning: 'Mornings', midday: 'Middays', evening: 'Evenings' };
// a tiny painted watering can marks each watered day (no water-drop shapes anywhere in the app)
const CAN = '<img class="t-can" src="assets/trend-can.webp" alt="" draggable="false">';
function renderTrends() {
  const t = S.trends(state, today);
  const charm = (v) => `<img class="t-charm" src="assets/charm-${v || 'empty'}.webp" alt="" draggable="false">`;
  const row = ({ typical: v, how, n }, what, unit) => `<li class="t-row">${charm(v)}<span class="t-what">${esc(what)}</span>` +
    `<span class="t-how">${how === 'mix' ? '<b>a mix</b>' : `${how} <b>${MOODS[v].feel}</b>`}</span><span class="t-n">${plural(n, unit)}</span></li>`;
  const few = '<p class="t-few">A few more days and this fills in.</p>';
  let html = '';
  const mine = plantsShown(), drinksOf = (id) => t[{ first: 'water', second: 'water2', third: 'water3' }[id]];
  const news = [keepsMood() && 'check-ins', keepsWater() && 'cups', mine.length > 1 ? 'the plants\u2019 drinks' : mine.length && `${esc(plantName(mine[0]))}'s drinks`].filter(Boolean);
  const enough = (keepsMood() && t.moodDays >= S.TREND_MIN) || (!keepsMood() && keepsWater() && t.usualCups !== null) || mine.some((id) => drinksOf(id).count >= 2);
  if (!enough) {   // too new for patterns: just a kind note, no empty charts
    $('trends-body').innerHTML = `<p class="t-hello">Come back after a few more days.<br>${esc(Who(familiarId()))} is keeping notes \u2661</p>` +
      `<p class="t-few t-center">Your ${andList(news)} will show up here as gentle patterns.</p>`;
    return;
  }
  html += `<p class="t-span">Last ${keepsMood() || keepsWater() ? '30 days' : 'four weeks'}</p>`;
  if (keepsMood()) {
  html += '<section class="t-part"><h3>Mood by time of day</h3>';
  const slots = S.SLOTS.filter((sl) => t.bySlot[sl].typical);
  html += slots.length
    ? `<ul class="t-list">${slots.map((sl) => row(t.bySlot[sl], SLOT_PLURAL[sl], 'check-in')).join('')}</ul>` +
      (slots.length < 3 ? '<p class="t-few">The other times fill in after a few more check-ins.</p>' : '')
    : few;
  html += '</section>';
  }
  if (keepsMood() && keepsWater()) html += '<section class="t-part"><h3>Mood and cups</h3>' + (t.cups
    ? `<ul class="t-list">${row(t.cups.more, `${t.cups.at}+ cups`, 'day')}${row(t.cups.fewer, 'Fewer cups', 'day')}</ul>`
    : few) + '</section>';
  if (!keepsMood() && keepsWater()) html += '<section class="t-part"><h3>Cups</h3>' + (t.usualCups !== null ? `<p class="t-foot">Usually about ${plural(t.usualCups, 'cup')} a day.</p>` : few) + '</section>';
  for (const id of mine) html += drinksPart(esc(plantName(id)), drinksOf(id), esc);
  $('trends-body').innerHTML = html;
}
function drinksPart(pname, w, esc) {
  let html = `<section class="t-part"><h3>${pname}'s drinks</h3>`;
  if (!w.count) return html + `<p class="t-few">Drinks show up here after you tap Watered.</p></section>`;
  // the last four weeks, Sunday to Saturday; a little watering can on each day the plant was watered (nothing marks the other days)
  const start = S.addDays(today, -21 - S.parseKey(today).getDay());
  const seen = w.recent.filter((k) => k >= start);
  const drank = new Set(seen);
  let cal = '<div class="t-cal" role="img" aria-label="' + esc(seen.length
    ? `Watered ${plural(seen.length, 'time')} in the last four weeks` : 'No drinks noted in the last four weeks') + '">';
  cal += ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<span class="t-wd">${d}</span>`).join('');
  for (let i = 0; i < 28; i++) {
    const k = S.addDays(start, i);
    const future = S.daysBetween(today, k) > 0;
    const cls = `t-day${drank.has(k) ? ' drank' : ''}${k === today ? ' today' : ''}${future ? ' later' : ''}`;
    cal += `<span class="${cls}"><span class="t-num">${future ? '' : S.parseKey(k).getDate()}</span>${drank.has(k) ? CAN : ''}</span>`;
  }
  html += cal + '</div>';
  const last = w.last ? `last drink ${fmt(w.last, { month: 'short', day: 'numeric' })}` : '';
  html += w.usual
    ? `<p class="t-foot">About every ${plural(w.usual, 'day')} \u00b7 ${last}</p>`
    : `<p class="t-foot">${last.charAt(0).toUpperCase() + last.slice(1)}. The usual rhythm shows after a few more drinks.</p>`;
  return html + '</section>';
}

// ---------- day rollover (local date; rechecked on resume) ----------
function checkDay() {
  const k = S.dateKey();
  if (k !== today) {
    today = k;
    openCard = null;
    render();
    if (!$('trends-sheet').hidden) renderTrends();   // left open overnight: its calendar moves on too
  } else if (S.slotForTime() !== renderedSlot) {
    render();   // a new time of day: its check-in card can come up
  } else {
    renderSky();
    maybeFetchWeather();
    // the "now" slot highlight can change during the day
    const nowSlot = S.slotForTime();
    document.querySelectorAll('.slot').forEach((b) => b.classList.toggle('now', b.dataset.slot === nowSlot));
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cat.pause(); purr.stop(0.2); sounds.stop(); return; }
  takeIn();
  checkDay();
  cat.resume();
  maybeFetchWeather();
});
window.addEventListener('pageshow', checkDay);
window.addEventListener('online', () => maybeFetchWeather(weatherFailed));
window.addEventListener('focus', checkDay);
setInterval(() => { if (!document.hidden) checkDay(); }, 30000);

// another tab/window changed the data: reload it instead of overwriting it later
window.addEventListener('storage', (e) => {
  if (e.key === S.STORAGE_KEY) takeIn();
  if (e.key === S.SETUP_KEY && e.newValue === 'done') { takeIn(); setUpElsewhere(); }
});

// ---------- events ----------
$('cup-plus').addEventListener('click', addCup);
// one tap on the mug = one cup; its card comes up to show the count (and − to take one back)
// long-press (about half a second) the mug, a pot or the familiar: the choices come up in a card.
// A normal tap does what it always did (a cup / the plant's card / a little reaction).
const LONG_PRESS_MS = 480;
function longPress(id, kind) {
  const el = $(id);
  let press = null;    // {x, y, timer} while a finger (or mouse button) is down
  let fired = false;   // the click that follows a long-press does nothing else
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    fired = false;
    if (press) clearTimeout(press.timer);
    press = { x: e.clientX, y: e.clientY, timer: setTimeout(() => {
      press = null;
      fired = true;
      el.classList.add('lifted'); setTimeout(() => el.classList.remove('lifted'), 380);
      const k = typeof kind === 'function' ? kind() : kind;
      if (!(openCard && openCard.kind === k)) openCardFor({ kind: k }, '#' + id);
    }, LONG_PRESS_MS) };
  });
  const cancel = () => { if (press) { clearTimeout(press.timer); press = null; } };
  el.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancel(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => el.addEventListener(t, cancel));
  el.addEventListener('contextmenu', (e) => e.preventDefault());   // no phone or browser menu on a long-press
  // runs before the element's own tap handler: a long-press's click is swallowed here
  el.addEventListener('click', (e) => { if (fired) { fired = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
longPress('mug-btn', 'mugs');
for (const [place, sel] of Object.entries(PLACE_BTN)) longPress(sel.slice(1), () => POTS[plantAt(place)]);
longPress('cat-btn', 'familiars');
$('mug-btn').addEventListener('click', (e) => {
  checkDay();
  const wasOpen = openCard && openCard.kind === 'cups';
  openCard = { kind: 'cups' };
  userOpened = true;
  if (!wasOpen) openerSel = '#mug-btn';
  addCup();
  userOpened = false;   // (if the cup couldn't be added, no render used it up)
  if (!wasOpen) { const el = $('tea-card'); if (el) el.focus({ preventScroll: true }); }
});
$('cup-minus').addEventListener('click', removeCup);
$('slots').addEventListener('click', (e) => {
  const b = e.target.closest('.slot');
  if (b) openCardFor({ kind: 'mood', slot: b.dataset.slot }, `[data-slot="${b.dataset.slot}"]`);
});
['mood-x', 'plant-x', 'cups-x', 'mug-x', 'pot-x', 'familiar-x'].forEach((id) => $(id).addEventListener('click', () => closeCard()));
const setPotIn = (s, plant, pot) => { if (plant === 'first') s.settings.skin.pot = pot; else s.plants[plant].pot = pot; };   // (the first plant's pot lives in the settings)
// tap a pot: it's under the plant at once (the card stays, to try others)
$('pot-options').addEventListener('click', (e) => {
  const b = e.target.closest('.pot-opt');
  if (!b || !SKINS.pot[b.dataset.pot]) return;
  const id = b.dataset.pot;
  const who2 = cardPlant(shownCard);
  const now = potOf(who2);
  if (id !== now && !commit(SKINS.pot[id].label, (s) => setPotIn(s, who2, id), { undo: false, quiet: true })) return;
  sounds.animal(id);   // the pot's animal says hello once, like the mugs (muted with the sound button)
  perk(who2);
});
// tap a familiar: it's on the sill at once and says hello once (the card stays)
$('familiar-options').addEventListener('click', (e) => {
  const b = e.target.closest('.fam-opt');
  if (!b || !SKINS.character[b.dataset.familiar]) return;
  const id = b.dataset.familiar;
  if (id !== familiarId() && !commit(`${Who(id)} is here`, (s) => { s.settings.skin.character = id; }, { undo: false, quiet: true })) return;
  const w = familiarWords(id);
  if (w.sound === 'purr') sounds.animal('cat'); else sounds.familiar(w.sound);   // hello, once (muted with the sound button)
  if (cat.mode === 'cozy') { hearts(2); say(w.cozy); } else { catReact('waving'); say(w.taps[0]); }
});
// tap a mug in the card: it's on the sill at once (the card stays, to try others)
$('mug-options').addEventListener('click', (e) => {
  const b = e.target.closest('.mug-opt');
  if (!b || !SKINS.mug[b.dataset.mug]) return;
  const id = b.dataset.mug;
  if (id === state.settings.skin.mug) { sounds.animal(id); return; }   // the mug in use: it just says hello again
  if (!commit(SKINS.mug[id].label, (s) => { s.settings.skin.mug = id; }, { undo: false, quiet: true })) return;
  sounds.animal(id);   // each mug's animal says hello once (cow moo, frog ribbit...)
  const m = $('mug-btn');
  m.classList.remove('clink'); void m.offsetWidth; m.classList.add('clink');
});
$('mood-skip').addEventListener('click', skipCheckIn);
// tap the window glass: this time's check-in (a charm opens its own time's)
// (a tap re-draws the charms, so ask where the tap WAS, not where its target is now)
const tappedOn = (e, sel) => e.composedPath().some((n) => n instanceof Element && n.matches(sel));
$('window').addEventListener('click', (e) => {
  if (tappedOn(e, '.slot, #plant2-btn, #plant3-btn')) return;
  if (!keepsMood()) { closeCard(); return; }   // nothing to open there: like a tap anywhere else in the room
  openCardFor({ kind: 'mood', slot: S.slotForTime() });
});
// tap anywhere else in the room to put a card you opened away
$('scene').addEventListener('click', (e) => {
  if (!openCard || Date.now() - cardArrivedAt < 700) return;   // a quick second tap meant for the card, not the room
  if (tappedOn(e, '#notes > .paper, #window, #plant-btn, #mug-btn, #cups, #cat-btn, .wall-icons')) return;
  closeCard();
});
// while a card is still sliding in, taps on it are held back (they were meant for the card that just left)
$('notes').addEventListener('click', (e) => {
  if (tappedOn(e, '#notes > .paper.guard')) { e.stopPropagation(); e.preventDefault(); }
}, true);
// swipe a card down to put it away
let swipe = null;
$('notes').addEventListener('touchstart', (e) => {
  const ok = e.touches.length === 1 && e.target.closest('#notes > .paper') && !e.target.closest('.tips, input, .moods');
  swipe = ok ? { x: e.touches[0].clientX, y: e.touches[0].clientY, scroll: window.scrollY, seen: { key: shownCard, day: renderedDay } } : null;
}, { passive: true });
$('notes').addEventListener('touchcancel', () => { swipe = null; }, { passive: true });
$('notes').addEventListener('touchend', (e) => {
  if (!swipe) return;
  const t = e.changedTouches[0];
  const dy = t.clientY - swipe.y, dx = Math.abs(t.clientX - swipe.x);
  const scrolled = Math.abs(window.scrollY - swipe.scroll) > 2;
  const seen = swipe.seen;
  swipe = null;
  if (!scrolled && dy > 50 && dy > dx * 1.5) closeCard(seen);
}, { passive: true });
$('mood-options').addEventListener('click', (e) => {
  const b = e.target.closest('.mood-opt');
  if (b) setMood(Number(b.dataset.v));
});
$('mood-clear').addEventListener('click', () => setMood(null));
$('water-btn').addEventListener('click', water);
$('snooze-btn').addEventListener('click', snooze);
for (const [place, sel] of Object.entries(PLACE_BTN)) $(sel.slice(1)).addEventListener('click', () => openCardFor({ kind: CARD[plantAt(place)] }, sel));
$('tips-btn').addEventListener('click', () => {
  const t = $('plant-tips');
  t.hidden = !t.hidden;
  $('tips-btn').setAttribute('aria-expanded', String(!t.hidden));
  placePeek();
});
$('cups').addEventListener('click', () => openCardFor({ kind: 'cups' }, '#cups'));
let dateFor = null;
// set when the picker opens, used once by the change that follows (a blur in between, when the card changes, doesn't clear it)
for (const [el, ev] of [['soil-date', 'focus'], ['next-check', 'pointerdown']]) $(el).addEventListener(ev, () => { dateFor = cardPlant(shownCard); });
$('soil-date').addEventListener('change', (e) => {
  const v = e.target.value;
  const bad = (v && !S.isDateKey(v)) || (!v && e.target.validity && e.target.validity.badInput);
  if (bad) { render(); toast('That date didn\'t look right, so nothing changed.', false); return; }
  const id = dateFor || cardPlant(shownCard);   // the plant whose date was opened, even if the card changed meanwhile
  dateFor = null;
  if (v === (state.plants[id].soilCheck || '')) return;
  commit(v ? `Soil check set for ${fmt(v)}` : 'Soil-check date cleared', (s) => { s.plants[id].soilCheck = v || null; });
});
$('cat-btn').addEventListener('click', () => {
  hearts(3);
  if (cat.mode === 'cozy') comfortSound();
  const taps = familiarWords(familiarId()).taps;
  say(taps[Math.floor(Math.random() * taps.length)]);
  if (cat.mode !== 'cozy') {
    const picks = ['waving', 'jumping', 'stretch', 'look'];
    catReact(picks[Math.floor(Math.random() * picks.length)]);
  }
});
$('breathe-btn').addEventListener('click', breathe);
$('breathe-done').addEventListener('click', stopBreathe);
$('hide-comfort-btn').addEventListener('click', hideComfort);
$('dismiss-tip').addEventListener('click', dismissTip);

$('open-settings').addEventListener('click', () => { safetyShown = ''; renderSettings(); renderStorageNote(); openSheet('settings-sheet'); });   // (re-reads the copies)
$('settings-close').addEventListener('click', () => closeSheet('settings-sheet'));
$('open-trends').addEventListener('click', () => { checkDay(); renderTrends(); openSheet('trends-sheet'); });
$('trends-close').addEventListener('click', () => closeSheet('trends-sheet'));
$('opt-labels').addEventListener('change', (e) => {
  const on = e.target.checked;   // (read first: a change from another window can redraw the switches)
  commit(on ? 'Labels on' : 'Labels off', (s) => { s.settings.showLabels = on; });
});
$('tape-picks').innerHTML = Object.entries(TAPES).map(([id, name]) => `<button class="tape-opt" data-tape="${id}" role="radio" aria-checked="false" aria-label="${name} tape"></button>`).join('');
$('tape-picks').addEventListener('click', (e) => {
  const b = e.target.closest('.tape-opt'); if (!b || b.dataset.tape === state.settings.tape) return;
  commit(`${TAPES[b.dataset.tape]} tape`, (s) => { s.settings.tape = b.dataset.tape; }, { undo: false, quiet: true });   // (this very page has a strip of it: no message needed)
});
$('city-search').addEventListener('click', findCity);
$('city-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); findCity(); } });
$('city-input').addEventListener('input', () => { citySeq++; if (!$('city-msg').hidden || cityPlaces.length) showPlaces([]); });   // typing on: a search still under way no longer counts
$('city-results').addEventListener('click', (e) => { const b = e.target.closest('button.place'); if (b) pickCity(Number(b.dataset.i)); });
$('city-change').addEventListener('click', () => { cityFinding = !cityFinding; showPlaces([]); renderWeatherSettings(); if (cityFinding) $('city-input').focus(); });
$('city-off').addEventListener('click', weatherOff);
document.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
  takeIn();   // (another window may have changed this number)
  const key = b.dataset.step, d = Number(b.dataset.d);
  const next = Math.min(30, Math.max(1, state.settings[key] + d));
  if (next === state.settings[key]) return;
  const label = key === 'cupGoal' ? `Goal: ${next} cups`
    : `Soil checks every ${next} day${next === 1 ? '' : 's'} in ${monthsOf(key)}`;
  commit(label, (s) => { s.settings[key] = next; });
}));
$('opt-comfort').addEventListener('change', (e) => {
  const on = e.target.checked;
  commit(on ? 'Comfort notes on' : 'Comfort notes off', (s) => { s.settings.showComfort = on; });
});
function setPurr(on) {
  commit(on ? 'Sounds on' : 'Sounds muted', (s) => { s.settings.purrMuted = !on; });
  if (on && cat.mode === 'cozy') comfortSound();   // a little sample, started by this tap
}
$('sound-btn').addEventListener('click', () => setPurr(state.settings.purrMuted));
$('opt-purr').addEventListener('change', (e) => setPurr(e.target.checked));
$('opt-motion').addEventListener('change', (e) => {
  const on = e.target.checked;
  commit(on ? 'Calm motion on' : 'Calm motion off', (s) => { s.settings.reduceMotion = on; });
  cat.setReduced(reduced());
});
$('export-btn').addEventListener('click', exportBackup);
$('copy-btn').addEventListener('click', copyBackup);
$('import-btn').addEventListener('click', () => { clearImport(); $('import-file').click(); });
$('import-file').addEventListener('change', async (e) => {
  clearImport();                       // a new choice always cancels the previous preview
  const seq = importSeq;
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > S.MAX_BACKUP_BYTES) { toast('That file is too large to be a Windowsill backup.', false); return; }
  let text;
  try { text = await f.text(); } catch (err) { if (seq === importSeq) toast('That file couldn\'t be opened, so nothing changed.', false); return; }
  if ($('settings-sheet').hidden) return;   // Settings was closed while the file was loading
  previewImport(text, seq);
});
$('paste-btn').addEventListener('click', () => { clearImport(); previewImport($('paste-box').value, importSeq); });
$('import-ok').addEventListener('click', () => { confirmImport(); $('paste-box').value = ''; });
$('paste-box').addEventListener('input', clearImport);   // edited after "Check": the old preview no longer applies
$('import-cancel').addEventListener('click', () => { clearImport(); $('paste-box').value = ''; });
$('erase-btn').addEventListener('click', () => { clearImport(); $('paste-box').value = ''; $('erase-confirm').hidden = false; });
$('undo-last-btn').addEventListener('click', () => undo());
$('erase-cancel').addEventListener('click', () => { $('erase-confirm').hidden = true; noRoomOK = null; });
$('erase-ok').addEventListener('click', () => {
  takeIn();   // (the safety copy then holds the newest entries)
  if (!keepSafetyCopy('erase')) return;
  $('erase-confirm').hidden = true;
  cozyMoment = null;
  commit('Erased', (s) => {
    const fresh = S.defaultState();
    fresh.ui = { ...s.ui };   // this phone's tip + last-backup date stay
    return fresh;
  }, { everything: true });
});
// each copy in the list has its own Save and Delete; Delete takes two taps on that same copy
$('safety-list').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  const li = b && b.closest('li');
  if (!li) return;
  const key = li.dataset.key;
  if (b.dataset.act === 'save') {
    let text = null;
    try { text = storage.getItem(key); } catch (err) { /* nothing to save */ }
    shareText(text, describeSafety(key).file, false);
    return;
  }
  clearTimeout(safetySureTimer);
  if (safetySure !== key) {   // first tap: only this copy is asked about
    safetySure = key;
    safetySureTimer = setTimeout(() => { safetySure = null; renderSafety(); }, 4000);
    renderSafety();
    return;
  }
  safetySure = null;
  let still = null;   // true: still there, false: gone, null: couldn't check
  try { storage.removeItem(key); } catch (err) { /* checked below */ }
  try { still = storage.getItem(key) !== null; } catch (err) { still = null; }
  if (still === false) safetyInfo.delete(key);
  renderSettings();
  toast(still === false ? 'Safety copy deleted.'
    : still ? 'Couldn\'t delete that safety copy. It\'s still in Settings.'
      : 'Couldn\'t check whether that copy was deleted. Look at the list in Settings before deleting again.', false, 6000);
});
$('toast-undo').addEventListener('click', () => { $('toast').hidden = true; undo(); });

// ---------- plant settings ----------
$('opt-noplant').addEventListener('change', (e) => {
  const hide = e.target.checked;
  commit(hide ? `${plantName()} hidden (history kept)` : `${plantName()} is back`, (s) => { S.setKeeps(s, 'plants', !hide, today); if (!hide) for (const id of PLANTS) if (S.plantShown(s, id)) S.firstCheck(s, id, today); });
});
function renamePlant(raw) {
  const name = S.cleanPlantName(raw);
  if (!name || name === plantName()) { $('plant-name').value = plantName(); return; }   // empty: keeps the old name
  commit(`Renamed to ${name}`, (s) => { s.plants.first.name = name; });
}
$('plant-name').addEventListener('change', (e) => renamePlant(e.target.value));
$('plant-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });

// (v1.9, v1.10) the second and third plants: shown or not, the name, their own soil-check days
for (const id of EXTRA_KEYS) {
  const n = EXTRAS[id].n;
  $(`opt-plant${n}`).addEventListener('change', (e) => {
    const show = e.target.checked;
    commit(show ? `${plantName(id)} is here` : `${plantName(id)} hidden (history kept)`, (s) => { s.plants[id].shown = show; if (show) S.firstCheck(s, id, today); });
  });
  const field = $(`plant${n}-name`);
  field.addEventListener('change', (e) => {
    const name = S.cleanPlantName(e.target.value);
    if (!name || name === plantName(id)) { field.value = plantName(id); return; }
    commit(`Renamed to ${name}`, (s) => { s.plants[id].name = name; });
  });
  field.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  document.querySelectorAll(`[data-step${n}]`).forEach((b) => b.addEventListener('click', () => {
    takeIn();
    const key = b.dataset['step' + n], was = state.plants[id][key];
    const next = Math.min(30, Math.max(1, was + Number(b.dataset.d)));
    if (next === was) return;
    commit(`${plantName(id)}: soil checks every ${plural(next, 'day')} in ${monthsOf(key)}`, (s) => { s.plants[id][key] = next; });
  }));
}

// ---------- the quick tour ----------
// A new install gets the walkthrough (with the plant question first); a phone that already has entries gets one
// small note instead; Settings > Take the tour replays it any time. This phone's answer: S.TOUR_KEY (never in backups).
let tourFlag = null;
try { tourFlag = storage.getItem(S.TOUR_KEY); } catch (e) { tourFlag = null; }
function setTourFlag(v) {
  tourFlag = v;
  try { storage.setItem(S.TOUR_KEY, v); } catch (e) { /* this visit only: it may ask again next time */ }
}
let tourFrom = null;
const tour = new Tour({
  info: () => ({ mood: keepsMood(), water: keepsWater(), familiar: who(familiarId()),
    plants: plantsShown().map((id) => ({ btn: btnOf(id), called: state.plants[id].name || `the ${S.plantLabel(state.plants[id])}` })) }),
  reduced,
  // the example note for "When something's due, a note pops up": a check-in note, or a plant's where no mood is kept. Just for
  // show (titled "Example", and the tour's own button says "Skip tour", so its Skip isn't mistaken for the tour's)
  sample: () => (keepsMood() ? `<h2 class="note-title">Example check-in</h2><div class="moods">` +
    [1, 2, 3, 4, 5].map((n) => `<span class="mood-opt">${charmArt(n)}<span class="w">${MOODS[n].feel}</span></span>`).join('') +
    '</div><span class="chip ghost clear">Skip</span>'
    : `<h2 class="note-title">Example soil check</h2><p class="steps">${esc(plantKind(state.plants[plantsShown()[0] || 'first'].type).step)}</p>` +
      '<div class="row"><span class="chip">Still damp</span><span class="chip">Watered</span></div>'),
  onStart: () => {
    openCard = null;
    $('toast').hidden = true;
    clearTimeout(stretchTimer);
    window.scrollTo(0, 0);
    document.body.classList.add('touring');   // the real notes wait under the tour
    $('scene').inert = true;
    $('banners').inert = true;
    render();
  },
  onEnd: (how) => {
    document.body.classList.remove('touring');
    $('scene').inert = false;
    $('banners').inert = false;
    if (tourFlag !== 'done') setTourFlag('done');
    render();
    const el = cardEl(shownCard);   // a note that waited under the tour comes up now
    if (el && !reduced()) { el.classList.remove('arrive'); void el.offsetWidth; el.classList.add('arrive'); }
    if (how === 'done') { if (cat.mode === 'cozy') hearts(2); else { catReact('waving'); hearts(3); } }
    const back = tourFrom === 'settings' ? $('open-settings') : null;
    tourFrom = null;
    if (back) back.focus({ preventScroll: true });
  },
});
function startTour() {
  if (tour.open || setup.open || refreshing) return;
  newsDue = false;
  tour.start();
}
$('tour-btn').addEventListener('click', () => {
  closeSheet('settings-sheet');
  tourFrom = 'settings';
  startTour();
});
$('news-tour').addEventListener('click', () => {
  setTourFlag('done');
  startTour();
});
$('news-later').addEventListener('click', () => {
  newsDue = false;
  setTourFlag('done');
  cardAction();   // the next note (if any) comes up under the same finger: a quick second tap is held back
  render();
  toast('The tour is in Settings any time.', false, 3500);
});

function tourLine(text) { $('news-card').querySelector('.news-line').textContent = text; $('news-card').setAttribute('aria-label', 'Quick tour'); }

// ---------- (v1.11) the first-run setup, and Settings > My windowsill ----------
// Every tap is saved at once, so closing the app half-way loses nothing. From Settings, one Undo takes back the whole visit.
let setupFlag = null;
try { setupFlag = storage.getItem(S.SETUP_KEY); } catch (e) { setupFlag = null; }
function setSetupFlag(v) {
  setupFlag = v;
  try { storage.setItem(S.SETUP_KEY, v); } catch (e) { /* this visit only */ }
}
let setupVisit = null;     // from Settings: { from: everything before the visit, undo: the Undo list back then }
let setupWaits = false;    // "Used Windowsill before?": Settings is open; closing it without a restore comes back to the setup
function needsInstall() { return !isStandalone() && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)); }
// Set up (or restored) in another window while a first setup was still open, or waiting for a backup, here: it's over here too.
function setUpElsewhere() {
  if (setupWaits) { setupWaits = false; setSetupFlag('done'); }
  if (setup.open && !setupVisit) setup.end('elsewhere');
}
function quietly(change) {   // one choice in the setup: saved now, no message in the room (the note itself says when saving failed)
  if (takeIn()) return false;   // this tap was about what the note showed before another window's change
  const ok = commit('Changed', change, { undo: false, quiet: true });
  if (setup.open) { $('toast').hidden = true; setup.saved(ok); }
  return ok;
}
const setup = new Setup({
  reduced,
  now: () => ({
    mood: keepsMood(), water: keepsWater(), plants: plantShown(), mug: SKINS.mug[state.settings.skin.mug] ? state.settings.skin.mug : 'cow',
    familiar: familiarId(), familiarName: givenName(familiarId()), install: needsInstall(),
    list: plantsShown().map((id) => ({ id, kind: state.plants[id].type, name: state.plants[id].name, called: plantName(id), pot: potOf(id), place: state.plants[id].place, btn: btnOf(id),
      check: S.soilRhythm(state, id, today) })),
    city: state.settings.city && { name: state.settings.city.name, sun: sunWords(state.settings.city) },
  }),
  keep: (what, on) => quietly((s) => S.setKeeps(s, what, on, today)),
  familiar: (id, typed = '') => {
    const was = familiarId(), n = S.cleanPlantName(typed);
    quietly((s) => {
      s.settings.skin.character = id;
      const names = { ...s.settings.names };
      if (!n || id === was || names[id] || names[was] !== n) return;   // (only the name just typed moves, and never over another one)
      delete names[was]; names[id] = n; s.settings.names = names;
    }); const w = familiarWords(id); if (w.sound === 'purr') sounds.animal('cat'); else sounds.familiar(w.sound); catReact('waving'); },
  nameFamiliar: (raw) => { const n = S.cleanPlantName(raw), id = familiarId(); if (n !== givenName(id)) quietly((s) => { s.settings.names = { ...s.settings.names }; if (n) s.settings.names[id] = n; else delete s.settings.names[id]; }); },
  mug: (id) => { quietly((s) => { s.settings.skin.mug = id; }); sounds.animal(id); },
  kind: (id, kind) => { quietly((s) => S.changeKind(s, id, kind)); perk(id); },
  namePlant: (id, raw) => { const n = S.cleanPlantName(raw); if (n !== state.plants[id].name) quietly((s) => { s.plants[id].name = n; }); },
  days: (id, n, now) => quietly((s) => S.setSoilRhythm(s, id, n, today, now)),
  pot: (id, pot) => { quietly((s) => setPotIn(s, id, pot)); sounds.animal(pot); perk(id); },
  place: (id, place) => { quietly((s) => S.movePlant(s, id, place)); perk(id); },
  add: () => { takeIn(); const id = setup.open && EXTRA_KEYS.find((k) => !plantShown(k)); if (id) quietly((s) => { s.plants[id].shown = true; }); return id; },
  remove: (id) => quietly((s) => { s.plants[id].shown = false; }),
  places: lookUp,
  city: (pl) => {
    let city = null;
    try { city = pl && S.cleanCity(pl); } catch (e) { return false; }
    quietly((s) => { s.settings.city = city; });
    cityChanged();
    return true;
  },
  example: (on) => { if (example === on) return; example = on; render(); if (on && !reduced()) setTimeout(() => { if (example) catReact('waving'); }, 700); },
  backup: () => { setupWaits = true; openSheet('settings-sheet'); $('import-btn').scrollIntoView({ block: 'center' }); $('import-btn').focus({ preventScroll: true }); },
  onStart: () => { openCard = null; $('toast').hidden = true; clearTimeout(stretchTimer); window.scrollTo(0, 0); document.body.classList.add('touring'); $('scene').inert = true; $('banners').inert = true; render(); },
  onEnd: (how) => {
    document.body.classList.remove('touring');
    $('scene').inert = false;
    $('banners').inert = false;
    if (how === 'elsewhere') setSetupFlag('done');
    if (how === 'backup' || how === 'elsewhere') { render(); return; }
    const visit = setupVisit;
    setupVisit = null;
    if (!visit) {   // a first setup: a first soil check tomorrow for plants without dates, then one small note
      takeIn();
      // (not saved? then it isn't finished either: it comes back next time)
      if (quietly((s) => { for (const id of plantsShown()) S.firstCheck(s, id, today); })) setSetupFlag('done');
      newsDue = true;
      tourLine('All set. Take a quick tour?');
    } else if (visit.from !== JSON.stringify(state)) {   // one Undo takes back the whole visit; older ones stay as they were before it
      undoStack.splice(0, undoStack.length, ...visit.undo, { label: 'Your changes', snap: visit.from });
      if (undoStack.length > UNDO_MAX) undoStack.shift();
      toast('Changed', true);
    }
    render();
    if (cat.mode === 'cozy') hearts(2); else { catReact('waving'); hearts(3); }
    if (visit) $('open-settings').focus({ preventScroll: true });
  },
});
function startSetup(only = null) {   // only: from Settings, just the familiar, the mug or one plant
  if (setup.open || tour.open || refreshing || newerSaved()) return;
  if (only) takeIn();
  setupVisit = only ? { from: JSON.stringify(state), undo: undoStack.map((u) => ({ ...u })) } : null;
  setup.start(only);
}
document.querySelectorAll('[data-change]').forEach((b) => b.addEventListener('click', () => {
  closeSheet('settings-sheet');   // (a first setup that was waiting for a backup comes back by itself)
  startSetup(b.dataset.change);
}));
for (const [id, what, word] of [['opt-mood', 'mood', 'Mood check-ins'], ['opt-water', 'water', 'Cups']]) $(id).addEventListener('change', (e) => {
  const on = e.target.checked;
  commit(`${word} ${on ? 'on' : 'off (your entries are kept)'}`, (s) => S.setKeeps(s, what, on, today));
});

// close sheets by tapping the dim background or pressing Escape
document.querySelectorAll('.sheet-back').forEach((back) => back.addEventListener('click', (e) => {
  if (e.target !== back) return;
  if (back.id === 'breathe-sheet') stopBreathe(); else closeSheet(back.id);
}));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const open = [...document.querySelectorAll('.sheet-back')].find((b) => !b.hidden);
  if (!open) { closeCard(); return; }
  if (open.id === 'breathe-sheet') stopBreathe(); else closeSheet(open.id);
});
window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => cat.setReduced(reduced()));

// ---------- service worker (offline) ----------
let updateReady = null;
let refreshAsked = false;
let swFailed = false;
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Reload ONLY when "Refresh" was tapped for an update (not on the very first install, not for another window).
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    renderStorageNote();
    if (!refreshAsked) return;
    refreshAsked = false;
    clearTimeout(refreshTimer);
    takeIn();
    if (unsaved.length) { refreshing = false; renderBanners(); return; }
    if (!refreshAnyway && !persist()) { refreshBlocked = true; refreshing = false; renderBanners(); return; }   // recheck right before reloading
    reloadNow();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = () => { if (reg.waiting && navigator.serviceWorker.controller) { updateReady = reg; renderBanners(); } };
    offer();
    const watch = (nw) => {
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed') offer();
        if (nw.state === 'activated') renderStorageNote();
        if (nw.state === 'redundant' && !navigator.serviceWorker.controller) { swFailed = true; renderStorageNote(); }
      });
    };
    watch(reg.installing);   // one may already be installing when register() resolves
    reg.addEventListener('updatefound', () => watch(reg.installing));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => { swFailed = true; renderStorageNote(); });   // the app still works, just not offline
}

// ---------- start ----------
cat.reduced = reduced();
startClouds(document.querySelectorAll('.clouds, .grey-clouds'), chance(Math.floor(Date.now() / 60000)));   // another sky each time
render();
cat.rest();
renderBanners();
renderStorageNote();
// a first save makes sure storage works (and shows the warning early if it doesn't)
if (loaded.fresh || loaded.problem === 'unreadable-rescued') persist();
// a new install -> the setup, then one small "take a quick tour?" note; a phone with entries -> today's one-time note; done -> nothing
const problem = storageBlocked ? 'blocked' : loaded.problem || (newerData ? 'newer' : null);
const firstRun = S.setupStart({ flag: setupFlag, fresh: !!loaded.fresh, problem });
const welcome = firstRun ? 'setup' : S.tourStart({ flag: tourFlag, fresh: false, untouched: S.isUntouched(state), problem });
if (firstRun) {
  if (setupFlag !== 'started') setSetupFlag('started');   // closed half-way: it comes back next time, with the choices kept
  startSetup();
} else if (welcome === 'news') {
  if (setupFlag === 'done') tourLine('Take a quick tour?');   // set up here before: nothing is "new", the tour is just waiting
  newsDue = true;
  render();
}
else if (welcome === 'walkthrough') {
  if (tourFlag !== 'started') setTourFlag('started');
  startTour();
}

// test hook (harmless in production: read-only view of state for automated checks)
window.__windowsill = { get state() { return JSON.parse(JSON.stringify(state)); }, get today() { return today; },
  get tour() { return { open: tour.open, flag: tourFlag, step: tour.open ? tour.i : null, welcome: welcome }; },
  get setup() { return { open: setup.open, page: setup.open ? setup.page : null, flag: setupFlag }; } };
