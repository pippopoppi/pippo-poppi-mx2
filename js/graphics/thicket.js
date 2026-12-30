import { THREE } from './geo.js';
/** Many copies of a few shapes. Only the copies in view are sent to the graphics chip: near ones in full detail, far ones simpler, tiny far ones not at all. */
const F = new THREE.Frustum(), M = new THREE.Matrix4(), dir = new THREE.Vector3(), S = new THREE.Sphere();
export class View {      // says when the camera has moved enough to look again
  constructor() { this.p = new THREE.Vector3(1e9, 0, 0); this.d = new THREE.Vector3(); this.fov = 0; }
  moved(cam, far = 2.5) {
    cam.updateMatrixWorld(); cam.getWorldDirection(dir); if (this.p.distanceToSquared(cam.position) < far * far && this.d.dot(dir) > 0.9976 && Math.abs(this.fov - cam.fov * cam.aspect) < 2) return false;
    this.p.copy(cam.position); this.d.copy(dir); this.fov = cam.fov * cam.aspect; F.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); return true;
  }
}
/** Room for what the camera may still do before the next look: a few metres, a few degrees. */
const seen = (x, y, z, r, d) => { S.center.set(x, y, z); S.radius = r + 3.5 + d * 0.10; return F.intersectsSphere(S); };

export class Thicket {
  /** shapes: full detail first. put(i, matrix, colour) says where copy i stands. */
  constructor(shapes, material, n, put) {
    this.n = n; this.at = new Float32Array(n * 16); this.tint = new Float32Array(n * 3); this.ball = new Float32Array(n * 4); const c = new THREE.Color(), m = new THREE.Matrix4(), s = shapes[0]; s.computeBoundingSphere();
    for (let i = 0; i < n; i++) { put(i, m, c); m.toArray(this.at, i * 16); c.toArray(this.tint, i * 3); S.copy(s.boundingSphere).applyMatrix4(m); this.ball.set([S.center.x, S.center.y, S.center.z, S.radius], i * 4); }
    this.meshes = shapes.map((g) => { const o = new THREE.InstancedMesh(g, material, n); o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); for (const a of [o.instanceMatrix, o.instanceColor]) a.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.renderOrder = -1; o.count = 0; return o; });
  }
  /** Every copy, in medium detail: for drawing the shadows of the whole track. */
  all() { this.meshes.forEach((o, k) => { o.count = k === 1 ? this.n : 0; o.visible = k === 1; }); const o = this.meshes[1]; o.instanceMatrix.array.set(this.at); o.instanceMatrix.clearUpdateRanges(); o.instanceMatrix.needsUpdate = true; }
  /** k: how much detail, 1 = medium. */
  update(cam, k) {
    const { at, tint, ball, meshes: q } = this, p = cam.position, lens = Math.tan(cam.fov * Math.PI / 360) / 0.6; for (const o of q) o.count = 0;
    for (let i = 0; i < this.n; i++) {
      const j = i * 4, r = ball[j + 3], d = Math.max(0.1, Math.hypot(ball[j] - p.x, ball[j + 1] - p.y, ball[j + 2] - p.z) - r), size = r / (d * lens) * k; if (size < 0.0045 || !seen(ball[j], ball[j + 1], ball[j + 2], r, d)) continue;
      const o = q[size > 0.085 ? 0 : size > 0.026 ? 1 : 2], c = o.count++, A = o.instanceMatrix.array, B = o.instanceColor.array; for (let e = 0; e < 16; e++) A[c * 16 + e] = at[i * 16 + e]; B[c * 3] = tint[i * 3]; B[c * 3 + 1] = tint[i * 3 + 1]; B[c * 3 + 2] = tint[i * 3 + 2];
      const g = Math.min(1, (size - 0.0045) / 0.0025); if (g < 1) for (const e of [0, 1, 2, 4, 5, 6, 8, 9, 10]) A[c * 16 + e] *= g;      // grows out of the ground instead of popping up
    }
    for (const o of q) { o.visible = o.count > 0; if (!o.count) continue; for (const [a, w] of [[o.instanceMatrix, 16], [o.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, o.count * w); a.needsUpdate = true; } }
  }
}

/** The same for the flat pictures of trees made by cutouts(): those in view, nearest first, so that hidden ones cost nothing. */
export class Woods {
  constructor(mesh) { this.mesh = mesh; const g = mesh.geometry; this.a = g.attributes.iA.array.slice(); this.b = g.attributes.iB.array.slice(); this.n = this.a.length / 4; this.dist = new Float32Array(this.n); this.list = new Uint16Array(this.n); for (const k of ['iA', 'iB']) g.attributes[k].setUsage(THREE.DynamicDrawUsage); }
  all() { const g = this.mesh.geometry, { iA: A, iB: B } = g.attributes; A.array.set(this.a); B.array.set(this.b); for (const t of [A, B]) { t.clearUpdateRanges(); t.needsUpdate = true; } g.instanceCount = this.n; this.mesh.visible = true; }
  update(cam, share) {
    const { a, b, dist, list } = this, p = cam.position, g = this.mesh.geometry, A = g.attributes.iA, B = g.attributes.iB; let c = 0;
    for (let i = 0, n = Math.floor(this.n * share); i < n; i++) { const j = i * 4, s = a[j + 3] * 0.6, d = Math.hypot(a[j] - p.x, a[j + 2] - p.z); if (!seen(a[j], a[j + 1] + s, a[j + 2], s * 1.2, d)) continue; dist[i] = d; list[c++] = i; }
    const near = list.subarray(0, c).sort((x, y) => dist[x] - dist[y]); for (let q = 0; q < c; q++) { const i = near[q]; for (let e = 0; e < 4; e++) A.array[q * 4 + e] = a[i * 4 + e]; for (let e = 0; e < 3; e++) B.array[q * 3 + e] = b[i * 3 + e]; }
    g.instanceCount = c; this.mesh.visible = c > 0; if (c) for (const [t, w] of [[A, 4], [B, 3]]) { t.clearUpdateRanges(); t.addUpdateRange(0, c * w); t.needsUpdate = true; }
  }
}
