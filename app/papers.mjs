// The papers in the phone's Wallet: a person's state ID and every license they hold. The ID and the firearms permit come with being a civilian;
// a hunting or fishing license is bought here and a boating license through app/boats.mjs. Police suspend, revoke or reinstate any of them
// (app/pdlicense.mjs) and see the hunting and fishing ones on a profile once someone has them. Kept on the character being played.
import { db, now } from './db.mjs';
import * as boats from './boats.mjs';
import * as civ from './civ.mjs';
import { on as feature } from './features.mjs';
import { of as licensesOf, issuedBy } from './pdlicense.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS civ_papers (community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE, who TEXT NOT NULL, kind TEXT NOT NULL, number TEXT NOT NULL, issued INTEGER NOT NULL,
  PRIMARY KEY (community_id, who, kind))`);
const q = sql => db.prepare(sql), rowOf = (cid, w, kind) => q('SELECT number, issued FROM civ_papers WHERE community_id = ? AND who = ? AND kind = ?').get(cid, w, kind), PRE = { hunt: 'HL', fish: 'FL' }, FEE = { hunt: 100, fish: 50 };
issuedBy((cid, w, kind) => !!PRE[kind] && !!rowOf(cid, w, kind));
const parts = w => w.startsWith('n:') ? ['', w.slice(2)] : [w.replace(/^r:/, ''), ''];
// the same number every time for papers nobody bought: made from who they are
const fixed = (pre, w) => { let h = 7; for (const x of pre + w) h = (h * 31 + x.charCodeAt(0)) % 900000; return `${pre}-${100000 + h}`; };

export const view = (c, user) => { const w = boats.who(c, user), sea = feature(c, 'boats'), B = sea ? boats.view(c, user, false) : null, police = feature(c, 'pd_licenses'), money = civ.conf(c).on;
  const list = [{ kind: 'id', name: 'State ID', status: 'Valid', number: fixed('ID', w.key), issued: null }], get = [], L = licensesOf(c.id, ...parts(w.key), true);
  for (const l of L) { if (l.kind === 'boat' && !sea) continue; const own = PRE[l.kind] ? rowOf(c.id, w.key, l.kind) : l.kind === 'boat' ? B.license : null;
    if (l.status === 'None') { get.push({ kind: l.kind, name: l.name, fee: !money ? 0 : l.kind === 'boat' ? B.conf.licenseFee : FEE[l.kind] }); continue; }
    list.push({ kind: l.kind, name: l.name, status: police ? l.status : 'Valid', until: police ? l.until : null, reason: police ? l.reason : '', by: police ? l.by : '', number: own?.number || fixed({ driver: 'DL', firearm: 'FP' }[l.kind] || 'LC', w.key), issued: own?.issued || null }); }
  return { who: w.name, linked: !!user.roblox_id, list, get, boats: B ? B.boats : [] }; };

export const buy = (c, user, kind) => { if (!user.roblox_id) return { error: 'Link your Roblox account first.' }; if (kind === 'boat') return feature(c, 'boats') ? boats.getLicense(c, user) : { error: 'This server has switched off boats.' }; if (!PRE[kind]) return { error: 'Pick a license.' };
  const w = boats.who(c, user), l = licensesOf(c.id, ...parts(w.key), true).find(x => x.kind === kind); if (l.status === 'Valid') return { error: `You already have a ${l.name.toLowerCase()}.` }; if (l.status !== 'None') return { error: `Your ${l.name.toLowerCase()} is ${l.status.toLowerCase()}. Only police can reinstate it.` };
  if (civ.conf(c).on) { civ.ensure(c, user.id); const r = civ.move(c.id, user.id, -FEE[kind], 'license', l.name); if (r.error) return r; }
  let number; for (let i = 0; i < 40; i++) { number = `${PRE[kind]}-${100000 + Math.floor(Math.random() * 900000)}`; if (!q('SELECT 1 FROM civ_papers WHERE community_id = ? AND number = ?').get(c.id, number)) break; }
  q('INSERT INTO civ_papers (community_id, who, kind, number, issued) VALUES (?, ?, ?, ?, ?)').run(c.id, w.key, kind, number, now()); return { ok: true, number }; };
