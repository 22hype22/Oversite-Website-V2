# Terrain chunks the OBJ export lost (it was cut off at the end): fill each with ground at heights blended from the terrain around it
import numpy as np
V = np.load('objsplit/v.npy'); F = np.load('objsplit/f.npy'); G = [l.split() for l in open('objsplit/g.txt')]
t = np.array([x[2] == 'TerrainSolid' for x in G] + [False]); f = F[t[F[:, 3]]]; T = f[:, :3] - 1
a = V[T[:, 0]]; n = np.cross(V[T[:, 1]] - a, V[T[:, 2]] - a); up = n[:, 1] > 0.3 * np.linalg.norm(n, axis=1)
P = V[T[up].ravel()].astype(np.float64)
X0, Z0, C, CH = -2816, -2304, 8, 128   # 8-stud height cells, 128-stud chunks (chunk edges at multiples of 128)
W, H = 5632 // C, 3584 // C; ix = ((P[:, 0] - X0) // C).astype(int); iz = ((P[:, 2] - Z0) // C).astype(int)
h = np.full((H, W), np.nan); hm = np.full((H, W), -1e9); np.maximum.at(hm, (iz, ix), P[:, 1]); h[hm > -1e8] = hm[hm > -1e8]
k = CH // C; ch = (~np.isnan(h)).reshape(H // k, k, W // k, k).mean(axis=(1, 3)) > 0.25   # chunk has terrain (neighbours overlap its edge by a stud or two)
miss = np.zeros_like(ch); changed = True
while changed:
    have = ch | miss; R = 5   # enclosed: ground within R chunks on both sides, east and west or north and south
    def side(a, ax, rev):
        b = np.flip(a, ax) if rev else a; c = np.zeros(b.shape, bool)
        for d in range(1, R + 1): c |= np.roll(b, d, ax) & (np.arange(b.shape[ax]) >= d if ax == 0 else np.arange(b.shape[ax]) >= d)[(slice(None), None) if ax == 0 else (None, slice(None))]
        return np.flip(c, ax) if rev else c
    enc = (side(have, 0, False) & side(have, 0, True)) | (side(have, 1, False) & side(have, 1, True))
    new = ~have & enc; new[:, : (900 - X0) // CH] = False   # only the cut-off east side
    changed = new.any(); miss |= new
print('chunks filled', miss.sum())
fillc = np.repeat(np.repeat(miss, k, 0), k, 1); known = ~np.isnan(h) & ~(fillc & ~np.repeat(np.repeat(ch, k, 0), k, 1))
g = np.where(known, h, np.nanmean(h)); 
for _ in range(1500):   # blend: each unknown cell becomes the average of its neighbours
    s = g.copy(); s[1:-1, 1:-1] = (g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:]) / 4; g = np.where(known, h, s)
g = np.maximum(g, -2.5)   # filled ground stays land: the sea is at -4
verts = []; faces = []
for cz, cx in zip(*np.where(miss)):
    base = len(verts)
    for j in range(k + 1):
        for i in range(k + 1):
            gz = min(cz * k + j, H - 1); gx = min(cx * k + i, W - 1); verts.append((X0 + (cx * k + i) * C, g[gz, gx], Z0 + (cz * k + j) * C))
    for j in range(k):
        for i in range(k):
            q = base + j * (k + 1) + i; faces += [(q, q + k + 1, q + 1), (q + 1, q + k + 1, q + k + 2)]
# cells left empty inside chunks the export only half wrote: 4-stud squares no triangle covers, same blend
C2 = 2; tri = V[T[up]].astype(np.float64); cov = np.zeros((H * 4, W * 4), bool)   # 2-stud coverage from points across each triangle
for w in [(1/3, 1/3, 1/3), (1, 0, 0), (0, 1, 0), (0, 0, 1), (.5, .5, 0), (0, .5, .5), (.5, 0, .5), (2/3, 1/6, 1/6), (1/6, 2/3, 1/6), (1/6, 1/6, 2/3)]:
    p = tri[:, 0] * w[0] + tri[:, 1] * w[1] + tri[:, 2] * w[2]; cov[((p[:, 2] - Z0) // C2).astype(int), ((p[:, 0] - X0) // C2).astype(int)] = True
kn = cov.reshape(H * 2, 2, W * 2, 2).any(axis=(1, 3)); H4, W4 = kn.shape; R2 = 24
def reach(a, ax, rev):
    b = np.flip(a, ax) if rev else a; ar = np.arange(b.shape[ax])[(slice(None), None) if ax == 0 else (None, slice(None))]
    c = np.maximum.accumulate(np.where(b, ar, -999), axis=ax); d = ar - c <= R2
    return np.flip(d, ax) if rev else d
f4 = np.repeat(np.repeat(fillc, 2, 0), 2, 1); kf = kn | f4
enc = (reach(kf, 0, False) & reach(kf, 0, True)) | (reach(kf, 1, False) & reach(kf, 1, True))
cells = ~kn & enc & ~np.repeat(np.repeat(fillc, 2, 0), 2, 1); cells[:, : (900 - X0) // 4] = False
for gz, gx in zip(*np.where(cells)):
    base = len(verts); y = lambda j, i: g[min((gz + j) // 2, H - 1), min((gx + i) // 2, W - 1)]
    verts += [(X0 + gx * 4, y(0, 0), Z0 + gz * 4), (X0 + gx * 4 + 4, y(0, 1), Z0 + gz * 4), (X0 + gx * 4, y(1, 0), Z0 + gz * 4 + 4), (X0 + gx * 4 + 4, y(1, 1), Z0 + gz * 4 + 4)]
    faces += [(base, base + 2, base + 1), (base + 1, base + 2, base + 3)]
print('cells filled', cells.sum())
np.save('objsplit/fill_v.npy', np.array(verts, np.float32)); np.save('objsplit/fill_f.npy', np.array(faces, np.int32)); print('fill tris', len(faces))
