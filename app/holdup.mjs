// Finds what holds the server up. Everything here runs on one thread, so a database call or a timed job that takes a second stops
// every live map for that second. Anything over 250 ms is written to the log, and /health names the worst of the last hour.
// Imported before anything else, so it is in place before the first statement is made.
import { DatabaseSync, StatementSync } from 'node:sqlite';
const SLOW = 250, seen = [];
const note = (what, ms) => { seen.push({ what, ms: Math.round(ms), at: Date.now() }); if (seen.length > 50) seen.shift(); console.log(`held up ${Math.round(ms)} ms by ${what}`); };
const timed = (f, what) => function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { const ms = performance.now() - t; if (ms > SLOW) note(what.call(this, a), ms); } };
// "DELETE chunks", never the values
const brief = sql => { const m = /^\s*(\w+)[\s\S]*?\b(?:FROM|INTO|UPDATE|PRAGMA)\s+(\w+)/i.exec(sql) || /^\s*(\w+)\s+(\w+)/.exec(sql); return m ? `${m[1].toUpperCase()} ${m[2]}` : 'the database'; };
for (const k of ['run', 'get', 'all']) StatementSync.prototype[k] = timed(StatementSync.prototype[k], function () { return brief(this.sourceSQL || ''); });
DatabaseSync.prototype.exec = timed(DatabaseSync.prototype.exec, a => brief(String(a[0])));
const every = globalThis.setInterval; globalThis.setInterval = (f, ms, ...a) => { if (typeof f !== 'function') return every(f, ms, ...a); const from = (new Error().stack || '').split('\n')[2]?.match(/([\w-]+\.mjs:\d+)/)?.[1] || 'a timer'; return every(timed(f, () => `the job at ${from}`), ms, ...a); };
export const worst = () => { const L = seen.filter(x => Date.now() - x.at < 3600000).sort((a, b) => b.ms - a.ms)[0]; return L ? `${L.what} ${L.ms}ms` : ''; };
