import { soil } from './wetness.js';
import { THREE } from './geo.js';
import { MODELS, RIDERS } from './assets.js';
import { BIKE as B, RIDER } from '../config.js';

const LEN = { ua: 0.29, fa: 0.27, th: 0.43, sh: 0.43, torso: 0.50 };      // the older riders are stretched to these
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
// Joint order shared with physics/ragdoll.js
const HEAD = 0, NECK = 1, HIPS = 2, EL = 3, ER = 4, HL = 5, HR = 6, KL = 7, KR = 8, FL = 9, FR = 10;

// Bones in the order used by tools/models/eric.py and mxrider.py (the last four only by eric.py).
const BONES = ['torso', 'pelvis', 'head', 'uaL', 'uaR', 'faL', 'faR', 'haL', 'haR', 'thL', 'thR', 'shL', 'shR', 'ftL', 'ftR', 'spine', 'chest', 'clavL', 'clavR'];
const v = (x, y, z) => new THREE.Vector3(x, y, z), two = ([x, y, z]) => [v(x, y, -z), v(x, y, z)];

/** The rider: one bending body on nineteen bones. The bones hang from eleven joint positions, whether they come from the
 *  physical body position (riding, two-bone IK) or from the ragdoll (after a crash). */
const GHOST = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
export class RiderModel {
  constructor(env, id) {
    const who = RIDERS.find((r) => r.id === id), { sheet: map, relief: normalMap, scene } = MODELS[who.file], REST = Object.fromEntries(Object.entries(who.rest).map(([k, p]) => [k, ['neck', 'hips', 'head', 'mid'].includes(k) ? v(...p) : two(p)])), mat = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap: env, map, normalMap, ...o });
    this.mats = { cloth: mat({ roughness: 0.85, envMapIntensity: 0.45 }), shell: mat({ roughness: 0.42, envMapIntensity: 0.7 }), lens: mat({ roughness: 0.08, metalness: 0.9, envMapIntensity: 1.3, map: null, normalMap: null }) };
    soil(this.mats.cloth, 0.35, 1.25, true); soil(this.mats.shell, 0.35, 1.25, true);
    this.root = new THREE.Group(); const bones = {}; for (const n of BONES) this.root.add(bones[n] = new THREE.Bone());
    const pair = (n) => [bones[n + 'L'], bones[n + 'R']]; this.torso = bones.torso; this.pelvis = bones.pelvis; this.headB = bones.head; this.ua = pair('ua'); this.fa = pair('fa'); this.hand = pair('ha'); this.th = pair('th'); this.sh = pair('sh'); this.ft = pair('ft');
    this.J = Array.from({ length: 11 }, () => new THREE.Vector3());
    this.fwd = new THREE.Vector3(); this.up = new THREE.Vector3(); this.side = new THREE.Vector3();
    this._ = Array.from({ length: 10 }, () => new THREE.Vector3()); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this.shoulder = [new THREE.Vector3(), new THREE.Vector3()]; this.hip = [new THREE.Vector3(), new THREE.Vector3()];
    this.eye = new THREE.Vector3(); this.headQ = new THREE.Quaternion();
    this.wrist = [v(0, 0, 0), v(0, 0, 0)]; this.hd = v(0, 0, 0); this.lat = v(0, 0, 0); this.hinge = v(0, 0, 0); this.last = Array.from({ length: 4 }, () => v(0, 0, -1));
    // measure the model in its own pose, then attach the skin to the bones there
    const R = REST; this.len = { ua: R.shoulder[0].distanceTo(R.elbow[0]), fa: R.elbow[0].distanceTo(R.wrist[0]), th: R.hip[0].distanceTo(R.knee[0]), sh: R.knee[0].distanceTo(R.ankle[0]), torso: R.hips.distanceTo(R.neck) };
    const own = this.own = !!who.own; this.L = own ? this.len : LEN; this.seat = own ? 0.150 : 0.135; this.lean0 = own ? 0.52 : 0.46; this.headAt = own ? [0.050, 0.088] : [0.080, 0.175]; this.wide = own ? [R.neck.y - R.shoulder[1].y, R.shoulder[1].z, R.hip[1].z] : [0.03, 0.170, 0.095];
    this.mid = own ? R.mid.clone() : R.hips.clone().lerp(R.neck, 0.45); this.midAt = own ? (R.mid.y - R.hips.y) / (R.neck.y - R.hips.y) : 0.45; this.clav = own ? R.clav.map((p) => p.clone()) : [v(0, 1, 0), v(0, 1, 0)]; this.clavAt = own ? [R.neck.y - R.clav[1].y, R.clav[1].z] : [0, 0]; this.fell = null; this.look = this.nod = 0;
    this.spineB = bones.spine; this.chest = bones.chest; this.cl = pair('clav'); this.len.sp = R.hips.distanceTo(this.mid); this.len.ch = this.mid.distanceTo(R.neck); this.len.cl = own ? R.clav[0].distanceTo(R.shoulder[0]) : 1;
    this.bone(this.spineB, R.hips, this.mid, X, this.len.sp); this.bone(this.chest, this.mid, R.neck, X, this.len.ch); if (own) for (let i = 0; i < 2; i++) this.bone(this.cl[i], R.clav[i], R.shoulder[i], X, this.len.cl);
    this.bone(this.torso, R.hips, R.neck, X, this.len.torso); this.frame(this.pelvis, R.hips, Y, X); this.frame(this.headB, R.head, Y, X);
    for (let i = 0; i < 2; i++) {
      this.limb(this.ua[i], this.fa[i], R.shoulder[i], R.elbow[i], R.wrist[i], this.len.ua, this.len.fa, -1, i, X); this.limb(this.th[i], this.sh[i], R.hip[i], R.knee[i], R.ankle[i], this.len.th, this.len.sh, 1, 2 + i, X, true);
      this.frame(this.hand[i], R.wrist[i], this.hd.copy(R.knuckle[i]).sub(R.wrist[i]), X); this.frame(this.ft[i], R.ankle[i], Y, X);
    }
    const inv = {}; for (const n of BONES) { bones[n].updateMatrix(); inv[n] = bones[n].matrix.clone().invert(); }
    this.core = new THREE.Group(); this.limbs = new THREE.Group(); this.root.add(this.core, this.limbs); scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isSkinnedMesh) return; const m = new THREE.SkinnedMesh(o.geometry, this.mats[o.material.name]), names = o.skeleton.bones.map((b) => b.name);
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.bindMode = 'detached'; m.bind(new THREE.Skeleton(names.map((n) => bones[n]), names.map((n) => inv[n])), new THREE.Matrix4());
      let g = o; while (g && !/^(core|limbs)/.test(g.name)) g = g.parent; (g?.name.startsWith('core') ? this.core : this.limbs).add(m);
    });
  }

  /** Joints from the physical state: s = snapshot (see physics/world.js), bike = MotorcycleModel (already updated) */
  pose(s, bike) {
    const J = this.J, [a, b, c, d] = this._, st = s[15], root = bike.root, N = this.L, leg = s[53], foot = s[54], fold = s[55], shaken = s[56], air = s[57], clock = s[58]; root.updateMatrixWorld(true); this.fell = null;
    const rx = s[12], ry = s[13], rz = s[14], sit = 1 - st, breath = Math.sin(clock * 2.1) * 0.004 * (1 - Math.min(1, Math.abs(s[59]) / 6));
    const hips = J[HIPS].set(rx - 0.165 - 0.05 * st, ry - this.seat - 0.02 * st, rz * 1.12);
    const n = RIDER.seated[0] - B.chassisCoM[0];
    const grip = a.set(0.95 - B.chassisCoM[0], 1.22 - B.chassisCoM[1], 0);
    // torso pitch: more upright when seated and back, further over when standing, folded by landings and brakes
    let lean = this.lean0 + 0.50 * st + (rx - n) * 0.45 + fold * 0.75 + s[60] * (0.35 + 0.5 * st);      // the back stays upright when a bump tips the bike
    const neck = J[NECK], reach = (N.ua + N.fa) * 0.84;
    for (let i = 0; i < 8; i++) {      // lean in until the arms can reach
      neck.set(hips.x + Math.sin(lean) * N.torso, hips.y + Math.cos(lean) * N.torso + breath, hips.z * 0.72 - s[9] * 0.05);
      if (Math.hypot(grip.x - neck.x, grip.y - neck.y + 0.06) < reach) break; lean += 0.07;
    }
    // the back is a bow, rounder the more he crouches; the middle joint sits behind the straight line
    const bow = this.own ? 0.030 + 0.035 * st + 0.09 * Math.max(0, fold) + 0.02 * sit * Math.max(0, lean - 0.5) : 0, ml = Math.hypot(neck.x - hips.x, neck.y - hips.y);
    this.mid.copy(hips).lerp(neck, this.midAt); this.mid.x -= (neck.y - hips.y) / ml * bow; this.mid.y += (neck.x - hips.x) / ml * bow;
    J[HEAD].set(neck.x + this.headAt[0] + 0.03 * fold, neck.y + this.headAt[1] - 0.05 * Math.max(0, fold), neck.z);
    for (const j of [HEAD, NECK, HIPS]) J[j].applyMatrix4(root.matrixWorld); this.mid.applyMatrix4(root.matrixWorld);
    bike.gripL.getWorldPosition(J[HL]); bike.gripR.getWorldPosition(J[HR]);
    this.fwd.set(1, 0, 0).applyQuaternion(root.quaternion); this.up.set(0, 1, 0).applyQuaternion(root.quaternion); this.side.set(0, 0, 1).applyQuaternion(root.quaternion);
    this.lat.copy(J[HR]).sub(J[HL]).normalize(); this.hd.copy(this.fwd).multiplyScalar(0.94).addScaledVector(this.up, -0.34);
    for (let i = 0; i < 2; i++) this.wrist[i].copy(J[HL + i]).addScaledVector(this.hd, -0.088).addScaledVector(this.up, 0.028);      // the fist closes around the grip
    this.anchors(true);
    for (let i = 0; i < 2; i++) {
      const z = i ? 1 : -1, p = i ? bike.pegR : bike.pegL, out = Math.max(0, z * leg), kick = shaken * shaken * (0.5 + 0.5 * Math.sin(clock * 19 + i * 2.4)), down = i ? 0 : foot;
      // ankle: the arch of the boot stands on the peg; out and forward in corners; flapping when he loses it; the left one on the ground when parked
      const f = J[FL + i].set(p.x - 0.075 + 0.40 * out - 0.16 * kick, p.y + 0.118 + 0.03 * out + 0.10 * kick, p.z + z * (0.20 * out + 0.16 * kick));
      if (down > 0.001) f.lerp(d.set(p.x + 0.02, -B.chassisCoM[1] + 0.135 + 0.035, p.z + z * 0.20), down);
      f.applyMatrix4(root.matrixWorld);
      d.copy(f).sub(this.hip[i]); const l = d.length(), max = (N.th + N.sh) * 0.985; if (l > max) f.copy(this.hip[i]).addScaledVector(d, max / l);
      b.copy(this.side).multiplyScalar(z).addScaledVector(this.up, 0.02 + (this.own ? 0.30 * st + 0.12 * (1 - out) : 0)).addScaledVector(this.fwd, -0.26 + 0.1 * fold);      // elbows up and out
      ik(this.shoulder[i], this.wrist[i], N.ua, N.fa, b, J[EL + i]);
      c.copy(this.fwd).addScaledVector(this.side, z * (0.28 + 0.8 * Math.max(0, -z * rz) + 0.5 * out + 0.35 * down - 0.12 * air + 0.5 * kick)).addScaledVector(this.up, 0.25 + 0.2 * out);      // knees: grip the tank in the air
      ik(this.hip[i], f, N.th, N.sh, c, J[KL + i]);
    }
    this.look = Math.max(-0.7, Math.min(0.7, s[9] * 1.2 + leg * 0.28)); this.nod = 0.10 * air - 0.25 * fold - 0.35 * s[60];
    this.apply(root.quaternion);
  }
  /** Joints straight from the ragdoll particles. The first moments blend from the last riding pose, so nothing jumps. */
  ragdoll(s, dt = 1 / 60) {
    const J = this.J, fresh = !this.fell; if (fresh) { this.fell = J.map((j) => j.clone()); this.fade = 1; }
    for (let j = 0; j < 11; j++) { const p = d1.set(s[20 + j * 3], s[21 + j * 3], s[22 + j * 3]); if (fresh) this.fell[j].sub(p); J[j].copy(p).addScaledVector(this.fell[j], this.fade); } this.fade *= Math.exp(-9 * dt);
    this.up.copy(J[NECK]).sub(J[HIPS]).normalize(); this.side.copy(J[ER]).sub(J[EL]).normalize(); this.fwd.crossVectors(this.up, this.side).normalize(); this.side.crossVectors(this.fwd, this.up);
    this.mid.copy(J[HIPS]).lerp(J[NECK], this.midAt).addScaledVector(this.fwd, this.own ? -0.03 : 0);
    for (let i = 0; i < 2; i++) this.wrist[i].copy(J[HL + i]); this.anchors(false); this.apply(null);
  }
  /** Shoulders and hip joints. Riding, the shoulders give a little towards the hands. */
  anchors(riding) {
    const t = this._[5].copy(this.J[NECK]).sub(this.own ? this.mid : this.J[HIPS]).normalize(), [drop, wide, hip] = this.wide;
    for (let i = 0; i < 2; i++) {
      const z = i ? 1 : -1, S = this.shoulder[i].copy(this.J[NECK]).addScaledVector(t, -drop).addScaledVector(this.side, z * wide); this.hip[i].copy(this.J[HIPS]).addScaledVector(this.side, z * hip);
      if (this.own) { this.clav[i].copy(this.J[NECK]).addScaledVector(t, -this.clavAt[0]).addScaledVector(this.side, z * this.clavAt[1]); if (riding) { const q = this._[8].copy(this.wrist[i]).sub(S); S.addScaledVector(q, 0.045 / q.length()); } }
    }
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
  apply(rootQ) {
    const J = this.J, t = this._[4];
    this.bone(this.torso, J[HIPS], J[NECK], this.fwd, this.len.torso);
    if (this.own) { this.bone(this.spineB, J[HIPS], this.mid, this.fwd, this.len.sp); this.bone(this.chest, this.mid, J[NECK], this.fwd, this.len.ch); for (let i = 0; i < 2; i++) this.bone(this.cl[i], this.clav[i], this.shoulder[i], this.fwd, this.len.cl); }
    this.frame(this.pelvis, J[HIPS], t.copy(this.up).lerp(this._[3].copy(J[NECK]).sub(J[HIPS]).normalize(), 0.45), this.fwd);
    for (let i = 0; i < 2; i++) {
      this.limb(this.ua[i], this.fa[i], this.shoulder[i], J[EL + i], this.wrist[i], this.len.ua, this.len.fa, -1, i); this.limb(this.th[i], this.sh[i], this.hip[i], J[KL + i], J[FL + i], this.len.th, this.len.sh, 1, 2 + i);
      t.copy(J[KL + i]).sub(J[FL + i]).normalize(); if (rootQ) t.multiplyScalar(0.35).addScaledVector(this.up, 0.8).addScaledVector(this.fwd, 0.08); this.frame(this.ft[i], J[FL + i], t, this.fwd);
      if (rootQ) this.frame(this.hand[i], this.wrist[i], this.hd, t.copy(this.lat).multiplyScalar(i ? -1 : 1)); else this.frame(this.hand[i], this.wrist[i], this.hd.copy(this.wrist[i]).sub(J[EL + i]), t.set(1, 0, 0).applyQuaternion(this.fa[i].quaternion));
    }
    // the head stays closer to the horizon than the bike and looks into the turn
    if (rootQ) {
      t.copy(this.up).lerp(Y, 0.55).normalize(); this._[3].copy(this.fwd).addScaledVector(this.side, this.look).addScaledVector(this.up, -this.nod);
      this.frame(this.headB, J[HEAD], t, this._[3]);
    } else this.frame(this.headB, J[HEAD], t.copy(J[HEAD]).sub(J[NECK]), this.fwd);
    this.eye.copy(J[HEAD]).addScaledVector(this.fwd, -0.20).addScaledVector(this.up, 0.07);
  }
  /** Seen through his own eyes, body and head are invisible but still throw their shadow. */
  setFirstPerson(on) { if (this.inside === on) return; this.inside = on; for (const m of this.core.children) { m.userData.mat ||= m.material; m.material = on ? GHOST : m.userData.mat; } }
}
const d1 = new THREE.Vector3(), d2 = new THREE.Vector3();
/** Two-bone IK: middle joint between a and c on the side of `pole`. */
function ik(a, c, l1, l2, pole, out) {
  d1.copy(c).sub(a); let l = d1.length(); d1.multiplyScalar(1 / l); l = Math.min(l, (l1 + l2) * 0.999);
  const x = (l * l + l1 * l1 - l2 * l2) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  d2.copy(pole).addScaledVector(d1, -pole.dot(d1)).normalize();
  out.copy(a).addScaledVector(d1, x).addScaledVector(d2, h);
}
