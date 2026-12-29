// Oversite CAD for Windows: the CAD in its own window, and an overlay over the game. The overlay is ordinary see-through windows kept on
// top: a small bar (/desk) and the windows it opens (/app?w=…). They only show pages from the CAD. Nothing here reads or touches the game.
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, globalShortcut, shell, session, desktopCapturer, dialog, nativeImage, Notification } = require('electron');
const { readFileSync, writeFileSync, mkdirSync } = require('fs');
const { join } = require('path');

const DEV = !app.isPackaged, BASE = (DEV && process.env.OVERSITE_URL) || 'https://www.oversitescad.com', SMOKE = process.env.OVERSITE_SMOKE || '';
if (process.env.OVERSITE_DATA) app.setPath('userData', process.env.OVERSITE_DATA);
if (!SMOKE && !app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
const STORE = !!process.windowsStore;   // the Microsoft Store version: Windows gives it its identity, updates it and starts it
if (!STORE) app.setAppUserModelId('com.oversitescad.desktop');

// ── what it remembers ──
const FILE = join(app.getPath('userData'), 'overlay.json'), DEF = { scale: 1, opacity: 1, volume: 60, alerts: 'mine', lock: false, bar: null, at: {}, open: [], slug: '', told: false };
let C = { ...DEF }; try { C = { ...DEF, ...JSON.parse(readFileSync(FILE, 'utf8')) }; } catch (e) {}
let st = 0; const save = () => { clearTimeout(st); st = setTimeout(write, 400); }, write = () => { try { mkdirSync(app.getPath('userData'), { recursive: true }); writeFileSync(FILE, JSON.stringify(C)); } catch (e) {} };

let main = null, bar = null, tray = null, hidden = false, quitting = false, barUp = false; const wins = new Map();   // name → window
const ours = u => { try { return new URL(u).origin === new URL(BASE).origin; } catch (e) { return false; } };
const SIGNIN = /^https:\/\/((www|ptb|canary)\.)?discord\.com\/|^https:\/\/([a-z0-9-]+\.)*roblox\.com\//i;
const outside = u => { if (/^https?:\/\//i.test(u)) shell.openExternal(u); };
const live = w => w && !w.isDestroyed();
const PREFS = { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false };

// ── the CAD window ──
const showMain = (path = '') => { if (!live(main)) makeMain(path); else { if (path) main.loadURL(BASE + path); if (main.isMinimized()) main.restore(); main.show(); main.focus(); } };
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
  w.setAlwaysOnTop(true, 'screen-saver'); w.setVisibleOnAllWorkspaces(true); w.setMenu(null); w.setOpacity(C.opacity);
  w.webContents.on('will-navigate', (e, u) => { if (!ours(u)) { e.preventDefault(); outside(u); } }); w.webContents.setWindowOpenHandler(({ url: u }) => { if (ours(u)) showMain(new URL(u).pathname); else outside(u); return { action: 'deny' }; });
  w.loadURL(BASE + url); return w; };
const area = p => screen.getDisplayNearestPoint(p).bounds, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const bounded = b => { const a = area({ x: b.x + (b.width >> 1), y: b.y + (b.height >> 1) }); return { width: b.width, height: b.height, x: Math.round(clamp(b.x, a.x, a.x + a.width - b.width)), y: Math.round(clamp(b.y, a.y, a.y + a.height - b.height)) }; };
const DEFBAR = () => { const a = screen.getPrimaryDisplay().bounds; return { cx: a.x + a.width / 2, top: a.y }; };
const placeBar = (w, h) => { const p = Number.isFinite(C.bar?.top) ? C.bar : DEFBAR(); bar.setBounds(bounded({ width: w, height: h, x: Math.round(p.cx - w / 2), y: Math.round(p.top) })); };
let barSize = [360, 74], trying = false;
const tryBar = () => { if (trying || (live(bar) && barUp)) return; trying = true; if (live(bar)) bar.destroy();
  bar = over({ width: barSize[0], height: barSize[1], focusable: false }, `/desk${C.slug ? '?s=' + encodeURIComponent(C.slug) : ''}`);
  let code = 0; bar.webContents.on('did-navigate', (_e, _u, c) => { code = c; });
  bar.webContents.on('did-finish-load', () => { trying = false; let ok = false; try { ok = code === 200 && ours(bar.webContents.getURL()) && new URL(bar.webContents.getURL()).pathname === '/desk'; } catch (e) {}
    if (!ok) { barUp = false; bar.destroy(); bar = null; if (code >= 400) { clearTimeout(tryBar.t); tryBar.t = setTimeout(tryBar, 20000); } return; }   // not signed in yet: the CAD window shows the sign-in
    if (!barUp) { barUp = true; placeBar(...barSize); if (!hidden) bar.showInactive(); for (const n of C.open) openWin(n, C.slug); menu(); } tell(); });
  bar.webContents.on('did-fail-load', (_e, code, _d, _u, top) => { if (!top || code === -3) return; trying = false; barUp = false; if (live(bar)) bar.destroy(); bar = null; setTimeout(tryBar, 15000); });
  bar.webContents.on('render-process-gone', () => { trying = false; barUp = false; setTimeout(tryBar, 3000); }); };

const SIZE = { home: [330, 560], calls: [340, 400], map: [380, 340], lookup: [340, 460], settings: [360, 668] };
const openWin = (n, slug) => { if (!SIZE[n] || live(wins.get(n))) return; const [w, h] = SIZE[n], b = C.at[n] || (() => { const r = live(bar) ? bar.getBounds() : { x: 0, y: 0, width: 0 }, a = area({ x: r.x, y: r.y }), k = { home: 0, calls: 0, lookup: 0, map: 1, settings: 2 }[n];
    return { width: w, height: h, x: k === 1 ? a.x + a.width - w - 24 : k === 2 ? r.x + r.width / 2 - w / 2 : a.x + 24, y: k === 2 ? r.y + 72 * C.scale : n === 'calls' ? a.y + 60 : n === 'home' ? a.y + a.height - h - 120 : a.y + (k === 1 ? 60 : 480) }; })();
  // only the windows you type in can take the keyboard, so the rest never pull you out of the game
  const o = over({ ...bounded({ width: Math.max(220, b.width), height: Math.max(180, b.height), x: Math.round(b.x), y: Math.round(b.y) }), focusable: n === 'lookup' || n === 'calls' || n === 'settings' }, n === 'settings' ? `/desk?w=settings&s=${encodeURIComponent(C.slug || slug || '')}` : `/app?w=${n}&s=${encodeURIComponent(slug || C.slug || '')}`);
  wins.set(n, o); lockOne(n, o); o.webContents.on('did-navigate', (_e, u, c) => { if (c >= 400 || !/^\/(app|desk)$/.test(new URL(u).pathname)) setTimeout(() => { if (live(o)) o.destroy(); }, 0); }); o.once('ready-to-show', () => { if (!hidden && live(o)) n === 'lookup' ? o.show() : o.showInactive(); });
  o.on('closed', () => { if (wins.get(n) === o) wins.delete(n); keepOpen(); }); keepOpen(); };
const keepOpen = () => { if (quitting) return; C.open = [...wins.keys()].filter(n => n !== 'settings'); save(); tell(); };
const lockOne = (n, w) => { if (n !== 'settings') w.setIgnoreMouseEvents(C.lock); };
const startup = () => { try { return app.getLoginItemSettings().openAtLogin; } catch (e) { return false; } };
const tell = () => { const s = { scale: C.scale, opacity: C.opacity, volume: C.volume, alerts: C.alerts, lock: C.lock, startup: startup(), store: STORE, open: [...wins.keys()], version: app.getVersion() }; for (const w of [bar, wins.get('settings')]) if (live(w)) w.webContents.send('osd', { t: 'settings', s }); };
const setHidden = h => { hidden = h; for (const w of [bar, ...wins.values()]) if (live(w)) h ? w.hide() : w.showInactive(); menu(); };
const setLock = v => { C.lock = v; for (const [n, w] of wins) if (live(w)) lockOne(n, w); save(); tell(); menu(); };
const closeAll = () => { const o = C.open; for (const w of wins.values()) if (live(w)) w.destroy(); wins.clear(); C.open = o; };
const signedOut = () => { barUp = false; closeAll(); if (live(bar)) bar.destroy(); bar = null; showMain('/account'); menu(); };

// moving and sizing: follow the mouse until the button is let go, and never for more than a minute
let grab = null; const follow = (w, kind, on) => { clearInterval(grab?.t); if (!on) { if (grab) { const b = grab.w; grab = null; if (live(b)) remember(b); } return; }
  const c0 = screen.getCursorScreenPoint(), b0 = w.getBounds(), end = Date.now() + 60000; grab = { w, t: setInterval(() => { if (!live(w) || Date.now() > end) return follow(w, kind, false); const c = screen.getCursorScreenPoint(), dx = c.x - c0.x, dy = c.y - c0.y;
    w.setBounds(kind === 'drag' ? { ...b0, x: b0.x + dx, y: b0.y + dy } : { ...b0, width: clamp(b0.width + dx, 220, 1400), height: clamp(b0.height + dy, 180, 1200) }); }, 12) }; };
const remember = w => { const b = bounded(w.getBounds()); w.setBounds(b); if (w === bar) C.bar = { cx: b.x + b.width / 2, top: b.y }; else for (const [n, x] of wins) if (x === w && n !== 'settings') C.at[n] = b; save(); };

ipcMain.on('osd', (e, cmd, d) => { if (!e.senderFrame || !ours(e.senderFrame.url)) return; const w = BrowserWindow.fromWebContents(e.sender), name = [...wins].find(([, x]) => x === w)?.[0]; if (!w || (w !== bar && !name)) return; d = d && typeof d === 'object' ? d : { v: d };
  if (cmd === 'drag' || cmd === 'resize') { if (cmd === 'resize' && w === bar) return; return follow(w, cmd, !!d.on); }
  if (cmd === 'close' && name) return w.close();
  if (cmd === 'size' && w === bar) { barSize = [clamp(Math.ceil(+d.w) || 0, 60, 1600), clamp(Math.ceil(+d.h) || 0, 40, 900)]; return grab ? undefined : placeBar(...barSize); }
  if (cmd === 'toggle') { const n = String(d.w), s = String(d.slug || ''); if (/^[a-z0-9-]{0,32}$/.test(s) && s) C.slug = s; return live(wins.get(n)) ? wins.get(n).close() : openWin(n, C.slug); }
  if (cmd === 'settings') return tell();
  if (cmd === 'server') { const s = String(d.v || ''); if (!/^[a-z0-9-]{3,32}$/.test(s)) return; C.slug = s; save(); if (live(bar)) bar.loadURL(`${BASE}/desk?s=${s}`); for (const [n, x] of wins) if (n !== 'settings' && live(x)) x.loadURL(`${BASE}/app?w=${n}&s=${s}`); return; }
  if (cmd === 'set') { if (typeof d.opacity === 'number') { C.opacity = clamp(d.opacity, .3, 1); for (const x of [bar, ...wins.values()]) if (live(x)) x.setOpacity(C.opacity); } if (typeof d.scale === 'number') C.scale = clamp(d.scale, .7, 2); if (typeof d.volume === 'number') C.volume = clamp(d.volume, 0, 100); if (['mine', 'all', 'off'].includes(d.alerts)) C.alerts = d.alerts;
    if (typeof d.startup === 'boolean' && !STORE) app.setLoginItemSettings({ openAtLogin: d.startup, args: ['--quiet'] }); if (typeof d.lock === 'boolean') return setLock(d.lock); save(); return tell(); }
  if (cmd === 'cad') return showMain(C.slug ? '/' + C.slug : ''); if (cmd === 'hide') return setHidden(true); if (cmd === 'quit') return app.quit(); if (cmd === 'signedout') return signedOut();
  if (cmd === 'reset') { C.bar = null; C.at = {}; const L = [...wins.keys()].filter(n => n !== 'settings'); for (const n of L) { const x = wins.get(n); wins.delete(n); x.destroy(); } placeBar(...barSize); for (const n of L) openWin(n, C.slug); save(); } });

const menu = () => { if (!tray) return; tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open the CAD', click: () => showMain() }, { label: hidden ? 'Show overlay' : 'Hide overlay', enabled: barUp, accelerator: 'Ctrl+Shift+O', click: () => setHidden(!hidden) }, { label: 'Click through the windows', type: 'checkbox', checked: C.lock, enabled: barUp, click: () => setLock(!C.lock) }, { label: 'Overlay settings', enabled: barUp, click: () => { setHidden(false); openWin('settings', C.slug); } }, { type: 'separator' }, { label: 'Quit Oversite', click: () => app.quit() }])); };

const OK = new Set(['media', 'display-capture', 'notifications', 'fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
app.on('second-instance', () => { if (hidden) setHidden(false); showMain(); }); app.on('before-quit', () => { quitting = true; write(); }); app.on('will-quit', () => globalShortcut.unregisterAll()); app.on('window-all-closed', () => { if (!barUp) app.quit(); });
app.whenReady().then(async () => { const s = session.defaultSession; Menu.setApplicationMenu(null);
  s.setPermissionRequestHandler((wc, p, cb, i) => cb(OK.has(p) && ours(i.requestingUrl || wc.getURL()))); s.setPermissionCheckHandler((_w, p, o) => OK.has(p) && ours(o));
  // sharing the screen for the AI view: always asks which one
  s.setDisplayMediaRequestHandler(async (r, cb) => { try { if (!r.frame || !ours(r.frame.url)) return cb({}); const L = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } }), rb = L.find(x => x.id.startsWith('window') && /^roblox$/i.test(x.name)), sc = L.find(x => x.id.startsWith('screen')), o = [rb && ['Roblox', rb], sc && ['Your whole screen', sc]].filter(Boolean);
    const { response } = await dialog.showMessageBox(live(main) ? main : undefined, { type: 'question', title: 'Oversite CAD', message: 'What do you want to share with your CAD?', buttons: [...o.map(x => x[0]), 'Cancel'], cancelId: o.length, defaultId: 0 }); response < o.length ? cb({ video: o[response][1] }) : cb({}); } catch (e) { try { cb({}); } catch (x) {} } });
  if (DEV && process.env.OVERSITE_COOKIE) await s.cookies.set({ url: BASE, name: 'ov_sess', value: process.env.OVERSITE_COOKIE });
  try { tray = new Tray(nativeImage.createFromPath(join(__dirname, 'icon.png')).resize({ width: 32, height: 32 })); tray.setToolTip('Oversite CAD'); tray.on('click', () => showMain()); menu(); } catch (e) {}
  globalShortcut.register('Control+Shift+O', () => { if (barUp) setHidden(!hidden); }); globalShortcut.register('Control+Shift+L', () => { if (barUp) setLock(!C.lock); });
  screen.on('display-metrics-changed', () => { if (live(bar) && barUp) placeBar(...barSize); });
  if (!process.argv.includes('--quiet')) makeMain(''); tryBar(); if (process.argv.includes('--quiet')) setTimeout(() => { if (!barUp && !live(main)) makeMain(''); }, 12000);
  if (!DEV && !STORE) try { const { autoUpdater } = require('electron-updater'); autoUpdater.on('error', () => {}); const look = () => autoUpdater.checkForUpdates().catch(() => {}); look(); setInterval(look, 4 * 3600e3); } catch (e) {}   // a new version installs when the app is next closed
  if (SMOKE) require('timers').setTimeout(async () => { const shot = async (w, n) => { if (live(w)) writeFileSync(`${SMOKE}-${n}.png`, (await w.webContents.capturePage()).toPNG()); }; for (const n of (process.env.OVERSITE_OPEN || '').split(',').filter(Boolean)) openWin(n, C.slug); await new Promise(r => setTimeout(r, 5000));
    await shot(main, 'main'); await shot(bar, 'bar'); for (const [n, w] of wins) await shot(w, n);
    writeFileSync(`${SMOKE}.json`, JSON.stringify({ barUp, bar: live(bar) && bar.getBounds(), main: live(main) && main.webContents.getURL(), wins: [...wins].map(([n, w]) => [n, w.getBounds(), w.isAlwaysOnTop()]), keys: globalShortcut.isRegistered('Control+Shift+O'), version: app.getVersion() })); app.quit(); }, 9000); });
