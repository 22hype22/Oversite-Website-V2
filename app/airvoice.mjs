// What dispatch says over the radio when a call comes in, in the voice the server's own Dispatch bot speaks with (picked on its
// Dispatcher block on oversite.shop, whose cad-listen function makes the sound). The words are put together here from the call on
// file, so nobody can make the voice say something of their own, and everyone who hears a call shares one recording of it.
import { rude } from './clean.mjs';
import * as callhist from './callhist.mjs';
const NATO = Object.fromEntries('Alpha Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliet Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ').map(w => [w[0].toLowerCase(), w]));
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '0 0 twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const num = s => { const n = +s; return s.length > 2 || (s.length > 1 && s[0] === '0') ? [...s].map(d => ONES[+d]).join(' ') : n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); };
// "LE 2L-20" is said "two Lima twenty", the way the bot says it: the team's short name in front is only for the screen
export const sayUnit = u => { const t = String(u || '').replace(/[^\w -]/g, '').trim().slice(0, 24).replace(/^[A-Z]{2,4} (?=\S*\d)/, ''); return t.replace(/[A-Za-z]+|\d+/g, w => /\d/.test(w) ? ` ${num(w)} ` : w.length < 3 ? ` ${[...w].map(c => NATO[c.toLowerCase()]).join(' ')} ` : ` ${w} `).replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim(); };
const tidy = t => { const s = String(t || '').replace(/\s*\((caller|dispatch) [^)]*\)\s*$/i, '').replace(/https?:\S+/g, '').replace(/[^\p{L}\p{N} .,'&-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 140); return rude(s) ? '' : s; };
export const words = (kind, dept, call, unit) => { const u = sayUnit(unit); if (kind === 'copy') return u ? `${u}, copy. En route.` : ''; const what = tidy(call.type) || 'Emergency call', at = tidy(call.where).replace(/\b(postal) (\d+)/gi, (m, p, d) => `${p} ${num(d)}`), t = `${what}${at ? ', ' + at : ''}.`;
  return kind === 'sent' && u ? `${u}, respond to ${t}` : `${{ fd: 'Fire and EMS', pd: 'All law units', dot: 'DOT units' }[dept]}, ${t}`; };

const URL_ = process.env.OVERSITE_LISTEN_URL || 'https://kqhyjxtylvigrezlxzpl.supabase.co/functions/v1/cad-listen', KEPT = new Map(), DAY = new Map();
const make = async (slug, dept, text) => { const secret = process.env.CAD_LINK_SECRET || ''; if (!secret) return null; try { const r = await fetch(URL_, { method: 'POST', signal: AbortSignal.timeout(12000), headers: { 'content-type': 'application/json', 'x-cad-link-secret': secret }, body: JSON.stringify({ do: 'say', text, slug, dept }) }), d = await r.json().catch(() => ({})); if (!r.ok || !d.audio) { console.log(`radio voice: ${r.status} ${d.error || ''}`); return null; } return Buffer.from(d.audio, 'base64'); } catch (e) { console.log('radio voice:', e.message); return null; } };
/** the recording for one call, or null when there is no voice to be had (then the radio only plays the tones) */
export const line = async (c, { kind, dept, key, unit }) => { if (!['new', 'sent', 'copy'].includes(kind) || !['pd', 'fd', 'dot'].includes(dept)) return null; const call = callhist.get(c.id, String(key || '')); if (!call || Date.now() - call.received > 3 * 3600000) return null;
  const text = words(kind, dept, call, unit); if (!text) return null; const id = `${c.id}:${dept}:${text}`, had = KEPT.get(id); if (had && (had.ok !== false || Date.now() - had.at < 30000)) return had.p;
  const d = `${c.id}:${new Date().toISOString().slice(0, 10)}`, n = DAY.get(d) || 0; if (n >= 600) return null; if (DAY.size > 2000) DAY.clear(); DAY.set(d, n + 1);
  const e = { at: Date.now(), p: make(c.slug, dept, text) }; KEPT.set(id, e); if (KEPT.size > 300) KEPT.delete(KEPT.keys().next().value); const b = await e.p; if (!b) e.ok = false; return b; };
