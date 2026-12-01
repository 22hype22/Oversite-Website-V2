// Moving to a new server. GET /__handoff/data with the header x-migrate-key set to MIGRATE_KEY answers the data folder as a
// .tar.gz, the database copied whole with VACUUM INTO. From then on this copy refuses changes (503), so nothing is written here
// that the new server would miss. Without MIGRATE_KEY (32 characters or more) the address does not exist.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join, basename } from 'node:path';
import { timingSafeEqual } from 'node:crypto';

let frozen = false;
export const handoff = (req, res, { db, dir, file }) => {
  const path = String(req.url || '').split('?')[0];
  if (path !== '/__handoff/data') {
    if (!frozen || req.method === 'GET' || req.method === 'HEAD') return false;
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '300' });
    res.end('Moving to a new server. Try again in a few minutes.');
    return true;
  }
  const key = String(process.env.MIGRATE_KEY || ''), got = String(req.headers['x-migrate-key'] || '');
  if (key.length < 32 || got.length !== key.length || !timingSafeEqual(Buffer.from(got), Buffer.from(key))) { res.writeHead(404); res.end(); return true; }
  frozen = true;
  const name = basename(file), snap = join(dir, '.handoff.db');
  try { rmSync(snap, { force: true }); } catch (e) {}
  db.exec(`VACUUM INTO '${snap.replace(/'/g, "''")}'`);
  const tar = spawn('tar', ['-czf', '-', '-C', dir, `--exclude=./${name}`, `--exclude=./${name}-wal`, `--exclude=./${name}-shm`,
    `--transform=s,^\\./\\.handoff\\.db$,./${name},`, '.']);
  res.writeHead(200, { 'content-type': 'application/gzip', 'cache-control': 'no-store' });
  tar.stdout.pipe(res);
  tar.stderr.on('data', d => console.log('[handoff] ' + String(d).trim()));
  tar.on('close', code => { console.log(`[handoff] data sent (tar ${code}); this copy now refuses changes`); try { rmSync(snap, { force: true }); } catch (e) {} });
  return true;
};
