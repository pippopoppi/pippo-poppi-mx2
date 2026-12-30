import { THREE } from './geo.js';
/** Shadows of everything that stands still: hills, jumps, trees, rocks, fences. The sun does not move, so they are drawn once per track, seen from the sun, and only looked up while riding.
 *  The bike and rider have their own small, sharp shadow map that follows them (game.js). */
const LOOKUP = `
#ifdef SUN_MAP
  uniform highp sampler2DShadow sunMap; uniform highp mat4 sunView; uniform float sunTexel;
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
`;
const C = THREE.ShaderChunk, HOOK = 'getDirectionalLightInfo( directionalLight, directLight );';
if (C.lights_fragment_begin.includes(HOOK)) { C.lights_fragment_begin = C.lights_fragment_begin.replace(HOOK, HOOK + '\n#ifdef SUN_MAP\n directLight.color *= sunSeen(-vViewPosition);\n#endif'); C.lights_pars_begin = LOOKUP + C.lights_pars_begin; } else console.error('sunlight: this version of three.js is not supported');

export class Sunlight {
  constructor(scene) {
    this.cam = new THREE.OrthographicCamera(); this.world = new THREE.Matrix4(); this.map = null; this.taps = 0; this.stage = new THREE.Scene();
    this.u = { sunMap: { value: null }, sunView: { value: new THREE.Matrix4() }, sunWorld: { value: this.world }, sunTexel: { value: 1 } };
    this.solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 6 });
    scene.onBeforeRender = (r, s, c) => this.u.sunView.value.multiplyMatrices(this.world, c.matrixWorld);
  }
  /** Lets a material see the map. Safe to call again. */
  adopt(m) {
    if (!(m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.userData.grass) || m.userData.sun) return; m.userData.sun = true; const f = m.onBeforeCompile, k = m.customProgramCacheKey(), u = this.u;
    m.onBeforeCompile = function (s, r) { Object.assign(s.uniforms, u); f.call(this, s, r); }; m.customProgramCacheKey = () => 'sun' + k;
  }
  /** size 0 = off */
  bake(renderer, env, dir, size, taps) {
    const T = env.track.terrain, { cam, stage } = this; size = Math.min(size, renderer.capabilities.maxTextureSize); this.taps = size ? taps : 0;
    if (this.map && this.map.width !== size) { this.map.depthTexture.dispose(); this.map.dispose(); this.map = null; }
    const mats = (root) => root.traverse((o) => { for (const m of [].concat(o.material || [])) { this.adopt(m); if (!m.userData.sun) continue; m.defines ||= {}; const n = m === env.farMat ? Math.min(1, this.taps) : this.taps; if ((m.defines.SUN_MAP || 0) !== n) { if (n) m.defines.SUN_MAP = n; else delete m.defines.SUN_MAP; m.needsUpdate = true; } } });
    this.dress = mats; for (const m of [env.terrainMat, env.farMat]) mats({ traverse: (f) => f({ material: m }) }); mats(env.group); if (!size) { this.u.sunMap.value = null; return; }
    if (!this.map) { const d = new THREE.DepthTexture(size, size, THREE.UnsignedShortType); d.compareFunction = THREE.LessEqualCompare; d.magFilter = d.minFilter = THREE.LinearFilter; this.map = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthTexture: d, generateMipmaps: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }); }
    // the smallest box, seen from the sun, around the ground and what stands on it
    let lo = 1e9, hi = -1e9; for (const h of T.h || T.H || []) { if (h < lo) lo = h; if (h > hi) hi = h; } if (lo > hi) { lo = -10; hi = 60; } const mid = new THREE.Vector3((T.x0 + T.x1) / 2, (lo + hi) / 2, (T.z0 + T.z1) / 2);
    cam.position.copy(mid).addScaledVector(dir, 600); cam.up.set(0, 1, 0); cam.lookAt(mid); cam.updateMatrixWorld(); const inv = cam.matrixWorldInverse.copy(cam.matrixWorld).invert(), b = new THREE.Box3(), p = new THREE.Vector3();
    for (const x of [T.x0, T.x1]) for (const y of [lo - 1, hi + 12]) for (const z of [T.z0, T.z1]) b.expandByPoint(p.set(x, y, z).applyMatrix4(inv));
    Object.assign(cam, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: Math.max(1, -b.max.z - 40), far: -b.min.z + 10 }); cam.updateProjectionMatrix();
    this.world.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); this.world.elements[14] -= 0.12 / (cam.far - cam.near);
    const hidden = [], hide = (o) => { if (o.visible) { o.visible = false; hidden.push(o); } }, woods = env.woods, old = renderer.getRenderTarget(), parent = env.group.parent, shadow = renderer.shadowMap.enabled, auto = renderer.autoClear;
    for (const c of env.chunks) if (c.lods) { c.g.setIndex(c.lods[0]); c.l = 0; } for (const t of env.thickets) t.all(); env.forest?.all();
    env.group.traverse((o) => { if (o.isPoints || o.isSprite || (o.isMesh && !(o.material.isMeshLambertMaterial && !o.material.transparent))) hide(o); });
    this.u.sunMap.value = null; renderer.shadowMap.enabled = false; renderer.autoClear = false; stage.add(env.group); renderer.setRenderTarget(this.map); renderer.clear(); stage.overrideMaterial = this.solid; renderer.render(stage, cam);
    if (woods) { env.group.traverse((o) => { if (o.isMesh && o !== woods) hide(o); }); woods.visible = true; stage.overrideMaterial = null; renderer.render(stage, cam); }
    for (const o of hidden) o.visible = true; parent.add(env.group); renderer.setRenderTarget(old); renderer.autoClear = auto; renderer.shadowMap.enabled = shadow; for (const v of [env.look, env.lookWide]) v?.p.setX(1e9);
    this.u.sunMap.value = this.map.depthTexture; this.u.sunTexel.value = 1 / size;
  }
}
