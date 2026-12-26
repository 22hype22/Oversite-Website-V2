// The map Replay and the phone app draw on: one canvas with the server's own map picture, dragged with a finger or the mouse and
// zoomed by pinching or the wheel. Positions are the game's own (ER:LC: 5355 across; ERA: studs), like minimap.js.
// ovMap(canvas, { game, off, draw(ctx, to, cam, w, h), onTap(x, z, px), onMove() }) -> { cam, redraw, go(x, z, scale), fit, paint(ctx, w, h, cam), size }
(() => { if (window.ovMap) return;
  window.ovMap = (cv, o = {}) => { const ERA = o.game === 'era', OX = ERA ? -2650 : 0, OZ = ERA ? -3324 : 0, SIZE = ERA ? 5400 : 5355, off = o.off || [0, 0];
    const img = new Image(); let hd = null, hdOn = false; img.onload = () => redraw(); img.src = ERA ? '/era-map.jpg' : '/liberty-county.jpg';
    const cam = { x: OX + SIZE / 2, z: OZ + SIZE / 2, s: 0 }; let W = 1, H = 1, raf = 0, moved = false;
    const least = (w, h) => Math.max(w, h) / SIZE * .98, clamp = () => { cam.s = Math.min(6, Math.max(least(W, H), cam.s)); const hw = Math.min(SIZE / 2, W / 2 / cam.s), hh = Math.min(SIZE / 2, H / 2 / cam.s);
      cam.x = Math.min(OX + SIZE - hw, Math.max(OX + hw, cam.x)); cam.z = Math.min(OZ + SIZE - hh, Math.max(OZ + hh, cam.z)); };
    const paint = (g, w, h, c) => { g.fillStyle = '#14262b'; g.fillRect(0, 0, w, h); const to = (x, z) => [(x - c.x) * c.s + w / 2, (z - c.z) * c.s + h / 2];
      const pic = hdOn && c.s > .7 ? hd : img; if (pic.complete && pic.naturalWidth) { const [x, y] = to(OX - off[0], OZ - off[1]); g.imageSmoothingQuality = 'high'; g.drawImage(pic, x, y, SIZE * c.s, SIZE * c.s); }
      g.fillStyle = 'rgba(8,12,14,.28)'; g.fillRect(0, 0, w, h); o.draw && o.draw(g, to, c, w, h); };
    const size = () => { const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); W = Math.max(1, r.width); H = Math.max(1, r.height); if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); } if (!cam.s) cam.s = least(W, H); clamp(); return d; };
    // the sharpest picture is big, so it's only fetched when someone zooms in on a computer
    const wantHd = () => { if (hd || ERA || cam.s < .7 || matchMedia('(pointer: coarse)').matches) return; hd = new Image(); hd.onload = () => { hdOn = true; redraw(); }; hd.src = '/liberty-county-hd.jpg'; };
    const redraw = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (!cv.isConnected || !cv.offsetParent) return; const d = size(), g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); wantHd(); paint(g, W, H, cam); }); };
    const at = (px, py) => [(px - W / 2) / cam.s + cam.x, (py - H / 2) / cam.s + cam.z];
    const zoom = (f, px, py) => { const [x, z] = at(px, py); cam.s *= f; cam.s = Math.min(6, Math.max(least(W, H), cam.s)); cam.x = x - (px - W / 2) / cam.s; cam.z = z - (py - H / 2) / cam.s; clamp(); redraw(); };
    const P = new Map(); let pin = 0; cv.style.touchAction = 'none'; const loc = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch (x) {} P.set(e.pointerId, loc(e)); if (P.size === 1) moved = false; if (P.size === 2) { const [a, b] = [...P.values()]; pin = Math.hypot(a[0] - b[0], a[1] - b[1]); moved = true; } });
    cv.addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p) return; const n = loc(e); if (P.size === 1) { const dx = n[0] - p[0], dy = n[1] - p[1]; if (!moved && Math.hypot(dx, dy) < 5) return; moved = true; cam.x -= dx / cam.s; cam.z -= dy / cam.s; clamp(); o.onMove && o.onMove(); redraw(); }
      P.set(e.pointerId, n); if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pin && d) zoom(d / pin, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pin = d; o.onMove && o.onMove(); } });
    const up = e => { if (P.delete(e.pointerId) && !P.size && !moved && e.type === 'pointerup' && o.onTap) { const [px, py] = loc(e); o.onTap(...at(px, py), 1 / cam.s); } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016)), ...loc(e)); }, { passive: false });
    if (window.ResizeObserver) new ResizeObserver(redraw).observe(cv);
    return { cam, redraw, paint, zoom: f => zoom(f, W / 2, H / 2), go: (x, z, s) => { size(); cam.x = x; cam.z = z; if (s) cam.s = s; clamp(); redraw(); }, fit: () => { size(); cam.s = 0; cam.x = OX + SIZE / 2; cam.z = OZ + SIZE / 2; size(); redraw(); }, size: SIZE, perM: .28 /* metres in one unit of the game's positions */ }; }; })();
