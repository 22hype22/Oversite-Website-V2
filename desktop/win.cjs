// The few things the overlay asks Windows itself: whether the one talk key you picked (or, after a move, Ctrl+Z) is held down, which program is in front, and whether a
// Roblox window is open. Nothing here looks inside the game. Anywhere else every answer is "no".
let W = null;
try { if (process.platform === 'win32') { const koffi = require('koffi'), u = koffi.load('user32.dll'), k = koffi.load('kernel32.dll');
  W = { key: u.func('short __stdcall GetAsyncKeyState(int k)'), top: u.func('void * __stdcall GetForegroundWindow()'), pid: u.func('uint32 __stdcall GetWindowThreadProcessId(void *h, _Out_ uint32 *p)'), find: u.func('void * __stdcall FindWindowW(str16 c, str16 t)'),
    open: k.func('void * __stdcall OpenProcess(uint32 a, bool i, uint32 p)'), name: k.func('bool __stdcall QueryFullProcessImageNameW(void *h, uint32 f, _Out_ uint8 *b, _Inout_ uint32 *n)'), close: k.func('bool __stdcall CloseHandle(void *h)') }; } } catch (e) { module.exports.why = String(e && e.message || e); }
// a key held down; only ever asked about the talk key picked in the radio, and Ctrl+Z after you've moved something
module.exports.down = vk => !!W && (W.key(vk) & 0x8000) !== 0;
// the program in front, by its file name ("robloxplayerbeta.exe"); '' when Windows won't say
module.exports.front = () => { if (!W) return ''; try { const h = W.top(); if (!h) return ''; const p = [0]; W.pid(h, p); const o = W.open(0x1000, false, p[0]); if (!o) return ''; const b = Buffer.alloc(1040), n = [520], ok = W.name(o, 0, b, n); W.close(o); return ok ? b.toString('utf16le', 0, n[0] * 2).split('\\').pop().toLowerCase() : ''; } catch (e) { return ''; } };
module.exports.game = () => { try { return !!W && !!W.find(null, 'Roblox'); } catch (e) { return false; } };
module.exports.can = !!W;
