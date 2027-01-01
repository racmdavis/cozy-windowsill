// The moon in the window has the same phase as the real one outside. It is worked out on the phone: nothing is fetched.
const RAD = Math.PI / 180;

// turn: 0 = new, .25 = first quarter, .5 = full, .75 = last quarter; lit: how much of the disc is lit, 0 to 1.
// (Meeus, Astronomical Algorithms, chapter 48; checked against an astronomy library: tests/moon.test.mjs)
export function moonPhase(now = Date.now()) {
  const T = (now / 86400000 + 2440587.5 - 2451545) / 36525, s = (deg) => Math.sin(deg * RAD);
  const D = 297.8501921 + 445267.1114034 * T, sun = 357.5291092 + 35999.0502909 * T, moon = 134.9633964 + 477198.8675055 * T;
  const e = D + 6.289 * s(moon) - 2.1 * s(sun) + 1.274 * s(2 * D - moon) + 0.658 * s(2 * D) + 0.214 * s(2 * moon) + 0.11 * s(D);
  const turn = (((e % 360) + 360) % 360) / 360;
  return { turn, lit: (1 - Math.cos(turn * 2 * Math.PI)) / 2 };
}

// Lights the full moon's picture (made from NASA's map: north up, its disc fills the picture) for that phase: only the lit part is drawn, the rest is
// open sky. A growing moon is lit on the right, a shrinking one on the left.
export function drawMoon(canvas, picture, turn) {
  const n = canvas.width, c = canvas.getContext('2d', { willReadFrequently: true });
  c.clearRect(0, 0, n, n);
  c.drawImage(picture, 0, 0, n, n);
  const all = c.getImageData(0, 0, n, n), p = all.data, e = turn * 2 * Math.PI, x1 = Math.sin(e), z1 = -Math.cos(e);   // towards the sun
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    if (!p[i + 3]) continue;
    const u = (2 * x + 1) / n - 1, v = (2 * y + 1) / n - 1, z = Math.sqrt(Math.max(0, 1 - u * u - v * v));
    const t = Math.min(1, Math.max(0, (u * x1 + z * z1) / 0.14 + 0.5));   // the line between day and night, with a soft edge
    p[i + 3] *= t * t * (3 - 2 * t);
  }
  c.putImageData(all, 0, 0);
}

// How far the whole moon leans, in degrees clockwise: a growing moon is an evening moon, on its way down in the west; a
// shrinking one is on its way up in the east. South of the equator people see it the other way up.
export function moonLean(turn, south = false) {
  const lean = 18 * Math.sin(turn * 2 * Math.PI);
  return south ? 180 - lean : lean;
}
