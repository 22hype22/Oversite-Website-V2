// Radios overheard in proximity voice. Someone on the CAD's radio without an earpiece on their Roblox avatar has it out loud,
// so when they're near you in game you hear that channel too, quieter the further away they are, through the same output as
// proximity voice. Listen only: the server (app/radio.mjs) sends a channel only while such a radio is really near you.
// The voice page tells this file who is near ('ov-near') and when you leave voice; radio-air.js makes the sound.
(() => { const API = window.OV_VOICE_API; if (!API || !window.OvAir) return;
  const chans = new Map(), LINES = new Map(); let net = null, idle = 0;   // channel -> { gain, air, seen }; transmission -> its channel
  const level = (d, range) => d >= range ? 0 : 0.75 * Math.pow(1 - d / range, 1.3) + 0.05;   // loud right next to them, gone at the edge of earshot
  const near = () => net?.send({ t: 'near', ch: [...chans.keys()] });
  // sounds like a small speaker: the telephone band, then the volume for how far away it is
  const open = (ch, A) => { const ac = A.ac, C = { seen: Date.now(), gain: ac.createGain(), air: null, wait: [] }, hp = ac.createBiquadFilter(), lp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 350; lp.type = 'lowpass'; lp.frequency.value = 3000; C.gain.gain.value = 0; hp.connect(lp).connect(C.gain).connect(A.master); chans.set(ch, C);
    OvAir.player(ac).then(p => { if (chans.get(ch) !== C) return; C.air = p; p.node.connect(hp); for (const f of C.wait.splice(0)) f(p); }).catch(e => console.warn('overheard radio', e)); return C; };
  const on = (n, f) => { const C = chans.get(LINES.get(n)); if (C) C.air ? f(C.air) : C.wait.length < 200 && C.wait.push(f); };
  const dial = () => { net ||= OvAir.link(API + '/radio/live?hear=1', { open: near, down: () => { for (const n of LINES.keys()) on(n, p => p.off(n)); LINES.clear(); }, data: b => { const n = new Uint8Array(b)[0]; on(n, p => p.packet(b)); },
    msg: j => { if (j.t === 'on') { LINES.set(j.n, j.ch); on(j.n, p => p.on({ n: j.n, desk: j.kind === 'desk', keep: !!j.emg, rank: j.emg ? 3 : j.kind === 'desk' ? 2 : 1, tones: j.tones || [] })); } else if (j.t === 'off') { on(j.n, p => p.off(j.n, j.cut)); LINES.delete(j.n); } } }); };
  const close = ch => { const C = chans.get(ch); if (!C) return; chans.delete(ch); try { C.air?.node.disconnect(); C.gain.disconnect(); } catch (e) {} for (const [n, c] of LINES) if (c === ch) LINES.delete(n); };
  const hush = () => { for (const ch of [...chans.keys()]) close(ch); net?.end(); net = null; };

  addEventListener('ov-near', e => { const n = e.detail || {}, A = window.ovVoiceAudio && window.ovVoiceAudio(); if (!A || !A.ac || !A.master) return;
    const want = new Map((n.radio || []).map(x => [x.ch, x.d])), range = n.range || 90; let same = true;
    for (const [ch, d] of want) { if (!chans.has(ch)) { open(ch, A); same = false; } const C = chans.get(ch); C.seen = Date.now(); C.gain.gain.setTargetAtTime(level(d, range), A.ac.currentTime, 0.25); }
    for (const [ch, C] of chans) if (!want.has(ch)) { C.gain.gain.setTargetAtTime(0, A.ac.currentTime, 0.3); if (Date.now() - C.seen > 6000) { close(ch); same = false; } }   // a grace period so stepping along the edge doesn't keep reconnecting
    if (chans.size) { idle = 0; if (!net) dial(); else if (!same) near(); } else if (net && ++idle > 20) { net.end(); net = null; } });
  addEventListener('ov-voice-leave', hush); addEventListener('pagehide', hush);
})();
