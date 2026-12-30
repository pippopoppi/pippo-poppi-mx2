import { clamp, sat, wrapPi } from './physics/bike.js';
/** Rides the circuit with the same controls a player has. Used by the tests. After Riding Dirty's driver.ts (MIT, see THIRD_PARTY.md). */
/** eye: how far ahead he looks, seconds; near: metres on top; early: how early he slows down, seconds; lead: how far he thinks ahead of the bike, seconds; pace: sideways push he takes bends with; slow: how hard he plans to brake. */
export const HABIT = { eye: 0.6, near: 3.5, early: 0.3, lead: 0.4, pace: 12.5, slow: 7 };
export class Driver {
  constructor(track, pace = 1) {
    const L = track.line, n = L.n, ds = L.ds, v = this.v = new Float32Array(n); this.track = track;
    for (let i = 0; i < n; i++) { let k = 0; for (let q = -4; q <= 4; q++) k = Math.max(k, Math.abs(L.k[(i + q + n) % n])); v[i] = Math.min(27, Math.sqrt(HABIT.pace / Math.max(k, 1e-4))) * pace; }
    for (let l = 0; l < 2; l++) for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * HABIT.slow * ds));
  }
  drive(m, o) {
    const t = this.track, L = t.line, T = t.terrain, v = Math.max(m.vT, 0), k = T.index(m.x, m.z); if (T.s[k] >= 0) this.s = T.s[k];
    // a heavy bike answers late: he steers for where it will be in a moment, turning as it does now
    const ld = m.grounded ? HABIT.lead : 0, y1 = m.yaw + m.wYaw * ld, ym = m.yaw + m.wYaw * ld / 2, px = m.x - Math.sin(ym) * v * ld, pz = m.z - Math.cos(ym) * v * ld;
    const at = (d) => Math.floor((this.s + d) / L.ds) % L.n, look = clamp(HABIT.near + v * HABIT.eye, 5, 22), i = at(look + v * ld), err = wrapPi(Math.atan2(-(L.x[i] - px), -(L.z[i] - pz)) - y1);
    const rate = Math.max(0.2, Math.min(v / 3.6, 15 / Math.max(v, 3.5), 3)); o.steer = m.grounded ? clamp(-(2 * Math.sin(err) / look) * Math.max(v, 3) / rate, -1, 1) : 0;
    const dv = this.v[at(2 + v * HABIT.early)] - v; o.throttle = m.grounded ? sat(0.5 + dv * 0.7) : 0.3; o.brake = m.grounded && dv < -1.2 ? sat((-dv - 1.2) * 0.4) : 0; o.lean = 0; o.preload = false; return o;
  }
}
