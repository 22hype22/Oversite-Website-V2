# ERA (Redgum) 3D map for the CAD, built from the map's Roblox place file: every plain part in its real shape and colour,
# custom meshes (which Roblox only serves to a signed-in account) as their bounding shape: trees and bushes as rounded
# crowns on a trunk, other large meshes and unions as blocks. The ground is the ERA 2D map picture at road level.
import sys, pickle, json, struct, math, numpy as np; sys.path.insert(0, '.')
from geom import rotmat
from PIL import Image
ic, pr, pa = pickle.load(open('parsed.pkl', 'rb')); ex = pickle.load(open('extra.pkl', 'rb'))
nm = lambda x: pr.get(x, {}).get('Name', b'').decode('utf8', 'replace')
has_sm = {pa[x] for x in ic if ic[x] == 'SpecialMesh'}
GROUND_Y = 2.0

def box():
    v = []; n = []; idx = []
    for ax in range(3):
        for s in (-1, 1):
            u, w = [a for a in range(3) if a != ax]
            base = len(v)
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = [0, 0, 0]; p[ax] = s; p[u] = a; p[w] = b; v.append(p); nn = [0, 0, 0]; nn[ax] = s; n.append(nn)
            q = [base, base + 1, base + 2, base, base + 2, base + 3]
            # outward winding
            pa_ = np.array(v[base]); pb = np.array(v[base + 1]); pc = np.array(v[base + 2])
            if np.dot(np.cross(pb - pa_, pc - pa_), n[base]) < 0: q = [base, base + 2, base + 1, base, base + 3, base + 2]
            idx += q
    return np.array(v, float) * 0.5, np.array(n, float), np.array(idx)
def tri_mesh(verts, faces):   # flat shaded
    v = []; n = []; idx = []
    for f in faces:
        a, b, c = (np.array(verts[i], float) for i in f); nn = np.cross(b - a, c - a); nn /= np.linalg.norm(nn) or 1
        base = len(v); v += [a, b, c]; n += [nn] * 3; idx += [base, base + 1, base + 2]
    return np.array(v), np.array(n), np.array(idx)
def wedge():   # slope rises from the front (-Z) bottom edge to the back (+Z) top edge
    P = [(-.5, -.5, -.5), (.5, -.5, -.5), (.5, -.5, .5), (-.5, -.5, .5), (-.5, .5, .5), (.5, .5, .5)]
    F = [(0, 2, 1), (0, 3, 2), (3, 4, 5), (3, 5, 2), (0, 1, 5), (0, 5, 4), (0, 4, 3), (1, 2, 5)]
    v, n, i = tri_mesh(P, F)
    c = v.reshape(-1, 3, 3).mean(1); fix = (np.einsum('ij,ij->i', n[::3], c) < 0)   # make every face point outward
    for k in np.nonzero(fix)[0]: i[3 * k + 1], i[3 * k + 2] = i[3 * k + 2], i[3 * k + 1]; n[3 * k:3 * k + 3] *= -1
    return v, n, i
def cylinder(seg=12, axis=0):
    v = []; n = []; idx = []
    for k in range(seg):
        a0, a1 = 2 * math.pi * k / seg, 2 * math.pi * (k + 1) / seg
        c0, s0, c1, s1 = math.cos(a0) / 2, math.sin(a0) / 2, math.cos(a1) / 2, math.sin(a1) / 2
        base = len(v); v += [(-.5, c0, s0), (.5, c0, s0), (.5, c1, s1), (-.5, c1, s1)]
        n += [(0, math.cos(a0), math.sin(a0))] * 2 + [(0, math.cos(a1), math.sin(a1))] * 2; idx += [base, base + 2, base + 1, base, base + 3, base + 2]
        for sx in (-.5, .5):
            b = len(v); v += [(sx, 0, 0), (sx, c0, s0), (sx, c1, s1)]; n += [(1 if sx > 0 else -1, 0, 0)] * 3
            idx += [b, b + 1, b + 2] if sx > 0 else [b, b + 2, b + 1]
    v = np.array(v, float); n = np.array(n, float)
    if axis == 1: v = v[:, [1, 0, 2]]; n = n[:, [1, 0, 2]]; idx = [x for t in range(0, len(idx), 3) for x in (idx[t], idx[t + 2], idx[t + 1])]
    return v, n, np.array(idx)
def sphere(sub=1):
    t = (1 + 5 ** .5) / 2
    P = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    P = [np.array(p) / np.linalg.norm(p) for p in P]
    for _ in range(sub):
        mid = {}; F2 = []
        def m(a, b):
            k = (min(a, b), max(a, b))
            if k not in mid: q = (P[a] + P[b]); P.append(q / np.linalg.norm(q)); mid[k] = len(P) - 1
            return mid[k]
        for a, b, c in F: ab, bc, ca = m(a, b), m(b, c), m(c, a); F2 += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        F = F2
    P = np.array(P) * 0.5
    return P, P * 2, np.array([i for f in F for i in f])
SHAPES = {'box': box(), 'wedge': wedge(), 'cyl': cylinder(), 'ball': sphere(1), 'trunk': cylinder(8, 1), 'crown': sphere(1)}

TILE = 512
buckets = {}   # (group, tile) -> lists
def add(group, shape, size, pos, R, col):
    v, n, i = SHAPES[shape]
    S = np.array(size, float); P = (v * S) @ R.T + pos
    N = (n / np.where(S == 0, 1, S)) @ R.T; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    key = (group, int(pos[0] // TILE), int(pos[2] // TILE)); b = buckets.setdefault(key, [[], [], [], [], 0])
    b[0].append(P); b[1].append(N); b[2].append(np.tile(col, (len(P), 1))); b[3].append(i + b[4]); b[4] += len(P)

stats = {}
for x, c in ic.items():
    if c not in ('Part', 'WedgePart', 'CornerWedgePart', 'MeshPart', 'UnionOperation'): continue
    p = pr.get(x, {})
    if 'CFrame' not in p or 'size' not in p: continue
    tr = p.get('Transparency', 0)
    if tr >= 0.9: continue
    (px, py, pz), r = p['CFrame']; R = rotmat(r); pos = np.array([px, py, pz]); size = p['size']
    col = np.array(p.get('Color3uint8', (160, 160, 160)), np.uint8); name = nm(x).lower()
    if max(size) > 3000: continue
    glass = tr >= 0.25
    if c in ('Part', 'WedgePart', 'CornerWedgePart'):
        if x in has_sm: continue   # grass clumps and the like: their mesh is a Roblox download
        shp = {0: 'ball', 2: 'cyl', 3: 'wedge'}.get(ex.get(x, {}).get('shape'), 'box') if c == 'Part' else ('wedge' if c == 'WedgePart' else 'box')
        flat = size[1] < 3 and py + size[1] / 2 < 4.5 and shp == 'box'
        group = 'Glass' if glass else 'Road' if flat else 'Parts'
    else:
        big = max(size)
        if c == 'MeshPart' and any(k in name for k in ('lea', 'bush', 'tres', 'tree', 'plant', 'foliage', 'hedge')):
            shp, group = 'crown', 'Trees'
            if max(col) - min(col) < 40:   # the leaves' colour is in a Roblox texture; the part itself is grey: use a leaf green
                h = (x * 2654435761) % 1000 / 1000; col = np.array([58 + 25 * h, 98 + 30 * h, 44 + 12 * h], np.uint8)
        elif c == 'MeshPart' and 'trunk' in name:
            shp, group = 'trunk', 'Trees'
            if max(col) - min(col) < 25: col = np.array([92, 70, 50], np.uint8)
        elif big < 4: continue   # small props
        else: shp, group = 'box', 'Glass' if glass else 'Parts'
    add(group, shp, size, pos, R, col); stats[group] = stats.get(group, 0) + 1
print('objects', stats)

# ── glTF ──
bin_ = bytearray(); views = []; accs = []; meshes = []; nodes = []; mats = []
def view(data, target=None, stride=None):
    while len(bin_) % 4: bin_.append(0)
    off = len(bin_); bin_.extend(data); views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data), **({'target': target} if target else {}), **({'byteStride': stride} if stride else {})}); return len(views) - 1
def acc(arr, ctype, typ, target, norm=False, minmax=False, stride=None):
    a = {'bufferView': view(arr.tobytes(), target, stride), 'componentType': ctype, 'count': len(arr), 'type': typ}
    if norm: a['normalized'] = True
    if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    accs.append(a); return len(accs) - 1
MAT = {'Parts': 0, 'Road': 0, 'Trees': 0, 'Glass': 1}
mats = [{'name': 'Solid', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 1}},
        {'name': 'Glass', 'alphaMode': 'BLEND', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 0.45], 'metallicFactor': 0, 'roughnessFactor': 0.3}},
        {'name': 'Ground', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 1}}]
for (group, tx, tz), (P, N, C, I, _) in sorted(buckets.items()):
    P = np.concatenate(P).astype(np.float32); N = np.concatenate(N); C = np.concatenate(C).astype(np.uint8); I = np.concatenate(I)
    N8 = np.zeros((len(N), 4), np.int8); N8[:, :3] = np.round(np.clip(N, -1, 1) * 127)   # normals as bytes (KHR_mesh_quantization)
    C4 = np.full((len(C), 4), 255, np.uint8); C4[:, :3] = C
    small = len(P) < 65536
    prim = {'attributes': {'POSITION': acc(P, 5126, 'VEC3', 34962, minmax=True), 'NORMAL': acc(N8, 5120, 'VEC3', 34962, norm=True, stride=4), 'COLOR_0': acc(C4, 5121, 'VEC4', 34962, norm=True)},
            'indices': acc(I.astype(np.uint16 if small else np.uint32), 5123 if small else 5125, 'SCALAR', 34963), 'material': MAT[group]}
    meshes.append({'name': f'{group} {tx},{tz}', 'primitives': [prim]}); nodes.append({'name': f'{group} {tx},{tz}', 'mesh': len(meshes) - 1})
# ground: the 2D map picture (2 studs a pixel), x -2650..2750, z -1950..702, at road level
x0, x1, z0, z1 = -2650, -2650 + 2700 * 2, -1950, -1950 + 1326 * 2
GP = np.array([[x0, GROUND_Y, z0], [x1, GROUND_Y, z0], [x1, GROUND_Y, z1], [x0, GROUND_Y, z1]], np.float32)
GN = np.tile(np.array([[0, 1, 0]], np.float32), (4, 1)); GT = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], np.float32); GI = np.array([0, 2, 1, 0, 3, 2], np.uint32)
meshes.append({'name': 'Terrain', 'primitives': [{'attributes': {'POSITION': acc(GP, 5126, 'VEC3', 34962, minmax=True), 'NORMAL': acc(GN, 5126, 'VEC3', 34962), 'TEXCOORD_0': acc(GT, 5126, 'VEC2', 34962)}, 'indices': acc(GI, 5125, 'SCALAR', 34963), 'material': 2}]})
nodes.append({'name': 'Terrain', 'mesh': len(meshes) - 1})
import io
img = Image.open(sys.argv[1]).convert('RGB').crop((0, 687, 2700, 687 + 1326)); bio = io.BytesIO(); img.save(bio, 'JPEG', quality=86)
imgv = view(bio.getvalue())
gl = {'asset': {'version': '2.0', 'generator': 'oversite era build'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': [len(nodes)]}],
      'nodes': nodes + [{'name': 'Redgum', 'children': list(range(len(nodes)))}], 'meshes': meshes, 'materials': mats, 'accessors': accs, 'bufferViews': views,
      'images': [{'bufferView': imgv, 'mimeType': 'image/jpeg'}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}], 'textures': [{'sampler': 0, 'source': 0}],
      'buffers': [{'byteLength': 0}]}
while len(bin_) % 4: bin_.append(0)
gl['buffers'][0]['byteLength'] = len(bin_)
js = json.dumps(gl, separators=(',', ':')).encode();
while len(js) % 4: js += b' '
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bin_
open(sys.argv[2], 'wb').write(out); print('glb MB', round(len(out) / 1e6, 1), 'meshes', len(meshes), 'tris', sum(accs[m['primitives'][0]['indices']]['count'] for m in meshes) // 3)
