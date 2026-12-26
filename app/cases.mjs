// Investigations: one long case the whole server works on, over days. The Liberty Burglar takes one odd thing from each house and
// leaves the cash. Units drive to stops all over the map (the story is in app/cases/burglar.txt), each good bit of police work turns
// up something true about the burglar, and the case board lays that next to eight suspects. When the officers agree, they name one.
// Get it wrong and another house is hit. Who did it is different every time, so nobody can look up the answer.
// Everything about a case lives in one row (case_files.data). Living City (app/city.mjs) supplies the places and the scene card.
import { readFileSync } from 'node:fs';
import { db, communities, now } from './db.mjs';
import { spotsFor, unitsOf, reachOf } from './city.mjs';
import { gameOf } from './game.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS case_files (id INTEGER PRIMARY KEY, cid INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, state TEXT NOT NULL DEFAULT 'open', at INTEGER NOT NULL, done INTEGER, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS case_cid ON case_files (cid, state);`);
const q = s => db.prepare(s), pick = a => a[Math.floor(Math.random() * a.length)], mix = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const T = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// ── what can be known: seven things, three answers each. clue: what a scene proves. not: what it rules out. who: how it shows on a suspect ──
export const TRAITS = {
  ride: { name: 'Drives', clue: ['The burglar drives a pickup', 'The burglar drives a van', 'The burglar drives a hatchback'], not: ['It wasn’t a pickup', 'It wasn’t a van', 'It wasn’t a hatchback'], who: ['A pickup', 'A van', 'A hatchback'] },
  boots: { name: 'Boots', clue: ['The burglar wears small boots, size 6', 'The burglar wears medium boots, size 9', 'The burglar wears big boots, size 12'], not: ['The boots aren’t a size 6', 'The boots aren’t a size 9', 'The boots aren’t a size 12'], who: ['Size 6', 'Size 9', 'Size 12'] },
  hours: { name: 'Free time', clue: ['The burglar is out early in the evening', 'The burglar is out in the middle of the night', 'The burglar is out just before dawn'], not: ['It wasn’t early in the evening', 'It wasn’t the middle of the night', 'It wasn’t just before dawn'], who: ['Early evenings', 'The middle of the night', 'Before dawn'] },
  entry: { name: 'Good at', clue: ['The burglar picks locks', 'The burglar cuts the glass out of windows', 'The burglar climbs in upstairs'], not: ['They didn’t pick a lock', 'They didn’t cut any glass', 'They didn’t climb'], who: ['Locks', 'Cutting glass', 'Climbing'] },
  dust: { name: 'On their coat', clue: ['The burglar is covered in sawdust', 'The burglar has white paint on them', 'The burglar has flour on them'], not: ['It isn’t sawdust', 'It isn’t white paint', 'It isn’t flour'], who: ['Sawdust', 'White paint', 'Flour'] },
  left: { name: 'Always has', clue: ['The burglar leaves mint wrappers behind', 'The burglar leaves sunflower seed shells behind', 'The burglar leaves orange peel behind'], not: ['It wasn’t mints', 'It wasn’t sunflower seeds', 'It wasn’t an orange'], who: ['Mints', 'Sunflower seeds', 'Oranges'] },
  pen: { name: 'Writes with', clue: ['The burglar writes in green ink', 'The burglar writes in pencil', 'The burglar uses a typewriter'], not: ['It isn’t green ink', 'It isn’t pencil', 'It isn’t a typewriter'], who: ['A green pen', 'A pencil', 'A typewriter'] } };
const K = Object.keys(TRAITS);
// Eight people, seven answers each, dealt again for every case. The other seven look a lot like the burglar: each is wrong in only two
// to four ways, so nobody falls out early. Only two of them drive something else, because that much is known from the start.
const deal = () => { const who = Math.floor(Math.random() * 8), B = K.map(() => pick([0, 1, 2])), far = mix([2, 2, 3, 3, 3, 4, 4]), ride = mix([1, 1, 0, 0, 0, 0, 0]); return { who, traits: CAST.map((_, i) => { if (i === who) return B; const n = far.pop(), at = ride.pop() ? [0, ...mix([1, 2, 3, 4, 5, 6]).slice(0, n - 1)] : mix([1, 2, 3, 4, 5, 6]).slice(0, n); return B.map((v, k) => at.includes(k) ? (v + pick([1, 2])) % 3 : v); }) }; };
const parse = text => text.split('\n').filter(l => l && l[0] !== '#').map(l => { const [ch, dept, place, clue, title, lead, find, says, look, ...o] = l.split('|'); return { ch, dept, place, clue, title, lead, find, says, look, opts: o.map(x => { const i = x.indexOf('>'); return { g: x[0], do: x.slice(1, i), then: x.slice(i + 1) }; }) }; });
export const STORY = parse(readFileSync(new URL('./cases/burglar.txt', import.meta.url), 'utf8'));
const by = ch => STORY.filter(s => s.ch === String(ch)), VISIT = by('visit'), idx = s => STORY.indexOf(s);
export const CHAPTERS = [
  { title: 'The silver clock', text: 'A clock is gone from a house, and the cash beside it isn’t. Find out what sort of burglar does that.', visit: [] },
  { title: 'The music box', text: 'It’s happened again, across the county. And a few names have started to come up.', visit: [0, 1] },
  { title: 'Little brass teeth', text: 'The stolen things are turning up, taken apart. Something small is missing from inside each one.', visit: [2, 3] },
  { title: 'Seven things', text: 'Somebody is burning the past. Everything they’ve taken was made by one man, Edwin Marsh.', visit: [4, 5] },
  { title: 'Kind regards', text: 'The burglar knows you’re looking, and has started writing to you.', visit: [6, 7] },
  { title: 'The last night', text: 'One thing on the list is left. For the first time, you know where they’ll be.', visit: [] },
  { title: 'Name the burglar', text: 'Lay what you know next to the suspects. When you agree, put your names behind one.', visit: [] },
  { title: 'The run', text: 'You were right. Now catch them.', visit: [] }];

// ── settings ──
export const PACES = { day: ['One chapter a day', 20 * 3600000], hours: ['A chapter every 4 hours', 4 * 3600000], quick: ['A chapter every 20 minutes', 20 * 60000] };
export const cfg = c => { const s = (communities.byId(c.id) || c).settings.cases || {}; return { pace: PACES[s.pace] ? s.pace : 'day', pm: s.pm !== false }; };
export const setCfg = (c, j) => { const s = communities.byId(c.id).settings, v = cfg(c); if (PACES[j.pace]) v.pace = j.pace; if (typeof j.pm === 'boolean') v.pm = j.pm; s.cases = v; communities.saveSettings(c.id, s); c.settings.cases = v;
  const f = cur(c.id); if (f?.d.nextAt) { f.d.nextAt = Math.min(f.d.nextAt, now() + PACES[v.pace][1]); save(f); } return { ok: true, settings: v }; };

// ── storage ──
const row = r => r && { id: r.id, cid: r.cid, state: r.state, at: r.at, done: r.done, d: JSON.parse(r.data) };
const cur = cid => row(q('SELECT * FROM case_files WHERE cid = ? ORDER BY id DESC LIMIT 1').get(cid));
const save = f => q('UPDATE case_files SET data = ?, state = ?, done = ? WHERE id = ?').run(JSON.stringify(f.d), f.state, f.done || null, f.id);
export const solved = cid => q("SELECT count(*) n FROM case_files WHERE cid = ? AND state = 'done'").get(cid).n;
const CAST = VISIT.map(s => s.title), NO = 1e9;   // a stop's id on the scene card is NO + case * 1000 + stop, far above any Living City call
let H = null; export const wire = h => { H = h; };   // the same hands as Living City: call, clear, note, command, cast, off, isClear
const near = new Map(), here = new Map(), last = new Map();

// ── words ──
export const NAME = game => game === 'era' ? 'Redgum Burglar' : 'Liberty Burglar';
const words = (f, t, w = f.d.named) => { const s = w != null ? CAST[w] : 'the burglar'; return String(t).replace(/\[([^\]~]*)~([^\]]*)\]/g, f.d.game === 'era' ? '$2' : '$1').replaceAll('{s}', s).replaceAll('{sf}', s.split(' ')[0]); };
const log = (f, t) => { f.d.log.push({ t: now(), x: T(t, 240) }); f.d.log = f.d.log.slice(-120); };

// ── the case moving along ──
// a place far from where the last stops were, so a chapter takes units right across the map
const place = (c, f, s) => { const off = gameOf(c) === 'era' ? [0, 0] : H.off(c), all = spotsFor(c, s.place, off), used = f.d.stops.slice(-6), far = p => Math.min(9e9, ...used.map(u => Math.hypot(u.x - p.x, u.z - p.z))), again = p => f.d.stops.some(u => u.label === p.label);
  const L = all.map(p => [far(p) * (again(p) ? .4 : 1), p]).sort((a, b) => b[0] - a[0]); return pick(L.slice(0, Math.max(1, Math.ceil(L.length * .2))))[1]; };
const add = (c, f, s, o = {}) => { const d = f.d, p = place(c, f, s), x = { n: f.d.stops.length, i: idx(s), ch: f.d.ch, label: p.label, x: p.x, z: p.z, at: now(), state: 'open', call: !!o.call, ...(d.named != null ? { nm: d.named } : {}), ...(o.who != null ? { who: o.who } : {}), ...(o.again ? { again: 1 } : {}) }; f.d.stops.push(x); return x; };
const chapter = (c, f, n) => { const d = f.d; d.ch = n; d.nextAt = 0; const C = CHAPTERS[n - 1]; log(f, `Chapter ${n}: ${C.title}.`);
  if (n <= 6) { by(n).forEach((s, i) => add(c, f, s, { call: i === 0 })); C.visit.forEach(w => add(c, f, VISIT[w], { who: w })); for (const w of d.redo.splice(0)) add(c, f, VISIT[w], { who: w, again: true }); }
  if (n === 7) { d.votes = {}; for (const w of d.redo.splice(0)) add(c, f, VISIT[w], { who: w, again: true }); }
  if (n === 8) { d.hunt = 0; add(c, f, by('hunt')[0], { call: true }); } H.cast(c, { id: 0, file: 1 }); };
const begin = c => {
  const f = { cid: c.id, state: 'open', d: { game: gameOf(c), ...deal(), ch: 0, nextAt: 0, stops: [], known: {}, not: {}, facts: CAST.map(() => ['ride']), redo: [], out: [], votes: {}, cleared: [], named: null, crew: {}, notes: [], log: [], wrong: 0 } };
  f.at = now(); f.id = Number(q('INSERT INTO case_files (cid, at, data) VALUES (?, ?, ?)').run(c.id, f.at, JSON.stringify(f.d)).lastInsertRowid); chapter(c, f, 1); save(f); return f; };
/** the owner starts a case, or starts again. A second burglar after a solved case is Premium */
export const start = (c, prem) => { const f = cur(c.id); if (f && !prem && solved(c.id)) return { error: 'You’ve caught your burglar. A new one, with a new answer, comes with Premium.' }; if (f?.state === 'open') { for (const s of f.d.stops) if (s.key && s.state !== 'done') H.clear(c, s.key, 'Case restarted'); q("DELETE FROM case_files WHERE id = ?").run(f.id); } near.delete(c.id); here.delete(c.id); begin(c); return { ok: true }; };
// the next chapter opens when its time comes; asked for on every reading of the server and whenever someone opens the board
const tick = (c, f) => { const d = f.d; if (f.state !== 'open') return f; let ch = false;
  if (d.game !== gameOf(c)) { d.game = gameOf(c); for (const s of d.stops) if (s.state !== 'done') { const p = place(c, f, STORY[s.i]); Object.assign(s, { label: p.label, x: p.x, z: p.z, state: 'open' }); } ch = true; }   // the server moved to the other map
  if (d.nextAt && now() >= d.nextAt) { chapter(c, f, d.ch + 1); ch = true; } if (ch) save(f); return f; };
/** the owner doesn't want to wait */
export const skip = c => { const f = cur(c.id); if (!f?.d.nextAt || f.state !== 'open') return { error: 'There’s nothing to skip. Finish the stops that are open first.' }; f.d.nextAt = 1; tick(c, f); return { ok: true }; };

/** every reading of the server: who has reached a stop */
export const observe = (c, body) => { const t = now(); if (t - (last.get(c.id) || 0) < 2500) return; last.set(c.id, t); let f = cur(c.id); if (!f || f.state !== 'open') return; f = tick(c, f); const O = f.d.stops.filter(s => s.state !== 'done'); if (!O.length) return;
  let j; try { j = JSON.parse(body); } catch (e) { return; } const U = unitsOf(c, j), N = near.get(c.id) || new Map(), M = new Map(), W = new Map(); let ch = false;
  for (const s of O) { const S = STORY[s.i]; if (s.call && !s.key && U.some(u => u.dept === 'pd')) { s.key = H.call(c, 'pd', s.label, `${words(f, S.title)}: ${words(f, S.lead)} Open the case board for the rest.`, 'Case file', 2, [s.x, s.z]); ch = true; }
    const R = reachOf(S.place), at = U.filter(u => (u.dept === S.dept || u.dept === 'pd') && Math.hypot(u.x - s.x, u.z - s.z) < R), stay = []; for (const u of at) { const k = s.n + ':' + u.rid, since = N.get(k) || t; M.set(k, since); if (t - since >= 6000) stay.push(u); }
    const was = here.get(c.id)?.get(s.n), fresh = stay.some(u => !was?.has(u.rid)); W.set(s.n, new Set(stay.map(u => u.rid))); if (!stay.length) continue;
    if (s.state === 'open') { s.state = 'here'; ch = true; if (cfg(c).pm) for (const u of stay.slice(0, 2)) H.command(c, `:pm ${u.name} Case file: ${words(f, S.title)}. Open Oversite on your CAD or phone to see what you find.`.slice(0, 200)).catch(() => {}); }
    if (fresh) setTimeout(() => H.cast(c, { id: NO + f.id * 1000 + s.n, state: 'here' }), 0); }
  near.set(c.id, M); here.set(c.id, W); if (ch) save(f); };

// ── the scene card ──
const order = (f, s, a) => a.map((x, i) => [((f.id + 3) * 7919 + s.n * 613 + i * 104729) % 97, x]).sort((p, r) => p[0] - r[0]).map(p => p[1]);
const card = (c, f, s) => { const S = STORY[s.i], F = t => words(f, t, s.nm), o = S.opts.find(o => o.g === s.pick); return { id: NO + f.id * 1000 + s.n, title: F(S.title), place: s.label, state: s.state, back: !!s.again, name: '', find: F(S.find), says: F(S.says), look: s.looked || s.pick ? F(S.look) : '', opts: s.pick ? [] : order(f, s, S.opts).map((o, k) => ({ k, do: F(o.do) })),
  picked: o ? { do: F(o.do), then: F(o.then), send: '', got: s.got || [] } : null, chat: [], ask: false, file: { name: `Chapter ${s.ch}: ${CHAPTERS[s.ch - 1].title}`, href: `/${c.slug}/case` } }; };
const at = (c, s, u) => !!here.get(c.id)?.get(s.n)?.has(String(u.roblox_id || ''));
export const mine = (c, user) => { const f = cur(c.id); if (f?.state !== 'open') return null; const s = f.d.stops.find(s => s.state === 'here' && at(c, s, user)); return s ? card(c, f, s) : null; };
export const isCase = id => +id >= NO;

const fact = (f, w, k) => `${CAST[w].split(' ')[0]}: ${TRAITS[k].name.toLowerCase()}, ${TRAITS[k].who[f.d.traits[w][K.indexOf(k)]].toLowerCase()}`;
// a stop that proves something already known turns up something about the suspects instead, the ones least is known about first
const word = (f, n) => { const d = f.d, out = [], met = [...new Set(d.stops.filter(s => s.who != null && s.state === 'done').map(s => s.who))].filter(w => !d.cleared.includes(w)); while (out.length < n) { const w = mix(met).sort((a, b) => d.facts[a].length - d.facts[b].length)[0]; if (w == null || d.facts[w].length >= 7) break; const k = pick(K.filter(k => !d.facts[w].includes(k))); d.facts[w].push(k); out.push(fact(f, w, k)); } return out; };
// what one stop teaches: everything (a clue), one answer ruled out, or nothing
const learn = (f, s, S, g) => { const d = f.d; let k = S.clue; if (!k) return []; if (g === '-') return ['No evidence came out of this one']; if (k === '*') k = K.filter(x => d.known[x] == null).sort((a, b) => (d.not[a]?.length || 0) - (d.not[b]?.length || 0))[0]; if (!k) return ['It’s the same burglar', ...word(f, 4)];
  const v = d.traits[d.who][K.indexOf(k)], X = TRAITS[k]; if (d.known[k] != null) return ['It backs up what you had', ...word(f, g === '+' ? 2 : 1)]; if (g === '+') { d.known[k] = v; return [X.clue[v]]; }
  const L = d.not[k] ||= [], r = pick([0, 1, 2].filter(i => i !== v && !L.includes(i))); L.push(r); if (L.length === 2) { d.known[k] = v; return [X.not[r], `That leaves one answer. ${X.clue[v]}`]; } return [X.not[r]]; };
const meet = (f, s, g) => { const d = f.d, w = s.who, left = K.filter(k => !d.facts[w].includes(k)), n = g === '+' ? 4 : g === '=' ? 2 : 1, got = mix(left).slice(0, n); d.facts[w].push(...got); const redo = g === '-' && !s.again; if (redo) d.redo.push(w);
  return got.map(k => fact(f, w, k)).concat(redo ? [`There’s more to learn. You can visit ${CAST[w].split(' ')[0]} again in the next chapter`] : []); };
const moveOn = (c, f) => { const d = f.d; if (d.stops.some(s => s.state !== 'done') || f.state !== 'open') return; if (d.ch < 7 && !d.nextAt) { d.nextAt = now() + PACES[cfg(c).pace][1]; log(f, `Chapter ${d.ch} is finished.`); } };
export const act = (c, user, j) => { const f = cur(c.id), n = +j.id - NO, s = f && f.state === 'open' && Math.floor(n / 1000) === f.id ? f.d.stops[n % 1000] : null, me = T(user.roblox_name || user.name, 40), rid = String(user.roblox_id || ''); if (!s) return { error: 'That part of the case is closed.' };
  if (s.state === 'done') return { error: 'Someone has already finished here.' }; if (s.state === 'open' || !at(c, s, user)) return { error: 'You need to be there to do that.' };
  if (j.look) { s.looked = 1; save(f); return { ok: true, scene: card(c, f, s) }; } const S = STORY[s.i], o = order(f, s, S.opts)[+j.pick], d = f.d; if (!o) return { error: 'Pick what to do.' };
  s.pick = o.g; s.by = me; s.state = 'done'; s.done = now(); const m = d.crew[rid] ||= { name: me, n: 0 }; m.name = me; m.n++;
  s.got = s.who != null ? meet(f, s, o.g) : learn(f, s, S, o.g); log(f, `${me} worked “${words(f, S.title)}” at ${s.label.replace(/^House, /, 'the house by ')}.`);
  if (S.ch === 'arrest') { const sf = CAST[d.named].split(' ')[0]; if (d.named === d.who) { s.got = [`It’s ${CAST[d.named]}. The clock is under the stairs, and ${sf} is out of the back door`]; log(f, `${CAST[d.named]} is the ${NAME(d.game)}, and got away.`); chapter(c, f, 8); }
    else { d.cleared.push(d.named); d.wrong++; s.got = [`It isn’t ${CAST[d.named]}. ${sf} can prove it, and while you were here another house was hit`]; log(f, `${CAST[d.named]} was cleared. Another house was hit.`); add(c, f, by('extra')[0], { call: true }); } }
  if (S.ch === 'extra') { d.votes = {}; d.named = null; log(f, 'The officers can name someone again.'); }
  if (S.ch === 'hunt') { d.hunt++; add(c, f, by('hunt')[d.hunt] || by('caught')[0], { call: true }); }
  if (S.ch === 'caught') { f.state = 'done'; f.done = now(); s.got = [`${CAST[d.who]} is under arrest. Case closed`]; log(f, `${CAST[d.who]} was arrested by ${me}. Case closed.`); }
  const scene = card(c, f, s); if (s.key) { H.note(c, s.key, me, T(`${words(f, o.do)}. ${s.got.join('. ')}`, 290)); H.clear(c, s.key, me); } moveOn(c, f); save(f); H.cast(c, { id: scene.id, state: 'done' }); H.cast(c, { id: 0, file: 1 }); return { ok: true, scene }; };

// ── the board ──
const need = f => Math.min(2, Math.max(1, Object.keys(f.d.crew).length));
/** what the board shows. Never who did it, or a suspect's answers nobody has found out yet */
export const board = (c, user, staff) => { let f = cur(c.id); if (!f) return { none: true }; f = tick(c, f); const d = f.d, end = f.state === 'done', rid = String(user.roblox_id || ''), met = d.stops.filter(s => s.who != null).map(s => s.who), can = !!d.crew[rid] || staff;
  return { id: f.id, name: NAME(d.game), state: f.state, at: f.at, done: f.done || 0, ch: d.ch, nextAt: d.nextAt, chapters: CHAPTERS.slice(0, d.ch).map(x => ({ title: x.title, text: x.text })), of: CHAPTERS.length, can,
    stops: d.stops.map(s => { const F = t => words(f, t, s.nm), S = STORY[s.i], o = S.opts.find(o => o.g === s.pick); return { n: s.n, ch: s.ch, title: F(S.title), lead: F(S.lead), dept: S.dept, place: s.label, x: Math.round(s.x), z: Math.round(s.z), state: s.state, visit: s.who != null, again: !!s.again, by: s.by || '', when: s.done || 0, did: o ? F(o.do) : '', then: o ? F(o.then) : '', got: s.got || [] }; }),
    clues: K.map(k => ({ k, name: TRAITS[k].name, sure: d.known[k] != null ? TRAITS[k].clue[d.known[k]] : '', not: d.known[k] == null ? (d.not[k] || []).map(i => TRAITS[k].not[i]) : [], want: d.known[k] != null ? TRAITS[k].who[d.known[k]] : '' })),
    suspects: CAST.map((name, i) => ({ i, name, about: VISIT[i].lead, met: met.includes(i), facts: K.map((k, n) => d.facts[i].includes(k) ? TRAITS[k].who[d.traits[i][n]] : ''), out: d.out.includes(i), cleared: d.cleared.includes(i), votes: Object.entries(d.votes).filter(([, v]) => v === i).map(([r]) => d.crew[r]?.name || 'Staff'), mine: d.votes[rid] === i, guilty: end && d.who === i })).filter(s => s.met),
    naming: d.ch === 7 && d.named == null && !d.stops.some(s => s.state !== 'done') && !end, named: d.named != null && d.ch >= 7 ? CAST[d.named] : '', need: need(f), wrong: d.wrong,
    notes: d.notes.map(n => ({ id: n.id, by: n.by, t: n.t, x: n.x, mine: n.rid === rid || staff })), crew: Object.values(d.crew).sort((a, b) => b.n - a.n), log: d.log.slice(-60).reverse() }; };
export const edit = (c, user, j, staff) => { const f = cur(c.id), d = f?.d, rid = String(user.roblox_id || ''), me = T(user.roblox_name || user.name, 40); if (!f || f.state !== 'open') return { error: 'There’s no open case.' }; if (!d.crew[rid] && !staff) return { error: 'Work a stop on this case first, then you can write on the board.' };
  if (j.note) { const x = T(j.note, 240); if (!x) return { error: 'Write something first.' }; d.notes.push({ id: (d.notes.at(-1)?.id || 0) + 1, rid, by: me, t: now(), x }); d.notes = d.notes.slice(-60); }
  else if (j.unnote) { const n = d.notes.find(n => n.id === +j.unnote); if (!n || n.rid !== rid && !staff) return { error: 'That isn’t your note.' }; d.notes = d.notes.filter(x => x !== n); }
  else if (Number.isInteger(j.out)) { if (!CAST[j.out]) return { error: 'Pick a suspect.' }; d.out = d.out.includes(j.out) ? d.out.filter(x => x !== j.out) : [...d.out, j.out]; }
  else if (Number.isInteger(j.vote)) { const w = j.vote; if (d.ch !== 7 || d.named != null || d.stops.some(s => s.state !== 'done')) return { error: 'It isn’t time to name anyone yet.' }; if (!CAST[w] || d.cleared.includes(w)) return { error: 'They’ve already been cleared.' };
    if (d.votes[rid] === w) delete d.votes[rid]; else d.votes[rid] = w; const n = Object.values(d.votes).filter(v => v === w).length; if (n >= need(f)) { d.named = w; log(f, `The officers named ${CAST[w]}.`); add(c, f, by('arrest')[0], { call: true }); } }
  else return { error: 'Nothing to change.' }; save(f); H.cast(c, { id: 0, file: 1 }); return { ok: true, board: board(c, user, staff) }; };
export const summary = (c, prem) => { const f = cur(c.id), n = solved(c.id); return { on: !!f, state: f?.state || '', ch: f?.d.ch || 0, title: f ? CHAPTERS[f.d.ch - 1].title : '', left: f ? f.d.stops.filter(s => s.state !== 'done').length : 0, nextAt: f?.d.nextAt || 0, solved: n, again: !n || prem }; };
