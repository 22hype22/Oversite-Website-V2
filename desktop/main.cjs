// Oversite CAD for Windows: the CAD in its own window, and an overlay over the game. The overlay is ordinary see-through windows kept on
// top: a small bar (/desk) and the windows it opens (/app?w=…). They only show pages from the CAD. Nothing here reads or touches the game.
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, globalShortcut, shell, session, desktopCapturer, dialog, nativeImage, nativeTheme, Notification } = require('electron');
const { readFileSync, writeFileSync, mkdirSync } = require('fs');
const { join } = require('path');
const glass = require('./glass.cjs'), win = require('./win.cjs'), clips = require('./clips.cjs'), media = require('./media.cjs');

const DEV = !app.isPackaged, BASE = (DEV && process.env.OVERSITE_URL) || 'https://www.oversitescad.com', SMOKE = process.env.OVERSITE_SMOKE || '';
if (process.env.OVERSITE_DATA) app.setPath('userData', process.env.OVERSITE_DATA);
if (!SMOKE && !app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
const STORE = !!process.windowsStore;   // the Microsoft Store version: Windows gives it its identity, updates it and starts it
if (!STORE) app.setAppUserModelId('com.oversitescad.desktop');

// ── what it remembers ──
const FILE = join(app.getPath('userData'), 'overlay.json'), DEF = { scale: 1, opacity: 1, volume: 60, alerts: 'mine', lock: false, blur: false, only: false, lite: false, names: false, clips: false, sound: true, laptop: true, keys: {}, talk: { vk: 0, name: '' }, bar: null, at: {}, slug: '', told: false };
let C = { ...DEF }; try { C = { ...DEF, ...JSON.parse(readFileSync(FILE, 'utf8')) }; } catch (e) {} delete C.open; C.bar = null;   // the bar always starts in the middle at the top (DEFBAR); drag it anywhere from there
let st = 0; const save = () => { clearTimeout(st); st = setTimeout(write, 400); }, write = () => { try { mkdirSync(app.getPath('userData'), { recursive: true }); writeFileSync(FILE, JSON.stringify(C)); } catch (e) {} };

let main = null, bar = null, tray = null, hidden = false, want = false, away = false,   // hidden: not on screen now, because you hid it (want) or the game isn't in front (away)
  quitting = false, barUp = false; const wins = new Map();   // name → window
const ours = u => { try { return new URL(u).origin === new URL(BASE).origin; } catch (e) { return false; } };
const SIGNIN = /^https:\/\/((www|ptb|canary)\.)?discord\.com\/|^https:\/\/([a-z0-9-]+\.)*roblox\.com\//i;
const outside = u => { if (/^https?:\/\//i.test(u)) shell.openExternal(u); };
const live = w => w && !w.isDestroyed();
const PREFS = { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false };

// ── the CAD window ──
const showMain = (path = '') => { if (!live(main)) makeMain(path); else { if (path) main.loadURL(BASE + path); if (main.isMinimized()) main.restore(); main.show(); main.focus(); } };
let forSign = false;   // the big window is only up so you can sign in: it goes away once the bar is there
const makeMain = path => { main = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 600, title: 'Oversite CAD', backgroundColor: '#0D1416', autoHideMenuBar: true, icon: join(__dirname, 'icon.png'), webPreferences: { ...PREFS } });
  const guard = (e, u) => { if (!ours(u) && !SIGNIN.test(u)) { e.preventDefault(); outside(u); } };
  main.webContents.on('will-navigate', guard); main.webContents.on('will-redirect', (e, u, _i, top) => { if (top !== false) guard(e, u); });
  main.webContents.setWindowOpenHandler(({ url }) => { if (ours(url) || SIGNIN.test(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#0D1416', webPreferences: { ...PREFS } } }; outside(url); return { action: 'deny' }; });
  main.webContents.on('did-navigate', () => { if (!barUp) tryBar(); });   // signed in just now: the bar can start
  main.webContents.on('did-fail-load', (_e, code, _d, _u, top) => { if (top && code !== -3) { main.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="background:#0D1416;color:#EDEDED;font:16px Segoe UI,system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>Can’t reach Oversite. Trying again…</p>')); setTimeout(() => { if (live(main)) main.loadURL(BASE + (path || '/account')); }, 8000); } });
  main.on('close', e => { if (quitting || !barUp) return; e.preventDefault(); main.hide(); if (!C.told) { C.told = true; save(); if (Notification.isSupported()) new Notification({ title: 'Oversite is still running', body: 'The overlay stays on. Quit from the icon by the clock.' }).show(); } });
  main.on('closed', () => { main = null; if (!barUp && !quitting) app.quit(); });
  main.loadURL(BASE + (path || '/account')); };

// ── the overlay ──
const over = (o, url) => { const w = new BrowserWindow({ frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, show: false, ...o, webPreferences: { ...PREFS, preload: join(__dirname, 'preload.cjs') } });
  w.setAlwaysOnTop(true, 'screen-saver'); w.setVisibleOnAllWorkspaces(true); w.setMenu(null); if (C.opacity < 1) w.setOpacity(C.opacity);
  w.webContents.on('will-navigate', (e, u) => { if (!ours(u)) { e.preventDefault(); outside(u); } }); w.webContents.setWindowOpenHandler(({ url: u }) => { if (ours(u)) showMain(new URL(u).pathname); else outside(u); return { action: 'deny' }; });
  w.loadURL(BASE + url); return w; };
const area = p => screen.getDisplayNearestPoint(p).bounds, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const bounded = b => { const a = area({ x: b.x + (b.width >> 1), y: b.y + (b.height >> 1) }); return { width: b.width, height: b.height, x: Math.round(clamp(b.x, a.x, a.x + a.width - b.width)), y: Math.round(clamp(b.y, a.y, a.y + a.height - b.height)) }; };
// The bar lives on a see-through canvas that never changes size, so nothing jumps while it grows or you pull it bigger by its corner (up to 1.5). The page says where it has drawn something
// (rects); only there does the canvas take the mouse, and only there is there glass. Near the bottom of the screen it grows upwards.
// Until you drag it, it sits in the middle at the top of the Roblox window, beside Roblox's own round buttons: its middle is 28 down
// from the top of the game, and 25 down from the top of its canvas.
let seat = null, stay = null; const DEFBAR = () => { const a = seat || screen.getPrimaryDisplay().bounds; return { cx: a.x + a.width / 2, top: stay ?? Math.max(a.y, Math.round(a.y + 28 - 25 * C.scale)) }; },
  sit = () => { if (C.bar || grab) return; const r = win.where(); if (!r) return; const g = screen.screenToDipRect ? screen.screenToDipRect(null, r) : r; if (seat && ['x', 'y', 'width'].every(k => Math.abs(seat[k] - g[k]) < 2)) return; seat = g; stay = null; placeBar(); };   // stay: sized by its corner, so its top edge holds still
const WIDE = 1080, TALL = 640, LOW = 38;   // wide enough for the open menu to slide fully to one side of the bar
    // LOW: how tall the small bar is with its margins
let up = false, rects = [], isOver = null, glassy = false, trying = false; const panes = [], under = new Map();
const placeBar = () => { if (!live(bar)) return; const s = C.scale, v = Math.max(1.5, s), W = Math.round(WIDE * v), T = Math.round(TALL * v), p = Number.isFinite(C.bar?.top) ? C.bar : DEFBAR(), a = area({ x: Math.round(p.cx), y: Math.round(p.top) }), cx = clamp(p.cx, a.x + 50 * s, a.x + a.width - 50 * s), top = clamp(p.top, a.y, a.y + a.height - LOW * s);
  up = top - a.y > a.height * .55; bar.setBounds({ width: W, height: T, x: Math.round(cx - W / 2), y: Math.round(up ? top + LOW * s - T : top) }); bar.webContents.send('osd', { t: 'room', up, l: cx - a.x, r: a.x + a.width - cx }); laid(); };
const showPane = (g, on) => { if (on === g.isVisible()) return; on ? g.showInactive() : g.hide(); };
// put the glass behind what the bar has drawn, and behind each open window
const laid = () => { if (!live(bar)) return; const b = bar.getBounds(), on = glassy && !hidden && barUp; let fresh = false;
  for (let i = 0; i < Math.max(rects.length, panes.length); i++) { const r = rects[i]; if (!on || !r) { if (live(panes[i])) showPane(panes[i], false); continue; } if (!live(panes[i])) panes[i] = glass.make(); const g = panes[i]; g.setBounds({ x: Math.round(b.x + r.x), y: Math.round(b.y + r.y), width: Math.max(1, Math.round(r.w)), height: Math.max(1, Math.round(r.h)) }); if (!g.isVisible()) { showPane(g, true); fresh = true; } }
  if (fresh) bar.moveTop(); };
const back = w => { if (w === wins.get('laptop') || w === wins.get('phone')) return;   /* these two have a shape of their own */ if (!glassy || !live(w) || !w.isVisible() || hidden) { const g = under.get(w); if (live(g)) showPane(g, false); return; } let g = under.get(w); if (!live(g)) { g = glass.make(); under.set(w, g); } g.setBounds(w.getBounds()); if (!g.isVisible()) { showPane(g, true); w.moveTop(); } };
const noGlass = () => { for (const g of [...panes, ...under.values()]) if (live(g)) g.destroy(); panes.length = 0; under.clear(); };
// the canvas takes the mouse only over something drawn
let again = 0; setInterval(() => { if (!live(bar) || !barUp || hidden || grab) return; const c = screen.getCursorScreenPoint(), b = bar.getBounds(), v = rects.some(r => c.x >= b.x + r.x - r.n && c.x < b.x + r.x + r.w + r.n && c.y >= b.y + r.y - r.n && c.y < b.y + r.y + r.h + r.n); if (v === isOver) { if (v && ++again % 20 === 0) bar.setIgnoreMouseEvents(false); return; } isOver = v; bar.setIgnoreMouseEvents(!v); bar.webContents.send('osd', { t: 'over', v }); }, 24);
// the phone's window is a rectangle, the phone isn't: the mouse only counts on the case, the screen and the buttons at its sides. Beside it your clicks go to the game
const onPhone = (b, p) => { const w = b.width - 28, h = tall(b.width) - 2, x = p.x - b.x - 14, y = p.y - b.y - 2, r = w * .19, dx = Math.max(r - x, x - (w - r), 0), dy = Math.max(r - y, y - (h - r), 0); if (Math.hypot(dx, dy) <= r + (dx && dy ? 7 : 2)) return true; const at = (t, k) => y > h * t / 100 - 2 && y < h * (t + k) / 100 + 2; return x < 0 ? x > -10 && (at(17.5, 5.8) || at(26, 9.2) || at(36.8, 9.2)) : x > w && x < w + 10 && at(28.5, 14.5); };
setInterval(() => { const w = wins.get('phone'); if (!live(w) || !w.isVisible() || grab || w.held) return; const v = onPhone(w.box, screen.getCursorScreenPoint()); if (v === w.on1) return; w.on1 = v; w.setIgnoreMouseEvents(!v); }, 24);
const Q = () => `f=1${glassy ? '&g=1' : ''}`;
// just signed in: the big window goes away. Someone who still has no server keeps it (or gets it), since that's where they join one.
const signedIn = async () => { const was = forSign; forSign = false; let n = 1; try { n = await bar.webContents.executeJavaScript('(window.APP?.servers || [1]).length'); } catch (e) {} if (!n) return showMain('/account'); if (was && live(main)) { const m = main; setTimeout(() => { if (live(m)) m.destroy(); }, 600); } };
const tryBar = () => { if (trying || (live(bar) && barUp)) return; trying = true; if (live(bar)) bar.destroy();
  rects = []; isOver = null; bar = over({ width: WIDE, height: TALL, focusable: false }, `/desk?${Q()}${C.slug ? '&s=' + encodeURIComponent(C.slug) : ''}`); bar.setIgnoreMouseEvents(true); const mine = bar; bar.on('closed', () => { if (bar === mine || !live(bar)) { rects = []; for (const g of panes) if (live(g)) showPane(g, false); } });
  let code = 0; bar.webContents.on('did-navigate', (_e, _u, c) => { code = c; });
  // it's up as soon as the page is there; pictures and fonts can follow
  bar.webContents.on('dom-ready', () => { trying = false; let ok = false; try { ok = code === 200 && ours(bar.webContents.getURL()) && new URL(bar.webContents.getURL()).pathname === '/desk'; } catch (e) {}
    if (!ok) { barUp = false; if (code < 400 && !live(main)) { forSign = true; makeMain(''); } bar.destroy(); bar = null; if (code >= 400) { clearTimeout(tryBar.t); tryBar.t = setTimeout(tryBar, 20000); } return; }   // not signed in yet: the CAD window shows the sign-in
    if (!barUp) { barUp = true; signedIn(); sit(); placeBar(); if (!hidden) bar.showInactive(); laid(); menu(); setTimeout(ready, 1200); } placeBar(); tell(); });
  bar.webContents.on('did-fail-load', (_e, code, _d, _u, top) => { if (!top || code === -3) return; trying = false; barUp = false; if (live(bar)) bar.destroy(); bar = null; setTimeout(tryBar, 15000); });
  bar.webContents.on('render-process-gone', () => { trying = false; barUp = false; setTimeout(tryBar, 3000); }); };

const SIZE = { home: [330, 560], calls: [340, 400], map: [380, 340], lookup: [340, 460], settings: [380, 740], radio: [300, 420], phone: [304, 571], clips: [380, 440], notes: [320, 420], hud: [310, 116], sos: [340, 440], laptop: [1337, 950] }, LID = 2053 / 1459   /* the laptop picture's own shape */, APP = ['home', 'calls', 'map', 'lookup'], TYPE = ['lookup', 'calls', 'settings', 'phone', 'notes', 'sos', 'laptop'], THRU = ['home', 'calls', 'map', 'hud'];
const urlOf = (n, slug) => `/${APP.includes(n) ? 'app' : 'desk'}?w=${n}&${Q()}&s=${encodeURIComponent(slug || C.slug || '')}`;
// the laptop always keeps its shape, and starts as big as fits under the bar
const lidSize = (a, w) => { const m = Math.min(a.width * .94, (a.height - 92) * LID), W = Math.round(clamp(w === Infinity ? m : w, 640, Math.min(a.width, a.height * LID))); return [W, Math.round(W / LID)]; };
const floor = () => { const r = win.where(), g = r && (screen.screenToDipRect ? screen.screenToDipRect(null, r) : r), d = g ? screen.getDisplayNearestPoint({ x: Math.round(g.x + g.width / 2), y: Math.round(g.y + g.height / 2) }) : live(bar) ? screen.getDisplayMatching(bar.getBounds()) : screen.getPrimaryDisplay(); return g && g.y + g.height >= d.bounds.y + d.bounds.height - 2 ? d.bounds : d.workArea; };
// The phone's window is a see-through canvas around it, with room to be pulled bigger on every side and down to the edge of the screen (or the taskbar) it slides in from. The canvas holds still
// while the phone is sized, so nothing shakes; its page draws it. w.box is the phone itself, on the screen
const GAP = 14, tall = w => Math.round((w - 28) / .4848) + 2,
  reach = b => { const d = screen.getDisplayNearestPoint({ x: b.x + (b.width >> 1), y: b.y + (b.height >> 1) }), f = floor(), low = b.y + b.height, e = f.x >= d.bounds.x && f.x < d.bounds.x + d.bounds.width && f.y >= d.bounds.y && f.y < d.bounds.y + d.bounds.height ? f.y + f.height : d.workArea.y + d.workArea.height; return { ...b, height: Math.max(b.height, (low > e ? d.bounds.y + d.bounds.height : e) - b.y) }; },
  // where it rests: exactly where you left it, at the size you left it; until you move it, bottom right with a little room under it
  rest = () => { if (C.ph !== 5) { C.ph = 5; const o = C.at.phone; delete C.at.phone; if (o?.width) C.phw = o.width; } if (C.at.phone) { const o = C.at.phone; return bounded({ ...o, height: tall(o.width) }); } const f = floor(), w = Math.round(clamp(C.phw || SIZE.phone[0], 210, Math.min(620, (f.height - 2 * GAP) * .4848))), h = tall(w); return { width: w, height: h, x: f.x + f.width - w - 2, y: f.y + f.height - h - GAP }; };
const canvas = b => { const d = screen.getDisplayNearestPoint({ x: b.x + (b.width >> 1), y: b.y + (b.height >> 1) }).bounds, r = reach(b), m = Math.round(clamp(660 - b.width, 40, Math.max(40, (d.width - 4 - b.width) / 2))), y = Math.min(b.y, d.y) - 120; return { x: b.x - m, y, width: b.width + 2 * m, height: r.y + r.height - y }; },
  spot = w => { const k = w.getBounds(); return { x: w.box.x - k.x, y: w.box.y - k.y, w: w.box.width }; }, place = w => w.webContents.send('osd', { t: 'place', ...spot(w) }),
  put = (w, b) => { w.box = b; const k = w.getBounds(), c = canvas(b); if (['x', 'y', 'width', 'height'].some(v => k[v] !== c[v])) w.setBounds(c); place(w); },
  deep = w => { const k = w.getBounds(), r = reach(w.box), h = r.y + r.height - k.y; if (h > k.height) w.setBounds({ ...k, height: h }); };   // only its bottom moves, so what's drawn stays where it is
// let go past the edge of the screen: it glides back in
const glide = (w, dx, dy, done) => { clearInterval(w.g); const b = w.getBounds(), t0 = Date.now(), T = C.lite ? 1 : 340; w.g = setInterval(() => { if (!live(w)) return; const p = Math.min(1, (Date.now() - t0) / T), e = 1 - (1 - p) ** 3; w.setBounds({ ...b, x: Math.round(b.x + dx * e), y: Math.round(b.y + dy * e) }); w === bar ? laid() : back(w); if (p === 1) { clearInterval(w.g); done?.(); } }, 8); };
// the next phone is loaded out of sight and does nothing until it's told to start, so pressing its card brings it up at once. While no phone is up, it's already drawn and on the screen, see-through and below its own window's edge
let spare = null; const ready = () => { if (!barUp || quitting || live(spare) || !C.slug) return; const z = rest(), o = spare = over({ ...canvas(z), focusable: true }, urlOf('phone') + '&wait=1'); o.box = z; o.slug = C.slug; o.at = Date.now(); const no = () => { if (o === spare) { spare = null; if (live(o)) o.destroy(); } };
    o.webContents.on('did-finish-load', () => { o.set = true; warm(); }); o.webContents.on('did-navigate', (_e, _u, c) => { if (c >= 400) setTimeout(no, 0); }); o.webContents.on('did-fail-load', (_e, _c, _d, _u, top) => { if (top) setTimeout(no, 0); }); },
  warm = () => { const o = spare; if (!live(o) || !o.set || o.warm || live(wins.get('phone')) || quitting) return; o.warm = true; o.setIgnoreMouseEvents(true); o.setOpacity(0); put(o, rest()); o.showInactive(); o.webContents.send('osd', { t: 'warm' }); },
  take = slug => { const o = spare; spare = null; if (!live(o)) return null; if (!o.set || o.slug !== slug) { o.destroy(); return null; } return o; };
setInterval(() => { if (live(spare) && (Date.now() - spare.at > 12e5 || spare.slug !== C.slug)) { spare.destroy(); spare = null; } ready(); }, 15000);
// a window you close is put away rather than thrown away, so it's back at once the next time; after five minutes it goes for good. Silent while it's away.
// The radio and the panic window really close: they mustn't carry on out of sight
const away5 = new Map(), RESTS = ['settings', 'map', 'home', 'calls', 'lookup', 'clips', 'notes', 'laptop'], drop = n => { const r = away5.get(n); if (!r) return; away5.delete(n); clearTimeout(r.t); if (live(r.w)) r.w.destroy(); }, dropAll = () => { for (const n of [...away5.keys()]) drop(n); },
  rest1 = (n, w) => { if (!RESTS.includes(n) || quitting || w.webContents.isCrashed() || w.webContents.isLoadingMainFrame()) return w.close(); drop(n); wins.delete(n); w.hide(); w.webContents.setAudioMuted(true); const g = under.get(w); under.delete(w); if (live(g)) g.destroy(); if (n === 'settings') bind(); away5.set(n, { w, slug: C.slug, t: setTimeout(() => drop(n), 3e5) }); keepOpen(); },
  back1 = (n, slug) => { const r = away5.get(n); if (!r) return null; if (!live(r.w) || (n !== 'settings' && r.slug !== (slug || C.slug))) { drop(n); return null; } away5.delete(n); clearTimeout(r.t); r.w.webContents.setAudioMuted(false); return r.w; };
const showWin = (n, o) => { if (hidden || !live(o)) return; n === 'lookup' || n === 'sos' || n === 'laptop' ? o.show() : o.showInactive(); back(o); };
const openWin = (n, slug) => { if (!SIZE[n] || live(wins.get(n))) return; let r = live(bar) ? bar.getBounds() : { x: 0, y: 0, width: 0, height: 0 }, a = area({ x: r.x + (r.width >> 1), y: r.y + (r.height >> 1) }), [w, h] = n === 'laptop' ? lidSize(a, C.at.laptop?.width || Infinity) : [SIZE[n][0], Math.min(SIZE[n][1], a.height - 80)], R = a.x + a.width - w - 24, B = a.y + a.height - h, L = a.x + 24, MID = Math.round(a.x + (a.width - w) / 2);
  const at = { home: [L, B - 120], calls: [L, a.y + 60], lookup: [L, a.y + Math.min(480, a.height - h - 20)], map: [R, a.y + 60], settings: [MID, a.y + (a.height - h) / 2], sos: [MID, a.y + (a.height - h) / 2], radio: [R, B - 40], clips: [MID, a.y + (a.height - h) / 2], notes: [L, a.y + 60], hud: [L, B - 40], laptop: [MID, a.y + Math.max(46, (a.height - h) / 2)] }[n], b = n === 'phone' ? rest() : n === 'laptop' && C.at.laptop ? { ...C.at.laptop, width: w, height: h } : C.at[n] || { width: w, height: h, x: at[0], y: at[1] };
  { const o = back1(n, slug); if (o) { o.setBounds(bounded({ width: Math.max(220, b.width), height: Math.max(n === 'hud' ? 100 : 180, b.height), x: Math.round(b.x), y: Math.round(b.y) })); o.setOpacity(C.opacity); wins.set(n, o); lockOne(n, o); showWin(n, o); o.moveTop(); keepOpen(); if (n === 'lookup') o.webContents.send('osd', { t: 'focus' }); return; } }
  // only the windows you type in can take the keyboard, so the rest never pull you out of the game
  const kept = n === 'phone' && take(slug || C.slug), box = n === 'phone' ? canvas(b) : { ...bounded({ width: Math.max(220, b.width), height: Math.max(n === 'hud' ? 100 : 180, b.height), x: Math.round(b.x), y: Math.round(b.y) }) }, o = kept || over({ ...box, focusable: TYPE.includes(n) }, urlOf(n, slug) + (n === 'phone' ? `&o=${b.x - box.x},${b.y - box.y},${b.width}` : '')); if (n === 'phone') o.box = b; if (kept) { put(o, b); if (!hidden) o.webContents.send('osd', { t: 'go' }); o.on1 = false; o.setOpacity(C.opacity); }
  wins.set(n, o); lockOne(n, o); if (n === 'laptop') o.on('focus', () => { for (const [k, x] of wins) if (k !== 'laptop' && live(x) && x.isVisible()) { const g = under.get(x); if (live(g) && g.isVisible()) g.moveTop(); x.moveTop(); } if (live(bar) && bar.isVisible()) { for (const g of panes) if (live(g) && g.isVisible()) g.moveTop(); bar.moveTop(); } });   /* using the laptop never puts it over the bar or the other windows */ o.webContents.on('did-navigate', (_e, u, c) => { if (c >= 400 || !/^\/(app|desk)$/.test(new URL(u).pathname)) setTimeout(() => { if (live(o)) o.destroy(); }, 0); }); o.once('ready-to-show', () => { if (wins.get(n) === o) showWin(n, o); });
  o.on('closed', () => { const g = under.get(o); under.delete(o); if (live(g)) g.destroy(); if (wins.get(n) === o) wins.delete(n); if (n === 'radio') talking(false); if (n === 'phone') { warm(); setTimeout(ready, 300); } keepOpen(); }); if (kept) { if (hidden) { o.hide(); o.webContents.send('osd', { t: 'go' }); } else { if (!o.isVisible()) o.showInactive(); o.moveTop(); } } if (n === 'phone') setTimeout(ready, 450);   // the next one loads once this one has slid in
  keepOpen(); };
// glass switched on or off: the pages load again with the right background
const frost = () => { dropAll(); noGlass(); glassy = C.blur && glass.start(); if (live(bar)) bar.loadURL(`${BASE}/desk?${Q()}${C.slug ? '&s=' + C.slug : ''}`); for (const [n, x] of wins) if (live(x)) { if (n === 'settings') x.webContents.send('osd', { t: 'glass', on: glassy }); else x.loadURL(BASE + urlOf(n)); back(x); } save(); tell(); };
const keepOpen = () => { if (!quitting) tell(); };
const lockOne = (n, w) => { if (THRU.includes(n)) w.setIgnoreMouseEvents(C.lock); };
const startup = () => { try { return app.getLoginItemSettings().openAtLogin; } catch (e) { return false; } };
const tell = () => { const s = { scale: C.scale, opacity: C.opacity, volume: C.volume, alerts: C.alerts, lock: C.lock, blur: C.blur, only: C.only, lite: C.lite, names: C.names, clips: C.clips, sound: C.sound, laptop: C.laptop, keys: keysOf(), talk: C.talk, taken: [...taken], win: win.can, rec: clips.state(), startup: startup(), store: STORE, undo: win.can, near: true, media: true, open: [...wins.keys()], version: app.getVersion(), fresh }; for (const w of [bar, ...wins.values()]) if (live(w)) w.webContents.send('osd', { t: 'settings', s }); };
const setHidden = h => { if (!h && want) closeAll();   /* hidden by you: only the bar comes back */ want = h; if (!h) away = false; shown(); }, shown = () => { const h = want || away; if (h === hidden) return menu(); hidden = h; if (h && live(bar)) bar.webContents.send('osd', { t: 'hid' }); for (const w of [bar, ...wins.values()]) if (live(w)) h ? w.hide() : w.showInactive(); laid(); for (const w of wins.values()) back(w); menu(); };
const setLock = v => { C.lock = v; for (const [n, w] of wins) if (live(w)) lockOne(n, w); save(); tell(); menu(); };
const closeAll = () => { for (const w of [...wins.values()]) if (live(w)) w.destroy(); wins.clear(); for (const g of under.values()) if (live(g)) g.destroy(); under.clear(); };

// ── keys: each one can be changed in the settings; the talk key is held, so Windows is asked about that one key while the radio is open ──
const KEYS = { hide: 'Control+Shift+O', lock: 'Control+Shift+L', lookup: 'Control+Shift+F', clip: 'Control+Shift+S', phone: 'Control+Shift+P' }, taken = new Set(), keysOf = () => ({ ...KEYS, ...C.keys });
// the phone slides down before it goes; if its page doesn't answer, it goes anyway
const shut = n => { const w = wins.get(n); if (!live(w)) return; if (n !== 'phone') return rest1(n, w); if (hidden || !w.isVisible()) return w.close(); w.webContents.send('osd', { t: 'leave' }); setTimeout(() => { if (live(w)) w.close(); }, 4000); };
const toggle = n => live(wins.get(n)) ? shut(n) : openWin(n, C.slug), RUN = { hide: () => setHidden(!hidden), lock: () => setLock(!C.lock), phone: () => { if (hidden) setHidden(false); toggle('phone'); }, clip: () => snap(),
  lookup: () => { if (hidden) setHidden(false); const w = wins.get('lookup'); if (!live(w)) return openWin('lookup', C.slug); w.show(); w.focus(); w.webContents.send('osd', { t: 'focus' }); } };
const bind = () => { globalShortcut.unregisterAll(); taken.clear(); for (const [k, a] of Object.entries(keysOf())) { if (!a) continue; let ok = false; try { ok = globalShortcut.register(a, () => { if (barUp) RUN[k](); }); } catch (e) {} if (!ok) taken.add(k); } menu(); };
let held = false; const talking = v => { if (v === held) return; held = v; const w = wins.get('radio'); if (live(w)) w.webContents.send('osd', { t: 'talk', v }); };
setInterval(() => { if (C.talk.vk && live(wins.get('radio'))) talking(win.down(C.talk.vk)); }, 20);
// ── only over the game: hidden while another program is in front ──
setInterval(() => { if (!barUp || grab) return; sit(); const f = C.only && win.can ? win.front() : null, me = require('path').basename(process.execPath).toLowerCase(), a = f === null ? false : f === '' ? away : !/^roblox/.test(f) && f !== me; if (a !== away) { away = a; shown(); } }, 600);
// ── clips ──
const pop = (s, sub, bad) => { if (live(bar)) bar.webContents.send('osd', { t: 'pop', s, sub, bad: !!bad }); };
const clipList = () => { const w = wins.get('clips'); if (live(w)) w.webContents.send('osd', { t: 'cliplist', L: clips.list() }); };
const record = () => C.clips ? clips.start({ small: C.lite, sound: C.sound }, () => tell()) : clips.stop();
const snap = async () => { try { const r = await clips.save(); pop('Clip saved', `The last ${r.secs} seconds, in Videos`); clipList(); } catch (e) { pop('No clip saved', e.message, true); } };
const signedOut = () => { barUp = false; closeAll(); dropAll(); if (live(spare)) spare.destroy(); spare = null; if (live(bar)) bar.destroy(); bar = null; forSign = true; showMain('/account'); menu(); };

// Ctrl+Z puts back what you last moved or sized. Only looked for while there is a move to undo, and only acted on where Ctrl+Z does nothing
// of its own: in the game, or on an Oversite window you aren't typing in. The key is never taken from the program in front.
const moves = [], GAMES = /^(robloxplayer|windows10universal|fivem|gta5)/, EDITS = `(() => { const a = document.activeElement; return document.hasFocus() && !!a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|color|file)$/.test(a.type))); })()`;
const typing = async w => { try { return (await Promise.all(w.webContents.mainFrame.framesInSubtree.map(f => f.executeJavaScript(EDITS).catch(() => false)))).some(Boolean); } catch (e) { return false; } };
const undo = async () => { const f = win.front(), own = BrowserWindow.getFocusedWindow(); if (own ? await typing(own) : !(GAMES.test(f) || (f === '' && win.game()))) return; let m; while ((m = moves.pop()) && !live(m.w)); if (!m || grab) return;
  if (m.w === bar) { C.bar = m.at; placeBar(); return save(); } m.w.box ? put(m.w, m.was) : m.w.setBounds(m.was); remember(m.w); };
let zed = false; setInterval(() => { if (!moves.length || !win.can || grab || hidden) { zed = false; return; } const z = win.down(0x5A), go = z && !zed && win.down(0x11) && !win.down(0x10) && !win.down(0x12); zed = z; if (go && !Object.values(keysOf()).includes('Control+Z')) undo(); }, 20);

// moving and sizing: follow the mouse until the button is let go, and never for more than a minute
let grab = null;
const follow = (w, kind, on) => { clearInterval(grab?.t); if (!on) { if (grab) { const { w: b, was, at } = grab; grab = null; if (live(b)) { const n = b.box || b.getBounds(); remember(b); if (['x', 'y', 'width', 'height'].some(k => Math.abs(n[k] - was[k]) > 2)) { moves.push({ w: b, was, at }); if (moves.length > 30) moves.shift(); } } } return; }
  const c0 = screen.getCursorScreenPoint(), b0 = (clearInterval(w.g), w.getBounds()), p0 = w.box, end = Date.now() + 60000; grab = { w, was: p0 || b0, at: C.bar, t: setInterval(() => { if (!live(w) || Date.now() > end) return follow(w, kind, false); const c = screen.getCursorScreenPoint(), dx = c.x - c0.x, dy = c.y - c0.y;
    if (p0) w.box = { ...p0, x: p0.x + dx, y: p0.y + dy }; (w.setBounds(kind === 'drag' ? { ...b0, x: b0.x + dx, y: b0.y + dy } : w === wins.get('laptop') ? (([W, H]) => ({ ...b0, width: W, height: H }))(lidSize(area({ x: b0.x + (b0.width >> 1), y: b0.y + (b0.height >> 1) }), b0.width + Math.max(dx, dy * LID))) : { ...b0, width: clamp(b0.width + dx, 220, 1400), height: clamp(b0.height + dy, 180, 1200) }), w === bar ? laid() : back(w)); }, 12) }; };
const remember = w => { if (w === bar) { const b = w.getBounds(); C.bar = { cx: b.x + b.width / 2, top: up ? b.y + b.height - LOW * C.scale : b.y }; const side = up; placeBar(); const n = w.getBounds(); if (side === up && (n.x !== b.x || n.y !== b.y)) { w.setBounds({ ...n, x: b.x, y: b.y }); glide(w, n.x - b.x, n.y - b.y); } return save(); }
  const from = w.box || w.getBounds(), b = bounded(from); if (w.box) { w.box = b; const far = b.x !== from.x || b.y !== from.y; far ? glide(w, b.x - from.x, b.y - from.y, () => deep(w)) : deep(w); } else if (b.x !== from.x || b.y !== from.y) glide(w, b.x - from.x, b.y - from.y); back(w); for (const [n, x] of wins) if (x === w && n !== 'settings' && n !== 'sos') C.at[n] = b; save(); };

ipcMain.on('osd', (e, cmd, d) => { if (!e.senderFrame || !ours(e.senderFrame.url)) return; const w = BrowserWindow.fromWebContents(e.sender), name = [...wins].find(([, x]) => x === w)?.[0]; if (!w || (w !== bar && !name)) return; d = d && typeof d === 'object' ? d : { v: d };
  if (cmd === 'where' && w.box) return place(w);
  // the phone is sized by its own page, on its canvas; it's told how much room there is and says where it ended up
  if (cmd === 'resize' && w.box) { clearInterval(w.g); if (d.on) { const a = area({ x: w.box.x + (w.box.width >> 1), y: w.box.y + (w.box.height >> 1) }), k = w.getBounds(), c = canvas(w.box); if (Math.abs(k.x - c.x) > 120 || k.y > Math.min(a.y, w.box.y) + 1) put(w, w.box); else deep(w); w.was = w.box; const n = w.getBounds(); return w.webContents.send('osd', { t: 'lim', l: a.x - n.x, t0: a.y - n.y, r: a.x + a.width - n.x, b: a.y + a.height - n.y }); }
    const k = w.getBounds(), W = Math.round(+d.w); if (!w.was || !(W >= 210 && W <= 660) || !Number.isFinite(+d.x) || !Number.isFinite(+d.y)) return; const was = w.was; w.was = null; w.box = { x: Math.round(k.x + +d.x), y: Math.round(k.y + +d.y), width: W, height: tall(W) }; if (was.width !== W) { moves.push({ w, was, at: C.bar }); if (moves.length > 30) moves.shift(); } return remember(w); }
  if (cmd === 'drag' || cmd === 'resize') { if (cmd === 'resize' && w === bar) return; return follow(w, cmd, !!d.on); }
  if (cmd === 'held') { w.held = !!d.on; return; }
  if (cmd === 'close' && name) return rest1(name, w);
  if (cmd === 'rects' && w === bar) { rects = (Array.isArray(d.v) ? d.v : []).slice(0, 5).map(r => ({ x: +r.x || 0, y: +r.y || 0, w: clamp(+r.w || 0, 0, 1400), h: clamp(+r.h || 0, 0, 1400), n: clamp(+r.n || 0, 0, 4000) })); return laid(); }
  if (cmd === 'toggle') { const n = String(d.w), s = String(d.slug || ''); if (/^[a-z0-9-]{0,32}$/.test(s) && s) C.slug = s; return toggle(n); }
  if (cmd === 'settings') return tell();
  if (cmd === 'media' && name === 'phone') { const say = m => { if (live(w)) w.webContents.send('osd', { t: 'media', id: d.id, ...m }); }; return void media.run(String(d.do), d.f, d.data).then(r => say({ r }), x => say({ err: x.message })); }
  if (cmd === 'server') { const s = String(d.v || ''); if (!/^[a-z0-9-]{3,32}$/.test(s)) return; C.slug = s; save(); dropAll(); if (live(spare)) spare.destroy(); spare = null; setTimeout(ready, 800); if (live(bar)) bar.loadURL(`${BASE}/desk?${Q()}&s=${s}`); for (const [n, x] of wins) if (n !== 'settings' && live(x)) x.loadURL(BASE + urlOf(n, s)); return; }
  if (cmd === 'clip') { const f = String(d.f || ''); if (d.do === 'list') return clipList(); if (d.do === 'save') return snap(); if (d.do === 'play') return clips.play(f); if (d.do === 'folder') return clips.folder(); if (d.do === 'bin') return clips.bin(f).catch(() => {}).then(clipList); return; }
  if (cmd === 'key') { const k = String(d.k), a = String(d.a || ''); if (k === 'talk') { const v = Math.round(+d.vk); C.talk = v > 2 && v < 255 ? { vk: v, name: String(d.a || '').slice(0, 24) } : { vk: 0, name: '' }; talking(false); } else if (KEYS[k] && /^[A-Za-z0-9+]{0,40}$/.test(a)) { C.keys = { ...C.keys, [k]: a }; bind(); } save(); return tell(); }
  if (cmd === 'keys') { d.off ? globalShortcut.unregisterAll() : bind(); return; }   // off while the settings wait for a key, so the old one can be pressed
  if (cmd === 'set') { if (typeof d.opacity === 'number') { C.opacity = clamp(d.opacity, .3, 1); for (const x of [bar, ...wins.values()]) if (live(x)) x.setOpacity(C.opacity); } if (typeof d.scale === 'number') { if (d.hold && !C.bar) stay = DEFBAR().top; else stay = null; C.scale = clamp(d.scale, .7, 2); placeBar(); } if (typeof d.blur === 'boolean' && d.blur !== C.blur) { C.blur = d.blur; frost(); } for (const k of ['only', 'names', 'laptop']) if (typeof d[k] === 'boolean') C[k] = d[k]; { let r = false; for (const k of ['lite', 'clips', 'sound']) if (typeof d[k] === 'boolean' && d[k] !== C[k]) { C[k] = d[k]; r = true; } if (r) record(); } if (typeof d.volume === 'number') C.volume = clamp(d.volume, 0, 100); if (['mine', 'all', 'off'].includes(d.alerts)) C.alerts = d.alerts;
    if (typeof d.startup === 'boolean' && !STORE) app.setLoginItemSettings({ openAtLogin: d.startup, args: ['--quiet'] }); if (typeof d.lock === 'boolean') return setLock(d.lock); save(); return tell(); }
  if (cmd === 'cad') return showMain(C.slug ? '/' + C.slug : ''); if (cmd === 'hide') return setHidden(true); if (cmd === 'quit') return quit(); if (cmd === 'update') return update(); if (cmd === 'signedout') return signedOut();
  if (cmd === 'reset') { moves.length = 0; C.bar = stay = null; C.at = {}; C.phw = 0; dropAll(); const L = [...wins.keys()].filter(n => n !== 'settings'); for (const n of L) { const x = wins.get(n); wins.delete(n); x.destroy(); } placeBar(); for (const n of L) openWin(n, C.slug); save(); } });

// everything leaves the screen at once, and nothing a page does (an unsaved page, one that hangs) can keep the app open
// a new version: closes, installs without asking anything, and opens again
let upd = null, fresh = ''; const update = () => { if (!upd || !fresh) return; quitting = true; write(); for (const w of BrowserWindow.getAllWindows()) w.hide(); upd.quitAndInstall(true, true); setTimeout(() => app.exit(0), 6000); };
const quit = () => { quitting = true; for (const w of BrowserWindow.getAllWindows()) w.hide(); for (const g of [...panes, ...under.values()]) if (live(g)) g.hide(); app.quit(); setTimeout(() => app.exit(0), 3000); };
app.on('web-contents-created', (_e, wc) => wc.on('will-prevent-unload', e => { if (quitting) e.preventDefault(); }));
const menu = () => { if (!tray) return; tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open the CAD', click: () => showMain() }, { label: hidden ? 'Show overlay' : 'Hide overlay', enabled: barUp, accelerator: keysOf().hide || undefined, click: () => setHidden(!hidden) }, { label: 'Click through the windows', type: 'checkbox', checked: C.lock, enabled: barUp, click: () => setLock(!C.lock) }, { label: 'Overlay settings', enabled: barUp, click: () => { setHidden(false); openWin('settings', C.slug); } }, { type: 'separator' }, { label: 'Quit Oversite', click: quit }])); };

const OK = new Set(['media', 'display-capture', 'notifications', 'fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
app.on('second-instance', () => { if (hidden) setHidden(false); if (barUp && live(bar)) { bar.showInactive(); bar.moveTop(); } else showMain(); }); app.on('before-quit', () => { quitting = true; write(); }); app.on('will-quit', () => globalShortcut.unregisterAll()); app.on('window-all-closed', () => { if (!barUp && main) app.quit(); });
app.whenReady().then(async () => { const s = session.defaultSession; Menu.setApplicationMenu(null);
  s.setPermissionRequestHandler((wc, p, cb, i) => cb(OK.has(p) && ours(i.requestingUrl || wc.getURL()))); s.setPermissionCheckHandler((_w, p, o) => OK.has(p) && ours(o));
  // sharing the screen for the AI view: always asks which one
  s.setDisplayMediaRequestHandler(async (r, cb) => { try { if (!r.frame || !ours(r.frame.url)) return cb({}); const ph = wins.get('phone'), cam = live(ph) && r.frame === ph.webContents.mainFrame, L = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } }), rb = L.find(x => x.id.startsWith('window') && /^roblox$/i.test(x.name)), sc = L.find(x => x.id.startsWith('screen')), o = [rb && ['Roblox', rb], sc && ['Your whole screen', sc]].filter(Boolean);
    if (cam) { const g = rb || (DEV && process.env.OVERSITE_CLIPS && sc); return g ? cb({ video: g, ...(r.audioRequested && process.platform === 'win32' ? { audio: 'loopback' } : {}) }) : cb({}); }   // the phone's Camera only ever sees the game
    const { response } = await dialog.showMessageBox(live(main) ? main : undefined, { type: 'question', title: 'Oversite CAD', message: 'What do you want to share with your CAD?', buttons: [...o.map(x => x[0]), 'Cancel'], cancelId: o.length, defaultId: 0 }); response < o.length ? cb({ video: o[response][1] }) : cb({}); } catch (e) { try { cb({}); } catch (x) {} } });
  if (DEV && process.env.OVERSITE_COOKIE) await s.cookies.set({ url: BASE, name: 'ov_sess', value: process.env.OVERSITE_COOKIE });
  try { tray = new Tray(nativeImage.createFromPath(join(__dirname, 'icon.png')).resize({ width: 32, height: 32 })); tray.setToolTip('Oversite CAD'); tray.on('click', () => showMain()); menu(); } catch (e) {}
  bind(); if (C.clips) record();
  screen.on('display-metrics-changed', () => { if (live(bar) && barUp) placeBar(); });
  glassy = C.blur && glass.start(); const recheck = () => { clearTimeout(recheck.t); recheck.t = setTimeout(() => { if ((C.blur && glass.start()) !== glassy) frost(); }, 500); }; app.on('gpu-info-update', recheck); nativeTheme.on('updated', recheck);   // Windows' own see-through setting, or the graphics card being ready late
  tryBar(); setTimeout(() => { if (!barUp && !live(main)) { forSign = true; makeMain(''); } }, 12000);   // only the bar opens; the big window comes up when you have to sign in or the site can't be reached
  // a new version comes from the site, asked for with the sign-in this app already has, and installs when the app is next closed
  if (!DEV && !STORE) try { const { autoUpdater: up } = require('electron-updater'), FEED = SMOKE && process.env.OVERSITE_FEED; upd = up; up.setFeedURL({ provider: 'generic', url: FEED || `${BASE}/download/app` }); up.disableDifferentialDownload = true; up.on('error', () => {}); up.on('update-downloaded', i => { fresh = String(i?.version || 'new'); if (FEED) return update();
      // the app has only just been opened and nothing is in use yet: put it in now. Once for each version, so one that won't install can't go round and round
      if (process.uptime() < 60 && !wins.size && !(live(main) && main.isVisible()) && C.tried !== fresh) { C.tried = fresh; pop('Updating Oversite', 'It opens again in a few seconds'); return void setTimeout(update, 1800); } tell(); });
    const look = async () => { try { up.requestHeaders = { Cookie: (await s.cookies.get({ url: BASE })).map(c => `${c.name}=${c.value}`).join('; ') }; await up.checkForUpdates(); } catch (e) {} }; setTimeout(look, 2500); setInterval(look, 9e5); } catch (e) {}
  if (SMOKE && !process.env.OVERSITE_FEED) require('timers').setTimeout(async () => { const shot = async (w, n) => { if (!live(w)) return; const p = await Promise.race([w.webContents.capturePage().catch(() => null), new Promise(r => setTimeout(r, 6000))]); p ? writeFileSync(`${SMOKE}-${n}.png`, p.toPNG()) : step('no picture of ' + n); }; for (const n of (process.env.OVERSITE_OPEN || '').split(',').filter(Boolean)) openWin(n, C.slug); await new Promise(r => setTimeout(r, 5000)); const step = t => { try { require('fs').appendFileSync(`${SMOKE}.log`, `${Math.round(process.uptime())}s ${t}\n`); } catch (e) {} }; step('start'); sit(); step('window ' + JSON.stringify(seat));
    await shot(main, 'main'); step('main'); await shot(bar, 'bar'); for (const [n, w] of wins) await shot(w, n); step('pictures');
    let pane = 'off'; if (process.env.OVERSITE_GLASS === 'force') { pane = glass.start() ? 'on' : 'failed: ' + glass.why; if (pane === 'on') { const g = glass.make(); g.setBounds({ x: 60, y: 60, width: 420, height: 230 }); g.showInactive(); await new Promise(r => setTimeout(r, 6000)); pane += ' ' + glass.told; } }
    step('glass ' + pane); let clip = 'off'; if (process.env.OVERSITE_CLIPS) { clips.start({ small: true, sound: false }); for (let i = 0; i < 40 && clips.state().s !== 'on'; i++) await new Promise(r => setTimeout(r, 250)); await new Promise(r => setTimeout(r, 4000)); try { const r = await clips.save(); clip = `saved ${r.secs}s ${clips.list()[0].mb} MB`; } catch (e) { clip = `${clips.state().s}: ${e.message}`; } clips.stop(); } step('clip ' + clip);
    writeFileSync(`${SMOKE}.json`, JSON.stringify({ barUp, where: win.where(), seat, pane, clip, glassy, rects, panes: panes.filter(live).map(g => [g.getBounds(), g.isVisible()]), gpu: app.getGPUFeatureStatus().gpu_compositing, bar: live(bar) && bar.getBounds(), main: live(main) && main.webContents.getURL(), wins: [...wins].map(([n, w]) => [n, w.getBounds(), w.isAlwaysOnTop()]), keys: globalShortcut.isRegistered('Control+Shift+O'), win: win.can, front: win.front(), why: win.why, game: win.game(), version: app.getVersion() })); app.quit(); }, 9000); });
