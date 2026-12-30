// Dirt-bike handling model.
// Ported to JavaScript and adapted from "Riding Dirty" (threejs/src/sim/bike.ts),
// https://github.com/willtran87/project-riding-dirty  Copyright (c) 2026 Will Tran, MIT License.
// The full licence text is in THIRD_PARTY.md. Changes: racing-game systems (kicks, flow, tricks, manual
// gearbox) removed, course and terrain interfaces replaced, touch-friendly help levels, optional flips.
//
// Heave and pitch come from two real spring/damper wheels on the height field, so lips, whoops and
// landings behave by themselves. Yaw and roll are steered directly against a grip budget.
// yaw 0 faces -Z, + turns left. pitch + is nose up. roll + leans right.

export const G = 15;
export const WHEELBASE = 1.48, HALF = WHEELBASE / 2, COM_H = 0.62;
export const R_F = 0.35, R_R = 0.33, TRAVEL = 0.32, SAG = 0.1;
const K = G / 2 / SAG, INERTIA = 0.44, TAU = Math.PI * 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
export const approach = (a, b, step) => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));
export const wrapPi = (a) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };

export const SPEC = { accel: 8.6, vmax: 27.5, grip: 1, brake: 11, susp: 1, air: 1, stability: 1, assist: 0.55, flips: false };
/** Same order as the terrain surface index. */
export const GROUND = [
  { grip: 1.0, drag: 0.0, rough: 0.12, roost: 0.75 },   // compact dirt
  { grip: 0.88, drag: 0.5, rough: 0.30, roost: 1.35 },  // loose dirt
  { grip: 0.84, drag: 1.0, rough: 0.35, roost: 0.5 },   // grass
  { grip: 0.80, drag: 1.5, rough: 0.25, roost: 1.6 },   // sand
];
const GEAR_TOP = [0.27, 0.45, 0.64, 0.83, 1.06];
export const idle = () => ({ throttle: 0, brake: 0, steer: 0, lean: 0, preload: false });

export class Bike {
  /** guide(x, z, ahead) -> { on, yaw }: heading of the track a little further on, or on = false. */
  constructor(terrain, guide = null) {
    this.terrain = terrain; this.guide = guide; this.spec = { ...SPEC }; this.colliders = null; this.events = [];
    this.nF = [0, 1, 0]; this.nR = [0, 1, 0]; this.placeAt(0, 0, 0, 0);
  }
  get grounded() { return this.gF || this.gR; }

  placeAt(x, z, yaw, speed = 0) {
    const T = this.terrain, hx = -Math.sin(yaw), hz = -Math.cos(yaw);
    const a = T.height(x + hx * HALF, z + hz * HALF), b = T.height(x - hx * HALF, z - hz * HALF);
    this.x = x; this.z = z; this.yaw = wrapPi(yaw); this.pitch = Math.atan2(a - b, WHEELBASE);
    this.y = Math.max((a + b) / 2, T.height(x, z)) + COM_H / Math.max(0.6, Math.cos(this.pitch));
    this.vx = hx * speed * Math.cos(this.pitch); this.vz = hz * speed * Math.cos(this.pitch); this.vy = Math.sin(this.pitch) * speed;
    this.roll = this.wYaw = this.wPitch = 0; this.cF = this.cR = SAG; this.gF = this.gR = true;
    this.speed = this.vT = speed; this.vL = 0; this.load = G; this.acc = 0; this.slide = this.spinUp = 0; this.surf = T.surface(x, z); this.slopePitch = this.pitch;
    this.body = this.steer = this.lean = this.throttle = this.brake = 0; this.air = this.crashed = this.wobble = this.preload = 0; this.invuln = 1.2;
    this.gear = 1; while (this.gear < 5 && speed / this.spec.vmax > GEAR_TOP[this.gear - 1] * 0.95) this.gear++; this.rpm = 0.12; this.shiftCut = 0;
    this.wheelF = this.wheelR = this.spinF = 0; this.toLand = 0; this.landPitch = 0; this.leanT = this.flipping = this.airPitch = this.airYaw = 0; this.coyote = 0; this.tick = 0; this.events.length = 0;
  }
  crash(reason) { if (this.crashed > 0 || this.invuln > 0) return; this.crashed = 1e-4; this.events.push({ type: 'crash', reason, v: this.speed }); }

  step(dt, c) {
    this.tick++; this.invuln = Math.max(0, this.invuln - dt);
    if (this.crashed > 0) return this.tumble(dt);
    const T = this.terrain, sp = this.spec, assist = sp.assist;
    this.throttle = c.throttle; this.brake = c.brake;
    const rate = c.steer === 0 ? 9.5 : Math.sign(c.steer) !== Math.sign(this.steer) ? 11 : 6;
    this.steer = approach(this.steer, c.steer, rate * dt); this.lean = approach(this.lean, c.lean, 7 * dt); this.wobble = Math.max(0, this.wobble - dt);
    // automatic body position: +1 forward and up on the gas, -1 back on the brakes
    this.body = damp(this.body, this.grounded ? clamp(c.throttle - 1.6 * c.brake, -1, 1) * sat(Math.abs(this.vT) / 3) : 0, 6, dt);

    const cosP = Math.cos(this.pitch), sinP = Math.sin(this.pitch);
    const hx = -Math.sin(this.yaw), hz = -Math.cos(this.yaw), rx = -hz, rz = hx;     // horizontal forward / right
    const Fx = hx * cosP, Fy = sinP, Fz = hz * cosP, Ux = -hx * sinP, Uy = cosP, Uz = -hz * sinP;
    let ax = 0, ay = -G, az = 0, torque = 0;

    // ---- suspension: spring, bump stop and damper per wheel, acting along the ground normal
    const extra = c.preload && this.grounded ? 0.055 : 0;
    const wheel = (front) => {
      const sgn = front ? HALF : -HALF, r = front ? R_F : R_R, n = front ? this.nF : this.nR, drop = COM_H - r + SAG;
      const wx = this.x + Fx * sgn - Ux * drop, wy = this.y + Fy * sgn - Uy * drop, wz = this.z + Fz * sgn - Uz * drop;
      const hg = T.normal(wx, wz, n), pen = r - (wy - hg) * n[1], un = Math.max(0.45, Ux * n[0] + Uy * n[1] + Uz * n[2]);
      let comp = pen / un; const prev = front ? this.cF : this.cR, was = front ? this.gF : this.gR;
      if (comp <= 0) { if (front) { this.gF = false; this.cF = Math.max(0, prev - 2.6 * dt); } else { this.gR = false; this.cR = Math.max(0, prev - 2.6 * dt); } return 0; }
      const over = comp - TRAVEL, v = clamp((comp - (was ? prev : Math.min(prev, comp))) / dt, -9, 9);
      let f = K * Math.max(0, comp - extra) + 420 * Math.max(0, comp - 0.2) ** 2 * (0.8 + 0.4 * sp.susp) + v * (v > 0 ? 4.6 : 8.5) * (0.85 + 0.15 * sp.susp);
      if (over > 0) { f += over * 900 + Math.max(0, v) * 9; comp = TRAVEL; this.x += n[0] * over * 0.4; this.y += n[1] * over * 0.4; this.z += n[2] * over * 0.4; }
      f = clamp(f, 0, 230);
      if (front) { this.cF = comp; this.gF = true; } else { this.cR = comp; this.gR = true; }
      ax += n[0] * f; ay += n[1] * f; az += n[2] * f;
      torque += (sgn * f * (n[0] * Ux + n[1] * Uy + n[2] * Uz) + drop * 0.35 * f * (n[0] * Fx + n[1] * Fy + n[2] * Fz)) / INERTIA;
      return f;
    };
    const wasGround = this.grounded, load = wheel(true) + wheel(false), ground = this.gF || this.gR;

    // ---- average contact plane with its forward (t) and right (l) directions
    const wf = this.gF ? 1 : 0.001, wr = this.gR ? 1 : 0.001;
    let nx = this.nF[0] * wf + this.nR[0] * wr, ny = this.nF[1] * wf + this.nR[1] * wr, nz = this.nF[2] * wf + this.nR[2] * wr;
    const nl = 1 / Math.hypot(nx, ny, nz); nx *= nl; ny *= nl; nz *= nl;
    const hn = hx * nx + hz * nz, rn = rx * nx + rz * nz;
    let tx = hx - nx * hn, ty = -ny * hn, tz = hz - nz * hn; const tl = 1 / Math.hypot(tx, ty, tz); tx *= tl; ty *= tl; tz *= tl;
    let lx = rx - nx * rn, ly = -ny * rn, lz = rz - nz * rn; const ll = 1 / Math.hypot(lx, ly, lz); lx *= ll; ly *= ll; lz *= ll;
    this.slopePitch = Math.asin(clamp(ty, -1, 1)); this.surf = T.surface(this.x, this.z); const surf = GROUND[this.surf];

    if (ground && !wasGround && this.air > 0.16) this.onLand(nx, ny, nz);
    if (this.crashed > 0) return;
    if (!ground && wasGround) this.onTakeoff();
    const vT = this.vx * tx + this.vy * ty + this.vz * tz, vL = this.vx * lx + this.vy * ly + this.vz * lz;
    this.vT = ground ? vT : this.vx * hx + this.vz * hz; this.vL = vL; this.speed = Math.hypot(this.vx, this.vy, this.vz); this.engine(dt, c);

    if (ground) {
      this.coyote = 0.13; this.air = 0; this.load = damp(this.load, load, 14, dt);
      const eff = clamp(this.load, G * 0.45, G * 1.9); let mu = sp.grip * surf.grip;
      // -- drive and brakes
      const curve = Math.max(0, 1 - Math.pow(Math.max(0, vT) / sp.vmax, 2.1)); let drive = 0;
      if (this.gR) {
        const want = c.throttle * sp.accel * curve * (this.shiftCut > 0 ? 0.25 : 1), cap = mu * eff * 0.62 * 1.12; drive = Math.min(want, cap);
        this.spinUp = damp(this.spinUp, sat((want - cap * 0.72) / 5) * (0.35 + 0.65 * surf.roost) + (c.throttle > 0.5 && vT < 9 ? 0.35 : 0), 8, dt);
      } else this.spinUp = damp(this.spinUp, c.throttle * 0.4, 8, dt);
      let drag = 0.35 + 0.018 * vT + surf.drag * sat(vT / 9) * (0.55 + vT * 0.055) + (c.throttle < 0.05 ? 1.1 : 0) + surf.rough * 0.4 * (2 - sp.susp);
      if (this.slide > 0.2) drag += 1.4 * this.slide;
      let brake = c.brake * sp.brake * Math.min(1, mu + 0.12);
      if (c.brake > 0.3 && vT < 0.8 && c.throttle < 0.1) { drive = -3.2 * c.brake * sat((vT + 3) / 1.5); brake = 0; drag = 0; }   // paddle backwards
      const along = drive * dt - Math.min((brake + drag) * dt, Math.abs(vT)) * Math.sign(vT);
      this.vx += tx * along; this.vy += ty * along; this.vz += tz * along; this.acc = along / dt; torque += ((drive - (vT > 1 ? brake : 0)) * 0.12) / INERTIA;
      // -- lateral grip and steering share one budget; braking hard while turning lets the back step out
      const sliding = c.brake > 0.25 && Math.abs(this.steer) > 0.35 && vT > 6;
      this.slide = damp(this.slide, sliding ? 1 : c.throttle > 0.7 && this.slide > 0.15 && Math.abs(vL) > 1.2 ? 0.5 : 0, sliding ? 7 : 4, dt); mu *= 1 - 0.3 * this.slide;
      const latCap = mu * eff, dv = clamp(-vL / 0.055, -latCap, latCap) * dt, fix = Math.abs(dv) > Math.abs(vL) ? -vL : dv;
      this.vx += lx * fix; this.vy += ly * fix; this.vz += lz * fix;
      const bank = G * Math.max(0, rn * Math.sign(this.steer));
      const rMax = Math.min(Math.abs(vT) / 3.6, ((latCap + bank * 0.8) / Math.max(Math.abs(vT), 3.5)) * (1 + 0.55 * this.slide), 3.0);
      let wT = -this.steer * rMax * (this.gF ? 1 : 0.45); if (vT < -0.2) wT = -wT;
      wT -= Math.atan2(vL, Math.max(Math.abs(vT), 2)) * (2.4 - 1.6 * this.slide) * sat(vT / 5);
      if (assist > 0 && this.guide && Math.abs(c.steer) < 0.2 && vT > 6) {        // hands off: follow the track gently
        const g = this.guide(this.x, this.z, vT * 0.25), want = g.on ? wrapPi(g.yaw - this.yaw) : 9; if (Math.abs(want) < 0.6) wT += want * assist * 1.5;
      }
      if (this.wobble > 0) wT += Math.sin(this.tick * 0.22) * this.wobble * 0.9;
      this.wYaw = damp(this.wYaw, wT, 9.5, dt);
      const leanWant = clamp(-Math.atan((this.wYaw * vT) / G) * 1.02, -0.98, 0.98) + (this.wobble > 0 ? Math.sin(this.tick * 0.19) * this.wobble * 0.25 : 0);
      this.roll = damp(this.roll, leanWant, 8.5, dt);
      // -- weight shift, wheelies
      const rel = wrapPi(this.pitch - this.slopePitch); torque -= this.lean * 5.5 + this.body * 1.2;
      if (this.lean < -0.35 && c.throttle > 0.6 && vT > 2 && vT < 19) torque += 11 * -this.lean * sat(1.2 - rel) * (1 - smooth(0.8, 1, assist) * smooth(0.35, 0.7, rel));
      if (!this.gF && rel > 0.12) torque -= (4 + assist * 5) * smooth(0.25, 0.85, rel) * (this.lean < -0.3 ? 1 : 2.4);
      torque -= this.wPitch * (this.gF && this.gR ? 5.5 : 3.0);
      if (rel > 1.32) this.crash('Looped out'); if (rel < -1.05 && !this.gR) this.crash('Over the bars');
    } else this.fly(dt, c);

    // ---- preload: load the springs up the face, let go at the lip
    if (c.preload && this.grounded) this.preload = Math.min(1, this.preload + dt / 0.42);
    else if (this.preload > 0) {
      this.coyote -= dt;
      if (this.preload > 0.12 && (this.grounded || this.coyote > 0)) {
        const lip = sat((this.slopePitch - 0.08) / 0.25); this.vy += this.preload * (2.3 + 1.9 * lip) * (0.92 + 0.08 * sp.air); this.wPitch += 0.35 * this.preload; this.events.push({ type: 'preload', power: this.preload });
      }
      this.preload = 0;
    }

    // ---- integrate
    this.vx += ax * dt; this.vy += ay * dt; this.vz += az * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
    this.wPitch = clamp(this.wPitch + torque * dt, -9, 9); this.pitch += this.wPitch * dt; this.yaw = wrapPi(this.yaw + this.wYaw * dt);
    if (!this.gF) this.spinF = damp(this.spinF, this.brake > 0.2 ? 0 : this.vT, 1.5, dt); else this.spinF = this.vT;
    this.wheelF += this.spinF * dt / R_F; this.wheelR += ((this.gR ? this.vT : this.throttle * 24 + this.vT * 0.5) + this.spinUp * 7) * dt / R_R;
    const floor = T.height(this.x, this.z) + 0.26; if (this.y < floor) { this.y = floor; if (this.vy < 0) this.vy *= -0.05; }
    if (ground && Math.abs(wrapPi(this.pitch - this.slopePitch)) > 1.75) this.crash('Upside down');
    this.collide();
  }

  // ------------------------------------------------------------------ airborne
  onTakeoff() {
    this.air = 1e-4; this.leanT = this.flipping = this.airPitch = this.airYaw = 0; this.offX = this.x; this.offZ = this.z;
    this.wPitch *= 0.35 + 0.25 * (1 - this.spec.assist);   // rebound from the lip is softened so a neutral jump flies level
    if (this.vy > 2.5) this.events.push({ type: 'takeoff', vy: this.vy });
  }
  fly(dt, c) {
    const sp = this.spec, assist = clamp(sp.assist, 0, 1.2); this.air += dt; this.acc = 0; this.load = damp(this.load, 0, 14, dt); this.slide = damp(this.slide, 0, 4, dt); this.spinUp = damp(this.spinUp, c.throttle * 0.4, 8, dt);
    if (this.tick % 4 === 0) this.predict(); if (this.air < 0.05) return;
    const L = this.lean, cap = 7.4 * (0.9 + 0.1 * sp.air);
    if (sp.flips) {                                         // holding the lean with enough air underneath commits to a flip
      this.leanT = Math.abs(L) > 0.6 && Math.sign(L) === Math.sign(this.leanT || L) ? this.leanT + Math.sign(L) * dt : 0;
      if (!this.flipping && Math.abs(this.leanT) > (L > 0 ? 0.42 : 0.3) && this.toLand > 0.9) this.flipping = Math.sign(L);
    }
    if (Math.abs(L) < 0.3) this.flipping = 0;
    if (this.flipping) this.wPitch = clamp(this.wPitch - L * 16 * sp.air * dt, -cap, cap);
    else {                                                  // the rider flies the bike along its path and matches the landing
      const path = Math.atan2(this.vy, Math.max(3, Math.hypot(this.vx, this.vz))) * 0.55;
      const want = lerp(path, this.landPitch, sat(1.25 - this.toLand)) - L * 0.34 * (1 - sat(assist * 1.4) * 0.7 * sat(1.3 - this.toLand * 2.6));
      let diff = wrapPi(want - this.pitch); if (Math.abs(this.airPitch) > 2.2 && Math.sign(diff) !== Math.sign(this.airPitch) && Math.abs(diff) > 1.2) diff += Math.sign(this.airPitch) * TAU;
      const k = 7 + 30 * assist; this.wPitch = clamp(this.wPitch + (diff * k - this.wPitch * 2 * Math.sqrt(k) * 0.9) * dt, -cap * 1.15, cap * 1.15);
    }
    this.wPitch += (c.throttle * 0.5 - c.brake * 2.6) * dt;
    // steering in the air whips the bike sideways; it comes home on release
    const rel = wrapPi(this.yaw - Math.atan2(-this.vx, -this.vz)), S = this.steer, k = S !== 0 ? 16 : 14 + 16 * assist;
    if (Math.hypot(this.vx, this.vz) > 2) this.wYaw += ((-S * 0.72 - rel) * k - this.wYaw * 2 * Math.sqrt(k)) * dt; this.roll = damp(this.roll, S * 0.95 * sat(this.air * 3), S !== 0 ? 4.5 : 5 + 3 * assist, dt);
    this.airPitch += this.wPitch * dt; this.airYaw += this.wYaw * dt;
    if (this.vy > 0 && this.air < 0.5 && L > 0.3 && Math.abs(S) > 0.35) this.vy -= 7.5 * dt;                 // scrub
  }
  /** Ballistic look-ahead: when and at what slope will we touch down? */
  predict() {
    let { x, y, z, vy } = this, t = 0; const dt = 0.05, T = this.terrain;
    for (; t < 3; t += dt) { vy -= G * dt; x += this.vx * dt; z += this.vz * dt; y += vy * dt; if (y - COM_H < T.height(x, z)) break; }
    this.toLand = t; const hx = -Math.sin(this.yaw) * 0.8, hz = -Math.cos(this.yaw) * 0.8; this.landPitch = Math.atan2(T.height(x + hx, z + hz) - T.height(x - hx, z - hz), 1.6);
  }
  onLand(nx, ny, nz) {
    const air = this.air, sp = this.spec, impact = Math.max(0, -(this.vx * nx + this.vy * ny + this.vz * nz));
    const dp = wrapPi(this.pitch - this.slopePitch), dy = this.speed > 4 ? wrapPi(this.yaw - Math.atan2(-this.vx, -this.vz)) : 0, flips = Math.round(this.airPitch / TAU);
    this.pitch = this.slopePitch + dp; const tol = 1 + 0.25 * sp.assist + 0.12 * (sp.susp - 1); this.air = 0;
    if (Math.max(Math.abs(dp) / 0.98, Math.abs(dy) / 1.1, Math.abs(this.roll) / 1.1, impact / 17.5) / tol > 1) return this.crash(Math.abs(dp) / 0.98 >= impact / 17.5 ? (dp > 0 ? 'Landed on the back wheel' : 'Nosed in') : 'Hard landing');
    const q = sat(1 - (Math.abs(dp) * 0.95 + Math.abs(dy) * 0.55 + Math.max(0, impact - 3.5) / 13) / tol), grade = q > 0.73 ? 'perfect' : q > 0.47 ? 'clean' : 'rough';
    if (grade === 'rough') { const keep = 1 - 0.6 * (0.5 - q); this.vx *= keep; this.vz *= keep; this.wobble = Math.max(0, 0.5 - q) * 1.4 * (1.3 - 0.4 * sp.stability); }
    this.wPitch *= 0.4; this.events.push({ type: 'landing', v: impact, grade, air, flips, dist: Math.hypot(this.x - this.offX, this.z - this.offZ) });
  }

  // ------------------------------------------------------------------ systems
  engine(dt, c) {
    this.shiftCut = Math.max(0, this.shiftCut - dt); const v = Math.abs(this.vT) / this.spec.vmax;
    const change = (g) => { this.shiftCut = g > this.gear ? 0.07 : 0.03; this.gear = g; this.events.push({ type: 'shift' }); };
    if (this.grounded) { if (this.gear < 5 && v > GEAR_TOP[this.gear - 1] * 0.95) change(this.gear + 1); else if (this.gear > 1 && v < GEAR_TOP[this.gear - 2] * 0.72) change(this.gear - 1); }
    const slip = this.grounded ? this.spinUp * 0.16 : c.throttle * 0.35;
    this.rpm = damp(this.rpm, clamp(0.13 + (v / GEAR_TOP[this.gear - 1]) * 0.82 + slip + (v < 0.12 ? c.throttle * 0.3 : 0), 0.11, 1.08), this.shiftCut > 0 ? 22 : 13, dt);
  }
  collide() {
    if (!this.colliders) return;
    for (const o of this.colliders.near(this.x, this.z)) {
      const dx = this.x - o.x, dz = this.z - o.z, R = o.r + 0.42, d2 = dx * dx + dz * dz; if (d2 > R * R || this.y - COM_H - this.terrain.height(o.x, o.z) > o.h) continue;
      const d = Math.sqrt(d2) || 0.01, ux = dx / d, uz = dz / d, vn = this.vx * ux + this.vz * uz; this.x = o.x + ux * R; this.z = o.z + uz * R; if (vn >= 0) continue;
      this.vx -= ux * vn * 1.25; this.vz -= uz * vn * 1.25; if (vn < -1.5) this.events.push({ type: 'bump', v: -vn }); if (vn < -10.5) this.crash(o.what || 'Hit a tree'); else if (vn < -4) this.wobble = Math.max(this.wobble, 0.35);
    }
  }
  /** Riderless bike slides to a stop on its side. */
  tumble(dt) {
    this.crashed += dt; const T = this.terrain, g = T.height(this.x, this.z) + 0.34; this.vy -= G * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
    if (this.y < g) {
      this.y = g; this.vy = Math.abs(this.vy) * 0.28; const f = Math.exp(-2.6 * dt - (this.vy > 1 ? 0.12 : 0)); this.vx *= f; this.vz *= f; this.wPitch = damp(this.wPitch, 0, 5, dt);
      this.pitch = damp(this.pitch, this.slopePitch + Math.round((this.pitch - this.slopePitch) / TAU) * TAU, 5, dt); this.roll = damp(this.roll, this.roll >= 0 ? 1.42 : -1.42, 7, dt); this.wYaw = damp(this.wYaw, 0, 2.5, dt);
    }
    this.pitch += this.wPitch * dt; this.yaw += this.wYaw * dt; this.speed = Math.hypot(this.vx, this.vz); this.vT = this.speed; this.rpm = damp(this.rpm, 0.1, 3, dt); this.wheelR += 6 * dt; this.throttle = 0; this.collide();
  }
}

/** Upright cylinders in a coarse grid. */
export class Colliders {
  constructor(list, cell = 8) { this.c = cell; this.m = new Map(); this.none = []; for (const o of list) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = this.key(o.x + i * cell, o.z + j * cell); if (!this.m.has(k)) this.m.set(k, []); this.m.get(k).push(o); } }
  key(x, z) { return Math.floor(x / this.c) * 4096 + Math.floor(z / this.c); }
  near(x, z) { return this.m.get(this.key(x, z)) || this.none; }
}
