"""Builds the rider from a scanned person: "Eric" by Renderpeople (CC BY 4.0) with his own skeleton, dressed for motocross. Jersey, trousers and gloves are painted onto his clothes and hands,
whose real folds are kept; helmet by Pieter Ferreira and boot by Shyam Deep Rudrala (CC BY 4.0).
blender -b --factory-startup -P eric.py -- <eric.gltf> <helmet.gltf> <boot.gltf> <back.png> <out.glb> <out colours.png> <out normals.png> <preview or ->"""
import sys, os, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy, numpy as np; import kit; from kit import col; from fit import *
body, helm, boot, backpic, out, sheet, sheetn, prev = sys.argv[sys.argv.index('--') + 1:]; kit.reset()
BONES = ['torso', 'pelvis', 'head', 'uaL', 'uaR', 'faL', 'faR', 'haL', 'haR', 'thL', 'thR', 'shL', 'shR', 'ftL', 'ftR', 'spine', 'chest', 'clavL', 'clavR']      # same names as js/graphics/riderModel.js
SC = .0096; J = lambda x, y, z: np.array([-y, z, -x]) * SC          # his file, in cm, to the game's axes; 1.78 m tall
# joints, right side (average of both); the same numbers are in js/graphics/assets.js
REST = dict(hips=J(0, 0, 96.9), mid=J(0, 0, 122), neck=J(0, 0, 156.4), head=J(0, -1, 168), clav=J(-3.1, 0, 152.3), shoulder=J(-16.8, 0, 149.9), elbow=J(-39.0, 0, 127.7), wrist=J(-54.0, -9.9, 112.7), knuckle=J(-61.0, -14.7, 107.3), hip=J(-9.13, 0, 96.9), knee=J(-9.12, -1.15, 54.96), ankle=J(-9.39, 2.0, 12.9))
print('REST', {k: [round(float(x), 4) for x in v] for k, v in REST.items()}); at3 = lambda n, s=1: REST[n] * [1, 1, s]
def rot(p, o, ax, a): p = p - o; ax = ax / np.linalg.norm(ax); return o + p * math.cos(a) + np.cross(ax, p) * math.sin(a) + np.outer(p @ ax, ax) * (1 - math.cos(a))
name, _, V, F, W0 = next(p for p in load(body, ((0, -1, 0), (0, 0, 1), (-1, 0, 0)), SC) if len(p[2]) > 1000)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE') if any(o.type == 'ARMATURE' for o in bpy.data.objects) else None
if arm is None: bpy.ops.import_scene.gltf(filepath=body); arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
B = {b.name: J(*(arm.matrix_world @ b.head_local)) for b in arm.data.bones}; [bpy.data.objects.remove(o) for o in list(bpy.data.objects)]
bone = lambda s: next(v for k, v in B.items() if k.startswith(s + '_') and k[len(s) + 1:].isdigit())
# --- his bones -> the game's bones
def to(n):
    s = 'L' if '_l_' in n else 'R' if '_r_' in n else ''
    for k, r in (('hip', {'pelvis': 1}), ('root', {'pelvis': 1}), ('spine_01', {'pelvis': .35, 'spine': .65}), ('spine_02', {'spine': .55, 'chest': .45}), ('spine_03', {'chest': 1}), ('neck', {'chest': .45, 'head': .55}), ('shoulder', {'clav' + s: 1}), ('upperarm', {'ua' + s: 1}), ('lowerarm', {'fa' + s: 1}), ('upperleg', {'th' + s: 1}), ('lowerleg', {'sh' + s: 1}), ('foot', {'ft' + s: 1}), ('ball', {'ft' + s: 1})):
        if n.startswith(k): return r
    return {'ha' + s: 1} if n.split('_')[0] in ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky') else {'head': 1}
W = []
for w in W0:
    r = {}
    for n, k in w.items():
        for b, q in to(n).items(): r[b] = r.get(b, 0) + k * q
    r = dict(sorted(r.items(), key=lambda t: -t[1])[:4]); s = sum(r.values()) or 1; W.append({b: k / s for b, k in r.items()} or {'chest': 1})
wt = lambda *n: np.array([sum(w.get(b, 0) for b in n) for w in W])
# --- fists around the grips, with his own fingers
for s, sg in (('r', 1), ('l', -1)):
    ax = bone('index_01_' + s) - bone('pinky_01_' + s); fw = bone('middle_02_' + s) - bone('middle_01_' + s); turn = 1 if np.cross(ax, fw)[1] < 0 else -1
    for f in ('index', 'middle', 'ring', 'pinky'):
        for i in (3, 2, 1):
            k = np.array([sum(q for n, q in w.items() if n.startswith(f + '_') and f'_{s}_' in n and (n.split('_')[1] == 'end' or int(n.split('_')[1]) >= i)) for w in W0]); R = rot(V, bone(f'{f}_0{i}_{s}'), ax, turn * math.radians((58, 82, 60)[i - 1])); V = V * (1 - k[:, None]) + R * k[:, None]
    for i, a in ((2, 30), (1, 24)):
        k = np.array([sum(q for n, q in w.items() if n.startswith('thumb') and f'_{s}_' in n and (n.split('_')[1] == 'end' or int(n.split('_')[1]) >= i)) for w in W0]); R = rot(V, bone(f'thumb_0{i}_{s}'), fw, -turn * math.radians(a)); V = V * (1 - k[:, None]) + R * k[:, None]
# --- from office to motocross: smooth away collar, tie, waistcoat edge and belt; a loose hem; knee braces; legs into the boots
key = {}; ids = np.array([key.setdefault(tuple(np.round(v, 5)), len(key)) for v in V]); n = len(key); U = np.zeros((n, 3)); U[ids] = V; E = {(min(a, b), max(a, b)) for f, _ in F for a, b in zip(ids[f], ids[f[1:] + f[:1]]) if a != b}; E = np.array(list(E)); deg = np.bincount(E.ravel(), minlength=n)
def soften(U, k, times):
    for _ in range(times): s = np.zeros_like(U); np.add.at(s, E[:, 0], U[E[:, 1]]); np.add.at(s, E[:, 1], U[E[:, 0]]); U = U + (s / np.maximum(deg, 1)[:, None] - U) * k[:, None]
    return U
def normals(U):
    N = np.zeros_like(U)
    for f, _ in F: q = U[ids[f]]; m = np.cross(q[1] - q[0], q[2] - q[0]); N[ids[f]] += m
    return N / (np.linalg.norm(N, axis=1)[:, None] + 1e-12)
g1 = lambda a: np.bincount(ids, a, n) / np.bincount(ids, minlength=n); sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
limb = g1(wt('uaL', 'uaR', 'faL', 'faR', 'haL', 'haR')); hand = g1(wt('haL', 'haR')); y = U[:, 1]; NECK = REST['neck'][1]; HEM = .955
trunk = np.clip(1 - 1.6 * limb, 0, 1) * sm(HEM - .10, HEM - .02, y) * (1 - sm(NECK - .005, NECK + .03, y)); U = soften(U, .55 * trunk, 34)
N1 = normals(U); y = U[:, 1]; U += N1 * (trunk * (.006 + .012 * np.exp(-((y - HEM - .02) / .035) ** 2)) + .0015 * hand)[:, None]      # room under the jersey
for sg in (1, -1):
    kn = at3('knee', sg); d = np.linalg.norm((U - kn - [.05, .01, 0]) * [1, .62, 1], axis=1); U += N1 * (.016 * np.exp(-(d / .062) ** 2) * (U[:, 2] * sg > 0) * (U[:, 0] > kn[0] - .02))[:, None]
    a = at3('ankle', sg); t = np.clip((U[:, 1] - a[1]) / (kn[1] - a[1]), 0, 1); c = a + t[:, None] * (kn - a); r = U - c; r[:, 1] = 0; l = np.linalg.norm(r, axis=1); m = (U[:, 2] * sg > 0) & (U[:, 1] < .50); lim = np.interp(U[:, 1], [.30, .40, .50], [.050, .056, .105]); k = np.where(m & (l > lim), lim / np.maximum(l, 1e-6), 1); U += r * (k - 1)[:, None]
V = U[ids]
# --- the pieces
mats = {q: bpy.data.materials.new(q) for q in ('cloth', 'shell', 'lens')}; ML = list(mats.values()); objs = []; tr = {'H': [], 'G': []}
SW, SH = 4096, 2048; TILE = {'G': (0, 0, 2048), 'P': (2048, 1024, 1024), 'H': (2048, 0, 1024), 'F': (3072, 1024, 1024)}; WHITE = (.9985, .002)
def tuv(t, a, b): x, y, q = TILE[t]; a, b = min(max(a, .001), .999), min(max(b, .001), .999); return ((x + a * q) / SW, (y + b * q) / SH)
def add(name, V, F, W, mat, tint=None, tile=None, ratio=1.0, smooth=50):
    used = sorted({i for f, _ in F for i in f}); ix = {v: i for i, v in enumerate(used)}; uvs = []
    for k, (f, uv) in enumerate(F):
        t = tile[k] if isinstance(tile, list) else tile; uvs.append([tuv(t, *q) for q in uv] if t else [WHITE] * len(f))
        if t in tr: [tr[t].append(((uv[0], uv[q], uv[q + 1]), (f[0], f[q], f[q + 1]))) for q in range(1, len(f) - 1)]
    objs.append(make(name, V[used], [[ix[i] for i in f] for f, _ in F], ML, [ML.index(mats[mat])] * len(F), [tint or (1, 1, 1)] * len(F), uvs, smooth, ratio, [W[i] for i in used], BONES))
head = wt('head'); cut = J(0, 0, 171)[1]; F = [q for q in F if (lambda p: p[1] > .335 and p[1] < cut and not (p[1] > J(0, 0, 164)[1] and p[0] > .045))(V[q[0]].mean(0))]      # what the helmet hides
bx = lambda v: (.5 + v[2] / .56, (v[1] - .96) / .56); tile, F2, base = [], [], []; armw = wt('uaL', 'uaR', 'faL', 'faR')
for f, uv in F:
    p = V[list(f)]; m = np.cross(p[1] - p[0], p[2] - p[0]); m = m / (np.linalg.norm(m) + 1e-12); c = p.mean(0)
    if m[0] < -.25 and HEM + .01 < c[1] < NECK - .02 and armw[list(f)].max() < .5 and c[0] < 0: q = [bx(v) for v in p]; [base.append(((q[0], q[k], q[k + 1]), (f[0], f[k], f[k + 1]))) for k in range(1, len(f) - 1)]; F2.append((f, q)); tile.append('P')
    else: F2.append((f, uv)); tile.append('G')
print('BACK', tile.count('P'), 'of', len(tile)); add('gear', V, F2, W, 'cloth', tile=tile, smooth=70); body_tr = tr['G']; tr['G'] = []
hs = .0124; parts = load(helm, ((1, 0, 0), (0, 0, 1), (0, -1, 0)), hs, (1.0, 0, 167.6)); eye = (bone('eye_l') + bone('eye_r')) / 2; done = []
for name, mat, Vh, Fh, _ in parts:
    key = {}; par = {}
    def find(a):
        while par.setdefault(a, a) != a: a = par[a]
        return a
    ih = [key.setdefault(tuple(np.round(v, 5)), len(key)) for v in Vh]
    for f, _ in Fh:
        for v in f[1:]: par[find(ih[v])] = find(ih[f[0]])
    g = {}; [g.setdefault(find(ih[f[0][0]]), []).append(f) for f in Fh]; done.append((Vh, list(g.values())))
lens = next(Vh[sorted({i for f, _ in G for i in f})] for Vh, gs in done for G in gs if len(G) == 124); off = np.array([eye[0] + .030 - lens[:, 0].mean(), eye[1] - lens[:, 1].mean(), 0]); off[0] = min(off[0], REST['head'][0] + .012); print('HELMET offset', off, 'head', REST['head'], 'eye', eye); q = 0
for Vh, gs in done:
    for G in gs: kind = len(G) == 124; q += 1; add(f'helmet{q}', Vh + off, G, [{'head': 1}] * len(Vh), 'lens' if kind else 'shell', col(0xb01818) if kind else None, None if kind else 'H', smooth=45)
hel = [(uv, ()) for uv, _ in tr['H']]
for sd, sg in (('R', 1), ('L', -1)):
    for name, mat, Vb, Fb, _ in load(boot, ((0, 1, 0), (0, 0, 1), (1, 0, 0)), .0905, (-.085, 0, .02)):
        a = REST['ankle']; Vb = Vb * [1, 1, sg] + [.052 + a[0], 0, sg * (a[2] - .008)]; Fb = Fb if sg > 0 else [(f[::-1], uv[::-1]) for f, uv in Fb]; w = []
        for v in Vb: k = float(np.clip((v[1] - .105) / .06, 0, 1)); k = k * k * (3 - 2 * k); w.append({f'sh{sd}': k, f'ft{sd}': 1 - k} if 0 < k < 1 else {f'sh{sd}': 1} if k else {f'ft{sd}': 1})
        add('boot' + sd, Vb, Fb, w, 'shell', tile='F', ratio=.42, smooth=45)
# --- paint: every spot of his picture knows where on the body it sits
src = lambda d, f, n: image(os.path.join(os.path.dirname(d), 'textures', f), n)[..., :3]; A, Bn = np.ones((SH, SW, 3)), np.ones((SH, SW, 3)) * [.5, .5, 1]
def put(t, a, b): x, y, q = TILE[t]; A[y:y + q, x:x + q] = a; Bn[y:y + q, x:x + q] = b
def along(a, b): a, b = REST[a], REST[b]; M = np.abs(V[:, 2:3]) * [0, 0, 1] + V * [1, 1, 0]; d = b - a; return (M - a) @ d / (d @ d)
armT = np.where(along('elbow', 'wrist') > 0, 1 + along('elbow', 'wrist'), along('shoulder', 'elbow')); X1 = np.stack([armT, np.clip(wt('uaL', 'uaR', 'faL', 'faR', 'haL', 'haR') + .5 * wt('clavL', 'clavR'), 0, 1), wt('haL', 'haR')], 1)
def maps(tri, N): P, M = place_map(N, [(u, V[list(i)]) for u, i in tri]); Q, _ = place_map(N, [(u, X1[list(i)]) for u, i in tri]); return grow(P, M, 6), grow(Q, M, 6), M
def vn(p, s):      # smooth 3D noise, -1..1
    p = p * s + 100; i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f); r = 0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2]); q = i + o; h = np.sin(q @ np.array([127.1, 311.7, 74.7])) * 43758.5453; r = r + (h - np.floor(h)) * np.prod(np.where(o, f, 1 - f), axis=-1)
    return r * 2 - 1
NAVY, TEAL, WHT, PINK, GREY, BLACK = (rgb(h) for h in (0x16233f, 0x08a99d, 0xe9ebe8, 0xe8286f, 0x3a4150, 0x15171c))
def ink(c, rgbv, m): m = np.clip(m, 0, 1)[..., None]; return c * (1 - m) + rgbv * m
band = lambda x, a, b, s=.012: sm(a - s, a + s, x) * (1 - sm(b - s, b + s, x))
def design(P, Q, skin):
    """Jersey, trousers and gloves as a function of the place on the body."""
    x, y, z = P[..., 0], P[..., 1], np.abs(P[..., 2]); t, ar, ha = Q[..., 0], Q[..., 1], Q[..., 2]; e = .004
    c = np.broadcast_to(NAVY, P.shape).copy(); jersey = y > HEM
    slant = y - .55 * z; front = sm(-.01, .01, x); c = ink(c, TEAL, sm(1.275, 1.275 + e, slant) * front + sm(1.350, 1.350 + e, y) * (1 - front)); c = ink(c, WHT, band(slant, 1.235, 1.262, e) * front); c = ink(c, PINK, band(slant, 1.215, 1.226, e) * front); c = ink(c, NAVY, sm(NECK - .030, NECK - .026, y + .25 * np.abs(x)) * (z < .10))
    s = c * 0 + TEAL; s = ink(s, WHT, band(t, .52, .80, .01)); s = ink(s, PINK, band(t, .84, .88, .01)); s = ink(s, NAVY, sm(.92, .935, t)); s = ink(s, TEAL, band(t, 1.40, 1.52, .01)); s = ink(s, BLACK, sm(1.80, 1.82, t)); k = sm(.45, .55, ar)[..., None]; c = c * (1 - k) + s * k
    # trousers: white with a navy seat, stretch panels at the knee and a teal and pink flash on the outside
    out = z - .095 * 1; p = c * 0 + WHT; hip = y - .5 * (x + .02); p = ink(p, NAVY, sm(.80, .804, hip)); p = ink(p, NAVY, sm(-.012, -.006, -x - .035) * sm(.50, .52, y)); flash = out + .10 * (y - .7); p = ink(p, TEAL, sm(.028, .031, flash) * band(y, .60, .90, .006)); p = ink(p, PINK, band(flash, .016, .021, .002) * band(y, .60, .90, .006))
    kn = np.hypot((y - REST['knee'][1] - .01) / .092, (z - REST['knee'][2]) / .075); p = ink(p, GREY, (1 - sm(.97, 1.03, kn)) * sm(-.01, 0, x)); p = ink(p, TEAL, (1 - sm(.50, .54, kn)) * sm(.02, .03, x)); p = ink(p, NAVY, 1 - sm(.41, .414, y)); p = ink(p, BLACK, band(y, HEM - .045, HEM + .001, .002))
    c = np.where(jersey[..., None] | (ar > .5)[..., None], c, p); g = ink(c * 0 + NAVY, TEAL, band(t, 2.02, 2.32, .02)); g = ink(g, BLACK, 1 - sm(1.99, 2.0, t)); k = sm(.55, .7, ha)[..., None] * sm(1.86, 1.9, t)[..., None]; c = c * (1 - k) + g * k
    return c * (1 - skin[..., None]) + skin[..., None] * 0
N = 2048; P, Q, M = maps(body_tr, N); alb = src(body, 'rp_eric_rigged_001_mat_baseColor.jpeg', N); nrm = src(body, 'rp_eric_rigged_001_mat_normal.jpeg', N); print('BODY covered', M.mean())
skin = sm(NECK + .040, NECK + .046, P[..., 1] + .25 * P[..., 0]) * (np.abs(P[..., 2]) < .12); lum = alb.mean(-1); y = P[..., 1]; arms = (Q[..., 1] > .5) & (Q[..., 2] < .5)
def blur(a, r):
    for ax in (0, 1): q = np.cumsum(np.concatenate([np.repeat(a.take([0], ax), r + 1, ax), a, np.repeat(a.take([-1], ax), r, ax)], ax), ax); a = (q.take(range(2 * r + 1, q.shape[ax]), ax) - q.take(range(0, q.shape[ax] - 2 * r - 1), ax)) / (2 * r + 1)
    return a
real = np.clip(lum / max(1e-3, np.median(lum[arms & M])), .72, 1.22)      # light and shade of his shirt sleeves
flat = sm(HEM - .06, HEM, y) * (1 - sm(.35, .55, Q[..., 1])) * (1 - skin)      # waistcoat, tie and belt: replaced by jersey cloth
def folds(P):
    w = P + .035 * np.stack([vn(P, 7), vn(P + 7, 7), vn(P + 3, 7)], -1); a = 1 - np.abs(vn(w * [1, 2.2, 1], 9)); b = 1 - np.abs(vn(w * [1.3, 1.8, 1.3] + 5, 21)); k = .45 + 1.0 * np.exp(-((P[..., 1] - 1.02) / .08) ** 2) + .5 * np.exp(-((np.abs(P[..., 2]) - .17) / .05) ** 2); return (.0040 * a ** 2 + .0016 * b ** 2) * k
def relief(P, metres): h = folds(P); gy, gx = np.gradient(h); e = np.hypot(gx, gy) > .004; gx[e] = 0; gy[e] = 0; return h, np.dstack([-gx / metres, -gy / metres, np.ones_like(h)])
ed = [np.linalg.norm(np.cross(V[i[1]] - V[i[0]], V[i[2]] - V[i[0]])) / max(1e-12, abs(np.cross(np.subtract(u[1], u[0]), np.subtract(u[2], u[0])))) for u, i in body_tr[::7]]; mt = float(np.median(ed)) ** .5 / N; print('METRES PER TEXEL', mt)
def finish(c, h, k, weave=True): m = h.mean(); s = 1 + k * np.clip((h - m) / .0055, -1, .4) * .20; w = 1 + .018 * np.sin(np.arange(c.shape[1]) * 2.1)[None] * np.sin(np.arange(c.shape[0]) * 2.1)[:, None]; return c * (s * w)[..., None]
h, rel = relief(P, mt); c = design(P, Q, skin); c = finish(c, h, flat); c = np.where(arms[..., None], c * real[..., None], c) + alb * skin[..., None]
n0 = nrm * 2 - 1; n1 = n0 * (1 - flat[..., None]) + rel * flat[..., None]; hd = Q[..., 2] > .6; n1[hd] = n1[hd] * [.5, .5, 1]; n1 /= np.linalg.norm(n1, axis=-1, keepdims=True); put('G', grow(c, M, 8), grow(n1 * .5 + .5, M, 8))
N = 1024; P, Q, M = maps(base, N); h, rel = relief(P, .56 / N); art = image(backpic, N); c = over(finish(design(P, Q, P[..., 0] * 0), h, 1), art); rel = rel / np.linalg.norm(rel, axis=-1, keepdims=True); put('P', c, rel * .5 + .5)
_, M = place_map(N, [(u, np.zeros((3, 3))) for u, _ in hel]); put('H', grow(src(helm, 'None_baseColor.png', N), M, 8), src(helm, 'None_normal.png', N)); bt = src(boot, 'MotoGP_ShoeObjinitialShadingGroup1_baseColor.jpeg', N); gr = np.clip((bt[..., 1] - np.maximum(bt[..., 0], bt[..., 2])) * 6, 0, 1)[..., None]; bt = bt * (1 - gr) + (bt[..., 1:2] * 1.5 * TEAL) * gr      # the green panels take the colour of the jersey
put('F', bt, src(boot, 'MotoGP_ShoeObjinitialShadingGroup1_normal.jpeg', N))
A[:8, -8:] = 1; Bn[:8, -8:] = [.5, .5, 1]; save(sheet, A); save(sheetn, Bn)
# --- one body; trunk and head apart from the limbs, so they can be hidden in first person
kit.bake_ao([objs], dist=.10, samples=24); o = join(objs, 'rider')
if prev != '-':
    for m in ML:
        m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; b.inputs['Roughness'].default_value = .8 if m.name == 'cloth' else .35
        ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = bpy.data.images.load(sheet); mx = nt.nodes.new('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; nt.links.new(vc.outputs[0], mx.inputs[1]); nt.links.new(ti.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], b.inputs['Base Color'])
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = bpy.data.images.load(sheetn); tn.image.colorspace_settings.name = 'Non-Color'; nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    kit.preview(prev, [('f', (3.6, 1.3, 1.6), (0, .92, 0)), ('b', (-3.4, 1.3, 2.0), (0, .92, 0))], size=(900, 1000), samples=12)
arm = bpy.data.objects.new('rig', bpy.data.armatures.new('rig')); bpy.context.scene.collection.objects.link(arm); bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for i, q in enumerate(BONES): e = arm.data.edit_bones.new(q); e.head = (i * .1, 0, 0); e.tail = (i * .1, 0, .1)
bpy.ops.object.mode_set(mode='OBJECT'); names = [g.name for g in o.vertex_groups]; core = {names.index(q) for q in ('torso', 'pelvis', 'head', 'spine', 'chest', 'clavL', 'clavR')}
dom = [max(v.groups, key=lambda g: g.weight).group in core if len(v.groups) else True for v in o.data.vertices]
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_mode(type='FACE'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
for p in o.data.polygons: p.select = all(dom[i] for i in p.vertices)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT'); two = [q for q in bpy.context.selected_objects if q.type == 'MESH']
for q in two: q.name = q.data.name = 'limbs' if q is o else 'core'; m = q.modifiers.new('a', 'ARMATURE'); m.object = arm; q.parent = arm; q.data.calc_loop_triangles(); print('TRIS', q.name, len(q.data.loop_triangles))
for m in bpy.data.materials:
    if m.use_nodes: [m.node_tree.nodes.remove(x) for x in list(m.node_tree.nodes) if x.type == 'TEX_IMAGE']
bpy.ops.object.select_all(action='DESELECT'); [q.select_set(True) for q in two + [arm]]
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_vertex_color='ACTIVE', export_animations=False, export_skins=True)
