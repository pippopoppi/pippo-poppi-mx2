import { THREE, Builder, rod } from './geo.js';
import { soil } from './wetness.js';
import { BIKES, MODELS, SKINS, piece } from './assets.js';
import { BIKE as B } from '../config.js';
import { GEO } from '../physics/geometry.js';

// Team colours, also used by the trackside banners and the start arch.
export const LIVERY = { main: 0x06b3a6, dark: 0x0f1f3d, accent: 0xff2c78, white: 0xf3f1ea, black: 0x15161a, grey: 0x4a4d55, alloy: 0xb9bec6, gold: 0xd9a63a };
const C = LIVERY;

/** Gives everything painted red another colour, keeping its light and dark. The other bikes keep theirs. */
function repaint(group, to) {
  group.traverse((o) => {
    const c = o.geometry?.attributes.color; if (!c) return; let out = null;
    for (let i = 0; i < c.count; i++) { const r = c.getX(i); if (r < 0.4 || c.getY(i) > 0.05 || c.getZ(i) > 0.05) continue; if (!out) { o.geometry = o.geometry.clone(); out = o.geometry.attributes.color; } const k = r / 0.82; out.setXYZ(i, to.r * k, to.g * k, to.b * k); }
  });
}
/** The pieces come from the bike's file in assets/models, which must be loaded; this class hangs them on the moving joints. */
export class MotorcycleModel {
  constructor(env, id = 'red') {
    const spec = BIKES.find((b) => b.id === id), { file } = spec, sheet = SKINS[spec.skin] || MODELS[file].sheet;
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap: env, envMapIntensity: 0.7, ...o });
    this.mats = {
      plastic: std({ roughness: 0.32, metalness: 0, map: sheet }), metal: std({ roughness: 0.34, metalness: 0.75, envMapIntensity: 0.9 }),
      rubber: std({ roughness: 0.82, metalness: 0, envMapIntensity: 0.4 }), rubberprint: std({ roughness: 0.7, metalness: 0, envMapIntensity: 0.4, map: sheet }),
    };
    for (const m of Object.values(this.mats)) soil(m, -0.45, 0.35);
    const get = (n) => { const g = piece(file, n, this.mats); if (spec.tint !== undefined) repaint(g, new THREE.Color(spec.tint)); return g; }, cx = B.chassisCoM[0], cy = B.chassisCoM[1];
    this.root = new THREE.Group(); this.pipe = spec.pipe;
    this.body = get('body'); this.body.position.set(-cx, -cy, 0); this.root.add(this.body);
    // steering group: local frame origin at the axis point, y along the steering axis
    this.steer = new THREE.Group(); this.steer.position.set(...GEO.axis0); this.steer.rotation.z = B.rake; this.root.add(this.steer);
    this.bars = get('bars'); this.steer.add(this.bars);
    this.lower = get('lower'); this.bars.add(this.lower);
    this.wheelF = get('wheelF'); this.wheelF.position.set(B.forkOffset, 0, 0); this.lower.add(this.wheelF);
    this.swing = get('swing'); this.swing.position.set(...GEO.pivot); this.root.add(this.swing);
    this.wheelR = get('wheelR'); this.wheelR.position.set(-GEO.L, 0, 0); this.swing.add(this.wheelR);
    // the spring stretches, so it is made here. Plain colours: it must not use the graphics sheet
    this.mats.spring = soil(std({ roughness: 0.4, metalness: 0.2 }), -0.45, 0.35);
    this.shock = new Builder().add('metal', rod([0, 0, 0], [0, 1, 0], 0.012), C.alloy).add('spring', (() => { const p = []; for (let i = 0; i <= 70; i++) p.push(new THREE.Vector3(Math.cos(i * 0.72) * 0.032, 0.25 + i / 70 * 0.62, Math.sin(i * 0.72) * 0.032)); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 90, 0.0065, 5); })(), spec.spring).build(this.mats);
    this.root.add(this.shock);
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._u = new THREE.Vector3(0, 1, 0);
    // grip and peg positions in the bars / chassis frame, used by the rider IK
    this.gripL = new THREE.Object3D(); this.gripR = new THREE.Object3D(); const [gx, gy, gz] = spec.grip; this.gripL.position.set(gx, gy, -gz); this.gripR.position.set(gx, gy, gz); this.bars.add(this.gripL, this.gripR);
    this.pegL = new THREE.Vector3(0.575 - cx, 0.405 - cy, -0.168); this.pegR = new THREE.Vector3(0.575 - cx, 0.405 - cy, 0.168);
  }

  /** s = interpolated snapshot from PhysicsWorld.view */
  update(s) {
    this.root.position.set(s[0], s[1], s[2]); this.root.quaternion.set(s[3], s[4], s[5], s[6]);
    this.bars.rotation.y = -s[9]; this.lower.position.y = s[7];
    this.swing.rotation.z = -s[8];
    this.wheelF.rotation.z = -s[10]; this.wheelR.rotation.z = -s[11] + s[8];
    // shock between frame and swingarm
    const a = this._a.set(0.562 - B.chassisCoM[0], 0.69 - B.chassisCoM[1], 0), c = Math.cos(s[8]), d = Math.sin(s[8]);
    const p = this._b.set(GEO.pivot[0] - 0.088 * c, GEO.pivot[1] + 0.088 * d - 0.01, 0);
    this.shock.position.copy(p); a.sub(p); const l = a.length(); this.shock.scale.set(1, l, 1); this.shock.quaternion.setFromUnitVectors(this._u, a.multiplyScalar(1 / l));
  }
}
