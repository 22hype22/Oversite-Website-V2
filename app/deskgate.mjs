// The Windows app is hidden while HIDDEN is true: the download page, the installer, the floating bar, its line in Updates, the card on the
// account page and the reviewers' sign-in only exist for TESTERS (Discord user IDs). Everyone else gets the ordinary "not found" page.
// To open it to everyone: set HIDDEN to false and publish the draft release on GitHub.
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { dirname, join } from 'node:path';
import { DB_FILE } from './db.mjs';
export const HIDDEN = true;
const TESTERS = new Set(['787136885054111784']);
export const canSee = u => !HIDDEN || (!!u?.discord_id && TESTERS.has(String(u.discord_id)));
export const PATHS = /^\/(download(\/.*)?|desk|desk\.js|deskwin\.js|desklap\.js|phone(-apps|-maps|-life)?\.js|phone\.css|phone-frame\.svg|desk-[a-z]+\.webp|desktop-app\.webp|demo|auth\/demo)$/;

// while it's hidden the release on GitHub is a draft, so the site hands out its own copy, fetched once and checked against this hash
const SUM = '6b2e1075418b46c8f9f686004316c44f3f57e6387c863d0dec3b68da5761f2d6';
const FROM = 'https://github.com/22hype22/Oversite-Website-V2/releases/download/v1.1.0/OversiteCAD-Setup.exe';
const FILE = join(dirname(DB_FILE), 'desktop', 'OversiteCAD-Setup-1.1.0.exe');
export const keep = async () => { if (!HIDDEN || existsSync(FILE)) return; try { mkdirSync(dirname(FILE), { recursive: true });
  const r = await fetch(FROM); if (!r.ok) throw new Error(`GitHub answered ${r.status}`); const h = createHash('sha256'), tmp = FILE + '.part';
  await pipeline(Readable.fromWeb(r.body), async function* (src) { for await (const b of src) { h.update(b); yield b; } }, createWriteStream(tmp));
  if (h.digest('hex') !== SUM) throw new Error('the file does not match'); renameSync(tmp, FILE); console.log('desktop app: installer kept'); } catch (e) { console.log('desktop app: no installer,', e.message); } };
export const have = () => existsSync(FILE);
export const send = res => { if (!existsSync(FILE)) return false;
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': statSync(FILE).size, 'content-disposition': 'attachment; filename="OversiteCAD-Setup.exe"', 'cache-control': 'private, no-store' });
  createReadStream(FILE).on('error', () => res.destroy()).pipe(res); return true; };
