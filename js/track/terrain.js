/**
 * Height field shared by physics and rendering. Nodes every `cell` metres; the physics surface is the
 * uniform biquadratic B-spline of the nodes, so height AND normal are continuous everywhere: no
 * seams, no facets, no invisible steps. The drawn mesh uses this same surface, sampled at the nodes.
 */
export class Terrain {
  constructor(x0, z0, x1, z1, cell) {
    this.x0 = x0; this.z0 = z0; this.cell = cell; this.inv = 1 / cell;
    this.nx = Math.ceil((x1 - x0) / cell) + 1; this.nz = Math.ceil((z1 - z0) / cell) + 1;
    this.x1 = x0 + (this.nx - 1) * cell; this.z1 = z0 + (this.nz - 1) * cell;
    const n = this.nx * this.nz;
    this.h = new Float32Array(n); this.surf = new Uint8Array(n).fill(2);
    this.edge = new Float32Array(n).fill(99);  // distance outside the track edge (<0 inside)
    this.s = new Float32Array(n).fill(-1);     // arc length of the closest centreline point
    this.lat = new Float32Array(n);            // signed offset from the centreline, + = right
    this._n = new Float64Array(3); this._g = [0, 0]; this.fine = null;
  }
  _eval(x, z, n) {
    let u = (x - this.x0) * this.inv, v = (z - this.z0) * this.inv;
    const mx = this.nx - 2.51, mz = this.nz - 2.51;
    u = u < 1.51 ? 1.51 : u > mx ? mx : u; v = v < 1.51 ? 1.51 : v > mz ? mz : v;
    const i = Math.round(u), j = Math.round(v), a = u - i, b = v - j;
    const w0 = 0.5 * (0.5 - a) * (0.5 - a), w1 = 0.75 - a * a, w2 = 0.5 * (0.5 + a) * (0.5 + a);
    const q0 = 0.5 * (0.5 - b) * (0.5 - b), q1 = 0.75 - b * b, q2 = 0.5 * (0.5 + b) * (0.5 + b);
    const h = this.h, w = this.nx, k = j * w + i;
    const r0 = w0 * h[k - w - 1] + w1 * h[k - w] + w2 * h[k - w + 1];
    const r1 = w0 * h[k - 1] + w1 * h[k] + w2 * h[k + 1];
    const r2 = w0 * h[k + w - 1] + w1 * h[k + w] + w2 * h[k + w + 1];
    if (n) {
      const d0 = a - 0.5, d1 = -2 * a, d2 = a + 0.5;
      const gx = (q0 * (d0 * h[k - w - 1] + d1 * h[k - w] + d2 * h[k - w + 1]) + q1 * (d0 * h[k - 1] + d1 * h[k] + d2 * h[k + 1])
        + q2 * (d0 * h[k + w - 1] + d1 * h[k + w] + d2 * h[k + w + 1])) * this.inv;
      const gz = ((b - 0.5) * r0 - 2 * b * r1 + (b + 0.5) * r2) * this.inv;
      const l = 1 / Math.sqrt(1 + gx * gx + gz * gz);
      n[0] = -gx * l; n[1] = l; n[2] = -gz * l;
    }
    return q0 * r0 + q1 * r1 + q2 * r2;
  }
  /** Adds the fine layer. f(x, z, k) = height of the wear at a place, k = nearest coarse node; kept in tiles, only where nodes have edge < reach. */
  wear(cell, reach, f) {
    const N = 32, per = N * cell, tx = Math.ceil((this.x1 - this.x0) / per), tz = Math.ceil((this.z1 - this.z0) / per), tiles = new Array(tx * tz), q = Math.round(per / this.cell);
    for (let J = 0; J < tz; J++) for (let I = 0; I < tx; I++) {
      let on = false; for (let j = 0; j <= q && !on; j++) for (let i = 0; i <= q; i++) { const a = Math.min(this.nx - 1, I * q + i), b = Math.min(this.nz - 1, J * q + j); if (this.edge[b * this.nx + a] < reach) { on = true; break; } }
      if (!on) continue; const t = tiles[J * tx + I] = new Float32Array((N + 2) * (N + 2));      // one node more on every side, so that tiles join without a seam
      for (let j = -1; j <= N; j++) for (let i = -1; i <= N; i++) { const x = this.x0 + (I * N + i) * cell, z = this.z0 + (J * N + j) * cell, k = this.index(x, z); if (this.edge[k] < reach + 0.5) t[(j + 1) * (N + 2) + i + 1] = f(x, z, k); }
    }
    this.fine = { inv: 1 / cell, tx, tz, tiles };
  }
  /** Height of the wear alone. g, if given, receives its slope along x and z. */
  worn(x, z, g) {
    if (g) g[0] = g[1] = 0; const F = this.fine; if (!F) return 0; const u = (x - this.x0) * F.inv, v = (z - this.z0) * F.inv, i = Math.round(u), j = Math.round(v), I = i >> 5, J = j >> 5; if (I < 0 || J < 0 || I >= F.tx || J >= F.tz) return 0;
    const t = F.tiles[J * F.tx + I]; if (!t) return 0; const a = u - i, b = v - j, k = ((j & 31) + 1) * 34 + (i & 31) + 1;
    const w0 = 0.5 * (0.5 - a) * (0.5 - a), w1 = 0.75 - a * a, w2 = 0.5 * (0.5 + a) * (0.5 + a), q0 = 0.5 * (0.5 - b) * (0.5 - b), q1 = 0.75 - b * b, q2 = 0.5 * (0.5 + b) * (0.5 + b);
    const r0 = w0 * t[k - 35] + w1 * t[k - 34] + w2 * t[k - 33], r1 = w0 * t[k - 1] + w1 * t[k] + w2 * t[k + 1], r2 = w0 * t[k + 33] + w1 * t[k + 34] + w2 * t[k + 35];
    if (g) { const d0 = a - 0.5, d1 = -2 * a, d2 = a + 0.5; g[0] = (q0 * (d0 * t[k - 35] + d1 * t[k - 34] + d2 * t[k - 33]) + q1 * (d0 * t[k - 1] + d1 * t[k] + d2 * t[k + 1]) + q2 * (d0 * t[k + 33] + d1 * t[k + 34] + d2 * t[k + 35])) * F.inv; g[1] = ((b - 0.5) * r0 - 2 * b * r1 + (b + 0.5) * r2) * F.inv; }
    return q0 * r0 + q1 * r1 + q2 * r2;
  }
  /** The track without its wear: for things that must not react to every bump. */
  broad(x, z, n = null) { return this._eval(x, z, n); }
  height(x, z) { return this._eval(x, z, null) + this.worn(x, z); }
  /** Writes the unit normal in n, returns the height. */
  normal(x, z, n) {
    const h = this._eval(x, z, n), g = this._g, d = this.worn(x, z, g); if (!d && !g[0] && !g[1]) return h;
    const a = n[0] / n[1] - g[0], b = n[2] / n[1] - g[1], l = 1 / Math.sqrt(1 + a * a + b * b); n[0] = a * l; n[1] = l; n[2] = b * l; return h + d;
  }
  index(x, z) {
    const i = Math.min(this.nx - 1, Math.max(0, Math.round((x - this.x0) * this.inv)));
    const j = Math.min(this.nz - 1, Math.max(0, Math.round((z - this.z0) * this.inv)));
    return j * this.nx + i;
  }
  surface(x, z) { return this.surf[this.index(x, z)]; }
  inside(x, z, margin = 6) { return x > this.x0 + margin && x < this.x1 - margin && z > this.z0 + margin && z < this.z1 - margin; }
}
