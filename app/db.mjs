// Storage: one SQLite file on the persistent volume (/data on Railway). Node's built-in driver, so no dependencies.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto';

const DATA = process.env.DATA_DIR || (existsSync('/data') ? '/data' : join(process.cwd(), '.data'));
mkdirSync(DATA, { recursive: true });
export const DB_FILE = process.env.DB_FILE || join(DATA, 'oversite.db');
export const db = new DatabaseSync(DB_FILE);
// NORMAL: the disk confirms at each checkpoint, not after every small write (each one held up every live map). A crash or a deploy loses
// nothing; only the machine losing power could drop the last moments, and the file stays sound.
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, discord_id TEXT UNIQUE, name TEXT NOT NULL, avatar TEXT,
  roblox_id TEXT, roblox_name TEXT, is_local_owner INTEGER DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS communities (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, owner_id INTEGER NOT NULL REFERENCES users(id),
  erlc_key TEXT, settings TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS members (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member', joined INTEGER NOT NULL, PRIMARY KEY (community_id, user_id));
CREATE TABLE IF NOT EXISTS invites (
  code TEXT PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, created_by INTEGER, created INTEGER NOT NULL,
  expires INTEGER, max_uses INTEGER, uses INTEGER NOT NULL DEFAULT 0, revoked INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS codes (
  hash TEXT PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, role TEXT NOT NULL, sealed TEXT NOT NULL, created INTEGER NOT NULL,
  UNIQUE (community_id, role));
CREATE TABLE IF NOT EXISTS roblox_pending (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, roblox_id TEXT NOT NULL, roblox_name TEXT NOT NULL, phrase TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS staff_records (
  id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, roblox_id TEXT, name TEXT NOT NULL,
  kind TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', by_user INTEGER, by_name TEXT NOT NULL DEFAULT '', result TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS staff_records_player ON staff_records (community_id, roblox_id);
CREATE TABLE IF NOT EXISTS staff_sent (
  id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, command TEXT NOT NULL,
  by_user INTEGER, by_name TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS staff_sent_time ON staff_sent (community_id, created);
CREATE TABLE IF NOT EXISTS server_votes (
  id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS server_votes_c ON server_votes (community_id, created);
CREATE INDEX IF NOT EXISTS server_votes_u ON server_votes (user_id, community_id, created);
CREATE TABLE IF NOT EXISTS community_icons (
  community_id INTEGER PRIMARY KEY REFERENCES communities(id) ON DELETE CASCADE, mime TEXT NOT NULL, data BLOB NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS community_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, mime TEXT NOT NULL, data BLOB NOT NULL, pos INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS community_photos_c ON community_photos (community_id, pos);
CREATE TABLE IF NOT EXISTS command_log (
  id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, player TEXT NOT NULL, player_id TEXT NOT NULL DEFAULT '',
  command TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (community_id, at, player, command));
CREATE INDEX IF NOT EXISTS command_log_player ON command_log (community_id, player COLLATE NOCASE);
UPDATE members SET role = 'admin' WHERE role = 'staff';
`);

try { db.exec('ALTER TABLE users ADD COLUMN roblox_via TEXT'); } catch (e) {}
// servers only have an invite code (role 'member'); the old owner codes are gone. Owners keep their rank: it lives on the membership, not the code
db.exec("DELETE FROM codes WHERE role <> 'member'");
// a blue check Oversite gives by hand (site admins only), on people and on servers
try { db.exec('ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE communities ADD COLUMN verified INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
// moderation by Oversite itself: a suspended person can't use the site; a hidden server is off Explore; a suspended server's CAD is closed
try { db.exec('ALTER TABLE users ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE communities ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE reviews ADD COLUMN reply_by INTEGER'); } catch (e) {}   // who answered a review (the owner or a co-owner)
try { db.exec('ALTER TABLE communities ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
// a player's Liberty County license details for the MDT's card reader (ER:LC's API doesn't share them, so the player fills them in once)
try { db.exec('ALTER TABLE users ADD COLUMN license TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE users ADD COLUMN premium_until INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE users ADD COLUMN premium_bill TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE users ADD COLUMN site_mod INTEGER NOT NULL DEFAULT 0'); } catch (e) {}   // can open the moderation panel   // a person's own Premium bought through Stripe: { customer, sub, plan, cancel }   // Premium a site admin gave the person: every server they own has it
// the rank each person picked in a department's MDT on a server; stays until they change or clear it
db.exec('CREATE TABLE IF NOT EXISTS mdt_signin (community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, dept TEXT NOT NULL, rank TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (community_id, user_id, dept))');
db.exec(`CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, resolved INTEGER, outcome TEXT);
CREATE INDEX IF NOT EXISTS reports_open ON reports (resolved, created);
CREATE INDEX IF NOT EXISTS reports_user ON reports (user_id, created);`);
// a listed server's player count every couple of minutes, for the charts on its page (kept 30 days)
db.exec(`CREATE TABLE IF NOT EXISTS server_stats (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, at INTEGER NOT NULL, players INTEGER, max INTEGER, PRIMARY KEY (community_id, at));
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY, community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER, reply TEXT, reply_at INTEGER, UNIQUE (community_id, user_id));
CREATE INDEX IF NOT EXISTS reviews_user ON reviews (user_id, created);`);
try { db.exec('ALTER TABLE reports ADD COLUMN review_id INTEGER'); } catch (e) {}
// the unit (Engine 1, K-9, ...) each player picked in their MDT, by Roblox id; the unit names themselves live in the server's department settings
db.exec(`CREATE TABLE IF NOT EXISTS unit_members (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, roblox_id TEXT NOT NULL, unit TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (community_id, roblox_id));`);   // set when the report is about a review rather than the listing   // how the Roblox link was proven: 'discord' or 'profile'
// ride-alongs: a player riding with a teammate (both Roblox ids) shows as one unit with them, so dispatch sends the whole crew at once
db.exec(`CREATE TABLE IF NOT EXISTS ride_with (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, roblox_id TEXT NOT NULL, leader TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (community_id, roblox_id));`);
// server keys are encrypted at rest with a secret that lives in the environment or, failing that, next to the database
const SECRET_FILE = join(DATA, 'app.secret');
let secret = process.env.APP_SECRET ? createHash('sha256').update(process.env.APP_SECRET).digest() : null;
if (!secret) { if (!existsSync(SECRET_FILE)) writeFileSync(SECRET_FILE, randomBytes(32).toString('hex'), { mode: 0o600 }); secret = Buffer.from(readFileSync(SECRET_FILE, 'utf8').trim(), 'hex'); }
export const seal = text => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', secret, iv); const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]); return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.'); };
export const unseal = blob => { if (!blob) return ''; try { const [iv, tag, enc] = blob.split('.').map(s => Buffer.from(s, 'base64')); const d = createDecipheriv('aes-256-gcm', secret, iv); d.setAuthTag(tag); return Buffer.concat([d.update(enc), d.final()]).toString('utf8'); } catch (e) { return ''; } };
export const sha = s => createHash('sha256').update(s).digest('hex');
const pepper = createHash('sha256').update('codes:' + secret.toString('hex')).digest('hex');
export const token = (n = 32) => randomBytes(n).toString('hex');
export const now = () => Date.now();

const q = sql => db.prepare(sql);
// ── users and sessions ──
export const users = {
  byId: id => q('SELECT * FROM users WHERE id = ?').get(id),
  byDiscord: did => q('SELECT * FROM users WHERE discord_id = ?').get(did),
  localOwner: () => q('SELECT * FROM users WHERE is_local_owner = 1').get(),
  create: ({ discord_id = null, name, avatar = null, is_local_owner = 0 }) => q('INSERT INTO users (discord_id, name, avatar, is_local_owner, created) VALUES (?, ?, ?, ?, ?)').run(discord_id, name, avatar, is_local_owner, now()).lastInsertRowid,
  update: (id, f) => { for (const [k, v] of Object.entries(f)) if (['discord_id', 'name', 'avatar', 'roblox_id', 'roblox_name', 'roblox_via'].includes(k)) q(`UPDATE users SET ${k} = ? WHERE id = ?`).run(v, id); },
  // the check belongs to the person, so every account on the same Roblox gets it
  setVerified: (id, on) => { const u = q('SELECT roblox_id FROM users WHERE id = ?').get(id); if (!u) return 0;
    return u.roblox_id ? q('UPDATE users SET verified = ? WHERE roblox_id = ?').run(on ? 1 : 0, u.roblox_id).changes : q('UPDATE users SET verified = ? WHERE id = ?').run(on ? 1 : 0, id).changes; },
  // moderation-panel access follows the person to every account on their Roblox, like the check
  setSiteMod: (id, on) => { const u = q('SELECT roblox_id FROM users WHERE id = ?').get(id); if (!u) return 0;
    return u.roblox_id ? q('UPDATE users SET site_mod = ? WHERE roblox_id = ?').run(on ? 1 : 0, u.roblox_id).changes : q('UPDATE users SET site_mod = ? WHERE id = ?').run(on ? 1 : 0, id).changes; },
  // like the check, a suspension follows the person to every account on their Roblox
  setSuspended: (id, on) => { const u = q('SELECT roblox_id FROM users WHERE id = ?').get(id); if (!u) return 0;
    return u.roblox_id ? q('UPDATE users SET suspended = ? WHERE roblox_id = ?').run(on ? 1 : 0, u.roblox_id).changes : q('UPDATE users SET suspended = ? WHERE id = ?').run(on ? 1 : 0, id).changes; },
  // personal Premium, like the check: it belongs to the person, so it is set on every account on their Roblox
  setPremium: (id, until) => { const u = q('SELECT roblox_id FROM users WHERE id = ?').get(id); if (!u) return 0;
    return u.roblox_id ? q('UPDATE users SET premium_until = ? WHERE roblox_id = ?').run(until, u.roblox_id).changes : q('UPDATE users SET premium_until = ? WHERE id = ?').run(until, id).changes; },
  premiumUntil: id => q('SELECT premium_until AS t FROM users WHERE id = ?').get(id)?.t || 0,
  allIds: () => q('SELECT id FROM users WHERE NOT suspended').all().map(r => r.id),
  // accounts made since a time, and whether the same Roblox player has an older account (they share Premium)
  madeSince: t => q('SELECT id, roblox_id, premium_until FROM users WHERE created >= ?').all(t),
  olderSameRoblox: (rid, t) => !!(rid && q('SELECT 1 FROM users WHERE roblox_id = ? AND created < ?').get(rid, t)),
  premiumRoblox: () => q('SELECT DISTINCT roblox_id AS r FROM users WHERE premium_until > ? AND roblox_id IS NOT NULL').all(now()).map(x => String(x.r)),   // the gold check in the CAD
  billing: id => { try { return JSON.parse(q('SELECT premium_bill AS b FROM users WHERE id = ?').get(id)?.b || '{}'); } catch (e) { return {}; } },
  setBilling: (id, b) => q('UPDATE users SET premium_bill = ? WHERE id = ?').run(JSON.stringify(b || {}), id),
  verifiedRoblox: () => new Set(q('SELECT DISTINCT roblox_id FROM users WHERE verified = 1 AND roblox_id IS NOT NULL').all().map(r => String(r.roblox_id))),
  // for the verification page: only real people (a linked Roblox account; code-only "Owner"/"Member" placeholders are left out),
  // one row per Roblox account; searched by Roblox name, Discord name or either ID, newest first when there is nothing to search
  search: (term, limit = 40) => { const t = String(term || '').trim();
    const sel = `SELECT MIN(u.id) AS id, u.roblox_id, MAX(u.roblox_name) AS roblox_name, MAX(CASE WHEN u.discord_id IS NOT NULL THEN u.name END) AS discord_name, MAX(u.discord_id IS NOT NULL) AS discord, MAX(u.verified) AS verified, MAX(u.suspended) AS suspended, MAX(u.premium_until) AS prem_until, MAX(u.site_mod) AS site_mod,
      (SELECT COUNT(DISTINCT m.community_id) FROM members m JOIN users x ON x.id = m.user_id WHERE x.roblox_id = u.roblox_id) AS servers, MAX(u.id) AS newest FROM users u WHERE u.roblox_id IS NOT NULL`;
    if (!t) return q(`${sel} GROUP BY u.roblox_id ORDER BY verified DESC, newest DESC LIMIT ?`).all(limit);
    const like = '%' + t.replace(/[%_\\]/g, c => '\\' + c) + '%';
    return q(`${sel} AND (u.roblox_name LIKE ? ESCAPE '\\' OR (u.discord_id IS NOT NULL AND u.name LIKE ? ESCAPE '\\') OR u.discord_id = ? OR u.roblox_id = ?) GROUP BY u.roblox_id ORDER BY verified DESC, roblox_name LIMIT ?`).all(like, like, t, t, limit); },
  byRoblox: rid => q('SELECT * FROM users WHERE roblox_id = ? ORDER BY id LIMIT 1').get(rid),
  byRobloxName: n => q('SELECT * FROM users WHERE lower(roblox_name) = lower(?) ORDER BY id DESC LIMIT 1').get(String(n || '')),
  allByRoblox: rid => q('SELECT id FROM users WHERE roblox_id = ?').all(rid),
  // fold a duplicate account (same person signed in with a code on another device) into the one that already has their Roblox link
  merge: (from, into) => { for (const m of q('SELECT community_id, role FROM members WHERE user_id = ?').all(from)) { const cur = q('SELECT role FROM members WHERE community_id = ? AND user_id = ?').get(m.community_id, into);
      const rank = r => ({ member: 1, mod: 2, admin: 3, co_owner: 4, owner: 5 }[r] || 0); if (!cur) q('INSERT INTO members (community_id, user_id, role, joined) VALUES (?, ?, ?, ?)').run(m.community_id, into, m.role, now()); else if (rank(m.role) > rank(cur.role)) q('UPDATE members SET role = ? WHERE community_id = ? AND user_id = ?').run(m.role, m.community_id, into); }
    q('UPDATE communities SET owner_id = ? WHERE owner_id = ?').run(into, from); q('DELETE FROM users WHERE id = ?').run(from); },
};
export const sessions = {
  create: userId => { const t = token(), exp = now() + 30 * 864e5; q('INSERT INTO sessions (hash, user_id, created, expires) VALUES (?, ?, ?, ?)').run(sha(t), userId, now(), exp); return t; },
  user: t => { if (!t) return null; const s = q('SELECT * FROM sessions WHERE hash = ?').get(sha(t)); if (!s || s.expires < now()) return null; return users.byId(s.user_id); },
  drop: t => q('DELETE FROM sessions WHERE hash = ?').run(sha(t || '')),
};
// ── communities ──
export const DEFAULT_SETTINGS = { depts: { pd: { name: 'Law Enforcement', short: 'LE' }, fd: { name: 'Fire Department', short: 'FD' }, dot: { name: 'Department of Transportation', short: 'DOT' } },
  teams: { Police: 'pd', Sheriff: 'pd', Fire: 'fd', DOT: 'dot', Civilian: '' }, cal: [] };
const withSettings = c => c && { ...c, settings: { ...DEFAULT_SETTINGS, ...JSON.parse(c.settings || '{}') } };
export const RESERVED = new Set(['desk', 'download', 'demo', 'premium', 'activity', 'x', 'bots', 'api', 'app', 'replay', 'sw', 'admin', 'auth', 'c', 'dashboard', 'join', 'invite', 'login', 'logout', 'www', 'oversite', 'settings', 'account', 'help', 'support', 'status', 'new',
  // top-level pages and files: a server's address is oversitescad.com/<slug>, so it can't be any of these
  'explore', 's', 'about', 'privacy', 'terms', 'refunds', 'health', 'rbx', 'unlock', 'lock', 'preview', 'newmap', 'relay', 'vendor', 'dispatch', 'intro', 'voice', 'cad', 'server', 'servers', 'home', 'discord', 'roblox', 'docs', 'legal', 'pricing', 'shop', 'store', 'blog', 'static', 'assets', 'profile', 'user', 'users', 'moderation', 'reports', 'icon', 'photos']);
export const communities = {
  bySlug: slug => withSettings(q('SELECT * FROM communities WHERE slug = ?').get(slug)),
  byId: id => withSettings(q('SELECT * FROM communities WHERE id = ?').get(id)),
  all: () => q('SELECT * FROM communities').all().map(withSettings),
  withDiscord: () => q("SELECT * FROM communities WHERE json_extract(settings, '$.discord.guild_id') IS NOT NULL").all().map(withSettings),
  forUser: uid => q('SELECT c.id, c.slug, c.name, c.erlc_key IS NOT NULL AS connected, m.role FROM members m JOIN communities c ON c.id = m.community_id WHERE m.user_id = ? ORDER BY c.name').all(uid),
  create: (ownerId, slug, name) => { const id = q('INSERT INTO communities (slug, name, owner_id, settings, created) VALUES (?, ?, ?, ?, ?)').run(slug, name, ownerId, JSON.stringify(DEFAULT_SETTINGS), now()).lastInsertRowid;
    q('INSERT INTO members (community_id, user_id, role, joined) VALUES (?, ?, ?, ?)').run(id, ownerId, 'owner', now()); return id; },
  rename: (id, name) => q('UPDATE communities SET name = ? WHERE id = ?').run(name, id),
  setKey: (id, key) => q('UPDATE communities SET erlc_key = ? WHERE id = ?').run(key ? seal(key) : null, id),
  key: id => unseal(q('SELECT erlc_key FROM communities WHERE id = ?').get(id)?.erlc_key),
  saveSettings: (id, s) => q('UPDATE communities SET settings = ? WHERE id = ?').run(JSON.stringify(s), id),
  remove: id => q('DELETE FROM communities WHERE id = ?').run(id),
  setVerified: (id, on) => q('UPDATE communities SET verified = ? WHERE id = ?').run(on ? 1 : 0, id).changes,
  // for the verification page: every server with its owner and size
  setFlag: (id, flag, on) => ['hidden', 'suspended'].includes(flag) ? q(`UPDATE communities SET ${flag} = ? WHERE id = ?`).run(on ? 1 : 0, id).changes : 0,
  overview: () => q('SELECT c.id, c.slug, c.name, c.verified, c.hidden, c.suspended, c.created, max(coalesce(json_extract(c.settings, \'$.premium.until\'), 0), coalesce((SELECT premium_until FROM users WHERE id = json_extract(c.settings, \'$.premium.boost.by\')), 0)) AS prem_until, coalesce(json_extract(c.settings, \'$.profile.unlisted\'), 0) = 0 AS listed, length(coalesce(json_extract(c.settings, \'$.profile.bio\'), \'\')) > 0 AS has_bio, EXISTS (SELECT 1 FROM community_icons i WHERE i.community_id = c.id) AS custom_icon, (SELECT COUNT(*) FROM community_photos ph WHERE ph.community_id = c.id) AS photos, (SELECT COUNT(*) FROM license_art la WHERE la.community_id = c.id) AS license_art,(SELECT COUNT(*) FROM reports r WHERE r.community_id = c.id AND r.resolved IS NULL) AS open_reports, u.roblox_name AS owner_rbx, u.name AS owner_name, (SELECT COUNT(*) FROM members m WHERE m.community_id = c.id) AS members FROM communities c LEFT JOIN users u ON u.id = c.owner_id ORDER BY open_reports DESC, c.verified DESC, c.name').all(),
};
export const members = {
  role: (cid, uid) => q('SELECT role FROM members WHERE community_id = ? AND user_id = ?').get(cid, uid)?.role || null,
  list: cid => q('SELECT u.id, u.name, u.avatar, u.discord_id, u.roblox_name, u.verified, u.premium_until, m.role, m.joined FROM members m JOIN users u ON u.id = m.user_id WHERE m.community_id = ? ORDER BY CASE m.role WHEN \'owner\' THEN 0 WHEN \'admin\' THEN 1 WHEN \'staff\' THEN 2 ELSE 3 END, u.name').all(cid),
  add: (cid, uid, role = 'member') => q('INSERT OR IGNORE INTO members (community_id, user_id, role, joined) VALUES (?, ?, ?, ?)').run(cid, uid, role, now()),
  raise: (cid, uid, role) => { const rank = r => ({ member: 1, mod: 2, admin: 3, co_owner: 4, owner: 5 }[r] || 0), cur = q('SELECT role FROM members WHERE community_id = ? AND user_id = ?').get(cid, uid)?.role;   // join, or move up a role; never down
    if (!cur) q('INSERT INTO members (community_id, user_id, role, joined) VALUES (?, ?, ?, ?)').run(cid, uid, role, now()); else if (rank(role) > rank(cur)) q('UPDATE members SET role = ? WHERE community_id = ? AND user_id = ?').run(role, cid, uid); },
  setRole: (cid, uid, role) => q('UPDATE members SET role = ? WHERE community_id = ? AND user_id = ? AND user_id != (SELECT owner_id FROM communities WHERE id = ?)').run(role, cid, uid, cid),   // never the server's creator
  remove: (cid, uid) => q('DELETE FROM members WHERE community_id = ? AND user_id = ? AND user_id != (SELECT owner_id FROM communities WHERE id = ?)').run(cid, uid, cid),
  staffOf: cid => q("SELECT u.id, u.name, u.roblox_id, u.roblox_name, m.role FROM members m JOIN users u ON u.id = m.user_id WHERE m.community_id = ? AND m.role IN ('owner', 'co_owner', 'admin', 'mod')").all(cid),
};
export const invites = {
  create: (cid, by, days = 7) => { const code = token(5); q('INSERT INTO invites (code, community_id, created_by, created, expires) VALUES (?, ?, ?, ?, ?)').run(code, cid, by, now(), days ? now() + days * 864e5 : null); return code; },
  get: code => { const i = q('SELECT * FROM invites WHERE code = ?').get(code); if (!i || i.revoked || (i.expires && i.expires < now()) || (i.max_uses && i.uses >= i.max_uses)) return null; return i; },
  use: code => q('UPDATE invites SET uses = uses + 1 WHERE code = ?').run(code),
  list: cid => q('SELECT * FROM invites WHERE community_id = ? AND revoked = 0 AND (expires IS NULL OR expires > ?) ORDER BY created DESC').all(cid, now()),
  revoke: (cid, code) => q('UPDATE invites SET revoked = 1 WHERE community_id = ? AND code = ?').run(cid, code),
};
// warnings, kicks, bans and notes written by a community's staff, one row per action; only the owner can delete one (the command log keeps what ran in game)
export const staffRecords = {
  add: r => Number(q('INSERT INTO staff_records (community_id, roblox_id, name, kind, reason, by_user, by_name, result, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(r.community_id, r.roblox_id || null, r.name, r.kind, r.reason || '', r.by_user || null, r.by_name || '', r.result || '', now()).lastInsertRowid),
  recent: (cid, n = 60) => q('SELECT * FROM staff_records WHERE community_id = ? ORDER BY id DESC LIMIT ?').all(cid, n),
  since: (cid, t) => q('SELECT * FROM staff_records WHERE community_id = ? AND created > ? ORDER BY id DESC').all(cid, t),
  forPlayer: (cid, rid, name) => q('SELECT * FROM staff_records WHERE community_id = ? AND (roblox_id = ? OR (roblox_id IS NULL AND lower(name) = lower(?))) ORDER BY id DESC LIMIT 200').all(cid, rid || '', name || ''),
  search: (cid, text) => q("SELECT * FROM staff_records WHERE community_id = ? AND (lower(name) LIKE ? OR roblox_id = ?) ORDER BY id DESC LIMIT 200").all(cid, '%' + String(text).toLowerCase() + '%', String(text)),
  counts: cid => q("SELECT roblox_id, kind, COUNT(*) n FROM staff_records WHERE community_id = ? AND roblox_id IS NOT NULL GROUP BY roblox_id, kind").all(cid),
  idFor: (cid, name) => q('SELECT roblox_id FROM staff_records WHERE community_id = ? AND lower(name) = lower(?) AND roblox_id IS NOT NULL ORDER BY id DESC LIMIT 1').get(cid, name)?.roblox_id || null,
  actors: cid => q("SELECT by_user, by_name, COUNT(*) AS n FROM staff_records WHERE community_id = ? AND result = 'sent' GROUP BY by_user, lower(by_name)").all(cid),
  sentByActors: (cid, ids, name) => q(`SELECT * FROM staff_records WHERE community_id = ? AND result = 'sent' AND (by_user IN (${ids.map(() => '?').join(', ') || 'NULL'}) OR (by_user IS NULL AND lower(by_name) = lower(?))) ORDER BY id DESC LIMIT 1000`).all(cid, ...ids, name),
  remove: (cid, id) => q('DELETE FROM staff_records WHERE community_id = ? AND id = ?').run(cid, id),
  lastBans: cid => q("SELECT roblox_id, lower(name) AS lname, by_user, by_name, created FROM staff_records WHERE community_id = ? AND kind = 'ban' ORDER BY id DESC").all(cid),
};
// every in-game command Oversite ran, and who pressed the button, so ER:LC's "Remote Server" log lines can be traced to a person
export const staffSent = {
  add: (cid, command, by) => q('INSERT INTO staff_sent (community_id, command, by_user, by_name, created) VALUES (?, ?, ?, ?, ?)').run(cid, command, by.id || null, by.name || '', now()),
  since: (cid, t) => q('SELECT command, by_user, by_name, created FROM staff_sent WHERE community_id = ? AND created > ? ORDER BY id DESC').all(cid, t),
  first: cid => q('SELECT MIN(created) AS t FROM staff_sent WHERE community_id = ?').get(cid)?.t || null,
  actors: cid => q('SELECT by_user, by_name, COUNT(*) AS n FROM staff_sent WHERE community_id = ? GROUP BY by_user, lower(by_name)').all(cid),
  byActors: (cid, ids, name) => q(`SELECT command, by_user, by_name, created FROM staff_sent WHERE community_id = ? AND (by_user IN (${ids.map(() => '?').join(', ') || 'NULL'}) OR (by_user IS NULL AND lower(by_name) = lower(?))) ORDER BY id DESC LIMIT 1000`).all(cid, ...ids, name),
};
// votes in the server browser: anyone signed in can vote for a server once every 12 hours
export const votes = {
  add: (cid, uid) => q('INSERT INTO server_votes (community_id, user_id, created) VALUES (?, ?, ?)').run(cid, uid, now()),
  last: (cid, uid) => q('SELECT MAX(created) AS t FROM server_votes WHERE community_id = ? AND user_id = ?').get(cid, uid)?.t || 0,
  totals: () => Object.fromEntries(q('SELECT community_id, COUNT(*) AS n FROM server_votes GROUP BY community_id').all().map(r => [r.community_id, r.n])),
  since: t => Object.fromEntries(q('SELECT community_id, COUNT(*) AS n FROM server_votes WHERE created > ? GROUP BY community_id').all(t).map(r => [r.community_id, r.n])),
  mine: uid => Object.fromEntries(q('SELECT community_id, MAX(created) AS t FROM server_votes WHERE user_id = ? GROUP BY community_id').all(uid).map(r => [r.community_id, r.t])),
};
// a server's own icon, uploaded by its owner
export const communityIcons = {
  get: cid => q('SELECT mime, data, updated FROM community_icons WHERE community_id = ?').get(cid),
  set: (cid, mime, data) => q('INSERT INTO community_icons (community_id, mime, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT (community_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated = excluded.updated').run(cid, mime, data, now()),
  remove: cid => q('DELETE FROM community_icons WHERE community_id = ?').run(cid),
};
// photos of a server, uploaded by its owner and shown as the banner on its page and Explore card
export const communityPhotos = {
  ids: cid => q('SELECT id FROM community_photos WHERE community_id = ? ORDER BY pos, id').all(cid).map(r => r.id),
  byServer: () => { const m = new Map(); for (const r of q('SELECT community_id, id FROM community_photos ORDER BY pos, id').all()) { if (!m.has(r.community_id)) m.set(r.community_id, []); m.get(r.community_id).push(r.id); } return m; },
  get: (cid, id) => q('SELECT mime, data FROM community_photos WHERE community_id = ? AND id = ?').get(cid, id),
  add: (cid, mime, data) => q('INSERT INTO community_photos (community_id, mime, data, pos, created) VALUES (?, ?, ?, (SELECT coalesce(MAX(pos), 0) + 1 FROM community_photos WHERE community_id = ?), ?)').run(cid, mime, data, cid, now()).lastInsertRowid,
  remove: (cid, id) => q('DELETE FROM community_photos WHERE community_id = ? AND id = ?').run(cid, id),
  clear: cid => q('DELETE FROM community_photos WHERE community_id = ?').run(cid),
  order: (cid, ids) => { const up = q('UPDATE community_photos SET pos = ? WHERE community_id = ? AND id = ?'); ids.forEach((id, i) => up.run(i + 1, cid, id)); },
};
// a Premium server's own ID card pictures, front and back, uploaded by its owner once Oversite's image check passed them
db.exec(`CREATE TABLE IF NOT EXISTS license_art (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, side TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (community_id, side));`);
export const licenseArt = {
  list: cid => q('SELECT side, updated FROM license_art WHERE community_id = ?').all(cid),
  get: (cid, side) => q('SELECT mime, data, updated FROM license_art WHERE community_id = ? AND side = ?').get(cid, side),
  set: (cid, side, mime, data) => q('INSERT INTO license_art (community_id, side, mime, data, updated) VALUES (?, ?, ?, ?, ?) ON CONFLICT (community_id, side) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated = excluded.updated').run(cid, side, mime, data, now()),
  remove: (cid, side) => q('DELETE FROM license_art WHERE community_id = ? AND side = ?').run(cid, side),
  clear: cid => q('DELETE FROM license_art WHERE community_id = ?').run(cid),
};
// every command ER:LC has reported for a community, kept for good (ER:LC itself only returns the latest few); nothing deletes from it
export const commandLog = {
  add: (cid, rows) => { const ins = q('INSERT OR IGNORE INTO command_log (community_id, player, player_id, command, at) VALUES (?, ?, ?, ?, ?)'); let n = 0;
    db.exec('BEGIN'); try { for (const r of rows) n += Number(ins.run(cid, r.player, r.player_id || '', r.command, r.at).changes); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return n; },
  byPlayer: (cid, name) => q('SELECT * FROM command_log WHERE community_id = ? AND (player = ? COLLATE NOCASE OR player_id = ?) ORDER BY at DESC LIMIT 1000').all(cid, name, name),
  mentioning: (cid, name) => q("SELECT * FROM command_log WHERE community_id = ? AND lower(command) LIKE ? ESCAPE '\\' ORDER BY at DESC LIMIT 1000").all(cid, '% ' + String(name).toLowerCase().replace(/[\\%_]/g, '\\$&') + '%'),
  names: cid => q('SELECT player AS name, player_id AS id, COUNT(*) AS n, MAX(at) AS last FROM command_log WHERE community_id = ? GROUP BY player COLLATE NOCASE ORDER BY last DESC LIMIT 400').all(cid),
};
export const roblox = {
  pending: uid => q('SELECT * FROM roblox_pending WHERE user_id = ?').get(uid),
  start: (uid, rid, rname, phrase) => q('INSERT OR REPLACE INTO roblox_pending (user_id, roblox_id, roblox_name, phrase, expires) VALUES (?, ?, ?, ?, ?)').run(uid, rid, rname, phrase, now() + 30 * 6e4),
  clear: uid => q('DELETE FROM roblox_pending WHERE user_id = ?').run(uid),
};

// ── server codes: the owner code (full control) and the member code (normal access). Unique across the whole site, so a code alone finds its server.
export const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const codeOk = c => /^[A-Z0-9]{2,24}$/.test(normCode(c));            // what still signs in (older servers have short codes)
export const newCodeOk = c => /^[A-Z0-9]{4,24}$/.test(normCode(c));         // what can be set from now on: harder to guess
const codeHash = c => sha(pepper + normCode(c));
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => { const b = randomBytes(8); let s = ''; for (let i = 0; i < 8; i++) s += ALPHA[b[i] % ALPHA.length]; return s.slice(0, 4) + '-' + s.slice(4); };
export const codes = {
  find: code => { if (!codeOk(code)) return null; return q('SELECT community_id, role FROM codes WHERE hash = ?').get(codeHash(code)) || null; },
  taken: (code, cid, role) => { const r = q('SELECT community_id, role FROM codes WHERE hash = ?').get(codeHash(code)); return !!r && !(r.community_id === cid && r.role === role); },
  set: (cid, role, code) => { q('DELETE FROM codes WHERE community_id = ? AND role = ?').run(cid, role); q('INSERT INTO codes (hash, community_id, role, sealed, created) VALUES (?, ?, ?, ?, ?)').run(codeHash(code), cid, role, seal(String(code).trim().toUpperCase()), now()); },
  show: (cid, role) => unseal(q('SELECT sealed FROM codes WHERE community_id = ? AND role = ?').get(cid, role)?.sealed),
};

// ── reports from the Explore page, read by site admins on /admin ──
export const reports = {
  add: (cid, uid, reason, details, rid = null) => q('INSERT INTO reports (community_id, user_id, reason, details, created, review_id) VALUES (?, ?, ?, ?, ?, ?)').run(cid, uid, reason, details, now(), rid).lastInsertRowid,
  sameReview: (uid, rid) => q('SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND review_id = ?').get(uid, rid).n,
  resolveReview: (rid, outcome) => q('UPDATE reports SET resolved = ?, outcome = ? WHERE review_id = ? AND resolved IS NULL').run(now(), outcome, rid).changes,
  byUserSince: (uid, since) => q('SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND created > ?').get(uid, since).n,
  sameSince: (uid, cid, since) => q('SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND community_id = ? AND created > ?').get(uid, cid, since).n,
  open: () => q(`SELECT r.id, r.community_id, r.reason, r.details, r.created, r.review_id, c.slug, c.name, c.hidden, c.suspended, u.roblox_name AS by_name,
      v.body AS review_body, v.rating AS review_rating, a.roblox_name AS review_by
    FROM reports r JOIN communities c ON c.id = r.community_id LEFT JOIN users u ON u.id = r.user_id LEFT JOIN reviews v ON v.id = r.review_id LEFT JOIN users a ON a.id = v.user_id
    WHERE r.resolved IS NULL ORDER BY r.created DESC LIMIT 200`).all(),
  resolve: (id, outcome) => q('UPDATE reports SET resolved = ?, outcome = ? WHERE id = ? AND resolved IS NULL').run(now(), outcome, id).changes,
  resolveFor: (cid, outcome) => q('UPDATE reports SET resolved = ?, outcome = ? WHERE community_id = ? AND resolved IS NULL').run(now(), outcome, cid).changes,
};

export const stats = {
  add: (cid, players, max) => q('INSERT OR REPLACE INTO server_stats (community_id, at, players, max) VALUES (?, ?, ?, ?)').run(cid, now(), players, max),
  since: (cid, t) => q('SELECT at, players, max FROM server_stats WHERE community_id = ? AND at > ? ORDER BY at').all(cid, t),
  prune: () => q('DELETE FROM server_stats WHERE at < ?').run(now() - 30 * 864e5),
};
// votes per day for a server's page
export const voteDays = (cid, since) => q('SELECT created FROM server_votes WHERE community_id = ? AND created > ?').all(cid, since).map(r => r.created);

// one review per person per server; the owner can answer each one
export const reviews = {
  forServer: cid => q(`SELECT r.id, r.user_id, r.rating, r.body, r.created, r.updated, r.reply, r.reply_at, u.roblox_name, u.roblox_id, u.verified,
    coalesce(ru.roblox_name, ru.name) AS reply_name, ru.verified AS reply_verified, ru.roblox_id AS reply_rid
    FROM reviews r JOIN users u ON u.id = r.user_id JOIN communities c ON c.id = r.community_id LEFT JOIN users ru ON ru.id = coalesce(r.reply_by, c.owner_id) WHERE r.community_id = ? AND u.suspended = 0 ORDER BY r.created DESC LIMIT 300`).all(cid),
  summary: () => Object.fromEntries(q('SELECT r.community_id, AVG(r.rating) AS avg, COUNT(*) AS n FROM reviews r JOIN users u ON u.id = r.user_id WHERE u.suspended = 0 GROUP BY r.community_id').all().map(r => [r.community_id, { avg: r.avg, n: r.n }])),
  byId: id => q('SELECT * FROM reviews WHERE id = ?').get(id),
  mine: (cid, uid) => q('SELECT * FROM reviews WHERE community_id = ? AND user_id = ?').get(cid, uid),
  newToday: uid => q('SELECT COUNT(*) AS n FROM reviews WHERE user_id = ? AND created > ?').get(uid, now() - 864e5).n,
  save: (cid, uid, rating, body) => { const old = reviews.mine(cid, uid);
    if (old) q('UPDATE reviews SET rating = ?, body = ?, updated = ? WHERE id = ?').run(rating, body, now(), old.id);
    else q('INSERT INTO reviews (community_id, user_id, rating, body, created) VALUES (?, ?, ?, ?, ?)').run(cid, uid, rating, body, now()); },
  reply: (id, text, by) => q('UPDATE reviews SET reply = ?, reply_at = ?, reply_by = ? WHERE id = ?').run(text || null, text ? now() : null, text ? by : null, id),
  remove: id => q('DELETE FROM reviews WHERE id = ?').run(id).changes,
};

// on duty since: when each player joined the in-game team they are on now, so the CAD's duty clocks survive reloads and restarts
db.exec(`CREATE TABLE IF NOT EXISTS duty_since (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, player TEXT NOT NULL, team TEXT NOT NULL, since INTEGER NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY (community_id, player));`);
export const dutySince = {
  all: cid => q('SELECT player, team, since, seen FROM duty_since WHERE community_id = ? AND seen > ?').all(cid, now() - 864e5),
  save: (cid, rows) => { const st = q('INSERT OR REPLACE INTO duty_since (community_id, player, team, since, seen) VALUES (?, ?, ?, ?, ?)'); for (const r of rows) st.run(cid, r.player, r.team, r.since, r.seen); },
  prune: () => q('DELETE FROM duty_since WHERE seen < ?').run(now() - 864e5) };
// site-wide settings a site admin sets on /admin, such as Oversite's ER:LC application key (stored sealed)
db.exec(`CREATE TABLE IF NOT EXISTS site_settings (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated INTEGER NOT NULL);`);
export const siteSettings = { get: k => q('SELECT v FROM site_settings WHERE k = ?').get(k)?.v || '',
  set: (k, v) => v ? q('INSERT OR REPLACE INTO site_settings (k, v, updated) VALUES (?, ?, ?)').run(k, v, now()) : q('DELETE FROM site_settings WHERE k = ?').run(k) };
db.exec('CREATE TABLE IF NOT EXISTS support_tickets (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, topic TEXT NOT NULL, email TEXT, body TEXT NOT NULL, page TEXT, created INTEGER NOT NULL, closed INTEGER)');
try { db.exec('ALTER TABLE support_tickets ADD COLUMN priority INTEGER NOT NULL DEFAULT 0'); } catch (e) {}   // Premium owners' messages go first
export const support = {
  add: (uid, topic, email, body, page, prio = false) => q('INSERT INTO support_tickets (user_id, topic, email, body, page, created, priority) VALUES (?, ?, ?, ?, ?, ?, ?)').run(uid, topic, email, body, page, now(), prio ? 1 : 0).lastInsertRowid,
  open: () => q('SELECT t.id, t.topic, t.email, t.body, t.page, t.created, t.priority, u.roblox_name, u.roblox_id, u.name, u.discord_id, u.suspended FROM support_tickets t LEFT JOIN users u ON u.id = t.user_id WHERE t.closed IS NULL ORDER BY t.priority DESC, t.created DESC LIMIT 200').all(),
  close: id => q('UPDATE support_tickets SET closed = ? WHERE id = ? AND closed IS NULL').run(now(), id).changes,
  recent: (uid, since) => q('SELECT COUNT(*) AS n FROM support_tickets WHERE user_id = ? AND created > ?').get(uid, since).n };
// staff roles given from the Staff CAD's Team tab to someone who isn't on Oversite yet: applied the first time they open the server
db.exec('CREATE TABLE IF NOT EXISTS staff_grants (community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, roblox_id TEXT NOT NULL, roblox_name TEXT NOT NULL, role TEXT NOT NULL, by_name TEXT, at INTEGER NOT NULL, PRIMARY KEY (community_id, roblox_id))');
export const staffGrants = {
  list: cid => q('SELECT * FROM staff_grants WHERE community_id = ?').all(cid),
  set: (cid, rid, name, role, by) => q('INSERT OR REPLACE INTO staff_grants (community_id, roblox_id, roblox_name, role, by_name, at) VALUES (?, ?, ?, ?, ?, ?)').run(cid, rid, name, role, by, now()),
  del: (cid, rid) => q('DELETE FROM staff_grants WHERE community_id = ? AND roblox_id = ?').run(cid, rid),
  take: (cid, rid) => { const g = q('SELECT * FROM staff_grants WHERE community_id = ? AND roblox_id = ?').get(cid, String(rid)); if (g) q('DELETE FROM staff_grants WHERE community_id = ? AND roblox_id = ?').run(cid, String(rid)); return g || null; } };
export const licenses = {
  get: uid => { try { return JSON.parse(q('SELECT license FROM users WHERE id = ?').get(uid)?.license || '{}') || {}; } catch (e) { return {}; } },
  set: (uid, o) => q('UPDATE users SET license = ? WHERE id = ?').run(JSON.stringify(o), uid) };
export const mdtSignin = {
  mine: (cid, uid) => Object.fromEntries(q('SELECT dept, rank FROM mdt_signin WHERE community_id = ? AND user_id = ?').all(cid, uid).map(r => [r.dept, r.rank])),
  set: (cid, uid, dept, rank) => q('INSERT INTO mdt_signin (community_id, user_id, dept, rank, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(community_id, user_id, dept) DO UPDATE SET rank = excluded.rank, at = excluded.at').run(cid, uid, dept, rank, now()),
  out: (cid, uid, dept) => q('DELETE FROM mdt_signin WHERE community_id = ? AND user_id = ? AND dept = ?').run(cid, uid, dept) };
export const rideWith = {
  all: cid => Object.fromEntries(q('SELECT roblox_id, leader FROM ride_with WHERE community_id = ?').all(cid).map(r => [r.roblox_id, r.leader])),
  set: (cid, rid, leader) => leader ? q('INSERT OR REPLACE INTO ride_with (community_id, roblox_id, leader, updated) VALUES (?, ?, ?, ?)').run(cid, rid, leader, now()) : q('DELETE FROM ride_with WHERE community_id = ? AND roblox_id = ?').run(cid, rid) };
export const unitMembers = {
  all: cid => Object.fromEntries(q('SELECT roblox_id, unit FROM unit_members WHERE community_id = ?').all(cid).map(r => [r.roblox_id, r.unit])),
  set: (cid, rid, unit) => unit ? q('INSERT OR REPLACE INTO unit_members (community_id, roblox_id, unit, updated) VALUES (?, ?, ?, ?)').run(cid, rid, unit, now()) : q('DELETE FROM unit_members WHERE community_id = ? AND roblox_id = ?').run(cid, rid),
};
