"""Renders the palms by Yughues (CC0) to cut-out pictures. blender -b -P palms.py -- <pack folder> <out folder>"""
import bpy, sys, math; from mathutils import Vector
src, out = sys.argv[sys.argv.index('--') + 1:]
for k, (f, turn) in enumerate((('palm_straight', 20), ('palm_bend', 0), ('palm_dual', 40), ('palm_trio', 10))):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.wm.obj_import(filepath=f'{src}/{f}.obj'); s = bpy.context.scene; ms = [o for o in s.objects if o.type == 'MESH']
    m = bpy.data.materials.new('p'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{src}/diffuse.tga'); nt.links.new(t.outputs[0], b.inputs['Base Color']); nt.links.new(t.outputs[1], b.inputs['Alpha']); b.inputs['Roughness'].default_value = .6
    q = nt.nodes.new('ShaderNodeTexImage'); q.image = bpy.data.images.load(f'{src}/normal.tga'); q.image.colorspace_settings.name = 'Non-Color'; n = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(q.outputs[0], n.inputs['Color']); nt.links.new(n.outputs[0], b.inputs['Normal'])
    for o in ms: o.data.materials.clear(); o.data.materials.append(m); o.rotation_euler.z += math.radians(turn)
    bpy.context.view_layer.update(); P = [o.matrix_world @ v.co for o in ms for v in o.data.vertices]; h0 = min(p.z for p in P); h1 = max(p.z for p in P); base = [p for p in P if p.z < h0 + (h1 - h0) * .03]; bx = sum(p.x for p in base) / len(base); w = 2 * max(abs(p.x - bx) for p in P); size = max(w, h1 - h0) * 1.02
    print('PALM', f, 'height', round(h1 - h0, 2), 'width', round(w, 2), 'share', round((h1 - h0) / size, 3))
    s.render.engine = 'CYCLES'; s.cycles.samples = 48; s.cycles.transparent_max_bounces = 32; s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    wd = s.world = bpy.data.worlds.new('w'); wd.use_nodes = True; g = wd.node_tree.nodes['Background']; g.inputs[0].default_value = (.75, .86, 1, 1); g.inputs[1].default_value = 1.1
    l = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); l.data.energy = 4.2; l.data.color = (1, .94, .82); l.rotation_euler = (math.radians(38), 0, math.radians(-38)); s.collection.objects.link(l)
    c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); c.data.type = 'ORTHO'; c.data.ortho_scale = size; c.data.clip_end = 1e5; c.location = (bx, -5000, h0 + size / 2); c.rotation_euler = (math.pi / 2, 0, 0); s.collection.objects.link(c); s.camera = c
    s.render.resolution_x = s.render.resolution_y = 512; s.render.filepath = f'{out}/palm{k}.png'; bpy.ops.render.render(write_still=True)
