import { SHEET as GRIMALKIN_SHEET, STATES as GRIMALKIN_STATES } from './sprites.js';
import { FAMILIAR_ART } from './familiars.js';
import { POTS_READY } from './pots.js';

// Swappable art layers; settings.skin chooses from these (long-press the mug, the pot or the familiar for a picker).
// Every mug is the cow mug repainted (same outline, size and anchor), so swapping never shifts the scene.
// To add a skin later: add art to assets/, add an entry here, and add the files to sw.js PRECACHE.
// An id this version doesn't know (e.g. from a newer backup) quietly shows the default (store.js).

// ---------- familiars: their first names and all their words live here ----------
// Everyone can name their own familiar (setup, or Settings > My windowsill); a given name is used as typed.
// Without one: `proper: true` = the name itself ("Grimalkin"), else "the owl".
// `she`: the word the app's lines use for an unrenamed Grimalkin; every other line uses the familiar's name ("The owl's right here.").
// `cozy`: the bubble when it curls up by you on a rough day; `taps`: little bubbles when you pet it.
// `sound`: the rough-day sound ('purr' = js/purr.js; anything else = js/sounds.js familiar()).
export const FAMILIARS = {
  grimalkin: { name: 'Grimalkin', proper: true, she: 'She', cozy: 'I\'m here', sound: 'purr',
    taps: ['prrr', 'mrrp!', 'hi you', '♡', 'mew', 'purr purr'] },
  owl: { name: 'owl', proper: false, cozy: 'hoo\'s here ♡', sound: 'owl',
    taps: ['hoo?', 'hoo hoo', '♡', 'hi you', 'blink blink', 'hoo!'] },
  frog: { name: 'frog', proper: false, cozy: 'ribbit ♡', sound: 'frog',
    taps: ['ribbit', 'brrrup', '♡', 'hi you', 'croak?', 'ribbit ribbit'] },
  rat: { name: 'rat', proper: false, cozy: 'squeak ♡', sound: 'rat',
    taps: ['squeak!', 'eep', '♡', 'hi you', 'sniff sniff', 'squeak squeak'] },
  penguin: { name: 'penguin', proper: false, cozy: 'I\'m here ♡', sound: 'penguin',
    taps: ['peep!', 'hi you', '♡', 'chirp', 'waddle waddle', 'peep peep'] },
  // v1.8: axolotl, red panda, highland calf
  axolotl: { name: 'axolotl', proper: false, cozy: 'blub ♡', sound: 'axolotl',
    taps: ['blub', 'blip!', '♡', 'hi you', 'wiggle wiggle', 'blub blub'] },
  redpanda: { name: 'red panda', proper: false, cozy: 'chirp ♡', sound: 'redpanda',
    taps: ['chirp!', 'hi you', '♡', 'twee?', 'fluff fluff', 'chirp chirp'] },
  calf: { name: 'highland calf', proper: false, cozy: 'moo ♡', sound: 'calf',
    taps: ['moo', 'mmm-oo', '♡', 'hi you', 'swish swish', 'moo moo'] },
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function familiar(id) { return FAMILIARS[id] || FAMILIARS[DEFAULT_SKIN.character]; }
let given = {};   // {familiar id: name}, from the settings (main.js keeps it in step)
export function setFamiliarNames(names) { given = names || {}; }
export function givenName(id) { return Object.prototype.hasOwnProperty.call(given, id) ? given[id] : ''; }
// "Hoot" / "Grimalkin" / "the owl" (for "Pet the owl", "Breathing with the owl")
export function who(id) { const f = familiar(id); return givenName(id) || (f.proper ? f.name : `the ${f.name}`); }
// the same, to start a sentence: "The owl"
export function Who(id) { return givenName(id) || cap(who(id)); }
// "She" / "The owl" / "Hoot" (the app's lines about the familiar: "She's right here.")
export function She(id) { return givenName(id) || familiar(id).she || Who(id); }
export function familiarWords(id) { return familiar(id); }

const character = (id, label) => {
  const art = FAMILIAR_ART[id];
  return art ? { [id]: { label, sheet: art.sheet, states: art.states, idleFrames: art.idleFrames, face: `assets/face-${id}.webp` } } : {};
};
const pot = (id, label, file = id) => ({ [id]: { label, src: `assets/pot-${file}.webp`, back: `assets/pot-${file}-back.webp`, thumb: `assets/pot-thumb-${file}.webp` } });
// pots: the same 12 animals as the mugs, in the same order; frog stays the default.
// A pot is listed only when its art is built (tools/build_pots.py writes POTS_READY in pots.js).
const ALL_POTS = {
  ...pot('cow', 'Cow pot'),
  frog: { label: 'Frog pot', src: 'assets/pot-frog.webp', back: 'assets/pot-frog-back.webp', thumb: 'assets/pot-thumb-frog.webp' },
  ...pot('penguin', 'Penguin pot'),
  ...pot('cat', 'Cat pot'),
  ...pot('axolotl', 'Axolotl pot'),
  ...pot('redpanda', 'Red panda pot', 'red-panda'),
  ...pot('bunny', 'Bunny pot'),
  ...pot('owl', 'Owl pot'),
  ...pot('capybara', 'Capybara pot'),
  ...pot('otter', 'Otter pot'),
  ...pot('dog', 'Dog pot'),
  ...pot('quokka', 'Quokka pot'),
};

export const SKINS = {
  mug: {
    cow:  { label: 'Cow mug',  src: 'assets/mug-cow.webp' },
    frog: { label: 'Frog mug', src: 'assets/mug-frog.webp' },
    penguin: { label: 'Penguin mug', src: 'assets/mug-penguin.webp' },
    cat: { label: 'Cat mug', src: 'assets/mug-cat.webp' },
    axolotl: { label: 'Axolotl mug', src: 'assets/mug-axolotl.webp' },
    redpanda: { label: 'Red panda mug', src: 'assets/mug-red-panda.webp' },
    bunny: { label: 'Bunny mug', src: 'assets/mug-bunny.webp' },
    owl: { label: 'Owl mug', src: 'assets/mug-owl.webp' },
    capybara: { label: 'Capybara mug', src: 'assets/mug-capybara.webp' },
    otter: { label: 'Otter mug', src: 'assets/mug-otter.webp' },
    dog: { label: 'Dog mug', src: 'assets/mug-dog.webp' },
    quokka: { label: 'Quokka mug', src: 'assets/mug-quokka.webp' },
  },
  pot: Object.fromEntries(Object.entries(ALL_POTS).filter(([id]) => id === 'frog' || POTS_READY.includes(id))),
  character: {
    grimalkin: { label: 'Grimalkin', sheet: GRIMALKIN_SHEET, states: GRIMALKIN_STATES, face: 'assets/face-grimalkin.webp' },
    ...character('owl', 'Owl'),
    ...character('frog', 'Frog'),
    ...character('rat', 'Rat'),
    ...character('penguin', 'Penguin'),
    ...character('axolotl', 'Axolotl'),          // v1.8
    ...character('redpanda', 'Red panda'),
    ...character('calf', 'Highland calf'),
  },
};

export const DEFAULT_SKIN = { mug: 'cow', pot: 'frog', character: 'grimalkin' };

// The tape on the notes. Each color has its own paper picture (assets/paper-note-<id>.webp, made with tools/tape_color.py;
// the one without tape with tools/paper_no_tape.py) and a line in app.css.
export const TAPES = { lavender: 'Lavender', rose: 'Rose', peach: 'Peach', sky: 'Sky blue', sage: 'Sage', none: 'No' };

export function characterArt(id) {
  return SKINS.character[id] || SKINS.character[DEFAULT_SKIN.character];
}

export function skinSrc(kind, id) {
  const table = SKINS[kind];
  return (table[id] || table[DEFAULT_SKIN[kind]]).src;
}

// The pot in front, its soil and back rim behind the stems (`back`). The plants themselves are in plants.js.
export function potArt(id) { return SKINS.pot[id] || SKINS.pot[DEFAULT_SKIN.pot]; }
