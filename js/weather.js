// Real weather in the window. Open-Meteo: free for personal, non-commercial use, no account or key
// (https://open-meteo.com/en/terms; data CC BY 4.0, credited in Settings). Only the city you type (to find it) and
// its map point (to get the weather) are sent. Nothing else ever leaves the phone.
// Off until a city is set: the window keeps its painted sky and nothing is fetched.

export const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
export const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
export const CACHE_KEY = 'windowsill.weather';   // this phone only: the last answer (not your data, never in backups)
export const REFRESH_MS = 30 * 60 * 1000;        // at most one weather call every ~30 minutes
export const FRESH_MS = 3 * 60 * 60 * 1000;      // a remembered sky is shown for up to 3 hours; older = painted sky
export const TIMEOUT_MS = 8000;                  // a slow network never holds anything up

// WMO weather codes (Open-Meteo docs) -> the window's sky. Snow shows as a grey sky for now (Later list).
export function conditionFor(code) {
  if (!Number.isInteger(code)) return '';
  if (code === 0) return 'clear';
  if (code === 1) return 'mostly';      // mostly clear: just two clouds
  if (code === 2) return 'partly';
  if (code === 3) return 'clouds';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95 && code <= 99)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'clouds';
  return '';
}

// "2026-12-21T08:14" in the city's own time + its UTC offset -> a moment (ms)
export function localIsoToMs(iso, offsetSec) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso));
  if (!m || !Number.isFinite(offsetSec)) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - offsetSec * 1000;
}

// The forecast answer -> the few things the window needs. Throws if it isn't a forecast.
export function parseForecast(j, now = Date.now()) {
  if (!j || typeof j !== 'object' || !j.current || typeof j.current !== 'object') throw new Error('not a forecast');
  const code = j.current.weather_code;
  if (!Number.isInteger(code)) throw new Error('no weather code');
  const off = j.utc_offset_seconds;
  const sun = [];
  const d = j.daily || {};
  if (Array.isArray(d.sunrise) && Array.isArray(d.sunset)) {
    for (let i = 0; i < Math.min(d.sunrise.length, d.sunset.length, 7); i++) {
      const rise = localIsoToMs(d.sunrise[i], off), set = localIsoToMs(d.sunset[i], off);
      if (rise !== null && set !== null && set > rise) sun.push({ rise, set });
    }
  }
  return { code, at: now, sun };
}

// Geocoding answer -> up to 5 places to pick from ("Springfield, Illinois, United States").
export function parsePlaces(j) {
  const list = j && Array.isArray(j.results) ? j.results : [];
  const out = [];
  for (const r of list) {
    if (!r || typeof r.name !== 'string' || typeof r.latitude !== 'number' || typeof r.longitude !== 'number') continue;
    const parts = [r.name, r.admin1, r.country].filter((x, i, a) => typeof x === 'string' && x && a.indexOf(x) === i);
    out.push({ name: parts.slice(0, 2).join(', ').slice(0, 120), label: parts.join(', '), lat: r.latitude, lon: r.longitude });
    if (out.length >= 5) break;
  }
  return out;
}

// ---------- sunrise / sunset worked out on the phone (fallback: offline for days, or no times in the answer) ----------
// The "sunrise equation" (NOAA-style, about a minute or two off at most). Returns ms, or {polar:'day'|'night'}.
const RAD = Math.PI / 180;
export function sunTimesLocal(lat, lon, y, m, d) {
  const J2000 = Date.UTC(2000, 0, 1, 12);
  const n = Math.round((Date.UTC(y, m, d, 12) - J2000) / 86400000);
  const Jstar = n - lon / 360;
  const M = ((357.5291 + 0.98560028 * Jstar) % 360 + 360) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = ((M + C + 180 + 102.9372) % 360 + 360) % 360;
  const transit = Jstar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDec = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDec) / (Math.cos(lat * RAD) * cosDec);
  if (cosH > 1) return { polar: 'night' };
  if (cosH < -1) return { polar: 'day' };
  const H = Math.acos(cosH) / RAD;
  return { rise: J2000 + (transit - H / 360) * 86400000, set: J2000 + (transit + H / 360) * 86400000 };
}
const noonThere = (lon, y, m, d) => Date.UTC(y, m, d, 12) - lon / 15 * 3600000;   // (within some 17 minutes: enough to tell which day is nearest)

// The sun's day nearest to now: from the weather answer if it covers today, else worked out here.
export function sunNow(city, cached, now = Date.now()) {
  const near = (list) => list.reduce((best, s) => (!best || Math.abs(now - (s.rise + s.set) / 2) < Math.abs(now - (best.rise + best.set) / 2) ? s : best), null);
  if (cached && Array.isArray(cached.sun) && cached.sun.length) {
    const s = near(cached.sun);
    if (s && Math.abs(now - (s.rise + s.set) / 2) < 12 * 3600 * 1000) return s;   // (further from its noon, and it's another day's sun)
  }
  // the day whose noon there is nearest, counted in world time: the same sky whatever clock this phone runs on
  const t = new Date(now), days = [-1, 0, 1].map((k) => [t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + k]);
  const gap = (d) => Math.abs(now - noonThere(city.lon, ...d));
  return sunTimesLocal(city.lat, city.lon, ...days.reduce((best, d) => (gap(d) < gap(best) ? d : best)));
}

// Light outside, from the sun's times: the same five skies the painted window has.
export function phaseFor(now, sun) {
  if (!sun) return null;
  if (sun.polar) return sun.polar === 'day' ? 'day' : 'night';
  const min = 60000;
  if (now < sun.rise - 40 * min) return 'night';
  if (now < sun.rise + 50 * min) return 'dawn';
  if (now < sun.set - 60 * min) return 'day';
  if (now < sun.set + 30 * min) return 'dusk';
  if (now < sun.set + 150 * min) return 'evening';
  return 'night';
}

// ---------- this phone's memory of the last answer ----------
export function readCache(storage, city) {
  if (!city) return null;
  try {
    const v = JSON.parse(storage.getItem(CACHE_KEY) || 'null');
    if (!v || v.lat !== city.lat || v.lon !== city.lon || !Number.isFinite(v.at) || !Number.isInteger(v.code)) return null;
    const sun = Array.isArray(v.sun) ? v.sun.filter((s) => s && Number.isFinite(s.rise) && Number.isFinite(s.set)).slice(0, 7) : [];
    return { code: v.code, at: v.at, sun, tried: Number.isFinite(v.tried) ? v.tried : v.at };
  } catch (e) { return null; }
}
export function writeCache(storage, city, w) {
  try { storage.setItem(CACHE_KEY, JSON.stringify({ lat: city.lat, lon: city.lon, code: w.code, at: w.at, sun: w.sun, tried: w.tried || w.at })); } catch (e) { /* full: the window just keeps today's answer */ }
}
export function clearCache(storage) {
  try { storage.removeItem(CACHE_KEY); } catch (e) { /* nothing to clear */ }
}

// What the window shows now: {phase, cond}. No city -> null (the painted sky, by the clock).
// A remembered answer older than 3 hours no longer sets rain or fog (the painted sky's sun and clouds instead).
export function skyNow(city, cached, now = Date.now()) {
  if (!city) return null;
  const phase = phaseFor(now, sunNow(city, cached, now));
  const fresh = cached && now - cached.at >= -5 * 60000 && now - cached.at < FRESH_MS;
  return { phase, cond: fresh ? conditionFor(cached.code) : '' };
}

// ---------- the network (only ever these two addresses; no cookies, no referrer) ----------
async function getJson(url, timeout = TIMEOUT_MS) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeout) : null;
  try {
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', mode: 'cors', signal: ctl ? ctl.signal : undefined });
    if (!res.ok) throw new Error('weather service said ' + res.status);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}
export function forecastUrl(city) {
  return `${FORECAST_URL}?latitude=${city.lat}&longitude=${city.lon}&current=weather_code&daily=sunrise,sunset&timezone=auto&forecast_days=2`;
}
export async function fetchWeather(city) {
  return parseForecast(await getJson(forecastUrl(city)));
}
export async function searchPlaces(text) {
  const q = String(text || '').trim().slice(0, 80);
  if (!q) return [];
  return parsePlaces(await getJson(`${GEOCODE_URL}?name=${encodeURIComponent(q)}&count=5&language=en&format=json`));
}
