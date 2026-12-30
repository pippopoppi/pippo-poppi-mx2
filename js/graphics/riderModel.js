import { THREE } from './geo.js';
import { MODELS, RIDERS } from './assets.js';
import { BIKE as B, RIDER } from '../config.js';

const LEN = { upperArm: 0.29, foreArm: 0.27, thigh: 0.43, shin: 0.43, torso: 0.50 };
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
// Joint order shared with physics/ragdoll.js
const HEAD = 0, NECK = 1, HIPS = 2, EL = 3, ER = 4, HL = 5, HR = 6, KL = 7, KR = 8, FL = 9, FR = 10;

// Bones in the order used by tools/models/mxrider.py and racer.py.
const BONES = ['torso', 'pelvis', 'head', 'uaL', 'uaR', 'faL', 'faR', 'haL', 'haR', 'thL', 'thR', 'shL', 'shR', 'ftL', 'ftR'];
const v = (x, y, z) => new THREE.Vector3(x, y, z), two = ([x, y, z]) => [v(x, y, -z), v(x, y, z)];

/** The rider: one bending body on fifteen bones. The bones hang from eleven joint positions, whether they come from the
 *  physical body position (riding, two-bone IK) or from the ragdoll (after a crash). */
export class RiderModel {
  constructor(env, id) {
    const who = RIDERS.find((r) => r.id === id), { sheet: map, relief: normalMap, scene } = MODELS[who.file], REST = Object.fromEntries(Object.entries(who.rest).map(([k, p]) => [k, k === 'neck' || k === 'hips' || k === 'head' ? v(...p) : two(p)])), mat = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap: env, map, normalMap, ...o });
    this.mats = { cloth: mat({ roughness: 0.85, envMapIntensity: 0.45 }), shell: mat({ roughness: 0.42, envMapIntensity: 0.7 }), lens: mat({ roughness: 0.08, metalness: 0.9, envMapIntensity: 1.3, map: null, normalMap: null }) };
    this.root = new THREE.Group(); const bones = {}; for (const n of BONES) this.root.add(bones[n] = new THREE.Bone());
    const pair = (n) => [bones[n + 'L'], bones[n + 'R']]; this.torso = bones.torso; this.pelvis = bones.pelvis; this.headB = bones.head; this.ua = pair('ua'); this.fa = pair('fa'); this.hand = pair('ha'); this.th = pair('th'); this.sh = pair('sh'); this.ft = pair('ft');
    this.J = Array.from({ length: 11 }, () => new THREE.Vector3());
    this.fwd = new THREE.Vector3(); this.up = new THREE.Vector3(); this.side = new THREE.Vector3();
    this._ = Array.from({ length: 10 }, () => new THREE.Vector3()); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this.shoulder = [new THREE.Vector3(), new THREE.Vector3()]; this.hip = [new THREE.Vector3(), new THREE.Vector3()];
    this.eye = new THREE.Vector3(); this.headQ = new THREE.Quaternion();
    this.wrist = [v(0, 0, 0), v(0, 0, 0)]; this.hd = v(0, 0, 0); this.lat = v(0, 0, 0); this.hinge = v(0, 0, 0); this.last = Array.from({ length: 4 }, () => v(0, 0, -1));
    // measure the model in its own pose, then attach the skin to the bones there
    const R = REST; this.len = { ua: R.shoulder[0].distanceTo(R.elbow[0]), fa: R.elbow[0].distanceTo(R.wrist[0]), th: R.hip[0].distanceTo(R.knee[0]), sh: R.knee[0].distanceTo(R.ankle[0]), torso: R.hips.distanceTo(R.neck) };
    this.bone(this.torso, R.hips, R.neck, X, this.len.torso); this.frame(this.pelvis, R.hips, Y, X); this.frame(this.headB, R.head, Y, X);
    for (let i = 0; i < 2; i++) {
      this.limb(this.ua[i], this.fa[i], R.shoulder[i], R.elbow[i], R.wrist[i], this.len.ua, this.len.fa, -1, i, X); this.limb(this.th[i], this.sh[i], R.hip[i], R.knee[i], R.ankle[i], this.len.th, this.len.sh, 1, 2 + i, X, true);
      this.frame(this.hand[i], R.wrist[i], this.hd.copy(R.knuckle[i]).sub(R.wrist[i]), X); this.frame(this.ft[i], R.ankle[i], Y, X);
    }
    const inv = {}; for (const n of BONES) { bones[n].updateMatrix(); inv[n] = bones[n].matrix.clone().invert(); }
    this.core = new THREE.Group(); this.limbs = new THREE.Group(); this.root.add(this.core, this.limbs); scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isSkinnedMesh) return; const m = new THREE.SkinnedMesh(o.geometry, this.mats[o.material.name]), names = o.skeleton.bones.map((b) => b.name);
      m.castShadow = true; m.frustumCulled = false; m.bindMode = 'detached'; m.bind(new THREE.Skeleton(names.map((n) => bones[n]), names.map((n) => inv[n])), new THREE.Matrix4());
      let g = o; while (g && !/^(core|limbs)/.test(g.name)) g = g.parent; (g?.name.startsWith('core') ? this.core : this.limbs).add(m);
    });
  }

  /** Joints from the physical state: s = snapshot, bike = MotorcycleModel (already updated) */
  pose(s, bike) {
    const J = this.J, [a, b, c, d] = this._, st = s[15], root = bike.root; root.updateMatrixWorld(true);
    const rx = s[12], ry = s[13], rz = s[14];
    const hips = J[HIPS].set(rx - 0.165 - 0.05 * st, ry - 0.135 - 0.02 * st, rz * 1.12);
    const n = RIDER.seated[0] - B.chassisCoM[0];
    const grip = a.set(0.95 - B.chassisCoM[0], 1.22 - B.chassisCoM[1], 0);
    // torso pitch: more upright when seated and back, further over when standing or forward
    let lean = 0.46 + 0.50 * st + (rx - n) * 0.45;
    const neck = J[NECK];
    for (let i = 0; i < 6; i++) {      // lean in until the arms can reach
      neck.set(hips.x + Math.sin(lean) * LEN.torso, hips.y + Math.cos(lean) * LEN.torso, hips.z * 0.72);
      if (Math.hypot(grip.x - neck.x, grip.y - neck.y + 0.06) < 0.47) break; lean += 0.09;
    }
    J[HEAD].set(neck.x + 0.080, neck.y + 0.175, neck.z);
    for (const j of [HEAD, NECK, HIPS]) J[j].applyMatrix4(root.matrixWorld);
    bike.gripL.getWorldPosition(J[HL]); bike.gripR.getWorldPosition(J[HR]);
    for (const [j, p] of [[FL, bike.pegL], [FR, bike.pegR]]) J[j].set(p.x - 0.075, p.y + 0.118, p.z).applyMatrix4(root.matrixWorld);   // ankle: the arch of the boot stands on the peg
    this.fwd.set(1, 0, 0).applyQuaternion(root.quaternion); this.up.set(0, 1, 0).applyQuaternion(root.quaternion); this.side.set(0, 0, 1).applyQuaternion(root.quaternion);
    this.anchors(); this.lat.copy(J[HR]).sub(J[HL]).normalize(); this.hd.copy(this.fwd).multiplyScalar(0.94).addScaledVector(this.up, -0.34);
    for (let i = 0; i < 2; i++) {
      const z = i ? 1 : -1; this.wrist[i].copy(J[HL + i]).addScaledVector(this.hd, -0.088).addScaledVector(this.up, 0.028);      // the fist closes around the grip
      b.copy(this.side).multiplyScalar(z).addScaledVector(this.up, 0.02).addScaledVector(this.fwd, -0.26);
      ik(this.shoulder[i], this.wrist[i], LEN.upperArm, LEN.foreArm, b, J[EL + i]);
      c.copy(this.fwd).addScaledVector(this.side, z * (0.28 + 0.8 * Math.max(0, -z * rz))).addScaledVector(this.up, 0.25);
      ik(this.hip[i], J[FL + i], LEN.thigh, LEN.shin, c, J[KL + i]);
    }
    this.apply(root.quaternion, s[9]);
  }
  /** Joints straight from the ragdoll particles. */
  ragdoll(s) {
    for (let j = 0; j < 11; j++) this.J[j].set(s[20 + j * 3], s[21 + j * 3], s[22 + j * 3]);
    const J = this.J; this.up.copy(J[NECK]).sub(J[HIPS]).normalize(); this.side.copy(J[ER]).sub(J[EL]).normalize(); this.fwd.crossVectors(this.up, this.side).normalize(); this.side.crossVectors(this.fwd, this.up);
    this.anchors(); for (let i = 0; i < 2; i++) this.wrist[i].copy(J[HL + i]); this.apply(null, 0);
  }
  anchors() {
    const t = this._[5].copy(this.J[NECK]).sub(this.J[HIPS]).normalize();
    for (let i = 0; i < 2; i++) { const z = i ? 1 : -1; this.shoulder[i].copy(this.J[NECK]).addScaledVector(t, -0.03).addScaledVector(this.side, z * 0.170); this.hip[i].copy(this.J[HIPS]).addScaledVector(this.side, z * 0.095); }
  }
  frame(obj, pos, y, x) {              // orient: local y along `y`, local x towards `x`
    const [, , , , , , Z, X, Yv] = this._; Yv.copy(y).normalize(); Z.crossVectors(x, Yv).normalize(); X.crossVectors(Yv, Z); this._m.makeBasis(X, Yv, Z); obj.quaternion.setFromRotationMatrix(this._m); obj.position.copy(pos);
  }
  bone(obj, p, q, hint, len) { const d = this._[9].copy(q).sub(p), l = d.length(); this.frame(obj, p, d, hint); obj.scale.y = l / len; }
  /** Arm or leg a-b-c. Both bones turn around the axis of the elbow or knee, so sleeves and trousers do not twist. */
  limb(o1, o2, a, b, c, l1, l2, sign, k, fwd, straight) {
    const h = this.hinge, p = this._[6].copy(b).sub(a), q = this._[7].copy(c).sub(b), s = p.length() * q.length();
    h.crossVectors(p, q).multiplyScalar(sign / s); if (straight || h.lengthSq() < 0.0025) { h.copy(this.last[k]); if (straight) h.crossVectors(fwd, p); } h.normalize(); this.last[k].copy(h);
    this.bone(o1, a, b, d1.crossVectors(p, h), l1); q.copy(c).sub(b); this.bone(o2, b, c, d1.crossVectors(q, this.last[k]), l2);
  }
  apply(rootQ, steer) {
    const J = this.J, t = this._[4];
    this.bone(this.torso, J[HIPS], J[NECK], this.fwd, this.len.torso);
    this.frame(this.pelvis, J[HIPS], t.copy(this.up).lerp(this._[3].copy(J[NECK]).sub(J[HIPS]).normalize(), 0.45), this.fwd);
    for (let i = 0; i < 2; i++) {
      this.limb(this.ua[i], this.fa[i], this.shoulder[i], J[EL + i], this.wrist[i], this.len.ua, this.len.fa, -1, i); this.limb(this.th[i], this.sh[i], this.hip[i], J[KL + i], J[FL + i], this.len.th, this.len.sh, 1, 2 + i);
      t.copy(J[KL + i]).sub(J[FL + i]); if (rootQ) t.copy(this.up).addScaledVector(this.fwd, 0.12); this.frame(this.ft[i], J[FL + i], t, this.fwd);
      if (rootQ) this.frame(this.hand[i], this.wrist[i], this.hd, t.copy(this.lat).multiplyScalar(i ? -1 : 1)); else this.frame(this.hand[i], this.wrist[i], this.hd.copy(this.wrist[i]).sub(J[EL + i]), t.set(1, 0, 0).applyQuaternion(this.fa[i].quaternion));
    }
    // the head stays closer to the horizon than the bike and looks into the turn
    if (rootQ) {
      t.copy(this.up).lerp(Y, 0.55).normalize(); this._[3].copy(this.fwd).addScaledVector(this.side, Math.max(-0.5, Math.min(0.5, steer * 1.2)));
      this.frame(this.headB, J[HEAD], t, this._[3]);
    } else this.frame(this.headB, J[HEAD], t.copy(J[HEAD]).sub(J[NECK]), this.fwd);
    this.eye.copy(J[HEAD]).addScaledVector(this.fwd, -0.20).addScaledVector(this.up, 0.07);
  }
  setFirstPerson(on) { this.core.visible = !on; }
}
const d1 = new THREE.Vector3(), d2 = new THREE.Vector3();
/** Two-bone IK: middle joint between a and c on the side of `pole`. */
function ik(a, c, l1, l2, pole, out) {
  d1.copy(c).sub(a); let l = d1.length(); d1.multiplyScalar(1 / l); l = Math.min(l, (l1 + l2) * 0.999);
  const x = (l * l + l1 * l1 - l2 * l2) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  d2.copy(pole).addScaledVector(d1, -pole.dot(d1)).normalize();
  out.copy(a).addScaledVector(d1, x).addScaledVector(d2, h);
}
