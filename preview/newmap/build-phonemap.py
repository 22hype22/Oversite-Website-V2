"""The phone's dark map (Maps and Orbit): real road, lot, coast and building shapes traced from the satellite picture → phonemap.json, one path per layer
in map units (0..2000). Asphalt in the picture is one exact colour, and roadnet.json says which asphalt is a road.
Run from the repo root: python3 preview/newmap/build-phonemap.py   (needs numpy and opencv-python-headless)"""
import cv2, numpy as np, json
im = cv2.imread('preview/liberty-county-hd.jpg')[:, :, ::-1].astype(np.int16); NN = im.shape[0]; k = NN / 2000
G = json.load(open('preview/newmap/roadnet.json')); B = json.load(open('preview/liberty-county-3d.json'))['buildings']
el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)); mo = cv2.morphologyEx; U8 = np.uint8
near = lambda c, t: (np.abs(im - np.array(c)).max(2) <= t).astype(U8)
def holes(m, a):
    n, L, s, _ = cv2.connectedComponentsWithStats(1 - m, connectivity=4); f = s[:, 4] < a; f[0] = False; m = m.copy(); m[f[L]] = 1; return m
def specks(m, a):
    n, L, s, _ = cv2.connectedComponentsWithStats(m, connectivity=4); f = s[:, 4] >= a; f[0] = False; return f[L].astype(U8)
soft = lambda m, s: (cv2.GaussianBlur(m.astype(np.float32), (0, 0), s) > .5).astype(U8)
pts = lambda e: (np.array(e[6]).reshape(-1, 2) * k * 16).astype(np.int32)
def lines(sel, w):
    z = np.zeros((NN, NN), U8)
    for e in G['edges']:
        if not e[7] and sel(e): cv2.polylines(z, [pts(e)], False, 1, max(1, int(w * k)), cv2.LINE_8, 4)
    return z
line = lines(lambda e: True, 1)
# asphalt, its yellow and white paint, and close to a line also asphalt on a slope, which the picture shades a little differently
lo, hi = im.min(2), im.max(2); byline = cv2.dilate(line, el(int(4.6 * k))); paint = near((172, 134, 44), 40) & cv2.dilate(near((116, 116, 118), 5), el(4))
m = near((116, 116, 118), 5) | paint | (((hi - lo <= 9) & (lo >= 84) & (hi <= 129)).astype(U8) & byline); m = cv2.medianBlur(m * 255, 5) // 255
m = mo(mo(m, cv2.MORPH_CLOSE, el(3)), cv2.MORPH_OPEN, el(4))
n, L = cv2.connectedComponents(m, connectivity=4); c = np.bincount(L[line > 0], minlength=n); keep = c > 25; keep[0] = False; m = keep[L].astype(U8)
m[cv2.distanceTransform(1 - line, cv2.DIST_L2, 5) > 26 * k] = 0
# where the picture hides the road (trees, bridges, shade), its line fills in at a road's width
gap = lines(lambda e: not e[4], .6) & (1 - cv2.dilate(m, el(2))); gap = specks(gap, 25)
m |= cv2.dilate(gap, el(int(3.1 * k)))
m = holes(m, 330); half = cv2.distanceTransform(m, cv2.DIST_L2, 5) / k
# streets: lines joined straight on through every junction. A long run is a street, and so is a shorter one with curbs a street's width apart; what's left is lots and driveways
E = [e for e in G['edges'] if not e[7]]; P = [np.array(e[6]).reshape(-1, 2) for e in E]
def walk(p, step):   # points every `step` along a line
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.arange(0, d[-1] + step / 2, step); return np.c_[np.interp(t, d, p[:, 0]), np.interp(t, d, p[:, 1])], d[-1]
def way(p):   # which way it leaves its first point
    q, l = walk(p, 1); v = q[min(len(q) - 1, 12)] - q[min(len(q) - 1, 1)] if len(q) > 3 else p[-1] - p[0]; return np.arctan2(v[1], v[0])
ends = {}
for i, e in enumerate(E):
    ends.setdefault(e[0], []).append((i, 0, way(P[i]))); ends.setdefault(e[1], []).append((i, 1, way(P[i][::-1])))
link = {}
for L in ends.values():
    c = sorted((abs(np.pi - abs((a[2] - b[2] + np.pi) % (2 * np.pi) - np.pi)), a[:2], b[:2]) for x, a in enumerate(L) for b in L[x + 1:] if a[0] != b[0])
    for t, a, b in c:
        if t < .62 and a not in link and b not in link: link[a] = b; link[b] = a
used, runs = set(), []
for i in range(len(E)):
    if i in used: continue
    s0 = (i, 0); seen = {i}
    while s0 in link and link[s0][0] not in seen: a = link[s0]; seen.add(a[0]); s0 = (a[0], 1 - a[1])
    q, cur, ids = [], s0, []
    while True:
        a, d = cur; ids.append(a); used.add(a); p = P[a] if d == 0 else P[a][::-1]; q += list(p if not q else p[1:]); n = link.get((a, 1 - d))
        if not n or n[0] in used: break
        cur = n
    runs.append((np.array(q), ids))
def street(q, ids):
    w, l = walk(q, 1); h = half[np.clip((w[:, 1] * k).astype(int), 0, NN - 1), np.clip((w[:, 0] * k).astype(int), 0, NN - 1)]; lot = sum(E[i][2] for i in ids if E[i][4]) / max(l, 1); mid = np.median(h); tight = ((h > 2.5) & (h < 4.7)).mean()
    ok = lot < .4 and (l > 150 and tight > .25 or l > 260 or l > 34 and tight > .72 and 2.8 < mid < 4.4)
    return ok, l, mid
road = np.zeros((NN, NN), U8)
for q, ids in runs:
    ok, l, mid = street(q, ids)
    if not ok: continue
    w, _ = walk(q, 1.5); n = 5; pad = np.r_[np.repeat(w[:1], n, 0), w, np.repeat(w[-1:], n, 0)]; w = np.c_[[np.convolve(pad[:, x], np.ones(2 * n + 1) / (2 * n + 1), 'valid') for x in (0, 1)]].T
    at = lambda g: g[np.clip((w[:, 1] * k).astype(int), 0, NN - 1), np.clip((w[:, 0] * k).astype(int), 0, NN - 1)]; r = 4.1 if l < 420 else min(9, max(4.1, mid + 1.5))
    fit = np.convolve(np.r_[[1] * 6, at(half) < r + .7, [1] * 6], np.ones(13) / 13, 'valid') > .6   # only where it has its own curbs; beside an open lot the straight runs below decide
    if l > 700: fit[:] = True
    z = np.flatnonzero(fit)
    for a, b in zip(z[:-1], z[1:]):
        if b - a < 22: fit[a:b] = True   # a short break is a junction or a lot beside it
    for a, b, o in zip(w[:-1], w[1:], fit):
        if o: cv2.polylines(road, [(np.array([a, b]) * k * 16).astype(np.int32)], False, 1, int(2 * r * k), cv2.LINE_8, 4)
# the towns are laid out square: a straight strip of asphalt this long is a street, whatever it runs past
run, thick = int(74 * k), int(5.6 * k)
road |= mo(m, cv2.MORPH_OPEN, np.ones((thick, run), U8)) | mo(m, cv2.MORPH_OPEN, np.ones((run, thick), U8))
road = specks(mo(road & m, cv2.MORPH_OPEN, el(int(1.9 * k))), int(200 * k * k)); road = holes(soft(road, 4), 330); lots = holes(soft(m | road, 4), 330)
town = cv2.distanceTransform(1 - m, cv2.DIST_L2, 5) / k   # boxes far from any asphalt are rocks
water = soft(specks(holes(mo(near((62, 105, 114), 14), cv2.MORPH_CLOSE, el(5)), int(120 * k * k)), int(300 * k * k)), 6)
land = specks(1 - water, int(60 * k * k))
def path(m, eps, r):
    o = []
    for c in cv2.findContours(m, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)[0]:
        if cv2.contourArea(c) < 14 * k: continue
        q = cv2.approxPolyDP(c, eps * k, True).reshape(-1, 2) / k
        if len(q) < 3: continue
        s = []   # corners cut and rounded
        for i, p in enumerate(q):
            for z in (q[i - 1], q[(i + 1) % len(q)]):
                d = np.hypot(*(z - p)); s.append(p + (z - p) * min(.5, r / max(d, .01)))
        f = lambda p: f'{p[0]:.1f} {p[1]:.1f}'
        o.append('M' + f(s[0]) + ''.join(f'Q{f(q[i])} {f(s[2 * i + 1])}' + (f'L{f(s[2 * i + 2])}' if i < len(q) - 1 else '') for i in range(len(q))) + 'Z')
    return ''.join(o)
b = []
for x, y, w, h, a, *_ in B:
    c, s = np.cos(a), np.sin(a); q = [(x + u * w / 2 * c - v * h / 2 * s, y + u * w / 2 * s + v * h / 2 * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    X, Y = int(x * k), int(y * k)
    z = np.zeros((int(60 * k),) * 2, U8); ox, oy = X - len(z) // 2, Y - len(z) // 2; cv2.fillPoly(z, [((np.array(q) * k - (ox, oy)) * 1).astype(np.int32)], 1); t = road[max(0, oy):oy + len(z), max(0, ox):ox + len(z)]
    if t.shape != z.shape or town[Y, X] > 30 or (t & z).sum() > .12 * max(1, z.sum()) or w * h < 20 or max(w, h) / max(.1, min(w, h)) > 6: continue
    b.append('M' + 'L'.join(f'{p[0]:.1f} {p[1]:.1f}' for p in q) + 'Z')
out = {'land': path(land, .5, 3), 'lots': path(lots, .4, 1.5), 'roads': path(road, .42, 2.2), 'buildings': ''.join(b)}
json.dump(out, open('preview/newmap/phonemap.json', 'w'), separators=(',', ':')); print({a: len(v) for a, v in out.items()})
