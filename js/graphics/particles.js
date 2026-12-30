import { THREE } from './geo.js';
import { SURFACES } from '../config.js';
import { wetAt } from './wetness.js';

const COL = [[0.62, 0.44, 0.31], [0.70, 0.52, 0.38], [0.50, 0.52, 0.33], [0.86, 0.75, 0.56]];

const SPRAY = [0.92, 0.96, 0.97], MURK = [0.60, 0.50, 0.40], CLAY = [0.36, 0.25, 0.17], wet = [0, 0];
/** One pooled point cloud for dust and clods, plus a ring buffer of tyre marks. No allocation while riding. */
export class Particles {
  constructor(scene, n = 420) {
    this.n = n; this.i = 0; this.limit = n;
    this.P = new Float32Array(n * 3).fill(-999); this.A = new Float32Array(n * 2); this.C = new Float32Array(n * 3); this.V = new Float32Array(n * 3); this.L = new Float32Array(n * 4); // life, max, size, grow
    this.kind = new Uint8Array(n);
    const g = this.g = new THREE.BufferGeometry(); const dyn = (a, k) => new THREE.BufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', dyn(this.P, 3)); g.setAttribute('sa', dyn(this.A, 2)); g.setAttribute('color', dyn(this.C, 3));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 400 } },
      vertexShader: 'attribute vec2 sa; attribute vec3 color; varying float a; varying vec3 c; uniform float h; void main(){ a = sa.y; c = color; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = min(h * 0.6, sa.x * h * projectionMatrix[1][1] * 0.5 / max(0.1, -p.z)); }',
      fragmentShader: 'varying float a; varying vec3 c; void main(){ vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0; if (r > 1.0) discard; float k = a > 1.0 ? 1.0 : a * (1.0 - r) * (1.0 - r * 0.4); gl_FragColor = vec4(c, k); \n#include <colorspace_fragment>\n }' });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5; scene.add(this.points);
    // tyre marks
    const M = this.M = 420; this.mi = 0; this.mp = new Float32Array(M * 18); this.ma = new Float32Array(M * 6);
    const mg = this.mg = new THREE.BufferGeometry(); mg.setAttribute('position', dyn(this.mp, 3)); mg.setAttribute('al', dyn(this.ma, 1));
    this.marks = new THREE.Mesh(mg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'attribute float al; varying float a; void main(){ a = al; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(0.10, 0.055, 0.03, a); }' }));
    this.marks.frustumCulled = false; scene.add(this.marks); this.last = [null, null]; this.enableMarks = true; this.acc = 0;
  }
  spawn(kind, x, y, z, vx, vy, vz, life, size, grow, col, k = 1) {
    const i = this.i = (this.i + 1) % this.limit, j = i * 3; this.kind[i] = kind; this.P[j] = x; this.P[j + 1] = y; this.P[j + 2] = z; this.V[j] = vx; this.V[j + 1] = vy; this.V[j + 2] = vz;
    this.L[i * 4] = this.L[i * 4 + 1] = life; this.L[i * 4 + 2] = size; this.L[i * 4 + 3] = grow; for (let q = 0; q < 3; q++) this.C[j + q] = col[q] * col[q] * k;
  }
  clear() { this.L.fill(0); this.ma.fill(0); this.last = [null, null]; this.mg.attributes.al.needsUpdate = true; }
  emit(bike, dt) {
    const r = Math.random; this.acc += dt;
    for (const [w, idx] of [[bike.rear, 1], [bike.front, 0]]) {
      if (!w.contact) { this.last[idx] = null; continue; }
      let sea = bike.terrain.sea; wetAt(bike.terrain, w.point[0], w.point[2], wet); const pool = wet[1] > 0.4, SPRAY_ = pool ? MURK : SPRAY; if (pool) sea = w.point[1];
      if (sea !== undefined && w.point[1] < sea + 0.02 && bike.speed > 1.5) {      // spray instead of dust
        const p = w.point, v = Math.min(1, bike.speed / 14); let n = v * v * 230 * dt * (idx ? 1 : 0.7); n = Math.floor(n) + (r() < n % 1 ? 1 : 0);
        for (let k = 0; k < n; k++) { const sd = r() < 0.5 ? -1 : 1, out = (1.2 + r() * 2.6) * v; this.spawn(1, p[0], sea + 0.05, p[2], bike.vel[0] * (0.3 + r() * 0.4) + w.sv[0] * sd * out, (1.2 + r() * 3.4) * v, bike.vel[2] * (0.3 + r() * 0.4) + w.sv[2] * sd * out, 0.7, 0.012 + r() * r() * 0.035, 0, SPRAY_, 0.9); if (k % 3 === 0) this.spawn(0, p[0], sea + 0.15, p[2], bike.vel[0] * 0.35 + w.sv[0] * sd * out * 0.6, 1.2 * v, bike.vel[2] * 0.35 + w.sv[2] * sd * out * 0.6, 0.6, pool ? 0.15 : 0.3, pool ? 0.6 : 1.1, SPRAY_, 1); }
        this.last[idx] = null; continue;
      }
      const S = SURFACES[w.surf], c = COL[w.surf], clod = wet[0] > 0.3 ? CLAY : c, slip = w.slipV, p = w.point, load = Math.min(1.5, w.N / 900);
      const rate = (idx ? 1 : 0.35) * S.dust * (1 - wet[0]) * load * (Math.min(1, bike.speed / 14) * 14 + Math.min(1, slip / 5) * 46);
      let n = rate * dt; n = Math.floor(n) + (r() < n % 1 ? 1 : 0);
      for (let k = 0; k < n; k++) this.spawn(0, p[0] + (r() - 0.5) * 0.25, p[1] + 0.05, p[2] + (r() - 0.5) * 0.25, bike.vel[0] * 0.12 - w.t[0] * slip * 0.25 + (r() - 0.5), 0.5 + r() * 0.8, bike.vel[2] * 0.12 - w.t[2] * slip * 0.25 + (r() - 0.5), 0.7 + r() * 0.9, 0.35, 1.5, c, 1.15);
      if (idx && w.kappa > 0.12 && slip > 1.5) {             // clods thrown by the knobs, speed of the tread
        let m = Math.min(1, slip / 6) * (60 + 60 * wet[0]) * load * dt; m = Math.floor(m) + (r() < m % 1 ? 1 : 0); const sp = Math.min(13, w.spin * 0.33) * 0.7;
        for (let k = 0; k < m; k++) { const up = 0.25 + r() * 0.6; this.spawn(1, p[0], p[1] + 0.06, p[2], bike.vel[0] - w.t[0] * sp * (1.2 - up) + (r() - 0.5) * 1.5, bike.vel[1] * 0.3 + sp * up * 0.75, bike.vel[2] - w.t[2] * sp * (1.2 - up) + (r() - 0.5) * 1.5, 0.9, 0.035 + r() * 0.05, 0, clod, 0.55); }
      }
      this.mark(idx, w, bike);
    }
  }
  mark(idx, w, bike) {
    if (!this.enableMarks) return; const p = w.point, L = this.last[idx], h = idx ? 0.050 : 0.035;
    if (!L) { this.last[idx] = [p[0], p[1], p[2], w.sv[0], w.sv[2]]; return; }
    const dx = p[0] - L[0], dz = p[2] - L[2], d = Math.hypot(dx, dz); if (d < 0.35) return; if (d > 2.5) { this.last[idx] = null; return; }
    const T = bike.terrain, a = Math.min(0.55, 0.16 + 0.09 * w.slipV) * (w.surf === 2 ? 0.6 : 1), k = this.mi = (this.mi + 1) % this.M, o = k * 18;
    const v = (x, z, q) => { this.mp[o + q * 3] = x; this.mp[o + q * 3 + 1] = T.height(x, z) + 0.018; this.mp[o + q * 3 + 2] = z; this.ma[k * 6 + q] = a; };
    const X = w.sv[0], Z = w.sv[2]; v(L[0] - L[3] * h, L[2] - L[4] * h, 0); v(p[0] - X * h, p[2] - Z * h, 1); v(L[0] + L[3] * h, L[2] + L[4] * h, 2); v(L[0] + L[3] * h, L[2] + L[4] * h, 3); v(p[0] - X * h, p[2] - Z * h, 4); v(p[0] + X * h, p[2] + Z * h, 5);
    L[0] = p[0]; L[1] = p[1]; L[2] = p[2]; L[3] = X; L[4] = Z; this.mg.attributes.position.needsUpdate = true; this.mg.attributes.al.needsUpdate = true;
  }
  burst(p, v, surf, n) { const c = COL[surf] || COL[0]; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = v * (0.2 + 0.35 * Math.random()); this.spawn(0, p[0], p[1] + 0.08, p[2], Math.cos(a) * s, 0.4 + Math.random() * v * 0.18, Math.sin(a) * s, 0.7 + Math.random() * 0.7, 0.5, 1.9, c, 1.15); } }
  update(dt, terrain) {
    const { P, V, L, A, kind } = this;
    for (let i = 0; i < this.n; i++) {
      const l = L[i * 4]; if (l <= 0) { A[i * 2 + 1] = 0; A[i * 2] = 0; continue; }
      L[i * 4] = l - dt; const j = i * 3, t = 1 - l / L[i * 4 + 1];
      if (kind[i]) { V[j + 1] -= 9.81 * dt; if (P[j + 1] < terrain.height(P[j], P[j + 2])) L[i * 4] = 0; A[i * 2] = L[i * 4 + 2]; A[i * 2 + 1] = 2; }
      else { const d = Math.exp(-2.6 * dt); V[j] *= d; V[j + 1] *= d; V[j + 2] *= d; V[j] += 0.5 * dt; A[i * 2] = L[i * 4 + 2] + L[i * 4 + 3] * Math.sqrt(t); A[i * 2 + 1] = 0.30 * (1 - t) * Math.min(1, t * 12); }
      P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
    }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.sa.needsUpdate = true; this.g.attributes.color.needsUpdate = true;
  }
}
