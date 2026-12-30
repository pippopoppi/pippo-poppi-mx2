"""Shared by the bike and rider scripts: reading downloaded models into the game's axes, painting textures by 3D position."""
import bpy, numpy as np
from kit import C, col

def load(path, axes, scale=1.0, origin=(0, 0, 0)):
    """[(name, material, vertices, polygons [(vertex ids, uvs)], weights)] with axes = Blender directions of game x, y, z."""
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path); new = [o for o in bpy.data.objects if o not in old]; dg = bpy.context.evaluated_depsgraph_get(); out = []; A = np.array(axes, float)
    for o in new:
        if o.type != 'MESH' or not o.data.materials: continue
        e = o.evaluated_get(dg); me = e.data; M = np.array(e.matrix_world); V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        uv = me.uv_layers[0].data if me.uv_layers else None; F = [(list(p.vertices), [tuple(uv[l].uv) if uv else (0, 0) for l in p.loop_indices]) for p in me.polygons]
        W = [{o.vertex_groups[g.group].name: g.weight for g in v.groups if g.weight > 1e-3} for v in o.data.vertices] if o.vertex_groups else None
        out.append((o.name, o.data.materials[0].name, ((V - np.array(origin)) @ A.T) * scale, F, W))
    for o in new: bpy.data.objects.remove(o)
    return out

def make(name, V, F, mats, midx, tint, uvs, smooth=40, ratio=1.0, weights=None, bones=()):
    """Mesh object from corners; joins split corners again, thins it out, and prepares it for the shading bake."""
    import math
    me = bpy.data.meshes.new(name); me.from_pydata([(C @ __import__('mathutils').Vector(v))[:] for v in V], [], F); u = me.uv_layers.new(name='UVMap')
    u.data.foreach_set('uv', np.array([c for f in uvs for c in f], float).ravel()); a = me.color_attributes.new('Tint', 'FLOAT_COLOR', 'CORNER')
    a.data.foreach_set('color', np.array([(*tint[i], 1) for i, f in enumerate(F) for _ in f], float).ravel()); me.polygons.foreach_set('material_index', midx)
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if weights:
        gs = {b: o.vertex_groups.new(name=b) for b in bones}
        for i, w in enumerate(weights):
            for b, k in w.items(): gs[b].add([i], k, 'REPLACE')
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=2e-5); bpy.ops.object.mode_set(mode='OBJECT')
    if ratio < 0.99: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; bpy.ops.object.modifier_apply(modifier='d')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth)); return o

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = o.data.name = name; return o

def place_map(N, tris):
    """For every texture point the 3D place it lands on. tris: (3 uvs, 3 points). Returns positions, mask."""
    P = np.zeros((N, N, 3)); M = np.zeros((N, N), bool)
    for uv, p in tris:
        q = np.array(uv) * N - 0.5; p = np.array(p); lo = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(q.max(0)).astype(int) + 2, N)
        if (hi <= lo).any(): continue
        d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
        if abs(d) < 1e-9: continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); b = ((x - q[0, 0]) * (q[2, 1] - q[0, 1]) - (y - q[0, 1]) * (q[2, 0] - q[0, 0])) / d; c = ((q[1, 0] - q[0, 0]) * (y - q[0, 1]) - (q[1, 1] - q[0, 1]) * (x - q[0, 0])) / d
        a = 1 - b - c; e = 0.6 / max(1.0, abs(d) ** 0.5); k = (a > -e) & (b > -e) & (c > -e); r = p[0] * a[k][:, None] + p[1] * b[k][:, None] + p[2] * c[k][:, None]; P[y[k], x[k]] = r; M[y[k], x[k]] = True
    return P, M

def grow(img, M, n=10):
    """Spreads colours past the seams."""
    img = img.copy(); M = M.copy()
    for _ in range(n):
        s = np.zeros_like(img); w = np.zeros(M.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): m = np.roll(M, (dy, dx), (0, 1)); s += np.roll(img, (dy, dx), (0, 1)) * m[..., None]; w += m
        k = (w > 0) & ~M; img[k] = s[k] / w[k][:, None]; M |= k
    return img

def image(path, N=None):
    """Picture as rows from the bottom (like uv), values as stored in the file."""
    i = bpy.data.images.load(path); i.colorspace_settings.name = 'Non-Color'
    if N and tuple(i.size) != (N, N): i.scale(N, N)
    a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); r = a.reshape(i.size[1], i.size[0], 4).astype(float); bpy.data.images.remove(i); return r

def save(path, a):
    a = np.clip(a[..., :3], 0, 1); i = bpy.data.images.new('o', a.shape[1], a.shape[0]); i.colorspace_settings.name = 'Non-Color'; i.pixels.foreach_set(np.dstack([a, np.ones(a.shape[:2])]).astype(np.float32).ravel()); i.filepath_raw = path; i.file_format = 'PNG'; i.save(); bpy.data.images.remove(i)

def sample(img, x, y):
    """img at x, y in 0..1 (y up)."""
    h, w = img.shape[:2]; fx, fy = np.clip(x * w - .5, 0, w - 1.001), np.clip(y * h - .5, 0, h - 1.001); i, j = fx.astype(int), fy.astype(int); u, v = (fx - i)[..., None], (fy - j)[..., None]
    return (img[j, i] * (1 - u) + img[j, i + 1] * u) * (1 - v) + (img[j + 1, i] * (1 - u) + img[j + 1, i + 1] * u) * v

def over(base, art): a = art[..., 3:4]; return base * (1 - a) + art[..., :3] * a
def rgb(h): return np.array([((h >> s) & 255) / 255 for s in (16, 8, 0)])
