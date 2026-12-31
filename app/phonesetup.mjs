// Setting up the overlay's phone the first time someone opens it on a server (preview/phone-setup.js draws it): their Roblox and Discord
// accounts, then who they are here. It writes the same character and license the Wallet and Settings use, and is asked once per server.
import { db, now } from './db.mjs';
import * as chars from './chars.mjs';
import * as demo from './demo.mjs';
import { licenseOf, saveLicense } from './license.mjs';
import { discordReady, robloxOAuthReady } from './auth.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS phone_setup (community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, at INTEGER NOT NULL,
  PRIMARY KEY (community_id, user_id));
CREATE TABLE IF NOT EXISTS user_look (user_id INTEGER PRIMARY KEY, lang TEXT NOT NULL DEFAULT '', tz TEXT NOT NULL DEFAULT '', h24 INTEGER, at INTEGER NOT NULL);`);
const q = sql => db.prepare(sql);
// the language, time zone and 24-hour clock someone picked, the same on every server and PC (preview/phone-time.js uses them)
const zone = z => { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true; } catch (e) { return false; } };
export const look = user => { const r = user && q('SELECT lang, tz, h24, at FROM user_look WHERE user_id = ?').get(user.id); return r ? { ...r, h24: r.h24 === null ? null : !!r.h24 } : null; };
export const saveLook = (user, j) => { const lang = /^[a-z]{2}$/.test(j.lang) ? j.lang : '', tz = typeof j.tz === 'string' && j.tz.length < 60 && j.tz && zone(j.tz) ? j.tz : '', at = Math.min(Number(j.at) || 0, Date.now()); if (at < (look(user)?.at || 0)) return { ok: true };
  q('INSERT OR REPLACE INTO user_look (user_id, lang, tz, h24, at) VALUES (?, ?, ?, ?, ?)').run(user.id, lang, tz, typeof j.h24 === 'boolean' ? +j.h24 : null, at); return { ok: true }; };
// the reviewers' demo account can't link anything, so its phone comes set up
export const done = (c, user) => demo.is(user) || !!q('SELECT 1 FROM phone_setup WHERE community_id = ? AND user_id = ?').get(c.id, user.id);

export const view = async (c, user, prem) => ({ done: done(c, user), me: { uid: user.id, name: user.roblox_name || user.name || '', rid: String(user.roblox_id || ''), avatar: user.avatar || '' },
  roblox: user.roblox_id ? user.roblox_name || 'Roblox' : '', discord: user.discord_id ? user.name || 'Discord' : '', can: { roblox: robloxOAuthReady(), discord: discordReady() },
  character: chars.active(c.id, user.id), license: await licenseOf(user, prem) });

const SEX = ['M', 'F', 'O'], HAIR = ['BLK', 'BRN', 'BLN', 'RED', 'GRY', 'WHT', 'BLD'], EYES = ['BRN', 'BLU', 'GRN', 'HZL', 'GRY', 'BLK'];
export const RACES = ['Asian', 'Black', 'Hispanic or Latino', 'Middle Eastern', 'Mixed', 'Native American', 'Pacific Islander', 'White', 'Not listed'];
const age = d => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ''); if (!m || isNaN(Date.parse(d))) return -1; const t = new Date(); return t.getFullYear() - m[1] - (t.getMonth() + 1 < +m[2] || (t.getMonth() + 1 === +m[2] && t.getDate() < +m[3]) ? 1 : 0); };
// a phone comes with a number: one nobody on the server has
const number = c => { for (let i = 0; i < 40; i++) { const n = `555-${String(Math.floor(Math.random() * 9000) + 1000)}`; if (!q('SELECT 1 FROM civ_characters WHERE community_id = ? AND phone = ?').get(c.id, n)) return n; } return ''; };

export const save = async (c, user, j, prem) => {
  if (robloxOAuthReady() && !user.roblox_id) return { error: 'Connect your Roblox account first.' }; if (discordReady() && !user.discord_id) return { error: 'Connect your Discord account first.' };
  const a = age(j.dob), ft = +j.ft, inch = +j.in, w = +j.wgt, story = String(j.story || '').trim();
  if (!(a >= 16 && a <= 99)) return { error: 'Pick a date of birth. Your character has to be 16 or older.' };
  // how you look and your story can wait: what's left out stays as it was
  const pick = (v, L) => L.includes(v) ? v : '', tall = j.ft && ft >= 3 && ft <= 8 && inch >= 0 && inch <= 11, race = pick(j.race, RACES);
  const was = chars.active(c.id, user.id) || {}, r = chars.save(c, user, { address: was.address, occupation: was.occupation, phone: was.phone || number(c), id: was.id || 0, first: j.first, middle: j.middle, last: j.last, dob: j.dob, race: race || undefined, story: story || undefined });
  if (r.error) return r;
  const l = await licenseOf(user, prem), old = /^(\d)' (\d+)"$/.exec(l.hgt || ''); if (user.roblox_id) await saveLicense(user, { ...l, age: String(a), gndr: pick(j.gndr, SEX) || l.gndr, hair: pick(j.hair, HAIR) || l.hair, eyes: pick(j.eyes, EYES) || l.eyes, ft: tall ? ft : old?.[1], in: tall ? inch : old?.[2], wgt: w >= 50 && w <= 600 ? w : parseInt(l.wgt) }, prem);
  q('INSERT OR REPLACE INTO phone_setup (community_id, user_id, at) VALUES (?, ?, ?)').run(c.id, user.id, now());
  return { ok: true, ...await view(c, user, prem) }; };
