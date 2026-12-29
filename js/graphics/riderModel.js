import { THREE, Builder, rod, box, loft, at, canvasTexture } from './geo.js';
import { LIVERY as C } from './motorcycleModel.js';
import { BIKE as B, RIDER } from '../config.js';

const LEN = { upperArm: 0.29, foreArm: 0.27, thigh: 0.43, shin: 0.43, torso: 0.50 };
const Y = new THREE.Vector3(0, 1, 0);
// Joint order shared with physics/ragdoll.js
const HEAD = 0, NECK = 1, HIPS = 2, EL = 3, ER = 4, HL = 5, HR = 6, KL = 7, KR = 8, FL = 9, FR = 10;

/** Articulated rider. Every part hangs from eleven joint positions, whether they come from the
 *  physical body position (riding, two-bone IK) or from the ragdoll (after a crash). */
export class RiderModel {
  constructor(env) {
    const mat = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap: env, envMapIntensity: 0.5, ...o });
    this.mats = { cloth: mat({ roughness: 0.85 }), shell: mat({ roughness: 0.28 }), lens: mat({ roughness: 0.08, metalness: 0.9, envMapIntensity: 1.2 }) };
    this.root = new THREE.Group();
    const part = (b) => { const g = b.build(this.mats); this.root.add(g); return g; };
    const nb = () => new Builder();
    // torso: y from hips (0) to neck (1 -> scaled length), x = chest direction
    this.torso = part(nb()
      .add('cloth', spine([[0, 0.125, 0.10], [0.10, 0.125, 0.10], [0.22, 0.135, 0.105], [0.36, 0.165, 0.115], [0.45, 0.165, 0.105], [0.51, 0.10, 0.075]]), C.accent)
      .add('cloth', spine([[0.30, 0.170, 0.118], [0.355, 0.172, 0.120]]), C.white).add('cloth', spine([[0.18, 0.137, 0.109], [0.235, 0.142, 0.111]]), C.dark)
      .add('shell', spine([[0.23, 0.118, 0.04], [0.32, 0.142, 0.055], [0.43, 0.135, 0.05], [0.48, 0.08, 0.02]], 0.085), C.white)       // chest protector
      .add('shell', spine([[0.24, 0.105, 0.04], [0.34, 0.130, 0.05], [0.46, 0.115, 0.04]], -0.088), C.dark)
      .add('shell', loft([[-0.02, 0.51, 0, 0.115, 0.022], [0.05, 0.505, 0, 0.12, 0.026], [0.09, 0.49, 0, 0.09, 0.02]], 10), C.dark));
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.13), new THREE.MeshStandardMaterial({ roughness: 0.8, map: canvasTexture(256, 160, (g) => { g.fillStyle = '#0f1f3d'; g.fillRect(0, 0, 256, 160); g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = 'italic 900 44px Arial, Helvetica, sans-serif'; g.fillText('PIPPO', 128, 46); g.fillStyle = '#19d3c5'; g.font = 'italic 900 100px Arial, Helvetica, sans-serif'; g.fillText('77', 124, 138); }) }));
    this.back.position.set(-0.137, 0.35, 0); this.back.rotation.y = -Math.PI / 2; this.torso.add(this.back);
    this.pelvis = part(nb().add('cloth', loft([[-0.15, 0, 0, 0.115, 0.085], [-0.08, 0.01, 0, 0.155, 0.115], [0.04, 0.02, 0, 0.150, 0.110], [0.12, 0.0, 0, 0.10, 0.07]], 12), C.dark).add('cloth', loft([[-0.10, 0.10, 0, 0.13, 0.02], [0.08, 0.105, 0, 0.13, 0.02]], 12), C.white));
    // helmet: shell, chin bar, peak, goggles. Origin at the head centre, x = face
    this.head = part(nb()
      .add('shell', new THREE.SphereGeometry(0.135, 18, 14), C.main, at(-0.012, 0.022, 0, 0, 0, 0, [1.08, 1.0, 0.88]))
      .add('shell', loft([[0.02, -0.065, 0, 0.108, 0.055], [0.10, -0.078, 0, 0.085, 0.045], [0.165, -0.075, 0, 0.045, 0.032], [0.185, -0.072, 0, 0.022, 0.018]], 12), C.white)
      .add('shell', loft([[0.0, 0.135, 0, 0.085, 0.010, 0.05], [0.10, 0.142, 0, 0.098, 0.010], [0.20, 0.125, 0, 0.085, 0.008, -0.2], [0.245, 0.112, 0, 0.055, 0.005, -0.3]], 10), C.accent)
      .add('shell', new THREE.TorusGeometry(0.128, 0.013, 6, 28), C.accent, at(-0.012, 0.03, 0, 0, Math.PI / 2, 0, [0.9, 1.03, 1])).add('lens', loft([[0.085, 0.022, 0, 0.096, 0.044], [0.128, 0.022, 0, 0.082, 0.042], [0.142, 0.022, 0, 0.05, 0.028]], 14), 0xffa21f)
      .add('shell', loft([[0.07, 0.022, 0, 0.108, 0.054], [0.105, 0.022, 0, 0.104, 0.052]], 14), C.dark));
    const limb = (l, r0, r1, c, c2, extra) => { const b = nb().add('cloth', rod([0, -0.01, 0], [0, l + 0.01, 0], r0, r1, 10), c).add('cloth', new THREE.SphereGeometry(r0, 10, 8), c).add('cloth', new THREE.SphereGeometry(r1, 10, 8), c, at(0, l, 0)); if (c2) b.add('cloth', rod([0, l * 0.35, 0], [0, l * 0.55, 0], (r0 * 0.6 + r1 * 0.4) * 1.05, (r0 * 0.45 + r1 * 0.55) * 1.05, 10), c2); if (extra) extra(b); return part(b); };
    this.ua = [0, 1].map(() => limb(LEN.upperArm, 0.062, 0.050, C.accent, C.white));
    this.fa = [0, 1].map(() => limb(LEN.foreArm, 0.048, 0.036, C.accent, C.dark, (b) => b.add('shell', loft([[-0.02, 0, 0, 0.04, 0.04], [0.02, 0.0, 0, 0.042, 0.045]], 8), C.dark)));
    this.th = [0, 1].map(() => limb(LEN.thigh, 0.090, 0.066, C.dark, C.main));
    this.sh = [0, 1].map(() => part(nb().add('cloth', rod([0, 0, 0], [0, 0.16, 0], 0.066, 0.058, 10), C.dark).add('cloth', new THREE.SphereGeometry(0.068, 10, 8), C.dark)
      .add('shell', loft([[0.035, 0.0, 0, 0.055, 0.075], [0.085, 0.0, 0, 0.040, 0.050]], 10), C.white)          // knee guard
      .add('shell', rod([0, 0.13, 0], [0, 0.40, 0], 0.066, 0.052, 10), C.white).add('shell', box(0.03, 0.03, 0.125), C.accent, at(0.03, 0.22, 0)).add('shell', box(0.03, 0.03, 0.115), C.accent, at(0.03, 0.31, 0))));
    this.ft = [0, 1].map(() => part(nb().add('shell', loft([[-0.075, -0.035, 0, 0.040, 0.050], [0.0, -0.03, 0, 0.046, 0.062], [0.10, -0.050, 0, 0.048, 0.040], [0.17, -0.055, 0, 0.040, 0.030], [0.20, -0.058, 0, 0.022, 0.018]], 10), C.white).add('shell', loft([[-0.08, -0.088, 0, 0.042, 0.010], [0.19, -0.088, 0, 0.044, 0.010]], 8), C.black)));
    this.hand = [0, 1].map(() => part(nb().add('cloth', loft([[-0.045, 0, 0, 0.040, 0.030], [0.01, 0.012, 0, 0.046, 0.036], [0.045, -0.006, 0, 0.040, 0.028]], 10), C.white)));
    this.J = Array.from({ length: 11 }, () => new THREE.Vector3());
    this.fwd = new THREE.Vector3(); this.up = new THREE.Vector3(); this.side = new THREE.Vector3();
    this._ = Array.from({ length: 10 }, () => new THREE.Vector3()); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this.shoulder = [new THREE.Vector3(), new THREE.Vector3()]; this.hip = [new THREE.Vector3(), new THREE.Vector3()];
    this.eye = new THREE.Vector3(); this.headQ = new THREE.Quaternion();
  }

  /** Joints from the physical state: s = snapshot, bike = MotorcycleModel (already updated) */
  pose(s, bike) {
    const J = this.J, [a, b, c, d] = this._, st = s[15], root = bike.root; root.updateMatrixWorld(true);
    const rx = s[12], ry = s[13], rz = s[14];
    const hips = J[HIPS].set(rx - 0.165 - 0.05 * st, ry - 0.135 - 0.02 * st, rz * 1.12);
    const n = RIDER.seated[0] - B.chassisCoM[0];
    const grip = a.set(1.02 - B.chassisCoM[0], 1.18 - B.chassisCoM[1], 0);
    // torso pitch: more upright when seated and back, further over when standing or forward
    let lean = 0.55 + 0.42 * st + (rx - n) * 0.45;
    const neck = J[NECK];
    for (let i = 0; i < 6; i++) {      // lean in until the arms can reach
      neck.set(hips.x + Math.sin(lean) * LEN.torso, hips.y + Math.cos(lean) * LEN.torso, hips.z * 0.72);
      if (Math.hypot(grip.x - neck.x, grip.y - neck.y + 0.06) < 0.47) break; lean += 0.09;
    }
    J[HEAD].set(neck.x + 0.085, neck.y + 0.155, neck.z);
    for (const j of [HEAD, NECK, HIPS]) J[j].applyMatrix4(root.matrixWorld);
    bike.gripL.getWorldPosition(J[HL]); bike.gripR.getWorldPosition(J[HR]);
    J[FL].copy(bike.pegL).setY(bike.pegL.y + 0.095).applyMatrix4(root.matrixWorld); J[FR].copy(bike.pegR).setY(bike.pegR.y + 0.095).applyMatrix4(root.matrixWorld);
    this.fwd.set(1, 0, 0).applyQuaternion(root.quaternion); this.up.set(0, 1, 0).applyQuaternion(root.quaternion); this.side.set(0, 0, 1).applyQuaternion(root.quaternion);
    this.anchors();
    for (let i = 0; i < 2; i++) {
      const z = i ? 1 : -1;
      b.copy(this.side).multiplyScalar(z * 0.9).addScaledVector(this.up, 0.45).addScaledVector(this.fwd, -0.35);
      ik(this.shoulder[i], J[HL + i], LEN.upperArm, LEN.foreArm, b, J[EL + i]);
      c.copy(this.fwd).addScaledVector(this.side, z * (0.28 + 0.8 * Math.max(0, -z * rz))).addScaledVector(this.up, 0.25);
      ik(this.hip[i], J[FL + i], LEN.thigh, LEN.shin, c, J[KL + i]);
    }
    this.apply(root.quaternion, s[9]);
  }
  /** Joints straight from the ragdoll particles. */
  ragdoll(s) {
    for (let j = 0; j < 11; j++) this.J[j].set(s[20 + j * 3], s[21 + j * 3], s[22 + j * 3]);
    const J = this.J; this.up.copy(J[NECK]).sub(J[HIPS]).normalize(); this.side.copy(J[ER]).sub(J[EL]).normalize(); this.fwd.crossVectors(this.up, this.side).normalize(); this.side.crossVectors(this.fwd, this.up);
    this.anchors(); this.apply(null, 0);
  }
  anchors() {
    const t = this._[5].copy(this.J[NECK]).sub(this.J[HIPS]).normalize();
    for (let i = 0; i < 2; i++) { const z = i ? 1 : -1; this.shoulder[i].copy(this.J[NECK]).addScaledVector(t, -0.055).addScaledVector(this.side, z * 0.185); this.hip[i].copy(this.J[HIPS]).addScaledVector(this.side, z * 0.095); }
  }
  frame(obj, pos, y, x) {              // orient: local y along `y`, local x towards `x`
    const [, , , , , , Z, X, Yv] = this._; Yv.copy(y).normalize(); Z.crossVectors(x, Yv).normalize(); X.crossVectors(Yv, Z); this._m.makeBasis(X, Yv, Z); obj.quaternion.setFromRotationMatrix(this._m); obj.position.copy(pos);
  }
  bone(obj, p, q, hint, len) { const d = this._[9].copy(q).sub(p), l = d.length(); this.frame(obj, p, d, hint); obj.scale.y = l / len; }
  apply(rootQ, steer) {
    const J = this.J, t = this._[4];
    this.bone(this.torso, J[HIPS], J[NECK], this.fwd, LEN.torso);
    this.frame(this.pelvis, J[HIPS], t.copy(this.up).lerp(this._[3].copy(J[NECK]).sub(J[HIPS]).normalize(), 0.45), this.fwd);
    for (let i = 0; i < 2; i++) {
      this.bone(this.ua[i], this.shoulder[i], J[EL + i], this.fwd, LEN.upperArm); this.bone(this.fa[i], J[EL + i], J[HL + i], this.fwd, LEN.foreArm);
      this.bone(this.th[i], this.hip[i], J[KL + i], this.up, LEN.thigh);
      t.copy(this.fwd).addScaledVector(this.up, 0.2); this.bone(this.sh[i], J[KL + i], J[FL + i], t, LEN.shin);
      t.copy(J[KL + i]).sub(J[FL + i]); if (rootQ) t.copy(this.up).addScaledVector(this.fwd, 0.12); this.frame(this.ft[i], J[FL + i], t, this.fwd);
      this.frame(this.hand[i], J[HL + i], this.up, this.fwd);
    }
    // the head stays closer to the horizon than the bike and looks into the turn
    if (rootQ) {
      t.copy(this.up).lerp(Y, 0.55).normalize(); this._[3].copy(this.fwd).addScaledVector(this.side, Math.max(-0.5, Math.min(0.5, steer * 1.2)));
      this.frame(this.head, J[HEAD], t, this._[3]);
    } else this.frame(this.head, J[HEAD], t.copy(J[HEAD]).sub(J[NECK]), this.fwd);
    this.eye.copy(J[HEAD]).addScaledVector(this.fwd, -0.20).addScaledVector(this.up, 0.07);
  }
  setFirstPerson(on) { this.head.visible = !on; this.torso.visible = !on; this.pelvis.visible = !on; }
}
function spine(sec, x0 = 0) {          // body of revolution-ish along y: [y, halfWidth(z), halfDepth(x)]
  const g = loft(sec.map(([y, w, d]) => [y, 0, 0, w, d]), 14);   // built along x, then turned upright
  g.rotateZ(Math.PI / 2); g.translate(x0, 0, 0); return g;
}
const d1 = new THREE.Vector3(), d2 = new THREE.Vector3();
/** Two-bone IK: middle joint between a and c on the side of `pole`. */
function ik(a, c, l1, l2, pole, out) {
  d1.copy(c).sub(a); let l = d1.length(); d1.multiplyScalar(1 / l); l = Math.min(l, (l1 + l2) * 0.999);
  const x = (l * l + l1 * l1 - l2 * l2) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  d2.copy(pole).addScaledVector(d1, -pole.dot(d1)).normalize();
  out.copy(a).addScaledVector(d1, x).addScaledVector(d2, h);
}
