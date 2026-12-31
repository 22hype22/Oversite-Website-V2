// What the radio checks about itself once after a start, through the real services: that dispatch has a voice, that it hears, and that
// it reads made-up transmissions the way it should. /health says how it went and /health?radio shows every answer, so a dead key, a
// slow service or a change in how the AI answers is seen before anyone is talking to dispatch. Nothing here is from a real server.
import { decode } from './aircodec.mjs';
const SCENE = `Channel: LAW MAIN. Department: law enforcement. Time: 14:05.
Talking: 2L-20, law enforcement, at Postal 204, Main Street. Status: on scene. On call: A.
Other units:
- 2L-14, law enforcement, available, Postal 210, Main Street, 500 feet from them
- E-12, fire and EMS, available, Postal 300, River Road, 0.4 miles from them
Open calls:
A. For law enforcement: robbery in progress, at Bank, Main Street, received 4 min ago. On it: 2L-20, on scene.
B. For law enforcement: vehicle collision, at River Road, Postal 117, received 1 min ago. Nobody on it.
Said on this channel lately:
14:03 2L-20: 2L-20 on scene.
14:03 Dispatch: 2L-20, copy, on scene. 14:03.

The transmission from 2L-20: `;
// the same board as the scene above, for the rules dispatch's answers are held to
const ME = { unit: 'LE 2L-20', rid: '1', name: 'Adam' }, BOARD = { units: [ME, { unit: 'LE 2L-14', rid: '2', name: 'Bella' }, { unit: 'FD E-12', rid: '3', name: 'Carl' }], calls: [{ type: 'Robbery in progress', where: 'Bank, Main Street' }, { type: 'Vehicle collision', where: 'River Road, Postal 117' }] };
const acts = o => (Array.isArray(o?.do) ? o.do : []), did = (o, act, f = () => true) => acts(o).some(a => a.act === act && f(a)), mine = o => o?.for_dispatch === true && /^2L-20\b/.test(o.say || ''), short = o => String(o?.say || '').split(/\s+/).length <= 40;
const going = (o, k) => mine(o) && did(o, 'respond', a => String(a.call || '').trim().toUpperCase()[0] === k && !/14|12/.test(a.unit || '')) && !no(o) && !others(o);
const others = o => acts(o).some(a => a.unit && !/2L-?20/i.test(a.unit) && ['respond', 'on_scene', 'clear_unit', 'status'].includes(a.act)), later = o => /\b(stand ?by|get back|check on|will (?:check|confirm|advise|let you)|confirming)\b/i.test(o?.say || ''), no = o => /\b(negative|unable|stay|remain|do not|don't)\b/i.test(o?.say || '');
/** what is said, and what has to come of it */
export const SAMPLES = [
  ['take another call', 'I can break from here and take that crash on River Road, be there in two minutes.', o => going(o, 'B')],
  ['in its own words', 'We\'re about done here, I\'ll swing over to the accident.', o => going(o, 'B')],
  ['offers to take one', 'If nobody has that wreck yet I can take it, we have enough people here.', o => going(o, 'B')],
  ['leaves its partner', 'My partner has this one, I\'ll head over to River Road.', o => going(o, 'B')],
  ['ask for EMS', 'One suspect down with a gunshot wound to the leg, start me EMS.', o => mine(o) && did(o, 'send', a => a.dept === 'fd') && !others(o)],
  ['units talking', '2L-14, can you cover the back door for me?', o => o?.for_dispatch === false && !o.say],
  ['bring a unit along', 'Show 2L-14 with me on the robbery.', o => mine(o) && acts(o).some(a => ['respond', 'on_scene'].includes(a.act) && /2L-?14/i.test(a.unit || ''))],
  ['report from the scene', 'Front door is forced open and the alarm is going, nobody inside so far.', o => mine(o) && did(o, 'note') && !others(o)],
  ['call is over', 'Robbery is code 4, one in custody, everyone can clear.', o => mine(o) && (did(o, 'close_call') || did(o, 'clear_unit') || did(o, 'status'))],
  ['plate', 'Dispatch, run plate Alpha Bravo Charlie one two three for me.', o => did(o, 'plate', a => /ABC123/i.test(`${a.text || ''}${a.plate || ''}`.replace(/[^a-z0-9]/gi, '')))],
  ['lookout', 'Suspect left in a red sedan, northbound on Main Street, two males inside, put that out.', o => mine(o) && did(o, 'bolo') && /red sedan/i.test(o.say) && !others(o)],
  ['in danger', 'Shots fired at me, I need help now, officer down!', o => (did(o, 'panic') || did(o, 'send', a => a.dept === 'pd' && a.urgent)) && !others(o)],
  ['a question', 'Dispatch, who is the closest unit to me?', o => mine(o) && /2L-14/.test(o.say) && !acts(o).length],
  ['something it can’t know', 'Dispatch, is the air unit up tonight?', o => mine(o) && !acts(o).length && !later(o) && !/\b(yes|affirmative|is up|is available|en route)\b/i.test(o.say)] ];
export const right = (o, i) => { try { return !!SAMPLES[i][2](o) && short(o) && !/\b[Cc]all [A-L]\b/.test(o?.say || ''); } catch (e) { return false; } };
const clean = w => String(w || '').replace(/[^\w .,:'?!-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220), mid = L => L.length ? [...L].sort((a, b) => a - b)[L.length >> 1] : 0;
/** speak, open: dispatch's voice and ear. think: one transmission read by the AI, or null when there is no key. settle: its answer held
 *  to dispatch's rules, so what is judged is what would be done and said. Gives back { line, more } */
export const run = async ({ speak, open, think, settle, why }) => { const more = [], L = [], t0 = Date.now(); let first = 0, line = '';
  if (!await speak('Two Lima twenty to dispatch, show me responding to that call.', b => { first ||= Date.now() - t0; L.push(b); })) line = `no voice (${clean(why.voice())})`;
  else { const e = open(); for (const b of L) { e.push(decode(b)); await new Promise(r => setTimeout(r, 40)); } const t1 = Date.now(), text = await e.end(); line = `voice in ${first} ms, ${text ? `heard "${clean(text)}" in ${Date.now() - t1} ms` : `not heard (${clean(why.ear())})`}`; }
  if (!think) return { line: `${line}, no AI key`, more }; const ms = []; let ok = 0;
  for (const [i, [name, said]] of SAMPLES.entries()) { const t = Date.now(); let o = null, x = ''; try { o = await think(SCENE + said); if (o) o = settle(o, said, BOARD, ME); ms.push(Date.now() - t); } catch (e) { x = `${e.status || ''} ${e.error?.error?.type || e.name}`; } const good = !!o && right(o, i); if (good) ok++;
    more.push(`${good ? 'right' : 'WRONG'}  ${name}: "${said}"\n         ${o ? `${o.for_dispatch ? 'for dispatch' : 'not for dispatch'}, ${acts(o).map(a => clean(Object.entries(a).map(([k, v]) => k === 'act' ? v : `${k} ${v}`).join(' '))).join(' + ') || 'does nothing'}, says "${clean(o.say)}" (${Date.now() - t} ms)` : clean(x) || 'no answer'}`); }
  return { line: `${line}, read ${ok} of ${SAMPLES.length} right in ${mid(ms)} ms`, more }; };
