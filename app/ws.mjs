// WebSockets on the server without a library: saying yes to one, reading what a browser sends (masked, in pieces, pings, goodbyes)
// and writing back. Used by the radio (app/radio.mjs), which sends sound both ways.
import { createHash } from 'node:crypto';
const accept = k => createHash('sha1').update(k + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
const head = (op, n) => { if (n < 126) return Buffer.from([0x80 | op, n]); if (n < 65536) return Buffer.from([0x80 | op, 126, n >> 8, n & 255]); const h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); return h; };
/** a message ready to go out, so one that goes to many people is only put together once: text for a string, else bytes */
export const pack = d => { const b = typeof d === 'string' ? Buffer.from(d) : d; return Buffer.concat([head(typeof d === 'string' ? 1 : 2, b.length), b]); };
const PING = Buffer.from([0x89, 0]);

/** Take over an upgrade request. Gives back { send(text or bytes), raw(packed), close(code), late, open } and calls
 *  on.msg(data, isBytes) and on.gone(). A message bigger than max ends the connection. */
export const take = (req, sock, first, on, max = 16384) => {
  const key = req.headers['sec-websocket-key']; if (!key || !/websocket/i.test(req.headers.upgrade || '')) { sock.end('HTTP/1.1 400 Bad Request\r\nconnection: close\r\n\r\n'); return null; }
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${accept(key)}\r\n\r\n`); sock.setNoDelay(true); sock.setTimeout(0);
  let buf = first?.length ? Buffer.from(first) : Buffer.alloc(0), parts = [], bin = false, size = 0, seen = Date.now(), over = false;
  const done = () => { if (over) return; over = true; clearInterval(beat); try { on.gone(); } catch (e) { console.log('ws gone:', e.message); } };
  const W = { get open() { return !over; }, get late() { return sock.writableLength; },
    raw: b => { if (!over && !sock.destroyed) sock.write(b); }, send: d => W.raw(pack(d)),
    close: (code = 1000) => { if (over) return; const b = Buffer.alloc(2); b.writeUInt16BE(code); W.raw(Buffer.concat([head(8, 2), b])); sock.end(); setTimeout(() => sock.destroy(), 2000).unref(); done(); } };
  // a browser answers a ping by itself: one that hasn't been heard from for a minute is gone, even if nothing said so
  const beat = setInterval(() => { if (Date.now() - seen > 65000) return sock.destroy(); W.raw(PING); }, 20000);
  const read = () => { for (;;) { if (over || buf.length < 2) return; const op = buf[0] & 15, fin = buf[0] & 128, masked = buf[1] & 128; let n = buf[1] & 127, at = 2;
    if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); at = 10; }
    if (!masked || n + size > max) return W.close(masked ? 1009 : 1002); if (buf.length < at + 4 + n) return;
    const m = buf.subarray(at, at + 4), d = Buffer.allocUnsafe(n); for (let i = 0; i < n; i++) d[i] = buf[at + 4 + i] ^ m[i & 3]; buf = buf.subarray(at + 4 + n);
    if (op === 8) return W.close(); if (op === 9) { W.raw(Buffer.concat([head(10, n), d])); continue; } if (op === 10) continue; if (op > 2) return W.close(1002);
    if (op) { if (parts.length) return W.close(1002); bin = op === 2; } parts.push(d); size += n; if (!fin) continue;
    const whole = parts.length === 1 ? d : Buffer.concat(parts); parts = []; size = 0; try { on.msg(bin ? whole : whole.toString('utf8'), bin); } catch (e) { console.log('ws message:', e.stack?.split('\n').slice(0, 2).join(' ')); } } };
  sock.on('data', d => { seen = Date.now(); buf = buf.length ? Buffer.concat([buf, d]) : d; read(); }); sock.on('close', done); sock.on('end', () => sock.end()); sock.on('error', () => sock.destroy());
  if (buf.length) setImmediate(read); return W; };
