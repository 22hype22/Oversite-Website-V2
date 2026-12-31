// What dispatch says over the radio when a call comes in, in the voice the server's own Dispatch bot speaks with (picked on its
// Dispatcher block on oversite.shop, whose cad-listen function makes the sound). The words are put together here from the call on
// file, so nobody can make the voice say something of their own, and everyone who hears a call shares one recording of it.
//
// A new call goes out the way a real dispatch does: the units, what it is, where, what the caller reports, hazards on file for that
// place, the talkgroup, and the time. Only what is on the call is said. What nobody has said yet is called unknown, never made up.
import { rude } from './clean.mjs';
import * as callhist from './callhist.mjs';
import * as premises from './premises.mjs';
const NATO = Object.fromEntries('Alpha Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliet Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ').map(w => [w[0].toLowerCase(), w]));
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '0 0 twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const num = s => { const n = +s; return s.length > 2 || (s.length > 1 && s[0] === '0') ? [...s].map(d => ONES[+d]).join(' ') : n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); };
// "LE 2L-20" is said "two Lima twenty", the way the bot says it: the team's short name in front is only for the screen
export const sayUnit = u => { const t = String(u || '').replace(/[^\w -]/g, '').trim().slice(0, 24).replace(/^[A-Z]{2,4} (?=\S*\d)/, ''); return t.replace(/[A-Za-z]+|\d+/g, w => /\d/.test(w) ? ` ${num(w)} ` : w.length < 3 ? ` ${[...w].map(c => NATO[c.toLowerCase()]).join(' ')} ` : ` ${w} `).replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim(); };
const tidy = t => { const s = String(t || '').replace(/\s*\((caller|dispatch) [^)]*\)\s*$/i, '').replace(/https?:\S+/g, '').replace(/[^\p{L}\p{N} .,'&-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 300); return rude(s) ? '' : s; };
// callsigns the way a fire department says them: "FD E-12" is Engine 12
const RIG = { e: 'Engine', eng: 'Engine', l: 'Ladder', lad: 'Ladder', t: 'Truck', trk: 'Truck', tk: 'Truck', q: 'Quint', b: 'Battalion', bc: 'Battalion', bat: 'Battalion', m: 'Medic', med: 'Medic', a: 'Ambulance', amb: 'Ambulance', r: 'Rescue', res: 'Rescue', sq: 'Squad', br: 'Brush', u: 'Utility', ch: 'Chief' };
export const unitSaid = (u, dept) => { const m = dept === 'fd' && /^(?:[A-Z]{2,4} )?([A-Za-z]{1,3})[- ]?(\d{1,4})$/.exec(String(u || '').trim()), r = m && RIG[m[1].toLowerCase()]; return r ? `${r} ${num(m[2])}` : sayUnit(u); };
const and = L => L.length < 2 ? L[0] || '' : `${L.slice(0, -1).join(', ')} and ${L.at(-1)}`;
const ROAD = { st: 'Street', rd: 'Road', ave: 'Avenue', av: 'Avenue', dr: 'Drive', ln: 'Lane', blvd: 'Boulevard', hwy: 'Highway', pkwy: 'Parkway', ct: 'Court', pl: 'Place', rt: 'Route', rte: 'Route' };
const place = w => { const s = tidy(w).replace(/(?<=\w )(st|rd|ave?|dr|ln|blvd|hwy|pkwy|ct|pl|rte?)\b\.?(?=,|$| and | near )/gi, m => ROAD[m.replace('.', '').toLowerCase()]).replace(/\b(postal|unit|route|highway|channel) (\d+)/gi, (m, p, d) => `${p} ${num(d)}`).replace(/\b(\d{1,2})(\d\d)\b/g, (m, a, b) => b === '00' ? `${num(a)} hundred` : `${num(a)} ${+b < 10 ? 'oh ' + num(String(+b)) : num(b)}`); return s; };
export const clock = (tz, t = Date.now()) => { const f = z => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: z }).format(t).split(':'); let a; try { a = f(tz || 'America/New_York'); } catch (e) { a = f('America/New_York'); }
  const [h, m] = a, H = h[0] === '0' ? 'zero ' + num(h[1]) : num(h); return m === '00' ? `${H} hundred` : `${H} ${m[0] === '0' ? 'zero ' + num(m[1]) : num(m)}`; };
const TEAM = { fd: 'Fire and EMS units', pd: 'All available law units', dot: 'DOT units' }, COMING = { fd: 'Fire and EMS', pd: 'Law enforcement', dot: 'DOT' };
// with no AI to read the caller's words, they are sorted by these
const MED = /\b(medical|unconscious|unresponsive|breathing|heart|chest pain|stroke|seizure|bleeding|injur|hurt|overdose|sick|ill|allergic|choking|fever|fainted|collapsed|pregnan|labou?r|burn(ed|t)?|sting|stung|fall|fell|broken (arm|leg|bone))/i;
const plain = (type, dept) => { const t = tidy(type).replace(/[.!]+$/, ''), long = t.split(' ').length > 5, crash = /\b(crash|collision|wreck|accident|mva)\b/i.test(t), fire = /\b(fire|smoke|flames|burning)\b/i.test(t), med = MED.test(t) && !fire;
  const what = !long && t ? t.toLowerCase() : crash ? 'vehicle collision' : fire ? 'reported fire' : med ? 'medical emergency' : { fd: 'fire and EMS call', pd: 'police call', dot: 'roadway call' }[dept];
  return { type: what, report: long ? `Caller reports, ${t}.` : 'Caller gave no further details.', unknown: crash ? 'Injuries unknown.' : fire ? 'Occupancy unknown.' : med ? 'Patient condition unknown.' : dept === 'pd' ? 'Suspect information unknown.' : dept === 'dot' ? 'Lane blockage unknown.' : '', medical: med }; };
const dot = t => t && (/[.?]$/.test(t) ? t : t + '.'), art = t => /^(a|an|the|multiple|several|two|three|possible) /i.test(t) || /s$/.test(t) && !/(ss|us|is)$/.test(t) ? t : `${/^[aeiou]/i.test(t) ? 'an' : 'a'} ${t}`;
/** the call as dispatch reads it out: b is what the caller's words came to, x is { units, hazards, group, also, time } */
export const words = (kind, dept, call, x = {}, b = plain(call.type, dept)) => { const units = and((x.units || []).map(u => unitSaid(u, dept)).filter(Boolean)), u = units || '';
  if (kind === 'copy') return u ? `${u}, copy, en route. ${x.time}.` : ''; if (kind === 'scene') return u ? `Copy, ${u} on scene, ${x.time}.` : '';
  if (kind === 'note') return x.note ? `All responding units, additional information. ${dot(place(x.note))}` : ''; if (kind === 'also') return x.also ? `All responding units, be advised, ${COMING[x.also].replace(/^[LF]/, m => m.toLowerCase())} is en route to your location.` : '';
  const at = place(call.where);
  return [`${u || TEAM[dept]}, respond to ${art(b.type)}${at ? ` at ${at}` : ''}.`, dot(b.report), dot(b.unknown), x.hazards ? `Be advised, information on file for this location. ${dot(x.hazards)}` : '', x.also ? `${COMING[x.also]} is also responding.` : '', `Respond on ${x.group}.`, `Time out, ${x.time}.`].filter(Boolean).join(' '); };

const URL_ = process.env.OVERSITE_LISTEN_URL || 'https://kqhyjxtylvigrezlxzpl.supabase.co/functions/v1/cad-listen', KEPT = new Map(), DAY = new Map(), READ = new Map();
const ask = async (body, ms) => { const secret = process.env.CAD_LINK_SECRET || ''; if (!secret) return null; try { const r = await fetch(URL_, { method: 'POST', signal: AbortSignal.timeout(ms), headers: { 'content-type': 'application/json', 'x-cad-link-secret': secret }, body: JSON.stringify(body) }), d = await r.json().catch(() => ({})); if (!r.ok) { console.log(`radio voice: ${r.status} ${d.error || ''}`); return null; } return d; } catch (e) { console.log('radio voice:', e.message); return null; } };
const make = async (slug, dept, text) => { const d = await ask({ do: 'say', text, slug, dept }, 15000); return d?.audio ? Buffer.from(d.audio, 'base64') : null; };
// the caller's own words turned into how a dispatcher puts them ("my house is on fire" is a reported structure fire), once for each call
const brief = (id, dept, type) => { const k = `${id}:${dept}`; if (READ.has(k)) return READ.get(k); if (READ.size > 500) READ.delete(READ.keys().next().value); const base = plain(type, dept);
  const p = ask({ do: 'brief', text: tidy(type), dept }, 5000).then(d => { const C = v => tidy(v).slice(0, 260), t = C(d?.type).replace(/[.]+$/, ''), r = C(d?.report); return t && r ? { type: t, report: r, unknown: C(d?.unknown), medical: !!d.medical } : base; }); READ.set(k, p); return p; };
const inside = (n, x, z) => { if (!n.area) return Math.hypot(n.x - x, n.z - z) <= n.radius; let on = false; for (let i = 0, j = n.area.length - 1; i < n.area.length; j = i++) { const [a, b] = n.area[i], [e, f] = n.area[j]; if ((b > z) !== (f > z) && x < (e - a) * (z - b) / (f - b) + a) on = !on; } return on; };
const hazardsAt = (c, dept, call, off) => { if (!Number.isFinite(call.x) || !Number.isFinite(call.y)) return ''; const L = premises.list(c, dept === 'fd' ? ['fd', 'all'] : dept === 'pd' ? ['pd', 'all'] : ['all']).filter(n => n.kind === 'hazard' && inside(n, call.x + off[0], call.y + off[1])); return L.slice(0, 2).map(n => dot(`${tidy(n.title)}${n.body ? ', ' + tidy(n.body.split(/\n|(?<=\.) /)[0]) : ''}`)).join(' '); };
/** the recording for one thing dispatch says, or null when there is no voice to be had (then the radio only plays the tones).
 *  live is what the server knows right now: { state, near(call, dept), busy(dept), off, tz } */
export const line = async (c, { kind, dept, key, unit, also }, live) => { if (!['new', 'sent', 'copy', 'scene', 'note', 'also'].includes(kind) || !['pd', 'fd', 'dot'].includes(dept)) return null; const call = callhist.get(c.id, String(key || '')); if (!call || Date.now() - call.received > 3 * 3600000) return null;
  const st = live.state || {}, on = [st.unit && { name: st.unit, dept: st.dept }, ...(st.more || [])].filter(Boolean), mine = on.filter(m => !m.dept || m.dept === dept).map(m => m.name), others = ['fd', 'pd', 'dot'].filter(d => d !== dept && on.some(m => m.dept === d));
  if (['copy', 'scene', 'sent'].includes(kind) && !on.some(m => m.name === unit)) return null; if (kind === 'also' && !others.includes(also)) return null;
  const n = kind === 'note' ? call.notes.filter(k => k.as === 'dispatch').at(-1) : null; if (kind === 'note' && (!n || Date.now() - n.at > 120000 || /^Report filed/i.test(n.text))) return null;
  // the first to hear it decides the words, and everyone after gets the same recording
  const id = `${c.id}:${dept}:${call.key}:${kind}:${kind === 'note' ? n.at : kind === 'also' ? also : kind === 'new' ? '' : kind === 'sent' ? mine.join() : unit}`, had = KEPT.get(id); if (had && (had.ok !== false || Date.now() - had.at < 30000)) return had.p;
  const d = `${c.id}:${new Date().toISOString().slice(0, 10)}`, k = DAY.get(d) || 0; if (k >= 600) return null; if (DAY.size > 2000) DAY.clear(); DAY.set(d, k + 1);
  const e = { at: Date.now() }; KEPT.set(id, e); if (KEPT.size > 300) KEPT.delete(KEPT.keys().next().value);
  e.p = (async () => { const time = clock(live.tz); if (kind === 'copy' || kind === 'scene') return make(c.slug, dept, words(kind, dept, call, { units: [unit], time })); if (kind === 'note' || kind === 'also') { const t = words(kind, dept, call, { note: n && tidy(n.text) && n.text, also }); return t ? make(c.slug, dept, t) : null; }
    const b = await brief(call.key + c.id, dept, call.type), ops = Math.min(2, 1 + live.busy(dept)), group = dept === 'pd' ? 'Law Main' : dept === 'dot' ? 'DOT Operations' : b.medical ? 'EMS Main' : `Fire Operations ${num(String(ops))}`;
    return make(c.slug, dept, words(kind, dept, call, { units: mine.length ? mine : live.near(call, dept), hazards: hazardsAt(c, dept, call, live.off), also: others[0], group, time }, b)); })();
  const b = await e.p; if (!b) e.ok = false; return b; };
