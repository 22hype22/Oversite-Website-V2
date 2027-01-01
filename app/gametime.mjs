// The time in game follows the phone: Oversite sends ER:LC's own :time command with the hour it is where the person who switched it on lives
// (the time zone on their phone). The game takes whole hours only (0 to 23) and its clock runs on at its own speed, so the hour is sent
// again every few minutes, and right away when the hour changes. Nothing is sent while the server is empty: ER:LC says so, and it's tried again later.
// Settings: c.settings.gametime = { on, by: user id, tz, every: minutes }
import { communities } from './db.mjs';

export const EVERY = [1, 5, 15, 60], ALONE = 5 * 60000;
const ok = z => { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true; } catch (e) { return false; } };
export const hourIn = (tz, t = Date.now()) => +new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: tz }).format(t);
const last = new Map(), busy = new Set();   // community id -> { at, hour, ok, why, empty, bad }
export const of = c => { const g = (communities.byId(c.id) || c).settings.gametime || {}; return { on: !!g.on, by: g.by || null, tz: g.tz || '', every: EVERY.includes(g.every) ? g.every : 5 }; };
let H = { look: () => null, can: () => true, send: async () => ({ ok: false }) }; export const wire = h => { H = { ...H, ...h }; };
const zone = g => { const z = H.look(g.by)?.tz; return z && ok(z) ? z : ok(g.tz || 'x/x') ? g.tz : ''; };
export const view = c => { const g = of(c), l = last.get(c.id); return { on: g.on, every: g.every, zone: zone(g), last: l ? { at: l.at, hour: l.hour, ok: l.ok, empty: !!l.empty, why: l.why || '' } : null }; };

// what to send now: an hour, or null when it isn't time yet
export const due = (g, l, hour, now) => { if (!l) return hour; const ago = now - l.at;
  if (l.empty) return ago >= ALONE - 2000 ? hour : null;
  if (l.bad >= 3) return ago >= 3600000 ? hour : null;   // the game keeps refusing: once an hour is enough to notice it's fixed
  return hour !== l.hour || ago >= g.every * 60000 - 2000 ? hour : null; };
const push1 = async (c, now = Date.now()) => { const g = of(c), z = g.on && zone(g); if (!z || busy.has(c.id) || !H.can(c)) return; const l = last.get(c.id), hour = due(g, l, hourIn(z, now), now); if (hour === null) return;
  busy.add(c.id); try { const r = await H.send(c, `:time ${hour}`).catch(e => ({ ok: false, message: e.message })); last.set(c.id, { at: now, hour, ok: !!r?.ok, empty: !!r?.offline, why: r?.ok ? '' : String(r?.message || 'ER:LC refused the command.').slice(0, 300), bad: r?.ok || r?.offline ? 0 : (l?.bad || 0) + 1 }); } finally { busy.delete(c.id); } };
export const sweep = now => { for (const c of communities.all()) if (c.settings?.gametime?.on && !c.suspended) push1(c, now).catch(() => {}); };

export const save = async (c, user, j) => { const g = of(c), n = { on: !!j.on, by: g.by, tz: g.tz, every: EVERY.includes(+j.every) ? +j.every : g.every };
  if (n.on && !H.can(c)) return { error: 'This server has no ER:LC key yet.' };
  if (n.on && !g.on) { n.by = user.id; n.tz = typeof j.tz === 'string' && ok(j.tz) ? j.tz : g.tz; }
  const s = (communities.byId(c.id) || c).settings; s.gametime = n; communities.saveSettings(c.id, s); c.settings.gametime = n;
  if (n.on && !zone(n)) return { error: 'Pick a time zone first.' };
  if (n.on) { last.delete(c.id); await push1(c); } return { ok: true, ...view(c) }; };
