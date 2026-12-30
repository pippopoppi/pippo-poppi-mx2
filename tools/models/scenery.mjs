// Finishes the pictures made by scenery.py and palms.py. node scenery.mjs <path to sharp> <scenery colours.png> <scenery normals.png> <folder with palm0-3.png> <assets folder>
import { createRequire } from 'node:module'; import path from 'node:path'; const [, , mods, colours, normals, palms, out] = process.argv, sharp = createRequire(path.resolve(mods, 'x.js'))('sharp');
const raw = (f) => sharp(f).ensureAlpha().raw().toBuffer(), W = 512, N = 4, d = await raw(colours), S = W * N;
for (let k = 0; k < 6; k++) {       // the first six squares are rocks: greyer and lighter, to belong to the same mountain
  const X = k % N * W, Y = (N - 1 - Math.floor(k / N)) * W; let m = 0; for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = ((Y + y) * S + X + x) * 4; m += (d[i] + d[i + 1] + d[i + 2]) / 3; } m /= W * W;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = ((Y + y) * S + X + x) * 4, g = (d[i] + d[i + 1] + d[i + 2]) / 3; for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, (g + (d[i + c] - g) * 0.35) * 122 / m); }
}
await sharp(d, { raw: { width: S, height: S, channels: 4 } }).removeAlpha().webp({ quality: 84 }).toFile(`${out}/models/scenery.webp`); await sharp(normals).webp({ quality: 80 }).toFile(`${out}/models/scenery_n.webp`);
const b = Buffer.alloc(S * W * 4);
for (let k = 0; k < 4; k++) {       // leaf colour under the see-through parts, so distant palms get no dark outline
  const p = await raw(`${palms}/palm${k}.png`), a = [0, 0, 0], gain = [1.5, 1.66, 1.12]; let n = 0; for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 200) { for (let c = 0; c < 3; c++) a[c] += p[i + c]; n++; }
  for (let i = 0; i < p.length; i += 4) { const t = Math.min(1, p[i + 3] / 90); for (let c = 0; c < 3; c++) p[i + c] = Math.min(255, (a[c] / n + (p[i + c] - a[c] / n) * t) * gain[c]); }
  for (let y = 0; y < W; y++) p.copy(b, (y * S + k * W) * 4, y * W * 4, (y + 1) * W * 4);
}
await sharp(b, { raw: { width: S, height: W, channels: 4 } }).webp({ quality: 82, alphaQuality: 90, exact: true }).toFile(`${out}/textures/palms.webp`);
