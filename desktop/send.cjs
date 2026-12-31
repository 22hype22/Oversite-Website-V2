// Sends the installer the build job just made to the site, in pieces (app/deskfiles.mjs takes them). A piece that doesn't get through is tried
// again: the site restarts when the same push also changed it.
const { readFileSync } = require('fs'), { createHash } = require('crypto'), { version } = require('./package.json');
const AUD = 'https://www.oversitescad.com/desktop/build', TO = process.env.SEND_TO || AUD, PIECE = 8 * 1024 * 1024, E = process.env;
(async () => { const f = readFileSync(process.argv[2]), sha512 = createHash('sha512').update(f).digest('base64'), n = Math.ceil(f.length / PIECE);
  const token = async () => (await (await fetch(`${E.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${encodeURIComponent(AUD)}`, { headers: { authorization: `Bearer ${E.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } })).json()).value;
  for (let i = 0; i < n; i++) for (let t = 0; ; t++) { let why = ''; try { const r = await fetch(`${TO}?${new URLSearchParams({ v: version, i, n, sha512 })}`, { method: 'PUT', headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/octet-stream' }, body: f.subarray(i * PIECE, (i + 1) * PIECE) }); if (r.ok) break; why = `${r.status} ${(await r.text()).slice(0, 200)}`; } catch (e) { why = e.message; }
    if (t > 11) throw new Error(`piece ${i + 1} of ${n}: ${why}`); console.log(`piece ${i + 1} of ${n}: ${why}, trying again`); await new Promise(r => setTimeout(r, 15000)); }
  console.log(`sent ${version}, ${n} pieces`); })().catch(e => { console.error(e.message); process.exit(1); });
