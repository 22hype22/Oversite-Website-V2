// Notifications for the Oversite phone app: Web Push to Apple, Google, Mozilla and Microsoft's push services, encrypted for each
// device (RFC 8291) and signed with Oversite's own key (VAPID, RFC 8292), with nothing but Node's crypto. A person picks what they want
// to hear about in the app; calls, panics and BOLOs only reach people on duty unless they ask for them all the time.
import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';
import { db, communities, members, users, siteSettings, seal, unseal, now } from './db.mjs';
import { teams as teamsOf, teamDiv, list as divs } from './divisions.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS push_subs (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, device TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, fails INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS push_subs_u ON push_subs (user_id);
CREATE TABLE IF NOT EXISTS push_prefs (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, prefs TEXT NOT NULL DEFAULT '{}');`);
const q = sql => db.prepare(sql), b64 = b => Buffer.from(b).toString('base64url');
const T = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// ── Oversite's key pair: made once, the private half kept sealed ──
let K = null;
const keys = () => { if (K) return K; let d = ''; try { d = unseal(siteSettings.get('vapid')); } catch (e) {} const e = createECDH('prime256v1');
  if (d) e.setPrivateKey(Buffer.from(d, 'base64url')); else { e.generateKeys(); siteSettings.set('vapid', seal(b64(e.getPrivateKey()))); }
  const pub = e.getPublicKey(), priv = Buffer.concat([Buffer.alloc(32), e.getPrivateKey()]).subarray(-32);
  return K = { pub: b64(pub), key: createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)), d: b64(priv) } }) }; };
export const publicKey = () => keys().pub;
const jwt = aud => { const h = b64('{"typ":"JWT","alg":"ES256"}') + '.' + b64(JSON.stringify({ aud, exp: Math.floor(now() / 1000) + 12 * 3600, sub: 'https://www.oversitescad.com' })); return h + '.' + b64(sign('sha256', Buffer.from(h), { key: keys().key, dsaEncoding: 'ieee-p1363' })); };
// the message, readable only by that device
export const encrypt = (text, p256dh, auth) => { const ua = Buffer.from(p256dh, 'base64url'), e = createECDH('prime256v1'); e.generateKeys(); const as = e.getPublicKey(), salt = randomBytes(16);
  const ikm = hkdfSync('sha256', e.computeSecret(ua), Buffer.from(auth, 'base64url'), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16)), nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const c = createCipheriv('aes-128-gcm', cek, nonce), rs = Buffer.alloc(4); rs.writeUInt32BE(4096); return Buffer.concat([salt, rs, Buffer.from([as.length]), as, c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]); };

// ── devices ──
// only the browsers' own push services: the address comes from the browser, and Oversite's server is what calls it
const HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const okEndpoint = u => { try { const x = new URL(u); return x.protocol === 'https:' && !x.port && !x.username && (HOSTS.test(x.hostname) || (process.env.PUSH_TEST_HOST && x.host === process.env.PUSH_TEST_HOST)); } catch (e) { return false; } };
export const subscribe = (uid, s, device) => { const ep = String(s?.endpoint || ''), p = String(s?.keys?.p256dh || ''), a = String(s?.keys?.auth || '');
  if (ep.length > 1000 || !okEndpoint(ep)) return { error: 'This browser’s notifications aren’t supported.' }; const pk = Buffer.from(p, 'base64url'); if (pk.length !== 65 || pk[0] !== 4 || Buffer.from(a, 'base64url').length !== 16) return { error: 'The browser sent a bad key. Try again.' };
  q('INSERT INTO push_subs (user_id, endpoint, p256dh, auth, device, created) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device, fails = 0').run(uid, ep, p, a, T(device, 40), now());
  q('DELETE FROM push_subs WHERE user_id = ? AND id NOT IN (SELECT id FROM push_subs WHERE user_id = ? ORDER BY id DESC LIMIT 8)').run(uid, uid); return { ok: true }; };
export const unsubscribe = (uid, ep) => { q('DELETE FROM push_subs WHERE user_id = ? AND endpoint = ?').run(uid, String(ep || '')); return { ok: true }; };
const post = async (s, msg) => { const u = new URL(s.endpoint); let r; try { r = await fetch(s.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(msg.ttl || 600), urgency: 'high', authorization: `vapid t=${jwt(u.origin)}, k=${publicKey()}` }, body: encrypt(JSON.stringify(msg), s.p256dh, s.auth) }); }
  catch (e) { return false; }
  if (r.ok) { if (s.fails) q('UPDATE push_subs SET fails = 0 WHERE id = ?').run(s.id); return true; }
  if (r.status === 404 || r.status === 410) q('DELETE FROM push_subs WHERE id = ?').run(s.id);   // the app was removed, or notifications turned off
  else { q('UPDATE push_subs SET fails = fails + 1 WHERE id = ?').run(s.id); if (s.fails > 30) q('DELETE FROM push_subs WHERE id = ?').run(s.id); console.log(`push: ${u.hostname} answered ${r.status}`); } return false; };

// ── what each person wants ──
export const KINDS = { assigned: ['You’re put on a call', 'Dispatch or a teammate adds you or your unit.', true], calls: ['New calls for your department', 'Every 911 call that comes in for it.', true], panic: ['Panic buttons', 'A unit holds their panic button.', true],
  bolo: ['BOLOs and warrants', 'New BOLOs, and warrants once they’re approved.', false], life: ['Your secret part', 'Secret Lives: your part, what’s next, and how it ended.', true], texts: ['Texts', 'Someone in the server texts you.', true], staff: ['Leave and applications', 'Your leave or application gets an answer.', true], rdm: ['RDM flags', 'For staff: RDM watch flags a player.', false] };
const DUTY = new Set(['calls', 'panic', 'bolo']);
export const prefs = uid => { let p = {}; try { p = JSON.parse(q('SELECT prefs FROM push_prefs WHERE user_id = ?').get(uid)?.prefs || '{}'); } catch (e) {} return { on: Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, p.on?.[k] ?? v[2]])), always: !!p.always, off: Array.isArray(p.off) ? p.off : [] }; };
export const setPrefs = (uid, j) => { const p = prefs(uid); if (j.on && typeof j.on === 'object') for (const k in KINDS) if (typeof j.on[k] === 'boolean') p.on[k] = j.on[k]; if (typeof j.always === 'boolean') p.always = j.always;
  if (Number.isInteger(j.server)) { p.off = p.off.filter(x => x !== j.server); if (j.mute) p.off.push(j.server); p.off = p.off.slice(-200); } q('INSERT INTO push_prefs (user_id, prefs) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET prefs = excluded.prefs').run(uid, JSON.stringify(p)); return { ok: true, prefs: p }; };
export const info = uid => ({ key: publicKey(), prefs: prefs(uid), devices: q('SELECT count(*) n FROM push_subs WHERE user_id = ?').get(uid).n, kinds: Object.entries(KINDS).map(([k, v]) => ({ k, name: v[0], text: v[1], duty: DUTY.has(k) })) });

const subsOf = uid => q('SELECT * FROM push_subs WHERE user_id = ?').all(uid), gap = new Map();
/** send to these people, if they want this kind from this server */
export const notify = async (c, uids, kind, msg) => { let n = 0; for (const uid of new Set(uids)) { const S = subsOf(uid); if (!S.length) continue; const p = prefs(uid); if (c && (!p.on[kind] || p.off.includes(c.id) || c.suspended)) continue; const u = users.byId(uid); if (!u || u.suspended) continue;
    if (kind === 'calls') { const k = uid + ':' + kind; if (now() - (gap.get(k) || 0) < 4000) continue; gap.set(k, now()); if (gap.size > 5000) gap.clear(); }
    const out = { title: T(msg.title, 90), body: T(msg.body, 220), url: msg.url || '/app', tag: T(msg.tag, 80), kind, ttl: msg.ttl, server: c ? T(c.name, 60) : '' }; for (const ok of await Promise.all(S.map(s => post(s, out)))) if (ok) n++; } return n; };
export const test = uid => notify(null, [uid], 'test', { title: 'Notifications are on', body: 'This is what a call will look like.', tag: 'test' });

// ── who is on duty, and what their unit is called on the board ──
const players = body => { try { const j = JSON.parse(body); return Array.isArray(j.Players) ? j.Players : []; } catch (e) { return []; } };
export const unitName = (c, p) => { const d = teamsOf(c)[p.Team]; if (!d) return ''; const own = divs(c).find(x => x.id === (teamDiv(c) || {})[p.Team]); return `${own?.short || c.settings.depts?.[d]?.short || { pd: 'LE', fd: 'FD', dot: 'DOT' }[d]} ${String(p.Callsign || '').trim() || String(p.Player || '').split(':')[0]}`; };
// everyone in this server with a phone signed up: { uid, rid, name, role, dept (on duty in, or '') }
const people = (c, body) => { const L = q('SELECT DISTINCT u.id, u.roblox_id, u.roblox_name, m.role FROM push_subs s JOIN users u ON u.id = s.user_id JOIN members m ON m.user_id = u.id AND m.community_id = ?').all(c.id); if (!L.length) return [];
  const open = new Map(q('SELECT user_id, dept FROM duty_shifts WHERE community_id = ? AND ended IS NULL AND deleted = 0').all(c.id).map(r => [r.user_id, r.dept])), TM = teamsOf(c), game = new Map(body ? players(body).map(p => [String(p.Player || '').split(':')[1], p]) : []);
  return L.map(u => { const p = game.get(String(u.roblox_id)); return { uid: u.id, role: u.role, name: u.roblox_name || '', unit: p ? unitName(c, p) : '', dept: (p && TM[p.Team]) || open.get(u.id) || '' }; }); };
let snapOf = () => null, locked = async () => null; export const wire = o => { snapOf = o.snapOf || snapOf; locked = o.locked || locked; };
const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const deptOf = t => /fire|ems|medic|ambul|rescue/i.test(t) ? 'fd' : /dot|transport|road|tow/i.test(t) ? 'dot' : /police|sheriff|law|leo/i.test(t) ? 'pd' : '';
const link = (c, h) => `/app?s=${c.slug}${h ? '#' + h : ''}`;
// on duty (in that department, when it's for one), or anyone who asked for alerts all the time and isn't locked out of it
const audience = async (c, kind, dept) => { const out = []; for (const p of people(c, snapOf(c.id))) { const w = prefs(p.uid); if (!w.on[kind]) continue; if (p.dept) { if (!dept || p.dept === dept) out.push(p.uid); } else if (w.always && !await locked(c, users.byId(p.uid), p.role, dept || 'dispatch').catch(() => 1)) out.push(p.uid); } return out; };

const seen = new Map();   // the calls each server had at the last reading (the first one after a restart only learns them)
export const observe = (c, body, keyOf) => { if (!hasAny()) return; let j; try { j = JSON.parse(body); } catch (e) { return; } const L = Array.isArray(j.EmergencyCalls) ? j.EmergencyCalls : [], was = seen.get(c.id); seen.set(c.id, new Set(L.map(keyOf))); if (!was) return;
  for (const k of L) { const key = keyOf(k); if (was.has(key) || /\bPANIC\b/.test(k.Description || '') || (+k.StartedAt && now() / 1000 - k.StartedAt > 300)) continue; const d = deptOf(k.Team || '');
    audience(c, 'calls', d).then(u => notify(c, u, 'calls', { title: T(k.Description, 90) || 'New call', body: [k.PositionDescriptor, c.name].filter(Boolean).join(' · '), url: link(c, 'call=' + encodeURIComponent(key)), tag: 'call:' + key })).catch(() => {}); } };
let anyAt = 0, any = false; const hasAny = () => { if (now() - anyAt > 15000) { anyAt = now(); any = !!q('SELECT 1 FROM push_subs LIMIT 1').get(); } return any; };
/** servers to keep reading for people on shift with the app, even when nobody has the CAD open */
export const awake = () => q('SELECT DISTINCT d.community_id AS id FROM duty_shifts d JOIN push_subs s ON s.user_id = d.user_id WHERE d.ended IS NULL AND d.deleted = 0 AND d.started > ?').all(now() - 12 * 3600000).map(r => r.id);

// what the rest of the site already announces to bots, for phones; `call` looks a call up in Call history
export const heard = async (c, event, d, call) => { if (!hasAny()) return;
  if (event === 'panic') { const u = await audience(c, 'panic', ''); return notify(c, u.filter(x => String(users.byId(x)?.roblox_id) !== String(d.roblox_id)), 'panic', { title: `Panic: ${d.unit || d.player}`, body: [d.where || 'Location unknown', c.name].join(' · '), url: link(c, 'map'), tag: 'panic:' + (d.unit || d.player) }); }
  if (event === 'call.updated' && d.unit) { const k = call(d.key), t = now(), names = [d.unit, ...(d.more || []).map(m => m.name)].filter(n => k?.units.some(u => u.name === n && t - u.at < 8000)).map(norm); if (!names.length) return;
    const to = people(c, snapOf(c.id)).filter(p => p.name !== d.by && (names.includes(norm(p.unit)) || (p.name && names.some(n => n === norm(p.name) || n.endsWith(norm(p.name)))))).map(p => p.uid); return notify(c, to, 'assigned', { title: `You’re on a call: ${k?.type || 'Emergency call'}`, body: [k?.where, c.name].filter(Boolean).join(' · '), url: link(c, 'call=' + encodeURIComponent(d.key)), tag: 'call:' + d.key }); }
  if (event === 'record.created' && ['bolo', 'warrant'].includes(d.kind)) return notify(c, await audience(c, 'bolo', 'pd'), 'bolo', { title: `${d.kind === 'bolo' ? 'BOLO' : 'Warrant'}: ${d.subject || d.plate || 'no name'}`, body: [d.reason || d.description || '', c.name].filter(Boolean).join(' · '), url: link(c, 'lookup'), tag: 'rec:' + d.id });
  if (event === 'rdm.flagged') return notify(c, people(c, '').filter(p => p.role !== 'member').map(p => p.uid), 'rdm', { title: `RDM watch: ${d.killer}`, body: [(d.reasons || []).map(x => x.text || x).join(', '), c.name].filter(Boolean).join(' · '), url: `/${c.slug}/staff`, tag: 'rdm:' + d.id }); };
export const text = (c, from, to, body) => notify(c, [to], 'texts', { title: from, body, url: `/${c.slug}`, tag: 'text:' + c.id + ':' + from });
export const answered = (c, e) => notify(c, [e.user], 'staff', e.type === 'leave.decided' ? { title: `Your leave was ${/^appr/i.test(e.status) ? 'approved' : 'denied'}`, body: `${c.name}${e.by ? ', by ' + e.by : ''}`, url: link(c), tag: 'leave:' + e.id } : { title: `Your application was ${/^acc|^appr/i.test(e.status) ? 'accepted' : 'denied'}`, body: [e.title, c.name].filter(Boolean).join(' · '), url: link(c), tag: 'app:' + e.id });
