// Dispatch radio: push-to-talk talkgroups in the CAD, laid out like a real handheld: three zones of sixteen.
//
// Every radio keeps one WebSocket to this server (/c/<server>/api/radio/live). What someone says goes up it and straight back down to
// everyone else who should hear it, so it works behind any home router, and the server can do what a real radio system does:
//   one talker at a time    you ask for the channel by pressing, and get it (go) or are told who has it (busy) and wait your turn
//   dispatch goes next      nobody is cut off for dispatch, but it speaks before anyone waiting
//   an emergency goes first the orange button takes the air from everyone, on every channel, and sets off every radio
//   weak places             each talker's sound carries how strong their signal is, and each radio knows its own (app/coverage.mjs)
// Nothing that is said is kept. What dispatch says and hears is app/airdesk.mjs.
//
// Someone without an earpiece on their Roblox avatar has their radio out loud: people near them in game, in proximity voice, overhear
// the channel (they can't talk, and don't show as on it).
import * as ws from './ws.mjs';
import { BYTES, HEAD, MS } from './aircodec.mjs';
import { signalAt } from './coverage.mjs';
import { earpiece } from './earpiece.mjs';
// the radio's plan: the middle knob picks the zone, the big one the position. The same name in two zones is the same talkgroup, so a
// department can talk on every talkgroup in its own zone, and that's what lets fire and police meet on LAW MAIN or MA TAC 1
export const PLAN = {
  fd: ['FIRE MAIN', 'FIRE OPS 1', 'FIRE OPS 2', 'FIRE TAC 1', 'FIRE TAC 2', 'FIRE CMD', 'EMS MAIN', 'EMS TAC', 'LAW MAIN', 'LAW TAC', 'DOT MAIN', 'DOT OPS', 'EVENT 1', 'MA CALL', 'MA TAC 1', 'MA TAC 2'],
  pd: ['LAW MAIN', 'LAW OPS 1', 'LAW OPS 2', 'LAW TAC', 'LAW TAC 2', 'LAW CMD', 'TRAFFIC', 'PURSUIT', 'FIRE MAIN', 'FIRE OPS 1', 'EMS MAIN', 'DOT MAIN', 'EVENT 1', 'MA CALL', 'MA TAC 1', 'MA TAC 2'],
  dot: ['DOT MAIN', 'DOT OPS', 'DOT OPS 2', 'DOT TAC 1', 'DOT TAC 2', 'DOT CMD', 'TOW MAIN', 'TOW OPS', 'LAW MAIN', 'TRAFFIC', 'FIRE MAIN', 'EMS MAIN', 'EVENT 1', 'MA CALL', 'MA TAC 1', 'MA TAC 2'] };
export const idOfName = n => n.toLowerCase().replace(/ /g, '');
// what each talkgroup is called and which departments have it in their zone
export const GROUPS = new Map(); for (const [z, L] of Object.entries(PLAN)) for (const name of L) { const id = idOfName(name), g = GROUPS.get(id); if (g) g.depts.push(z); else GROUPS.set(id, { name, depts: [z] }); }
// each department's main channel, where its dispatcher is
export const MAIN = { fd: 'firemain', pd: 'lawmain', dot: 'dotmain' };
export const ICE = () => { const s = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];   // for the calls and proximity voice, which go browser to browser
  if (process.env.VOICE_TURN_URL) s.push({ urls: process.env.VOICE_TURN_URL.split(','), username: process.env.VOICE_TURN_USER || '', credential: process.env.VOICE_TURN_PASS || '' }); return s; };

/** set by server.mjs and app/airdesk.mjs:
 *  may(r, ch) -> null or { error } when this person may not use a talkgroup      overhear(r, ch) -> is one out loud next to them
 *  look(c) -> { teams, depts, short }      off(c) -> map offset, or null for a map with no hills on file      snap(c) -> the last reading
 *  panics(c) -> panic buttons still on     listen(t) -> dispatch's ear for one transmission ({ push, end }), or null
 *  tuned(ch) -> someone turned to a talkgroup */
export const hooks = { may: async () => null, overhear: () => false, look: () => ({ teams: {}, depts: {}, short: {} }), off: () => null, snap: () => null, panics: () => [], listen: () => null, tuned: () => {} };

const TALK = 60000, WARN = 4000, HOT = 10000, THINK = 2600, TALKBACK = 12000;   // longest transmission; the warning before it ends; the open mic of an emergency; how long dispatch gets to answer before the next in line; how long talking answers a call read out from another channel
const nets = new Map();   // server id -> { c, radios: Set<radio>, rooms: Map<channel, room>, on: Set<transmission>, at: Map<roblox id, where they are>, past: what dispatch said lately }
export const netOf = cid => nets.get(cid) || null;
const roomOf = (net, ch) => { let m = net.rooms.get(ch); if (!m) net.rooms.set(ch, m = { net, ch, name: GROUPS.get(ch)?.name || ch, floor: null, wait: [], lines: [], think: 0 }); return m; };
const tell = (r, d) => r.w.send(JSON.stringify(d));
const numFor = net => { for (let i = 0; i < 255; i++) { net.n = net.n % 255 + 1; if (![...net.on].some(t => t.n === net.n)) break; } return net.n; };

// ── who is where ──
// a radio's department, callsign and signal come from the game, never from the radio itself
const named = (net, p) => { const L = net.look, dept = L.teams[p.team] || '', unit = dept ? `${L.short[p.team] || L.depts[dept]?.short || dept.toUpperCase()} ${p.callsign || p.name}`.slice(0, 40) : ''; if (unit && !AS.has(unit)) { if (AS.size > 4000) AS.clear(); const v = p.callsign ? { call: p.callsign } : { name: p.name }; AS.set(unit, v); AS.set(p.callsign || p.name, v); } return { dept, unit }; };
// "LE 2L-20" is { call: '2L-20' }, "LE Adam" is { name: 'Adam' }: what a unit goes by without the team's letters, and whether that's a callsign
const AS = new Map(); export const goesBy = u => AS.get(u) || null;
const place = r => { const { net } = r, p = net.at.get(r.rid), { dept, unit } = p ? named(net, p) : { dept: '', unit: '' }, was = r.unit;
  r.dept = dept; r.unit = unit; r.car = !!p?.car; const s = p && net.off ? signalAt(p.x + net.off[0], p.z + net.off[1], p.car) : 1; r.sig = r.sig < 0 ? s : r.sig + (s - r.sig) * .6;
  if (Math.abs(r.sig - r.told) > .02 || r.car !== r.toldCar) { r.told = r.sig; r.toldCar = r.car; tell(r, { t: 'sig', v: +r.sig.toFixed(2), m: r.car ? 1 : 0 }); } if (was !== unit && r.ch) roll(net, r.ch); };
/** the unit a player is on the board, by their Roblox id, from the last reading ('' when they aren't on a department team) */
export const unitOf = (cid, rid) => { const net = nets.get(cid), p = net?.at.get(String(rid || '')); return p ? named(net, p).unit : ''; };
/** everyone on a department team right now */
export const units = cid => { const net = nets.get(cid); return net ? [...net.at].map(([rid, p]) => ({ rid, ...p, ...named(net, p) })).filter(u => u.dept) : []; };
/** a line of text on one radio's screen for a few seconds */
export const note = (r, text, sub = '') => tell(r, { t: 'note', text, sub });
/** one reading of the game: where everyone is, and who is driving (moving faster than anyone runs) */
export const observe = (c, body) => { const net = nets.get(c.id); if (!net) return null; let j; try { j = JSON.parse(body); } catch (e) { return null; } const now = Date.now(), at = new Map(); net.c = c; net.look = hooks.look(c); net.off = hooks.off(c);
  for (const p of Array.isArray(j.Players) ? j.Players : []) { const [name, id] = String(p.Player || '').split(':'), L = p.Location || {}, x = +L.LocationX, z = +L.LocationZ; if (!id) continue; const o = net.at.get(id), v = { name, team: p.Team, callsign: String(p.Callsign || '').trim(), x: Number.isFinite(x) ? x : NaN, z, postal: L.PostalCode || '', street: L.StreetName || '', t: now, car: false, fast: o?.fast || 0 };
    if (o && now - o.t > 200) { const s = Math.hypot(v.x - o.x, v.z - o.z) / ((now - o.t) / 1000); if (s > 22) v.fast = now; } else if (o) { v.t = o.t; v.x = o.x; v.z = o.z; } v.car = now - v.fast < 9000; at.set(id, v); }
  net.at = at; for (const r of net.radios) if (!r.hear) place(r); return j; };
const roll = (net, ch) => { net.roll ||= new Map(); if (net.roll.has(ch)) return; net.roll.set(ch, setTimeout(() => { net.roll.delete(ch); const on = [...net.radios].filter(r => !r.hear && r.ch === ch), d = { t: 'who', ch, list: on.map(r => r.unit || r.name) }; for (const r of on) tell(r, d); }, 250)); };

// ── who hears what ──
const hears = (r, t) => { if (r === t.r) return false; if (r.hear) return r.hears.has(t.ch); if (t.only) return t.only === r; if (t.emg || r.ch === t.ch || r.scan.has(t.ch)) return true; const l = t.line; return !!l && (l.every || (l.all && !!r.dept && r.dept === l.dept) || !!l.units?.includes(r.unit)); };
const start = (r, t, late) => { t.to.add(r); const l = t.line; tell(r, { t: 'on', n: t.n, ch: t.ch, chn: t.room.name, kind: l ? 'desk' : 'unit', name: t.name, ...(t.emg && { emg: 1 }), ...(l && { tones: late ? [] : l.tones, call: l.call || '', ...(l.what && { what: l.what }), dept: l.dept }) }); if (!l) return;
  // dispatch's words are sent as fast as they are made, and each radio plays them in its own time: one that is talking hears them after
  const skip = late ? Math.max(0, Math.floor((Date.now() - plays(t)) / MS)) : 0; for (const b of l.packets.slice(skip)) r.w.raw(packed(b, t.n)); if (l.done) tell(r, { t: 'off', n: t.n, ...(!l.packets.length && { words: l.words }) });
  if (!r.hear && r.dept === l.dept && l.answer) r.back = t; };
// talking right after a call was read out (or while it is) answers it on the channel it came from, wherever the knob is
const answers = r => { const t = r.back, l = t?.line; return !!t && t.ch !== r.ch && !!r.maySee?.has(t.ch) && Date.now() < plays(t) + (l.done ? l.packets.length * MS : 20000) + TALKBACK; };
const plays = t => Math.max(t.at + t.line.lead, (t.line.from || 0) + 90);   // when a line's first word is heard
const packed = (b, n) => { const o = Buffer.from(b); o[0] = n; return ws.pack(o); };
const aim = (t, late = false) => { for (const r of t.net.radios) { const w = hears(r, t), has = t.to.has(r); if (w && !has && (t.line || !r.air)) start(r, t, late); else if (!w && has) { t.to.delete(r); tell(r, { t: 'off', n: t.n, cut: 1 }); } } };

// ── the channel: one at a time ──
const next = room => { const { net } = room; if (room.floor || net.emg || net.hold) return; while (room.lines.length) { const l = room.lines.shift(); if (!l.until || l.until > Date.now()) return begin(room, l); } if (room.think > Date.now()) return;
  while (room.wait.length) { const r = room.wait.shift(); if (r.down && !r.air && r.w.open && (r.on === room.ch)) return void grant(r, room, { back: 1 }); } };
const grant = (r, room, x = {}) => { const { net } = room, now = Date.now(), t = { n: numFor(net), net, room, ch: room.ch, r, name: r.unit || r.name, at: now, last: now, got: 0, emg: !!x.emg, to: new Set(), line: null, ear: null }; room.floor = t; net.on.add(t); r.air = t; r.back = null;
  // your own radio can't listen to a live voice while it's sending
  for (const o of net.on) if (o !== t && !o.line && o.to.delete(r)) tell(r, { t: 'off', n: o.n, cut: 1 });
  tell(r, { t: 'go', n: t.n, ch: t.ch, chn: room.name, ...x }); if (x.emg) { net.emg = t; t.end = setTimeout(() => stop(t, 'up'), HOT); } else { t.warn = setTimeout(() => tell(r, { t: 'warn' }), TALK - WARN); t.end = setTimeout(() => stop(t, 'time'), TALK); }
  if (!t.emg) try { t.ear = hooks.listen(t) || null; } catch (e) { console.log('radio ear:', e.message); } aim(t); return t; };
const stop = (t, why = 'up', by = '') => { const { net, room, r } = t; if (!net.on.delete(t)) return; clearTimeout(t.warn); clearTimeout(t.end); if (room.floor === t) room.floor = null; if (r.air === t) r.air = null;
  for (const x of t.to) tell(x, { t: 'off', n: t.n, ...(why === 'panic' && { cut: 1 }) }); if (why !== 'up' && r.w.open) tell(r, { t: 'cut', why, by }); if (why === 'time' || why === 'panic') r.down = false;
  let mind = false; try { mind = !!t.ear?.end(why); } catch (e) { console.log('radio ear:', e.message); } if (mind) { room.think = Date.now() + THINK; setTimeout(() => next(room), THINK + 20); }
  if (net.emg === t) { net.emg = null; if (why === 'up' && r.down && r.w.open) { r.down = false; press(r); } for (const m of net.rooms.values()) if (m !== room) next(m); }
  if (r.w.open) for (const o of net.on) if (!o.line && !o.to.has(r) && hears(r, o)) start(r, o, true); next(room); };
/** dispatch has nothing to say about what it just heard: the next in line can talk */
export const mindDone = room => { room.think = 0; next(room); };

// pressing talk: the channel is yours unless someone has it. Held down while it's taken, you're in line and get it when it frees
const press = r => { if (r.hear || !r.ch || r.down) return; r.down = true; if (r.air) return; const { net } = r, ch = answers(r) ? r.back.ch : r.ch, room = roomOf(net, ch), f = net.emg || room.floor; r.on = ch;
  if (r.emg && (!f || !f.emg)) { net.hold = true; if (f && !f.line) stop(f, 'panic', r.unit || r.name); net.hold = false; unwait(r); return void grant(r, room, {}); }   // your own panic is still on: you go first
  if (f) { if (!room.wait.includes(r)) room.wait.push(r); return tell(r, { t: 'busy', by: f.line ? 'DISPATCH' : f.name }); } grant(r, room); };
const unwait = r => { for (const m of r.net.rooms.values()) { const i = m.wait.indexOf(r); if (i >= 0) m.wait.splice(i, 1); } };
const letGo = r => { if (!r.down) return; r.down = false; unwait(r); if (r.air && !r.air.emg) stop(r.air, 'up'); };
// a packet of someone's voice: passed on as it is, with how strong their signal is right now. Driving through a weak place it flutters
const sound = (r, b) => { const t = r.air; if (!t || b.length !== BYTES || b[6] > 88) return; const now = Date.now(); if (++t.got > (now - t.at) / MS + 80) return; t.last = now; const s = Math.max(0, Math.min(1, r.sig + (r.car && r.sig < .9 ? (Math.random() - .5) * .34 * (1.05 - r.sig) : 0)));
  b[0] = t.n; b[1] = Math.round(s * 255); const f = ws.pack(b); for (const x of t.to) if (x.w.late < 60000) x.w.raw(f); t.ear?.push(b); };

// ── what dispatch says ──
/** would anyone hear this? Counts a radio that lost its connection a moment ago, it catches up when it's back */
export const anyone = (cid, x) => { const net = nets.get(cid); return !!net && [...net.radios, ...net.gone.values()].some(r => !r.hear && hears(r, { ch: x.ch, line: x })); };
/** Put something dispatch says on the air. x: { ch, dept, all: every radio of that department whatever its channel, every: every radio,
 *  units: these callsigns too, tones: [[Hz, seconds, gap after]], words, call: the call's key, answer: talking right after answers it,
 *  first: before anything else waiting }.
 *  Gives back { push(packet), end() }: the sound goes out as it's made. It waits for whoever is talking to finish. */
export const say = (cid, x) => { const net = nets.get(cid); if (!net) return null; const l = { ...x, tones: x.tones || [], packets: [], done: false, on: new Set(), at: Date.now() }; l.lead = l.tones.reduce((a, [, d, g]) => a + (d + g) * 1000, 0) + 120; const room = roomOf(net, x.ch); let end;
  net.past.push(l); while (net.past.length > 12) net.past.shift(); if (x.first) room.lines.unshift(l); else room.lines.push(l); if (room.lines.length > 6) room.lines.shift(); room.think = 0; next(room); const late = setTimeout(() => end(), 25000);
  return { line: l, push: b => { if (l.done) return; l.from ||= Date.now(); l.packets.push(b); for (const t of l.on) { const f = packed(b, t.n); for (const r of t.to) r.w.raw(f); } },
    end: end = () => { if (l.done) return; l.done = true; clearTimeout(late); for (const t of l.on) { for (const r of t.to) tell(r, { t: 'off', n: t.n, ...(!l.packets.length && { words: l.words }) }); hush(t); } } }; };
const begin = (room, l) => { const { net } = room, now = Date.now(), t = { n: numFor(net), net, room, ch: room.ch, r: null, name: 'DISPATCH', at: now, to: new Set(), line: l }; room.floor = t; net.on.add(t); l.on.add(t); aim(t); if (l.done) hush(t); };
// the channel is dispatch's until what it said has been heard to the end
const hush = t => { const { net, room, line: l } = t, left = l.packets.length ? plays(t) + l.packets.length * MS + 320 - Date.now() : 900; setTimeout(() => { net.on.delete(t); l.on.delete(t); if (room.floor === t) room.floor = null; next(room); }, Math.max(50, left)); };
// a radio that lost its connection hears what it missed when it's back
const missed = (r, since) => { const { net } = r; for (const l of net.past) { if (l.at < since || Date.now() - l.at > 90000 || !l.packets.length) continue; const room = roomOf(net, l.ch), t = { n: numFor(net), net, room, ch: l.ch, r: null, name: 'DISPATCH', at: Date.now(), to: new Set(), line: l }; if (!hears(r, t)) continue; t.only = r; net.on.add(t); if (!l.done) l.on.add(t); start(r, t); if (l.done) setTimeout(() => net.on.delete(t), 1000); } };

// ── the orange button ──
/** A panic goes off on every radio on the server: tones, and who and where on the screen. Pressed on a radio, its mic opens for ten
 *  seconds over anyone talking, on every channel */
export const panic = (c, p, mic) => { const net = nets.get(c.id); if (!net) return; const r = [...net.radios].find(x => !x.hear && x.uid === String(p.uid)); if (r) r.emg = p.id;
  for (const x of net.radios) if (!x.hear) tell(x, { t: 'panic', id: p.id, unit: p.unit || p.by, by: p.by, dept: p.dept, where: p.where, mine: x === r ? 1 : 0 });
  if (!r || !mic || net.emg) return; net.hold = true; for (const t of [...net.on]) if (!t.line) stop(t, t.r === r ? 'up' : 'panic', p.unit || p.by); net.hold = false; unwait(r); grant(r, roomOf(net, r.ch || MAIN[p.dept] || MAIN.pd), { emg: 1, ms: HOT }); };
export const panicClear = (c, id, by) => { const net = nets.get(c.id); if (!net) return; for (const x of net.radios) { if (x.hear) continue; if (x.emg === id) { x.emg = ''; if (x.air?.emg) stop(x.air, 'up'); } tell(x, { t: 'panicclear', id, by }); } };

// ── a radio connecting, turning its knobs and going ──
const tune = async (r, j) => { const n = r.turn = (r.turn || 0) + 1, want = GROUPS.has(j.ch) ? j.ch : '', { net } = r, no = want ? await hooks.may(r, want) : null, scan = []; if (n !== r.turn || !r.w.open) return;
  if (no) { drop(r); return tell(r, { t: 'no', ...no }); } r.maySee = new Set(want ? [want] : []); for (const s of (Array.isArray(j.scan) ? j.scan : []).slice(0, 6)) if (GROUPS.has(s) && s !== want && !(await hooks.may(r, s))) { scan.push(s); r.maySee.add(s); } for (const m of Object.values(MAIN)) if (!r.maySee.has(m) && !(await hooks.may(r, m))) r.maySee.add(m); if (n !== r.turn || !r.w.open) return;
  const was = r.ch; if (was !== want) { drop(r); r.ch = want; r.back = null; if (want) { roll(net, want); hooks.tuned(want); } } r.scan = new Set(scan); if (typeof j.tz === 'string') r.tz = j.tz.slice(0, 40);
  tell(r, { t: 'hi', ch: want, name: GROUPS.get(want)?.name || '', sig: +Math.max(0, r.sig).toFixed(2), m: r.car ? 1 : 0 }); for (const t of net.on) if (!t.only) aim(t, true); };
const drop = r => { const was = r.ch; r.ch = ''; r.down = false; unwait(r); if (r.air) stop(r.air, 'up'); if (was) roll(r.net, was); };
// overhearing: which channels are out loud next to this person, checked again every few seconds
const nearby = (r, L) => { const want = new Set((Array.isArray(L) ? L : []).slice(0, 8).filter(ch => GROUPS.has(ch) && hooks.overhear(r, ch))); r.asked = L; const same = want.size === r.hears.size && [...want].every(x => r.hears.has(x)); r.hears = want; if (!same) for (const t of r.net.on) aim(t, true); };

/** a radio (or, with hear, someone near one) on its WebSocket. The server has already checked that they may be here */
export const connect = (req, sock, first, { c, user, hear, tz }) => { const uid = String(user.id); let net = nets.get(c.id), r = null;
  const w = ws.take(req, sock, first, { gone: () => { if (!r) return; const { net } = r; if (r.air) stop(r.air, 'up'); unwait(r); net.radios.delete(r); if (r.ch) roll(net, r.ch); if (!r.hear && !r.swapped) { r.at = Date.now(); net.gone.set(uid, r); } if (!net.radios.size) setTimeout(() => { if (!net.radios.size && nets.get(c.id) === net) { nets.delete(c.id); for (const t of net.roll?.values() || []) clearTimeout(t); } }, 120000).unref(); },
    msg: (d, bin) => { if (!r) return; if (bin) return r.hear ? undefined : sound(r, d); let j; try { j = JSON.parse(d); } catch (e) { return; } const now = Date.now(); if (now - (r.sec || 0) > 1000) { r.sec = now; r.said = 0; } if (++r.said > 30) return;
      if (j.t === 'tune' && !r.hear) tune(r, j).catch(e => console.log('radio tune:', e.message)); else if (j.t === 'key' && !r.hear) j.down ? press(r) : letGo(r); else if (j.t === 'near' && r.hear) nearby(r, j.ch); else if (j.t === 'ping') tell(r, { t: 'pong' }); } }); if (!w) return null;
  net = nets.get(c.id); if (!net) nets.set(c.id, net = { c, radios: new Set(), rooms: new Map(), on: new Set(), at: new Map(), past: [], gone: new Map(), n: 0, emg: null, look: hooks.look(c), off: hooks.off(c), roll: null });
  r = { w, net, req, user, uid, rid: user.roblox_id ? String(user.roblox_id) : '', name: user.roblox_name || user.name || 'Unit', hear: !!hear, ch: '', on: '', scan: new Set(), hears: new Set(), dept: '', unit: '', sig: -1, told: -1, toldCar: null, car: false, down: false, air: null, back: null, emg: '', ear: null, tz: tz || '', maySee: new Set() };
  // one radio each: opened somewhere else, it moves there
  for (const x of [...net.radios]) if (x.uid === uid && x.hear === r.hear) { x.swapped = true; tell(x, { t: 'replaced' }); net.radios.delete(x); if (x.air) stop(x.air, 'up'); unwait(x); x.w.close(4001); }
  net.radios.add(r); if (r.hear) return r; if (!net.at.size) { const s = hooks.snap(c); if (s) observe(c, s); } place(r); earpiece(r.rid).then(v => { r.ear = v; }).catch(() => {});
  const mine = hooks.panics(c); for (const p of mine) { if (p.uid === user.id) r.emg = p.id; tell(r, { t: 'panic', id: p.id, unit: p.unit || p.by, by: p.by, dept: p.dept, where: p.where, mine: p.uid === user.id ? 1 : 0, old: Date.now() - p.at > 20000 ? 1 : 0 }); }
  const g = net.gone.get(uid); net.gone.delete(uid); if (g && Date.now() - g.at < 90000) setTimeout(() => { if (w.open) missed(r, g.at); }, 1500); return r; };

// a talker whose sound stopped coming lets go of the channel; and once a minute everyone's right to be here is looked at again
let turn = 0; setInterval(() => { const now = Date.now(), look = ++turn % 30 === 0; for (const net of nets.values()) { for (const t of [...net.on]) if (t.r && now - t.last > 4000) stop(t, 'lost'); for (const [k, v] of net.gone) if (now - v.at > 120000) net.gone.delete(k);
  for (const r of [...net.radios]) { if (r.hear) { if (r.hears.size || r.asked?.length) nearby(r, r.asked); continue; } if (look && r.ch) Promise.resolve(hooks.may(r, r.ch)).then(no => { if (no && r.w.open) { drop(r); tell(r, { t: 'no', ...no }); } }).catch(() => {}); } } }, 2000).unref();

export const count = (cid, ch) => { const net = nets.get(cid); return net ? [...net.radios].filter(r => !r.hear && r.ch === ch).length : 0; };
/** the servers somebody has a radio on in, so they keep being read */
export const servers = () => [...nets.values()].filter(n => n.radios.size).map(n => n.c);
export const total = () => { let n = 0; for (const net of nets.values()) for (const r of net.radios) if (!r.hear) n++; return n; };
// who has a radio on right now (not listeners), with where they can be found in game and whether it's out loud
export const speakers = cid => { const net = nets.get(cid); return net ? [...net.radios].filter(r => !r.hear && r.ch && r.rid).map(r => ({ rid: r.rid, ch: r.ch, ear: r.ear })) : []; };
