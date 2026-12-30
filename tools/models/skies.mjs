// Skies and desert plants. node skies.mjs <path to sharp> <folder with the Poly Haven "tonemapped" jpgs> <folder with plants from sprites.py> <textures folder>
import { createRequire } from 'node:module'; import path from 'node:path'; const [, , mods, src, plants, out] = process.argv, sharp = createRequire(path.resolve(mods, 'x.js'))('sharp');
const SKY = { alpine: 'rustig_koppie_puresky', bay: 'kloofendal_43d_clear_puresky', dusk: 'wasteland_clouds_puresky', canyon: 'table_mountain_1_puresky', night: 'qwantani_night_puresky' };
await Promise.all(Object.entries(SKY).map(async ([o, f]) => { const i = await sharp(`${src}/${f}.jpg`, { limitInputPixels: false }).resize(4096, 2048).removeAlpha().toBuffer(); await sharp(i).extract({ left: 0, top: 0, width: 4096, height: 1088 }).webp({ quality: o === 'night' ? 60 : 72 }).toFile(`${out}/sky-${o}.webp`); }));
const W = 512, L = [['quiver_tree_01_0', 1.25], ['quiver_tree_02_0', 1.3], ['searsia_burchellii_0', 2.6], ['quiver_tree_01_1', 1.25]], b = Buffer.alloc(W * W * 16);
for (let k = 0; k < 4; k++) {
  const p = await sharp(`${plants}/${L[k][0]}.png`).ensureAlpha().raw().toBuffer(), a = [0, 0, 0]; let n = 0; for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 200) { for (let c = 0; c < 3; c++) a[c] += p[i + c]; n++; }
  for (let i = 0; i < p.length; i += 4) { const t = Math.min(1, p[i + 3] / 90); for (let c = 0; c < 3; c++) p[i + c] = Math.min(255, (a[c] / n + (p[i + c] - a[c] / n) * t) * L[k][1]); }
  for (let y = 0; y < W; y++) p.copy(b, (y * W * 4 + k * W) * 4, y * W * 4, (y + 1) * W * 4);
}
await sharp(b, { raw: { width: W * 4, height: W, channels: 4 } }).webp({ quality: 82, alphaQuality: 90, exact: true }).toFile(`${out}/desert.webp`);
