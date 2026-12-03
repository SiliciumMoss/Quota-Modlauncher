#!/usr/bin/env python3
"""Generates Quota's demo content (scripts/demo-content/): an original, invented set of
creatures, moons, items and cosmetics from made-up demo mods, with simple low-poly GLB
models and suit swatches. Nothing here comes from Lethal Company. Used for demo mode,
screenshots and tests."""
import json, math, os, random, struct, sys
from PIL import Image, ImageDraw

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), 'demo-content')
os.makedirs(os.path.join(OUT, 'models'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'images'), exist_ok=True)
random.seed(42)

# ---------------------------------------------------------------- tiny mesh kit
class Model:
    def __init__(self): self.parts = {}  # color -> (positions, normals, indices, colors|None)
    def add(self, color, verts, norms, tris, vcols=None):
        p = self.parts.setdefault(color, [[], [], [], [] if vcols else None])
        base = len(p[0]) // 3
        for v in verts: p[0].extend(v)
        for n in norms: p[1].extend(n)
        p[2].extend(i + base for i in tris)
        if vcols is not None and p[3] is not None:
            for c in vcols: p[3].extend(c)

def norm(v):
    l = math.sqrt(sum(x * x for x in v)) or 1
    return [x / l for x in v]

def xf(p, s=(1, 1, 1), r=(0, 0, 0), t=(0, 0, 0)):
    x, y, z = p[0] * s[0], p[1] * s[1], p[2] * s[2]
    rx, ry, rz = r
    y, z = y * math.cos(rx) - z * math.sin(rx), y * math.sin(rx) + z * math.cos(rx)
    x, z = x * math.cos(ry) + z * math.sin(ry), -x * math.sin(ry) + z * math.cos(ry)
    x, y = x * math.cos(rz) - y * math.sin(rz), x * math.sin(rz) + y * math.cos(rz)
    return [x + t[0], y + t[1], z + t[2]]

def sphere(m, color, s=(1, 1, 1), r=(0, 0, 0), t=(0, 0, 0), seg=14, ring=10, bumps=0.0):
    V, N, T = [], [], []
    for i in range(ring + 1):
        th = math.pi * i / ring
        for j in range(seg + 1):
            ph = 2 * math.pi * j / seg
            d = [math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph)]
            k = 1 + (random.uniform(-bumps, bumps) if bumps and 0 < i < ring and j < seg else 0)
            V.append(xf([d[0] * k, d[1] * k, d[2] * k], s, r, t)); N.append(norm(xf(d, (1 / s[0], 1 / s[1], 1 / s[2]), r)))
    for i in range(ring):
        for j in range(seg):
            a, b = i * (seg + 1) + j, (i + 1) * (seg + 1) + j
            T += [a, b, a + 1, a + 1, b, b + 1]
    m.add(color, V, N, T)

def box(m, color, s=(1, 1, 1), r=(0, 0, 0), t=(0, 0, 0)):
    V, N, T = [], [], []
    for axis in range(3):
        for sign in (-1, 1):
            n = [0, 0, 0]; n[axis] = sign
            u = [0, 0, 0]; u[(axis + 1) % 3] = 1
            w = [0, 0, 0]; w[(axis + 2) % 3] = 1
            base = len(V)
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = [n[k] * 0.5 + u[k] * a * 0.5 + w[k] * b * 0.5 for k in range(3)]
                V.append(xf(p, s, r, t)); N.append(norm(xf(n, (1, 1, 1), r)))
            T += [base, base + 1, base + 2, base, base + 2, base + 3] if sign > 0 else [base, base + 2, base + 1, base, base + 3, base + 2]
    m.add(color, V, N, T)

def cyl(m, color, rad=0.5, h=1.0, r=(0, 0, 0), t=(0, 0, 0), seg=14, top=None):
    top = rad if top is None else top
    V, N, T = [], [], []
    for j in range(seg + 1):
        a = 2 * math.pi * j / seg
        c, s_ = math.cos(a), math.sin(a)
        V.append(xf([c * rad, -h / 2, s_ * rad], (1, 1, 1), r, t)); N.append(norm(xf([c, (rad - top) / h, s_], (1, 1, 1), r)))
        V.append(xf([c * top, h / 2, s_ * top], (1, 1, 1), r, t)); N.append(norm(xf([c, (rad - top) / h, s_], (1, 1, 1), r)))
    for j in range(seg):
        a = j * 2
        T += [a, a + 1, a + 2, a + 2, a + 1, a + 3]
    # caps
    for y, rr, sgn in ((-h / 2, rad, -1), (h / 2, top, 1)):
        if rr <= 0.001: continue
        ci = len(V); V.append(xf([0, y, 0], (1, 1, 1), r, t)); N.append(norm(xf([0, sgn, 0], (1, 1, 1), r)))
        for j in range(seg + 1):
            a = 2 * math.pi * j / seg
            V.append(xf([math.cos(a) * rr, y, math.sin(a) * rr], (1, 1, 1), r, t)); N.append(norm(xf([0, sgn, 0], (1, 1, 1), r)))
        for j in range(seg):
            T += [ci, ci + 1 + j, ci + 2 + j] if sgn < 0 else [ci, ci + 2 + j, ci + 1 + j]
    m.add(color, V, N, T)

def planet(m, base, high, low, craters=6, rough=0.06, seed=1):
    rnd = random.Random(seed)
    cr = [(norm([rnd.uniform(-1, 1) for _ in range(3)]), rnd.uniform(0.18, 0.4)) for _ in range(craters)]
    seg, ring = 48, 32
    V, N, T, C = [], [], [], []
    for i in range(ring + 1):
        th = math.pi * i / ring
        for j in range(seg + 1):
            ph = 2 * math.pi * j / seg
            d = [math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph)]
            h = (math.sin(d[0] * 7 + seed) * math.cos(d[1] * 5) + math.sin(d[2] * 9 - seed)) * rough * 0.5
            for c, rad in cr:
                dist = math.acos(max(-1, min(1, sum(a * b for a, b in zip(d, c)))))
                if dist < rad: h -= (1 - (dist / rad) ** 2) * 0.07
                elif dist < rad * 1.25: h += 0.02
            k = 1 + h
            V.append([d[0] * k, d[1] * k, d[2] * k]); N.append(d)
            tt = max(0, min(1, (h + 0.08) / 0.14))
            C.append([low[q] * (1 - tt) + high[q] * tt for q in range(3)] + [1.0])
    for i in range(ring):
        for j in range(seg):
            a, b = i * (seg + 1) + j, (i + 1) * (seg + 1) + j
            T += [a, b, a + 1, a + 1, b, b + 1]
    m.add((1.0, 1.0, 1.0, 0), V, N, T, C)

def write_glb(m, path):
    bin_ = bytearray(); views, accs, prims, mats = [], [], [], []
    def view(data, target):
        while len(bin_) % 4: bin_.append(0)
        views.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(data), 'target': target}); bin_.extend(data); return len(views) - 1
    for color, (P, Nn, I, C) in m.parts.items():
        cnt = len(P) // 3
        mn = [min(P[k::3]) for k in range(3)]; mx = [max(P[k::3]) for k in range(3)]
        accs.append({'bufferView': view(struct.pack('<%df' % len(P), *P), 34962), 'componentType': 5126, 'count': cnt, 'type': 'VEC3', 'min': mn, 'max': mx}); pa = len(accs) - 1
        accs.append({'bufferView': view(struct.pack('<%df' % len(Nn), *Nn), 34962), 'componentType': 5126, 'count': cnt, 'type': 'VEC3'}); na = len(accs) - 1
        accs.append({'bufferView': view(struct.pack('<%dI' % len(I), *I), 34963), 'componentType': 5125, 'count': len(I), 'type': 'SCALAR'}); ia = len(accs) - 1
        attrs = {'POSITION': pa, 'NORMAL': na}
        if C:
            accs.append({'bufferView': view(struct.pack('<%df' % len(C), *C), 34962), 'componentType': 5126, 'count': cnt, 'type': 'VEC4'}); attrs['COLOR_0'] = len(accs) - 1
        emissive = color[3] if len(color) > 3 else 0
        mats.append({'pbrMetallicRoughness': {'baseColorFactor': [color[0], color[1], color[2], 1], 'metallicFactor': 0.1, 'roughnessFactor': 0.75},
                     'emissiveFactor': [color[0] * emissive, color[1] * emissive, color[2] * emissive], 'doubleSided': True})
        prims.append({'attributes': attrs, 'indices': ia, 'material': len(mats) - 1})
    while len(bin_) % 4: bin_.append(0)
    g = {'asset': {'version': '2.0', 'generator': 'Quota demo content'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}],
         'meshes': [{'primitives': prims}], 'materials': mats, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}]}
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(bin_), 0x004E4942)); f.write(bin_)

def rgb(h, e=0): return (int(h[1:3], 16) / 255, int(h[3:5], 16) / 255, int(h[5:7], 16) / 255, e)

# ---------------------------------------------------------------- creatures (original designs)
def vent_grub():
    m = Model()
    for k in range(6):
        r = 0.42 - k * 0.045
        sphere(m, rgb('#c9b28a'), (r, r * 0.85, r), t=(k * 0.5 - 1.2, r * 0.85, math.sin(k) * 0.12))
    for e in (-1, 1): sphere(m, rgb('#ffe36b', 1.6), (0.07, 0.07, 0.07), t=(-1.55, 0.5, e * 0.14))
    for k in range(5): cyl(m, rgb('#8a7454'), 0.03, 0.35, r=(0, 0, 0.5), t=(k * 0.5 - 1.1, 0.12, 0.38)); cyl(m, rgb('#8a7454'), 0.03, 0.35, r=(0, 0, 0.5), t=(k * 0.5 - 1.1, 0.12, -0.38))
    return m
def lantern_moth():
    m = Model()
    sphere(m, rgb('#3b3250'), (0.25, 0.25, 0.7), t=(0, 1.2, 0))
    sphere(m, rgb('#ffd27a', 2.0), (0.2, 0.2, 0.2), t=(0, 1.1, -0.65))
    for side in (-1, 1):
        box(m, rgb('#7c6aa8'), (1.6, 0.03, 0.9), r=(0, 0, side * 0.35), t=(side * 0.85, 1.35, 0.05))
        sphere(m, rgb('#ffcf6a', 1.0), (0.18, 0.04, 0.18), t=(side * 1.15, 1.48 + 0.05, 0.1))
        cyl(m, rgb('#2a2338'), 0.015, 0.6, r=(0.6, 0, side * 0.4), t=(side * 0.15, 1.55, 0.75))
    return m
def scrap_golem():
    m = Model()
    box(m, rgb('#6d7480'), (1.1, 1.0, 0.8), t=(0, 1.6, 0))
    box(m, rgb('#8a5a3c'), (0.7, 0.55, 0.6), r=(0, 0.3, 0), t=(0, 2.4, 0))
    sphere(m, rgb('#ff4f3a', 2.0), (0.09, 0.09, 0.05), t=(0.15, 2.45, 0.3)); sphere(m, rgb('#ff4f3a', 2.0), (0.09, 0.09, 0.05), t=(-0.15, 2.45, 0.3))
    for s in (-1, 1):
        cyl(m, rgb('#4b5058'), 0.16, 1.1, r=(0, 0, s * 0.25), t=(s * 0.85, 1.4, 0)); box(m, rgb('#9aa0a8'), (0.45, 0.35, 0.45), t=(s * 1.0, 0.8, 0))
        cyl(m, rgb('#4b5058'), 0.2, 1.1, t=(s * 0.3, 0.55, 0)); box(m, rgb('#5b616a'), (0.5, 0.2, 0.6), t=(s * 0.3, 0.05, 0.05))
    cyl(m, rgb('#b8873e'), 0.12, 0.5, r=(0, 0, 1.57), t=(0, 1.75, 0.45))
    return m
def reed_stalker():
    m = Model()
    sphere(m, rgb('#55664a'), (0.35, 0.6, 0.3), t=(0, 3.1, 0))
    sphere(m, rgb('#2f3a2a'), (0.22, 0.28, 0.25), t=(0, 3.75, 0.08))
    for s in (-1, 1):
        cyl(m, rgb('#4a5a40'), 0.07, 2.6, r=(0, 0, s * 0.12), t=(s * 0.25, 1.35, 0))
        cyl(m, rgb('#4a5a40'), 0.05, 1.6, r=(0.2, 0, s * 0.6), t=(s * 0.65, 2.7, 0.1))
        sphere(m, rgb('#e6f2a1', 1.4), (0.05, 0.05, 0.05), t=(s * 0.08, 3.8, 0.3))
    return m
def bog_puffer():
    m = Model()
    sphere(m, rgb('#7f9a5c'), (0.8, 0.75, 0.8), t=(0, 0.85, 0), bumps=0.03)
    for i in range(26):
        d = norm([random.uniform(-1, 1), random.uniform(-0.2, 1), random.uniform(-1, 1)])
        ry = math.atan2(d[0], d[2]); rx = math.acos(max(-1, min(1, d[1])))
        cyl(m, rgb('#d9d2a6'), 0.07, 0.35, r=(rx, ry, 0), t=(d[0] * 0.8, 0.85 + d[1] * 0.75, d[2] * 0.8), top=0.0)
    for s in (-1, 1): sphere(m, rgb('#1b1b1b'), (0.1, 0.12, 0.06), t=(s * 0.28, 1.0, 0.74))
    return m
def drill_crab():
    m = Model()
    sphere(m, rgb('#a04b2e'), (0.9, 0.4, 0.7), t=(0, 0.6, 0))
    cyl(m, rgb('#c7c9cc'), 0.25, 0.9, r=(1.57, 0, 0), t=(0, 0.6, 1.05), top=0.0)
    for s in (-1, 1):
        for k in range(3): cyl(m, rgb('#7a3520'), 0.05, 0.8, r=(0, 0, s * (0.9 + k * 0.1)), t=(s * 0.95, 0.35, -0.3 + k * 0.3))
        sphere(m, rgb('#111111'), (0.07, 0.07, 0.07), t=(s * 0.25, 0.95, 0.55))
    return m

# ---------------------------------------------------------------- items & furniture (original)
def kettle():
    m = Model(); sphere(m, rgb('#c99a3c'), (0.45, 0.38, 0.45), t=(0, 0.4, 0)); cyl(m, rgb('#b5862e'), 0.06, 0.5, r=(0, 0, 1.0), t=(0.5, 0.5, 0), top=0.03)
    cyl(m, rgb('#3a2a1a'), 0.04, 0.5, r=(1.57, 0, 0), t=(0, 0.85, 0)); cyl(m, rgb('#c99a3c'), 0.1, 0.08, t=(0, 0.78, 0)); return m
def lantern():
    m = Model(); cyl(m, rgb('#2f3540'), 0.25, 0.08, t=(0, 0.04, 0)); cyl(m, rgb('#ffcc66', 1.2), 0.2, 0.5, t=(0, 0.35, 0)); cyl(m, rgb('#2f3540'), 0.26, 0.1, t=(0, 0.65, 0), top=0.1)
    for a in range(4): cyl(m, rgb('#2f3540'), 0.02, 0.5, t=(math.cos(a * 1.57) * 0.21, 0.35, math.sin(a * 1.57) * 0.21))
    cyl(m, rgb('#2f3540'), 0.015, 0.4, r=(0, 0, 1.57), t=(0, 0.8, 0)); return m
def coil():
    m = Model()
    for k in range(24):
        a = k * 0.55; sphere(m, rgb('#c56d3a'), (0.07, 0.07, 0.07), t=(math.cos(a) * 0.3, k * 0.04, math.sin(a) * 0.3))
    cyl(m, rgb('#444a52'), 0.18, 1.0, t=(0, 0.45, 0)); return m
def radio():
    m = Model(); box(m, rgb('#556052'), (0.8, 0.5, 0.35), t=(0, 0.25, 0)); box(m, rgb('#1f2420'), (0.35, 0.3, 0.02), t=(-0.15, 0.27, 0.18))
    cyl(m, rgb('#b9b9b9'), 0.06, 0.04, r=(1.57, 0, 0), t=(0.22, 0.32, 0.19)); cyl(m, rgb('#b9b9b9'), 0.04, 0.04, r=(1.57, 0, 0), t=(0.22, 0.15, 0.19))
    cyl(m, rgb('#9a9a9a'), 0.012, 0.9, r=(0, 0, -0.3), t=(0.45, 0.85, -0.1)); return m
def toy_robot():
    m = Model(); box(m, rgb('#cf4a3a'), (0.4, 0.45, 0.28), t=(0, 0.5, 0)); box(m, rgb('#d8d8d8'), (0.3, 0.25, 0.25), t=(0, 0.86, 0))
    for s in (-1, 1): box(m, rgb('#d8d8d8'), (0.12, 0.3, 0.12), t=(s * 0.1, 0.15, 0)); box(m, rgb('#cf4a3a'), (0.1, 0.3, 0.1), r=(0, 0, s * 0.3), t=(s * 0.28, 0.5, 0)); sphere(m, rgb('#7fe3ff', 1.5), (0.04, 0.04, 0.02), t=(s * 0.07, 0.88, 0.13))
    cyl(m, rgb('#888888'), 0.01, 0.15, t=(0, 1.05, 0)); sphere(m, rgb('#ffcc33', 1.0), (0.04, 0.04, 0.04), t=(0, 1.13, 0)); return m
def pocket_watch():
    m = Model(); cyl(m, rgb('#d4af37'), 0.35, 0.08, r=(1.57, 0, 0), t=(0, 0.35, 0), seg=28); cyl(m, rgb('#f2ecd8'), 0.3, 0.09, r=(1.57, 0, 0), t=(0, 0.35, 0.005), seg=28)
    box(m, rgb('#222222'), (0.02, 0.22, 0.02), t=(0, 0.43, 0.05)); box(m, rgb('#222222'), (0.15, 0.02, 0.02), r=(0, 0, 0.5), t=(0.05, 0.37, 0.05))
    cyl(m, rgb('#d4af37'), 0.05, 0.1, t=(0, 0.75, 0)); return m
def bolt_barrel():
    m = Model(); cyl(m, rgb('#6b4a2e'), 0.35, 0.8, t=(0, 0.4, 0), top=0.33)
    for y in (0.15, 0.65): cyl(m, rgb('#4a4a4a'), 0.36, 0.05, t=(0, y, 0))
    for k in range(10): cyl(m, rgb('#a3a8ad'), 0.03, 0.15, r=(random.uniform(-.6, .6), 0, random.uniform(-.6, .6)), t=(random.uniform(-.2, .2), 0.82, random.uniform(-.2, .2)))
    return m
def arcade():
    m = Model(); box(m, rgb('#25213a'), (0.8, 1.8, 0.7), t=(0, 0.9, 0)); box(m, rgb('#4fe0ff', 1.3), (0.6, 0.45, 0.02), r=(-0.2, 0, 0), t=(0, 1.35, 0.36))
    box(m, rgb('#ff4fa3', 1.0), (0.8, 0.12, 0.72), t=(0, 1.85, 0)); box(m, rgb('#1a1728'), (0.8, 0.12, 0.35), r=(0.3, 0, 0), t=(0, 1.0, 0.45))
    cyl(m, rgb('#ff4040'), 0.035, 0.12, t=(-0.15, 1.1, 0.5)); sphere(m, rgb('#ffdd33'), (0.04, 0.02, 0.04), t=(0.12, 1.08, 0.52)); return m
def fern():
    m = Model(); cyl(m, rgb('#b06a43'), 0.25, 0.4, t=(0, 0.2, 0), top=0.3)
    for k in range(9):
        a = k * 0.7; box(m, rgb('#3f8a4a'), (0.08, 0.02, 0.7), r=(0.7, a, 0), t=(math.sin(a) * 0.22, 0.62, math.cos(a) * 0.22))
    return m
def vending():
    m = Model(); box(m, rgb('#b3262c'), (0.9, 1.9, 0.75), t=(0, 0.95, 0)); box(m, rgb('#9fd8ff', 0.6), (0.55, 1.2, 0.02), t=(-0.1, 1.1, 0.38))
    for y in range(4):
        for x in range(3): cyl(m, rgb(['#f0c040', '#40a0f0', '#60d060'][x]), 0.05, 0.16, t=(-0.27 + x * 0.17, 0.7 + y * 0.28, 0.3))
    box(m, rgb('#222222'), (0.15, 0.4, 0.02), t=(0.33, 1.25, 0.38)); return m

# ---------------------------------------------------------------- data
creatures = [
    ('Vent Grub', vent_grub, 'inside', 1, 2, True, 'Hollowtide-FaunaPack', 'Pale larvae that nest in warm ducts. They are harmless one at a time and dangerous in a swarm. They flee from light and bite at ankles in the dark.'),
    ('Lantern Moth', lantern_moth, 'outside', 2, 4, True, 'Hollowtide-FaunaPack', 'Large night fliers drawn to any light source. A lit flashlight will bring them circling, and their dust makes it hard to see for several seconds.'),
    ('Scrap Golem', scrap_golem, 'inside', 3, 12, True, 'Hollowtide-FaunaPack', 'A slow walking heap of salvage held together by something that hums. It only moves when nobody is carrying metal scrap nearby.'),
    ('Reed Stalker', reed_stalker, 'outside', 2, 6, True, 'Hollowtide-FaunaPack', 'Tall and thin, it stands perfectly still among reeds and dead trees. It follows from a distance and closes in when the crew splits up.'),
    ('Bog Puffer', bog_puffer, 'daytime', 1, 3, True, 'Hollowtide-FaunaPack', 'Inflates and drifts across wetlands in daylight. Popping one releases a cloud of irritating spores. Best left alone.'),
    ('Drill Crab', drill_crab, 'inside', 2, 8, False, 'Moonbase-ExtraMoons', 'Burrows through soft walls with a hardened drill-like claw. It cannot be killed, only driven back with loud noise.'),
]
moons = [
    ('Cinder', '#3a1a12', '#ff7a3a', '#2a0d08', 'B', 520, 'Volcanic moon with rivers of cooling slag. Visibility is poor, the heat is real, and the scrap is worth it.', ['Eclipsed', 'Stormy'], 7),
    ('Hollow Reach', '#5a7a92', '#e8f2ff', '#3a5a76', 'A', 340, 'Frozen canyons and an abandoned relay station. Cold slows the crew down, so plan routes back to the ship.', ['Foggy', 'Blizzard'], 3),
    ('Brine', '#1d5a5a', '#9fe0cf', '#123c44', 'C', 120, 'Shallow salt marsh around a sunken processing plant. Easy landing, wet feet.', ['Rainy', 'Flooded'], 11),
    ('Ashfall', '#5c5a58', '#cfc7b8', '#38342f', 'B+', 690, 'Grey dunes buried under constant ash. Old mining equipment pokes through the drifts.', ['Dust storm'], 5),
]
items = [
    ('Brass Kettle', kettle, 30, 62, 9, False, '#c99a3c'), ('Signal Lantern', lantern, 22, 48, 6, False, '#ffcc66'), ('Copper Coil', coil, 40, 80, 18, True, '#c56d3a'),
    ('Field Radio', radio, 55, 90, 14, False, '#556052'), ('Tin Robot Toy', toy_robot, 18, 40, 4, False, '#cf4a3a'), ('Gold Pocket Watch', pocket_watch, 70, 120, 2, False, '#d4af37'),
    ('Barrel of Bolts', bolt_barrel, 60, 110, 42, True, '#6b4a2e'),
]
suits = [('Hazard Orange', '#e8761f', '#2b2b2b', 'stripes'), ('Night Shift Navy', '#1f2c4d', '#c8a24a', 'pin'), ('Field Camo', '#4d5a3a', '#2f3a28', 'camo'), ('Chrome Plating', '#b8bec7', '#7f8893', 'plates')]
furniture = [('Arcade Cabinet', arcade, 220), ('Potted Fern', fern, 60), ('Vending Machine', vending, 300)]

def slug(kind, name): return kind + '-' + ''.join(c if c.isalnum() else '-' for c in name.lower()).strip('-')

out = {'format': 'quota-content', 'version': 1, 'scannedAt': '2026-12-03T09:40:00Z', 'game': {'version': 73}, 'scanner': '1.0.0', 'scrapValueMultiplier': 1,
       'demo': True, 'creatures': [], 'moons': [], 'items': [], 'cosmetics': [], 'stats': {}}
moon_names = [m[0] for m in moons]
for i, (name, fn, where, power, hp, can_die, src, text) in enumerate(creatures):
    s = slug('creature', name); write_glb(fn(), os.path.join(OUT, 'models', s + '.glb'))
    spawns = [{'moon': mn, 'rarity': random.choice([8, 15, 25, 40, 60]), 'where': where} for mn in random.sample(moon_names, random.randint(2, 4))]
    out['creatures'].append({'id': s, 'name': name, 'source': src, 'where': where, 'power': power, 'maxCount': random.choice([2, 3, 4, 6]), 'hp': hp, 'canDie': can_die,
                             'stunnable': where != 'daytime', 'bestiary': text, 'spawns': spawns, 'model': 'models/' + s + '.glb', 'image': None})
for (name, base, high, low, risk, price, desc, weathers, seed) in moons:
    s = slug('moon', name); mm = Model(); planet(mm, rgb(base), rgb(high), rgb(low), seed=seed); write_glb(mm, os.path.join(OUT, 'models', s + '.glb'))
    out['moons'].append({'id': s, 'name': name, 'source': 'Moonbase-ExtraMoons', 'risk': risk, 'price': price, 'description': desc, 'weathers': weathers,
                         'scrap': {'min': 10 + seed, 'max': 16 + seed * 2, 'minValue': 300 + seed * 40, 'maxValue': 600 + seed * 70},
                         'power': {'inside': 6 + seed % 5, 'outside': 4 + seed % 3, 'daytime': 3}, 'hasTime': True,
                         'interiors': [{'name': 'Processing Plant', 'rarity': 200}, {'name': 'Service Tunnels', 'rarity': 80 + seed * 10}],
                         'creatures': [{'name': c['name'], 'rarity': sp['rarity'], 'where': c['where']} for c in out['creatures'] for sp in c['spawns'] if sp['moon'] == name],
                         'items': [], 'model': 'models/' + s + '.glb', 'image': None})
for (name, fn, lo, hi, w, two, col) in items:
    s = slug('item', name); write_glb(fn(), os.path.join(OUT, 'models', s + '.glb'))
    spawns = [{'moon': mn, 'rarity': random.choice([5, 12, 20, 35])} for mn in random.sample(moon_names, random.randint(1, 4))]
    out['items'].append({'id': s, 'name': name, 'source': 'NightShift-MoreScrapTypes', 'scrap': True, 'value': {'min': lo, 'max': hi}, 'weight': w, 'twoHanded': two,
                         'conductive': name in ('Copper Coil', 'Barrel of Bolts', 'Gold Pocket Watch'), 'battery': name == 'Field Radio', 'weapon': False, 'store': None,
                         'tooltips': ['Grab : [E]'] + (['Toggle : [LMB]'] if name in ('Field Radio', 'Signal Lantern') else []),
                         'spawns': spawns, 'model': 'models/' + s + '.glb', 'image': None})
    for sp in spawns:
        for mo in out['moons']:
            if mo['name'] == sp['moon']: mo['items'].append({'name': name, 'rarity': sp['rarity']})
for (name, a, b, pat) in suits:
    s = slug('cosmetic', name)
    im = Image.new('RGB', (256, 256), a); d = ImageDraw.Draw(im)
    if pat == 'stripes':
        for y in range(0, 256, 64): d.rectangle([0, y + 40, 256, y + 52], fill=b)
    elif pat == 'pin':
        for x in range(0, 256, 22): d.line([x, 0, x, 256], fill=b, width=1)
    elif pat == 'camo':
        rr = random.Random(3)
        for _ in range(40): x, y = rr.randint(0, 256), rr.randint(0, 256); d.ellipse([x - 30, y - 18, x + 30, y + 18], fill=b if rr.random() < .6 else '#6b7350')
    else:
        for y in range(0, 256, 48):
            for x in range(0, 256, 48): d.rectangle([x + 2, y + 2, x + 45, y + 45], outline=b, width=3)
    for y in range(0, 256, 4): d.line([0, y, 256, y], fill=tuple(max(0, c - 8) for c in im.getpixel((0, y))))
    im.save(os.path.join(OUT, 'images', s + '.png'))
    out['cosmetics'].append({'id': s, 'name': name, 'source': 'Bracken-SuitPack', 'type': 'suit', 'price': random.choice([60, 90, 120]), 'alwaysInStock': False, 'placeable': False,
                             'image': 'images/' + s + '.png', 'model': None})
for (name, fn, price) in furniture:
    s = slug('cosmetic', name); write_glb(fn(), os.path.join(OUT, 'models', s + '.glb'))
    out['cosmetics'].append({'id': s, 'name': name, 'source': 'Nutcracker-ShipDecorPlus', 'type': 'furniture', 'price': price, 'alwaysInStock': name == 'Potted Fern', 'placeable': True,
                             'image': None, 'model': 'models/' + s + '.glb'})
out['stats'] = {'models': len(os.listdir(os.path.join(OUT, 'models'))), 'modelsSkipped': 0}
with open(os.path.join(OUT, 'content.json'), 'w') as f: json.dump(out, f, indent=1)
print('demo content:', {k: len(out[k]) for k in ('creatures', 'moons', 'items', 'cosmetics')}, OUT)
