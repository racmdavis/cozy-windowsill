// The clouds outside the window. app.css lets each one sail slowly from left to right, behind the frame, the charms and the plants.
// Here each gets another shape and height whenever it comes back, so the sky keeps changing and never shows the same shape twice
// at once. Now and then the one under the charms looks a little like a sleeping cat: a small surprise for who looks twice.
// No cloud is ever drawn larger or smaller than it was painted: the small ones are paintings of their own, so all look equally soft.
const BIG = ['cotton', 'left', 'right', 'humps', 'bank'], SMALL = ['tiny', 'small-a', 'small-b', 'small-c', 'small-d'], CATS = ['cat'], NOW_AND_THEN = 1 / 4;
const GREY = ['grey-humps', 'grey-bank', 'grey-left', 'grey-right', 'grey-small-c', 'grey-small-d'];
// each cloud's place: the height of its middle (% of the sky), how far that may vary, its shapes, seconds to cross
export const PLACES = {
  c1: { y: 39, vary: 4, shapes: BIG, secs: 66 },
  c2: { y: 80, vary: 5, shapes: BIG, secs: 58 },
  c3: { y: 12, vary: 4, shapes: SMALL, secs: 88 },
  c4: { y: 60, vary: 4, shapes: SMALL, secs: 76 },
  c5: { y: 25, vary: 4, shapes: SMALL, secs: 104 },
  g1: { y: 32, vary: 4, shapes: GREY, secs: 92 },       // the grey ones, further away: slower
  g2: { y: 14, vary: 4, shapes: GREY, secs: 116 },
  g3: { y: 50, vary: 4, shapes: GREY, secs: 104 },
  g4: { y: 69, vary: 4, shapes: GREY, secs: 98 },
};
const placeOf = (el) => Object.keys(PLACES).find((k) => el.classList.contains(k));

export function dress(el, random = Math.random) {
  const key = placeOf(el); if (!key) return;
  const p = PLACES[key], others = [...el.parentElement.children].filter((x) => x !== el).map((x) => x.dataset.shape);
  const free = (list) => list.filter((s) => !others.includes(s) && s !== el.dataset.shape);
  const cat = key === 'c1' && random() < NOW_AND_THEN, fits = free(cat ? CATS : p.shapes), list = fits.length ? fits : free([...BIG, ...SMALL]);
  el.dataset.shape = list[Math.floor(random() * list.length)];
  el.style.setProperty('--y', `${(p.y + (random() * 2 - 1) * p.vary).toFixed(1)}%`);
}

// at the start they are already spread over the sky, each time in another way (random: a number from 0 to 1, like Math.random)
export function startClouds(boxes, random = Math.random) {
  for (const box of boxes) {
    const from = random();
    [...box.children].forEach((el, i) => {
      const p = PLACES[placeOf(el)]; dress(el, random);
      el.style.setProperty('--secs', `${p.secs}s`);
      el.style.setProperty('--from', `${(-((from + i * .618) % 1) * p.secs).toFixed(1)}s`);
    });
    box.addEventListener('animationiteration', (e) => dress(e.target, random));      // (it has just left on the right)
  }
}

// a small repeatable chance: the same start gives the same sky
export function chance(seed) {
  let n = seed >>> 0;
  return () => { n = (n + 0x6D2B79F5) >>> 0; let t = n; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
