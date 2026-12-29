import { clamp, sat, wrapPi } from './physics/bike.js';
/** Rides the circuit with the same controls a player has. Used by the tests. After Riding Dirty's driver.ts (MIT, see THIRD_PARTY.md). */
export class Driver {
  constructor(track, pace = 1) {
    const L = track.line, n = L.n, ds = L.ds, v = this.v = new Float32Array(n); this.track = track;
    for (let i = 0; i < n; i++) { let k = 0; for (let q = -4; q <= 4; q++) k = Math.max(k, Math.abs(L.k[(i + q + n) % n])); v[i] = Math.min(27, Math.sqrt(12.5 / Math.max(k, 1e-4))) * pace; }
    for (let l = 0; l < 2; l++) for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * 7 * ds));
  }
  drive(m, o) {
    const t = this.track, L = t.line, T = t.terrain, v = Math.max(m.vT, 0), k = T.index(m.x, m.z); if (T.s[k] >= 0) this.s = T.s[k];
    const at = (d) => Math.floor((this.s + d) / L.ds) % L.n, look = clamp(3.5 + v * 0.42, 5, 17), i = at(look), err = wrapPi(Math.atan2(-(L.x[i] - m.x), -(L.z[i] - m.z)) - m.yaw);
    const rate = Math.max(0.2, Math.min(v / 3.6, 15 / Math.max(v, 3.5), 3)); o.steer = m.grounded ? clamp(-(2 * Math.sin(err) / look) * Math.max(v, 3) / rate, -1, 1) : 0;
    const dv = this.v[at(2 + v * 0.15)] - v; o.throttle = m.grounded ? sat(0.5 + dv * 0.7) : 0.3; o.brake = m.grounded && dv < -1.2 ? sat((-dv - 1.2) * 0.4) : 0; o.lean = 0; o.preload = false; return o;
  }
}
