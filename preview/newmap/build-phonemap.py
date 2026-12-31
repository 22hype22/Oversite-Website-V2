"""The phone's dark map (Maps and Orbit): coast, lots and buildings traced from the satellite picture, streets, dirt roads and
street names from streets.py → phonemap.json, in map units (0..2000).
Run from the repo root: python3 preview/newmap/build-phonemap.py   (needs numpy and opencv-python-headless)"""
import cv2, numpy as np, json, os, sys; sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import streets as ST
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
# streets: drawn as lines from streets.py, the owner's own map
def walk(p, step):   # points every `step` along a line
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.arange(0, d[-1] + step / 2, step); return np.c_[np.interp(t, d, p[:, 0]), np.interp(t, d, p[:, 1])]
def curve(p):   # smooth through every point (centripetal, so no loops where points sit close)
    p = np.r_[[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]]; o = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        t = np.cumsum([0] + [max(np.hypot(*(v - u)), .1) ** .5 for u, v in ((a, b), (b, c), (c, d))]); n = max(2, int(np.hypot(*(c - b)) / 4))
        for x in np.linspace(t[1], t[2], n, endpoint=False):
            m = lambda u, v, i, j: ((t[j] - x) * u + (x - t[i]) * v) / (t[j] - t[i])
            A1, A2, A3 = m(a, b, 0, 1), m(b, c, 1, 2), m(c, d, 2, 3); o.append(m(m(A1, A2, 0, 2), m(A2, A3, 1, 3), 1, 2))
    return np.array(o + [p[-2]])
def round_(L):   # straight runs, corners rounded by the radius given with them
    o = [np.array(L[0][:2])]
    for a, b, c in zip(L, L[1:], L[2:]):
        r = b[2] if len(b) > 2 else 0; q = np.array(b[:2]); u, v = np.array(a[:2]) - q, np.array(c[:2]) - q; u, v = u / np.hypot(*u), v / np.hypot(*v)
        o += [q + u * r * (1 - t) ** 2 + v * r * t ** 2 for t in np.linspace(0, 1, 9)] if r else [q]
    return np.array(o + [np.array(L[-1][:2])])
num = lambda s: [[float(v) for v in t.split(',')] for t in s.split()]
WAYS = {c: [curve(np.array(num(s))) for s in ST.C.get(c, [])] + [round_(num(s)) for s in ST.R.get(c, [])] for c in ('tr', 'ln', 'st', 'av', 'hw')}
WIDE = {'tr': 4, 'ln': 5, 'st': 7.5, 'av': 7.5, 'hw': 11}; road = np.zeros((NN, NN), U8)
for c, L in WAYS.items():
    for w in L: cv2.polylines(road, [(w * k * 16).astype(np.int32)], False, 1, int(WIDE[c] * k), cv2.LINE_8, 4)
lots = holes(soft(m | road, 4), 330)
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
line_ = lambda w: 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in w); poly = lambda L: ''.join('M' + 'L'.join(f'{x} {y}' for x, y in zip(q[::2], q[1::2])) + 'Z' for q in L)
names = []   # [name, x, y, angle] on the road's middle, never upside down
for n, at in ST.NAMES.items():
    for x, y in num(at):
        best = (9e9,)
        for c, L in WAYS.items():
            if (c == 'tr') != n.endswith(('Trail', 'Trail 61')): continue
            for w in L:
                w = walk(w, 2); d = np.hypot(*(w - (x, y)).T); j = d.argmin()
                if d[j] < best[0]: a, b2 = w[max(0, j - 8)], w[min(len(w) - 1, j + 8)]; best = (d[j], *(w[j] if d[j] < 7 and not n.startswith(('Highway', 'Freedom')) else (x, y)), np.arctan2(*(b2 - a)[::-1]))
        a = best[3]; a = a - np.pi if a > np.pi / 2 + .02 else a + np.pi if a <= -np.pi / 2 + .02 else a; names.append([n, round(best[1], 1), round(best[2], 1), round(a, 2)])
        if best[0] > 16: print('far from its road:', n, x, y, best[0])
out = {'land': path(land, .5, 3), 'lots': path(lots, .4, 1.5), 'fields': poly(ST.FIELDS), 'strip': poly(ST.STRIP), 'buildings': ''.join(b), 'lines': {c: [WIDE[c], ''.join(map(line_, L))] for c, L in WAYS.items()}, 'names': names}
json.dump(out, open('preview/newmap/phonemap.json', 'w'), separators=(',', ':')); print({a: len(v) for a, v in out.items()})
