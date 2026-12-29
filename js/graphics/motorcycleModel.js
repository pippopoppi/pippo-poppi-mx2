import { THREE, Builder, rod, tube, box, disc, loft, plate, mirrorZ, at, canvasTexture } from './geo.js';
import { BIKE as B } from '../config.js';
import { GEO } from '../physics/geometry.js';

// Original "Pippo Poppi 250F": turquoise plastics, magenta seat and flashes, navy frame.
export const LIVERY = { main: 0x06b3a6, dark: 0x0f1f3d, accent: 0xff2c78, white: 0xf3f1ea, black: 0x15161a, grey: 0x4a4d55, alloy: 0xb9bec6, gold: 0xd9a63a };
const C = LIVERY;

function wheel(R, rim, width, discR, hubR) {
  const b = new Builder(), tube = B.front.tube;
  // tyre carcass
  b.add('rubber', new THREE.TorusGeometry(R - width * 0.5 - 0.012, width * 0.5, 10, 40), C.black);
  // knobs: three staggered rows
  const n = 34, k = box(0.022, 0.018, width * 0.30), s = box(0.026, 0.018, width * 0.22);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, r = R - 0.010;
    b.add('rubber', (i % 2 ? k : box(0.022, 0.018, width * 0.18)).clone(), 0x1d1e22, new THREE.Matrix4().makeRotationZ(a).multiply(at(0, r, 0)));
    for (const z of [-1, 1]) b.add('rubber', s.clone(), 0x1d1e22, new THREE.Matrix4().makeRotationZ(a + Math.PI / n).multiply(at(0, r - 0.010, z * width * 0.36, z * 0.5)));
  }
  // rim, hub, spokes, brake disc, sprocket
  b.add('metal', new THREE.TorusGeometry(rim, 0.011, 6, 40), C.dark, at(0, 0, 0.016)).add('metal', new THREE.TorusGeometry(rim, 0.011, 6, 40), C.dark, at(0, 0, -0.016));
  b.add('metal', new THREE.CylinderGeometry(rim, rim, 0.034, 40, 1, true).rotateX(Math.PI / 2), C.dark);
  b.add('metal', disc(hubR, 0.09, 14), C.accent).add('metal', disc(hubR * 0.5, 0.15, 10), C.alloy);
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * Math.PI * 2, d = (i % 4 < 2 ? 0.32 : -0.32), z = i % 2 ? 0.04 : -0.04;
    b.add('metal', rod([Math.cos(a + d) * hubR, Math.sin(a + d) * hubR, z], [Math.cos(a) * rim, Math.sin(a) * rim, z * 0.2], 0.0022, 0.0022, 4), C.alloy);
  }
  b.add('metal', new THREE.RingGeometry(discR * 0.62, discR, 28), 0x9aa0a8, at(0, 0, -0.062, Math.PI)).add('metal', new THREE.RingGeometry(discR * 0.62, discR, 28), 0x9aa0a8, at(0, 0, -0.060));
  return b;
}

export class MotorcycleModel {
  constructor(env) {
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap: env, envMapIntensity: 0.7, ...o });
    this.mats = {
      plastic: std({ roughness: 0.34, metalness: 0 }), metal: std({ roughness: 0.36, metalness: 0.75 }),
      rubber: std({ roughness: 0.95, metalness: 0, envMapIntensity: 0.3 }),
    };
    this.root = new THREE.Group();
    const cx = B.chassisCoM[0], cy = B.chassisCoM[1];
    this.body = this.chassis().build(this.mats); this.body.position.set(-cx, -cy, 0); this.root.add(this.body);
    this.decals(this.body);
    // steering group: local frame origin at the axis point, y along the steering axis
    this.steer = new THREE.Group(); this.steer.position.set(...GEO.axis0); this.steer.rotation.z = B.rake; this.root.add(this.steer);
    this.bars = new THREE.Group(); this.steer.add(this.bars); this.bars.add(this.upperFork().build(this.mats)); this.frontPlate(this.bars);
    this.lower = new THREE.Group(); this.bars.add(this.lower); this.lower.add(this.lowerFork().build(this.mats));
    this.wheelF = wheel(0.35, 0.272, 0.080, 0.130, 0.034).build(this.mats); this.wheelF.position.set(B.forkOffset, 0, 0); this.lower.add(this.wheelF);
    this.swing = new THREE.Group(); this.swing.position.set(...GEO.pivot); this.root.add(this.swing); this.swing.add(this.swingarm().build(this.mats));
    this.wheelR = wheel(0.33, 0.243, 0.105, 0.115, 0.042).build(this.mats); this.wheelR.position.set(-GEO.L, 0, 0); this.swing.add(this.wheelR);
    this.shock = new Builder().add('metal', rod([0, 0, 0], [0, 1, 0], 0.012), C.alloy).add('plastic', (() => { const p = []; for (let i = 0; i <= 70; i++) p.push(new THREE.Vector3(Math.cos(i * 0.72) * 0.032, 0.25 + i / 70 * 0.62, Math.sin(i * 0.72) * 0.032)); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 90, 0.0065, 5); })(), C.accent).build(this.mats);
    this.root.add(this.shock);
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._u = new THREE.Vector3(0, 1, 0);
    // grip and peg positions in the bars / chassis frame, used by the rider IK
    this.gripL = new THREE.Object3D(); this.gripR = new THREE.Object3D(); this.gripL.position.set(...this.grip, -0.345); this.gripR.position.set(...this.grip, 0.345); this.bars.add(this.gripL, this.gripR);
    this.pegL = new THREE.Vector3(0.50 - cx, 0.415 - cy, -0.205); this.pegR = new THREE.Vector3(0.50 - cx, 0.415 - cy, 0.205);
  }

  chassis() {   // design frame coordinates
    const b = new Builder(), both = (m, g, c) => { b.add(m, mirrorZ(g), c); b.add(m, g, c); };
    // perimeter frame, cradle, subframe
    both('metal', tube([[1.115, 0.98, 0.028], [1.00, 0.90, 0.085], [0.80, 0.70, 0.10], [0.62, 0.52, 0.085], [0.585, 0.38, 0.07]], 0.021, 8), C.dark);
    both('metal', tube([[1.12, 0.94, 0.02], [1.06, 0.66, 0.03], [0.99, 0.42, 0.06], [0.86, 0.335, 0.07], [0.62, 0.345, 0.07]], 0.015, 7), C.dark);
    both('metal', tube([[0.72, 0.80, 0.07], [0.45, 0.865, 0.07], [0.08, 0.93, 0.055]], 0.011, 6, 10), C.alloy);
    both('metal', tube([[0.60, 0.56, 0.07], [0.40, 0.72, 0.07], [0.10, 0.91, 0.055]], 0.011, 6, 10), C.alloy);
    b.add('metal', rod([1.075, 1.06, 0], [1.155, 0.90, 0], 0.036, 0.034, 12), C.dark);          // head tube
    // engine: cases, cylinder, head, covers
    b.add('metal', loft([[0.60, 0.46, 0, 0.075, 0.09], [0.68, 0.45, 0, 0.115, 0.125], [0.82, 0.44, 0, 0.12, 0.115], [0.93, 0.44, 0, 0.09, 0.085], [0.97, 0.44, 0, 0.05, 0.05]], 14), C.grey);
    b.add('metal', rod([0.835, 0.52, 0], [0.885, 0.70, 0], 0.072, 0.066, 12), 0x6d727b).add('metal', loft([[0.80, 0.745, 0, 0.066, 0.055, 0.25], [0.88, 0.74, 0, 0.075, 0.062, 0.25], [0.955, 0.725, 0, 0.06, 0.05, 0.25]], 12), 0x32353c);
    for (let i = 0; i < 4; i++) b.add('metal', rod([0.845 + i * 0.011, 0.56 + i * 0.036, 0], [0.847 + i * 0.011, 0.568 + i * 0.036, 0], 0.088, 0.088, 14), 0x8d929b);
    b.add('metal', disc(0.082, 0.03, 20), C.gold, at(0.70, 0.455, 0.125)).add('metal', disc(0.055, 0.03, 18), C.gold, at(0.86, 0.425, 0.12)).add('metal', disc(0.066, 0.03, 18), C.gold, at(0.84, 0.43, -0.12));
    b.add('metal', disc(0.028, 0.02, 12), C.alloy, at(0.625, 0.455, -0.075));                    // drive sprocket
    b.add('plastic', loft([[0.55, 0.325, 0, 0.09, 0.012], [0.80, 0.312, 0, 0.115, 0.014], [0.96, 0.345, 0, 0.10, 0.014, 0.4], [1.03, 0.42, 0, 0.07, 0.014, 0.9]], 10), C.black); // skid plate
    // exhaust: header loops round to the right-hand silencer
    b.add('metal', tube([[0.945, 0.735, 0], [1.03, 0.68, 0.03], [1.03, 0.52, 0.10], [0.92, 0.46, 0.155], [0.74, 0.56, 0.155], [0.55, 0.69, 0.13], [0.40, 0.745, 0.13]], 0.021, 8, 40), 0xa88f74);
    b.add('metal', loft([[0.42, 0.745, 0.135, 0.030, 0.034, 0.2], [0.36, 0.755, 0.14, 0.045, 0.054, 0.2], [0.02, 0.835, 0.14, 0.045, 0.056, 0.2], [-0.05, 0.85, 0.14, 0.034, 0.042, 0.2]], 12), 0xc3c7cc).add('metal', loft([[-0.045, 0.85, 0.14, 0.036, 0.045, 0.2], [-0.085, 0.86, 0.14, 0.024, 0.030, 0.2]], 10), C.black);
    // radiators
    both('metal', box(0.045, 0.23, 0.085).applyMatrix4(at(1.015, 0.78, 0.086, 0, 0.12, 0.12)), 0x2b2e35);
    for (let i = 0; i < 6; i++) both('plastic', box(0.05, 0.007, 0.088).applyMatrix4(at(1.022 - i * 0.004, 0.69 + i * 0.036, 0.086, 0, 0.12, 0.12)), C.black);
    // tank + shrouds
    b.add('plastic', loft([[0.70, 0.90, 0, 0.055, 0.045], [0.76, 0.925, 0, 0.085, 0.075], [0.88, 0.955, 0, 0.115, 0.095], [0.98, 0.965, 0, 0.105, 0.085], [1.055, 0.955, 0, 0.05, 0.05]], 14), C.white).add('metal', disc(0.034, 0.03, 12).rotateX(Math.PI / 2), C.accent, at(0.93, 1.055, 0));
    const shroud = plate([[1.175, 0.86], [1.13, 0.955], [0.99, 0.985], [0.80, 0.93], [0.66, 0.86], [0.72, 0.80], [0.84, 0.77], [0.92, 0.66], [1.01, 0.62], [1.06, 0.70]], 0.016, 0);
    shroud.applyMatrix4(at(0, 0, 0.150)); bend(shroud, 0.9, 0.10); both('plastic', shroud, C.main);
    const flash = plate([[1.13, 0.86], [1.09, 0.915], [0.90, 0.90], [0.74, 0.85], [0.90, 0.83], [0.98, 0.74], [1.03, 0.73]], 0.010, 0); flash.applyMatrix4(at(0, 0, 0.162)); bend(flash, 0.9, 0.10); both('plastic', flash, C.accent);
    // seat, long and flat
    b.add('rubber', loft([[0.90, 1.005, 0, 0.050, 0.020, 0.1], [0.80, 0.975, 0, 0.072, 0.042, 0.1], [0.60, 0.950, 0, 0.078, 0.052], [0.38, 0.955, 0, 0.088, 0.050], [0.14, 0.985, 0, 0.082, 0.040], [0.02, 1.00, 0, 0.055, 0.018]], 14), C.dark);
    for (const x of [0.28, 0.38, 0.48, 0.58]) b.add('rubber', loft([[x - 0.008, 0.955, 0, 0.089, 0.052], [x + 0.008, 0.955, 0, 0.089, 0.052]], 14), C.accent);
    // side panels / number plates, air box
    const side = plate([[0.56, 0.905], [0.50, 0.66], [0.40, 0.635], [0.16, 0.78], [0.10, 0.93], [0.30, 0.925]], 0.014, 0); side.applyMatrix4(at(0, 0, 0.168)); bend(side, 0.35, 0.05); both('plastic', side, C.white);
    b.add('plastic', loft([[0.62, 0.78, 0, 0.06, 0.09], [0.45, 0.80, 0, 0.075, 0.085], [0.28, 0.85, 0, 0.065, 0.05]], 10), C.black);
    // rear fender
    b.add('plastic', loft([[0.22, 0.955, 0, 0.10, 0.018, -0.12], [0.02, 0.985, 0, 0.105, 0.020, -0.16], [-0.18, 1.02, 0, 0.092, 0.017, -0.16], [-0.34, 1.045, 0, 0.066, 0.011, -0.1], [-0.40, 1.05, 0, 0.040, 0.006]], 12), C.main);
    b.add('plastic', loft([[-0.02, 1.008, 0, 0.040, 0.006, -0.16], [-0.30, 1.055, 0, 0.028, 0.006, -0.12]], 8), C.accent);
    // footpegs, shifter, brake pedal
    both('metal', box(0.055, 0.018, 0.10).applyMatrix4(at(0.52, 0.392, 0.185)), C.alloy); both('metal', rod([0.52, 0.39, 0.08], [0.52, 0.39, 0.15], 0.014), C.grey);
    b.add('metal', tube([[0.56, 0.37, 0.10], [0.66, 0.35, 0.155], [0.73, 0.375, 0.16]], 0.007, 5, 8), C.alloy).add('metal', tube([[0.66, 0.42, -0.10], [0.72, 0.41, -0.15], [0.76, 0.43, -0.16]], 0.007, 5, 8), C.alloy);
    return b;
  }

  upperFork() {   // frame: origin at the lower axis point (fork fully extended), y = steering axis, x = forward normal
    const b = new Builder(), o = B.forkOffset, both = (m, g, c) => { b.add(m, mirrorZ(g), c); b.add(m, g, c); };
    this.grip = [-0.045, 0.905];
    both('metal', rod([o, 0.36, 0.098], [o, 0.80, 0.098], 0.031, 0.029, 12), C.gold);
    for (const y of [0.545, 0.765]) b.add('metal', loft([[-0.035, y, 0, 0.05, 0.016], [0.01, y, 0, 0.12, 0.018], [o, y, 0, 0.142, 0.020], [o + 0.034, y, 0, 0.12, 0.018]], 12), C.black);
    // handlebar with cross pad, grips, levers
    b.add('metal', tube([[-0.055, 0.915, -0.40], [-0.035, 0.905, -0.23], [0.02, 0.835, -0.10], [0.02, 0.830, 0.10], [-0.035, 0.905, 0.23], [-0.055, 0.915, 0.40]], 0.0125, 8, 40), C.grey);
    b.add('plastic', rod([-0.012, 0.90, -0.12], [-0.012, 0.90, 0.12], 0.026, 0.026, 10), C.accent);
    both('rubber', rod([-0.040, 0.909, 0.275], [-0.055, 0.915, 0.405], 0.0175, 0.0175, 10), C.main);
    both('metal', rod([0.0, 0.905, 0.245], [0.025, 0.885, 0.385], 0.006, 0.004, 6), C.alloy);
    both('metal', rod([o + 0.02, 0.79, 0.05], [0.0, 0.84, 0.05], 0.018), C.black);
    // front fender on the lower clamp
    b.add('plastic', loft([[-0.22, 0.375, 0, 0.055, 0.010, 0.5], [-0.10, 0.455, 0, 0.085, 0.014, 0.5], [0.06, 0.515, 0, 0.092, 0.020, 0.22], [0.22, 0.505, 0, 0.080, 0.016, -0.22], [0.40, 0.44, 0, 0.055, 0.010, -0.42], [0.47, 0.405, 0, 0.030, 0.005, -0.5]].map((s) => s), 12), C.main);
    b.add('plastic', loft([[0.05, 0.537, 0, 0.034, 0.005, 0.1], [0.36, 0.47, 0, 0.022, 0.005, -0.42]], 8), C.accent);
    return b;
  }
  lowerFork() {   // moves up the steering axis with compression; origin at the axle height
    const b = new Builder(), o = B.forkOffset, both = (m, g, c) => { b.add(m, mirrorZ(g), c); b.add(m, g, c); };
    both('metal', rod([o - 0.012, -0.02, 0.098], [o, 0.12, 0.098], 0.028, 0.026, 10), C.alloy); both('metal', rod([o, 0.10, 0.098], [o, 0.60, 0.098], 0.0235, 0.0235, 10), 0xd8dce2);
    both('plastic', loft([[o + 0.045, 0.03, 0.105, 0.030, 0.02], [o + 0.046, 0.14, 0.105, 0.036, 0.09, 0], [o + 0.040, 0.32, 0.105, 0.032, 0.06]].map((s) => s), 8), C.white);
    b.add('metal', rod([o, 0, -0.12], [o, 0, 0.12], 0.012), C.grey).add('metal', box(0.05, 0.085, 0.04), C.black, at(o - 0.075, 0.09, -0.07));
    return b;
  }
  swingarm() {    // origin at the pivot, pointing to -x at zero angle
    const b = new Builder(), L = GEO.L, both = (m, g, c) => { b.add(m, mirrorZ(g), c); b.add(m, g, c); };
    both('metal', loft([[0.02, 0, 0.075, 0.018, 0.032], [-0.20, 0.01, 0.088, 0.017, 0.034], [-L + 0.06, 0, 0.088, 0.014, 0.024], [-L - 0.05, 0, 0.088, 0.013, 0.020]], 10), C.alloy);
    b.add('metal', box(0.09, 0.05, 0.17), C.alloy, at(-0.12, 0.012, 0)).add('metal', rod([-L, 0, -0.11], [-L, 0, 0.11], 0.012), C.grey);
    b.add('metal', disc(0.100, 0.006, 32), C.accent, at(-L, 0, -0.064)).add('metal', disc(0.108, 0.003, 32), C.grey, at(-L, 0, -0.064));
    b.add('metal', box(L + 0.02, 0.011, 0.012), 0x57534a, at(-L / 2 + 0.02, 0.062, -0.066, 0, 0, -0.135)).add('metal', box(L + 0.02, 0.011, 0.012), 0x57534a, at(-L / 2 + 0.02, -0.062, -0.066, 0, 0, 0.135));
    b.add('plastic', box(0.10, 0.05, 0.03), C.black, at(-L + 0.16, -0.075, -0.066)).add('metal', box(0.06, 0.06, 0.035), C.black, at(-L + 0.10, 0.05, 0.055));
    return b;
  }

  decals(body) {
    const tex = canvasTexture(512, 256, (g) => {
      g.fillStyle = '#f3f1ea'; g.fillRect(0, 0, 512, 256);
      g.fillStyle = '#0f1f3d'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 900 210px Arial, Helvetica, sans-serif'; g.fillText('77', 122, 134);
      g.fillStyle = '#06b3a6'; g.fillRect(256, 0, 256, 256); g.fillStyle = '#fff'; g.font = 'italic 900 78px Arial, Helvetica, sans-serif'; g.fillText('PIPPO', 384, 88); g.fillText('POPPI', 384, 164);
      g.fillStyle = '#ff2c78'; g.fillRect(270, 210, 228, 12);
    });
    this.decalMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, transparent: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const quad = (w, h, u0, u1) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0)); return g; };
    this.quad = quad;
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(quad(0.20, 0.155, 0, 0.48), this.decalMat); m.position.set(0.355, 0.80, s * 0.186); m.rotation.y = s > 0 ? 0.02 : Math.PI - 0.02; m.rotation.z = s > 0 ? -0.12 : 0.12; body.add(m);
    }
  }
  frontPlate(g) {
    const b = new Builder().add('plastic', loft([[0.085, 0.60, 0, 0.075, 0.012], [0.105, 0.70, 0, 0.108, 0.05, 0], [0.095, 0.80, 0, 0.10, 0.06], [0.06, 0.885, 0, 0.06, 0.012]], 12), C.white); g.add(b.build(this.mats));
    const m = new THREE.Mesh(this.quad(0.155, 0.155, 0, 0.48), this.decalMat); m.position.set(0.112, 0.735, 0); m.rotation.y = Math.PI / 2; m.position.x += 0.012; g.add(m);
  }

  /** s = interpolated snapshot from PhysicsWorld.view */
  update(s) {
    this.root.position.set(s[0], s[1], s[2]); this.root.quaternion.set(s[3], s[4], s[5], s[6]);
    this.bars.rotation.y = -s[9]; this.lower.position.y = s[7];
    this.swing.rotation.z = -s[8];
    this.wheelF.rotation.z = -s[10]; this.wheelR.rotation.z = -s[11] + s[8];
    // shock between frame and swingarm
    const a = this._a.set(0.60 - B.chassisCoM[0], 0.80 - B.chassisCoM[1], 0), c = Math.cos(s[8]), d = Math.sin(s[8]);
    const p = this._b.set(GEO.pivot[0] - 0.12 * c, GEO.pivot[1] + 0.12 * d + 0.03, 0);
    this.shock.position.copy(p); a.sub(p); const l = a.length(); this.shock.scale.set(1, l, 1); this.shock.quaternion.setFromUnitVectors(this._u, a.multiplyScalar(1 / l));
  }
}
function bend(g, x0, k) {   // pull the panel towards the centre line away from x0
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const d = p.getX(i) - x0; p.setZ(i, p.getZ(i) - k * d * d * 1.6 - Math.max(0, 0.80 - p.getY(i)) * 0.12); } g.computeVertexNormals();
}
