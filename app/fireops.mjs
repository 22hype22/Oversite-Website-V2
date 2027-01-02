// The fire department's own working data, behind the laptop's fire CAD (preview/deskfd.js). A call gets an incident the first time a crew's
// screen sees it: its number (FD-2027-000184, counted per server and year), talkgroup, commander, hazards, command roles, crew assignments,
// headcount (PAR), benchmarks, rehab, resource requests and a timestamped log. Next to that: messages between crews and dispatch, and the
// department's records, all kept in one table and described by KINDS, which is also what the forms on the screen are drawn from.
// Places are on the CAD's own 2000-wide map. Who may use it is decided in server.mjs: the fire team in game, and staff.
import { db, now } from './db.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS fire_inc (id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, key TEXT NOT NULL, num TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE (community_id, key), UNIQUE (community_id, num));
CREATE INDEX IF NOT EXISTS fire_inc_c ON fire_inc (community_id, updated);
CREATE TABLE IF NOT EXISTS fire_msgs (id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, at INTEGER NOT NULL, by_user INTEGER, by TEXT NOT NULL, unit TEXT NOT NULL DEFAULT '', dest TEXT NOT NULL, text TEXT NOT NULL, alert INTEGER NOT NULL DEFAULT 0, acks TEXT NOT NULL DEFAULT '{}');
CREATE INDEX IF NOT EXISTS fire_msgs_c ON fire_msgs (community_id, id);
CREATE TABLE IF NOT EXISTS fire_recs (id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, kind TEXT NOT NULL, data TEXT NOT NULL, by_user INTEGER, by TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS fire_recs_c ON fire_recs (community_id, kind);`);
const S = new Map(), q = sql => S.get(sql) || S.set(sql, db.prepare(sql)).get(sql);
const T = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f<>]/g, '').trim().slice(0, n), L = (v, n) => T(v, n).replace(/\s+/g, ' ');

export const TYPES = [['E', 'Engine'], ['L', 'Ladder'], ['T', 'Truck'], ['R', 'Rescue'], ['M', 'Medic'], ['A', 'Ambulance'], ['BC', 'Battalion Chief'], ['DC', 'District Chief'], ['TN', 'Tender'], ['BR', 'Brush Unit'], ['HM', 'Hazardous Materials Unit'], ['SQ', 'Squad'], ['U', 'Utility Vehicle']];
export const ROLES = [['ic', 'Incident Commander'], ['safety', 'Safety Officer'], ['ops', 'Operations'], ['plan', 'Planning'], ['log', 'Logistics'], ['med', 'Medical Group'], ['pio', 'Public Information']];
export const TASKS = ['Fire attack', 'Search and rescue', 'Ventilation', 'Water supply', 'Exposure protection', 'Rapid intervention', 'Patient care', 'Extrication', 'Overhaul', 'Traffic control'];
export const BENCH = ['Size-up complete', 'Water on the fire', 'Primary search complete', 'Secondary search complete', 'Fire under control', 'Fire out', 'Patient contact', 'Extrication complete', 'Loss stopped', 'Command terminated'];
// a field: [key, label, kind, options]. text and long are typed, pick is one of the options, point and area are put on the map
const APP = ['app', 'Apparatus', 'text'];
export const KINDS = {
  apparatus: { one: 'Apparatus', f: [['type', 'Type', 'pick', TYPES.map(t => t[0])], ['num', 'Number', 'text'], ['station', 'Station', 'text'], ['state', 'Availability', 'pick', ['In service', 'Reserve', 'Out of service']], ['seats', 'Seats', 'text'], ['notes', 'Notes', 'long']], need: ['type', 'num'] },
  station: { one: 'Station', map: 1, f: [['name', 'Name', 'text'], ['address', 'Address', 'text'], ['at', 'Place', 'point']], need: ['name', 'at'] },
  hydrant: { one: 'Hydrant', map: 1, f: [['name', 'Name', 'text'], ['source', 'Source', 'pick', ['Hydrant', 'Water tank', 'Drafting site', 'Standpipe']], ['state', 'Condition', 'pick', ['Working', 'Low pressure', 'Out of service']], ['flow', 'Flow in GPM', 'text'], ['tested', 'Last tested', 'text'], ['notes', 'Notes', 'long'], ['at', 'Place', 'point']], need: ['name', 'at'] },
  closure: { one: 'Road closure', map: 1, f: [['name', 'Road', 'text'], ['why', 'Reason', 'text'], ['at', 'Place', 'point']], need: ['name', 'at'] },
  staging: { one: 'Staging area', map: 1, f: [['name', 'Name', 'text'], ['notes', 'Notes', 'text'], ['at', 'Place', 'point']], need: ['name', 'at'] },
  mutual: { one: 'Mutual aid', map: 1, f: [['name', 'Department', 'text'], ['units', 'What they can send', 'text'], ['contact', 'How to reach them', 'text'], ['at', 'Place', 'point']], need: ['name', 'at'] },
  hazloc: { one: 'Hazardous material', map: 1, f: [['name', 'Site', 'text'], ['material', 'Material', 'text'], ['un', 'UN number', 'text'], ['notes', 'What to know', 'long'], ['at', 'Place', 'point']], need: ['name', 'at'] },
  boundary: { one: 'Jurisdiction', map: 1, f: [['name', 'Department', 'text'], ['area', 'Outline', 'area']], need: ['name', 'area'] },
  invest: { one: 'Fire investigation', f: [['inc', 'Incident number', 'text'], ['place', 'Location', 'text'], ['cause', 'Cause', 'pick', ['Undetermined', 'Accidental', 'Electrical', 'Cooking', 'Vehicle', 'Natural', 'Arson']], ['state', 'State', 'pick', ['Open', 'Closed']], ['origin', 'Where it started', 'text'], ['find', 'Findings', 'long']], need: ['place'] },
  property: { one: 'Property', f: [['name', 'Name', 'text'], ['address', 'Address', 'text'], ['owner', 'Owner', 'text'], ['use', 'Used as', 'pick', ['Home', 'Apartments', 'Shop', 'Office', 'Industrial', 'School', 'Medical', 'Other']], ['floors', 'Floors', 'text'], ['sprinkler', 'Sprinklers', 'pick', ['None', 'Partial', 'Full']], ['notes', 'Notes', 'long']], need: ['name'] },
  inspect: { one: 'Fire inspection', f: [['name', 'Property', 'text'], ['result', 'Result', 'pick', ['Passed', 'Violations', 'Failed']], ['date', 'Date', 'text'], ['next', 'Check again by', 'text'], ['viol', 'Violations', 'long']], need: ['name'] },
  maint: { one: 'Apparatus record', f: [APP, ['what', 'Kind', 'pick', ['Maintenance', 'Repair', 'Equipment', 'Fuel', 'Damage']], ['date', 'Date', 'text'], ['notes', 'What was done', 'long']], need: ['app', 'notes'] },
  notice: { one: 'Announcement', staff: 1, f: [['name', 'Headline', 'text'], ['text', 'What everyone should know', 'long']], need: ['name'] },   // on the home page, written by staff
  neris: { one: 'NERIS report', f: [['inc', 'Incident number', 'text'], ['type', 'Incident type', 'pick', ['Fire', 'Medical', 'Rescue', 'Hazardous situation', 'Public service', 'False alarm']], ['place', 'Location', 'text'], ['aid', 'Mutual aid', 'pick', ['None', 'Given', 'Received']], ['crew', 'Apparatus and crew', 'text'], ['civ', 'Civilian injuries', 'text'], ['ffs', 'Firefighter injuries', 'text'], ['loss', 'Property loss', 'text'], ['acts', 'Actions taken', 'long'], ['state', 'State', 'pick', ['Draft', 'Complete']]], need: ['place'] } };

// ── incidents ──
const inc = r => r && ({ key: r.key, num: r.num, at: r.created, tg: '', hazards: '', narr: '', postal: '', cross: '', caller: '', roles: {}, tasks: {}, bench: {}, acks: {}, par: null, rehab: [], need: [], log: [], ...JSON.parse(r.data) });
export const get = (cid, key) => inc(q('SELECT * FROM fire_inc WHERE community_id = ? AND key = ?').get(cid, String(key || '')));
/** the incident of a call that's on file, numbered the first time it's asked for */
export const ensure = (cid, key) => { const had = get(cid, key); if (had) return had; const c = q('SELECT * FROM call_log WHERE community_id = ? AND key = ?').get(cid, String(key || '')); if (!c) return null;
  const t = now(), pre = `FD-${new Date(t).getUTCFullYear()}-`, top = q('SELECT num FROM fire_inc WHERE community_id = ? AND num LIKE ? ORDER BY num DESC LIMIT 1').get(cid, pre + '%'), num = pre + String((top ? +top.num.slice(pre.length) || 0 : 0) + 1).padStart(6, '0');
  q('INSERT INTO fire_inc (community_id, key, num, data, created, updated) VALUES (?, ?, ?, ?, ?, ?)').run(cid, c.key, num, JSON.stringify({ tg: 'FIRE OPS 1', narr: '', caller: c.caller && c.caller !== '0' ? c.caller : '' }), t, t); return get(cid, key); };
const keep = (cid, x) => { const { key, num, at, ...d } = x; d.log = d.log.slice(-200); q('UPDATE fire_inc SET data = ?, updated = ? WHERE community_id = ? AND key = ?').run(JSON.stringify(d), now(), cid, key); return { ok: true, inc: x }; };
const SET = { tg: ['Talkgroup', 30], hazards: ['Known hazards', 300], narr: ['Narrative', 600], postal: ['Postal', 12], cross: ['Cross streets', 90], caller: ['Reporting party', 60] };
/** one change to an incident. by = { id, name, unit } */
export const act = (cid, what, j, by) => { const x = ensure(cid, j.key); if (!x) return { error: 'That call isn’t on file yet. Try again in a moment.' }; const t = now(), me = by.unit || by.name, log = s => x.log.push({ at: t, by: me, text: L(s, 300) }), has = (L0, k) => L0.some(r => (Array.isArray(r) ? r[0] : r) === k);
  if (what === 'open') return { ok: true, inc: x };
  if (what === 'set') { const k = String(j.k || ''), f = SET[k]; if (!f) return { error: 'Unknown field.' }; const v = T(j.v, f[1]); if (v === x[k]) return { ok: true, inc: x }; x[k] = v; if (!j.quiet) log(v ? `${f[0]}: ${v}` : `${f[0]} cleared`); }
  else if (what === 'role') { const r = ROLES.find(r => r[0] === j.role); if (!r) return { error: 'Unknown role.' }; const v = L(j.name, 40); if (v) { x.roles[r[0]] = v; log(`${v} is ${r[1]}`); } else { if (x.roles[r[0]]) log(`${r[1]} is open again`); delete x.roles[r[0]]; } }
  else if (what === 'task') { const u = L(j.unit, 40); if (!u || (j.task && !TASKS.includes(j.task))) return { error: 'Pick a unit and a job.' }; if (j.task) { x.tasks[u] = j.task; log(`${u} assigned to ${j.task.toLowerCase()}`); } else { delete x.tasks[u]; log(`${u} has no job now`); } if (Object.keys(x.tasks).length > 40) return { error: 'That’s too many units.' }; }
  else if (what === 'bench') { if (!has(BENCH, j.b)) return { error: 'Unknown milestone.' }; if (x.bench[j.b]) { delete x.bench[j.b]; log(`${j.b} taken back`); } else { x.bench[j.b] = { at: t, by: me }; log(j.b); } }
  else if (what === 'par') { const U = (Array.isArray(j.units) ? j.units : []).map(u => L(u, 40)).filter(Boolean).slice(0, 30); if (!U.length) return { error: 'No units are on this incident yet.' }; x.par = { at: t, by: me, units: U, got: {} }; log('Headcount started'); }
  else if (what === 'parok') { const u = L(j.unit, 40); if (!x.par?.units.includes(u)) return { error: 'That unit isn’t part of this headcount.' }; x.par.got[u] = { at: t, n: Math.max(0, Math.min(20, Math.round(+j.n || 0))), by: me }; log(`${u} accounted for, ${x.par.got[u].n} ${x.par.got[u].n === 1 ? 'person' : 'people'}`); if (x.par.units.every(k => x.par.got[k])) log('Headcount complete, everyone accounted for'); }
  else if (what === 'rehab') { const n = L(j.name, 40), on = x.rehab.find(r => r.name === n && !r.out); if (!n) return { error: 'Pick who is going to rehab.' }; if (on) { on.out = t; log(`${n} released from rehab`); } else { if (x.rehab.length >= 60) return { error: 'The rehab list is full.' }; x.rehab.push({ name: n, in: t }); log(`${n} in rehab`); } }
  else if (what === 'need') { if (j.id) { const r = x.need.find(r => r.id === +j.id); if (!r) return { error: 'That request is gone.' }; r.done = r.done ? 0 : t; log(`${r.what} ${r.done ? 'arrived' : 'still needed'}`); } else { const w = L(j.what, 60); if (!w) return { error: 'Say what you need.' }; if (x.need.length >= 40) return { error: 'That’s a lot of requests. Close some first.' }; x.need.push({ id: (x.need.at(-1)?.id || 0) + 1, what: w, at: t, by: me }); log(`Requested ${w}`); return { ...keep(cid, x), note: `Requesting ${w}` }; } }
  else if (what === 'ack') { const u = by.unit || by.name; if (!x.acks[u]) { x.acks[u] = t; log('Assignment acknowledged'); } }
  else if (what === 'log') { const s = L(j.text, 300); if (!s) return { error: 'Write something first.' }; log(s); }
  else if (what === 'mayday') { x.mayday = { at: t, by: me }; log(`MAYDAY, ${me}`); }
  else return { error: 'Not found.' };
  return keep(cid, x); };

// ── messages ── dest: 'all', 'dispatch', 'unit:<name>' or 'inc:<call key>'
const msg = r => ({ id: r.id, at: r.at, by: r.by, unit: r.unit, to: r.dest, text: r.text, alert: !!r.alert, acks: JSON.parse(r.acks), mine: r.by_user });
export const sees = (m, uid, unit, staff) => staff || !m.to.startsWith('unit:') || m.mine === uid || (!!unit && (m.to === 'unit:' + unit || m.unit === unit));
export const messages = (cid, by, staff) => q('SELECT * FROM fire_msgs WHERE community_id = ? AND at > ? ORDER BY id DESC LIMIT 150').all(cid, now() - 7 * 864e5).map(msg).filter(m => sees(m, by.id, by.unit, staff)).map(m => ({ ...m, mine: m.mine === by.id })).reverse();
const RATE = new Map();
export const send = (cid, j, by) => { const text = T(j.text, 400), to = String(j.to || ''); if (!text) return { error: 'Write a message first.' }; if (!/^(all|dispatch|unit:[^<>\u0000-\u001f]{1,40}|inc:[\w .:@#-]{1,120})$/.test(to)) return { error: 'Pick who it’s for.' };
  const t = now(), R = (RATE.get(by.id) || []).filter(x => t - x < 20000); if (R.length >= 8) return { error: 'Slow down a little, then send it again.' }; RATE.set(by.id, [...R, t]); if (RATE.size > 5000) RATE.clear();
  const id = q('INSERT INTO fire_msgs (community_id, at, by_user, by, unit, dest, text, alert) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(cid, t, by.id, by.name, by.unit || '', to, text, j.alert ? 1 : 0).lastInsertRowid;
  q('DELETE FROM fire_msgs WHERE community_id = ? AND id < (SELECT min(id) FROM (SELECT id FROM fire_msgs WHERE community_id = ? ORDER BY id DESC LIMIT 600))').run(cid, cid); return { ok: true, id: Number(id), to, text }; };
export const ackMsg = (cid, id, by, staff) => { const r = q('SELECT * FROM fire_msgs WHERE community_id = ? AND id = ?').get(cid, +id || 0); if (!r || !sees(msg(r), by.id, by.unit, staff)) return { error: 'That message is gone.' }; const A = JSON.parse(r.acks), u = by.unit || by.name; if (!A[u] && Object.keys(A).length < 60) { A[u] = now(); q('UPDATE fire_msgs SET acks = ? WHERE id = ?').run(JSON.stringify(A), r.id); } return { ok: true }; };
/** what dispatch on the website sees: messages to them, and their own answers */
export const desk = cid => q("SELECT * FROM fire_msgs WHERE community_id = ? AND at > ? AND (dest = 'dispatch' OR unit = 'Dispatch') ORDER BY id DESC LIMIT 30").all(cid, now() - 6 * 3600000).map(r => ({ ...msg(r), mine: undefined })).reverse();

// ── records ──
const MAXREC = { apparatus: 120, hydrant: 400 }, n1 = v => Math.round(Math.max(-700, Math.min(2700, +v || 0)) * 10) / 10, P = p => Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(+v)) ? p.map(n1) : null;
const rec = r => ({ id: r.id, ...JSON.parse(r.data), _by: r.by, _at: r.updated, _u: r.by_user });
export const records = (cid, uid, staff) => { const R = Object.fromEntries(Object.keys(KINDS).map(k => [k, []])); for (const r of q('SELECT * FROM fire_recs WHERE community_id = ? ORDER BY id DESC').all(cid)) if (R[r.kind]) { const x = rec(r); x.may = staff || (!KINDS[r.kind].staff && x._u === uid); delete x._u; R[r.kind].push(x); } return R; };
export const saveRec = (cid, j, by, staff) => { const K = Object.hasOwn(KINDS, j.kind) && KINDS[j.kind]; if (!K) return { error: 'Unknown record.' }; if (K.staff && !staff) return { error: 'Only staff can write announcements.' }; const d = {}, i = j.data || {};
  for (const [k, label, type, opt] of K.f) { if (type === 'point') d[k] = P(i[k]); else if (type === 'area') { const A = (Array.isArray(i[k]) ? i[k] : []).map(P).filter(Boolean).slice(0, 80); d[k] = A.length >= 3 ? A : null; } else if (type === 'pick') d[k] = opt.includes(i[k]) ? i[k] : opt[0]; else d[k] = type === 'long' ? T(i[k], 2000) : L(i[k], 90);
    if (K.need.includes(k) && !d[k]) return { error: type === 'point' ? 'Press the map to put it in its place.' : type === 'area' ? 'Press at least three corners on the map.' : `Fill in ${label.toLowerCase()} first.` }; }
  const t = now(); if (j.id) { const r = q('SELECT id FROM fire_recs WHERE community_id = ? AND id = ? AND kind = ?').get(cid, +j.id, j.kind); if (!r) return { error: 'That record is gone.' }; q('UPDATE fire_recs SET data = ?, updated = ? WHERE id = ?').run(JSON.stringify(d), t, r.id); return { ok: true, id: r.id }; }
  if (q('SELECT count(*) n FROM fire_recs WHERE community_id = ? AND kind = ?').get(cid, j.kind).n >= (MAXREC[j.kind] || 300)) return { error: 'That list is full. Delete some old ones first.' };
  return { ok: true, id: Number(q('INSERT INTO fire_recs (community_id, kind, data, by_user, by, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?)').run(cid, j.kind, JSON.stringify(d), by.id, by.name, t, t).lastInsertRowid) }; };
export const dropRec = (cid, id, by, staff) => { const r = q('SELECT * FROM fire_recs WHERE community_id = ? AND id = ?').get(cid, +id || 0); if (!r) return { ok: true }; if (!staff && (r.by_user !== by.id || KINDS[r.kind]?.staff)) return { error: 'Only the person who made it, or staff, can delete it.' }; q('DELETE FROM fire_recs WHERE id = ?').run(r.id); return { ok: true }; };

/** everything one screen needs */
export const view = (cid, by, staff) => ({ inc: Object.fromEntries(q('SELECT i.* FROM fire_inc i JOIN call_log c ON c.community_id = i.community_id AND c.key = i.key WHERE i.community_id = ? AND (c.cleared IS NULL OR c.cleared > ?) ORDER BY i.id DESC LIMIT 60').all(cid, now() - 3600000).map(r => [r.key, inc(r)])),
  nums: Object.fromEntries(q('SELECT key, num FROM fire_inc WHERE community_id = ? ORDER BY id DESC LIMIT 300').all(cid).map(r => [r.key, r.num])), recs: records(cid, by.id, staff), msgs: messages(cid, by, staff), unit: by.unit || '', staff });
export const words = { types: TYPES, roles: ROLES, tasks: TASKS, bench: BENCH, kinds: KINDS };
/** a unit's status changed: written on the log of the incident it's on. states = the server's call states */
export const status = (cid, unit, label, states) => { for (const [key, s] of Object.entries(states || {})) { if (![s.unit, ...(s.more || []).map(m => m.name)].includes(unit)) continue; const x = get(cid, key); if (!x || q('SELECT cleared FROM call_log WHERE community_id = ? AND key = ?').get(cid, key)?.cleared) continue; const text = `${unit} ${label.toLowerCase()}`; if (x.log.findLast(l => l.st && l.u === unit)?.text === text) return false; x.log.push({ at: now(), by: unit, u: unit, st: 1, text }); keep(cid, x); return true; } return false; };
