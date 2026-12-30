"""Paints the white, yellow and blue graphics of the Husqvarna on the picture sheet of the orange bike: every spot of the sheet gets the colour that a side drawing has at its place on the bike.
python husky.py <plan.npz from ktm.py> <sheet.png from ktm.py> <out.png>      (needs numpy and Pillow)"""
import sys, numpy as np; from PIL import Image, ImageDraw, ImageFont
plan, sheet, out = sys.argv[1:]; WHITE, YELLOW, BLUE = (238, 240, 240), (250, 214, 0), (16, 32, 68)
# side drawing: 0.5 mm per dot, x -0.3..1.7 m, y 0.3..1.3 m
R = 2000; P = lambda pts: [((x + .3) * R, (1.3 - y) * R) for x, y in pts]
def text(im, s, a, b, h, colour, flip):
    """Letters of height h along the line a -> b (x forward). flip: for the left side, where the bike is seen the other way round."""
    f = ImageFont.truetype('arialbi.ttf', 400); l, t, r, d = f.getbbox(s); w = Image.new('L', (r - l, d - t)); ImageDraw.Draw(w).text((-l, -t), s, font=f, fill=255); (x0, y0), (x1, y1) = P([a, b]); n = np.hypot(x1 - x0, y1 - y0)
    w = w.resize((int(n), int(h * R)), Image.LANCZOS); w = w.transpose(Image.FLIP_LEFT_RIGHT) if flip else w; w = w.rotate(-np.degrees(np.arctan2(y1 - y0, x1 - x0)), expand=True, resample=Image.BICUBIC); im.paste(colour, (int((x0 + x1 - w.width) / 2), int((y0 + y1 - w.height) / 2)), w)
def side(flip, name=True):
    im = Image.new('RGB', (2 * R, R), WHITE); d = ImageDraw.Draw(im); poly = lambda c, *p: d.polygon(P(p), fill=c)
    # tail and side panel: blue number field, yellow sweep under it
    poly(BLUE, (.235, .872), (.60, .845), (.62, .72), (.47, .70), (.33, .765)); poly(YELLOW, (.10, .885), (.215, .872), (.32, .752), (.47, .685), (.62, .705), (.62, .665), (.46, .640), (.27, .715))
    text(im, '450', (.385, .782), (.555, .776), .088, WHITE, flip)
    poly(YELLOW, (-.05, .990), (.12, .985), (.30, .915), (.50, .868), (.50, .858), (.28, .900), (.10, .966), (-.05, .978))
    # tank strip and shroud: name on white, yellow wedge, blue below
    poly(YELLOW, (.58, .846), (.80, .852), (.93, .775), (.95, .74), (.88, .70), (.58, .80)); poly(BLUE, (.60, .905), (.78, .955), (.83, .945), (.79, .915), (.62, .872))
    poly(YELLOW, (.94, .772), (1.20, .716), (1.20, .60), (.94, .60)); poly(BLUE, (.94, .725), (1.06, .700), (1.02, .60), (.94, .60)); poly(BLUE, (1.115, .90), (1.20, .90), (1.20, .77), (1.145, .775)); poly(YELLOW, (1.098, .90), (1.113, .90), (1.143, .775), (1.128, .778))
    if name: text(im, 'HUSQVARNA', (.800, .888), (1.095, .790), .050, BLUE, flip)
    return np.asarray(im)
right, left, inner = side(False), side(True), side(False, False)
z = np.load(plan); tri, piece = z['tri'], z['piece']; N = 2048; pic = np.zeros((N, N, 3), np.float32); hit = np.zeros((N, N), bool); base = Image.open(sheet).convert('RGB').resize((2 * N, 2 * N), Image.LANCZOS)
for t, pc in zip(tri, piece):
    uv = np.c_[t[:, 0] * N, (1 - t[:, 1]) * N]; lo = np.maximum(np.floor(uv.min(0) - 2), 0).astype(int); hi = np.minimum(np.ceil(uv.max(0) + 2), N).astype(int); (ax, ay), (bx, by), (cx, cy) = uv; det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(det) < 1e-6: continue
    X, Y = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5); a = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / det; b = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / det; c = 1 - a - b
    m = np.minimum(np.minimum(a, b), c); size = max(np.ptp(uv[:, 0]), np.ptp(uv[:, 1]), 1); k = (m > -1.5 / size) & ((m >= 0) | ~hit[lo[1]:hi[1], lo[0]:hi[0]])
    if not k.any(): continue
    p = np.stack([a, b, c], -1)[k] @ t[:, 2:]; x, y, zz = p.T; im = right if t[:, 4].mean() > 0 else left; q = t[:, 2:]; im = im if np.cross(q[1] - q[0], q[2] - q[0])[2] * t[:, 4].mean() > 0 else inner      # no name on the inside
    v = im[np.clip(((1.3 - y) * R).astype(int), 0, R - 1), np.clip(((x + .3) * R).astype(int), 0, 2 * R - 1)].astype(np.float32)
    if pc == 1:      # bars: hand guards, headlight mask, front mudguard with two stripes
        v[:] = WHITE; s = np.abs(zz); f = (x > 1.24) & (y < .99); v[f & (s > .030) & (s < .052)] = YELLOW; v[f & (s > .056) & (s < .068)] = BLUE; g = s > .24; v[g & (y < 1.135)] = BLUE; v[g & (y > 1.135) & (y < 1.150)] = YELLOW
    if pc == 2:      # fork guards
        v[:] = WHITE; q = y + (x - 1.36) * .9; v[(q > .50) & (q < .56)] = BLUE; v[(q > .57) & (q < .60)] = YELLOW
    S = pic[lo[1]:hi[1], lo[0]:hi[0]]; S[k] = v; hit[lo[1]:hi[1], lo[0]:hi[0]] |= k & (m >= 0)
pic[(pic.sum(-1) == 0)] = WHITE; base.paste(Image.fromarray(pic.astype(np.uint8)), (0, 0)); base.resize((N, N), Image.LANCZOS).save(out)
