"""Packs scanned scenery (Poly Haven, CC0) into one small file with one shared picture: thinned out, standing on the origin, in metres.
blender -b --factory-startup -P scenery.py -- <scan folder> <out.glb> <out colours.png> <out normals.png>"""
import sys, os, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy, numpy as np; from fit import image, save
src, out, sheet, relief = sys.argv[sys.argv.index('--') + 1:]; bpy.ops.wm.read_factory_settings(use_empty=True); CELL = 512; N = 4
# asset: [(object name contains, name in the game, triangles)]
JOBS = {'rock_moss_set_01': [(f'rock0{i}', f'rock{i}', 260) for i in range(1, 7)], 'namaqualand_boulder_03': [('', 'boulderA', 900)], 'namaqualand_boulder_05': [('', 'boulderB', 700)], 'boulder_01': [('', 'boulderC', 900)],
  'rock_face_01': [('', 'faceA', 1500)], 'rock_face_02': [('', 'faceB', 1500)], 'dead_tree_trunk_02': [('', 'log', 700)], 'dead_tree_trunk': [('', 'pole', 350)], 'tree_stump_01': [('', 'stump', 600)], 'dead_quiver_trunk': [('', 'driftwood', 260)],
  'ocean_buoy': [('', 'buoy', 1500)], 'lifebuoy': [('', 'lifebuoy', 600)], 'dutch_ship_medium': [('hull', 'ship', 7000), ('rigging', 'ship', 7000), ('sails', 'ship', 2500)], 'wooden_barrels_01': [('barrel01', 'barrel', 500)]}
atlas = np.ones((N * CELL, N * CELL, 3)) * .5; nor = np.ones_like(atlas) * (.5, .5, 1); cells = {}; made = {}; M = bpy.data.materials.new('scenery')
def pictures(mat):
    """Colour and relief picture used by a material."""
    b = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); r = []
    for s in ('Base Color', 'Normal'):
        q = [l.from_node for l in b.inputs[s].links]; seen = None
        while q and not seen:
            n = q.pop(0)
            if n.type == 'TEX_IMAGE': seen = n.image
            else: q += [l.from_node for i in n.inputs for l in i.links]
        r.append(seen)
    return r
for asset, jobs in JOBS.items():
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{src}/{asset}/scene.gltf'); new = [o for o in bpy.data.objects if o not in old]
    for key, name, tris in jobs:
        o = next(o for o in new if o.type == 'MESH' and key in o.name); mat = o.data.materials[0]
        if mat.name not in cells:
            k = len(cells); cells[mat.name] = (k % N, k // N); x, y = (v * CELL for v in cells[mat.name]); d, n = pictures(mat)
            for im, dst in ((d, atlas), (n, nor)):
                if im: dst[y:y + CELL, x:x + CELL] = image(bpy.path.abspath(im.filepath), CELL)[..., :3]
        cx, cy = cells[mat.name]; me = o.data.copy(); me.transform(o.matrix_world); q = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(q)
        bpy.ops.object.select_all(action='DESELECT'); q.select_set(True); bpy.context.view_layer.objects.active = q
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT'); me.calc_loop_triangles()
        r = tris / len(me.loop_triangles)
        if r < 1: m = q.modifiers.new('d', 'DECIMATE'); m.ratio = r; bpy.ops.object.modifier_apply(modifier='d')
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50)); me = q.data; uv = me.uv_layers[0]; uv.name = 'UVMap'
        while len(me.uv_layers) > 1: me.uv_layers.remove(me.uv_layers[1])
        for p in me.polygons:
            c = np.array([uv.data[l].uv for l in p.loop_indices]); c = (c - np.floor(c.mean(0))).clip(.004, .996)
            for l, (u, v) in zip(p.loop_indices, c): uv.data[l].uv = ((cx + u) / N, (cy + v) / N)
        while me.color_attributes: me.color_attributes.remove(me.color_attributes[0])
        me.materials.clear(); me.materials.append(M); made.setdefault(name, []).append(q)
    for o in new: bpy.data.objects.remove(o)
final = []
for name, L in made.items():
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in L]; bpy.context.view_layer.objects.active = L[0]
    if len(L) > 1: bpy.ops.object.join()
    o = bpy.context.object; o.name = o.data.name = name; V = np.array([v.co for v in o.data.vertices]); lo, hi = V.min(0), V.max(0); o.data.transform(__import__('mathutils').Matrix.Translation([-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]])); o.data.calc_loop_triangles(); print('PROP', name, (hi - lo).round(2), len(o.data.loop_triangles)); final.append(o)
save(sheet, atlas); save(relief, nor); bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in final]
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_animations=False, export_tangents=False)
