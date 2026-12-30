"""Small modelling kit for Blender: smooth panels, sweeps, lathes and blocks in the game's axes
(x forward, y up, z right, metres). Used by bike.py and rider.py."""
import bpy, bmesh, math
import numpy as np
from mathutils import Matrix, Vector

C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))      # game axes -> Blender axes
WHITE_UV = (0.985, 0.015)                                                  # a white spot in the graphics sheet

def col(h):
    f = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return tuple(f(((h >> s) & 255) / 255) for s in (16, 8, 0))

def crom(P, n):
    """Smooth curve through points P (k x d), n steps per span."""
    P = np.asarray(P, float); k = len(P)
    if k == 2: return np.array([P[0] + (P[1] - P[0]) * t for t in np.linspace(0, 1, n + 1)])
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for i in range(k - 1):
        a, b, c, d = Q[i:i + 4]
        for t in np.arange(n) / n:
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-1]); return np.array(out)

class Part:
    """One moving piece of a model. Geometry is stored in its own local frame."""
    def __init__(self, name): self.name = name; self.bm = bmesh.new(); self.c = self.bm.loops.layers.float_color.new('Tint'); self.u = self.bm.loops.layers.uv.new('UVMap'); self.mats = []
    def raw(self, V, F, mat, color, uv=None, mirror=False, xf=None, plain=(), back_color=(1, 1, 1)):
        V = np.asarray(V, float)
        if xf is not None: V = np.array([(xf @ Vector(p))[:] for p in V])
        for s in ((1, -1) if mirror else (1,)):
            tmp = bmesh.new(); vs = [tmp.verts.new((p[0], p[1], p[2] * s)) for p in V]; back = tmp.faces.layers.int.new('back')
            for fi, f in enumerate(F):
                try: tmp.faces.new([vs[i] for i in f])[back] = fi in plain          # plain: faces without print
                except ValueError: pass
            bmesh.ops.remove_doubles(tmp, verts=tmp.verts, dist=1e-5); bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
            if mat not in self.mats: self.mats.append(mat)
            mi = self.mats.index(mat); m = {}
            for v in tmp.verts: m[v] = self.bm.verts.new(v.co)
            two = lambda fn: callable(fn) and fn.__code__.co_argcount == 2        # (corner, face centre): crisp borders between regions
            for f in tmp.faces:
                mid = f.calc_center_median(); g = self.bm.faces.new([m[v] for v in f.verts]); g.material_index = mi
                for l in g.loops:
                    p = l.vert.co; cc = back_color if f[back] else (color(p, mid) if two(color) else color(p)) if callable(color) else color; l[self.c] = (*cc, 1); l[self.u].uv = (uv(p, mid) if two(uv) else uv(p)) if uv and not f[back] else WHITE_UV
            tmp.free()
        return self
    # --- shapes
    def sweep(self, pts, ry, rz=None, mat='metal', color=(1, 1, 1), p=2.0, seg=10, n=6, up=None, cap=True, folds=0.0, **k):
        """Tube or beam along a smooth path. ry/rz: half height / half width, one number or one per point. p: 2 round, 5 boxy."""
        K = len(pts); f = lambda r: np.full(K, float(r)) if np.isscalar(r) else np.asarray(r, float)
        ry = f(ry); rz = ry if rz is None else f(rz); D = crom(np.column_stack([np.asarray(pts, float), ry, rz]), n); P = D[:, :3]
        T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; V, F = [], []
        ref = np.array(up if up is not None else (0, 0, 1), float); side = ref if abs(ref.dot(T[0])) < 0.95 else np.array((1.0, 0, 0))
        for i in range(len(P)):
            side = side - T[i] * side.dot(T[i]); side /= np.linalg.norm(side); nn = np.cross(side, T[i])
            for j in range(seg):
                a = (j + 0.5) / seg * 2 * math.pi; c, s = math.cos(a), math.sin(a); e = 2 / p; w = 1.0
                if folds:     # cloth creases, stronger towards both ends
                    q = i / (len(P) - 1); w += folds * (0.35 + abs(2 * q - 1)) * (math.sin(q * 34 + 2.1 * math.sin(a + 1) + 1.3 * math.sin(2 * a)) + 0.6 * math.sin(q * 57 - 3 * math.sin(a * 2 + 2)))
                V.append(P[i] + side * math.copysign(abs(c) ** e, c) * abs(D[i, 4]) * w + nn * math.copysign(abs(s) ** e, s) * abs(D[i, 3]) * w)
        for i in range(len(P) - 1):
            for j in range(seg): a = i * seg + j; b = i * seg + (j + 1) % seg; F.append((a, b, b + seg, a + seg))
        if cap: F += [tuple(range(seg)), tuple(range((len(P) - 1) * seg, len(P) * seg))]
        return self.raw(V, F, mat, color, **k)
    def panel(self, grid, t=0.005, mat='plastic', color=(1, 1, 1), nu=5, nv=4, face=None, **k):
        """Thin moulded sheet through a grid of points (rows x columns x 3). face: direction the printed side looks; the other side is plain."""
        G = np.asarray(grid, float); A = np.array([crom(r, nu) for r in G]); A = np.array([crom(A[:, j], nv) for j in range(A.shape[1])]).transpose(1, 0, 2)
        R, S, _ = A.shape; du = np.gradient(A, axis=1); dv = np.gradient(A, axis=0); N = np.cross(du, dv); N /= np.linalg.norm(N, axis=2)[..., None] + 1e-12
        V = np.concatenate([A.reshape(-1, 3), (A - N * t).reshape(-1, 3)]); F = []; o = R * S; q = lambda i, j: i * S + j
        for i in range(R - 1):
            for j in range(S - 1): F += [(q(i, j), q(i, j + 1), q(i + 1, j + 1), q(i + 1, j)), tuple(o + x for x in (q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)))]
        ring = [q(0, j) for j in range(S)] + [q(i, S - 1) for i in range(1, R)] + [q(R - 1, j) for j in range(S - 2, -1, -1)] + [q(i, 0) for i in range(R - 2, 0, -1)]
        for a, b in zip(ring, ring[1:] + ring[:1]): F.append((a, o + a, o + b, b))
        return self.raw(V, F, mat, color, plain=() if face is None else set(range(1 if np.mean(N @ np.asarray(face, float)) > 0 else 0, 2 * (R - 1) * (S - 1), 2)), **k)
    def lathe(self, prof, at=(0, 0, 0), seg=32, mat='metal', color=(1, 1, 1), wave=None, **k):
        """Turned part around the z axis through `at`. prof: closed list of (radius, z)."""
        V, F, m = [], [], len(prof)
        for i in range(seg):
            a = i / seg * 2 * math.pi
            for j, (r, z) in enumerate(prof): r = r * (1 + wave(i, j)) if wave else r; V.append((at[0] + math.cos(a) * r, at[1] + math.sin(a) * r, at[2] + z))
        for i in range(seg):
            for j in range(m): a, b = i * m + j, i * m + (j + 1) % m; c, d = ((i + 1) % seg) * m + (j + 1) % m, ((i + 1) % seg) * m + j; F.append((a, b, c, d))
        return self.raw(V, F, mat, color, **k)
    def disc(self, at, r, w, bev=0.003, seg=24, mat='metal', color=(1, 1, 1), **k):
        """Solid round cover, axis z, centred at `at`, thickness w, bevelled."""
        h = w / 2; return self.lathe([(1e-6, -h), (r - bev, -h), (r, -h + bev), (r, h - bev), (r - bev, h), (1e-6, h)], at, seg, mat, color, **k)
    def block(self, size, at=(0, 0, 0), rot=(0, 0, 0), mat='metal', color=(1, 1, 1), bev=0.0, taper=1.0, base=None, **k):
        """Box with cut edges. taper shrinks the +y face."""
        x, y, z = (s / 2 for s in size); tmp = bmesh.new(); bmesh.ops.create_cube(tmp, size=2)
        for v in tmp.verts: f = taper if v.co.y > 0 else 1; v.co = (v.co.x * x * f, v.co.y * y, v.co.z * z * f)
        if bev: bmesh.ops.bevel(tmp, geom=tmp.edges[:], offset=bev, segments=1, affect='EDGES')
        tmp.verts.index_update(); V = [v.co[:] for v in tmp.verts]; F = [tuple(v.index for v in f.verts) for f in tmp.faces]; tmp.free()
        from mathutils import Euler
        M = Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4()
        return self.raw(V, F, mat, color, xf=(base @ M) if base else M, **k)
    def rod(self, a, b, r0, r1=None, seg=8, **k): return self.sweep([a, b], [r0, r1 if r1 is not None else r0], n=1, seg=seg, **k)
    def ball(self, at, r, mat='cloth', color=(1, 1, 1), seg=16, rings=10, scale=(1, 1, 1), **k):
        V, F = [], []
        for i in range(rings + 1):
            t = math.pi * i / rings
            for j in range(seg): a = j / seg * 2 * math.pi; V.append((at[0] + r * scale[0] * math.sin(t) * math.cos(a), at[1] + r * scale[1] * math.cos(t), at[2] + r * scale[2] * math.sin(t) * math.sin(a)))
        for i in range(rings):
            for j in range(seg): F.append((i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j))
        return self.raw(V, F, mat, color, **k)
    # --- to Blender
    def object(self, place, mats, smooth=38):
        for f in self.bm.faces: f.smooth = True
        for e in self.bm.edges:
            if len(e.link_faces) != 2 or e.calc_face_angle(0) > math.radians(smooth): e.smooth = False
        me = bpy.data.meshes.new(self.name); self.bm.transform(C); self.bm.to_mesh(me)
        for m in self.mats: me.materials.append(mats[m])
        ob = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(ob); ob.matrix_world = C @ place @ C.inverted(); return ob

def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)

def materials(spec, sheet=None):
    """spec: name -> (roughness, metalness). Vertex tint x graphics sheet, for previews."""
    out = {}
    for n, (r, m) in spec.items():
        a = bpy.data.materials.new(n); a.use_nodes = True; nt = a.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = m
        t = nt.nodes.new('ShaderNodeVertexColor'); t.layer_name = 'Col'
        if sheet and n == 'plastic':
            i = nt.nodes.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(sheet); x = nt.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1
            nt.links.new(t.outputs[0], x.inputs[6]); nt.links.new(i.outputs[0], x.inputs[7]); nt.links.new(x.outputs[2], b.inputs['Base Color'])
        else: nt.links.new(t.outputs[0], b.inputs['Base Color'])
        out[n] = a
    return out

def bake_ao(groups, dist=0.22, samples=48, strength=1.0):
    """Soft contact shading into the vertex colours. groups: lists of objects that see each other."""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'
    if not sc.world: sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = dist; allo = [o for g in groups for o in g]
    for g in groups:
        for o in allo: o.hide_render = o not in g
        for o in g: a = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); o.data.color_attributes.active_color = a; o.data.attributes.active_color_name = 'Col'; o.data.color_attributes.render_color_index = o.data.color_attributes.find('Col')
        for o in g:
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    for o in allo:
        o.hide_render = False; A = o.data.color_attributes['Col']; T = o.data.color_attributes['Tint']; n = len(A.data); a = np.empty(n * 4); t = np.empty(n * 4)
        A.data.foreach_get('color', a); T.data.foreach_get('color', t); a = a.reshape(-1, 4); t = t.reshape(-1, 4); k = np.clip(a[:, :1], 0, 1) ** strength
        t[:, :3] *= 0.16 + 0.84 * k; t[:, 3] = 1; A.data.foreach_set('color', t.ravel()); o.data.color_attributes.remove(T); o.data.color_attributes.active_color_index = 0; o.data.color_attributes.render_color_index = 0

def preview(path, views, size=(1100, 720), samples=24):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = size; sc.view_settings.view_transform = 'Standard'
    w = sc.world; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.72, 0.85, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.75
    L = bpy.data.lights.new('sun', 'SUN'); L.energy = 3.2; L.angle = 0.05; lo = bpy.data.objects.new('sun', L); sc.collection.objects.link(lo); lo.rotation_euler = (math.radians(42), math.radians(18), math.radians(25))
    cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); sc.collection.objects.link(cam); sc.camera = cam; cd.lens = 60
    for n, eye, tgt in views:
        e, t = C @ Vector(eye), C @ Vector(tgt); cam.location = e; cam.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = f'{path}-{n}.png'; bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam); bpy.data.objects.remove(lo)

def export(objs, path):
    for o in objs: o.matrix_world = Matrix.Identity(4)
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]
    for m in bpy.data.materials:
        if m.use_nodes:
            for n in [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE']: m.node_tree.nodes.remove(n)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_vertex_color='ACTIVE', export_animations=False, export_tangents=False)
    for o in objs: o.data.calc_loop_triangles(); print('TRIS', o.name, len(o.data.loop_triangles))
