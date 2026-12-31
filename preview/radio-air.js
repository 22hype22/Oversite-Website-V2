// The radio's sound, both ways, for the radio in the overlay (deskwin.js) and for radios overheard in proximity voice (prox-radio.js).
//   OvAir.link     the WebSocket to the server (app/radio.mjs), opened again whenever it drops
//   OvAir.player   what you hear, one voice at a time: an emergency first, then dispatch, then your channel, then what you scan. Every
//                  voice is made to sound like it came over the air, with the static of where the talker is and where you are
//   OvAir.mic      what you say, 40 ms at a time
// How the sound travels is in app/aircodec.mjs.
window.OvAir = (() => {
  // Everything in here runs on the browser's audio thread, so a busy page never makes a voice stutter
  const thread = () => {
    const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767], IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
    const HZ = 8000, F = 160, HEAD = 7, PCM = 640, clamp = v => v < 0 ? 0 : v > 1 ? 1 : v, rnd = () => Math.random() * 2 - 1;   // the effect works at 8 kHz, 20 ms at a time, like the radios themselves
    const decode = (b, o) => { let p = (b[4] << 8 | b[5]) << 16 >> 16, i = Math.min(88, b[6]); for (let k = 0; k < PCM; k++) { const c = b[HEAD + (k >> 1)] >> (k & 1 ? 4 : 0) & 15, s = STEP[i]; let v = s >> 3; if (c & 4) v += s; if (c & 2) v += s >> 1; if (c & 1) v += s >> 2; p += c & 8 ? -v : v; p = p > 32767 ? 32767 : p < -32768 ? -32768 : p; i += IDX[c & 7]; i = i < 0 ? 0 : i > 88 ? 88 : i; o[k] = p; } return o; };
    // the browser's own filters, worked out by hand (its Q for high and low pass is in decibels)
    const filter = (type, f, q, dB = 0) => { const w = 2 * Math.PI * f / 16000, s = Math.sin(w), c = Math.cos(w), A = 10 ** (dB / 40), peak = type === 'peak', a = s / (2 * (peak ? q : 10 ** (q / 20))), a0 = peak ? 1 + a / A : 1 + a, b0 = (peak ? 1 + a * A : type === 'low' ? (1 - c) / 2 : (1 + c) / 2) / a0, b1 = (peak ? -2 * c : type === 'low' ? 1 - c : -1 - c) / a0, b2 = (peak ? 1 - a * A : type === 'low' ? (1 - c) / 2 : (1 + c) / 2) / a0, a1 = -2 * c / a0, a2 = (peak ? 1 - a / A : 1 - a) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      return x => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
    // A clean voice made into a radio's: only the middle of it gets through, evened out and pushed a little too hard, so a quiet microphone
    // and a loud one come out the same, then cut into the coarse steps and short frames a digital radio sends it in
    const voice = () => { const L = [filter('high', 380, .54), filter('high', 380, 1.3), filter('peak', 1500, .9, 7), filter('low', 2500, .54), filter('low', 2500, 1.3)], T = .0251, M = 31, LM = Math.log(1 + M); let env = 0, top = .05;
      return (pcm, at, o) => { let e = 0; for (let i = 0; i < F; i++) { let x = 0; for (let k = 0; k < 2; k++) { x = pcm[at + i * 2 + k] / 32768; for (const f of L) x = f(x); }
        const up = Math.min(5, Math.max(1, .05 / top)), a = Math.abs(x) * up; env += (a - env) * (a > env ? .031 : .00104); if (env / up > .003) top += (env / up - top) * (env / up > top ? .002 : .00002);
        const g = (env > T ? (env / T) ** (1 / 12 - 1) : env < .004 ? Math.max(.05, env / .004) : 1) * up; o[i] = Math.tanh(x * g * 32); e += o[i] * o[i]; }
        const lvl = Math.sqrt(e / F) + 1e-5, q = 10 ** (Math.round(Math.log10(lvl) * 20 / 3) * 3 / 20) / lvl;
        for (let i = 0; i < F; i++) { const x = o[i] * q, y = Math.round(Math.log(1 + M * Math.min(1, Math.abs(x))) / LM * 11) / 11, z = Math.sign(x) * ((1 + M) ** y - 1) / M; o[i] = x * .45 + z * .55; } return o; }; };

    class Air extends AudioWorkletProcessor {
      constructor() { super(); this.L = []; this.cur = null; this.tx = false; this.sig = 1; this.car = 0; this.rest = 0; this.ph = Math.random() * 9; this.hum = this.pop = 0; this.pcm = new Int16Array(PCM); this.v = new Float32Array(F); this.o = new Float32Array(F); this.i = F; this.t = 0; this.w = [0, 0, 0, 0]; this.port.onmessage = e => this.told(e.data); }
      told(d) { if (d instanceof ArrayBuffer) { const b = new Uint8Array(d), l = this.L.find(l => l.n === b[0]); if (l) { l.q.push(b); if (l.q.length > 2000) l.q.shift(); } return; }
        // desk: dispatch, whose sound comes faster than it's said and is all kept. keep: said again from the start if something cut in on it
        if (d.t === 'on') { this.gone(this.L.find(l => l.n === d.n)); this.L.push({ n: d.n, desk: !!d.desk, keep: !!d.keep, rank: d.rank || 0, tones: d.tones || [], loud: d.loud || 1, q: [], at: 0, half: 0, done: false, sig: 1, need: 3, age: 0, fat: 0, gap: 0, dry: false, bad: 0, g: 1, last: new Float32Array(F), v: voice(), step: '', k: 0 }); }
        else if (d.t === 'off') { const l = this.L.find(l => l.n === d.n); if (l) { if (d.cut) this.gone(l); else l.done = true; } }
        else if (d.t === 'tx') { this.tx = d.v; const l = this.cur; if (d.v && l) { if (l.done && l.q.length - l.at < 38) this.gone(l); else this.pause(l); } this.rest = 8; } else if (d.t === 'sig') { this.sig = d.v; this.car = d.m; } else if (d.t === 'clear') for (const l of [...this.L]) this.gone(l); }
      say(n, s) { this.port.postMessage({ n, s }); }
      gone(l) { if (!l) return; const i = this.L.indexOf(l); if (i >= 0) this.L.splice(i, 1); if (this.cur === l) { this.cur = null; this.rest = 10; this.say(l.n, 'off'); } else this.say(l.n, 'gone'); }
      pause(l) { if (this.cur === l) { this.cur = null; this.say(l.n, 'off'); } l.half = 0; if (l.desk && !l.keep) return this.gone(l); if (l.desk) { l.at = 0; l.tones = []; } }
      ready(l) { const n = l.q.length - l.at; return l.tones.length > 0 || n >= (l.desk ? 4 : l.need) || (n > 0 && (l.done || l.age > 9)); }

      // who is heard now: whoever it is goes on, unless something that goes first comes in
      turn() { for (const l of [...this.L]) { if (l.q.length) l.age++; if (l === this.cur) continue; if (l.done && l.at >= l.q.length && !l.tones.length) this.gone(l); else if (!l.desk && !l.keep) while (l.q.length > l.need) l.q.shift(); }
        if (this.tx) return null; const was = this.cur; let l = was; for (const x of this.L) if (x !== was && this.ready(x) && (!l || x.rank > l.rank)) l = x; if (l === was) { if (!l && this.rest) this.rest--; return l; }
        if (was) this.pause(was); else if (this.rest && l.rank < 3) { this.rest--; return null; } this.cur = l; l.step = 'open'; l.k = 0; l.g = 1; this.say(l.n, 'on'); return l; }

      frame() { const o = this.o; o.fill(0); const l = this.turn(); if (!l) return;
        if (l.step === 'open') { const n = l.desk || l.tones.length ? 5 : 2; this.burst(o, l.desk ? .034 : .05, l.k / n, 1 / n); if (++l.k >= n) { l.step = l.tones.length ? 'tone' : 'voice'; l.k = 0; l.ti = 0; l.ts = 0; } return; }
        if (l.step === 'tone') return this.beeps(l, o); if (l.step === 'tail') { const n = l.desk ? 7 : 6; this.burst(o, l.tail, 0, 0, l.k === n - 1); if (++l.k >= n) this.gone(l); return; }
        // the next 20 ms of the voice. None there: a live voice has a hole in it, and gets a little more room so it doesn't happen again
        const n = l.q.length - l.at; if (n <= 0 && l.done && !l.half) { l.step = 'tail'; l.k = 0; l.tail = (l.desk ? .034 : .06) + .07 * this.bad(l, 0); return this.frame(); }
        if (!l.half) { if (l.dry ? n < l.need && !l.done : n <= 0) { if (!l.dry) { l.dry = true; if (!l.desk) l.need = Math.min(10, l.need + 1); } if (++l.gap > 400) return this.gone(l); return this.over(l, l.desk ? undefined : null, o); } l.dry = false; l.gap = 0;
          const b = l.q[l.at]; if (l.desk || l.keep) l.at++; else l.q.shift(); decode(b, this.pcm); l.sig += (b[1] / 255 - l.sig) * (l.heard ? .5 : 1); l.heard = true;
          if (!l.desk && !l.keep && l.q.length > l.need + 5) { if (++l.fat > 12) { l.fat = 0; l.q.shift(); } } else l.fat = 0; }
        l.v(this.pcm, l.half * 320, this.v); l.half ^= 1; this.over(l, this.v, o); }

      // how bad the reception is, 0 to 1: as weak as the weaker of the two ends, and never still. In a moving car it flutters
      bad(l, fade) { return clamp((.8 - (l.desk ? Math.max(.5, this.sig) : Math.min(l.sig, this.sig)) - fade * .1) / .5); }
      // Over the air. Static comes up and the voice goes down into it, pieces of it drop out (the radio says the last good bit again, then
      // nothing), and it crackles. v is the voice, null when it was lost on the way, undefined for a pause
      over(l, v, o) { this.ph += (this.car ? .9 : .32) * (.5 + Math.random()); const fade = Math.sin(this.ph) * .65 + Math.sin(this.ph * 2.3) * .35, b = this.bad(l, fade), lose = clamp((b - .3) / .7) * .11, back = 1 - .8 * Math.sqrt(b);
        if (v === undefined) l.last.fill(0); l.bad = !v ? l.bad + 1 : l.bad ? (Math.random() < back ? 0 : l.bad + 1) : Math.random() < lose ? 1 : 0; let g = 1; if (l.bad || !v) { v = l.last; g = l.bad < 5 ? .8 ** l.bad : 0; } else l.last.set(v);
        g *= 1 - .3 * b - .5 * b * Math.max(0, fade); const hiss = (.009 + .15 * b ** 2.2) * (g < .1 ? 1.35 : 1), pops = b > .2 ? (b - .2) * .004 : 0;
        for (let i = 0; i < F; i++) { this.hum = this.hum * .55 + rnd() * .45; if (Math.random() < pops) this.pop = rnd() * (.25 + .45 * b); o[i] += v[i] * .22 * (l.g + (g - l.g) * i / F) + this.hum * hiss + this.pop; this.pop *= .6; } l.g = g; }
      // the rush of static as a channel opens and closes
      burst(o, v, from, by, last) { for (let i = 0; i < F; i++) o[i] += rnd() * v * (1 - (from + by * i / F) * .7) * (last ? 1 - i / F : 1); }
      beeps(l, o) { for (let i = 0; i < F; i++) { const x = l.tones[l.ti]; if (!x) { l.step = 'voice'; return; } const [f, d, g] = x, t = l.ts++ / HZ; if (t < d) { const w = 2 * Math.PI * f * t, e = Math.min(1, t / .004, (d - t) / .008); let y = Math.sin(w); if (f * 3 < 3600) y += Math.sin(3 * w) / 3; if (f * 5 < 3600) y += Math.sin(5 * w) / 5; o[i] += y * .058 * e * l.loud; } this.hum = this.hum * .55 + rnd() * .45; o[i] += this.hum * .009; if (t >= d + (g || 0)) { l.ti++; l.ts = 0; } } }

      process(_, [out]) { const a = out[0], s = HZ / sampleRate, w = this.w; for (let i = 0; i < a.length; i++) { while (this.t >= 1) { this.t--; if (this.i >= F) { this.frame(); this.i = 0; } w[0] = w[1]; w[1] = w[2]; w[2] = w[3]; w[3] = this.o[this.i++]; }
        const t = this.t; a[i] = w[1] + .5 * t * (w[2] - w[0] + t * (2 * w[0] - 5 * w[1] + 4 * w[2] - w[3] + t * (3 * (w[1] - w[2]) + w[3] - w[0]))); this.t += s; } for (let k = 1; k < out.length; k++) out[k].set(a); return true; } }

    // the microphone at 16 kHz, in the same packets the server passes on. It only runs while the button is held
    class Mic extends AudioWorkletProcessor {
      constructor() { super(); this.on = false; this.f = new Int16Array(PCM); this.port.onmessage = e => { this.on = e.data; this.n = this.t = this.sum = this.c = this.p = this.i = this.seq = 0; }; }
      process([x]) { if (!this.on) return true; const a = x[0], N = a ? a.length : 128; for (let k = 0; k < N; k++) { this.sum += a ? a[k] : 0; this.c++; this.t += 16000; if (this.t < sampleRate) continue; this.t -= sampleRate; const s = Math.max(-1, Math.min(1, this.sum / this.c)); this.sum = this.c = 0; this.f[this.n++] = s * 32767; if (this.n === PCM) { this.n = 0; const b = this.pack(); this.port.postMessage(b, [b]); } } return true; }
      pack() { const o = new Uint8Array(HEAD + PCM / 2), f = this.f; let p = this.p, i = this.i; o[1] = 255; o[2] = this.seq >> 8 & 255; o[3] = this.seq++ & 255; o[4] = p >> 8 & 255; o[5] = p & 255; o[6] = i;
        for (let k = 0; k < PCM; k++) { let d = f[k] - p, c = 0, s = STEP[i], v = s >> 3; if (d < 0) { c = 8; d = -d; } if (d >= s) { c |= 4; d -= s; v += s; } s >>= 1; if (d >= s) { c |= 2; d -= s; v += s; } s >>= 1; if (d >= s) { c |= 1; v += s; } p += c & 8 ? -v : v; p = p > 32767 ? 32767 : p < -32768 ? -32768 : p; i += IDX[c & 7]; i = i < 0 ? 0 : i > 88 ? 88 : i; o[HEAD + (k >> 1)] |= k & 1 ? c << 4 : c; } this.p = p; this.i = i; return o.buffer; } }
    registerProcessor('ov-air', Air); registerProcessor('ov-mic', Mic); };

  let url = ''; const loaded = new WeakMap(), load = ac => { if (!loaded.has(ac)) loaded.set(ac, ac.audioWorklet.addModule(url ||= URL.createObjectURL(new Blob([`(${thread})()`], { type: 'text/javascript' })))); return loaded.get(ac); };

  /** What you hear. Connect .node to somewhere. on({ n, desk, keep, rank, tones: [[Hz, seconds, gap]] }), packet(ArrayBuffer), off(n, cut),
   *  tx(true) while you talk (a radio can't do both), sig(0 to 1, moving). heard(n, 'on' | 'off' | 'gone') says what is coming out */
  const player = async (ac, heard = () => {}) => { await load(ac); const node = new AudioWorkletNode(ac, 'ov-air', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] }), p = d => node.port.postMessage(d); node.port.onmessage = e => heard(e.data.n, e.data.s);
    return { node, on: l => p({ t: 'on', ...l }), packet: b => p(b), off: (n, cut) => p({ t: 'off', n, cut }), tx: v => p({ t: 'tx', v }), sig: (v, m) => p({ t: 'sig', v, m }), clear: () => p({ t: 'clear' }) }; };
  /** What you say: got(ArrayBuffer) for every 40 ms between run(true) and run(false) */
  const mic = async (ac, track, got) => { await load(ac); const src = ac.createMediaStreamSource(new MediaStream([track])), node = new AudioWorkletNode(ac, 'ov-mic', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' }); src.connect(node); node.port.onmessage = e => got(e.data); return { src, run: v => node.port.postMessage(v), end: () => src.disconnect() }; };

  /** The connection. on: { open(), msg(object), data(ArrayBuffer), down(code) }. It comes back by itself, sooner if it was just a hiccup;
   *  after being turned away it waits longer, and once your radio is open somewhere else it stays quiet until again() */
  const link = (path, on) => { let w = null, tries = 0, t = 0, seen = 0, over = false; const base = location.origin.replace(/^http/, 'ws');
    const open = () => { clearTimeout(t); t = 0; if (over || (w && w.readyState < 2)) return; const s = w = new WebSocket(base + path); s.binaryType = 'arraybuffer'; seen = Date.now(); const mine = f => e => { if (s === w) f(e); };
      s.onopen = mine(() => { seen = Date.now(); on.open(); }); s.onmessage = mine(e => { seen = Date.now(); if (typeof e.data !== 'string') return on.data(e.data); const j = JSON.parse(e.data); if (j.t !== 'no') tries = 0; if (j.t !== 'pong') on.msg(j); });
      s.onclose = mine(e => { w = null; on.down(e.code); if (over || e.code === 4001) return; tries++; t = setTimeout(open, (e.code === 4003 ? 12000 : Math.min(10000, 250 * 2 ** tries)) * (.8 + Math.random() * .5)); }); };
    // a connection can die without anyone saying so: with nothing heard for a while, start over
    const beat = setInterval(() => { if (w?.readyState !== 1) return; if (Date.now() - seen > 25000) return again(); L.send({ t: 'ping' }); }, 10000), again = () => { const s = w; w = null; tries = 0; if (s) { try { s.close(); } catch (e) {} on.down(0); } open(); }; addEventListener('online', again);
    const L = { get up() { return w?.readyState === 1; }, send: d => { if (w?.readyState === 1) w.send(d instanceof ArrayBuffer || ArrayBuffer.isView(d) ? d : JSON.stringify(d)); }, again, end: () => { over = true; clearTimeout(t); clearInterval(beat); removeEventListener('online', again); const s = w; w = null; try { s?.close(); } catch (e) {} } }; open(); return L; };
  return { player, mic, link };
})();
