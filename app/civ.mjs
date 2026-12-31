// Civilian life (the Civilian tab): every server keeps its own economy. A civilian has a bank account, a character police
// see on a name lookup, the bills they owe and their 911 calls. Bills: the fine on every citation or arrest written against
// them, and a weekly registration and insurance bill for each car they registered as theirs. A bill left unpaid past its
// due date takes a late fee; an unpaid registration or insurance shows as Expired or Lapsed on the police plate lookup
// until it is paid. Money comes in as a weekly payment from the server and whatever staff grant.
// Housing: the owner lists homes; a civilian buys one outright, on a mortgage, or rents it. Rent, the mortgage payment and
// property tax are billed weekly like everything else, and a housing bill left overdue too long loses them the home
// (eviction for a renter, repossession for an owner).
// Businesses: a civilian registers one for a fee and renews its license weekly. It has its own account, hires through
// applications (each one comes with an automatic background check, and a business can refuse anyone with a felony, a
// recent arrest, an active warrant, no license or unpaid debts), pays wages weekly from its account, and bills customers.
import { db, now, communities, licenses, members } from './db.mjs';
import { on as feature } from './features.mjs';
import * as chars from './chars.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS civ_accounts (community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0, autopay INTEGER NOT NULL DEFAULT 1, paid_at INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, PRIMARY KEY (community_id, user_id));
CREATE TABLE IF NOT EXISTS civ_tx (id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL,
  amount INTEGER NOT NULL, balance INTEGER NOT NULL, kind TEXT NOT NULL, memo TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS civ_tx_u ON civ_tx (community_id, user_id, at);
CREATE TABLE IF NOT EXISTS civ_chars (community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL,
  first TEXT NOT NULL DEFAULT '', last TEXT NOT NULL DEFAULT '', dob TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
  occupation TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL, PRIMARY KEY (community_id, user_id));
CREATE TABLE IF NOT EXISTS civ_bills (id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL,
  kind TEXT NOT NULL, ref TEXT NOT NULL, label TEXT NOT NULL, amount INTEGER NOT NULL, issued INTEGER NOT NULL, due INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open', late INTEGER NOT NULL DEFAULT 0, paid_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS civ_bills_ref ON civ_bills (community_id, ref);
CREATE INDEX IF NOT EXISTS civ_bills_u ON civ_bills (community_id, user_id, status);
CREATE TABLE IF NOT EXISTS civ_calls (id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL,
  name TEXT NOT NULL, dept TEXT NOT NULL, location TEXT NOT NULL, details TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS civ_props (id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'House', address TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL DEFAULT 0, rent INTEGER NOT NULL DEFAULT 0,
  owner_id INTEGER, mode TEXT NOT NULL DEFAULT '', loan_left INTEGER NOT NULL DEFAULT 0, loan_weekly INTEGER NOT NULL DEFAULT 0, since INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS civ_props_c ON civ_props (community_id, owner_id);
CREATE TABLE IF NOT EXISTS civ_biz (id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, owner_id INTEGER NOT NULL,
  name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'Store', address TEXT NOT NULL DEFAULT '', about TEXT NOT NULL DEFAULT '', balance INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active', hiring INTEGER NOT NULL DEFAULT 0, reqs TEXT NOT NULL DEFAULT '{}', paid_wk INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS civ_staff (biz_id INTEGER NOT NULL REFERENCES civ_biz(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, title TEXT NOT NULL DEFAULT 'Employee',
  wage INTEGER NOT NULL DEFAULT 0, hired INTEGER NOT NULL, PRIMARY KEY (biz_id, user_id));
CREATE TABLE IF NOT EXISTS civ_apps (id INTEGER PRIMARY KEY, biz_id INTEGER NOT NULL REFERENCES civ_biz(id) ON DELETE CASCADE, user_id INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Pending', bg TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL, decided INTEGER);
CREATE TABLE IF NOT EXISTS civ_btx (id INTEGER PRIMARY KEY, biz_id INTEGER NOT NULL REFERENCES civ_biz(id) ON DELETE CASCADE, amount INTEGER NOT NULL, balance INTEGER NOT NULL, memo TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);`);
chars.carryOver();
const q = sql => db.prepare(sql);
export const T = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
export const DAY = 864e5, WEEK = 7 * DAY;
// the economy runs on real time: a week is seven days. It ran on ER:LC time before (a 24-minute day, a week every
// 2 h 48 min), so weekly bill refs now carry a "w" and wages count real weeks in paid_rw; the old numbers never collide.
export const GDAY = DAY, GWEEK = WEEK;
try { db.exec('ALTER TABLE civ_biz ADD COLUMN paid_rw INTEGER'); } catch (e) {}
try { db.exec('ALTER TABLE civ_biz ADD COLUMN fee INTEGER NOT NULL DEFAULT 0'); } catch (e) {}   // what registering cost, handed back if staff turn it down
// the job ad: what the work is called, the weekly pay on offer (0 and 0 = not said), and when hiring was switched on
for (const x of ["role TEXT NOT NULL DEFAULT ''", 'pay_lo INTEGER NOT NULL DEFAULT 0', 'pay_hi INTEGER NOT NULL DEFAULT 0', 'posted INTEGER NOT NULL DEFAULT 0']) try { db.exec('ALTER TABLE civ_biz ADD COLUMN ' + x); } catch (e) {}
// a car is billed only once its owner registers it (own). The first time this runs, the car bills from the old rule
// (every car driven) are dropped and every car's papers are set good again.
try { db.exec('ALTER TABLE pd_vehicles ADD COLUMN own INTEGER NOT NULL DEFAULT 0'); db.exec('ALTER TABLE pd_vehicles ADD COLUMN own_at INTEGER NOT NULL DEFAULT 0');
  db.exec("UPDATE civ_bills SET status = 'Void' WHERE kind IN ('reg', 'ins') AND status IN ('Open', 'Overdue')");
  db.exec("UPDATE pd_vehicles SET reg = 'Valid' WHERE reg = 'Expired'"); db.exec("UPDATE pd_vehicles SET ins = 'Active' WHERE ins = 'Lapsed'"); } catch (e) {}
export const money = n => '$' + Math.round(n).toLocaleString('en-US');

// ── the server's settings (Settings in the Civilian tab, owner and co-owners) ──
// housing: tax is a yearly % of the price, billed by the week; a mortgage takes `down`% up front and the rest plus `rate`% over `weeks`;
// `evict` is how many days a housing bill may sit overdue before the home is lost
// businesses: `bizfee` to register, `bizlic` a week to keep the license, `biztax` percent of what they earn (when Business tax is on)
const DEFAULTS = { on: true, start: 5000, weekly: 750, reg: 150, ins: 200, late: 10, grace: 3, tax: 2, down: 20, weeks: 26, rate: 10, evict: 7, bizfee: 2500, bizlic: 250, biztax: 5, showpay: 200 };
const LIMITS = { start: [0, 1e7], weekly: [0, 1e6], reg: [0, 1e5], ins: [0, 1e5], late: [0, 100], grace: [1, 14], tax: [0, 20], down: [0, 100], weeks: [1, 260], rate: [0, 100], evict: [1, 60], bizfee: [0, 1e7], bizlic: [0, 1e6], biztax: [0, 50], showpay: [0, 1e5] };
export const conf = c => { const s = c.settings.civ || {}, out = { ...DEFAULTS };
  for (const k of Object.keys(LIMITS)) if (Number.isFinite(+s[k])) out[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], Math.round(+s[k])));
  out.on = s.on !== false; out.bizapprove = s.bizapprove === true; out.since = +s.since || 0; out.names = s.names === 'roleplay' ? 'roleplay' : 'roblox'; out.maxchars = chars.limit({ settings: { civ: { ...s, names: 'roleplay' } } }); return out; };
export const saveConf = (c, j, save) => { const s = { ...(c.settings.civ || {}) };
  for (const k of Object.keys(LIMITS)) if (j[k] != null && Number.isFinite(+j[k])) s[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], Math.round(+j[k])));
  if (j.on != null) s.on = !!j.on; if (j.bizapprove != null) s.bizapprove = !!j.bizapprove; if (j.names != null) s.names = j.names === 'roleplay' ? 'roleplay' : 'roblox';
  if (j.maxchars != null && Number.isFinite(+j.maxchars)) s.maxchars = Math.min(chars.MAX, Math.max(1, Math.round(+j.maxchars)));
  c.settings.civ = s; save(); chars.forget(c.id); return { ok: true, conf: conf(c) }; };

// ── accounts ──
const acct = (cid, uid) => q('SELECT * FROM civ_accounts WHERE community_id = ? AND user_id = ?').get(cid, uid);
// a civilian's account, opened with the server's starting balance the first time it is needed
export const ensure = (c, uid) => { let a = acct(c.id, uid); if (a) return a; const cf = conf(c), t = now();
  // the economy starts with the first account: fines and car bills count from then, never backdated
  if (!cf.since) { const fresh = communities.byId(c.id); fresh.settings.civ = { ...(fresh.settings.civ || {}), since: t }; communities.saveSettings(c.id, fresh.settings); c.settings.civ = fresh.settings.civ; }
  q('INSERT OR IGNORE INTO civ_accounts (community_id, user_id, balance, autopay, paid_at, created) VALUES (?, ?, 0, 1, ?, ?)').run(c.id, uid, t, t);
  if (cf.start && feature(c, 'startcash')) move(c.id, uid, cf.start, 'deposit', 'Opening balance'); return acct(c.id, uid); };
// money in (positive) or out (negative); never below zero unless forced (a fine paid by staff, say)
export const move = (cid, uid, amount, kind, memo, force = false) => { const a = acct(cid, uid); if (!a) return { error: 'No account.' }; amount = Math.round(amount);
  if (!force && amount < 0 && a.balance + amount < 0) return { error: `Not enough money. You have ${money(a.balance)}.` };
  const bal = a.balance + amount; q('UPDATE civ_accounts SET balance = ? WHERE community_id = ? AND user_id = ?').run(bal, cid, uid);
  q('INSERT INTO civ_tx (community_id, user_id, amount, balance, kind, memo, at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(cid, uid, amount, bal, kind, T(memo, 120), now()); return { ok: true, balance: bal }; };

// ── character: what police see on a name lookup; the one they are playing when the server uses roleplay characters (app/chars.mjs) ──
export const charOf = (cid, uid) => { const ch = chars.active(cid, uid); return ch && { id: ch.id, key: ch.key, ...Object.fromEntries([...Object.keys(chars.FIELDS), ...Object.keys(chars.EXTRA)].map(k => [k, ch[k]])) }; };
export const saveChar = (c, user, j) => chars.save(c, user, j);
// the police key their record is under: the character they are playing, or their Roblox account
const personKey = (c, user) => chars.roleplay(c) ? chars.active(c.id, user.id)?.key || '-' : user.roblox_id ? String(user.roblox_id) : '-';
// every key a player's fines can be written under: their Roblox account and each of their characters
const keysOf = (c, user) => [user.roblox_id ? String(user.roblox_id) : '', ...chars.list(c.id, user.id).map(ch => ch.key)].filter(Boolean);

// ── bills ──
const bill = (cid, uid, kind, ref, label, amount, issued, due) =>
  q('INSERT OR IGNORE INTO civ_bills (community_id, user_id, kind, ref, label, amount, issued, due) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(cid, uid, kind, ref, T(label, 120), Math.round(amount), issued, due).changes;
const billRow = b => ({ id: b.id, kind: b.kind, label: b.label, amount: b.amount, issued: b.issued, due: b.due, status: b.status, late: !!b.late, paid_at: b.paid_at || null, plate: b.kind === 'reg' || b.kind === 'ins' ? b.ref.split(':')[1] : '' });
// a car's registration or insurance is good again once nothing of that kind is still overdue on it
const fixVehicle = (cid, plate) => { const late = k => !!q("SELECT 1 FROM civ_bills WHERE community_id = ? AND kind = ? AND ref LIKE ? AND status = 'Overdue'").get(cid, k, `${k}:${plate}:%`);
  q('UPDATE pd_vehicles SET reg = ?, ins = ? WHERE community_id = ? AND plate = ?').run(late('reg') ? 'Expired' : 'Valid', late('ins') ? 'Lapsed' : 'Active', cid, plate); };
const settle = (cid, b) => { q("UPDATE civ_bills SET status = 'Paid', paid_at = ? WHERE id = ?").run(now(), b.id);
  if (b.kind === 'fine') { const rid = +b.ref.split(':')[1], r = q('SELECT data FROM pd_records WHERE community_id = ? AND id = ?').get(cid, rid);
    if (r) { const d = JSON.parse(r.data || '{}'); d.paid_at = now(); d.paid_by = 'Civilian bank'; q('UPDATE pd_records SET data = ? WHERE community_id = ? AND id = ?').run(JSON.stringify(d), cid, rid); hooks.finePaid(cid, rid); } }
  if (b.kind === 'reg' || b.kind === 'ins') fixVehicle(cid, b.ref.split(':')[1]);
  if (b.kind === 'court') { const payee = +b.ref.split(':')[2]; if (acct(cid, payee)) move(cid, payee, b.amount, 'court', `Paid by ${who(b.user_id)}: ${b.label.replace(/: owed to .*/, '')}`); }
  if (b.kind === 'inv') { const z = biz(cid, b.ref.split(':')[1]); if (z) { bizEarn(cid, z.id, b.amount, `Paid: ${b.label}`); hooks.commission(cid, z, +b.ref.split(':')[3] || 0, b.amount); } }
  if (b.kind === 'lic') { const z = biz(cid, b.ref.split(':')[1]); if (z && z.status === 'Suspended' && !q("SELECT 1 FROM civ_bills WHERE community_id = ? AND kind = 'lic' AND ref LIKE ? AND status = 'Overdue'").get(cid, `lic:${z.id}:%`))
    q("UPDATE civ_biz SET status = 'Active' WHERE id = ?").run(z.id); }
  if (b.kind === 'mort') { const p = prop(cid, b.ref.split(':')[1]); if (p && p.owner_id === b.user_id && p.mode === 'mortgage') { const left = Math.max(0, p.loan_left - p.loan_weekly);
    q('UPDATE civ_props SET loan_left = ?, mode = ? WHERE id = ?').run(left, left ? 'mortgage' : 'own', p.id); } } };
// the fine on a citation or arrest, billed to the person it was written against (once: the ref is unique)
const FINE_SQL = "SELECT id, kind, subject_rid, data, at FROM pd_records WHERE community_id = ? AND kind IN ('citation', 'arrest') AND at >= ? AND subject_rid = ?";
const billFine = (cid, uid, r, cf) => { const d = JSON.parse(r.data || '{}'); if (!(d.fine > 0) || d.paid_at) return;
  bill(cid, uid, 'fine', `rec:${r.id}`, `${r.kind === 'arrest' ? 'Arrest' : 'Citation'} fine: ${(d.charges || []).map(x => x.title).slice(0, 2).join(', ')}`, d.fine, r.at, r.at + cf.grace * GDAY); };
// a court judgment or settlement (app/court.mjs): billed to the side that owes it; paying the bill pays the other side
export const courtBill = (c, b, caseId) => { ensure(c, b.payer); ensure(c, b.payee); const t = now();
  return bill(c.id, b.payer, 'court', `court:${caseId}:${b.payee}`, `Court ${b.num}: owed to ${who(b.payee)}`, b.amount, t, t + conf(c).grace * GDAY); };
export const pay = (c, user, id) => { const b = q('SELECT * FROM civ_bills WHERE community_id = ? AND id = ? AND user_id = ?').get(c.id, +id || 0, user.id);
  if (!b) return { error: 'That bill is gone.' }; if (b.status === 'Paid' || b.status === 'Void') return { error: 'That bill is already settled.' };
  ensure(c, user.id); const m = move(c.id, user.id, -b.amount, 'bill', b.label); if (m.error) return m; settle(c.id, b); return { ok: true }; };
// one civilian pays another. Both sides move together or not at all
const DAILY = 100000;   // or ten times the server's starting money, whichever is more: the most one person can send in a day, so a pile of spare accounts can't be emptied into one
const mayPay = (c, user, amount) => { const cf = conf(c), n = Math.round(+amount); if (!cf.on) return { error: 'This server has its economy switched off.' }; if (!Number.isFinite(n) || n < 1) return { error: 'Enter an amount.' };
  const a = ensure(c, user.id); if (now() - a.created < GDAY) return { error: 'A new account can send money after its first day.' };
  const out = -(q("SELECT COALESCE(SUM(amount), 0) n FROM civ_tx WHERE community_id = ? AND user_id = ? AND kind = 'send' AND amount < 0 AND at > ?").get(c.id, user.id, now() - GDAY).n); const cap = Math.max(DAILY, cf.start * 10); return out + n > cap ? { error: `You can send ${money(Math.max(0, cap - out))} more today.` } : { n }; };
const whole = f => { db.exec('BEGIN'); try { const r = f(); db.exec(r.error ? 'ROLLBACK' : 'COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
export const send = (c, user, to, amount) => { const { n, error } = mayPay(c, user, amount); if (error) return { error }; ensure(c, to);
  return whole(() => { const m = move(c.id, user.id, -n, 'send', `To ${who(to)}`); if (m.error) return m; move(c.id, to, n, 'send', `From ${who(user.id)}`); return { ok: true, balance: m.balance }; }); };
// paying somebody on Roblox who isn't in this server yet: the money leaves the sender now and waits under their Roblox ID. It lands the first
// time that person opens this server with the same Roblox account linked. The sender can take it back until then, and after 30 days it comes back by itself
db.exec(`CREATE TABLE IF NOT EXISTS civ_held (id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, from_uid INTEGER NOT NULL, roblox_id TEXT NOT NULL, name TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS civ_held_r ON civ_held (community_id, roblox_id); CREATE INDEX IF NOT EXISTS civ_held_f ON civ_held (community_id, from_uid)`);
export const hold = (c, user, rid, name, amount) => { const { n, error } = mayPay(c, user, amount); if (error) return { error };
  return whole(() => { const m = move(c.id, user.id, -n, 'send', `To ${name}`); if (m.error) return m; q('INSERT INTO civ_held (community_id, from_uid, roblox_id, name, amount, at) VALUES (?, ?, ?, ?, ?, ?)').run(c.id, user.id, String(rid), name, n, now()); return { ok: true, held: true, balance: m.balance }; }); };
const lift = h => q('DELETE FROM civ_held WHERE id = ?').run(h.id).changes === 1;
export const unhold = (c, user, id) => { const h = q('SELECT * FROM civ_held WHERE community_id = ? AND id = ? AND from_uid = ?').get(c.id, +id || 0, user.id); if (!h) return { error: 'They already have it.' }; return whole(() => lift(h) ? move(c.id, user.id, h.amount, 'refund', `Back from ${h.name}`) : { error: 'They already have it.' }); };
export const heldBy = (c, user) => { for (const h of q('SELECT id FROM civ_held WHERE community_id = ? AND from_uid = ? AND at < ?').all(c.id, user.id, now() - 30 * GDAY)) unhold(c, user, h.id); return q('SELECT * FROM civ_held WHERE community_id = ? AND from_uid = ? ORDER BY id DESC LIMIT 60').all(c.id, user.id); };
const landHeld = (c, user) => { if (!user.roblox_id || !members.role(c.id, user.id)) return []; const L = q('SELECT * FROM civ_held WHERE community_id = ? AND roblox_id = ?').all(c.id, String(user.roblox_id)); return L.filter(h => whole(() => lift(h) ? move(c.id, user.id, h.amount, 'send', `From ${who(h.from_uid)}`) : { error: 'gone' }).ok).map(h => ({ who: who(h.from_uid), amount: h.amount })); };
// register a car as yours (it is billed registration and insurance each week from then on) or take it off again
// (no new bills; what is already owed on it stays owed)
export const setCar = (c, plate, on) => { q('UPDATE pd_vehicles SET own = ?, own_at = ? WHERE community_id = ? AND plate = ?').run(on ? 1 : 0, on ? now() : 0, c.id, plate); return { ok: true }; };
export const setAutopay = (c, user, on) => { ensure(c, user.id); q('UPDATE civ_accounts SET autopay = ? WHERE community_id = ? AND user_id = ?').run(on ? 1 : 0, c.id, user.id); return { ok: true }; };

// ── the weekly cycle, run every few minutes for each server: weekly pay, new bills, autopay, then what is now overdue ──
export const cycle = c => { const cf = conf(c); if (!cf.on) return;
  const t = now(), cid = c.id, since = cf.since; if (!since) return;   // nobody has opened an account yet
  const holders = q('SELECT a.*, u.roblox_id AS rid, u.roblox_name AS rname FROM civ_accounts a JOIN users u ON u.id = a.user_id WHERE a.community_id = ?').all(cid);
  const byRid = new Map(holders.filter(h => h.rid).map(h => [String(h.rid), h])), byUid = new Map(holders.map(h => [h.user_id, h]));
  for (const ch of q('SELECT id, user_id FROM civ_characters WHERE community_id = ?').all(cid)) { const h = byUid.get(ch.user_id); if (h) byRid.set('c' + ch.id, h); }
  db.exec('BEGIN'); try {
    if (feature(c, 'payday')) for (const h of holders) if (cf.weekly && t - h.paid_at >= GWEEK) { q('UPDATE civ_accounts SET paid_at = ? WHERE community_id = ? AND user_id = ?').run(t, cid, h.user_id); move(cid, h.user_id, cf.weekly, 'deposit', 'Weekly payment'); }
    // a fine for every citation and arrest written since the economy began, billed to whoever it was written against
    for (const r of q("SELECT id, kind, subject_rid, data, at FROM pd_records WHERE community_id = ? AND kind IN ('citation', 'arrest') AND at >= ? AND subject_rid <> ''").all(cid, since)) {
      if (!feature(c, 'fines')) break; const h = byRid.get(String(r.subject_rid)); if (h) billFine(cid, h.user_id, r, cf); }
    // each week, registration and insurance on every car its owner registered (never a department's); a car registered
    // partway through a week gets the full grace from that moment
    const wk = Math.floor((t - since) / GWEEK), wkStart = since + wk * GWEEK;
    if (feature(c, 'cars')) for (const v of q('SELECT plate, model, owner_rid, own_at FROM pd_vehicles WHERE community_id = ? AND owner_rid <> \'\' AND civ = 1 AND own = 1').all(cid)) {
      const h = byRid.get(String(v.owner_rid)); if (!h) continue; const car = `${v.model || 'Vehicle'} (${v.plate})`, carDue = Math.max(wkStart, v.own_at) + cf.grace * GDAY;
      if (cf.reg) bill(cid, h.user_id, 'reg', `reg:${v.plate}:w${wk}`, `Registration, ${car}`, cf.reg, wkStart, carDue);
      if (cf.ins) bill(cid, h.user_id, 'ins', `ins:${v.plate}:w${wk}`, `Insurance, ${car}`, cf.ins, wkStart, carDue); }
    // each week, rent, the mortgage payment and property tax on every home, except in the week it was moved into (paid up front)
    if (feature(c, 'housing')) for (const p of q('SELECT * FROM civ_props WHERE community_id = ? AND owner_id IS NOT NULL').all(cid)) { if (p.since >= wkStart) continue;
      const due = wkStart + cf.grace * GDAY, where = `${p.name}${p.address ? ', ' + p.address : ''}`;
      if (p.mode === 'rent' && p.rent) bill(cid, p.owner_id, 'rent', `rent:${p.id}:w${wk}`, `Rent, ${where}`, p.rent, wkStart, due);
      if (p.mode === 'mortgage' && p.loan_left > 0) bill(cid, p.owner_id, 'mort', `mort:${p.id}:w${wk}`, `Mortgage, ${where}`, Math.min(p.loan_weekly, p.loan_left), wkStart, due);
      const tax = p.mode === 'rent' || !feature(c, 'proptax') ? 0 : Math.round(p.price * cf.tax / 100 / 52); if (tax) bill(cid, p.owner_id, 'tax', `tax:${p.id}:w${wk}`, `Property tax, ${where}`, tax, wkStart, due); }
    // each week, every business's license, and its wages paid from the business account (staff hear about it when it cannot pay)
    if (feature(c, 'biz')) for (const z of q('SELECT * FROM civ_biz WHERE community_id = ?').all(cid)) {
      if (cf.bizlic && feature(c, 'bizlic') && z.created < wkStart && z.status !== 'Pending') bill(cid, z.owner_id, 'lic', `lic:${z.id}:w${wk}`, `Business license, ${z.name}`, cf.bizlic, wkStart, wkStart + cf.grace * GDAY);
      if (z.paid_rw != null && z.paid_rw >= wk) continue; q('UPDATE civ_biz SET paid_rw = ? WHERE id = ?').run(wk, z.id);
      if (z.paid_rw == null) continue;   // first run on real weeks: this week's wages were already paid under the old clock
      for (const w of q('SELECT * FROM civ_staff WHERE biz_id = ? AND wage > 0').all(z.id)) { const cur = biz(cid, z.id);
        if (cur.balance < w.wage) { note(cid, w.user_id, `${z.name} could not pay your wage this week.`); note(cid, z.owner_id, `${z.name} could not pay a wage of ${money(w.wage)}: the business account is short.`); continue; }
        bizMove(z.id, -w.wage, 'Wages'); move(cid, w.user_id, w.wage, 'wage', `Wage from ${z.name}`); } }
    // autopay, oldest first, as far as the money goes
    if (feature(c, 'autopay')) for (const h of holders) { if (!h.autopay) continue; let bal = acct(cid, h.user_id).balance;
      for (const b of q("SELECT * FROM civ_bills WHERE community_id = ? AND user_id = ? AND status IN ('Open', 'Overdue') ORDER BY due").all(cid, h.user_id)) {
        if (b.amount > bal) break; move(cid, h.user_id, -b.amount, 'bill', b.label + ' (autopay)'); settle(cid, b); bal -= b.amount; } }
    // past due: a late fee once, and the car's papers go bad on the plate lookup
    for (const b of q("SELECT * FROM civ_bills WHERE community_id = ? AND status = 'Open' AND due < ?").all(cid, t)) {
      q("UPDATE civ_bills SET status = 'Overdue', late = 1, amount = ? WHERE id = ?").run(b.amount + (feature(c, 'latefees') ? Math.round(b.amount * cf.late / 100) : 0), b.id);
      if (b.kind === 'reg' || b.kind === 'ins') fixVehicle(cid, b.ref.split(':')[1]); }
    // a housing bill overdue too long: the renter is evicted, the owner's home is repossessed; it goes back on the market and the debt stays
    if (feature(c, 'evictions')) for (const b of q("SELECT * FROM civ_bills WHERE community_id = ? AND status = 'Overdue' AND kind IN ('rent', 'mort', 'tax') AND due < ?").all(cid, t - cf.evict * GDAY)) {
      const p = prop(cid, b.ref.split(':')[1]); if (!p || p.owner_id !== b.user_id) continue; release(p);
      note(cid, b.user_id, `${p.mode === 'rent' ? 'Evicted from' : 'Repossessed:'} ${p.name}. ${b.label} went unpaid.`); }
    // a license overdue too long suspends the business: no hiring and no bills to customers until it is paid
    if (feature(c, 'bizlic')) for (const b of q("SELECT * FROM civ_bills WHERE community_id = ? AND status = 'Overdue' AND kind = 'lic' AND due < ?").all(cid, t - cf.evict * GDAY)) {
      const z = biz(cid, b.ref.split(':')[1]); if (!z || z.status !== 'Active') continue; q("UPDATE civ_biz SET status = 'Suspended' WHERE id = ?").run(z.id);
      note(cid, z.owner_id, `${z.name} is suspended until its license is paid.`); }
    db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); console.log(`civ cycle ${c.slug}:`, e.message); } };

// ── 911 from the Civilian tab: it goes on every Dispatch board as an emergency call, the way a call made in game does ──
const DEPT_TEAM = { pd: 'Police', fd: 'Fire', dot: 'DOT' };
const callGap = new Map();
export const call911 = (c, user, j, pos = null) => { if (!civCallsXZ) { civCallsXZ = true; if (!q('PRAGMA table_info(civ_calls)').all().some(x => x.name === 'x')) db.exec('ALTER TABLE civ_calls ADD COLUMN x REAL; ALTER TABLE civ_calls ADD COLUMN z REAL'); }
  const k = `${c.id}:${user.id}`; if (now() - (callGap.get(k) || 0) < 60000) return { error: 'You just called. Wait a minute before calling again.' };
  const location = T(j.location, 80), details = T(j.details, 300), dept = DEPT_TEAM[j.dept] ? j.dept : 'pd';
  if (!location) return { error: 'Say where the emergency is (a postal or a place).' }; if (!details) return { error: 'Say what is happening.' };
  const ch = charOf(c.id, user.id), name = ch ? `${ch.first} ${ch.last}` : (user.roblox_name || user.name || 'Caller');
  q('INSERT INTO civ_calls (community_id, user_id, name, dept, location, details, at, x, z) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(c.id, user.id, T(name, 60), dept, location, details, now(), pos?.x ?? null, pos?.z ?? null);
  callGap.set(k, now()); return { ok: true }; };
// a call an automation puts on the board, alongside 911 calls from the Civilian tab
// pos: where it is on the map ([x, z] map pixels, like ER:LC's own calls), when known
export const autoCall = (c, dept, location, details, pos = null) => { if (!civCallsXZ) { civCallsXZ = true; if (!q('PRAGMA table_info(civ_calls)').all().some(x => x.name === 'x')) db.exec('ALTER TABLE civ_calls ADD COLUMN x REAL; ALTER TABLE civ_calls ADD COLUMN z REAL'); }
  const xz = Array.isArray(pos) && pos.every(Number.isFinite) ? pos : [null, null];
  return q('INSERT INTO civ_calls (community_id, user_id, name, dept, location, details, at, x, z) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(c.id, 0, 'Oversite', DEPT_TEAM[dept] ? dept : 'pd', T(location, 80) || 'Unknown location', T(details, 300), now(), xz[0], xz[1]); };
// a call from Living City (app/city.mjs): someone who isn't a player, at a place on the map. Gives back the call's key on the board
export const cityCall = (c, dept, location, details, name, pri, pos) => { const key = dispatchCall(c, '', dept, location, details, pri), id = +/^CIV(\d+)/.exec(key)[1]; q('UPDATE civ_calls SET name = ?, x = ?, z = ? WHERE id = ?').run(T(name, 60), pos[0], pos[1], id); return key; };
let civCallsXZ = false;
// a call a dispatcher writes on the board by hand, with the priority they give it (1 urgent, 2 normal, 3 low)
let civCallsPri = false;
export const dispatchCall = (c, by, dept, location, details, pri) => { if (!civCallsXZ) { civCallsXZ = true; if (!q('PRAGMA table_info(civ_calls)').all().some(x => x.name === 'x')) db.exec('ALTER TABLE civ_calls ADD COLUMN x REAL; ALTER TABLE civ_calls ADD COLUMN z REAL'); }
  if (!civCallsPri) { civCallsPri = true; if (!q('PRAGMA table_info(civ_calls)').all().some(x => x.name === 'pri')) db.exec('ALTER TABLE civ_calls ADD COLUMN pri INTEGER'); }
  const at = now(), id = q('INSERT INTO civ_calls (community_id, user_id, name, dept, location, details, at, pri) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(c.id, 0, T(`Dispatch: ${by || 'Dispatch'}`, 60), DEPT_TEAM[dept] ? dept : 'pd', T(location, 80), T(details, 300), at, [1, 2, 3].includes(pri) ? pri : 2).lastInsertRowid;
  return `CIV${id}@${Math.floor(at / 1000)}`; };
// the calls still open (the last hour, not cleared on the board) added to the snapshot every CAD reads, as ER:LC lists its own
export const withCalls = (cid, body, cleared) => { const open = q('SELECT * FROM civ_calls WHERE community_id = ? AND at >= ?').all(cid, now() - 3600000)
    .filter(r => !cleared[`CIV${r.id}@${Math.floor(r.at / 1000)}`]); if (!open.length) return body;
  let j; try { j = JSON.parse(body); } catch (e) { return body; }
  // the feed's answer can already carry them (a cached answer read again): never add the same call twice
  const have = new Set((Array.isArray(j.EmergencyCalls) ? j.EmergencyCalls : []).map(k => String(k.CallNumber ?? ''))); const add = open.filter(r => !have.has(`CIV${r.id}`)); if (!add.length) return body;
  j.EmergencyCalls = [...(Array.isArray(j.EmergencyCalls) ? j.EmergencyCalls : []), ...add.map(r => ({ CallNumber: `CIV${r.id}`, Team: DEPT_TEAM[r.dept] || 'Police',
    Description: /^Dispatch: /.test(r.name || '') ? `${r.details} (${String(r.name).replace(/^Dispatch: /, 'dispatch ')})` : `${r.details} (caller ${r.name})`, PositionDescriptor: r.location, StartedAt: Math.floor(r.at / 1000), ...([1, 2, 3].includes(r.pri) ? { Priority: r.pri } : {}), ...(Number.isFinite(r.x) && Number.isFinite(r.z) ? { Position: [r.x, r.z] } : {}) }))];
  return JSON.stringify(j); };

// ── housing ──
const prop = (cid, id) => q('SELECT * FROM civ_props WHERE community_id = ? AND id = ?').get(cid, +id || 0);
const release = p => q("UPDATE civ_props SET owner_id = NULL, mode = '', loan_left = 0, loan_weekly = 0, since = 0 WHERE id = ?").run(p.id);
export const note = (cid, uid, memo) => { const a = acct(cid, uid); if (a) q('INSERT INTO civ_tx (community_id, user_id, amount, balance, kind, memo, at) VALUES (?, ?, 0, ?, ?, ?, ?)').run(cid, uid, a.balance, 'notice', T(memo, 120), now()); };
const propRow = p => ({ id: p.id, name: p.name, kind: p.kind, address: p.address, price: p.price, rent: p.rent, mode: p.mode, loan_left: p.loan_left, loan_weekly: p.loan_weekly, since: p.since });
const MAX_HOMES = 3;
// what moving in costs, shown on the listing before anyone commits
const terms = (cf, p) => { const down = Math.round(p.price * cf.down / 100), loan = Math.round((p.price - down) * (1 + cf.rate / 100));
  return { cash: p.price, down, loan, loan_weekly: Math.ceil(loan / cf.weeks), weeks: cf.weeks, tax: Math.round(p.price * cf.tax / 100 / 52) }; };
export const moveIn = (c, user, j) => { const cf = conf(c), p = prop(c.id, j.id), how = ['cash', 'mortgage', 'rent'].includes(j.how) ? j.how : '';
  if (!p) return { error: 'That home is gone.' }; if (p.owner_id) return { error: 'Someone already lives there.' }; if (!how) return { error: 'Buy it or rent it?' };
  if (how === 'rent' ? !p.rent : !p.price) return { error: how === 'rent' ? 'That home is not for rent.' : 'That home is not for sale.' };
  ensure(c, user.id);
  if (q("SELECT 1 FROM civ_bills WHERE community_id = ? AND user_id = ? AND status = 'Overdue' AND kind IN ('rent', 'mort', 'tax')").get(c.id, user.id)) return { error: 'You owe overdue housing bills. Pay them before you move again.' };
  if (q('SELECT count(*) AS n FROM civ_props WHERE community_id = ? AND owner_id = ?').get(c.id, user.id).n >= MAX_HOMES) return { error: `You already have ${MAX_HOMES} homes.` };
  const t = terms(cf, p), pay = how === 'cash' ? t.cash : how === 'mortgage' ? t.down : p.rent;
  const m = move(c.id, user.id, -pay, 'housing', `${how === 'rent' ? 'First week of rent' : how === 'mortgage' ? 'Down payment' : 'Bought'}, ${p.name}`); if (m.error) return m;
  q('UPDATE civ_props SET owner_id = ?, mode = ?, loan_left = ?, loan_weekly = ?, since = ? WHERE id = ?').run(user.id, how === 'cash' ? 'own' : how, how === 'mortgage' ? t.loan : 0, how === 'mortgage' ? t.loan_weekly : 0, now(), p.id);
  const ch = chars.active(c.id, user.id); if (ch && !ch.address && p.address) chars.set(ch, 'address', p.address);
  return { ok: true }; };
// a renter moves out; an owner sells back for 80% of the price, less what is left on the mortgage
export const moveOut = (c, user, j) => { const p = prop(c.id, j.id); if (!p || p.owner_id !== user.id) return { error: 'That is not your home.' };
  if (p.mode !== 'rent') { const back = Math.round(p.price * 0.8) - p.loan_left;
    const m = move(c.id, user.id, back, 'housing', `Sold ${p.name}${p.loan_left ? ' (mortgage paid off)' : ''}`); if (m.error) return { error: `Selling pays ${money(Math.round(p.price * 0.8))}, which does not cover the ${money(p.loan_left)} left on the mortgage. ${m.error}` }; }
  release(p); return { ok: true }; };
// the owner and co-owners list, change and take down homes
export const saveProp = (c, j) => { const v = { name: T(j.name, 50), kind: T(j.kind, 20) || 'House', address: T(j.address, 80), price: Math.max(0, Math.min(1e9, Math.round(+j.price || 0))), rent: Math.max(0, Math.min(1e8, Math.round(+j.rent || 0))) };
  if (!v.name) return { error: 'Give the home a name.' }; if (!v.price && !v.rent) return { error: 'Set a price, a weekly rent, or both.' };
  if (j.id) { const p = prop(c.id, j.id); if (!p) return { error: 'That home is gone.' };
    q('UPDATE civ_props SET name = ?, kind = ?, address = ?, price = ?, rent = ? WHERE id = ?').run(v.name, v.kind, v.address, v.price, v.rent, p.id); return { ok: true }; }
  if (q('SELECT count(*) AS n FROM civ_props WHERE community_id = ?').get(c.id).n >= 300) return { error: 'This server has 300 homes already.' };
  q('INSERT INTO civ_props (community_id, name, kind, address, price, rent, created) VALUES (?, ?, ?, ?, ?, ?, ?)').run(c.id, v.name, v.kind, v.address, v.price, v.rent, now()); return { ok: true }; };
export const dropProp = (c, j) => { const p = prop(c.id, j.id); if (!p) return { error: 'That home is gone.' };
  if (j.evict) { if (!p.owner_id) return { error: 'Nobody lives there.' }; note(c.id, p.owner_id, `Removed from ${p.name} by staff.`); release(p); return { ok: true }; }
  if (p.owner_id) return { error: 'Someone lives there. Remove them first.' }; q('DELETE FROM civ_props WHERE id = ?').run(p.id); return { ok: true }; };

// ── background checks ──
// what a business sees when someone applies, worked out from the police records written against them
export const background = (c, uid) => { const u = q('SELECT roblox_id FROM users WHERE id = ?').get(uid), t = now();
  const rid = chars.roleplay(c) ? chars.active(c.id, uid)?.key || '-' : u?.roblox_id ? String(u.roblox_id) : '-';
  const recs = q("SELECT kind, status, data, at FROM pd_records WHERE community_id = ? AND subject_rid = ? AND kind IN ('arrest', 'citation', 'warrant')").all(c.id, rid);
  const arrests = recs.filter(r => r.kind === 'arrest'), cls = r => { try { return (JSON.parse(r.data || '{}').charges || []).map(x => x.cls); } catch (e) { return []; } };
  const last = arrests.reduce((m, r) => Math.max(m, r.at), 0);
  return { linked: !!u?.roblox_id || rid !== '-', felonies: arrests.filter(r => /Felony|Indictable/.test(cls(r))).length, arrests: arrests.length, citations: recs.filter(r => r.kind === 'citation').length,
    lastArrest: last || null, warrants: recs.filter(r => r.kind === 'warrant' && r.status === 'Active').length, license: !!Object.keys(licenses.get(uid) || {}).length,
    debt: q("SELECT count(*) AS n FROM civ_bills WHERE community_id = ? AND user_id = ? AND status = 'Overdue'").get(c.id, uid).n, at: t }; };
// what a business may require; each failed one is a reason the application is turned down
const REQS = { felony: 'no felony convictions', clean: 'no arrests in the last {n} days', warrants: 'no active warrants', license: "a driver's license on file", debt: 'no overdue bills' };
const reqsOf = z => { let r = {}; try { r = JSON.parse(z.reqs || '{}'); } catch (e) {} return { felony: !!r.felony, clean: Math.max(0, Math.min(365, Math.round(+r.clean || 0))), warrants: r.warrants !== false, license: !!r.license, debt: !!r.debt }; };
const failing = (r, g) => [r.felony && g.felonies && 'a felony conviction', r.clean && g.lastArrest && g.lastArrest > now() - r.clean * DAY && `an arrest in the last ${r.clean} days`,
  r.warrants && g.warrants && 'an active warrant', r.license && !g.license && "no driver's license on file", r.debt && g.debt && 'overdue bills'].filter(Boolean);
const reqText = r => Object.keys(REQS).filter(k => r[k]).map(k => REQS[k].replace('{n}', r.clean));

// ── businesses ──
export const biz = (cid, id) => q('SELECT * FROM civ_biz WHERE community_id = ? AND id = ?').get(cid, +id || 0);
export const bizMove = (id, amount, memo) => { const z = q('SELECT balance FROM civ_biz WHERE id = ?').get(id); if (!z) return; const bal = z.balance + Math.round(amount);
  q('UPDATE civ_biz SET balance = ? WHERE id = ?').run(bal, id); q('INSERT INTO civ_btx (biz_id, amount, balance, memo, at) VALUES (?, ?, ?, ?, ?)').run(id, Math.round(amount), bal, T(memo, 120), now()); };
// money a business earns (a sale, a paid bill, a task): with Business tax on, the server's cut comes straight off as its own line
export const bizEarn = (cid, id, amount, memo) => { bizMove(id, amount, memo); const c = communities.byId(cid); if (!c || !feature(c, 'biztax')) return;
  const rate = conf(c).biztax, tax = Math.round(amount * rate / 100); if (tax > 0) bizMove(id, -tax, `Business tax, ${rate}%`); };
// app/civbiz.mjs fills these in: Premium managers who can run a business, how many businesses someone may own, and commission on a paid bill
export const hooks = { manager: () => false, managed: () => [], maxBiz: () => 2, commission: () => {}, finePaid: () => {} };   // finePaid: a fine paid from the bank (app/fines.mjs tells bots)
const BIZ_KINDS = ['Store', 'Restaurant', 'Gas station', 'Tech store', 'Gun store', 'Outdoors store', 'Farm', 'Movie theater', 'Mechanic', 'Towing', 'Taxi', 'Security', 'Law firm', 'Medical', 'Real estate', 'Bank', 'News'];   // each has its own job and catalog (app/civbiz.mjs)
const mine = (c, user, id) => { const z = biz(c.id, id); return z && z.owner_id === user.id ? z : null; };
const runs = (c, user, id) => { const z = biz(c.id, id); return z && (z.owner_id === user.id || hooks.manager(c, user, z)) ? z : null; };   // the owner, or a Premium manager
const weekNo = cf => cf.since ? Math.floor((now() - cf.since) / GWEEK) : 0;
export const openBiz = (c, user, j) => { const cf = conf(c), name = T(j.name, 50), kind = BIZ_KINDS.includes(j.kind) ? j.kind : ''; ensure(c, user.id);
  if (!name) return { error: 'Name the business.' }; if (!kind) return { error: 'Pick what kind of business it is.' };
  if (q('SELECT 1 FROM civ_biz WHERE community_id = ? AND lower(name) = lower(?)').get(c.id, name)) return { error: 'A business with that name already exists.' };
  const max = hooks.maxBiz(c, user); if (q('SELECT count(*) AS n FROM civ_biz WHERE community_id = ? AND owner_id = ?').get(c.id, user.id).n >= max) return { error: `You already own ${max} businesses.${max < 5 ? ' Premium lets you own up to 5.' : ''}` };
  const g = background(c, user.id); if (g.warrants) return { error: 'You have an active warrant. Sort it out before you register a business.' };
  let fee = 0; if (cf.bizfee && feature(c, 'bizfee')) { const m = move(c.id, user.id, -cf.bizfee, 'business', `Registered ${name}`); if (m.error) return { error: `Registering costs ${money(cf.bizfee)}. ${m.error}` }; fee = cf.bizfee; }
  // with approval on, it waits as Pending until server staff say yes; the fee comes back if they say no
  q('INSERT INTO civ_biz (community_id, owner_id, name, kind, address, about, paid_wk, paid_rw, created, status, fee) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(c.id, user.id, name, kind, T(j.address, 80), T(j.about, 300), weekNo(cf), weekNo(cf), now(), cf.bizapprove ? 'Pending' : 'Active', fee);
  if (cf.bizapprove) { note(c.id, user.id, `${name} is waiting for server staff to approve it.`); return { ok: true, pending: true }; }
  return { ok: true }; };
export const editBiz = (c, user, j) => { const z = mine(c, user, j.id); if (!z) return { error: 'That is not your business.' };
  const r = { felony: !!j.felony, clean: Math.max(0, Math.min(365, Math.round(+j.clean || 0))), warrants: !!j.warrants, license: !!j.license, debt: !!j.debt };
  q('UPDATE civ_biz SET kind = ?, address = ?, about = ?, hiring = ?, reqs = ? WHERE id = ?').run(BIZ_KINDS.includes(j.kind) ? j.kind : z.kind, T(j.address, 80), T(j.about, 300), j.hiring ? 1 : 0, JSON.stringify(r), z.id);
  jobAd(z, { ...j, on: j.hiring }); return { ok: true }; };
const pays = v => Math.max(0, Math.min(1e6, Math.round(+v || 0)));
// what isn't sent stays as it is
const jobAd = (z, j) => { let lo = j.lo === undefined ? z.pay_lo : pays(j.lo), hi = j.hi === undefined ? z.pay_hi : pays(j.hi); if (hi && lo > hi) [lo, hi] = [hi, lo];
  q('UPDATE civ_biz SET role = ?, pay_lo = ?, pay_hi = ?, posted = ? WHERE id = ?').run(j.role === undefined ? z.role : T(j.role, 40), lo, hi, j.on && !z.hiring ? now() : z.posted, z.id); };
// the same ad from the phone's Jobs app
export const setAd = (c, user, j) => { const z = mine(c, user, j.id); if (!z) return { error: 'That is not your business.' }; q('UPDATE civ_biz SET hiring = ?, about = ? WHERE id = ?').run(j.on ? 1 : 0, j.about === undefined ? z.about : T(j.about, 300), z.id); jobAd(z, j); return { ok: true }; };
// money between the owner's own account and the business's: positive puts money in, negative takes it out
export const bizCash = (c, user, j) => { const z = mine(c, user, j.id); if (!z) return { error: 'That is not your business.' }; const a = Math.round(+j.amount);
  if (!Number.isFinite(a) || !a) return { error: 'Enter an amount.' };
  if (a < 0 && z.balance + a < 0) return { error: `The business only has ${money(z.balance)}.` };
  const m = move(c.id, user.id, -a, 'business', a > 0 ? `Put into ${z.name}` : `Taken from ${z.name}`); if (m.error) return m;
  bizMove(z.id, a, a > 0 ? 'Owner put money in' : 'Owner took money out'); return { ok: true }; };
// closing pays off any loan from the business account first; the owner covers what the account can't, and gets the rest
export const closeBiz = (c, user, j) => { const z = mine(c, user, j.id); if (!z) return { error: 'That is not your business.' };
  if (String(j.name || '').trim().toLowerCase() !== z.name.trim().toLowerCase()) return { error: `Type ${z.name} to confirm.` };
  const net = z.balance - (z.loan_left || 0);
  if (net < 0) { const m = move(c.id, user.id, net, 'business', `Paid off ${z.name}'s loan to close it`); if (m.error) return { error: `Closing pays off the loan first. ${z.name} is ${money(-net)} short and you don't have that much.` }; }
  else if (net) move(c.id, user.id, net, 'business', `Closed ${z.name}`, true);
  if (z.status === 'Pending' && z.fee) move(c.id, user.id, z.fee, 'business', `Withdrew ${z.name}, fee returned`, true);   // never approved, so the fee comes back
  for (const w of q('SELECT user_id FROM civ_staff WHERE biz_id = ?').all(z.id)) note(c.id, w.user_id, `${z.name} closed. You no longer work there.`);
  q('DELETE FROM civ_biz WHERE id = ?').run(z.id); return { ok: true }; };
export const apply = (c, user, j) => { const z = biz(c.id, j.id); ensure(c, user.id);
  if (!z || !z.hiring || z.status !== 'Active') return { error: 'That business is not hiring.' }; if (z.owner_id === user.id) return { error: 'You own it.' };
  if (q('SELECT 1 FROM civ_staff WHERE biz_id = ? AND user_id = ?').get(z.id, user.id)) return { error: 'You already work there.' };
  if (q("SELECT 1 FROM civ_apps WHERE biz_id = ? AND user_id = ? AND (status = 'Pending' OR (status = 'Declined' AND decided > ?))").get(z.id, user.id, now() - 3 * DAY)) return { error: 'You already applied there. Wait for an answer, or three days after a no.' };
  const g = background(c, user.id), no = failing(reqsOf(z), g);
  if (no.length) return { error: `Your background check shows ${no.join(', ')}. ${z.name} does not hire anyone with that.` };
  q('INSERT INTO civ_apps (biz_id, user_id, note, bg, at) VALUES (?, ?, ?, ?, ?)').run(z.id, user.id, T(j.note, 500), JSON.stringify(g), now()); return { ok: true }; };
export const decide = (c, user, j) => { const a = q('SELECT * FROM civ_apps WHERE id = ?').get(+j.app || 0), z = a && runs(c, user, a.biz_id);
  if (!z) return { error: 'That application is gone.' }; if (a.status !== 'Pending') return { error: 'That application is already answered.' };
  if (!j.hire) { q("UPDATE civ_apps SET status = 'Declined', decided = ? WHERE id = ?").run(now(), a.id); note(c.id, a.user_id, `${z.name} turned down your application.`); return { ok: true }; }
  if (z.status !== 'Active') return { error: z.status === 'Pending' ? 'The business is waiting for server staff to approve it.' : z.status === 'Held' ? 'Server staff have put the business on hold.' : 'The business is suspended until its license is paid.' };
  const title = T(j.title, 40) || 'Employee', wage = Math.max(0, Math.min(1e6, Math.round(+j.wage || 0)));
  q('INSERT OR REPLACE INTO civ_staff (biz_id, user_id, title, wage, hired) VALUES (?, ?, ?, ?, ?)').run(z.id, a.user_id, title, wage, now());
  q("UPDATE civ_apps SET status = 'Hired', decided = ? WHERE id = ?").run(now(), a.id);
  chars.set(chars.active(c.id, a.user_id), 'occupation', `${title}, ${z.name}`);
  note(c.id, a.user_id, `Hired at ${z.name} as ${title}${wage ? `, ${money(wage)} a week` : ''}.`); return { ok: true }; };
export const staffSet = (c, user, j) => { const z = runs(c, user, j.id); if (!z) return { error: 'That is not your business.' };
  const w = q('SELECT * FROM civ_staff WHERE biz_id = ? AND user_id = ?').get(z.id, +j.user || 0); if (!w) return { error: 'They do not work there.' };
  if (w.manager && z.owner_id !== user.id) return { error: 'Only the owner can change a manager.' };
  if (j.fire) { q('DELETE FROM civ_staff WHERE biz_id = ? AND user_id = ?').run(z.id, w.user_id); note(c.id, w.user_id, `Let go from ${z.name}.`); return { ok: true }; }
  q('UPDATE civ_staff SET title = ?, wage = ? WHERE biz_id = ? AND user_id = ?').run(T(j.title, 40) || w.title, Math.max(0, Math.min(1e6, Math.round(+j.wage || 0))), z.id, w.user_id); return { ok: true }; };
export const quit = (c, user, j) => { const z = biz(c.id, j.id); if (!z || !q('SELECT 1 FROM civ_staff WHERE biz_id = ? AND user_id = ?').get(z.id, user.id)) return { error: 'You do not work there.' };
  q('DELETE FROM civ_staff WHERE biz_id = ? AND user_id = ?').run(z.id, user.id); note(c.id, z.owner_id, `Someone quit ${z.name}.`); return { ok: true }; };
// a bill from a business to a customer, paid into the business's account
export const invoice = (c, user, j) => { const cf = conf(c), z = biz(c.id, j.id); if (!z) return { error: 'That business is gone.' };
  if (z.owner_id !== user.id && !q('SELECT 1 FROM civ_staff WHERE biz_id = ? AND user_id = ?').get(z.id, user.id)) return { error: 'You do not work there.' };
  if (z.status !== 'Active') return { error: z.status === 'Pending' ? 'The business is waiting for server staff to approve it.' : z.status === 'Held' ? 'Server staff have put the business on hold.' : 'The business is suspended until its license is paid.' };
  const who = T(j.to, 40), u = who && q('SELECT id FROM users WHERE roblox_id = ? OR lower(roblox_name) = lower(?) ORDER BY id DESC LIMIT 1').get(who, who);
  if (!u) return { error: 'Nobody with that Roblox name has an Oversite account.' }; if (u.id === user.id) return { error: 'You cannot bill yourself.' };
  const amount = Math.round(+j.amount); if (!Number.isFinite(amount) || amount <= 0 || amount > 1e7) return { error: 'Enter an amount.' };
  ensure(c, u.id); const t = now(), what = T(j.memo, 60) || 'Services';
  bill(c.id, u.id, 'inv', `inv:${z.id}:${t}${Math.floor(Math.random() * 1e3)}:${user.id}`, `${z.name}: ${what}`, amount, t, t + cf.grace * GDAY); return { ok: true }; };
export const bizAdmin = (c, j) => { const z = biz(c.id, j.id); if (!z) return { error: 'That business is gone.' };
  if (j.remove) { for (const w of q('SELECT user_id FROM civ_staff WHERE biz_id = ?').all(z.id)) note(c.id, w.user_id, `${z.name} was closed by staff.`); note(c.id, z.owner_id, `${z.name} was closed by staff.`);
    q('DELETE FROM civ_biz WHERE id = ?').run(z.id); return { ok: true }; }
  if (z.status === 'Pending') { if (j.suspend != null && !j.approve && !j.deny) return { error: 'Approve or deny it first.' };
    if (j.deny) { if (z.fee) move(c.id, z.owner_id, z.fee, 'business', `${z.name} was not approved, fee returned`, true); note(c.id, z.owner_id, `${z.name} was not approved by staff.${z.fee ? ` Your ${money(z.fee)} is back in your account.` : ''}`); q('DELETE FROM civ_biz WHERE id = ?').run(z.id); return { ok: true }; }
    if (j.approve) { const cf = conf(c); q("UPDATE civ_biz SET status = 'Active', created = ?, paid_wk = ?, paid_rw = ? WHERE id = ?").run(now(), weekNo(cf), weekNo(cf), z.id); note(c.id, z.owner_id, `${z.name} was approved by staff. It is open for business.`); return { ok: true }; }
    return { error: 'Approve or deny it first.' }; }
  if (j.approve || j.deny) return { error: 'That business is already approved.' };
  // a hold by staff is its own status, so paying the license does not lift it
  const st = j.suspend ? 'Held' : q("SELECT 1 FROM civ_bills WHERE community_id = ? AND kind = 'lic' AND ref LIKE ? AND status = 'Overdue'").get(c.id, `lic:${z.id}:%`) ? 'Suspended' : 'Active';
  q('UPDATE civ_biz SET status = ? WHERE id = ?').run(st, z.id); note(c.id, z.owner_id, `${z.name} was ${j.suspend ? 'put on hold' : 'released'} by staff.`); return { ok: true }; };
export const who = uid => { const u = q('SELECT roblox_name, name FROM users WHERE id = ?').get(uid); return u ? u.roblox_name || u.name : 'Someone'; };
const fullName = (cid, uid) => { const ch = charOf(cid, uid); return ch && ch.first ? `${ch.first} ${ch.last}` : ''; };

// ── what the Civilian tab shows ──
// `live`: the cars they have spawned in game right now (server.mjs reads them off the latest ER:LC snapshot), null when unknown
// their characters, with which one they are playing; with usernames, just their one ID
const characters = (c, user) => { const on = chars.active(c.id, user.id)?.id, all = chars.roleplay(c) ? chars.list(c.id, user.id) : [];
  return { names: chars.roleplay(c) ? 'roleplay' : 'roblox', max: chars.limit(c), active: on || 0, list: all.map(ch => ({ id: ch.id, first: ch.first, last: ch.last, name: ch.name, dob: ch.dob, address: ch.address, phone: ch.phone, occupation: ch.occupation })) }; };
export const state = (c, user, isAdmin, live = null) => { const cf = conf(c); if (!cf.on) return { off: true, conf: cf, admin: !!isAdmin, linked: !!user.roblox_id, character: charOf(c.id, user.id), characters: characters(c, user) };
  ensure(c, user.id); const came = landHeld(c, user), a = acct(c.id, user.id), rid = personKey(c, user);
  // a ticket written a moment ago is on their bills straight away, not at the next cycle
  if (cf.since && feature(c, 'fines')) for (const k of keysOf(c, user)) for (const r of q(FINE_SQL).all(c.id, cf.since, k)) billFine(c.id, user.id, r, cf);
  const bills = q("SELECT * FROM civ_bills WHERE community_id = ? AND user_id = ? AND (status IN ('Open', 'Overdue') OR paid_at >= ?) ORDER BY CASE status WHEN 'Overdue' THEN 0 WHEN 'Open' THEN 1 ELSE 2 END, due").all(c.id, user.id, now() - 30 * DAY).map(billRow);
  const onFile = plate => q('SELECT reg, ins, stolen, char_id, char_pin, own FROM pd_vehicles WHERE community_id = ? AND plate = ?').get(c.id, plate) || {};
  const vehicles = (live || []).slice(0, 10).map(s => { const plate = T(s.plate, 10).toUpperCase(), v = onFile(plate);
    return { plate, model: T(s.model, 60), color: T(s.color, 30), hex: /^#?[0-9a-f]{6}$/i.test(s.hex || '') ? '#' + String(s.hex).replace('#', '') : '', reg: v.reg || '', ins: v.ins || '', stolen: !!v.stolen, own: !!v.own, char: v.char_id || 0, pinned: !!v.char_pin }; });
  const fines = new Map(q("SELECT * FROM civ_bills WHERE community_id = ? AND user_id = ? AND kind = 'fine'").all(c.id, user.id).map(b => [b.ref, b]));
  const record = q("SELECT id, kind, status, data, at, by_name FROM pd_records WHERE community_id = ? AND subject_rid = ? AND kind IN ('citation', 'warning', 'arrest') ORDER BY at DESC LIMIT 50").all(c.id, rid)
    .map(r => { const d = JSON.parse(r.data || '{}'); return { id: r.id, kind: r.kind, status: r.status, at: r.at, by: r.by_name || '', charges: (d.charges || []).map(x => ({ title: x.title, count: x.count, cls: x.cls })),
      fine: d.fine || 0, jail: d.jail || 0, reason: d.reason || '', location: d.location || '', paid: !!d.paid_at, bill: (b => b && { id: b.id, status: b.status, due: b.due, amount: b.amount })(fines.get(`rec:${r.id}`)) }; });
  const tx = q('SELECT amount, balance, kind, memo, at FROM civ_tx WHERE community_id = ? AND user_id = ? ORDER BY at DESC LIMIT 40').all(c.id, user.id);
  const calls = q('SELECT dept, location, details, at FROM civ_calls WHERE community_id = ? AND user_id = ? ORDER BY at DESC LIMIT 10').all(c.id, user.id);
  const nextPay = cf.weekly ? a.paid_at + GWEEK : 0;
  const homes = q('SELECT * FROM civ_props WHERE community_id = ? AND owner_id = ? ORDER BY since').all(c.id, user.id).map(p => ({ ...propRow(p), tax: p.mode === 'rent' ? 0 : terms(cf, p).tax }));
  const market = q('SELECT * FROM civ_props WHERE community_id = ? AND owner_id IS NULL ORDER BY price, rent').all(c.id).map(p => ({ ...propRow(p), terms: terms(cf, p) }));
  const props = isAdmin ? q('SELECT p.*, coalesce(u.roblox_name, u.name) AS who FROM civ_props p LEFT JOIN users u ON u.id = p.owner_id WHERE p.community_id = ? ORDER BY p.name').all(c.id).map(p => ({ ...propRow(p), who: p.who || '' })) : undefined;
  const me = background(c, user.id);
  const jobs = q('SELECT * FROM civ_biz WHERE community_id = ? AND hiring = 1 AND status = ? ORDER BY name').all(c.id, 'Active').map(z => { const r = reqsOf(z);
    return { id: z.id, name: z.name, kind: z.kind, address: z.address, about: z.about, role: z.role, lo: z.pay_lo, hi: z.pay_hi, posted: z.posted, staff: q('SELECT count(*) AS n FROM civ_staff WHERE biz_id = ?').get(z.id).n, reqs: reqText(r), blocked: failing(r, me), own: z.owner_id === user.id }; });
  const work = q('SELECT s.*, b.name, b.kind FROM civ_staff s JOIN civ_biz b ON b.id = s.biz_id WHERE b.community_id = ? AND s.user_id = ?').all(c.id, user.id).map(w => ({ id: w.biz_id, name: w.name, kind: w.kind, title: w.title, wage: w.wage, hired: w.hired }));
  const apps = q('SELECT a.id, a.status, a.at, a.decided, a.biz_id AS biz, b.name, b.role, b.kind FROM civ_apps a JOIN civ_biz b ON b.id = a.biz_id WHERE b.community_id = ? AND a.user_id = ? ORDER BY a.at DESC LIMIT 10').all(c.id, user.id);
  // the businesses they run: their own, and any they manage (Premium)
  const managed = new Set(hooks.managed(c, user));
  const owned = q('SELECT * FROM civ_biz WHERE community_id = ? ORDER BY created').all(c.id).filter(z => z.owner_id === user.id || managed.has(z.id)).map(z => ({ id: z.id, role: z.owner_id === user.id ? 'owner' : 'manager', owner: who(z.owner_id), name: z.name, kind: z.kind, address: z.address, about: z.about,
    balance: z.balance, status: z.status, hiring: !!z.hiring, jobTitle: z.role, lo: z.pay_lo, hi: z.pay_hi, reqs: reqsOf(z),
    staff: q('SELECT * FROM civ_staff WHERE biz_id = ? ORDER BY hired').all(z.id).map(w => ({ user: w.user_id, who: who(w.user_id), name: fullName(c.id, w.user_id), title: w.title, wage: w.wage, hourly: w.hourly || 0, manager: !!w.manager, commission: w.commission || 0, hired: w.hired })),
    apps: q("SELECT * FROM civ_apps WHERE biz_id = ? AND status = 'Pending' ORDER BY at").all(z.id).map(x => ({ id: x.id, who: who(x.user_id), name: fullName(c.id, x.user_id), note: x.note, at: x.at, bg: JSON.parse(x.bg || '{}') })),
    ledger: q('SELECT amount, balance, memo, at FROM civ_btx WHERE biz_id = ? ORDER BY at DESC LIMIT 15').all(z.id) }));
  const allBiz = isAdmin ? q('SELECT b.*, (SELECT count(*) FROM civ_staff s WHERE s.biz_id = b.id) AS staff FROM civ_biz b WHERE b.community_id = ? ORDER BY b.name').all(c.id).map(z => ({ id: z.id, name: z.name, kind: z.kind, owner: who(z.owner_id), status: z.status, staff: z.staff, balance: z.balance })) : undefined;
  return { conf: cf, admin: !!isAdmin, linked: !!user.roblox_id, ...(came.length ? { came } : {}), balance: a.balance, autopay: !!a.autopay, nextPay, character: charOf(c.id, user.id), characters: characters(c, user), bills, vehicles, carsLive: !!live, record, tx, calls, homes, market, props,
    bg: me, jobs, work, apps, owned, allBiz, kinds: BIZ_KINDS }; };

// ── staff: put money in or take it out ──
export const grant = (c, by, j) => { const who = T(j.user, 40);
  const u = who && q('SELECT id FROM users WHERE roblox_id = ? OR lower(roblox_name) = lower(?) ORDER BY id DESC LIMIT 1').get(who, who);
  if (!u) return { error: 'Nobody with that Roblox name has an Oversite account.' }; const amount = Math.round(+j.amount);
  if (!Number.isFinite(amount) || !amount || Math.abs(amount) > 1e7) return { error: 'Enter an amount, like 500 or -200.' };
  ensure(c, u.id); return move(c.id, u.id, amount, amount > 0 ? 'grant' : 'charge', T(j.memo, 80) || `By staff (${by})`, true); };

// A few servers at a time with a breath in between: all of them in one go held up every live map for over half a second
export const start = () => { let on = false; const run = async () => { if (on) return; on = true; let t = performance.now(); try { for (const c of communities.all()) { try { cycle(c); } catch (e) { console.log('civ:', e.message); }
    if (performance.now() - t > 15) { await new Promise(r => setTimeout(r, 25)); t = performance.now(); } } } finally { on = false; } };
  setTimeout(run, 20000); setInterval(run, 60000); };   // every minute: pay, bills and due dates are checked against the clock; the old comment said a day is only 24
