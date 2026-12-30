"""Fits the red bike by Jacobdesigns, or the blue one by Res1n (the same mesh in other colours; both CC BY 4.0), to the game: splits it into its moving pieces, and thins it out. Colours and graphics stay as the authors made them.
blender -b --factory-startup -P honda.py -- <red or blue> <scene.gltf> <out.glb> <out sheet.png> <preview or ->"""
import sys, os, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy, numpy as np; from mathutils import Matrix, Vector; import kit; from kit import C, col; from fit import *; from joints import *
which, src, out, sheet, prev = sys.argv[sys.argv.index('--') + 1:]; kit.reset()
BLUE = which == 'blue'
if BLUE:    # stands 2.35 degrees nose up; four hoses and the sprocket's turn were left behind by the author's pose
    parts = []; t = math.radians(-2.35); R = np.array([[math.cos(t), -math.sin(t), 0], [math.sin(t), math.cos(t), 0], [0, 0, 1]])
    for n, m, V, F, W in load(src, ((1, 0, 0), (0, 0, 1), (0, -1, 0))):
        if not n.startswith(('BezierCurve.005', 'BezierCurve.006', 'BezierCurve.007', 'BezierCurve.008')): V = V @ R.T + [-.0929, -1.5375, 0]
        parts.append((n, m.split('.')[0], (V - [-.81996757, .36338621 - .33 / .8755019, 0]) * .8755019, F, W))
else: parts = load(src, ((0, -1, 0), (0, 0, 1), (-1, 0, 0)), .8755019, (0, .81996757, .36338621 - .33 / .8755019))
WHERE = [('wheelF', ('REAR RIM.001', 'FRONT TIRE')), ('wheelR', ('REAR RIM', 'REAR TIRE')), ('lower', ('FORK LOWERS', 'Circle.010', 'Circle.011', 'Cylinder.001', 'BezierCurve.008')), ('bars', ('FORK UPPERS', 'HANDLEBARS', 'BARPAD', 'Circle.012', 'BezierCurve.005', 'BezierCurve.006', 'BezierCurve.007')),
  ('swing', ('SWINGARM', 'Circle.007', 'Circle.008', 'Circle.003', 'Circle.004', 'Circle.009', 'Circle.005', 'Circle.014', 'BezierCurve.010', 'Cylinder.002'))]
# source material -> our material, the colour it has in the original
MAT = {'BARPAD': ('rubber', (.008, .008, .008)), 'BLACK_PLASTICS': ('rubber', (.02, .02, .02)), 'brakes': ('metal', (.23, .23, .23)), 'EXHAUST_BLACK': ('rubber', (.02, .02, .02)), 'EXHAUST_FLAT': ('metal', (.10, .07, .03)), 'EXHAUST_SHINE': ('metal', (.10, .07, .03)), 'FORK': ('metal', (.23, .08, 0)), 'FORK_LOWERS': ('metal', (.41, .41, .41)), 'FORKGUARD': ('plastic', (.82, 0, 0)),
       'HANDLEBAR': ('rubber', (.01, .01, .01)), 'Honda_Red': ('plastic', (.69, 0, 0)), 'HOSE': ('rubber', (.006, .006, .006)), 'METAL': ('metal', (.30, .28, .28)), 'RIMS': ('metal', (.01, .01, .01)), 'TIRE': ('rubber', (.008, .008, .008)), 'SHROUDS': ('plastic', (1, 1, 1)), 'FENDERS': ('plastic', (1, 1, 1)), 'NUMBERPLATES': ('plastic', (1, 1, 1)), 'SEAT': ('rubberprint', (1, 1, 1))}
if BLUE: MAT |= {k: (MAT[k][0], v) for k, v in {'BARPAD': (0, 0, .37), 'EXHAUST_FLAT': (1, 1, 1), 'EXHAUST_SHINE': (.37, .26, .14), 'FORK': (.56, .31, .08), 'FORKGUARD': (.01, .01, .78), 'METAL': (.16, .16, .16), 'RIMS': (0, 0, .13), 'SHROUDS': (.02, .01, .78), 'FENDERS': (.01, .01, .77)}.items()}
KEEP = {'FRONT TIRE': .62, 'REAR TIRE': .62, 'REAR RIM_RIMS': .5, 'REAR RIM.001_RIMS': .8, 'FRAME_METAL': .30, 'FORK UPPERS.001': .28, 'FORK UPPERS': .5, 'FORK LOWERS_METAL': .45, 'Circle.005': .45, 'Circle.0': .3, 'Circle.002_RIMS': .25, 'Plane.004': .45, 'FUEL CAP.003': .7, 'FUEL CAP.006': .5, 'MOTOR_': .9, 'BezierCurve_': .7, 'Circle.013': .15, 'Circle_': .6, 'MUD': .4}
TILE = {'SEAT': (.5, 0)} if BLUE else {'SHROUDS': (0, .5), 'NUMBERPLATES': (.5, .5), 'FENDERS': (0, 0), 'SEAT': (.5, 0)}
mats = {n: bpy.data.materials.new(n) for n in ('plastic', 'metal', 'rubber', 'rubberprint')}; ML = list(mats.values()); objs = {k: [] for k in FR}
for name, mat, V, F, _ in parts:
    if name.startswith(('Spiral', 'Icosphere')) or mat not in MAT: print('skip', name, mat); continue
    m, colour = MAT[mat]; piece = next((k for k, pre in WHERE if name.startswith(pre)), 'body'); groups = {piece: F}
    if mat in ('FENDERS', 'NUMBERPLATES'):      # one mesh holds the front piece (turns with the bars) and the rear ones
        g = {}; [g.setdefault('bars' if V[f[0]][:, 0].mean() > .95 else 'body', []).append(f) for f in F]; groups = g
    keep = max(((k, r) for k, r in KEEP.items() if name.startswith(k)), key=lambda t: len(t[0]), default=(0, 1))[1]; keep = keep * .72 if len(F) > 1000 else keep
    if mat in ('FENDERS', 'NUMBERPLATES'): keep = .55
    if name.startswith('REAR TIRE'): V = V * [1, 1, 1]; V[:, :2] = (V[:, :2] - [0, .33]) * (.33 / .335) + [0, .33]
    for pc, G in groups.items():
        used = sorted({i for f, _ in G for i in f}); ix = {v: i for i, v in enumerate(used)}; uvs = []
        for f, uv in G:
            if mat in TILE:
                tx, ty = TILE[mat]; uv = [(min(max(a, .001), .999), min(max(b, .001), .999)) for a, b in uv]; uvs.append([(tx + a / 2, ty + b / 2) for a, b in uv])
            else: uvs.append([WHITE] * len(f))
        o = make(name, FR[pc](V[used]), [[ix[i] for i in f] for f, _ in G], ML, [ML.index(mats[m])] * len(G), [colour] * len(G), uvs, ratio=keep); objs[pc].append(o)
sheet_of({k: (v, f'{os.path.dirname(src)}/textures/{k}_baseColor.png') for k, v in TILE.items()}, sheet)
g = [p[2] for p in parts if p[0].startswith('HANDLEBARS.002')][0]; g = g[g[:, 2] > .3]; print('GRIP bars frame', FR['bars'](((g.min(0) + g.max(0)) / 2)[None])[0], 'design', (g.min(0) + g.max(0)) / 2)
finish(objs, ML, sheet, out, prev)
