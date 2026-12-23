// Calls that are one incident: the same team, seconds apart, at the same place, in much the same words (two alarms
// from one robbery, three people ringing about one crash). The later ones are folded into the first, which says how
// many it stands for, so the board, the MDTs and the bots get one call to work instead of one each.
const STOP = new Set(['a', 'an', 'the', 'at', 'in', 'on', 'of', 'to', 'is', 'are', 'and', 'there', 'has', 'have', 'been', 'being', 'someone', 'somebody', 'please', 'help', 'need', 'needs', 'i', 'im', 'my', 'we', 'he', 'she', 'they', 'it', 'by', 'near', 'just', 'got', 'get', 'now', 'here']);
const stem = w => (w.length > 4 ? w.replace(/ies$/, 'y').replace(/s$/, '') : w);
const words = s => new Set(String(s || '').toLowerCase().replace(/\((caller|dispatch) [^)]*\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(stem).filter(w => !STOP.has(w)));
const place = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const NEAR = 300;   // studs: about one block
/** much the same words: most of the shorter description is in the longer one */
export const similar = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return A.size === B.size;
  let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size) >= 0.6; };
/** the same place: within a block of each other on the map, or the game gave both the same location */
export const near = (a, b) => { const p = a.Position, q = b.Position;
  if (Array.isArray(p) && Array.isArray(q) && p.length >= 2 && q.length >= 2 && Math.hypot(p[0] - q[0], p[1] - q[1]) <= NEAR) return true;
  const x = place(a.PositionDescriptor); return !!x && x === place(b.PositionDescriptor); };

/**
 * The game's answer with linked calls folded into the first of each set.
 * sec: how long after the last call of a set another still joins it. cleared: call keys already cleared (never linked
 * to, so a new call after a clear is a new call). Returns { body, links: first call's key -> the keys folded into it }.
 */
export const fold = (body, { sec = 60, cleared = {}, keyOf }) => { const none = { body, links: {} }; let j; try { j = JSON.parse(body); } catch (e) { return none; }
  const L = j && j.EmergencyCalls; if (!Array.isArray(L) || L.length < 2) return none;
  const order = L.map((c, i) => ({ c, i, k: keyOf(c), t: +c.StartedAt || 0, team: String(c.Team || '') })).sort((a, b) => a.t - b.t || a.i - b.i);
  const sets = [], drop = new Set(), links = {}, last = {};
  for (const e of order) { if (!e.t || !e.k || cleared[e.k] || /\bPANIC\b/.test(e.c.Description || '')) continue;
    // a set stays open for `sec` after its newest call, and never longer than 10 minutes in all
    const g = sets.find(g => g.team === e.team && e.t - g.last <= sec && e.t - g.first <= 600 && g.calls.some(m => near(m, e.c) && similar(m.Description, e.c.Description)));
    if (!g) { sets.push({ k: e.k, team: e.team, first: e.t, last: e.t, calls: [e.c] }); continue; }
    g.calls.push(e.c); g.last = e.t; drop.add(e.i); (links[g.k] = links[g.k] || []).push(e.k); last[g.k] = e.t; }
  if (!drop.size) return none;
  j.EmergencyCalls = L.filter((c, i) => !drop.has(i)).map(c => { const k = keyOf(c); return links[k] ? { ...c, Linked: links[k].length, LinkedLast: last[k] } : c; });
  return { body: JSON.stringify(j), links }; };
