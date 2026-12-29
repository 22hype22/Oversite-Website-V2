// The desktop app's floating bar (/desk), at the top of the screen: a tiny pill with the logo and your name. Point at it and it grows to
// show your picture, team and shift; press it and it opens into the menu
// (your shift, calls, the map, lookups, panic, the CAD and settings); new calls and panics show under it. The app around it
// (desktop/main.cjs) gives window.osd; opened in a normal browser the same bar shows at the bottom of the page and opens small windows.
(() => { const A = window.APP, O = window.osd, B = document.body, esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const send = (c, d) => O?.send(c, d), svg = (p, f) => `<svg viewBox="0 0 24 24" ${f ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true">${p}</svg>`;
  const X = svg('<path d="m6 6 12 12M18 6 6 18"/>');
  // moving a window by a handle: the app follows the mouse until it's let go
  const grip = el => { el.addEventListener('pointerdown', e => { if (e.button || e.target.closest('button') && e.target.closest('button') !== el) return; el.setPointerCapture(e.pointerId); send('drag', { on: true }); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, () => send('drag', { on: false })); };
  const slugNow = () => [new URLSearchParams(location.search).get('s'), LS.get('ovapp.srv'), A.servers[0]?.slug].find(s => s && A.servers.some(x => x.slug === s)) || '';

  // ── settings window ──
  if (A.w === 'settings') { const draw = s => { B.innerHTML = `<div class="set"><div class="hd" id="hd"><span>Overlay settings</span><button type="button" id="x" aria-label="Close">${X}</button></div>
      <label>Server<select id="srv">${A.servers.map(x => `<option value="${esc(x.slug)}"${x.slug === slugNow() ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <label>Size<select data-k="scale">${[[.85, 'Small'], [1, 'Normal'], [1.2, 'Large'], [1.45, 'Extra large']].map(o => `<option value="${o[0]}"${+s.scale === o[0] ? ' selected' : ''}>${o[1]}</option>`).join('')}</select></label>
      <label>Opacity<input type="range" min="40" max="100" step="5" value="${Math.round(s.opacity * 100)}" data-k="opacity"></label>
      <label><span>Call pop-ups<small>Which new calls show over the game</small></span><select data-k="alerts">${[['mine', 'My department'], ['all', 'Every call'], ['off', 'Panics only']].map(o => `<option value="${o[0]}"${s.alerts === o[0] ? ' selected' : ''}>${o[1]}</option>`).join('')}</select></label>
      <label>Alert volume<input type="range" min="0" max="100" step="5" value="${s.volume}" data-k="volume"></label>
      <label><span>Click through the windows<small>The map and calls stay on screen but your clicks go to the game</small></span><input type="checkbox" data-k="lock"${s.lock ? ' checked' : ''}></label>
      ${s.store ? '' : `<label>Open when Windows starts<input type="checkbox" data-k="startup"${s.startup ? ' checked' : ''}></label>`}
      <div class="r">Hide or show the overlay<kbd>Ctrl + Shift + O</kbd></div><div class="r">Click through on or off<kbd>Ctrl + Shift + L</kbd></div>
      <div class="bt"><button type="button" data-c="cad">Open the full CAD</button><button type="button" data-c="reset">Reset positions</button><button type="button" data-c="hide">Hide overlay</button><button type="button" data-c="quit">Quit Oversite</button></div><div class="r" style="border:0;color:#ABABAB;font-size:12.5px">Version ${esc(s.version || '')}</div></div>`;
      grip(document.getElementById('hd')); document.getElementById('x').onclick = () => send('close'); document.getElementById('srv').onchange = e => { LS.set('ovapp.srv', e.target.value); send('server', e.target.value); }; };
    B.addEventListener('input', e => { const k = e.target.dataset.k; if (!k) return; const v = e.target.type === 'checkbox' ? e.target.checked : k === 'opacity' ? e.target.value / 100 : k === 'scale' || k === 'volume' ? +e.target.value : e.target.value; send('set', { [k]: v }); });
    B.addEventListener('click', e => { const c = e.target.closest('[data-c]')?.dataset.c; if (c) send(c); });
    let seen = false; O?.on(m => { if (m.t === 'settings' && (!seen || document.activeElement === B || m.s.lock !== seen.lock)) { seen = m.s; draw(m.s); } }); send('settings'); if (!O) draw({ scale: 1, opacity: 1, alerts: 'mine', volume: 60 }); return; }

  // ── the bar ──
  const slug = slugNow(), api = `/c/${slug}/api`; let set = { scale: 1, volume: 60, alerts: 'mine', open: [] };
  const req = async (u, b) => { let r; try { r = await fetch(u, b ? { method: 'POST', headers: { 'content-type': 'application/json', 'x-oversite': '1' }, body: JSON.stringify(b) } : { cache: 'no-store' }); } catch (e) { throw new Error('No connection. Try again.'); } if (r.status === 401) send('signedout'); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.'); return j; };
  const L = p => svg(p).replace('2.2', '1.8'), tile = (a, i, t, s, k = '') => `<button class="tl ${k}" type="button" ${a}>${L(i)}<b>${t}</b><small>${s}</small></button>`;
  B.innerHTML = `<div id="wrap"><div class="card s0" id="card"><button class="pill" type="button" id="pill" aria-expanded="false" aria-controls="menu" title="Press to open, drag to move"><img class="lg" src="/mark-white.png?v=1" alt="Oversite" draggable="false"><i class="dot" id="dot"></i><span class="sep"></span><span class="av">${esc((A.me || '?')[0].toUpperCase())}${A.rid ? `<img src="/rbx/avatar/${esc(A.rid)}" alt="" draggable="false" onerror="this.remove()">` : ''}</span><b>${esc(A.me || 'Not signed in')}</b><span class="team" id="team">Connecting</span><span class="tt" id="pt" hidden></span><svg class="ch" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
    <div class="menu" id="menu"><div class="tl sh"><button type="button" data-w="home" id="sh">${L('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.500 2M9 2h6"/>')}<b>Shift</b><small id="tt">Off shift</small></button><button class="go" type="button" id="go" aria-label="Start shift"></button></div>
      ${tile('data-w="calls"', '<path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z"/>', 'Calls', '<span id="n">None open</span>')}${tile('data-w="map"', '<path d="m9 4-6 3v13l6-3 6 3 6-3V4l-6 3zM9 4v13M15 7v13"/>', 'Map', 'Units and calls')}
      ${tile('data-w="lookup"', '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', 'Lookup', 'Names, plates')}${tile('id="pan"', '<path d="M12 4 2.500 20h19zM12 10v4.500M12 17.500v.010"/>', 'Panic', '<span id="ps">Hold to send</span>', 'pn')}${tile('data-c="cad"', '<rect x="3" y="4" width="18" height="12" rx="1.500"/><path d="M8 20h8M12 16v4"/>', 'CAD', 'Own window')}${tile('data-w="settings"', '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>', 'Settings', 'Size and sound')}
      <button class="tl ft" type="button" id="shut">${L('<path d="m6 15 6-6 6 6"/>')}<b>Hide menu</b></button><button class="tl ft" type="button" data-c="quit">${L('<path d="M12 3v9M6.500 6.500a8 8 0 1 0 11 0"/>')}<b>Quit app</b></button></div></div>
    <div id="als"></div></div>`;
  const $ = id => document.getElementById(id);
  if (!O) { B.className = 'web'; B.insertAdjacentHTML('beforeend', '<p>This is the bar from the Oversite desktop app.<br><a href="/download">Get the app</a> to keep it over your game.</p>'); }
  // press the bar for the menu; press and move it to drag it somewhere else
  // three sizes: 0 the tiny pill, 1 pointed at, 2 the menu. The window takes the bigger size first, the card then grows inside it
  let from = null, moved = false, over = false, state = 0, ht = 0, mt = 0, floor = null, sz = [0, 0]; const P = $('pill'), M = $('menu'), K = $('card');
  const fit = () => { if (!O) return; const r = $('wrap').getBoundingClientRect(); let w = Math.ceil(r.width / 2) * 2, h = Math.ceil(r.height); if (floor) { w = Math.max(w, floor[0], sz[0]); h = Math.max(h, floor[1], sz[1]); } if (w !== sz[0] || h !== sz[1]) { sz = [w, h]; send('size', { w, h }); } };
  const go = n => { clearTimeout(ht); if (n === state) return; const w0 = K.offsetWidth, h0 = K.offsetHeight; state = n; K.classList.add('still'); K.style.width = K.style.height = ''; K.className = `card still s${n}`; const w1 = K.offsetWidth, h1 = K.offsetHeight, r = $('wrap').getBoundingClientRect(); floor = [Math.ceil(r.width / 2) * 2, Math.ceil(r.height)];
    P.setAttribute('aria-expanded', n === 2); K.style.width = w0 + 'px'; K.style.height = h0 + 'px'; void K.offsetWidth; K.classList.remove('still'); K.style.width = w1 + 'px'; K.style.height = h1 + 'px'; fit();
    clearTimeout(mt); mt = setTimeout(() => { K.classList.add('still'); K.style.width = K.style.height = ''; void K.offsetWidth; K.classList.remove('still'); floor = null; fit(); }, 300); };
  K.addEventListener('pointerenter', e => { if (e.pointerType === 'touch') return; over = true; clearTimeout(ht); if (!state) go(1); }); K.addEventListener('pointerleave', () => { over = false; clearTimeout(ht); if (state === 1) ht = setTimeout(() => { if (!over && !from) go(0); }, 260); });
  P.addEventListener('focus', () => { if (!state && P.matches(':focus-visible')) go(1); }); P.addEventListener('blur', () => { if (state === 1 && !over) go(0); });
  P.addEventListener('pointerdown', e => { if (e.button) return; moved = false; from = [e.screenX, e.screenY]; P.setPointerCapture(e.pointerId); }); P.addEventListener('pointermove', e => { if (from && !moved && Math.hypot(e.screenX - from[0], e.screenY - from[1]) > 4) { moved = true; send('drag', { on: true }); } });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) P.addEventListener(t, () => { if (from && moved) send('drag', { on: false }); from = null; if (state === 1 && !over) ht = setTimeout(() => { if (!over) go(0); }, 260); });
  P.onclick = () => { if (moved) { moved = false; return; } go(state === 2 ? 1 : 2); }; $('shut').onclick = () => go(0); addEventListener('keydown', e => { if (e.key === 'Escape') go(0); });
  // the window is exactly as big as what is drawn, so nothing invisible ever catches a click meant for the game
  new ResizeObserver(fit).observe($('wrap'));
  const open = w => { if (w !== 'settings' && !slug) return send('cad'); if (O) return send('toggle', { w, slug }); window.open(w === 'settings' ? '/desk?w=settings' : `/app?w=${w}&s=${slug}`, 'ov' + w, 'width=380,height=520'); };
  M.addEventListener('click', e => { const b = e.target.closest('[data-w],[data-c]'); if (!b) return; go(0); b.dataset.w ? open(b.dataset.w) : O ? send(b.dataset.c) : b.dataset.c === 'cad' && window.open('/' + slug); });
  O?.on(m => { if (m.t === 'settings') { set = m.s; $('wrap').style.zoom = set.scale; for (const b of M.querySelectorAll('[data-w]')) b.setAttribute('aria-pressed', set.open.includes(b.dataset.w)); fit(); } }); send('settings');
  if (!slug) { $('team').textContent = 'No server yet'; $('tt').textContent = 'Join a server first'; $('go').hidden = true; $('ps').textContent = 'Join a server first'; return; }

  let S = null, G = { Players: [], EmergencyCalls: [] }, STT = {}, CLR = new Set(), DUTY = null, ES = null, seen = null, mine = new Set(), ask = 0, live = false;
  const me = () => G.Players.find(p => String(p.Player || '').split(':')[1] === A.rid), deptIn = p => S?.teams?.[p?.Team] || '', unitOf = p => { const d = deptIn(p); return d ? `${S.short[p.Team] || S.depts[d].short} ${String(p.Callsign || '').trim() || String(p.Player || '').split(':')[0]}` : ''; };
  const myDept = () => deptIn(me()) || DUTY?.open?.dept || '', myUnit = () => { const p = me(); return p ? unitOf(p) : ''; };
  const keyOf = k => String(`${k.CallNumber ?? k.Description ?? ''}@${k.StartedAt ?? ''}`).replace(/[^\w .:@#-]/g, '').slice(0, 120), kind = t => /fire|ems|medic|ambul|rescue/i.test(t) ? 'fd' : /dot|transport|road|tow/i.test(t) ? 'dot' : 'pd';
  const calls = () => (S?.can.calls === false ? [] : G.EmergencyCalls || []).map(k => ({ key: keyOf(k), d: kind(k.Team || ''), type: k.Description || 'Emergency call', where: k.PositionDescriptor || '', st: STT[keyOf(k)] || {}, pri: k.Priority || 0 })).filter(c => !CLR.has(c.key) && !/\bPANIC\b/.test(c.type));
  const on = (c, u) => !!u && (c.st.unit === u || (c.st.more || []).some(m => m.name === u));

  // the team you're on, as the game has it
  const team = () => { const p = me(), t = !S ? 'Connecting' : p ? p.Team || 'No team' : live ? 'Not in game' : S.connected ? 'Game offline' : 'Server not linked'; if ($('team').textContent !== t) $('team').textContent = t; $('dot').className = 'dot' + (p ? ' on' : ''); };
  // panic is a press and hold, so a stray click never sends one
  let pt = 0, pb = 0; const PN = $('pan'), note = (t, ms) => { clearTimeout(pb); $('ps').textContent = t; if (ms) pb = setTimeout(() => { $('ps').textContent = 'Hold to send'; }, ms); }, drop = () => { clearTimeout(pt); PN.classList.remove('dn'); };
  const hold = () => { if (S && !S.can.panic) return note('Turned off here', 3000); if (!myDept()) return note('Join a team first', 3000); PN.classList.add('dn'); note('Keep holding', 1500); clearTimeout(pt); pt = setTimeout(async () => { drop(); const p = me(), l = p?.Location, k = S.world, u = myUnit();
    try { await req(api + '/panic', { dept: myDept(), unit: u, crew: [A.me], x: l?.LocationX != null ? l.LocationX * k[0] + k[1] : null, y: l?.LocationZ != null ? l.LocationZ * k[0] + k[2] : null, where: l ? [l.PostalCode && 'Postal ' + l.PostalCode, l.StreetName].filter(Boolean).join(', ') : '' }); note('Sent to everyone', 6000); } catch (e) { note(e.message, 6000); } }, 900); };
  PN.addEventListener('pointerdown', e => { if (!e.button) hold(); }); for (const t of ['pointerup', 'pointercancel', 'pointerleave']) PN.addEventListener(t, drop); PN.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); hold(); } }); PN.addEventListener('keyup', drop);

  // ── pop-ups over the game ──
  const alert = (id, o) => { if ($(id)) return; o.t = o.t.replace(/ \(dispatch [^)]*\)$/, ''); while ($('als').children.length > 2) $('als').firstChild.remove(); const d = document.createElement('div'); d.className = 'al' + (o.panic ? ' panic' : ''); d.id = id; d.setAttribute('role', 'alert'); d.innerHTML = `<div><b>${esc(o.t)}</b><small>${esc(o.s)}</small></div>${o.b ? `<button class="pri" type="button">${esc(o.b)}</button>` : '<span></span>'}<button class="x" type="button" aria-label="Dismiss">${X}</button>`;
    d.querySelector('.x').onclick = () => d.remove(); const b = d.querySelector('.pri'); if (b) b.onclick = async () => { b.disabled = true; try { await o.go(); d.remove(); } catch (e) { d.querySelector('small').textContent = e.message; b.disabled = false; } };
    $('als').append(d); setTimeout(() => d.remove(), o.panic ? 30000 : 14000); if (set.volume > 0) o.panic ? window.MdtSounds?.panic('erlc', set.volume) : window.MdtSounds?.call('station', o.pri || 2, set.volume); };
  const respond = async key => { const c = calls().find(c => c.key === key), u = myUnit(), d = myDept(); if (!c) throw new Error('That call was cleared.'); if (!u) throw new Error('Join a department team in game first.');
    const st = { unit: c.st.unit || u, dept: c.st.unit ? c.st.dept || '' : d, stage: Math.max(c.st.stage || 0, 1), more: [...(c.st.more || [])] }; if (c.st.unit && !on(c, u)) st.more.push({ name: u, dept: d }); mine.add(key); await req(api + '/calls/state', { key, ...st }); STT[key] = st; if (S.can.unitstatus) req(api + '/status', { unit: u, st: '10-76' }).catch(() => {}); };
  const check = () => { team(); if (!live || !S) return; const L = calls(), u = myUnit(), d = myDept(), first = !seen; seen ||= new Set();
    for (const c of L) { const fresh = !seen.has(c.key), sent = on(c, u); seen.add(c.key);
      if (sent && !mine.has(c.key)) { mine.add(c.key); $('c' + hash(c.key))?.remove(); if (!first) alert('s' + hash(c.key), { t: `You’re on ${c.type}`, s: c.where || 'No place given', b: 'Open', go: async () => { if (!set.open.includes('calls')) open('calls'); }, pri: c.pri }); }
      else if (fresh && !first && !sent && set.alerts !== 'off' && (set.alerts === 'all' || c.d === d)) alert('c' + hash(c.key), { t: c.type, s: c.where || 'No place given', b: u && S.can.assign !== false ? 'Respond' : '', go: () => respond(c.key), pri: c.pri }); }
    for (const k of [...mine]) if (!L.some(c => c.key === k && on(c, u))) mine.delete(k); $('n').textContent = L.length ? `${L.length} open` : 'None open'; };
  const hash = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };

  // ── shift timer ──
  const STOP = svg('<rect x="5" y="5" width="14" height="14" rx="3"/>', 1), PLAY = svg('<path d="M7 4.500v15a1 1 0 0 0 1.500.900l12-7.500a1 1 0 0 0 0-1.800l-12-7.500A1 1 0 0 0 7 4.500z"/>', 1);
  const two = n => String(n).padStart(2, '0'); let goH = ''; const tick = () => { const o = DUTY?.open, s = o ? Math.max(0, Math.floor((Date.now() - o.started) / 1000)) : 0, h = Math.floor(s / 3600); $('go').classList.toggle('off', !o); $('pt').hidden = !o;
    const t = !DUTY ? 'Shift' : o ? (h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`) : 'Off shift'; if ($('tt').textContent !== t) $('tt').textContent = $('pt').textContent = t;
    if (ask && Date.now() > ask) ask = 0; const g = ask ? 'End?' : o ? STOP : PLAY; if (g !== goH) { goH = g; $('go').innerHTML = g; $('go').classList.toggle('ask', !!ask); $('go').setAttribute('aria-label', ask ? 'Press again to end your shift' : o ? 'End shift' : 'Start shift'); } };
  const duty = async () => { try { DUTY = await req(api + '/duty'); tick(); } catch (e) {} };
  $('go').onclick = async () => { const o = DUTY?.open; if (o && !ask) { ask = Date.now() + 3500; return tick(); } ask = 0;   // ending a shift takes two presses, so a stray click can't do it
    const D = DUTY?.depts || [], d = D.length === 1 ? D[0].key : D.find(x => x.key === deptIn(me()))?.key; if (!o && !d) return open('home');   // more than one department and not on a team: pick there
    try { DUTY = await req(api + (o ? '/duty/end' : '/duty/start'), o ? {} : { dept: d }); } catch (e) { alert('duty', { t: 'Your shift didn’t change', s: e.message }); } tick(); };

  // ── live ──
  const wake = () => { if (ES && ES.readyState !== 2) return; ES = new EventSource(api + '/stream'); const J = f => e => { try { f(JSON.parse(e.data)); } catch (x) { return; } clearTimeout(J.t); J.t = setTimeout(check, 150); };
    ES.addEventListener('server', J(j => { G = j; live = true; })); ES.addEventListener('err', () => { live = false; team(); }); ES.addEventListener('callclears', J(j => { CLR = new Set(j); })); ES.addEventListener('callclear', J(j => CLR.add(j.key))); ES.addEventListener('callstates', J(j => { STT = j; })); ES.addEventListener('callstate', J(j => { STT[j.key] = j; }));
    ES.addEventListener('panic', J(p => { if (myDept() && Date.now() - p.at < 60000 && p.unit !== myUnit()) alert('p' + p.id, { panic: true, t: `Panic: ${p.unit || p.by}`, s: p.where || 'Location unknown', b: 'Map', go: async () => { if (!set.open.includes('map')) open('map'); } }); })); ES.addEventListener('panicclear', J(p => $('p' + p.id)?.remove())); ES.addEventListener('reload', () => setTimeout(() => location.reload(), 500 + Math.random() * 4000)); };
  const boot = async () => { try { S = await req(api + '/app'); team(); wake(); duty(); } catch (e) { $('team').textContent = 'Can’t connect'; setTimeout(boot, 15000); } }; tick(); boot();
  setInterval(tick, 1000); setInterval(() => { if (S) { wake(); duty(); } }, 45000); })();
