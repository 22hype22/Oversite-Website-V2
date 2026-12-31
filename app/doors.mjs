// The front door of a home (the overlay phone's Homes app, preview/phone-homes.js): locked or not, a schedule that locks and opens it by
// itself, who else has a key, a code visitors can type, and who came to the door. A door belongs to whoever lives there: when someone else
// moves in, its keys, code and visits start empty. Who owns a home, rent and loans stay in app/civ.mjs.
import { db, members, now } from './db.mjs';
import { who, often, tellIn } from './civphone.mjs';
import { T } from './civ.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS civ_doors (prop_id INTEGER PRIMARY KEY REFERENCES civ_props(id) ON DELETE CASCADE, owner_id INTEGER NOT NULL, locked INTEGER NOT NULL DEFAULT 1, moved INTEGER NOT NULL DEFAULT 0,
  auto INTEGER NOT NULL DEFAULT 0, from_m INTEGER NOT NULL DEFAULT 1200, to_m INTEGER NOT NULL DEFAULT 420, tz TEXT NOT NULL DEFAULT '', code TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS civ_keys (prop_id INTEGER NOT NULL REFERENCES civ_props(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (prop_id, user_id));
CREATE INDEX IF NOT EXISTS civ_keys_u ON civ_keys (user_id);
CREATE TABLE IF NOT EXISTS civ_doorlog (id INTEGER PRIMARY KEY, prop_id INTEGER NOT NULL REFERENCES civ_props(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, what TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS civ_doorlog_p ON civ_doorlog (prop_id, id);`);
const q = sql => db.prepare(sql), MAX_KEYS = 8;

const door = p => { const d = q('SELECT * FROM civ_doors WHERE prop_id = ?').get(p.id); if (d && d.owner_id === p.owner_id) return d;
  q('DELETE FROM civ_keys WHERE prop_id = ?').run(p.id); q('DELETE FROM civ_doorlog WHERE prop_id = ?').run(p.id); q('INSERT OR REPLACE INTO civ_doors (prop_id, owner_id, moved) VALUES (?, ?, ?)').run(p.id, p.owner_id, now());
  return q('SELECT * FROM civ_doors WHERE prop_id = ?').get(p.id); };
// minutes into the day where the owner is
const zone = z => { try { new Intl.DateTimeFormat('en-GB', { timeZone: z }); return z; } catch (e) { return ''; } };
const mins = (t, tz) => { const [h, m] = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz || 'UTC' }).format(t).split(':'); return +h * 60 + +m; };
// what the schedule last did: locked it (at "from") or opened it (at "to"), and when
const turn = (d, t) => { const m = mins(t, d.tz), a = (m - d.from_m + 1440) % 1440, b = (m - d.to_m + 1440) % 1440; return a < b ? [1, t - t % 60000 - a * 60000] : [0, t - t % 60000 - b * 60000]; };
const shut = d => { if (!d.auto || d.from_m === d.to_m) return !!d.locked; const [l, at] = turn(d, now()); return at > d.moved ? !!l : !!d.locked; };
const keysOf = id => q('SELECT user_id FROM civ_keys WHERE prop_id = ? ORDER BY at').all(id).map(k => k.user_id), log = (id, uid, what) => { q('INSERT INTO civ_doorlog (prop_id, user_id, what, at) VALUES (?, ?, ?, ?)').run(id, uid, what, now());
  q('DELETE FROM civ_doorlog WHERE prop_id = ? AND id <= (SELECT id FROM civ_doorlog WHERE prop_id = ? ORDER BY id DESC LIMIT 1 OFFSET 60)').run(id, id); };
const base = p => ({ id: p.id, name: p.name, kind: p.kind, address: p.address }), pub = d => ({ locked: shut(d), auto: !!d.auto, from: d.from_m, to: d.to_m });
// everyone with a key hears about it, except whoever did it
const tell = (p, uid, what, all) => { for (const u of new Set([p.owner_id, ...(all ? keysOf(p.id) : [])])) if (u !== uid) tellIn(p.community_id, u, 'door', { id: p.id, home: p.name, who: who(uid), what }); };

// added to the Civilian side's answer: the doors of your homes, and the homes someone gave you a key to
export const state = (c, user) => { const doors = {}; for (const p of q('SELECT * FROM civ_props WHERE community_id = ? AND owner_id = ?').all(c.id, user.id)) { const d = door(p);
    doors[p.id] = { ...pub(d), code: d.code, keys: keysOf(p.id).map(who), log: q('SELECT user_id, what, at FROM civ_doorlog WHERE prop_id = ? ORDER BY id DESC LIMIT 40').all(p.id).map(r => ({ who: who(r.user_id), what: r.what, at: r.at })) }; }
  const shared = q('SELECT p.* FROM civ_keys k JOIN civ_props p ON p.id = k.prop_id WHERE k.user_id = ? AND p.community_id = ? AND p.owner_id IS NOT NULL ORDER BY k.at').all(user.id, c.id).map(p => { const d = door(p); return keysOf(p.id).includes(user.id) ? { ...base(p), owner: who(p.owner_id), door: pub(d) } : null; }).filter(Boolean);
  return { doors, shared }; };

export const act = (c, user, j) => {
  // someone else's door: look one up by its name or address, see it, knock, or type the code
  if (j.do === 'find') { const s = T(j.q, 60).toLowerCase(), L = q('SELECT * FROM civ_props WHERE community_id = ? AND owner_id IS NOT NULL AND owner_id <> ? ORDER BY name LIMIT 300').all(c.id, user.id);
    return { found: L.filter(p => !s || `${p.name} ${p.address} ${p.kind}`.toLowerCase().includes(s)).slice(0, 40).map(base) }; }
  const p = q('SELECT * FROM civ_props WHERE community_id = ? AND id = ?').get(c.id, +j.id || 0); if (!p || !p.owner_id) return { error: 'Nobody lives there.' };
  const d = door(p), mine = p.owner_id === user.id, key = mine || keysOf(p.id).includes(user.id), set = l => q('UPDATE civ_doors SET locked = ?, moved = ? WHERE prop_id = ?').run(l ? 1 : 0, now(), p.id);
  if (j.do === 'look') return { found: { ...base(p), locked: shut(d), code: !!d.code } };
  if (j.do === 'knock') { if (key) return { error: 'You have a key to this door.' }; if (often(`knock${user.id}:${p.id}`, 3, 60000)) return { error: 'They heard you. Give them a minute.' }; log(p.id, user.id, 'knock'); tell(p, user.id, 'knock', true); return { ok: true }; }
  if (j.do === 'try') { if (!d.code) return { error: 'This door has no code. Knock instead.' }; const k = `door${user.id}:${p.id}`; if (often(k, 5, 600000)) return { error: 'Too many tries. Wait ten minutes.' };
    if (String(j.code || '') !== d.code) { log(p.id, user.id, 'wrong'); tell(p, user.id, 'wrong'); return { error: 'That code is wrong.' }; }
    set(0); log(p.id, user.id, 'code'); tell(p, user.id, 'code', true); return { ok: true, found: { ...base(p), locked: false, code: true } }; }
  if (j.do === 'lock' || j.do === 'unlock') { if (!key) return { error: 'You don’t have a key to this door.' }; const l = j.do === 'lock'; if (shut(d) !== l) { set(l); log(p.id, user.id, j.do); tell(p, user.id, j.do, true); } return { ok: true }; }
  if (j.do === 'back') { q('DELETE FROM civ_keys WHERE prop_id = ? AND user_id = ?').run(p.id, user.id); tell(p, user.id, 'back'); return { ok: true }; }
  if (!mine) return { error: 'Only the owner can change that.' };
  if (j.do === 'hours') { const m = v => Math.max(0, Math.min(1439, Math.round(+v) || 0)), n = { ...d, auto: j.on ? 1 : 0, from_m: j.from === undefined ? d.from_m : m(j.from), to_m: j.to === undefined ? d.to_m : m(j.to), tz: zone(String(j.tz || d.tz || '')) };
    if (n.auto && n.from_m === n.to_m) return { error: 'Pick two different times.' }; const l = n.auto && turn(n, now())[0] ? 1 : shut(d) ? 1 : 0;   // switched on inside its hours, it locks right away
    q('UPDATE civ_doors SET auto = ?, from_m = ?, to_m = ?, tz = ?, locked = ?, moved = ? WHERE prop_id = ?').run(n.auto, n.from_m, n.to_m, n.tz, l, now(), p.id); return { ok: true }; }
  if (j.do === 'code') { const v = String(j.code || ''); if (v && !/^\d{4,8}$/.test(v)) return { error: 'Use 4 to 8 digits.' }; q('UPDATE civ_doors SET code = ? WHERE prop_id = ?').run(v, p.id); return { ok: true }; }
  if (j.do === 'key') { const to = +j.to || 0; if (to === user.id) return { error: 'It’s your home. You already have a key.' }; if (!members.role(c.id, to)) return { error: 'They are not in this server.' }; const K = keysOf(p.id); if (K.includes(to)) return { error: 'They already have a key.' };
    if (K.length >= MAX_KEYS) return { error: `A door has ${MAX_KEYS} spare keys. Take one back first.` }; q('INSERT INTO civ_keys (prop_id, user_id, at) VALUES (?, ?, ?)').run(p.id, to, now()); tellIn(c.id, to, 'door', { id: p.id, home: p.name, who: who(user.id), what: 'key' }); return { ok: true }; }
  if (j.do === 'unkey') { q('DELETE FROM civ_keys WHERE prop_id = ? AND user_id = ?').run(p.id, +j.to || 0); tellIn(c.id, +j.to || 0, 'door', { id: p.id, home: p.name, who: who(user.id), what: 'unkey' }); return { ok: true }; }
  return { error: 'Bad request.' }; };
