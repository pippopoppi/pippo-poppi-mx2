import { WEAR as W } from '../config.js';
/** What hundreds of laps do to a track: ruts through the bends, braking bumps before them, chop after them, holes, lumps and loose dirt pushed to the sides.
 *  Real ground: the wheels ride on the same shape that is drawn. Heights in metres, added to the smooth track (terrain.js, layer `fine`). */
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, bell = (x) => Math.exp(-x * x);
const LANES = [-0.66, -0.36, -0.06, 0.25, 0.56];      // where the ruts run, as a share of half the width

/** Average over r samples to each side, round the closed line. */
function blur(a, r) { const n = a.length, o = new Float32Array(n); let s = 0; for (let k = -r; k <= r; k++) s += a[(k + n) % n]; for (let i = 0; i < n; i++) { o[i] = s / (2 * r + 1); s += a[(i + r + 1) % n] - a[(i - r + n) % n]; } return o; }

/** Where riders turn, brake and accelerate, from the shape of the line alone. */
export function traffic(L, busy, still) {
  const n = L.n, ds = L.ds, v = new Float32Array(n), m = (d) => Math.max(1, Math.round(d / ds)), bend = new Float32Array(n), brake = new Float32Array(n), gas = new Float32Array(n), calm = new Float32Array(n);
  for (let i = 0; i < n; i++) { v[i] = Math.min(27, Math.sqrt(12.5 / Math.max(Math.abs(L.k[i]), 1e-4))); bend[i] = smooth(0.015, 0.05, Math.abs(L.k[i])); }
  for (let q = 0; q < 2; q++) for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % n] ** 2 + 14 * ds));
  for (let q = 0; q < 2; q++) for (let i = 0; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[(i - 1 + n) % n] ** 2 + 9 * ds));
  for (let i = 0; i < n; i++) { const a = (v[(i + 1) % n] ** 2 - v[i] ** 2) / (2 * ds); brake[i] = a < -3 && v[i] < 23 ? 1 : 0; gas[i] = a > 2 && v[i] < 19 ? 1 : 0; const d = Math.abs(i - still), e = Math.min(d, n - d) * ds; calm[i] = smooth(7, 24, e) * smooth(0, 7, Math.min(i, n - i) * ds); }
  return { bend: blur(bend, m(6)), brake: blur(brake, m(3)), gas: blur(gas, m(3)), free: blur(busy.map ? Float32Array.from(busy, (b) => 1 - b) : busy, m(2.5)), calm };
}

/** Height of the wear at a place: s along the track, d across it (+ = right), half = half the width, e = metres outside the edge (< 0 inside). */
export function wearAt(Z, i, s, d, half, e, x, z, sand, amount, noise, hash) {
  if (e > 2.4) return 0; const inside = 1 - smooth(-0.9, 0.2, e), free = Z.free[i], bend = Z.bend[i], wide = sand ? 1.35 : 1; let h = 0;
  // ruts: deep in the bends, shallow grooves elsewhere; each comes and goes, and pushes up a lip on both sides
  const deep = (W.groove + (W.rut - W.groove) * bend) * (0.35 + 0.65 * free);
  for (let j = 0; j < LANES.length; j++) {
    const c = LANES[j] * half + 0.42 * noise(s / 9 + j * 17, j * 5.3), u = (d - c) / (W.width * wide); if (Math.abs(u) > 5) continue;
    const on = smooth(-0.45, 0.35, noise(s / 13 + j * 31, j * 7.7 + 2)), k = deep * on * (0.8 + 0.3 * noise(s / 2.1 + j * 9, j)); h += k * (0.42 * (bell((u - 1.75) / 0.75) + bell((u + 1.75) / 0.75)) - bell(u));
  }
  h *= inside;
  // bumps: long ones where everybody brakes, short chop where everybody opens the gas. Lines are broken, never straight across
  const clear = free * free * inside, skew = 0.45 * noise(d / 1.9 + 5, s / 11), wave = (len) => 0.5 - 0.5 * Math.cos(6.2832 * (s / len + 0.45 * noise(s / 8, 3.1) + skew));
  if (Z.brake[i] > 0.02) h += W.brake * (sand ? 1.25 : 1) * Z.brake[i] * clear * (0.75 + 0.45 * noise(s / 5, d / 2.4)) * (wave(W.brakeLength * wide) - 0.5);
  if (Z.gas[i] > 0.02) h += W.chop * Z.gas[i] * clear * (0.75 + 0.45 * noise(s / 4 + 9, d / 2)) * (wave(W.chopLength * wide) - 0.5);
  // long waves: the ground is never level. Broken up across the track, so that there is always a smoother line
  h += W.swell * clear * (0.35 + 0.65 * smooth(-0.35, 0.45, noise(s / 19 + 3, d / 3.1 + 11))) * (0.62 * noise(s / (W.swellLength * 0.5) + 60, d / 2.7) + 0.38 * noise(s / (W.swellLength * 0.27) + 90, d / 2.1 + 4)) * (sand ? 1.15 : 1);
  // holes with a raised rim
  const C = 2.6, ci = Math.floor(x / C), cj = Math.floor(z / C);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const p = hash(ci + a + 311, cj + b + 97); if (p > W.holes) continue; const q = p / W.holes, f = hash(ci + a + 57, cj + b + 719), r = (0.34 + 0.36 * f) * wide, u = Math.hypot(x - (ci + a + 0.2 + 0.6 * q) * C, z - (cj + b + 0.2 + 0.6 * f) * C) / r;
    if (u < 2.6) h += W.hole * (0.45 + 0.55 * (1 - q)) * (0.3 + 0.7 * free) * inside * (0.30 * bell((u - 1.45) / 0.45) - bell(u));
  }
  // lumps everywhere, loose dirt along the edges
  h += W.lump * (sand ? 0.6 : 1) * (0.65 * noise(x / 0.95, z / 0.95) + 0.45 * noise(x / 0.47 + 40, z / 0.47)) * (0.45 + 0.55 * free);
  h += W.side * bell((e + 0.45) / 0.5) * (0.55 + 0.6 * noise(x / 1.3, z / 1.3 + 7)) * (0.3 + 0.7 * free);
  return Math.max(-0.42, Math.min(0.42, h * amount * Z.calm[i])) * (1 - smooth(0.7, 2.3, e));
}
