#!/usr/bin/env python3
"""Works out how well the radio reaches every part of Liberty County and writes app/coverage.bin (128 by 128, one byte a square, 0 to 255).

Three towers stand on high ground near where people are. For every square the best tower counts: how far it is, and how much the hills
in between are in the way (knife edge loss at 800 MHz, the way real coverage maps are made). The county is only a couple of
kilometres across, so the result is stretched to a full county's feel: most of it is strong, valleys and the far side of hills are not.

    python3 scripts/radio-coverage.py [picture.png]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
im = np.asarray(Image.open(ROOT / "preview/liberty-county-height.png")).astype(np.float32)
M = 1.205                                   # metres to a map unit (2000 across)
H = (im[..., 0] * 256 + im[..., 1]) / 65535 * 150 * M
N, G, SIZE = H.shape[0], 128, 2000 * M
at = lambda x, y: H[np.clip((y * (N - 1)).astype(int), 0, N - 1), np.clip((x * (N - 1)).astype(int), 0, N - 1)]   # x and y from 0 to 1

def reach(tx, ty, mast=24.0, hand=1.6, lam=0.375):
    g = (np.arange(G) + .5) / G
    X, Y = np.meshgrid(g, g)
    top, me = at(np.array([tx]), np.array([ty]))[0] + mast, at(X, Y) + hand
    d = np.hypot(X - tx, Y - ty) * SIZE + 1
    v = np.full(X.shape, -9.0)
    for f in np.linspace(.02, .985, 120):
        ground = at(tx + (X - tx) * f, ty + (Y - ty) * f)
        over = ground - (top + (me - top) * f)
        d1, d2 = d * f, d * (1 - f)
        v = np.maximum(v, over * np.sqrt(2 * d / (lam * d1 * d2 + 1e-6)))
    loss = np.where(v > -.78, 6.9 + 20 * np.log10(np.sqrt((v - .1) ** 2 + 1) + v - .1), 0)
    return -26 * np.log10(np.maximum(d, 60) / 60) - 1.25 * np.maximum(loss, 0)

# candidates: the highest point of every part of the map; the three that together leave the least of the land weak
cand = []
for cy in range(8):
    for cx in range(8):
        b = H[cy * 128:(cy + 1) * 128, cx * 128:(cx + 1) * 128]
        k = np.unravel_index(b.argmax(), b.shape)
        if b.max() > 6: cand.append(((cx * 128 + k[1]) / (N - 1), (cy * 128 + k[0]) / (N - 1)))
R = [reach(*c) for c in cand]
g = (np.arange(G) + .5) / G; X, Y = np.meshgrid(g, g); LAND = at(X, Y) > .15
import json, re
P = json.loads(re.search(r"POSTALS = (\{.*?\})", (ROOT / "app/postals.mjs").read_text(), re.S).group(1)); W = np.zeros((G, G), np.float32)
for x, y in P.values():                     # where people are counts for more
    W += np.exp(-((X * 2000 - x) ** 2 + (Y * 2000 - y) ** 2) / (2 * 110 ** 2))
W = W / W.max() + .08
picked = []
for _ in range(3):
    score = [((np.max([R[i] for i in picked + [k]], axis=0)) * W).sum() if k not in picked else -1e18 for k in range(len(R))]
    picked.append(int(np.argmax(score)))
raw = np.max([R[i] for i in picked], axis=0)
# stretched so that two thirds of where people go is full strength, and the worst few places are nearly lost
order = np.sort(np.repeat(raw.ravel(), np.maximum(1, (W * 20).astype(int)).ravel()))
q = lambda p: order[int(p * (len(order) - 1))]
xs = [q(0), q(.015), q(.06), q(.15), q(.33), q(.6), q(1)]; ys = [.06, .17, .34, .55, .78, .95, 1]
sig = np.interp(raw, xs, ys)
for _ in range(1):                          # a little smoothing: a step should change the signal, not flip it
    p = np.pad(sig, 1, mode="edge"); sig = (p[1:-1, 1:-1] * 4 + p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 8
(ROOT / "app/coverage.bin").write_bytes((np.clip(sig, 0, 1) * 255).round().astype(np.uint8).tobytes())
print("towers (map units):", [(round(cand[i][0] * 2000), round(cand[i][1] * 2000), round(float(at(np.array([cand[i][0]]), np.array([cand[i][1]]))[0]))) for i in picked])
v = np.array([sig[min(G - 1, int(y / 2000 * G)), min(G - 1, int(x / 2000 * G))] for x, y in P.values()])
print(f"at the {len(v)} postals: strong {np.mean(v >= .75):.0%}, fair {np.mean((v >= .5) & (v < .75)):.0%}, weak {np.mean((v >= .3) & (v < .5)):.0%}, very weak {np.mean(v < .3):.0%}")
print("weakest:", sorted(((round(float(s), 2), k) for k, s in zip(P, v)))[:14])
if len(sys.argv) > 1:
    base = Image.open(ROOT / "preview/liberty-county-mini.jpg").convert("RGB").resize((900, 900))
    s = np.asarray(Image.fromarray((sig * 255).astype(np.uint8)).resize((900, 900), Image.BICUBIC)).astype(float) / 255
    heat = np.stack([np.clip(2 - 2 * s, 0, 1), np.clip(2 * s, 0, 1), np.zeros_like(s)], -1) * 255
    out = Image.fromarray((np.asarray(base) * .5 + heat * .5).astype(np.uint8)); px = out.load()
    for i in picked:
        cx, cy = int(cand[i][0] * 900), int(cand[i][1] * 900)
        for a in range(-7, 8):
            for b in range(-7, 8):
                if 0 <= cx + a < 900 and 0 <= cy + b < 900: px[cx + a, cy + b] = (255, 255, 255)
    out.save(sys.argv[1])
