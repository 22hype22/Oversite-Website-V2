// The few things the overlay asks Windows itself: whether the one talk key you picked (or, after a move, Ctrl+Z) is held down, which program is in front, and whether
// a Roblox window is open and where it is. Nothing here looks inside the game. Anywhere else every answer is "no".
let W = null;
try { if (process.platform === 'win32') { const koffi = require('koffi'), u = koffi.load('user32.dll'), k = koffi.load('kernel32.dll');
  W = { key: u.func('short __stdcall GetAsyncKeyState(int k)'), top: u.func('void * __stdcall GetForegroundWindow()'), pid: u.func('uint32 __stdcall GetWindowThreadProcessId(void *h, _Out_ uint32 *p)'), find: u.func('void * __stdcall FindWindowW(str16 c, str16 t)'), seen: u.func('bool __stdcall IsWindowVisible(void *h)'), small: u.func('bool __stdcall IsIconic(void *h)'), size: u.func('bool __stdcall GetClientRect(void *h, _Out_ int32 *r)'), spot: u.func('bool __stdcall ClientToScreen(void *h, _Inout_ int32 *p)'),
    open: k.func('void * __stdcall OpenProcess(uint32 a, bool i, uint32 p)'), name: k.func('bool __stdcall QueryFullProcessImageNameW(void *h, uint32 f, _Out_ uint8 *b, _Inout_ uint32 *n)'), close: k.func('bool __stdcall CloseHandle(void *h)') }; } } catch (e) { module.exports.why = String(e && e.message || e); }
// a key held down; only ever asked about the talk key picked in the radio, and Ctrl+Z after you've moved something
module.exports.down = vk => !!W && (W.key(vk) & 0x8000) !== 0;
// the program in front, by its file name ("robloxplayerbeta.exe"); '' when Windows won't say
module.exports.front = () => { if (!W) return ''; try { const h = W.top(); if (!h) return ''; const p = [0]; W.pid(h, p); const o = W.open(0x1000, false, p[0]); if (!o) return ''; const b = Buffer.alloc(1040), n = [520], ok = W.name(o, 0, b, n); W.close(o); return ok ? b.toString('utf16le', 0, n[0] * 2).split('\\').pop().toLowerCase() : ''; } catch (e) { return ''; } };
module.exports.game = () => { try { return !!W && !!W.find(null, 'Roblox'); } catch (e) { return false; } };
// where the Roblox window is on the screen, without its title bar and in real pixels; null when there isn't one to see
module.exports.where = () => { try { const h = W && W.find(null, 'Roblox'); if (!h || !W.seen(h) || W.small(h)) return null; const r = [0, 0, 0, 0], p = [0, 0]; return W.size(h, r) && W.spot(h, p) && r[2] > 500 && r[3] > 300 ? { x: p[0], y: p[1], width: r[2], height: r[3] } : null; } catch (e) { return null; } };
// Windows gives every page a layer inside its window that catches the mouse. When a window is hidden and shown again that layer can stay hidden: you see the page, but nothing hears your clicks.
// This brings it back; true when it had to
let K = null; module.exports.wake = buf => { if (!W) return false; try { if (!K) { const u = require('koffi').load('user32.dll'); K = { kid: u.func('intptr_t __stdcall FindWindowExW(intptr_t p, intptr_t after, str16 c, str16 n)'), style: u.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t h, int i)'), show: u.func('bool __stdcall ShowWindow(intptr_t h, int how)') }; }
  const h = buf.length === 8 ? buf.readBigInt64LE() : buf.readInt32LE(), k = K.kid(h, 0, 'Chrome_RenderWidgetHostHWND', null); if (!Number(k) || Number(K.style(k, -16)) & 0x10000000) return false; K.show(k, 8); return true; } catch (e) { module.exports.why = String(e); return false; } };
module.exports.can = !!W;
