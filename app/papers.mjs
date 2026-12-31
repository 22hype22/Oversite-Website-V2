// The papers in the phone's Wallet: a person's state ID and every license they hold. Nobody starts with any: each one is bought, all but the
// state ID after a test (five questions picked at random from app/quizbank.mjs, four right to pass), and each runs out and is renewed for less
// than a new one. Left too long, it has to be earned and bought again. A boating license lives in app/boats.mjs. Police suspend, revoke or
// reinstate them (app/pdlicense.mjs). Kept on the character being played.
import { db, now } from './db.mjs';
import * as boats from './boats.mjs';
import * as civ from './civ.mjs';
import { on as feature } from './features.mjs';
import { of as licensesOf, issuedBy, STRICT, state } from './pdlicense.mjs';
import { canSee } from './deskgate.mjs';
import { isEra } from './eramap.mjs';
import { auText } from './game.mjs';
import { BANK } from './quizbank.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS civ_papers (community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, who TEXT NOT NULL, kind TEXT NOT NULL, number TEXT NOT NULL, issued INTEGER NOT NULL,
  PRIMARY KEY (community_id, who, kind));
CREATE TABLE IF NOT EXISTS civ_tests (community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, who TEXT NOT NULL, kind TEXT NOT NULL, passed INTEGER NOT NULL DEFAULT 0, retry INTEGER NOT NULL DEFAULT 0,
  seen TEXT NOT NULL DEFAULT '[]', PRIMARY KEY (community_id, who, kind));`);
try { db.exec('ALTER TABLE civ_papers ADD COLUMN until INTEGER'); } catch (e) {}
const q = sql => db.prepare(sql), DAY = 864e5, AGAIN = 2 * 60e3, ASK = 5, NEED = 4;
// fee: a new one, renew: another term, days: how long it lasts
export const KINDS = { id: { name: 'State ID', pre: 'ID', fee: 25, renew: 15, days: 90 }, driver: { name: 'Driver’s license', pre: 'DL', fee: 150, renew: 60, days: 60, test: 1 }, firearm: { name: 'Firearms permit', pre: 'FP', fee: 300, renew: 120, days: 30, test: 1 },
  hunt: { name: 'Hunting license', pre: 'HL', fee: 100, renew: 40, days: 14, test: 1 }, fish: { name: 'Fishing license', pre: 'FL', fee: 50, renew: 20, days: 14, test: 1 }, boat: { name: 'Boating license', days: boats.TERM, test: 1 }, biz: { name: 'Business license', pre: 'BZ', fee: 500, renew: 200, days: 30, test: 1 } };
const near = k => Math.min(14, KINDS[k].days / 2) * DAY, LATE = 14 * DAY;   // renewed from two weeks before it ends until two weeks after
const rowOf = (cid, w, kind) => kind === 'boat' ? boats.row(cid, w) : q('SELECT number, issued, until FROM civ_papers WHERE community_id = ? AND who = ? AND kind = ?').get(cid, w, kind);
issuedBy((cid, w, kind) => kind !== 'boat' && KINDS[kind] && state(rowOf(cid, w, kind)));
const parts = w => w.startsWith('n:') ? ['', w.slice(2)] : [w.replace(/^r:/, ''), ''];
const cost = (c, kind) => { if (!civ.conf(c).on) return { fee: 0, renew: 0 }; if (kind !== 'boat') return KINDS[kind]; const fee = boats.conf(c).licenseFee; return { fee, renew: Math.round(fee * .4) }; };
const testOf = (cid, w, kind) => q('SELECT passed, retry, seen FROM civ_tests WHERE community_id = ? AND who = ? AND kind = ?').get(cid, w, kind) || { passed: 0, retry: 0, seen: '[]' };
const keepTest = (cid, w, kind, t) => q('INSERT OR REPLACE INTO civ_tests (community_id, who, kind, passed, retry, seen) VALUES (?, ?, ?, ?, ?, ?)').run(cid, w, kind, t.passed, t.retry, t.seen);

// one paper as it stands: police first, then whether it has run out. Papers from before there were terms start their clock when they're first seen here
const one = (c, w, kind, L) => { let r = rowOf(c.id, w, kind); if (r && !r.until) { r = { ...r, until: now() + KINDS[kind].days * DAY }; if (kind === 'boat') boats.setUntil(c.id, w, r.until); else q('UPDATE civ_papers SET until = ? WHERE community_id = ? AND who = ? AND kind = ?').run(r.until, c.id, w, kind); }
  const p = L.find(l => l.kind === kind), held = p && ['Suspended', 'Revoked'].includes(p.status) && feature(c, 'pd_licenses') ? p : null, t = now(), gone = !r || r.until + LATE < t;
  return { r, held, gone, status: held ? held.status : gone ? 'None' : r.until <= t ? 'Expired' : 'Valid', can: !!r && !gone && !held && r.until - t < near(kind) }; };
const kindsOf = c => Object.keys(KINDS).filter(k => k !== 'boat' || feature(c, 'boats'));

export const view = (c, user) => { const w = boats.who(c, user), L = licensesOf(c.id, ...parts(w.key), true), list = [], get = [], au = isEra(c.id), t = now();
  for (const kind of kindsOf(c)) { const K = KINDS[kind], x = one(c, w.key, kind, L), $ = cost(c, kind), name = au ? auText(K.name) : K.name;
    if (x.status === 'None') { const T = testOf(c.id, w.key, kind); get.push({ kind, name, fee: $.fee, renew: $.renew, days: K.days, test: !!K.test, passed: !!T.passed, wait: Math.max(0, T.retry - t), again: !!x.r }); continue; }
    list.push({ kind, name, status: x.status, until: x.held?.until || null, reason: x.held?.reason || '', by: x.held?.by || '', number: x.r?.number || '', issued: x.r?.issued || null, ends: x.r?.until || null, renew: $.renew, can: x.can, days: K.days }); }
  const B = feature(c, 'boats') ? boats.view(c, user, false, true) : null; return { who: w.name, linked: !!user.roblox_id, need: NEED, ask: ASK, list, get, boats: B ? B.boats : [], boatFee: B ? boats.regRenew(c) : 0, regDays: boats.TERM, weekly: civ.conf(c).on ? { reg: civ.conf(c).reg, ins: civ.conf(c).ins, biz: civ.conf(c).bizlic } : null }; };

// ── the tests ── kept here while they're being taken; the phone only ever holds the question it's on
const live = new Map(), mix = L => { const a = [...L]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const show = T => { const x = T.qs[T.n]; return { n: T.n + 1, of: ASK, topic: x.topic, q: x.q, a: x.o.map(o => o.t) }; };
const start = (c, w, kind) => { const K = KINDS[kind], T = testOf(c.id, w, kind); if (!K.test) return { error: 'There is no test for that one.' }; if (T.passed) return { error: 'You already passed. Buy it from Add in your Wallet.' };
  if (T.retry > now()) return { error: `You can try again in ${Math.ceil((T.retry - now()) / 60e3)} min.` };
  // five it hasn't asked this person lately
  const au = isEra(c.id), tx = s => au ? auText(s) : s, all = BANK[kind].map((x, i) => ({ ...x, i })).filter(x => !(au && x.us)), seen = JSON.parse(T.seen), fresh = all.filter(x => !seen.includes(x.i)), qs = mix(fresh.length >= ASK ? fresh : all).slice(0, ASK);
  const t = { kind, n: 0, right: 0, at: now(), qs: qs.map(x => ({ topic: tx(x.topic), q: tx(x.q), why: tx(x.why), o: mix(x.a.map((a, j) => ({ t: tx(a), ok: !j }))) })) }; live.set(`${c.id}:${w}`, t); if (live.size > 5000) live.delete(live.keys().next().value);
  keepTest(c.id, w, kind, { ...T, seen: JSON.stringify([...(fresh.length >= ASK ? seen : []), ...qs.map(x => x.i)]) }); return { ok: true, q: show(t) }; };
const answer = (c, w, j) => { const k = `${c.id}:${w}`, t = live.get(k); if (!t || now() - t.at > 30 * 60e3) return { error: 'That test ran out. Start it again.' }; if (+j.n !== t.n + 1) return { error: 'You already answered that one.' };
  const x = t.qs[t.n], a = x.o.findIndex(o => o.ok), ok = +j.pick === a; if (ok) t.right++; t.n++; const out = { ok: true, right: ok, answer: a, why: x.why }; if (t.n < ASK) return { ...out, q: show(t) };
  live.delete(k); const passed = t.right >= NEED; keepTest(c.id, w, t.kind, { ...testOf(c.id, w, t.kind), passed: passed ? 1 : 0, retry: passed ? 0 : now() + AGAIN }); return { ...out, done: { passed, right: t.right, of: ASK, need: NEED } }; };

const pay = (c, user, n, what) => { if (!n) return null; civ.ensure(c, user.id); const r = civ.move(c.id, user.id, -n, 'license', what); return r.error ? r : null; };
export const buy = (c, user, kind) => { const K = KINDS[kind], w = boats.who(c, user).key, x = one(c, w, kind, licensesOf(c.id, ...parts(w), true)); if (x.held) return { error: `Your ${K.name.toLowerCase()} is ${x.status.toLowerCase()}. Only police can reinstate it.` }; if (x.status === 'Valid') return { error: `You already have a ${K.name.toLowerCase()}.` }; if (x.status === 'Expired') return { error: 'You can still renew that one.' };
  const T = testOf(c.id, w, kind); if (K.test && !T.passed) return { error: 'Pass the test first.' }; const e = pay(c, user, cost(c, kind).fee, K.name); if (e) return e; if (K.test) keepTest(c.id, w, kind, { ...T, passed: 0 });
  const until = now() + K.days * DAY; if (kind === 'boat') return { ok: true, number: boats.give(c.id, w, until) };
  let number; for (let i = 0; i < 40; i++) { number = `${K.pre}-${100000 + Math.floor(Math.random() * 900000)}`; if (!q('SELECT 1 FROM civ_papers WHERE community_id = ? AND number = ?').get(c.id, number)) break; }
  q('INSERT OR REPLACE INTO civ_papers (community_id, who, kind, number, issued, until) VALUES (?, ?, ?, ?, ?, ?)').run(c.id, w, kind, number, now(), until); return { ok: true, number }; };
const renew = (c, user, kind) => { const K = KINDS[kind], w = boats.who(c, user).key, x = one(c, w, kind, licensesOf(c.id, ...parts(w), true)); if (!x.can) return { error: x.held ? `It is ${x.status.toLowerCase()}. Only police can reinstate it.` : x.gone ? 'That one has to be bought again.' : 'It’s too early to renew that one.' };
  const e = pay(c, user, cost(c, kind).renew, `Renewal: ${K.name}`); if (e) return e; const until = Math.max(now(), x.r.until) + K.days * DAY; if (kind === 'boat') boats.setUntil(c.id, w, until); else q('UPDATE civ_papers SET until = ? WHERE community_id = ? AND who = ? AND kind = ?').run(until, c.id, w, kind); return { ok: true, until }; };

export const act = (c, user, j) => { if (!user.roblox_id) return { error: 'Link your Roblox account first.' }; if (j.do === 'answer') return answer(c, boats.who(c, user).key, j); if (j.do === 'boat') return feature(c, 'boats') ? boats.renew(c, user, j.id) : { error: 'This server has switched off boats.' };
  const kind = String(j.kind || ''); if (!Object.hasOwn(KINDS, kind) || !kindsOf(c).includes(kind)) return { error: 'Pick a license.' }; const w = boats.who(c, user).key;
  if (j.do === 'start') { const x = one(c, w, kind, licensesOf(c.id, ...parts(w), true)); return x.status === 'None' ? start(c, w, kind) : { error: x.held ? `It is ${x.status.toLowerCase()}. Only police can reinstate it.` : 'You already have that one.' }; } return j.do === 'renew' ? renew(c, user, kind) : buy(c, user, kind); };
// opening a business takes a business license, for everyone who can get one
export const bizOk = (c, user) => !canSee(user) || state(rowOf(c.id, boats.who(c, user).key, 'biz')) === 'Valid' ? null : { error: 'You need a business license first. Get one in your phone’s Wallet: press Add on Cards.' };
