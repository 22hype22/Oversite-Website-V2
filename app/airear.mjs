// Dispatch's ears on the radio: one transmission turned into words while it is still being said (ElevenLabs, over a WebSocket opened
// with a single-use pass from oversite.shop's cad-listen, so this server never holds the key). By the time the talk button is let go
// nearly all of it has been heard, and the words are back a moment later. Nothing is kept: the sound is dropped once it's words.
import { ask } from './airvoice.mjs';
import { RATE } from './aircodec.mjs';
const AT = process.env.LISTEN_WS_URL || 'wss://api.elevenlabs.io/v1/speech-to-text/realtime', WAIT = 1900, FRESH = 13 * 60000;
const passes = []; let asking = null, terms = true, fails = 0, rest = 0; export const stats = { ok: 0, bad: 0, why: '' };
const more = () => asking ||= ask({ do: 'radio' }, 7000).then(d => { asking = null; if (d?.token) passes.push({ token: d.token, at: Date.now() }); return !!d?.token; });
const fresh = () => { while (passes.length && Date.now() - passes[0].at > FRESH) passes.shift(); return passes.length; };
/** have a pass ready before anyone talks: a pass is good for one transmission, for a quarter of an hour */
export const warm = () => { if (Date.now() > rest && !fresh()) more(); };
const pass = async () => { if (!fresh()) await more(); const p = passes.shift(); if (p) setTimeout(warm, 50); return p?.token || ''; };
/** false while dispatch can't hear (three failures in a row rest it for two minutes) */
export const ready = () => Date.now() > rest;

/** Listen to one transmission. push(640 samples) as it comes in; end() gives back a promise of the words (null when it couldn't be
 *  heard, '' when nothing was said); drop() forgets it. words is what to expect: callsigns, streets, codes */
export const open = words => { const all = []; let w = null, sent = 0, over = false, ended = false, told = false, part = '', timer = 0, give; const out = new Promise(r => { give = r; });
  const done = (t, worked) => { if (over) return; over = true; clearTimeout(timer); try { w?.close(); } catch (e) {} all.length = 0; if (worked === true) { stats.ok++; fails = 0; } else if (worked === false) { stats.bad++; if (++fails >= 3) { fails = 0; rest = Date.now() + 120000; console.log('radio ear: resting for two minutes after three failures'); } } give(t); };
  const put = (b, commit) => w.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: b, commit, sample_rate: RATE }));
  // sent three packets (an eighth of a second) at a time while they talk, and the rest at once when they let go
  const flush = () => { if (over || w?.readyState !== 1) return; while (all.length - sent >= 3 || (ended && sent < all.length)) { const L = all.slice(sent, sent + 25), b = Buffer.concat(L.map(p => Buffer.from(p.buffer, p.byteOffset, p.byteLength))); sent += L.length; put(b.toString('base64'), false); }
    if (ended && !told) { told = true; put('', true); } };
  const start = async use => { const k = await pass(); if (over) return; if (!k) { stats.why = 'no pass'; return done(null, false); } const u = new URL(AT), q = u.searchParams; for (const [a, b] of [['model_id', 'scribe_v2_realtime'], ['token', k], ['audio_format', `pcm_${RATE}`], ['commit_strategy', 'manual'], ['language_code', 'en']]) q.set(a, b); if (use) for (const t of words) q.append('keyterms', t);
    let why = ''; const s = w = new WebSocket(u), again = () => { if (over || s !== w) return; stats.why = why; if (use) { terms = false; console.log('radio ear: no key terms from now on,', why.slice(0, 160)); w = null; sent = 0; told = false; return start(false).catch(() => done(null, false)); } if (why) console.log('radio ear:', why.slice(0, 160)); done(part || null, !!part); };
    s.onopen = flush; s.onerror = () => {}; s.onclose = e => { why ||= e.reason || (e.code === 1000 ? '' : `closed ${e.code}`); if (!over && why) stats.why = why; /invalid_request|keyterm|param|closed 1008/i.test(why) ? again() : (why && console.log('radio ear:', why.slice(0, 160)), done(part || null, !!part)); };
    s.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } const t = String(m.message_type || ''); if (t === 'partial_transcript') part = String(m.text || '').trim() || part; else if (t.startsWith('committed_transcript')) { if (ended) done(String(m.text || part).trim(), true); } else if (/error|exceeded|limited|overflow|exhausted|throttled|invalid|insufficient/.test(t)) { why = stats.why = `${t} ${m.error || m.message || ''}`; if (/insufficient/.test(t)) return done(part, true); if (/invalid|input/.test(t)) again(); else { console.log('radio ear:', why.slice(0, 160)); done(part || null, !!part); } } }; };
  start(terms && words.length > 0).catch(e => { console.log('radio ear:', e.message); done(null, false); });
  return { push: pcm => { if (over || ended || all.length > 1600) return; all.push(pcm); flush(); }, drop: () => done(null),
    end: () => { if (!ended) { ended = true; flush(); timer = setTimeout(() => { stats.why = part ? 'slow, used what it had' : 'no answer in time'; done(part || null, !!part); }, WAIT + (w?.readyState === 1 ? 0 : 1500)); } return out; } }; };
