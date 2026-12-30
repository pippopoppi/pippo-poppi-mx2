// Adds two simpler versions of every piece in a .glb: <name>_1 (about 30 % of the triangles) and <name>_2 (about 8 %). They share the picture of the original.
// node lods.mjs <path to modules: @gltf-transform, meshoptimizer> <file.glb>
import { createRequire } from 'node:module'; import path from 'node:path'; import { statSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const q = createRequire(path.resolve(process.argv[2], 'x.js')), load = (m) => import(pathToFileURL(q.resolve(m)));
const { NodeIO } = await load('@gltf-transform/core'), { KHRONOS_EXTENSIONS } = await load('@gltf-transform/extensions'), { MeshoptSimplifier } = await load('meshoptimizer'); await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS), f = process.argv[3], size = statSync(f).size, d = await io.read(f), root = d.getRoot(), scene = root.listScenes()[0], buf = root.listBuffers()[0];
for (const n of root.listNodes()) if (/_[12]$/.test(n.getName())) n.dispose();
for (const n of root.listNodes().filter((n) => n.getMesh())) {
  const p = n.getMesh().listPrimitives()[0], pos = p.getAttribute('POSITION'), N = pos.getCount(), P = new Float32Array(N * 3), e = []; for (let i = 0; i < N; i++) { pos.getElement(i, e); P.set(e, i * 3); }
  const I = new Uint32Array(p.getIndices().getArray()), tris = [I.length / 3];
  // corners in the same place count as one, so the picture's seams do not tear open
  const [r, keep] = [[0.30, 0.03], [0.08, 0.10]], out = [r, keep].map(([ratio, err]) => { const goal = Math.max(36, Math.floor(I.length / 3 * ratio) * 3); let [J] = MeshoptSimplifier.simplify(I, P, 3, goal, err); if (J.length > goal * 1.6) [J] = MeshoptSimplifier.simplifySloppy(I, P, 3, null, goal, err * 2); return J; });
  out.forEach((J, k) => {
    const map = new Map(); for (const v of J) if (!map.has(v)) map.set(v, map.size); const order = [...map.keys()], q = d.createPrimitive().setMaterial(p.getMaterial());
    for (const s of p.listSemantics()) { const a = p.getAttribute(s), A = a.getArray(), w = A.length / a.getCount(), B = new A.constructor(order.length * w); order.forEach((v, i) => B.set(A.subarray(v * w, v * w + w), i * w)); q.setAttribute(s, d.createAccessor().setType(a.getType()).setArray(B).setNormalized(a.getNormalized()).setBuffer(buf)); }
    q.setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint16Array([...J].map((v) => map.get(v)))).setBuffer(buf)); tris.push(J.length / 3);
    const name = `${n.getName()}_${k + 1}`; scene.addChild(d.createNode(name).setMesh(d.createMesh(name).addPrimitive(q)).setTranslation(n.getWorldTranslation()).setRotation(n.getWorldRotation()).setScale(n.getWorldScale()));
  }); console.log(n.getName(), tris.join(' > '));
}
await io.write(f, d); console.log(path.basename(f), size, '->', statSync(f).size);
