// Dispatch's voice on the radio: what it says when a call comes in, how things are said out loud, and the sound itself, in the voice
// the server's own Dispatch bot speaks with (picked on its Dispatcher block on oversite.shop, whose cad-listen function makes it).
// Who it is said to, and when, is app/airdesk.mjs.
//
// A new call goes out the way a real dispatch does: the units, what it is, where, what the caller reports, hazards on file for that
// place, and the talkgroup. Only what is on the call is said. What nobody has said yet is called unknown, never made up.
import { rude } from './clean.mjs';
import * as premises from './premises.mjs';
import { encoder, SAMPLES } from './aircodec.mjs';
import { goesBy } from './radio.mjs';
const NATO = Object.fromEntries('Alpha Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliet Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ').map(w => [w[0].toLowerCase(), w]));
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '0 0 twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const num = s => { const n = +s; return s.length > 2 || (s.length > 1 && s[0] === '0') ? [...s].map(d => ONES[+d]).join(' ') : n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); };
// "LE 2L-20" is said "two Lima twenty", the way the bot says it: the team's short name in front is only for the screen. Someone with no
// callsign is called by the part of their name that can be said: xX_Sniper_Xx is Sniper
const nameSaid = n => n.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[\d_]+/g, ' ').split(/\s+/).filter(w => w.length > 2).join(' ') || n.replace(/_/g, ' ');
export const sayUnit = u => { const as = goesBy(u); if (as?.name) return nameSaid(as.name); const t = (as?.call || String(u || '').trim().replace(/^[A-Z]{2,4} (?=\S*\d)/, '')).replace(/[^\w -]/g, '').trim().slice(0, 24); return t.replace(/[A-Za-z]+|\d+/g, w => /\d/.test(w) ? ` ${num(w)} ` : w.length < 3 ? ` ${[...w].map(c => NATO[c.toLowerCase()]).join(' ')} ` : ` ${w} `).replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim(); };
const tidy = t => { const s = String(t || '').replace(/\s*\((caller|dispatch) [^)]*\)\s*$/i, '').replace(/https?:\S+/g, '').replace(/[^\p{L}\p{N} .,'&-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 300); return rude(s) ? '' : s; };
// callsigns the way a fire department says them: "FD E-12" is Engine 12
const RIG = { e: 'Engine', eng: 'Engine', l: 'Ladder', lad: 'Ladder', t: 'Truck', trk: 'Truck', tk: 'Truck', q: 'Quint', b: 'Battalion', bc: 'Battalion', bat: 'Battalion', m: 'Medic', med: 'Medic', a: 'Ambulance', amb: 'Ambulance', r: 'Rescue', res: 'Rescue', sq: 'Squad', br: 'Brush', u: 'Utility', ch: 'Chief' };
export const unitSaid = (u, dept) => { const m = dept === 'fd' && /^(?:[A-Z]{2,4} )?([A-Za-z]{1,3})[- ]?(\d{1,4})$/.exec(goesBy(u)?.call || String(u || '').trim()), r = m && RIG[m[1].toLowerCase()]; return r ? `${r} ${num(m[2])}` : sayUnit(u); };
const and = L => L.length < 2 ? L[0] || '' : `${L.slice(0, -1).join(', ')} and ${L.at(-1)}`;
const ROAD = { st: 'Street', rd: 'Road', ave: 'Avenue', av: 'Avenue', dr: 'Drive', ln: 'Lane', blvd: 'Boulevard', hwy: 'Highway', pkwy: 'Parkway', ct: 'Court', pl: 'Place', rt: 'Route', rte: 'Route' };
const place = w => { const s = tidy(w).replace(/(?<=\w )(st|rd|ave?|dr|ln|blvd|hwy|pkwy|ct|pl|rte?)\b\.?(?=,|$| and | near )/gi, m => ROAD[m.replace('.', '').toLowerCase()]).replace(/\b(postal|unit|route|highway|channel) (\d+)/gi, (m, p, d) => `${p} ${num(d)}`).replace(/\b(\d{1,2})(\d\d)\b/g, (m, a, b) => b === '00' ? `${num(a)} hundred` : `${num(a)} ${+b < 10 ? 'oh ' + num(String(+b)) : num(b)}`); return s; };
const said = (h, m) => { const H = h[0] === '0' ? 'zero ' + num(h[1]) : num(h); return m === '00' ? `${H} hundred` : `${H} ${m[0] === '0' ? 'zero ' + num(m[1]) : num(m)}`; };
/** the time where the server is, 14:05 */
export const hhmm = (tz, t = Date.now()) => { const f = z => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: z }).format(t); try { return f(tz || 'America/New_York'); } catch (e) { return f('America/New_York'); } };
const TEAM = { fd: 'Fire and EMS units', pd: 'All available law units', dot: 'DOT units' }, COMING = { fd: 'Fire and EMS', pd: 'Law enforcement', dot: 'DOT' };
// with no AI to read the caller's words, they are sorted by these
const MED = /\b(medical|unconscious|unresponsive|breathing|heart|chest pain|stroke|seizure|bleeding|injur|hurt|overdose|sick|ill|allergic|choking|fever|fainted|collapsed|pregnan|labou?r|burn(ed|t)?|sting|stung|fall|fell|broken (arm|leg|bone))/i;
const plain = (type, dept) => { const t = tidy(type).replace(/[.!]+$/, ''), long = t.split(' ').length > 5, crash = /\b(crash|collision|wreck|accident|mva)\b/i.test(t), fire = /\b(fire|smoke|flames|burning)\b/i.test(t), med = MED.test(t) && !fire;
  const what = !long && t ? t.toLowerCase() : crash ? 'vehicle collision' : fire ? 'reported fire' : med ? 'medical emergency' : { fd: 'fire and EMS call', pd: 'police call', dot: 'roadway call' }[dept];
  return { type: what, report: long ? `Caller reports, ${t}.` : 'Caller gave no further details.', unknown: crash ? 'Injuries unknown.' : fire ? 'Occupancy unknown.' : med ? 'Patient condition unknown.' : dept === 'pd' ? 'Suspect information unknown.' : dept === 'dot' ? 'Lane blockage unknown.' : '', medical: med }; };
const dot = t => t && (/[.?]$/.test(t) ? t : t + '.'), art = t => /^(a|an|the|multiple|several|two|three|possible) /i.test(t) || /s$/.test(t) && !/(ss|us|is)$/.test(t) ? t : `${/^[aeiou]/i.test(t) ? 'an' : 'a'} ${t}`;
/** the call as dispatch reads it out: b is what the caller's words came to, x is { units, hazards, group, also } */
export const words = (kind, dept, call, x = {}, b = plain(call.type, dept)) => { const units = and((x.units || []).map(u => unitSaid(u, dept)).filter(Boolean)), u = units || '';
  if (kind === 'copy') return u ? `${u}, copy, en route.` : ''; if (kind === 'scene') return u ? `Copy, ${u} on scene.` : '';
  if (kind === 'note') return x.note ? `All responding units, additional information. ${dot(place(x.note))}` : ''; if (kind === 'also') return x.also ? `All responding units, be advised, ${COMING[x.also].replace(/^[LF]/, m => m.toLowerCase())} is en route to your location.` : '';
  const at = place(call.where);
  return [`${u || TEAM[dept]}, respond to ${art(b.type)}${at ? ` at ${at}` : ''}.`, dot(b.report), dot(b.unknown), x.hazards ? `Be advised, information on file for this location. ${dot(x.hazards)}` : '', x.also ? `${COMING[x.also]} is also responding.` : '', `Respond on ${x.group}.`].filter(Boolean).join(' '); };

const URL_ = process.env.OVERSITE_LISTEN_URL || 'https://kqhyjxtylvigrezlxzpl.supabase.co/functions/v1/cad-listen', KEPT = new Map(), READ = new Map();
export const ask = async (body, ms) => { const secret = process.env.CAD_LINK_SECRET || ''; if (!secret) return null; try { const r = await fetch(URL_, { method: 'POST', signal: AbortSignal.timeout(ms), headers: { 'content-type': 'application/json', 'x-cad-link-secret': secret }, body: JSON.stringify(body) }), d = await r.json().catch(() => ({})); if (!r.ok) { console.log(`radio voice: ${r.status} ${d.error || ''}`); return null; } return d; } catch (e) { console.log('radio voice:', e.message); return null; } };
// the caller's own words turned into how a dispatcher puts them ("my house is on fire" is a reported structure fire), once for each call
const brief = (id, dept, type) => { const k = `${id}:${dept}`; if (READ.has(k)) return READ.get(k); if (READ.size > 500) READ.delete(READ.keys().next().value); const base = plain(type, dept);
  const p = ask({ do: 'brief', text: tidy(type), dept }, 5000).then(d => { const C = v => tidy(v).slice(0, 260), t = C(d?.type).replace(/[.]+$/, ''), r = C(d?.report); return t && r ? { type: t, report: r, unknown: C(d?.unknown), medical: !!d.medical } : base; }); READ.set(k, p); return p; };
const inside = (n, x, z) => { if (!n.area) return Math.hypot(n.x - x, n.z - z) <= n.radius; let on = false; for (let i = 0, j = n.area.length - 1; i < n.area.length; j = i++) { const [a, b] = n.area[i], [e, f] = n.area[j]; if ((b > z) !== (f > z) && x < (e - a) * (z - b) / (f - b) + a) on = !on; } return on; };
const hazardsAt = (c, dept, call, off) => { if (!Number.isFinite(call.x) || !Number.isFinite(call.y)) return ''; const L = premises.list(c, dept === 'fd' ? ['fd', 'all'] : dept === 'pd' ? ['pd', 'all'] : ['all']).filter(n => n.kind === 'hazard' && inside(n, call.x + off[0], call.y + off[1])); return L.slice(0, 2).map(n => dot(`${tidy(n.title)}${n.body ? ', ' + tidy(n.body.split(/\n|(?<=\.) /)[0]) : ''}`)).join(' '); };
/** a new call, or one units were sent to, as dispatch reads it out. live is what the server knows right now: { near(call, dept),
 *  busy(dept), off }; mine are the units on it, also another department on it, again when it was read out moments ago */
export const callWords = async (c, dept, call, live, { mine = [], also = '', again } = {}) => { let b = await brief(call.key + c.id, dept, call.type); const at = place(call.where), from = /\(dispatch (?:for )?(\S*\d\S*)\)\s*$/.exec(call.type)?.[1];
  // a unit asked for this over the radio, nobody called it in
  if (from) { const who = sayUnit(from); b = { ...b, unknown: '', report: /^Caller reports/i.test(b.report) ? b.report.replace(/^Caller reports,?/i, `${who} advises`) : `Requested by ${who}.` }; }
  if (again) return `${and(mine.map(u => unitSaid(u, dept)))}, respond to that ${b.type.replace(/^reported /, '')}${at ? ` at ${at}` : ''}.`;
  const ops = Math.min(2, 1 + live.busy(dept)), group = dept === 'pd' ? 'Law Main' : dept === 'dot' ? 'DOT Operations' : b.medical ? 'EMS Main' : `Fire Operations ${num(String(ops))}`;
  return words('new', dept, call, { units: mine.length ? mine : live.near(call, dept), hazards: hazardsAt(c, dept, call, live.off), also, group }, b); };

// what is written the way it's read (2L-20, 14:05, 10-8, ABC123, Postal 205) said the way it's spoken. units are the callsigns in play
const spell = w => [...w].map(ch => /\d/.test(ch) ? ONES[+ch] : NATO[ch.toLowerCase()] || ch).join(' '), esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const aloud = (text, units = []) => { let t = String(text || '').replace(/[\u2013\u2014]/g, ', ').replace(/\s+/g, ' ').trim(); for (const [u, dept] of [...units].sort((a, b) => b[0].length - a[0].length)) t = t.replace(new RegExp(`(?<![\\w-])(?:[A-Z]{2,4} )?(?:${esc(u)}|${esc(u.toUpperCase())}|${esc(u.toLowerCase())})(?![\\w-])`, 'g'), () => unitSaid(u, dept));
  t = t.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (m, h, n) => said(h.padStart(2, '0'), n)).replace(/\b10-(\d{1,2})\b/g, (m, n) => `ten ${num(String(+n))}`).replace(/\b(?:\d{1,2}[A-Z]{1,3}|[A-Z]{1,3})-?\d{1,4}\b(?![\w-])/g, m => /-|^\d/.test(m) ? sayUnit(m) : m).replace(/\b(?=[A-Z]*\d)(?=\d*[A-Z])[A-Z\d]{4,8}\b/g, spell);
  return t.split(/(?<=[.?!])\s+/).map(x => { const end = /[?]$/.test(x) ? '?' : '.', y = place(x.replace(/[.?!]+$/, '')); return y ? y + end : ''; }).filter(Boolean).join(' '); };

/** the voice stops too long at its full stops and commas: a pause keeps its first 0.1 s and a third of the rest, 0.3 s at the most, and
 *  the quiet before the first word goes. Takes the sound as it comes (Int16, 10 ms at a time), gives back what stays */
export const quicker = () => { const N = 160, TAIL = 5, held = []; let quiet = 0, kept = 0, begun = false; return f => { let e = 0; for (let i = 0; i < N; i++) { const v = f.readInt16LE(i * 2); e += v * v; }
  if (e / N > 180 * 180) { const out = [...held, f]; held.length = 0; quiet = kept = 0; begun = true; return out; }
  quiet++; held.push(f); if (held.length <= TAIL) return []; const old = held.shift(); if (begun && kept < 25 && (quiet - TAIL <= 10 || quiet % 3 === 0)) { kept++; return [old]; } return []; }; };

/** Say something: the words go to be made into sound, and every 40 ms of it goes to on(packet) as soon as it's there. Gives back how
 *  many packets there were: 0 when there is no voice to be had. Short lines that come back word for word are kept */
export const stats = { ok: 0, bad: 0, why: '' };
export const speak = async (slug, dept, text, on, first = 4000) => { const secret = process.env.CAD_LINK_SECRET || '', k = `${slug}:${dept}:${text}`, had = KEPT.get(k); if (had) { KEPT.delete(k); KEPT.set(k, had); for (const b of had) on(Buffer.from(b)); return had.length; } if (!secret || !text) return 0;
  const enc = encoder(), L = [], stop = new AbortController(), cut = quicker(); let raw = Buffer.alloc(0), left = Buffer.alloc(0), t = setTimeout(() => stop.abort(), first); const put = b => { const p = enc(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))); L.push(p); on(Buffer.from(p)); };
  try { const r = await fetch(URL_, { method: 'POST', signal: stop.signal, headers: { 'content-type': 'application/json', 'x-cad-link-secret': secret }, body: JSON.stringify({ do: 'air', text, slug, dept }) }); if (!r.ok) { stats.bad++; stats.why = `${r.status}`; console.log(`radio voice: ${r.status} ${(await r.text().catch(() => '')).slice(0, 120)}`); return 0; }
    for await (const d of r.body) { clearTimeout(t); t = setTimeout(() => stop.abort(), 6000); raw = raw.length ? Buffer.concat([raw, d]) : Buffer.from(d); const keep = [left]; let at = 0; for (; raw.length - at >= 320; at += 320) keep.push(...cut(raw.subarray(at, at + 320))); raw = Buffer.from(raw.subarray(at)); left = Buffer.concat(keep); while (left.length >= SAMPLES * 2) { put(left.subarray(0, SAMPLES * 2)); left = left.subarray(SAMPLES * 2); } }
    if (left.length > 200) put(Buffer.concat([left, Buffer.alloc(SAMPLES * 2 - left.length)])); } catch (e) { stats.why = e.name === 'AbortError' ? 'took too long' : e.message; console.log('radio voice:', stats.why); if (!L.length) stats.bad++; } finally { clearTimeout(t); }
  if (L.length) stats.ok++; if (L.length && L.length < 1200) { KEPT.set(k, L); if (KEPT.size > 120) KEPT.delete(KEPT.keys().next().value); } return L.length; };
