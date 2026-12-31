// The Windows app's own builds, kept by the site while the app is hidden (app/deskgate.mjs). GitHub's build job (.github/workflows/desktop.yml)
// sends each new version here in pieces, and the download page and the app's own updates are served from the copy. The job proves who it is with
// the signed token GitHub gives every run: only this repository's desktop.yml, on main, is let in.
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { dirname, join } from 'node:path';
import { DB_FILE } from './db.mjs';
export const AUD = 'https://www.oversitescad.com/desktop/build';
const ISS = 'https://token.actions.githubusercontent.com', REPO = '22hype22/oversite-website-v2', JOB = `${REPO}/.github/workflows/desktop.yml@refs/heads/main`;
const DIR = join(dirname(DB_FILE), 'desktop'), NOW = join(DIR, 'now.json'), PIECE = 8 * 1024 * 1024, MOST = 40;
const V = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/, num = v => v.split('.').reduce((n, x) => n * 1000 + +x, 0);

let keys = null, at = 0;
const load = async () => { if (!keys || Date.now() - at > 3600e3) { const r = await fetch(`${ISS}/.well-known/jwks`, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`keys ${r.status}`); keys = (await r.json()).keys; at = Date.now(); } return keys; };
// is this token GitHub's, for this job, and still good?
export const trusted = async (token, get = load, now = Date.now() / 1000) => { try { const [h, p, s, more] = String(token || '').split('.'); if (!s || more !== undefined) return false; const J = x => JSON.parse(Buffer.from(x, 'base64url').toString());
  const head = J(h), c = J(p); if (head.alg !== 'RS256') return false; const k = (await get()).find(x => x.kid === head.kid && x.kty === 'RSA'); if (!k) return false;
  if (!verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: k, format: 'jwk' }), Buffer.from(s, 'base64url'))) return false;
  return c.iss === ISS && c.aud === AUD && c.exp > now && c.nbf <= now + 60 && String(c.repository).toLowerCase() === REPO && c.ref === 'refs/heads/main' && String(c.workflow_ref).toLowerCase() === JOB.toLowerCase(); } catch (e) { return false; } };

// the newest version kept here: { v, file, size, sha512, date }
export const newest = () => { try { const n = JSON.parse(readFileSync(NOW, 'utf8')); return existsSync(join(DIR, n.file)) ? n : null; } catch (e) { return null; } };
const raw = req => new Promise((ok, no) => { const L = []; let n = 0; req.on('data', c => { n += c.length; if (n > PIECE) { no(new Error('too big')); return req.destroy(); } L.push(c); }); req.on('end', () => ok(Buffer.concat(L))); req.on('error', no); req.on('close', () => no(new Error('cut off'))); });

// PUT /desktop/build?v=1.2.3&i=0&n=12&sha512=…  one piece of the installer; the last one puts them together and checks the whole file
export const take = async (req, q, get) => { const say = (status, error) => ({ status, body: error ? { error } : { ok: true } });
  if (!await trusted((req.headers.authorization || '').replace(/^Bearer /, ''), get)) return say(403, 'Not allowed.');
  const v = q.get('v') || '', i = Number(q.get('i')), n = Number(q.get('n')), sum = q.get('sha512') || '';
  if (!V.test(v) || !Number.isInteger(i) || !Number.isInteger(n) || n < 1 || n > MOST || i < 0 || i >= n || !/^[A-Za-z0-9+/]{86}==$/.test(sum)) return say(400, 'Bad request.');
  const cur = newest(); if (cur && num(v) <= num(cur.v)) return say(200);
  const part = k => join(DIR, `${v}.${k}.piece`); mkdirSync(DIR, { recursive: true }); writeFileSync(part(i), await raw(req)); if (i < n - 1) return say(200);
  for (let k = 0; k < n; k++) if (!existsSync(part(k))) return say(409, `Piece ${k} is missing.`);
  const file = `OversiteCAD-Setup-${v}.exe`, tmp = join(DIR, file + '.part'), h = createHash('sha512');
  await pipeline(async function* () { for (let k = 0; k < n; k++) for await (const b of createReadStream(part(k))) { h.update(b); yield b; } }, createWriteStream(tmp)); for (let k = 0; k < n; k++) unlinkSync(part(k));
  if (h.digest('base64') !== sum) { unlinkSync(tmp); return say(422, 'The file does not match.'); }
  renameSync(tmp, join(DIR, file)); writeFileSync(NOW + '.new', JSON.stringify({ v, file, size: statSync(join(DIR, file)).size, sha512: sum, date: new Date().toISOString() })); renameSync(NOW + '.new', NOW);
  // the version before stays for anyone in the middle of downloading it; older ones go
  for (const f of readdirSync(DIR)) if (/^OversiteCAD-Setup-\d+\.\d+\.\d+\.exe$/.test(f) && f !== file && f !== cur?.file) unlinkSync(join(DIR, f));
  console.log(`desktop app: ${v} kept`); return say(200); };

export const send = (req, res, n = newest()) => { if (!n) return false; res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': n.size, 'content-disposition': 'attachment; filename="OversiteCAD-Setup.exe"', 'cache-control': 'private, no-store' });
  if (req.method === 'HEAD') return res.end(), true; createReadStream(join(DIR, n.file)).on('error', () => res.destroy()).pipe(res); return true; };
// what the app reads to see whether there is something newer (electron-updater's own format)
export const feed = (n = newest()) => n && `version: ${n.v}\nfiles:\n  - url: OversiteCAD-Setup-${n.v}.exe\n    sha512: ${n.sha512}\n    size: ${n.size}\npath: OversiteCAD-Setup-${n.v}.exe\nsha512: ${n.sha512}\nreleaseDate: '${n.date}'\n`;
