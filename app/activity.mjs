// Oversite inside Discord (a Discord Activity). Discord opens https://<application id>.discordsays.com in a frame and passes every
// request on to this site, so the CAD runs at that address with a few rules of Discord's:
//   · only the page's own address may be reached: everything else (pictures, fonts, the bot dashboard, its data) goes through
//     /x/<host>/… here, for a short fixed list of hosts
//   · scripts written into a page do not run: each one is served as its own file instead (wrap)
//   · WebSockets are the only live connection Discord promises, so live updates are carried over one (upgrade)
//   · cookies must be SameSite=None and Partitioned
// A customer's own Roleplay, Department or Dispatch bot opens the same window at its own application's address (learn, below).
// Both products share one Discord application, so there is one window with two tabs: the CAD, and Dashboard (oversite.shop/dashboard).
import http from 'node:http'; import https from 'node:https';
import { createHash } from 'node:crypto'; import { StringDecoder } from 'node:string_decoder';

const DID = process.env.DISCORD_CLIENT_ID || '', SHOP = 'oversite.shop', SB = 'kqhyjxtylvigrezlxzpl.supabase.co';
export const HOST = process.env.ACTIVITY_HOST || (DID ? `${DID}.discordsays.com` : '');
const HOSTS = new Set([SHOP, SB, 'kqhyjxtylvigrezlxzpl.storage.supabase.co', 'api.oversite.shop', 'media.discordapp.net', 'fonts.googleapis.com', 'fonts.gstatic.com', 'tr.rbxcdn.com', 'thumbnails.roblox.com']);
const DATA = new Set([SB, 'kqhyjxtylvigrezlxzpl.storage.supabase.co', 'api.oversite.shop']);   // takes more than reading

const hostOf = u => { try { return new URL(u).host; } catch (e) { return ''; } };
// ── whose window it is: Oversite's own application, or a customer's bot that the bot store says may have it. Any Discord app can point
// its window at this site, so an address the store doesn't know gets nothing. Asked once, then again every five minutes, because a
// bot's application can be handed on to another product ──
const KEY = 'sb_publishable_l0o6Ar9o7M7oG4jNBimoiw_X8cxmfeE', APPS = new Map(), ASKING = new Map(), WIN = /^(\d{17,20})\.discordsays\.com$/;
export const store = async (fn, args) => { const base = process.env.ACTIVITY_TEST && JSON.parse(process.env.ACTIVITY_TEST)[SB] || `https://${SB}`;
  const r = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error(`the bot store answered ${r.status}`); return r.json(); };
const ask1 = id => { if (ASKING.has(id)) return ASKING.get(id); if (ASKING.size > 20) return Promise.resolve();
  const p = store('activity_app', { _app: id }).then(j => { APPS.delete(id); APPS.set(id, { ok: j?.ok === true, name: String(j?.name || '').slice(0, 80), icon: String(j?.icon || ''), at: Date.now() }); if (APPS.size > 2000) APPS.delete(APPS.keys().next().value); })
    .catch(() => { const had = APPS.get(id); if (had) had.at = Date.now() - 270000; else APPS.set(id, { ok: false, at: Date.now() - 290000 }); }).finally(() => ASKING.delete(id)); ASKING.set(id, p); return p; };
const idsIn = req => HOST ? [...new Set([req.headers.origin, req.headers.referer].map(u => u && hostOf(u)).filter(h => h && h !== HOST).map(h => WIN.exec(h)?.[1]).filter(Boolean))] : [];
// null when everything is known already, otherwise a promise to wait for before answering
export const learn = req => { const wait = []; for (const id of idsIn(req)) { const a = APPS.get(id); if (!a || Date.now() - a.at > 300000) { const p = ask1(id); if (!a?.ok) wait.push(p); } } return wait.length ? Promise.all(wait) : null; };
export const ours = host => !!HOST && (host === HOST || !!APPS.get(WIN.exec(host)?.[1])?.ok);
export const appOf = req => { const id = idsIn(req).find(i => APPS.get(i)?.ok); return id && !fromMain(req) ? { id, ...APPS.get(id) } : null; };
const fromMain = req => hostOf(req.headers.origin || req.headers.referer) === HOST;
export const fromDiscord = req => !!HOST && [req.headers.origin, req.headers.referer].some(u => u && ours(hostOf(u)));
export const inside = req => !!HOST && (fromDiscord(req) || /(?:^|;\s*)ov_act=1(?:;|$)/.test(req.headers.cookie || ''));
export const cookie = (name, value, maxAge, http = true) => `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; ${http ? 'HttpOnly; ' : ''}Secure; SameSite=None; Partitioned`;
export const FRAMES = `frame-ancestors 'self' https://discord.com https://*.discord.com${HOST ? ` https://${HOST}` : ''}; object-src 'none'; base-uri 'self'`;

// a picture's address, the way Discord's window can reach it
export const mapped = u => { const m = /^https:\/\/([^\/]+)(\/.*)$/.exec(u); return m && m[1] !== SHOP && HOSTS.has(m[1]) ? `/x/${m[1]}${m[2]}` : u; };

// ── scripts written into a page, handed out as files: kept by what is in them, the least recently used let go first ──
const KEPT = new Map(); let held = 0; const ROOM = 48e6;
const keep = code => { const id = createHash('sha256').update(code).digest('hex').slice(0, 40), had = KEPT.get(id); if (had) { KEPT.delete(id); KEPT.set(id, had); return id; }
  KEPT.set(id, code); held += code.length; for (const [k, v] of KEPT) { if (held <= ROOM || k === id) break; KEPT.delete(k); held -= v.length; } return id; };
export const script = id => KEPT.get(id);
const JS = /^(|module|text\/javascript|application\/javascript)$/i, OUT = new RegExp(`(\\s(?:src|href|poster)=["'])https://(${[...HOSTS].filter(h => h !== SHOP).map(h => h.replace(/\./g, '\\.')).join('|')})/`, 'g');
export const wrap = (page, kind = 'cad') => { let out = String(page).replace(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi, (all, attrs = '', code) => { const type = /\stype=["']?([^"'\s>]*)/i.exec(attrs)?.[1] || '';
    return /\ssrc=/i.test(attrs) || !code.trim() || !JS.test(type) ? all : `<script${attrs} src="/x/s/${keep(code)}.js"></script>`; });
  out = out.split(/(<script[\s\S]*?<\/script>)/i).map((p, i) => i % 2 ? p : p.replace(/<(link|img|source|video|audio)\b[^>]*>/gi, t => t.replace(OUT, '$1/x/$2/'))).join('');
  const tag = `<script src="/activity.js?v=2" data-kind="${kind}" data-hosts="${[...HOSTS].join(' ')}"></script>`;
  return /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, m => m + tag) : tag + out; };

// ── the way out: one fixed list of hosts, nothing of ours sent along (no cookies, no addresses) ──
const DROP = /^(host|cookie|origin|referer|connection|keep-alive|upgrade|te|trailer|transfer-encoding|forwarded|via|x-(forwarded|real|discord|signature).*|cf-.*|cdn-loop|sec-(fetch|ch).*)$/i;
const DROP_BACK = /^(set-cookie|content-security-policy.*|x-frame-options|strict-transport-security|alt-svc|connection|keep-alive|transfer-encoding|access-control-.*|cross-origin-.*|permissions-policy|report-to|nel)$/i;
const pick = (h, no) => Object.fromEntries(Object.entries(h).filter(([k, v]) => v != null && !no.test(k)));
const ask = (req, host, path, extra = {}) => { const local = process.env.ACTIVITY_TEST && JSON.parse(process.env.ACTIVITY_TEST)[host], to = local ? new URL(local) : null;
  return (to ? http : https).request({ host: to ? to.hostname : host, port: to ? to.port : 443, path, method: req.method, headers: { ...pick(req.headers, DROP), host, ...(req.headers['content-length'] ? {} : req.headers['transfer-encoding'] ? { 'transfer-encoding': 'chunked' } : {}), ...(DATA.has(host) ? { origin: `https://${SHOP}` } : {}), ...extra } }); };
const read = r => new Promise((ok, no) => { const L = []; r.on('data', c => L.push(c)); r.on('end', () => ok(Buffer.concat(L).toString('utf8'))); r.on('error', no); });
const pass = (req, res, host, path) => new Promise(done => { const css = host === 'fonts.googleapis.com', page = host === SHOP && /^\/dashboard(\/|\?|$)/.test(path);
  const up = ask(req, host, path, css || page ? { 'accept-encoding': 'identity' } : {}); const fail = () => { if (!res.headersSent) { res.writeHead(502, { 'content-type': 'application/json' }); res.end('{"error":"That could not be reached. Try again."}'); } else res.destroy(); done(); };
  up.on('error', fail); up.setTimeout(150000, () => up.destroy(new Error('too slow'))); res.on('close', () => { up.destroy(); done(); });
  up.on('response', async r => { const h = pick(r.headers, DROP_BACK);
    if (r.statusCode >= 300 && r.statusCode < 400 && h.location) { const u = new URL(h.location, `https://${host}`); h.location = HOSTS.has(u.host) ? `/x/${u.host}${u.pathname}${u.search}` : u.href; }
    if ((css || page) && r.statusCode === 200) { let t; try { t = await read(r); } catch (e) { return fail(); } delete h['content-length']; delete h.etag; delete h['last-modified'];
      if (css) t = t.replace(/https:\/\/fonts\.gstatic\.com\//g, '/x/fonts.gstatic.com/'); else { t = wrap(t, 'bots'); h['cache-control'] = 'no-store'; }
      res.writeHead(200, h); return res.end(t); }
    if (host !== SHOP && /javascript|ecmascript/i.test(h['content-type'] || '')) { r.resume(); return fail(); }
    if (host !== SHOP) res.setHeader('content-security-policy', "sandbox; default-src 'none'");   // a file someone uploaded is never run as a page of ours
    res.writeHead(r.statusCode, h); r.pipe(res); r.on('error', () => res.destroy()); });
  req.pipe(up); });

// every request goes past here first: true when it was one of ours
export const route = async (req, res) => { if (!HOST) return false; const url = new URL(req.url, 'http://x'), p = url.pathname, M = req.method;
  let m = /^\/x\/s\/([0-9a-f]{40})\.js$/.exec(p); if (m) { if (!inside(req)) return false; const code = script(m[1]);
    if (code == null) { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); res.end('try{const k="ov.again",n=+sessionStorage.getItem(k)||0;if(Date.now()-n>15000){sessionStorage.setItem(k,Date.now());location.reload()}}catch(e){}'); return true; }   // the site restarted while the page was loading: load it once more
    const { send } = await import('./squash.mjs'); send(res, code, 200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'private, max-age=86400' }); return true; }
  if (!inside(req)) { if (p === '/bots' || p.startsWith('/bots/')) { res.writeHead(302, { location: `https://${SHOP}/dashboard${p.slice(5)}` }); res.end(); return true; } return false; }
  // the name and picture the window shows: the customer's bot's, or none of its own for Oversite's
  if (M === 'GET' && p === '/api/activity/app') { const a = appOf(req), icon = a && mapped(a.icon); res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(a ? { name: a.name, icon: /^(\/x\/|https:\/\/cdn\.discordapp\.com\/)/.test(icon) ? icon : '' } : {})); return true; }
  if ((m = /^\/x\/([a-z0-9.-]+)(\/.*)$/.exec(p))) { const read = M === 'GET' || M === 'HEAD'; if (!HOSTS.has(m[1]) || (!read && !(DATA.has(m[1]) && fromDiscord(req))) || /\/cdn-cgi\//.test(p)) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"Not here."}'); return true; }
    await pass(req, res, m[1], m[2] + url.search); return true; }
  if (M === 'GET' && (p === '/bots' || p.startsWith('/bots/') || p.startsWith('/dashboard/'))) { await pass(req, res, SHOP, '/dashboard' + p.replace(/^\/(bots|dashboard)/, '') + url.search); return true; }
  if (M === 'GET' && /^\/(_next|al|assets|fonts|lottie|maps)\//.test(p)) { await pass(req, res, SHOP, p + url.search); return true; }
  return false; };

// ── live connections ──
const accept = k => createHash('sha1').update(k + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
const frame = t => { const b = Buffer.from(t), n = b.length, h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : (() => { const x = Buffer.alloc(10); x[0] = 0x81; x[1] = 127; x.writeBigUInt64BE(BigInt(n), 2); return x; })(); return Buffer.concat([h, b]); };
export const upgrade = port => (req, sock, head) => { sock.on('error', () => sock.destroy()); const wait = learn(req); if (wait) wait.then(() => live(port, req, sock, head)); else live(port, req, sock, head); };
const live = (port, req, sock, head) => { const no = () => sock.end('HTTP/1.1 404 Not Found\r\nconnection: close\r\n\r\n'), url = new URL(req.url, 'http://x');
  if (!ours(hostOf(req.headers.origin)) || !req.headers['sec-websocket-key']) return no();
  // the CAD's live updates: the same stream every browser gets, carried in WebSocket messages
  if (url.pathname === '/x/live') { const u = url.searchParams.get('u') || ''; if (!/^\/c\/[a-z0-9-]{3,32}\/api\/[a-z\/]{1,40}(\?[\w=&%.+-]*)?$/i.test(u)) return no();
    const up = http.request({ host: '127.0.0.1', port, path: u, headers: { cookie: req.headers.cookie || '', accept: 'text/event-stream', host: req.headers.host || '', origin: req.headers.origin, 'x-real-ip': String(req.headers['x-real-ip'] || ''), 'x-forwarded-proto': 'https', 'accept-encoding': 'identity' } });
    up.on('error', () => sock.destroy()); sock.on('close', () => up.destroy()); sock.on('data', d => { if ((d[0] & 15) === 8) sock.end(); });
    up.on('response', r => { if (r.statusCode !== 200 || !/event-stream/.test(r.headers['content-type'] || '')) { r.resume(); return no(); }
      sock.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${accept(req.headers['sec-websocket-key'])}\r\n\r\n`); sock.setNoDelay(true); sock.setTimeout(0);
      const D = new StringDecoder('utf8'); r.on('data', c => { const t = D.write(c); if (t) sock.write(frame(t)); if (sock.writableLength > 4e6) sock.destroy(); }); r.on('end', () => sock.end()); r.on('error', () => sock.destroy()); });
    return up.end(); }
  // the bot dashboard's live updates, straight through to where they come from
  const m = /^\/x\/([a-z0-9.-]+)(\/realtime\/v1\/websocket)$/.exec(url.pathname); if (!m || !DATA.has(m[1])) return no();
  const up = ask(req, m[1], m[2] + url.search, { connection: 'Upgrade', upgrade: 'websocket' }); up.on('error', () => sock.destroy()); up.on('response', r => { r.resume(); no(); });
  up.on('upgrade', (r, s, h) => { s.on('error', () => sock.destroy()); sock.write('HTTP/1.1 101 Switching Protocols\r\n' + Object.entries(r.headers).filter(([k]) => /^(upgrade|connection|sec-websocket-.*)$/i.test(k)).map(([k, v]) => `${k}: ${v}\r\n`).join('') + '\r\n');
    if (h.length) sock.write(h); if (head.length) s.write(head); s.pipe(sock); sock.pipe(s); s.on('close', () => sock.destroy()); sock.on('close', () => s.destroy()); }); up.end(); };

// ── the bot dashboard's sign-in: the same Discord account, checked again by the store's own server ──
export const shopSession = async token => { try { const base = process.env.ACTIVITY_TEST && JSON.parse(process.env.ACTIVITY_TEST)[SB] || `https://${SB}`;
    const r = await fetch(`${base}/functions/v1/activity-session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }), signal: AbortSignal.timeout(8000) }), j = await r.json(); return r.ok ? j : { error: j.error || 'unavailable' }; }
  catch (e) { return { error: 'unavailable' }; } };

// ── the window itself ──
export const shell = ({ logo }) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Oversite</title><link rel="stylesheet" href="/activity-shell.css?v=2"></head>
<body data-app="${DID}"><header id="bar" hidden><img src="data:image/png;base64,${logo}" alt="" class="lg"><button type="button" id="srv" class="srv" hidden aria-haspopup="menu" aria-expanded="false"><span id="srvN"></span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div id="menu" role="menu" hidden></div>
<nav id="tabs" role="tablist" hidden><button type="button" role="tab" data-t="cad">CAD</button><button type="button" role="tab" data-t="bots">Dashboard</button></nav><span class="gap"></span><button type="button" class="ic" id="again" aria-label="Reload" title="Reload"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/></svg></button><button type="button" class="ic" id="out" aria-label="Open in browser" title="Open in browser"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></button></header>
<main id="main"></main><div id="cover"><img src="data:image/png;base64,${logo}" alt="Oversite"><p id="say" role="status">Opening Oversite</p><div id="act"></div></div><script type="module" src="/activity-shell.js?v=5"></script></body></html>`;
// a page that only works in a normal browser (linking Roblox, paying, adding the bot): opened there, signed in as the same person
export const outside = to => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Continue in your browser</title><link rel="stylesheet" href="/activity-shell.css?v=2"></head><body><div id="cover"><p>This part opens in your browser. Come back here when you are done.</p><div id="act"><a class="b" href="${String(to).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}">Open in browser</a><button type="button" class="b two" data-back>Go back</button></div></div></body></html>`;
