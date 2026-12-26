// Redgum's postals (Emergency Response Australia). ERA publishes no list of them, but every player it reports comes with the postal
// they are at, so the CAD learns where each one is as people play: one table for every ERA server, since they all share the map.
// Until enough are known, places on Redgum's roads stand in. Points are in studs, the way ERA reports them.
import { db, now, communities } from './db.mjs';
import { gameOf, ERA_CAL } from './game.mjs';
db.exec('CREATE TABLE IF NOT EXISTS era_postals (code TEXT PRIMARY KEY, x REAL NOT NULL, z REAL NOT NULL, n INTEGER NOT NULL DEFAULT 1, street TEXT, seen INTEGER NOT NULL)');
const q = s => db.prepare(s);
export const isEra = cid => gameOf(communities.byId(cid)) === 'era';
let L = null;
const list = () => L ||= q('SELECT code, x, z, n, street FROM era_postals').all();
// a snapshot's players: each postal sits at the average of where people have stood in it (the last 40 or so sightings count most)
export const learn = players => { for (const p of players || []) { const P = p.Location, code = String(P?.PostalCode ?? '').trim(), x = +P?.LocationX, z = +P?.LocationZ;
    if (!/^\d{1,5}$/.test(code) || !Number.isFinite(x) || !Number.isFinite(z) || (!x && !z)) continue;
    const o = list().find(r => r.code === code), n = Math.min(40, (o?.n || 0) + 1), v = { code, x: o ? o.x + (x - o.x) / n : x, z: o ? o.z + (z - o.z) / n : z, n, street: String(P.StreetName || o?.street || '').slice(0, 60) };
    q('INSERT INTO era_postals (code, x, z, n, street, seen) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(code) DO UPDATE SET x = excluded.x, z = excluded.z, n = excluded.n, street = excluded.street, seen = excluded.seen').run(code, v.x, v.z, v.n, v.street, now());
    if (o) Object.assign(o, v); else L.push(v); } };
// "near postal 146", or nothing when no postal is known around there: better no postal than a wrong one
export const nearPostal = (x, z) => { let best = '', d = 260; for (const r of list()) { const e = Math.hypot(r.x - x, r.z - z); if (e < d) { d = e; best = r.code; } } return best ? 'near postal ' + best : ''; };
export const postal = code => list().find(r => r.code === String(code)) || null;
export const postals = () => Object.fromEntries(list().map(r => [r.code, [Math.round(r.x), Math.round(r.z)]]));
export const toWorld = (x, z) => [x * ERA_CAL.a + ERA_CAL.bx, z * ERA_CAL.a + ERA_CAL.bz];
// where civilian jobs can send someone: the known postals, or these junctions on the map picture until there are enough
const ROADS = [[861, 936, 'The roundabout'], [1040, 668, 'North end of town'], [1256, 668, 'North-east corner of town'], [1040, 1389, 'South end of town'], [1256, 1389, 'South-east corner of town'], [1040, 1076, 'Town centre'],
  [1256, 1076, 'East side of town'], [1040, 1227, 'Town centre, south'], [1256, 1227, 'East side of town, south'], [861, 1389, 'Southern road'], [861, 668, 'Northern road'], [521, 668, 'North-west junction'], [521, 937, 'Farm houses'],
  [521, 1227, 'South-west junction'], [326, 885, 'Between the fields'], [85, 995, 'Western coast road'], [326, 1227, 'Bottom of the fields'], [682, 807, 'Industrial estate'], [1325, 901, 'Northern cul-de-sac'],
  [1325, 1228, 'Southern cul-de-sac'], [1734, 1030, 'Eastern coast road'], [715, 1077, 'Farm lane'], [1574, 1292, 'Southern bush road'], [1530, 706, 'Northern bush road']]
  .map(([x, y, label]) => ({ x: Math.round((x - ERA_CAL.bx) / ERA_CAL.a), z: Math.round((y - ERA_CAL.bz) / ERA_CAL.a), label }));
export const spots = () => { const P = list(); return P.length >= 15 ? P.map(r => ({ x: Math.round(r.x), z: Math.round(r.z), label: 'Postal ' + r.code })) : ROADS; };
