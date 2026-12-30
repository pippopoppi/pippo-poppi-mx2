import { THREE, Builder, rod, box, at } from './geo.js';
import { noise, offshore } from '../track/trackGenerator.js';
import { SCENERY, TEX } from './assets.js';
import { Thicket } from './thicket.js';

/** Rocks, trunks, water and beach things for the natural tracks. Everything is placed from the track data, always the same way. */
const rand = (s) => () => ((s = Math.imul(s, 48271) % 2147483647) + 2147483647) % 2147483647 / 2147483647;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const small = [1, 2, 3, 4, 5, 6].map((i) => 'rock' + i), big = ['boulderA', 'boulderB', 'boulderC'];
const SIZE = { boulderA: 1.35, boulderB: 0.55, boulderC: 0.8, faceA: 2.2, faceB: 1.25 };   // half width at scale 1, for riding into them

/** Fills env.group and adds what can be hit to env.trunks. */
export function dress(env, track) {
  const { def, line: L, terrain: T } = track, theme = def.theme, r = rand(77), put = {}, n3 = [0, 1, 0];
  const add = (name, x, z, { s = 1, sy = s, sz = s, yaw = r() * 6.28, sink = 0.2, y = null, tilt = 0, roll = 0, tint = 0, hit = 0 } = {}) => {
    (put[name] ||= []).push({ x, y: (y ?? env.ground(x, z)) - sink, z, s, sy, sz, yaw, tilt, roll, tint }); if (hit) env.trunks.push({ x, z, r: hit, h: 4, what: 'Hit a rock' });
  };
  const off = (i, d) => { i = ((i % L.n) + L.n) % L.n; return [L.x[i] - L.tz[i] * d, L.z[i] + L.tx[i] * d]; }, edge = (x, z) => T.edge[T.index(x, z)];
  const steep = (x, z) => { T.normal(x, z, n3); return n3[1]; };
  const scatter = (n, e0, e1, ok, f) => { for (let i = 0, k = 0; i < n * 60 && k < n; i++) { const x = T.x0 + 6 + r() * (T.x1 - T.x0 - 12), z = T.z0 + 6 + r() * (T.z1 - T.z0 - 12), e = edge(x, z); if (e < e0 || e > e1 || !ok(x, z, e)) continue; f(x, z, e); k++; } };
  // stones lying in the track, on the bumps the wheels feel
  if (T.rough) for (let k = 0, j = 0; j < T.nz; j++) for (let i = 0; i < T.nx; i++, k++) if (T.rough[k] && T.edge[k] < -0.2) {
    const x = T.x0 + i * T.cell, z = T.z0 + j * T.cell, v = noise(x / 1.35 + 31, z / 1.35); if (v < 0.5 || r() > 0.22) continue;
    const s = 0.16 + r() * 0.13; add(small[Math.floor(r() * 6)], x, z, { s, sy: s * 0.55, sink: s * 0.42, tint: r() });
  }
  if (theme === 'mountain') {
    const high = (def.look.snow || 99) - 14;
    scatter(280, 0.9, 8, () => true, (x, z) => add(small[Math.floor(r() * 6)], x, z, { s: 0.16 + r() * r() * 0.55, sink: 0.08, tint: r() }));
    scatter(105, 4, 60, (x, z) => noise(x / 20, z / 20) > -0.1, (x, z) => { const s = 0.9 + r() * 1.5; add(small[Math.floor(r() * 6)], x, z, { s, sink: 0.45 * s, tint: r(), hit: s }); });
    scatter(84, 3.4, 40, () => true, (x, z) => { const n = big[Math.floor(r() * 3)], s = (n === 'boulderA' ? 1 : 1.7) * (0.8 + r() * 1.3); add(n, x, z, { s, sink: 0.25 * s, tint: r(), hit: SIZE[n] * s }); });
    scatter(62, 5.5, 60, (x, z) => steep(x, z) < 0.80, (x, z) => { const n = r() < 0.6 ? 'faceA' : 'faceB', s = (n === 'faceA' ? 1.3 : 2.1) * (0.9 + r() * 1.1), yaw = Math.atan2(n3[0], n3[2]); add(n, x - n3[0] * s, z - n3[2] * s, { s, sink: 1.1 * s, yaw, tint: r(), hit: SIZE[n] * s * 0.9 }); });
    scatter(20, 2.2, 16, (x, z) => env.ground(x, z) < high && steep(x, z) > 0.9, (x, z) => add('log', x, z, { s: 1 + r() * 0.5, sink: 0.12, tint: 0.9, hit: 0.7 }));
    scatter(26, 2.0, 16, (x, z) => env.ground(x, z) < high && steep(x, z) > 0.88, (x, z) => add('stump', x, z, { s: 0.7 + r() * 0.5, sink: 0.12, tint: 0.9, hit: 0.6 }));
  }
  if (theme === 'canyon') {
    scatter(210, 0.9, 9, () => true, (x, z) => add(small[Math.floor(r() * 6)], x, z, { s: 0.15 + r() * r() * 0.6, sink: 0.08, tint: r() }));
    scatter(60, 3.4, 60, (x, z) => steep(x, z) > 0.7, (x, z) => { const n = big[Math.floor(r() * 3)], s = (n === 'boulderA' ? 0.8 : 1.5) * (0.7 + r() * 1.3); add(n, x, z, { s, sink: 0.25 * s, tint: r(), hit: SIZE[n] * s }); });
    scatter(34, 6, 98, (x, z) => steep(x, z) < 0.6, (x, z) => { const s = 1.3 + r() * 1.4; add('faceA', x - n3[0] * s, z - n3[2] * s, { s, sink: 1.2 * s, yaw: Math.atan2(n3[0], n3[2]), tint: r() * 0.6, hit: SIZE.faceA * s * 0.8 }); });
    scatter(9, 2.4, 14, (x, z) => steep(x, z) > 0.93, (x, z) => add('log', x, z, { s: 0.8 + r() * 0.4, sink: 0.1, tint: 0.9, hit: 0.6 }));
  }
  if (theme === 'forest') {
    scatter(34, 1.8, 30, () => true, (x, z) => add('stump', x, z, { s: 0.6 + r() * 0.6, sink: 0.12, tint: 0.9, hit: 0.6 }));
    scatter(26, 2.6, 30, (x, z) => steep(x, z) > 0.97, (x, z) => add('pole', x, z, { s: 1.5 + r() * 0.9, sink: 0.08, tint: 0.9, hit: 0.7 }));
    scatter(60, 1.0, 20, () => true, (x, z) => add(small[Math.floor(r() * 6)], x, z, { s: 0.15 + r() * 0.35, sink: 0.08, tint: r() }));
    // stacks of cut trunks beside the track
    scatter(7, 3.6, 9, (x, z) => steep(x, z) > 0.96, (x, z) => { const a = r() * 6.28, dx = Math.sin(a), dz = Math.cos(a), y = env.ground(x, z); for (const [i, j] of [[-1, 0], [0, 0], [1, 0], [2, 0], [-0.5, 1], [0.5, 1], [1.5, 1], [0, 2], [1, 2]]) add('pole', x + dx * i * 0.42, z + dz * i * 0.42, { s: 1.35, yaw: a, y: y + j * 0.36, sink: 0.04, tint: r() }); env.trunks.push({ x, z, r: 1.3, h: 3, what: 'Hit the logs' }); });
  }
  if (def.gate) {     // two rock towers with a slab across the track
    let c = 0, bd = 1e9; for (let i = 0; i < L.n; i++) { const d = (L.x[i] - def.gate[0]) ** 2 + (L.z[i] - def.gate[1]) ** 2; if (d < bd) { bd = d; c = i; } }
    const w = L.w[c] / 2 + 2.6, h = track.heading(c), base = Math.max(...[-1, 1].map((s) => env.ground(...off(c, s * w))));
    for (const s of [-1, 1]) for (let q = 0; q < 3; q++) { const [x, z] = off(c + (q - 1) * 5, s * (w + (q === 1 ? 0 : 0.7))); add(q === 1 ? 'boulderA' : 'boulderC', x, z, { y: base, s: q === 1 ? 1.25 : 2.0, sy: q === 1 ? 4.6 : 3.2, sz: q === 1 ? 1.5 : 2.0, yaw: h + (q - 1) * 0.9 + s, sink: 1.2, tint: 0.35, hit: q === 1 ? 1.8 : 1.6 }); }
    const [x, z] = off(c, 0); add('boulderA', x, z, { y: base + 4.7, s: 1.6, sy: 1.25, sz: (w * 2 + 3.4) / 3.06, yaw: h, sink: 0, tint: 0.3 });
  }
  if (theme === 'beach') beach(env, track, { add, scatter, off, edge, r });
  // one draw per kind of thing
  const mat = new THREE.MeshLambertMaterial({ map: TEX.scenery, normalMap: TEX.sceneryN, alphaTest: 0 }), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), hue = def.look.stone || [1, 1, 1];
  for (const [name, list] of Object.entries(put)) {
    if (!SCENERY[name]) continue; const rock = /rock|boulder|face/.test(name);
    const t = new Thicket([SCENERY[name], SCENERY[name + '_1'], SCENERY[name + '_2']], mat, list.length, (i, m, c) => { const o = list[i]; m.compose(p.set(o.x, o.y, o.z), q.setFromEuler(e.set(o.tilt, o.yaw, o.roll, 'YXZ')), s.set(o.s, o.sy, o.sz)); const v = rock ? 0.95 + 0.35 * o.tint : name === 'ship' ? 2.1 : 1.15; c.setRGB(v * (rock ? hue[0] : 1), v * (rock ? 1.02 * hue[1] : 1), v * (rock ? 1.06 * hue[2] : 1)); });
    env.thickets.push(t); env.group.add(...t.meshes);
  }
}

function beach(env, track, { add, scatter, edge, r }) {
  const { def, terrain: T } = track, land = def.land, G = (x, z) => env.ground(x, z), sea = (x, z) => offshore(land, x, z);
  // rocky points at both ends of the bay, a few stones between them
  for (const [cx, cz, n] of [[190, 104, 26], [205, 120, 16], [-122, 104, 20], [-134, 122, 12]]) for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 22, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (T.inside(x, z, 2) && edge(x, z) < 4) continue; const k = r() < 0.5 ? 'boulderA' : 'boulderC', s = (k === 'boulderA' ? 1 : 1.8) * (0.7 + r() * 1.5); add(k, x, z, { s, sink: 0.3 * s, tint: r() * 0.7, hit: 1.1 * s }); }
  scatter(26, 1.5, 30, (x, z) => Math.abs(sea(x, z)) < 9, (x, z) => { const s = 0.25 + r() * 0.8; add('rock' + (1 + Math.floor(r() * 6)), x, z, { s, sink: 0.3 * s, tint: r() * 0.6, hit: s > 0.6 ? s : 0 }); });
  scatter(14, 1.6, 30, (x, z) => sea(x, z) > -16 && sea(x, z) < -3, (x, z) => add('driftwood', x, z, { s: 1 + r() * 1.2, tilt: Math.PI / 2, sink: -0.12, tint: 0.5 }));
  // the wreck in the shallows, another ship under way, buoys
  add('ship', 34, 124, { yaw: 2.75, roll: 0.10, tilt: 0.30, sink: 0.9, y: -0.6 }); for (const d of [-9, -5, -1, 3, 7]) env.trunks.push({ x: 34 + Math.cos(2.75) * d, z: 124 - Math.sin(2.75) * d, r: 3, h: 9 });
  add('ship', 210, 420, { yaw: 0.35, sink: 2.4, y: 0, s: 1.6 }); add('buoy', 96, 150, { yaw: 1, y: 0, sink: 0.9, s: 1.3, roll: 0.1 }); add('buoy', -30, 158, { y: 0, sink: 0.9, s: 1.3, tilt: 0.12 });
  for (let i = 0; i < 9; i++) { const x = 20 + r() * 30, z = 108 + r() * 5; if (edge(x, z) > 1.2) { const up = r() < 0.4; add('barrel', x, z, { sink: up ? 0.1 : -0.28, tilt: up ? 0.1 : Math.PI / 2, hit: 0.5 }); } }
  // parasols, towels and two lifeguard huts, on the dry sand behind the track
  const B = new Builder(), col = [0xd8433b, 0x2f7fb8, 0xf0b63a, 0x2fa38c, 0xf2f0e8], solid = (x, z, y, yaw, g, c) => B.add('l', g, c, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1)));
  let n = 0; scatter(26, 3.5, 24, (x, z) => sea(x, z) > -34 && sea(x, z) < -5 && G(x, z) < 3.2, (x, z) => {
    const y = G(x, z), a = col[n % 5], b = n % 2 ? 0xf4f1e8 : col[(n + 2) % 5], yaw = r() * 6.28; n++;
    solid(x, z, y, 0, rod([0, 0, 0], [0, 2.3, 0], 0.025, 0.022, 5), 0xf0ede4); for (let k = 0; k < 8; k++) solid(x, z, y + 2.05, k * Math.PI / 4, new THREE.ConeGeometry(1.25, 0.62, 1, 1, true, 0, Math.PI / 4), k % 2 ? a : b);
    solid(x + Math.cos(yaw) * 1.3, z + Math.sin(yaw) * 1.3, y + 0.07, -yaw, box(1.8, 0.03, 0.75), b); env.trunks.push({ x, z, r: 0.12, h: 2 });
  });
  for (const [x, z] of [[-8, 78], [104, 80]]) {
    const y = G(x, z), W = (g, c, dx = 0, dy = 0, dz = 0) => solid(x + dx, z + dz, y + dy, 0, g, c); for (const i of [-1, 1]) for (const j of [-1, 1]) W(box(0.14, 2.6, 0.14), 0xe8e2d4, i * 1.1, 0.9, j * 1.1);
    W(box(3.4, 0.12, 3.2), 0xd9cdb4, 0, 2.0, 0); W(box(2.2, 1.7, 2.0), 0xc8433a, 0, 2.95, -0.2); W(box(2.24, 0.5, 2.04), 0xf4f1e8, 0, 2.9, -0.2); W(box(1.5, 0.7, 0.06), 0x24394a, 0, 3.15, 0.82); W(box(2.9, 0.1, 2.8), 0xf4f1e8, 0, 3.85, -0.1);
    for (const i of [-1, 0, 1]) W(box(0.06, 0.8, 0.06), 0xf4f1e8, i * 1.6, 2.4, 1.5); W(box(3.3, 0.07, 0.07), 0xf4f1e8, 0, 2.8, 1.5); W(rod([0, 0, 0], [0, 2.2, 0], 0.03, 0.02, 5), 0xf0ede4, 1.1, 3.9, -1); W(box(0.9, 0.5, 0.02), 0xf0b63a, 1.56, 5.8, -1); W(box(0.9, 0.25, 0.022), 0xd8433b, 1.56, 5.92, -1);
    add('lifebuoy', x + 0.2, z + 1.6, { y: y + 2.05, sink: 0, yaw: 0, s: 0.9 }); env.trunks.push({ x, z, r: 1.7, h: 5 });
  }
  const g = B.build({ l: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) }); env.group.add(g); env.group.add(water(env, land));
}

/** The sea: depth from the ground below, moving ripples, foam along the beach. */
function water(env, land) {
  const { x0, x1 } = env.track.terrain, step = (a, b, d) => { const o = []; for (let v = a; v <= b; v += d) o.push(v); return o; };
  const X = [-860, -560, -400, ...step(x0 - 150, x1 + 150, 3), 520, 640, 860], Z = [...step(land.sea - 24, land.sea + 44, 1.6), 165, 190, 230, 300, 420, 600, 860], P = [], D = [], I = [];
  for (const z of Z) for (const x of X) { P.push(x, 0, z); D.push(z > land.sea + 60 ? 5 : -env.ground(x, z)); }
  for (let j = 0; j < Z.length - 1; j++) for (let i = 0; i < X.length - 1; i++) { const a = j * X.length + i, b = a + X.length; if (Math.max(D[a], D[a + 1], D[b], D[b + 1]) > -0.25) I.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('depth', new THREE.Float32BufferAttribute(D, 1)); g.setIndex(I);
  const fog = env.scene.fog, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: env.time, sun: { value: env.sunDir }, fogC: { value: fog.color }, sky: { value: new THREE.Color(0x7fa6cc) } },
    vertexShader: 'attribute float depth; varying float d; varying vec3 p; void main(){ d = depth; p = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
    fragmentShader: `uniform float t; uniform vec3 sun, fogC, sky; varying float d; varying vec3 p;
      float h(vec2 q){ vec3 a = fract(q.xyx * 0.1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
      vec2 h2(vec2 q){ vec3 a = fract(q.xyx * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
      float net(vec2 q){ vec2 i = floor(q), f = q - i; float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = 0.5 + 0.42 * sin(t * 0.7 + 6.283 * h2(i + g)); float d = length(g + o - f); if (d < a) { b = a; a = d; } else b = min(b, d); } return b - a; }      // 0 on the walls of the bubbles
      float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        vec3 v = cameraPosition - p; float far = length(v); v /= far; float calm = 1.0 / (1.0 + far * 0.018), swash = 0.07 * sin(t * 0.8 + p.x * 0.07 + 2.0 * n(p.xz * 0.05)), dd = d + swash;
        if (dd < 0.0) discard;
        vec2 a = p.xz * 0.55 + vec2(t * 0.35, -t * 0.55), b = p.xz * 1.7 + vec2(-t * 0.6, -t * 0.4); float e = 0.35, n0 = n(a) + 0.4 * n(b);
        vec3 N = normalize(vec3((n0 - n(a + vec2(e, 0)) - 0.4 * n(b + vec2(e, 0))) * 0.55 * calm, 1.0, (n0 - n(a + vec2(0, e)) - 0.4 * n(b + vec2(0, e))) * 0.55 * calm));
        float f = 0.03 + 0.97 * pow(1.0 - max(dot(N, v), 0.0), 5.0); f = min(f, 0.75);
        vec3 body = mix(vec3(0.10, 0.36, 0.36), vec3(0.012, 0.085, 0.14), 1.0 - exp(-dd * 0.6)), c = mix(body, sky, f) + vec3(1.0, 0.9, 0.7) * pow(max(dot(reflect(-v, N), sun), 0.0), 220.0) * 2.2;
        float close = 1.0 - smoothstep(25.0, 70.0, far), lace = 0.45; if (dd < 1.5) { vec2 w = p.xz + 0.5 * vec2(n(p.xz * 0.9), n(p.zx * 0.9 + 9.0)); float big = 1.0 - smoothstep(0.01, 0.20, net(w * 1.7)), fine = 1.0 - smoothstep(0.02, 0.42, net(w * 4.6 + 4.0)); lace = mix(0.45, max(big * 0.8, fine) * smoothstep(0.15, 0.75, 0.6 * n(p.xz * 0.45 + t * 0.06) + 0.4 * n(p.xz * 1.7 - t * 0.1)), close); }
        float line = sin(dd * 9.0 + t * 1.1 + 5.0 * n(p.xz * 0.12));
        float foam = lace * smoothstep(-0.2, 0.95, line) * (1.0 - smoothstep(0.25, 1.3, dd)) + (1.0 - smoothstep(0.02, 0.09, dd)) * (0.35 + 0.65 * lace); foam = clamp(foam, 0.0, 1.0) * 0.85;
        float alpha = clamp(0.34 + dd * 1.1, 0.0, 0.96); c = mix(c, vec3(0.92, 0.95, 0.95), foam); alpha = max(alpha, foam); alpha *= smoothstep(0.0, 0.04, dd);
        c = mix(c, fogC, smoothstep(${fog.near.toFixed(1)}, ${(fog.far * 1.5).toFixed(1)}, far)); gl_FragColor = vec4(c, max(alpha, smoothstep(60.0, 200.0, far) * step(0.3, dd)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); m.frustumCulled = false; m.renderOrder = 2; return m;
}
