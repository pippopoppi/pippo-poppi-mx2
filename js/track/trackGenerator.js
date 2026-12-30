import { Terrain } from './terrain.js';
import { traffic, wearAt } from './wear.js';
import { WEAR } from '../config.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// --- value noise, deterministic -------------------------------------------------------------------
const hash = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  const p = hash(i, j), q = hash(i + 1, j), r = hash(i, j + 1), s = hash(i + 1, j + 1);
  return (p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v) * 2 - 1;
}

/** 0..1, sharp crests: mountain ridges and dunes. */
export const ridge = (x, z) => { const a = 1 - Math.abs(noise(x, z)), b = 1 - Math.abs(noise(x * 2.1 + 17, z * 2.1)); return a * a * (0.72 + 0.28 * b); };
/** Metres past the waterline (+ = in the sea), for land.sea = z of the shore. The sea lies to the south, its level is 0. */
export const offshore = (land, x, z) => z - land.sea - 6 * noise(x / 45, 3.3) - 2 * noise(x / 17, 8.1);
const seabed = (d) => (d < 0 ? Math.min(1.6, -d * 0.055) : Math.max(-4.5, -d * 0.06));

/** Closed centripetal-like Catmull-Rom through the control points, resampled uniformly and smoothed. */
export function buildCenterline(points, ds = 0.5) {
  const n = points.length, raw = [];
  for (let i = 0; i < n; i++) {
    const p = [-1, 0, 1, 2].map((k) => points[(i + k + n) % n]);
    const t = [0]; for (let k = 1; k < 4; k++) t.push(t[k - 1] + Math.sqrt(Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1])));
    for (let k = 0; k < 40; k++) {
      const u = t[1] + (t[2] - t[1]) * k / 40, q = [];
      for (let c = 0; c < 4; c++) {
        const L = (a, b, ta, tb) => (a * (tb - u) + b * (u - ta)) / (tb - ta);
        const a1 = L(p[0][c], p[1][c], t[0], t[1]), a2 = L(p[1][c], p[2][c], t[1], t[2]), a3 = L(p[2][c], p[3][c], t[2], t[3]);
        q.push(L(L(a1, a2, t[0], t[2]), L(a2, a3, t[1], t[3]), t[1], t[2]));
      }
      raw.push(q);
    }
  }
  const resample = (src) => {
    const m = src.length, acc = [0];
    for (let i = 1; i <= m; i++) acc.push(acc[i - 1] + Math.hypot(src[i % m][0] - src[i - 1][0], src[i % m][1] - src[i - 1][1]));
    const total = acc[m], N = Math.round(total / ds), out = [];
    for (let i = 0, k = 0; i < N; i++) {
      const s = total * i / N; while (acc[k + 1] < s) k++;
      const f = (s - acc[k]) / (acc[k + 1] - acc[k]), a = src[k], b = src[(k + 1) % m];
      out.push(a.map((v, c) => v + (b[c] - v) * f));
    }
    return { out, total };
  };
  let line = resample(raw).out;
  const blur = (src, c, r) => { const m = src.length, o = new Array(m); for (let i = 0; i < m; i++) { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const g = Math.exp(-4.5 * k * k / (r * r)); s += g * src[(i + k + m) % m][c]; w += g; } o[i] = s / w; } return o; };
  const cols = [blur(line, 0, 9), blur(line, 1, 9), blur(line, 2, 30), blur(line, 3, 20)];
  const { out, total } = resample(cols[0].map((_, i) => cols.map((c) => c[i])));
  const N = out.length, L = { n: N, ds: total / N, length: total, x: new Float32Array(N), z: new Float32Array(N), y: new Float32Array(N), w: new Float32Array(N), tx: new Float32Array(N), tz: new Float32Array(N), k: new Float32Array(N) };
  for (let i = 0; i < N; i++) { L.x[i] = out[i][0]; L.z[i] = out[i][1]; L.y[i] = out[i][2]; L.w[i] = out[i][3]; }
  for (let i = 0; i < N; i++) {
    const a = (i + 1) % N, b = (i - 1 + N) % N, dx = L.x[a] - L.x[b], dz = L.z[a] - L.z[b], l = Math.hypot(dx, dz);
    L.tx[i] = dx / l; L.tz[i] = dz / l;
  }
  for (let i = 0; i < N; i++) {      // curvature, + = right-hand bend
    let c = 0; for (let k = -3; k <= 3; k++) { const a = (i + k + 1 + N) % N, b = (i + k - 1 + N) % N; c += (L.tx[b] * L.tz[a] - L.tz[b] * L.tx[a]) / (2 * L.ds); }
    L.k[i] = c / 7;
  }
  return L;
}
export function nearestIndex(L, x, z) {
  let b = 0, d = 1e18; for (let i = 0; i < L.n; i++) { const q = (L.x[i] - x) ** 2 + (L.z[i] - z) ** 2; if (q < d) { d = q; b = i; } } return b;
}

// --- jump profiles: height above the base elevation at u metres after the start -------------------
const ramp = (u, L, h) => h * (u / L) * (u / L);           // concave face, lip slope 2h/L
const land = (u, L, h) => { const t = u / L; return h * (t < 0.15 ? 1 - t * t / 0.255 : t > 0.8 ? (1 - t) * (1 - t) / 0.34 : 1 - (t - 0.075) / 0.85); };
export const PROFILE = {
  table: { len: (f) => f.up + f.top + f.down, h: (f, u) => (u < f.up ? ramp(u, f.up, f.h) : u < f.up + f.top ? f.h : land(u - f.up - f.top, f.down, f.h)) },
  single: { len: (f) => f.up + f.down, h: (f, u) => (u < f.up ? ramp(u, f.up, f.h) : land(u - f.up, f.down, f.h)) },
  double: {
    len: (f) => f.up + f.gap + f.down,
    h: (f, u) => {
      if (u < f.up) return ramp(u, f.up, f.h);
      if (u > f.up + f.gap) return land(u - f.up - f.gap, f.down, f.h2);
      const t = (u - f.up) / f.gap, base = f.h + (f.h2 - f.h) * t;
      return base * (1 - 0.72 * Math.pow(Math.sin(Math.PI * t), 1.2));
    },
  },
  triple: {      // like a double, with a third, lower hump in the middle of the gap
    len: (f) => f.up + f.gap + f.down,
    h: (f, u) => {
      if (u < f.up) return ramp(u, f.up, f.h);
      if (u > f.up + f.gap) return land(u - f.up - f.gap, f.down, f.h2);
      const t = (u - f.up) / f.gap, base = f.h + (f.h2 - f.h) * t;
      return base * (1 - 0.62 * Math.pow(Math.abs(Math.sin(2 * Math.PI * t)), 1.2) - 0.18 * Math.sin(Math.PI * t));
    },
  },
  dip: { len: (f) => f.len, h: (f, u) => -f.h * 0.5 * (1 - Math.cos(2 * Math.PI * u / f.len)) },
  rollers: { len: (f) => f.len * f.n, h: (f, u) => f.h * 0.5 * (1 - Math.cos(2 * Math.PI * u / f.len)) },
  whoops: { len: (f) => f.len * f.n, h: (f, u) => f.h * 0.5 * (1 - Math.cos(2 * Math.PI * u / f.len)) },
  bumps: { len: (f) => f.len * f.n, h: (f, u) => f.h * 0.5 * (1 - Math.cos(2 * Math.PI * u / f.len)) * smooth(0, 5, u) },
};

export function buildCircuit(def) {
  const L = buildCenterline(def.points), T = new Terrain(...def.bounds, def.cell), N = L.n, len = L.length;
  // longitudinal feature profile, berm height and surface per centreline sample
  const F = new Float32Array(N), berm = new Float32Array(N), surf = new Uint8Array(N), busy = new Uint8Array(N);
  const features = def.features.map((f) => { const s0 = nearestIndex(L, ...f.at) * L.ds; return { ...f, s0, len: PROFILE[f.type].len(f) }; });
  for (const f of features) for (let i = Math.floor(f.s0 / L.ds); i <= (f.s0 + f.len) / L.ds + 1; i++) busy[i % N] = 1;
  const featureAt = (s) => {
    let h = 0; for (const f of features) { let u = s - f.s0; if (u < 0) u += len; if (u < f.len) h += PROFILE[f.type].h(f, u); } return h;
  };
  for (const b of def.berms) {
    const c = nearestIndex(L, ...b.at), side = -Math.sign(L.k[c]);   // outside of the bend
    const half = b.half / L.ds;
    for (let k = -Math.ceil(half); k <= half; k++) { const i = (c + k + N) % N; berm[i] += side * b.h * smooth(1, 0.55, Math.abs(k) / half) * 1; }
  }
  for (const q of def.surfaces) { const c = nearestIndex(L, ...q.at), half = Math.round(q.half / L.ds); for (let k = -half; k <= half; k++) surf[(c + k + N) % N] = q.surf; }

  const rocky = new Float32Array(N); for (const q of def.rocks || []) { const c = nearestIndex(L, ...q.at), half = q.half / L.ds; for (let k = -Math.ceil(half); k <= half; k++) rocky[(c + k + N) % N] = q.h * smooth(1, 0.8, Math.abs(k) / half); }
  const land = def.land || {}, ravine = (x, z) => {
    let c = 0; for (const { a, b, half, depth } of land.ravines || []) { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < half) c = Math.max(c, depth * (1 - smooth(0.45, 1, d / half))); } return c;
  };
  if (def.rocks) T.rough = new Float32Array(T.h.length); if (land.sea !== undefined) T.sea = 0;

  // --- nearest centreline point for every node close to the track --------------------------------
  const { nx, nz, cell } = T, R = 13, best = new Float32Array(nx * nz).fill(1e9), rc = Math.ceil(R / cell);
  for (let i = 0; i < N; i++) {
    const ci = Math.round((L.x[i] - T.x0) / cell), cj = Math.round((L.z[i] - T.z0) / cell);
    for (let j = Math.max(0, cj - rc); j <= Math.min(nz - 1, cj + rc); j++) {
      const dz = T.z0 + j * cell - L.z[i];
      for (let q = Math.max(0, ci - rc); q <= Math.min(nx - 1, ci + rc); q++) {
        const dx = T.x0 + q * cell - L.x[i], d = dx * dx + dz * dz, k = j * nx + q;
        if (d < best[k] && d < R * R) {
          best[k] = d; let s = i * L.ds + dx * L.tx[i] + dz * L.tz[i];
          T.s[k] = s < 0 ? s + len : s >= len ? s - len : s; T.lat[k] = dz * L.tx[i] - dx * L.tz[i];
        }
      }
    }
  }
  // --- background: inverse-distance blend of the track elevation on a coarse grid + rolling hills ----
  const G = 4, gx = Math.ceil((T.x1 - T.x0) / G) + 2, gz = Math.ceil((T.z1 - T.z0) / G) + 2, field = new Float32Array(gx * gz), away = new Float32Array(gx * gz);
  for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
    const x = T.x0 + i * G, z = T.z0 + j * G; let a = 0, w = 0, dm = 1e9;
    for (let k = 0; k < N; k += 6) { const d = (L.x[k] - x) ** 2 + (L.z[k] - z) ** 2 + 6; const q = 1 / (d * d); a += L.y[k] * q; w += q; if (d < dm) dm = d; }
    const d = away[j * gx + i] = Math.sqrt(dm);
    if (land.flat) { field[j * gx + i] = a / w - 0.06; continue; }
    const out = smooth(16, 60, d);
    field[j * gx + i] = a / w - 0.10 + out * (2.4 * noise(x / 38, z / 38) + 1.2) + smooth(25, 70, d) * (land.rise ?? 4.5) * (0.6 + 0.6 * noise(x / 60 + 9, z / 60));
    if (land.ridges) field[j * gx + i] += smooth(7, 48, d) * land.ridges[0] * (ridge(x / land.ridges[1], z / land.ridges[1]) - 0.35);
    for (const [px, pz, h, r] of land.peaks || []) field[j * gx + i] += smooth(6, 34, d) * h * smooth(r, 0, Math.hypot(x - px, z - pz));
    if (land.sea !== undefined) { const o = offshore(land, x, z); field[j * gx + i] += (seabed(o) - field[j * gx + i]) * smooth(-30, -8, o); }
  }
  const sampleField = (x, z, field) => {
    const u = (x - T.x0) / G, v = (z - T.z0) / G, i = Math.min(gx - 2, Math.floor(u)), j = Math.min(gz - 2, Math.floor(v)), a = smooth(0, 1, u - i), b = smooth(0, 1, v - j), k = j * gx + i;
    return (field[k] * (1 - a) + field[k + 1] * a) * (1 - b) + (field[k + gx] * (1 - a) + field[k + gx + 1] * a) * b;
  };
  /** Flat-topped rocks with steep sides, in two steps. */
  const mesa = (x, z) => {
    if (!land.mesas) return 0; const [h, size] = land.mesas, d = sampleField(x, z, away) + 2.2 * noise(x / 7, z / 7); if (d < 10) return 0;
    const v = 0.5 + 0.5 * noise(x / size + 4, z / size) + 0.14 * noise(x / 13, z / 13), t = Math.min(smooth(0.40, 0.47, v), smooth(10.5, 14, d)), u = Math.min(smooth(0.55, 0.61, v), smooth(17, 21, d)); return h * (0.55 * t + 0.45 * u) + 0.5 * t * noise(x / 4, z / 4);
  };
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const x = T.x0 + i * cell, z = T.z0 + j * cell;
    const bg = sampleField(x, z, field) + mesa(x, z) + 0.05 * noise(x / 2.3, z / 2.3) + 0.02 * noise(x / 0.9, z / 0.9) + (land.crag ? land.crag * (ridge(x / 9, z / 9) - 0.5) : 0) - ravine(x, z);
    if (T.s[k] < 0) { T.h[k] = bg; continue; }
    const fi = T.s[k] / L.ds, i0 = Math.floor(fi) % N, i1 = (i0 + 1) % N, t = fi - Math.floor(fi);
    const y = L.y[i0] + (L.y[i1] - L.y[i0]) * t, w2 = (L.w[i0] + (L.w[i1] - L.w[i0]) * t) / 2, bm = berm[i0] + (berm[i1] - berm[i0]) * t;
    const d = T.lat[k], ad = Math.abs(d), e = ad - w2;
    T.edge[k] = e;
    let h = y + featureAt(T.s[k]) * (1 - smooth(-0.2, 2.6, e));
    if (bm !== 0 && d * bm > 0) h += Math.abs(bm) * (e < 0 ? Math.pow(ad / w2, 2.2) : 1 - smooth(0.3, 4.2, e));
    h += 0.006 * noise(x / 1.1, z / 1.1) - ravine(x, z);
    if (rocky[i0]) { T.rough[k] = rocky[i0]; h += rocky[i0] * smooth(0.05, 0.62, noise(x / 1.35 + 31, z / 1.35)) * (1 - smooth(-0.4, 1.6, e)); }
    T.h[k] = h + (bg - h) * smooth(0.6, 6.5, e);
    T.surf[k] = e > 0.7 ? 2 : surf[i0] ? surf[i0] : def.ground ? def.ground : e > -1.1 ? 1 : 0;
  }
  // --- ruts, bumps and holes on top (wear.js) ----------------------------------------------------
  const start = nearestIndex(L, ...def.start), use = traffic(L, busy, start), worn = def.worn ?? 1;
  if (worn) T.wear(WEAR.cell, 2.5, (x, z, k) => {
    if (T.s[k] < 0) return 0; let s = T.s[k], d = 0, i = 0, w = 0;
    for (let q = 0; q < 3; q++) {      // the exact place along and across the line; the nodes only know it roughly
      const f = s / L.ds, a = Math.floor(f), t = f - a, i0 = (a + N) % N, i1 = (i0 + 1) % N, tx = L.tx[i0] + (L.tx[i1] - L.tx[i0]) * t, tz = L.tz[i0] + (L.tz[i1] - L.tz[i0]) * t, dx = x - L.x[i0] - (L.x[i1] - L.x[i0]) * t, dz = z - L.z[i0] - (L.z[i1] - L.z[i0]) * t;
      d = dz * tx - dx * tz; i = i0; w = (L.w[i0] + (L.w[i1] - L.w[i0]) * t) / 2; if (q < 2) { s += (dx * tx + dz * tz) / Math.max(0.35, 1 - L.k[i0] * d); s = (s + len) % len; }
    }
    return wearAt(use, i, s, d, w, Math.abs(d) - w, x, z, (surf[i] || def.ground) === 3, worn, noise, hash);
  });
  // --- safe respawn points: straight, flat, with run-up before the next obstacle -----------------
  const safe = [];
  for (let i = 0; i < N; i += 4) {
    let ok = Math.abs(L.k[i]) < 0.02;
    for (let k = -8; k <= 44 && ok; k++) if (busy[(i + k + N) % N]) ok = false;
    if (ok) safe.push(i);
  }
  return {
    kind: 'circuit', id: def.id, name: def.name, terrain: T, line: L, features, safe, def, featureAt,
    start, use, pit: (x, z) => ravine(x, z) > 2.5,   // down in a ravine: no way out
    finish: nearestIndex(L, ...def.finish) * L.ds,
    /** Heading angle (yaw) of the centreline at sample i. */
    heading: (i) => Math.atan2(-L.tz[i], L.tx[i]),
    safeBefore(s) { let b = safe[safe.length - 1], bd = 1e9; for (const i of safe) { let d = s - i * L.ds; if (d < 0) d += len; if (d < bd) { bd = d; b = i; } } return b; },
  };
}

export function buildTraining(def) {
  const T = new Terrain(...def.bounds, def.cell), { nx, nz, cell } = T;
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const x = T.x0 + i * cell, z = T.z0 + j * cell; let e = 99, h = 0, surf = 2;
    for (const r of def.dirt) e = Math.min(e, Math.max(r[0] - x, x - r[2], r[1] - z, z - r[3]));
    for (const t of def.turns) if ((x - t.c[0]) * t.side >= -0.01) {
      const d = Math.hypot(x - t.c[0], z - t.c[1]); e = Math.min(e, Math.max(t.r0 - d, d - t.r1));
      if (t.bank) { const a = smooth(0, 7, (x - t.c[0]) * t.side); h += t.bank * a * (d < t.r1 ? Math.pow(Math.max(0, (d - t.r0) / (t.r1 - t.r0)), 2) : 1 - smooth(0.3, 4.5, d - t.r1)); }
    }
    for (const r of def.ramps) { const u = x - r.x; if (u > 0 && u < PROFILE.table.len(r)) h += PROFILE.table.h(r, u) * (1 - smooth(0, 1.6, Math.abs(z - r.z) - r.w / 2)); }
    const b = def.bumps, u = (x - b.x) * b.dir; if (u > 0 && u < b.len * b.n) h += b.h * 0.5 * (1 - Math.cos(2 * Math.PI * u / b.len)) * (1 - smooth(0, 1.5, Math.abs(z - b.z) - b.w / 2));
    if (e < 0.6) surf = 0;
    for (const p of def.patches) { const q = Math.max(p[0] - x, x - p[2], p[1] - z, z - p[3]); if (q < 0.4) { surf = p[4]; e = Math.min(e, q); } }
    const far = Math.max(T.x0 + 30 - x, x - T.x1 + 30, T.z0 + 22 - z, z - T.z1 + 22, 0);
    T.h[k] = h + smooth(0, 30, far) * (2.5 + 2 * noise(x / 25, z / 25)) + (e > 1 ? 0.03 * noise(x / 1.4, z / 1.4) : 0.004 * noise(x, z));
    T.surf[k] = surf; T.edge[k] = e;
  }
  // worn like the circuits: ruts in both turns, holes and lumps everywhere; the ramps stay smooth
  const Z = { bend: [0], brake: [0], gas: [0], free: [1], calm: [1] };
  T.wear(WEAR.cell, 2.5, (x, z, k) => {
    let bend = 0, s = 0, d = 999, half = 5; for (const t of def.turns) { const u = (x - t.c[0]) * t.side, q = Math.hypot(x - t.c[0], z - t.c[1]); if (u > 0 && q > t.r0 - 1 && q < t.r1 + 1) { half = (t.r1 - t.r0) / 2; d = q - t.r0 - half; s = Math.atan2(z - t.c[1], (x - t.c[0]) * t.side) * q + 100; bend = smooth(0, 6, u); } }
    let free = 1; for (const r of def.ramps) if (x > r.x - 3 && x < r.x + PROFILE.table.len(r) + 2 && Math.abs(z - r.z) < r.w / 2 + 1) free = 0; if (Math.abs(z - def.bumps.z) < def.bumps.w / 2 && (x - def.bumps.x) * def.bumps.dir > -2 && (x - def.bumps.x) * def.bumps.dir < def.bumps.len * def.bumps.n + 2) free = 0.2;
    Z.bend[0] = bend; Z.free[0] = free; Z.calm[0] = smooth(3, 12, Math.hypot(x - def.start[0], z - def.start[1])) * (bend || d === 999 ? 1 : 0.4);
    return wearAt(Z, 0, s, d, half, T.edge[k], x, z, T.surf[k] === 3, def.worn ?? 1, noise, hash);
  });
  return { kind: 'training', id: 'training', name: def.name, terrain: T, def, features: [], start: def.start };
}
