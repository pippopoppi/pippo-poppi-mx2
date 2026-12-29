import { THREE, Builder, rod, box, loft, at, canvasTexture } from './geo.js';
import { noise } from '../track/trackGenerator.js';
import { LIVERY as C } from './motorcycleModel.js';

const CH = 40;                                   // cells per terrain chunk
const rand = (s) => () => ((s = Math.imul(s, 48271) % 2147483647) + 2147483647) % 2147483647 / 2147483647;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const SUN = new THREE.Vector3(0.52, 0.62, 0.42).normalize();
const FOG = 0xc9d9de;

export class Environment {
  constructor(scene) { this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); this.chunks = []; this.sky(); }

  sky() {
    const s = this.scene; s.fog = new THREE.Fog(FOG, 90, 520);
    this.hemi = new THREE.HemisphereLight(0xbfdcff, 0x8a6a4a, 1.25); s.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d2, 2.7); this.sun.position.copy(SUN).multiplyScalar(40); s.add(this.sun, this.sun.target);
    const tex = canvasTexture(1024, 512, (g, w, h) => {
      const G = g.createLinearGradient(0, 0, 0, h); G.addColorStop(0, '#2f78c8'); G.addColorStop(0.30, '#6fb0e6'); G.addColorStop(0.46, '#bfdcea'); G.addColorStop(0.52, '#d7e2e0'); G.addColorStop(1, '#c9d9de'); g.fillStyle = G; g.fillRect(0, 0, w, h);
      const r = rand(77);
      for (let i = 0; i < 46; i++) {           // soft cumulus, flat below
        const x = r() * w, y = h * (0.24 + 0.20 * r()), n = 8 + r() * 12, k = 0.35 + 0.65 * (y / h - 0.2) / 0.24;
        for (let q = 0; q < n; q++) {
          const a = (r() - 0.5) * 130 * (1.3 - k * 0.5), b = -Math.abs(r()) * 15 * (1 - Math.abs(a) / 100), R = (7 + r() * 17) * (1.15 - k * 0.45);
          for (const X of [x + a, x + a - w, x + a + w]) { const q2 = g.createRadialGradient(X, y + b, 0, X, y + b, R); q2.addColorStop(0, 'rgba(255,253,248,0.34)'); q2.addColorStop(1, 'rgba(255,253,248,0)'); g.fillStyle = q2; g.fillRect(X - R, y + b - R, 2 * R, 2 * R); }
        }
      }
    });
    tex.wrapS = THREE.RepeatWrapping;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })); this.dome.renderOrder = -10; this.dome.frustumCulled = false; s.add(this.dome);
  }

  detail() {
    return this._detail ||= (() => {
      const N = 256, t = canvasTexture(N, N, (g) => {
        const im = g.createImageData(N, N), r = rand(5);
        const per = (x, y, f) => { const q = N / f, X = x / q, Y = y / q, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), h = (p, s) => { const n = Math.sin((p % f) * 127.1 + (s % f) * 311.7 + f) * 43758.5; return n - Math.floor(n); }; return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let q = 0.34 * per(x, y, 6) + 0.28 * per(x, y, 17) + 0.22 * per(x, y, 48) + 0.30 * r(); q = 166 + 84 * (q - 0.25) * 1.25; const k = (y * N + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = q; im.data[k + 3] = 255; }
        g.putImageData(im, 0, 0);
      }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
    })();
  }

  /** Build everything for a track. */
  load(track, quality) {
    this.dispose(); this.track = track; const T = track.terrain; this.shade = [];
    this.rise = null; if (track.kind === 'circuit') {
      const L = track.line; this.rise = new Float32Array(L.n); this.lip = new Uint8Array(L.n);
      for (let i = 0; i < L.n; i++) this.rise[i] = (track.featureAt((i + 0.5) * L.ds) - track.featureAt((i - 0.5) * L.ds)) / L.ds;
      for (const f of track.features) if (f.type === 'table' || f.type === 'double') this.lip[Math.round((f.s0 + f.up) / L.ds) % L.n] = 1;
    }
    const free = this.plan(track);
    this.terrain(track); this.apron(T); this.hills(T);
    this.trees(free.trees); this.grass(free.grass); this.props(track);
    this.setQuality(quality);
  }
  dispose() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material && o.material !== this.terrainMat) { o.material.map?.dispose(); o.material.dispose(); } });
    this.group.clear(); this.chunks = []; this.flags = []; this.grassMesh = null;
  }

  /** Where vegetation goes; trees also darken the ground below them (cheap baked shade). */
  plan(track) {
    const T = track.terrain, r = rand(1234), trees = [], grass = [], clear = track.kind === 'training' ? 9 : 7.5;
    const ed = (x, z) => T.edge[T.index(x, z)];
    for (let i = 0; i < 5200 && trees.length < 330; i++) {
      const x = T.x0 + r() * (T.x1 - T.x0), z = T.z0 + r() * (T.z1 - T.z0); if (!T.inside(x, z, 5)) continue;
      const e = ed(x, z); if (e < clear) continue;
      if (noise(x / 24 + 3, z / 24) < 0.10 - 0.5 * smooth(20, 90, e) || trees.some((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 < 14)) continue;
      const s = 0.75 + r() * 0.7; trees.push([x, z, s, r() * 6.3, r() < 0.55 ? 0 : 1]); this.shade.push([x + 0.9 * SUN.x * -3, z - 0.9 * SUN.z * 3, 2.7 * s]);
    }
    for (let i = 0; i < 60000 && grass.length < 7000; i++) {
      const x = T.x0 + r() * (T.x1 - T.x0), z = T.z0 + r() * (T.z1 - T.z0), e = ed(x, z);
      if (e < 0.9 || e > 14 || r() > 1.25 - e / 12 || noise(x / 5, z / 5) < -0.35) continue; grass.push([x, z, 0.6 + r() * 0.8, r() * 6.3]);
    }
    this.trunks = trees.map((t) => ({ x: t[0], z: t[1], r: 0.22 * t[2] + 0.08, h: 6 }));
    return { trees, grass };
  }

  colorAt(track, k, x, z, slope, out) {
    const T = track.terrain, e = T.edge[k], n1 = noise(x / 7, z / 7), n2 = noise(x / 1.7 + 40, z / 1.7), sf = T.surf[k];
    const mix = (a, b, t) => { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; };
    const G = PAL.grass, D = sf === 3 ? PAL.sand : sf === 1 && e < -1.3 ? PAL.loose : PAL.dirt;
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
    d = d.map((v) => v * (1 - Math.min(0.30, slope * 0.55)));
    const t = smooth(0.1, 1.7, e + 0.7 * n2 + 0.35 * n1); out[0] = d[0] + (g[0] - d[0]) * t; out[1] = d[1] + (g[1] - d[1]) * t; out[2] = d[2] + (g[2] - d[2]) * t;
  }

  terrain(track) {
    const T = track.terrain, c = T.cell, nx = Math.floor((T.nx - 1) / CH), nz = Math.floor((T.nz - 1) / CH), n3 = new Float64Array(3), col = [0, 0, 0];
    this.terrainMat ||= new THREE.MeshLambertMaterial({ vertexColors: true, map: this.detail() });
    const start = track.kind === 'circuit' ? track.finish : -1;
    const grids = {};                         // shared indices and uvs per resolution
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
      return { m, w, ring, uv: new THREE.BufferAttribute(new Float32Array(uv), 2), lods: [1, 2, 4].map(idx) };
    })();
    for (let J = 0; J < nz; J++) for (let I = 0; I < nx; I++) {
      let near = 99; for (let j = 0; j <= CH; j += 4) for (let i = 0; i <= CH; i += 4) near = Math.min(near, T.edge[(J * CH + j) * T.nx + I * CH + i]);
      const step = near < 1.5 ? 1 : 4, q = grid(step), w = q.w, cnt = w * w + q.ring.length;
      const P = new Float32Array(cnt * 3), N = new Int8Array(cnt * 4), K = new Uint8Array(cnt * 4), ox = T.x0 + I * CH * c, oz = T.z0 + J * CH * c;
      const local = this.shade.filter((s) => s[0] > ox - 5 && s[0] < ox + 21 && s[1] > oz - 5 && s[1] < oz + 21);
      const put = (v, i, j, drop) => {
        const x = ox + i * step * c, z = oz + j * step * c, h = T.normal(x, z, n3), k = (J * CH + j * step) * T.nx + I * CH + i * step;
        P[v * 3] = x - ox; P[v * 3 + 1] = h - drop; P[v * 3 + 2] = z - oz; N[v * 4] = n3[0] * 127; N[v * 4 + 1] = n3[1] * 127; N[v * 4 + 2] = n3[2] * 127;
        this.colorAt(track, k, x, z, 1 - n3[1], col);
        let sh = 1; for (const s of local) { const d = Math.hypot(x - s[0], z - s[1]) / s[2]; if (d < 1) sh = Math.min(sh, 0.62 + 0.38 * smooth(0.55, 1, d)); }
        if (start >= 0 && T.s[k] >= 0 && Math.abs(T.s[k] - start) < 0.8 && T.edge[k] < -0.3) { const chk = (Math.floor(T.s[k] / 0.8 + 50) + Math.floor(T.lat[k] / 0.8 + 50)) & 1; col[0] = col[1] = col[2] = chk ? 0.75 : 0.04; }
        for (let a = 0; a < 3; a++) K[v * 4 + a] = Math.min(255, Math.max(0, col[a] * sh * 255)); K[v * 4 + 3] = 255;
      };
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) put(j * w + i, i, j, 0);
      q.ring.forEach(([i, j], k) => put(w * w + k, i, j, 0.35));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(K, 4, true)); g.setAttribute('uv', q.uv); g.setIndex(q.lods[0]); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.terrainMat); m.position.set(ox, 0, oz); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); this.group.add(m);
      if (step === 1) this.chunks.push({ g, lods: q.lods, x: ox + 8, z: oz + 8, l: 0 });
    }
    this.ex = [T.x0, T.z0, T.x0 + nx * CH * c, T.z0 + nz * CH * c];
  }

  /** Ground beyond the height field, so the world has no visible edge. */
  apron(T) {
    const [x0, z0, x1, z1] = this.ex, per = [], D = 6.4;
    for (let x = x0; x < x1 - 0.1; x += D) per.push([x, z0, 0, -1]); for (let z = z0; z < z1 - 0.1; z += D) per.push([x1, z, 1, 0]);
    for (let x = x1; x > x0 + 0.1; x -= D) per.push([x, z1, 0, 1]); for (let z = z1; z > z0 + 0.1; z -= D) per.push([x0, z, -1, 0]);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = [0, 6, 16, 34, 70, 130, 230], P = [], K = [], I = [], n = per.length, G = PAL.grass;
    for (let r = 0; r < R.length; r++) for (const [x, z] of per) {
      const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz), X = x + dx / l * R[r], Z = z + dz / l * R[r], h0 = T.height(x, z);
      const h = r === 0 ? h0 - 0.06 : h0 * (1 - smooth(0, 60, R[r])) + smooth(0, 60, R[r]) * (5 + 5 * noise(X / 55, Z / 55)) + smooth(60, 230, R[r]) * (10 + 14 * noise(X / 90 + 5, Z / 90));
      P.push(X, h, Z); const t = 0.5 + 0.5 * noise(X / 12, Z / 12); for (let a = 0; a < 3; a++) K.push((G[0][a] + (G[1][a] - G[0][a]) * t) * 0.9);
    }
    for (let r = 0; r < R.length - 1; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + (i + 1) % n; I.push(a, b, a + n, b, b + n, a + n); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals();
    this.group.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
  }
  hills(T) {
    const cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2;
    for (const [R, H, col, f] of [[430, 46, 0x6d8f78, 3], [620, 100, 0x8fabb8, 5]]) {
      const P = [], I = [], n = 96; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, q = Math.abs(noise(Math.cos(a) * f + 7, Math.sin(a) * f + R)) * 0.75 + 0.3 * Math.abs(noise(Math.cos(a) * f * 4, Math.sin(a) * f * 4 + 9)); P.push(cx + Math.cos(a) * R, -20, cz + Math.sin(a) * R, cx + Math.cos(a) * (R + 60), H * (0.35 + q), cz + Math.sin(a) * (R + 60)); }
      for (let i = 0; i < n; i++) { const a = i * 2, b = ((i + 1) % n) * 2; I.push(a, a + 1, b, b, a + 1, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
      this.group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, fog: false })));
    }
  }

  instances(builder, list, mats, set, cast = false) {
    const g = builder.build(mats), out = []; const m = new THREE.Matrix4();
    for (const mesh of g.children) { const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length); list.forEach((t, i) => { set(t, m); im.setMatrixAt(i, m); }); im.castShadow = cast; im.computeBoundingSphere(); this.group.add(im); out.push(im); }
    return out;
  }
  trees(list) {
    const T = this.track.terrain, mat = { l: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }) }, r = rand(9);
    const pine = new Builder().add('l', rod([0, 0, 0], [0, 1.6, 0], 0.16, 0.11, 5), 0x5b4230);
    for (const [y, R, h, c] of [[0.9, 1.45, 2.2, 0x2f5a34], [2.1, 1.12, 1.9, 0x376739], [3.2, 0.78, 1.8, 0x427642]]) pine.add('l', new THREE.ConeGeometry(R, h, 7, 1), c, at(0, y + h / 2, 0, 0, r() * 2, 0));
    const oak = new Builder().add('l', rod([0, 0, 0], [0, 2.2, 0], 0.20, 0.12, 5), 0x64503c);
    for (const [x, y, z, R, c] of [[0, 3.1, 0, 1.35, 0x557f38], [0.8, 2.6, 0.4, 0.95, 0x4a7233], [-0.8, 2.7, -0.3, 1.0, 0x4d7634], [0.1, 3.9, -0.4, 0.9, 0x668f42], [-0.2, 2.6, 0.9, 0.8, 0x466d31]]) oak.add('l', new THREE.IcosahedronGeometry(R, 1), c, at(x, y, z, r(), r(), 0, [1, 0.85, 1]));
    const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), set = (t, m) => m.compose(p.set(t[0], T.height(t[0], t[1]) - 0.1, t[1]), q.setFromAxisAngle(UP, t[3]), s.set(t[2] * 1.05, t[2] * (1.1 + 0.2 * Math.sin(t[3] * 9)), t[2] * 1.05));
    this.instances(pine, list.filter((t) => !t[4]), mat, set); this.instances(oak, list.filter((t) => t[4]), mat, set);
  }
  grass(list) {
    const T = this.track.terrain, P = [], K = [], c0 = new THREE.Color(0x5d8138), c1 = new THREE.Color(0xa9bb60);
    for (let i = 0; i < 6; i++) { const a = i * 1.05, l = 0.10 + 0.07 * (i % 3), h = 0.17 + 0.05 * ((i * 7) % 4), x = Math.cos(a) * 0.06, z = Math.sin(a) * 0.06, px = -Math.sin(a) * 0.026, pz = Math.cos(a) * 0.026; P.push(x - px, 0, z - pz, x + px, 0, z + pz, x + Math.cos(a) * l, h, z + Math.sin(a) * l); K.push(c0.r, c0.g, c0.b, c0.r, c0.g, c0.b, c1.r, c1.g, c1.b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    // split in cells so off-screen grass is culled
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), cells = {}, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (const t of list) (cells[`${Math.floor(t[0] / 40)},${Math.floor(t[1] / 40)}`] ||= []).push(t);
    this.grassCells = Object.values(cells).map((L) => { const im = new THREE.InstancedMesh(g, mat, L.length); L.forEach((t, i) => im.setMatrixAt(i, m.compose(p.set(t[0], T.height(t[0], t[1]) - 0.01, t[1]), q.setFromAxisAngle(UP, t[3]), s.setScalar(t[2] * 1.25)))); im.computeBoundingSphere(); im.userData.n = L.length; this.group.add(im); return { im, x: im.boundingSphere.center.x, z: im.boundingSphere.center.z }; });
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
      for (let i = 0; i < L.n; i += 22) for (const sd of [-1, 1]) { const [x, z, h] = off(i, sd * (L.w[i] / 2 + 1.1)); if (free(x, z, 0.8)) stakes.push([x, z, h]); }
      for (const f of track.features) if (f.type !== 'bumps') for (const u of [0, f.up || 0]) for (const sd of [-1, 1]) { const i = Math.round((f.s0 + u) / L.ds), [x, z] = off(i, sd * (L.w[i % L.n] / 2 + 1.3)); if (free(x, z, 0.8)) flagAt(x, z, f.type === 'table' || f.type === 'double' ? 1 : 0); }
      // fences on the outside of the property, banners along straights
      for (let i = 0; i < L.n; i += 5) for (const sd of [-1, 1]) {
        const d = sd * (L.w[i] / 2 + 5.2), [x, z] = off(i, d), [x2, z2] = off(i + 5, sd * (L.w[(i + 5) % L.n] / 2 + 5.2));
        if (!free(x, z, 4.6) || !free(x2, z2, 4.6) || Math.hypot(x2 - x, z2 - z) > 4) continue;
        const h1 = T.height(x, z), h2 = T.height(x2, z2); posts.push([x, z, 0]);
        for (const y of [0.45, 0.88]) rails.push([x, h1 + y, z, x2, h2 + y, z2]);
      }
      for (let i = 0; i < L.n; i++) if (Math.abs(L.k[i]) < 0.01 && i % 36 === 0) { const sd = (i / 36) % 2 ? 1 : -1, [x, z, h] = off(i, sd * (L.w[i] / 2 + 2.9)); if (free(x, z, 2.4) && free(...off(i + 5, sd * (L.w[i] / 2 + 2.9)), 2.2)) boards.push([x, z, h, (i / 36) % 4]); }
      for (const b of track.def.berms) { let c = 0, bd = 1e9; for (let i = 0; i < L.n; i++) { const d = (L.x[i] - b.at[0]) ** 2 + (L.z[i] - b.at[1]) ** 2; if (d < bd) { bd = d; c = i; } } const sd = Math.sign(L.k[c]); for (let k = -5; k <= 5; k++) { const [x, z] = off(c + k * 3, sd * (L.w[c] / 2 + 1.5)); if (free(x, z, 0.9)) for (let y = 0; y < 3; y++) tyres.push([x, z, k, 0.10 + y * 0.2, 1]); } }
      const g = track.start; for (const sd of [-1, 1]) for (let k = 0; k < 9; k++) { const [x, z, h] = off(g - 6 + k * 3, sd * (L.w[g] / 2 + 2.0)); bales.push([x, z, h, 0.22]); if (k % 2) bales.push([x, z, h + 0.1, 0.66]); }
      this.gate(track, off(Math.round(track.finish / L.ds), 0), L.w[g] / 2 + 1.7);
    } else {
      const lab = (x, z, c) => flagAt(x, z, c); for (const r of track.def.ramps) for (const sd of [-1, 1]) lab(r.x + r.up, r.z + sd * (r.w / 2 + 1.6), 1);
      for (let x = 0; x <= 160; x += 10) for (const z of [-7.2, 35.2]) stakes.push([x, z, 0]); for (let x = 20; x <= 150; x += 26) boards.push([x, -9.6, 0, (x / 26 | 0) % 4]);
      for (const x of [110, 113, 116]) for (const z of [-6.8, 6.6]) flagAt(x, z, 0); for (let k = 0; k < 12; k++) for (let y = 0; y < 3; y++) tyres.push([162 + 6.2 * Math.cos(-1.4 + k * 0.255), 14 + 6.2 * Math.sin(-1.4 + k * 0.255), k, 0.1 + y * 0.2, 1]);
    }
    const S = new Builder().add('l', rod([0, 0, 0], [0, 0.95, 0], 0.035, 0.03, 5), 0xff6a1f).add('l', rod([0, 0.62, 0], [0, 0.76, 0], 0.037, 0.036, 5), 0xf5f2ea); this.instances(S, stakes, mat, place);
    const pole = new Builder().add('l', rod([0, 0, 0], [0, 2.7, 0], 0.03, 0.022, 5), 0xe9e6dc); this.instances(pole, flags, mat, ([x, z], m) => place([x, z, 0], m));
    this.flagMesh = this.flagsGeom(flags, T); this.group.add(this.flagMesh);
    const wood = new Builder().add('l', box(0.11, 1.25, 0.11), 0x8a6a49, at(0, 0.45, 0)); this.instances(wood, posts, mat, place);
    const A = new THREE.Vector3(), Bv = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
    this.instances(new Builder().add('l', box(1, 0.11, 0.035), 0x9c7a55), rails, mat, ([a, b, c, d, e, f], m) => { A.set(a, b, c); Bv.set(d, e, f).sub(A); const l = Bv.length(); m.compose(p.copy(A).addScaledVector(Bv, 0.5), q.setFromUnitVectors(X, Bv.multiplyScalar(1 / l)), s.set(l, 1, 1)); s.set(1, 1, 1); });
    const ty = new Builder().add('l', new THREE.TorusGeometry(0.24, 0.10, 6, 12).rotateX(Math.PI / 2), 0x26272b); const im = this.instances(ty, tyres, mat, place)[0];
    if (im && tyres.length) { const c = new THREE.Color(); tyres.forEach((t, i) => im.setColorAt(i, c.setHex(((t[2] + Math.round(t[3] * 5)) & 1) ? 0xffffff : [0xff9aa8, 0x9affef][Math.abs(t[2]) % 2]))); }
    this.instances(new Builder().add('l', box(1.05, 0.45, 0.5), 0xcfae5c).add('l', box(0.04, 0.46, 0.51), 0xa8873d, at(-0.25, 0, 0)).add('l', box(0.04, 0.46, 0.51), 0xa8873d, at(0.25, 0, 0)), bales, mat, place);
    // banner boards: one merged mesh
    const bp = [], bu = [], bi = [];
    for (const [x, z, h, k] of boards) { const n = 5, len = 5, cx = Math.cos(h), cz = -Math.sin(h), b0 = bp.length / 3; for (let i = 0; i <= n; i++) { const X1 = x + cx * len * i / n, Z1 = z + cz * len * i / n, y = T.height(X1, Z1); bp.push(X1, y + 0.05, Z1, X1, y + 0.85, Z1); bu.push((k + i / n) / 4, 0, (k + i / n) / 4, 1); if (i < n) { const a = b0 + i * 2; bi.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
      const b1 = bp.length / 3; for (let i = 0; i <= n * 2 + 1; i++) { bp.push(bp[(b0 + i) * 3], bp[(b0 + i) * 3 + 1], bp[(b0 + i) * 3 + 2]); bu.push((k + 1 - (i >> 1) / n) / 4, i & 1); } for (let i = 0; i < n; i++) { const a = b1 + i * 2; bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }   // readable from behind too
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2)); bg.setIndex(bi); bg.computeVertexNormals(); this.group.add(new THREE.Mesh(bg, bannerMat)); this.bannerMat = bannerMat;
  }
  flagsGeom(list, T) {
    const P = [], K = [], W = [], c = new THREE.Color();
    for (const [x, z, kind] of list) { const y = T.height(x, z) + 2.68, col = c.setHex(kind ? 0xff2c78 : 0x19c9bb), n = 4; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, h = (t) => 0.55 * (1 - t * 0.35), q = [[a, 0], [b, 0], [a, 1], [b, 0], [b, 1], [a, 1]]; for (const [u, v] of q) { P.push(x + u * 0.95, y - v * h(u) - u * 0.08, z); W.push(u); K.push(col.r, col.g, col.b); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('w', new THREE.Float32BufferAttribute(W, 1)); g.computeVertexNormals();
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); this.time = { value: 0 };
    m.onBeforeCompile = (s) => { s.uniforms.t = this.time; s.vertexShader = 'uniform float t; attribute float w;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position; transformed.z += w * 0.16 * sin(t * 6.0 - w * 5.0 + position.x); transformed.y += w * 0.05 * sin(t * 5.0 + position.z);'); };
    return new THREE.Mesh(g, m);
  }
  gate(track, [x, z, h], half) {
    const T = track.terrain, y = T.height(x, z), g = new THREE.Group(), b = new Builder(), H = 5.0;
    for (const s of [-1, 1]) { const px = -Math.sin(h) * 0, pz = 0; void px; void pz; b.add('l', box(0.55, H + 1, 0.55), s < 0 ? C.accent : C.main, at(0, H / 2 - 0.5, s * half)).add('l', box(0.62, 0.35, 0.62), C.white, at(0, H * 0.45, s * half)).add('l', box(0.62, 0.35, 0.62), C.white, at(0, H * 0.72, s * half)); }
    b.add('l', box(0.5, 1.25, half * 2 + 0.55), C.dark, at(0, H + 0.35, 0));
    g.add(b.build({ l: new THREE.MeshLambertMaterial({ vertexColors: true }) }, { cast: false }));
    const tex = canvasTexture(1024, 96, (c) => { c.fillStyle = '#0f1f3d'; c.fillRect(0, 0, 1024, 96); c.fillStyle = '#fff'; c.font = 'italic 900 80px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('PIPPO POPPI MX', 512, 52, 760); for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) if ((i + j) & 1) { c.fillRect(i * 9, j * 16, 9, 16); c.fillRect(916 + i * 9, j * 16, 9, 16); } });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 + 0.3, 1.1), new THREE.MeshLambertMaterial({ map: tex })); m.position.set(s * 0.26, H + 0.35, 0); m.rotation.y = s * Math.PI / 2; g.add(m); }
    g.position.set(x, y, z); g.rotation.y = h; this.group.add(g);
  }

  setQuality(q) {
    this.q = q; const d = [0, 0.45, 1][q]; if (this.grassCells) for (const c of this.grassCells) { c.im.count = Math.floor(c.im.userData.n * d); c.im.visible = c.im.count > 0; }
    this.lodD = [[24, 60], [38, 90], [60, 130]][q]; this.grassD = [0, 65, 100][q];
    this.scene.fog.near = [60, 90, 110][q];
  }
  update(cam, dt) {
    if (this.time) this.time.value += dt; this.dome.position.copy(cam); this.dome.position.y = 0;
    const [a, b] = this.lodD;
    for (const c of this.chunks) { const d = Math.hypot(c.x - cam.x, c.z - cam.z) - 11, l = d < a ? 0 : d < b ? 1 : 2; if (l !== c.l) { c.l = l; c.g.setIndex(c.lods[l]); } }
    if (this.q) for (const c of this.grassCells) c.im.visible = Math.hypot(c.x - cam.x, c.z - cam.z) < this.grassD + 28;
  }
}
const UP = new THREE.Vector3(0, 1, 0);
const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };   // linear values for vertex colours
const PAL = { grass: [hex(0x6b8f3f), hex(0x88a550), hex(0xa7a75c)], dirt: hex(0xa8704a), loose: hex(0xb98258), sand: hex(0xd9b77c) };
for (const k of [PAL.dirt, PAL.loose, PAL.sand, ...PAL.grass]) for (let i = 0; i < 3; i++) k[i] *= 1.42;   // the detail map averages about 0.7
