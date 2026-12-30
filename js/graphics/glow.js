import { THREE } from './geo.js';
import { GLOW } from '../config.js';
/** Light glow. The scene is drawn with its true brightness into a picture of its own; whatever is brighter than white paper in the sun (glints on water, wet mud and chrome, floodlights) spreads a soft halo; then all is turned into screen colours.
 *  Things with a finished colour of their own (sky, distant ridges, screens) are marked by alpha 0: they are shown as they are and glow only above 1. */
export const HDR = { uHdr: { value: 0 } };
export function finished(m) {
  const f = m.onBeforeCompile, k = m.customProgramCacheKey(); m.onBeforeCompile = function (s, r) { f.call(this, s, r); s.uniforms.uHdr = HDR.uHdr; s.fragmentShader = 'uniform float uHdr;\n' + s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 1.0 - uHdr;'); }; m.customProgramCacheKey = () => 'fin' + k; return m;
}
const VS = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: `varying vec2 vUv; ${fragmentShader}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const FOUR = 'vec4 four(sampler2D t, vec2 d) { return 0.25 * (texture2D(t, vUv + d) + texture2D(t, vUv - d) + texture2D(t, vUv + vec2(d.x, -d.y)) + texture2D(t, vUv + vec2(-d.x, d.y))); }';

export class Glow {
  constructor(renderer) {
    this.r = renderer; this.on = false; this.able = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'); this.size = new THREE.Vector2(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))); this.quad.frustumCulled = false; this.page = new THREE.Scene(); this.page.add(this.quad);
    const u = () => ({ t: { value: null }, d: { value: new THREE.Vector2() } });
    // each sample is weighed down by its own brightness, so that a single sparkling point does not flicker
    this.pick = pass(`uniform sampler2D t; uniform vec2 d; uniform vec2 cut; vec4 one(vec2 o) { vec4 c = min(texture2D(t, vUv + o), vec4(60.0)); float l = max(c.r, max(c.g, c.b)), k = mix(1.02, cut.x, clamp(c.a, 0.0, 1.0)), e = max(0.0, l - k); return vec4(c.rgb * (min(e, cut.y) / max(l, 0.001)), 1.0) / (1.0 + 0.25 * e); }
      void main() { vec4 s = one(d) + one(-d) + one(vec2(d.x, -d.y)) + one(vec2(-d.x, d.y)); gl_FragColor = vec4(s.rgb / s.a, 1.0); }`, { ...u(), cut: { value: new THREE.Vector2(GLOW.threshold, GLOW.limit) } });
    this.down = pass(`uniform sampler2D t; uniform vec2 d; ${FOUR} void main() { gl_FragColor = 0.5 * four(t, d) + 0.5 * texture2D(t, vUv); }`, u());
    this.up = pass(`uniform sampler2D t; uniform vec2 d; uniform float k; ${FOUR} void main() { gl_FragColor = vec4(four(t, d).rgb * k, 1.0); }`, { ...u(), k: { value: GLOW.radius } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    // SOFT: edges are smoothed here (after FXAA by Timothy Lottes), far cheaper than drawing every edge several times
    this.show = pass(`uniform sampler2D t, g; uniform float k; uniform vec2 px;
      vec3 done(vec2 u, vec3 b) { vec4 c = texture2D(t, u); float a = clamp(c.a, 0.0, 1.0); vec3 lit = toneMapping(c.rgb + b), raw = min(c.rgb + b * toneMappingExposure, vec3(1.0)); return mix(raw, lit, a); }
      float bright(vec2 o) { float l = dot(texture2D(t, vUv + o * px).rgb, vec3(0.299, 0.587, 0.114)); return sqrt(l / (0.6 + l)); }
      void main() { vec3 b = texture2D(g, vUv).rgb * k; vec2 u = vUv;
      #ifdef SOFT
        float m = bright(vec2(0.0)), nw = bright(vec2(-0.5, 0.5)), ne = bright(vec2(0.5, 0.5)), sw = bright(vec2(-0.5, -0.5)), se = bright(vec2(0.5, -0.5)), lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
        if (hi - lo > max(0.03, hi * 0.10)) {
          vec2 d = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se)); d = clamp(d / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03, 0.008)), -6.0, 6.0) * px;
          vec3 A = 0.5 * (done(vUv - d / 6.0, b) + done(vUv + d / 6.0, b)), B = 0.5 * A + 0.25 * (done(vUv - d * 0.5, b) + done(vUv + d * 0.5, b)); float l = dot(B, vec3(0.299, 0.587, 0.114)), q = dot(A, vec3(0.299, 0.587, 0.114));
          gl_FragColor = vec4(abs(l - q) > 0.10 ? A : B, 1.0);
        } else
      #endif
        gl_FragColor = vec4(done(u, b), 1.0);
      #include <colorspace_fragment>
      }`, { t: { value: null }, g: { value: null }, k: { value: GLOW.strength }, px: { value: new THREE.Vector2() } }, { toneMapped: true });
  }
  /** on: draw through a picture of its own, which also smooths edges; bloom: with the halo. */
  set(on, samples = 4, bloom = true) { on &&= this.able; this.bloom = bloom; if (on && this.samples !== samples) this.free(); this.samples = samples; if (!!this.show.defines.SOFT !== !samples) { if (samples) delete this.show.defines.SOFT; else this.show.defines.SOFT = 1; this.show.needsUpdate = true; } if (!on) this.free(); this.on = on; HDR.uHdr.value = on ? 1 : 0; }
  free() { this.main?.depthTexture?.dispose(); this.main?.dispose(); this.steps?.forEach((s) => s.dispose()); this.main = this.steps = null; }
  fit() {
    const { x, y } = this.r.getDrawingBufferSize(this.size); if (this.main?.width === x && this.main.height === y) return; this.free(); const o = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false };
    this.main = new THREE.WebGLRenderTarget(x, y, { ...o, depthBuffer: true, samples: this.samples }); this.steps = Array.from({ length: GLOW.steps }, (_, i) => new THREE.WebGLRenderTarget(Math.max(2, x >> (i + 2)), Math.max(2, y >> (i + 2)), o));
  }
  draw(m, from, to, reach) { m.uniforms.t.value = from.texture; m.uniforms.d?.value.set(reach / from.width, reach / from.height); this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.page, this.cam); }
  render(scene, camera) {
    const r = this.r; if (!this.on) return r.render(scene, camera); this.fit(); const { main, steps } = this, shadow = r.shadowMap.autoUpdate;
    r.setRenderTarget(main); r.render(scene, camera); const auto = r.autoClear; r.autoClear = false; r.shadowMap.autoUpdate = false;
    if (this.bloom) { this.draw(this.pick, main, steps[0], 1); for (let i = 1; i < steps.length; i++) this.draw(this.down, steps[i - 1], steps[i], 1); for (let i = steps.length - 1; i > 0; i--) this.draw(this.up, steps[i], steps[i - 1], 0.75); }
    this.show.uniforms.g.value = steps[0].texture; this.show.uniforms.k.value = this.bloom ? GLOW.strength : 0; this.show.uniforms.px.value.set(1 / main.width, 1 / main.height); this.draw(this.show, main, null, 0); r.autoClear = auto; r.shadowMap.autoUpdate = shadow;
  }
}
