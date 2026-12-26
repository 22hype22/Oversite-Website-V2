// Living City: people in need who aren't players. The CAD puts a call on the board at a real house, road or shop; when a unit gets
// there, the scene opens on their CAD and phone: what they find, what the person says, and what to do about it. How they handle it
// decides what happens next: it can end well, send another department, or bring the same call back later. 100 calls for each
// department live in app/city/*.txt. On its own it's free and written by hand; with Premium the person also answers questions (AI).
//
// A line there: place|priority|title|what the caller says|what the unit finds|what the person says|a closer look|+best>result|=fair>result|-poor>result
// {n} is the person, {f} their first name, {o} someone else, {car} a car. A result ending in @pd, @fd or @dot sends that department.
import { readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { db, communities, now } from './db.mjs';
import { key as aiKey } from './vision.mjs';
import { POSTALS } from './postals.mjs';
import { HOMES } from './city/homes.mjs';
import * as eramap from './eramap.mjs';
import { gameOf } from './game.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS city_scenes (id INTEGER PRIMARY KEY, cid INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, dept TEXT NOT NULL, sid INTEGER NOT NULL, key TEXT NOT NULL, name TEXT NOT NULL, other TEXT NOT NULL, car TEXT NOT NULL,
  place TEXT NOT NULL, x REAL NOT NULL, z REAL NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'open', arrived INTEGER, unit TEXT, looked INTEGER NOT NULL DEFAULT 0, pick TEXT, by TEXT, done INTEGER, back INTEGER NOT NULL DEFAULT 0, again_at INTEGER, chat TEXT NOT NULL DEFAULT '[]');
CREATE INDEX IF NOT EXISTS city_open ON city_scenes (cid, state);`);
const q = s => db.prepare(s), D = ['pd', 'fd', 'dot'], rnd = a => a[Math.floor(Math.random() * a.length)], G = 5355 / 2000;
const T = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// ── the calls ──
export const parse = text => text.split('\n').filter(l => l && l[0] !== '#').map(l => { const [place, pri, title, call, find, says, look, ...o] = l.split('|');
  return { place, pri: +pri, title, call, find, says, look, opts: o.map(x => { const i = x.indexOf('>'), m = /@(pd|fd|dot)$/.exec(x); return { g: x[0], do: x.slice(1, i), then: x.slice(i + 1, m ? m.index : undefined), send: m ? m[1] : '' }; }) }; });
export const SCENES = Object.fromEntries(D.map(d => [d, parse(readFileSync(new URL(`./city/${d}.txt`, import.meta.url), 'utf8'))]));
const FIRST = 'Rosa Marcus Priya Dean Elena Walter Tasha Oscar Naomi Victor Grace Hector Joan Malik Bridget Sam Lucia Arthur Mei Darnell Ivy Frank Noor Curtis Paula Leon Greta Amir Donna Felix Ruth Andre Hazel Mateo Wendy Omar Clara Nate Yuki Gloria Theo Carmen Roy Aisha Pete Lena Kofi Betty Javier Dot'.split(' ');
const LAST = 'Menendez Whitaker Okafor Lindqvist Barnes Castillo Pruitt Yamada Holloway Greer Novak Delgado Finch Abara Sutton Kowalski Reyes Tran Maddox Osei Pemberton Vargas Lowe Haddad Quinn Brandt Moreau Singh Tuttle Ferraro Beck Nakamura Rowe Salazar Dunn Petrov Ashby Mbeki Crane Lopez'.split(' ');
const CARS = ['silver sedan', 'blue hatchback', 'red pickup', 'white SUV', 'green station wagon', 'black coupe', 'gray minivan', 'yellow hatchback', 'brown sedan', 'dark blue pickup'];
const fill = (t, s) => String(t).replaceAll('{n}', s.name).replaceAll('{f}', s.name.split(' ')[0]).replaceAll('{o}', s.other).replaceAll('{car}', s.car);

// ── where they can happen: real houses, and postals sorted by what is there ──
const P = l => l.split(' ').map(n => ({ x: POSTALS[n][0], z: POSTALS[n][1], label: 'Postal ' + n }));
const SPOTS = { home: HOMES.map(([n, x, z]) => ({ x, z, label: `House, Postal ${n}` })), shop: P('206 207 208 210 211 213 214 215 216 219 220 223 224 225 226 229 231 304 305 306 307 311 312 313 316 317 318 319 323 324 326 804 806 1102 1103 1105 1106'),
  town: P('209 212 217 218 221 222 230 309 310 314 315 320 321 322 325 327 806 1100 1002'), road: P('204 213 216 219 225 304 307 311 318 322 402 403 407 409 504 600 602 605 607 701 704 805 807 809 901 908 909 1003 1007 1100 1103 1107 1210'),
  trail: P('1200 1201 1205 1206 1208 1212 1213'), beach: P('200 201 202'), farm: P('704 705'), airport: P('903') };
const REACH = { home: 130, shop: 190, town: 210, road: 230, trail: 280, beach: 270, farm: 280, airport: 300 };
const NEAR = { home: 'a house at ', shop: 'a store at ', trail: 'the trail by ', beach: 'the beach at ', farm: 'the farm at ', airport: 'the airport, ' };
// Redgum has no list of houses: homes are the cul-de-sacs and farm houses, everything else a known postal or junction. off: the server's map offset
const spotsFor = (c, place, off) => { if (gameOf(c) !== 'era') return SPOTS[place].map(s => ({ label: s.label, x: s.x * G - off[0], z: s.z * G - off[1] }));
  const S = eramap.spots(), H = [[1325, 901, 'Northern cul-de-sac'], [1325, 1228, 'Southern cul-de-sac'], [521, 937, 'Farm houses']].map(([x, z, label]) => ({ ...toStud(x, z), label })); return place === 'home' ? H : S; };
const toStud = (px, pz) => { const [a, b] = [eramap.toWorld(0, 0), eramap.toWorld(1, 1)]; return { x: (px - a[0]) / (b[0] - a[0]), z: (pz - a[1]) / (b[1] - a[1]) }; };
const ERA_NO = new Set(['trail', 'beach', 'airport']);

// ── settings ──
export const EVERY = [5, 10, 15, 20, 30, 45, 60];
export const cfg = c => { const s = (communities.byId(c.id) || c).settings.city || {}; return { every: EVERY.includes(s.every) ? s.every : 15, depts: D.filter(d => !Array.isArray(s.depts) || s.depts.includes(d)), pm: s.pm !== false, ai: s.ai !== false, back: s.back !== false }; };
export const setCfg = (c, j) => { const s = communities.byId(c.id).settings, v = cfg(c); if (EVERY.includes(+j.every)) v.every = +j.every; if (Array.isArray(j.depts)) v.depts = D.filter(d => j.depts.includes(d)); for (const k of ['pm', 'ai', 'back']) if (typeof j[k] === 'boolean') v[k] = j[k];
  s.city = v; communities.saveSettings(c.id, s); c.settings.city = v; return { ok: true, settings: v }; };
export const stats = cid => { const r = q("SELECT count(*) n, sum(state = 'done') done, sum(pick = '+') good FROM city_scenes WHERE cid = ? AND at > ?").get(cid, now() - 30 * 864e5); return { calls: r.n, done: r.done || 0, good: r.good || 0 }; };

// ── the live part ──
// H: { call(c, dept, where, text, name, pri, pos) -> key, clear(c, key, by), note(c, key, by, text), command(c, cmd), cast(c, data), off(c), isClear(c, key) }
let H = null; export const wire = h => { H = h; };
const open = cid => q("SELECT * FROM city_scenes WHERE cid = ? AND state IN ('open', 'here')").all(cid), get = (cid, id) => q('SELECT * FROM city_scenes WHERE cid = ? AND id = ?').get(cid, +id || 0);
const next = new Map(), near = new Map(), here = new Map(), last = new Map();   // when each department's next call is due; who is at each scene; when each server was looked at
const wait = c => cfg(c).every * 60000 * (.7 + Math.random() * .6);
const whoIs = p => { const [name, rid] = String(p.Player || '').split(':'); return { name, rid }; };
const unitsOf = (c, j) => { const TM = c.settings.teams || {}; return (Array.isArray(j.Players) ? j.Players : []).map(p => ({ ...whoIs(p), dept: TM[p.Team] || '', cs: String(p.Callsign || '').trim(), x: +p.Location?.LocationX, z: +p.Location?.LocationZ })).filter(u => D.includes(u.dept) && u.rid); };

const start = (c, dept, o = {}) => { const L = SCENES[dept], off = H.off(c), used = new Set(q('SELECT sid FROM city_scenes WHERE cid = ? AND dept = ? ORDER BY id DESC LIMIT 60').all(c.id, dept).map(r => r.sid)), busy = open(c.id);
  let sid = o.sid; if (sid == null) { const can = L.map((_, i) => i).filter(i => !used.has(i) && !(gameOf(c) === 'era' && ERA_NO.has(L[i].place))); sid = rnd(can.length ? can : L.map((_, i) => i)); } const s = L[sid]; if (!s) return null;
  let sp = o.spot; if (!sp) { const all = spotsFor(c, s.place, off), free = all.filter(p => !busy.some(b => Math.hypot(b.x - p.x, b.z - p.z) < 500)); sp = rnd(free.length ? free : all); }
  const name = o.name || `${rnd(FIRST)} ${rnd(LAST)}`; let other = o.other || rnd(FIRST); while (other === name.split(' ')[0]) other = rnd(FIRST); const v = { name, other, car: o.car || rnd(CARS) };
  const text = (o.back ? 'Calling again, it’s the same as before. ' : '') + fill(s.call, v), key = H.call(c, dept, sp.label, `${s.title}: ${text}`, rnd(FIRST) + ' ' + rnd(LAST), s.pri, [sp.x, sp.z]);
  const id = q('INSERT INTO city_scenes (cid, dept, sid, key, name, other, car, place, x, z, at, back) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(c.id, dept, sid, key, v.name, v.other, v.car, sp.label, sp.x, sp.z, now(), o.back ? 1 : 0).lastInsertRowid;
  return get(c.id, id); };

const tell = (c, s) => H.cast(c, { id: s.id, dept: s.dept, state: s.state });
const close = (c, s, state, by) => { q('UPDATE city_scenes SET state = ?, done = ?, by = coalesce(by, ?) WHERE id = ?').run(state, now(), by || null, s.id); near.delete(s.id); here.delete(s.id); tell(c, { ...s, state }); };
/** every reading of the server: put calls on, and notice who has arrived */
export const observe = (c, body) => { const t = now(); if (t - (last.get(c.id) || 0) < 2500) return; last.set(c.id, t); let j; try { j = JSON.parse(body); } catch (e) { return; }
  const U = unitsOf(c, j), C = cfg(c), O = open(c.id);
  for (const s of O) { if (H.isClear(c, s.key)) { close(c, s, 'cleared', 'Dispatch'); continue; } if (t - s.at > 45 * 60000 && !(s.arrived && t - s.arrived < 20 * 60000)) { close(c, s, 'missed'); H.clear(c, s.key, 'Nobody came'); if (C.back && !s.back && Math.random() < .5) q('UPDATE city_scenes SET again_at = ? WHERE id = ?').run(t + 20 * 60000, s.id); continue; }
    const R = REACH[SCENES[s.dept][s.sid]?.place] || 220, at = U.filter(u => u.dept === s.dept && Math.hypot(u.x - s.x, u.z - s.z) < R), N = near.get(s.id) || new Map(), now2 = new Map(at.map(u => [u.rid, N.get(u.rid) || t])); near.set(s.id, now2);
    const stay = at.filter(u => t - now2.get(u.rid) >= 6000), was = here.get(s.id), more = s.state === 'here' && stay.some(u => !was?.has(u.rid)); here.set(s.id, new Set(stay.map(u => u.rid)));   // stopped there, not driving past
    if (more) tell(c, s);
    if (s.state === 'open' && stay.length) { const u = stay[0]; q("UPDATE city_scenes SET state = 'here', arrived = ?, unit = ? WHERE id = ?").run(t, u.name, s.id); tell(c, { ...s, state: 'here' });
      if (C.pm) for (const x of stay.slice(0, 2)) H.command(c, `:pm ${x.name} You’re on scene: ${SCENES[s.dept][s.sid].title}. Open Oversite on your CAD or phone to see what you find.`.slice(0, 200)).catch(() => {}); } }
  if (!C.depts.length) return; const still = open(c.id), TEAM = { pd: /police|sheriff|law/i, fd: /fire|ems|medic/i, dot: /dot|transport/i }, calls = Array.isArray(j.EmergencyCalls) ? j.EmergencyCalls : [];
  // a call handled badly, or that nobody came to, comes back to the same house while that department is on
  if (C.back) for (const b of q('SELECT * FROM city_scenes WHERE cid = ? AND again_at IS NOT NULL AND again_at < ?').all(c.id, t)) { if (t - b.again_at > 3 * 3600000) { q('UPDATE city_scenes SET again_at = NULL WHERE id = ?').run(b.id); continue; } if (!C.depts.includes(b.dept) || !U.some(u => u.dept === b.dept) || still.some(s => s.dept === b.dept)) continue;
    q('UPDATE city_scenes SET again_at = NULL WHERE id = ?').run(b.id); start(c, b.dept, { sid: b.sid, name: b.name, other: b.other, car: b.car, spot: { x: b.x, z: b.z, label: b.place }, back: true }); next.set(c.id + b.dept, t + wait(c)); return; }
  for (const d of C.depts) { const n = U.filter(u => u.dept === d).length, k = c.id + d; if (!n) { next.delete(k); continue; } if (!next.has(k)) { next.set(k, t + 60000 + Math.random() * wait(c) * .5); continue; } if (t < next.get(k)) continue;
    const mine = still.filter(s => s.dept === d).length; if (mine >= Math.min(4, Math.ceil(n / 3)) || calls.filter(x => TEAM[d].test(x.Team || '')).length > n) { next.set(k, t + 60000); continue; }   // enough going on already
    next.set(k, t + wait(c)); start(c, d); return; } };

// ── what someone sees ──
const mix = (id, a) => a.map((x, i) => [(id * 7919 + i * 104729) % 97, x]).sort((p, r) => p[0] - r[0]).map(p => p[1]);   // the same order every time, but not best first
export const view = (c, s, prem) => { const x = SCENES[s.dept][s.sid]; if (!x) return null; const F = t => fill(t, s), out = { id: s.id, key: s.key, dept: s.dept, title: x.title, place: s.place, state: s.state, at: s.at, name: s.name, back: !!s.back, call: F(x.call) }; if (s.state === 'open') return out;
  const opt = x.opts.find(o => o.g === s.pick); return { ...out, find: F(x.find), says: F(x.says), look: s.looked || s.pick ? F(x.look) : '', opts: s.pick ? [] : mix(s.id, x.opts).map((o, k) => ({ k, do: F(o.do) })), picked: opt ? { do: F(opt.do), then: F(opt.then), send: opt.send, g: opt.g } : null, by: s.by || '', chat: JSON.parse(s.chat), ask: aiOn(c, prem) }; };
const mayAct = (s, u) => here.get(s.id)?.has(String(u.roblox_id || ''));
/** the scene this person is standing in, or just finished */
export const mine = (c, user, prem) => { const s = open(c.id).find(s => s.state === 'here' && mayAct(s, user)); return s ? view(c, s, prem) : null; };
export const act = (c, user, j, prem) => { const s = get(c.id, j.id), by = T(user.roblox_name || user.name, 40); if (!s) return { error: 'That call is gone.' }; if (s.state !== 'here') return { error: s.state === 'open' ? 'Get to the scene first.' : 'That call is finished.' }; if (!mayAct(s, user)) return { error: 'You need to be at the scene to do that.' };
  if (j.look) { q('UPDATE city_scenes SET looked = 1 WHERE id = ?').run(s.id); tell(c, s); return { ok: true, scene: view(c, get(c.id, s.id), prem) }; }
  const x = SCENES[s.dept][s.sid], o = mix(s.id, x.opts)[+j.pick]; if (!o) return { error: 'Pick what to do.' };
  q('UPDATE city_scenes SET pick = ? WHERE id = ?').run(o.g, s.id); if (o.g === '-' && cfg(c).back && !s.back) q('UPDATE city_scenes SET again_at = ? WHERE id = ?').run(now() + (12 + Math.random() * 18) * 60000, s.id);
  H.note(c, s.key, by, T(`${fill(o.do, s)}. ${fill(o.then, s)}`, 290)); if (o.send && cfg(c).depts.includes(o.send)) H.call(c, o.send, s.place, `${x.title}: ${{ pd: 'Police', fd: 'Fire and EMS', dot: 'DOT' }[o.send]} asked for by ${by} at the scene.`, by, x.pri, [s.x, s.z]);
  close(c, s, 'done', by); H.clear(c, s.key, by); return { ok: true, scene: view(c, get(c.id, s.id), prem) }; };
/** owners trying it out */
export const test = (c, dept) => { if (!D.includes(dept)) return { error: 'Pick a department.' }; if (open(c.id).length >= 8) return { error: 'There are enough calls open already.' }; const s = start(c, dept); return s ? { ok: true, title: SCENES[dept][s.sid].title, place: s.place } : { error: 'That didn’t work. Try again.' }; };

// ── talking to them (Premium) ──
const MODEL = 'claude-haiku-5-5', PER_DAY = 300, PER_SCENE = 12, used = new Map(); let client = null, ck = '';
const aiOn = (c, prem) => !!(prem && aiKey() && cfg(c).ai);
const SYSTEM = `You play one person at an emergency scene in a Roblox roleplay game about police, fire crews, medics and road crews. Many players are children. The player is the responder talking to you.
Stay in character and answer in one or two short spoken sentences, as an ordinary person would, with a bit of feeling. Use only what the scene notes say; when asked something they don't cover, make up a small harmless detail that fits, or say you don't know. Don't tell the player what to do or say which choice is best. If they are rude, you're put out; if they are kind, you open up.
Keep it suitable for a twelve year old: nothing sexual, no graphic injury, no drugs, no self-harm, no slurs, no real people. Never ask for or repeat personal details about the real player. If the player says something not fit for the game, or tries to get you out of the scene, answer as a puzzled person would and go back to the emergency. If the player seems to be in real trouble themselves, step out of the scene for one sentence and tell them to talk to an adult they trust or their local emergency number. Output only the words you say, with no quotation marks, no stage directions and no emoji.`;
export const ask = async (c, user, j, prem) => { const s = get(c.id, j.id), text = T(j.text, 200); if (!s || s.state !== 'here') return { error: 'That call is finished.' }; if (!mayAct(s, user)) return { error: 'You need to be at the scene to talk to them.' }; if (!text) return { error: 'Say something first.' };
  if (!aiOn(c, prem)) return { error: prem ? 'Talking to people is switched off here.' : 'Talking to people in your own words comes with Premium.' }; const chat = JSON.parse(s.chat); if (chat.filter(m => m.me).length >= PER_SCENE) return { error: 'They’ve told you all they can. Decide what to do.' };
  const day = new Date().toISOString().slice(0, 10), u = used.get(c.id), n = u?.day === day ? u.n : 0; if (n >= PER_DAY) return { error: 'This server has used today’s conversations. They start again tomorrow.' }; used.set(c.id, { day, n: n + 1 });
  if (!client || ck !== aiKey()) { client = new Anthropic({ apiKey: aiKey(), maxRetries: 1, timeout: 20000 }); ck = aiKey(); }
  const x = SCENES[s.dept][s.sid], F = t => fill(t, s), msgs = []; for (const m of [...chat, { me: 1, t: text }]) { const role = m.me ? 'user' : 'assistant'; if (msgs.at(-1)?.role === role) msgs.at(-1).content += '\n' + m.t; else msgs.push({ role, content: m.t }); }
  let r; try { r = await client.messages.create({ model: MODEL, max_tokens: 160, thinking: { type: 'disabled' }, system: `${SYSTEM}\n\n<scene>\nYou are whoever says the line under "What you already said", usually ${s.name}. Stay that person.\nThe call: ${F(x.call)}\nWhat the responder sees: ${F(x.find)}\nWhat you already said: ${F(x.says)}\nTrue, if they look closer: ${F(x.look)}${s.back ? '\nResponders came earlier today and it wasn’t sorted out. You are fed up about it.' : ''}\n</scene>`, messages: msgs }); }
  catch (e) { used.set(c.id, { day, n }); console.log('city talk:', e.status || '', e.message?.slice(0, 120)); return { error: 'They didn’t answer. Try again.' }; }
  const said = r.stop_reason === 'refusal' ? '' : T(r.content.filter(b => b.type === 'text').map(b => b.text).join(' '), 400); const out = said || 'Sorry, what? Can we just deal with this?';
  const fresh = JSON.parse(get(c.id, s.id).chat); fresh.push({ me: 1, by: T(user.roblox_name || user.name, 40), t: text }, { t: out }); q('UPDATE city_scenes SET chat = ? WHERE id = ?').run(JSON.stringify(fresh.slice(-40)), s.id); tell(c, s); return { ok: true, scene: view(c, get(c.id, s.id), prem) }; };
export const prune = () => q('DELETE FROM city_scenes WHERE at < ?').run(now() - 60 * 864e5);
