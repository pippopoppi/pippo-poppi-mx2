"""Paints the graphics sheet of the red bike in other colours, for bikes that share its 3D model (needs numpy and Pillow; Arial from Windows).
python repaint.py <bike.webp> <out folder>      The colour of the fork guards is `tint` in js/graphics/assets.js."""
import sys, numpy as np; from PIL import Image, ImageDraw, ImageFont
src, out = sys.argv[1:]; S = np.asarray(Image.open(src).convert('RGB')).astype(np.float32); H = 1024
LOOKS = {'bike-green': dict(main=(64, 190, 18), name='KAWASAKI', ink=(245, 245, 245), dark=(8, 9, 8)), 'bike-yellow': dict(main=(246, 194, 0), name='SUZUKI', ink=(250, 210, 0), dark=(10, 12, 20))}
BOXES = [(100, 168, 182, 584), (614, 372, 696, 788)]      # where the red bike has its lettering: left, top, right, bottom
for file, L in LOOKS.items():
    white = S[..., 1:].min(-1, keepdims=True) / 255; red = np.clip((S[..., :1] - S[..., 1:].min(-1, keepdims=True)) / 230, 0, 1); main = np.array(L['main'], np.float32)
    black = np.clip(1 - white - red, 0, 1); P = white * 255 + red * main + black * np.array(L['dark'], np.float32)
    P[H:, :H] = ((white + red) * main + black * np.array(L['dark'], np.float32))[H:, :H]      # both mudguards in the main colour
    P[H:, H:] = S[H:, H:]                                                                   # the seat stays black
    im = Image.fromarray(np.clip(P, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
    for x0, y0, x1, y1 in BOXES:
        w, h = x1 - x0, y1 - y0; d.rectangle((x0 + 4, y0 + 4, x1 - 4, y1 - 4), fill=L['dark']); f = ImageFont.truetype('arialbi.ttf', 200); l, t, r, b = f.getbbox(L['name']); g = Image.new('L', (r - l, b - t)); ImageDraw.Draw(g).text((-l, -t), L['name'], font=f, fill=255)
        g = g.resize((int(h * .90), int(w * .60)), Image.LANCZOS).transpose(Image.TRANSPOSE); im.paste(L['ink'], (x0 + (w - g.width) // 2, y0 + (h - g.height) // 2), g)
    im.save(f'{out}/{file}.webp', quality=88, method=6)
