// The heavy half of a backup, on its own thread with its own connection: a copy of the database as it is at this moment, gzipped.
// The site keeps reading and writing meanwhile (the database is in WAL mode, so neither waits for the other).
import { DatabaseSync } from 'node:sqlite';
import { workerData } from 'node:worker_threads';
import { createReadStream, createWriteStream, unlinkSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
const { from, tmp } = workerData, db = new DatabaseSync(from, { readOnly: true });
try { db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`); } finally { db.close(); }
await pipeline(createReadStream(tmp), createGzip({ level: 6 }), createWriteStream(tmp + '.gz')); unlinkSync(tmp);
