#!/usr/bin/env node
// Oversite: a multi-community CAD for ER:LC. Each community connects its own server and gets its own live map and MDTs at /<slug>.
// Railway runs `npm start`. Data lives in SQLite on the /data volume (see app/db.mjs).
import * as holdup from './app/holdup.mjs';   // first, so it times everything after it
import { handoff } from './app/handoff.mjs';
import { db as _hdb, DB_FILE } from './app/db.mjs';
import http from 'node:http';
import { createReadStream, statSync, existsSync, readFileSync, writeFile, renameSync, openSync, readSync, closeSync } from 'node:fs';
import { join, extname, normalize, sep, dirname } from 'node:path';
import { gzip } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { users, communities, communityPhotos, licenseArt, members, invites, roblox, codes, reports, reviews, stats, voteDays, unitMembers, rideWith, mdtSignin, support, staffGrants, siteSettings, seal, RESERVED, token } from './app/db.mjs';
import { RANKS, validRank, ranksFor, saveRanks, licenseOf, saveLicense, artOf, saveArt, clearArt } from './app/license.mjs';
import { serverPage } from './app/serverpage.mjs';
import * as voice from './app/voice.mjs';
import { voicePage } from './app/voicepage.mjs';
import { staffHub, applyPage, coursePage } from './app/staffpage.mjs';
import * as courses from './app/courses.mjs';
import * as fireaop from './app/fireaop.mjs';
import * as gametime from './app/gametime.mjs';
import { Feed, testKey, appSide, NOKEY, appKey, appId, appKeyChanged, authLink, erlcHeaders } from './app/feed.mjs';
import { GAMES, gameOf, keyGame, upstreamOf, ERA_CAL, auText, gameDepts, unitsOf } from './app/game.mjs';
import * as eramap from './app/eramap.mjs';
import * as auth from './app/auth.mjs';
import * as discordlink from './app/discordlink.mjs';
import * as staff from './app/staff.mjs';
import * as police from './app/police.mjs';
import * as chars from './app/chars.mjs';
import * as pdlic from './app/pdlicense.mjs';
import * as premium from './app/premium.mjs';
import * as bounds from './app/bounds.mjs';
import * as safezones from './app/safezones.mjs';
import * as rdm from './app/rdm.mjs';
import * as helpspam from './app/helpspam.mjs';
import * as fines from './app/fines.mjs';
import * as markers from './app/markers.mjs';
import * as joincheck from './app/joincheck.mjs';
import * as callhist from './app/callhist.mjs';
import * as calllink from './app/calllink.mjs';
import * as vision from './app/vision.mjs';
import * as demo from './app/demo.mjs';
import * as transit from './app/transit.mjs';
import * as hospital from './app/hospital.mjs';
import * as boats from './app/boats.mjs';
import * as papers from './app/papers.mjs'; import * as phonesetup from './app/phonesetup.mjs';
import * as arrests from './app/arrests.mjs';
import * as cameras from './app/cameras.mjs';
import { on as onEvent } from './app/events.mjs';
import * as career from './app/career.mjs';
import * as player from './app/player.mjs';
import * as divisions from './app/divisions.mjs';
import * as duty from './app/duty.mjs';
import * as monitors from './app/monitors.mjs';
import * as weather from './app/weather.mjs';
import * as civphone from './app/civphone.mjs'; import * as squawk from './app/squawk.mjs';
import * as texts from './app/texts.mjs';
import * as court from './app/court.mjs';
import * as cmdq from './app/cmdqueue.mjs';
import * as premises from './app/premises.mjs';
import * as fireops from './app/fireops.mjs';
import { POSTALS } from './app/postals.mjs';
import * as replay from './app/replay.mjs';
import * as city from './app/city.mjs';
import * as cases from './app/cases.mjs';
import { casePage } from './app/casepage.mjs';
import * as lives from './app/lives.mjs';
import { livesPage } from './app/livespage.mjs';
import { replayPage } from './app/replaypage.mjs';
import * as push from './app/push.mjs';
import { appPage, WINDOWS } from './app/phone.mjs';
import * as deskgate from './app/deskgate.mjs'; import * as deskfiles from './app/deskfiles.mjs';
import { laptopPage } from './app/laptop.mjs';
import { deskPage, downloadPage, phonePage, INSTALLER, PV } from './app/desk.mjs';
import * as mdtprefs from './app/mdtprefs.mjs';
import * as supporter from './app/supporter.mjs';
import * as staffhub from './app/staffhub.mjs';
import * as civ from './app/civ.mjs';
import * as civbiz from './app/civbiz.mjs'; import * as doors from './app/doors.mjs';
import * as features from './app/features.mjs';
import * as deptReports from './app/reports.mjs';
import * as srvStatus from './app/status.mjs';
import * as alerts from './app/alerts.mjs';
import * as backup from './app/backup.mjs';
import * as squash from './app/squash.mjs';
import * as indexes from './app/indexes.mjs';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import * as automations from './app/automations.mjs';
import * as radio from './app/radio.mjs'; import * as airdesk from './app/airdesk.mjs'; import { take as wsTake } from './app/ws.mjs';
import * as insights from './app/insights.mjs';
import * as discordbot from './app/discordbot.mjs';
import * as activity from './app/activity.mjs';
import * as bots from './app/bots.mjs';
import * as devpage from './app/devpage.mjs';
import * as profile from './app/profile.mjs';
import * as pages from './app/pages.mjs';
import { isSiteAdmin, isSiteMod } from './app/admins.mjs';
import { rude, RUDE_MSG } from './app/clean.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'preview');
const PORT = +(process.env.PORT || 8080);
const CODE = (process.env.ACCESS_CODE || '').trim();          // private preview lock: digits visitors must enter; empty = site is open
const CANON = (process.env.CANONICAL_HOST || 'www.oversitescad.com').toLowerCase();
const LOGO = readFileSync(join(ROOT, 'logo.png')).toString('base64');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const DATA = existsSync('/data') ? '/data' : join(ROOT, '..');
const LEGACY_KEY = join(DATA, existsSync('/data') ? 'erlc.key' : '.erlc.key');   // the single-server key from before communities: given to the first community created

// how long the server kept anyone waiting on its own work, over the last ten minutes (/health): a high number means something heavy runs on the main thread
const GFILE = join(process.env.DATA_DIR || DATA, 'desk-gone.json'); let GONE = []; try { GONE = JSON.parse(readFileSync(GFILE, 'utf8')).slice(-30); } catch (e) {}   // what the overlay said about windows that stopped; kept over a restart
const LAG = monitorEventLoopDelay({ resolution: 10 }); LAG.enable(); setInterval(() => LAG.reset(), 600000).unref();

// ── small helpers ──
const html = (res, body, status = 200, extra = {}) => { if (res.act) return squash.send(res, activity.wrap(String(body)), status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...extra });   // inside Discord
  squash.send(res, String(body), status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'SAMEORIGIN', ...extra }); };
const json = (res, obj, status = 200, extra = {}) => { squash.send(res, String(JSON.stringify(res.au && obj && typeof obj.error === 'string' ? { ...obj, error: auText(obj.error) } : obj)), status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra }); };
const jsonGz = (req, res, obj) => { const s = JSON.stringify(obj); if (s.length < 2000 || !/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return json(res, obj); gzip(s, (e, b) => { if (e) return json(res, obj); res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-encoding': 'gzip', 'content-length': b.length }); res.end(b); }); };   // recordings are big and squash well
const redirect = (res, to, extra = {}, code = 303) => { if (res.act) to = activity.mapped(to); if (res.act && /^https?:/.test(to) && !to.startsWith(PUBLIC() + '/')) { const p = res.req.url; return html(res, activity.outside(p.startsWith('/auth/') ? `${PUBLIC()}/auth/discord?next=${encodeURIComponent(p)}` : to)); }   // Discord's window can't leave this site: open it in the browser
  res.writeHead(code, { location: to, 'cache-control': 'no-store', ...extra }); res.end(); };
// bytes are joined before decoding, so a character split across two chunks (and the Stripe signature over it) stays intact
const body = (req, limit = 1e5) => new Promise(resolve => { const parts = []; let n = 0; req.on('data', c => { n += c.length; if (n > limit) return req.destroy(); parts.push(c); }); req.on('end', () => resolve(Buffer.concat(parts).toString('utf8'))); req.on('error', () => resolve('')); req.on('close', () => { if (n > limit) resolve(''); }); });
const jsonBody = async req => { try { return JSON.parse(await body(req) || '{}'); } catch (e) { return {}; } };
const formBody = async req => new URLSearchParams(await body(req));
const sameOrigin = req => { const o = req.headers.origin || req.headers.referer; if (!o) return true; try { const h = new URL(o).host; return h === req.headers.host || activity.ours(h); } catch (e) { return false; } };
const page = (res, p, status) => html(res, p, status);
const watched = (p, c, on) => on ? p.replace(/<\/body>/i, () => `${pages.oversightBar(c)}</body>`) : p;   // the moderation bar on a server's pages
const msg = (res, user, title, text, action, status = 200) => page(res, pages.message({ logo: LOGO, user, title, text, action, code: status }), status);

// how far the map picture sits from ER:LC's positions, from the server's map calibration (map units); editors that draw on it shift it by this
const mapOff = c => { const A = 2000 / 5355, cal = c.settings.cal || []; return cal.length ? [0, 1].map(i => cal.reduce((t, p) => t + (i ? p.wy - A * p.sz : p.wx - A * p.sx), 0) / cal.length / A) : [0, 0]; };
// leave requests and answers go to the server's connected bots, so a bot can post them like its own LOA command would
const isoDay = t => new Date(t).toISOString().slice(0, 10);
onEvent((cid, e) => { if (e.type !== 'leave.request' && e.type !== 'leave.decided') return; const c = communities.byId(cid); if (!c) return;
  bots.emit(c, e.type === 'leave.request' ? 'loa.requested' : 'loa.decided', { id: e.id, name: e.name, discord_id: e.discord_id, roblox_id: e.roblox_id, department: e.dept, department_name: e.dept_name,
    starts: isoDay(e.starts), ends: isoDay(e.ends), ...(e.reason ? { reason: e.reason } : {}), ...(e.status ? { status: e.status, by: e.by } : {}) }); });
// Fire AOP's hands: the CAD's call key, taking a call off the board, and running a command credited to it in the command log
const fireHands = { key: k => callKey(k), clear: (c, k) => clearCall(c, k, 'Fire AOP'), command: (c, cmd) => communities.key(c.id) ? staff.commandAs(c, communities.key(c.id), cmd, 'Oversite Fire AOP') : Promise.resolve({ ok: false, message: 'No ER:LC key connected.' }) };
// ankle monitors (app/monitors.mjs): checked on every reading of the server, open CAD or not; alerts go to dispatch, police and bots
const monitorRead = (c, body) => { if (!features.on(c, 'monitors')) return;
  try { monitors.observe(c, body, d => { feeds.get(c.id)?.bcast('monitor', JSON.stringify(d)); bots.emit(c, 'monitor.alert', d); }); } catch (e) { console.log('monitors:', e.message); } };
// ── live feeds, one per community ──
const feeds = new Map();
const clearedCalls = (c, s = c.settings) => (s.cleared && typeof s.cleared === 'object' ? s.cleared : {});
// who is on each open call and how far they've got (0 assigned, 1 en route, 2 on scene), shared by every dispatcher and MDT; kept 12 hours
// the arrest log is part of Server Staff (Premium)
const logsArrests = c => premium.isPremium(c) && features.on(c, 'staff') && features.on(c, 'st_arrests');
// the unit someone is on the board, from the last reading of the game: the same name every screen gives it
const boardName = (c, rid) => { const s = feeds.get(c.id)?.snap; if (!s || !rid) return ''; let j; try { j = JSON.parse(s.body); } catch (e) { return ''; } const p = (j.Players || []).find(x => String(x.Player || '').split(':')[1] === String(rid)), L = p && replay.look(c), d = p && L.teams[p.Team]; return d ? `${L.short?.[p.Team] || L.depts[d].short} ${String(p.Callsign || '').trim() || String(p.Player).split(':')[0]}`.slice(0, 40) : ''; };
const callStates = (c, s = c.settings) => (s.callstate && typeof s.callstate === 'object' ? s.callstate : {});
// a call's units and stage (assigned, en route, on scene), kept 12 hours, shown to everyone with the CAD open and sent to bots
const saveCallState = (c, k, st, by, who = {}) => { const s = communities.byId(c.id).settings, now = Date.now(), was = callStates(c, s)[k]; s.callstate = Object.fromEntries(Object.entries(callStates(c, s)).filter(([, v]) => now - (v.at || 0) < 12 * 3600000).slice(-300)); s.callstate[k] = st; try { callhist.state(c.id, k, st); } catch (e) {}
  communities.saveSettings(c.id, s); c.settings.callstate = s.callstate; feedFor(c).bcast('callstate', JSON.stringify({ key: k, ...st }));
  bots.emit(c, 'call.updated', { key: k, unit: st.unit, department: st.dept, stage: ['assigned', 'en route', 'on scene'][st.stage], more: st.more, by }); try { airdesk.callState(c, k, was, st, who); } catch (e) { console.log('dispatch call state:', e.message); } };
// how the board handles calls: link ones that are the same incident, and how long a call nobody was sent to stays
// (60 minutes is the board as it always was: the game and the Civilian tab drop their own calls)
const callOpts = (c, s = c.settings) => { const o = s.callopts && typeof s.callopts === 'object' ? s.callopts : {};
  return { link: o.link !== false, link_sec: [30, 60, 120, 300].includes(o.link_sec) ? o.link_sec : 60, clear_min: [5, 10, 15, 30, 60].includes(o.clear_min) ? o.clear_min : 60 }; };
// a priority a dispatcher gave a call by hand (key -> { pri, by, at }); it wins over the one the call came with
const callPris = (c, s = c.settings) => (s.callpri && typeof s.callpri === 'object' ? s.callpri : {});
// calls that are one incident, folded into the first (app/calllink.mjs). The same answer is asked for several times
// a second (the stream, the bots, call history), so the last one is kept
const linkCalls = (f, cc, body) => { const o = callOpts(cc); if (!o.link) { f.callLinks = {}; return body; }
  const cl = clearedCalls(cc), ks = Object.keys(cl), sig = `${o.link_sec}:${ks.length}:${ks[ks.length - 1] || ''}`;
  if (f.linkIn === body && f.linkSig === sig) return f.linkOut;
  const r = calllink.fold(body, { sec: o.link_sec, cleared: cl, keyOf: callKey }); f.linkIn = body; f.linkSig = sig; f.linkOut = r.body; f.callLinks = r.links; return r.body; };
// a call nobody was sent to comes off the board by itself after the time the server chose
const autoClear = (c, body) => { const min = callOpts(c).clear_min; if (min >= 60) return; let j; try { j = JSON.parse(body); } catch (e) { return; }
  const cl = clearedCalls(c), st = callStates(c), cut = Date.now() / 1000 - min * 60;
  for (const k of Array.isArray(j.EmergencyCalls) ? j.EmergencyCalls : []) { const key = callKey(k), at = +(k.LinkedLast || k.StartedAt) || 0;
    if (!at || at > cut || cl[key] || st[key]?.unit || /\bPANIC\b/.test(k.Description || '')) continue;
    clearCall(communities.byId(c.id) || c, key, 'Auto clear'); } };
const feedFor = c => { let f = feeds.get(c.id); if (!f) { f = new Feed(c.id, () => communities.key(c.id), () => isSiteAdmin(users.byId(communities.byId(c.id)?.owner_id))); feeds.set(c.id, f);
  f.onSnap = body => { const cc = communities.byId(c.id) || c, read = police.observe(c.id, body, cc.settings.teams) || [];
    // the plate reader's hits go to every CAD and to automations; automations also watch for players joining and new calls.
    // With plate cameras placed, only cars passing a camera count (checked on every reading), not cars anywhere on the map
    const hits = cameras.active(cc) ? cameras.check(cc, body, mapOff(cc)) : read;
    if (features.on(cc, 'alpr')) for (const h of hits) { f.bcast('alpr', JSON.stringify(h)); if (features.on(cc, 'automations')) automations.fire(cc, 'alpr', h); bots.emit(cc, 'alpr', h); }
    if (radio.netOf(c.id)) try { airdesk.observe(cc, f.withExtra(body)); } catch (e) { console.log('dispatch radio:', e.message); }   // calls read out on the radio, and where everyone is
    try { bots.observe(cc, f.withExtra(body), callKey); } catch (e) {}
    try { callhist.observe(c.id, f.withExtra(body)); } catch (e) { console.log('callhist observe:', e.message); }   // every call, kept for Call history
    try { autoClear(cc, f.withExtra(body)); } catch (e) { console.log('auto clear:', e.message); }
    if (features.on(cc, 'replay')) try { replay.observe(cc, body); if (features.on(cc, 'replay') && f.kills) replay.kills(c.id, f.kills); } catch (e) { console.log('replay:', e.message); }
    try { push.observe(cc, f.withExtra(body), callKey); } catch (e) { console.log('push:', e.message); }
    if (features.on(cc, 'city')) try { city.observe(cc, body); } catch (e) { console.log('city:', e.message); }
    if (features.on(cc, 'cases')) try { cases.observe(cc, body); } catch (e) { console.log('cases:', e.message); }
    if (features.on(cc, 'lives') || lives.running(c.id)) try { lives.observe(cc, body, f.kills, premium.isPremium(cc)); } catch (e) { console.log('lives:', e.message); }
    monitorRead(cc, body);
    if (premium.isPremium(cc) && features.on(cc, 'staff')) try { fireaop.observe(cc, body, fireHands); } catch (e) {}
    if (features.on(cc, 'transit')) try { transit.observe(cc, communities.key(c.id), body); } catch (e) { console.log('transit observe:', e.message); }
    if (features.on(cc, 'hospital')) try { hospital.observe(cc, body); } catch (e) {}
    if (logsArrests(cc)) try { arrests.observe(cc, body); } catch (e) { console.log('arrests observe:', e.message); }
    if (features.on(cc, 'automations')) automations.observe(cc, body); career.observe(c.id, body); staffhub.observe(c.id, body); try { civbiz.observe(communities.byId(c.id) || c, body); } catch (e) { console.log('civbiz observe:', e.message); } };
  f.stays = k => { const cc = communities.byId(c.id) || c, key = callKey(k); return clearedCalls(cc)[key] ? '' : callStates(cc)[key]?.unit ? 'taken' : 'open'; };   // a call the game no longer lists: cleared here, or still open
  f.wantKills = () => { const cc = communities.byId(c.id) || c; return safezones.wantsKills(cc) || rdm.wantsKills(cc) || lives.running(c.id); };   // safe zones and RDM watch need the kill log
  f.wantHelpLogs = () => helpspam.wantsLogs(communities.byId(c.id) || c);
  f.synth = () => { const cc = communities.byId(c.id) || c; if (demo.isServer(cc)) return demo.on() ? demo.body(cc) : null; return aiView(cc) && !communities.key(c.id) ? vision.snapshotBody(cc) : null; };   // a public server: the picture from players' screens (app/vision.mjs)   // help spam limits need the mod calls and command log
  f.withExtra = body => { const cc = communities.byId(c.id) || c, b = linkCalls(f, cc, civ.withCalls(c.id, body, clearedCalls(cc))); return communities.key(c.id) && aiView(cc) ? vision.merge(cc, b) : b; };   // + players only screen shares have seen                                                                   // 911 calls made from the Civilian tab                                                          // plates, owners and players for the PD lookups
  f.onStream = res => { res.write(`event: unitstatuses\ndata: ${JSON.stringify(police.statuses(c.id))}\n\n`); res.write(`event: callnotes\ndata: ${JSON.stringify(callhist.openNotes(c.id))}\n\n`); res.write(`event: callstates\ndata: ${JSON.stringify(callStates(communities.byId(c.id) || c))}\n\n`); res.write(`event: callpris\ndata: ${JSON.stringify(callPris(communities.byId(c.id) || c))}\n\n`); }; } return f; };   // everyone's 10-code on connect
const calOf = c => ({ auto: {}, manual: c.settings.cal || [] });
// which side someone is playing right now, from the server's latest ER:LC snapshot: 'pd' | 'fd' | 'dot' | 'civ', null when they
// aren't in the server, undefined when there's no fresh data (then nothing is blocked, so an ER:LC outage never locks anyone out)
// AI view (app/vision.mjs): every server, free, once Oversite's AI key is set (Oversite pays), unless switched off in Features; an ER:LC key isn't needed (public
// servers have none) and doesn't get in the way. aiViewMissing says what's still needed, for admins whose CAD shows the button greyed out.
const aiViewMissing = c => [!vision.status().ready && 'Oversite to switch on its AI (not something your server sets up)', !features.on(c, 'aiview') && 'AI view switched on in Settings → Features'].filter(Boolean);
const aiView = c => !!c && !aiViewMissing(c).length;
// who may see the case board: staff, and anyone let into a department who isn't playing a civilian right now
const caseNo = async (c, user, role) => { if (can(role, 'mod')) return null; if (liveSide(c, user) === 'civ') return 'You’re on the civilian team in game. The case board is for department members.'; let no = null; for (const k of ['pd', 'fd', 'dot']) { const x = await lockedOutAll(c, user, role, k); if (!x) return null; no = no || x; } return no; };
const liveSide = (c, user) => { const sn = feeds.get(c.id)?.snap; if (!sn || Date.now() - sn.t > 180000 || !user.roblox_id) return undefined;
  let j; try { j = JSON.parse(sn.body); } catch (e) { return undefined; }
  // the AI view's picture only has the players someone's screen has caught: anyone else is unknown there, not out of the game
  const p = (j.Players || []).find(x => String(x.Player || '').split(':')[1] === String(user.roblox_id)); if (!p) return sn.synth ? undefined : null;
  return (c.settings.teams || {})[p.Team] || 'civ'; };
// what dispatch (app/airdesk.mjs) needs to know as it reads a call out: which free units with a callsign are closest, and how many
// other calls that department is working
const sayLive = (c, key) => { const cc = communities.byId(c.id) || c, st = callStates(cc), cl = clearedCalls(cc), on = Object.entries(st).filter(([k, v]) => v.unit && k !== key && !cl[k] && Date.now() - (v.at || 0) < 3600000).map(([, v]) => v), off = gameOf(c) === 'era' ? [0, 0] : mapOff(c);
  const busy = new Set(on.flatMap(v => [v.unit, ...(v.more || []).map(m => m.name)]).map(n => String(n).replace(/^[A-Z]{2,4} (?=\S*\d)/, '')));
  return { off, busy: d => on.filter(v => v.dept === d || (v.more || []).some(m => m.dept === d)).length,
    near: (call, dept) => { const sn = feeds.get(c.id)?.snap; if (!sn || Date.now() - sn.t > 60000 || !Number.isFinite(call.x)) return []; let j; try { j = JSON.parse(sn.body); } catch (e) { return []; }
      const S = police.statuses(c.id), out = new Set(Object.entries(S).filter(([, v]) => v !== '10-8' && v !== '10-19').map(([u]) => u.replace(/^[A-Z]{2,4} (?=\S*\d)/, '')));
      return (j.Players || []).filter(p => (c.settings.teams || {})[p.Team] === dept && /\d/.test(p.Callsign || '') && !busy.has(p.Callsign) && !out.has(p.Callsign) && Number.isFinite(+p.Location?.LocationX)).map(p => [Math.hypot(p.Location.LocationX - call.x, p.Location.LocationZ - call.y), String(p.Callsign).trim()]).sort((a, b) => a[0] - b[0]).slice(0, { fd: 3, pd: 2, dot: 1 }[dept]).map(x => x[1]); } }; };
// where someone is standing in game right now ({ x, z, label }), from the latest snapshot; null when unknown
const posOf = (c, user) => { const sn = feeds.get(c.id)?.snap; if (!sn || Date.now() - sn.t > 60000 || !user.roblox_id) return null;
  let j; try { j = JSON.parse(sn.body); } catch (e) { return null; } const p = (j.Players || []).find(x => String(x.Player || '').split(':')[1] === String(user.roblox_id)), L = p?.Location;
  if (!L || !Number.isFinite(+L.LocationX)) return null; return { x: +L.LocationX, z: +L.LocationZ, label: [L.PostalCode ? 'Postal ' + L.PostalCode : '', L.StreetName || ''].filter(Boolean).join(', ') }; };
// the cars someone has spawned in game right now, from the same snapshot; null when there's no fresh data
const spawnedBy = (c, user) => { const sn = feeds.get(c.id)?.snap; if (!sn || Date.now() - sn.t > 180000 || !user.roblox_name) return null;
  let j; try { j = JSON.parse(sn.body); } catch (e) { return null; } const me = String(user.roblox_name).toLowerCase();
  const p = (j.Players || []).find(x => String(x.Player || '').split(':')[0].toLowerCase() === me); if (p && (c.settings.teams || {})[p.Team]) return [];   // a department car isn't theirs
  return (j.Vehicles || []).filter(v => String(v.Owner || '').split(':')[0].toLowerCase() === me).map(v => ({ plate: v.Plate, model: v.Name, color: v.ColorName, hex: v.ColorHex })); };

// ── the CAD page, with this community's settings injected ──
// a Premium person's saved map style wins over whatever this browser last used, so every device opens on the same map
const mapPref = p => { const m = /^(2d)-(night|day|dark)$/.exec(p?.map || ''); return m ? `try{localStorage.setItem('ov.mapstyle','{"dim":"${m[1]}","theme":"${m[2] === 'day' ? 'light' : m[2]}","v":2}')}catch(e){}` : ''; };
let mapHtml = null, mapMtime = 0, mapHtmlEra = null;
// a Premium server's own license card for the CAD: its title, color and seal, and the front and back pictures (either can be set without the other)
const licenseCfg = c => { const S = c.settings.licenseStyle, art = artOf(c); return S || art.front || art.back ? { ...(S || {}), ...art } : null; };
// View as: while an admin previews the CAD as a Discord role, the page's own API requests say so, and get that role's answers
const VIEWAS_FETCH = `(()=>{const f=window.fetch,v=(OVERSITE.viewAs.role&&OVERSITE.viewAs.role.id)||'';window.fetch=(u,o={})=>{try{const x=new URL(typeof u==='string'?u:u.url,location.href);if(x.origin===location.origin&&x.pathname.includes('/api/')){o={...o,headers:new Headers(o.headers||{})};o.headers.set('x-ov-viewas',v)}}catch(e){}return f(u,o)}})();`;
const mapPage = (c, user, role, oversight = false, locks = {}, viewAs = null) => { const f = join(ROOT, 'live-map-3d.html'), m = statSync(f).mtimeMs; if (!mapHtml || m !== mapMtime) { mapHtml = readFileSync(f, 'utf8'); mapMtime = m; mapHtmlEra = null; }
  const prem = premium.isPremium(c), cfg = { currency: c.settings.currency || '$', premium: prem, city: features.on(c, 'city') || features.on(c, 'cases'), lives: features.on(c, 'lives'), cases: features.on(c, 'cases') && (can(role, 'mod') || ['pd', 'fd', 'dot'].some(k => !locks?.[k])), replay: features.on(c, 'replay') && (can(role, 'mod') || replay.cfg(c).who === 'dispatch'), logo: prem && profile.iconSource(c) && features.on(c, 'serverlogo') ? `/c/${c.slug}/icon` : '', license: prem ? licenseCfg(c) : null, slug: c.slug, name: c.name, game: gameOf(c), units: unitsOf(c), eraCal: gameOf(c) === 'era' ? ERA_CAL : null, api: `/c/${c.slug}/api`, role, me: user.roblox_name || '', rid: user.roblox_id || '', user: user.name, signed: !!user.roblox_name, depts: c.settings.depts, teams: divisions.teams(c), divs: divisions.list(c), teamDiv: divisions.teamDiv(c), unitOf: unitMembers.all(c.id), rideWith: rideWith.all(c.id), voice: voice.voiceSettings(c).on && prem, radioBot: bots.hasOversite(c, 'dispatch'), aiView: aiView(c) ? { every: vision.EVERY_MS, teams: Object.keys(c.settings.teams || {}) } : (ROLE_RANK[role] || 0) >= ROLE_RANK.admin && features.on(c, 'aiview') ? { missing: aiViewMissing(c) } : null, roads: c.settings.roads || null, mdt: mdtSignin.mine(c.id, user.id), ranks: features.on(c, 'mdtsignin') ? ranksFor(c, prem) : null, features: features.all(c), gold: features.on(c, 'goldchecks') ? users.premiumRoblox() : [], setup: premium.userInfo(user).on ? mdtprefs.get(user.id) : null, locks, discord: !!user.discord_id, beta: premium.isBeta(user), canEdit: (ROLE_RANK[role] || 0) >= ROLE_RANK.co_owner, viewAs };
  const inject = `<base href="/"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=4"><link rel="manifest" href="/manifest.webmanifest?v=4"><meta name="apple-mobile-web-app-title" content="Oversite"><meta name="application-name" content="Oversite"><meta name="theme-color" content="#0D1416"><script>window.OVERSITE=${JSON.stringify(cfg).replace(/</g, '\\u003c')};${mapPref(cfg.setup)}${viewAs ? VIEWAS_FETCH : ''}</script><style>${features.css(c)}</style>`;
  const era = gameOf(c) === 'era';   // an ERA server gets ERA's Redgum map in place of every Liberty County picture
  const html = (era ? (mapHtmlEra ||= auText(mapHtml.replace(/liberty-county-nightmode(-hd)?\.jpg/g, 'era-map-nightmode.jpg').replace(/liberty-county-(dark|darkmode)\.jpg/g, 'era-map-dark.jpg').replace(/liberty-county(-4k|-hd|-mini)?\.jpg/g, 'era-map.jpg').replace(/(<script src="\/[\w-]+\.js\?v=\d+)"/g, '$1&au=1"'))) : mapHtml).replace(/<head>/i, () => `<head>${inject}`).replace(/<title>[^<]*<\/title>/i, () => `<title>${pages.esc(c.name)} · Oversite</title>`);
  return oversight ? html.replace(/<\/body>/i, () => `${pages.oversightBar(c)}</body>`) : html; };   // functions, so a $' in a name is never read as a replace pattern

// ── Roblox headshots ──
const heads = new Map();
const headshot = async (id, kind = 'headshot') => { const ck = kind + id, hit = heads.get(ck); if (hit && Date.now() - hit.at < (hit.url ? 6 * 3600e3 : 600e3)) return hit.url;   // kind 'bust' = head and shoulders, for the license photo
  let url = null; try { const j = await fetch(kind === 'bust' ? `https://thumbnails.roblox.com/v1/users/avatar-bust?userIds=${id}&size=420x420&format=Png&isCircular=false` : `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=150x150&format=Png&isCircular=false`).then(r => r.json());
    const d = j.data && j.data[0]; if (d && d.state === 'Completed' && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//.test(d.imageUrl || '')) url = d.imageUrl; } catch (e) {}
  if (heads.size > 5000) heads.clear(); heads.set(ck, { url, at: Date.now() }); return url; };

// ── community access ──
// owner > co-owner > admin > mod > member. Co-owners run Settings (not deleting the server); admins and mods get the Staff MDT
const ROLE_RANK = { member: 1, mod: 2, admin: 3, co_owner: 4, owner: 5 };
// access = the stored membership, raised by the person's roles in the community's linked Discord server (checked live)
// staff from the Team tab and from the game: a role given before they were on Oversite is theirs the first time they open the server,
// and ER:LC co-owners, admins and mods are staff in the CAD too, at least at that rank
const staffRole = (c, user) => { if (!user) return null; let role = members.role(c.id, user.id); if (!user.roblox_id) return role;
  const g = staffGrants.take(c.id, user.roblox_id); if (g) { if (!role) members.add(c.id, user.id, g.role); else if (role !== 'owner') members.setRole(c.id, user.id, g.role); role = members.role(c.id, user.id); }
  const G = c.settings.ingameStaff, rid = String(user.roblox_id), lvl = !G || role === 'owner' ? null : G.co?.includes(rid) ? 'co_owner' : G.admins?.includes(rid) ? 'admin' : G.mods?.includes(rid) ? 'mod' : null;
  if (lvl) { if (!role) members.add(c.id, user.id, 'member'); role = discordlink.higher(role || 'member', lvl); } return role; };
// Oversite moderation checking on a server (Open CAD on /admin sets ov_watch for it): they see everything a co-owner sees, and can change nothing
const watching = (req, user, c) => !!(user && c && isSiteMod(user) && auth.cookies(req).ov_watch === c.slug);
const access = async (req, slug) => { const user = auth.currentUser(req), c = communities.bySlug(slug); if (!c) return { c: null, user };
  if (watching(req, user, c)) return { c, user, role: 'co_owner', oversight: true };
  let role = staffRole(c, user);
  if (user && user.discord_id && role !== 'owner') { const lvl = await discordlink.levelFor(c, user.discord_id).catch(() => null); if (lvl) { if (!role) members.add(c.id, user.id, 'member'); role = discordlink.higher(role, lvl); } }
  return { c, user, role }; };
// new servers must connect a Discord server before they can be used; servers made before this rule are left alone
const requireDiscord = id => { if (!discordlink.ready()) return; const c = communities.byId(id); c.settings.discordRequired = true; communities.saveSettings(id, c.settings); };
export const needsDiscord = c => !!(c && c.settings.discordRequired && !c.settings.discord?.guild_id && discordlink.ready());
const withSetup = list => list.map(x => ({ ...x, setup: needsDiscord(communities.byId(x.id)) }));
const nextAfterCreate = slug => discordlink.ready() ? `/c/${slug}/discord/connect?new=1` : `/${slug}/settings?new=1`;
const can = (role, need) => (ROLE_RANK[role] || 0) >= ROLE_RANK[need];
// a section the server locked to Discord roles (discordlink.locksFor): the refusal for someone without one, or null
// a built-in department or any added department that works like it: a Sheriff's Office member logs Law enforcement shifts with the Sheriff role
// (with the server's own departments in place of the standard ones, only theirs count)
const lockedOutAll = async (c, user, role, k) => { const D = divisions.list(c).filter(d => d.kind === k), own = D.length > 0 && divisions.custom(c); let no = own ? null : await lockedOut(c, user, role, k); if (!own && !no) return null;
  for (const d of D) { const x = await lockedOut(c, user, role, d.id); if (!x) return null; no = no || x; } return no; };
const lockedOut = async (c, user, role, k) => { if (!discordlink.sectionsFor(c).includes(k)) return null; const L = (await discordlink.locksFor(c, user, role))[k]; if (!L) return null;
  const what = k === 'civ' ? 'The Civilian tab' : k === 'dispatch' ? 'Dispatch' : k === 'transit' ? 'Transit' : k === 'hospital' ? 'The Hospital app' : 'The ' + (divisions.list(c).find(d => d.id === k)?.name || c.settings.depts?.[k]?.name || { pd: 'Law Enforcement', fd: 'Fire Department', dot: 'Department of Transportation' }[k]) + ' MDT';
  return `${what} is only for people with ${L.length > 1 ? 'one of these Discord roles: ' : 'the Discord role '}${L.join(', ')}.`; };

const communityApi = async (req, res, slug, rest) => {
  let { c, user, role, oversight } = await access(req, slug);
  if (!c) return json(res, { error: 'No such community.' }, 404);
  // View as: an admin's preview asks as the Discord role it shows (never with more than their own access)
  if (req.headers['x-ov-viewas'] != null && role && can(role, 'admin') && rest !== 'viewas') { const rid = String(req.headers['x-ov-viewas']).replace(/\D/g, '').slice(0, 20), p = discordlink.previewAs(c, rid ? [rid] : []);
    if (ROLE_RANK[p.role] < ROLE_RANK[role]) role = p.role; }
  if (oversight && (req.method !== 'GET' || rest.startsWith('radio/'))) return json(res, { error: 'You’re viewing this server as Oversite moderation, so nothing can be changed.' }, 403);
  if (c.suspended && !isSiteAdmin(user) && !oversight) return json(res, { error: 'This server is suspended.' }, 403);
  if (!user) return json(res, { error: 'Sign in first.' }, 401);
  // applications: anyone signed in can read an open form and apply, member or not
  { const ap = rest.match(/^apply\/(\d{1,9})$/);
    if (ap && req.method === 'GET') { const fm = staffhub.form(c, ap[1]); return fm && fm.open ? json(res, { form: fm, mine: staffhub.myApps(c, user).filter(a => a.form_id === fm.id) }) : json(res, { error: 'This application is closed.' }, 404); }
    if (ap && req.method === 'POST') { if (req.headers['x-oversite'] !== '1' || !sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400);
      if (auth.limited(req, 'apply', 6, 60000)) return json(res, { error: 'Too many tries. Wait a minute.' }, 429);
      const r = staffhub.apply(c, user, ap[1], (await jsonBody(req)).answers); return json(res, r, r.error ? 400 : 200); } }
  if (!role) return json(res, { error: 'You are not a member of this community.' }, 403);
  if (!user.roblox_name && !oversight) return json(res, { error: 'Link your Roblox account first. Open the dashboard to link it.' }, 403);
  if (req.method !== 'GET' && req.headers['x-oversite'] !== '1') return json(res, { error: 'Bad request.' }, 400);
  const f = feedFor(c), M = req.method; res.au = gameOf(c) === 'era';   // an Australian server's messages are in its own words
  if (rest === 'stream' && M === 'GET') return f.stream(req, res, calOf(c), Object.keys(clearedCalls(c)), user.id);
  // a game 911 call cleared by anyone in the CAD clears for everyone (and stays cleared after a reload, for as long as ER:LC still lists it)
  // dispatch and the MDTs are for the departments: on the civilian team in game you can't clear calls, set a unit or status, or press panic
  // (server staff, mod and up, see and use everything whatever their team)
  if (M === 'POST' && !can(role, 'mod') && ['calls/clear', 'calls/state', 'calls/note', 'calls/new', 'calls/priority', 'reports', 'reports/delete', 'units/me', 'status', 'panic', 'panic/clear', 'units/ride'].includes(rest) && liveSide(c, user) === 'civ')
    return json(res, { error: 'You’re on the civilian team in game. Dispatch is for players on a department team.' }, 403);
  // Settings → Features: what a switched-off feature does is refused (police records, staff actions and homes depend on what's posted: checked where they're handled)
  const offKey = features.routeKeys(rest).find(k => (M !== 'GET' || ['dept_pd', 'pd_lookup', 'st_records', 'st_logs', 'reports', 'status', 'radio'].includes(k)) && !features.on(c, k)), off = k => json(res, { error: `This server has switched this off: ${features.nameOf(k)}.` }, 403);
  if (offKey) return off(offKey);
  if (rest === 'calls/clear' && M === 'POST') { const r = clearCall(c, String((await jsonBody(req)).key || ''), user.roblox_name || user.name || ''); return json(res, r, r.error ? 400 : 200); }
  // dispatch writes a call by hand: what and where, a priority, and every department it goes to (one call on the board for each)
  if (rest === 'calls/new' && M === 'POST') { const j = await jsonBody(req), by = user.roblox_name || user.name || '', T = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
    const where = T(j.location, 80), text = T(j.details, 300), pri = [1, 2, 3].includes(+j.pri) ? +j.pri : 2, depts = [...new Set((Array.isArray(j.depts) ? j.depts : [j.dept]).filter(d => ['pd', 'fd', 'dot'].includes(d)))];
    if (!text) return json(res, { error: 'Say what the call is.' }, 400); if (!where) return json(res, { error: 'Say where it is (a postal or a place).' }, 400); if (!depts.length) return json(res, { error: 'Pick who it goes to.' }, 400);
    const keys = depts.map(d => civ.dispatchCall(c, by, d, where, text, pri)); for (const k of keys) bots.emit(c, 'call.created', { key: k, priority: pri, location: where, details: text, by });
    return json(res, { ok: true, keys }); }
  // ...and changes a call's priority; raised to 1 it alerts everyone (the board and the MDTs sound it as an urgent call)
  if (rest === 'calls/priority' && M === 'POST') { const j = await jsonBody(req), k = String(j.key || ''), pri = +j.pri; if (!/^[\w .:@#-]{1,120}$/.test(k)) return json(res, { error: 'Bad call.' }, 400); if (![1, 2, 3].includes(pri)) return json(res, { error: 'Priority is 1, 2 or 3.' }, 400);
    const s = communities.byId(c.id).settings, now = Date.now(), by = user.roblox_name || user.name || ''; s.callpri = Object.fromEntries(Object.entries(callPris(c, s)).filter(([, v]) => now - (v.at || 0) < 12 * 3600000).slice(-300)); s.callpri[k] = { pri, by, at: now };
    communities.saveSettings(c.id, s); c.settings.callpri = s.callpri; f.bcast('callpri', JSON.stringify({ key: k, pri, by }));
    bots.emit(c, 'call.updated', { key: k, priority: pri, by }); return json(res, { ok: true }); }
  // AI view: a frame of someone's Roblox screen, read by the AI; their place, who they're near and what they saw go on the map for everyone
  if (rest === 'vision/frame' && M === 'POST') { if (!aiView(c)) return json(res, { error: 'The AI view needs ' + aiViewMissing(c).join(', and ') + '.' }, 403);
    if (!user.roblox_name) return json(res, { error: 'Link your Roblox account first, so the CAD knows which player you are.' }, 403);
    let j = {}; try { j = JSON.parse(await body(req, 1.6e6) || '{}'); } catch (e) { return json(res, { error: 'That frame was too big.' }, 413); }
    const img = String(j.img || ''); if (!/^[A-Za-z0-9+/=]{100,1500000}$/.test(img)) return json(res, { error: 'Bad frame.' }, 400);
    const team = Object.keys(c.settings.teams || {}).includes(j.team) ? j.team : 'Civilian', callsign = String(j.callsign || '').replace(/[^\w -]/g, '').slice(0, 12);
    const r = await vision.frame(c, { name: user.roblox_name, rid: String(user.roblox_id || ''), team, callsign }, img, {
      ridOf: name => police.seenPerson(c.id, '', name)?.rid || users.byRobloxName(name)?.roblox_id || '', call: (dept, where, text, pos) => civ.autoCall(c, dept, where, text, pos) });
    if (r.ok && !communities.key(c.id)) feedFor(c).pushSynth(vision.snapshotBody(c));
    return json(res, r, r.error ? (r.busy ? 503 : 400) : 200); }
  if (rest === 'vision/stop' && M === 'POST') { vision.stop(c.id, user.roblox_name); if (aiView(c) && !communities.key(c.id)) feedFor(c).pushSynth(vision.snapshotBody(c)); return json(res, { ok: true }); }
  // notes on a call (app/callhist.mjs), from dispatch or a unit's MDT, live for everyone; and Call history: every call the CAD has seen
  if (rest === 'calls/note' && M === 'POST') { const j = await jsonBody(req), r = callhist.addNote(c.id, j.key, user.roblox_name || user.name || '', j.text, j.as); if (r.error) return json(res, r, 400);
    feedFor(c).bcast('callnote', JSON.stringify({ key: r.key, notes: r.notes })); if (r.notes.at(-1)?.as === 'dispatch') airdesk.noted(c, r.key, r.notes.at(-1).text); return json(res, r); }
  if ((rest === 'calls/history' || rest === 'calls/history/one') && M === 'GET') { if (!can(role, 'mod') && liveSide(c, user) === 'civ') return json(res, { error: 'Call history is for players on a department team.' }, 403);
    const no = await lockedOut(c, user, role, 'dispatch'); if (no) return json(res, { error: no }, 403);
    const qs = new URL(req.url, 'http://x').searchParams, prem = premium.isPremium(c), cut = prem ? 0 : Date.now() - callhist.FREE_DAYS * 864e5;
    if (rest === 'calls/history/one') { const r = callhist.get(c.id, String(qs.get('key') || '')); return r && r.received >= cut ? json(res, { call: r }) : json(res, { error: 'That call isn’t on file.' }, 404); }
    const L = callhist.list(c.id, { q: qs.get('q') || '', days: Math.max(0, Math.min(400, +qs.get('days') || 0)), unit: qs.get('unit') || '', cut, before: +qs.get('before') || 0 });
    return json(res, { calls: L.slice(0, 100), more: L.length > 100, freeDays: prem ? 0 : callhist.FREE_DAYS }); }
  // Settings → Insights: activity, departments, records, the economy and moderation over 7 or 30 days
  if (rest === 'callactivity' && M === 'GET') return json(res, insights.callActivity(c.id));
  if (rest === 'board' && M === 'GET') return json(res, insights.board(c.id, feeds.get(c.id)?.snap));
  if (rest === 'insights' && M === 'GET') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can see insights.' }, 403); return json(res, insights.view(c, +new URL(req.url, 'http://x').searchParams.get('days'))); }
  // Settings → Automations: the rules, what can be used in them, what ran lately; a test run with made-up details
  if (rest === 'automations' && M === 'GET') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can see automations.' }, 403); return json(res, { rules: automations.rules(c), recent: automations.recent(c.id) }); }
  if (rest === 'automations' && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change automations.' }, 403); const r = automations.save(c, (await jsonBody(req)).rules, () => communities.saveSettings(c.id, c.settings)); return json(res, r, r.error ? 400 : 200); }
  if (rest === 'automations/test' && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can test automations.' }, 403); const id = String((await jsonBody(req)).id || ''), r = automations.rules(c).find(x => x.id === id); if (!r) return json(res, { error: 'Save the automation first.' }, 400);
    const me = user.roblox_name || 'Player', sample = Object.fromEntries(Object.entries(automations.SAMPLE[r.when]).map(([k, x]) => [k, x === 'Hype' ? me : x]));
    automations.fire(c, r.when, { ...sample, [automations.TRIGGERS[r.when].filter?.[0]]: r.match || sample[automations.TRIGGERS[r.when].filter?.[0]] }, true); await new Promise(x => setTimeout(x, 1500)); return json(res, { ok: true, recent: automations.recent(c.id) }); }
  // Status & Updates: the server's health and updates; owners and co-owners post their own
  // Settings → Laws: the server's own penal code (or the default), a UK starting set, and the money sign fines show in
  if (rest === 'laws' || rest.startsWith('laws/')) { if (M !== 'GET' && !can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change the laws.' }, 403);
    const info = () => ({ laws: police.penalOf(c), custom: !!(c.settings.penal && c.settings.penal.length), currency: c.settings.currency || '$', classes: police.CLASSES, sets: Object.fromEntries(Object.entries(police.PENAL_SETS).filter(([, v]) => !v.state).map(([k, v]) => [k, { name: v.name + (k === police.homeSet(c) ? ' (default)' : ''), count: v.list.length }])),
      states: Object.entries(police.PENAL_SETS).filter(([, v]) => v.state).map(([k, v]) => ({ key: k, name: v.name, count: v.list.length })), state: c.settings.penalSet || '' });
    if (rest === 'laws' && M === 'GET') return json(res, info());
    const j = await jsonBody(req), s = communities.byId(c.id).settings;
    if (rest === 'laws' && M === 'POST') { const r = police.cleanPenal(j.laws); if (r.error) return json(res, r, 400);
      s.penal = r.list; if (['$', '£', '€'].includes(j.currency)) s.currency = j.currency; communities.saveSettings(c.id, s); c.settings = s; return json(res, { ok: true, ...info() }); }
    if (rest === 'laws/load' && M === 'POST') { const set = police.PENAL_SETS[j.set]; if (!set) return json(res, { error: 'Unknown set.' }, 400);
      s.penal = j.set === police.homeSet(c) ? null : set.list.map(x => [...x]); s.penalSet = j.set; if (j.set === 'uk' && !s.currency) s.currency = '£'; if (set.state) s.currency = '$'; communities.saveSettings(c.id, s); c.settings = s; return json(res, { ok: true, ...info() }); }   // a state's laws are in dollars
    return json(res, { error: 'Not found.' }, 404); }
  // Settings → Bots: the server's own bots, each with its key and permissions, and where its events go
  if (rest === 'bots' || rest.startsWith('bots/')) { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can connect bots.' }, 403);
    const prem = premium.isPremium(c), info = () => ({ bots: bots.list(c), depts: bots.DUTY_DEPTS.filter(d => features.on(c, 'dept_' + d)).map(d => ({ key: d, name: duty.deptName(c, d) })), max: bots.max(prem), maxOversite: bots.OVERSITE_BOTS, premium: prem, on: features.on(c, 'bots'), logs: Object.fromEntries(Object.entries(bots.LOGS).map(([k, [name, desc]]) => [k, { name, desc }])), base: `${PUBLIC()}/api/bot/v1`, docs: `${PUBLIC()}/developers` });
    if (rest === 'bots' && M === 'GET') return json(res, info());
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404); const j = await jsonBody(req), id = String(j.id || '');
    const r = rest === 'bots/create' ? await bots.create(c, j, prem, user.roblox_name || user.name) : rest === 'bots/update' ? await bots.update(c, id, j) : rest === 'bots/rotate' ? bots.rotate(c, id, j.what)
      : rest === 'bots/test' ? await bots.test(c, id) : rest === 'bots/delete' ? bots.remove(c, id) : rest === 'bots/link' ? await bots.link(c, j.code, prem, user.roblox_name || user.name)
      : rest === 'bots/guild' ? await bots.setGuild(c, id, String(j.guild || '')) : rest === 'bots/logs' ? await bots.setLogs(c, id, j.logs) : rest === 'bots/channels' ? await bots.channels(c, id) : { error: 'Not found.' };
    if (!r.error && rest !== 'bots/test') console.log(`bots: ${c.slug} ${rest.slice(5)} ${id || r.bot?.id || ''} by ${user.roblox_name || user.name}`);
    return json(res, { ...info(), ...r }, r.error ? 400 : 200); }
  if (rest === 'srvstatus' && M === 'GET') return json(res, srvStatus.view(c, can(role, 'co_owner'), user));
  if (rest === 'srvstatus/post' && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can post updates.' }, 403); const r = srvStatus.post(c, user, await jsonBody(req)); return json(res, r, r.error ? 400 : 200); }
  if (rest === 'srvstatus/delete' && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can remove updates.' }, 403); return json(res, srvStatus.unpost(c, (await jsonBody(req)).id)); }
  // Fire and DOT incident reports, shared by the department; everyone with the CAD open is told when one changes
  if (rest === 'reports' && M === 'GET') { const d = new URL(req.url, 'http://x').searchParams.get('dept'), no = await lockedOut(c, user, role, d); if (no) return json(res, { error: no, locked: d }, 403);
    return json(res, { reports: deptReports.list(c.id, d, user.id) }); }
  if (rest === 'reports' && M === 'POST') { const j = await jsonBody(req), no = await lockedOut(c, user, role, String(j.dept || '')); if (no) return json(res, { error: no, locked: j.dept }, 403); const r = deptReports.save(c.id, String(j.dept || ''), user, j); if (r.ok) f.bcast('deptreports', JSON.stringify({ dept: j.dept })); return json(res, r, r.error ? 400 : 200); }
  if (rest === 'reports/delete' && M === 'POST') { const j = await jsonBody(req), r = deptReports.remove(c.id, user, j.num, can(role, 'admin')); if (r.ok) f.bcast('deptreports', JSON.stringify({ dept: j.dept })); return json(res, r, r.error ? 400 : 200); }
  if (rest === 'calls/state' && M === 'POST') { const j = await jsonBody(req), k = String(j.key || ''); if (!/^[\w .:@#-]{1,120}$/.test(k)) return json(res, { error: 'Bad call.' }, 400);
    const T = v => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40), D = v => ['pd', 'fd', 'dot'].includes(v) ? v : '';
    const st = { unit: T(j.unit), dept: D(j.dept), stage: Math.max(0, Math.min(2, Math.round(+j.stage || 0))), more: (Array.isArray(j.more) ? j.more : []).slice(0, 8).map(m => ({ name: T(m?.name), dept: D(m?.dept) })).filter(m => m.name), at: Date.now() };
    saveCallState(c, k, st, user.roblox_name || user.name || '', { rid: user.roblox_id }); return json(res, { ok: true }); }
  // Investigations (app/cases.mjs): the case board, and the owner's settings
  if (rest === 'case' || rest.startsWith('case/')) { const sub = rest.slice(5), prem = premium.isPremium(c);
    if (sub) { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change this.' }, 403); if (M !== 'POST') return json(res, { error: 'Not found' }, 404); const j = await jsonBody(req);
      if (sub === 'settings') { if (typeof j.on === 'boolean') { const r = features.setMany(c, ['cases'], j.on, prem); if (r.error) return json(res, r, 400); } return json(res, cases.setCfg(c, j)); }
      if (!features.on(c, 'cases')) return json(res, { error: 'Turn Investigations on first.' }, 400); const r = sub === 'start' ? cases.start(c, prem) : sub === 'skip' ? cases.skip(c) : { error: 'Not found' }; return json(res, r, r.error ? 400 : 200); }
    if (!features.on(c, 'cases')) return json(res, { error: 'Investigations are switched off on this server.' }, 403); const no = await caseNo(c, user, role); if (no) return json(res, { error: no }, 403);
    if (M === 'GET') return json(res, cases.board(c, user, can(role, 'mod'))); if (M !== 'POST') return json(res, { error: 'Not found' }, 404); if (auth.limited(req, 'caseedit', 40, 60000)) return json(res, { error: 'Slow down a little.' }, 429);
    const r = cases.edit(c, user, await jsonBody(req), can(role, 'mod')); return json(res, r, r.error ? 400 : 200); }
  // Secret Lives (app/lives.mjs): your own part, finished stories, and the owner's settings. What anyone else is playing is only sent by peek, to the owner and co-owners
  if (rest === 'lives' || rest.startsWith('lives/')) { const sub = rest.slice(6), prem = premium.isPremium(c), boss = can(role, 'co_owner') && !oversight;
    if (['settings', 'start', 'stop', 'delete', 'peek'].includes(sub) && !boss) return json(res, { error: 'Only the owner and co-owners can do that.' }, 403);
    if (sub === 'settings' && M === 'POST') { const j = await jsonBody(req), r = lives.setCfg(c, j); if (r.error) return json(res, r, 400); if (typeof j.on === 'boolean') { const x = features.setMany(c, ['lives'], j.on, prem); if (x.error) return json(res, x, 400); if (!j.on && lives.running(c.id)) lives.stop(c, prem); } return json(res, r); }
    if (!features.on(c, 'lives')) return json(res, { error: 'Secret Lives is switched off on this server.' }, 403);
    if (M === 'GET') { if (sub === '') return json(res, lives.board(c, user)); if (sub === 'mine') return json(res, lives.mine(c, user)); if (sub === 'peek') return json(res, lives.peek(c)); if (sub === 'episode') { const e = lives.episode(c, new URL(req.url, 'http://x').searchParams.get('id')); return json(res, e || { error: 'That story isn’t here any more, or it hasn’t ended.' }, e ? 200 : 404); } }
    if (M !== 'POST') return json(res, { error: 'Not found' }, 404); if (auth.limited(req, 'lives', 40, 60000)) return json(res, { error: 'Slow down a little.' }, 429); const j = await jsonBody(req); let r = { error: 'Not found' };
    if (sub === 'join') r = lives.join(c, user, !!j.on); if (sub === 'act') r = lives.act(c, user, j); if (sub === 'quit') r = lives.quit(c, user); if (sub === 'delete') r = lives.drop(c, j.id); if (sub === 'stop') r = lives.stop(c, prem);
    if (sub === 'start') { if (!communities.key(c.id)) r = { error: 'Connect your game server first, in Settings.' }; else { if (Date.now() - lives.seenAt(c.id) > 30000) await f.snapshot().catch(() => {}); r = await lives.start(c, prem); } }
    return json(res, r, r.error ? 400 : 200); }
  // Living City (app/city.mjs): the scene you're standing in, what you do about it, and the owner's settings
  if (rest.startsWith('city/')) { const sub = rest.slice(5), prem = premium.isPremium(c); if ((sub === 'settings' || sub === 'test') && !can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change this.' }, 403);
    if (sub === 'settings' && M === 'POST') { const j = await jsonBody(req); if (typeof j.on === 'boolean') { const r = features.setMany(c, ['city'], j.on, prem); if (r.error) return json(res, r, 400); } return json(res, city.setCfg(c, j)); }
    const cy = features.on(c, 'city'), cs = features.on(c, 'cases'); if (!cy && !cs) return json(res, { error: 'Living City is switched off on this server.' }, 403);   // the same card shows a stop on a case
    if (sub === 'mine' && M === 'GET') return json(res, { scene: cy && city.mine(c, user, prem) || cs && cases.mine(c, user) || null });
    if (M !== 'POST') return json(res, { error: 'Not found' }, 404); const j = await jsonBody(req); let r = { error: 'Not found' };
    if (sub === 'act' && cases.isCase(j.id)) { r = cs ? cases.act(c, user, j) : { error: 'Investigations are switched off on this server.' }; return json(res, r, r.error ? 400 : 200); } if (!cy) return json(res, { error: 'Living City is switched off on this server.' }, 403);
    if (sub === 'act') r = city.act(c, user, j, prem); if (sub === 'test') r = city.test(c, String(j.dept || ''));
    if (sub === 'ask') { if (auth.limited(req, 'cityask', 12, 60000)) return json(res, { error: 'Give them a second to answer.' }, 429); r = await city.ask(c, user, j, prem); }
    return json(res, r, r.error ? 400 : 200); }
  // Replay (app/replay.mjs): what happened on the server, watched again on the map. Staff, or everyone who can open Dispatch if the owner says so
  if (rest.startsWith('replay/')) { const sub = rest.slice(7), staffer = can(role, 'mod'), prem = premium.isPremium(c), cut = Date.now() - replay.keepMs(prem), qs = new URL(req.url, 'http://x').searchParams, who = user.roblox_name || user.name || '';
    if (!staffer) { const no = replay.cfg(c).who !== 'dispatch' ? 'Replay is for this server’s staff.' : liveSide(c, user) === 'civ' ? 'You’re on the civilian team in game. Replay is for department members and staff.' : await lockedOut(c, user, role, 'dispatch'); if (no) return json(res, { error: no }, 403); }
    if (sub === 'info' && M === 'GET') return json(res, { spans: replay.spans(c.id, cut), from: cut, now: Date.now(), premium: prem, settings: replay.cfg(c), staff: staffer, owner: can(role, 'co_owner'), ai: replay.aiReady(), look: replay.look(c), scenes: replay.scenes(c.id), sceneMax: prem ? replay.PREM_SCENES : replay.FREE_SCENES });
    const a = Math.max(cut, Math.round(+qs.get('from')) || 0), b = Math.min(Date.now(), Math.round(+qs.get('to')) || 0);
    if (sub === 'data' && M === 'GET') return b > a && b - a <= replay.MAX_WINDOW ? jsonGz(req, res, replay.data(c, a, b, staffer)) : json(res, { chunks: [], events: [], from: a, to: b });
    if (sub === 'incidents' && M === 'GET') return b > a && b - a <= 26 * 3600e3 ? jsonGz(req, res, replay.incidents(c, a, b, staffer)) : json(res, { calls: [], arrests: [], events: [] });
    if (sub === 'scene' && M === 'GET') { const s = replay.scene(c, qs.get('id'), staffer); return s ? jsonGz(req, res, s) : json(res, { error: 'That scene is gone.' }, 404); }
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404); const j = await jsonBody(req);
    if (sub === 'settings') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change this.' }, 403); return json(res, replay.setCfg(c, j)); }
    if (!staffer) return json(res, { error: 'Only staff can do that.' }, 403);
    let r = { error: 'Not found.' };
    if (sub === 'report') { if (!prem) return json(res, { error: 'AI incident reports come with Premium.' }, 403); if (auth.limited(req, 'replayai', 5, 60000)) return json(res, { error: 'Wait a minute before asking for another.' }, 429); r = await replay.report(c, j, cut); }
    if (sub === 'save') r = replay.saveScene(c, who, j, prem, cut); if (sub === 'edit') r = replay.editScene(c, j.id, j); if (sub === 'delete') r = replay.dropScene(c, j.id); if (sub === 'share') r = replay.shareScene(c, j.id, !!j.on);
    return json(res, r, r.error ? 400 : 200); }
  // the phone app (/app): everything its screens need to start on this server
  if (rest === 'app' && M === 'GET') { const L = oversight ? {} : await discordlink.locksFor(c, user, role), D = ['pd', 'fd', 'dot'].filter(d => features.on(c, 'dept_' + d));
    return json(res, { id: c.id, slug: c.slug, name: c.name, game: gameOf(c), units: unitsOf(c), off: gameOf(c) === 'era' ? [0, 0] : mapOff(c), world: gameOf(c) === 'era' ? [ERA_CAL.a, ERA_CAL.bx, ERA_CAL.bz] : [2000 / 5355, ...mapOff(c).map(v => v * 2000 / 5355)], role, me: user.roblox_name || '', rid: String(user.roblox_id || ''), ...replay.look(c), on: D, locks: L, connected: !!communities.key(c.id) || aiView(c), join: c.settings.profile?.erlc?.join_key || c.settings.profile?.join_code || '', codes: police.STATUS_CODES.map(k => [k, police.STATUS_LABELS[k] || k]),
      can: Object.fromEntries(['calls', 'panic', 'unitstatus', 'assign', 'clearcall', 'pd_lookup', 'dept_pd', 'mdtmap', 'replay'].map(k => [k, features.on(c, k)])), replay: features.on(c, 'replay') && (can(role, 'mod') || replay.cfg(c).who === 'dispatch'), city: features.on(c, 'city') || features.on(c, 'cases'), lives: features.on(c, 'lives'), cases: features.on(c, 'cases') && !(await caseNo(c, user, role)), muted: push.prefs(user.id).off.includes(c.id) }); }
  if (rest.startsWith('v2/server') && M === 'GET') { const s = await f.snapshot(); res.writeHead(s.status || 502, { 'content-type': 'application/json', 'cache-control': 'no-store', ...s.headers }); return res.end(s.body); }
  if (rest === 'cal') { if (M === 'GET') return json(res, calOf(c)); if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner can move the map calibration.' }, 403);
    const j = await jsonBody(req), num = v => typeof v === 'number' && Number.isFinite(v);
    c.settings.cal = j.clear ? [] : (Array.isArray(j.manual) ? j.manual.filter(p => p && num(p.sx) && num(p.sz) && num(p.wx) && num(p.wy)).slice(0, 20).map(p => ({ name: String(p.name || 'Point').slice(0, 60), sx: p.sx, sz: p.sz, wx: p.wx, wy: p.wy })) : c.settings.cal);
    communities.saveSettings(c.id, c.settings); f.bcast('cal', JSON.stringify(calOf(c))); return json(res, calOf(c)); }
  // which game the server is in: ER:LC or Emergency Response Australia. A key only works for its own game, so changing game disconnects it.
  if (rest === 'gametype') { if (M === 'GET') return json(res, { game: gameOf(c) });
    if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner or a co-owner can change the game.' }, 403);
    const g = String((await jsonBody(req)).game || ''); if (!GAMES[g]) return json(res, { error: 'Pick ER:LC or Emergency Response Australia.' }, 400);
    const was = gameOf(c), key = communities.key(c.id), drop = !!key && keyGame(key) !== g;
    c.settings.game = g; if (was !== g) { delete c.settings.units; gameDepts(c.settings, g); }   // the units and department names of that country
    communities.saveSettings(c.id, c.settings); if (drop) { communities.setKey(c.id, null); f.setKey(''); }
    if (was !== g) console.log(`game: ${c.slug} is now ${g}${drop ? ' (old key removed)' : ''}`);
    return json(res, { ok: true, game: g, disconnected: drop }); }
  if (rest === 'key') {
    if (M === 'GET') return json(res, { hasKey: !!communities.key(c.id), persistent: true, canEdit: can(role, 'co_owner') });
    if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner or a co-owner can change the server key.' }, 403);
    if (M === 'DELETE') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner can disconnect the server.' }, 403); communities.setKey(c.id, null); f.setKey(''); return json(res, { ok: true }); }
    if (auth.limited(req, 'keytest', 6, 60000)) return json(res, { error: 'Too many tries. Wait a minute and try again.' }, 429);   // each try asks ER:LC
    const k = String((await jsonBody(req)).key || '').trim(), G = GAMES[gameOf(c)]; if (!/^[A-Za-z0-9_\-]{8,200}$/.test(k)) return json(res, { error: `That does not look like an ${G.name} server key.` }, 400);
    if (keyGame(k) !== G.key) return json(res, { error: `That is an ${GAMES[keyGame(k)].name} key, and this server's game is set to ${G.full}. Change Game above first, then paste the key.` }, 400);
    const t = await testKey(k); if (!t.ok && !t.appSide && !t.keep) { console.log(`key: ${c.slug} refused by ER:LC (code ${t.code ?? '?'}; ${k.length} chars, ${k.includes('-') ? 'has' : 'no'} dash)`); return json(res, { error: t.message }, 400); }   // the shape only, never the key
    communities.setKey(c.id, k); f.setKey(k); console.log(`key: ${c.slug} saved${t.ok ? '' : ' (ER:LC did not confirm: ' + String(t.message).slice(0, 120) + ')'}`);
    return json(res, { ok: true, persistent: true, name: t.name, players: t.players, pending: t.ok ? undefined : t.message }); }   // pending: saved, but ER:LC hasn't confirmed it yet
  if (rest === 'track' && M === 'GET') { if (!can(role, 'co_owner')) return json(res, { error: 'Owner only.' }, 403); return json(res, { stats: f.stats(), players: Object.fromEntries([...f.track].map(([k, v]) => [k.split(':')[0], v])) }); }
  // Premium: what this server has, buying it, Explore boosts and the bot key (owner and co-owners)
  if (rest === 'premium' && M === 'GET') return json(res, { ...premium.info(c), plans: premium.PLANS, payments: premium.stripeReady(), canBuy: can(role, 'co_owner') });
  // the ID card's own front and back pictures (Premium): the picture is checked by Oversite's image check before it's kept, so this waits on it
  if ((rest === 'premium/license/art' || rest === 'premium/license/art/remove') && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner or a co-owner can manage Premium.' }, 403);
    if (rest.endsWith('/remove')) { const r = clearArt(c, String((await jsonBody(req)).side || '')); return json(res, r, r.error ? 400 : 200); }
    if (auth.limited(req, 'licart', 8, 60000)) return json(res, { error: 'Too many uploads. Wait a minute.' }, 429);
    let j = {}; try { j = JSON.parse(await body(req, 1.3e6) || '{}'); } catch (e) {} const r = await saveArt(c, String(j.side || ''), j.data, premium.isPremium(c));
    if (r.ok) console.log(`license art: ${c.slug} ${j.side} saved by ${user.roblox_name || user.name}`); return json(res, r, r.error ? 400 : 200); }
  if (rest.startsWith('premium/') && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner or a co-owner can manage Premium.' }, 403);
    const sub = rest.slice(8), j = await jsonBody(req);
    try { const r = sub === 'checkout' ? await premium.checkout(c, user, String(j.plan || ''), origin(req)) : sub === 'portal' ? await premium.portal(c, origin(req), user, role === 'owner') : sub === 'boost' ? premium.boost(c)
        : sub === 'botkey' ? premium.newBotKey(c) : sub === 'botkey/delete' ? premium.dropBotKey(c) : sub === 'license' ? saveLicenseStyle(c, j)
        : sub === 'boost-server' ? premium.boostServer(c, user) : sub === 'unboost-server' ? premium.unboostServer(c, user)
        : sub === 'ranks' ? (premium.isPremium(c) ? saveRanks(c, j, () => communities.saveSettings(c.id, c.settings)) : { error: 'Custom ranks come with Premium.' }) : { error: 'Not found.' };
      return json(res, r, r.error ? 400 : 200); } catch (e) { console.log(`premium ${sub}: ${c.slug}: ${e.message}`); return json(res, { error: 'Payments could not be reached. Try again in a minute.' }, 502); } }
  // staff tools: Staff and up, on Premium servers
  if (rest.startsWith('staff/')) { if (!can(role, 'mod')) return json(res, { error: 'Staff only.' }, 403); if (!features.on(c, 'staff')) return off('staff'); if (!premium.isPremium(c)) return json(res, { error: 'The Server Staff CAD is part of Premium.', premium: true }, 402);
    const sub = rest.slice(6), by = { id: user.id, name: user.roblox_name || user.name };
    if (sub === 'state' && M === 'GET') { const v = await staff.view(c, communities.key(c.id)); if (!v.error && features.on(c, 'st_rdm')) v.rdm = rdm.of(c).on ? rdm.openCount(c) : null; return json(res, v, v.error ? 502 : 200); }
    // RDM watch (app/rdm.mjs): the flags for every staff member; admins and up set how strict it is and what Oversite does by itself
    // the arrest log (app/arrests.mjs): every arrest in game, searchable by suspect or officer, name or Roblox ID
    if (sub === 'arrests' && M === 'GET') return json(res, { arrests: arrests.list(c, { q: new URL(req.url, 'http://x').searchParams.get('q') || '' }) });
    if (sub === 'rdm' && M === 'GET') return json(res, { flags: rdm.list(c), settings: rdm.of(c), canEdit: can(role, 'admin') });
    // join check (app/joincheck.mjs): what players need to stay in the server, and who was warned or kicked; admins and up set it
    if (sub === 'joincheck' && M === 'GET') return json(res, { settings: joincheck.of(c), log: joincheck.log(c), labels: joincheck.LABEL, discord: !!c.settings.discord?.guild_id, canEdit: can(role, 'admin') });
    if (sub === 'joincheck/settings' && M === 'POST') { if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can change the join check.' }, 403); const r = joincheck.save(c, await jsonBody(req)); if (r.ok) console.log(`joincheck: ${c.slug} settings by ${by.name}`); return json(res, r, r.error ? 400 : 200); }
    // help spam limits (app/helpspam.mjs): warn, then kick, then ban someone who keeps calling for a mod; admins and up set the limit
    if (sub === 'helpspam' && M === 'GET') return json(res, { settings: helpspam.of(c), log: helpspam.log(c), canEdit: can(role, 'admin') });
    if (sub === 'helpspam/settings' && M === 'POST') { if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can change the help spam limit.' }, 403); const r = helpspam.save(c, await jsonBody(req)); console.log(`helpspam: ${c.slug} settings by ${by.name}`); return json(res, r); }
    if (sub === 'helpspam/clear' && M === 'POST') return json(res, { ...helpspam.clear(c, (await jsonBody(req)).name), log: helpspam.log(c) });
    if (sub === 'rdm/settings' && M === 'POST') { if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can change RDM watch.' }, 403); const r = rdm.save(c, await jsonBody(req)); console.log(`rdm: ${c.slug} settings by ${by.name}`); return json(res, r); }
    if (sub === 'rdm/resolve' && M === 'POST') { const j = await jsonBody(req), r = rdm.resolve(c, j.id, String(j.status || ''), by); return json(res, r.error ? r : { ok: true, flags: rdm.list(c) }, r.error ? 400 : 200); }
    // Fire AOP: the areas fires may burn in, drawn and switched by staff
    if (sub === 'fires' && M === 'GET') return json(res, { ...fireaop.view(c), off: mapOff(c) });
    if (sub === 'fires' && M === 'POST') { const r = fireaop.save(c, await jsonBody(req)); if (r.ok) console.log(`fire aop: ${c.slug} saved by ${by.name}`); return json(res, r.error ? r : { ...fireaop.view(c), off: mapOff(c) }, r.error ? 400 : 200); }
    if (sub === 'fires/out' && M === 'POST') { const r = await fireaop.putOut(c, fireHands); return json(res, r.error ? r : { ...fireaop.view(c), off: mapOff(c) }, r.error ? 400 : 200); }
    if (sub === 'action' && M === 'POST') { const k = features.STAFF_ACT[String((req._body ||= await jsonBody(req)).kind)]; if (k && !features.on(c, k)) return off(k); }
    if (sub === 'action' && M === 'POST' && !can(role, 'admin') && !staff.MOD_KINDS.includes(String((req._body ||= await jsonBody(req)).kind))) return json(res, { error: 'Mods can warn, message, kick and add notes. Bans, unbans and announcements need an admin.' }, 403);
    if (sub === 'action' && M === 'POST') { const r = await staff.act(c, communities.key(c.id), by, req._body || await jsonBody(req)); return json(res, r, r.error ? 400 : 200); }
    // commands typed in the panel, and the ones waiting for someone to join (app/cmdqueue.mjs): admins and up
    if (sub === 'command' && M === 'POST') { if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can run commands.' }, 403); const r = await staff.custom(c, communities.key(c.id), by, await jsonBody(req));
      if (!r.error) console.log(`staff command: ${c.slug} by ${by.name}${r.queued ? ' (queued)' : ''}`); return json(res, r.error ? r : { ...r, queue: cmdq.list(c) }, r.error ? 400 : 200); }
    if (sub === 'queue' && M === 'GET') return json(res, { queue: cmdq.list(c) });
    if (sub === 'queue/cancel' && M === 'POST') { if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can cancel commands.' }, 403); const r = cmdq.cancel(c, (await jsonBody(req)).id); return json(res, r.error ? r : { ...r, queue: cmdq.list(c) }, r.error ? 400 : 200); }
    // the Team tab: staff in game and in the CAD; the owner and co-owners give and take roles in both
    if (sub === 'team' && M === 'GET') return json(res, await staff.team(c, communities.key(c.id)));
    if (sub === 'team' && M === 'POST') { const r = await staff.setTeam(c, communities.key(c.id), { uid: user.id, rid: user.roblox_id, name: by.name, role }, await jsonBody(req)); return json(res, r, r.error ? 400 : 200); }
    // a Roblox ID works wherever a username does: the logs, the records search, and opening someone who isn't in the server
    if (sub === 'whois' && M === 'GET') { const r = await staff.whois(c, new URL(req.url, 'http://x').searchParams.get('q')); return json(res, r, r.error ? 404 : 200); }
    if (sub === 'logs' && M === 'GET') { let u = new URL(req.url, 'http://x').searchParams.get('user') || ''; if (/^\d{1,20}$/.test(u.trim())) { const w = await staff.whois(c, u); if (w.name) u = w.name; } return json(res, staff.lookup(c, u)); }
    if (sub === 'records/delete' && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner or a co-owner can delete records.' }, 403); staff.removeRecord(c, (await jsonBody(req)).id); return json(res, { ok: true }); }   // records can go; the command log never can
    if (sub === 'records' && M === 'GET') { const p = Object.fromEntries(new URL(req.url, 'http://x').searchParams); if (/^\d{1,20}$/.test(String(p.q || '').trim())) { const w = await staff.whois(c, p.q); if (w.name) return json(res, { records: staff.records(c, { id: w.id, name: w.name }), who: w }); }
      return json(res, { records: staff.records(c, p) }); }
    return json(res, { error: 'Not found.' }, 404); }
  // proximity voice: the live stream of who is near you, connection setup between two players, mute, and the owner's settings
  if (rest.startsWith('voice/') && !premium.isPremium(c)) return json(res, { error: 'Proximity voice is part of Premium.', premium: true }, 402);
  if (rest === 'voice/stream' && M === 'GET') { if (!voice.voiceSettings(c).on) return json(res, { error: 'Proximity voice is off for this server.' }, 403);
    if (!user.roblox_id) return json(res, { error: 'Link your Roblox account first.' }, 403); return voice.join(req, res, c, user, f); }
  if (rest === 'voice/signal' && M === 'POST') { const j = await jsonBody(req), r = voice.signal(c, user, j.to, j.data); return json(res, r, r.error ? 400 : 200); }
  if (rest === 'voice/mute' && M === 'POST') return json(res, voice.setMuted(c, user, (await jsonBody(req)).muted));
  if (rest === 'calls/settings' && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change this.' }, 403);
    const j = await jsonBody(req), s = communities.byId(c.id).settings; s.callopts = callOpts(c, { callopts: { link: j.link !== false, link_sec: +j.link_sec, clear_min: +j.clear_min } });
    communities.saveSettings(c.id, s); console.log(`calls: ${c.slug} settings by ${user.roblox_name || user.name}`); return json(res, { ok: true }); }
  if (rest === 'units' && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change this.' }, 403);
    const j = await jsonBody(req), s = communities.byId(c.id).settings; if (['metric', 'imperial'].includes(j.units)) s.units = j.units; else delete s.units;
    communities.saveSettings(c.id, s); console.log(`units: ${c.slug} ${s.units || 'game'} by ${user.roblox_name || user.name}`); return json(res, { ok: true, units: unitsOf({ settings: s }) }); }
  if (rest === 'voice/settings' && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change this.' }, 403);
    const j = await jsonBody(req), s = communities.byId(c.id).settings; s.voice = { on: !!j.on, range: ['short', 'normal', 'long'].includes(j.range) ? j.range : 'normal', muffle: j.muffle !== false };
    communities.saveSettings(c.id, s); return json(res, { ok: true }); }
  // Settings → Features: switch a part of the CAD on or off for the whole server
  if (rest === 'features' && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change this.' }, 403);
    const j = await jsonBody(req);
    if (j.key === 'biztax' && j.value != null) { const r = civ.saveConf(c, { biztax: j.value }, () => communities.saveSettings(c.id, c.settings)); return json(res, { ok: true, value: r.conf.biztax }); }   // the rate next to its switch
    const r = features.setMany(c, Array.isArray(j.keys) ? j.keys.map(String) : [String(j.key || '')], j.on, premium.isPremium(c)); return json(res, r, r.error ? 400 : 200); }
  // GPS road fixes the owner made on the map (a blocked road, a one-way, not a road, a parking lot); everyone's GPS routes around them
  if (rest === 'roads') { if (M === 'GET') return json(res, c.settings.roads || { ov: {} }); if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change the roads.' }, 403);
    const j = await jsonBody(req), ov = {};
    for (const [k, v] of Object.entries(j.ov && typeof j.ov === 'object' ? j.ov : {}).slice(0, 2500)) { if (!/^(t_\d{1,4}_\d{1,4}_)?\d{1,4}_\d{1,4}$/.test(k) || !v || typeof v !== 'object') continue; const o = {};
      if (k.startsWith('t_')) { ov[k] = { t: 1 }; continue; }   // a tunnel the owner added between two road ends
      if ([1, -1, 0].includes(v.o)) o.o = v.o; if (v.b) o.b = 1; if (v.x) o.x = 1; if (v.l === 0 || v.l === 1) o.l = v.l; if (Object.keys(o).length) ov[k] = o; }
    const s = communities.byId(c.id).settings; s.roads = { ov, at: Date.now() }; communities.saveSettings(c.id, s); c.settings.roads = s.roads; f.bcast('roads', JSON.stringify(s.roads)); return json(res, s.roads); }
  // View as: the Discord roles and in-game teams an admin can preview the CAD as
  if (rest === 'viewas' && M === 'GET') { if (!can(role, 'admin')) return json(res, { error: 'Only admins can view the CAD as a role.' }, 403);
    const gid = c.settings.discord?.guild_id, list = gid ? await discordlink.roles(gid).catch(() => null) : null;
    return json(res, { linked: !!gid, roles: (list || []).map(r => ({ id: r.id, name: r.name, color: r.color })), teams: Object.keys(c.settings.teams || {}) }); }
  if (rest === 'units' && M === 'GET') return json(res, { of: unitMembers.all(c.id), ride: rideWith.all(c.id), units: Object.fromEntries(['pd', 'fd', 'dot'].map(d => [d, c.settings.depts?.[d]?.units || []])), divs: divisions.list(c).map(d => ({ id: d.id, kind: d.kind, units: d.units })) });
  if (rest === 'units/me' && M === 'POST') { if (!user.roblox_id) return json(res, { error: 'Link your Roblox account first.' }, 403);
    const unit = String((await jsonBody(req)).unit || '').trim(), all = [...['pd', 'fd', 'dot'].flatMap(d => c.settings.depts?.[d]?.units || []), ...divisions.list(c).flatMap(d => d.units)];
    if (unit && !all.includes(unit)) return json(res, { error: 'That unit no longer exists. Pick another one.' }, 400);
    unitMembers.set(c.id, String(user.roblox_id), unit); const out = { of: unitMembers.all(c.id), ride: rideWith.all(c.id) }; f.bcast('unitsof', JSON.stringify(out)); return json(res, { ok: true, ...out }); }
  // the panic button in a unit's MDT: every open CAD on this server gets it at once, until someone clears it
  if (rest === 'panic' && M === 'POST') { const j = await jsonBody(req), num = v => Number.isFinite(+v) ? Math.round(+v * 10) / 10 : null, T = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
    if (!['pd', 'fd', 'dot'].includes(j.dept)) return json(res, { error: 'Open your department\'s MDT first.' }, 400);
    const mine = f.activePanics().find(p => p.uid === user.id); if (mine) return json(res, { ok: true, panic: mine });   // already pressed: one at a time per person
    const p = raisePanic(c, user, { dept: j.dept, unit: T(j.unit, 40), crew: (Array.isArray(j.crew) ? j.crew : []).map(x => T(x, 40)).filter(Boolean).slice(0, 6), x: num(j.x), y: num(j.y), where: T(j.where, 80) }, j.mic === true); return json(res, { ok: true, panic: p }); }
  if (rest === 'panic/clear' && M === 'POST') { const j = await jsonBody(req), p = f.activePanics().find(x => x.id === String(j.id || '')), by = user.roblox_name || user.name, ok = f.panicClear(String(j.id || ''), by); if (ok && p) airdesk.panicClear(c, p, by); return json(res, { ok }); }
  // unit status: the 10-code a unit picks shows on every MDT and on dispatch
  if (rest === 'status' && M === 'POST') { const j = await jsonBody(req), r = pickStatus(c, j.unit, String(j.st || ''), user.roblox_name || user.name); return json(res, r, r.error ? 400 : 200); }
  // the law enforcement MDT: lookups, warrants, BOLOs, citations, warnings, arrests and traffic stops, shared by the whole server
  // the Civilian tab (app/civ.mjs, businesses in app/civbiz.mjs): every member has an account, an ID, bills, a record and businesses
  // sections the server locked to Discord roles (Settings, Discord server): the police MDT and the Civilian tab refuse anyone without one
  if ((rest.startsWith('pd/') && rest !== 'pd/config') || rest.startsWith('civ/') || rest === 'court' || rest.startsWith('court/')) { const k = rest.startsWith('pd/') ? 'pd' : 'civ', L = await discordlink.locksFor(c, user, role);
    const P = k === 'pd' ? divisions.list(c).filter(d => d.kind === 'pd') : [], need = k === 'pd' && divisions.custom(c) ? (P.length && P.every(d => L[d.id]) ? L[P[0].id] : null) : L[k] && P.every(d => L[d.id]) ? L[k] : null;
    if (need) return json(res, { error: `${k === 'pd' ? 'The police MDT' : 'The Civilian tab'} is only for people with ${need.length > 1 ? 'one of these Discord roles: ' : 'the Discord role '}${need.join(', ')}.`, locked: k }, 403); }
  if (rest.startsWith('civ/')) { const sub = rest.slice(4), st = () => { const s = civ.state(c, user, can(role, 'admin'), spawnedBy(c, user)); return s.off ? s : { ...s, ...civbiz.state(c, user), ...doors.state(c, user) }; },
      ok = r => json(res, r.error ? r : { ...r, state: st() }, r.error ? 400 : 200);
    // players on a police, fire or DOT team in game don't use the Civilian tab (server staff, mod and up, excepted)
    if (M === 'POST' && !can(role, 'mod') && !['settings', 'grant', 'prop', 'biz/admin'].includes(sub)) { const side = liveSide(c, user);
      if (side && side !== 'civ') return json(res, { error: 'You’re on a department team in game. The Civilian tab is for players on the civilian team.' }, 403); }
    if (sub === 'state' && M === 'GET') return json(res, st());
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404);
    const j = await jsonBody(req);
    if (sub === 'settings') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change this.' }, 403); return ok(civ.saveConf(c, j, () => communities.saveSettings(c.id, c.settings))); }
    if (sub === 'character') return ok(civ.saveChar(c, user, j));   // your ID works with the economy off too
    // roleplay characters (app/chars.mjs): pick who you are playing, delete one, give a car to one
    if (sub === 'character/use') return ok(chars.use(c, user, j.id));
    if (sub === 'character/delete') return ok(chars.remove(c, user, j.id));
    if (sub === 'character/car') return ok(chars.giveCar(c, user, j.plate, j.id));
    if (!civ.conf(c).on) return json(res, { error: 'The civilian economy is switched off on this server.' }, 403);
    if (sub === 'home' && !j.out) { const k = { rent: 'renting', mortgage: 'mortgages' }[j.how]; if (k && !features.on(c, k)) return off(k); }
    if (sub === 'pay') return ok(civ.pay(c, user, j.id));
    if (sub === 'autopay') return ok(civ.setAutopay(c, user, !!j.on));
    if (sub === 'car') { const v = police.vehicle(c.id, j.plate); if (v.error || String(v.vehicle.player_rid) !== String(user.roblox_id)) return json(res, { error: 'That is not your car.' }, 403);
      return ok(civ.setCar(c, v.vehicle.plate, !!j.on)); }
    if (sub === 'stolen') { const v = police.vehicle(c.id, j.plate); if (v.error || String(v.vehicle.player_rid) !== String(user.roblox_id)) return json(res, { error: 'That is not your car.' }, 403);
      police.setVehicle(c.id, v.vehicle.plate, { stolen: !!j.on }); return ok({ ok: true }); }
    if (sub === 'grant') { if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can give or take money.' }, 403); return ok(civ.grant(c, user.roblox_name || user.name, j)); }
    if (sub === 'home') return ok(j.out ? civ.moveOut(c, user, j) : civ.moveIn(c, user, j));
    if (sub === 'door') return ok(doors.act(c, user, j));
    const BIZ = { 'biz/open': (...a) => papers.bizOk(c, user) || civ.openBiz(...a), 'biz/edit': civ.editBiz, 'biz/hire': civ.setAd, 'biz/cash': civ.bizCash, 'biz/close': civ.closeBiz, 'biz/decide': civ.decide, 'biz/staff': civ.staffSet, 'biz/invoice': civ.invoice, 'job/apply': civ.apply, 'job/quit': civ.quit };
    if (BIZ[sub]) return ok(BIZ[sub](c, user, j));
    if (sub === 'biz/ad' && j.on !== undefined) return ok(civ.setAd(c, user, j));   // a phone page from before the job ad had its own address
    if (sub === 'biz/clock') return ok(civbiz.clock(c, user, j, liveSide(c, user)));
    if (sub === 'biz/spot') return ok(civbiz.setSpot(c, user, j, posOf(c, user)));
    if (sub === 'biz/job') return ok(civbiz.startJob(c, user, j, posOf(c, user)));
    if (sub === 'biz/task') return ok(civbiz.takeTask(c, user, j, posOf(c, user)));
    if (sub === 'biz/game') return ok(civbiz.playGame(c, user, j));
    const BIZ2 = { 'biz/request': civbiz.request, 'biz/respond': civbiz.respond, 'biz/cancel': civbiz.cancelRequest, 'biz/item': civbiz.saveItem, 'biz/buy': civbiz.buy, 'biz/cart': civbiz.checkout, 'biz/pic': civbiz.setPic, 'biz/staffx': civbiz.staffx, 'biz/bonus': civbiz.bonus, 'biz/loan': civbiz.loan, 'biz/brand': civbiz.brand, 'biz/ad': civbiz.advertise, 'biz/review': civbiz.review };
    if (BIZ2[sub]) return ok(BIZ2[sub](c, user, j));
    if (sub === 'biz/admin') { if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can do that.' }, 403); return ok(civ.bizAdmin(c, j)); }
    if (sub === 'prop') { if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can manage homes.' }, 403); return ok(j.drop || j.evict ? civ.dropProp(c, j) : civ.saveProp(c, j)); }
    return json(res, { error: 'Not found.' }, 404); }
  // the police MDT answers players on a police team in game (owners and co-owners always; anyone while ER:LC data is unavailable)
  if (rest.startsWith('pd/') && rest !== 'pd/config' && !can(role, 'mod')) { const side = liveSide(c, user);
    if (side !== undefined && side !== 'pd') return json(res, { error: side ? 'The police MDT is for players on a police team in game.' : 'Join a police team in game to use the police MDT.' }, 403); }
  if (rest.startsWith('pd/')) { const sub = rest.slice(3), qs = new URL(req.url, 'http://x').searchParams, by = { uid: user.id, name: user.roblox_name || user.name, supervisor: police.isSupervisor(c.id, user.id, can(role, 'admin'), ranksFor(c, premium.isPremium(c)).pd) };
    const prem = premium.isPremium(c), cut = prem ? 0 : Date.now() - premium.FREE_RECORD_DAYS * 864e5, recent = L => cut ? L.filter(r => r.at >= cut || r.status === 'Active' || r.status === 'Pending') : L;   // free servers see the last 30 days
    if (sub === 'config' && M === 'GET') return json(res, { markers: markers.TYPES, penal: police.penalOf(c), rank: police.pdRank(c.id, user.id), supervisor: by.supervisor, admin: can(role, 'admin'), me: by.name, premium: prem, recordDays: prem ? 0 : premium.FREE_RECORD_DAYS });
    if (sub === 'search' && M === 'GET') return json(res, { ...police.search(c.id, qs.get('q')), ...(features.on(c, 'boats') ? { boats: boats.search(c.id, qs.get('q')) } : {}) });
    if (sub === 'person' && M === 'GET') { const r = await police.person(c.id, qs.get('id') || qs.get('name'), licenseOf); if (r.history) r.history = recent(r.history);
      const who = r.person?.rid && users.byRoblox(r.person.rid); if (who && features.on(c, 'pd_character')) r.character = civ.charOf(c.id, who.id);   // the character they made in the Civilian tab
      if (r.person && features.on(c, 'pd_licenses')) { r.licenses = pdlic.of(c.id, r.person.rid, r.person.name).filter(l => l.kind !== 'boat' || features.on(c, 'boats')); r.licenseHistory = pdlic.history(c.id, r.person.rid, r.person.name); }
      if (r.person && features.on(c, 'boats')) r.boats = boats.forPerson(c.id, r.person.rid, r.person.name);   // their boats and boating license (app/boats.mjs)
      return json(res, r, r.error ? 404 : 200); }
    // suspending, revoking or reinstating a driver's license or firearms permit (app/pdlicense.mjs)
    if (sub === 'license' && M === 'POST') { if (!features.on(c, 'pd_licenses')) return off('pd_licenses'); const j = await jsonBody(req), r = pdlic.set(c.id, by.name, j); if (r.error) return json(res, r, 400);
      licenseChanged(c, j, r.change); return json(res, r); }
    if (sub === 'vehicle' && M === 'GET') { const r = police.vehicle(c.id, qs.get('plate')); if (r.history) r.history = recent(r.history); return json(res, r, r.error ? 404 : 200); }
    if (sub === 'vehicle' && M === 'POST') { const j = await jsonBody(req), r = police.setVehicle(c.id, j.plate, j); return json(res, r, r.error ? 400 : 200); }
    if (sub === 'records') { const k = M === 'GET' ? (features.RECORD[qs.get('kind')] || 'pd_records') : features.RECORD[String((req._body ||= await jsonBody(req)).kind)]; if (k && !features.on(c, k)) return off(k); }
    if (sub === 'records/act' && M === 'POST') { const j = req._body ||= await jsonBody(req), a = String(j.action || ''), k = ['backup', 'respond'].includes(a) ? 'pd_backup' : features.RECORD[police.record(c.id, j.id)?.kind]; if (k && !features.on(c, k)) return off(k); }
    if (sub === 'records' && M === 'GET') return json(res, { records: recent(police.list(c.id, { kind: qs.get('kind') || '', status: qs.get('status') || '', mine: qs.get('mine') === '1' }, user.id)) });
    if (sub === 'records' && M === 'POST') { const r = police.create(c.id, by, req._body, police.penalOf(c)); if (r.ok) { f.bcast('pdrec', JSON.stringify(r.record)); if (!(r.record.kind === 'warrant' && r.record.status === 'Pending')) recordEvent(c, r.record); } return json(res, r, r.error ? 400 : 200); }
    // the Fines screen (app/fines.mjs): who owes what, by name; a Sergeant or above marks them paid, one or all of someone's at once
    if (sub === 'fines' && M === 'GET') { const st = ['unpaid', 'paid', 'all'].includes(qs.get('status')) ? qs.get('status') : 'unpaid'; return json(res, { ...fines.list(c.id, { q: qs.get('q') || '', status: st, limit: 100 }), supervisor: by.supervisor }); }
    if (sub === 'fines/pay-all' && M === 'POST') { if (!by.supervisor) return json(res, { error: 'Only a Sergeant or above can mark fines paid.' }, 403); const j = await jsonBody(req), rid = String(j.rid || '').trim(), name = String(j.name || '').trim();
      if (!rid && !name) return json(res, { error: 'Whose fines?' }, 400); const L = fines.list(c.id, { rid, name: rid ? '' : name, status: 'unpaid', limit: 200 }).fines;
      const done = L.map(x => fines.setPaid(c, x.id, true, by.name, j.note)).filter(r => r.ok); for (const r of done) f.bcast('pdrec', JSON.stringify({ ...police.record(c.id, r.fine.id), _act: 'paid', _by: by.name }));
      return json(res, { ok: true, paid: done.length, total: done.reduce((s, r) => s + r.fine.amount, 0) }); }
    // marking a fine paid by hand (paid in person, or in an economy Oversite doesn't run): a Sergeant or above (app/fines.mjs)
    if (sub === 'records/act' && M === 'POST' && ['paid', 'unpaid'].includes(req._body.action)) { const j = req._body; if (!by.supervisor) return json(res, { error: 'Only a Sergeant or above can mark a fine paid.' }, 403);
      const r = fines.setPaid(c, j.id, j.action === 'paid', by.name, j.note); if (r.error) return json(res, { error: r.error }, r.status || 400); const rec = police.record(c.id, j.id);
      f.bcast('pdrec', JSON.stringify({ ...rec, _act: j.action, _by: by.name })); return json(res, { ok: true, record: rec }); }
    if (sub === 'records/act' && M === 'POST') { const j = req._body, r = police.act(c.id, by, j); if (r.ok && j.action === 'approve') recordEvent(c, r.record); if (r.ok) recordChanged(c, r.record, String(j.action || ''), by.name); if (r.ok) f.bcast('pdrec', JSON.stringify({ ...r.record, _act: String(j.action || ''), _by: by.name })); return json(res, r, r.error ? 400 : 200); }
    // follow-up notes on a record (police.addNote), and markers on a person's profile (app/markers.mjs): FI, VI and the like
    if (sub === 'records/note' && M === 'POST') { const r = police.addNote(c.id, by, await jsonBody(req)); if (r.ok) f.bcast('pdrec', JSON.stringify({ ...r.record, _act: 'note', _by: by.name })); return json(res, r, r.error ? 400 : 200); }
    if (sub === 'markers' && M === 'POST') { const r = markers.add(c.id, by, await jsonBody(req)); return json(res, r, r.error ? 400 : 200); }
    if (sub === 'markers/remove' && M === 'POST') { const r = markers.remove(c.id, by, (await jsonBody(req)).id); return json(res, r, r.error ? 400 : 200); }
    if (sub === 'records/delete' && M === 'POST') { if (!can(role, 'admin')) return json(res, { error: 'Only an admin can delete records.' }, 403); const id = +(await jsonBody(req)).id || 0; police.remove(c.id, id); f.bcast('pdrec', JSON.stringify({ id, _deleted: true })); return json(res, { ok: true }); }
    return json(res, { error: 'Not found.' }, 404); }
  // staff courses (app/courses.mjs): staff take every open course, any member takes public ones; admins write them and mark written answers
  if (rest === 'courses' || rest.startsWith('courses/') || rest.startsWith('course/')) { if (!features.on(c, 'courses')) return json(res, { error: 'This server has switched off courses.' }, 403);
    const qs = new URL(req.url, 'http://x').searchParams, cm = rest.match(/^course\/(\d{1,9})$/);
    if (rest === 'courses' && M === 'GET') return json(res, { courses: courses.list(c, user, role), admin: can(role, 'admin'), types: courses.QTYPES, gradDefault: courses.GRAD_DEFAULT });
    if (cm && M === 'GET') { const k = courses.get(c.id, cm[1], qs.get('edit') === '1' && can(role, 'admin')); if (!k || (!can(role, 'admin') && !courses.canTake(k, role))) return json(res, { error: 'This course is closed, or not open to you.' }, 404); return json(res, { course: k, admin: can(role, 'admin') }); }
    if (cm && M === 'POST') { const r = courses.submit(c, user, role, cm[1], (await jsonBody(req)).answers, 'web'); return json(res, r, r.error ? 400 : 200); }
    if (rest === 'courses/runs' && M === 'GET') { const r = courses.runs(c, role, qs.get('id')); return json(res, r, r.error ? 403 : 200); }
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404); const j = await jsonBody(req);
    const r = rest === 'courses/save' ? courses.save(c, role, j) : rest === 'courses/delete' ? courses.remove(c, role, j.id) : rest === 'courses/mark' ? courses.mark(c, user, role, j.run, j.marks) : { error: 'Not found.' };
    return json(res, r, r.error ? 400 : 200); }
  // staff management (app/staffhub.mjs): shifts, the weekly board, staff records, leave, applications. Mod and up.
  if (rest.startsWith('sm/')) { if (!can(role, 'mod')) return json(res, { error: 'Staff only.' }, 403);
    const sub = rest.slice(3), qs = new URL(req.url, 'http://x').searchParams, ok = r => json(res, r.error ? r : { ...r, state: staffhub.state(c, user, role) }, r.error ? 400 : 200);
    if (sub === 'state' && M === 'GET') return json(res, staffhub.state(c, user, role));
    if (sub === 'person' && M === 'GET') { const id = +qs.get('id') || user.id; if (id !== user.id && !can(role, 'admin')) return json(res, { error: 'Only admins and up can see other staff records.' }, 403); const r = staffhub.person(c, id); if (!r.error) r.courses = courses.record(c.id, id); return json(res, r, r.error ? 404 : 200); }
    if (sub === 'apps' && M === 'GET') { if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can read applications.' }, 403); return json(res, { form: staffhub.form(c, qs.get('form')), apps: staffhub.apps(c, qs.get('form'), qs.get('status')) }); }
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404);
    const j = await jsonBody(req);
    if (sub === 'clock') return ok(staffhub.clock(c, user, String(j.action || ''), String(j.type || '')));
    if (sub === 'end-for') { if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can end someone else’s shift.' }, 403); return ok(staffhub.endFor(c, user, j.user)); }
    if (sub === 'action') return ok(staffhub.addAction(c, user, role, j));
    if (sub === 'action/delete') return ok(staffhub.delAction(c, role, j.id));
    if (sub === 'leave') return ok(staffhub.requestLeave(c, user, j));
    if (sub === 'leave/decide') return ok(staffhub.decideLeave(c, user, role, j.id, !!j.approve));
    if (sub === 'leave/cancel') return ok(staffhub.cancelLeave(c, user, j.id));
    if (sub === 'settings') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change this.' }, 403); staffhub.saveConf(c, j); return ok({ ok: true }); }
    if (sub === 'form') return ok(staffhub.saveForm(c, role, j));
    if (sub === 'form/delete') return ok(staffhub.delForm(c, role, j.id));
    if (sub === 'app/decide') return ok(staffhub.decideApp(c, user, role, j.id, !!j.accept, j.note, !!j.mod));
    return json(res, { error: 'Not found.' }, 404); }
  // your rank in a department, picked in the MDT's name menu; it stays until you change or clear it
  if (rest === 'mdt/signin' && M === 'POST') { const j = await jsonBody(req), lk = j.div && divisions.list(c).some(d => d.id === j.div && d.kind === j.dept) ? j.div : j.dept, no = await lockedOut(c, user, role, lk); if (no) return json(res, { error: no, locked: lk }, 403); if (!validRank(j.dept, j.rank, ranksFor(c, premium.isPremium(c)))) return json(res, { error: 'Pick your rank.' }, 400);
    mdtSignin.set(c.id, user.id, j.dept, j.rank); return json(res, { ok: true, mdt: mdtSignin.mine(c.id, user.id) }); }
  if (rest === 'mdt/signout' && M === 'POST') { const j = await jsonBody(req); if (!RANKS[j.dept]) return json(res, { error: 'Bad request.' }, 400); mdtSignin.out(c.id, user.id, j.dept); return json(res, { ok: true, mdt: mdtSignin.mine(c.id, user.id) }); }
  // ride with a teammate: you join their unit on the map and in dispatch (empty to ride alone again)
  // leave (LOA) from the MDT: from a department, or from server staff; admins approve it on the staff page
  if (rest === 'loa' && M === 'GET') { const D = staffhub.LEAVE_DEPTS.filter(d => features.on(c, 'dept_' + d)).map(d => ({ key: d, name: c.settings.depts?.[d]?.name || { pd: 'Law Enforcement', fd: 'Fire Department', dot: 'Department of Transportation' }[d] }));
    return json(res, { mine: staffhub.myLeave(c, user), depts: can(role, 'mod') ? [...D, { key: '', name: 'Server staff' }] : D, bot: bots.listens(c, 'loa.requested') }); }
  if (rest === 'loa' && M === 'POST') { const r = staffhub.requestLeave(c, user, await jsonBody(req)); return json(res, r.error ? r : { ...r, mine: staffhub.myLeave(c, user) }, r.error ? 400 : 200); }
  if (rest === 'loa/cancel' && M === 'POST') { const r = staffhub.cancelLeave(c, user, (await jsonBody(req)).id); return json(res, r.error ? r : { ...r, mine: staffhub.myLeave(c, user) }, r.error ? 400 : 200); }
  // duty shifts from the MDT (app/duty.mjs): start and end one, add one you forgot, fix or delete your own; a department's supervisors see every change
  if (rest === 'duty' || rest.startsWith('duty/')) { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    const D = duty.DEPTS.filter(d => features.on(c, 'dept_' + d)), R = ranksFor(c, premium.isPremium(c)), on = mdtSignin.mine(c.id, user.id);
    const sup = can(role, 'admin') ? D : D.filter(d => R[d]?.find(r => r[0] === on[d])?.[2]);
    const state = () => ({ ...duty.mine(c, user), depts: D.map(d => ({ key: d, name: duty.deptName(c, d) })), supervises: sup, bot: bots.hasOversite(c, 'department') || bots.hasOversite(c, 'roleplay') });
    if (rest === 'duty' && M === 'GET') return json(res, state());
    if (rest === 'duty/changes' && M === 'GET') return sup.length ? json(res, { changes: duty.changes(c, sup) }) : json(res, { error: 'Only supervisors see shift changes.' }, 403);
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404); const j = await jsonBody(req);
    if ((rest === 'duty/start' || rest === 'duty/add') && !D.includes(j.dept)) return json(res, { error: 'That department is switched off.' }, 400);
    if (rest === 'duty/start' || rest === 'duty/add') { const no = await lockedOutAll(c, user, role, j.dept); if (no) return json(res, { error: no, locked: j.dept }, 403); }
    const r = rest === 'duty/start' ? duty.start(c, user, j.dept) : rest === 'duty/end' ? duty.end(c, user) : rest === 'duty/edit' ? duty.edit(c, user, j.id, j)
      : rest === 'duty/add' ? duty.add(c, user, j) : rest === 'duty/delete' ? duty.remove(c, user, j.id) : { error: 'Not found.' };
    return json(res, r.error ? r : { ...r, ...state() }, r.error ? 400 : 200); }
  // ankle monitors (app/monitors.mjs): every member can look, and put one on or take it off, like writing a BOLO
  if (rest === 'monitors' || rest.startsWith('monitors/')) { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    if (!features.on(c, 'monitors')) return json(res, { error: 'This server has switched off ankle monitors.' }, 403);
    const qs = new URL(req.url, 'http://x').searchParams, by = user.roblox_name || user.name;
    if (rest === 'monitors' && M === 'GET') return json(res, { list: monitors.monitors(c), players: [...monitors.positions(c.id).values()] });
    if (rest === 'monitors/history' && M === 'GET') return json(res, { history: monitors.history(c, qs.get('id')) });
    if (rest === 'monitors/people' && M === 'GET') { const t = String(qs.get('q') || '').trim(); return json(res, { people: t ? (police.search(c.id, t).people || []).map(p => ({ rid: String(p.rid), name: p.name })).filter(p => p.rid) : [] }); }
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404); const j = await jsonBody(req);
    const r = rest === 'monitors/save' ? monitors.saveMonitor(c, by, j) : rest === 'monitors/remove' ? monitors.removeMonitor(c, by, j.id) : { error: 'Not found.' };
    if (!r.error) console.log(`monitors: ${c.slug} ${rest.slice(9)} by ${by}`);
    return json(res, r.error ? r : { ...r, list: monitors.monitors(c) }, r.error ? 400 : 200); }
  // Transit (app/transit.mjs): bus drivers' shifts, fares, reports, transit police and panic; admins draw routes and set the rules. The Bus
  // tracker (transit/tracker) is for every member
  if (rest === 'transit' || rest.startsWith('transit/')) { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    if (!features.on(c, 'transit')) return json(res, { error: 'This server has switched off Transit.' }, 403);
    if (rest === 'transit/tracker' && M === 'GET') return features.on(c, 'transit_tracker') ? json(res, { ...transit.tracker(c), off: mapOff(c) }) : json(res, { error: 'This server has switched off the bus tracker.' }, 403);
    const lk = await lockedOut(c, user, role, 'transit'); if (lk) return json(res, lk, 403);
    const admin = can(role, 'admin'), view = () => ({ ...transit.view(c, user, admin), off: mapOff(c) }), out = r => json(res, r.error ? r : { ...r, ...view() }, r.error ? 400 : 200);
    if (rest === 'transit' && M === 'GET') return json(res, view());
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404); const j = await jsonBody(req), sub = rest.slice(8);
    if (['routes/save', 'routes/delete', 'settings'].includes(sub)) { if (!admin) return json(res, { error: 'Only admins and up can change Transit.' }, 403);
      const r = sub === 'settings' ? transit.saveConf(c, j) : sub === 'routes/save' ? transit.saveRoute(c, j) : transit.dropRoute(c, j.id); if (!r.error) console.log(`transit: ${c.slug} ${sub} by ${user.roblox_name || user.name}`); return out(r); }
    if (sub === 'start') return out(transit.start(c, user, j)); if (sub === 'update') return out(transit.update(c, user, j)); if (sub === 'end') return out(transit.end(c, user));
    if (sub === 'fare') return out(transit.fare(c, communities.key(c.id), user, j));
    if (sub === 'report') return out(transit.report(c, user, j));
    if (sub === 'report/close') { if (!can(role, 'mod') && !transit.mine(c, user)) return json(res, { error: 'Only drivers on shift and staff can close reports.' }, 403); return out(transit.closeReport(c, user.roblox_name || user.name, j.id, !!j.reopen)); }
    if (sub === 'police') { if (!transit.conf(c).police) return json(res, { error: 'This server has no transit police.' }, 403); const r = transit.police(c, user, j); if (r.alert) f.bcast('autoalert', JSON.stringify(r.alert)); return out(r); }
    if (sub === 'panic') { const r = transit.panic(c, user); if (r.error) return out(r); f.bcast('autoalert', JSON.stringify(r.alert)); console.log(`transit: ${c.slug} panic by ${user.roblox_name} (${r.units.length} officers)`);
      if (r.units.length) { const st = { unit: r.units[0], dept: 'pd', stage: 1, more: r.units.slice(1).map(name => ({ name, dept: 'pd' })), at: Date.now() }, s2 = communities.byId(c.id).settings;   // sent en route, like dispatch would
        s2.callstate = { ...callStates(c, s2), [r.call]: st }; communities.saveSettings(c.id, s2); c.settings.callstate = s2.callstate; f.bcast('callstate', JSON.stringify({ key: r.call, ...st })); }
      return out(r); }
    return json(res, { error: 'Not found.' }, 404); }
  // Boats (app/boats.mjs): a boating license and registered boats, in the Civilian phone; admins set the fees
  if (rest === 'boats' || rest.startsWith('boats/')) { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    if (!features.on(c, 'boats')) return json(res, { error: 'This server has switched off boats.' }, 403); const lk = await lockedOut(c, user, role, 'civ'); if (lk) return json(res, lk, 403);
    const admin = can(role, 'admin'), out = r => json(res, r.error ? r : { ...r, ...boats.view(c, user, admin) }, r.error ? 400 : 200);
    if (rest === 'boats' && M === 'GET') return json(res, boats.view(c, user, admin)); if (M !== 'POST') return json(res, { error: 'Not found.' }, 404);
    const j = await jsonBody(req), sub = rest.slice(6);
    if (sub === 'settings') { if (!admin) return json(res, { error: 'Only admins and up can change boat fees.' }, 403); return out(boats.saveConf(c, j)); }
    if (sub === 'license') return out(boats.getLicense(c, user)); if (sub === 'register') return out(boats.register(c, user, j));
    if (sub === 'stolen') return out(boats.stolen(c, user, j)); if (sub === 'remove') return out(boats.remove(c, user, j));
    return json(res, { error: 'Not found.' }, 404); }
  // Hospital (app/hospital.mjs): EMS pre-alerts, the hospital board with live ETAs, messages both ways. For fire/EMS, dispatch and staff;
  // a change is pushed to every open CAD (event hospital) so the board and the crew see it at once
  if (rest === 'hospital' || rest.startsWith('hospital/')) { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    if (!features.on(c, 'hospital')) return json(res, { error: 'This server has switched off the Hospital app.' }, 403);
    const side = liveSide(c, user); if (side && side !== 'fd' && !can(role, 'mod')) return json(res, { error: 'The Hospital app is for the fire department and EMS.' }, 403);
    const lk = await lockedOut(c, user, role, 'hospital'); if (lk) return json(res, lk, 403);
    const admin = can(role, 'admin'), view = () => ({ ...hospital.view(c, user, admin), off: mapOff(c) }), push = (kind, id) => f.bcast('hospital', JSON.stringify({ kind, id }));
    if (rest === 'hospital' && M === 'GET') return json(res, view());
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404); const j = await jsonBody(req), sub = rest.slice(9); let r;
    if (sub === 'places') { if (!admin) return json(res, { error: 'Only admins and up can place hospitals.' }, 403); r = hospital.saveHospitals(c, j); }
    else if (sub === 'send') { r = hospital.send(c, user, j); if (r.ok) { push(r.fresh ? 'new' : 'update', r.id); console.log(`hospital: ${c.slug} pre-alert ${r.id} by ${user.roblox_name}`); } }
    else if (sub === 'msg') { r = hospital.say(c, user, j, j.side === 'ems' ? 'ems' : 'hospital'); if (r.ok) push('msg', r.row.id); }
    else if (sub === 'act') { r = hospital.act(c, user, j); if (r.ok) push(String(j.action), r.row.id); }
    else return json(res, { error: 'Not found.' }, 404);
    return json(res, r.error ? r : { ok: true, id: r.id, ...view() }, r.error ? 400 : 200); }
  // the fire department's own computer (app/fireops.mjs): its incidents, messages and records are for the fire team in game and staff
  if (rest === 'fire' || rest.startsWith('fire/')) { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403); const staff = can(role, 'mod'), side = liveSide(c, user), name = user.roblox_name || user.name || '';
    if (rest === 'fire/desk') { if (side === 'civ' && !staff) return json(res, { error: 'Dispatch is for players on a department team.' }, 403); const no = await lockedOut(c, user, role, 'dispatch'); if (no) return json(res, { error: no }, 403);
      if (M === 'POST') { const j = await jsonBody(req), by = { id: user.id, name, unit: 'Dispatch' }, r = j.ack ? fireops.ackMsg(c.id, j.ack, by, true) : fireops.send(c.id, j, by); if (r.error) return json(res, r, 400); fireNews(c, 'msg'); } return json(res, { msgs: fireops.desk(c.id) }); }
    if (!features.on(c, 'dept_fd')) return json(res, { error: 'This server has switched off the fire department.' }, 403);
    if (side !== 'fd' && !staff) return json(res, { error: 'Join the fire team in game first.' }, 403); const no = await lockedOut(c, user, role, 'fd'); if (no) return json(res, { error: no }, 403);
    const lead = rideWith.all(c.id)[String(user.roblox_id || '')], by = { id: user.id, name, unit: (lead && boardName(c, lead)) || boardName(c, user.roblox_id) };
    if (rest === 'fire' && M === 'GET') return json(res, { ...fireops.view(c.id, by, staff), ...fireops.words, plan: radio.PLAN.fd }); if (M !== 'POST') return json(res, { error: 'Not found.' }, 404);
    const j = await jsonBody(req), a = rest.slice(5), note = (key, text) => { const r = callhist.addNote(c.id, key, name, text, 'unit'); if (r.ok) feedFor(c).bcast('callnote', JSON.stringify({ key: r.key, notes: r.notes })); };
    const r = a === 'num' ? (x => x ? { ok: true, num: x.num } : { error: 'That call isn’t on file.' })(fireops.ensure(c.id, j.key)) : a === 'msg' ? fireops.send(c.id, j, by) : a === 'msgack' ? fireops.ackMsg(c.id, j.id, by, staff) : a === 'rec' ? fireops.saveRec(c.id, j, by, staff) : a === 'recdel' ? fireops.dropRec(c.id, j.id, by, staff) : fireops.act(c.id, a, j, by); if (r.error) return json(res, r, 400);
    if (r.note) note(j.key, r.note); if (a === 'msg' && r.to.startsWith('inc:')) note(r.to.slice(4), r.text); if (a !== 'open' || !r.inc.log.length) fireNews(c, a.startsWith('msg') ? 'msg' : a.startsWith('rec') ? 'rec' : 'inc'); return json(res, r); }
  // location notes (app/premises.mjs): fire pre-incident plans and police premise notes, for each department as its team allows
  if (rest === 'premises' || rest.startsWith('premises/')) { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    if (!features.on(c, 'premises')) return json(res, { error: 'This server has switched off location notes.' }, 403);
    const side = liveSide(c, user), may = premises.visible(side, can(role, 'mod')); if (!may.length) return json(res, { error: 'Location notes are for departments and dispatch. You’re on the civilian team in game.' }, 403);
    const out = () => ({ notes: premises.list(c, may), may, kinds: premises.KINDS, points: premises.POINTS, radii: premises.RADII, off: mapOff(c) });
    if (rest === 'premises' && M === 'GET') return json(res, out());
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404); const j = await jsonBody(req), by = { id: user.id, name: user.roblox_name || user.name };
    const r = rest === 'premises/save' ? premises.save(c, by, may, j) : rest === 'premises/delete' ? premises.remove(c, may, j.id) : { error: 'Not found.' };
    if (!r.error) console.log(`premises: ${c.slug} ${rest.slice(9)} ${r.id || j.id} by ${by.name}`); return json(res, r.error ? r : { ...r, ...out() }, r.error ? 400 : 200); }
  // the Civilian phone's Court (app/court.mjs): civil suits, their threads, judges and lawyers, the law library and the public record
  if (rest === 'court' || rest.startsWith('court/')) { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    if (!features.on(c, 'court')) return json(res, { error: 'This server has switched the court off.' }, 403);
    const qs = new URL(req.url, 'http://x').searchParams, admin = can(role, 'admin'), cr = court.roleOf(c, user.id, admin), by = user.roblox_name || user.name;
    if (rest === 'court' && M === 'GET') return json(res, { role: cr, admin, ...court.list(c, user.id, cr), unread: court.unread(c, user.id, cr), kinds: court.KINDS, lawyers: court.lawyers(c), staff: admin ? court.staff(c) : null, economy: civ.conf(c).on });
    if (rest === 'court/unread' && M === 'GET') return json(res, { unread: court.unread(c, user.id, cr) });
    if (rest === 'court/case' && M === 'GET') { const r = court.open(c, user.id, cr, qs.get('id')); return json(res, r, r.error ? 404 : 200); }
    if (rest === 'court/people' && M === 'GET') return json(res, { people: court.find(c, user.id, qs.get('q')) });
    if (rest === 'court/laws' && M === 'GET') return json(res, { laws: police.penalOf(c).map(p => ({ code: p[0], title: p[1], fine: p[2], jail: p[3], cls: p[4] })) });
    // the public record, for lawyers and judges: arrests, citations and warnings with their charges; never BOLOs, warrants, stops or notes
    if (rest === 'court/record' && M === 'GET') { if (!cr) return json(res, { error: 'Only lawyers and judges can look up records.' }, 403);
      if (!qs.get('id')) return json(res, { people: (police.search(c.id, qs.get('q')).people || []).slice(0, 15).map(p => ({ rid: p.rid, name: p.name })) });
      const r = await police.person(c.id, qs.get('id'), licenseOf); if (r.error) return json(res, r, 404);
      const pub = r.history.filter(x => ['arrest', 'citation', 'warning'].includes(x.kind) && x.status !== 'Pending').map(x => ({ kind: x.kind, at: x.at, status: x.status, by: x.by, reason: x.reason || '',
        charges: (x.charges || []).map(ch => ({ title: ch.title, count: ch.count || 1, cls: ch.cls || '' })), fine: x.fine || 0, jail: x.jail || 0 }));
      return json(res, { person: { rid: r.person.rid, name: r.person.name }, records: pub }); }
    if (M !== 'POST') return json(res, { error: 'Not found.' }, 404); const j = await jsonBody(req);
    if (rest === 'court/staff') { if (!admin) return json(res, { error: 'Only admins and up name judges and lawyers.' }, 403); const r = court.setStaff(c, by, j); if (!r.error) console.log(`court: ${c.slug} ${j.role || 'removed'} ${j.id} by ${by}`); return json(res, r, r.error ? 400 : 200); }
    if (rest === 'court/file') { const r = court.file(c, user.id, j); if (r.error) return json(res, r, 400);
      civ.note(c.id, r.case.defendant, `${by} sued you: ${r.num}, ${r.case.title}. Open Court on your phone to answer.`); bots.emit(c, 'case.filed', court.caseOf(c, r.id));
      console.log(`court: ${c.slug} ${r.num} filed by ${by}`); return json(res, { ok: true, id: r.id, num: r.num }); }
    if (rest === 'court/act') { const r = court.act(c, user.id, cr, j); if (r.error) return json(res, r, 400);
      for (const [u, text] of r.events || []) civ.note(c.id, u, text);
      if (r.bill && civ.conf(c).on) civ.courtBill(c, r.bill, +j.id);
      if (r.update) { bots.emit(c, 'case.updated', { ...court.caseOf(c, j.id), action: r.update, by }); console.log(`court: ${c.slug} case ${j.id} ${r.update} by ${by}`); }
      return json(res, { ok: true }); }
    return json(res, { error: 'Not found.' }, 404); }
  // the Civilian phone's Messages (app/texts.mjs): texts between two people in this server
  if (rest === 'texts' || rest.startsWith('texts/')) { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    const qs = new URL(req.url, 'http://x').searchParams;
    if (rest === 'texts' && M === 'GET') return json(res, { threads: texts.threads(c, user), unread: texts.unread(c, user) });
    if (rest === 'texts/unread' && M === 'GET') return json(res, { unread: texts.unread(c, user) });
    if (rest === 'texts/with' && M === 'GET') { const r = texts.thread(c, user, qs.get('id'), qs.get('after')); return json(res, r, r.error ? 404 : 200); }
    if (rest === 'texts/people' && M === 'GET') return json(res, { people: texts.people(c, user, qs.get('q')) });
    if (rest === 'texts/send' && M === 'POST') { const j = await jsonBody(req), r = texts.send(c, user, j.to, j.body); if (r.ok) civphone.texted(c, user.id, +j.to, j.body); if (r.ok) push.text(c, user.roblox_name || user.name || 'Someone', +j.to, j.body).catch(() => {}); return json(res, r, r.error ? 400 : 200); }
    return json(res, { error: 'Not found.' }, 404); }
  // 911 from the desktop app (preview/deskwin.js): from where you stand in game, or a place you type; it goes on the Dispatch board like any other
  if (rest === 'desk/911' && M === 'POST') { if (!deskgate.canSee(user) || !features.on(c, 'calls')) return json(res, { error: 'This server doesn’t take 911 calls here.' }, 403); if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    const j = await jsonBody(req), here = j.here ? posOf(c, user) : null; if (j.here && !here) return json(res, { error: 'You’re not in the server right now, so type where it is.' }, 400);
    const r = civ.call911(c, user, { dept: j.dept, details: j.details, location: here ? here.label || 'Caller’s location' : j.location }, here); return json(res, r, r.error ? 400 : 200); }
  // the overlay's phone (app/civphone.mjs): Squawk, Orbit, calls, the translator and the full forecast. Hidden with the rest of the Windows app
  if (rest.startsWith('phone/') && rest !== 'phone/where' && rest !== 'phone/postals') { if (!deskgate.canSee(user)) return json(res, { error: 'Not found.' }, 404); if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    const qs = new URL(req.url, 'http://x').searchParams, sub = rest.slice(6), mod = can(role, 'mod'), out = r => json(res, r, r.error ? 400 : 200), off = mapOff(c), at = u => { const p = u && posOf(c, u); return p ? { x: p.x + off[0], z: p.z + off[1], label: p.label } : null; };
    if (M === 'GET') { if (sub === 'live') return civphone.live(req, res, c, user); if (sub === 'recents') return json(res, { calls: civphone.recents(c, user) }); if (sub === 'contacts') return json(res, { people: civphone.contacts(c, user) }); if (Object.hasOwn(squawk.GET, sub)) return out(squawk.GET[sub](c, user, mod, qs));
      if (sub === 'friends') return json(res, civphone.friends(c, user, at)); if (sub === 'langs') return json(res, { langs: civphone.LANGS }); if (sub === 'money') return json(res, civphone.purse(c, user)); if (sub === 'find') return out(await civphone.find(c, user, qs.get('q'))); if (sub === 'papers') return json(res, papers.view(c, user)); if (sub === 'setup') return json(res, await phonesetup.view(c, user, premium.userInfo(user).on));
      if (sub === 'img') { const b = squawk.image(c, user, mod, String(qs.get('f') || '')); if (!b) return json(res, { error: 'Not found.' }, 404); res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': b.length, 'cache-control': 'private, max-age=604800', 'x-content-type-options': 'nosniff' }); return res.end(b); }
      if (sub === 'gametime') return json(res, can(role, 'co_owner') ? { canSet: true, ...gametime.view(c) } : { canSet: false });
      if (sub === 'weather') { try { return out({ ...await weather.full(c), canSet: can(role, 'co_owner') }); } catch (e) { return json(res, { error: 'The weather is unavailable right now.' }, 502); } } }
    if (M === 'POST') { let j = {}; try { j = JSON.parse(await body(req, sub === 'post' ? 1.3e6 : 1e5) || '{}'); } catch (e) {}
      if (sub === 'gametime') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can change this.' }, 403); const r = await gametime.save(c, user, j); if (r.ok) console.log(`game time: ${c.slug} ${r.on ? 'on' : 'off'} by ${user.name}`); return out(r); }
      if (sub === 'money') return out(await civphone.purseDo(c, user, j)); if (sub === 'papers') return out(papers.act(c, user, j)); if (sub === 'look') return json(res, phonesetup.saveLook(user, j)); if (sub === 'setup') return out(await phonesetup.save(c, user, j, premium.userInfo(user).on)); if (sub === 'call') return out(civphone.call(c, user, j)); if (Object.hasOwn(squawk.POST, sub)) return out(await squawk.POST[sub](c, user, mod, j)); if (sub === 'friend') return out(civphone.friend(c, user, j)); if (sub === 'translate') return out(await civphone.translate(user, j)); if (sub === 'hear') return out(await civphone.hear(user)); }
    return json(res, { error: 'Not found.' }, 404); }
  // the Civilian phone's Maps: where you are in game right now (on the 2D map picture, 5355 across), and the postals
  if (rest === 'phone/where' && M === 'GET') { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    if (!user.roblox_id) return json(res, { linked: false });
    let me = null; try { const s = await feedFor(c).snapshot(); if (s.status === 200) me = (JSON.parse(s.body).Players || []).find(p => String(p.Player || '').split(':')[1] === String(user.roblox_id)); } catch (e) {}
    const L = me?.Location, off = mapOff(c); if (!L || !Number.isFinite(+L.LocationX)) return json(res, { linked: true, ingame: false });
    return json(res, { linked: true, ingame: true, x: +L.LocationX + off[0], z: +L.LocationZ + off[1], postal: L.PostalCode || null, street: L.StreetName || null, team: me.Team || '' }); }
  if (rest === 'phone/postals' && M === 'GET') { if (gameOf(c) === 'era') return json(res, { postals: eramap.postals() }); const K = 5355 / 2000; return json(res, { postals: Object.fromEntries(Object.entries(POSTALS).map(([k, [x, y]]) => [k, [Math.round(x * K), Math.round(y * K)]])) }); }
  // the Civilian phone's weather widget: real weather where the server is (app/weather.mjs); the owner and co-owners set the place
  if (rest === 'weather' && M === 'GET') { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    try { return json(res, { ...await weather.now(c), canSet: can(role, 'co_owner') }); } catch (e) { return json(res, { error: 'The weather is unavailable right now.' }, 502); } }
  if (rest === 'weather/place' && M === 'POST') { if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner and co-owners can set where the server is.' }, 403);
    try { const r = await weather.setPlace(c, (await jsonBody(req)).q); if (r.error) return json(res, r, 400); return json(res, { ...await weather.now(c), canSet: true }); }
    catch (e) { return json(res, { error: 'The weather service couldn’t be reached. Try again in a minute.' }, 502); } }
  if (rest === 'units/ride' && M === 'POST') { if (!user.roblox_id) return json(res, { error: 'Link your Roblox account first.' }, 403);
    const w = String((await jsonBody(req)).with || '').trim(); if (w && (!/^\d{1,20}$/.test(w) || w === String(user.roblox_id))) return json(res, { error: 'Pick a teammate to ride with.' }, 400);
    const R = rideWith.all(c.id); if (w && R[w] === String(user.roblox_id)) rideWith.set(c.id, w, '');   // they were riding with you: now you ride with them instead
    rideWith.set(c.id, String(user.roblox_id), w); const out = { of: unitMembers.all(c.id), ride: rideWith.all(c.id) }; f.bcast('unitsof', JSON.stringify(out)); return json(res, { ok: true, ...out }); }
  // Flock cameras (preview/flock.js, from Dispatch's map controls and the police MDT): every member sees the cameras and what they
  // caught lately; admins and up place and move them here too (the same settings as Server Staff, Mapping, Cameras)
  if (rest === 'flock' || rest === 'flock/save') { if (!members.role(c.id, user.id)) return json(res, { error: 'Join this server first.' }, 403);
    if (!features.on(c, 'alpr')) return json(res, { error: 'This server has switched off the plate reader, which Flock cameras use.' }, 403);
    if (rest === 'flock/save') { if (M !== 'POST') return json(res, { error: 'Not found.' }, 404); if (!can(role, 'admin')) return json(res, { error: 'Only admins and up can change cameras.' }, 403);
      const r = cameras.save(c, await jsonBody(req)); if (r.error) return json(res, r, 400); console.log(`flock: ${c.slug} cameras saved by ${user.roblox_name || user.name}`); }
    else if (M !== 'GET') return json(res, { error: 'Not found.' }, 404);
    return json(res, { ...cameras.of(c, mapOff(c)), ranges: cameras.RANGES, max: cameras.MAX, log: cameras.log(c), off: mapOff(c), edit: can(role, 'admin') }); }
  // Mapping, in the CAD's Server Staff panel: boundaries (presets of areas per team, the live one enforced in game, app/bounds.mjs)
  // and safe zones (app/safezones.mjs). Staff can look; admins and up change them. Not Premium: Boundaries has always been free.
  if ((rest === 'bounds' || rest === 'safezones' || rest === 'cameras') && (M === 'GET' || M === 'POST')) { if (!can(role, 'mod')) return json(res, { error: 'Staff only.' }, 403);
    if (M === 'POST' && !can(role, 'admin')) return json(res, { error: 'Only admins and up can change these.' }, 403);
    if (M === 'POST') { const j = await jsonBody(req), r = rest === 'bounds' ? bounds.save(c, j) : rest === 'cameras' ? cameras.save(c, j) : safezones.save(c, j); if (r.error) return json(res, r, 400);
      console.log(`mapping: ${c.slug} ${rest} saved by ${user.roblox_name || user.name}`); if (rest === 'bounds') return json(res, r); }
    if (rest === 'safezones') return json(res, { ...safezones.of(c), log: safezones.log(c), off: mapOff(c) });
    if (rest === 'cameras') return json(res, { ...cameras.of(c, mapOff(c)), log: cameras.log(c), alpr: features.on(c, 'alpr'), off: mapOff(c) });
    let players = []; try { if (f.snap && Date.now() - f.snap.t < 15000) players = (JSON.parse(f.snap.body).Players || []).filter(p => p.Location).map(p => ({ name: String(p.Player).split(':')[0], team: p.Team || '', x: p.Location.LocationX, z: p.Location.LocationZ })); } catch (e) {}
    return json(res, { bounds: bounds.of(c), log: bounds.log(c), teams: Object.keys(c.settings.teams || {}), depts: c.settings.teams, off: mapOff(c), players, connected: !!communities.key(c.id) }); }
  if (!can(role, 'co_owner')) return json(res, { error: 'Only the owner or a co-owner can do that.' }, 403);
  if (rest === 'profile/refresh' && M === 'POST') { if (auth.limited(req, 'profref', 6, 60000)) return json(res, { error: 'Too many refreshes. Wait a minute.' }, 429); const r = await profile.refresh(c); return json(res, r, r.error ? 400 : 200); }
  if (rest === 'profile/save' && M === 'POST') { const r = profile.save(c, await jsonBody(req)); return json(res, r, r.error ? 400 : 200); }
  if (rest === 'profile/icon' && M === 'POST') { let j = {}; try { j = JSON.parse(await body(req, 5e5) || '{}'); } catch (e) {} const r = profile.setIcon(c, j.data); return json(res, r, r.error ? 400 : 200); }
  if (rest === 'profile/icon/remove' && M === 'POST') return json(res, profile.clearIcon(c));
  if (rest === 'profile/photos' && M === 'POST') { let j = {}; try { j = JSON.parse(await body(req, 1.3e6) || '{}'); } catch (e) {} const r = profile.addPhoto(c, j.data); return json(res, r, r.error ? 400 : 200); }
  if (rest === 'profile/photos/remove' && M === 'POST') return json(res, profile.removePhoto(c, (await jsonBody(req)).id));
  if (rest === 'profile/photos/order' && M === 'POST') return json(res, profile.orderPhotos(c, (await jsonBody(req)).ids));
  if (rest === 'profile/photos/pos' && M === 'POST') { const j = await jsonBody(req), r = profile.posPhoto(c, j.id, j.x, j.y); return json(res, r, r.error ? 400 : 200); }
  // department units (Engine 1, K-9, ...) and who is in which, for the unit tags on the map; players set their own from the MDT
  if (rest === 'settings' && M === 'POST') { const j = await jsonBody(req), s = c.settings;
    const name = String(j.name || '').trim(); if (name.length < 2 || name.length > 48) return json(res, { error: 'The name must be 2 to 48 characters.' }, 400); if (rude(name)) return json(res, { error: RUDE_MSG }, 400);
    for (const d of ['pd', 'fd', 'dot']) { if (!j.depts?.[d]) continue;   // with the server's own departments, the standard ones aren't sent (they stay saved)
      const n = String(j.depts?.[d]?.name || '').trim().slice(0, 40), sh = String(j.depts?.[d]?.short || '').trim().toUpperCase().slice(0, 6); if (!n || !sh) return json(res, { error: 'Every department needs a name and a short name.' }, 400); if (rude(n) || rude(sh)) return json(res, { error: RUDE_MSG }, 400);
      const raw = j.depts?.[d]?.units, units = [...new Set((Array.isArray(raw) ? raw : String(raw || '').split(',')).map(x => String(x).replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 20);
      if (units.some(x => x.length > 24)) return json(res, { error: 'Keep each unit name to 24 characters.' }, 400); if (units.some(x => rude(x))) return json(res, { error: RUDE_MSG }, 400);
      s.depts[d] = { name: n, short: sh, units }; }
    // the server's own departments (Premium): sent as a list, empty to go back to the standard ones; not sent, they stay as saved
    const sent = Array.isArray(j.divs), dv = divisions.clean(c, j.divs, rude); if (dv.rude) return json(res, { error: RUDE_MSG }, 400); if (dv.error) return json(res, { error: dv.error }, 400);
    // a team goes to a standard department (pd, fd, dot) or to none (''); with the server's own, to one of them (sent as its place in
    // the list, div:0, since new ones have no id yet) or to none
    const own = sent && dv.divs.length > 0, td = {};
    for (const [t, d] of Object.entries(j.teams || {})) { if (!(t in s.teams)) continue; const m = /^div:(\d)$/.exec(d || ''), x = own && m && dv.divs[+m[1]];
      if (x) { s.teams[t] = x.kind; td[t] = x.id; } else if (own) td[t] = '';   // '': on none of the server's own (not on the CAD)
      else if (['pd', 'fd', 'dot', ''].includes(d)) s.teams[t] = d; }
    if (sent) { s.divs = dv.divs; s.teamDiv = td; }
    communities.rename(c.id, name); communities.saveSettings(c.id, s); return json(res, { ok: true }); }
  if (rest === 'codes' && M === 'POST') { const j = await jsonBody(req);
    if (j.role !== 'member') return json(res, { error: 'Servers only have an invite code now.' }, 400);
    const r = j.generate && j.role === 'member' ? auth.newMemberCode(c.id) : auth.setCode(c.id, j.role, j.code); return r.error ? json(res, { error: r.error }, 400) : json(res, r); }
  if (rest === 'invites' && M === 'POST') { const code = invites.create(c.id, user.id); return json(res, { code, url: `${origin(req)}/join/${code}` }); }
  if (rest === 'invites/revoke' && M === 'POST') { invites.revoke(c.id, String((await jsonBody(req)).code || '')); return json(res, { ok: true }); }
  if (rest.startsWith('discord')) {
    const d = c.settings.discord || null;
    if (rest === 'discord' && M === 'GET') { if (!d) return json(res, { ready: discordlink.ready(), linked: null });
      const roles = await discordlink.roles(d.guild_id).catch(e => ({ error: e.message })); return json(res, { ready: discordlink.ready(), linked: d, roles: Array.isArray(roles) ? roles : null, missing: roles === null, error: roles && roles.error, cmds: discordbot.connected() ? { feature: features.on(c, 'discordcmds'), list: discordbot.COMMANDS.map(x => '/' + x.name) } : null }); }
    if (rest === 'discord/save' && M === 'POST') { if (!d) return json(res, { error: 'Connect a Discord server first.' }, 400);
      const j = await jsonBody(req), known = new Set(((await discordlink.roles(d.guild_id).catch(() => [])) || []).map(r => r.id)), out = {};
      for (const lvl of discordlink.LEVELS) out[lvl] = [...new Set((Array.isArray(j.roles?.[lvl]) ? j.roles[lvl] : []).map(String).filter(id => known.has(id)))].slice(0, 25);
      const names = new Map(((await discordlink.roles(d.guild_id).catch(() => [])) || []).map(r => [r.id, r.name])), locks = j.locks ? {} : d.locks;   // section locks (discordlink.locksFor)
      if (j.locks) for (const k of discordlink.sectionsFor(c)) { const ids = [...new Set((Array.isArray(j.locks[k]) ? j.locks[k] : []).map(String).filter(id => names.has(id)))].slice(0, 10); if (ids.length) locks[k] = ids.map(id => ({ id, name: names.get(id) })); }
      c.settings.discord = { ...d, roles: out, locks }; communities.saveSettings(c.id, c.settings); discordlink.forget(d.guild_id);
      if (j.locks) console.log(`discord locks: ${c.slug} ${Object.entries(locks).map(([k, v]) => k + '=' + v.length).join(' ') || 'none'} by ${user.roblox_name || user.name}`); return json(res, { ok: true, roles: out, locks }); }
    if (rest === 'discord/commands' && M === 'POST') { if (!d) return json(res, { error: 'Connect a Discord server first.' }, 400); if (!discordbot.connected()) return json(res, { error: 'Discord commands aren’t switched on for Oversite yet.' }, 400);
      const r = await addCommands(c); return json(res, r, r.error ? 400 : 200); }
    if (rest === 'discord/unlink' && M === 'POST') { delete c.settings.discord; communities.saveSettings(c.id, c.settings); if (d) discordlink.forget(d.guild_id); return json(res, { ok: true }); }
    return json(res, { error: 'Not found.' }, 404); }
  if (rest === 'members/role' && M === 'POST') { const j = await jsonBody(req), target = members.role(c.id, +j.userId);
    if (!['member', 'mod', 'admin', 'co_owner'].includes(j.role)) return json(res, { error: 'Unknown rank.' }, 400);
    const boss = user.id === c.owner_id, mine = boss ? 6 : ROLE_RANK[role];   // the server's creator outranks everyone, owner-code Owners included
    if (!target || +j.userId === user.id || +j.userId === c.owner_id || !(ROLE_RANK[target] < mine) || !(ROLE_RANK[j.role] < mine)) return json(res, { error: 'You can only change the rank of people below you, to a rank below yours.' }, 403);
    members.setRole(c.id, +j.userId, j.role); return json(res, { ok: true }); }
  if (rest === 'members/remove' && M === 'POST') { const j = await jsonBody(req), target = members.role(c.id, +j.userId);
    const boss = user.id === c.owner_id;
    if (!target || +j.userId === user.id || +j.userId === c.owner_id || !(boss || (target !== 'owner' && ROLE_RANK[target] < ROLE_RANK[role]))) return json(res, { error: 'That member cannot be removed.' }, 400);
    members.remove(c.id, +j.userId); return json(res, { ok: true }); }
  if (rest === 'delete' && M === 'POST') { if (!can(role, 'owner')) return json(res, { error: 'Only the owner can delete the community.' }, 403);
    if ((await jsonBody(req)).confirm !== c.slug) return json(res, { error: 'Type the address to confirm.' }, 400);
    if (premium.renews(c)) return json(res, { error: 'This server has a Premium subscription that renews. Cancel it under Premium, Manage billing, then delete the server.' }, 400);
    communities.remove(c.id); feeds.delete(c.id); try { replay.wipe(c.id); } catch (e) {} return json(res, { ok: true }); }
  return json(res, { error: 'Not found.' }, 404); };
const legacyKey = id => { if (existsSync(LEGACY_KEY) && !communities.all().some(c => c.erlc_key)) { try { const k = readFileSync(LEGACY_KEY, 'utf8').trim(); if (k) { communities.setKey(id, k); renameSync(LEGACY_KEY, LEGACY_KEY + '.migrated'); } } catch (e) {} } };   // the first server keeps the key the site already had
const origin = req => (process.env.PUBLIC_URL || `${(req.headers['x-forwarded-proto'] || 'http').split(',')[0]}://${req.headers.host}`).replace(/\/$/, '');

// ── bot API (Premium): a server's own Discord bot reads its CAD. Read-only, 60 requests a minute per key ──
const botHits = new Map();
// connected bots (app/bots.mjs): a server's own Discord bots read and change the CAD with their key, within the permissions
// the owner gave them in Settings → Bots. The single read-only Premium key from before still reads. Reference at /developers.
const botApi = async (req, res, rest) => { const M = req.method, key = String(req.headers.authorization || '').replace(/^(Bot|Bearer)\s+/i, '').trim();
  let c, bot; const old = premium.serverForBotKey(key);
  if (old) { if (!premium.isPremium(old)) return json(res, { error: 'This server\'s Premium has ended, so its bot key is paused.' }, 402); c = old; bot = { id: 'premium', name: 'Bot', scopes: ['read', 'lookup'] }; }
  else { const a = bots.auth(key); if (!a) return json(res, { error: 'Unknown key. Connect the bot in your server\'s Oversite settings, under Bots.' }, 401); ({ c, bot } = a);
    if (a.rank >= bots.max(premium.isPremium(c))) return json(res, { error: `This server's Premium has ended, so only its first ${bots.FREE_BOTS} of its own bots works. Oversite bots keep working.` }, 402); }
  if (c.suspended) return json(res, { error: 'This server is suspended.' }, 403);
  if (!features.on(c, 'bots')) return json(res, { error: 'This server has switched off connected bots.' }, 403);
  const now = Date.now(), h = (botHits.get(bot.id) || []).filter(t => now - t < 60000);
  if (h.length >= 120) return json(res, { error: 'Slow down: 120 requests a minute.' }, 429); h.push(now); botHits.set(bot.id, h);
  const qs = new URL(req.url, 'http://x').searchParams, J = M === 'POST' ? await jsonBody(req) : {}, ok = (o, st = 200) => json(res, o, st), bad = (e, st = 400) => json(res, { error: e }, st);
  const need = s => bots.can(bot, s) ? false : (json(res, { error: `This bot doesn't have the "${bots.SCOPES[s][0]}" permission. The server's owner can give it in Settings → Bots.`, permission: s }, 403), true);
  const off = k => features.on(c, k) ? false : (json(res, { error: `This server has switched this off: ${features.nameOf(k)}.` }, 403), true);
  const by = `${bot.name} (bot)`, f = feedFor(c), at = rest.split('/');
  // who a bot means: a Discord ID, a Roblox ID or a Roblox username; only people with an Oversite account can be matched
  const person = (o = {}) => { const did = String(o.discord_id || '').replace(/\D/g, ''), rid = String(o.roblox_id || '').replace(/\D/g, ''), rn = String(o.roblox_name || '').trim();
    return did ? users.byDiscord(did) : rid ? users.byRoblox(rid) : rn ? users.byRobloxName(rn) : null; };
  const who = u => u && { discord_id: u.discord_id || null, roblox_id: u.roblox_id ? String(u.roblox_id) : null, roblox_name: u.roblox_name || null, member: members.role(c.id, u.id) || null };
  if (rest === 'me' && M === 'GET') return ok({ bot: { name: bot.name, permissions: bot.scopes }, server: { name: c.name, slug: c.slug, cad: `${PUBLIC()}/${c.slug}` }, replay_radio: features.on(c, 'replay') && replay.cfg(c).radio });
  // what a dispatch bot heard and said on the radio, for Replay: taken only while the owner has it turned on
  if (rest === 'radio' && M === 'POST') { if (need('calls') || off('replay')) return; if (!replay.cfg(c).radio) return bad('This server doesn’t keep its radio in Replay.', 403); const r = replay.radio(c, J); return r.error ? bad(r.error) : ok(r); }
  // reading the server
  // the game as ER:LC answers /v2/server?Players=true&Vehicles=true&EmergencyCalls=true: players with their place, vehicles and calls,
  // the CAD's own (Civilian tab, AI view) included. For a bot with no ER:LC key of its own, like one on a public server the AI view reads
  if (rest === 'game' && M === 'GET') { if (need('read')) return; const f = feedFor(c), s = await f.snapshot(); let j = null;
    if (s.status === 200) try { j = JSON.parse(f.withExtra ? f.withExtra(s.body) : s.body); } catch (e) {}
    return ok({ live: s.status === 200 && !!j, ai_view: !!s.synth, game: j ? { Players: j.Players || [], Vehicles: j.Vehicles || [], EmergencyCalls: j.EmergencyCalls || [], CurrentPlayers: j.CurrentPlayers ?? (j.Players || []).length, MaxPlayers: j.MaxPlayers ?? null, Name: j.Name || c.name } : null }); }
  if (['server', 'players', 'calls', 'units', 'status', 'shifts'].includes(rest) && M === 'GET') { if (need('read')) return;
    if (rest === 'status') return ok({ units: police.statuses(c.id) });
    if (rest === 'shifts') { const days = Math.max(1, Math.min(30, +qs.get('days') || 7)), rid = String(qs.get('roblox_id') || '').replace(/\D/g, '');
      return ok({ days, shifts: career.forServer(c.id, Date.now() - days * 864e5, rid) }); }
    const v = await liveView(c);
    if (rest === 'server') return ok({ name: c.name, slug: c.slug, live: v.live, players: v.live ? v.players.length : null, max: v.max, calls: v.live ? v.calls.length : null, join_code: v.join || null, cad: `${PUBLIC()}/${c.slug}` });
    if (rest === 'calls') return ok({ live: v.live, calls: v.calls });
    if (rest === 'units') return ok({ live: v.live, departments: unitsView(c, v) });
    const P = v.players.map(p => { const [name, id] = String(p.Player || '').split(':'), u = bots.can(bot, 'people') && id ? users.byRoblox(id) : null;
      return { name, roblox_id: id || null, team: p.Team || '', department: (c.settings.teams || {})[p.Team] || null, callsign: p.Callsign || null, postal: p.Location?.PostalCode || null, street: p.Location?.StreetName || null, ...(bots.can(bot, 'people') ? { discord_id: u?.discord_id || null } : {}) }; });
    return ok({ live: v.live, players: P }); }
  // who is on an ankle monitor, where they were last seen and whether they are inside their area
  if (rest === 'monitors' && M === 'GET') { if (need('lookup') || off('monitors')) return; return ok({ monitors: monitors.monitors(c).map(({ zones, nogo, rid, ...m }) => ({ ...m, roblox_id: rid })) }); }
  // MDT duty shifts changed since a time (ms), deleted ones too; an Oversite bot linked for one department reads only that one
  if (rest === 'duty-shifts' && M === 'GET') { if (need('read')) return; return ok(duty.forBots(c, duty.DEPTS, qs.get('since'))); }   // every department's shifts
  if (rest === 'loa' && M === 'GET') { if (need('read')) return; return ok({ requests: staffhub.leaveForBots(c, qs.get('status')).map(({ dept, dept_name, ...l }) => ({ ...l, department: dept, department_name: dept_name, starts: isoDay(l.starts), ends: isoDay(l.ends) })) }); }
  // for a bot's own join check: whether this player has a character here, and whether the CAD's join check already runs (then the bot stays out)
  if (rest === 'join-check' && M === 'GET') { if (need('people')) return; const rid = String(qs.get('roblox_id') || '').replace(/\D/g, ''), u = rid ? users.byRoblox(rid) : null;
    return ok({ cad_join_check: !!(premium.isPremium(c) && features.on(c, 'staff') && features.on(c, 'st_joincheck') && joincheck.of(c).on), account: !!u,
      has_character: !!(u && chars.list(c.id, u.id).some(ch => chars.nameOf(ch))) }); }
  if (rest === 'people' && M === 'GET') { if (need('people')) return; const u = person(Object.fromEntries(qs)); if (!u) return bad('Nobody with that ID or name has an Oversite account.', 404); return ok({ person: who(u) }); }
  // police lookups
  if (rest === 'records' && M === 'GET') { if (need('lookup') || off('pd_records')) return; return ok({ records: police.list(c.id, { kind: ['warrant', 'citation', 'warning', 'arrest', 'bolo', 'stop'].includes(qs.get('kind')) ? qs.get('kind') : '', status: qs.get('status') === 'open' ? 'open' : '' }).slice(0, 100) }); }
  if (rest === 'penal' && M === 'GET') { if (need('lookup')) return; return ok({ currency: c.settings.currency || '$', charges: police.penalOf(c).map(([code, title, fine, jail, cls]) => ({ code, title, fine, jail, class: cls })) }); }
  if (rest === 'lookup' && M === 'GET') { if (need('lookup') || off('pd_lookup')) return; return ok(police.search(c.id, qs.get('q'))); }
  // one person's record, for a /search command: warrants first, then arrests, citations and warnings (free servers: the last 30 days, plus anything still open)
  if (rest === 'person' && M === 'GET') { if (need('lookup') || off('pd_lookup')) return; const o = Object.fromEntries(qs), u = o.discord_id ? person(o) : null;
    if (o.discord_id && !u?.roblox_id) return bad('Nobody with that Discord ID has a Roblox account linked on Oversite.', 404);
    const key = String(u?.roblox_id || o.roblox_id || o.roblox_name || o.name || '').trim(); if (!key) return bad('Send discord_id, roblox_id or roblox_name.');
    const r = await police.person(c.id, key, licenseOf); if (r.error) return bad(r.error, 404);
    const cut = premium.isPremium(c) ? 0 : Date.now() - premium.FREE_RECORD_DAYS * 864e5, open = x => x.status === 'Active' || x.status === 'Pending';
    const H = r.history.filter(x => x.kind !== 'stop' && (!cut || x.at >= cut || open(x))), warrants = H.filter(x => x.kind === 'warrant' && open(x)), n = k => H.filter(x => x.kind === k).length;
    const acct = r.person.rid ? users.byRoblox(r.person.rid) : null;
    // on a server with roleplay characters the person is a character: its name, and the player behind it
    return ok({ person: { roblox_name: r.person.name || null, roblox_id: r.person.rid || null, ...(bots.can(bot, 'people') ? { discord_id: acct?.discord_id || null } : {}), last_seen: r.person.last_seen || null,
        ...(r.person.character ? { character: true, name: r.person.name, player: r.person.player || null } : {}) },
      known: !!(r.person.last_seen || H.length), wanted: warrants.some(w => w.status === 'Active'), markers: (r.markers || []).map(m => ({ code: m.code, label: m.label, note: m.note || null, by: m.by, at: m.at })), warrants, bolos: r.flags.filter(x => x.kind === 'bolo'),
      counts: { arrests: n('arrest'), citations: n('citation'), warnings: n('warning'), warrants: n('warrant') }, records: H.slice(0, 50), vehicles: r.vehicles, license: r.license, ...(features.on(c, 'pd_licenses') ? { licenses: pdlic.of(c.id, r.person.rid, r.person.name) } : {}) }); }
  if (at[0] === 'plates' && at[1] && M === 'GET') { if (need('lookup') || off('pd_lookup')) return; const r = police.vehicle(c.id, decodeURIComponent(at[1])); return r.error ? bad(r.error, 404) : ok({ ...r, history: r.history.slice(0, 25) }); }
  // suspend, revoke or reinstate a license (app/pdlicense.mjs): { discord_id | roblox_id | roblox_name, license: driver | firearm, status: Suspended | Revoked | Valid, reason, days?, officer? }
  if (rest === 'licenses' && M === 'POST') { if (need('records') || off('pd_licenses')) return; const u = J.discord_id ? person({ discord_id: String(J.discord_id) }) : null;
    if (J.discord_id && !u?.roblox_id) return bad('Nobody with that Discord ID has a Roblox account linked on Oversite.', 404);
    let rid = String(u?.roblox_id || J.roblox_id || '').replace(/\D/g, ''), name = String(J.roblox_name || '').trim().slice(0, 40);
    // only someone seen in this server, so a misheard name never gets a license record of its own
    const seen = rid ? police.seenPerson(c.id, rid, '') : name ? police.seenPerson(c.id, '', name) : null; if (!seen) return bad(rid || name ? 'Nobody by that name has been seen in this server.' : 'Send discord_id, roblox_id or roblox_name.', rid || name ? 404 : 400);
    const st = { suspended: 'Suspended', revoked: 'Revoked', valid: 'Valid', reinstated: 'Valid' }[String(J.status || '').toLowerCase()] || J.status, j = { rid: seen.rid, name: seen.name, kind: J.license || 'driver', status: st, reason: J.reason, days: J.days };
    const who = J.officer ? `${String(J.officer).slice(0, 20)} via ${bot.name}`.slice(0, 40) : by, r = pdlic.set(c.id, who, j); if (r.error) return bad(r.error);
    licenseChanged(c, j, r.change); return ok({ ok: true, roblox_name: seen.name, roblox_id: seen.rid || null, change: r.change, licenses: r.licenses }); }
  if (at[0] === 'plates' && at[1] && M === 'POST') { if (need('vehicles')) return;
    if (J.reg != null && !['Valid', 'Expired', 'Suspended'].includes(J.reg)) return bad('reg is Valid, Expired or Suspended.'); if (J.ins != null && !['Active', 'Lapsed', 'None'].includes(J.ins)) return bad('ins is Active, Lapsed or None.'); const r = police.setVehicle(c.id, decodeURIComponent(at[1]), J); return r.error ? bad(r.error) : ok(r); }
  // changing things
  if (rest === 'calls' && M === 'POST') { if (need('calls')) return; const dept = ['pd', 'fd', 'dot'].includes(J.department) ? J.department : 'pd', where = String(J.location || '').trim(), text = String(J.details || '').trim();
    if (!where || !text) return bad('Send a location and details, like { "department": "pd", "location": "Postal 214", "details": "Shots fired" }.');
    const id = civ.autoCall(c, dept, where, `${text}`).lastInsertRowid; return ok({ ok: true, key: `CIV${id}@${Math.floor(_hdb.prepare('SELECT at FROM civ_calls WHERE id = ?').get(id).at / 1000)}` }); }   // the key the board gives it, from its stored time
  if (rest === 'calls/clear' && M === 'POST') { if (need('calls') || off('clearcall')) return; const r = clearCall(c, String(J.key || ''), by); return r.error ? bad(r.error) : ok(r); }
  // a unit put on a call by the bot (dispatch attached them on the radio): the first is the call's unit, the rest are extra units
  if (rest === 'calls/assign' && M === 'POST') { if (need('calls') || off('assign')) return; const k = String(J.key || ''); if (!/^[\w .:@#-]{1,120}$/.test(k)) return bad('Send the call\'s key, from GET calls.');
    const unit = String(await boardUnit(c, J.unit, J.roblox_name) || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40); if (!unit) return bad('Send the unit\'s callsign.');
    const stage = Math.max(0, Math.min(2, Math.round(+J.stage || 0))), dept = ['pd', 'fd', 'dot'].includes(J.department) ? J.department : '', was = callStates(c)[k] || {}, N = x => String(x || '').toLowerCase();
    let st; if (!was.unit || N(was.unit) === N(unit)) st = { unit, dept: dept || was.dept || '', stage, more: (was.more || []).filter(m => N(m.name) !== N(unit)), at: Date.now() };
    else st = { ...was, more: [...(was.more || []).filter(m => N(m.name) !== N(unit)), { name: unit, dept }].slice(0, 8), at: Date.now() };
    saveCallState(c, k, st, by, { self: true }); return ok({ ok: true, key: k, unit, stage: ['assigned', 'en route', 'on scene'][stage] }); }
  // a unit that tells dispatch it is on duty (or off) starts (or ends) its MDT duty shift: the person by Discord or Roblox, the
  // department the one sent, or the one their team in game is on
  if ((rest === 'duty/start' || rest === 'duty/end') && M === 'POST') { if (need('units')) return; const u = person({ discord_id: J.discord_id }) || person({ roblox_id: J.roblox_id, roblox_name: J.roblox_name }), role = u && members.role(c.id, u.id);
    if (!u || !role) return bad('Nobody on this server\'s CAD matches that person. They need to have joined the CAD with that Discord or Roblox account.');
    const was = duty.open(c, u), view = s => s && { id: s.id, department: s.dept, department_name: duty.deptName(c, s.dept), started: s.started, ended: s.ended ?? null };
    if (rest === 'duty/end') { if (!was) return ok({ ok: true, already: true, shift: null }); const r = duty.end(c, u); return r.error ? bad(r.error) : ok({ ok: true, shift: view(r.shift) }); }
    if (was) return ok({ ok: true, already: true, shift: view(was) });
    let dept = duty.DEPTS.includes(J.department) ? J.department : '';
    if (!dept) { let v = null; try { v = await liveView(c); } catch (e) {} const N = x => String(x || '').toLowerCase(), rn = N(u.roblox_name), rid = String(u.roblox_id || '');
      const p = (v?.players || []).find(p => { const [n, id] = String(p.Player || '').split(':'); return (rid && id === rid) || (rn && N(n) === rn); }); dept = (p && divisions.teams(c)[p.Team]) || ''; }
    if (!duty.DEPTS.includes(dept)) return bad('They are not on a department team in game, so there is no department to start a shift with.');
    if (!features.on(c, 'dept_' + dept)) return bad('That department is switched off.');
    const no = await lockedOutAll(c, u, role, dept); if (no) return bad(no);
    const r = duty.start(c, u, dept); return r.error ? bad(r.error) : ok({ ok: true, shift: view(r.shift) }); }
  if (rest === 'units/status' && M === 'POST') { if (need('units') || off('unitstatus')) return; const r = pickStatus(c, await boardUnit(c, J.unit, J.roblox_name), String(J.status || ''), by); return r.error ? bad(r.error + ` Codes: ${police.STATUS_CODES.join(', ')}.`) : ok(r); }
  if (rest === 'records' && M === 'POST') { if (need('records') || off('dept_pd')) return; const k = features.RECORD[String(J.kind || '')]; if (k && off(k)) return;
    const unknown = (Array.isArray(J.charges) ? J.charges : []).find(x => !(x && typeof x === 'object' && x.custom) && !police.chargeFor(x, police.penalOf(c))); if (unknown) return bad(`Unknown charge: ${JSON.stringify(unknown).slice(0, 60)}. Use a code like "T-101" from GET penal, or { "custom": "…", "fine": 0, "jail": 0 } for one that isn't listed.`);
    if (J.discord_id && !J.subject) { const u = person(J); if (u?.roblox_name) { J.subject = u.roblox_name; J.subject_rid = u.roblox_id; } }
    const r = police.create(c.id, { uid: 0, name: by, supervisor: false }, J, police.penalOf(c)); if (r.error) return bad(r.error);
    f.bcast('pdrec', JSON.stringify(r.record)); if (!(r.record.kind === 'warrant' && r.record.status === 'Pending')) recordEvent(c, r.record); return ok(r); }
  if (at[0] === 'records' && /^\d{1,9}$/.test(at[1] || '') && at[2] === 'act' && !at[3] && M === 'POST') { if (need('records') || off('dept_pd')) return; const a = String(J.action || '');
    if (!['serve', 'recall', 'clear'].includes(a)) return bad('action is "serve" or "recall" for a warrant, or "clear" for a BOLO. Warrants are approved by a supervisor in the MDT.');
    const r = police.act(c.id, { uid: 0, name: by, supervisor: false }, { id: +at[1], action: a }); if (r.error) return bad(r.error);
    f.bcast('pdrec', JSON.stringify({ ...r.record, _act: a, _by: by })); recordChanged(c, r.record, a, by); return ok(r); }
  if (rest === 'bank' && (M === 'GET' || M === 'POST')) { if (need('bank') || off('civ')) return; if (!civ.conf(c).on) return bad('This server\'s economy is off.', 403);
    const u = person(M === 'GET' ? Object.fromEntries(qs) : J); if (!u) return bad('Nobody with that ID or name has an Oversite account.', 404);
    if (M === 'GET') { const a = civ.ensure(c, u.id); return ok({ person: who(u), balance: a.balance }); }
    const amount = Math.round(+J.amount); if (!Number.isFinite(amount) || !amount || Math.abs(amount) > 1e7) return bad('Send an amount, like 500 to pay or -200 to charge.');
    civ.ensure(c, u.id); const r = civ.move(c.id, u.id, amount, amount > 0 ? 'grant' : 'charge', String(J.memo || '').slice(0, 80) || by, !!J.force); return r.error ? bad(r.error) : ok({ ok: true, person: who(u), balance: r.balance }); }
  // fines (app/fines.mjs), for an economy the server runs itself: what someone owes, and marking fines paid once the bot took the money
  if (at[0] === 'fines') { if (need('fines') || off('dept_pd')) return;
    if (!at[1] && M === 'GET') { const o = Object.fromEntries(qs), u = o.discord_id ? person({ discord_id: o.discord_id }) : null; if (o.discord_id && !u?.roblox_id) return bad('Nobody with that Discord ID has a Roblox account linked on Oversite.', 404);
      const rid = String(u?.roblox_id || o.roblox_id || '').replace(/\D/g, ''), name = String(o.roblox_name || '').trim(); if (!rid && !name) return bad('Send discord_id, roblox_id or roblox_name.');
      const status = ['unpaid', 'paid', 'all'].includes(o.status) ? o.status : 'unpaid', r = fines.list(c.id, { rid, name: rid ? '' : name, status, limit: o.limit });
      return ok({ person: { roblox_id: rid || r.fines[0]?.roblox_id || null, roblox_name: u?.roblox_name || r.fines[0]?.subject || name || null, ...(u && bots.can(bot, 'people') ? { discord_id: u.discord_id || null } : {}) }, status, owed: r.owed, fines: r.fines }); }
    if (at[1] === 'pay-all' && !at[2] && M === 'POST') { const u = J.discord_id ? person({ discord_id: String(J.discord_id) }) : null; if (J.discord_id && !u?.roblox_id) return bad('Nobody with that Discord ID has a Roblox account linked on Oversite.', 404);
      const rid = String(u?.roblox_id || J.roblox_id || '').replace(/\D/g, ''), name = String(J.roblox_name || '').trim(); if (!rid && !name) return bad('Send discord_id, roblox_id or roblox_name.');
      const L = fines.list(c.id, { rid, name: rid ? '' : name, status: 'unpaid', limit: 200 }).fines, done = L.map(x => fines.setPaid(c, x.id, true, J.by ? `${String(J.by).slice(0, 30)} via ${bot.name}` : by, J.note)).filter(r => r.ok).map(r => r.fine);
      return ok({ ok: true, paid: done.length, total: done.reduce((s, x) => s + x.amount, 0), fines: done }); }
    if (/^\d{1,9}$/.test(at[1] || '') && !at[2] && M === 'GET') { const x = fines.get(c.id, at[1]); return x ? ok({ fine: x }) : bad('No citation or arrest with a fine has that id.', 404); }
    if (/^\d{1,9}$/.test(at[1] || '') && ['pay', 'unpay'].includes(at[2]) && !at[3] && M === 'POST') { const r = fines.setPaid(c, at[1], at[2] === 'pay', J.by ? `${String(J.by).slice(0, 30)} via ${bot.name}` : by, J.note);
      return r.error ? json(res, { error: r.error, ...(r.fine ? { fine: r.fine } : {}) }, r.status || 400) : ok(r); }
    return bad('Not found.', 404); }
  if (rest === 'alerts' && M === 'POST') { if (need('alerts')) return; const depts = (Array.isArray(J.departments) ? J.departments : ['all']).filter(d => ['pd', 'fd', 'dot', 'all'].includes(d)); const title = String(J.title || '').trim().slice(0, 80), text = String(J.text || '').trim().slice(0, 300);
    if (!title && !text) return bad('Send a title or text.'); f.bcast('autoalert', JSON.stringify({ depts: depts.length ? depts : ['all'], title: title || bot.name, text })); return ok({ ok: true }); }
  if (rest === 'commands' && M === 'POST') { if (need('game')) return; const cmd = String(J.command || '').trim(); if (!/^:[a-z]/i.test(cmd) || cmd.length > 200) return bad('Send an ER:LC command, like { "command": ":h Server restart in 5 minutes" }.');
    if (!communities.key(c.id)) return bad('This server has no ER:LC key connected.', 409); const r = await staff.commandAs(c, communities.key(c.id), cmd, by); return r?.ok === false ? bad(r.message || 'ER:LC refused the command.', 502) : ok({ ok: true }); }
  return bad('Not found. See the list at ' + PUBLIC() + '/developers', 404); };
// custom license (Premium): the card's title, color and seal
const saveLicenseStyle = (c, j) => { if (!premium.isPremium(c)) return { error: 'A custom license comes with Premium.' };
  const title = String(j.title || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 22), color = /^#[0-9a-fA-F]{6}$/.test(j.color || '') ? j.color : '#38542A';
  const s = communities.byId(c.id).settings; s.licenseStyle = j.reset ? null : { title: title || c.name.slice(0, 22), color, seal: j.seal === 'icon' ? 'icon' : 'default' }; communities.saveSettings(c.id, s);
  return { ok: true, license: s.licenseStyle }; };

const globalApi = async (req, res, rest) => {
  // Stripe tells us about payments here; the signature is checked against the raw body
  if (rest === 'stripe/webhook' && req.method === 'POST') { const raw = await body(req, 5e5); let r; try { r = await premium.webhook(raw, req.headers['stripe-signature']); if (r?.error) alerts.send('stripe', 'A Stripe webhook was turned away', `${r.error} If payments are going through, check the webhook signing secret on /admin.`, 'warn'); } catch (e) { console.log('stripe webhook:', e.message); alerts.send('stripe', 'A Stripe webhook failed', e.message, 'crit'); return json(res, { error: 'Try again.' }, 500); }
    return json(res, r, r.status || 200); }
  // the Oversite bot's slash commands: Discord signs each one, and anything unsigned is turned away
  if (rest === 'discord/interactions' && req.method === 'POST') { const raw = await body(req, 1e5);
    if (!await discordbot.signed(raw, String(req.headers['x-signature-ed25519'] || ''), String(req.headers['x-signature-timestamp'] || ''))) return json(res, { error: 'Bad signature.' }, 401);
    let x; try { x = JSON.parse(raw); } catch (e) { return json(res, { error: 'Bad request.' }, 400); } return json(res, await discordbot.handle(x)); }
  // opened inside Discord: sign in with the code Discord's window gave, then say which CAD belongs to this Discord and whether they have bots
  if (rest === 'activity/login' && req.method === 'POST') { if (!activity.fromDiscord(req) || req.headers['x-oversite'] !== '1') return json(res, { error: 'Open Oversite from Discord.' }, 400);
    const j = await jsonBody(req), did = String(j.guild || ''), app = activity.appOf(req); let tok, user; try { tok = await auth.discordCode(String(j.code || ''), app?.id, String(j.verifier || '').slice(0, 128)); user = await auth.discordUser(tok); } catch (e) { return json(res, { error: /^(Discord|Could)/.test(e.message) ? e.message : 'Discord did not answer. Try again in a moment.' }, 400); }
    const [shop] = await Promise.all([activity.shopSession(tok), discordlink.autoJoin(user, did).catch(() => 0)]); supporter.retry(user.id);
    const c = /^\d{15,21}$/.test(did) && communities.withDiscord().find(x => !x.suspended && String(x.settings.discord?.guild_id) === did), servers = user.suspended ? [] : communities.forUser(user.id).filter(x => !communities.byId(x.id)?.suspended).map(x => ({ slug: x.slug, name: x.name }));
    return json(res, { token: tok, shop, servers, here: c ? { slug: c.slug, name: c.name } : null, tab: shop.tab === 'bots' ? 'bots' : discordbot.wants(user.discord_id) }, 200, { 'set-cookie': [auth.signIn(req, user.id), activity.cookie('ov_act', '1', 30 * 86400)] }); }
  // a Premium server's own Discord bot reads its CAD with the key from Settings: Authorization: Bot <key>
  if (rest.startsWith('bot/v1/')) return botApi(req, res, rest.slice(7));
  const user = auth.currentUser(req); if (rest === 'explore' && req.method === 'GET') return json(res, { servers: profile.directory(user) });   // Explore's live refresh: open to everyone
  if (!user) return json(res, { error: 'Sign in first.' }, 401);
  // the verification page; anyone else gets a plain not-found
  if (rest === 'me/ping') return json(res, { ok: true });   // open pages check in; a suspended account gets 403 before this and reloads
  // the phone app's notifications (app/push.mjs)
  if (rest === 'push' && req.method === 'GET') return json(res, push.info(user.id));
  if (rest.startsWith('push/') && req.method === 'POST') { if (req.headers['x-oversite'] !== '1' || !sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req);
    if (rest === 'push/on') { const r = push.subscribe(user.id, j.sub, j.device); return json(res, r, r.error ? 400 : 200); } if (rest === 'push/off') return json(res, push.unsubscribe(user.id, j.endpoint)); if (rest === 'push/prefs') return json(res, push.setPrefs(user.id, j));
    if (rest === 'push/test') { if (auth.limited(req, 'pushtest', 6, 60000)) return json(res, { error: 'Wait a minute before testing again.' }, 429); const n = await push.test(user.id); return json(res, n ? { ok: true } : { error: 'The notification didn’t go out. Turn notifications off and on again.' }, n ? 200 : 400); } }
  // your Liberty County license for the MDT card reader
  // Premium for your own account: buy it, manage it, see what it boosts
  if (rest === 'me/premium' && req.method === 'GET') return json(res, premium.userInfo(user));
  if ((rest === 'me/premium/checkout' || rest === 'me/premium/portal') && req.method === 'POST') { if (req.headers['x-oversite'] !== '1' || !sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); if (!user.roblox_id) return json(res, { error: 'Link your Roblox account first.' }, 403);
    try { const r = rest.endsWith('checkout') ? await premium.checkoutUser(user, String((await jsonBody(req)).plan || ''), origin(req)) : await premium.portalUser(user, origin(req)); return json(res, r, r.error ? 400 : 200); }
    catch (e) { console.log(`premium account ${rest}: ${user.roblox_name}: ${e.message}`); return json(res, { error: 'Payments could not be reached. Try again in a minute.' }, 502); } }
  // your own MDT setup (Premium): sounds, the tablet's look, the map style; every server's CAD uses it
  if (rest === 'me/beta' && req.method === 'POST') { if (req.headers['x-oversite'] !== '1' || !sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400);
    if (!premium.userInfo(user).on) return json(res, { error: 'Early access comes with Premium.' }, 403); premium.setBeta(user.id, !!(await jsonBody(req)).on); return json(res, { ok: true, on: premium.betaOn(user.id) }); }
  if (rest === 'me/mdt' && req.method === 'GET') return json(res, { premium: premium.userInfo(user).on, setup: mdtprefs.get(user.id), defaults: mdtprefs.DEFAULTS });
  // their own sound file for the call alert or the panic alarm (Premium, like the rest of the setup); it plays only for them
  if ((rest === 'me/mdt/sound' || rest === 'me/mdt/sound/remove') && req.method === 'POST') { if (req.headers['x-oversite'] !== '1' || !sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400);
    if (!premium.userInfo(user).on) return json(res, { error: 'Your own sounds come with Premium.' }, 403);
    if (rest.endsWith('/remove')) { const r = mdtprefs.removeSound(user.id, String((await jsonBody(req)).kind || '')); return json(res, r, r.error ? 400 : 200); }
    if (auth.limited(req, 'mdtsound', 10, 60000)) return json(res, { error: 'Too many uploads. Wait a minute.' }, 429);
    let j = {}; try { j = JSON.parse(await body(req, 1.5e6) || '{}'); } catch (e) {}
    if (!j.data) return json(res, { error: 'That sound is over 1 MB. Use a shorter clip.' }, 400);
    const r = mdtprefs.saveSound(user.id, String(j.kind || ''), j.data, j.name); return json(res, r, r.error ? 400 : 200); }
  const soundKind = /^me\/sound\/(call|panic)$/.exec(rest)?.[1];
  if (soundKind && req.method === 'GET') { const f = mdtprefs.sound(user.id, soundKind), v = new URL(req.url, 'http://x').searchParams.get('v');
    if (!f) { res.writeHead(404, { 'cache-control': 'no-store' }); return res.end(); }
    res.writeHead(200, { 'content-type': f.mime, 'content-length': f.data.length, 'x-content-type-options': 'nosniff',
      'cache-control': v === String(f.updated) ? 'private, max-age=31536000, immutable' : 'private, no-cache' }); return res.end(f.data); }
  if (rest === 'me/mdt' && req.method === 'POST') { if (req.headers['x-oversite'] !== '1' || !sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400);
    if (!premium.userInfo(user).on) return json(res, { error: 'Your own MDT setup comes with Premium.' }, 403); return json(res, { ok: true, setup: mdtprefs.save(user.id, await jsonBody(req)) }); }
  if (rest === 'me/license' && req.method === 'GET') return json(res, await licenseOf(user, premium.userInfo(user).on));
  if (rest === 'me/license' && req.method === 'POST') { if (req.headers['x-oversite'] !== '1' || !sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); if (!user.roblox_id) return json(res, { error: 'Link your Roblox account first.' }, 403);
    return json(res, await saveLicense(user, await jsonBody(req), premium.userInfo(user).on)); }
  if (rest.startsWith('admin/') && !isSiteMod(user)) return json(res, { error: 'Not found.' }, 404);
  // payments, the ER:LC application, Premium grants and moderator access: site admins only
  if (/^admin\/(erlc-app|premium|stripe|mod|supporter|beta-note|alerts|backup|discordcmds)$/.test(rest) && !isSiteAdmin(user)) return json(res, { error: 'Only Oversite\'s owners can do that.' }, 403);
  if (rest === 'admin/mod' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req), u = users.byId(Number(j.id)); if (!u) return json(res, { error: 'No such person.' }, 404);
    if (isSiteAdmin(u)) return json(res, { error: 'That person is a site admin already.' }, 400); users.setSiteMod(u.id, !!j.on);
    console.log(`moderation: ${user.roblox_name || user.name} ${j.on ? 'made' : 'removed'} ${u.roblox_name || u.id} ${j.on ? 'a moderator' : 'as moderator'}`); return json(res, { ok: true, on: !!j.on }); }
  if (rest === 'admin/people' && req.method === 'GET') return json(res, { people: users.search(new URL(req.url, 'http://x').searchParams.get('q')) });   // read-only: the server browser's live refresh
  if (req.headers['x-oversite'] !== '1') return json(res, { error: 'Bad request.' }, 400);
  // Oversite's ER:LC application (needed to serve more than one server): its Global API Key, sealed, and its App ID; then a live check
  if (rest === 'admin/erlc-app' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req);
    const k = String(j.key || '').trim(), id = String(j.appId || '').trim();
    if (id && !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return json(res, { error: 'Paste the Client ID shown on your app\'s page on the ER:LC dashboard.' }, 400);
    if (k && (k.length < 16 || k.length > 400 || /\s/.test(k))) return json(res, { error: 'That does not look like a Global API Key. Copy it again from the ER:LC dashboard.' }, 400);
    if (k) siteSettings.set('erlc_app_key', seal(k)); if (id) siteSettings.set('erlc_app_id', id); if (j.clear) { siteSettings.set('erlc_app_key', ''); siteSettings.set('erlc_app_id', ''); } appKeyChanged();
    console.log(`erlc app: ${user.discord_id} ${j.clear ? 'cleared' : 'updated'} the application settings`);
    return json(res, await erlcAppStatus(true)); }
  if (rest === 'admin/erlc-app' && req.method === 'GET') return json(res, await erlcAppStatus(true));
  // Premium by hand: days (30, 90, 365), forever, or off
  if (rest === 'admin/premium' && req.method === 'POST' && (req._body = await jsonBody(req)).user) { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = req._body, u = users.byId(Number(j.user)); if (!u) return json(res, { error: 'No such person.' }, 404);
    const until = premium.setUserUntil(u.id, j.off ? 0 : j.forever ? 4102444800000 : Number(j.until) || 0);
    console.log(`premium: person ${u.roblox_name || u.id} ${until ? 'has Premium until ' + new Date(until).toISOString().slice(0, 10) : 'turned off'} by ${user.roblox_name || user.name}`); return json(res, { ok: true, until }); }
  if (rest === 'admin/premium' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = req._body || await jsonBody(req), c = communities.byId(Number(j.id)); if (!c) return json(res, { error: 'No such server.' }, 404);
    if (j.off) premium.revoke(c.id); else if (j.until || j.forever) premium.setUntil(c.id, j.forever ? 4102444800000 : Number(j.until), user.roblox_name || user.name); else premium.grant(c.id, Math.min(3650, Math.max(1, Number(j.days) || 30)), user.roblox_name || user.name);
    console.log(`premium: ${c.slug} ${j.off ? 'turned off' : j.forever ? 'granted forever' : j.until ? 'granted until ' + new Date(+j.until).toISOString().slice(0, 10) : 'granted ' + j.days + ' days'} by ${user.roblox_name || user.name}`); return json(res, { ok: true, premium: premium.info(c) }); }
  // the AI key for the AI view (app/vision.mjs), sealed like the Stripe key: from Anthropic's console, it starts with sk-ant-
  if (rest === 'admin/ai' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req), k = String(j.key || '').trim();
    if (k && !vision.KEY_RE.test(k)) return json(res, { error: 'That isn’t an Anthropic API key. It starts with sk-ant-.' }, 400);
    if (k) { const chk = await vision.check(k); if (chk.error) return json(res, chk, 400); }
    if (k) siteSettings.set('anthropic_key', seal(k)); if (j.clear) siteSettings.set('anthropic_key', ''); console.log(`ai: key ${j.clear ? 'cleared' : 'updated'} by ${user.roblox_name || user.name}`); return json(res, vision.status()); }
  // Stripe keys for selling Premium, sealed like the ER:LC key
  // Oversite's own Discord: which server and role Premium people get (the Supporter role), and the invite link shown to them
  if (rest === 'admin/supporter' && req.method === 'GET') return json(res, await supporter.status(String(new URL(req.url, 'http://x').searchParams.get('guild') || '').replace(/\D/g, '')));
  if (rest === 'admin/supporter' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const r = await supporter.configure(await jsonBody(req)); return json(res, r.error ? r : await supporter.status(), r.error ? 400 : 200); }
  if (rest === 'admin/beta-note' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const n = String((await jsonBody(req)).note || '').trim().slice(0, 300); siteSettings.set('beta_note', n); return json(res, { ok: true, note: n }); }
  if (rest === 'admin/stripe' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req), k = String(j.key || '').trim(), w = String(j.whsec || '').trim();
    if (k && !/^(sk|rk)_(live|test)_[A-Za-z0-9]{10,200}$/.test(k)) return json(res, { error: 'That is not a Stripe secret key. It starts with sk_live_ or sk_test_.' }, 400);
    if (w && !/^whsec_[A-Za-z0-9]{10,200}$/.test(w)) return json(res, { error: 'That is not a webhook signing secret. It starts with whsec_.' }, 400);
    if (k) siteSettings.set('stripe_key', seal(k)); if (w) siteSettings.set('stripe_whsec', seal(w)); if (j.clear) { siteSettings.set('stripe_key', ''); siteSettings.set('stripe_whsec', ''); }
    if (j.clear) siteSettings.set('stripe_portal', '');
    console.log(`stripe: keys ${j.clear ? 'cleared' : 'updated'} by ${user.roblox_name || user.name}`);
    if (k && !w) { try { const r = await premium.setupStripe(origin(req), seal); console.log('stripe: webhook and billing page set up'); return json(res, { ...r, check: 'Saved. Oversite set up its webhook and billing page in Stripe. Premium payments are on.' }); }   // only the key: finish the rest automatically
      catch (e) { console.log('stripe setup:', e.message); return json(res, { ...premium.stripeStatus(), error: undefined, check: 'Key saved, but Stripe said: ' + e.message }); } }
    return json(res, premium.stripeStatus()); }
  // alerts and backups: the Discord webhook alerts go to, a test message, the off-site copy, and a backup now
  if (rest === 'admin/alerts' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req), u = String(j.hook || '').trim();
    if (u && !alerts.okHook(u)) return json(res, { error: 'That isn’t a Discord webhook link. In Discord: channel settings, Integrations, Webhooks, Copy Webhook URL.' }, 400);
    if (u) alerts.setHook(u); if (j.clear) alerts.setHook(''); if (j.offsite != null) backup.setOffsite(!!j.offsite);
    if (u || j.test) { const r = await alerts.send('test', 'Oversite alerts are on', `Set up by ${user.roblox_name || user.name}. Problems that need a person will show up here.`, 'info', true); if (r.error) return json(res, { ...alertsInfo(), error: r.error }, 400); }
    console.log(`alerts: ${j.clear ? 'webhook cleared' : u ? 'webhook set' : 'settings changed'} by ${user.roblox_name || user.name}`); return json(res, alertsInfo()); }
  // the Oversite bot's slash commands: where the Discord application sends them, and pointing it at Oversite (or back)
  if (rest === 'admin/discordcmds' && req.method === 'GET') return json(res, await discordCmdsInfo());
  if (rest === 'admin/discordcmds' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req);
    const r = j.off ? await discordbot.disconnect(interactionsUrl()) : await discordbot.connect(interactionsUrl());
    console.log(`discord commands: ${j.off ? 'disconnected' : 'connected'} by ${user.roblox_name || user.name}${r.error ? ' (failed: ' + r.error + ')' : ''}`);
    if (!r.error && !j.off) addCommandsEverywhere(); return json(res, { ...(await discordCmdsInfo()), error: r.error, note: r.note || undefined }, r.error ? 400 : 200); }
  if (rest === 'admin/backup' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const r = await backup.run('by hand'); return json(res, { ...alertsInfo(), ...r }, r.error ? 500 : 200); }
  if (rest === 'admin/support' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); support.close(Number((await jsonBody(req)).id)); return json(res, { tickets: support.open() }); }
  if (rest === 'admin/verify' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req), id = Number(j.id);
    const n = j.kind === 'server' ? communities.setVerified(id, !!j.on) : j.kind === 'user' ? users.setVerified(id, !!j.on) : 0;
    if (!n) return json(res, { error: 'Not found.' }, 404); console.log(`verify: ${user.discord_id} set ${j.kind} ${id} ${j.on ? 'on' : 'off'}`); return json(res, { ok: true }); }
  // join a server's CAD straight from Explore, when its owner allows open joining
  if (rest === 'explore/join' && req.method === 'POST') { if (!user.roblox_name) return json(res, { error: 'Link your Roblox account to join a server.' }, 403);
    const c = visible((await jsonBody(req)).slug); if (!c) return json(res, { error: 'That server is not listed.' }, 404);
    if (!members.role(c.id, user.id)) { if (!c.settings.profile?.open_join) return json(res, { error: 'This server takes new members with its invite code. Ask them for it, or join their Discord.' }, 403); members.add(c.id, user.id, 'member'); }
    return json(res, { ok: true, next: `/${c.slug}` }); }
  if (rest === 'reviews' && req.method === 'POST') { if (!user.roblox_name) return json(res, { error: 'Link your Roblox account to write a review.' }, 403);
    const j = await jsonBody(req), c = visible(j.slug); if (!c) return json(res, { error: 'That server is not listed.' }, 404);
    if (runsServer(c.id, user.id)) return json(res, { error: 'You can\'t review a server you run.' }, 403);
    const rating = Number(j.rating), body = String(j.body || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json(res, { error: 'Pick a star rating from 1 to 5.' }, 400);
    if (body.length < 10) return json(res, { error: 'Write at least a sentence about the server.' }, 400);
    if (body.length > 600) return json(res, { error: 'Keep the review to 600 characters.' }, 400);
    if (rude(body)) return json(res, { error: 'Your review has a word that isn\'t allowed on Oversite. Please change it.' }, 400);
    if (!reviews.mine(c.id, user.id) && reviews.newToday(user.id) >= 5) return json(res, { error: 'You have written a lot of reviews today. Please try again tomorrow.' }, 429);
    reviews.save(c.id, user.id, rating, body); return json(res, { ok: true, list: reviewList(c.id) }); }
  if (rest === 'reviews/delete' && req.method === 'POST') { const r = reviews.byId(Number((await jsonBody(req)).id)); if (!r) return json(res, { error: 'That review is already gone.' }, 404);
    if (r.user_id !== user.id && !isSiteMod(user)) return json(res, { error: 'You can only delete your own review.' }, 403);
    reviews.remove(r.id); reports.resolveReview(r.id, 'removed'); if (r.user_id !== user.id) console.log(`moderation: ${user.discord_id} removed review ${r.id} on server ${r.community_id}`);
    return json(res, { ok: true, list: reviewList(r.community_id) }); }
  if (rest === 'reviews/reply' && req.method === 'POST') { const j = await jsonBody(req), r = reviews.byId(Number(j.id)); if (!r) return json(res, { error: 'That review is gone.' }, 404);
    if (!runsServer(r.community_id, user.id)) return json(res, { error: 'Only the owner and co-owners can reply.' }, 403);
    const text = String(j.reply || '').replace(/\r/g, '').trim(); if (text.length > 400) return json(res, { error: 'Keep the reply to 400 characters.' }, 400);
    if (rude(text)) return json(res, { error: RUDE_MSG }, 400);
    reviews.reply(r.id, text, user.id); return json(res, { ok: true, list: reviewList(r.community_id) }); }
  if (rest === 'reviews/report' && req.method === 'POST') { if (!user.roblox_name) return json(res, { error: 'Link your Roblox account to report a review.' }, 403);
    const r = reviews.byId(Number((await jsonBody(req)).id)); if (!r) return json(res, { error: 'That review is gone.' }, 404); if (r.user_id === user.id) return json(res, { error: 'That is your own review.' }, 400);
    if (reports.sameReview(user.id, r.id)) return json(res, { error: 'You already reported this review. Thanks, we have it.' }, 429);
    if (reports.byUserSince(user.id, Date.now() - 864e5) >= 10) return json(res, { error: 'You have sent a lot of reports today. Please try again tomorrow.' }, 429);
    reports.add(r.community_id, user.id, 'review', '', r.id); return json(res, { ok: true }); }
  if (rest === 'admin/review' && req.method === 'POST') { if (!isSiteMod(user) || !sameOrigin(req)) return json(res, { error: 'Not found.' }, 404); const id = Number((await jsonBody(req)).id);
    reviews.remove(id); reports.resolveReview(id, 'removed'); console.log(`moderation: ${user.discord_id} removed review ${id}`); return json(res, { ok: true, servers: communities.overview(), reports: reports.open() }); }
  if (rest === 'explore/report' && req.method === 'POST') { if (!user.roblox_name) return json(res, { error: 'Link your Roblox account to report a server.' }, 403);
    const j = await jsonBody(req), c = communities.bySlug(String(j.slug || '')), reason = String(j.reason || ''), details = String(j.details || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (!c || c.settings.profile?.unlisted) return json(res, { error: 'That server is not listed.' }, 404);
    if (!REPORT_REASONS[reason]) return json(res, { error: 'Pick a reason.' }, 400);
    if (reason === 'other' && details.length < 4) return json(res, { error: 'Tell us what is wrong.' }, 400);
    const day = Date.now() - 864e5; if (reports.sameSince(user.id, c.id, day)) return json(res, { error: 'You already reported this server today. Thanks, we have it.' }, 429);
    if (reports.byUserSince(user.id, day) >= 10) return json(res, { error: 'You have sent a lot of reports today. Please try again tomorrow.' }, 429);
    reports.add(c.id, user.id, reason, details); return json(res, { ok: true }); }
  if (rest === 'admin/server' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req), c = communities.byId(Number(j.id)); if (!c) return json(res, { error: 'Not found.' }, 404);
    const act = String(j.action || '');
    if (act === 'hide' || act === 'show') { communities.setFlag(c.id, 'hidden', act === 'hide'); if (act === 'hide') reports.resolveFor(c.id, 'hidden'); }
    else if (act === 'suspend' || act === 'unsuspend') { communities.setFlag(c.id, 'suspended', act === 'suspend'); if (act === 'suspend') { reports.resolveFor(c.id, 'suspended'); feeds.get(c.id)?.kick(); } }
    else if (act === 'reset_icon') profile.clearIcon(c);
    else if (act === 'clear_photos') profile.clearPhotos(c);
    else if (act === 'clear_license_art') clearArt(c);
    else if (act === 'clear_bio') profile.clearBio(c);
    else return json(res, { error: 'Unknown action.' }, 400);
    console.log(`moderation: ${user.discord_id} ${act} server ${c.id} (${c.slug})`); return json(res, { ok: true, servers: communities.overview(), reports: reports.open() }); }
  if (rest === 'admin/person' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req), act = String(j.action || ''), id = Number(j.id);
    if (act !== 'suspend' && act !== 'unsuspend') return json(res, { error: 'Unknown action.' }, 400);
    const target = users.byId(id); if (!target) return json(res, { error: 'Not found.' }, 404); if (isSiteMod(target) && !isSiteAdmin(user)) return json(res, { error: 'Only a site admin can suspend a moderator.' }, 403); if (isSiteAdmin(target)) return json(res, { error: 'You can\'t suspend a site admin.' }, 400);
    users.setSuspended(id, act === 'suspend'); if (act === 'suspend') for (const fd of feeds.values()) fd.kick(id);   // their open CADs reload into the suspension at once
    console.log(`moderation: ${user.discord_id} ${act} person ${id} (${target.roblox_name || target.name})`); return json(res, { ok: true }); }
  if (rest === 'admin/report' && req.method === 'POST') { if (!sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400); const j = await jsonBody(req);
    if (!reports.resolve(Number(j.id), 'dismissed')) return json(res, { error: 'That report is already closed.' }, 404); return json(res, { ok: true, servers: communities.overview(), reports: reports.open() }); }
  if (rest === 'explore/vote' && req.method === 'POST') { if (!user.roblox_name) return json(res, { error: 'Link your Roblox account to vote.' }, 403); const r = profile.vote(user, (await jsonBody(req)).slug); return json(res, r, r.error ? 429 : 200); }
  if (rest === 'communities' && req.method === 'POST') { const j = await jsonBody(req), name = String(j.name || '').trim(), slug = String(j.slug || '').trim().toLowerCase();
    if (name.length < 2 || name.length > 48) return json(res, { error: 'The name must be 2 to 48 characters.' }, 400);
    if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/.test(slug) || slug.includes('--')) return json(res, { error: 'The address must be 3 to 32 lowercase letters, numbers or single dashes.' }, 400);
    if (RESERVED.has(slug) || communities.bySlug(slug)) return json(res, { error: 'That address is taken. Try another.' }, 409);
    if (communities.forUser(user.id).filter(c => c.role === 'owner').length >= 10) return json(res, { error: 'You can own up to 10 communities.' }, 400);
    const r = auth.createServer(req, user, { name, slug, inviteCode: j.inviteCode ?? j.ownerCode }, RESERVED); if (r.error) return json(res, { error: r.error }, 400); legacyKey(r.id); requireDiscord(r.id); return json(res, { slug, next: nextAfterCreate(slug) }); }
  if (rest === 'roblox/start' && req.method === 'POST') { const r = await auth.robloxStart(user, (await jsonBody(req)).username); return r.error ? json(res, { error: r.error }, 400) : json(res, r); }
  if (rest === 'roblox/verify' && req.method === 'POST') { const r = await auth.robloxVerify(user); if (r.error) return json(res, { error: r.error }, 400); return json(res, r, 200, r.mergedInto ? { 'set-cookie': auth.signIn(req, r.mergedInto) } : {}); }
  if (rest === 'roblox/cancel' && req.method === 'POST') { roblox.clear(user.id); return json(res, { ok: true }); }
  if (rest === 'account/career-public' && req.method === 'POST') { const r = player.setHidden(user, !(await jsonBody(req)).show); return json(res, r, r.error ? 400 : 200); }
  if (rest === 'roblox/unlink' && req.method === 'POST') { auth.robloxUnlink(user); return json(res, { ok: true }); }
  if (rest === 'leave' && req.method === 'POST') { const c = communities.bySlug(String((await jsonBody(req)).slug || '')), role = c && members.role(c.id, user.id);
    if (!role) return json(res, { error: 'You are not in that server.' }, 400); if (role === 'owner') return json(res, { error: 'Owners cannot leave their own server.' }, 400);
    members.remove(c.id, user.id); return json(res, { ok: true }); }
  return json(res, { error: 'Not found.' }, 404); };

export const REPORT_REASONS = { name: 'Inappropriate name', icon: 'Inappropriate icon', bio: 'Inappropriate bio', fake: 'Fake or misleading', other: 'Something else' };
const REVIEW_REASON = 'Review';
// a listed, visible server and its reviews, as the server page shows them
// is the application key set, and does ER:LC accept it? (checked against a connected server, as a normal read)
const erlcAppStatus = async live => { const out = { hasKey: !!appKey(), fromEnv: !!(process.env.ERLC_API_KEY || '').trim(), appId: appId(), check: '' };
  if (!live || !out.hasKey) return out; const c = communities.all().find(x => x.erlc_key); const key = c && communities.key(c.id); if (!key) { out.check = 'No server is connected yet to test with.'; return out; }
  try { const r = await fetch(upstreamOf(key) + '/v2/server', { headers: erlcHeaders(key) }), j = await r.json().catch(() => ({}));
    out.ok = r.ok; out.check = r.ok ? 'ER:LC accepts the key.' : j.code === 2003 ? 'ER:LC says this Global API Key is invalid. Copy it again, or regenerate it.' : `ER:LC answered ${r.status}${j.message ? ': ' + j.message : ''}`; out.bucket = r.headers.get('x-ratelimit-bucket') || ''; }
  catch (e) { out.check = 'Could not reach ER:LC right now.'; } return out; };
const visible = slug => { const c = communities.bySlug(String(slug || '')); return c && !c.settings.profile?.unlisted && !c.hidden && !c.suspended ? c : null; };
const reviewList = cid => reviews.forServer(cid).map(r => ({ id: r.id, user_id: r.user_id, rating: r.rating, body: r.body, created: r.created, updated: r.updated, reply: r.reply, reply_name: r.reply_name || '', reply_verified: !!r.reply_verified, reply_rid: r.reply_rid || '', roblox_name: r.roblox_name, roblox_id: r.roblox_id, verified: !!r.verified }));
const runsServer = (cid, uid) => ['owner', 'co_owner'].includes(members.role(cid, uid));
const SUSPENDED_OK = /^\/(privacy|terms|refunds|health|auth\/logout|liberty-county\.jpg|intro-splash\.js|dropdown\.js|favicon\.ico|icon-[a-z0-9-]+\.(png|svg)|apple-touch-icon(-precomposed)?\.png|manifest\.webmanifest|app\.webmanifest|sw\.js|rbx\/(avatar|bust)\/\d+|support|api\/support)$/;
// ── routes ──
const route = async (req, res) => {
  const url = new URL(req.url, 'http://x'); let path = decodeURIComponent(url.pathname), m0, m0r, aboutPage = false;
  // short addresses: oversitescad.com/<server> is the CAD for its members and the server's page for everyone else;
  // /<server>/about is always the server page, /<server>/settings is its settings and /<server>/prox its proximity voice.
  // The old /c/<server> and /s/<server> addresses still work and move to the short ones.
  const old = req.method === 'GET' && path.match(/^\/(c|s)\/([a-z0-9-]{3,32})(\/(?:settings|voice))?\/?$/);
  if (old && !RESERVED.has(old[2])) return redirect(res, `/${old[2]}${old[1] === 's' ? '' : old[3] === '/voice' ? '/prox' : old[3] || ''}${url.search}`, { 'cache-control': 'no-store' }, 301);
  // /<server>/vote is the link servers share to get votes: their page, opened on the vote prompt. The invite code works in place of the address.
  const vl = req.method === 'GET' && path.match(/^\/([A-Za-z0-9-]{2,32})\/vote\/?$/), vs = vl && vl[1].toLowerCase();
  if (vl && (vs !== vl[1] || !communities.bySlug(vs) || RESERVED.has(vs))) { const bySlug = !RESERVED.has(vs) && communities.bySlug(vs), hit = bySlug ? { c: bySlug } : auth.inviteByCode(req, vl[1]);
    if (hit?.c) return redirect(res, `/${hit.c.slug}/vote`, { 'cache-control': 'no-store' });
    return msg(res, auth.currentUser(req), hit?.error ? 'Too many tries' : 'Server not found', hit?.error || 'Check the vote link, or find the server on Explore.', { href: '/explore', label: 'Explore servers' }, hit?.error ? 429 : 404); }
  const short = path.match(/^\/([a-z0-9-]{3,32})(\/(?:settings|prox|about|vote|staff|replay|case|lives|apply\/\d{1,9}|course\/\d{1,9}))?\/?$/), sc = short && !RESERVED.has(short[1]) && communities.bySlug(short[1]);
  if (sc) { const sub = short[2] || '', u = auth.currentUser(req); if (u) staffRole(sc, u);
    if (sub === '/vote') { path = `/s/${sc.slug}`; aboutPage = true; req.votePrompt = true; }
    else if (sub === '/about' || (!sub && !(u && (members.role(sc.id, u.id) || (isSiteMod(u) && (url.searchParams.has('watch') || auth.cookies(req).ov_watch === sc.slug)))) && visible(sc.slug))) { path = `/s/${sc.slug}`; aboutPage = true; }
    else if (sub === '/prox') { path = `/c/${sc.slug}/voice`; req.prox = true; }
    else path = `/c/${sc.slug}${sub}`; }
  const me0 = auth.currentUser(req);
  if (deskgate.PATHS.test(path) && !deskgate.canSee(me0)) return msg(res, me0, 'Page not found', 'That page doesn’t exist, or it moved.', { href: '/', label: 'Home' }, 404);
  if (me0?.suspended && !isSiteAdmin(me0) && !SUSPENDED_OK.test(path)) { if (path.startsWith('/api/') || /^\/c\/[^/]+\/api\//.test(path)) return json(res, { error: 'Your account is suspended.' }, 403);
    return msg(res, me0, 'Your account is suspended', 'Oversite has suspended this account for breaking the Terms of Use, so you can\'t use the CAD or Explore right now. If you think this is a mistake, contact support.', { href: '/support?topic=account', label: 'Contact support' }, 403); }
  if (demo.refused(me0, req.method, path)) return req.method === 'GET' ? msg(res, me0, 'Not part of the test account', 'This is the shared account for app store reviewers. Sign out to use your own.', { href: `/${demo.SLUG}`, label: 'Open the demo server' }, 403) : json(res, { error: 'The test account can’t do that.' }, 403);
  // app store reviewers sign in here with the username and password in the submission's notes
  if (path === '/demo') return page(res, pages.demoPage({ logo: LOGO, on: demo.on() }));
  if (path === '/auth/demo' && req.method === 'POST') { if (!sameOrigin(req)) return msg(res, null, 'Request blocked', 'Please sign in from the Oversite page.', { href: '/demo', label: 'Back' }, 400);
    const f = await formBody(req), r = demo.signIn(req, f.get('user'), f.get('pass')); return r.error ? page(res, pages.demoPage({ logo: LOGO, on: demo.on(), error: r.error }), 401) : redirect(res, `/${demo.SLUG}`, { 'set-cookie': auth.signIn(req, r.user.id) }); }
  if (path === '/health' && url.searchParams.has('radio')) { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return res.end(airdesk.checks()); }   // how dispatch read the made-up transmissions after the last start
  // the overlay says why one of its windows stopped, so it can be fixed: which window, what the browser called it and the app's version, nothing about who
  if (path === '/desk/gone' && req.method === 'POST') { const me = me0, j = await jsonBody(req), t = k => String(j[k] || '').replace(/[^\w .,:()/-]/g, '').slice(0, k === 'why' ? 230 : 30); if (deskgate.canSee(me)) { GONE.push([t('win'), t('why'), t('v'), new Date().toISOString().slice(5, 16)].join(' ')); if (GONE.length > 30) GONE.shift(); writeFile(GFILE, JSON.stringify(GONE), () => {}); } return json(res, { ok: true }); }
  if (path === '/health') { const lag = Math.round(LAG.percentile(99) / 1e6), worst = Math.round(LAG.max / 1e6); let w = 0, perMin = 0; const live = [], errs = {}; for (const f of feeds.values()) { w += f.clients.size; perMin += f.sent.length; if (f.clients.size && f.rtt) live.push(f.stats()); const er = f.stats().err; if (er != null) errs[er] = (errs[er] || 0) + 1; }
    const avg = k => live.length ? Math.round(live.reduce((a, s) => a + s[k], 0) / live.length) : 0;   // how fresh the live feeds are: ER:LC round trip, time between updates, time between real moves
    res.writeHead(200, { 'content-type': 'text/plain' }); return res.end(`ok ${communities.all().length} communities, ${w} watching, ${perMin}/min` + (live.length ? `, api ${avg('rtt')}ms, update every ${avg('every')}ms, positions change every ${avg('moves')}ms` : '') + `, Discord commands ${discordbot.state}` + `, phone ${PV}, AI ${vision.key() ? 'on' : 'off'}, ${airdesk.line()}` + (deskfiles.newest() ? `, app ${deskfiles.newest().v}` : '') + (GONE.length ? `, overlay windows stopped: ${GONE.join('; ')}` : '') + (Object.keys(errs).length ? `, ER:LC refusing: ${Object.entries(errs).map(([k, n]) => `${k} x${n}`).join(', ')}` : '') + `, held up ${lag}ms (worst ${worst}ms)${holdup.worst() ? `, last hour: ${holdup.worst()}` : ''}`); }
  // an account that only ever came from a server code (no Discord, no Roblox) is nothing once its last server is gone: sign it out and start over
  const stranded = user => user && !user.discord_id && !user.roblox_id && !communities.forUser(user.id).length;
  if (path === '/' || path === '/dashboard') { const user = auth.currentUser(req); if (stranded(user)) return redirect(res, '/', { 'set-cookie': auth.signOut(req) }); }
  // signed in: straight to your account (or the Roblox link step first); signed out: the sign-in page
  if (path === '/' && res.act && url.searchParams.has('frame_id')) { res.act = false; res.setHeader('content-security-policy', activity.FRAMES); return squash.send(res, activity.shell({ logo: LOGO }), 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); }   // Oversite opened in Discord
  if (path === '/') { const user = auth.currentUser(req); if (user) return redirect(res, user.roblox_name ? '/account' : '/dashboard'); return page(res, pages.landing({ logo: LOGO, servers: communities.all().filter(c => !c.suspended).length, discord: auth.discordReady(), roblox: auth.robloxOAuthReady(), owner: auth.ownerLoginOn(), next: auth.safeNext(url.searchParams.get('next')), demo: demo.on() && /oversite-?cad\//i.test(req.headers['user-agent'] || '') })); }
  // anyone can browse, signed in or not; voting, joining and reporting ask them to sign in
  if (path === '/explore') { const user = auth.currentUser(req);
    return page(res, pages.explore({ logo: LOGO, user, servers: profile.directory(user), owned: (user ? communities.forUser(user.id) : []).filter(m => m.role === 'owner' || m.role === 'co_owner').map(m => m.slug), prem: !!user && premium.userInfo(user).on })); }
  if (aboutPage && (m0r = path.match(/^\/s\/([a-z0-9-]{3,32})$/))) { const user = auth.currentUser(req), c = communities.bySlug(m0r[1]);
    const all = profile.directory(user), x = c && all.find(y => y.id === c.id);
    if (!x) return msg(res, user, 'Server not found', 'It may have been taken off Explore, or the address is wrong.', { href: '/explore', label: 'Explore servers' }, 404);
    // medals: where this server places on each Explore tab (top 3 earns one; a tab with nothing to count doesn't)
    const playing = y => y.live && y.players != null ? y.players : -1, NEW_DAYS = 14;
    const BOARDS = [['trending', 'Trending', y => y.week * 3 + Math.max(0, playing(y)) * 2 + y.votes * .2, y => y.week > 0 || playing(y) > 0 || y.votes > 0],
      ['active', 'Most active', playing, y => playing(y) > 0], ['popular', 'Most popular', y => y.dc_members ?? -1, y => (y.dc_members ?? 0) > 0],
      ['voted', 'Most voted', y => y.votes, y => y.votes > 0], ['new', 'Newest', y => y.created, y => Date.now() - y.created < NEW_DAYS * 864e5]];
    const medals = BOARDS.map(([k, label, f, counts]) => { if (!counts(x)) return null;
      const place = [...all].sort((a, b) => f(b) - f(a) || b.votes - a.votes || a.name.localeCompare(b.name)).findIndex(y => y.id === x.id) + 1;
      return place && place <= 3 ? { k, label, place } : null; }).filter(Boolean).sort((a, b) => a.place - b.place);
    const own = user && runsServer(c.id, user.id);
    const me = user ? { id: user.id, owner: own, admin: isSiteMod(user), can: !!user.roblox_name && !own, why: !user.roblox_name ? 'Link your Roblox account to write a review.' : own ? 'Reviews are from players. You can reply to any review below.' : '' } : null;
    return page(res, serverPage({ logo: LOGO, user, x, medals, players: stats.since(c.id, Date.now() - 864e5).map(r => [r.at, r.players]), voteTimes: voteDays(c.id, Date.now() - 15 * 864e5), list: reviewList(c.id), me, prompt: req.votePrompt ? { vote: true, roblox: !!user?.roblox_name, origin: origin(req), rank: x.votes > 0 ? [...all].sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name)).findIndex(y => y.id === x.id) + 1 : 0 } : null })); }
  if (path === '/admin/backup' && req.method === 'GET') { const user = auth.currentUser(req); if (!isSiteAdmin(user)) return msg(res, user, 'Page not found', 'There is nothing here.', { href: '/', label: 'Home' }, 404);
    const b = url.searchParams.get('name') ? { name: url.searchParams.get('name') } : backup.latest(), p = b && backup.file(b.name); if (!p) return msg(res, user, 'No backup yet', 'The first one is made a couple of minutes after the site starts.', { href: '/admin', label: 'Back' }, 404);
    console.log(`backup: ${b.name} downloaded by ${user.roblox_name || user.name}`);
    res.writeHead(200, { 'content-type': 'application/gzip', 'content-disposition': `attachment; filename="${b.name}"`, 'cache-control': 'no-store' }); return createReadStream(p).pipe(res); }
  if (path === '/admin') { const user = auth.currentUser(req); if (!isSiteMod(user)) return msg(res, user, 'Page not found', 'There is nothing here.', { href: '/', label: 'Home' }, 404);
    return page(res, pages.admin({ logo: LOGO, user, servers: communities.overview(), reports: reports.open(), reasons: { ...REPORT_REASONS, review: REVIEW_REASON }, app: await erlcAppStatus(false), tickets: support.open(), stripe: premium.stripeStatus(), ai: vision.status(), owner: isSiteAdmin(user), betaNote: siteSettings.get('beta_note'), alertsInfo: alertsInfo() })); }
  // a player's public page: the servers they run, their reviews, and their career if they're Premium and show it
  if ((m0r = path.match(/^\/user\/(\d{1,20})\/?$/))) { const user = auth.currentUser(req); if (auth.limited(req, 'player', 60, 60000)) return msg(res, user, 'Slow down', 'Too many pages at once. Try again in a minute.', { href: '/explore', label: 'Explore servers' }, 429);
    const P = player.view(m0r[1], user); if (!P) return msg(res, user, 'Player not found', 'Nobody with that Roblox account runs a listed server or uses Oversite.', { href: '/explore', label: 'Explore servers' }, 404);
    return page(res, pages.player({ logo: LOGO, user, P })); }
  if (path === '/account/career') { const user = auth.currentUser(req); if (!user) return redirect(res, '/?next=/account/career'); if (!user.roblox_name) return redirect(res, '/dashboard');
    return page(res, pages.career(premium.userInfo(user).on ? { logo: LOGO, user, stats: career.stats(user), prem: true } : { logo: LOGO, user, prem: false, tracked: career.stats(user)?.total || 0, payments: premium.stripeReady() })); }
  if (path === '/account') { const user = auth.currentUser(req); if (!user) return redirect(res, '/?next=/account'); if (!user.roblox_name) return redirect(res, '/dashboard');
    const from = url.searchParams.get('from'), back = from && /^\/(c\/)?[a-z0-9-]{3,32}$/.test(from) ? from : null;
    const comms = withSetup(communities.forUser(user.id));
    return page(res, pages.account({ logo: LOGO, user, comms, discord: auth.discordReady(), back, prem: premium.userInfo(user), payments: premium.stripeReady(), justBought: url.searchParams.has('premium'), beta: { on: premium.betaOn(user.id), note: siteSettings.get('beta_note') }, discordPerk: { invite: supporter.config().invite || '', ready: !!supporter.config().role, has: supporter.has(user.id) }, boostable: comms.filter(x => x.role === 'owner' || x.role === 'co_owner').map(x => ({ slug: x.slug, name: x.name, premium: premium.isPremium(x), mine: !!premium.boostInfo(x, user).here })) })); }
  if (path === '/dashboard') { const user = auth.currentUser(req); if (!user) return redirect(res, '/?next=/dashboard');
    const p = roblox.pending(user.id), w = url.searchParams.get('welcome'), wc = w && communities.bySlug(w);
    // a Roblox link is required; once it is there, carry on to the CAD they were heading for
    const back = url.searchParams.get('link'), dest = back && (/^\/(c\/)?[a-z0-9-]{3,32}(\/[a-z]*)?(\?[a-z0-9=&]*)?$/.test(back) || back === '/explore') ? back : wc && members.role(wc.id, user.id) ? `/${wc.slug}` : null;
    if (user.roblox_name && dest) return redirect(res, dest);
    if (user.roblox_name) return redirect(res, '/account');                     // the dashboard is only the Roblox link step now; the account page is home
    return page(res, pages.dashboard({ logo: LOGO, user, comms: withSetup(communities.forUser(user.id)), discordLinkable: auth.discordReady() && !user.discord_id, pending: p && p.expires > Date.now() ? p : null, welcome: wc && members.role(wc.id, user.id) ? wc : null, discord: auth.discordReady(), robloxOAuth: auth.robloxOAuthReady() && !(p && p.expires > Date.now()), next: dest || '/dashboard' })); }   // someone part way through the profile check sees its words
  // a player's Roblox headshot, by Roblox user id: looked up once, then cached; the page shows initials if it fails
  // a server's icon, for server cards now and the server browser later
  if ((m0r = path.match(/^\/c\/([a-z0-9-]{3,32})\/icon$/))) { const c = communities.bySlug(m0r[1]), src = c && profile.iconSource(c);
    if (!src) { res.writeHead(404, { 'cache-control': 'public, max-age=300' }); return res.end(); }
    if (src.kind === 'custom') { res.writeHead(200, { 'content-type': src.mime, 'cache-control': 'public, max-age=300', 'content-length': src.data.length }); return res.end(src.data); }
    return redirect(res, src.url); }
  // a server's ID card picture (front or back); the card asks for ?v=<when it was uploaded>, so that address never changes content and is kept a year
  if ((m0r = path.match(/^\/c\/([a-z0-9-]{3,32})\/license\/(front|back)$/))) { const c = communities.bySlug(m0r[1]), im = c && !c.suspended && licenseArt.get(c.id, m0r[2]);
    if (!im) { res.writeHead(404, { 'cache-control': 'public, max-age=60' }); return res.end(); }
    res.writeHead(200, { 'content-type': im.mime, 'cache-control': url.searchParams.get('v') === String(im.updated) ? 'public, max-age=31536000, immutable' : 'public, max-age=300', 'content-length': im.data.length, 'x-content-type-options': 'nosniff' }); return res.end(im.data); }
  // a server's photo; a photo is never changed in place (a new upload gets a new id), so browsers can keep it a while
  if ((m0r = path.match(/^\/c\/([a-z0-9-]{3,32})\/photos\/(\d{1,12})$/))) { const c = communities.bySlug(m0r[1]), ph = c && !c.suspended && communityPhotos.get(c.id, Number(m0r[2]));
    if (!ph) { res.writeHead(404, { 'cache-control': 'public, max-age=60' }); return res.end(); }
    res.writeHead(200, { 'content-type': ph.mime, 'cache-control': 'public, max-age=86400', 'content-length': ph.data.length, 'x-content-type-options': 'nosniff' }); return res.end(ph.data); }
  if ((m0r = path.match(/^\/rbx\/bust\/(\d{1,20})$/))) { const url = await headshot(m0r[1], 'bust'); if (!url) { res.writeHead(404, { 'cache-control': 'public, max-age=600' }); return res.end(); }
    res.writeHead(302, { location: res.act ? activity.mapped(url) : url, 'cache-control': 'public, max-age=3600' }); return res.end(); }
  if ((m0r = path.match(/^\/rbx\/avatar\/(\d{1,20})$/))) { const url = await headshot(m0r[1]); if (!url) { res.writeHead(404, { 'cache-control': 'public, max-age=600' }); return res.end(); }
    res.writeHead(302, { location: res.act ? activity.mapped(url) : url, 'cache-control': 'public, max-age=3600' }); return res.end(); }
  // for search engines: what to crawl, and every public page (servers listed on Explore included once the site is open)
  if (path === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' });
    return res.end(['User-agent: *', 'Disallow: /api/', 'Disallow: /c/', 'Disallow: /auth/', 'Disallow: /account', 'Disallow: /admin', 'Disallow: /dashboard', 'Disallow: /lock', '', `Sitemap: ${pages.SITE}/sitemap.xml`, ''].join('\n')); }
  if (path === '/sitemap.xml') { const open = !CODE, urls = ['/', ...(open ? ['/explore', '/premium', '/support'] : []), '/privacy', '/terms', '/refunds', '/developers', ...(open ? profile.directory(null).map(x => '/' + x.slug) : [])];
    res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' });
    return res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${pages.SITE}${u.replace(/&/g, '&amp;')}</loc>${u === '/' ? '<priority>1.0</priority>' : ''}</url>`).join('\n')}\n</urlset>\n`); }
  if (path === '/developers') return page(res, devpage.developers({ logo: LOGO, user: auth.currentUser(req) }));
  if (path === '/privacy' || path === '/terms' || path === '/refunds') return page(res, pages.legal({ logo: LOGO, user: auth.currentUser(req), doc: path.slice(1) }));
  if ((m0 = path.match(/^\/c\/([a-z0-9-]+)\/discord\/connect$/))) { const { c, user, role } = await access(req, m0[1]);
    if (!c || !user || !can(role, 'co_owner')) return msg(res, user, 'Owners only', 'Only the owner or a co-owner can connect a Discord server.', { href: '/dashboard', label: 'Back' }, 403);
    if (!discordlink.ready()) return msg(res, user, 'Discord is not set up yet', 'Oversite needs its Discord bot keys before servers can be linked.', { href: `/${c.slug}/settings`, label: 'Back' });
    const state = token(16); return redirect(res, discordlink.installUrl(req, state), { 'set-cookie': auth.setCookie(req, 'ov_dg', `${state}|${c.slug}|${url.searchParams.has('new') ? 'new' : ''}`, 600) }); }
  if (path === '/auth/discord/guild') { const [state, slug, fresh] = (auth.cookies(req).ov_dg || '').split('|'), back = slug ? `/${slug}/settings` : '/dashboard', u0 = auth.currentUser(req);
    try { if (!state || state !== url.searchParams.get('state')) throw new Error('That link expired. Please try connecting again.');
      if (url.searchParams.get('error')) throw new Error('Adding the bot was cancelled.');
      const { c, user, role } = await access(req, slug); if (!c || !user || !can(role, 'co_owner')) throw new Error('Only the owner or a co-owner can connect a Discord server.');
      const g = await discordlink.finishInstall(req, url.searchParams.get('code'));
      c.settings.discord = { ...g, roles: c.settings.discord?.guild_id === g.guild_id ? c.settings.discord.roles || {} : {} }; communities.saveSettings(c.id, c.settings); discordlink.forget(g.guild_id);
      if (discordbot.connected()) await addCommands(c).catch(() => null);
      return redirect(res, back + (fresh ? '?new=1&discord=1#discord' : '?discord=1#discord'), { 'set-cookie': auth.setCookie(req, 'ov_dg', '', 0) }); }
    catch (e) { return msg(res, u0, 'Could not connect Discord', e.message, { href: back, label: 'Back' }, 400); } }
  if (path === '/auth/roblox') { if (!auth.robloxOAuthReady()) return msg(res, auth.currentUser(req), 'Roblox linking is not set up yet', 'The site owner needs to add the Roblox app keys first.', { href: '/dashboard', label: 'Back' });
    const { url: to, cookie } = auth.robloxOAuthStart(req, url.searchParams.get('next') || '/dashboard'); return redirect(res, to, { 'set-cookie': cookie }); }
  // end of the second-tab flow: tell the page that opened it, then close; opened directly it just goes to the dashboard
  if (path === '/auth/roblox/done') return html(res, `<!doctype html><meta charset="utf-8"><title>Linked</title><body style="background:#0B0C0E;color:#F0F2F5;font:15px system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>Roblox linked. You can close this tab.</p><script>try{if(window.opener&&!window.opener.closed){window.opener.postMessage({ov:'roblox-linked'},location.origin);window.close()}}catch(e){}setTimeout(()=>{location.replace('/dashboard')},600)</script>`);
  if (path === '/auth/roblox/callback') { try { const { user, next } = await auth.robloxOAuthFinish(req, url.searchParams); return redirect(res, next, { 'set-cookie': [auth.signIn(req, user.id), auth.setCookie(req, 'ov_rbx', '', 0)] }); }
    catch (e) { const u = auth.currentUser(req); return msg(res, u, 'Could not link Roblox', e.message, { href: u ? '/dashboard' : '/', label: 'Back' }, 400); } }
  if (path === '/auth/discord') { if (!auth.discordReady()) return msg(res, auth.currentUser(req), 'Discord sign-in is not set up yet', 'The site owner needs to connect a Discord application first.', { href: '/', label: 'Back' });
    const { url: to, cookie } = auth.discordStart(req, url.searchParams.get('next')); return redirect(res, to, { 'set-cookie': cookie }); }
  if (path === '/auth/discord/callback') { try { const { user, next } = await auth.discordFinish(req, url.searchParams); await discordlink.autoJoin(user).catch(() => 0); supporter.retry(user.id); return redirect(res, next, { 'set-cookie': [auth.signIn(req, user.id), auth.setCookie(req, 'ov_oauth', '', 0)] }); }
    catch (e) { return page(res, pages.landing({ logo: LOGO, servers: communities.all().filter(c => !c.suspended).length, discord: auth.discordReady(), roblox: auth.robloxOAuthReady(), owner: auth.ownerLoginOn(), error: e.message }), 400); } }
  if (path === '/auth/owner' && req.method === 'POST') { if (!sameOrigin(req)) return msg(res, null, 'Request blocked', 'Please sign in from the Oversite page.', { href: '/', label: 'Back' }, 400);
    const f = await formBody(req), r = auth.ownerLogin(req, String(f.get('code') || '').trim());
    if (r.error) return page(res, pages.landing({ logo: LOGO, servers: communities.all().filter(c => !c.suspended).length, discord: auth.discordReady(), roblox: auth.robloxOAuthReady(), owner: auth.ownerLoginOn(), next: auth.safeNext(f.get('next')), error: r.error }), 401);
    return redirect(res, auth.safeNext(f.get('next')), { 'set-cookie': auth.signIn(req, r.user.id) }); }
  if ((path === '/auth/create' || path === '/auth/code') && req.method === 'POST') { if (req.headers['x-oversite'] !== '1' || !sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400);
    const user = auth.currentUser(req), j = await jsonBody(req);
    const r = path === '/auth/create' ? auth.createServer(req, user, { name: j.name, slug: j.slug, inviteCode: j.inviteCode ?? j.ownerCode }, RESERVED) : auth.codeSignIn(req, user, j.code);
    if (r.error) return json(res, { error: r.error }, 400);
    if (path === '/auth/create') { legacyKey(r.id); requireDiscord(r.id); }
    const slug = r.slug || r.community.slug, u = users.byId(r.user.id);
    let next = path === '/auth/create' ? nextAfterCreate(slug) : (u.roblox_name ? `/${slug}` : `/dashboard?welcome=${slug}`);
    if (j.roblox && !u.roblox_name) { const s2 = await auth.robloxStart(u, j.roblox); if (!s2.error && path === '/auth/code') next = `/dashboard?welcome=${slug}`; }
    return json(res, { next }, 200, user ? {} : { 'set-cookie': auth.signIn(req, r.user.id) }); }
  if (path === '/auth/logout' && req.method === 'POST') { if (!sameOrigin(req)) return redirect(res, '/'); return redirect(res, '/', { 'set-cookie': [auth.signOut(req), auth.setCookie(req, COOKIE, '', 0)] }); }   // signing out also forgets the preview code, so the browser is back at the very first screen
  let m;
  if ((m = path.match(/^\/join\/([0-9a-f]{10})$/))) { const user = auth.currentUser(req), inv = invites.get(m[1]), c = inv && communities.byId(inv.community_id);
    if (!inv || !c) return msg(res, user, 'This invite has expired', 'Ask your community for a new link.', { href: user ? '/dashboard' : '/', label: user ? 'Go to dashboard' : 'Back' }, 404);
    if (!user) return redirect(res, `/?next=/join/${m[1]}`);
    if (members.role(c.id, user.id)) return redirect(res, `/${c.slug}`);
    if (req.method === 'POST') { if (!sameOrigin(req)) return redirect(res, `/join/${m[1]}`); members.add(c.id, user.id); invites.use(m[1]); return redirect(res, `/${c.slug}`); }
    return page(res, pages.join({ logo: LOGO, user, c, code: m[1] })); }
  // the invite code as a link that never expires: works for as long as the server keeps that code
  if ((m = path.match(/^\/invite\/([A-Za-z0-9-]{2,30})\/?$/))) { const user = auth.currentUser(req), code = m[1], hit = auth.inviteByCode(req, code);
    if (hit && hit.error) return msg(res, user, 'Too many tries', hit.error, { href: '/', label: 'Back' }, 429);
    if (!hit) return msg(res, user, 'This invite does not work any more', 'The server may have changed its invite code. Ask them for the new one.', { href: user ? '/dashboard' : '/', label: user ? 'Go to dashboard' : 'Back' }, 404);
    const c = hit.c; if (!user) return redirect(res, `/?next=/invite/${encodeURIComponent(code)}`);
    if (members.role(c.id, user.id)) return redirect(res, `/${c.slug}`);
    if (req.method === 'POST') { if (!sameOrigin(req)) return redirect(res, `/invite/${encodeURIComponent(code)}`); members.raise(c.id, user.id, 'member'); return redirect(res, `/${c.slug}`); }
    return page(res, pages.join({ logo: LOGO, user, c, code, action: `/invite/${encodeURIComponent(code)}` })); }
  if ((m = path.match(/^\/c\/([a-z0-9-]{3,32})\/premium\/done$/))) { const { c, user, role } = await access(req, m[1]); if (!c || !user) return redirect(res, '/');
    let r; try { r = await premium.confirm(c, url.searchParams.get('session_id')); } catch (e) { r = { error: 'Payments could not be reached. Premium switches on within a few minutes.' }; }
    if (r.error) return msg(res, user, 'Almost there', r.error, { href: `/${c.slug}/settings#premium`, label: 'Back to Settings' });
    console.log(`premium: ${c.slug} bought by ${user.roblox_name || user.name}`); return redirect(res, `/${c.slug}/settings?premium=1#premium`); }
  if ((m = path.match(/^\/c\/([a-z0-9-]{3,32})(\/.*)?$/))) { const slug = m[1], sub = (m[2] || '/').replace(/\/+$/, '') || '/';
    if (sub.startsWith('/api/')) return communityApi(req, res, slug, sub.slice(5));
    const w = url.searchParams.get('watch'), u0 = auth.currentUser(req);   // Open CAD from /admin: start (or end) looking at this server as Oversite moderation
    if (w && u0 && isSiteMod(u0) && communities.bySlug(slug)) { console.log(`oversight: ${u0.roblox_name || u0.name} (${u0.discord_id || u0.id}) ${w === '1' ? 'opened' : 'left'} ${slug}`);
      return redirect(res, w === '1' ? `/${slug}${sub === '/' ? '' : sub}` : '/admin', { 'set-cookie': auth.setCookie(req, 'ov_watch', w === '1' ? slug : '', w === '1' ? 2 * 3600 : 0) }); }
    const { c, user, role, oversight } = await access(req, slug);
    if (!c) return msg(res, user, 'Community not found', 'Check the address, or ask your community for an invite link.', { href: user ? '/dashboard' : '/', label: user ? 'Go to dashboard' : 'Back' }, 404);
    if (c.suspended && !isSiteAdmin(user) && !oversight) return msg(res, user, `${c.name} is suspended`, 'Oversite has suspended this server for breaking the Terms of Use, so its CAD is closed. The owner can contact support about it.', { href: '/support?topic=server', label: 'Contact support' }, 403);
    if (!user) return redirect(res, `/?next=${encodeURIComponent(url.pathname)}`);
    const apm = sub.match(/^\/apply\/(\d{1,9})$/);   // an application form: open to anyone signed in, member or not
    if (apm) return user.roblox_name ? page(res, applyPage({ logo: LOGO, user, c, id: apm[1] })) : redirect(res, `/dashboard?link=${encodeURIComponent(url.pathname)}`);
    const crm = sub.match(/^\/course\/(\d{1,9})$/);   // taking a course: the page checks who may (staff, or any member for a public one)
    if (crm && role) return user.roblox_name || oversight ? page(res, watched(coursePage({ logo: LOGO, user, c, id: crm[1] }), c, oversight)) : redirect(res, `/dashboard?link=${encodeURIComponent(url.pathname)}`);
    const turned = why => console.log(`cad: ${user.roblox_name || user.name || 'someone'} (${user.id}) turned away from ${c.slug}${sub === '/' ? '' : sub}: ${why}`);
    if (!role) { turned('not a member'); return msg(res, user, `You are not in ${c.name}`, 'Ask the community for an invite link to join.', isSiteMod(user) ? { href: `/${c.slug}?watch=1`, label: 'Open as Oversite moderation' } : { href: '/dashboard', label: 'Go to dashboard' }, 403); }
    if (!user.roblox_name && !oversight) { turned('no Roblox linked'); return redirect(res, `/dashboard?link=${encodeURIComponent(url.pathname + url.search)}`); }   // no CAD without a linked Roblox account
    if (needsDiscord(c) && sub === '/' && !oversight && !can(role, 'co_owner')) turned('server not set up (no Discord linked)');
    if (needsDiscord(c) && sub === '/' && !oversight) return can(role, 'co_owner') ? redirect(res, `/${c.slug}/settings#discord`) : msg(res, user, `${c.name} is still being set up`, 'The owner needs to connect the server\'s Discord before the CAD opens. Check back soon.', { href: '/account', label: 'Your servers' }, 403);
    // View as: an admin sees the CAD as someone holding one Discord role (and on a team in game, if picked) would: their rank, their locks,
    // their tabs. It's only a preview; what they do in it still happens as themselves.
    if (sub === '/' && url.searchParams.has('viewas') && !oversight && can(role, 'admin')) { const rid = String(url.searchParams.get('viewas') || '').replace(/\D/g, '').slice(0, 20), team = String(url.searchParams.get('team') || '').slice(0, 30);
      const gid = c.settings.discord?.guild_id, list = gid && rid ? await discordlink.roles(gid).catch(() => undefined) : null;
      // a role Discord no longer has goes back to the normal CAD; when Discord didn't answer at all, the preview still opens by the role's id
      const r = rid ? (list || []).find(x => x.id === rid) || (list === undefined && gid ? { id: rid, name: 'a Discord role', color: null } : null) : null;
      if (rid && !r) return redirect(res, `/${c.slug}`);
      const p = discordlink.previewAs(c, rid ? [rid] : []), vr = ROLE_RANK[p.role] > ROLE_RANK[role] ? role : p.role;   // never more than your own
      console.log(`cad: ${user.roblox_name || user.name} views ${c.slug} as ${r ? '@' + r.name : 'a member with no roles'}${team ? ' on ' + team : ''}`);
      return html(res, mapPage(c, user, vr, false, p.locks, { role: r ? { id: r.id, name: r.name, color: r.color } : null, rank: vr, team: team in (c.settings.teams || {}) ? team : '' })); }
    if (sub === '/') return html(res, mapPage(c, user, role, oversight, oversight ? {} : await discordlink.locksFor(c, user, role)));
    if (sub === '/voice' && !req.prox) return redirect(res, `/${c.slug}/prox${url.search}`);   // the old address
    if (sub === '/voice' && !premium.isPremium(c)) return msg(res, user, 'Proximity chat is part of Premium', can(role, 'co_owner') ? 'Get Premium for this server to let players hear each other by distance in game.' : 'Ask your server owner to get Premium for proximity chat.', can(role, 'co_owner') ? { href: `/${c.slug}/settings#premium`, label: 'Get Premium' } : { href: `/${c.slug}`, label: 'Back to the CAD' });
    if (sub === '/voice') return page(res, voicePage({ logo: LOGO, user, c, settings: voice.voiceSettings(c), keyOk: !!communities.key(c.id), embed: url.searchParams.has('embed') }));
    if (sub === '/replay') { if (!features.on(c, 'replay')) return msg(res, user, 'Replay is switched off', 'The server’s owner can turn it on in Settings, under Features.', { href: `/${c.slug}`, label: 'Open CAD' }, 403);
      const no = can(role, 'mod') ? null : replay.cfg(c).who !== 'dispatch' ? 'Replay is for this server’s staff.' : await lockedOut(c, user, role, 'dispatch'); if (no) return msg(res, user, 'Staff only', no, { href: `/${c.slug}`, label: 'Open CAD' }, 403);
      return page(res, watched(replayPage({ logo: LOGO, user, c, off: gameOf(c) === 'era' ? [0, 0] : mapOff(c), game: gameOf(c), units: unitsOf(c), base: `/c/${c.slug}/api/replay`, au: gameOf(c) === 'era' }), c, oversight)); }
    if (sub === '/lives') { if (!features.on(c, 'lives')) return msg(res, user, 'Secret Lives is switched off', 'The server’s owner can turn it on in Settings, under Secret Lives.', { href: `/${c.slug}`, label: 'Open CAD' }, 403);
      return page(res, watched(livesPage({ logo: LOGO, user, c, off: gameOf(c) === 'era' ? [0, 0] : mapOff(c), game: gameOf(c), boss: can(role, 'co_owner') && !oversight }), c, oversight)); }
    if (sub === '/case') { if (!features.on(c, 'cases')) return msg(res, user, 'Investigations are switched off', 'The server’s owner can turn them on in Settings, under Investigations.', { href: `/${c.slug}`, label: 'Open CAD' }, 403); const no = await caseNo(c, user, role); if (no) return msg(res, user, 'Department members only', no, { href: `/${c.slug}`, label: 'Open CAD' }, 403);
      return page(res, watched(casePage({ logo: LOGO, user, c, off: gameOf(c) === 'era' ? [0, 0] : mapOff(c), game: gameOf(c) }), c, oversight)); }
    if (sub === '/staff') return can(role, 'mod') ? page(res, watched(staffHub({ logo: LOGO, user, c }), c, oversight)) : msg(res, user, 'Staff only', 'The staff page is for Mods and up.', { href: `/${c.slug}`, label: 'Open CAD' }, 403);
    if (sub === '/settings') { if (!can(role, 'co_owner')) return msg(res, user, 'Owners only', 'Only the owner and co-owners can change its settings.', { href: `/${c.slug}`, label: 'Open CAD' }, 403);
      const key = communities.key(c.id), f = feeds.get(c.id), snapName = (() => { try { return f?.snap ? JSON.parse(f.snap.body).Name : ''; } catch (e) { return ''; } })();
      return page(res, watched(pages.settings({ logo: LOGO, user, c, role, photos: communityPhotos.ids(c.id), keyStatus: { connected: !!key, name: snapName, authorize: key ? authLink(key) : '' }, invites: invites.list(c.id), members: members.list(c.id), origin: origin(req), isNew: url.searchParams.has('new'), needsDiscord: needsDiscord(c), discordReady: discordlink.ready(), iconKind: profile.iconSource(c)?.kind || null, regions: profile.REGIONS, langs: profile.LANGS, codes: can(role, 'admin') ? { member: codes.show(c.id, 'member') } : null , prem: premium.info(c), payments: premium.stripeReady(), justBought: url.searchParams.has('premium'), bnd: bounds.of(c), ranks: ranksFor(c, premium.isPremium(c)), licenseArt: artOf(c), boost: premium.boostInfo(c, user), feats: features.switches(c), autos: automations.rules(c), featVals: { biztax: civ.conf(c).biztax }}), c, oversight)); }
    return msg(res, user, 'Page not found', 'That page does not exist in this server.', { href: `/${c.slug}`, label: 'Open CAD' }, 404); }
  if (path === '/premium/done') { const user = auth.currentUser(req); if (!user) return redirect(res, '/?next=/account');
    let r; try { r = await premium.confirmUser(user, url.searchParams.get('session_id')); } catch (e) { r = { error: 'Payments could not be reached. If you were charged, Premium switches on within a few minutes.' }; }
    if (r.error) return msg(res, user, 'Almost there', r.error, { href: '/account#premium', label: 'Back to your account' }); return redirect(res, '/account?premium=1#premium'); }
  if (path === '/premium') { const user = auth.currentUser(req), owned = user ? communities.forUser(user.id).filter(x => x.role === 'owner' || x.role === 'co_owner').map(x => ({ slug: x.slug, name: x.name, premium: premium.isPremium(x) })) : [];
    return page(res, pages.premiumPage({ logo: LOGO, user, owned, payments: premium.stripeReady(), mine: !!user && premium.userInfo(user).on })); }
  if (path === '/support') { const u = auth.currentUser(req); return page(res, pages.support({ logo: LOGO, user: u, topic: url.searchParams.get('topic') || '', prem: !!u && premium.userInfo(u).on })); }
  if (path === '/api/support' && req.method === 'POST') { const user = auth.currentUser(req); if (req.headers['x-oversite'] !== '1' || !sameOrigin(req)) return json(res, { error: 'Bad request.' }, 400);
    if (auth.limited(req, 'support', 6, 3600e3) || (user && support.recent(user.id, Date.now() - 3600e3) >= 6)) return json(res, { error: 'You have sent several messages in the last hour. Oversite has them; wait for a reply.' }, 429);
    const j = await jsonBody(req), topic = pages.SUPPORT_TOPICS[j.topic] ? j.topic : 'other', body = String(j.body || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 3000), email = String(j.email || '').trim().slice(0, 120);
    if (body.length < 10) return json(res, { error: 'Tell Oversite a bit more: at least a sentence.' }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res, { error: 'That email address does not look right.' }, 400);
    if (!user && !email) return json(res, { error: 'Add your email so Oversite can reply.' }, 400);
    const prio = user ? premium.userInfo(user).on || communities.forUser(user.id).some(x => (x.role === 'owner' || x.role === 'co_owner') && premium.isPremium(x)) : false;   // Premium people and owners of Premium servers go to the top of the inbox
    const id = support.add(user ? user.id : null, topic, email || null, body, String(j.page || '').slice(0, 200), prio); console.log(`support: #${id} ${topic} from ${user ? (user.roblox_name || user.name) : email}`);
    return json(res, { ok: true, id }); }
  // a replay someone shared: anyone with the link can watch that one scene, without the radio, notes, callers or kills
  if ((m0r = path.match(/^\/replay\/([0-9a-f]{24})$/))) { const user = auth.currentUser(req), x = auth.limited(req, 'replayshare', 40, 60000) ? null : replay.shared(m0r[1]); if (!x) return msg(res, user, 'Replay not found', 'This link was turned off, or the scene was deleted.', { href: '/', label: 'Home' }, 404);
    return page(res, replayPage({ logo: LOGO, user, c: x.c, off: gameOf(x.c) === 'era' ? [0, 0] : mapOff(x.c), game: gameOf(x.c), units: unitsOf(x.c), scene: x.scene, au: gameOf(x.c) === 'era' })); }
  // the phone app: one page, installed from the browser; it signs in like the rest of the site
  // the Windows app (desktop/): where to get it, and the floating bar it shows
  if (path === '/download') return page(res, downloadPage({ logo: LOGO, user: auth.currentUser(req), v: deskgate.HIDDEN ? deskfiles.newest()?.v : '' }));
  if (path === '/download/windows') return deskgate.HIDDEN ? (deskfiles.send(req, res) || msg(res, auth.currentUser(req), 'Not ready yet', 'The newest version is still being built. Try again in a few minutes.', { href: '/download', label: 'Back' }, 503)) : redirect(res, INSTALLER);
  // the app looks here for a newer version, with the sign-in it already has
  if (path === '/download/app/latest.yml') { const f = deskfiles.feed(); res.writeHead(f ? 200 : 404, { 'content-type': 'text/yaml', 'cache-control': 'private, no-store' }); return res.end(f || ''); }
  if (/^\/download\/app\/OversiteCAD-Setup-[\d.]+\.exe$/.test(path)) return deskfiles.send(req, res) || json(res, { error: 'Not found.' }, 404);
  if (path === '/desk') { const user = auth.currentUser(req); if (!user) return redirect(res, '/?next=/desk'); if (!user.roblox_name) return redirect(res, `/dashboard?link=${encodeURIComponent('/desk')}`);
    if (url.searchParams.get('w') === 'phone') { const { c, role, oversight } = await access(req, url.searchParams.get('s') || ''); if (!c || !role || c.suspended || oversight) return html(res, deskPage({ user, w: 'nophone', servers: [] })); return html(res, phonePage({ ...(url.searchParams.has('wait') ? { wait: 1 } : {}), slug: c.slug, name: c.name, me: user.roblox_name || user.name || '', avatar: user.avatar || '', rid: String(user.roblox_id || ''), uid: user.id, game: gameOf(c), units: unitsOf(c), currency: c.settings.currency || '$', license: licenseCfg(c), setup: !phonesetup.done(c, user), pf: phonesetup.look(user), servers: communities.forUser(user.id).filter(x => !communities.byId(x.id)?.suspended).map(x => ({ slug: x.slug, name: x.name })) })); }
    if (url.searchParams.get('w') === 'laptop') return html(res, laptopPage({ user, servers: communities.forUser(user.id).filter(x => !communities.byId(x.id)?.suspended).map(x => ({ slug: x.slug, name: x.name })) }));
    return html(res, deskPage({ user, pf: phonesetup.look(user), app: deskfiles.newest()?.v || '', g: url.searchParams.get('g') === '1', w: url.searchParams.get('w') || '', servers: communities.forUser(user.id).filter(x => !communities.byId(x.id)?.suspended).map(x => ({ slug: x.slug, name: x.name, icon: /custom|discord/.test(profile.iconSource(communities.byId(x.id))?.kind) })) })); }   // icon: it has one of its own (not its owner's face)
  if (path === '/app') { const user = auth.currentUser(req); if (!user) return redirect(res, `/?next=${encodeURIComponent(url.pathname + url.search)}`); if (!user.roblox_name) return redirect(res, `/dashboard?link=${encodeURIComponent('/app')}`);
    return page(res, appPage({ logo: LOGO, user, g: url.searchParams.get('g') === '1', w: Object.hasOwn(WINDOWS, url.searchParams.get('w') || '') ? url.searchParams.get('w') : '', servers: communities.forUser(user.id).filter(x => !communities.byId(x.id)?.suspended).map(x => ({ id: x.id, slug: x.slug, name: x.name, role: x.role })) })); }
  if (path === '/sw.js') { const b = readFileSync(join(ROOT, 'sw.js')); res.writeHead(200, { 'content-type': TYPES['.js'], 'cache-control': 'no-cache', 'content-length': b.length }); return res.end(b); }
  if (path.startsWith('/api/')) return globalApi(req, res, path.slice(5));
  return serve(req, res, path); };

// a model's size once unpacked (the last four bytes of a gzip), so the 3D map's loading bar counts to the right number
const modelSize = f => { const n = statSync(f).size, h = openSync(f, 'r'), b = Buffer.alloc(4); try { readSync(h, b, 0, 4, n - 4); } finally { closeSync(h); } return b.readUInt32LE(0); };
const serve = (req, res, url) => {
  const file = normalize(join(ROOT, url));
  // a big 3D model is kept only gzipped (era-3d.glb.gz) and goes out compressed; every browser takes gzip
  if (file.startsWith(ROOT + sep) && /\.glb$/i.test(file) && !existsSync(file) && existsSync(file + '.gz')) {
    res.writeHead(200, { 'content-type': 'model/gltf-binary', 'content-encoding': 'gzip', 'x-file-size': modelSize(file + '.gz'), 'content-length': statSync(file + '.gz').size, 'cache-control': 'public, max-age=86400' }); return createReadStream(file + '.gz').pipe(res); }
  if (!file.startsWith(ROOT + sep) || /\.(py|md)$/i.test(file) || !existsSync(file) || !statSync(file).isFile()) return msg(res, auth.currentUser(req), 'Page not found', 'That page does not exist, or it has moved. Check the address.', { href: '/', label: 'Home' }, 404);
  const ext = extname(file).toLowerCase();
  const au = ext === '.js' && /[?&]au=1/.test(req.url), enc = squash.accepts(req);   // au: an Australian server's wording
  if (['.js', '.mjs', '.css', '.json', '.html', '.svg', '.webmanifest'].includes(ext) && (enc || au)) { const st = statSync(file);
    return squash.file(file, `${st.mtimeMs}:${st.size}`, enc, au ? auText : null).then(b => { if (res.destroyed) return; res.writeHead(200, { 'content-type': TYPES[ext], 'content-length': b.length, ...(enc ? { 'content-encoding': enc } : {}), vary: 'accept-encoding', 'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=86400' }); res.end(b); },
      e => { console.log('file', url, e.message); if (!res.headersSent) { res.writeHead(500); res.end(); } }); }
  res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'content-length': statSync(file).size, 'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=86400' }); createReadStream(file).pipe(res); };   // the size lets the 3D map show its download progress

// ── private preview lock: a numeric access code, remembered in a cookie for 30 days ──
const sign = v => createHmac('sha256', 'oversite-preview:' + CODE).update(v).digest('hex');
const COOKIE = 'ov_access';
const hasAccess = req => { if (!CODE) return true; const m = /(?:^|;\s*)ov_access=([0-9a-f]{64})/.exec(req.headers.cookie || ''); if (!m) return false;
  const want = Buffer.from(sign(CODE)), got = Buffer.from(m[1]); return want.length === got.length && timingSafeEqual(want, got); };
const attempts = new Map();
const ipOf = auth.clientIp;
const lockPage = (m = '') => { const n = Math.min(8, Math.max(4, CODE.length || 4)); return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Oversite CAD: Free ERLC CAD, MDT and Dispatch for ER:LC Servers</title>${pages.seoHead('Oversite CAD: Free ERLC CAD, MDT and Dispatch for ER:LC Servers', { path: '/', ld: pages.SITE_LD })}
<link rel="icon" href="/favicon.ico?v=5" sizes="32x32"><link rel="icon" type="image/png" sizes="192x192" href="/icon-search-192.png"><link rel="icon" type="image/png" sizes="48x48" href="/icon-search-48.png"><link rel="icon" type="image/svg+xml" href="/icon-tab.svg?v=5"><link rel="icon" type="image/png" href="/icon-tab.png?v=5"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=4"><link rel="manifest" href="/manifest.webmanifest?v=4"><meta name="apple-mobile-web-app-title" content="Oversite"><meta name="application-name" content="Oversite"><meta name="theme-color" content="#0D1416">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600&display=swap" rel="stylesheet">
<style>
:root{color-scheme:dark;--ink:#F0F2F5;--dim:#8C9098;--faint:#5B5F66;--hair2:rgba(240,242,245,.14)}*{box-sizing:border-box}html,body{height:100%;margin:0}
body{font:15px/1.45 "Geist",system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:#386069;overflow:hidden}
.map{position:fixed;inset:0;background:#386069 url(/liberty-county.jpg) center/cover no-repeat;filter:brightness(.55) saturate(.9)}
.map::after{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 50% 40%,rgba(11,11,12,.35),rgba(11,11,12,.78))}
.wrap{position:fixed;inset:0;display:grid;place-items:center;padding:16px}
form{text-align:center;width:min(440px,100%)}
.mark{display:flex;justify-content:center;margin:0 auto 18px}.mark img{height:58px;width:auto;display:block}
h1{margin:0;font-size:22px;font-weight:300;letter-spacing:-.02em}h1 b{font-weight:600}
p{margin:6px 0 0;color:var(--dim);font-size:13px}
.boxes{display:flex;gap:10px;justify-content:center;margin:26px 0 18px;cursor:text}
.boxes i{width:52px;height:64px;border-radius:12px;background:rgba(13,13,15,.62);border:1px solid var(--hair2);display:grid;place-items:center;font-style:normal;font-size:28px;font-weight:500;transition:border-color .15s}
.boxes i.on{border-color:rgba(240,242,245,.5)}.boxes i.cur{border-color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)}
form.err .boxes i{border-color:#E24B4B}form.shake .boxes{animation:shake .4s}
@keyframes shake{20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(4px)}}
input{position:absolute;opacity:0;width:1px;height:1px;left:-9999px}
.hint{color:var(--faint);font-size:12px}.msg{color:#F0A0A0;font-size:13px;margin:0 0 8px}
@media (max-width:420px){.boxes{gap:6px}.boxes i{width:44px;height:56px;font-size:24px}}
@media (prefers-reduced-motion:reduce){form.shake .boxes{animation:none}}
</style>${pages.INTRO_HEAD}</head><body><div class="map"></div><div class="wrap">
<form method="post" action="/unlock" autocomplete="off" id="f" class="${m ? 'err shake' : ''}">
<div class="mark"><img src="data:image/png;base64,${LOGO}" alt=""></div>
<h1><b>Oversite</b> is in private preview</h1><p>Enter your ${['four', 'five', 'six', 'seven', 'eight'][n - 4]}-digit access code.</p>
<label class="boxes" id="boxes" for="code">${'<i></i>'.repeat(n)}</label>
<input id="code" name="code" inputmode="numeric" pattern="[0-9]*" maxlength="${n}" autofocus aria-label="Access code">
${m ? `<p class="msg">${m}</p>` : ''}<span class="hint">Remembered on this browser for 30 days.</span></form></div>
<script>
const f=document.getElementById('f'),inp=document.getElementById('code'),cells=[...document.querySelectorAll('#boxes i')],N=${n};
const paint=()=>{const v=inp.value.replace(/\\D/g,'').slice(0,N);inp.value=v;cells.forEach((c,i)=>{c.textContent=v[i]||'';c.className=v[i]?'on':(i===v.length?'cur':'');});if(v.length===N)f.submit();};
inp.addEventListener('input',paint);document.getElementById('boxes').addEventListener('click',()=>inp.focus());document.addEventListener('click',()=>inp.focus());
f.addEventListener('animationend',()=>f.classList.remove('shake'));paint();inp.focus();
</script></body></html>`; };
const unlock = (req, res, code, next = '/') => { auth.prune(attempts); const ip = ipOf(req), a = attempts.get(ip) || { n: 0, until: 0 };
  if (Date.now() < a.until) return html(res, lockPage('Too many tries. Wait a minute and try again.'), 429);
  if (code && code === CODE) { attempts.delete(ip); const secure = (req.headers['x-forwarded-proto'] || '').startsWith('https') ? '; Secure' : '';
    return redirect(res, next, { 'set-cookie': `${COOKIE}=${sign(CODE)}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax${secure}` }); }
  a.n++; if (a.n >= 5) { a.n = 0; a.until = Date.now() + 60000; } attempts.set(ip, a); return html(res, lockPage('That code is not right.'), 401); };
const gate = async (req, res) => {
  const url = new URL(req.url, 'http://x'), path = url.pathname;
  if (path === '/health' || path === '/liberty-county.jpg' || path === '/intro-splash.js' || /^\/(apple-touch-icon(-precomposed)?\.png|icon-(192|512|maskable-512|tab|search-192|search-48)\.png|icon-tab\.svg|manifest\.webmanifest|app\.webmanifest|sw\.js|favicon\.ico)$/.test(path) || path === '/privacy' || path === '/terms' || path === '/refunds' || path === '/developers') return route(req, res);   // legal pages stay public so Roblox and Discord can link to them
  if (!CODE && (path === '/lock' || path === '/unlock')) return redirect(res, '/');   // the site is open: no code screen to show
  if (path === '/desktop/build') { if (req.method !== 'PUT' || auth.limited(req, 'deskbuild', 120, 600000)) return json(res, { error: 'Not found.' }, 404); const r = await deskfiles.take(req, url.searchParams); return json(res, r.body, r.status); }   // GitHub's build job hands over a new version of the Windows app
  if (path === '/unlock' && req.method === 'POST') { const f = await formBody(req); return unlock(req, res, String(f.get('code') || '').trim()); }
  if (path === '/lock') return html(res, lockPage(), 200, { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0` });
  if (path === '/robots.txt' || path === '/sitemap.xml') return route(req, res);   // search engines read these even while the site is locked
  const q = url.searchParams.get('code'); if (q && CODE && !hasAccess(req)) { url.searchParams.delete('code'); return unlock(req, res, q.trim(), url.pathname + (url.search || '')); }
  if (hasAccess(req) || path === '/api/stripe/webhook' || path === '/api/discord/interactions' || path.startsWith('/api/bot/')) return route(req, res);
  if (path.includes('/api/')) return json(res, { error: 'locked' }, 401);
  return html(res, lockPage(), path === '/' ? 200 : 401); };   // the front door answers 200, so search engines can list Oversite while it's in preview

const site = http.createServer((req, res) => { const wait = activity.learn(req); return wait ? wait.then(() => answer(req, res)) : answer(req, res); });   // a customer's bot's window is looked up the first time
const answer = (req, res) => {
  if (handoff(req, res, { db: _hdb, dir: dirname(DB_FILE), file: DB_FILE })) return;   // moving to a new server (app/handoff.mjs)
  // on every answer: no sniffing file types, no other site framing Oversite (clickjacking), no plugins, and https only once seen over https
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  const act = activity.inside(req) || (/^\/\?(?=.*\bframe_id=)(?=.*\binstance_id=)/.test(req.url || '') && !!activity.HOST); res.act = act;
  res.setHeader('content-security-policy', act ? activity.FRAMES : "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
  if ((req.headers['x-forwarded-proto'] || '').startsWith('https')) res.setHeader('strict-transport-security', 'max-age=15552000');
  const host = (req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
  if (CANON.startsWith('www.') && host === CANON.slice(4)) { res.writeHead(301, { location: `https://${CANON}${req.url}`, 'cache-control': 'no-store' }); return res.end(); }
  (async () => { if (await activity.route(req, res)) return; return gate(req, res); })().catch(e => { console.error(e); if (res.headersSent) return res.end();
    if ((req.url || '').startsWith('/api/') || /json/.test(req.headers.accept || '') && !/html/.test(req.headers.accept || '')) return json(res, { error: 'Server error.' }, 500);
    let u = null; try { u = auth.currentUser(req); } catch {}   // the database may be what broke
    msg(res, u, 'Something went wrong', 'Oversite hit an error loading this page. Try again in a moment. If it keeps happening, let us know.', { href: '/', label: 'Home' }, 500); }); };
{ const inDiscord = activity.upgrade(PORT);   // live updates inside Discord, and the radio everywhere
  site.on('upgrade', (req, sock, head) => { let m = null, u; try { u = new URL(req.url, 'http://x'); m = /^\/c\/([a-z0-9-]{3,32})\/api\/radio\/live$/i.exec(u.pathname); } catch (e) {} if (!m) return inDiscord(req, sock, head); sock.on('error', () => sock.destroy()); radioLive(req, sock, head, m[1], u.searchParams).catch(e => { console.log('radio connect:', e.stack?.split('\n').slice(0, 2).join(' ')); sock.destroy(); }); }); }
site.listen(PORT, () => console.log(`Oversite on http://localhost:${PORT} (${communities.all().length} communities; ${CODE ? 'preview lock on' : 'site open'}; Discord sign-in ${auth.discordReady() ? 'on' : 'off'})`));
// Status & Updates: what each part of a server looks like right now (see app/status.mjs for what the states mean)
const probeStatus = c => { const f = feeds.get(c.id), t = Date.now(), watching = !!f && f.clients.size > 0, E = c.settings.profile?.erlc, P = { cad: { s: 'ok' } };
  if (!communities.key(c.id)) P.erlc = { s: 'down', why: 'No ER:LC server key is connected. The owner adds it in Settings → General.' };
  else if (watching && f.lastErr && t - f.lastErr.at < 120000) P.erlc = { s: [401, 403].includes(f.lastErr.status) ? 'down' : 'deg', why: `ER:LC answered ${f.lastErr.status}${f.lastErr.message ? ': ' + f.lastErr.message : ''}` };
  else if ((watching && f.snap && t - f.snap.t < 60000) || (E?.at && t - E.at < 6 * 60000)) P.erlc = { s: 'ok' };
  else P.erlc = watching ? { s: 'deg', why: 'No answer from ER:LC in the last minute.' } : { s: 'idle' };
  P.live = !watching ? { s: 'idle' } : !f.snap ? { s: 'deg', why: 'Waiting for the first update from ER:LC.' } : t - f.snap.t < 20000 ? { s: 'ok' }
    : t - f.snap.t < 90000 ? { s: 'deg', why: `The last update came ${Math.round((t - f.snap.t) / 1000)} seconds ago.` } : { s: 'down', why: 'No position updates for over a minute and a half.' };
  P.discord = !c.settings.discord?.guild_id ? { s: 'off' } : discordlink.ready() ? { s: 'ok' } : { s: 'down', why: 'Oversite’s Discord connection isn’t set up.' };
  P.voice = voice.voiceSettings(c).on && premium.isPremium(c) ? { s: 'ok' } : { s: 'off' };
  try { communities.byId(c.id); P.db = { s: 'ok' }; } catch (e) { P.db = { s: 'down', why: 'Oversite couldn’t read this server’s saved data.' }; }
  return P; };
srvStatus.start(probeStatus);
// Replay and the phone app hear what bots hear. A server with someone on shift who has the app on their phone keeps being read, so
// their alerts come even when nobody has the CAD open
bots.tap((c, ev, d) => { if (!features.on(c, 'replay')) return; if (ev === 'unit.status') replay.event(c.id, 'status', { unit: d.unit, st: d.status, label: d.label, by: d.by }); if (ev === 'panic') replay.event(c.id, 'panic', { unit: d.unit, by: d.player, where: d.where, x: d.x ?? null, z: d.z ?? null }); });
bots.tap((c, ev, d) => push.heard(c, ev, d, k => callhist.get(c.id, k)));
push.wire({ snapOf: id => { const s = feeds.get(id)?.snap; return s && Date.now() - s.t < 60000 ? s.body : null; }, locked: (c, u, role, k) => k === 'dispatch' ? lockedOut(c, u, role, k) : lockedOutAll(c, u, role, k) });
onEvent((cid, e) => { if ((e.type === 'leave.decided' || e.type === 'application.decided') && e.user) { const c = communities.byId(cid); if (c) push.answered(c, e).catch(() => {}); } });
setInterval(() => { try { for (const id of push.awake()) { const c = communities.byId(id); if (c && !c.suspended && communities.key(id) && !(feeds.get(id)?.clients.size)) feedFor(c).snapshot().catch(() => {}); } } catch (e) { console.log('push awake:', e.message); } }, 10000);
const cityHands = { call: civ.cityCall, clear: (c, key, by) => clearCall(c, key, by), note: (c, key, by, text) => { const r = callhist.addNote(c.id, key, by, text); if (r?.notes) feedFor(c).bcast('callnote', JSON.stringify({ key, notes: r.notes })); }, off: mapOff,
  command: (c, cmd) => staff.commandAs(c, communities.key(c.id), cmd, 'Oversite Living City'), cast: (c, d) => feedFor(c).bcast('city', JSON.stringify(d)), isClear: (c, key) => !!clearedCalls(communities.byId(c.id) || c)[key] }; city.wire(cityHands); cases.wire({ ...cityHands, command: (c, cmd) => staff.commandAs(c, communities.key(c.id), cmd, 'Oversite Investigations') });
lives.wire({ ...cityHands, command: (c, cmd) => staff.commandAs(c, communities.key(c.id), cmd, 'Oversite Secret Lives'), alert: (c, uids, title, body, url) => push.notify(c, uids, 'life', { title, body, url: url || `/app?s=${c.slug}`, tag: 'life:' + c.id }).catch(() => {}) });
// a story keeps its server being read with no CAD open, and so do people waiting for one to start
setInterval(() => { for (const [id, gap] of lives.awake()) try { const c = communities.byId(id); if (!c || c.suspended || !communities.key(id) || !features.on(c, 'lives') || feeds.get(id)?.clients.size || Date.now() - lives.seenAt(id) < gap) continue; if (gap && !lives.cfg(c).every) continue; feedFor(c).snapshot().catch(() => {}); } catch (e) { console.log('lives awake:', e.message); } }, 10000);
gametime.wire({ look: id => id ? phonesetup.look(users.byId(id)) : null, can: c => !!communities.key(c.id), send: (c, cmd) => staff.commandAs(c, communities.key(c.id), cmd, 'Oversite Game Time') });
setInterval(() => { try { gametime.sweep(); } catch (e) { console.log('game time:', e.message); } }, 30000);
setInterval(() => { try { city.prune(); } catch (e) { console.log('city prune:', e.message); } }, 6 * 3600000);
const pruneReplay = () => replay.prune(premium.isPremium).catch(e => console.log('replay prune:', e.message)); setTimeout(pruneReplay, 60000); setInterval(pruneReplay, 1800000);
process.once('SIGTERM', () => { try { replay.flush(); } catch (e) {} process.exit(0); });
// automations act through the CAD's live stream, the staff command queue and the dispatch board
automations.wire({ alert: (c, depts, title, text) => feedFor(c).bcast('autoalert', JSON.stringify({ depts, title, text })), command: (c, cmd) => staff.commandAs(c, communities.key(c.id), cmd, 'Oversite Automations'),
  call: (c, dept, where, text) => civ.autoCall(c, dept, where, text) });
// the Oversite bot's slash commands read the same live data as the CAD
const PUBLIC = () => (process.env.PUBLIC_URL || `https://${CANON}`).replace(/\/$/, '');
const interactionsUrl = () => `${PUBLIC()}/api/discord/interactions`;
const DEPT_NAME = { pd: 'Law Enforcement', fd: 'Fire Department', dot: 'Transportation' };
const callKey = k => String(`${k.CallNumber ?? k.Description ?? ''}@${k.StartedAt ?? ''}`).replace(/[^\w .:@#-]/g, '').slice(0, 120);
// what's live on a server right now (players, open calls with who is on them), and its units by department: for Discord commands and bots
const liveView = async c => { const f = feedFor(c), s = await f.snapshot(), E = c.settings.profile?.erlc, cl = clearedCalls(c), st = callStates(c); let j = {};
    if (s.status === 200) try { j = JSON.parse(f.withExtra ? f.withExtra(s.body) : s.body); } catch (e) {}
    const calls = (Array.isArray(j.EmergencyCalls) ? j.EmergencyCalls : []).filter(k => !cl[callKey(k)]).map(k => { const x = st[callKey(k)];
      return { key: callKey(k), team: k.Team || '', description: k.Description || '', where: k.PositionDescriptor || '', started: k.StartedAt ? k.StartedAt * 1000 : null, units: x ? [x.unit, ...(x.more || []).map(m => m.name)].filter(Boolean) : [] }; });
    return { live: s.status === 200, players: Array.isArray(j.Players) ? j.Players : [], max: j.MaxPlayers ?? E?.max ?? null, join: j.JoinKey || E?.join_key || '', calls, last: E?.at && E.players != null ? { players: E.players, at: E.at } : null }; };
const unitsView = (c, s) => { const teams = c.settings.teams || {}, D = c.settings.depts || {}, st = police.statuses(c.id);
    return ['pd', 'fd', 'dot'].filter(d => features.on(c, 'dept_' + d)).map(d => ({ key: d, name: D[d]?.name || DEPT_NAME[d],
      units: s.players.filter(p => teams[p.Team] === d).map(p => { const [name, rid] = String(p.Player || '').split(':'), cs = p.Callsign || ''; return { name, roblox_id: rid || null, callsign: cs, status: st[cs] || st[name] || '' }; }) })); };
// clearing a call off the board for everyone, and a unit's 10-code: from the CAD and from bots
const clearCall = (c, k, by) => { if (!/^[\w .:@#-]{1,120}$/.test(k)) return { error: 'Bad call.' };
    const s = communities.byId(c.id).settings, now = Date.now(); s.cleared = Object.fromEntries(Object.entries(clearedCalls(c, s)).filter(([, t]) => now - t < 12 * 3600000).slice(-300)); s.cleared[k] = now;
    for (const d of feeds.get(c.id)?.callLinks?.[k] || []) { s.cleared[d] = now; if (s.callstate) delete s.callstate[d]; }   // the calls linked into it go with it
    if (s.callstate) delete s.callstate[k]; try { callhist.cleared(c.id, k, by); } catch (e) {}
    communities.saveSettings(c.id, s); c.settings.cleared = s.cleared; feedFor(c).bcast('callclear', JSON.stringify({ key: k, by })); bots.emit(c, 'call.cleared', { key: k, by }); return { ok: true }; };
// the unit a bot means, as the board knows it: a callsign said on the radio ("D 319") is the one a player has in game or typed in the
// CAD ("D-319"), whatever its case, spaces or dashes; with none like it, the player by their Roblox name; else as sent
const boardUnit = async (c, unit, name) => { const u = String(unit || '').trim(), N = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!u && !name) return u; let v = null; try { v = await liveView(c); } catch (e) { return u; }
  const P = v?.players || [], want = N(u), byCs = want && P.find(p => p.Callsign && N(p.Callsign) === want); if (byCs) return byCs.Callsign;
  const nm = N(name), byName = nm && P.find(p => N(String(p.Player || '').split(':')[0]) === nm); if (byName) return byName.Callsign || String(byName.Player).split(':')[0];
  return u; };
const setUnitStatus = (c, unit, st, by, quiet) => { const r = police.setStatus(c.id, unit, st, by); if (r.ok) { feedFor(c).bcast('unitstatus', JSON.stringify({ unit: r.unit, st: r.st })); bots.emit(c, 'unit.status', { unit: r.unit, status: r.st, label: r.label, by }); if (!quiet) airdesk.status(c, r.unit, r.st); if (fireops.status(c.id, r.unit, r.label || r.st, callStates(communities.byId(c.id) || c))) fireNews(c, 'inc'); } return r; };
// a status somebody picked, and the call that unit is on, kept in step: available, returning or out of service takes it off the call (which
// waits for a unit again if nobody else is on it), en route and on scene move the call along
const OFF_CALL = new Set(['10-8', '10-19', '10-7']), pickStatus = (c, unit, st, by) => { const r = setUnitStatus(c, unit, st, by); if (!r.ok) return r; const now = communities.byId(c.id) || c, gone = clearedCalls(now), me = m => String(m.name).toLowerCase() === r.unit.toLowerCase();
  for (const [k, v] of Object.entries(callStates(now))) { const L = [v.unit && { name: v.unit, dept: v.dept }, ...(v.more || [])].filter(m => m?.name); if (gone[k] || !L.some(me)) continue; const n = /^10-(23|97)$/.test(r.st) ? 2 : r.st === '10-76' ? 1 : 0;
    if (OFF_CALL.has(r.st)) { const [a, ...more] = L.filter(m => !me(m)); saveCallState(c, k, { unit: a?.name || '', dept: a?.dept || '', stage: a ? v.stage || 0 : 0, more, at: Date.now() }, by, { quiet: true }); } else if (n > (v.stage || 0)) saveCallState(c, k, { ...v, stage: n, at: Date.now() }, by, { quiet: true }); } return r; };
// the fire CAD's data changed: open screens fetch it again. What changed is never in here, since everyone on the CAD hears it
const fireNews = (c, k) => feedFor(c).bcast('fire', JSON.stringify({ k }));
// a panic button: every open CAD, every radio, automations and bots, until someone clears it
const raisePanic = (c, user, x, mic) => { const f = feedFor(c), p = { id: token(8), uid: user.id, by: user.roblox_name || user.name, rid: user.roblox_id || '', crew: [], x: null, y: null, where: '', ...x, at: Date.now() };
  f.panic(p); airdesk.panic(c, p, mic); if (features.on(c, 'automations')) automations.fire(c, 'panic', { unit: p.unit, player: p.by, dept: p.dept, where: p.where }); bots.emit(c, 'panic', { unit: p.unit, player: p.by, roblox_id: p.rid ? String(p.rid) : null, department: p.dept, crew: p.crew, where: p.where }); console.log(`panic: ${c.slug} ${p.unit || p.by} (${p.dept}) at ${p.where || 'unknown'}`); return p; };
// ── the dispatch radio (app/radio.mjs) ──
// why someone may not use a talkgroup, or null: it's for players whose department has it in its zone (server staff can use any)
const radioNo = async (c, user, role, ch) => { const tg = radio.GROUPS.get(ch); if (!features.on(c, 'radio')) return { error: `This server has switched this off: ${features.nameOf('radio')}.` };
  if (!bots.hasOversite(c, 'dispatch')) return { error: 'The radio comes with the Oversite Dispatch bot. The server’s owner links it in Settings, under Bots.', needBot: true }; if (!ch) return null; if (!tg) return { error: 'There is no such channel.' }; if (can(role, 'mod')) return null;
  const side = liveSide(c, user); if (side === 'civ') return { error: 'Radio is for department players. You’re on the civilian team in game.' }; if (side && !tg.depts.includes(side)) return { error: `${tg.name} isn’t in your department’s zone.` };
  const dep = side || tg.depts[0]; if (!features.on(c, 'dept_' + dep)) return { error: `This server has switched this off: ${features.nameOf('dept_' + dep)}.` }; const no = await lockedOut(c, user, role, dep); return no ? { error: no, locked: dep } : null; };
// a radio counts as someone watching: where people are, their callsigns and the calls keep being read with no CAD open
const radioRead = c => { const f = feedFor(c); f.lastClient = Date.now(); f.wake(); }; setInterval(() => { for (const c of radio.servers()) radioRead(c); }, 5000).unref();
// who someone is on this server right now, for a radio that has been on for a while
const radioWho = async (req, slug) => { const a = await access(req, slug), { c, user, role, oversight } = a, no = !c ? 'No such community.' : !user ? 'Sign in first.' : oversight ? 'You’re viewing this server as Oversite moderation, so nothing can be changed.' : c.suspended && !isSiteAdmin(user) ? 'This server is suspended.' : !role ? 'You are not a member of this community.' : !user.roblox_name ? 'Link your Roblox account first. Open the dashboard to link it.' : ''; return { ...a, no }; };
const radioLive = async (req, sock, first, slug, qs) => { let o = ''; try { o = new URL(req.headers.origin).host; } catch (e) {} if (!o || (o !== req.headers.host && !activity.ours(o))) return sock.end('HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n'); const hear = qs.get('hear') === '1';
  // a browser can't read why a connection was turned down, so it is let in, told, and closed
  const no = x => { const w = wsTake(req, sock, first, { msg() {}, gone() {} }); if (w) { w.send(JSON.stringify({ t: 'no', ...x })); setTimeout(() => w.close(4003), 300); } }; if (!hasAccess(req)) return no({ error: 'Open the site with its access code first.' });
  const { c, user, no: why } = await radioWho(req, slug); if (why) return no({ error: why }); const x = await radioNo(c, user, 'owner', ''); if (x) return no(x); radioRead(c); radio.connect(req, sock, first, { c, user, hear, tz: '' }); };
Object.assign(radio.hooks, { listen: t => airdesk.listen(t), tuned: ch => airdesk.tuned(ch), overhear: (r, ch) => voice.canOverhear(r.net.c.id, r.user, ch), panics: c => feeds.get(c.id)?.activePanics() || [], snap: c => { const s = feeds.get(c.id)?.snap; return s && Date.now() - s.t < 60000 ? s.body : null; },
  look: c => replay.look(communities.byId(c.id) || c), off: c => gameOf(c) === 'era' ? null : mapOff(communities.byId(c.id) || c), may: async (r, ch) => { const { c, user, role, no } = await radioWho(r.req, r.net.c.slug); return no ? { error: no } : radioNo(c, user, role, ch); } });
// what dispatch can see and do on the board
airdesk.wire({ fresh: c => communities.byId(c.id) || c, on: c => features.on(c, 'radio') && features.on(c, 'radio_ai') && bots.hasOversite(c, 'dispatch'), callsOn: c => features.on(c, 'calls'), lookups: c => features.on(c, 'pd_lookup'), live: (c, key) => sayLive(c, key), tz: (c, tz) => phonesetup.look(users.byId(c.owner_id))?.tz || tz,
  states: c => callStates(communities.byId(c.id) || c), cleared: c => clearedCalls(communities.byId(c.id) || c), save: (c, key, st, by) => saveCallState(c, key, st, by, { quiet: true }), status: (c, unit, st, by) => setUnitStatus(c, unit, st, by, true), clear: (c, key, by) => clearCall(c, key, by),
  note: (c, key, by, text) => { const r = callhist.addNote(c.id, key, by, text, 'unit'); if (r.ok) feedFor(c).bcast('callnote', JSON.stringify({ key: r.key, notes: r.notes })); return r; },
  send: (c, dept, where, text, pri, pos, unit) => { const key = civ.cityCall(c, dept, where, text, `Dispatch: for ${unit}`, pri, pos || [null, null]); bots.emit(c, 'call.created', { key, priority: pri, location: where, details: text, by: unit }); return key; },
  bolo: (c, by, b) => { if (!features.on(c, 'pd_bolos')) return { error: 'off' }; const r = police.create(c.id, { uid: 0, name: by, supervisor: false }, b, police.penalOf(c)); if (r.ok) { feedFor(c).bcast('pdrec', JSON.stringify(r.record)); recordEvent(c, r.record); } return r; },
  panic: (c, r) => { const f = feedFor(c); if (!features.on(c, 'panic') || !r.dept || f.activePanics().some(p => p.uid === r.user.id)) return; const at = r.net.at.get(r.rid), o = gameOf(c) === 'era' ? [0, 0] : mapOff(c), A = 2000 / 5355; raisePanic(c, r.user, { dept: r.dept, unit: r.unit, crew: [r.name], x: at && Number.isFinite(at.x) ? Math.round((at.x + o[0]) * A * 10) / 10 : null, y: at && Number.isFinite(at.z) ? Math.round((at.z + o[1]) * A * 10) / 10 : null, where: at ? [at.postal && 'Postal ' + at.postal, at.street].filter(Boolean).join(', ') : '' }, false); } });
// the radio's own check of the services it needs, once after a start (RADIO_CHECK: how many ms after, 0 for never)
if (process.env.CAD_LINK_SECRET && +(process.env.RADIO_CHECK ?? 20000)) setTimeout(() => airdesk.check().then(() => console.log(airdesk.line()), e => console.log('radio check:', e.message)), +(process.env.RADIO_CHECK ?? 20000));
bots.gate(c => features.on(c, 'bots')); bots.limit((c, i) => i < bots.max(premium.isPremium(c)));
career.hooks.shift = (cid, kind, d) => { const c = communities.byId(cid); if (c) bots.emit(c, kind, d); };
discordbot.app().catch(() => null);   // whether the CAD can open inside Discord, known before the first /cad
discordbot.wire({ community: gid => communities.withDiscord().find(c => String(c.settings.discord?.guild_id) === gid) || null, on: c => features.on(c, 'discordcmds'), link: c => `${PUBLIC()}/${c.slug}`,
  coursesOn: c => features.on(c, 'courses'),
  // who a Discord user is on this server, for /course: their Oversite account and rank (Discord staff roles count), or why not
  courseUser: async (c, did) => { const u = did && users.byDiscord(did); if (!u) return `Sign in to Oversite with this Discord account first, then try again: ${PUBLIC()}/auth/discord`;
    let role = staffRole(c, u); const lvl = await discordlink.levelFor(c, did).catch(() => null); if (lvl) role = discordlink.higher(role || 'member', lvl);
    return role ? { user: u, role } : `You aren’t a member of ${c.name} on Oversite yet. Join it with its invite code, then try again.`; },
  snapshot: liveView, units: unitsView,
  lookup: (c, plate) => police.vehicle(c.id, plate),
  canLookup: async (c, did) => { const u = did && users.byDiscord(did); if (!u) return `Sign in to Oversite with this Discord account first, then try again: ${PUBLIC()}/auth/discord`;
    if (!features.on(c, 'pd_lookup')) return 'This server has switched off plate lookups.';
    let role = staffRole(c, u); const lvl = await discordlink.levelFor(c, did).catch(() => null); if (lvl) role = discordlink.higher(role || 'member', lvl);
    if ((ROLE_RANK[role] || 0) >= ROLE_RANK.mod) return true;
    const f = feedFor(c), me = String(u.roblox_name || '').toLowerCase(); let j = {}; try { j = f.snap ? JSON.parse(f.snap.body) : {}; } catch (e) {}
    if (me && (j.Players || []).some(p => String(p.Player || '').split(':')[0].toLowerCase() === me && (c.settings.teams || {})[p.Team] === 'pd')) return true;
    return 'Only staff, and players on a police team in game right now, can look up plates.'; } });
// putting the commands in a linked Discord, remembered on the server so it's done once
const addCommands = async c => { const r = await discordbot.register(c.settings.discord.guild_id), cc = communities.byId(c.id); if (!cc?.settings.discord) return r;
  cc.settings.discord = { ...cc.settings.discord, cmds: r.ok ? r.version : 0, cmdsErr: r.error || '' }; communities.saveSettings(c.id, cc.settings); c.settings.discord = cc.settings.discord; return r; };
const addCommandsEverywhere = async () => { if (!discordbot.connected() || !discordlink.ready()) return;
  for (const c of communities.withDiscord()) { if (discordbot.current(c.settings.discord) || c.settings.discord.cmdsErr) continue; await addCommands(c).catch(() => null); await new Promise(r => setTimeout(r, 1500)); } };
setTimeout(async () => { const s = await discordbot.ready(interactionsUrl()); console.log('discord commands:', s); if (s === 'on') { addCommandsEverywhere(); discordbot.watch(ids => activity.store('activity_covered', { _guilds: ids })); } }, 20000);
const discordCmdsInfo = async () => { let a = null, err = ''; try { a = await discordbot.app(true); } catch (e) { err = e.message; }
  const L = communities.withDiscord(); return { ready: discordlink.ready() && !!a, error: err || undefined, name: a?.name || '', endpoint: a?.endpoint || '', ours: interactionsUrl(), connected: discordbot.connected(), activity: !!a?.embedded,
    linked: L.length, added: L.filter(c => discordbot.current(c.settings.discord)).length, failed: L.filter(c => c.settings.discord.cmdsErr).length }; };
// a record changing on file (served, recalled, denied, cleared, a stop ending); an approval goes out as record.created instead
// a character's change goes to the player behind it
const licenseChanged = (c, j, x) => { const ch = chars.byKey(c.id, j.rid), u = ch ? users.byId(ch.user_id) : /^\d{1,20}$/.test(String(j.rid || '')) ? users.byRoblox(String(j.rid)) : null, end = x.until ? ' until ' + new Date(x.until).toUTCString().slice(5, 16) : '';
  if (u) civ.note(c.id, u.id, x.status === 'Valid' ? `Your ${x.name.toLowerCase()} was reinstated by ${x.by}.` : `Your ${x.name.toLowerCase()} was ${x.status.toLowerCase()}${end} by ${x.by}: ${x.reason}`);
  console.log(`licenses: ${c.slug} ${x.kind} ${x.was} -> ${x.status} by ${x.by}`);
  bots.emit(c, 'license.updated', { roblox_id: /^\d{1,20}$/.test(String(j.rid || '')) ? String(j.rid) : null, roblox_name: String(j.name || '') || null, discord_id: u?.discord_id || null, license: x.kind, license_name: x.name, status: x.status, was: x.was, until: x.until, reason: x.reason, by: x.by, at: x.at }); };
const recordChanged = (c, r, action, who) => { if (!['approve', 'backup', 'respond'].includes(action)) bots.emit(c, 'record.updated', { ...r, action, action_by: who }); };
const recordEvent = (c, r) => { bots.emit(c, 'record.created', r); fines.issued(c, r); if (!features.on(c, 'automations')) return; automations.fire(c, 'record', { kind: r.kind, subject: r.subject || '', plate: r.plate || '', by: r.by || '', charges: (r.charges || []).map(x => x.title).join(', '), reason: r.reason || '' }); };
// what /admin shows about alerts and backups
const alertsInfo = () => { const L = backup.list(), d = backup.disk(); let last = null; try { last = JSON.parse(siteSettings.get('backup_last') || 'null'); } catch (e) {}
  return { alerts: alerts.ready(), offsite: backup.offsite(), last, backups: L.slice(0, 6).map(b => ({ name: b.name, kind: b.kind, size: b.size, at: b.at })), count: L.length, disk: d && { used: d.used, free: d.free } }; };
indexes.build(); backup.start();
setTimeout(async () => { const r = await auth.checkSignIn(PUBLIC()); for (const [k, v] of Object.entries(r)) { console.log(`sign-in check: ${k} ${v === 'invalid_grant' ? 'keys ok' : 'PROBLEM: ' + v}`);
  if (v === 'invalid_client') alerts.send('signin-' + k, `${k === 'discord' ? 'Discord' : 'Roblox'} sign-in is broken`, `${k === 'discord' ? 'Discord' : 'Roblox'} refused Oversite's client ID or secret (invalid_client). Update the ${k === 'discord' ? 'DISCORD' : 'ROBLOX'}_CLIENT_SECRET variable in Railway.`, 'crit'); } }, 5000);
// ER:LC failing for many servers at once is ER:LC's problem or Oversite's, not one owner's key: tell Oversite's owners
setInterval(() => { const S = srvStatus.snapshot(), bad = S.filter(P => P.erlc && ['deg', 'down'].includes(P.erlc.s)), live = S.filter(P => P.erlc && ['ok', 'deg', 'down'].includes(P.erlc.s));
  if (bad.length >= 3 && bad.length >= live.length / 2) alerts.send('erlc-wide', 'ER:LC is failing for many servers', `${bad.length} of ${live.length} servers can’t read ER:LC right now. The most common answer: ${bad.map(P => P.erlc.why).filter(Boolean).sort((a, b) => bad.filter(P => P.erlc.why === b).length - bad.filter(P => P.erlc.why === a).length)[0] || 'none'}`, 'crit'); }, 5 * 60000);
// once a day, a short summary, so a quiet channel means things are fine rather than that alerts stopped
setInterval(() => { const d = new Date(), day = d.toISOString().slice(0, 10); if (d.getUTCHours() !== 13 || siteSettings.get('digest_day') === day) return; siteSettings.set('digest_day', day);
  const all = communities.all(), watching = [...feeds.values()].filter(f => f.clients.size).length, L = backup.list(), disk = backup.disk();
  alerts.send('digest', 'Oversite today', [`${all.length} servers, ${watching} with the CAD open right now`, L[0] ? `Last backup ${Math.round((Date.now() - L[0].at) / 60000)} minutes ago, ${(L[0].size / 1048576).toFixed(1)} MB (${L.length} kept)` : 'No backups yet',
    disk ? `Disk ${Math.round(disk.used * 100)}% used` : ''].filter(Boolean).join('\n'), 'info', true); }, 10 * 60000);
// a crash: say so before Railway restarts the process; a promise nobody caught: say so and keep going
process.on('uncaughtException', e => { console.error('uncaught:', e); alerts.send('crash', 'Oversite crashed and is restarting', String(e?.stack || e).slice(0, 1800), 'crit').finally(() => setTimeout(() => process.exit(1), 500)); setTimeout(() => process.exit(1), 4000); });
process.on('unhandledRejection', e => { console.error('unhandled rejection:', e); alerts.send('rejection', 'Oversite hit an error it didn’t handle', String(e?.stack || e).slice(0, 1800), 'warn'); });
staff.startHistory(); bounds.start(feedFor, id => communities.key(id));
arrests.onArrest((c, e) => bots.emit(c, 'arrest.logged', e)); arrests.start(feedFor, id => communities.key(id), logsArrests);
fines.onChange((c, ev, f) => bots.emit(c, ev, f)); civ.hooks.finePaid = (cid, id) => { const c = communities.byId(cid); if (c) fines.paidInBank(c, id); };
rdm.onFlag((c, e) => bots.emit(c, 'rdm.flagged', e)); rdm.start(feedFor, id => communities.key(id), c => premium.isPremium(c) && features.on(c, 'staff') && features.on(c, 'st_rdm'));
helpspam.start(feedFor, id => communities.key(id), c => premium.isPremium(c) && features.on(c, 'staff') && features.on(c, 'st_modcalls'));
joincheck.start(feedFor, id => communities.key(id), c => premium.isPremium(c) && features.on(c, 'staff') && features.on(c, 'st_joincheck'), PUBLIC);
cmdq.start(staff.send, async c => { const s = await feedFor(c).snapshot(); if (s.status !== 200) return null; try { return (JSON.parse(s.body).Players || []).length; } catch (e) { return null; } }, id => communities.key(id));   // queued commands and temporary bans safezones.start(feedFor, id => communities.key(id)); career.start(feedFor, id => communities.key(id), (cid, body) => { staffhub.observe(cid, body); const cc = communities.byId(cid); if (cc) monitorRead(cc, body); });
supporter.start(); civ.start();
// business shifts end when the worker leaves the server or the civilian team; loans take their weekly payment
setInterval(() => { for (const c of communities.all()) { try { civbiz.sweep(c, uid => { const u = users.byId(uid); return u ? liveSide(c, u) : undefined; }); } catch (e) { console.log('civbiz:', e.message); } } }, 120000); premium.sweepBoosts(); setInterval(() => { const n = premium.sweepBoosts(); if (n) console.log(`premium: ${n} boost${n === 1 ? '' : 's'} ended with the booster's Premium`); }, 10 * 60000); profile.startDirectory(id => feeds.get(id)?.snap);
// once: the old owner link left extra "Owner" members behind; on servers a site admin made, they go back to plain members
// (in-game staff still get their in-game rank in the CAD), and the server's creator can sort out anyone else from the Team tab
// Premium launch: servers Oversite's own team runs get it for good; every server that existed before gets 30 days free, so nobody loses the Staff CAD or voice overnight
for (const c of communities.all()) if (gameOf(c) === 'era' && gameDepts(c.settings, 'era')) communities.saveSettings(c.id, c.settings);   // Australian servers still on the American department names
if (!siteSettings.get('premium_founding_1')) { let a = 0, f = 0;
  for (const c of communities.all()) { if (premium.isPremium(c)) continue; if (isSiteAdmin(users.byId(c.owner_id))) { premium.grant(c.id, 0, 'launch'); a++; } else { premium.grant(c.id, 30, 'founding'); f++; } }
  siteSettings.set('premium_founding_1', String(Date.now())); console.log(`premium: launch grants, ${a} forever (Oversite's own), ${f} founding servers for 30 days`); }
// a gift from Oversite: everyone's own Premium for a month (October 2026), once. Nobody's later end date is shortened.
if (!siteSettings.get('premium_gift_2026_10')) { const until = Date.now() + 30 * 864e5; let n = 0, kept = 0;
  for (const id of users.allIds()) { if (users.premiumUntil(id) >= until) { kept++; continue; } premium.setUserUntil(id, until); n++; }
  siteSettings.set('premium_gift_2026_10', String(Date.now())); console.log(`premium: gift month, ${n} accounts get Premium until ${new Date(until).toISOString().slice(0, 10)}, ${kept} already had longer`); }
// ...but only for accounts made before the last two days: the gift comes off newer ones (paying and older same-Roblox accounts keep theirs)
if (siteSettings.get('premium_gift_2026_10') && !siteSettings.get('premium_gift_2026_10_trim')) { const g = +siteSettings.get('premium_gift_2026_10'), giftEnd = g + 30 * 864e5, since = Date.now() - 2 * 864e5; let off = 0, kept = 0;
  for (const u of users.madeSince(since)) { const gifted = Math.abs(u.premium_until - giftEnd) < 10 * 60000;   // still the gift's end date, give or take the few seconds the grant took
    if (!gifted) continue; if (users.billing(u.id).sub || users.olderSameRoblox(u.roblox_id, since)) { kept++; continue; } premium.setUserUntil(u.id, 0); off++; }
  siteSettings.set('premium_gift_2026_10_trim', String(Date.now())); console.log(`premium: gift month taken back from ${off} accounts made in the last two days (${kept} kept: paying, or an older account of the same player)`); }
if (!siteSettings.get('fix_extra_owners_1')) { let n = 0;
  for (const c of communities.all()) { if (!isSiteAdmin(users.byId(c.owner_id))) continue; for (const m of members.list(c.id)) { if (m.role !== 'owner' || m.id === c.owner_id || isSiteAdmin(m)) continue;
      const u = users.byId(m.id), to = u?.roblox_id && c.settings.ingameStaff?.co?.includes(String(u.roblox_id)) ? 'co_owner' : 'member';   // a co-owner in game stays co-owner
      members.setRole(c.id, m.id, to); n++; console.log(`owners: ${c.slug} ${m.roblox_name || m.name} is ${to === 'member' ? 'a member' : 'a co-owner'} now (was an extra Owner from the old owner link)`); } }
  siteSettings.set('fix_extra_owners_1', String(Date.now())); console.log(`owners: ${n} extra owner${n === 1 ? '' : 's'} removed`); }
// the address ER:LC sees our commands come from, for checking against the server owner's allowlist
fetch('https://api.ipify.org?format=json').then(r => r.json()).then(j => console.log('Outbound IP:', j.ip)).catch(e => console.log('Outbound IP check failed:', e.message));
