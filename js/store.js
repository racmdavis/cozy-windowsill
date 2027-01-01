// Windowsill data layer: local dates, defaults, validation, save/load, backup.
// Everything stays on this device (localStorage). No network, no analytics.
import { SKINS, DEFAULT_SKIN, TAPES } from './skins.js';
import { PLANT_KINDS, DEFAULT_KIND, plantKind } from './plants.js';

export const APP_ID = 'windowsill';
// 2 (v1.11): names for familiars, what to track, plant kinds and places. An older copy of the app sees "newer" and only reads, so it can
// never save these choices away. Schema 1 data and backups load as before.
export const SCHEMA = 2;
export const STORAGE_KEY = 'windowsill.v1';
export const RESCUE_PREFIX = 'windowsill.rescue.';
export const SAFETY_KEY = 'windowsill.safety';   // the data just before the last Erase or Restore
export const SLOTS = ['morning', 'midday', 'evening'];
export const MAX_BACKUP_BYTES = 10_000_000;   // decades of entries fit easily

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

// ---------- local-date helpers (the phone's own calendar day) ----------
export function dateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isDateKey(s) {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (y < 2000 || y > 2200 || mo < 1 || mo > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));   // pure calendar check: no time zone can skip a valid date
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function parseKey(s) {
  const m = DATE_RE.exec(s);
  return new Date(+m[1], +m[2] - 1, +m[3]);
}

// Calendar arithmetic in local time (safe across daylight-saving changes).
export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function daysBetween(a, b) {
  const da = parseKey(a), db = parseKey(b);
  return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) -
    Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / 86400000);
}

export function slotForTime(d = new Date()) {
  const h = d.getHours();
  if (h < 11) return 'morning';
  if (h < 17) return 'midday';
  return 'evening';
}

// ---------- defaults ----------
const usualDays = (type) => ({ soilDaysWinter: PLANT_KINDS[type].days.winter, soilDaysSummer: PLANT_KINDS[type].days.summer });
export function defaultSettings() {
  return {
    cupGoal: 8,
    showComfort: true,
    ...usualDays(DEFAULT_KIND),   // the first plant's soil checks: soilDaysWinter (Nov-Mar) and soilDaysSummer (Apr-Oct)
    reduceMotion: false,
    purrMuted: false,   // (kept name) mutes every app sound: purr, cup tink, mug animal sounds
    skin: { ...DEFAULT_SKIN },
    // v1.5: new settings; each has a safe default, so old data and old backups load unchanged
    showLabels: false,   // small parchment labels on the charms (morning / midday / evening); the window stays word-free by default
    city: null,          // {name, lat, lon}: real weather in the window; null = today's painted sky (nothing is fetched)
    // v1.11 (setup): what this windowsill keeps. Off = gone from the scene and the notes; entries made before are kept.
    trackMood: true,
    trackWater: true,
    waterSince: null,    // the day cups were switched back on: days before it without cups weren't "zero cups", just not kept
    tape: 'lavender',    // the color of the tape on the notes (TAPES in skins.js)
    names: {},           // {familiar id: the name it was given}; none = "Grimalkin" for the cat, "the owl"... for the others
  };
}

// ---------- plants ----------
// Up to three plants. Each record keeps its KIND (`type`: pictures, tips and care rhythm, see plants.js), the NAME it was
// given ('' = shown by its kind, "Spider plant"), its pot, its PLACE and its own dates.
// The records' keys (PLANT_KEYS) are only keys, whatever lives there; they stay so old data and backups load.
// `shown: false` on the first record = no plants at all; on the others, just that one. A hidden plant's record is kept exactly.
export const PLANT_KEYS = ['first', 'second', 'third'];
export const PLACES = ['sill', 'right', 'left'];   // the windowsill; the right and the left side of the swing in the window
export const PLANT_NAME_MAX = 24;   // UTF-16 units (older data may hold up to 40, which is kept)

export function defaultPlant() {
  return { name: '', type: DEFAULT_KIND, shown: true, place: 'sill', lastWatered: null, soilCheck: null, waterLog: [] };   // waterLog: every 'Watered' day
}
// The second and third plants start hidden, each with its own pot and soil-check days (the first one's are in the settings).
export function defaultPlant2() {
  return { name: '', type: 'spider-plant', shown: false, place: 'right', lastWatered: null, soilCheck: null, waterLog: [],
    pot: 'cat', ...usualDays('spider-plant') };
}
export function defaultPlant3() {
  return { name: '', type: 'pothos', shown: false, place: 'left', lastWatered: null, soilCheck: null, waterLog: [],
    pot: 'axolotl', ...usualDays('pothos') };
}
const BLANKS = { first: defaultPlant, second: defaultPlant2, third: defaultPlant3 };
// Data from before v1.11 (schema 1): the names and kinds those versions used for a plant without its own. A phone that already
// had entries got the second plant in v1.9 and the third in v1.10; that still happens when such data or backups load.
const EARLIER = {
  first: { },
  second: { type: 'spider-plant', soilDaysWinter: 7, soilDaysSummer: 4 },
  third: { type: 'baby-spider-plant', soilDaysWinter: 5, soilDaysSummer: 3 },
};
const earlierPlant = (key) => ({ ...BLANKS[key](), ...EARLIER[key] });

// A typed name: no control characters, single spaces, at most PLANT_NAME_MAX units without cutting an emoji in
// half. '' when nothing is left (the caller keeps the old name).
export function cleanPlantName(raw) {
  const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  let out = '';
  for (const ch of s) { if (out.length + ch.length > PLANT_NAME_MAX) break; out += ch; }
  return out.trim();
}
export function plantShown(state, id = 'first') { return state.plants[id].shown !== false; }
export function plantLabel(plant) { return plantKind(plant.type).label; }
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// What the app calls a plant: its own name, else its kind ("Pothos"; a second unnamed one is "Pothos 2").
export function plantName(state, id = 'first') {
  const p = state.plants[id];
  if (p.name) return p.name;
  const twins = PLANT_KEYS.filter((k) => !state.plants[k].name && state.plants[k].type === p.type && (k === id || plantShown(state, k)));
  const n = twins.indexOf(id);
  return capital(plantLabel(p)) + (n > 0 ? ` ${n + 1}` : '');
}
// Anything entered for this plant on this phone (dates, a name, another kind, pot or rhythm); showing or hiding it doesn't count.
export function hasPlantRecord(state, id) {
  const bare = (p) => { const { shown, place, ...rest } = p; return JSON.stringify(Object.keys(rest).sort().map((k) => [k, rest[k]])); };
  const mine = bare(state.plants[id]);
  return mine !== bare(BLANKS[id]()) && mine !== bare(earlierPlant(id));
}
// Move a plant: whoever lives at that place takes the one it leaves.
export function movePlant(state, id, place) {
  if (!PLACES.includes(place) || state.plants[id].place === place) return;
  const other = PLANT_KEYS.find((k) => state.plants[k].place === place);
  if (other) state.plants[other].place = state.plants[id].place;
  state.plants[id].place = place;
}
// One plant per place: in this order each keeps its own place, and one whose place is taken gets a free one.
export function settlePlaces(state, order = PLANT_KEYS) {
  const all = [...order, ...PLANT_KEYS.filter((k) => !order.includes(k))], taken = new Set(), moving = [];
  for (const k of all) { const at = state.plants[k].place; if (taken.has(at)) moving.push(k); else taken.add(at); }
  for (const k of moving) { state.plants[k].place = PLACES.find((x) => !taken.has(x)); taken.add(state.plants[k].place); }
}
// A plant without any date yet: its first soil check is tomorrow (its card then shows the date, to change it).
export function firstCheck(state, id, today) {
  const p = state.plants[id];
  if (!p.soilCheck && !p.lastWatered) p.soilCheck = addDays(today, 1);
}
// Mood, cups or plants: kept in this windowsill, or not. What was entered before always stays.
export function setKeeps(state, what, on, today) {
  if (what === 'plants') { state.plants.first.shown = on; return; }
  if (what === 'water' && on && !state.settings.trackWater) state.settings.waterSince = today;
  state.settings[what === 'mood' ? 'trackMood' : 'trackWater'] = on;
}
// Anything entered here: a check-in, a cup, a drink or a date (choices alone don't count).
export function hasEntries(state) {
  return Object.keys(state.days).length > 0 || PLANT_KEYS.some((k) => { const p = state.plants[k]; return !!p.lastWatered || !!p.soilCheck || p.waterLog.length > 0; });
}
// The days these kinds started with before v1.11: nobody chose those either.
const EARLIER_DAYS = { 'prayer-plant': [4, 3], 'spider-plant': [7, 4], 'baby-spider-plant': [5, 3] };
// Another kind: its own usual soil-check days come with it, unless someone already chose other days. Dates and history stay.
export function changeKind(state, id, type) {
  if (!has(PLANT_KINDS, type)) return;
  const p = state.plants[id], was = plantKind(p.type).days, days = id === 'first' ? state.settings : p;
  if (p.type === type) return;   // (the same kind again: nothing changes)
  const still = ([winter, summer]) => days.soilDaysWinter === winter && days.soilDaysSummer === summer;
  if (still([was.winter, was.summer]) || still(EARLIER_DAYS[p.type] || [])) Object.assign(days, usualDays(type));
  p.type = type;
}

export function defaultState() {
  return {
    app: APP_ID,
    schema: SCHEMA,
    settings: defaultSettings(),
    days: {},
    plants: { first: defaultPlant(), second: defaultPlant2(), third: defaultPlant3() },
    ui: { safariTipDismissed: false, lastBackup: null },
  };
}

export function emptyDay() {
  return { cups: 0, mood: { morning: null, midday: null, evening: null }, comfortHidden: false };
}

export function getDay(state, key) {
  return state.days[key] || emptyDay();
}

// Returns a mutable day record, creating it if needed.
export function ensureDay(state, key) {
  if (!state.days[key]) state.days[key] = emptyDay();
  return state.days[key];
}

// ---------- validation ----------
// Throws an Error with a plain-language message if the data is not a complete Windowsill record.
// Every field a Windowsill export writes must be present: a damaged or hand-trimmed file must never
// quietly replace good data with blanks. Returns a clean copy (unknown keys dropped). Never mutates its input.
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// A city for the window weather: a short name and a map point (rounded to ~1 km; that's all the weather service needs).
export function cleanCity(c, fail = (m) => { throw new Error(m); }) {
  if (!isObj(c) || typeof c.name !== 'string' || !c.name.trim() || c.name.length > 120) fail('The weather city looks damaged.');
  const lat = c.lat, lon = c.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) ||
    lat < -90 || lat > 90 || lon < -180 || lon > 180) fail('The weather city looks damaged.');
  return { name: c.name.trim().slice(0, 120), lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}

// `backup`: a file that would replace what's here. From schema 2 on every save writes every part, so one without them is damaged and refused.
// The phone's own data is read more kindly: a missing newer choice gets its default, and the entries stay.
export function validate(raw, { backup = false } = {}) {
  const fail = (msg) => { throw new Error(msg); };
  const need = (o, keys, msg) => { for (const k of keys) if (!has(o, k)) fail(msg); };
  if (!isObj(raw)) fail('This file is not a Windowsill backup.');
  if (raw.app !== APP_ID) fail('This file is not a Windowsill backup.');
  if (!Number.isInteger(raw.schema) || raw.schema < 1) fail('This backup has no version number.');
  if (raw.schema > SCHEMA) fail('This backup is from a newer Windowsill. Update the app first.');
  need(raw, ['settings', 'days', 'plants'], 'This backup is missing parts, so nothing was changed.');

  const out = defaultState(), whole = backup && raw.schema >= 2;

  const s = raw.settings;
  if (!isObj(s)) fail('Settings look damaged.');
  need(s, ['cupGoal', 'showComfort', 'soilDaysWinter', 'soilDaysSummer', 'reduceMotion', 'purrMuted', 'skin'],
    'This backup is missing some settings, so nothing was changed.');
  if (whole) need(s, Object.keys(out.settings).filter((k) => k !== 'waterSince' && k !== 'tape'), 'This backup is missing some settings, so nothing was changed.');
  if (!Number.isInteger(s.cupGoal) || s.cupGoal < 1 || s.cupGoal > 30) fail('Cup goal must be 1 to 30.');
  out.settings.cupGoal = s.cupGoal;
  for (const k of ['soilDaysWinter', 'soilDaysSummer']) {
    if (!Number.isInteger(s[k]) || s[k] < 1 || s[k] > 30) fail('Soil-check days must be 1 to 30.');
    out.settings[k] = s[k];
  }
  for (const b of ['showComfort', 'reduceMotion', 'purrMuted']) {
    if (typeof s[b] !== 'boolean') fail('Settings look damaged.');
    out.settings[b] = s[b];
  }
  if (!isObj(s.skin)) fail('Settings look damaged.');
  need(s.skin, Object.keys(DEFAULT_SKIN), 'This backup is missing some settings, so nothing was changed.');
  for (const kind of Object.keys(DEFAULT_SKIN)) {
    const id = s.skin[kind];
    if (typeof id !== 'string') fail('Settings look damaged.');
    // an unknown skin (e.g. from a newer version) quietly falls back to the default look
    out.settings.skin[kind] = has(SKINS[kind], id) ? id : DEFAULT_SKIN[kind];
  }
  // v1.5 settings are optional (older versions and backups don't have them: they get the defaults)
  if (has(s, 'showLabels')) {
    if (typeof s.showLabels !== 'boolean') fail('Settings look damaged.');
    out.settings.showLabels = s.showLabels;
  }
  if (has(s, 'city') && s.city !== null) out.settings.city = cleanCity(s.city, fail);
  // v1.11, optional: checked only when they're there
  for (const k of ['trackMood', 'trackWater']) {
    if (!has(s, k)) continue;
    if (typeof s[k] !== 'boolean') fail('Settings look damaged.');
    out.settings[k] = s[k];
  }
  if (has(s, 'tape')) {
    if (typeof s.tape !== 'string') fail('Settings look damaged.');
    if (has(TAPES, s.tape)) out.settings.tape = s.tape;   // (a color only a newer version knows: lavender)
  }
  if (has(s, 'waterSince') && s.waterSince !== null) {
    if (!isDateKey(s.waterSince)) fail('Settings look damaged.');
    out.settings.waterSince = s.waterSince;
  }
  if (has(s, 'names')) {
    if (!isObj(s.names)) fail('Settings look damaged.');
    for (const id of Object.keys(s.names)) {
      if (typeof s.names[id] !== 'string' || s.names[id].length > 40) fail('Settings look damaged.');
      const n = cleanPlantName(s.names[id]);
      if (n && has(SKINS.character, id)) out.settings.names[id] = n;   // (a familiar only a newer version knows is left out)
    }
  }

  const days = raw.days;
  if (!isObj(days)) fail('Day records look damaged.');
  for (const k of Object.keys(days)) {
    if (!isDateKey(k)) fail(`A day has a bad date: "${String(k).slice(0, 20)}".`);
    const d = days[k];
    if (!isObj(d)) fail(`Day ${k} looks damaged.`);
    need(d, ['cups', 'mood', 'comfortHidden'], `Day ${k} is missing parts, so nothing was changed.`);
    const day = emptyDay();
    if (!Number.isInteger(d.cups) || d.cups < 0 || d.cups > 99) fail(`Day ${k}: cups must be 0 to 99.`);
    day.cups = d.cups;
    if (!isObj(d.mood)) fail(`Day ${k}: check-ins look damaged.`);
    need(d.mood, SLOTS, `Day ${k} is missing a check-in slot, so nothing was changed.`);
    for (const slot of SLOTS) {
      const v = d.mood[slot];
      if (v === null) continue;
      if (!Number.isInteger(v) || v < 1 || v > 5) fail(`Day ${k}: mood must be 1 to 5.`);
      day.mood[slot] = v;
    }
    if (typeof d.comfortHidden !== 'boolean') fail(`Day ${k} looks damaged.`);
    day.comfortHidden = d.comfortHidden;
    out.days[k] = day;
  }

  const plants = raw.plants;
  if (!isObj(plants)) fail('Plant records look damaged.');
  // (the messages say "the plant": it may have been renamed, and a damaged record can't be trusted for the name)
  if (!has(plants, 'first')) fail('The plant\'s record is missing.');
  const readPlant = (p, kp, fallbackName) => {
    if (!isObj(p)) fail('The plant\'s record looks damaged.');
    need(p, whole ? Object.keys(defaultPlant()) : ['name', 'lastWatered', 'soilCheck'], 'The plant\'s record is missing parts, so nothing was changed.');
    if (typeof p.name !== 'string' || p.name.length > 40) fail('Plant name looks damaged.');
    kp.name = p.name.trim() || fallbackName;   // (from v1.11 on a name may be empty: the plant goes by its kind)
    // v1.7, both optional: older data and backups have neither, so the plant shows, as a prayer plant
    if (has(p, 'type')) {
      if (typeof p.type !== 'string' || p.type.length > 40) fail('The plant\'s record looks damaged.');
      if (has(PLANT_KINDS, p.type)) kp.type = p.type;   // a kind only a newer version knows: this record's own first kind
    }
    if (has(p, 'place')) {
      if (typeof p.place !== 'string' || p.place.length > 40) fail('The plant\'s record looks damaged.');
      if (PLACES.includes(p.place)) kp.place = p.place;
    }
    if (has(p, 'shown')) {
      if (typeof p.shown !== 'boolean') fail('The plant\'s record looks damaged.');
      kp.shown = p.shown;
    }
    for (const f of ['lastWatered', 'soilCheck']) {
      if (p[f] === null) continue;
      if (!isDateKey(p[f])) fail(`The plant's ${f === 'soilCheck' ? 'soil-check' : 'watered'} date looks damaged.`);
      kp[f] = p[f];
    }
    // watering history (v1.5, optional): older data starts it from the last watered day; never trimmed
    let log = [];
    if (has(p, 'waterLog')) {
      if (!Array.isArray(p.waterLog) || p.waterLog.length > 100000) fail('The plant\'s watering history looks damaged.');
      for (const k of p.waterLog) if (!isDateKey(k)) fail('The plant\'s watering history looks damaged.');
      log = p.waterLog.slice();
    }
    if (kp.lastWatered) log.push(kp.lastWatered);
    kp.waterLog = [...new Set(log)].sort();
    return kp;
  };
  const early = raw.schema < 2;
  const blank = (key) => (early ? earlierPlant(key) : BLANKS[key]());
  out.plants.first = readPlant(plants.first, blank('first'), blank('first').name);
  // The second (v1.9) and third (v1.10) plants, optional in older data and backups: a phone with entries gets them, with no
  // dates yet; an untouched install, or one that said "I don't have a plant", starts without them.
  for (const [key, word] of [['second', 'second'], ['third', 'third']]) {
    if (!has(plants, key)) {
      if (!early) fail(`The ${word} plant's record is missing, so nothing was changed.`);
      out.plants[key] = blank(key);
      out.plants[key].shown = out.plants.first.shown && (Object.keys(out.days).length > 0 || !!out.plants.first.lastWatered);
      continue;
    }
    const b = plants[key];
    const bo = readPlant(b, blank(key), blank(key).name);
    // every version that knows this plant writes all of these, so a missing one means a damaged file, never a quiet blank
    need(b, ['name', 'type', 'shown', 'lastWatered', 'soilCheck', 'waterLog', 'pot', 'soilDaysWinter', 'soilDaysSummer'], `The ${word} plant's record is missing parts, so nothing was changed.`);
    if (typeof b.pot !== 'string') fail('The plant\'s record looks damaged.');
    if (has(SKINS.pot, b.pot)) bo.pot = b.pot;   // an unknown pot (e.g. from a newer version): the plant's own first pot
    for (const k of ['soilDaysWinter', 'soilDaysSummer']) {
      if (!Number.isInteger(b[k]) || b[k] < 1 || b[k] > 30) fail('Soil-check days must be 1 to 30.');
      bo[k] = b[k];
    }
    out.plants[key] = bo;
  }
  // one plant per place: if two claim the same one, everyone goes back to their first place
  if (new Set(PLANT_KEYS.map((k) => out.plants[k].place)).size < PLANT_KEYS.length) for (const k of PLANT_KEYS) out.plants[k].place = BLANKS[k]().place;

  // ui = things about this phone only (tip dismissed, last backup attempt); optional, never in exports
  const ui = raw.ui;
  if (isObj(ui)) {
    if (typeof ui.safariTipDismissed === 'boolean') out.ui.safariTipDismissed = ui.safariTipDismissed;
    if (typeof ui.lastBackup === 'string' && ui.lastBackup.length < 40) out.ui.lastBackup = ui.lastBackup;
  }
  return out;
}

// Future schema changes go here (schema 1 -> 2 ...). Input is already parsed JSON.
export function migrate(raw) {
  return raw;
}

// ---------- persistence ----------
// load() never throws. If saved data can't be read, a rescue copy is kept and `problem` says so.
export function load(storage) {
  let text = null;
  try {
    text = storage.getItem(STORAGE_KEY);
  } catch (e) {
    return { state: defaultState(), problem: 'unavailable' };
  }
  if (text === null) return { state: defaultState(), problem: null, fresh: true };
  try {
    const raw = JSON.parse(text);
    // saved by a NEWER Windowsill (e.g. an old cached copy is running): leave it alone, read-only, until updated
    if (isObj(raw) && raw.app === APP_ID && Number.isInteger(raw.schema) && raw.schema > SCHEMA) {
      return { state: defaultState(), problem: 'newer' };
    }
    return { state: validate(migrate(raw)), problem: null };
  } catch (e) {
    let rescued = false;
    try {
      storage.setItem(RESCUE_PREFIX + Date.now(), text);
      rescued = true;
    } catch (e2) { /* keep going; the original key is left untouched until the next save */ }
    return { state: defaultState(), problem: rescued ? 'unreadable-rescued' : 'unreadable', detail: e.message, raw: rescued ? null : text };
  }
}

// Returns true only if the data was written and reads back identically.
export function save(storage, state) {
  const text = JSON.stringify(state);
  try {
    storage.setItem(STORAGE_KEY, text);
    return storage.getItem(STORAGE_KEY) === text;
  } catch (e) {
    return false;
  }
}

export function listRescues(storage) {
  const out = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(RESCUE_PREFIX)) out.push(k);
    }
  } catch (e) { /* ignore */ }
  return out.sort();
}

// ---------- backup (export / import) ----------
export function exportText(state, now = new Date()) {
  const payload = {
    app: APP_ID,
    schema: SCHEMA,
    exportedAt: now.toISOString(),
    settings: state.settings,
    days: state.days,
    plants: state.plants,
  };
  return JSON.stringify(payload);   // compact: a backup is never bigger than what the phone stores
}

export function backupFileName(now = new Date()) {
  return `windowsill-backup-${dateKey(now)}.json`;
}

// Parses + validates backup text. Throws a plain-language Error; never touches saved data.
export function parseBackup(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('The backup is empty.');
  if (text.length > MAX_BACKUP_BYTES) throw new Error('This file is too large to be a Windowsill backup.');
  let raw;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new Error('This file is not readable JSON, so nothing was changed.');
  }
  const clean = validate(migrate(raw), { backup: true });
  // before: the plants this backup is too old to know about (the app then keeps the phone's own records of them)
  return { state: clean, exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
    before: PLANT_KEYS.filter((k) => !has(raw.plants, k)),
    // unknown: plants of a kind this copy doesn't have (added to another copy with tools/add_plant.py)
    unknown: PLANT_KEYS.filter((k) => has(raw.plants, k) && has(raw.plants[k], 'type') && !has(PLANT_KINDS, raw.plants[k].type) && (clean.plants[k].shown || clean.plants[k].waterLog.length))
      .map((id) => ({ id, type: raw.plants[id].type })) };
}

export function summarize(state) {
  const keys = Object.keys(state.days).sort();
  let moods = 0, cups = 0;
  const drinksLogged = PLANT_KEYS.reduce((n, k) => n + ((state.plants && state.plants[k] && state.plants[k].waterLog) || []).length, 0);
  for (const k of keys) {
    const d = state.days[k];
    cups += d.cups;
    for (const s of SLOTS) if (d.mood[s] !== null) moods++;
  }
  return { days: keys.length, first: keys[0] || null, last: keys[keys.length - 1] || null, moods, cups, drinks: drinksLogged };
}

// Nothing made yet: exactly the starting data (no days, plant, settings changed). Used for safety copies and to
// tell a brand-new install from a phone with entries on it.
export function isUntouched(state) {
  const d = defaultState();
  return JSON.stringify([state.days, state.plants, state.settings]) === JSON.stringify([d.days, d.plants, d.settings]);
}

// ---------- first-run walkthrough (v1.7) ----------
// This phone's answer lives in its own key (never in backups, untouched by Undo, Restore or Erase):
// null = never asked, 'started' = a new install that hasn't finished or skipped the walkthrough yet, 'done'.
export const TOUR_KEY = 'windowsill.tour';
// What a phone gets when the app opens:
//   'walkthrough' = a NEW install: nothing saved yet, or only the untouched starting data (the app saves that on its
//                   very first open), or a walkthrough that was started and never finished or skipped;
//   'news'        = an EXISTING user (real entries are here, from before the walkthrough existed): one small
//                   "New things here. Take the tour?" note, never the full walkthrough;
//   null          = already done, or the saved data has a problem (unreadable, newer, storage blocked): the banners
//                   come first, and Settings has the tour.
export function tourStart({ flag = null, fresh = false, untouched = false, problem = null } = {}) {
  if (problem || flag === 'done') return null;
  if (flag === 'started' || fresh || untouched) return 'walkthrough';
  return 'news';
}

// ---------- first-run setup (v1.11) ----------
// This phone's own marker, like the tour's (never in backups): 'started' = a new install that hasn't finished it yet, 'done'.
export const SETUP_KEY = 'windowsill.setup';
// The setup opens by itself only on a truly new install (nothing was ever saved here) or when it was left half-way.
// Never because days are empty, settings are missing or storage had a problem.
export function setupStart({ flag = null, fresh = false, problem = null } = {}) {
  if (problem || flag === 'done') return false;
  return flag === 'started' || fresh;
}

// ---------- plant ----------
// 'unknown' (never watered, no date), 'ok', or 'check' (soil-check date reached). Never worse than 'check'.
export function plantStatus(plant, today) {
  if (!plant.soilCheck) return 'unknown';
  return daysBetween(plant.soilCheck, today) >= 0 ? 'check' : 'ok';
}

// Nov-Mar = 'winter' (rest period, drier), Apr-Oct = 'summer' (growing season).
// South of the equator it's the other way round.
export function seasonFor(key, south = false) {
  const m = parseKey(key).getMonth() + 1;
  return (m >= 11 || m <= 3) !== south ? 'winter' : 'summer';
}
// Which half of the world: from the chosen city, or else from the phone's clock (summer time in January = the south).
export function isSouth(state) {
  const c = state.settings.city;
  if (c) return c.lat < 0;
  return new Date(2026, 0, 1).getTimezoneOffset() < new Date(2026, 6, 1).getTimezoneOffset();
}

export function soilDaysFor(settings, key, south = false) {
  return seasonFor(key, south) === 'winter' ? settings.soilDaysWinter : settings.soilDaysSummer;
}

// The first plant's days live in the settings (as always), the others' in their own records.
const daysOf = (state, id) => (id === 'first' ? state.settings : state.plants[id]);
export const SOIL_DAYS_MAX = 30;
// How often a plant's soil is checked now, and what its kind usually takes. own: exactly the kind's usual days, both seasons.
export function soilRhythm(state, id, today) {
  const d = daysOf(state, id), usual = plantKind(state.plants[id].type).days, south = isSouth(state), season = seasonFor(today, south);
  return { season, days: soilDaysFor(d, today, south), usual: usual[season], own: d.soilDaysWinter === usual.winter && d.soilDaysSummer === usual.summer,
    allYear: d.soilDaysWinter === d.soilDaysSummer };
}
// One number for "check the soil every n days": the kind's usual number brings back its usual days for both seasons; any other counts all year.
// now: only this season's number (for someone who already has a different one for each season).
export function setSoilRhythm(state, id, n, today, now = false) {
  const d = daysOf(state, id), usual = plantKind(state.plants[id].type).days, season = seasonFor(today, isSouth(state));
  const days = Math.min(SOIL_DAYS_MAX, Math.max(1, Math.round(n))), own = days === usual[season];
  if (now) { d[season === 'winter' ? 'soilDaysWinter' : 'soilDaysSummer'] = days; return; }
  d.soilDaysWinter = own ? usual.winter : days;
  d.soilDaysSummer = own ? usual.summer : days;
}
export function waterPlant(state, today, id = 'first') {
  const p = state.plants[id];
  p.lastWatered = today;
  p.soilCheck = addDays(today, soilDaysFor(daysOf(state, id), today, isSouth(state)));
  const log = Array.isArray(p.waterLog) ? p.waterLog : [];
  if (!log.includes(today)) log.push(today);
  p.waterLog = log.sort();
}

export function snoozePlant(state, today, days = 1, id = 'first') {
  state.plants[id].soilCheck = addDays(today, days);
}

// ---------- mood ----------
// The most recent mood logged today (evening beats midday beats morning).
export function latestMood(day) {
  for (let i = SLOTS.length - 1; i >= 0; i--) {
    const v = day.mood[SLOTS[i]];
    if (v !== null && v !== undefined) return v;
  }
  return null;
}

// ---------- trends (v1.5): read-only, gentle; no scores, streaks or "missed" days ----------
export const TREND_SPAN = 30;     // mood parts look at the last 30 days
export const TREND_MIN = 3;       // fewer than 3 values: "come back after a few more days"

// the middle value (rounded to a whole mood; a half rounds up, the kind way)
export function typicalMood(vals) {
  if (!vals.length) return null;
  const v = vals.slice().sort((a, b) => a - b);
  const mid = v.length >> 1;
  const m = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  return Math.min(5, Math.max(1, wholeMood(m)));
}
const wholeMood = (v) => Math.floor(v + 0.5 + 1e-9);
// the word before it: 'mostly' only when more than half really were that mood, 'around' when more than half were at most
// one away from it, else 'mix' (three rough mornings and three great ones aren't "mostly okay")
export function typicalHow(vals) {
  const t = typicalMood(vals);
  if (t === null) return null;
  const within = (d) => vals.filter((v) => Math.abs(wholeMood(v) - t) <= d).length * 2 > vals.length;
  return within(0) ? 'mostly' : within(1) ? 'around' : 'mix';
}

// a plant's last 4 weeks of 'Watered' days, and the usual gap (middle gap, needs 3+ waterings)
export function drinks(p, today) {
  const log = Array.isArray(p.waterLog) ? p.waterLog.filter((k) => k <= today) : [];
  const gaps = [];
  for (let i = 1; i < log.length; i++) gaps.push(daysBetween(log[i - 1], log[i]));
  gaps.sort((a, b) => a - b);
  const usual = gaps.length >= 2 ? gaps[(gaps.length - 1) >> 1] : null;   // the lower middle gap: never overstates
  const recentFrom = addDays(today, -27);
  return { count: log.length, recent: log.filter((k) => k >= recentFrom), usual, last: log[log.length - 1] || null };
}

export function trends(state, today, span = TREND_SPAN) {
  const from = addDays(today, -(span - 1));
  const keys = Object.keys(state.days).filter((k) => k >= from && k <= today).sort();
  const days = keys.map((k) => state.days[k]);

  const bySlot = {};
  for (const slot of SLOTS) {
    const vals = days.map((d) => d.mood[slot]).filter((v) => v !== null && v !== undefined);
    bySlot[slot] = { n: vals.length, typical: vals.length >= TREND_MIN ? typicalMood(vals) : null, how: typicalHow(vals) };
  }

  // mood on days with more cups: each day with a check-in counts once (its check-ins averaged); the split is this
  // person's own middle cup count, so "more" means more than usual, not more than a target
  const moodDays = keys.map((k) => {
    const d = state.days[k], v = SLOTS.map((s) => d.mood[s]).filter((x) => x !== null && x !== undefined);
    return v.length ? { day: k, cups: d.cups, mood: v.reduce((a, b) => a + b, 0) / v.length } : null;
  }).filter(Boolean);
  // (days without cups from before they were kept here say nothing about drinking less)
  const since = state.settings.waterSince, both = moodDays.filter((d) => d.cups || !since || d.day >= since);
  let cups = null;
  if (both.length >= TREND_MIN * 2) {
    const c = both.map((d) => d.cups).sort((a, b) => a - b);
    const at = Math.max(1, c[c.length >> 1]);
    const more = both.filter((d) => d.cups >= at), fewer = both.filter((d) => d.cups < at);
    if (more.length >= TREND_MIN && fewer.length >= TREND_MIN) {
      const say = (list) => { const m = list.map((d) => d.mood); return { n: m.length, typical: typicalMood(m), how: typicalHow(m) }; };
      cups = { at, more: say(more), fewer: say(fewer) };
    }
  }

  // the usual number of cups: the middle of the finished days that have any (a half rounds up)
  const c = keys.filter((k) => k < today && state.days[k].cups).map((k) => state.days[k].cups).sort((a, b) => a - b), mid = c.length >> 1;
  const usualCups = c.length < TREND_MIN ? null : c.length % 2 ? c[mid] : Math.round((c[mid - 1] + c[mid]) / 2);

  return {
    from, span, usualCups,
    moodDays: moodDays.length,
    bySlot,
    cups,
    water: drinks(state.plants.first, today),
    water2: drinks(state.plants.second, today),
    water3: drinks(state.plants.third, today),
  };
}
