import { THREE } from './geo.js';
import { BOUNCE, WET } from '../config.js';
/** Light that depends on the place: the ground around the bike throws its own colour up at bike and rider, and trees and slopes take away light from the sky.
 *  Worked out once per frame for the whole bike from the track data, so it costs the graphics card next to nothing. */
export const LIGHT = { uBounce: { value: new THREE.Color(0, 0, 0) }, uOpen: { value: 1 } };
export const BOUNCE_HEAD = 'uniform vec3 uBounce; uniform float uOpen;';
export const BOUNCE_GLSL = `#include <lights_fragment_end>
  { float down = 0.5 - 0.5 * (vec4(normal, 0.0) * viewMatrix).y, open = mix(uOpen, 1.0, down * down);
    reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * open + uBounce * down * BRDF_Lambert(material.diffuseColor); reflectedLight.indirectSpecular *= open; }`;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SPOTS = Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.047) * 1.3, Math.sin(i * 1.047) * 1.3]), AROUND = Array.from({ length: 8 }, (_, i) => [Math.cos(i * 0.785), Math.sin(i * 0.785)]);

export class Bounce {
  constructor() { this.on = true; this.i = 0; this.seen = SPOTS.map(() => [0, 0, 0]); this.goal = new THREE.Color(); this.n = [0, 1, 0]; this.p = [1e9, 0]; this.env = null; }
  /** Colour of the ground at a point, as the eye sees it. */
  ground(env, x, z, out) {
    const T = env.track.terrain, k = T.index(x, z), y = T.normal(x, z, this.n), snow = env.track.def.look?.snow; env.colorAt(env.track, k, x, z, 1 - this.n[1], out);
    const W = T.wet, [some, rain] = WET.levels[env.wet ?? 1], w = W ? Math.min(1, W[k * 2] / 255 * some + W[k * 2 + 1] / 255 * rain) : 0, s = snow === undefined ? 0 : 0.35 * smooth(snow - 5, snow + 7, y);
    for (let q = 0; q < 3; q++) out[q] = out[q] * (1 - WET.darken * w) * (1 - s) + 0.85 * s;
  }
  /** How much sun reaches a point, 0..1: hills and the crowns of trees stand in the way. */
  sun(env, x, y, z, d) {
    const T = env.track.terrain; for (const l of [2, 5, 10, 18, 30, 50]) if (T.height(x + d.x * l, z + d.z * l) > y + d.y * l) return 0;
    let left = 1; for (const c of env.crowns) {
      if (Math.abs(c.x - x) > 40 || Math.abs(c.z - z) > 40) continue; const a = 1 / (c.H * 0.24), b = 1 / (c.H * 0.45), px = (c.x - x) * a, py = (c.y + c.H * 0.55 - y) * b, pz = (c.z - z) * a, dx = d.x * a, dy = d.y * b, dz = d.z * a, t = Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz));
      left *= smooth(0.6, 1.1, Math.hypot(px - dx * t, py - dy * t, pz - dz * t));
    } return left;
  }
  /** How much of the sky is free, 0..1. */
  sky(env, x, y, z) {
    const T = env.track.terrain; let shut = 0; for (const [i, j] of AROUND) { let e = 0; for (const l of [6, 16]) e = Math.max(e, (T.height(x + i * l, z + j * l) - y) / l); shut += e / Math.hypot(1, e) / 8; }
    let open = 1 - shut; for (const c of env.crowns) { const d = Math.hypot(c.x - x, c.z - z); if (d < c.H * 0.9) open *= 1 - BOUNCE.shade * (1 - smooth(c.H * 0.2, c.H * 0.9, d)); } return Math.max(BOUNCE.least, open);
  }
  update(env, x, y, z, dt) {
    const U = LIGHT; if (!this.on || !env.track) { U.uBounce.value.setRGB(0, 0, 0); U.uOpen.value = 1; this.env = null; return; }
    const jump = this.env !== env.track || Math.hypot(x - this.p[0], z - this.p[1]) > 5; this.env = env.track; this.p[0] = x; this.p[1] = z;
    for (let k = jump ? SPOTS.length : 1; k > 0; k--) { this.i = (this.i + 1) % SPOTS.length; const [a, b] = SPOTS[this.i]; this.ground(env, x + a, z + b, this.seen[this.i]); }      // one spot per frame
    const open = this.sky(env, x, y, z), lit = this.sun(env, x, y, z, env.sunDir) * env.sunDir.y * env.sun.intensity, dim = open * env.hemi.intensity, S = env.sun.color, H = env.hemi.color, g = [0, 0, 0]; for (const s of this.seen) for (let q = 0; q < 3; q++) g[q] += s[q] / SPOTS.length;
    this.goal.setRGB(g[0] * (S.r * lit + H.r * dim), g[1] * (S.g * lit + H.g * dim), g[2] * (S.b * lit + H.b * dim)).multiplyScalar(BOUNCE.strength);
    const k = jump ? 1 : 1 - Math.exp(-BOUNCE.settle * dt); U.uBounce.value.lerp(this.goal, k); U.uOpen.value += (open - U.uOpen.value) * k;
  }
}
