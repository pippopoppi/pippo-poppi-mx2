"""Shared by honda.py and ktm.py: where the game's moving pieces sit, and the last steps every bike goes through."""
import bpy, math, numpy as np
from mathutils import Matrix, Vector; import kit; from kit import C; from fit import join, save, image
# game geometry (js/config.js, js/physics/geometry.js)
RAKE = math.radians(27); PIV = np.array([.585, .435, 0]); L = math.hypot(.585, .435 - .33); TH = math.asin((.33 - .435) / L); cr, sr = math.cos(RAKE), math.sin(RAKE); f0, st = np.array([cr, sr, 0]), np.array([-sr, cr, 0]); AX = np.array([1.48, .35, 0]) - .045 * f0 - .075 * st
Rs = np.array([f0, st, [0, 0, 1]]); c, s = math.cos(TH), math.sin(TH); Rw = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
FR = {'body': lambda p: p, 'bars': lambda p: (p - AX) @ Rs.T, 'lower': lambda p: (p - AX - .075 * st) @ Rs.T, 'wheelF': lambda p: p - [1.48, .35, 0], 'swing': lambda p: (p - PIV) @ Rw.T, 'wheelR': lambda p: p - [0, .33, 0]}
def mat4(R, t): return Matrix([[*map(float, R[i]), float(t[i])] for i in range(3)] + [[0, 0, 0, 1]])
PL = {'body': mat4(np.eye(3), (0, 0, 0)), 'bars': mat4(Rs.T, AX), 'lower': mat4(Rs.T, AX + .075 * st), 'wheelF': mat4(np.eye(3), (1.48, .35, 0)), 'swing': mat4(Rw.T, PIV), 'wheelR': mat4(np.eye(3), (0, .33, 0))}
WHITE = (.998, .002)      # a white spot of the sheet, for parts without a picture

def sheet_of(tile, path, N=1024):
    """The original pictures side by side, unchanged. tile: {name: (corner, picture)}"""
    atlas = np.ones((2 * N, 2 * N, 3))
    for (tx, ty), pic in tile.values(): q = (int(ty * 2 * N), int(tx * 2 * N)); atlas[q[0]:q[0] + N, q[1]:q[1] + N] = image(pic, N)[..., :3]
    atlas[:12, -12:] = 1; save(path, atlas)

def finish(objs, mats, sheet, out, prev):
    O = {k: join(v, k) for k, v in objs.items()}
    for k, o in O.items(): o.matrix_world = C @ PL[k] @ C.inverted()
    kit.bake_ao([[O['body'], O['bars'], O['lower'], O['swing']], [O['wheelF']], [O['wheelR']]], dist=.16, samples=24)
    if prev != '-':
        for m in mats:
            m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; b.inputs['Roughness'].default_value = .4 if m.name != 'rubber' else .8; b.inputs['Metallic'].default_value = .7 if m.name == 'metal' else 0
            ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = bpy.data.images.load(sheet); mx = nt.nodes.new('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; nt.links.new(vc.outputs[0], mx.inputs[1]); nt.links.new(ti.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], b.inputs['Base Color'])
        kit.preview(prev, [('r', (1.4, 1.0, 3.6), (.72, .62, 0)), ('l', (2.9, 1.3, -2.6), (.72, .6, 0))], samples=12)
    kit.export(list(O.values()), out)
