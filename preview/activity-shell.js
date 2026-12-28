// The window Oversite opens in Discord: signs you in with the Discord account you are using, then shows this Discord's CAD and, for
// people with bots, their dashboard. The two are frames of our own pages, so switching between them keeps both where they were.
import { DiscordSDK } from '/discord-sdk.js?v=1';
const $ = id => document.getElementById(id), APP = /^(\d{17,20})\.discordsays\.com$/.exec(location.hostname)?.[1] || document.body.dataset.app, MAIN = document.body.dataset.app, SB = '/x/kqhyjxtylvigrezlxzpl.supabase.co', KEY = 'sb_publishable_l0o6Ar9o7M7oG4jNBimoiw_X8cxmfeE', STORE = 'sb-kqhyjxtylvigrezlxzpl-auth-token';
const CAD = 'https://www.oversitescad.com', SHOP = 'https://oversite.shop';
let NAME = 'Oversite'; let sdk, ME = null, tab = '', slug = '', shopIn = null, phone = false; const F = {};

const cover = (text, acts = [], under = false) => { $('say').textContent = text; const box = $('act'); box.textContent = ''; for (const [label, fn, two] of acts) { const b = document.createElement('button'); b.type = 'button'; b.className = 'b' + (two ? ' two' : ''); b.textContent = label; b.onclick = fn; box.append(b); }
  $('cover').className = (acts.length ? '' : 'wait ') + (under ? 'under' : ''); };
const open = url => sdk.commands.openExternalLink({ url }).catch(() => {});
const soon = (p, ms, why) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(why)), ms))]);
const post = async (path, body, head = {}) => { const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', ...head }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error_description || j.msg || j.error || 'Oversite did not answer. Try again in a moment.'); return j; };

// ── frames ──
// Discord's window is shorter than a browser's, so on a computer both pages are laid out as they are on a full screen and drawn
// smaller to fit: the same things in the same places. Phones, and windows bigger than that, are left as they are
const FULL = [1920, 906], fit = () => { const w = $('main').clientWidth, h = $('main').clientHeight; if (!w || !h) return; const k = phone ? 1 : w < 700 ? Math.min(1, w / 1200) : Math.min(1, Math.max(.6, Math.min(w / FULL[0], h / FULL[1])));
  for (const f of Object.values(F)) { f.style.width = Math.ceil(w / k) + 'px'; f.style.height = Math.ceil(h / k) + 'px'; f.style.transform = k < 1 ? `scale(${k})` : ''; } };
new ResizeObserver(() => fit()).observe($('main'));
const frame = (k, src, quiet) => { let f = F[k]; if (!f) { f = F[k] = document.createElement('iframe'); f.title = k === 'cad' ? 'CAD' : 'Dashboard'; f.allow = 'clipboard-write; fullscreen; autoplay'; $('main').append(f); f.dataset.off = ''; fit(); } if (src) { f.dataset.src = src; f.src = src; f.ready = false; if (!quiet) cover('Opening ' + (k === 'cad' ? ME.servers.find(s => s.slug === slug)?.name || ME.here?.name || 'the CAD' : 'your dashboard'), [], true); clearTimeout(f.t); f.t = setTimeout(() => { f.ready = true; show(); }, 12000); } return f; };
const show = () => { for (const [k, f] of Object.entries(F)) if (k === tab) delete f.dataset.off; else f.dataset.off = ''; if (F[tab]?.ready) $('cover').classList.add('go'); };
const pickTab = async t => { tab = t; for (const b of $('tabs').children) b.setAttribute('aria-selected', b.dataset.t === t); const sv = $('srv'); sv.hidden = t !== 'cad' || !slug; $('menu').hidden = true;
  if (t === 'cad') { if (!slug) { show(); return noCad(); } if (!F.cad) frame('cad', cadUrl()); return show(); }
  if (F.bots) { show(); if (!F.bots.ready) cover('Opening your dashboard', [], true); return; } show(); cover('Opening your dashboard', [], true); try { if (await bots()) { if (F.bots) show(); else if (tab === 'bots') { frame('bots', '/bots'); show(); } } } catch (e) { if (tab === 'bots') cover(e.message, [['Try again', () => pickTab('bots')], ['Open in browser', () => open(SHOP + '/dashboard'), 1]], true); } };
// the dashboard starts loading behind the CAD once the CAD is up, so it is there when its tab is pressed. An account with an
// authenticator app waits for the press: it has a code to give first
const warm = () => setTimeout(async () => { if (!ME?.shop?.bots || F.bots || tab !== 'cad') return; try { if (await bots(true) && !F.bots) { frame('bots', '/bots', true); show(); } } catch (e) {} }, 800);
const cadUrl = () => phone ? `/app?s=${encodeURIComponent(slug)}` : `/${slug}`;
const server = s => { slug = s; $('srvN').textContent = ME.servers.find(x => x.slug === s)?.name || ME.here?.name || s; frame('cad', cadUrl()); pickTab('cad'); };
const noCad = () => { const L = ME.servers.slice(0, 6).map(s => [s.name, () => server(s.slug), 1]);
  cover(L.length ? 'This Discord isn’t linked to an Oversite CAD. Pick one of your servers.' : 'This Discord isn’t linked to an Oversite CAD yet. Its owner links it in the CAD’s Settings, under Discord.', L.length ? L : [['Open Oversite CAD', () => open(CAD)]], true); };

// ── the bot dashboard's own sign-in, for the same Discord account ──
const sbPost = (path, body, token) => post(SB + path, body, { apikey: KEY, ...(token ? { authorization: `Bearer ${token}` } : {}) });
let going = null; const bots = async quiet => { if (going) { try { if (await going) return true; } catch (e) {} } const p = going = enter(quiet); try { return await p; } finally { if (going === p) going = null; } };
const enter = async quiet => { if (shopIn) return true; const S = ME.shop || {}; if (!S.token_hash) throw new Error('Your dashboard could not be opened here. Try again, or open it in your browser.');
  let s = S.session; if (!s) { s = await sbPost('/auth/v1/verify', { type: 'magiclink', token_hash: S.token_hash }); s.expires_at ||= Math.floor(Date.now() / 1000) + (s.expires_in || 3600); S.session = s; }
  const app = (s.user?.factors || []).find(f => f.factor_type === 'totp' && f.status === 'verified');
  if (app && quiet) return false; if (app) { cover('Enter the code from your authenticator app.', [], true); const f = document.createElement('form'); f.innerHTML = '<input inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="Authenticator code" required><button class="b">Continue</button>'; $('cover').classList.remove('wait'); $('act').append(f); f.firstChild.focus();
    s = await new Promise(ok => { f.onsubmit = async e => { e.preventDefault(); f.lastChild.disabled = true; try { const c = await sbPost(`/auth/v1/factors/${app.id}/challenge`, {}, s.access_token), v = await sbPost(`/auth/v1/factors/${app.id}/verify`, { challenge_id: c.id, code: f.firstChild.value.trim() }, s.access_token); v.expires_at ||= Math.floor(Date.now() / 1000) + (v.expires_in || 3600); ok(v); }
      catch (x) { $('say').textContent = 'That code didn’t work. Try the newest one.'; f.firstChild.value = ''; f.firstChild.focus(); f.lastChild.disabled = false; } }; }); }
  localStorage.setItem(STORE, JSON.stringify(s)); return shopIn = true; };

// ── what the pages inside ask for ──
let again = 0;
addEventListener('message', e => { if (e.origin !== location.origin || !e.data?.ov) return; const m = e.data, from = Object.keys(F).find(k => F[k].contentWindow === e.source) || tab;
  if (m.ov === 'open' && /^(https?|mailto|tel|discord|roblox):/i.test(m.url)) open(m.url);
  else if (m.ov === 'ready') { const f = F[m.kind]; if (f) { f.ready = true; clearTimeout(f.t); show(); if (m.kind === 'cad') warm(); } }
  else if (m.ov === 'tab' && ME?.shop?.bots) pickTab('bots');
  else if (m.ov === 'home') { if (slug) frame('cad', cadUrl()); }
  else if (m.ov === 'signin') { if (Date.now() - again < 20000) return cover('You were signed out. Reload to sign in again.', [['Reload', () => location.reload()]]); again = Date.now(); start(); } });
$('tabs').onclick = e => { const t = e.target.closest('[data-t]')?.dataset.t; if (t && t !== tab) pickTab(t); };
$('again').onclick = () => { if (F[tab]) { const f = F[tab]; f.ready = false; cover('Loading', [], true); f.t = setTimeout(() => { f.ready = true; show(); }, 12000); try { f.contentWindow.location.reload(); } catch (e) { f.src = f.dataset.src; } } else pickTab(tab); };
$('out').onclick = () => { let p = ''; try { p = F[tab].contentWindow.location.pathname; } catch (e) {} open(tab === 'bots' ? SHOP + p.replace(/^\/bots/, '/dashboard') : `${CAD}/auth/discord?next=${encodeURIComponent(p || (slug ? '/' + slug : '/account'))}`); };
$('srv').onclick = () => { const M = $('menu'); M.hidden = !M.hidden; $('srv').setAttribute('aria-expanded', !M.hidden); if (M.hidden) return; M.textContent = ''; for (const s of ME.servers) { const b = document.createElement('button'); b.type = 'button'; b.role = 'menuitemradio'; b.textContent = s.name; b.setAttribute('aria-checked', s.slug === slug); b.onclick = () => { M.hidden = true; if (s.slug !== slug) server(s.slug); }; M.append(b); } };
addEventListener('click', e => { if (!e.target.closest('#srv,#menu')) { $('menu').hidden = true; $('srv').setAttribute('aria-expanded', 'false'); } }); addEventListener('blur', () => { $('menu').hidden = true; });

// ── a customer's own bot opens this under its own name and picture ──
let asked = false; const b64 = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const brand = APP === MAIN ? null : soon(fetch('/api/activity/app').then(r => r.json()), 4000, '').then(a => { if (!a.name) return; NAME = document.title = a.name; if (a.icon) for (const i of document.querySelectorAll('.lg,#cover>img')) { i.onerror = () => { i.onerror = null; i.src = i.dataset.own; }; i.dataset.own = i.src; i.src = a.icon; i.style.borderRadius = '22%'; i.alt = a.name; } }).catch(() => {});

// ── opening: always as whoever is using Discord right now, never whoever was here before on this computer ──
const start = async () => { cover('Signing you in'); for (const k of Object.keys(F)) { F[k].remove(); delete F[k]; } shopIn = null; $('bar').hidden = true; try { localStorage.removeItem(STORE); } catch (e) {}
  try { const verifier = APP === MAIN ? '' : b64(crypto.getRandomValues(new Uint8Array(48))), pkce = verifier ? { code_challenge: b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))), code_challenge_method: 'S256' } : {};
    const { code } = await sdk.commands.authorize({ client_id: APP, response_type: 'code', state: '', prompt: 'none', scope: ['identify', 'connections'], ...pkce });
    ME = await soon(post('/api/activity/login', { code, guild: sdk.guildId || '', ...(verifier ? { verifier } : {}) }, { 'x-oversite': '1' }), 25000, 'Signing in took too long. Try again.'); sdk.commands.authenticate({ access_token: ME.token }).catch(() => {}); delete ME.token; }
  catch (e) { const no = /denied|cancel|4001|4006/i.test(e?.message || '') || e?.code === 4001 || e?.code === 5000; return cover(no ? NAME + ' needs to know which Discord account is yours to open your CAD.' : e.message || 'Discord did not answer. Try again.', [[no ? 'Sign in' : 'Try again', start]]); }
  $('bar').hidden = false; $('tabs').hidden = !ME.shop?.bots; const one = ME.servers.length < 2 && (!ME.here || ME.servers.some(s => s.slug === ME.here.slug)); $('srv').disabled = one;
  slug = ME.here?.slug || (ME.servers.length === 1 ? ME.servers[0].slug : ''); $('srvN').textContent = ME.servers.find(s => s.slug === slug)?.name || ME.here?.name || '';
  pickTab(ME.shop?.bots && (ME.tab === 'bots' || (!asked && sdk.customId === 'dashboard') || (!ME.here && !ME.servers.length)) ? 'bots' : 'cad'); asked = true; };
(async () => { await brand; cover('Opening ' + NAME); try { sdk = new DiscordSDK(APP); phone = sdk.platform === 'mobile'; await soon(sdk.ready(), 15000, 'Discord did not answer.'); } catch (e) { return cover(NAME + ' could not connect to Discord. Close it and open it again.', [['Try again', () => location.reload()]]); } start(); })();
