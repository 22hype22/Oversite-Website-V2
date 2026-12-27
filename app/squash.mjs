// Compression, done off the main thread so a big page never holds up anyone else's live map. Pages and JSON are squashed as
// they go out; scripts and styles once, then kept in memory until the file changes; live streams with one running gzip per
// viewer, which costs little because each update is nearly the same as the one before it.
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
const C = zlib.constants, gzip = promisify(zlib.gzip), brotli = promisify(zlib.brotliCompress);

export const accepts = req => { const a = String(req?.headers?.['accept-encoding'] || ''); return /\bbr\b(?!;\s*q=0(\.0*)?\s*(,|$))/.test(a) ? 'br' : /\bgzip\b(?!;\s*q=0(\.0*)?\s*(,|$))/.test(a) ? 'gzip' : null; };
const squash = (buf, enc, hard) => enc === 'br' ? brotli(buf, { params: { [C.BROTLI_PARAM_QUALITY]: hard ? 9 : 4, [C.BROTLI_PARAM_SIZE_HINT]: buf.length } }) : gzip(buf, { level: hard ? 9 : 5 });

// a page or an answer: small ones go straight out, big ones squashed first
export const send = (res, text, status, headers) => { const enc = text.length > 2000 ? accepts(res.req) : null;
  if (!enc || res.req.method === 'HEAD') { res.writeHead(status, headers); return res.end(text); }
  squash(Buffer.from(text), enc).then(b => { if (res.destroyed || res.headersSent) return; res.writeHead(status, { ...headers, 'content-encoding': enc, vary: 'accept-encoding', 'content-length': b.length }); res.end(b); },
    () => { if (!res.destroyed && !res.headersSent) { res.writeHead(status, headers); res.end(text); } }); };

// a script or style: squashed hard the first time it is asked for, then from memory
const KEPT = new Map();
export const file = (path, stamp, enc, change) => { const k = `${enc}:${change ? 1 : 0}:${path}`, had = KEPT.get(k); if (had?.stamp === stamp) return had.data;
  const data = readFile(path).then(b => { const out = change ? Buffer.from(change(b.toString('utf8'))) : b; return enc ? squash(out, enc, true) : out; }); KEPT.set(k, { stamp, data }); data.catch(() => KEPT.delete(k)); return data; };

// a live stream: write to what this returns instead of the response, and every write is pushed out at once. Squashing costs a
// little work per viewer, so only the first MAX streams get it: past that, sending more data is cheaper than running out of processor.
const MAX = 150; let squashed = 0;
export const stream = (req, res, headers) => { const on = squashed < MAX && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, { ...headers, ...(on ? { 'content-encoding': 'gzip', vary: 'accept-encoding' } : {}) }); if (!on) return res;
  squashed++; const gz = zlib.createGzip({ level: 1, flush: C.Z_SYNC_FLUSH }); gz.on('error', () => res.destroy()); gz.pipe(res); gz.under = res; res.on('close', () => { squashed--; gz.destroy(); }); return gz; };
// how much is waiting for a viewer whose connection can't keep up
export const waiting = out => (out.writableLength || 0) + (out.readableLength || 0) + (out.under?.writableLength || 0);
export const cut = out => { out.under ? out.under.destroy() : out.destroy?.(); };
