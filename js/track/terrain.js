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
    this._n = new Float64Array(3);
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
  height(x, z) { return this._eval(x, z, null); }
  /** Writes the unit normal in n, returns the height. */
  normal(x, z, n) { return this._eval(x, z, n); }
  index(x, z) {
    const i = Math.min(this.nx - 1, Math.max(0, Math.round((x - this.x0) * this.inv)));
    const j = Math.min(this.nz - 1, Math.max(0, Math.round((z - this.z0) * this.inv)));
    return j * this.nx + i;
  }
  surface(x, z) { return this.surf[this.index(x, z)]; }
  inside(x, z, margin = 6) { return x > this.x0 + margin && x < this.x1 - margin && z > this.z0 + margin && z < this.z1 - margin; }
}
