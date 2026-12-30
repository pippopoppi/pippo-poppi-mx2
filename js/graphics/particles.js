import { THREE } from './geo.js';
import { SURFACES, FX, BIKE as B } from '../config.js';
import { CLOUD_GLSL } from './sunlight.js';
import { HDR } from './glow.js';
import { wetAt } from './wetness.js';
import { noise } from '../track/trackGenerator.js';

/** Dust, clumps of dirt, water and exhaust smoke. The processor only decides where and how a particle starts; the graphics card moves it.
 *  Two pools: `puffs` (see-through dust and smoke, lit by the sun) and `bits` (solid clumps and drops, which fall in an arc). Nothing is allocated while riding. */
const COMMON = `
  attribute vec4 iP, iV, iS, iC; attribute vec3 iG; uniform highp float uT; uniform vec3 uSun, uSunC, uSky, uLow; varying vec2 vQ; varying vec4 vC; varying vec3 vSunV, vSunL, vAmb; varying float vFogD;
  ${CLOUD_GLSL}
  #if defined(SUN_MAP) || defined(CLOUDS)
    uniform highp mat4 sunWorld;
    #ifdef SUN_MAP
      uniform highp sampler2DShadow sunMap;
    #endif
    float sunAt(vec3 p) {
      vec3 q = (sunWorld * vec4(p, 1.0)).xyz; float s = 1.0;
      #ifdef SUN_MAP
        if (all(greaterThan(q, vec3(0.002))) && all(lessThan(q, vec3(0.998)))) s = texture(sunMap, q);
      #endif
      #ifdef CLOUDS
        s *= cloudSeen(q.xy);
      #endif
      return s;
    }
  #else
    float sunAt(vec3 p) { return 1.0; }
  #endif
  float groundAt(vec3 p) { return iG.x + iG.y * (p.x - iP.x) + iG.z * (p.z - iP.z); }`;
const FRAG = `
  uniform vec3 fogColor; uniform float fogNear, fogFar; varying vec2 vQ; varying vec4 vC; varying vec3 vSunV, vSunL, vAmb; varying float vFogD;`;
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

const PUFF = {
  vs: `${COMMON}
  uniform vec3 uWind; varying vec3 vK; varying float vSoft;
  void main() {
    float age = uT - iP.w, a = age / iV.w; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (a < 0.0 || a >= 1.0) return;
    float size = iS.x + iS.y * sqrt(a); vec3 c = iP.xyz + iV.xyz * (1.0 - exp(-${FX.drag.toFixed(2)} * age)) / ${FX.drag.toFixed(2)} + uWind * age * a + vec3(0.0, 0.10 * age, 0.0);
    c.y = max(c.y, groundAt(c) + size * 0.22);
    float an = iS.z * 6.283 + age * (iS.z - 0.5) * 0.9, cs = cos(an), sn = sin(an); vec2 q = position.xy; vQ = q + 0.5;
    vec2 r = vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs) * size; vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), p = c + rt * r.x + up * r.y;
    vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; vFogD = -mv.z;
    vSoft = (p.y - groundAt(p)) / (0.10 + 0.30 * size);                                  // melts into the ground instead of being cut by it
    vec3 sv = (viewMatrix * vec4(uSun, 0.0)).xyz; vSunV = vec3(sv.x * cs + sv.y * sn, sv.y * cs - sv.x * sn, sv.z);
    float ahead = max(0.0, dot(normalize(c - cameraPosition), uSun)); vSunL = uSunC * sunAt(c) * (1.0 + 0.9 * ahead * ahead * ahead); vAmb = mix(uLow, uSky, 0.7);
    vK = vec3(a, step(0.5, fract(iS.z * 7.13)), 0.0); vC = vec4(iC.rgb, iC.a * smoothstep(0.0, 0.07, a) * (1.0 - a) * smoothstep(${FX.near[0].toFixed(1)}, ${FX.near[1].toFixed(1)}, -(viewMatrix * vec4(c, 1.0)).z));
  }`,
  fs: `${FRAG}
  uniform sampler2D tP; varying vec3 vK; varying float vSoft;
  void main() {
    vec4 t = texture2D(tP, vec2((vQ.x + vK.y) * 0.5, vQ.y)); float d = smoothstep(vK.x * 0.45, vK.x * 0.45 + 0.55, t.a) * clamp(vSoft, 0.0, 1.0) * vC.a; if (d < 0.004) discard;
    vec3 n = vec3(t.rg * 2.0 - 1.0, 0.0); n.z = sqrt(max(0.05, 1.0 - dot(n.xy, n.xy)));
    vec3 col = vC.rgb * (vAmb + vSunL * (0.32 + 0.68 * max(0.0, dot(n, vSunV)))) * (0.80 + 0.35 * t.b) * 0.3183;
    gl_FragColor = vec4(mix(col, fogColor, smoothstep(fogNear, fogFar, vFogD)), d);${OUT}  }`,
};
const BIT = {
  vs: `${COMMON}
  varying vec3 vE;
  void main() {
    float age = uT - iP.w, a = age / iV.w, drop = iS.w; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (a < 0.0 || a >= 1.0 || (drop > 0.5 && age > iS.y)) return;
    float t = min(age, iS.y), fly = step(age, iS.y); vec3 c = iP.xyz + iV.xyz * t; c.y -= 4.905 * t * t; vec3 v = vec3(iV.x, iV.y - 9.81 * t, iV.z);
    float size = iS.x * (1.0 - smoothstep(0.75, 1.0, a)); vec4 mv = viewMatrix * vec4(c, 1.0); vec2 q = position.xy; vQ = q * 2.0;
    vec2 dir = (viewMatrix * vec4(v, 0.0)).xy; float sp = length(dir); dir = sp > 0.01 ? dir / sp : vec2(0.0, 1.0);          // drops and fast clumps are drawn out along their path
    float an = iS.z * 6.283 + t * (iS.z - 0.5) * 40.0; vec2 k = vec2(cos(an), sin(an)); if (drop > 0.5) k = dir.yx * vec2(1.0, -1.0);
    vec2 r = vec2(q.x * k.x - q.y * k.y, q.x * k.y + q.y * k.x) * size; r += dir * dot(r, dir) * fly * min(sp * (drop > 0.5 ? 0.55 : 0.05), 3.5);
    mv.xy += r; gl_Position = projectionMatrix * mv; vFogD = -mv.z; vSunV = (viewMatrix * vec4(uSun, 0.0)).xyz; vSunL = uSunC * sunAt(c); vAmb = mix(uLow, uSky, 0.6); vC = iC; vE = vec3(iS.z * 40.0, drop, 0.0);
  }`,
  fs: `${FRAG}
  varying vec3 vE;
  void main() {
    float r = length(vQ), an = atan(vQ.y, vQ.x), edge = vE.y > 0.5 ? 1.0 : 0.78 + 0.13 * sin(an * 3.0 + vE.x) + 0.09 * sin(an * 5.0 + vE.x * 2.3); if (r > edge) discard;
    r /= edge; vec3 n = vec3(vQ / max(edge, 0.1), 0.0); n.z = sqrt(max(0.0, 1.0 - r * r)); float l = vE.y > 0.5 ? 0.75 : max(0.0, dot(n, vSunV));
    vec3 col = vC.rgb * (vAmb + vSunL * l) * 0.3183; col += vSunL * vC.a * (0.10 * pow(max(0.0, n.y), 3.0) + 0.5 * pow(l, 24.0) * (1.0 - vE.y));      // a: how wet it shines
    gl_FragColor = vec4(mix(col, fogColor, smoothstep(fogNear, fogFar, vFogD)), 1.0);${OUT}  }`,
};
/** Two ragged clouds, side by side: r, g = which way the surface faces, b = light and dark patches, a = thickness. */
function puffTexture() {
  const N = 128, D = new Uint8Array(N * 2 * N * 4), H = new Float32Array(N * N);
  for (let c = 0; c < 2; c++) {
    const cloud = (x, z) => { let v = 0, a = 0.5, f = 3.2; for (let o = 0; o < 4; o++) { v += a * noise(x * f + 31 * c + 9 * o, z * f + 17 * c); a *= 0.55; f *= 2.05; } return v; };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) / N - 0.5, z = (j + 0.5) / N - 0.5, r = Math.hypot(x, z) * 2, b = Math.max(0, 1 - r * r); H[j * N + i] = Math.max(0, Math.min(1, b * (0.62 + 0.95 * cloud(x, z)) * Math.min(1, b * 3))); }
    const at = (i, j) => H[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = (j * N * 2 + i + c * N) * 4, x = (i / N - 0.5) * 1.1 - (at(i + 3, j) - at(i - 3, j)) * 1.3, y = (j / N - 0.5) * 1.1 - (at(i, j + 3) - at(i, j - 3)) * 1.3, h = at(i, j);
      D[k] = 127.5 + 127 * Math.max(-0.95, Math.min(0.95, x)); D[k + 1] = 127.5 + 127 * Math.max(-0.95, Math.min(0.95, y)); D[k + 2] = 255 * Math.min(1, 0.25 + h); D[k + 3] = 255 * h;
    }
  }
  const t = new THREE.DataTexture(D, N * 2, N); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

const STRIDE = 19;
/** A ring of particles in one draw call. The oldest one makes room for the newest. */
class Pool {
  constructor(max, src, uniforms, opt) {
    this.max = this.limit = max; this.i = 0; this.end = -1; this.lo = max; this.hi = -1; const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new Float32Array(max * STRIDE).fill(-1e3); this.b = new THREE.InstancedInterleavedBuffer(this.a, STRIDE).setUsage(THREE.DynamicDrawUsage);
    [['iP', 4, 0], ['iV', 4, 4], ['iS', 4, 8], ['iC', 4, 12], ['iG', 3, 16]].forEach(([n, k, o]) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.b, k, o)));
    const m = new THREE.ShaderMaterial({ vertexShader: src.vs, fragmentShader: src.fs, uniforms, ...opt }); m.userData.grass = true;       // grass: lets sunlight.js give it the shadows of the track
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  /** Next free place in the array. */
  take(until) { const i = this.i = (this.i + 1) % this.limit; if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i; if (until > this.end) this.end = until; return i * STRIDE; }
  flush(now) {
    this.mesh.visible = now < this.end; if (this.hi < 0) return; this.mesh.geometry.instanceCount = this.limit; this.b.clearUpdateRanges(); this.b.addUpdateRange(this.lo * STRIDE, (this.hi - this.lo + 1) * STRIDE); this.b.needsUpdate = true; this.lo = this.max; this.hi = -1;
  }
  clear() { this.a.fill(-1e3); this.end = -1; this.lo = 0; this.hi = this.max - 1; }
}
const r = Math.random, rr = (a, b) => a + (b - a) * Math.random(), wet = [0, 0], N3 = [0, 1, 0], G3 = [0, 0, 0], P3 = new THREE.Vector3(), Q = new THREE.Quaternion();
/** Whole number of particles for a rate that is rarely whole. */
const some = (n) => Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);

export class Particles {
  constructor(scene) {
    this.t = 0; this.level = 1; this.rate = 1; this.tones = SURFACES.map(() => [0.4, 0.3, 0.2]); this.mud = [0.1, 0.07, 0.05]; this.shift = 1; this.gas = 0; this.fog = scene.fog;
    this.u = { uT: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uWind: { value: new THREE.Vector3(...FX.wind) }, tP: { value: puffTexture() }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 2 } };
    this.puffs = new Pool(FX.pools.puffs[2], PUFF, this.u, { transparent: true, depthWrite: false }); this.bits = new Pool(FX.pools.bits[2], BIT, this.u, {}); this.puffs.mesh.renderOrder = 11; this.root = new THREE.Group(); this.root.add(this.puffs.mesh, this.bits.mesh); scene.add(this.root);
    // tyre marks
    const dyn = (a, k) => new THREE.BufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage);
    const M = this.M = 420; this.mi = 0; this.mp = new Float32Array(M * 18); this.ma = new Float32Array(M * 6);
    const mg = this.mg = new THREE.BufferGeometry(); mg.setAttribute('position', dyn(this.mp, 3)); mg.setAttribute('al', dyn(this.ma, 1));
    this.marks = new THREE.Mesh(mg, new THREE.ShaderMaterial({ uniforms: HDR, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'attribute float al; varying float a; void main(){ a = al; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float a; uniform float uHdr; void main(){ vec3 c = vec3(0.10, 0.055, 0.03); gl_FragColor = uHdr > 0.5 ? vec4(c * c, 1.0 - pow(1.0 - a, 2.0)) : vec4(c, a); }' }));
    this.marks.frustumCulled = false; scene.add(this.marks); this.last = [null, null]; this.enableMarks = true;
  }
  /** level: 0 off, 1 light, 2 full (FX.levels). quality: 0..2 */
  set(level, quality) { this.level = FX.levels[level]; this.rate = this.level * FX.rate[quality]; for (const k of ['puffs', 'bits']) { this[k].limit = FX.pools[k][quality]; this[k].i = 0; } this.clear(); }
  /** Takes over the light and the colours of the ground of a track. */
  light(env) {
    const U = this.u, P = env.pal; U.uSun.value.copy(env.sunDir); U.uSunC.value.copy(env.sun.color).multiplyScalar(env.sun.intensity); U.uSky.value.copy(env.hemi.color).multiplyScalar(env.hemi.intensity); U.uLow.value.copy(env.hemi.groundColor).multiplyScalar(env.hemi.intensity); this.fog = env.scene.fog;
    this.tones = [P.dirt, P.loose, P.dirt.map((v, i) => v * 0.6 + P.grass[0][i] * 0.4), P.sand]; this.mud = P.dirt.map((v) => v * 0.42);
  }
  clear() { this.puffs.clear(); this.bits.clear(); this.t = 0; this.ma.fill(0); this.last = [null, null]; this.mg.attributes.al.needsUpdate = true; }
  /** The ground below a new particle, as a slope: [height, rise along x, rise along z]. */
  slope(T, x, z) { G3[0] = T.normal(x, z, N3); G3[1] = -N3[0] / N3[1]; G3[2] = -N3[2] / N3[1]; }
  puff(x, y, z, vx, vy, vz, life, size, grow, c, bright, alpha) {
    const a = this.puffs.a, o = this.puffs.take(this.t + life); a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = this.t; a[o + 4] = vx; a[o + 5] = vy; a[o + 6] = vz; a[o + 7] = life; a[o + 8] = size; a[o + 9] = grow; a[o + 10] = r(); a[o + 11] = 0;
    for (let q = 0; q < 3; q++) { a[o + 12 + q] = c[q] * bright + (1 - bright) * 0.62; a[o + 16 + q] = G3[q]; } a[o + 15] = alpha;
  }
  /** kind 0 = clump, which stays where it lands for a while; 1 = drop of water. */
  bit(T, kind, x, y, z, vx, vy, vz, size, c, shine) {
    const s = G3[1] * vx + G3[2] * vz, h = Math.max(0, y - G3[0]); let land = (vy - s + Math.sqrt((vy - s) ** 2 + 19.62 * h)) / 9.81; land = Math.max(0.05, land);
    const miss = (t) => y + vy * t - 4.905 * t * t - T.height(x + vx * t, z + vz * t);
    if (Math.abs(miss(land)) > 0.08) { let t = 0.06; while (t < 2.5 && miss(t) > 0) t += 0.07; land = t; }        // the ground is not an even slope here: look for the spot
    const life = kind ? land : land + rr(...FX.stay), a = this.bits.a, o = this.bits.take(this.t + life); a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = this.t; a[o + 4] = vx; a[o + 5] = vy; a[o + 6] = vz; a[o + 7] = life + 0.001; a[o + 8] = size; a[o + 9] = land; a[o + 10] = r(); a[o + 11] = kind;
    const k = rr(0.7, 1.25); for (let q = 0; q < 3; q++) { a[o + 12 + q] = c[q] * k; a[o + 16 + q] = G3[q]; } a[o + 15] = shine;
  }
  emit(bike, dt, pipe) {
    const T = bike.terrain, V = bike.vel, sp = bike.speed, gas = bike.engine.dead ? 0 : bike.engine.throttle;
    for (const [w, idx] of [[bike.rear, 1], [bike.front, 0]]) {
      if (!w.contact) { this.last[idx] = null; continue; } const p = w.point; wetAt(T, p[0], p[2], wet);
      const inSea = T.sea !== undefined && p[1] < T.sea + 0.02, pool = !inSea && wet[1] > 0.4;
      if (!(inSea || pool)) this.mark(idx, w, bike); else this.last[idx] = null; if (!this.level) continue;
      this.slope(T, p[0], p[2]); const back = r() * dt, x = p[0] - V[0] * back, z = p[2] - V[2] * back;
      if (inSea) { if (sp > 1.5) this.splash(T, idx, w, x, T.sea, z, V, Math.min(1, sp / 14), dt, FX.foam, 1); continue; }
      if (pool && sp > 1.5) this.splash(T, idx, w, x, p[1], z, V, Math.min(1, sp / 14), dt, FX.murk, 0.6);
      const S = SURFACES[w.surf], c = this.tones[w.surf], slip = w.slipV, load = Math.min(1.5, w.N / 900), dry = 1 - Math.min(1, wet[0] * 1.6), side = V[0] * w.sv[0] + V[2] * w.sv[2];
      // dust: a low trail behind both wheels, and thick puffs where the tyre digs in
      if (dry > 0.05) {
        let n = some(FX.trail * Math.min(1, sp / 13) * (0.55 + 0.6 * gas) * S.dust * load * dry * (idx ? 1 : 0.35) * this.rate * dt);
        while (n--) { const q = r() * dt; this.puff(p[0] - V[0] * q + rr(-0.12, 0.12), p[1] + 0.06, p[2] - V[2] * q + rr(-0.12, 0.12), V[0] * 0.16 + rr(-0.7, 0.7), rr(0.2, 0.9), V[2] * 0.16 + rr(-0.7, 0.7), rr(1.1, 2.4), 0.35, rr(1.2, 2.3), c, 0.80, FX.thick * 0.75 * Math.min(1.1, 0.3 + 0.7 * S.dust)); }
        n = some(FX.dig * Math.min(1, slip / 5) * S.dust * load * dry * (idx ? 1 : 0.5) * this.rate * dt);
        while (n--) this.puff(x + rr(-0.1, 0.1), p[1] + 0.08, z + rr(-0.1, 0.1), V[0] * 0.25 - w.t[0] * slip * rr(0.2, 0.7) + w.sv[0] * side * 0.4, rr(0.4, 1.7), V[2] * 0.25 - w.t[2] * slip * rr(0.2, 0.7) + w.sv[2] * side * 0.4, rr(0.8, 1.7), 0.30, rr(1.0, 1.9), c, 0.85, FX.thick * Math.min(1.1, 0.3 + 0.7 * S.dust));
      }
      // roost: the knobs throw dirt back and up in a fan; a sideways slide throws it outwards
      const dig = idx ? Math.max(Math.min(1, slip / 6), 0.45 * gas * Math.min(1, sp / 5)) : Math.min(1, Math.max(0, slip - 2) / 8) * 0.4; if (dig < 0.08) continue;
      const m = wet[0] > 0.3 ? 1 : 0, tread = Math.max(5, Math.min(13, w.spin * 0.33)) * 0.62; let n = some(FX.roost * S.clods * (1 + 0.5 * m) * dig * load * this.rate * dt);
      while (n--) {
        const up = rr(0.18, 0.95), out = (r() + r() - 1) * 1.6, k = tread * rr(0.45, 1.05) * dig ** 0.5, big = r() ** 3; 
        this.bit(T, 0, x + rr(-0.05, 0.05), p[1] + 0.05, z + rr(-0.05, 0.05), V[0] * 0.75 - w.t[0] * k * (1.15 - up * 0.6) + w.sv[0] * (out + side * 0.5), V[1] * 0.3 + k * up * 0.8 + 0.3, V[2] * 0.75 - w.t[2] * k * (1.15 - up * 0.6) + w.sv[2] * (out + side * 0.5), (0.014 + big * (m ? 0.095 : 0.060)) * S.grain, m ? this.mud : c, m ? 0.8 : 0);
      }
    }
    if (this.level && pipe) this.smoke(bike, dt, pipe);
  }
  /** Two sheets of water pushed aside by the tyre, and a little mist. */
  splash(T, idx, w, x, y, z, V, v, dt, tone, mist) {
    let n = some(FX.splash * v * v * (idx ? 1 : 0.8) * this.rate * dt); while (n--) { const sd = r() < 0.5 ? -1 : 1, out = rr(0.8, 3.6) * v * sd, f = rr(0.35, 0.8); this.bit(T, 1, x, y + 0.03, z, V[0] * f + w.sv[0] * out, rr(1.0, 4.4) * v, V[2] * f + w.sv[2] * out, 0.005 + r() ** 3 * 0.020, tone, 1); }
    n = some(FX.splash * 0.15 * v * v * mist * this.rate * dt); while (n--) { const sd = r() < 0.5 ? -1 : 1; this.puff(x, y + 0.12, z, V[0] * 0.55 + w.sv[0] * sd * 1.6 * v, 1.3 * v, V[2] * 0.55 + w.sv[2] * sd * 1.6 * v, rr(0.35, 0.75), 0.22, rr(0.6, 1.2), tone, 1, 0.50); }
  }
  /** Thin exhaust haze: a puff when the gas is opened or a gear goes in, a wisp when ticking over. */
  smoke(bike, dt, pipe) {
    const e = bike.engine, g = bike.gearbox.gear, gas = e.dead ? 0 : e.throttle, S = FX.smoke; if (e.dead) return; this.puffing = Math.max(0, (this.puffing || 0) - dt); if (gas - this.gas > 0.35 || g !== this.shift) this.puffing = S.puff; this.shift = g; this.gas += (gas - this.gas) * Math.min(1, dt * 5);
    let n = some((S.idle * Math.max(0, 1 - bike.speed / 5) + S.gas * gas + (this.puffing > 0 ? S.burst * (0.3 + gas) : 0)) * this.rate * dt); if (!n) return;
    const q = bike.q; Q.set(q[0], q[1], q[2], q[3]); P3.set(pipe[0] - B.chassisCoM[0], pipe[1] - B.chassisCoM[1], pipe[2]).applyQuaternion(Q); const x = bike.pos[0] + P3.x, y = bike.pos[1] + P3.y, z = bike.pos[2] + P3.z; P3.set(-1, 0.18, 0.1).applyQuaternion(Q); this.slope(bike.terrain, x, z);
    while (n--) { const b = r() * dt, k = rr(1.5, 3.5) * (0.4 + gas); this.puff(x - bike.vel[0] * b, y - bike.vel[1] * b, z - bike.vel[2] * b, bike.vel[0] * 0.8 + P3.x * k, bike.vel[1] * 0.6 + P3.y * k + 0.1, bike.vel[2] * 0.8 + P3.z * k, rr(0.5, 1.1), 0.07, rr(0.35, 0.7), S.tone, 1, S.alpha * (this.puffing > 0 ? 1.6 : 1)); }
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
  /** A landing or a crash: dust rolls out in a ring and clumps jump up; in the wet, mud and water. v = how hard, k = how much. */
  burst(T, p, v, surf, k = 1, vel = null) {
    if (!this.level) return; wetAt(T, p[0], p[2], wet); this.slope(T, p[0], p[2]); const S = SURFACES[surf], c = this.tones[surf], dry = 1 - Math.min(1, wet[0] * 1.6), F = FX.burst, q = Math.min(1, v / 7) * k * this.rate, vx = vel ? vel[0] : 0, vz = vel ? vel[2] : 0, y = G3[0], pool = wet[1] > 0.4, sea = T.sea !== undefined && y < T.sea;
    let n = some(F.dust * q * S.dust * dry * (sea ? 0 : 1)); while (n--) { const a = r() * 6.283, s = v * rr(0.25, 0.75); this.puff(p[0] + Math.cos(a) * 0.2, y + 0.1, p[2] + Math.sin(a) * 0.2, Math.cos(a) * s + vx * 0.35, rr(0.3, 0.5 + v * 0.2), Math.sin(a) * s + vz * 0.35, rr(1.0, 2.0), 0.4, rr(1.4, 2.6), c, 0.85, FX.thick); }
    n = some(F.clods * q * S.clods * (sea ? 0 : 1)); while (n--) { const a = r() * 6.283, s = v * rr(0.15, 0.55); this.bit(T, 0, p[0], y + 0.05, p[2], Math.cos(a) * s + vx * 0.5, rr(0.8, 0.8 + v * 0.45), Math.sin(a) * s + vz * 0.5, (0.014 + r() ** 3 * 0.06) * S.grain, wet[0] > 0.3 ? this.mud : c, wet[0] > 0.3 ? 0.8 : 0); }
    if (pool || sea) { n = some(F.water * q); while (n--) { const a = r() * 6.283, s = v * rr(0.2, 0.7); this.bit(T, 1, p[0], (sea ? T.sea : y) + 0.05, p[2], Math.cos(a) * s + vx * 0.5, rr(1, 1.5 + v * 0.5), Math.sin(a) * s + vz * 0.5, 0.006 + r() ** 3 * 0.024, sea ? FX.foam : FX.murk, 1); } }
  }
  /** The rider slides over the ground after a crash. */
  drag(T, x, y, z, vx, vz, dt) { const v = Math.hypot(vx, vz); if (!this.level || v < 1.5 || y - T.height(x, z) > 0.45) return; if (r() < FX.slide * v * this.rate * dt) this.burst(T, [x, y, z], Math.min(5, v * 0.6), T.surface(x, z), 0.12, [vx * 0.6, 0, vz * 0.6]); }
  update(dt) {
    this.t += dt; const U = this.u, f = this.fog; U.uT.value = this.t; if (f) { U.fogColor.value.copy(f.color); U.fogNear.value = f.near; U.fogFar.value = f.far; }
    this.puffs.flush(this.t); this.bits.flush(this.t);
  }
}
