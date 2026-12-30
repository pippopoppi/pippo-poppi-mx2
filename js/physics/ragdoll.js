import { PHYS } from '../config.js';

// Verlet ragdoll used only after a crash. Eleven joints, distance constraints, ground friction.
export const J = { head: 0, neck: 1, hips: 2, elbowL: 3, elbowR: 4, handL: 5, handR: 6, kneeL: 7, kneeR: 8, footL: 9, footR: 10 };
const RAD = [0.14, 0.12, 0.13, 0.06, 0.06, 0.05, 0.05, 0.07, 0.07, 0.06, 0.06];
// joints relative to the rider CoM in chassis axes (riding posture)
export const POSE = [[0.20, 0.46, 0], [0.12, 0.26, 0], [-0.14, -0.16, 0], [0.22, 0.06, -0.33], [0.22, 0.06, 0.33],
  [0.42, 0.02, -0.33], [0.42, 0.02, 0.33], [0.20, -0.30, -0.20], [0.20, -0.30, 0.20], [-0.04, -0.68, -0.18], [-0.04, -0.68, 0.18]];
// arms and legs never fold flat or bend backwards through the body
const APART = [[3, 2, 0.24], [4, 2, 0.24], [5, 1, 0.22], [6, 1, 0.22], [9, 2, 0.34], [10, 2, 0.34], [9, 10, 0.14], [0, 2, 0.60]];
const LINKS = [[0, 1], [1, 2], [0, 2], [1, 3], [1, 4], [3, 5], [4, 6], [3, 4], [2, 7], [2, 8], [7, 9], [8, 10], [7, 8], [1, 7], [1, 8]];

export class Ragdoll {
  constructor() {
    this.p = new Float64Array(33); this.o = new Float64Array(33); this.active = false;
    this.rest = LINKS.map(([a, b]) => Math.hypot(...[0, 1, 2].map((i) => POSE[a][i] - POSE[b][i])));
  }
  start(bike, dt, e = {}) {
    // thrown the way the crash throws: over the bars, up and sideways, or just down beside the bike
    const v = Math.min(e.v || 0, 20), S = (e.side || 1), up = e.how === 'high' ? 3.2 + v * 0.08 : e.how === 'front' ? 1.6 + v * 0.10 : 0.3, go = e.how === 'front' ? 1.12 : e.how === 'high' ? 1.0 : 0.92, sideways = e.how === 'high' ? 2.6 : e.how === 'low' ? 1.2 : 0.7, spin = e.how === 'front' ? -4.5 : e.how === 'back' ? 2.5 : 0;
    const rx = bike.R[2] * S, rz = bike.R[8] * S;
    const R = bike.R, r = bike.rider;
    for (let j = 0; j < 11; j++) for (let i = 0; i < 3; i++) {
      const q = POSE[j], d = R[i * 3] * q[0] + R[i * 3 + 1] * q[1] + R[i * 3 + 2] * q[2];
      this.p[j * 3 + i] = r.pos[i] + d;
    }
    const w = bike.w;
    for (let j = 0; j < 11; j++) {
      const x = this.p[j * 3] - r.pos[0], y = this.p[j * 3 + 1] - r.pos[1], z = this.p[j * 3 + 2] - r.pos[2];
      const w0 = w[0] * 0.4 + bike.R[2] * spin, w1 = w[1] * 0.4, w2 = w[2] * 0.4 + bike.R[8] * spin;
      const q = [r.vel[0] * go + rx * sideways + w1 * z - w2 * y, r.vel[1] * 0.8 + up + w2 * x - w0 * z, r.vel[2] * go + rz * sideways + w0 * y - w1 * x];
      for (let i = 0; i < 3; i++) this.o[j * 3 + i] = this.p[j * 3 + i] - q[i] * dt;
    }
    this.active = true;
  }
  step(terrain, dt) {
    const { p, o } = this, g = PHYS.g * 1.3 * dt * dt;
    for (let j = 0; j < 11; j++) {
      const k = j * 3;
      for (let i = 0; i < 3; i++) { const v = p[k + i] - o[k + i]; o[k + i] = p[k + i]; p[k + i] += v; }
      p[k + 1] -= g;
    }
    for (let it = 0; it < 4; it++) {
      for (let l = 0; l < LINKS.length; l++) {
        const a = LINKS[l][0] * 3, b = LINKS[l][1] * 3;
        const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2];
        const d = Math.hypot(x, y, z) || 1e-6, soft = l >= 13 ? 0.08 : 0.5, f = (d - this.rest[l]) / d * soft;
        if (l >= 13 && d > this.rest[l] * 0.7 && d < this.rest[l] * 1.5) continue;   // hips may bend freely
        p[a] += x * f; p[a + 1] += y * f; p[a + 2] += z * f; p[b] -= x * f; p[b + 1] -= y * f; p[b + 2] -= z * f;
      }
      for (const [a0, b0, min] of APART) { const a = a0 * 3, b = b0 * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.hypot(x, y, z) || 1e-6; if (d >= min) continue; const f = (d - min) / d * 0.3; p[a] += x * f; p[a + 1] += y * f; p[a + 2] += z * f; p[b] -= x * f; p[b + 1] -= y * f; p[b + 2] -= z * f; }
      for (let j = 0; j < 11; j++) {
        const k = j * 3, pen = terrain.height(p[k], p[k + 2]) + RAD[j] - p[k + 1];
        if (pen > 0) {
          p[k + 1] += pen;
          const f = j < 3 ? 0.022 : 0.012;            // sliding friction per pass: cloth on dirt, so he slides and rolls
          o[k] += (p[k] - o[k]) * f; o[k + 2] += (p[k + 2] - o[k + 2]) * f;
          if (o[k + 1] < p[k + 1]) o[k + 1] += (p[k + 1] - o[k + 1]) * 0.8;
        }
      }
    }
  }
}
