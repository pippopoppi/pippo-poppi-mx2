// Packs the rendered cut-outs and the wood and straw photos. node atlas.mjs <path to sharp> <sprites folder> <photos folder> <out folder>
import { createRequire } from 'node:module'; import path from 'node:path'; const sharp = createRequire(path.resolve(process.argv[2], 'x.js'))('sharp'); const [, , , spr, tex, out] = process.argv;
/** Fills the see-through area with nearby leaf colour, so distant plants get no dark outline. */
async function solid(file, w, h, gain) {
  const { data: d } = await sharp(file).resize(w, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); let s = [0, 0, 0], n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { for (let k = 0; k < 3; k++) s[k] += d[i + k]; n++; } s = s.map((v) => v / n);
  for (let i = 0; i < d.length; i += 4) { const a = Math.min(1, d[i + 3] / 90); for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, (s[k] + (d[i + k] - s[k]) * a) * gain[k]); }
  return sharp(d, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}
async function sheet(names, cols, w, h, gain, file) {
  const b = await Promise.all(names.map((n) => solid(`${spr}/${n}.png`, w, h, gain(n)))), W = cols * w, H = Math.ceil(names.length / cols) * h, o = Buffer.alloc(W * H * 4);
  for (let i = 0; i < b.length; i++) { const r = await sharp(b[i]).ensureAlpha().raw().toBuffer(), X = i % cols * w, Y = Math.floor(i / cols) * h; for (let y = 0; y < h; y++) r.copy(o, ((Y + y) * W + X) * 4, y * w * 4, (y + 1) * w * 4); }
  await sharp(o, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 80, alphaQuality: 90, exact: true }).toFile(`${out}/${file}.webp`);
}
await Promise.all([
  sheet(['firA0', 'firA1', 'firB0', 'firC0', 'leafA0', 'leafA1', 'leafC0', 'leafB0'], 4, 512, 512, (n) => (n[0] === 'f' ? [1.12, 1.18, 1.0] : n === 'leafC0' ? [1.45, 1.5, 1.2] : [1.12, 1.12, 0.9]), 'trees'),
  sheet(['grassA', 'grassB', 'grassC'], 1, 768, 256, () => [1.5, 1.55, 1.05], 'tufts'),
  ...['weathered_planks', 'reed_roof_03'].map((n, i) => sharp(`${tex}/${n}.jpg`).resize(512, 512).webp({ quality: 72 }).toFile(`${out}/${['wood', 'straw'][i]}.webp`)),
]);
