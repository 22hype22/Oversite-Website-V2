// Runs first on every Oversite page opened inside Discord. Discord's frame can only reach its own address, cannot open windows and
// does not run handlers written into the page, so this sends requests through /x/<host>/…, hands outside links to Discord to open in
// the browser, carries live updates over a WebSocket, and puts written-in handlers back to work.
(() => {
  'use strict'; window.OV_DISCORD = true;
  const me = document.currentScript, KIND = me?.dataset.kind || 'cad', HOSTS = new Set((me?.dataset.hosts || '').split(' ')), CAD = 'https://www.oversitescad.com', SHOP = 'https://oversite.shop', top = window.parent;
  const tell = m => { try { let w = window; while (w.parent !== w && (() => { try { return w.parent.location.origin === location.origin; } catch (e) { return false; } })()) w = w.parent; w.postMessage(m, location.origin); } catch (e) {} };
  const out = u => tell({ ov: 'open', url: String(u) });

  // ── requests ──
  const via = u => { try { const x = new URL(u, location.href); return x.host !== location.host && HOSTS.has(x.host) && /^(https|wss):$/.test(x.protocol) ? `${x.protocol === 'wss:' ? location.origin.replace(/^http/, 'ws') : location.origin}/x/${x.host}${x.pathname}${x.search}${x.hash}` : null; } catch (e) { return null; } };
  const f0 = window.fetch; window.fetch = function (i, o) { if (i instanceof Request) { const v = via(i.url); return f0.call(window, v ? new Request(v, i) : i, o); } const v = via(String(i)); return f0.call(window, v || i, o); };
  const x0 = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { return x0.call(this, m, via(String(u)) || u, ...r); };
  const W0 = window.WebSocket; window.WebSocket = class extends W0 { constructor(u, p) { const v = via(String(u)) || u; p === undefined ? super(v) : super(v, p); } };

  // ── live updates ──
  const E0 = window.EventSource; if (E0) window.EventSource = class extends EventTarget { static CONNECTING = 0; static OPEN = 1; static CLOSED = 2;
    constructor(u) { super(); this.url = new URL(u, location.href).href; this.readyState = 0; this.onopen = this.onmessage = this.onerror = null; this.last = ''; this.tries = 0; this.go(); }
    fire(e) { this['on' + e.type]?.call(this, e); this.dispatchEvent(e); }
    go() { const u = new URL(this.url); let buf = '', ok = false; const w = this.ws = new W0(`${location.origin.replace(/^http/, 'ws')}/x/live?u=${encodeURIComponent(u.pathname + u.search)}`);
      w.onopen = () => { ok = true; this.tries = 0; this.readyState = 1; this.fire(new Event('open')); };
      w.onmessage = m => { buf = (buf + m.data).replace(/\r\n?/g, '\n'); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const b = buf.slice(0, i); buf = buf.slice(i + 2); let ev = 'message', d = [];
          for (const l of b.split('\n')) { const k = l.indexOf(':'); if (!k) continue; const n = k < 0 ? l : l.slice(0, k), v = k < 0 ? '' : l.slice(k + 1).replace(/^ /, ''); if (n === 'event') ev = v; else if (n === 'data') d.push(v); else if (n === 'id') this.last = v; }
          if (d.length && this.readyState !== 2) { const e = new MessageEvent(ev, { data: d.join('\n'), lastEventId: this.last, origin: location.origin }); if (ev === 'message') this.onmessage?.call(this, e); this.dispatchEvent(e); } } };
      w.onclose = () => { if (this.readyState === 2) return; this.tries++; this.readyState = !ok && this.tries > 5 ? 2 : 0; this.fire(new Event('error')); if (this.readyState !== 2) this.t = setTimeout(() => { if (this.readyState !== 2) this.go(); }, Math.min(20000, 1500 * this.tries)); }; }
    close() { this.readyState = 2; clearTimeout(this.t); this.ws?.close(); } };

  // ── pictures, sounds and styles from elsewhere, and handlers written into the page ──
  for (const [C, k] of [[HTMLImageElement, 'src'], [HTMLMediaElement, 'src'], [HTMLSourceElement, 'src'], [HTMLLinkElement, 'href']]) { const d = Object.getOwnPropertyDescriptor(C.prototype, k); Object.defineProperty(C.prototype, k, { ...d, set(v) { d.set.call(this, via(String(v)) || v); } }); }
  const swap = s => s.replace(/https:\/\/([a-z0-9.-]+)\//gi, (a, h) => HOSTS.has(h) ? `/x/${h}/` : a);
  const fix = el => { if (el.nodeType !== 1) return; const n = el.localName;
    if (n === 'img' || n === 'source' || n === 'audio' || n === 'video') { const s = el.getAttribute('src'), v = s && via(s); if (v) el.setAttribute('src', v); } else if (n === 'link') { const v = via(el.getAttribute('href') || ''); if (v) el.setAttribute('href', v); }
    const st = el.getAttribute('style'); if (st && st.includes('https://')) { const v = swap(st); if (v !== st) el.setAttribute('style', v); }
    for (const a of [...el.attributes]) if (/^on[a-z]+$/.test(a.name)) { const code = a.value; el.removeAttribute(a.name); try { el[a.name] = new Function('event', code); } catch (e) {} } };
  new MutationObserver(L => { for (const m of L) if (m.type === 'attributes') fix(m.target); else for (const n of m.addedNodes) { fix(n); if (n.querySelectorAll) for (const c of n.querySelectorAll('*')) fix(c); } }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'style', 'href'] });

  // ── where a link goes: null stays here, anything else is handled ──
  const go = (u, blank) => { let x; try { x = new URL(u, document.baseURI); } catch (e) { return null; }
    if (!/^https?:$/.test(x.protocol)) return /^(mailto|tel|discord|roblox):$/.test(x.protocol) ? () => out(x.href) : null;
    const here = x.origin === location.origin, p = x.pathname, rest = p + x.search + x.hash;
    if (!here) { if (/^(www\.)?oversitescad\.com$/.test(x.host) && KIND === 'cad' && !blank) return () => { location.href = rest; }; if (/^(www\.)?oversite\.shop$/.test(x.host) && /^\/dashboard/.test(p)) return () => tell({ ov: 'tab', tab: 'bots' }); return () => out(x.href); }
    if (KIND === 'bots') { if (/^\/(bots|dashboard)(\/|$)/.test(p)) return null; if (p === '/sign-in') return () => tell({ ov: 'signin' }); return () => out(SHOP + rest); }
    if (p === '/auth/logout') return null; if (p === '/auth/discord') return () => tell({ ov: 'signin' });
    if (p.startsWith('/auth/')) return () => out(`${CAD}/auth/discord?next=${encodeURIComponent(p + x.search)}`);
    return blank ? () => out(CAD + rest) : null; };
  addEventListener('click', e => { if (e.defaultPrevented) return; const b = e.target.closest?.('[data-back]'); if (b) { history.length > 1 ? history.back() : tell({ ov: 'home' }); return; }
    const a = e.target.closest?.('a[href]'); if (!a || a.hasAttribute('download') || /^(#|blob:|data:)/.test(a.getAttribute('href'))) return; const f = go(a.href, a.target === '_blank'); if (f) { e.preventDefault(); f(); } });
  window.navigation?.addEventListener?.('navigate', e => { if (!e.cancelable || e.hashChange || e.downloadRequest != null || e.destination.sameDocument) return; const f = go(e.destination.url, false); if (f) { e.preventDefault(); f(); } });
  window.open = u => { const w = { closed: false, close() { this.closed = true; }, focus() {}, postMessage() {}, document: { write() {}, close() {} }, get location() { return { set href(v) { out(new URL(v, location.href).href); }, replace(v) { out(new URL(v, location.href).href); }, assign(v) { out(new URL(v, location.href).href); } }; }, set location(v) { out(new URL(v, location.href).href); } };
    if (u && String(u) !== 'about:blank') { const f = go(String(u), true); f ? f() : out(new URL(u, location.href).href); setTimeout(() => { w.closed = true; }, 1500); } return w; };
  if (KIND === 'bots') for (const k of ['pushState', 'replaceState']) { const h = history[k]; history[k] = function (s, t, u) { return h.call(this, s, t, typeof u === 'string' ? u.replace(/^\/dashboard(?=[\/?#]|$)/, '/bots') : u); }; }

  // no phone alerts from inside Discord, and nothing kept in the background there
  try { delete window.PushManager; Object.defineProperty(navigator.serviceWorker, 'register', { value: () => Promise.reject(new Error('Not in Discord.')) }); } catch (e) {}

  // Discord may not let a page ask "are you sure?": an answer that comes back at once was never asked. Ask here instead, and on yes
  // press the same button again with the answer ready
  let last = null, yes = '', skip = 0; const c1 = window.confirm.bind(window), a1 = window.alert.bind(window);
  addEventListener('click', e => { last = e.target.closest?.('button,a,input,summary,[role=button],[data-a]') || e.target; }, true);
  const ask = (text, two, done) => { const d = document.createElement('dialog'); d.style.cssText = 'margin:auto;max-width:min(380px,88vw);padding:20px;border:1px solid #2b2d33;border-radius:14px;background:#17181b;color:#f3f4f6;font:500 14px/1.5 Geist,Inter,system-ui,sans-serif';
    const p = document.createElement('p'); p.textContent = text; p.style.cssText = 'margin:0 0 16px;white-space:pre-line'; const r = document.createElement('div'); r.style.cssText = 'display:flex;gap:8px;justify-content:flex-end';
    for (const [t, v] of two ? [['Cancel', false], ['Yes', true]] : [['OK', true]]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.style.cssText = `height:36px;padding:0 16px;border:0;border-radius:9px;font:inherit;cursor:pointer;background:${v ? '#f3f4f6' : '#26282d'};color:${v ? '#0b0c0e' : '#f3f4f6'}`; b.onclick = e => { e.stopPropagation(); d.close(); d.remove(); if (v) done?.(); }; r.append(b); }
    d.append(p, r); d.addEventListener('cancel', () => d.remove()); document.body.append(d); d.showModal(); };
  window.confirm = t => { t = String(t ?? ''); if (yes === t && Date.now() < skip) { yes = ''; return true; } const at = performance.now(), v = c1(t); if (v || performance.now() - at > 60) return v;
    const el = last; ask(t, true, () => { yes = t; skip = Date.now() + 5000; if (el?.isConnected) el.click(); }); return false; };
  window.alert = t => { const at = performance.now(); a1(t); if (performance.now() - at < 60) ask(String(t ?? ''), false); };

  // Discord's frame may not hand out the clipboard: copy the old way when it says no
  if (navigator.clipboard) { const c0 = navigator.clipboard.writeText?.bind(navigator.clipboard); try { navigator.clipboard.writeText = t => (c0 ? c0(t) : Promise.reject()).catch(() => { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; (document.querySelector('dialog[open]') || document.body).append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); if (!ok) throw new Error('Copying is not allowed here.'); }); } catch (e) {} }
  addEventListener(KIND === 'bots' ? 'DOMContentLoaded' : 'load', () => tell({ ov: 'ready', kind: KIND }));
})();
