import { mergeGeometries } from '../../vendor/BufferGeometryUtils.js';
import { View, Woods } from './thicket.js';
import { THREE, Builder, rod, box, loft, at, canvasTexture } from './geo.js';
import { noise, offshore, ridge } from '../track/trackGenerator.js';
import { LIVERY as C } from './motorcycleModel.js';
import { dress } from './scenery.js';
import { stadium } from './stadium.js';
import { MOODS } from './moods.js';
import { finished } from './glow.js';
import { setWater, wetMap } from './wetness.js';
import { dressGround, TEX, boxMaterial, cutouts, groundMaterial, setSharpness } from './assets.js';

const CH = 40;                                   // cells per terrain chunk
const rand = (s) => () => ((s = Math.imul(s, 48271) % 2147483647) + 2147483647) % 2147483647 / 2147483647;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const SUN = new THREE.Vector3(0.52, 0.62, 0.42).normalize();     // where the light comes from; changes with the track

/** Only the points of a tile that a coarser index still uses. */
function thin(g, index) {
  const at = new Map(), I = Array.from(index.array, (i) => { if (!at.has(i)) at.set(i, at.size); return at.get(i); }), out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) { const k = a.itemSize, A = new a.array.constructor(at.size * k); for (const [i, j] of at) for (let e = 0; e < k; e++) A[j * k + e] = a.array[i * k + e]; out.setAttribute(name, new THREE.BufferAttribute(A, k, a.normalized)); } out.setIndex(I); return out;
}

export class Environment {
  constructor(scene) { this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); this.chunks = []; this.slabs = []; this.sky(); }

  sky() {
    const s = this.scene; s.fog = new THREE.Fog(0xc6d3de, 90, 520);
    this.hemi = new THREE.HemisphereLight(0xbfdcff, 0x8a6a4a, 0.95); s.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffedcc, 3.5); this.sun.position.copy(SUN).multiplyScalar(40); s.add(this.sun, this.sun.target);
    // sky photograph: from the zenith to just below the horizon
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24, 0, Math.PI * 2, 0, Math.PI * 1088 / 2048), new THREE.MeshBasicMaterial({ map: TEX.sky, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
    // the sky goes last, behind everything: only the pixels nothing else covers are painted
    this.dome.material.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = gl_Position.w * 0.999999;'); }; finished(this.dome.material); this.dome.renderOrder = 10; this.dome.frustumCulled = false; s.add(this.dome);
  }

  /** Sky, light and haze for a kind of track. */
  mood(name) {
    const m = this.now = MOODS[name] || MOODS.day; this.moodName = MOODS[name] ? name : 'day'; SUN.set(...m.dir).normalize(); const u = m.u * 2 * Math.PI, d = this.dome;
    d.material.map = TEX[m.sky] || TEX.sky; d.material.color.set(m.tint ?? 0xffffff); d.rotation.y = Math.atan2(Math.sin(u), -Math.cos(u)) - Math.atan2(SUN.z, SUN.x);      // the sun of the picture stands where the light comes from
    this.sun.color.set(m.sun[0]); this.sun.intensity = m.sun[1]; this.hemi.color.set(m.hemi[0]); this.hemi.groundColor.set(m.hemi[1]); this.hemi.intensity = m.hemi[2];
    const f = this.scene.fog; f.color.set(m.fog[0]); f.near = m.fog[1]; f.far = m.fog[2]; this.cut = m.cut ?? 0xffffff;
  }

  /** Build everything for a track. */
  load(track, quality) {
    this.dispose(); this.mood(track.def.theme); this.track = track; const T = track.terrain; this.shade = [];
    this.stone = hex(track.def.look?.rock || 0x8f8a84); this.pal = { ...PAL }; for (const [k, v] of Object.entries(track.def.look || {})) if (k in PAL) this.pal[k] = Array.isArray(v) ? v.map(hex) : hex(v);
    this.rise = null; if (track.kind === 'circuit') {
      const L = track.line; this.rise = new Float32Array(L.n); this.lip = new Uint8Array(L.n);
      for (let i = 0; i < L.n; i++) this.rise[i] = (track.featureAt((i + 0.5) * L.ds) - track.featureAt((i - 0.5) * L.ds)) / L.ds;
      for (const f of track.features) if (['table', 'double', 'triple'].includes(f.type)) this.lip[Math.round((f.s0 + f.up) / L.ds) % L.n] = 1;
    }
    this.natural = !!track.def.theme; this.time ||= { value: 0 }; this.sunDir = SUN; this.terrainMat ||= groundMaterial(); this.farMat ||= groundMaterial(true); for (const m of [this.terrainMat, this.farMat]) dressGround(m, track.def.look, track.def.theme); this.thickets = []; this.look = new View(); this.lookWide = new View();
    const free = this.plan(track);
    this.terrain(track); this.apron(T); this.hills(T);
    this.trees(free.trees); this.grass(free.grass); this.props(track); if (track.def.arena) stadium(this, track); else if (this.natural) dress(this, track);
    this.setQuality(quality); delete this.group.updateMatrixWorld; this.group.updateMatrixWorld(true); this.group.updateMatrixWorld = () => {};      // nothing in here moves by itself: no need to work out its place again every frame
  }
  dispose() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material && o.material !== this.terrainMat && o.material !== this.farMat) { if (!Object.values(TEX).includes(o.material.map)) o.material.map?.dispose(); o.material.dispose(); } });
    this.group.clear(); this.chunks = []; this.slabs = []; this.flags = []; this.grassMesh = this.crowd = this.led = null;
  }

  /** Where vegetation goes; trees also darken the ground below them (cheap baked shade). */
  plan(track) {
    const T = track.terrain, r = rand(1234), trees = [], grass = [], clear = track.kind === 'training' ? 9 : 7.5;
    const ed = (x, z) => T.edge[T.index(x, z)], { theme, land, look } = track.def, n3 = [0, 1, 0], kind = theme === 'mountain' ? 0 : theme === 'forest' ? 0 : theme === 'beach' ? 2 : theme === 'canyon' ? 3 : -1;
    if (track.def.arena) { this.trunks = []; return { trees, grass }; }
    const grows = (x, z, tree) => { if (!theme || theme === 'forest') return true; const h = T.normal(x, z, n3); return n3[1] > (tree ? 0.8 : 0.86) && (theme === 'canyon' ? true : theme === 'beach' ? offshore(land, x, z) < (tree ? -26 : -18) && h > 1.4 : h < look.snow - (tree ? 20 : 9) + 7 * noise(x / 15, z / 15)); };
    for (let i = 0; i < 9000 && trees.length < (theme === 'forest' ? 620 : theme === 'canyon' ? 150 : theme === 'mountain' ? 520 : 330); i++) {
      const x = T.x0 + r() * (T.x1 - T.x0), z = T.z0 + r() * (T.z1 - T.z0); if (!T.inside(x, z, 5)) continue;
      const e = ed(x, z); if (e < clear) continue;
      if (noise(x / 24 + 3, z / 24) < (theme === 'forest' ? -0.35 : 0.10) - 0.5 * smooth(20, 90, e) || trees.some((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 < 14) || !grows(x, z, true) || (theme && theme !== 'forest' && r() < 0.35)) continue;
      const s = 0.75 + r() * 0.7; trees.push([x, z, s, r() * 6.3, kind >= 0 ? kind : r() < 0.55 ? 0 : 1]); this.shade.push([x + 0.9 * SUN.x * -3, z - 0.9 * SUN.z * 3, 3.4 * s]);
    }
    for (let i = 0; i < (theme === 'mountain' ? 260000 : 140000) && grass.length < (theme === 'mountain' ? 26000 : 19000); i++) {
      const x = T.x0 + r() * (T.x1 - T.x0), z = T.z0 + r() * (T.z1 - T.z0), e = ed(x, z);
      if (e < 0.7 || e > 30 || r() > Math.max(0.16, 1.3 - e / 13) || noise(x / 6, z / 6) < (theme === 'beach' ? 0.22 : theme === 'canyon' ? 0.72 : theme === 'forest' ? 0.05 : -0.25) - 0.3 * r() || !grows(x, z)) continue; grass.push([x, z, 0.6 + r() * 0.8, r() * 6.3]);
    }
    this.trunks = trees.map((t) => ({ x: t[0], z: t[1], r: 0.22 * t[2] + 0.08, h: 6 }));
    return { trees, grass };
  }

  colorAt(track, k, x, z, slope, out) {
    const T = track.terrain, e = T.edge[k], n1 = noise(x / 7, z / 7), n2 = noise(x / 1.7 + 40, z / 1.7), sf = T.surf[k];
    const mix = (a, b, t) => { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; };
    const P = this.pal, G = P.grass, D = sf === 3 ? P.sand : sf === 1 && e < -1.3 ? P.loose : P.dirt;
    const big = noise(x / 30, z / 30);
    mix(G[0], G[1], 0.5 + 0.5 * n1); const g = [out[0], out[1], out[2]]; mix(g, G[2], Math.max(0, big) * 0.6); g[0] = out[0]; g[1] = out[1]; g[2] = out[2];
    let d = [0, 0, 0]; const dk = 1 + 0.10 * n1 + 0.10 * n2; for (let i = 0; i < 3; i++) d[i] = D[i] * dk;
    if (T.s[k] >= 0 && e < 0.5 && sf !== 2) {        // polished racing line and darker faces
      const lat = Math.abs(T.lat[k]); const line = 1 - smooth(0.6, 2.4, lat + 0.5 * n1); for (let i = 0; i < 3; i++) d[i] *= 1 - 0.13 * line;
      const rough = smooth(-1.6, -0.2, e); for (let i = 0; i < 3; i++) d[i] *= 1 + 0.16 * rough;
    }
    if (this.rise && T.s[k] >= 0) {                  // take-off faces darker, landings lighter, chalk on the big lips
      const i = Math.round(T.s[k] / track.line.ds) % track.line.n, r = this.rise[i], f = 1 - Math.max(-0.16, Math.min(0.40, r * 1.15)); for (let q = 0; q < 3; q++) d[q] *= f;
      if (this.lip[i] && e < -0.4) for (let q = 0; q < 3; q++) d[q] = d[q] * 0.45 + 0.55;
    }
    if (T.rough?.[k] && e < 0) { const s = 0.45 * smooth(0.02, 0.10, T.rough[k]); for (let q = 0; q < 3; q++) d[q] += (this.stone[q] - d[q]) * s; }
    d = d.map((v) => v * (1 - Math.min(0.30, slope * 0.55)));
    const t = smooth(0.1, 1.7, e + 0.7 * n2 + 0.35 * n1); out[0] = d[0] + (g[0] - d[0]) * t; out[1] = d[1] + (g[1] - d[1]) * t; out[2] = d[2] + (g[2] - d[2]) * t; return t;
  }

  terrain(track) {
    const wet = wetMap(track), T = track.terrain, c = T.cell, nx = Math.floor((T.nx - 1) / CH), nz = Math.floor((T.nz - 1) / CH), n3 = new Float64Array(3), col = [0, 0, 0];
    const start = track.kind === 'circuit' ? track.finish : -1;
    const blocks = {}, slabs = {}, grids = {};                         // shared indices and uvs per resolution
    const grid = (step) => grids[step] ||= (() => {
      const m = CH / step, w = m + 1, idx = (lod) => {
        const I = []; const v = (i, j) => j * w + i;
        for (let j = 0; j < m; j += lod) for (let i = 0; i < m; i += lod) { const a = v(i, j), b = v(i + lod, j), d = v(i, j + lod), e = v(i + lod, j + lod); if (((i / lod) + (j / lod)) & 1) I.push(a, d, b, b, d, e); else I.push(a, d, e, a, e, b); }
        const ring = []; for (let i = 0; i < m; i++) ring.push([i, 0]); for (let j = 0; j < m; j++) ring.push([m, j]); for (let i = m; i > 0; i--) ring.push([i, m]); for (let j = m; j > 0; j--) ring.push([0, j]);
        for (let k = 0; k < ring.length; k += lod) { const p = ring[k], q = ring[(k + lod) % ring.length], a = v(...p), b = v(...q), s = w * w; I.push(a, b, s + k, b, s + (k + lod) % ring.length, s + k); }
        return new THREE.BufferAttribute(new Uint16Array(I), 1);
      };
      const ring = []; for (let i = 0; i < m; i++) ring.push([i, 0]); for (let j = 0; j < m; j++) ring.push([m, j]); for (let i = m; i > 0; i--) ring.push([i, m]); for (let j = m; j > 0; j--) ring.push([0, j]);
      const uv = []; for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) uv.push(i / m * 6, j / m * 6); for (const [i, j] of ring) uv.push(i / m * 6, j / m * 6);
      return { m, w, ring, uv: new THREE.BufferAttribute(new Float32Array(uv), 2), lods: (step < 1 ? [1, 2, 4, 8] : [1, 1, 2, 4]).map(idx) };
    })();
    for (let J = 0; J < nz; J++) for (let I = 0; I < nx; I++) {
      let near = 99; for (let j = 0; j <= CH; j += 4) for (let i = 0; i <= CH; i += 4) near = Math.min(near, T.edge[(J * CH + j) * T.nx + I * CH + i]);
      const step = near < 1.5 ? T.fine ? 0.5 : 1 : 4, q = grid(step), w = q.w, cnt = w * w + q.ring.length;
      const P = new Float32Array(cnt * 3), N = new Int8Array(cnt * 4), K = new Uint8Array(cnt * 4), W = new Float32Array(cnt * 2), D = new Uint8Array(cnt * 4), ox = T.x0 + I * CH * c, oz = T.z0 + J * CH * c;
      const local = this.shade.filter((s) => s[0] > ox - 5 && s[0] < ox + 21 && s[1] > oz - 5 && s[1] < oz + 21);
      const put = (v, i, j, drop) => {
        if (step < 1 && (i & 1 || j & 1)) return between(v, i, j, drop);
        const x = ox + i * step * c, z = oz + j * step * c, h = T.normal(x, z, n3), k = (J * CH + j * step) * T.nx + I * CH + i * step; D[v * 4 + 2] = Math.min(255, Math.max(0, 128 + T.worn(x, z) * 300)); D[v * 4 + 3] = 255;
        P[v * 3] = x - ox; P[v * 3 + 1] = h - drop; P[v * 3 + 2] = z - oz; N[v * 4] = n3[0] * 127; N[v * 4 + 1] = n3[1] * 127; N[v * 4 + 2] = n3[2] * 127;
        W[v * 2] = T.s[k] >= 0 ? T.lat[k] : 99; W[v * 2 + 1] = Math.max(0, T.s[k]); D[v * 4] = wet[k * 2]; D[v * 4 + 1] = wet[k * 2 + 1];
        const grassy = this.colorAt(track, k, x, z, 1 - n3[1], col);
        let sh = 1; for (const s of local) { const d = Math.hypot(x - s[0], z - s[1]) / s[2]; if (d < 1) sh = Math.min(sh, 0.76 + 0.24 * smooth(0.55, 1, d)); }
        if (start >= 0 && T.s[k] >= 0 && Math.abs(T.s[k] - start) < 0.8 && T.edge[k] < -0.3) { const chk = (Math.floor(T.s[k] / 0.8 + 50) + Math.floor(T.lat[k] / 0.8 + 50)) & 1; col[0] = col[1] = col[2] = chk ? 0.75 : 0.04; }
        for (let a = 0; a < 3; a++) K[v * 4 + a] = Math.min(255, Math.max(0, col[a] * sh * 255)); K[v * 4 + 3] = grassy * 255;
      };
      // a point between two nodes: its own height and slope, everything else from the nodes beside it
      const between = (v, i, j, drop) => {
        const x = ox + i * step * c, z = oz + j * step * c, h = T.normal(x, z, n3), di = i & 1, dj = j & 1, a = (j - dj) * w + i - di, b = (j + dj) * w + i + di, far = Math.abs(W[a * 2 + 1] - W[b * 2 + 1]) > 3 || Math.abs(W[a * 2] - W[b * 2]) > 3;
        P[v * 3] = x - ox; P[v * 3 + 1] = h - drop; P[v * 3 + 2] = z - oz; N[v * 4] = n3[0] * 127; N[v * 4 + 1] = n3[1] * 127; N[v * 4 + 2] = n3[2] * 127; for (const q of [0, 1]) W[v * 2 + q] = far ? W[a * 2 + q] : (W[a * 2 + q] + W[b * 2 + q]) / 2;
        for (let q = 0; q < 4; q++) K[v * 4 + q] = (K[a * 4 + q] + K[b * 4 + q]) / 2; for (const q of [0, 1]) D[v * 4 + q] = (D[a * 4 + q] + D[b * 4 + q]) / 2; D[v * 4 + 2] = Math.min(255, Math.max(0, 128 + T.worn(x, z) * 300)); D[v * 4 + 3] = 255;
      };
      for (const odd of step < 1 ? [0, 1] : [2]) for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (odd === 2 || ((i | j) & 1) === odd) put(j * w + i, i, j, 0);
      q.ring.forEach(([i, j], k) => put(w * w + k, i, j, 0.35));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(K, 4, true)); g.setAttribute('track', new THREE.BufferAttribute(W, 2)); if (step <= 1) g.setAttribute('wet', new THREE.BufferAttribute(D, 4, true)); g.setIndex(q.lods[0]); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.terrainMat); m.position.set(ox, 0, oz); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); this.group.add(m);
      if (step <= 1) { const t = { m, g, lods: q.lods, x: ox + CH * c / 2, z: oz + CH * c / 2, r: 11, l: 0 }; this.chunks.push(t); (slabs[`${Math.floor(I / 4)},${Math.floor(J / 4)}`] ||= []).push(t); }
      else (blocks[`${Math.floor(I / 3)},${Math.floor(J / 3)}`] ||= []).push(m);
    }
    // the coarse ground away from the track: nine tiles in one, so there are far fewer things to handle per frame
    for (const list of Object.values(blocks)) {
      const parts = list.map((m) => { m.geometry.setIndex(m.geometry.index.clone()); return m.geometry.translate(m.position.x, 0, m.position.z); }), g = mergeGeometries(parts); for (const m of list) { this.group.remove(m); m.geometry.dispose(); }
      g.computeBoundingSphere(); g.computeBoundingBox(); const b = g.boundingSphere, m = new THREE.Mesh(g, this.farMat); m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); this.chunks.push({ m, g, lods: null, x: b.center.x, z: b.center.z, r: Math.hypot(g.boundingBox.max.x - g.boundingBox.min.x, g.boundingBox.max.z - g.boundingBox.min.z) / 2, l: 0 });
    }
    // far away, up to sixteen fine tiles are drawn as one simple slab: a hundred draw calls fewer on winding tracks
    for (const tiles of Object.values(slabs)) {
      if (tiles.length < 2) continue; const g = mergeGeometries(tiles.map((t) => thin(t.g, t.lods[3]).translate(t.m.position.x, 0, t.m.position.z))); g.computeBoundingSphere(); g.computeBoundingBox(); const b = g.boundingBox, m = new THREE.Mesh(g, this.farMat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; this.group.add(m);
      this.slabs.push({ m, tiles, x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, r: Math.hypot(b.max.x - b.min.x, b.max.z - b.min.z) / 2 });
    }
    this.ex = [T.x0, T.z0, T.x0 + nx * CH * c, T.z0 + nz * CH * c];
  }

  /** Ground beyond the height field, so the world has no visible edge. */
  apron(T) {
    const [x0, z0, x1, z1] = this.ex, per = [], D = 6.4;
    for (let x = x0; x < x1 - 0.1; x += D) per.push([x, z0, 0, -1]); for (let z = z0; z < z1 - 0.1; z += D) per.push([x1, z, 1, 0]);
    for (let x = x1; x > x0 + 0.1; x -= D) per.push([x, z1, 0, 1]); for (let z = z1; z > z0 + 0.1; z -= D) per.push([x0, z, -1, 0]);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = this.natural ? [0, 6, 16, 34, 56, 84, 118, 158, 204, 256, 320] : [0, 6, 16, 34, 70, 130, 230], land = this.track.def.land || {}, theme = this.track.def.theme, P = [], K = [], I = [], n = per.length, G = this.pal.grass;
    const rise = (x, z, X, Z, q) => {
      const h0 = T.height(x, z), a = smooth(0, 60, q); if (!theme) return h0 * (1 - a) + a * (5 + 5 * noise(X / 55, Z / 55)) + smooth(60, 230, q) * (10 + 14 * noise(X / 90 + 5, Z / 90));
      if (theme === 'mountain') return h0 * (1 - 0.7 * smooth(0, 140, q)) + a * 4 * noise(X / 40, Z / 40) + smooth(10, 260, q) * 150 * (ridge(X / 150 + 3, Z / 150) - 0.18) + smooth(20, 120, q) * 14 * (ridge(X / 42, Z / 42) - 0.5);
      if (theme === 'canyon') { const v = noise(X / 95 + 3, Z / 95) * 0.5 + 0.5 + 0.10 * noise(X / 24, Z / 24); return h0 * (1 - 0.6 * a) + a * 3 * noise(X / 40, Z / 40) + smooth(14, 40, q) * (24 * smooth(0.46, 0.53, v) + 26 * smooth(0.62, 0.68, v)); }
      if (theme === 'forest') return h0 * (1 - a) + a * (3 + 5 * ridge(X / 48, Z / 48)) + smooth(60, 260, q) * 9 * noise(X / 90 + 5, Z / 90);
      if (theme === 'stadium') return h0;
      const o = offshore(land, X, Z), dry = h0 * (1 - a) + a * (6 + 6 * ridge(X / 40, Z / 40)) + smooth(60, 260, q) * (14 + 16 * noise(X / 90 + 5, Z / 90)); return dry + (Math.max(-5, o < 0 ? -o * 0.05 : -o * 0.06) - dry) * smooth(-34, -6, o);
    };
    for (let r = 0; r < R.length; r++) for (const [x, z] of per) {
      const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz), X = x + dx / l * R[r], Z = z + dz / l * R[r], h = r === 0 ? T.height(x, z) - 0.06 : rise(x, z, X, Z, R[r]);
      P.push(X, h, Z); const t = 0.5 + 0.5 * noise(X / 12, Z / 12); for (let a = 0; a < 3; a++) K.push((G[0][a] + (G[1][a] - G[0][a]) * t) * 0.9); K.push(theme === 'beach' ? smooth(-60, -90, offshore(land, X, Z)) : 1);
    }
    for (let r = 0; r < R.length - 1; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + (i + 1) % n; I.push(a, b, a + n, b, b + n, a + n); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 4)); g.setAttribute('track', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2).fill(99), 2)); g.setIndex(I); g.computeVertexNormals();
    this.group.add(new THREE.Mesh(g, this.farMat)); this.ring = { cx, cz, R, h: rise };
  }
  hills(T) {   // three ridges on the horizon, paler with distance
    if (this.track.def.arena) return; const LOOK = { canyon: [[430, 58, 0xa8583a, 3.4, 0.30, 0.6], [560, 96, 0xa9654d, 3.0, 0.48, 0.6], [720, 150, 0x9c7468, 2.6, 0.62, 0.6]], forest: [[340, 20, 0x3f4a2e, 5, 0.40, 2.4], [440, 34, 0x5a6048, 4, 0.60, 2.0], [600, 52, 0x767a68, 3, 0.76, 1.2]], beach: [[430, 60, 0x4d7a4c, 3, 0.34, 1.4], [560, 120, 0x4f7f74, 4, 0.55, 1.0], [720, 190, 0x5f8ca6, 5, 0.70, 0.8]] };
    const cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2, haze = this.scene.fog.color.clone(), n = 360, c = new THREE.Color(), { theme } = this.track.def, alps = theme === 'mountain', snow = new THREE.Color(0xe9eff6);
    for (const [R, H, col, f, k, rough] of alps ? [[600, 105, 0x59656a, 3.1, 0.42, 3], [700, 165, 0x5f7080, 3.6, 0.58, 3], [800, 235, 0x6d8198, 4.2, 0.70, 3]] : LOOK[theme] || [[430, 44, 0x4f6b4a, 3, 0.42, 1.6], [560, 88, 0x55717a, 4, 0.62, 1.0], [720, 150, 0x6482a0, 5, 0.74, 0.8]]) {
      const P = [], K = [], I = [], base = new THREE.Color(col);
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.2832, x = Math.cos(a), z = Math.sin(a), o = (q) => noise(x * f * q + 7, z * f * q + R);
        const q = 0.42 + 0.55 * o(1) + 0.26 * o(2.1) + 0.13 * o(4.3) + 0.06 * o(9), h = (alps ? 0.42 + 0.34 * o(1) + 0.30 * (1 - Math.abs(o(2.3))) + 0.13 * o(5.1) + 0.07 * o(11) : theme === 'canyon' ? 0.16 + 0.44 * smooth(0.36, 0.42, 0.42 + 0.6 * o(1)) + 0.40 * smooth(0.58, 0.63, 0.42 + 0.6 * o(1) + 0.08 * o(3)) + 0.02 * o(9) : Math.max(0.1, q)) * H * (theme === 'beach' ? smooth(0.02, -0.35, z) : 1) - (theme === 'beach' ? 14 * smooth(-0.35, 0.02, z) : 0) + (o(37) + o(71)) * rough;
        for (const [y, d] of alps ? [[-14, 1], [h * 0.35, 0.55], [h * (0.62 + 0.10 * o(29)), 0.25], [h * (0.80 + 0.08 * o(47)), 0.1], [h, 0]] : [[-14, 1], [h * 0.45, 0.5], [h, 0]]) { P.push(cx + x * R, y, cz + z * R); c.copy(base).multiplyScalar(1 + (alps ? 0.45 * o(31) + 0.25 * o(14) : 0.22 * o(14))).lerp(snow, alps ? 0.85 * smooth(0.60, 0.92, y / H + 0.22 * o(43)) : 0).lerp(haze, k + (1 - k) * d * 0.85); K.push(c.r, c.g, c.b); }
      }
      const w = alps ? 5 : 3; for (let i = 0; i < n; i++) for (let r = 0; r < w - 1; r++) { const a = i * w + r, b = ((i + 1) % n) * w + r; I.push(a, a + 1, b, b, a + 1, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I);
      this.group.add(new THREE.Mesh(g, finished(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false }))));
    }
  }

  instances(builder, list, mats, set, cast = false) {
    const g = builder.build(mats), out = []; const m = new THREE.Matrix4();
    for (const mesh of g.children) { const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length); list.forEach((t, i) => { set(t, m); im.setMatrixAt(i, m); }); im.castShadow = false; im.computeBoundingSphere(); this.group.add(im); out.push(im); }
    return out;
  }
  /** Height anywhere, also on the land around the height field. */
  ground(X, Z) {
    const [x0, z0, x1, z1] = this.ex; if (X > x0 && X < x1 && Z > z0 && Z < z1) return this.track.terrain.height(X, Z);
    const { cx, cz, R, h } = this.ring, dx = X - cx, dz = Z - cz, l = Math.hypot(dx, dz), k = Math.min(Math.abs(dx) < 1e-6 ? 1e9 : (dx > 0 ? x1 - cx : cx - x0) / Math.abs(dx), Math.abs(dz) < 1e-6 ? 1e9 : (dz > 0 ? z1 - cz : cz - z0) / Math.abs(dz));
    const x = cx + dx * k, z = cz + dz * k, r = l * (1 - k); let i = 0; while (i < R.length - 2 && R[i + 1] < r) i++;
    const at = (q) => h(x, z, x + dx / l * q, z + dz / l * q, q), t = Math.min(1, (r - R[i]) / (R[i + 1] - R[i])); return at(R[i]) * (1 - t) + at(R[i + 1]) * t;
  }
  trees(list) {   // photo cut-outs: the solid trees near the track, then woods out to the hills
    this.crowns = []; const r = rand(9), out = [], CELL = { fir: [[0, 9.4], [1, 9.4], [2, 8.4], [3, 7.0]], leaf: [[4, 8.6], [5, 10.5], [6, 13.5], [7, 6.4]], palm: [[0, 9.5], [1, 13], [2, 9.5], [3, 9]], desert: [[0, 7.5], [1, 5.2], [2, 4.6], [2, 3.4]] }, { theme, land, look } = this.track.def;
    const add = (x, z, s, kind, y = this.ground(x, z)) => { const [cell, size] = CELL[kind][Math.floor(r() * 4)]; out.push([x, y - 0.18, z, size * s, cell, r() < 0.5 ? 1 : 0, 0.86 + r() * 0.3]); };
    for (const t of list) { add(t[0], t[1], (theme === 'forest' ? 0.75 : 0.55) + t[2] * 0.42, ['fir', 'leaf', 'palm', 'desert'][t[4]]); const [x, y, z, H] = out[out.length - 1]; if (t[4] !== 3) this.crowns.push({ x, y, z, H }); }      // what gives shade (bounce.js)
    const [x0, z0, x1, z1] = this.ex, T = this.track.terrain;
    if (!this.track.def.arena) for (let i = 0; i < 30000 && out.length < (theme === 'beach' ? 900 : theme === 'canyon' ? 420 : 3600); i++) {
      const x = x0 - 210 + r() * (x1 - x0 + 420), z = z0 - 210 + r() * (z1 - z0 + 420), inside = x > x0 && x < x1 && z > z0 && z < z1;
      if (inside && T.edge[T.index(x, z)] < 98) continue; const n = noise(x / 46 + 9, z / 46); if (n < (theme === 'forest' ? -0.75 : inside ? 0.05 : -0.12)) continue;
      if (theme === 'forest') { add(x, z, 1.15 + r() * 0.75, 'fir'); continue; }
      if (theme === 'canyon') { const y = this.ground(x, z); if (Math.abs(this.ground(x + 3, z) - y) + Math.abs(this.ground(x, z + 3) - y) < 1.6) add(x, z, 0.7 + r() * 0.5, 'desert', y); continue; }
      if (theme) { const y = this.ground(x, z); if (theme === 'beach') { if (offshore(land, x, z) > -40) continue; add(x, z, 0.8 + r() * 0.5, 'palm', y); } else if (y < look.snow - 14 + 12 * n && Math.abs(this.ground(x + 3, z) - y) + Math.abs(this.ground(x, z + 3) - y) < 4) add(x, z, 0.8 + r() * 0.6, 'fir', y); continue; }
      add(x, z, 0.85 + r() * 0.65, noise(x / 60, z / 60 + 4) > -0.05 ? 'fir' : 'leaf');
    }
    const one = { beach: TEX.palms, canyon: TEX.desert }[theme]; this.woods = one ? cutouts(one, out, { cols: 4, rows: 1, sun: SUN, tint: this.cut }) : cutouts(TEX.trees, out, { cols: 4, rows: 2, sun: SUN, tint: this.cut }); this.woods.renderOrder = 2; this.group.add(this.woods); this.forest = new Woods(this.woods);
  }
  grass(list) {
    const T = this.track.terrain, cells = {}; let k = 0;
    for (const t of list) (cells[`${Math.floor(t[0] / 40)},${Math.floor(t[1] / 40)}`] ||= []).push([t[0], T.height(t[0], t[1]) - 0.04, t[1], 1.0 + t[2] * 0.75, k++ % 3, t[3] / 40, 0.8 + 0.35 * t[2]]);
    this.grassCells = Object.entries(cells).map(([c, L]) => { const im = cutouts(TEX.tufts, L, { cols: 1, rows: 3, aspect: 3, cross: true, sun: SUN, tint: this.now.tuft ?? this.cut }), [i, j] = c.split(','); this.group.add(im); return { im, x: (+i + 0.5) * 40, z: (+j + 0.5) * 40 }; });
  }

  props(track) {
    const T = track.terrain, mat = { l: new THREE.MeshLambertMaterial({ vertexColors: true }) }, m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), eul = new THREE.Euler();
    const place = ([x, z, yaw, dy = 0, sc = 1, pitch = 0], m) => m.compose(p.set(x, T.height(x, z) + dy, z), q.setFromEuler(eul.set(0, yaw, pitch, 'YZX')), s.setScalar(sc));
    const banner = canvasTexture(1024, 128, (g) => {
      const cols = ['#06b3a6', '#ff2c78', '#0f1f3d', '#f3f1ea']; for (let i = 0; i < 4; i++) { g.fillStyle = cols[i]; g.fillRect(i * 256, 0, 256, 128); g.fillStyle = i === 3 ? '#0f1f3d' : '#fff'; g.font = 'italic 900 44px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(['PIPPO POPPI', 'STAY PINNED', 'POPPI MX', 'MORE SOIL'][i], i * 256 + 128, 68, 230); }
    });
    const bannerMat = new THREE.MeshLambertMaterial({ map: banner });
    const flags = [], stakes = [], posts = [], rails = [], tyres = [], bales = [], boards = [];
    const flagAt = (x, z, c) => flags.push([x, z, c]);
    if (track.kind === 'circuit') {
      const L = track.line, off = (i, d) => { i = ((i % L.n) + L.n) % L.n; return [L.x[i] - L.tz[i] * d, L.z[i] + L.tx[i] * d, track.heading(i)]; };
      const free = (x, z, d) => T.inside(x, z, 3) && T.edge[T.index(x, z)] > d;
      for (let i = 0; i < L.n; i += 22) for (const sd of [-1, 1]) { const [x, z, h] = off(i, sd * (L.w[i] / 2 + 1.1)); if (!track.def.arena && free(x, z, 0.8)) stakes.push([x, z, h]); }
      for (const f of track.features) if (f.type !== 'bumps') for (const u of [0, f.up || 0]) for (const sd of [-1, 1]) { const i = Math.round((f.s0 + u) / L.ds), [x, z] = off(i, sd * (L.w[i % L.n] / 2 + 1.3)); if (free(x, z, 0.8)) flagAt(x, z, ['table', 'double', 'triple'].includes(f.type) ? 1 : 0); }
      // fences on the outside of the property, banners along straights
      const near = (i) => !this.natural || Math.min(Math.abs(i - track.start), L.n - Math.abs(i - track.start)) < 90;
      for (let i = 0; i < L.n; i += 5) for (const sd of [-1, 1]) {
        if (this.natural) break;
        const d = sd * (L.w[i] / 2 + 5.2), [x, z] = off(i, d), [x2, z2] = off(i + 5, sd * (L.w[(i + 5) % L.n] / 2 + 5.2));
        if (!free(x, z, 4.6) || !free(x2, z2, 4.6) || Math.hypot(x2 - x, z2 - z) > 4) continue;
        const h1 = T.height(x, z), h2 = T.height(x2, z2); posts.push([x, z, 0]);
        for (const y of [0.45, 0.88]) rails.push([x, h1 + y, z, x2, h2 + y, z2]);
      }
      for (let i = 0; i < L.n; i++) if (Math.abs(L.k[i]) < 0.01 && i % 36 === 0 && near(i)) { const sd = (i / 36) % 2 ? 1 : -1, [x, z, h] = off(i, sd * (L.w[i] / 2 + 2.9)); if (free(x, z, 2.4) && free(...off(i + 5, sd * (L.w[i] / 2 + 2.9)), 2.2)) boards.push([x, z, h, (i / 36) % 4]); }
      if (!this.natural) for (const b of track.def.berms) { let c = 0, bd = 1e9; for (let i = 0; i < L.n; i++) { const d = (L.x[i] - b.at[0]) ** 2 + (L.z[i] - b.at[1]) ** 2; if (d < bd) { bd = d; c = i; } } const sd = Math.sign(L.k[c]); for (let k = -5; k <= 5; k++) { const [x, z] = off(c + k * 3, sd * (L.w[c] / 2 + 1.5)); if (free(x, z, 0.9)) for (let y = 0; y < 3; y++) tyres.push([x, z, k, 0.10 + y * 0.2, 1]); } }
      const g = track.start; for (const sd of [-1, 1]) for (let k = 0; k < 9; k++) { const [x, z, h] = off(g - 6 + k * 3, sd * (L.w[g] / 2 + 2.0)); bales.push([x, z, h, 0.22]); if (k % 2) bales.push([x, z, h + 0.1, 0.66]); this.trunks.push({ x, z, r: 0.45, h: 0.8, what: 'Hit the hay bales' }); }
      this.gate(track, off(Math.round(track.finish / L.ds), 0), L.w[g] / 2 + 1.7);
    } else {
      const lab = (x, z, c) => flagAt(x, z, c); for (const r of track.def.ramps) for (const sd of [-1, 1]) lab(r.x + r.up, r.z + sd * (r.w / 2 + 1.6), 1);
      for (let x = 0; x <= 160; x += 10) for (const z of [-7.2, 35.2]) stakes.push([x, z, 0]); for (let x = 20; x <= 150; x += 26) boards.push([x, -9.6, 0, (x / 26 | 0) % 4]);
      for (const x of [110, 113, 116]) for (const z of [-6.8, 6.6]) flagAt(x, z, 0); for (let k = 0; k < 12; k++) for (let y = 0; y < 3; y++) tyres.push([162 + 6.2 * Math.cos(-1.4 + k * 0.255), 14 + 6.2 * Math.sin(-1.4 + k * 0.255), k, 0.1 + y * 0.2, 1]);
    }
    const S = new Builder().add('l', rod([0, 0, 0], [0, 0.95, 0], 0.035, 0.03, 5), 0xff6a1f).add('l', rod([0, 0.62, 0], [0, 0.76, 0], 0.037, 0.036, 5), 0xf5f2ea); this.instances(S, stakes, mat, place);
    const pole = new Builder().add('l', rod([0, 0, 0], [0, 2.7, 0], 0.03, 0.022, 5), 0xe9e6dc); this.instances(pole, flags, mat, ([x, z], m) => place([x, z, 0], m));
    this.flagMesh = this.flagsGeom(flags, T); this.group.add(this.flagMesh);
    const wood = new Builder().add('w', box(0.11, 1.25, 0.11), 0xffffff, at(0, 0.45, 0)); mat.w = boxMaterial(TEX.wood, 0.9, 2.6); mat.s = boxMaterial(TEX.straw, 1.1, 2.4); this.instances(wood, posts, mat, place);
    const A = new THREE.Vector3(), Bv = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
    this.instances(new Builder().add('w', box(1, 0.11, 0.035), 0xf2ece4), rails, mat, ([a, b, c, d, e, f], m) => { A.set(a, b, c); Bv.set(d, e, f).sub(A); const l = Bv.length(); m.compose(p.copy(A).addScaledVector(Bv, 0.5), q.setFromUnitVectors(X, Bv.multiplyScalar(1 / l)), s.set(l, 1, 1)); s.set(1, 1, 1); });
    const ty = new Builder().add('l', new THREE.TorusGeometry(0.24, 0.10, 6, 12).rotateX(Math.PI / 2), 0x26272b); const im = this.instances(ty, tyres, mat, place)[0];
    if (im && tyres.length) { const c = new THREE.Color(); tyres.forEach((t, i) => im.setColorAt(i, c.setHex(((t[2] + Math.round(t[3] * 5)) & 1) ? 0xffffff : [0xff9aa8, 0x9affef][Math.abs(t[2]) % 2]))); }
    this.instances(new Builder().add('s', box(1.05, 0.45, 0.5), 0xffe9b8).add('l', box(0.012, 0.462, 0.512), 0x6e5a34, at(-0.25, 0, 0)).add('l', box(0.012, 0.462, 0.512), 0x6e5a34, at(0.25, 0, 0)), bales, mat, place);
    // banner boards: one merged mesh
    const bp = [], bu = [], bi = [];
    for (const [x, z, h, k] of boards) { const n = 5, len = 5, cx = Math.cos(h), cz = -Math.sin(h), b0 = bp.length / 3; for (let i = 0; i <= n; i++) { const X1 = x + cx * len * i / n, Z1 = z + cz * len * i / n, y = T.height(X1, Z1); bp.push(X1, y + 0.42, Z1, X1, y + 1.32, Z1); bu.push((k + i / n) / 4, 0, (k + i / n) / 4, 1); if (i < n) { const a = b0 + i * 2; bi.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
      const b1 = bp.length / 3; for (let i = 0; i <= n * 2 + 1; i++) { bp.push(bp[(b0 + i) * 3], bp[(b0 + i) * 3 + 1], bp[(b0 + i) * 3 + 2]); bu.push((k + 1 - (i >> 1) / n) / 4, i & 1); } for (let i = 0; i < n; i++) { const a = b1 + i * 2; bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }   // readable from behind too
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2)); bg.setIndex(bi); bg.computeVertexNormals(); this.group.add(new THREE.Mesh(bg, bannerMat)); this.bannerMat = bannerMat;
  }
  flagsGeom(list, T) {
    const P = [], K = [], W = [], c = new THREE.Color();
    for (const [x, z, kind] of list) { const y = T.height(x, z) + 2.68, col = c.setHex(kind ? 0xff2c78 : 0x19c9bb), n = 4; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, h = (t) => 0.55 * (1 - t * 0.35), q = [[a, 0], [b, 0], [a, 1], [b, 0], [b, 1], [a, 1]]; for (const [u, v] of q) { P.push(x + u * 0.95, y - v * h(u) - u * 0.08, z); W.push(u); K.push(col.r, col.g, col.b); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('w', new THREE.Float32BufferAttribute(W, 1)); g.computeVertexNormals();
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); this.time ||= { value: 0 };
    m.onBeforeCompile = (s) => { s.uniforms.t = this.time; s.vertexShader = 'uniform float t; attribute float w;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position; transformed.z += w * 0.16 * sin(t * 6.0 - w * 5.0 + position.x); transformed.y += w * 0.05 * sin(t * 5.0 + position.z);'); };
    return new THREE.Mesh(g, m);
  }
  gate(track, [x, z, h], half) {
    const T = track.terrain, y = T.height(x, z), g = new THREE.Group(), H = 5.0;
    // inflatable arch: one fat tube, in coloured segments with seams
    const W = half, R = 1.5, path = new THREE.CatmullRomCurve3([[-0.8, -W], [H * 0.5, -W], [H + 0.35 - R, -W], [H + 0.1, -W + R * 0.32], [H + 0.35, -W + R], [H + 0.35, 0], [H + 0.35, W - R], [H + 0.1, W - R * 0.32], [H + 0.35 - R, W], [H * 0.5, W], [-0.8, W]].map(([Y, Z]) => new THREE.Vector3(0, Y, Z)), false, 'centripetal');
    const tube = new THREE.TubeGeometry(path, 150, 0.62, 20).toNonIndexed(), P = tube.attributes.position, K = new Float32Array(P.count * 3), c = new THREE.Color();
    for (let i = 0; i < P.count; i++) { const u = Math.floor(i / 120) / 150, side = Math.min(u, 1 - u), left = u < 0.5; c.setHex(side > 0.27 ? C.dark : Math.floor(side / 0.045) % 3 === 2 ? C.white : left ? C.accent : C.main); K.set([c.r, c.g, c.b], i * 3); }
    tube.setAttribute('color', new THREE.BufferAttribute(K, 3)); g.add(new THREE.Mesh(tube, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })));
    const tex = canvasTexture(1024, 96, (c) => { c.fillStyle = '#0f1f3d'; c.fillRect(0, 0, 1024, 96); c.fillStyle = '#fff'; c.font = 'italic 900 80px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('PIPPO POPPI MX', 512, 52, 760); for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) if ((i + j) & 1) { c.fillRect(i * 9, j * 16, 9, 16); c.fillRect(916 + i * 9, j * 16, 9, 16); } });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 - 2.6, 0.95), new THREE.MeshLambertMaterial({ map: tex })); m.position.set(s * 0.64, H + 0.35, 0); m.rotation.y = s * Math.PI / 2; g.add(m); }
    g.position.set(x, y, z); g.rotation.y = h; this.group.add(g);
  }

  /** 0 = dry, 1 = some mud, 2 = after rain */
  setWet(level, q = this.q) { this.wet = level; setWater(this, level, q); }
  /** All ground in full detail, for drawing the shadows of the track. */
  whole() { for (const s of this.slabs) { s.m.visible = false; for (const t of s.tiles) t.m.visible = true; } for (const c of this.chunks) if (c.lods) { c.g.setIndex(c.lods[0]); c.l = 0; } }
  setQuality(q) {
    setSharpness(q);
    for (const m of [this.terrainMat, this.farMat]) if (m) { if (q) m.defines.FINE = 1; else delete m.defines.FINE; m.needsUpdate = true; }
    if (this.track) this.setWet(this.wet ?? 1, q);
    this.q = q; const d = [0, 0.6, 1, 1][q]; if (this.grassCells) for (const c of this.grassCells) { c.im.geometry.instanceCount = Math.floor(c.im.userData.n * d); c.im.visible = c.im.geometry.instanceCount > 0; }
    this.lodD = [[7, 24, 60], [12, 38, 90], [17, 60, 130], [28, 90, 190]][q]; this.grassD = [0, 65, 100, 160][q];
    this.scene.fog.near = (this.now?.fog[1] ?? 90) * [0.67, 1, 1.2, 1.3][q]; if (this.crowd) this.crowd.geometry.instanceCount = Math.floor(this.crowd.userData.n * [0.4, 0.75, 1, 1][q]); this.detail = [0.6, 1, 1.5, 2.5][q]; this.share = [0.45, 0.8, 1, 1][q]; for (const v of [this.look, this.lookWide]) v?.p.setX(1e9);
  }
  update(camera, dt) {
    const cam = camera.position;
    if (this.time) this.time.value += dt; if (this.led) this.led.offset.x = (this.led.offset.x + dt * 0.03) % 1; this.dome.position.copy(cam); this.dome.position.y = 0;
    const [f, a, b] = this.lodD, far = Math.max(b, 88);
    for (const s of this.slabs) { const on = Math.hypot(s.x - cam.x, s.z - cam.z) - s.r > far; if (on !== s.m.visible) { s.m.visible = on; for (const t of s.tiles) t.m.visible = !on; } }
    for (const c of this.chunks) { if (!c.m.visible) continue; const d = Math.hypot(c.x - cam.x, c.z - cam.z) - c.r, l = d < f ? 0 : d < a ? 1 : d < b ? 2 : 3; if (l !== c.l) { c.l = l; if (c.lods) c.g.setIndex(c.lods[l]); } c.m.material = d > 88 ? this.farMat : this.terrainMat; }
    if (this.look?.moved(camera)) for (const t of this.thickets) t.update(camera, this.detail);
    if (this.forest && this.lookWide.moved(camera, 5)) this.forest.update(camera, this.share);
    if (this.q) for (const c of this.grassCells) c.im.visible = Math.hypot(c.x - cam.x, c.z - cam.z) < this.grassD + 28;
  }
}
const UP = new THREE.Vector3(0, 1, 0);
const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };   // linear values for vertex colours
const PAL = { grass: [hex(0x74894a), hex(0x8c9a58), hex(0xaaa36a)], dirt: hex(0xab8a6b), loose: hex(0xb99a79), sand: hex(0xd8c29a) };
