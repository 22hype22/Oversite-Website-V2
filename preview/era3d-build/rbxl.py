# Minimal reader for Roblox binary place files: classes, instances, parents and the properties we need.
import struct, lz4.block, zstandard, sys
def chunks(d):
    i = 32
    while i < len(d):
        name = d[i:i+4]; cl, ul = struct.unpack('<II', d[i+4:i+12]); i += 16
        if cl == 0: body = d[i:i+ul]; i += ul
        else:
            raw = d[i:i+cl]; i += cl
            body = zstandard.ZstdDecompressor().decompress(raw, max_output_size=ul) if raw[:4] == b'\x28\xb5\x2f\xfd' else lz4.block.decompress(raw, uncompressed_size=ul)
        yield name, body
        if name == b'END\x00': break
def ints(b, n):  # interleaved, zigzag, big-endian
    out = []
    for k in range(n):
        v = (b[k] << 24) | (b[n+k] << 16) | (b[2*n+k] << 8) | b[3*n+k]
        out.append((v >> 1) ^ -(v & 1))
    return out
def uints(b, n): return [(b[k] << 24) | (b[n+k] << 16) | (b[2*n+k] << 8) | b[3*n+k] for k in range(n)]
def floats(b, n):
    out = []
    for v in uints(b, n):
        v = ((v >> 1) | ((v & 1) << 31)) & 0xffffffff
        out.append(struct.unpack('<f', struct.pack('<I', v))[0])
    return out
def refs(b, n):
    r = ints(b, n); acc = 0; out = []
    for v in r: acc += v; out.append(acc)
    return out
def load(path, want=None):
    d = open(path, 'rb').read()
    classes = {}; inst_class = {}; props = {}; parent = {}
    for name, b in chunks(d):
        if name == b'INST':
            cid, ln = struct.unpack('<II', b[:8]); cname = b[8:8+ln].decode(); p = 8 + ln
            obj = b[p]; n = struct.unpack('<I', b[p+1:p+5])[0]; ids = refs(b[p+5:p+5+4*n], n)
            classes[cid] = (cname, ids)
            for x in ids: inst_class[x] = cname
        elif name == b'PROP':
            cid, ln = struct.unpack('<II', b[:8]); pname = b[8:8+ln].decode(); p = 8 + ln; t = b[p]; p += 1
            cname, ids = classes[cid]; n = len(ids)
            if want and pname not in want: continue
            v = None
            if t == 1:  # string
                v = []
                for _ in range(n):
                    l = struct.unpack('<I', b[p:p+4])[0]; v.append(b[p+4:p+4+l]); p += 4 + l
            elif t == 2: v = list(b[p:p+n])
            elif t == 3: v = ints(b[p:], n)
            elif t == 4: v = floats(b[p:], n)
            elif t == 14: v = list(zip(floats(b[p:], n), floats(b[p+4*n:], n), floats(b[p+8*n:], n)))  # Vector3
            elif t == 16:  # CFrame
                rots = []
                for _ in range(n):
                    k = b[p]; p += 1
                    if k == 0: rots.append(struct.unpack('<9f', b[p:p+36])); p += 36
                    else: rots.append(k)
                pos = list(zip(floats(b[p:], n), floats(b[p+4*n:], n), floats(b[p+8*n:], n)))
                v = list(zip(pos, rots))
            elif t == 18: v = uints(b[p:], n)  # enum
            elif t == 26: v = list(zip(b[p:p+n], b[p+n:p+2*n], b[p+2*n:p+3*n]))  # Color3uint8
            elif t == 19: v = refs(b[p:], n)
            elif t == 29: v = None
            elif t == 30: v = [b[p+4*i:p+4*i+4] for i in range(n)]
            elif t == 31: v = 'sharedstring'; v = uints(b[p:], n)
            if v is not None:
                for x, y in zip(ids, v): props.setdefault(x, {})[pname] = y
        elif name == b'PRNT':
            n = struct.unpack('<I', b[1:5])[0]; c = refs(b[5:], n); pp = refs(b[5+4*n:], n)
            for a, q in zip(c, pp): parent[a] = q
        elif name == b'SSTR':
            pass
    return inst_class, props, parent, d
if __name__ == '__main__':
    ic, pr, pa, d = load(sys.argv[1], {'Name'})
    from collections import Counter
    print(Counter(ic.values()).most_common(40))
    names = Counter(pr.get(x, {}).get('Name', b'').decode('utf8', 'replace') for x in ic if pa.get(x, -1) == -1)
    print('top level', names.most_common(30))
