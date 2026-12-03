# ERA (Redgum) 3D map for the CAD, built from the map's OBJ export: every part's real mesh, welded and simplified to a size a
# browser can draw, coloured from the place file (the OBJ came without its .mtl), the real terrain with the 2D map draped on it.
import sys, json, struct, re, io, numpy as np
from PIL import Image
from scipy.spatial import cKDTree
D = 'objsplit/'
V = np.load(D + 'v.npy'); F = np.load(D + 'f.npy'); G = [l.split() for l in open(D + 'g.txt')]
gmn, gmx = np.load(D + 'gmin.npy'), np.load(D + 'gmax.npy')
fv, ff = np.load(D + 'fill_v.npy'), np.load(D + 'fill_f.npy')   # terrain chunks the export lost (fill.py)
F = np.vstack([F, np.c_[ff + len(V) + 1, np.full(len(ff), len(G))]]).astype(np.int64); V = np.vstack([V, fv]); G.append([str(len(G)), 'TerrainFill', 'TerrainSolid'])
gmn = np.vstack([gmn, fv.min(0)]); gmx = np.vstack([gmx, fv.max(0)]); ng = len(G) + 1
names = [x[1] for x in G] + ['?']; mtl = [x[2] for x in G] + ['?']
gmn = np.vstack([gmn, [[0, 0, 0]]]); gmx = np.vstack([gmx, [[0, 0, 0]]])
TER = np.array([m == 'TerrainSolid' for m in mtl]); WAT = np.array([m == 'TerrainWater' for m in mtl])
ext = (gmx - gmn).max(1)
# colours: each group takes the colour of the place-file part at the same spot; a material name is one colour in the export
rb = np.load('rb.npz'); t = cKDTree(rb['C']); cen = (gmn + gmx) / 2
d, k = t.query(cen); hit = (d < 0.6) & ~TER & ~WAT
col = np.full((ng, 3), -1, int); col[hit] = rb['col'][k[hit]]; tr = np.zeros(ng); tr[hit] = rb['tr'][k[hit]]
by = {}
for i in np.where(hit)[0]: by.setdefault(mtl[i], []).append(tuple(col[i]))
mcol = {m: max(set(c), key=c.count) for m, c in by.items()}
for i in np.where(~hit)[0]: col[i] = mcol.get(mtl[i], (165, 165, 165))
print('matched groups', hit.sum(), 'of', (~TER & ~WAT).sum(), 'materials coloured', len(mcol), 'of', len(set(mtl)))
leaf = re.compile('lea|bush|tree|foliage|hedge|plant|grass|shrub'); trunk = re.compile('trunk|branch|log')
for i in range(ng):
    n = names[i].lower(); c = col[i]
    if leaf.search(n) and max(c) - min(c) < 40: h = (i * 2654435761) % 1000 / 1000; col[i] = (58 + 25 * h, 98 + 30 * h, 44 + 12 * h)
    elif trunk.search(n) and max(c) - min(c) < 25: col[i] = (92, 70, 50)
keep = ~(tr >= 0.9) & ((ext >= 1.2) | TER | WAT)
gid = F[:, 3]; F = F[keep[gid]]; gid = F[:, 3]; T = F[:, :3] - 1
a = V[T[:, 0]]; nrm = np.cross(V[T[:, 1]] - a, V[T[:, 2]] - a); down = nrm[:, 1] < -0.3 * np.linalg.norm(nrm, axis=1)
up = ~((TER | WAT)[gid] & down); F = F[up]; gid = gid[up]; T = T[up]   # the terrain's underside: never seen from above
print('faces kept', len(F))
# kind of each group: 0 parts, 1 small detail, 2 glass, 3 terrain, 4 water
kind = np.where(TER, 3, np.where(WAT, 4, np.where(tr >= 0.25, 2, np.where(ext < 5, 1, 0))))
cell = np.where(TER, 3.0, np.where(WAT, 4.0, np.clip(ext / 14, 0.12, 0.9)))
# weld + simplify: vertices of one group in the same cell become one (their mean); faces that collapse are dropped
# ground under the sea where the 2D map shows land (its water or cover was lost in the cut): lift it just above the sea
mp = np.asarray(Image.open(sys.argv[1]).convert('RGB').crop((0, 687, 2700, 687 + 1326)), np.int16)
tv = np.unique(T[TER[gid]].ravel()); low = tv[V[tv, 1] < -3.6]
px = ((V[low, 0] + 2650) * 0.5).astype(int); pz = ((V[low, 2] + 1950) * 0.5).astype(int); inside = (px >= 0) & (px < 2700) & (pz >= 0) & (pz < 1326)
r = np.zeros(len(low), bool); c = mp[pz[inside], px[inside]]; r[inside] = (c[:, 2] > c[:, 0] + 30) & (c[:, 2] > c[:, 1] + 5)   # water-blue on the map
V = V.copy(); V[low[~r], 1] = -3.6; print('ground lifted to sea level', (~r).sum(), 'kept as water', r.sum())
used = np.unique(T); vg = np.zeros(len(V), np.int32); vg[T[:, 0]] = gid; vg[T[:, 1]] = gid; vg[T[:, 2]] = gid
P = V[used]; g = vg[used]; vc = cell[g].astype(np.float64)
# terrain: big cells where the ground is flat, small ones on hills and banks (a plane fitted to each 24-stud block)
it = TER[g]; tp = P[it].astype(np.float64); B = 24; bx = np.floor(tp[:, 0] / B).astype(np.int64); bz = np.floor(tp[:, 2] / B).astype(np.int64); bk = (bx + 500) * 1000 + bz + 500
ub, bi = np.unique(bk, return_inverse=True); X = np.stack([tp[:, 0] - bx * B, tp[:, 2] - bz * B, np.ones(len(tp))], 1); y = tp[:, 1]
M = np.zeros((len(ub), 3, 3)); r = np.zeros((len(ub), 3))
for i in range(3):
    r[:, i] = np.bincount(bi, X[:, i] * y, len(ub))
    for j in range(3): M[:, i, j] = np.bincount(bi, X[:, i] * X[:, j], len(ub))
M += np.eye(3) * 1e-3; co = np.linalg.solve(M, r[..., None])[..., 0]; res = np.abs((X * co[bi]).sum(1) - y)
rmax = np.zeros(len(ub)); np.maximum.at(rmax, bi, res)
tc = np.where(rmax < 1.0, 12.0, np.where(rmax < 3.0, 8.0, 5.0)); vc[it] = tc[bi]
print('terrain blocks flat/mid/rough', (tc == 12).sum(), (tc == 6).sum(), (tc == 3).sum())
q = np.floor(P / vc[:, None]).astype(np.int64) + 50000; g = g.astype(np.int64); g[it] = ng + (vc[it]).astype(np.int64)
key = ((g.astype(np.int64) * 100000 + q[:, 0]) * 100000 + q[:, 2]) * 2000 + (q[:, 1] - 49000)
uk, cl = np.unique(key, return_inverse=True)
g = vg[used]; cnt = np.bincount(cl); CP = np.stack([np.bincount(cl, P[:, j]) / cnt for j in range(3)], 1).astype(np.float32); CG = np.zeros(len(uk), np.int32); CG[cl] = g
remap = np.zeros(len(V), np.int64); remap[used] = cl; T2 = remap[T]
ok = (T2[:, 0] != T2[:, 1]) & (T2[:, 1] != T2[:, 2]) & (T2[:, 0] != T2[:, 2]); T2 = T2[ok]
s = np.sort(T2, 1); _, ui = np.unique(s[:, 0] * len(uk) ** 2 + s[:, 1] * len(uk) + s[:, 2], return_index=True) if len(uk) < 2e6 else np.unique(s, axis=0, return_index=True)
T2 = T2[np.sort(ui)]; fg = CG[T2[:, 0]]
print('clusters', len(uk), 'faces after', len(T2))
# normals: smooth on terrain and water; elsewhere split by the face's main direction so boxes keep their edges
a, b, c_ = CP[T2[:, 0]], CP[T2[:, 1]], CP[T2[:, 2]]; FN = np.cross(b - a, c_ - a)
ax = np.abs(FN).argmax(1); sg = np.take_along_axis(FN, ax[:, None], 1)[:, 0] > 0; bucket = np.where(kind[fg] >= 3, 0, 1 + ax * 2 + sg)
ck = (T2.astype(np.int64) * 8 + bucket[:, None]).ravel(); uv, vi = np.unique(ck, return_inverse=True); T3 = vi.reshape(-1, 3)
src = uv // 8; NP = CP[src]; NG = CG[src]
NN = np.zeros((len(uv), 3)); 
for j in range(3): np.add.at(NN, T3[:, j], FN)
NN /= np.linalg.norm(NN, axis=1, keepdims=True) + 1e-9
print('vertices', len(uv))
# ── glTF ──
bin_ = bytearray(); views = []; accs = []; meshes = []; nodes = []
def view(data, target=None, stride=None):
    while len(bin_) % 4: bin_.append(0)
    v = {'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(data)}
    if target: v['target'] = target
    if stride: v['byteStride'] = stride
    bin_.extend(data); views.append(v); return len(views) - 1
def acc(arr, ctype, typ, target, norm=False, minmax=False, stride=None):
    a = {'bufferView': view(arr.tobytes(), target, stride), 'componentType': ctype, 'count': len(arr), 'type': typ}
    if norm: a['normalized'] = True
    if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    accs.append(a); return len(accs) - 1
def acc_q(Q):   # uint16 positions, 8-byte stride (KHR_mesh_quantization)
    a = {'bufferView': view(Q.tobytes(), 34962, 8), 'componentType': 5123, 'count': len(Q), 'type': 'VEC3', 'min': Q[:, :3].min(0).tolist(), 'max': Q[:, :3].max(0).tolist()}
    accs.append(a); return len(accs) - 1
mats = [{'name': 'Solid', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 1}},
        {'name': 'Glass', 'alphaMode': 'BLEND', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 0.45], 'metallicFactor': 0, 'roughnessFactor': 0.3}},
        {'name': 'Ground', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 1}},
        {'name': 'Water', 'alphaMode': 'BLEND', 'pbrMetallicRoughness': {'baseColorFactor': [0.24, 0.41, 0.45, 0.85], 'metallicFactor': 0, 'roughnessFactor': 0.2}}]
LABEL = {0: 'Parts', 1: 'Detail|small', 2: 'Glass', 3: 'Terrain', 4: 'Water ocean'}; MAT = {0: 0, 1: 0, 2: 1, 3: 2, 4: 3}; TILE = 512
fk = kind[fg]; cx = CP[T2, 0].mean(1); cz = CP[T2, 2].mean(1); tk = (np.floor(cx / TILE).astype(int) + 20) * 100 + np.floor(cz / TILE).astype(int) + 20
x0, z0 = -2650, -1950
for kd in range(4):
    for tt in np.unique(tk[fk == kd]):
        sel = (fk == kd) & (tk == tt); tri = T3[sel]; vs, inv = np.unique(tri, return_inverse=True); I = inv.reshape(-1).astype(np.uint32)
        Pp = NP[vs].astype(np.float32); lo = Pp.min(0); sc = np.maximum(Pp.max(0) - lo, 1e-3) / 65535; Q16 = np.zeros((len(vs), 4), np.uint16); Q16[:, :3] = np.round((Pp - lo) / sc); N8 = np.zeros((len(vs), 4), np.int8); N8[:, :3] = np.round(np.clip(NN[vs], -1, 1) * 127)
        att = {'POSITION': acc(Q16[:, :3].copy(), 5123, 'VEC3', 34962, minmax=True) if False else acc_q(Q16), 'NORMAL': acc(N8, 5120, 'VEC3', 34962, norm=True, stride=4)}
        if kd == 3: att['TEXCOORD_0'] = acc(np.stack([(Pp[:, 0] - x0) / 5400, (Pp[:, 2] - z0) / 2652], 1).astype(np.float32), 5126, 'VEC2', 34962)
        elif kd != 4: C4 = np.full((len(vs), 4), 255, np.uint8); C4[:, :3] = col[NG[vs]]; att['COLOR_0'] = acc(C4, 5121, 'VEC4', 34962, norm=True)
        small = len(vs) < 65536
        prim = {'attributes': att, 'indices': acc(I.astype(np.uint16) if small else I, 5123 if small else 5125, 'SCALAR', 34963), 'material': MAT[kd]}
        nm = f'{LABEL[kd]}|{tt // 100 - 20},{tt % 100 - 20}' if kd == 1 else f'{LABEL[kd]} {tt // 100 - 20},{tt % 100 - 20}'
        meshes.append({'name': nm, 'primitives': [prim]}); nodes.append({'name': nm, 'mesh': len(meshes) - 1, 'translation': lo.tolist(), 'scale': sc.tolist()})
# the sea: the viewer floods everything below the middle of a mesh named "ocean" (the export lost most of the water)
SP = np.array([[1800, -4, -900], [1801, -4, -900], [1800, -4, -899]], np.float32)
meshes.append({'name': 'Sea ocean', 'primitives': [{'attributes': {'POSITION': acc(SP, 5126, 'VEC3', 34962, minmax=True)}, 'indices': acc(np.array([0, 2, 1], np.uint16), 5123, 'SCALAR', 34963), 'material': 3}]})
nodes.append({'name': 'Sea ocean', 'mesh': len(meshes) - 1})
img = Image.open(sys.argv[1]).convert('RGB').crop((0, 687, 2700, 687 + 1326)); bio = io.BytesIO(); img.save(bio, 'JPEG', quality=86)
imgv = view(bio.getvalue())
gl = {'asset': {'version': '2.0', 'generator': 'oversite era build'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': [len(nodes)]}],
      'nodes': nodes + [{'name': 'Redgum', 'children': list(range(len(nodes)))}], 'meshes': meshes, 'materials': mats, 'accessors': accs, 'bufferViews': views,
      'images': [{'bufferView': imgv, 'mimeType': 'image/jpeg'}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}], 'textures': [{'sampler': 0, 'source': 0}],
      'buffers': [{'byteLength': 0}]}
while len(bin_) % 4: bin_.append(0)
gl['buffers'][0]['byteLength'] = len(bin_)
js = json.dumps(gl, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bin_
open(sys.argv[2], 'wb').write(out)
print('glb MB', round(len(out) / 1e6, 1), 'meshes', len(meshes), 'tris by kind', {LABEL[k]: int((fk == k).sum()) for k in range(5)})
