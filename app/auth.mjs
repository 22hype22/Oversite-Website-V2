// Sign-in (Discord, or an owner code until Discord is set up), sessions, and Roblox account linking.
import { rude, RUDE_MSG } from './clean.mjs';
import * as activity from './activity.mjs';
import { users, sessions, roblox, token, communities, members, codes, codeOk, newCodeOk, normCode, newCode } from './db.mjs';
import { createHash, timingSafeEqual } from 'node:crypto';

export const cookies = req => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
const secure = req => ((req.headers['x-forwarded-proto'] || '').startsWith('https') ? '; Secure' : '');
export const setCookie = (req, name, value, maxAge) => activity.inside(req) ? activity.cookie(name, value, maxAge) : `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure(req)}`;
export const currentUser = req => sessions.user(cookies(req).ov_sess);
export const signIn = (req, userId) => setCookie(req, 'ov_sess', sessions.create(userId), 30 * 86400);
export const signOut = req => { sessions.drop(cookies(req).ov_sess); return setCookie(req, 'ov_sess', '', 0); };
export const safeNext = n => (typeof n === 'string' && /^\/(?!\/)[\w\-\/?=&.%]*$/.test(n) ? n : '/account');

// ── Discord ──
const DID = process.env.DISCORD_CLIENT_ID || '', DSECRET = process.env.DISCORD_CLIENT_SECRET || '', DAPI = process.env.DISCORD_API || 'https://discord.com/api';
export const discordReady = () => !!(DID && DSECRET);
const base = req => (process.env.PUBLIC_URL || `${(req.headers['x-forwarded-proto'] || 'http').split(',')[0]}://${req.headers.host}`).replace(/\/$/, '');
export const discordStart = (req, next) => { const state = token(16);
  const url = `https://discord.com/oauth2/authorize?${new URLSearchParams({ client_id: DID, redirect_uri: base(req) + '/auth/discord/callback', response_type: 'code', scope: 'identify connections', state, prompt: 'none' })}`;
  return { url, cookie: setCookie(req, 'ov_oauth', `${state}|${safeNext(next)}`, 600) }; };
export const discordFinish = async (req, params) => {
  const [state, next] = (cookies(req).ov_oauth || '').split('|');
  if (!state || state !== params.get('state')) throw new Error('The sign-in link expired. Please try again.');
  if (params.get('error')) throw new Error('Discord sign-in was cancelled.');
  const tok = await fetch(DAPI + '/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: DID, client_secret: DSECRET, grant_type: 'authorization_code', code: params.get('code') || '', redirect_uri: base(req) + '/auth/discord/callback' }) }).then(r => r.json()).catch(() => ({}));
  if (!tok.access_token) { console.log(`discord sign-in: Discord refused the code: ${tok.error || 'no answer'}${tok.error_description ? ' (' + tok.error_description + ')' : ''}`);
    throw new Error(tok.error === 'invalid_client' ? 'Oversite’s Discord sign-in keys are out of date. The site owner has been told.' : 'Discord did not accept the sign-in. Please try again.'); }
  return { user: await discordUser(tok.access_token, currentUser(req)), next: safeNext(next) }; };
// whoever that Discord sign-in belongs to: their account, made on the first visit
export const discordUser = async (access, current = null) => {
  const me = await fetch(DAPI + '/users/@me', { headers: { authorization: `Bearer ${access}` } }).then(r => r.json());
  if (!me.id) throw new Error('Could not read your Discord account.');
  const name = me.global_name || me.username, avatar = me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=64` : null;
  let u = users.byDiscord(me.id);
  if (!u && current && !current.discord_id) { users.update(current.id, { discord_id: me.id, name, avatar }); u = users.byId(current.id); }   // an owner signed in with the code links their Discord
  else if (!u) u = users.byId(users.create({ discord_id: me.id, name, avatar }));
  else users.update(u.id, { name, avatar });
  // the Roblox account they verified on Discord (Settings, Connections) becomes their Roblox link: no phrase needed
  try { const conns = await fetch(DAPI + '/users/@me/connections', { headers: { authorization: `Bearer ${access}` } }).then(r => r.json());
    const rb = Array.isArray(conns) && conns.find(c => c.type === 'roblox' && c.verified !== false);
    if (rb && rb.id) { const rid = String(rb.id), existing = users.byRoblox(rid);
      if (existing && existing.id !== u.id) { if (!existing.discord_id || existing.discord_id === me.id) { users.merge(u.id, existing.id); users.update(existing.id, { discord_id: me.id, name, avatar, roblox_name: rb.name, roblox_via: 'discord' }); u = users.byId(existing.id); } }   // same person, another device
      else { users.update(u.id, { roblox_id: rid, roblox_name: rb.name, roblox_via: 'discord' }); roblox.clear(u.id); u = users.byId(u.id); } } } catch (e) {}
  return u; };
// opened inside Discord: the code its window handed over (it has no return address to send)
// a customer's own bot has no secret here: its window proves itself with the verifier it made for this sign-in (PKCE) instead
export const discordCode = async (code, app = '', verifier = '') => { const tok = await fetch(DAPI + '/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...(app ? { client_id: app, code_verifier: verifier } : { client_id: DID, client_secret: DSECRET }), grant_type: 'authorization_code', code }) }).then(r => r.json()).catch(() => ({}));
  if (!tok.access_token) { console.log(`discord activity${app ? ` (${app})` : ''}: Discord refused the code: ${tok.error || 'no answer'} ${tok.error_description || ''}`); throw new Error('Discord did not accept the sign-in. Please try again.'); } return tok.access_token; };

// ── the visitor's IP, for rate limits. Railway's edge sets X-Real-IP to the visitor's address (one sent by the browser is
// overwritten; checked on the live site), while X-Forwarded-For can start with anything the browser made up and ends with
// Railway's own edge address, shared by everyone. Without X-Real-IP (running locally): the last public hop, then the socket ──
const PRIVATE = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|169\.254\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i;
export const clientIp = req => { const real = String(req.headers['x-real-ip'] || '').trim(); if (/^[0-9a-f.:]{3,45}$/i.test(real)) return real.replace(/^::ffff:/i, '');
  const hops = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim().replace(/^::ffff:/i, '')).filter(Boolean);
  for (let i = hops.length - 1; i >= 0; i--) if (!PRIVATE.test(hops[i])) return hops[i];
  return String(req.socket?.remoteAddress || '').replace(/^::ffff:/i, '') || hops[0] || ''; };
// rate-limit maps are cleaned out now and then, so lots of different addresses can't grow them for ever
export const prune = (m, keep = 3600e3) => { if (m.size < 5000) return; const now = Date.now();
  for (const [k, v] of m) { const t = Array.isArray(v) ? v[v.length - 1] || 0 : Math.max(v.until || 0, v.at || 0); if (now - t > keep) m.delete(k); }
  if (m.size > 50000) m.clear(); };

// ── owner sign-in: available until Discord is configured (or when OWNER_LOGIN=1), protected by the owner code ──
const OWNER_CODE = (process.env.OWNER_CODE || '').trim();   // its own code only: never the preview code everyone was given
export const ownerLoginOn = () => !!OWNER_CODE && process.env.OWNER_LOGIN === '1';   // site-wide owner sign-in: off unless asked for; server codes replace it
const tries = new Map();
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
// inside Discord everyone arrives from Discord's own few addresses: someone signed in there is counted as themselves
const who = req => { const u = activity.inside(req) && currentUser(req); return u ? `user:${u.id}` : clientIp(req); };
export const ownerLogin = (req, code) => { const ip = who(req), a = tries.get(ip) || { n: 0, until: 0 }; prune(tries);
  if (Date.now() < a.until) return { error: 'Too many tries. Wait a minute.' };
  if (!ownerLoginOn() || !same(code, OWNER_CODE)) { a.n++; if (a.n >= 5) { a.n = 0; a.until = Date.now() + 60000; } tries.set(ip, a); return { error: 'That code is not right.' }; }
  tries.delete(ip); let u = users.localOwner(); if (!u) u = users.byId(users.create({ name: 'Owner', is_local_owner: 1 })); return { user: u }; };

// ── Roblox sign-in (OAuth, "Log in with Roblox"): Roblox itself confirms which account is theirs, so the link is always right.
// The app lives under the Oversite Customs group on Roblox (Creator Dashboard, Credentials, OAuth 2.0 Apps); redirect: <site>/auth/roblox/callback
const RID = process.env.ROBLOX_CLIENT_ID || '', RSECRET = process.env.ROBLOX_CLIENT_SECRET || '', RAPI = process.env.ROBLOX_OAUTH || 'https://apis.roblox.com/oauth';
export const robloxOAuthReady = () => !!(RID && RSECRET) && process.env.ROBLOX_SIGNIN_OFF !== '1';   // ROBLOX_SIGNIN_OFF=1 hides the button, e.g. while Roblox reviews the app and its redirect URL can't be added
// where Roblox sends people back; ROBLOX_REDIRECT_URI overrides it (e.g. a shared app whose registered redirect bounces here)
const rbxRedirect = req => process.env.ROBLOX_REDIRECT_URI || base(req) + '/auth/roblox/callback';
export const robloxOAuthStart = (req, next) => { const state = token(16), verifier = token(32), challenge = createHash('sha256').update(verifier).digest('base64url');
  const url = `${RAPI}/v1/authorize?${new URLSearchParams({ client_id: RID, redirect_uri: rbxRedirect(req), response_type: 'code', scope: 'openid profile', state, code_challenge: challenge, code_challenge_method: 'S256' })}`;
  return { url, cookie: setCookie(req, 'ov_rbx', `${state}|${verifier}|${safeNext(next)}`, 600) }; };
export const robloxOAuthFinish = async (req, params) => {
  const [state, verifier, next] = (cookies(req).ov_rbx || '').split('|');
  if (!state || state !== params.get('state')) throw new Error('The Roblox link expired. Please try again.');
  if (params.get('error')) throw new Error('Linking with Roblox was cancelled.');
  const tok = await fetch(RAPI + '/v1/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: RID, client_secret: RSECRET, grant_type: 'authorization_code', code: params.get('code') || '', code_verifier: verifier || '', redirect_uri: rbxRedirect(req) }) }).then(r => r.json()).catch(() => ({}));
  if (!tok.access_token) { console.log(`roblox sign-in: Roblox refused the code: ${tok.error || 'no answer'}${tok.error_description ? ' (' + tok.error_description + ')' : ''}`);
    throw new Error(tok.error === 'invalid_client' ? 'Oversite’s Roblox sign-in keys are out of date. The site owner has been told.' : 'Roblox did not accept the sign-in. Please try again.'); }
  const me = await fetch(RAPI + '/v1/userinfo', { headers: { authorization: `Bearer ${tok.access_token}` } }).then(r => r.json()).catch(() => ({}));
  if (!me.sub) throw new Error('Could not read your Roblox account.');
  const rid = String(me.sub), rname = me.preferred_username || me.nickname || me.name || 'Roblox user', avatar = me.picture || null;
  const current = currentUser(req), existing = users.byRoblox(rid); let u;
  if (current && existing && existing.id !== current.id) {                     // this Roblox account already has an Oversite account (another device): fold this one into it
    if (current.discord_id && existing.discord_id && current.discord_id !== existing.discord_id) throw new Error('That Roblox account is already linked to a different Oversite account.');
    const discord = current.discord_id && !existing.discord_id ? current.discord_id : null;
    users.merge(current.id, existing.id); if (discord) users.update(existing.id, { discord_id: discord }); u = users.byId(existing.id);
  } else if (current) u = current;
  else if (existing) u = existing;                                             // signing in with Roblox to an account that is already linked
  else u = users.byId(users.create({ name: rname, avatar }));                  // someone new: Roblox confirmed who they are, so their account starts linked
  users.update(u.id, { roblox_id: rid, roblox_name: rname, roblox_via: 'oauth', ...(['Owner', 'Member'].includes(u.name) ? { name: rname } : {}), ...(!u.avatar && avatar ? { avatar } : {}) });
  roblox.clear(u.id);
  return { user: users.byId(u.id), next: safeNext(next) }; };

// ── Roblox linking: the user puts a short phrase in their Roblox profile "About"; Roblox's public API confirms it ──
const WORDS = 'amber anchor apple arrow aspen badge banner beacon birch bison blaze bolt brook cactus canyon cedar cobalt comet coral crane delta ember falcon fern fjord flint forest frost garnet glacier harbor hawk hazel heron indigo iris jade juniper kestrel lantern lemon lotus maple marble meadow mesa mint nova oak ocean olive onyx orbit otter pebble pine plume quartz raven reef ridge river robin rocket sable sage sierra slate spruce summit sunset thunder tiger topaz tulip valley violet willow'.split(' ');
const phrase = () => Array.from({ length: 4 }, () => WORDS[Math.floor(Math.random() * WORDS.length)]).join(' ');
export const robloxStart = async (user, username) => {
  username = String(username || '').trim().replace(/^@/, ''); if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return { error: 'That is not a valid Roblox username.' };
  let r; try { r = await fetch('https://users.roblox.com/v1/usernames/users', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usernames: [username], excludeBannedUsers: true }) }).then(x => x.json()); }
  catch (e) { return { error: 'Roblox did not answer. Try again in a moment.' }; }
  const hit = r?.data?.[0]; if (!hit) return { error: `No Roblox account is called "${username}".` };
  const p = phrase(); roblox.start(user.id, String(hit.id), hit.name, p); return { id: String(hit.id), name: hit.name, phrase: p }; };
export const robloxVerify = async user => { const p = roblox.pending(user.id); if (!p || p.expires < Date.now()) return { error: 'The code expired. Start again.' };
  // a fresh copy of the profile (the query string gets past Roblox's cache, so a bio saved a moment ago is seen)
  let r, st = 0; try { const x = await fetch(`https://users.roblox.com/v1/users/${p.roblox_id}?t=${Date.now()}`, { headers: { accept: 'application/json', 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(8000) }); st = x.status; r = await x.json().catch(() => ({})); }
  catch (e) { console.log(`roblox verify: ${p.roblox_name}: ${e.message}`); return { error: 'Roblox did not answer. Try again in a moment.' }; }
  if (st !== 200 || typeof r?.description !== 'string') { console.log(`roblox verify: ${p.roblox_name}: Roblox answered ${st}`); return { error: st === 429 ? 'Roblox is busy right now. Wait a minute and press Verify again.' : 'Roblox did not answer properly. Try again in a moment.' }; }
  // the four words in any order, anywhere in the bio, whatever is around them
  const words = s => new Set(String(s || '').toLowerCase().split(/[^a-z]+/).filter(Boolean)), have = words(r.description), want = [...words(p.phrase)];
  if (!want.every(w => have.has(w))) { console.log(`roblox verify: ${p.roblox_name}: phrase not found (${want.filter(w => have.has(w)).length}/${want.length} words${/#{3,}/.test(r.description) ? ', Roblox hid some words with ####' : ''})`);
    return { error: /#{3,}/.test(r.description) ? 'Roblox hid part of your bio with ####, so the words can’t be read. Start again for new words, or try “Log in with Roblox”.' : 'The words aren’t on your profile yet. Roblox can take a minute to save your bio, then press Verify again.' }; }
  const name = r.name || p.roblox_name; roblox.clear(user.id);
  const existing = users.byRoblox(p.roblox_id);                         // the same person already has an account (another device): fold this one into it
  if (existing && existing.id !== user.id) { users.merge(user.id, existing.id); return { ok: true, name, mergedInto: existing.id }; }
  users.update(user.id, { roblox_id: p.roblox_id, roblox_name: name, roblox_via: 'profile', ...(['Owner', 'Member'].includes(user.name) ? { name } : {}) }); return { ok: true, name }; };
export const robloxUnlink = user => users.update(user.id, { roblox_id: null, roblox_name: null });

// ── server codes: create a server with your own owner code, or sign in to one with the code its owner gave you ──
const limits = new Map();
export const limited = (req, kind, max, windowMs) => { prune(limits, windowMs); const k = kind + who(req), now = Date.now(), a = (limits.get(k) || []).filter(t => now - t < windowMs); if (a.length >= max) return true; a.push(now); limits.set(k, a); return false; };
export const codeSignIn = (req, user, code) => {
  if (limited(req, 'code', 8, 60000)) return { error: 'Too many tries. Wait a minute and try again.' };
  const hit = codes.find(code); if (!hit) return { error: 'No server uses that invite code. Check it with your server.' };
  const c = communities.byId(hit.community_id); if (!c) return { error: 'That server no longer exists.' };
  let u = user; if (!u) u = users.byId(users.create({ name: hit.role === 'owner' ? 'Owner' : 'Member' }));
  members.raise(c.id, u.id, hit.role); return { user: u, community: c, role: hit.role, fresh: !user }; };
// oversitescad.com/invite/CODE: the server whose member invite code this is (never an owner code), guesses rate-limited
export const inviteByCode = (req, code) => { if (limited(req, 'invite', 30, 60000)) return { error: 'Too many tries. Wait a minute and try again.' };
  const hit = codes.find(code); if (!hit || hit.role !== 'member') return null; const c = communities.byId(hit.community_id); return c ? { c } : null; };
// a new server gets the invite code its creator picks (or a random one); owners sign in with Roblox or Discord, so there is no owner code any more
export const createServer = (req, user, { name, slug, inviteCode }, RESERVED) => {
  name = String(name || '').trim(); slug = String(slug || '').trim().toLowerCase();
  if (name.length < 2 || name.length > 48) return { error: 'The server name must be 2 to 48 characters.' };
  if (rude(name) || rude(slug.replace(/-/g, ' ')) || rude(slug.replace(/-/g, ''))) return { error: RUDE_MSG };
  if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/.test(slug) || slug.includes('--')) return { error: 'The address must be 3 to 32 lowercase letters, numbers or single dashes.' };
  if (RESERVED.has(slug) || communities.bySlug(slug)) return { error: 'That address is taken. Try another.' };
  const invite = String(inviteCode || '').trim();
  if (invite && !newCodeOk(invite)) return { error: 'The invite code must be 4 to 24 letters or numbers.' };
  if (invite && rude(invite)) return { error: RUDE_MSG };
  if (invite && codes.find(invite)) return { error: 'Another server already uses that invite code. Pick a different one.' };
  if (user && communities.forUser(user.id).filter(c => c.role === 'owner').length >= 10) return { error: 'You can own up to 10 servers.' };
  if (limited(req, 'create', 5, 3600000)) return { error: 'Too many servers created from here. Try again later.' };
  let u = user; if (!u) u = users.byId(users.create({ name: 'Owner' }));
  const id = communities.create(u.id, slug, name);
  let mc = invite.toUpperCase(); if (!mc) { mc = newCode(); while (codes.find(mc)) mc = newCode(); } codes.set(id, 'member', mc);
  return { user: u, id, slug, memberCode: mc }; };
export const setCode = (cid, role, code) => { if (!newCodeOk(code)) return { error: 'Codes must be 4 to 24 letters or numbers.' };
  if (rude(code)) return { error: RUDE_MSG };
  if (codes.taken(code, cid, role)) return { error: 'Another server already uses that code. Pick a different one.' };
  codes.set(cid, role, String(code).trim().toUpperCase()); return { code: codes.show(cid, role) }; };
export const newMemberCode = cid => { let mc = newCode(); while (codes.find(mc)) mc = newCode(); codes.set(cid, 'member', mc); return { code: mc }; };

// a check at startup: trade a made-up code with Discord and Roblox. A wrong client ID or secret is refused as invalid_client; right keys
// get invalid_grant (the code is fake). Nothing is signed in and no secret is logged.
export const checkSignIn = async site => { const out = {};
  const ask = async (url, body) => { try { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body), signal: AbortSignal.timeout(8000) }); const j = await r.json().catch(() => ({})); return j.error || (r.ok ? 'ok' : 'http ' + r.status); } catch (e) { return 'unreachable'; } };
  if (DID && DSECRET) out.discord = await ask(DAPI + '/oauth2/token', { client_id: DID, client_secret: DSECRET, grant_type: 'authorization_code', code: 'oversite-check', redirect_uri: site + '/auth/discord/callback' });
  if (RID && RSECRET) out.roblox = await ask(RAPI + '/v1/token', { client_id: RID, client_secret: RSECRET, grant_type: 'authorization_code', code: 'oversite-check', code_verifier: 'x'.repeat(43), redirect_uri: process.env.ROBLOX_REDIRECT_URI || site + '/auth/roblox/callback' });
  return out; };
