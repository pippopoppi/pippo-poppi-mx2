import { THREE } from './geo.js';
import { CLOUDS } from '../config.js';
/** Shadows of clouds: a picture of clouds that repeats and drifts over the land, laid along the light. */
export const CLOUD_GLSL = `
#ifdef CLOUDS
  uniform sampler2D tCloud; uniform highp vec4 uCloud; uniform vec2 uCover;
  float cloudSeen(highp vec2 p) { return 1.0 - uCover.y * smoothstep(uCover.x - 0.10, uCover.x + 0.12, texture2D(tCloud, p * uCloud.xy + uCloud.zw).r); }
#endif`;
/** Shadows of everything that stands still: hills, jumps, trees, rocks, fences. The sun does not move, so they are drawn once per track, seen from the sun, and only looked up while riding.
 *  The bike and rider have their own small, sharp shadow map that follows them (game.js). */
const LOOKUP = `${CLOUD_GLSL}
#if defined(SUN_MAP) || defined(CLOUDS)
  uniform highp mat4 sunView;
#endif
#ifdef SUN_MAP
  uniform highp sampler2DShadow sunMap; uniform float sunTexel;
  float sunSeen(vec3 viewPos) {
    float s; vec3 p = (sunView * vec4(viewPos, 1.0)).xyz; if (any(lessThan(p, vec3(0.002))) || any(greaterThan(p, vec3(0.998)))) return 1.0;
    #if SUN_MAP > 1
      vec2 a = vec2(0.35, 0.95) * sunTexel, b = vec2(0.95, -0.35) * sunTexel;
      s = 0.25 * (texture(sunMap, vec3(p.xy + a, p.z)) + texture(sunMap, vec3(p.xy - a, p.z)) + texture(sunMap, vec3(p.xy + b, p.z)) + texture(sunMap, vec3(p.xy - b, p.z)));
    #else
      s = texture(sunMap, p);
    #endif
    vec2 e = min(p.xy, 1.0 - p.xy); return mix(1.0, s, smoothstep(0.0, 0.07, min(e.x, e.y)));      // fades out where the map ends
  }
#endif
#if defined(SUN_MAP) || defined(CLOUDS)
  float sunLeft(vec3 viewPos) {
    float s = 1.0;
    #ifdef SUN_MAP
      s = sunSeen(viewPos);
    #endif
    #ifdef CLOUDS
      s *= cloudSeen((sunView * vec4(viewPos, 1.0)).xy);
    #endif
    return s;
  }
#endif
`;
/** Soft heaps of cloud, 0..1, that join up at the edges. */
function cloudTexture() {
  const N = 128, D = new Uint8Array(N * N), V = new Float32Array(N * N), hash = (i, j, o) => { const s = Math.sin(i * 127.1 + j * 311.7 + o * 74.7) * 43758.5453; return s - Math.floor(s); }; let lo = 9, hi = -9;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let v = 0, a = 1; for (const [o, per] of [[1, 4], [2, 8], [3, 16], [4, 32]]) { const x = i / N * per, z = j / N * per, I = Math.floor(x), J = Math.floor(z), f = x - I, g = z - J, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g), h = (p, q) => hash((I + p) % per, (J + q) % per, o); v += a * ((h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - w) + (h(0, 1) * (1 - u) + h(1, 1) * u) * w); a *= 0.45; }
    V[j * N + i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  for (let k = 0; k < N * N; k++) D[k] = (V[k] - lo) / (hi - lo) * 255; const t = new THREE.DataTexture(D, N, N, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const define = (m, k, n) => { m.defines ||= {}; if ((m.defines[k] || 0) === n) return; if (n) m.defines[k] = n; else delete m.defines[k]; m.needsUpdate = true; };
const C = THREE.ShaderChunk, HOOK = 'getDirectionalLightInfo( directionalLight, directLight );';
if (C.lights_fragment_begin.includes(HOOK)) { C.lights_fragment_begin = C.lights_fragment_begin.replace(HOOK, HOOK + '\n#if defined(SUN_MAP) || defined(CLOUDS)\n directLight.color *= sunLeft(-vViewPosition);\n#endif'); C.lights_pars_begin = LOOKUP + C.lights_pars_begin; } else console.error('sunlight: this version of three.js is not supported');

export class Sunlight {
  constructor(scene) {
    this.cam = new THREE.OrthographicCamera(); this.world = new THREE.Matrix4(); this.map = null; this.taps = 0; this.stage = new THREE.Scene();
    this.u = { sunMap: { value: null }, sunView: { value: new THREE.Matrix4() }, sunWorld: { value: this.world }, sunTexel: { value: 1 }, tCloud: { value: cloudTexture() }, uCloud: { value: new THREE.Vector4(1, 1, 0, 0) }, uCover: { value: new THREE.Vector2(1, 0) } }; this.wide = 1; this.high = 1;
    this.solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 6 });
    scene.onBeforeRender = (r, s, c) => this.u.sunView.value.multiplyMatrices(this.world, c.matrixWorld);
  }
  /** Lets a material see the map. Safe to call again. */
  adopt(m) {
    if (!(m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.userData.grass) || m.userData.sun) return; m.userData.sun = true; const f = m.onBeforeCompile, k = m.customProgramCacheKey(), u = this.u;
    m.onBeforeCompile = function (s, r) { Object.assign(s.uniforms, u); f.call(this, s, r); }; m.customProgramCacheKey = () => 'sun' + k;
  }
  /** The wind carries the clouds. */
  drift(dt) { const c = this.u.uCloud.value; c.z = (c.z + dt * CLOUDS.wind[0] / CLOUDS.size) % 1; c.w = (c.w + dt * CLOUDS.wind[1] / CLOUDS.size) % 1; }
  /** size 0 = no shadows; clouds = [cover, darkness] or null */
  bake(renderer, env, dir, size, taps, clouds) {
    const T = env.track.terrain, { cam, stage } = this; size = Math.min(size, renderer.capabilities.maxTextureSize); this.taps = size ? taps : 0;
    if (this.map && this.map.width !== size) { this.map.depthTexture.dispose(); this.map.dispose(); this.map = null; }
    const mats = (root) => root.traverse((o) => { for (const m of [].concat(o.material || [])) { this.adopt(m); if (!m.userData.sun) continue; define(m, 'SUN_MAP', m === env.farMat ? Math.min(1, this.taps) : this.taps); define(m, 'CLOUDS', clouds ? 1 : 0); } });
    this.dress = mats; for (const m of [env.terrainMat, env.farMat]) mats({ traverse: (f) => f({ material: m }) }); mats(env.group); if (clouds) this.u.uCover.value.set(...clouds);
    if (size && !this.map) { const d = new THREE.DepthTexture(size, size, THREE.UnsignedShortType); d.compareFunction = THREE.LessEqualCompare; d.magFilter = d.minFilter = THREE.LinearFilter; this.map = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthTexture: d, generateMipmaps: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }); }
    // the smallest box, seen from the sun, around the ground and what stands on it
    let lo = 1e9, hi = -1e9; for (const h of T.h || T.H || []) { if (h < lo) lo = h; if (h > hi) hi = h; } if (lo > hi) { lo = -10; hi = 60; } const mid = new THREE.Vector3((T.x0 + T.x1) / 2, (lo + hi) / 2, (T.z0 + T.z1) / 2);
    cam.position.copy(mid).addScaledVector(dir, 600); cam.up.set(0, 1, 0); cam.lookAt(mid); cam.updateMatrixWorld(); const inv = cam.matrixWorldInverse.copy(cam.matrixWorld).invert(), b = new THREE.Box3(), p = new THREE.Vector3();
    for (const x of [T.x0, T.x1]) for (const y of [lo - 1, hi + 12]) for (const z of [T.z0, T.z1]) b.expandByPoint(p.set(x, y, z).applyMatrix4(inv));
    Object.assign(cam, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: Math.max(1, -b.max.z - 40), far: -b.min.z + 10 }); cam.updateProjectionMatrix();
    this.world.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); this.world.elements[14] -= 0.12 / (cam.far - cam.near);
    this.u.uCloud.value.x = (b.max.x - b.min.x) / CLOUDS.size; this.u.uCloud.value.y = (b.max.y - b.min.y) / CLOUDS.size; if (!size) { this.u.sunMap.value = null; return; }
    const hidden = [], hide = (o) => { if (o.visible) { o.visible = false; hidden.push(o); } }, woods = env.woods, old = renderer.getRenderTarget(), parent = env.group.parent, shadow = renderer.shadowMap.enabled, auto = renderer.autoClear;
    env.whole(); for (const t of env.thickets) t.all(); env.forest?.all();
    env.group.traverse((o) => { if (o.isPoints || o.isSprite || (o.isMesh && !(o.material.isMeshLambertMaterial && !o.material.transparent))) hide(o); });
    this.u.sunMap.value = null; renderer.shadowMap.enabled = false; renderer.autoClear = false; stage.add(env.group); renderer.setRenderTarget(this.map); renderer.clear(); stage.overrideMaterial = this.solid; renderer.render(stage, cam);
    if (woods) { env.group.traverse((o) => { if (o.isMesh && o !== woods) hide(o); }); woods.visible = true; stage.overrideMaterial = null; renderer.render(stage, cam); }
    for (const o of hidden) o.visible = true; parent.add(env.group); renderer.setRenderTarget(old); renderer.autoClear = auto; renderer.shadowMap.enabled = shadow; for (const v of [env.look, env.lookWide]) v?.p.setX(1e9);
    this.u.sunMap.value = this.map.depthTexture; this.u.sunTexel.value = 1 / size;
  }
}
