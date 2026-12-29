// Frosted glass for the overlay. Windows blurs what is behind a window only when the window asks for it, and its newer way turns solid the
// moment the window isn't the active one, which the overlay never is. So each piece of the overlay gets its own empty glass window under it,
// kept at the same place and size, using the older request that works without focus. Where it can't work, start() answers false and the pages
// draw a see-through background instead.
const { BaseWindow, app, nativeTheme } = require('electron');
let ask = null, corner = null, handle = null;
const TINT = 0x80161414;   // how much dark is mixed into the blur: AABBGGRR
const start = () => { if (process.env.OVERSITE_GLASS === 'plain') return true;   // tests: windows without the blur, to check where they sit
  try { if (process.platform !== 'win32' || +require('os').release().split('.')[2] < 22000 || nativeTheme.prefersReducedTransparency || (process.env.OVERSITE_GLASS !== 'force' && !/^enabled/.test(app.getGPUFeatureStatus().gpu_compositing || ''))) return false; if (ask) return true;
    const koffi = require('koffi'), user = koffi.load('user32.dll'), dwm = koffi.load('dwmapi.dll'); koffi.struct('OvAccent', { state: 'int', flags: 'int', color: 'uint32', anim: 'int' }); koffi.struct('OvAttr', { attr: 'int', data: 'OvAccent *', size: 'size_t' });
    const set = user.func('int __stdcall SetWindowCompositionAttribute(void *h, OvAttr *d)'), round = dwm.func('int __stdcall DwmSetWindowAttribute(void *h, uint a, int *v, uint n)'); handle = w => koffi.decode(w.getNativeWindowHandle(), 'void *');
    ask = w => module.exports.told = set(handle(w), { attr: 19, data: { state: 4, flags: 0, color: TINT, anim: 0 }, size: 16 }); corner = w => { round(handle(w), 33, [2], 4); round(handle(w), 34, [-2], 4); }; return true; } catch (e) { module.exports.why = String(e && e.message || e); return false; } };   // 33: round corners, 34: no border line
const make = () => { const w = new BaseWindow({ frame: false, transparent: true, backgroundColor: process.env.OVERSITE_GLASS === 'plain' ? '#88336699' : '#00000000', hasShadow: false, resizable: false, maximizable: false, minimizable: false, focusable: false, skipTaskbar: true, show: false, width: 80, height: 40 });
  w.setAlwaysOnTop(true, 'screen-saver'); w.setVisibleOnAllWorkspaces(true); w.setMenu(null); if (ask) { ask(w); corner(w); } return w; };
module.exports = { start, make };
