// Clips: while it's switched on, a hidden page keeps the last half minute of the Roblox window in memory, and saving writes that to a video in
// your Videos folder. Only the Roblox window is ever recorded, nothing is sent anywhere, and it's off until you turn it on.
const { app, BrowserWindow, desktopCapturer, ipcMain, session, shell } = require('electron');
const { mkdirSync, readdirSync, statSync, writeFileSync } = require('fs');
const { join } = require('path');
const win = require('./win.cjs');
let rec = null, state = 'off', on = false, opt = {}, look = 0, note = () => {}, saving = null, err = '';
const DIR = () => process.env.OVERSITE_CLIPS || join(app.getPath('videos'), 'Oversite Clips'), NAME = /^[\w .-]{1,80}\.(mp4|webm)$/;
const set = (s, e = '') => { if (s === state && e === err) return; state = s; err = e; note(); };
const gameSource = async () => { const L = await desktopCapturer.getSources({ types: [process.env.OVERSITE_CLIPS ? 'screen' : 'window'], thumbnailSize: { width: 0, height: 0 } }); return process.env.OVERSITE_CLIPS ? L[0] : L.find(x => /^roblox$/i.test(x.name)); };   // (the tests record a screen)
const stop = () => { if (rec && !rec.isDestroyed()) rec.destroy(); rec = null; };
const begin = async () => { if (rec || !on) return; const s = session.fromPartition('clips');
  s.setPermissionRequestHandler((_w, p, cb) => cb(p === 'display-capture' || p === 'media')); s.setPermissionCheckHandler((_w, p) => p === 'display-capture' || p === 'media');
  s.setDisplayMediaRequestHandler(async (_r, cb) => { try { const g = await gameSource(); g ? cb({ video: g, ...(opt.sound && process.platform === 'win32' ? { audio: 'loopback' } : {}) }) : cb({}); } catch (e) { try { cb({}); } catch (x) {} } });
  rec = new BrowserWindow({ show: false, width: 200, height: 120, skipTaskbar: true, focusable: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, partition: 'clips', preload: join(__dirname, 'clips-preload.cjs') } });
  const mine = rec; rec.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); rec.webContents.on('render-process-gone', () => { if (rec === mine) { stop(); set('waiting'); } }); rec.loadFile(join(__dirname, 'clips.html')); };
const check = () => { if (!on || rec) return; if (process.env.OVERSITE_CLIPS || win.game()) begin(); };
ipcMain.on('clips', (e, m) => { if (!rec || rec.isDestroyed() || e.sender !== rec.webContents || !m) return;
  if (m.t === 'ready') return rec.webContents.send('clips', { t: 'go', small: !!opt.small, sound: !!opt.sound });
  if (m.t === 'on') return set('on'); if (m.t === 'end') { stop(); return set(on ? 'waiting' : 'off', m.why ? 'Windows wouldn’t let the game be recorded. Set Roblox to windowed or borderless.' : ''); }
  if (m.t === 'file' && saving) { const s = saving; saving = null; clearTimeout(s.t); if (!m.data) return s.no(new Error('Nothing recorded yet. Give it a few seconds.')); try { const d = new Date(), z = n => String(n).padStart(2, '0'), f = `Oversite ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}.mp4`; mkdirSync(DIR(), { recursive: true }); writeFileSync(join(DIR(), f), Buffer.from(m.data)); s.ok({ f, secs: Math.round(m.secs) }); } catch (x) { s.no(new Error('The clip couldn’t be written to your Videos folder.')); } } });
module.exports = { start: (o, cb) => { opt = o; note = cb || note; if (on) { stop(); } on = true; set('waiting'); clearInterval(look); look = setInterval(check, 4000); check(); }, stop: () => { on = false; clearInterval(look); stop(); set('off'); },
  state: () => ({ s: state, err }), save: () => new Promise((ok, no) => { if (state !== 'on' || !rec) return no(new Error(on ? 'Nothing is recording. Open Roblox first.' : 'Turn recording on first.')); if (saving) return no(new Error('Still saving the last one.')); saving = { ok, no, t: setTimeout(() => { if (saving) { saving = null; no(new Error('That clip didn’t save. Try again.')); } }, 20000) }; rec.webContents.send('clips', { t: 'save' }); }),
  list: () => { try { return readdirSync(DIR()).filter(f => NAME.test(f)).map(f => { const s = statSync(join(DIR(), f)); return { f, at: s.mtimeMs, mb: Math.round(s.size / 104857.6) / 10 }; }).sort((a, b) => b.at - a.at).slice(0, 60); } catch (e) { return []; } },
  play: f => { if (NAME.test(f)) shell.openPath(join(DIR(), f)); }, folder: () => { mkdirSync(DIR(), { recursive: true }); shell.openPath(DIR()); }, bin: f => NAME.test(f) ? shell.trashItem(join(DIR(), f)) : Promise.resolve() };
