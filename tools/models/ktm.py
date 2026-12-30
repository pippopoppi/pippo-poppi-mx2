"""Fits the orange bike by Octane (CC BY 4.0) to the game. The original leans on its stand with the bars turned: this stands it up, straightens the bars,
splits it into its moving pieces, and thins it out. Colours and graphics stay as the author made them.
blender -b --factory-startup -P ktm.py -- <scene.gltf> <out.glb> <out sheet.png> <preview or ->"""
import sys, os, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy, numpy as np, kit; from fit import *; from joints import *
src, out, sheet, prev, *plan = sys.argv[sys.argv.index('--') + 1:]; kit.reset(); painted = []; parts = load(src, ((0, -1, 0), (0, 0, 1), (-1, 0, 0))); Z = np.array([0, 0, 1.])

def islands(V, F):
    """Faces grouped by the loose part they belong to."""
    inv = np.unique(V.round(4), axis=0, return_inverse=True)[1].ravel(); p = list(range(inv.max() + 1)); g = {}
    def root(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    for f, _ in F:
        for v in f[1:]: p[root(inv[v])] = root(inv[f[0]])
    for q in F: g.setdefault(root(inv[q[0][0]]), []).append(q)
    return [(g_, sorted({i for f, _ in g_ for i in f})) for g_ in g.values()]
def wheel(V):
    """Axle direction, centre and radius of a tyre."""
    m = V.mean(0); _, v = np.linalg.eigh(np.cov((V - m).T)); n = v[:, 0] * np.sign(v[2, 0]); X = np.stack([(V - m) @ v[:, 1], (V - m) @ v[:, 2]], 1); r = np.hypot(*X.T); k = r > np.quantile(r, .7)
    q = np.linalg.lstsq(np.c_[2 * X[k], np.ones(k.sum())], (X[k] ** 2).sum(1), rcond=None)[0]; return n, m + v[:, 1] * q[0] + v[:, 2] * q[1], r.max()
def turn(axis, a): x, y, z = axis; K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K

# --- stand it up: the rear wheel gives the lean, the front wheel the angle of the bars
tyre = next(p for p in parts if p[1] == 'Rubber'); (nr, cR, rr), (nf, cF, rf) = sorted((wheel(tyre[2][ix]) for _, ix in islands(tyre[2], tyre[3])), key=lambda w: w[1][0])
d = cF - cR; d -= nr * (d @ nr); base = np.linalg.norm(d); x = d / base; y = np.cross(nr, x); a = math.asin((rf - rr) / base); A = np.stack([x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a), nr]); K = 1.48 / base
nf = A @ nf; hub = A @ (cF - cR); ax = np.cross(Z, nf); ax /= np.linalg.norm(ax); ax *= np.sign(ax[1]); th = math.acos(nf[2]); U = turn(ax, th); U = U if (U @ nf)[2] > .9999 else U.T
fw = np.array([ax[1], -ax[0], 0]); off = min((o for o in np.linspace(0, .15, 301)), key=lambda o: abs((U @ (hub - (hub * [1, 1, 0] - fw * o)))[2])); P0 = hub * [1, 1, 0] - fw * off; hub0 = U @ (hub - P0) + P0
tilt = turn(Z, math.atan2(-ax[0], ax[1]) * -1 + RAKE); print('lean', math.degrees(math.acos(A[1][1])), 'bars', math.degrees(th), 'rake', math.degrees(math.atan2(-ax[0], ax[1])), 'offset', off, 'hub', hub0)
def front(V): return ((V - P0) @ U.T + P0 - hub0) @ tilt.T * K + [1.48, .35, 0]
def rear(V): return V * K + [0, .33, 0]

# source material -> our material, the colour it has in the original (white where it has a picture)
W = (1, 1, 1); MAT = {'Orange_Plastics': ('plastic', W), 'Black_Seat': ('rubberprint', W), 'Titanium': ('plastic', W), 'White_plastic': ('rubber', (.006,) * 3), 'Glass': ('plastic', (.8,) * 3), 'Radiator': ('metal', (.19,) * 3), 'Brushed_Aluminum_3': ('metal', (.30,) * 3), 'Dark_Metal': ('metal', (.04,) * 3), 'Rubber': ('rubber', (.01,) * 3),
  'Aluminum_foil': ('metal', (.01,) * 3), 'Red_Reflector': ('plastic', (.21, .06, .05)), 'Brushed_Stainless_Steel': ('metal', W), 'Rims': ('metal', (.004,) * 3), 'Satin_Titanium': ('metal', W), 'Orange_Metal': ('plastic', (.22, .06, .01)), 'Chain': ('metal', (.06,) * 3), 'Fuel_Tank': ('rubber', (.13, .12, .11))}
if plan: MAT['Orange_Metal'] = ('plastic', (.010, .022, .075))      # the white bike has dark blue ones
KEEP = {'Chain': .16, 'Rubber': .75, 'Brushed_Stainless_Steel': .4, 'Brushed_Aluminum_3': .5, 'Orange_Plastics': .8, 'White_plastic': .7, 'Rims': .75}; TILE = {'Orange_Plastics': (0, .5), 'Titanium': (.5, .5), 'Black_Seat': (.5, 0)}
mats = {n: bpy.data.materials.new(n) for n in ('plastic', 'metal', 'rubber', 'rubberprint')}; ML = list(mats.values()); objs = {k: [] for k in FR}; grips = []
for name, mat, V, F, _ in parts:
    mat = mat.split('.')[0]; mat = 'White_plastic' if mat.startswith('White_plastic') else mat; m, colour = MAT[mat]; G = (V - cR) @ A.T; bins = {}
    for g, ix in islands(V, F):
        q = G[ix]; lo, hi = q.min(0), q.max(0); c0 = (lo + hi) / 2; ahead = (c0 - P0) @ fw; up = (c0 - hub) @ ax; n = len(g)
        if hi[1] < .1 and lo[2] < -.24 or n == 129: continue                                              # the stand
        if mat in ('Titanium', 'Aluminum_foil') and .3 < c0[0] < .5 and c0[1] < .3 and n > 300: continue   # the shock spring: the game draws its own, which moves
        if mat in ('Rubber', 'Rims'): pc = 'wheelF' if c0[0] > .75 else 'wheelR'
        elif n in (7097, 1954): pc = 'wheelF'
        elif n in (7192, 1488, 1820): pc = 'wheelR'
        elif ahead > -.045 or c0[1] > .745: pc = 'lower' if up < .24 else 'bars'
        elif mat == 'Chain' or c0[0] < .47 and c0[1] < .22 and mat not in ('Satin_Titanium', 'Orange_Plastics'): pc = 'swing'
        else: pc = 'body'
        if n == 722: grips.append(front(q))
        bins.setdefault(pc, []).extend(g)
    for pc, g in bins.items():
        used = sorted({i for f, _ in g for i in f}); ix = {v: i for i, v in enumerate(used)}; q = G[used]; q = front(q) if pc in ('bars', 'lower', 'wheelF') else rear(q); uvs = []
        if pc == 'wheelF': q = (q - [1.48, .35, 0]) * [.35 / rf / K, .35 / rf / K, 1] + [1.48, .35, 0]
        if pc == 'wheelR': q = (q - [0, .33, 0]) * [.33 / rr / K, .33 / rr / K, 1] + [0, .33, 0]
        for f, uv in g:
            if plan and mat == 'Orange_Plastics': u = np.array(uv); u -= np.floor(u.mean(0)); painted.extend((np.c_[u[[0, k, k + 1]], q[[ix[f[0]], ix[f[k]], ix[f[k + 1]]]]], list(FR).index(pc)) for k in range(1, len(f) - 1))
            if mat not in TILE: uvs.append([WHITE] * len(f)); continue
            u = np.array(uv); u -= np.floor(u.mean(0)); u = u.clip(.001, .999); uvs.append([(TILE[mat][0] + p / 2, TILE[mat][1] + r / 2) for p, r in u])
        objs[pc].append(make(name, FR[pc](q), [[ix[i] for i in f] for f, _ in g], ML, [ML.index(mats[m])] * len(g), [colour] * len(g), uvs, ratio=KEEP.get(mat, .8) if len(g) > 300 else 1))
    if mat in TILE: u = np.array([c for _, uv in F for c in uv]); print('uv', mat, u.min(0), u.max(0))
for g in grips: c0 = (g.min(0) + g.max(0)) / 2; print('GRIP bars frame', FR['bars'](c0[None])[0], 'design', c0)
tx = f'{os.path.dirname(src)}/textures/'; sheet_of({k: (v, tx + k + '_baseColor' + ('.jpeg' if k == 'Titanium' else '.png')) for k, v in TILE.items()}, sheet)
if plan: np.savez_compressed(plan[0], tri=np.array([a for a, _ in painted]), piece=np.array([b for _, b in painted]))      # where on the bike every spot of the plastics' picture sits, for husky.py
finish(objs, ML, sheet, out, prev)
