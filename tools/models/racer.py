"""Builds the rider from three CC BY 4.0 models: body by BELAZ, helmet by Pieter Ferreira, boot by Shyam Deep Rudrala. Colours and graphics stay as the authors made them; gloves added.
blender -b --factory-startup -P racer.py -- <body.gltf> <helmet.gltf> <boot.gltf> <out.glb> <out colours.png> <out normals.png> <preview or ->"""
import sys, os, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy, numpy as np; from mathutils import Matrix, Vector; import kit; from kit import C, col; from fit import *
body, helm, boot, out, sheet, sheetn, prev = sys.argv[sys.argv.index('--') + 1:]; kit.reset()
T, NV, PK, WH = rgb(0x06b3a6), rgb(0x0f1f3d), rgb(0xff2c78), rgb(0xf6f4ee); N = 1024
BONES = ['torso', 'pelvis', 'head', 'uaL', 'uaR', 'faL', 'faR', 'haL', 'haR', 'thL', 'thR', 'shL', 'shR', 'ftL', 'ftR']      # same order as js/graphics/riderModel.js
def bone(n):        # bones of the body model -> ours
    s = 'L' if n.startswith('Left') else 'R'
    if 'Eye' in n or n.startswith('Head'): return {'head': 1}
    if n.startswith('Hips') or n.startswith('_root'): return {'pelvis': 1}
    if n.startswith('Spine_'): return {'pelvis': .55, 'torso': .45}
    if n.startswith('Neck'): return {'torso': .5, 'head': .5}
    if n.startswith('Spine') or 'Shoulder' in n: return {'torso': 1}
    for k, b in (('ForeArm', 'fa'), ('Arm', 'ua'), ('Hand', 'ha'), ('UpLeg', 'th'), ('Leg', 'sh'), ('Foot', 'ft'), ('Toe', 'ft')):
        if k in n: return {b + s: 1}
    raise KeyError(n)
def weights(W):
    o = []
    for w in W:
        d = {}
        for n, k in w.items():
            for b, q in bone(n).items(): d[b] = d.get(b, 0) + k * q
        d = dict(sorted(d.items(), key=lambda t: -t[1])[:4]); s = sum(d.values()) or 1; o.append({b: k / s for b, k in d.items()})
    return o
# the body looks along its z axis, its right hand is at -x (values as stored in the file: up is y)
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
mats = {n: bpy.data.materials.new(n) for n in ('cloth', 'shell', 'lens')}; ML = list(mats.values()); objs = []; WHITE = (.998, .002); tr = {k: [] for k in 'TBHF'}
TILE = {'T': (0, .5), 'B': (.5, .5), 'H': (0, 0), 'F': (.5, 0)}
def add(name, V, F, W, mat, tint=None, tile=None, ratio=1.0, smooth=50):
    used = sorted({i for f, _ in F for i in f}); ix = {v: i for i, v in enumerate(used)}; uvs = []
    for f, uv in F:
        if tile:
            uv = [(min(max(a % 1 if a not in (0, 1) else a, .001), .999), min(max(b % 1 if b not in (0, 1) else b, .001), .999)) for a, b in uv]; uvs.append([(TILE[tile][0] + a / 2, TILE[tile][1] + b / 2) for a, b in uv])
            for k in range(1, len(f) - 1): tr[tile].append(((uv[0], uv[k], uv[k + 1]), (V[f[0]], V[f[k]], V[f[k + 1]])))
        else: uvs.append([WHITE] * len(f))
    mi = [ML.index(mats[mat(i) if callable(mat) else mat]) for i in range(len(F))]
    objs.append(make(name, V[used], [[ix[i] for i in f] for f, _ in F], ML, mi, [tint or (1, 1, 1)] * len(F), uvs, smooth, ratio, [W[i] for i in used], BONES))
def trousers(V, F):     # only the cloth: the hard guards, straps and buckles are loose pieces that would flap when the knee bends
    ids = {}; I = [ids.setdefault(tuple(v.round(4)), len(ids)) for v in V]; p = list(range(len(ids)))
    def f(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    for q, _ in F:
        for v in q[1:]: p[f(I[v])] = f(I[q[0]])
    g = {}; [g.setdefault(f(I[q[0][0]]), []).append(q) for q in F]; return max(g.values(), key=len)
for s, z0 in (('L', -.125), ('R', .125)):      # the knee, from inside the trouser leg down into the boot
    V, F, w = [], [], []; R, K = 22, 24
    for i in range(K + 1):
        y = .655 - .30 * i / K; q = i / K; r = np.interp(y, [.355, .42, .47, .567, .655], [.046, .054, .064, .067, .060]); k = float(np.clip((.567 + .055 - y) / .11, 0, 1)); k = k * k * (3 - 2 * k)
        for j in range(R):
            a = 2 * math.pi * j / R; c = math.cos(a); rr = r * (1 + .025 * math.sin(q * 46 + 1.7 * math.sin(a * 2)) * (.3 + q)); V.append((-.004 - .018 * q + rr * 1.06 * c + (.010 * math.exp(-((y - .56) / .05) ** 2) if c > .3 else 0), y, z0 * (1 + .10 * q) + rr * .96 * math.sin(a))); w.append({f'th{s}': 1 - k, f'sh{s}': k} if 0 < k < 1 else {f'sh{s}': 1} if k else {f'th{s}': 1})
    for i in range(K):
        for j in range(R): F.append(((i * R + j, (i + 1) * R + j, (i + 1) * R + (j + 1) % R, i * R + (j + 1) % R)[::-1], [WHITE] * 4))
    add('knee' + s, np.array(V), F, w, 'cloth', col(0x202026), smooth=80)
def slim(V, w):     # thinner sleeves: closer to the bones of the arm, and a little narrower across the shoulders
    V = V.copy(); js = lambda s: [J(s * -.166, 1.503, -.038), J(s * -.31, 1.258, -.06), J(s * -.45, 1.069, .031)]
    for S, s in (('R', 1), ('L', -1)):
        a, b, c = js(s); ka = np.array([d.get('ua' + S, 0) for d in w]); kb = np.array([d.get('fa' + S, 0) for d in w]); k = np.clip(ka + kb, 0, 1)
        def near(p, q): d = q - p; t = np.clip(((V - p) @ d) / (d @ d), 0, 1); return p + t[:, None] * d
        n1, n2 = near(a, b), near(b, c); m = np.linalg.norm(V - n1, axis=1) < np.linalg.norm(V - n2, axis=1); n = np.where(m[:, None], n1, n2); q = n + (V - n) * np.where(m, .72, .74)[:, None]; V = V + (q - V) * k[:, None]
    return V
for name, mat, V, F, W in raw:
    w = weights(W) if W else None
    if mat == 'Wolf3D_Outfit_Top': add('top', slim(V, w), F, w, 'cloth', tile='T')
    elif mat == 'Wolf3D_Outfit_Bottom': add('bottom', V, trousers(V, F), w, 'cloth', tile='B')
    elif mat == 'Wolf3D_Body': add('gloves', curl(V, W), F, w, 'cloth', col(0x17171a), smooth=70)
    elif mat == 'Wolf3D_Skin': add('neck', V * [.93, 1, .93], [f for f in F if V[f[0]][:, 1].mean() < 1.80], w, 'cloth', col(0x0c0f16), ratio=.35)
# helmet: 1 unit = 1 cm or so; sits on the head
hs = .0130; hc = np.array([.022, 1.715, 0]); Hv = None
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
        kind = 'lens' if len(G) == 124 else 'paint' if len(G) in (1006, 212) else 'dark'; n += 1; q = len(tr['H'])
        add(f'helmet{n}', V, G, w, 'lens' if kind == 'lens' else 'shell', col(0xb01818) if kind == 'lens' else None, None if kind == 'lens' else 'H', smooth=45)
        if kind != 'paint': tr['H'][q:] = [(*t, 0) for t in tr['H'][q:]]
        else: tr['H'][q:] = [(*t, 1) for t in tr['H'][q:]]
# boots: sole at the bottom, 0.40 m tall; the model is the right one
for sd, sg in (('R', 1), ('L', -1)):
    for name, mat, V, F, _ in load(boot, ((0, 1, 0), (0, 0, 1), (1, 0, 0)), .0905, (-.085, 0, .02)):
        V = V * [1, 1, sg] + [.012, 0, sg * .146]; F = F if sg > 0 else [(f[::-1], uv[::-1]) for f, uv in F]; w = []
        for v in V: k = float(np.clip((v[1] - .105) / .06, 0, 1)); k = k * k * (3 - 2 * k); w.append({f'sh{sd}': k, f'ft{sd}': 1 - k} if 0 < k < 1 else {f'sh{sd}': 1} if k else {f'ft{sd}': 1})
        q = len(tr['F']); add('boot' + sd, V, F, w, 'shell', tile='F', ratio=.42, smooth=45)
        if sg < 0: del tr['F'][q:]
# --- colours
def src(i, d, f): return image(os.path.join(os.path.dirname(d), 'textures', f), N)[..., :3]
A, B = np.ones((2 * N, 2 * N, 3)), np.ones((2 * N, 2 * N, 3)) * [.5, .5, 1]; lum = lambda a: a.mean(-1, keepdims=True)
def put(t, I, M, nm, soft=1.0):
    x, y = (int(v * 2 * N) for v in TILE[t]); A[y:y + N, x:x + N] = grow(I, M, 8); B[y:y + N, x:x + N] = np.array([.5, .5, 1]) * (1 - soft) + nm * soft
for t, d, pic, rel in (('T', body, 'Wolf3D_Outfit_Top_diffuse.jpeg', 'Wolf3D_Outfit_Top_normal.png'), ('B', body, 'Wolf3D_Outfit_Bottom_diffuse.jpeg', 'Wolf3D_Outfit_Bottom_normal.png'), ('H', helm, 'None_baseColor.png', 'None_normal.png'), ('F', boot, 'MotoGP_ShoeObjinitialShadingGroup1_baseColor.jpeg', 'MotoGP_ShoeObjinitialShadingGroup1_normal.jpeg')):
    _, M = place_map(N, [q[:2] for q in tr[t]]); put(t, src(0, d, pic), M, src(0, d, rel))      # original pictures, unchanged
A[:12, -12:] = 1; B[:12, -12:] = [.5, .5, 1]; save(sheet, A); save(sheetn, B)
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
