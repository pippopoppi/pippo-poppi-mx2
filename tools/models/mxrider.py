"""Builds the rider: motocross gear by Mint (CC0), helmet by Pieter Ferreira, boot by Shyam Deep Rudrala and hands by BELAZ (CC BY 4.0). Colours stay as the authors made them; the plain back gets a back plate and a number.
blender -b --factory-startup -P mxrider.py -- <gear.glb> <body.gltf> <helmet.gltf> <boot.gltf> <back.png> <back height.png> <out.glb> <out colours.png> <out normals.png> <preview or ->"""
import sys, os, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy, numpy as np; from mathutils import Matrix, Vector; import kit; from kit import C, col; from fit import *
gear, body, helm, boot, backpic, backrel, out, sheet, sheetn, prev = sys.argv[sys.argv.index('--') + 1:]; kit.reset()
BONES = ['torso', 'pelvis', 'head', 'uaL', 'uaR', 'faL', 'faR', 'haL', 'haR', 'thL', 'thR', 'shL', 'shR', 'ftL', 'ftR']      # same order as js/graphics/riderModel.js
# joints of the gear model, in metres (js/graphics/riderModel.js has the same numbers): right side, mirrored for the left
SC = .975; REST = dict(hips=(0, .985, 0), neck=(-.045, 1.520, 0), head=(.0, 1.715, 0), shoulder=(-.045, 1.440, .185), elbow=(-.045, 1.185, .285), wrist=(.0, .985, .345), knuckle=(.029, .906, .392), hip=(0, .950, .095), knee=(.005, .565, .150), ankle=(-.03, .125, .168))
OLDWRIST = (.031, 1.069, .45)
at3 = lambda n, s=1: np.array(REST[n]) * [1, 1, s]
raw = load(body, ((0, -1, 0), (0, 0, 1), (-1, 0, 0)))
J = lambda x, y, z: np.array([z, y, -x])        # joint from file axes to game axes
def rot(p, o, ax, a): p = p - o; ax = ax / np.linalg.norm(ax); return o + p * math.cos(a) + np.cross(ax, p) * math.sin(a) + np.outer(p @ ax, ax) * (1 - math.cos(a))
FING = {'Index': [(.494, 1.001, .096), (.507, .963, .116), (.51, .938, .129)], 'Middle': [(.499, .991, .072), (.518, .953, .088), (.524, .921, .103)], 'Ring': [(.498, .987, .047), (.516, .95, .06), (.521, .92, .072)], 'Pinky': [(.495, .982, .022), (.509, .953, .03), (.513, .932, .038)]}
def curl(V, W):     # closes the hands around a grip
    V = V.copy()
    for S, sg in (('Left', 1), ('Right', -1)):
        ax = J(0, 0, 1) * 1.0; ax = J(sg * -.005, .019, .074); palm = -1 * sg
        for f, js in FING.items():
            js = [J(sg * a, b, c) for a, b, c in js]
            for i in (2, 1, 0):
                k = np.array([sum(q for n, q in w.items() if n.startswith(f'{S}Hand{f}') and int(n.split(f)[1][0]) >= i + 1) for w in W]); R = rot(V, js[i], ax, palm * math.radians((62, 78, 55)[i])); V = V * (1 - k[:, None]) + R * k[:, None]
        k = np.array([sum(q for n, q in w.items() if n.startswith(f'{S}HandThumb') and n.split('Thumb')[1][0] in '234') for w in W]); R = rot(V, J(sg * .455, 1.03, .085), J(sg * .1, -.3, .2), palm * math.radians(35)); V = V * (1 - k[:, None]) + R * k[:, None]
    return V
mats = {n: bpy.data.materials.new(n) for n in ('cloth', 'shell', 'lens')}; ML = list(mats.values()); objs = []; tr = {'H': [], 'G': []}
# colour sheet, 4096 x 2048: gear on the left, back plate and boots top right, helmet below; the last corner is plain white
SW, SH = 4096, 2048; TILE = {'G': (0, 0, 2048), 'P': (2048, 1024, 1024), 'H': (2048, 0, 1024), 'F': (3072, 1024, 1024)}; WHITE = (.9985, .002)
def tuv(t, a, b): x, y, n = TILE[t]; a, b = min(max(a, .001), .999), min(max(b, .001), .999); return ((x + a * n) / SW, (y + b * n) / SH)
def add(name, V, F, W, mat, tint=None, tile=None, ratio=1.0, smooth=50):
    used = sorted({i for f, _ in F for i in f}); ix = {v: i for i, v in enumerate(used)}; uvs = []
    for k, (f, uv) in enumerate(F):
        t = tile[k] if isinstance(tile, list) else tile; uvs.append([tuv(t, *q) for q in uv] if t else [WHITE] * len(f))
        if t in tr: [tr[t].append(((uv[0], uv[q], uv[q + 1]), (V[f[0]], V[f[q]], V[f[q + 1]]))) for q in range(1, len(f) - 1)]
    objs.append(make(name, V[used], [[ix[i] for i in f] for f, _ in F], ML, [ML.index(mats[mat])] * len(F), [tint or (1, 1, 1)] * len(F), uvs, smooth, ratio, [W[i] for i in used], BONES))
# --- gear: weights from the bones by heat, on a copy with joined seams
_, _, V, F, _ = load(gear, ((0, -1, 0), (0, 0, 1), (-1, 0, 0)))[0]; V = V * SC; V[:, 1] -= V[:, 1].min(); V[:, 2] -= (V[:, 2].max() + V[:, 2].min()) / 2; print('BOX', V.min(0), V.max(0))
key = {}; ids = np.array([key.setdefault(tuple(np.round(v, 4)), len(key)) for v in V]); U = np.array(list(key)); G = [f for f in ([ids[i] for i in q] for q, _ in F) if len(set(f)) == len(f)]
me = bpy.data.meshes.new('h'); me.from_pydata([(C @ Vector(v))[:] for v in U], [], [list(map(int, f)) for f in G]); h = bpy.data.objects.new('h', me); bpy.context.scene.collection.objects.link(h)
ar = bpy.data.objects.new('ha', bpy.data.armatures.new('ha')); bpy.context.scene.collection.objects.link(ar); bpy.context.view_layer.objects.active = ar; bpy.ops.object.mode_set(mode='EDIT')
def eb(n, a, b): e = ar.data.edit_bones.new(n); e.head = C @ Vector(a); e.tail = C @ Vector(b)
eb('pelvis', at3('hips') - [0, .10, 0], at3('hips') + [0, .06, 0]); eb('torso', at3('hips') + [0, .06, 0], at3('neck')); eb('head', at3('neck'), at3('head') + [0, .1, 0])
for S, s in (('L', -1), ('R', 1)):
    for n, a, b in (('ua', 'shoulder', 'elbow'), ('fa', 'elbow', 'wrist'), ('ha', 'wrist', 'knuckle'), ('th', 'hip', 'knee'), ('sh', 'knee', 'ankle')): eb(n + S, at3(a, s), at3(b, s))
    eb('ft' + S, at3('ankle', s), at3('ankle', s) + [.15, -.09, 0])
bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.select_all(action='DESELECT'); h.select_set(True); ar.select_set(True); bpy.context.view_layer.objects.active = ar; bpy.ops.object.parent_set(type='ARMATURE_AUTO')
gn = [g.name for g in h.vertex_groups]; HW = [{gn[g.group]: g.weight for g in v.groups if g.weight > .02} for v in h.data.vertices]; print('UNWEIGHTED', sum(not w for w in HW)); bpy.data.objects.remove(h); bpy.data.objects.remove(ar)
seg = {n: (at3(a, s), at3(b, s)) for S, s in (('L', -1), ('R', 1)) for n, a, b in (('ua' + S, 'shoulder', 'elbow'), ('fa' + S, 'elbow', 'wrist'), ('th' + S, 'hip', 'knee'), ('sh' + S, 'knee', 'ankle'))}; seg.update(torso=(at3('hips'), at3('neck')), head=(at3('neck'), at3('head')))
def nearest(v):
    def d(a, b): q = b - a; t = np.clip((v - a) @ q / (q @ q), 0, 1); return np.linalg.norm(v - a - q * t)
    return min(seg, key=lambda n: d(*seg[n]))
W = []
for v, i in zip(V, ids):
    w = dict(HW[i]) or {nearest(v): 1}; side = 'L' if v[2] < 0 else 'R'; w = {b: k for b, k in w.items() if b[-1] not in 'LR' or b[-1] == side} or {nearest(v): 1}
    if v[1] < .16: w = {'ft' + side: 1}                       # the boot does not bend like a sock
    elif v[1] < .40: k = float(np.clip((v[1] - .14) / .07, 0, 1)); w = {'sh' + side: k, 'ft' + side: 1 - k} if k < 1 else {'sh' + side: 1}
    w = dict(sorted(w.items(), key=lambda t: -t[1])[:4]); s = sum(w.values()); W.append({b: k / s for b, k in w.items() if k > 0})
def pics(path):
    old = set(bpy.data.images); have = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path); r = {}
    for i in set(bpy.data.images) - old:
        i.colorspace_settings.name = 'Non-Color'; a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); r[i.name.split('.')[0]] = a.reshape(i.size[1], i.size[0], 4)[..., :3].astype(float)
    for o in set(bpy.data.objects) - have: bpy.data.objects.remove(o)
    return r
g = pics(gear)
def skin(uv): r = sample(g['diffuse'], np.array([np.mean([q[0] for q in uv])]), np.array([np.mean([q[1] for q in uv])]))[0]; return r[1] - (r[0] + r[2]) / 2 < .05      # not the green of the jersey
def keep(f, uv):        # without the head and the hands: a better helmet and closed fists take their place
    p = V[list(f)].mean(0); s = 1 if p[2] > 0 else -1
    if p[1] > 1.475 and abs(p[2]) < .10 and p[0] > -.10 and skin(uv): return False
    if p[1] < .375 or p[1] > 1.575 or (p[1] > 1.485 and np.hypot(p[0] + .02, p[2]) < .088): return False
    a, b = at3('elbow', s), at3('wrist', s); d = (b - a) / np.linalg.norm(b - a); return not ((p - b) @ d > .018 and abs(p[2]) > .25)
F = [q for q in F if keep(*q)]
# slimmer: closer to the bones, most of all the sleeves
def slim():
    lay = np.zeros(len(V)); Q = np.zeros_like(V)
    for n, k in [(b + S, q) for S in 'LR' for b, q in (('ua', .73), ('fa', .80), ('th', .86), ('sh', .90))]:
        a, b = seg[n]; d = b - a; t = np.clip((V - a) @ d / (d @ d), 0, 1); c = a + t[:, None] * d; w = np.array([x.get(n, 0) for x in W]); Q += (c + (V - c) * k) * w[:, None]; lay += w
    c = np.array([-.03, 0, 0]) * [1, 0, 0]; T = V.copy(); T[:, 0] = c[0] + (V[:, 0] - c[0]) * .90; T[:, 2] = V[:, 2] * np.interp(V[:, 1], [.95, 1.25, 1.45], [.88, .86, .92]); return Q + T * (1 - lay)[:, None]
V = slim()
# the back: its own picture, seen straight from behind. x from -.30 to .30, y from .98 to 1.58
bx = lambda v: (.5 + v[2] / .60, (v[1] - .98) / .60); tile, F2, base = [], [], []
for f, uv in F:
    p = V[list(f)]; n = np.cross(p[1] - p[0], p[2] - p[0]); n = n / (np.linalg.norm(n) + 1e-12); c = p.mean(0); arm = max(sum(q for b, q in W[i].items() if b[:2] in ('ua', 'fa')) for i in f)
    if n[0] < -.12 and .99 < c[1] < 1.56 and arm < .75 and c[0] < 0: q = [bx(v) for v in p]; [base.append(((q[0], q[k], q[k + 1]), tuple((*uv[j], 0) for j in (0, k, k + 1)))) for k in range(1, len(f) - 1)]; F2.append((f, q)); tile.append('P')
    else: F2.append((f, uv)); tile.append('G')
print('BACK', tile.count('P'), 'of', len(tile)); add('gear', V, F2, W, 'cloth', tile=tile, ratio=.92, smooth=60)
for name, mat, V1, F1, W1 in raw:       # closed gloves, moved to the new wrists; dark neck
    if mat == 'Wolf3D_Skin': add('neck', V1 * [1.05, 1, 1.05] + [REST['neck'][0] + .033, 0, 0], [f for f in F1 if V1[f[0]][:, 1].mean() < 1.80], [{'head': .5, 'torso': .5} if v[1] < 1.6 else {'head': 1} for v in V1], 'cloth', col(0x0c0f16), ratio=.35)
    if mat == 'Wolf3D_Body':
        w = [{('haL' if v[2] < 0 else 'haR'): 1} for v in V1]; Q = curl(V1, W1); s = np.sign(V1[:, 2:3]); Q = Q + np.hstack([np.full_like(s, REST['wrist'][0] - OLDWRIST[0]), np.full_like(s, REST['wrist'][1] - OLDWRIST[1]), s * (REST['wrist'][2] - OLDWRIST[2])])
        add('gloves', Q, F1, w, 'cloth', col(0x17171a), smooth=70)
# helmet: 1 unit = 1 cm or so; sits on the head
hs = .0130; hc = np.array(REST['head'])
for name, mat, V, F, _ in load(helm, ((1, 0, 0), (0, 0, 1), (0, -1, 0)), hs, (1.0, 0, 167.6)):
    V = V + hc; key = {}; par = {}
    def find(a):
        while par.setdefault(a, a) != a: a = par[a]
        return a
    ids = [key.setdefault(tuple(np.round(v, 5)), len(key)) for v in V]
    for f, _ in F:
        for v in f[1:]: par[find(ids[v])] = find(ids[f[0]])
    g = {}; [g.setdefault(find(ids[f[0][0]]), []).append(f) for f in F]; w = [{'head': 1}] * len(V); n = 0
    for G in g.values():
        kind = 'lens' if len(G) == 124 else 'paint' if len(G) in (1006, 212) else 'dark'; n += 1
        add(f'helmet{n}', V, G, w, 'lens' if kind == 'lens' else 'shell', col(0xb01818) if kind == 'lens' else None, None if kind == 'lens' else 'H', smooth=45)
# boots: sole at the bottom, 0.40 m tall; the model is the right one
for sd, sg in (('R', 1), ('L', -1)):
    for name, mat, V, F, _ in load(boot, ((0, 1, 0), (0, 0, 1), (1, 0, 0)), .0905, (-.085, 0, .02)):
        V = V * [1, 1, sg] + [.022, 0, sg * .160]; F = F if sg > 0 else [(f[::-1], uv[::-1]) for f, uv in F]; w = []
        for v in V: k = float(np.clip((v[1] - .105) / .06, 0, 1)); k = k * k * (3 - 2 * k); w.append({f'sh{sd}': k, f'ft{sd}': 1 - k} if 0 < k < 1 else {f'sh{sd}': 1} if k else {f'ft{sd}': 1})
        add('boot' + sd, V, F, w, 'shell', tile='F', ratio=.42, smooth=45)
# --- colours: the original pictures, and the back plate drawn over the back
src = lambda d, f, n: image(os.path.join(os.path.dirname(d), 'textures', f), n)[..., :3]; A, B = np.ones((SH, SW, 3)), np.ones((SH, SW, 3)) * [.5, .5, 1]
def put(t, a, b): x, y, n = TILE[t]; A[y:y + n, x:x + n] = a; B[y:y + n, x:x + n] = b
g = pics(gear); N = 2048
def vn(p, s):      # smooth 3D noise, -1..1
    p = p * s + 100; i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f); r = 0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2]); q = i + o; h = np.sin(q @ np.array([127.1, 311.7, 74.7])) * 43758.5453; r = r + (h - np.floor(h)) * np.prod(np.where(o, f, 1 - f), axis=-1)
    return r * 2 - 1
P3, MG = place_map(N, tr['G']); P3 = grow(P3, MG, 6)
def folds(P):      # height of the cloth in metres: folds that run around the limbs, deepest near the joints and the waist
    y, z = P[..., 1], np.abs(P[..., 2]); warp = P + .035 * np.stack([vn(P, 9), vn(P + 7, 9), vn(P + 3, 9)], -1); near = lambda n, r: np.exp(-(np.linalg.norm(np.stack([P[..., 0], y, z], -1) - at3(n), axis=-1) / r) ** 2)
    a = 1 - np.abs(vn(warp * [1, 2.6, 1], 13)); b = 1 - np.abs(vn(warp * [1.3, 2.2, 1.3] + 5, 27)); k = .35 + 1.0 * near('elbow', .13) + .6 * near('shoulder', .12) + .9 * near('knee', .14) + .8 * near('hip', .14) + .7 * np.exp(-((y - 1.02) / .07) ** 2)
    return (.0058 * a ** 2 + .0020 * b ** 2) * k
def cloth(rgb):    # the soft green parts, not the plastic
    d = rgb[..., 1] - (rgb[..., 0] + rgb[..., 2]) / 2; return np.clip((d - .06) / .08, 0, 1)
def dress(rgb, P, metres, M):
    h = folds(P); gy, gx = np.gradient(h); e = np.hypot(gx, gy) > .004; gx[e] = 0; gy[e] = 0; k = cloth(rgb); s = 1 / metres; mean = h[M].mean(); weave = .02 * np.sin(np.arange(h.shape[1]) * 2.1)[None] * np.sin(np.arange(h.shape[0]) * 2.1)[:, None]
    c = rgb * (1 + k * (np.clip((h - mean) / .0045, -1, .25) * .22 + weave))[..., None]; return c, np.dstack([-gx * s * k, -gy * s * k])
def tilt(n, t): q = n * 2 - 1; q = np.dstack([q[..., 0] + t[..., 0], q[..., 1] + t[..., 1], q[..., 2]]); return q / np.linalg.norm(q, axis=-1, keepdims=True) * .5 + .5
e = [np.linalg.norm(np.cross(np.subtract(p[1], p[0]), np.subtract(p[2], p[0]))) / max(1e-12, abs(np.cross(np.subtract(u[1], u[0]), np.subtract(u[2], u[0])))) for u, p in tr['G'][::7]]; mt = float(np.median(e)) ** .5 / N; print('METRES PER TEXEL', mt)
c, t = dress(g['diffuse'], P3, mt, MG); put('G', c, tilt(g['normal'], t)); N = 1024
P0, M = place_map(N, base); under = grow(sample(g['diffuse'], P0[..., 0], P0[..., 1]), M, 12); un = grow(sample(g['normal'], P0[..., 0], P0[..., 1]), M, 12); art = image(backpic, N); hgt = image(backrel, N)[..., 0]
gy, gx = np.gradient(hgt); rel = np.dstack([np.clip(.5 - gx * 5, 0, 1), np.clip(.5 - gy * 5, 0, 1), np.ones((N, N))])
yy, xx = np.meshgrid((np.arange(N) + .5) / N * .6 + .98, ((np.arange(N) + .5) / N - .5) * .6, indexing='ij'); c, t = dress(under, np.dstack([np.full((N, N), -.13), yy, xx]), .6 / N, M); put('P', over(c, art), tilt(rel, t * .8))
_, M = place_map(N, [q[:2] for q in tr['H']]); put('H', grow(src(helm, 'None_baseColor.png', N), M, 8), src(helm, 'None_normal.png', N)); put('F', src(boot, 'MotoGP_ShoeObjinitialShadingGroup1_baseColor.jpeg', N), src(boot, 'MotoGP_ShoeObjinitialShadingGroup1_normal.jpeg', N))
A[:8, -8:] = 1; B[:8, -8:] = [.5, .5, 1]; save(sheet, A); save(sheetn, B)
# --- one body; trunk and head apart from the limbs, so they can be hidden in first person
kit.bake_ao([objs], dist=.10, samples=24); o = join(objs, 'rider')
if prev != '-':
    for m in ML:
        m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; b.inputs['Roughness'].default_value = .8 if m.name == 'cloth' else .35
        ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = bpy.data.images.load(sheet); mx = nt.nodes.new('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; nt.links.new(vc.outputs[0], mx.inputs[1]); nt.links.new(ti.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], b.inputs['Base Color'])
    kit.preview(prev, [('f', (3.6, 1.3, 1.6), (0, .95, 0)), ('b', (-3.4, 1.3, 2.0), (0, .95, 0))], size=(760, 900), samples=12)
arm = bpy.data.objects.new('rig', bpy.data.armatures.new('rig')); bpy.context.scene.collection.objects.link(arm); bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for i, n in enumerate(BONES): e = arm.data.edit_bones.new(n); e.head = (i * .1, 0, 0); e.tail = (i * .1, 0, .1)
bpy.ops.object.mode_set(mode='OBJECT'); names = [g.name for g in o.vertex_groups]; core = {names.index(n) for n in ('torso', 'pelvis', 'head')}
dom = [max(v.groups, key=lambda g: g.weight).group in core if len(v.groups) else True for v in o.data.vertices]
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
for p in o.data.polygons: p.select = all(dom[i] for i in p.vertices)
for i, v in enumerate(o.data.vertices): v.select = False
for p in o.data.polygons:
    if p.select: [setattr(o.data.vertices[i], 'select', True) for i in p.vertices]
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_mode(type='FACE'); bpy.ops.object.mode_set(mode='OBJECT')
for p in o.data.polygons: p.select = all(dom[i] for i in p.vertices)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT'); two = list(bpy.context.selected_objects); two = [q for q in two if q.type == 'MESH']
for q in two: q.name = q.data.name = 'limbs' if q is o else 'core'; m = q.modifiers.new('a', 'ARMATURE'); m.object = arm; q.parent = arm; q.data.calc_loop_triangles(); print('TRIS', q.name, len(q.data.loop_triangles))
for m in bpy.data.materials:
    if m.use_nodes: [m.node_tree.nodes.remove(n) for n in list(m.node_tree.nodes) if n.type == 'TEX_IMAGE']
bpy.ops.object.select_all(action='DESELECT'); [q.select_set(True) for q in two + [arm]]
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_vertex_color='ACTIVE', export_animations=False, export_skins=True)
