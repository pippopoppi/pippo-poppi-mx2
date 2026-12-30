import * as THREE from '../../vendor/three.module.min.js';

/** Collects coloured primitives and merges them into one geometry per material: few draw calls. */
export class Builder {
  constructor() { this.b = {}; }
  add(mat, geom, color, m) {
    const g = geom.index ? geom.toNonIndexed() : geom;
    if (m) g.applyMatrix4(m);
    (this.b[mat] ||= []).push([g, new THREE.Color(color)]); return this;
  }
  build(materials, opts = {}) {
    const group = new THREE.Group();
    for (const k in this.b) {
      const n = this.b[k].reduce((a, [g]) => a + g.attributes.position.count, 0);
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Uint8Array(n * 3); let o = 0;
      for (const [g, c] of this.b[k]) {
        P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3);
        for (let i = 0; i < g.attributes.position.count; i++) { C[(o + i) * 3] = c.r * 255; C[(o + i) * 3 + 1] = c.g * 255; C[(o + i) * 3 + 2] = c.b * 255; }
        o += g.attributes.position.count; g.dispose();
      }
      const G = new THREE.BufferGeometry();
      G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      G.setAttribute('color', new THREE.BufferAttribute(C, 3, true));
      const mesh = new THREE.Mesh(G, materials[k]); mesh.castShadow = opts.cast !== false; mesh.receiveShadow = !!opts.receive; group.add(mesh);
    }
    return group;
  }
}
const v = (p) => new THREE.Vector3(p[0], p[1], p[2] || 0);
const UP = new THREE.Vector3(0, 1, 0);
export const at = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : v(s));

/** Tapered rod from a to b. */
export function rod(a, b, r0, r1 = r0, seg = 8) {
  const A = v(a), B = v(b), d = B.clone().sub(A), l = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, l, seg, 1);
  g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1)));
  return g;
}
export const tube = (pts, r, seg = 8, n = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(v)), n, r, seg, false);
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const disc = (r, w, seg = 20) => new THREE.CylinderGeometry(r, r, w, seg).rotateX(Math.PI / 2);   // axis along z

/**
 * Smooth body through cross-sections. section: [x, y, z, halfWidth, halfHeight, tilt=0, power=2.4]
 * (centre, size, rotation about z, superellipse exponent). Ends are capped.
 */
export function loft(sections, seg = 14) {
  const rings = sections.map(([x, y, z, w, h, tilt = 0, p = 2.4]) => {
    const r = [], ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let i = 0; i < seg; i++) {
      const a = (i + 0.5) / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const yy = Math.sign(s) * Math.abs(s) ** (2 / p) * h, zz = Math.sign(c) * Math.abs(c) ** (2 / p) * w;
      r.push([x - st * yy, y + ct * yy, z + zz]);
    }
    return r;
  });
  const pos = [], idx = [];
  for (const r of rings) for (const q of r) pos.push(...q);
  const n = rings.length;
  for (let k = 0; k < n - 1; k++) for (let i = 0; i < seg; i++) { const a = k * seg + i, b = k * seg + (i + 1) % seg; idx.push(a, a + seg, b, b, a + seg, b + seg); }
  for (const [k, flip] of [[0, false], [n - 1, true]]) {
    const c = pos.length / 3, s = sections[k]; pos.push(s[0], s[1], s[2]);
    for (let i = 0; i < seg; i++) { const a = k * seg + i, b = k * seg + (i + 1) % seg; if (flip) idx.push(c, b, a); else idx.push(c, a, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // orient outwards
  const P = g.attributes.position, N = g.attributes.normal, m = sections[n >> 1], i = (n >> 1) * seg;
  if ((P.getX(i) - m[0]) * N.getX(i) + (P.getY(i) - m[1]) * N.getY(i) + (P.getZ(i) - m[2]) * N.getZ(i) < 0) {
    for (let k = 0; k < idx.length; k += 3) { const t = idx[k]; idx[k] = idx[k + 1]; idx[k + 1] = t; } g.setIndex(idx); g.computeVertexNormals();
  }
  return g;
}
/** Side panel: polygon in x-y extruded along z by d, with a small bevel. */
export function plate(pts, d, z, bevel = 0.006) {
  const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, z - d / 2); g.deleteAttribute('uv'); return g;
}
export const mirrorZ = (g) => { const h = (g.index ? g.toNonIndexed() : g.clone()); const p = h.attributes.position, n = h.attributes.normal; for (let i = 0; i < p.count; i++) { p.setZ(i, -p.getZ(i)); n.setZ(i, -n.getZ(i)); } const swap = (a) => { for (let i = 0; i < a.count; i += 3) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, x, y, z); } }; swap(p); swap(n); return h; };
export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: true }), w, h);   // CPU canvas: a precaution, a banner was once seen partly black
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export { THREE };
