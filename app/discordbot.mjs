// Slash commands in a server's own Discord, answered by the Oversite bot: /status, /calls, /units, /lookup and /cad.
// Discord sends each command to /api/discord/interactions, signed with the application's public key; the Discord server it
// came from picks the Oversite server (the one linked under Settings → Discord). Commands are added to each linked Discord
// one by one (never replacing commands that aren't Oversite's), and only after a site admin connects them on /admin, because
// pointing a Discord application's interactions at a URL takes them away from anything else that answered for it.
import { createPublicKey, verify } from 'node:crypto';
import { siteSettings } from './db.mjs';
import * as courses from './courses.mjs';
import { randomBytes } from 'node:crypto';

const DAPI = process.env.DISCORD_API || 'https://discord.com/api', BOT = process.env.DISCORD_BOT_TOKEN || '', VERSION = 4;
const T = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const COLOR = 0x3987E5, EPHEMERAL = 64;
// /cad and /dashboard are in every Discord with Oversite in it, linked to a CAD or not, except where a customer's own bot has them
// (spread, below). The rest answer about one server, so they go in the Discords linked to one
const WIDE = [
  { name: 'cad', description: 'Open your Oversite CAD', options: [{ type: 5, name: 'post', description: 'Post an Open CAD button in this channel for everyone (needs Manage Server)', required: false }] },
  { name: 'dashboard', description: 'Open your Oversite bot dashboard' }], WV = 1, OLD = 'bots';   // /dashboard was called /bots at first
export const COMMANDS = [
  { name: 'status', description: 'How the server is doing: players, units on duty and open calls' },
  { name: 'calls', description: 'The open 911 calls and who is on them' },
  { name: 'units', description: 'Units on duty in each department, with their status' },
  { name: 'lookup', description: 'Look up a plate in the police records (staff and police only)', options: [{ type: 3, name: 'plate', description: 'The license plate', required: true, max_length: 12 }] },
  { name: 'course', description: 'Take one of your server’s courses', options: [{ type: 3, name: 'name', description: 'The course', required: true, autocomplete: true },
    { type: 5, name: 'public', description: 'Post it in this channel so anyone can take it (public courses only)', required: false }] }];

const api = async (path, opt = {}) => { const r = await fetch(DAPI + path, { ...opt, headers: { authorization: 'Bot ' + BOT, 'content-type': 'application/json', ...(opt.headers || {}) } });
  const j = r.status === 204 ? {} : await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.message ? `Discord answered ${r.status}: ${j.message}` : `Discord answered ${r.status}`); e.status = r.status; e.code = j.code; throw e; } return j; };

// the Discord application behind the bot token: its id, public key and where it sends interactions now
let APP = null;
export const app = async (fresh = false) => { if (!BOT) return null; if (APP && !fresh) return APP;
  const a = await api('/applications/@me'); APP = { id: String(a.id), name: a.name || '', verify_key: a.verify_key || '', endpoint: a.interactions_endpoint_url || '', embedded: !!((a.flags || 0) & (1 << 17)), at: Date.now() }; return APP; };
// whether Activities is switched on for the application, so the CAD can open inside Discord; looked at again every few minutes
const embedded = () => { if (!APP || Date.now() - APP.at > 300000) app(true).catch(() => {}); return !!APP?.embedded; };
// /dashboard opens the same window as /cad: remembered for a minute, so it opens on the right tab
const TAB = new Map(); export const wants = did => { const t = TAB.get(String(did)); TAB.delete(String(did)); return t && Date.now() - t < 60000 ? 'bots' : 'cad'; };
const LAUNCH = { type: 12 }, SHOP = 'https://oversite.shop/dashboard';
const linkBtn = (label, url) => ({ type: 2, style: 5, label, url });
export const connected = () => siteSettings.get('discord_cmds') === '1';

// Discord signs every interaction with Ed25519 over timestamp + body; anything not signed by our application is turned away
let KEY = null;
const publicKey = async () => { if (KEY) return KEY; const hex = (process.env.DISCORD_PUBLIC_KEY || (await app().catch(() => null))?.verify_key || '').trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  return KEY = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(hex, 'hex').toString('base64url') }, format: 'jwk' }); };
export const signed = async (raw, sig, ts) => { const k = await publicKey(); if (!k || !/^[0-9a-f]{128}$/i.test(sig || '') || !/^\d{1,13}$/.test(ts || '')) return false;
  if (Math.abs(Date.now() / 1000 - +ts) > 300) return false;
  try { return verify(null, Buffer.from(ts + raw), k, Buffer.from(sig, 'hex')); } catch (e) { return false; } };

// putting the commands in one linked Discord: one at a time, so commands the application has there for anything else stay
export const register = async gid => { const a = await app(); if (!a) return { error: 'Oversite’s Discord bot isn’t set up.' };
  try { for (const cmd of COMMANDS) await api(`/applications/${a.id}/guilds/${gid}/commands`, { method: 'POST', body: JSON.stringify(cmd) }); return { ok: true, version: VERSION }; }
  catch (e) { return { error: e.status === 403 ? 'The bot can’t add commands to that Discord. Add the bot again from Settings → Discord so it can.' : e.message }; } };
export const current = d => d?.cmds === VERSION;

// a site admin pointing the application's interactions at Oversite (and back to what was there before)
export const connect = async url => { const a = await app(true); if (!a) return { error: 'Oversite’s Discord bot isn’t set up.' };
  if (a.endpoint && a.endpoint !== url) siteSettings.set('discord_prev_endpoint', a.endpoint);
  try { await api('/applications/@me', { method: 'PATCH', body: JSON.stringify({ interactions_endpoint_url: url }) }); }
  catch (e) { return { error: e.status === 400 ? 'Discord couldn’t reach Oversite’s commands link to check it. Make sure the site is up on its public address, then try again.' : e.message }; }
  siteSettings.set('discord_cmds', '1'); await app(true).catch(() => null); return { ok: true }; };
// at start: the first time, connect by itself when nothing else answers this application's commands (a site admin who disconnected
// it stays disconnected), then watch() keeps /cad and /dashboard where they belong. What happened is kept for /health
export let state = 'starting';
export const ready = async url => { try { const a = await app(true); if (!a) return state = 'no bot';
    const own = await api(`/applications/${a.id}/commands`), ours = new Set([...WIDE, ...COMMANDS].map(c => c.name).concat(OLD)), other = own.filter(c => c.type !== 4 && !ours.has(c.name));   // type 4 is Discord's own Launch command
    if (!connected()) { if (siteSettings.get('discord_cmds') === 'off') return state = 'switched off'; if (other.length || (a.endpoint && a.endpoint !== url)) return state = 'something else answers them'; const r = await connect(url); if (r.error) return state = 'not connected: ' + r.error; }
    else if (a.endpoint !== url) return state = 'points somewhere else';
    return state = 'on'; }
  catch (e) { return state = 'failed: ' + e.message; } };
// ── /cad and /dashboard, one bot for each Discord. A customer's own Roleplay, Department or Dispatch bot has them where it is, so
// Oversite's are kept Discord by Discord: looked at once a minute, given to the Discords no such bot covers and taken out of the
// rest. What was done is remembered over a restart; no answer from the store changes nothing ──
let done = null, direct = false, busy = false; const later = new Map(), rest = ms => new Promise(ok => setTimeout(ok, ms));
export const spread = async covered => { if (busy || !connected() || state !== 'on') return; busy = true;
  try { const a = await app(); if (!done) { try { done = JSON.parse(siteSettings.get('discord_wide') || '{}'); } catch (e) {} if (done?.v !== WV) done = { v: WV, g: {} }; }
    const ids = []; for (let after = '0'; ;) { const L = await api(`/users/@me/guilds?limit=200&after=${after}`); ids.push(...L.map(g => String(g.id))); if (L.length < 200) break; after = L[L.length - 1].id; }
    const taken = new Set(); for (let i = 0; i < ids.length; i += 500) { const c = await covered(ids.slice(i, i + 500)); if (!Array.isArray(c)) throw new Error('the bot store gave no list'); for (const g of c) taken.add(String(g)); }
    const here = new Set(ids); for (const g of Object.keys(done.g)) if (!here.has(g)) delete done.g[g];
    let left = 0, n = 0; for (const g of ids) { const want = taken.has(g) ? 0 : 1; if (done.g[g] === want) continue; if ((later.get(g) || 0) > Date.now()) continue;
      const at = `/applications/${a.id}/guilds/${g}/commands`;
      try { if (want) for (const cmd of WIDE) await api(at, { method: 'POST', body: JSON.stringify(cmd) });
        else for (const o of await api(at)) if (WIDE.some(w => w.name === o.name)) await api(`${at}/${o.id}`, { method: 'DELETE' });
        done.g[g] = want; if (++n % 20 === 0) siteSettings.set('discord_wide', JSON.stringify(done)); await rest(300); }
      catch (e) { if (e.status === 403 || e.status === 404) later.set(g, Date.now() + 6 * 3600e3); else { left++; later.set(g, Date.now() + 60000); await rest(e.status === 429 ? 5000 : 500); } } }   // 403: added without the right to have commands
    if (n) { siteSettings.set('discord_wide', JSON.stringify(done)); console.log(`discord commands: /cad and /dashboard changed in ${n} Discords`); }
    // the ones that used to be everywhere at once stay in direct messages only, or a Discord would show two
    if (!direct && !left) { for (const cmd of WIDE) await api(`/applications/${a.id}/commands`, { method: 'POST', body: JSON.stringify({ ...cmd, options: [], integration_types: [0, 1], contexts: [1, 2] }) });
      for (const o of await api(`/applications/${a.id}/commands`)) if (o.name === OLD) await api(`/applications/${a.id}/commands/${o.id}`, { method: 'DELETE' }); direct = true; } }
  catch (e) { console.log('discord commands: look again in a minute:', e.message); } finally { busy = false; } };
export const watch = covered => { spread(covered); setInterval(() => spread(covered), 60000).unref?.(); };
export const disconnect = async url => { const a = await app(true).catch(() => null), prev = siteSettings.get('discord_prev_endpoint') || '';
  let note = '';   // what was there before goes back; if Discord can't reach it any more, the link is cleared so commands go back over the gateway
  if (a && a.endpoint === url) { const set = v => api('/applications/@me', { method: 'PATCH', body: JSON.stringify({ interactions_endpoint_url: v }) });
    try { await set(prev || null); } catch (e) { if (!prev) return { error: e.message }; try { await set(null); note = `Discord couldn’t reach the old link (${prev}), so the application now has none.`; } catch (x) { return { error: x.message }; } } }
  siteSettings.set('discord_cmds', 'off'); await app(true).catch(() => null); return { ok: true, note }; };

// the server's hands, set up by server.mjs:
// { community(gid), snapshot(c) -> { live, players, max, calls }, units(c), lookup(c, plate), canLookup(c, discordId) -> true | message, link(c), on(c) }
let H = null; export const wire = h => { H = h; };
const say = (text, priv = true) => ({ content: T(text, 1900), flags: priv ? EPHEMERAL : 0, allowed_mentions: { parse: [] } });
const embed = (e, priv = false) => ({ embeds: [{ color: COLOR, ...e }], flags: priv ? EPHEMERAL : 0, allowed_mentions: { parse: [] } });
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
const field = (name, lines, empty) => ({ name: T(name, 250), value: (lines.length ? lines.join('\n') : empty).slice(0, 1020) });
const NOT_LIVE = 'ER:LC isn’t answering for this server right now, so there’s nothing live to show. Try again in a minute.';

const answer = async (x, c) => { const name = x.data?.name, opt = Object.fromEntries((x.data?.options || []).map(o => [o.name, o.value]));
  if (name === 'cad') return embed({ title: c.name, url: H.link(c), description: `Open the CAD: ${H.link(c)}` });
  if (name === 'status') { const s = await H.snapshot(c), U = H.units(c, s);
    if (!s.live) return embed({ title: c.name, url: H.link(c), description: NOT_LIVE + (s.last ? `\nLast seen with ${s.last.players} players, ${ago(s.last.at)}.` : '') });
    const on = U.reduce((n, d) => n + d.units.length, 0);
    return embed({ title: c.name, url: H.link(c), fields: [{ name: 'Players', value: `${s.players.length}${s.max ? ` / ${s.max}` : ''}`, inline: true }, { name: 'Units on duty', value: String(on), inline: true },
      { name: 'Open calls', value: String(s.calls.length), inline: true }, ...U.map(d => ({ name: d.name, value: String(d.units.length), inline: true }))],
      footer: { text: s.join ? `Join code ${s.join}` : 'Oversite' }, timestamp: new Date().toISOString() }); }
  if (name === 'calls') { const s = await H.snapshot(c); if (!s.live) return say(NOT_LIVE);
    if (!s.calls.length) return embed({ title: 'Open calls', description: 'No open calls right now.' });
    return embed({ title: `Open calls (${s.calls.length})`, url: H.link(c), fields: s.calls.slice(0, 10).map(k => field(`${k.team || 'Call'} · ${k.where || 'Unknown location'}`,
      [T(k.description, 300) || 'No details', k.units.length ? `On it: ${k.units.join(', ')}` : 'No unit assigned yet', k.started ? `Came in ${ago(k.started)}` : ''].filter(Boolean), '')),
      footer: s.calls.length > 10 ? { text: `And ${s.calls.length - 10} more in the CAD` } : undefined }); }
  if (name === 'units') { const s = await H.snapshot(c); if (!s.live) return say(NOT_LIVE); const U = H.units(c, s);
    if (!U.some(d => d.units.length)) return embed({ title: 'Units on duty', description: 'Nobody is on a department team in game right now.' });
    return embed({ title: 'Units on duty', url: H.link(c), fields: U.map(d => field(`${d.name} (${d.units.length})`, d.units.slice(0, 20).map(u => `${u.callsign ? `**${T(u.callsign, 20)}** ` : ''}${T(u.name, 30)}${u.status ? ` · ${u.status}` : ''}`).concat(d.units.length > 20 ? [`And ${d.units.length - 20} more`] : []), 'Nobody on duty')) }); }
  if (name === 'lookup') { const ok = await H.canLookup(c, String(x.member?.user?.id || x.user?.id || '')); if (ok !== true) return say(ok);
    const r = H.lookup(c, T(opt.plate, 12)); if (r.error) return say(r.error);
    const v = r.vehicle, flags = [...(v.stolen ? ['Reported stolen'] : []), ...r.flags.map(f => `${f.kind === 'warrant' ? 'Warrant' : 'BOLO'}: ${T(f.reason || f.charges?.map?.(ch => ch.title).join(', ') || f.subject || 'on file', 120)}`), ...r.owner_flags.map(f => `Owner has a ${f.kind === 'warrant' ? 'warrant' : 'BOLO'}`)];
    return embed({ title: `Plate ${v.plate}`, color: flags.length ? 0xE24B4B : COLOR, fields: [
      { name: 'Vehicle', value: T([v.color, v.model].filter(Boolean).join(' '), 200) || 'Unknown', inline: true }, { name: 'Owner', value: T(v.owner, 60) || 'Unknown', inline: true },
      { name: 'Papers', value: `Registration ${v.reg || 'unknown'}, insurance ${v.ins || 'unknown'}`, inline: false },
      field('Flags', flags, 'None'), field('Recent records', r.history.slice(0, 5).map(h => `${h.kind} · ${h.status} · ${T(h.subject, 40)}${h.at ? ` · ${ago(h.at)}` : ''}`), 'None')],
      footer: { text: v.last_seen ? `Last seen in game ${ago(v.last_seen)}` : 'Oversite' } }, true); }
  return say('That command isn’t Oversite’s.'); };

// Discord gives three seconds to answer: anything slower (ER:LC can be) is answered "thinking…" and filled in after
// ── /course: a course in Discord. Everything happens in messages only the person taking it can see, so nobody else is pinged
// or can answer for them; a public course can be posted in the channel with a Start button anyone can press for their own run.
const runs = new Map();   // token -> { cid, course, did, answers, at }
const BTN = (id, label, style = 2, disabled = false) => ({ type: 2, custom_id: id, label: T(label, 80) || '…', style, disabled });
const rows = list => { const out = []; for (let i = 0; i < list.length && out.length < 5; i += 5) out.push({ type: 1, components: list.slice(i, i + 5) }); return out; };
const priv = d => ({ ...d, flags: EPHEMERAL, allowed_mentions: { parse: [] } });
const intro = (k, start) => ({ embeds: [{ color: COLOR, title: T(k.title, 250), description: T([k.about, `${k.questions.length} question${k.questions.length === 1 ? '' : 's'} · pass mark ${k.pass}%`].filter(Boolean).join('\n\n'), 4000),
    fields: k.sections.slice(0, 10).map(x => ({ name: T(x.title || 'Reading', 250), value: T(x.body || '…', 1020) })) }], components: rows([BTN(start, 'Start', 1)]) });
const question = r => { const x = r.course.questions[r.i], n = r.course.questions.length, tok = r.tok;
  const opts = x.type === 'choice' ? x.options.map((o, k) => BTN(`crs:a:${tok}:${r.i}:${k}`, o)) : x.type === 'yesno' ? ['Yes', 'No'].map(o => BTN(`crs:a:${tok}:${r.i}:${o}`, o)) : [BTN(`crs:w:${tok}:${r.i}`, 'Write your answer', 1)];
  return { embeds: [{ color: COLOR, title: T(`${r.course.title} · ${r.i + 1} of ${n}`, 250), description: T(x.q, 4000) + `\n\n*${x.points} point${x.points === 1 ? '' : 's'}*` }],
    components: [...rows(opts), { type: 1, components: [BTN(`crs:x:${tok}`, 'Stop', 4)] }] }; };
const finish = async (r, x) => { runs.delete(r.tok); const who = await H.courseUser(r.c, r.did); if (typeof who === 'string') return { embeds: [], content: who, components: [] };
  const res = courses.submit(r.c, who.user, who.role, r.course.id, r.answers, 'discord'); if (res.error) return { embeds: [], content: res.error, components: [] };
  const head = { passed: 'Passed', failed: 'Not passed', marking: 'Handed in' }[res.status];
  return { content: '', components: [], embeds: [{ color: res.status === 'passed' ? 0x46D07C : res.status === 'failed' ? 0xE24B4B : 0xE9B04C, title: T(`${r.course.title}: ${head}`, 250),
    description: T(res.message.replace(/<@\d+>/g, who.user.roblox_name || 'You'), 4000), fields: res.status === 'marking' ? [] : [{ name: 'Score', value: `${res.score}/${res.max}`, inline: true }, { name: 'Pass mark', value: `${res.pass}%`, inline: true }] }] }; };
const courseInteraction = async (x, c) => { const did = String(x.member?.user?.id || x.user?.id || ''), id = x.data?.custom_id || '';
  if (x.type === 4) { const who = await H.courseUser(c, did); const typed = String((x.data?.options || []).find(o => o.focused)?.value || '').toLowerCase();
    const list = typeof who === 'string' ? [] : courses.list(c, who.user, who.role).filter(k => k.open && (!typed || k.title.toLowerCase().includes(typed)));
    return { type: 8, data: { choices: list.slice(0, 25).map(k => ({ name: T(k.title + (k.public ? ' (public)' : ''), 100), value: String(k.id) })) } }; }
  if (x.type === 2) { const opt = Object.fromEntries((x.data.options || []).map(o => [o.name, o.value])), who = await H.courseUser(c, did); if (typeof who === 'string') return { type: 4, data: priv({ content: who }) };
    const k = courses.get(c.id, String(opt.name || '').replace(/\D/g, '') || 0); if (!courses.canTake(k, who.role)) return { type: 4, data: priv({ content: 'That course isn’t open to you. Pick one from the list as you type.' }) };
    if (opt.public) { if (!k.public) return { type: 4, data: priv({ content: 'Only a public course can be posted for everyone. An admin can make it public on the Staff page.' }) };
      return { type: 4, data: { ...intro(k, `crs:s:${k.id}`), allowed_mentions: { parse: [] } } }; }   // in the channel, pinging nobody; each Start opens a private run
    return { type: 4, data: priv(intro(k, `crs:s:${k.id}`)) }; }
  const [, act, a, b, v] = id.split(':');
  if (act === 's') { const who = await H.courseUser(c, did); if (typeof who === 'string') return { type: 4, data: priv({ content: who }) };
    const k = courses.get(c.id, a, true); if (!courses.canTake(k, who.role)) return { type: 4, data: priv({ content: 'That course isn’t open to you.' }) };
    for (const [t, r] of runs) if (Date.now() - r.at > 3600e3) runs.delete(t);
    const r = { tok: randomBytes(6).toString('hex'), c, course: k, did, answers: [], i: 0, at: Date.now() }; runs.set(r.tok, r);
    const ephemeralStart = (x.message?.flags || 0) & EPHEMERAL;
    return ephemeralStart ? { type: 7, data: question(r) } : { type: 4, data: priv(question(r)) }; }
  const r = runs.get(a); if (!r || r.c.id !== c.id) return { type: 4, data: priv({ content: 'That course run has ended. Start it again with /course.' }) };
  if (r.did !== did) return { type: 4, data: priv({ content: 'This isn’t your course. Start your own with /course.' }) };   // only the person who started it is listened to
  r.at = Date.now();
  if (act === 'x') { runs.delete(r.tok); return { type: 7, data: { content: 'Stopped. Nothing was handed in.', embeds: [], components: [] } }; }
  if (+b !== r.i) return { type: 7, data: question(r) };
  if (act === 'w') return { type: 9, data: { custom_id: `crs:m:${r.tok}:${r.i}`, title: T(`Question ${r.i + 1}`, 45), components: [{ type: 1, components: [{ type: 4, custom_id: 'a', label: T(r.course.questions[r.i].q, 45), style: 2, max_length: 1500, required: true }] }] } };
  if (act === 'a') r.answers[r.i] = r.course.questions[r.i].type === 'choice' ? +v : v;
  else if (act === 'm') r.answers[r.i] = String(x.data?.components?.[0]?.components?.[0]?.value || '');
  else return { type: 7, data: question(r) };
  r.i++; return { type: 7, data: r.i < r.course.questions.length ? question(r) : await finish(r, x) }; };

export const handle = async x => { if (x.type === 1) return { type: 1 };
  const uid = String(x.member?.user?.id || x.user?.id || '');
  if (x.type === 2 && ['dashboard', OLD].includes(x.data?.name)) { if (!embedded()) return { type: 4, data: { ...say('Your bots are on your Oversite dashboard.'), components: [{ type: 1, components: [linkBtn('Open dashboard', SHOP)] }] } }; if (TAB.size > 5000) TAB.clear(); TAB.set(uid, Date.now()); return LAUNCH; }
  if (x.type === 3 && x.data?.custom_id === 'act:cad') { const c = x.guild_id ? H.community(String(x.guild_id)) : null; if (c && embedded() && !c.suspended) { TAB.delete(uid); return LAUNCH; }
    return { type: 4, data: c ? { ...say(`Open the CAD: ${H.link(c)}`) } : say('This Discord isn’t linked to an Oversite server any more.') }; }
  if (![2, 3, 4, 5].includes(x.type)) return { type: 4, data: say('Oversite doesn’t do that yet.') };
  if (x.type !== 2 || x.data?.name === 'course') { const c = x.guild_id ? H.community(String(x.guild_id)) : null;
    if (!c) return x.type === 4 ? { type: 8, data: { choices: [] } } : { type: 4, data: say('This Discord isn’t linked to an Oversite server. Its owner links it in the server’s Settings, under Discord.') };
    if (c.suspended || !H.on(c) || !H.coursesOn(c)) return x.type === 4 ? { type: 8, data: { choices: [] } } : { type: 4, data: say('Courses are switched off on this server.') };
    if (x.type === 2 || x.type === 4 || String(x.data?.custom_id || '').startsWith('crs:')) return courseInteraction(x, c);
    return { type: 4, data: say('Oversite doesn’t do that yet.') }; }
  const c = x.guild_id ? H.community(String(x.guild_id)) : null;
  if (!c && x.data?.name === 'cad' && !x.data.options?.find(o => o.name === 'post')?.value) { if (embedded()) { TAB.delete(uid); return LAUNCH; } return { type: 4, data: { ...say('Open the CAD in your browser.'), components: [{ type: 1, components: [linkBtn('Open CAD', 'https://www.oversitescad.com')] }] } }; }   // the window lets them pick one of their servers
  if (!c) return { type: 4, data: say('This Discord isn’t linked to an Oversite server. Its owner links it in the server’s Settings, under Discord.') };
  if (c.suspended) return { type: 4, data: say('This Oversite server is suspended.') };
  if (!H.on(c)) return { type: 4, data: say('This server has switched off Discord commands in its Oversite settings.') };
  if (x.data?.name === 'cad') { const link = linkBtn('Open in browser', H.link(c));
    if (x.data.options?.find(o => o.name === 'post')?.value) { let may = false; try { may = !!(BigInt(x.member?.permissions || 0) & 0x28n); } catch (e) {}   // Administrator or Manage Server
      if (!may) return { type: 4, data: say('Only people with Manage Server can post the button. Use /cad on its own to open the CAD.') };
      return { type: 4, data: { embeds: [{ color: 0xFFFFFF, title: T(c.name, 200), description: embedded() ? 'Open the CAD here in Discord, or in your browser.' : 'Open the CAD in your browser.' }], components: [{ type: 1, components: [...(embedded() ? [BTN('act:cad', 'Open CAD', 1)] : []), link] }], allowed_mentions: { parse: [] } } }; }
    if (embedded()) { TAB.delete(uid); return LAUNCH; } }
  const priv = x.data?.name === 'lookup', work = answer(x, c).catch(e => say('Something went wrong: ' + e.message));
  const quick = await Promise.race([work, new Promise(r => setTimeout(() => r(null), 2200))]); if (quick) return { type: 4, data: quick };
  work.then(d => fetch(`${DAPI}/webhooks/${x.application_id}/${x.token}/messages/@original`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...d, flags: undefined }) })).catch(() => {});
  return { type: 5, data: { flags: priv ? EPHEMERAL : 0 } }; };
