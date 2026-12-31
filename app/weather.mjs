// Real weather for the Civilian phone's weather widget, where the server is: the place its owner set (Settings app on the phone),
// or, until then, a guess from the server's name ("Florida State Roleplay" is Florida) or its country. Places and weather come from
// Open-Meteo (free, no key), looked up here so the page never calls out itself, and kept 15 minutes per server.
// Settings: c.settings.weather = { name, lat, lon }
import { communities } from './db.mjs';
import { gameOf } from './game.mjs';

const GEO = 'https://geocoding-api.open-meteo.com/v1/search', API = 'https://api.open-meteo.com/v1/forecast';
const STATES = ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida', 'Georgia', 'Hawaii', 'Idaho',
  'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri',
  'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon',
  'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia',
  'Wisconsin', 'Wyoming', 'Atlanta', 'Chicago', 'Los Angeles', 'Miami', 'Houston', 'Dallas', 'Phoenix', 'Seattle', 'Boston', 'Detroit', 'Denver', 'Las Vegas',
  'Nashville', 'Orlando', 'Tampa', 'Austin', 'San Diego', 'San Francisco', 'Philadelphia', 'Baltimore', 'New Orleans', 'Toronto', 'London', 'Liverpool', 'New South Wales', 'Queensland', 'Victoria', 'Tasmania', 'Western Australia', 'South Australia', 'Northern Territory',
  'Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide', 'Hobart', 'Darwin', 'Canberra', 'Gold Coast'];
// a state's weather is its biggest or best-known city's; the search finds cities, not states
const CITY = { Florida: 'Orlando', Georgia: 'Atlanta, Georgia', California: 'Los Angeles', Texas: 'Dallas', 'New York': 'New York City', Washington: 'Seattle',
  Virginia: 'Richmond, Virginia', 'West Virginia': 'Charleston, West Virginia', 'North Carolina': 'Charlotte', 'South Carolina': 'Columbia, South Carolina',
  'North Dakota': 'Fargo', 'South Dakota': 'Sioux Falls', 'New Jersey': 'Newark', 'New Hampshire': 'Manchester, New Hampshire', 'New Mexico': 'Albuquerque',
  'Rhode Island': 'Providence', Massachusetts: 'Boston', Pennsylvania: 'Philadelphia', Michigan: 'Detroit', Illinois: 'Chicago', Ohio: 'Columbus, Ohio',
  Tennessee: 'Nashville', Louisiana: 'New Orleans', Nevada: 'Las Vegas', Arizona: 'Phoenix', Colorado: 'Denver', Oregon: 'Portland, Oregon', Minnesota: 'Minneapolis',
  Missouri: 'St. Louis', Maryland: 'Baltimore', Kentucky: 'Louisville', Indiana: 'Indianapolis', Wisconsin: 'Milwaukee', Alabama: 'Birmingham, Alabama',
  Mississippi: 'Jackson, Mississippi', Arkansas: 'Little Rock', Oklahoma: 'Oklahoma City', Kansas: 'Wichita', Nebraska: 'Omaha', Iowa: 'Des Moines', Utah: 'Salt Lake City',
  Idaho: 'Boise', Montana: 'Billings', Wyoming: 'Cheyenne', Alaska: 'Anchorage', Hawaii: 'Honolulu', Maine: 'Portland, Maine', Vermont: 'Burlington, Vermont',
  'New South Wales': 'Sydney', Queensland: 'Brisbane', Victoria: 'Melbourne, Victoria', Tasmania: 'Hobart', 'Western Australia': 'Perth, Western Australia', 'South Australia': 'Adelaide', 'Northern Territory': 'Darwin, Northern Territory',
  Connecticut: 'Hartford', Delaware: 'Wilmington, Delaware' };
const BY_REGION = { us: 'New York City', ca: 'Toronto', uk: 'London', eu: 'Brussels', de: 'Berlin', nl: 'Amsterdam', fr: 'Paris', cz: 'Prague', pl: 'Warsaw',
  au: 'Sydney', nz: 'Auckland', br: 'São Paulo', mx: 'Mexico City', es: 'Madrid', it: 'Rome', se: 'Stockholm', no: 'Oslo', dk: 'Copenhagen', fi: 'Helsinki',
  ie: 'Dublin', pt: 'Lisbon', tr: 'Istanbul', in: 'Mumbai', ph: 'Manila', sg: 'Singapore', jp: 'Tokyo', kr: 'Seoul', za: 'Johannesburg' };
const FAHRENHEIT = new Set(['US', 'LR', 'MM', 'BS', 'BZ', 'KY', 'PW']);

const get = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'Oversite CAD (oversitescad.com)' } });
  if (!r.ok) throw new Error('weather service answered ' + r.status); return r.json(); };
// a place by name: { name, lat, lon, cc } or null
export const find = async q => { q = String(q || '').trim().slice(0, 80); if (!q) return null;
  const [city, ...rest] = q.split(','), want = rest.join(',').trim().toLowerCase();
  const j = await get(`${GEO}?name=${encodeURIComponent(city.trim())}&count=10&language=en&format=json`); const L = j.results || [];
  const r = (want && L.find(x => [x.admin1, x.country, x.country_code].some(v => String(v || '').toLowerCase() === want || String(v || '').toLowerCase().startsWith(want)))) || L[0];
  return r ? { name: [r.name, r.country_code === 'US' ? r.admin1 : r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude, cc: r.country_code } : null; };
const guess = c => { const n = ` ${String(c.name || '')} `; const hit = STATES.filter(s => new RegExp(`[^a-z]${s}[^a-z]`, 'i').test(n)).sort((a, b) => b.length - a.length)[0];
  return hit ? CITY[hit] || hit : BY_REGION[c.settings.profile?.region] || (gameOf(c) === 'era' ? 'Sydney' : 'New York City'); };
const where = async c => { const w = c.settings.weather; if (w && Number.isFinite(w.lat)) return { ...w, set: true };
  const k = 'g:' + guess(c); if (!PLACES.has(k)) PLACES.set(k, await find(guess(c))); const p = PLACES.get(k); return p ? { ...p, set: false } : null; };
const PLACES = new Map(), CACHE = new Map();

// the weather now where the server is: { place, set, temp, unit, code, day, hi, lo, text }
export const now = async c => { const p = await where(c); if (!p) return { error: 'No place for the weather yet.' };
  const key = `${c.id}:${p.lat},${p.lon}`, hit = CACHE.get(key); if (hit && Date.now() - hit.at < 15 * 60000) return hit.v;
  const f = FAHRENHEIT.has(p.cc), j = await get(`${API}?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1${f ? '&temperature_unit=fahrenheit' : ''}`);
  const v = { place: p.name.split(',')[0], full: p.name, set: p.set, temp: Math.round(j.current?.temperature_2m), unit: f ? 'F' : 'C', code: j.current?.weather_code ?? 0, day: !!j.current?.is_day,
    hi: Math.round(j.daily?.temperature_2m_max?.[0]), lo: Math.round(j.daily?.temperature_2m_min?.[0]), text: TEXT(j.current?.weather_code ?? 0) };
  CACHE.set(key, { at: Date.now(), v }); return v; };
// the whole forecast for the phone's Weather app: now, the next day by the hour and ten days, in the server's own time zone
// the next thing worth knowing about in the coming week: a storm, heavy rain or snow, ice or strong wind first (bad), else plain rain or snow
const NAMED = (c, gust) => c >= 96 ? [gust >= 88 ? 'Severe thunderstorm with hail' : 'Thunderstorm with hail', 1] : c === 95 ? [gust >= 88 ? 'Severe thunderstorm' : 'Thunderstorm', 1] : c === 66 || c === 67 || c === 56 || c === 57 ? ['Freezing rain', 1] : c === 65 || c === 82 ? ['Heavy rain', 1] : c === 75 || c === 86 ? ['Heavy snow', 1] : gust >= 75 ? ['Strong wind', 1, 1] : c >= 71 && c <= 77 || c === 85 ? ['Snow', 0] : c >= 61 ? ['Rain', 0] : null;
export const spell = (H, at, f) => { const T = H.time || [], k = f ? 1.609 : 1; let hit = null; for (let i = at; i < Math.min(T.length, at + 160); i++) { const pop = H.precipitation_probability?.[i] ?? 0, g = (H.wind_gusts_10m?.[i] || 0) * k, n = NAMED(H.weather_code?.[i] ?? 0, g); if (!n || (!n[2] && pop < 40)) continue; if (n[1]) { hit = [i, n]; break; } hit ||= [i, n]; }
  if (!hit) return null; const [i, n] = hit; let e = i; while (e + 1 < T.length && e - i < 23 && (x => x && x[1] === n[1])(NAMED(H.weather_code?.[e + 1] ?? 0, (H.wind_gusts_10m?.[e + 1] || 0) * k))) e++; const top = L => Math.round(Math.max(0, ...(L || []).slice(i, e + 1).map(v => +v || 0))); return { t: T[i], code: H.weather_code[i], name: n[0], bad: !!n[1], ...(n[2] ? { wind: true } : {}), len: e - i + 1, gust: top(H.wind_gusts_10m), pop: n[2] ? 0 : top(H.precipitation_probability) }; };
export const full = async c => { const p = await where(c); if (!p) return { error: 'No place for the weather yet.' }; const key = `g:${c.id}:${p.lat},${p.lon}`, hit = CACHE.get(key); if (hit && Date.now() - hit.at < 15 * 60000) return hit.v;
  const f = FAHRENHEIT.has(p.cc), j = await get(`${API}?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code,is_day,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,surface_pressure,precipitation&hourly=temperature_2m,weather_code,is_day,precipitation_probability,uv_index,visibility,dew_point_2m,wind_gusts_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max&timezone=auto&forecast_days=10${f ? '&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch' : ''}`);
  const C = j.current || {}, H = j.hourly || {}, D = j.daily || {}, r = Math.round, at = Math.max(0, (H.time || []).findIndex(t => t.slice(0, 13) === String(C.time).slice(0, 13)));
  const v = { place: p.name.split(',')[0], full: p.name, set: p.set, unit: f ? 'F' : 'C', temp: r(C.temperature_2m), code: C.weather_code ?? 0, day: !!C.is_day, text: TEXT(C.weather_code ?? 0), feels: r(C.apparent_temperature), hum: r(C.relative_humidity_2m), wind: r(C.wind_speed_10m), dir: r(C.wind_direction_10m), gust: r(C.wind_gusts_10m), wu: f ? 'mph' : 'km/h', press: r(C.surface_pressure), rain: C.precipitation ?? 0, ru: f ? 'in' : 'mm', time: C.time, next: spell(H, at, f),
    uv: r(H.uv_index?.[at] ?? 0), vis: H.visibility?.[at] ?? null, dew: r(H.dew_point_2m?.[at] ?? 0), hours: (H.time || []).slice(at, at + 25).map((t, i) => ({ t, temp: r(H.temperature_2m[at + i]), code: H.weather_code[at + i], day: !!H.is_day[at + i], pop: H.precipitation_probability?.[at + i] ?? 0 })),
    days: (D.time || []).map((t, i) => ({ t, code: D.weather_code[i], hi: r(D.temperature_2m_max[i]), lo: r(D.temperature_2m_min[i]), pop: D.precipitation_probability_max?.[i] ?? 0, rise: D.sunrise[i], down: D.sunset[i] })) };
  CACHE.set(key, { at: Date.now(), v }); return v; };
// the owner sets where the server is (empty: back to the guess)
export const setPlace = async (c, q) => { const st = communities.byId(c.id).settings;
  if (!String(q || '').trim()) { delete st.weather; communities.saveSettings(c.id, st); c.settings.weather = undefined; return { ok: true }; }
  const p = await find(q); if (!p) return { error: `Couldn't find "${String(q).slice(0, 40)}". Try a city, like "Miami" or "Atlanta, Georgia".` };
  st.weather = p; communities.saveSettings(c.id, st); c.settings.weather = p; return { ok: true }; };
// WMO weather codes, in words
const TEXT = c => c === 0 ? 'Clear' : c <= 2 ? 'Partly Cloudy' : c === 3 ? 'Cloudy' : c <= 48 ? 'Foggy' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow'
  : c <= 82 ? 'Showers' : c <= 86 ? 'Snow Showers' : 'Thunderstorms';
