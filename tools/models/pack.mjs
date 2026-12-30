// Shrinks a .glb in place: shared corners, small integer formats. node pack.mjs <path to modules> <file.glb>
import { createRequire } from 'node:module'; import path from 'node:path'; import { statSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const q = createRequire(path.resolve(process.argv[2], 'x.js')), load = (m) => import(pathToFileURL(q.resolve(m)));
const { NodeIO } = await load('@gltf-transform/core'), { KHRONOS_EXTENSIONS } = await load('@gltf-transform/extensions'), { weld, quantize, dedup, prune } = await load('@gltf-transform/functions');
const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS), f = process.argv[3], a = statSync(f).size, d = await io.read(f);
await d.transform(dedup(), quantize({ ...(d.getRoot().listSkins().length ? { pattern: /^(NORMAL|TEXCOORD|COLOR|WEIGHTS)/ } : {}), quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8, quantizationVolume: 'mesh' }), weld(), prune({ keepAttributes: true })); await io.write(f, d); console.log(path.basename(f), a, '->', statSync(f).size);
