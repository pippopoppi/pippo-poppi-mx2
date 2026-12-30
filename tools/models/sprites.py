"""Renders scanned plants (Poly Haven glTF) to cut-out pictures. blender -b -P sprites.py -- <scan folder> <out folder> job..."""
import bpy, sys, glob, math, json, random
from mathutils import Vector
src, out, *jobs = sys.argv[sys.argv.index('--') + 1:]
def scene(asset):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=glob.glob(f'{src}/{asset}/*.gltf')[0])
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 64; s.cycles.use_denoising = False; s.cycles.transparent_max_bounces = 32; s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    w = s.world = bpy.data.worlds.new('w'); w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = (0.75, 0.86, 1, 1); b.inputs[1].default_value = 1.0
    l = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); l.data.energy = 4.2; l.data.color = (1, 0.94, 0.82); l.data.angle = 0.03; l.rotation_euler = (math.radians(38), 0, math.radians(-38)); s.collection.objects.link(l)
    c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); c.data.type = 'ORTHO'; s.collection.objects.link(c); s.camera = c; return s, c
def shoot(s, c, name, width, height, px, py, tilt=6):
    a = math.radians(tilt); mid = Vector((0, 0, height / 2)); c.location = mid + Vector((0, -60 * math.cos(a), 60 * math.sin(a))); c.rotation_euler = (math.pi / 2 - a, 0, 0); c.data.clip_end = 200
    c.data.ortho_scale = max(width, height * 1.0 if py >= px else width); s.render.resolution_x, s.render.resolution_y = px, py; s.render.filepath = f'{out}/{name}.png'; bpy.ops.render.render(write_still=True); print('DONE', name, width, height)
def one(asset, obj, name, angles, px=512):
    s, c = scene(asset); ms = [o for o in bpy.data.objects if o.type == 'MESH']; o = bpy.data.objects[obj]
    for m in ms: m.hide_render = m is not o
    o.parent = None
    for k, g in enumerate(angles):
        o.rotation_mode = 'XYZ'; o.location = (0, 0, 0); o.rotation_euler = (0, 0, math.radians(g)); bpy.context.view_layer.update()
        P = [o.matrix_world @ Vector(b) for b in o.bound_box]; x0, x1 = min(p.x for p in P), max(p.x for p in P); h = max(p.z for p in P); size = max(2 * max(-x0, x1), h) * 1.02
        shoot(s, c, f'{name}{k}', size, size, px, px)
def grass(name, seed, kinds, n, w=1.2, h=0.40, depth=0.16, scale=(0.8, 1.25)):
    s, c = scene('grass_medium_01'); r = random.Random(seed); ms = [o for o in bpy.data.objects if o.type == 'MESH']; pool = [o for o in ms if any(k in o.name for k in kinds)]
    for m in ms: m.hide_render = True
    for i in range(n):
        o = r.choice(pool); q = bpy.data.objects.new('g', o.data); s.collection.objects.link(q); q.location = ((i + r.random()) / n * (w - 0.16) - w / 2 + 0.08, r.uniform(-depth, depth), -0.01); q.rotation_euler = (r.uniform(-.12, .12), r.uniform(-.12, .12), r.random() * 6.3); q.scale = [r.uniform(*scale)] * 3
    shoot(s, c, name, w, h, 768, 256, 4)
J = {
 'fir': lambda: (one('fir_sapling_medium', 'fir_sapling_medium_a_LOD0', 'firA', (0, 110)), one('fir_sapling_medium', 'fir_sapling_medium_b_LOD0', 'firB', (30,)), one('fir_sapling_medium', 'fir_sapling_medium_c_LOD0', 'firC', (70,))),
 'leaf': lambda: (one('tree_small_02', 'tree_small_02_LOD0', 'leafA', (0, 100)), one('island_tree_02', 'island_tree_02_LOD0', 'leafB', (20,))),
 'big': lambda: (one('jacaranda_tree', 'jacaranda_tree_LOD0', 'leafC', (0,)),),
 'grass': lambda: (grass('grassA', 1, ('large_a', 'large_c', 'small'), 60, scale=(1.3, 2.3)), grass('grassB', 2, ('large', 'small'), 46, scale=(1.0, 2.6)), grass('grassC', 3, ('large', 'small', 'tiny'), 40, scale=(0.9, 1.7))),
}
for j in jobs: J[j]()
