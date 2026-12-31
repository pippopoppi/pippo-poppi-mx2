// Dirt-bike handling model.
// Ported to JavaScript and adapted from "Riding Dirty" (threejs/src/sim/bike.ts),
// https://github.com/willtran87/project-riding-dirty  Copyright (c) 2026 Will Tran, MIT License.
// The full licence text is in THIRD_PARTY.md. Changes: racing-game systems (kicks, flow, tricks, manual
// gearbox) removed, course and terrain interfaces replaced, touch-friendly help levels, optional flips,
// weight transfer, power slides, low-sides, high-sides, front-wheel wash-outs, a rider who can lose control.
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

export const SPEC = { accel: 8.6, vmax: 27.5, grip: 1, brake: 11, susp: 1, agile: 1, air: 1, stability: 1, assist: 0.55, nerve: 1, flips: false };
/** Same order as the terrain surface index. */
export const GROUND = [
  { grip: 1.0, drag: 0.0, rough: 0.12, roost: 0.75 },   // compact dirt
  { grip: 0.88, drag: 0.5, rough: 0.30, roost: 1.35 },  // loose dirt
  { grip: 0.84, drag: 1.0, rough: 0.35, roost: 0.5 },   // grass
  { grip: 0.84, drag: 0.7, rough: 0.25, roost: 1.6 },   // sand
];
/** What makes the bike heavy. Lengths in metres, inertia in kg m2, mass in kg with rider and fuel (a 450 weighs 103 kg dry).
 *  spread: how far the mass lies from its centre (more = slower to lean). pull: how hard the rider can tip the bike, as a share of the weight. reach: how briskly he aims for the lean he wants.
 *  wheels: spin inertia of both wheels and engine; gyro: how much of that is felt (1 = by the book, hardly noticeable in a game). roll: metres a tyre rolls before its grip is there (twice that in sand).
 *  rut: how much the walls of a rut turn the front wheel; rail: extra grip in one. */
export const HEFT = { mass: 190, spread: 0.32, pull: 0.40, reach: 5.8, wheels: 1.3, gyro: 14, roll: 0.9, rut: 1.5, rail: 0.22 };
const ROLL_I = COM_H * COM_H + HEFT.spread * HEFT.spread;      // roll inertia about the tyres, per kg
/** Springs and shocks, all per kg of bike and rider, wheel by wheel. Wheels 15 and 20 kg and tyres of 30 kN/m after the motocross model of J. K. Moore (UC Davis, EME 171); damping after the curves measured on a motocross bike by Vasquez et al. (University of Trento):
 *  in: first half metre per second of squeezing, fast: beyond that, where the valves open, out: coming back up; oil: extra damping at the end of the travel, cone: slower return from deep down, so that a hard landing does not throw the bike up again. SQUASH: how much a tyre gives at rest. kick: a wheel thrown up faster than this (m/s) unsettles the bike. */
export const SHOCK = { wheelF: 0.079, wheelR: 0.105, tyre: 160, rubber: 1.6, fork: { in: 8.5, fast: 4.1, out: 4.4 }, shock: { in: 8.0, fast: 4.0, out: 6.0 }, oil: 9, cone: 2.2, kick: 3.6 };
const SQUASH = K * SAG / SHOCK.tyre, SUB = 4;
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
    this.roll = this.wYaw = this.wPitch = 0; this.cF = this.cR = SAG; this.uF = this.uR = this.knock = 0; this.gF = this.gR = true;
    this.speed = this.vT = speed; this.vL = 0; this.load = G; this.acc = 0; this.slide = this.spinUp = 0; this.surf = T.surface(x, z); this.slopePitch = this.pitch;
    this.body = this.steer = this.lean = this.throttle = this.brake = 0; this.air = this.crashed = this.wobble = this.preload = 0; this.invuln = 1.2;
    this.gear = 1; while (this.gear < 5 && speed / this.spec.vmax > GEAR_TOP[this.gear - 1] * 0.95) this.gear++; this.rpm = 0.12; this.shiftCut = 0;
    this.wheelF = this.wheelR = this.spinF = 0; this.toLand = 0; this.landPitch = 0; this.leanT = this.flipping = this.airPitch = this.airYaw = 0; this.coyote = 0; this.tick = 0; this.events.length = 0;
    this.upset = this.wash = this.beta = this.snapT = this.wRoll = this.vRoll = 0; this.front = 0.5; this.rail = this.wall = 0; this.tip = 0; this.since = 1; this.fall = null;
  }
  /** how: 'front' over the bars, 'high' thrown up and sideways, 'low' slides away, 'back' looped, undefined = thrown off. side: +1 falls to the right. */
  crash(reason, how, side = Math.sign(this.roll) || 1) {
    if (this.crashed > 0 || this.invuln > 0) return; this.crashed = 1e-4; const v = Math.min(this.speed, 22); this.fall = { how, side };
    if (how === 'front') { this.wPitch = -3.5 - v * 0.22; this.vy = Math.max(this.vy, 1.2 + v * 0.1); } else if (how === 'back') this.wPitch = Math.max(this.wPitch, 3.5);
    else if (how === 'high') { this.vy = Math.max(this.vy, 2.6 + v * 0.06); this.wYaw += side * -2.5; this.wPitch = -1.5; } else if (how === 'low') this.wYaw += side * -1.6; else { this.wPitch += this.wPitch < 0 ? -1.5 : 1; this.wYaw += side; }
    this.wRoll = side * (how === 'high' ? 7 : how === 'low' ? 5 : 3); this.events.push({ type: 'crash', reason, how, side, v: this.speed });
  }
  /** Something unsettled the bike. It shakes; the rider calms it down, or loses it when too much comes at once. */
  shake(k) { if (this.invuln > 0) return; this.upset += k / this.spec.nerve; }

  step(dt, c) {
    this.tick++; this.since += dt; this.knock -= dt; this.invuln = Math.max(0, this.invuln - dt);
    if (this.crashed > 0) return this.tumble(dt);
    const T = this.terrain, sp = this.spec, assist = sp.assist;
    this.throttle = c.throttle; this.brake = c.brake;
    const rate = c.steer === 0 ? 9.5 : Math.sign(c.steer) !== Math.sign(this.steer) ? 11 : 6;
    this.steer = approach(this.steer, c.steer, rate * dt); this.lean = approach(this.lean, c.lean, 7 * dt); this.wobble = Math.max(0, this.wobble - dt);
    this.upset = Math.max(0, this.upset - dt * (0.32 + 0.45 * this.upset) * (this.grounded ? 1 : 0.35) * (Math.abs(this.steer) > 0.6 ? 0.6 : 1)); if (this.upset > 1) return this.crash(this.snapT > 0 ? 'Thrown off: high-side' : 'Lost control', this.snapT > 0 ? 'high' : undefined);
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
      const hg = T.normal(wx, wz, n), un = Math.max(0.45, Ux * n[0] + Uy * n[1] + Uz * n[2]), pen = (r + SQUASH - (wy - hg) * n[1]) / un, was = front ? this.gF : this.gR, mw = front ? SHOCK.wheelF : SHOCK.wheelR;
      let c = front ? this.cF : this.cR, v = front ? this.uF : this.uR, f = 0, grip = 0, fast = 0; const h = dt / SUB, set = front ? SHOCK.fork : SHOCK.shock, k = 0.85 + 0.15 * sp.susp;
      // the ground pushes the tyre, the tyre pushes the wheel, the wheel pushes spring and damper, and only those push the bike
      for (let q = 0; q < SUB; q++) {
        const tyre = pen - c; let up = tyre > 0 ? SHOCK.tyre * tyre + 1100 * Math.max(0, tyre - 0.10) : 0; if (up > 0) up = Math.max(0, up - v * SHOCK.rubber);
        let s = K * Math.max(0, c - extra) + 420 * Math.max(0, c - 0.2) ** 2 * (0.8 + 0.4 * sp.susp) + (v > 0 ? set.in * Math.min(v, 0.5) + set.fast * Math.max(0, v - 0.5) : set.out * v * (1 + SHOCK.cone * sat((c - 0.14) / 0.12))) * k + SHOCK.oil * sat((c - 0.24) / 0.08) * Math.max(0, v); if (c > TRAVEL) s += (c - TRAVEL) * (v > 0 ? 900 : 250);
        s = Math.max(c > 0 ? -12 : 0, s); v = clamp(v + (up - s) / mw * h, -9, 9); c += v * h; if (c < 0) { c = 0; v = Math.max(0, v); } else if (c > TRAVEL + 0.03) { c = TRAVEL + 0.03; v = Math.min(0, v); }
        f += s / SUB; grip += up / SUB; if (v > fast) fast = v;
      }
      const on = pen - c > 0; if (front) { this.cF = c; this.uF = v; this.gF = on; } else { this.cR = c; this.uR = v; this.gR = on; }
      const deep = pen - TRAVEL - 0.10; if (deep > 0) { this.x += n[0] * deep * 0.4; this.y += n[1] * deep * 0.4; this.z += n[2] * deep * 0.4; }
      if (was && on && fast > SHOCK.kick && this.since > 0.3) { this.shake((fast - SHOCK.kick) * dt * 1.5 / sp.susp); if (fast > SHOCK.kick + 0.4 && this.knock <= 0) { this.knock = 0.16; this.events.push({ type: 'knock', v: fast, front }); } }          // kicked by rocks, whoops and square edges
      if (!on && !f) return 0; f = clamp(f, 0, 230);
      ax += n[0] * f; ay += n[1] * f; az += n[2] * f;
      torque += (sgn * f * (n[0] * Ux + n[1] * Uy + n[2] * Uz) + drop * 0.35 * f * (n[0] * Fx + n[1] * Fy + n[2] * Fz)) / INERTIA;
      return grip;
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
      const eff = clamp(this.load, G * 0.45, G * 1.9); let mu = sp.grip * surf.grip * (1 + HEFT.rail * this.rail) * (1 + 0.16 * (sp.susp - 1));      // good suspension keeps the tyres on the ground
      // -- drive and brakes
      const curve = Math.max(0, 1 - Math.pow(Math.max(0, vT) / sp.vmax, 2.1)); let drive = 0;
      if (this.gR) {
        const want = c.throttle * sp.accel * curve * (this.shiftCut > 0 ? 0.25 : 1), cap = mu * eff * 0.62 * 1.12; drive = Math.min(want, cap);
        this.spinUp = damp(this.spinUp, sat((want - cap * 0.72) / 5) * (0.35 + 0.65 * surf.roost) + (c.throttle > 0.5 && vT < 9 ? 0.35 : 0), 8, dt);
      } else this.spinUp = damp(this.spinUp, c.throttle * 0.4, 8, dt);
      let drag = 0.35 + 0.018 * vT + surf.drag * sat(vT / 9) * (0.55 + vT * 0.055) + (c.throttle < 0.05 ? 1.1 : 0) + surf.rough * (0.4 + 1.6 * (1 - sp.susp));
      if (this.slide > 0.2) drag += 1.4 * this.slide;
      let brake = c.brake * sp.brake * Math.min(1, mu + 0.12);
      if (c.brake > 0.3 && vT < 0.8 && c.throttle < 0.1) { drive = -3.2 * c.brake * sat((vT + 3) / 1.5); brake = 0; drag = 0; }   // paddle backwards
      const along = drive * dt - Math.min((brake + drag) * dt, Math.abs(vT)) * Math.sign(vT);
      this.vx += tx * along; this.vy += ty * along; this.vz += tz * along; this.acc = along / dt; torque += ((drive * 0.42 - (vT > 1 ? brake : 0) * 0.75) * COM_H) / INERTIA;      // weight goes back on the gas and forward on the brakes: squat and dive
      // -- lateral grip and steering share one budget; braking hard while turning lets the back step out
      const sliding = c.brake > 0.25 && Math.abs(this.steer) > 0.35 && vT > 6, bankG = G * Math.max(0, rn * Math.sign(this.roll));
      // each tyre has one budget for turning and for driving or braking; what a berm carries is free
      const asked = Math.abs(this.steer) * Math.min(vT * vT / 3.6, mu * eff + bankG * 0.8), side = Math.max(0, Math.max(Math.abs(this.wYaw * vT), asked) - bankG * 0.8) / (mu * eff), power = this.gR ? drive / (mu * eff * 0.69) : 0, stop = brake / (mu * eff) * Math.min(1, SPEC.brake / sp.brake), fast = sat((vT - 5) / 5);
      const spin = sat((Math.hypot(side, power * 1.05) - 1.05) * 5) * fast * (1 - 0.55 * sat(assist - 0.55) / 0.45);
      this.slide = damp(this.slide, Math.max(sliding ? 1 : 0, spin, c.throttle > 0.7 && this.slide > 0.15 && Math.abs(vL) > 1.2 ? 0.5 : 0), sliding ? 7 : 4, dt); mu *= 1 - 0.3 * this.slide;
      this.beta = vT > 3 ? Math.atan2(vL, vT) : 0; const slip = Math.abs(this.beta), lean = Math.sign(this.roll) || 1;
      if (slip > 0.72 * Math.sqrt(sp.nerve) && vT > 6.5 && this.air === 0) return this.crash('Slid out', 'low', lean);
      // front wheel: hard on the brakes while leaned over
      this.wash = Math.max(0, this.wash + (this.gF && c.brake > 0.3 ? (Math.hypot(side, stop * 0.95) / clamp(0.55 + 0.9 * this.front, 1, 1.18) - 1.10) * 7 * fast : -2.5) * dt); if (this.wash > sp.nerve) return this.crash('Front wheel washed out', 'low', lean);
      // sideways and suddenly off the gas: the tyre bites and snaps the bike upright
      this.snapT = Math.max(0, this.snapT - dt); if (slip > 0.30 && vT > 8 && c.throttle < 0.1 && c.brake < 0.1) { this.snapT = 0.25; this.shake((slip - 0.18) * 9 * dt); }
      const latCap = mu * eff * (1 + 0.5 * (sp.agile - 1)), dv = clamp(-vL / 0.055, -latCap, latCap) * dt, fix = Math.abs(dv) > Math.abs(vL) ? -vL : dv;
      this.vx += lx * fix; this.vy += ly * fix; this.vz += lz * fix;
      const bank = G * Math.max(0, rn * Math.sign(this.steer));
      // weight moves to the front wheel on the brakes, which then bites, and to the back on the gas, which makes the bike run wide
      this.front = damp(this.front, clamp(0.5 - this.acc * COM_H / (WHEELBASE * G), 0.2, 0.85), 9, dt); const bite = clamp(0.55 + 0.9 * this.front, 0.76, 1.18);
      const rMax = Math.min(Math.abs(vT) / 3.6, ((latCap * bite + bank * 0.8) / Math.max(Math.abs(vT), 3.5)) * (1 + 1.0 * this.slide), 3.0);
      let ask = -this.steer * rMax * (this.gF ? 1 : 0.45); if (vT < -0.2) ask = -ask;
      let wT = 0; const right = -Math.atan2(vL - this.wYaw * vT * 0.055, Math.max(Math.abs(vT), 2)) * (2.4 - 2.0 * this.slide) * sat(vT / 5);
      if (assist > 0 && this.guide && Math.abs(c.steer) < 0.2 && vT > 6) {        // hands off: follow the track gently
        const g = this.guide(this.x, this.z, vT * 0.25), want = g.on ? wrapPi(g.yaw - this.yaw) : 9; if (Math.abs(want) < 0.6) ask += want * assist * 1.5;
      }
      // leaning: the rider pushes towards the lean this turn needs, the mass resists, and the spinning wheels resist more the faster they turn. Only the lean he really has turns the bike; at walking pace the bars do, and in a slide the back wheel swings round by itself
      const heavy = lerp(1, 0.62, sat((assist - 0.55) / 0.45)) / sp.agile, k = HEFT.reach / heavy, most = HEFT.pull * G * COM_H / ROLL_I / heavy, gyro = HEFT.gyro * heavy * HEFT.wheels * Math.abs(vT) / (R_F * HEFT.mass * ROLL_I * 4);
      const shake = Math.max(this.wobble, this.upset * 0.75), leanWant = clamp(-Math.atan((ask * vT) / G) * 1.02, -0.98, 0.98) + Math.sin(this.tick * 0.19) * shake * 0.28;
      this.vRoll += clamp((leanWant - this.roll) * k * k - this.vRoll * 2 * k, -most, most) * dt; this.vRoll *= Math.exp(-gyro * dt); this.roll += this.vRoll * dt;
      const slow = 1 - smooth(2, 6, Math.abs(vT)), turn = clamp(-Math.tan(clamp(this.roll, -1, 1) / 1.02) * G / (Math.abs(vT) < 1 ? 1 : vT), -3, 3); wT = lerp(turn, ask * lerp(1, 1.12 / bite, sat(this.slide * 2)), Math.max(slow, sat(this.slide * 2.2))) * (this.gF ? 1 : 0.6) + right;
      this.ruts(rx, rz, dt); wT -= this.wall * HEFT.rut * sat(vT / 4); if (shake > 0) wT += Math.sin(this.tick * 0.22) * shake * 1.1;
      this.wYaw = damp(this.wYaw, wT, clamp(Math.abs(vT) / (HEFT.roll * (this.surf === 3 ? 2 : 1)), 6, 15), dt);      // the tyres need a little way before they pull
      // -- weight shift, wheelies
      const rel = wrapPi(this.pitch - this.slopePitch); torque -= this.lean * 5.5 + this.body * 1.2;
      if (this.lean < -0.35 && c.throttle > 0.6 && vT > 2 && vT < 19) torque += 11 * -this.lean * sat(1.2 - rel) * (1 - smooth(0.8, 1, assist) * smooth(0.35, 0.7, rel));
      if (!this.gF && rel > 0.12) torque -= (4 + assist * 5) * smooth(0.25, 0.85, rel) * (this.lean < -0.3 ? 1 : 2.4);
      torque -= this.wPitch * (this.gF && this.gR ? 2.6 : 2.2);
      // must last a moment: leaving a lip above a ravine, the ground below drops away in an instant while the bike is fine
      this.tip = rel > 1.2 || (rel < -0.80 && !this.gR) ? this.tip + dt : 0; if (this.tip > 0.10) rel > 0 ? this.crash('Looped out', 'back') : this.crash('Over the bars', 'front');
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

  /** Ruts under the wheels: wall = how steeply the front wheel is pushed to the right (+) or left, rail = how deep both wheels sit in one. */
  ruts(rx, rz, dt) {
    const T = this.terrain; if (!T.worn) return; const g = this._g ||= [0, 0], hx = rz, hz = -rx, a = T.worn(this.x + hx * HALF, this.z + hz * HALF, g), push = this.gF ? clamp(-(g[0] * rx + g[1] * rz), -0.8, 0.8) : 0, b = T.worn(this.x - hx * HALF, this.z - hz * HALF);
    this.wall = damp(this.wall, push, 14, dt); this.rail = damp(this.rail, sat((-0.04 - (a + b) / 2) / 0.12), 8, dt);
  }

  // ------------------------------------------------------------------ airborne
  onTakeoff() {
    this.vRoll = 0;
    this.air = 1e-4; this.leanT = this.flipping = this.airPitch = this.airYaw = 0; this.offX = this.x; this.offZ = this.z;
    this.wPitch *= 0.35 + 0.35 * (1 - this.spec.assist);   // rebound from the lip is softened so a neutral jump flies nearly level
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
      const k = 4 + 26 * assist * Math.sqrt(assist); this.wPitch = clamp(this.wPitch + (diff * k - this.wPitch * 2 * Math.sqrt(k) * 0.9) * dt, -cap * 1.15, cap * 1.15);
    }
    // the wheels are gyroscopes: gas lifts the nose, the brake drops it
    this.wPitch += ((c.throttle - 0.3) * 4.5 - c.brake * 9) * (0.5 + 0.5 * sat(assist * 2)) * dt;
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
    const dp = wrapPi(this.pitch - this.slopePitch), dy = Math.hypot(this.vx, this.vz) > 4 ? wrapPi(this.yaw - Math.atan2(-this.vx, -this.vz)) : 0, flips = Math.round(this.airPitch / TAU);
    this.pitch = this.slopePitch + dp; const tol = Math.sqrt(sp.nerve) * (1 + 0.4 * (sp.susp - 1)); this.air = 0; this.since = 0;
    // every error counts, and they add up. The nose is less forgiving than the tail
    const eP = Math.abs(dp) / (dp > 0 ? 0.80 : 0.50), eS = Math.hypot(dy / 0.60, this.roll / 0.80), eV = Math.max(0, impact - 6) / 8.5, bad = Math.hypot(eP, eS, eV) / tol, worst = Math.max(eP, eS, eV);
    if (bad > 1 && this.invuln <= 0) return worst === eP ? (dp > 0 ? this.crash('Landed on the back wheel', 'back') : this.crash('Nosed in', 'front')) : worst === eS ? this.crash('Landed sideways', 'high') : this.crash('Hard landing', dp < 0 ? 'front' : undefined);
    if (bad > 0.55) this.shake((bad - 0.5) * 1.5 * sp.nerve);
    const q = sat(1 - (Math.abs(dp) * 0.95 + Math.abs(dy) * 0.55 + Math.max(0, impact - 3.5) / 13) / (1 + 0.25 * sp.assist)), grade = q > 0.73 ? 'perfect' : q > 0.47 ? 'clean' : 'rough';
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
      this.vx -= ux * vn * 1.25; this.vz -= uz * vn * 1.25; if (vn < -1.5) this.events.push({ type: 'bump', v: -vn }); if (vn < -7.5 * Math.sqrt(this.spec.nerve)) this.crash(o.what || 'Hit a tree', vn < -11 ? 'front' : undefined); else if (vn < -2.5) this.shake((-vn - 1.5) / 7);
    }
  }
  /** Riderless bike: tumbles while it is fast, then slides to a stop on its side. */
  tumble(dt) {
    this.crashed += dt; const T = this.terrain, g = T.height(this.x, this.z) + 0.34; this.vy -= G * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
    if (this.y < g) {
      const v = Math.hypot(this.vx, this.vz), hit = -this.vy, slow = 1 - sat((v - 3) / 11), low = this.fall?.how === 'low'; this.y = g; this.vy = hit * (low ? 0.1 : 0.34); const f = Math.exp(-(low ? 1.3 : 2.2) * dt - (hit > 1.5 ? 0.09 : 0)); this.vx *= f; this.vz *= f;
      if (hit > 2.2 && !low) { this.vy += Math.min(1.6, v * 0.09); this.wPitch += (this.wPitch < 0 ? -1 : 1) * v * 0.13; this.wYaw += this.fall.side * v * 0.07; }      // a wheel or the bars dig in: it kicks up again
      const k = 1.2 + 5.5 * slow; this.wPitch = damp(this.wPitch, 0, k, dt); this.wRoll = damp(this.wRoll, 0, 6, dt); const rest = this.fall?.side >= 0 ? 1.42 : -1.42;
      this.pitch = damp(this.pitch, this.slopePitch + Math.round((this.pitch - this.slopePitch) / TAU) * TAU, k * (low ? 1.6 : 0.9), dt); this.roll = damp(this.roll, rest, low ? 9 : 2 + 5 * slow, dt); this.wYaw = damp(this.wYaw, 0, 1.6 + 1.5 * slow, dt);
    }
    this.wPitch = clamp(this.wPitch, -11, 11); this.wYaw = clamp(this.wYaw, -7, 7); this.roll = clamp(this.roll + this.wRoll * dt, -1.6, 1.6); this.pitch += this.wPitch * dt; this.yaw += this.wYaw * dt; this.speed = Math.hypot(this.vx, this.vz); this.vT = this.speed; this.rpm = damp(this.rpm, 0.1, 3, dt); this.wheelR += 14 * Math.exp(-this.crashed * 1.2) * dt; this.wheelF += 9 * Math.exp(-this.crashed) * dt; this.throttle = 0; this.collide();
  }
}

/** Upright cylinders in a coarse grid. */
export class Colliders {
  constructor(list, cell = 8) { this.c = cell; this.m = new Map(); this.none = []; for (const o of list) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = this.key(o.x + i * cell, o.z + j * cell); if (!this.m.has(k)) this.m.set(k, []); this.m.get(k).push(o); } }
  key(x, z) { return Math.floor(x / this.c) * 4096 + Math.floor(z / this.c); }
  near(x, z) { return this.m.get(this.key(x, z)) || this.none; }
}
