import { THREE } from './geo.js';
import { POND } from '../config.js';
import { WATER, wetAt } from './wetness.js';
/** The bike and rider mirrored in puddles. Seen from below the water they are drawn into a small picture of their own; the ground shader (wetness.js) looks it up along the mirrored ray, ripples included.
 *  Trees and hills are not in it: puddles show them as the plain bank in front of the sky. Drawn only while there is water between the camera and the bike. */
const LAYER = 1, HALF = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), wet = [0, 0];

export class Pond {
  constructor(renderer, lights) {
    this.r = renderer; this.map = null; this.known = new WeakSet(); this.cam = new THREE.PerspectiveCamera(30, 1, 0.3, 60); this.cam.layers.set(LAYER); this.c = new THREE.Vector3(); for (const l of lights) l.layers.enable(LAYER);
    this.type = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
  }
  /** size of the picture in pixels, 0 = off */
  set(size) {
    if ((this.map?.width || 0) === size) return; this.map?.dispose(); this.map = null; WATER.tPond.value = null; WATER.uPond.value.w = 0; if (!size) return;
    this.map = new THREE.WebGLRenderTarget(size, size, { type: this.type, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); WATER.tPond.value = this.map.texture;
  }
  /** Is there water where the mirror image could be? */
  near(T, eye, c) {
    const dx = c.x - eye.x, dz = c.z - eye.z, l = Math.max(0.01, Math.hypot(dx, dz)), fx = dx / l, fz = dz / l;
    for (let a = 0; a <= l + 2; a++) for (let b = -3; b <= 3; b++) if (wetAt(T, eye.x + fx * a - fz * b, eye.z + fz * a + fx * b, wet)[0] > 0.05) return true; return false;
  }
  /** s = snapshot from PhysicsWorld.view. Returns true if it has drawn; the shadow map of the bike is then up to date as well. */
  render(scene, eye, T, s, thrown, bike, rider) {
    const { cam, r, c } = this, u = WATER.uPond.value; u.w = 0; if (!this.map) return false;
    c.set(s[0], s[1] + 0.35, s[2]); let R = 1.6; if (thrown) { const d = Math.hypot(s[26] - s[0], s[27] - s[1], s[28] - s[2]); if (d < 12) { c.set((s[0] + s[26]) / 2, (s[1] + s[27]) / 2 + 0.2, (s[2] + s[28]) / 2); R = Math.max(1.6, d / 2 + 1.3); } }
    if (!this.near(T, eye, c)) return false;
    // level of the water: the ground where the mirror image appears, between the camera and the bike
    let h = T.height(c.x, c.z); for (let i = 0; i < 2; i++) { const a = Math.max(0.05, eye.y - h), k = a / (a + Math.max(0.05, c.y - h)); h = T.height(eye.x + (c.x - eye.x) * k, eye.z + (c.z - eye.z) * k); } h = Math.min(h, eye.y - 0.1);
    cam.position.set(eye.x, 2 * h - eye.y, eye.z); const d = cam.position.distanceTo(c); cam.fov = 2 * Math.asin(Math.min(0.85, R / d)) * 180 / Math.PI; cam.near = Math.max(0.05, d - R); cam.far = d + R; cam.updateProjectionMatrix(); cam.lookAt(c); cam.updateMatrixWorld();
    for (const m of [bike.root, rider.root]) if (!this.known.has(m)) { this.known.add(m); m.traverse((o) => o.layers.enable(LAYER)); }
    const inside = rider.inside, alpha = r.getClearAlpha(), old = r.getRenderTarget(); rider.setFirstPerson(false); r.setClearAlpha(0); r.setRenderTarget(this.map); r.render(scene, cam); r.setRenderTarget(old); r.setClearAlpha(alpha); if (inside) rider.setFirstPerson(true);
    WATER.uPondView.value.copy(HALF).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); u.set(c.x, c.y, c.z, 1); return true;
  }
}
