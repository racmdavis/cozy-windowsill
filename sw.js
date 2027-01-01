// Windowsill service worker: offline app shell. It caches only the app's own files; no data, no network calls elsewhere.
// Bump VERSION whenever any file changes so phones pick up the new version.
const PREFIX = 'windowsill-';
const VERSION = PREFIX + 'v1.11.1';
// './' is the one canonical app page (no separate 'index.html': a host may redirect it).
const PRECACHE = [
  './',
  'app.css',
  'manifest.webmanifest',
  'js/main.js',
  'js/store.js',
  'js/sprite.js',
  'js/sprites.js',
  'js/skins.js',
  'js/purr.js',
  'js/sounds.js',
  'js/weather.js',
  'js/moon.js',
  'js/clouds.js',
  'assets/grimalkin.webp',
  'assets/mug-cow.webp',
  'assets/mug-frog.webp',
  'assets/mug-penguin.webp',
  'assets/mug-cat.webp',
  'assets/mug-axolotl.webp',
  'assets/mug-red-panda.webp',
  'assets/mug-bunny.webp',
  'assets/mug-owl.webp',
  'assets/mug-capybara.webp',
  'assets/mug-otter.webp',
  'assets/mug-dog.webp',
  'assets/mug-quokka.webp',
  'assets/pot-frog.webp',
  'assets/plant-prayer-plant-in-frog-perky.webp',
  'assets/plant-prayer-plant-in-frog-droopy.webp',
  'assets/plant-prayer-plant-night.webp',
  'assets/hanger.webp',
  'assets/plant-spider-plant-perky.webp',
  'assets/plant-spider-plant-droopy.webp',
  'assets/plant-spider-plant-night.webp',
  'assets/hanger-two.webp',
  'assets/plant-baby-spider-plant-perky.webp',
  'assets/plant-baby-spider-plant-droopy.webp',
  'assets/plant-baby-spider-plant-night.webp',
  'assets/plant-peace-lily-perky.webp',
  'assets/plant-peace-lily-droopy.webp',
  'assets/plant-peace-lily-night.webp',
  'assets/plant-pothos-perky.webp',
  'assets/plant-pothos-droopy.webp',
  'assets/plant-pothos-night.webp',
  'assets/plant-snake-plant-perky.webp',
  'assets/plant-snake-plant-droopy.webp',
  'assets/plant-snake-plant-night.webp',
  'assets/plant-monstera-perky.webp',
  'assets/plant-monstera-droopy.webp',
  'assets/plant-monstera-night.webp',
  'assets/plant-aloe-perky.webp',
  'assets/plant-aloe-droopy.webp',
  'assets/plant-aloe-night.webp',
  'assets/plant-inch-plant-perky.webp',
  'assets/plant-inch-plant-droopy.webp',
  'assets/plant-inch-plant-night.webp',
  'assets/plant-money-tree-perky.webp',
  'assets/plant-money-tree-droopy.webp',
  'assets/plant-money-tree-night.webp',
  'assets/plant-anthurium-perky.webp',
  'assets/plant-anthurium-droopy.webp',
  'assets/plant-anthurium-night.webp',
  'assets/plant-peperomia-perky.webp',
  'assets/plant-peperomia-droopy.webp',
  'assets/plant-peperomia-night.webp',
  'assets/plant-chinese-evergreen-perky.webp',
  'assets/plant-chinese-evergreen-droopy.webp',
  'assets/plant-chinese-evergreen-night.webp',
  'assets/plant-ficus-perky.webp',
  'assets/plant-ficus-droopy.webp',
  'assets/plant-ficus-night.webp',
  'assets/sill.webp',
  'assets/window-frame.webp',
  'assets/wall-below.webp',
  'assets/wall-beadboard.webp',
  'assets/paper-note.webp',
  'assets/paper-note-rose.webp',
  'assets/paper-note-peach.webp',
  'assets/paper-note-sky.webp',
  'assets/paper-note-sage.webp',
  'assets/paper-note-none.webp',
  'assets/charm-empty.webp',
  'assets/charm-1.webp',
  'assets/charm-2.webp',
  'assets/charm-3.webp',
  'assets/charm-4.webp',
  'assets/charm-5.webp',
  'assets/sky-sun.webp',
  'assets/sky-cloud-bank.webp',
  'assets/sky-cloud-cat.webp',
  'assets/sky-cloud-cotton.webp',
  'assets/sky-cloud-humps.webp',
  'assets/sky-cloud-left.webp',
  'assets/sky-cloud-right.webp',
  'assets/sky-cloud-small-a.webp',
  'assets/sky-cloud-small-b.webp',
  'assets/sky-cloud-small-c.webp',
  'assets/sky-cloud-small-d.webp',
  'assets/sky-cloud-tiny.webp',
  'assets/sky-cloud-grey-bank.webp',
  'assets/sky-cloud-grey-cat.webp',
  'assets/sky-cloud-grey-cotton.webp',
  'assets/sky-cloud-grey-humps.webp',
  'assets/sky-cloud-grey-left.webp',
  'assets/sky-cloud-grey-right.webp',
  'assets/sky-cloud-grey-small-a.webp',
  'assets/sky-cloud-grey-small-b.webp',
  'assets/sky-cloud-grey-small-c.webp',
  'assets/sky-cloud-grey-small-d.webp',
  'assets/sky-cloud-grey-tiny.webp',
  'assets/sky-moon.webp',
  'assets/sky-rain.webp',
  'assets/sky-fog.webp',
  'assets/cup-full.webp',
  'assets/cup-empty.webp',
  'assets/icon-gear.webp',
  'assets/icon-sound-on.webp',
  'assets/icon-sound-off.webp',
  'assets/icon-trends.webp',
  // v1.6: familiars + pots (a build script keeps this list)
  'js/familiars.js',
  'js/pots.js',
  'assets/plant-prayer-plant-perky.webp',
  'assets/plant-prayer-plant-droopy.webp',
  'assets/face-grimalkin.webp',
  'assets/pot-thumb-frog.webp',
  'assets/pot-frog-back.webp',
  'assets/trend-can.webp',
  'assets/familiar-owl.webp',
  'assets/face-owl.webp',
  'assets/familiar-frog.webp',
  'assets/face-frog.webp',
  'assets/familiar-rat.webp',
  'assets/face-rat.webp',
  'assets/familiar-penguin.webp',
  'assets/face-penguin.webp',
  'assets/pot-cow.webp',
  'assets/pot-cow-back.webp',
  'assets/pot-thumb-cow.webp',
  'assets/pot-penguin.webp',
  'assets/pot-penguin-back.webp',
  'assets/pot-thumb-penguin.webp',
  'assets/pot-cat.webp',
  'assets/pot-cat-back.webp',
  'assets/pot-thumb-cat.webp',
  'assets/pot-axolotl.webp',
  'assets/pot-axolotl-back.webp',
  'assets/pot-thumb-axolotl.webp',
  'assets/pot-red-panda.webp',
  'assets/pot-red-panda-back.webp',
  'assets/pot-thumb-red-panda.webp',
  'assets/pot-bunny.webp',
  'assets/pot-bunny-back.webp',
  'assets/pot-thumb-bunny.webp',
  'assets/pot-owl.webp',
  'assets/pot-owl-back.webp',
  'assets/pot-thumb-owl.webp',
  'assets/pot-capybara.webp',
  'assets/pot-capybara-back.webp',
  'assets/pot-thumb-capybara.webp',
  'assets/pot-otter.webp',
  'assets/pot-otter-back.webp',
  'assets/pot-thumb-otter.webp',
  'assets/pot-dog.webp',
  'assets/pot-dog-back.webp',
  'assets/pot-thumb-dog.webp',
  'assets/pot-quokka.webp',
  'assets/pot-quokka-back.webp',
  'assets/pot-thumb-quokka.webp',
  // v1.6 end
  'js/tour.js',
  'js/setup.js',
  'js/plants.js',
  // v1.8: axolotl, red panda, highland calf
  'assets/familiar-axolotl.webp',
  'assets/face-axolotl.webp',
  'assets/familiar-redpanda.webp',
  'assets/face-redpanda.webp',
  'assets/familiar-calf.webp',
  'assets/face-calf.webp',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

// A response is cacheable only if it is our own, complete, not a redirect, of the right type, and (for the
// page) really Windowsill: a hosting login page after a session expires must never replace the app.
const TYPES = { css: 'text/css', js: 'javascript', webmanifest: 'json', webp: 'image/webp', png: 'image/png' };
async function good(url, res) {
  if (!res || !res.ok || res.status !== 200 || res.type !== 'basic' || res.redirected) return false;
  const type = (res.headers.get('content-type') || '').toLowerCase();
  if (url === './') {
    if (!type.includes('text/html')) return false;
    const text = await res.clone().text();
    return text.includes('data-app="windowsill"');
  }
  const ext = url.split('.').pop();
  // (a plain local server may not know these two and say "octet-stream"; a wrong page would say text/html)
  return !TYPES[ext] || type.includes(TYPES[ext]) || (/^(webp|webmanifest)$/.test(ext) && type.includes('octet-stream'));
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // Fetch everything first; only if ALL files are good is the new version stored (else the old one stays).
    // (?v=: a web host that still has the last version's files at hand can't hand those out for this one)
    const fresh = [], v = `?v=${VERSION.slice(PREFIX.length)}`;
    for (const url of PRECACHE) {
      const res = await fetch(new Request(url + v, { cache: 'reload', credentials: 'same-origin', redirect: 'error' }));
      if (!(await good(url, res))) throw new Error(`precache failed: ${url} (${res.status})`);
      fresh.push([url, res]);
    }
    const cache = await caches.open(VERSION);
    for (const [url, res] of fresh) await cache.put(url, res);
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== VERSION) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

// Other addresses (the weather service, v1.5) are never touched here: they go straight to the network, and the app
// keeps its own last answer with a timeout, so a slow or missing network can never hold up or break the app opening.
// Cache first (works offline). Only Windowsill's own page gets the cached shell; any other page on this
// address (e.g. a hosting login step) goes to the network as normal, so logging in again still works.
const APP_PATH = new URL('./', self.location.href).pathname;
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    if (req.mode === 'navigate') {
      const isApp = url.pathname === APP_PATH || url.pathname === APP_PATH + 'index.html';
      if (!isApp) return fetch(req);
      if (url.search) {
        // The app never uses a query; one may be a login hand-back. Let the network see it (so a login cookie is
        // set), but answer with the cached shell when there is one, so the page always matches its cached scripts.
        let res = null;
        try { res = await fetch(req); } catch (e) { /* offline */ }
        return (await cache.match('./')) || res || Response.error();
      }
      return (await cache.match('./')) || fetch(req);
    }
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    return res;
  })());
});
