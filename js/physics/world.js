import { PHYS, BIKE as B, RIDER, HELP } from '../config.js';
import { Bike, COM_H, SAG, WHEELBASE, G, clamp, damp, sat } from './bike.js';
import { GEO } from './geometry.js';
import { Ragdoll } from './ragdoll.js';
import { V, set, quatToMat, mulMV } from './math.js';

const SNAP = 20 + 33, CR = Math.cos(B.rake), RPM_IDLE = 1700, RPM_RANGE = 11400;
const wheel = () => ({ contact: true, N: 880, kappa: 0, alpha: 0, slipV: 0, surf: 0, spin: 0, point: V(), n: set(V(), 0, 1, 0), t: set(V(), 1, 0, 0), sv: set(V(), 0, 0, 1) });
const off = V();

/**
 * Fixed-step loop around the handling model. Turns its state (yaw, pitch, roll, spring travel) into the
 * chassis pose, fork, swingarm, rider posture and wheel data that graphics, sound and particles read.
 */
export class World {
  constructor(track) {
    this.track = track; this.terrain = track.terrain;
    const L = track.line, T = track.terrain, res = { on: false, yaw: 0 };
    const guide = track.kind === 'circuit' ? (x, z, ahead) => {
      const k = T.index(x, z), s = T.s[k]; res.on = s >= 0 && T.edge[k] < 1; if (res.on) res.yaw = track.heading(Math.floor((s + ahead) / L.ds) % L.n) - Math.PI / 2; return res;
    } : null;
    const sim = this.sim = new Bike(T, guide);
    this.input = { steer: 0, throttle: 0, brake: 0, lean: 0, preload: false };
    this.bike = {                              // what the rest of the game sees
      input: this.input, terrain: T, pos: V(), vel: V(), com: V(), comVel: V(), w: V(), q: new Float64Array([0, 0, 0, 1]), R: new Float64Array(9),
      heading: 0, lean: 0, pitch: 0, upY: 1, steer: 0, speed: 0, forwardSpeed: 0, rpm: 0, airTime: 0, crashed: false,
      gearbox: { gear: 1, cutting: false }, engine: { dead: false, throttle: 0, limiting: false }, front: wheel(), rear: wheel(),
      rider: { attached: true, standing: false, stand: 0, rel: V(), pos: V(), vel: V() },
    };
    this.ragdoll = new Ragdoll(); this.prev = new Float64Array(SNAP); this.curr = new Float64Array(SNAP); this.view = new Float64Array(SNAP);
    this.acc = 0; this.time = 0; this.events = []; this.onStep = null; this.crashReason = ''; this.bad = false; this.t = { crash: 0 };
    this.body = { x: 0, vx: 0, y: 0, vy: 0, z: 0, up: 0, stand: 0 }; this.pivot = 0; this.setHelp('normal');
  }
  setHelp(name, flips = false) { Object.assign(this.sim.spec, HELP[name] || HELP.normal, { flips }); }
  /** heading: angle of travel, 0 = +x, + turns left */
  spawn(x, z, heading, speed = 0) {
    this.sim.placeAt(x, z, heading - Math.PI / 2, speed); this.ragdoll.active = false; this.t.crash = 0; this.bad = false; this.acc = 0;
    Object.assign(this.body, { x: 0, vx: 0, y: 0, vy: 0, z: 0, up: 0, stand: 0 }); this.pivot = 0; this.bike.rider.attached = true; this.derive(0); this.snapshot(this.curr); this.prev.set(this.curr); this.view.set(this.curr);
  }
  update(frameDt) {
    this.acc += clamp(frameDt, 0, 0.1); let n = 0;
    while (this.acc >= PHYS.step - 1e-9) { if (n++ >= PHYS.maxCatchUp) { this.acc = 0; break; } this.acc -= PHYS.step; this.step(); }
    const a = clamp(this.acc / PHYS.step, 0, 1), { prev, curr, view } = this; for (let i = 0; i < SNAP; i++) view[i] = prev[i] + (curr[i] - prev[i]) * a;
    let d = 0, l = 0; for (let i = 3; i < 7; i++) d += prev[i] * curr[i]; const s = d < 0 ? -1 : 1;
    for (let i = 3; i < 7; i++) { view[i] = prev[i] * (1 - a) + curr[i] * a * s; l += view[i] * view[i]; } l = 1 / Math.sqrt(l); for (let i = 3; i < 7; i++) view[i] *= l;
  }
  step() {
    const m = this.sim, dt = PHYS.step; this.prev.set(this.curr); m.step(dt, this.input);
    if (!Number.isFinite(m.x + m.y + m.z + m.vx + m.vy + m.vz + m.pitch + m.yaw + m.roll) || m.speed > 90) { this.bad = true; this.events.push({ type: 'nan' }); return; }
    this.derive(dt);
    for (const e of m.events) { this.events.push(e); if (e.type === 'crash') { this.crashReason = e.reason; this.t.crash = 0; this.ragdoll.start(this.bike, dt); this.bike.rider.attached = false; } } m.events.length = 0;
    if (m.crashed > 0) this.t.crash += dt; if (this.ragdoll.active) this.ragdoll.step(this.terrain, dt);
    this.time += dt; this.snapshot(this.curr); if (this.onStep) this.onStep(this, dt);
  }
  derive(dt) {
    const m = this.sim, b = this.bike, h = m.yaw + Math.PI / 2, R = b.R, q = b.q, ground = m.grounded && !m.crashed;
    // quaternion = yaw * pitch * roll
    const cy = Math.cos(h / 2), sy = Math.sin(h / 2), cp = Math.cos(m.pitch / 2), sp = Math.sin(m.pitch / 2), cr = Math.cos(m.roll / 2), sr = Math.sin(m.roll / 2);
    const x = sy * sp, y = sy * cp, z = cy * sp, w = cy * cp; q[0] = w * sr + x * cr; q[1] = y * cr + z * sr; q[2] = z * cr - y * sr; q[3] = w * cr - x * sr; quatToMat(R, q);
    // on the ground the bike leans about its tyres, in the air about its centre of mass
    const sink = (m.cF + m.cR) / 2 - SAG, want = ground ? sink : COM_H; this.pivot = dt ? damp(this.pivot, want, ground ? 22 : 7, dt) : want;
    const Ux = Math.sin(m.yaw) * Math.sin(m.pitch), Uy = Math.cos(m.pitch), Uz = Math.cos(m.yaw) * Math.sin(m.pitch), k = COM_H - this.pivot;
    const px = m.x - Ux * k, py = m.y - Uy * k, pz = m.z - Uz * k;
    const place = (o, dx, dy, dz) => { set(off, dx - WHEELBASE / 2, dy - this.pivot, dz); mulMV(o, R, off); o[0] += px; o[1] += py; o[2] += pz; return o; };
    place(b.pos, B.chassisCoM[0], B.chassisCoM[1], 0); set(b.vel, m.vx, m.vy, m.vz); set(b.com, m.x, m.y + 0.25, m.z); set(b.comVel, m.vx, m.vy, m.vz);
    set(b.w, 0, m.wYaw, 0); b.w[0] += R[2] * m.wPitch; b.w[1] += R[5] * m.wPitch; b.w[2] += R[8] * m.wPitch;
    b.heading = h; b.lean = m.roll; b.pitch = m.pitch; b.upY = R[4]; b.speed = m.speed; b.forwardSpeed = m.vT; b.airTime = m.air; b.crashed = m.crashed > 0;
    b.rpm = RPM_IDLE + m.rpm * RPM_RANGE; b.gearbox.gear = m.gear; b.gearbox.cutting = m.shiftCut > 0; b.engine.dead = b.crashed; b.engine.throttle = m.throttle; b.engine.limiting = m.rpm > 1.02;
    // bars: into the turn at walking pace, opposite lock in a slide, a touch of turn in the air
    const v = Math.abs(m.vT), steer = ground ? clamp(-m.wYaw * WHEELBASE / Math.max(v, 2.5), -0.6, 0.6) - m.slide * Math.sign(m.steer) * 0.35 : m.steer * 0.22; b.steer = dt ? damp(b.steer, steer, 12, dt) : 0;
    this.fork = Math.max(-0.03, B.designSagF + (m.cF - SAG) / CR); this.theta = Math.asin(clamp(GEO.sinExt + m.cR / GEO.L, -0.9, 0.9));
    const fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw), lat = Math.abs(m.vL);
    for (const [q2, front] of [[b.front, true], [b.rear, false]]) {
      const on = (front ? m.gF : m.gR) && !m.crashed, comp = front ? m.cF : m.cR, d = front ? WHEELBASE / 2 : -WHEELBASE / 2, n = front ? m.nF : m.nR; q2.contact = on; q2.N = comp / SAG * 880; q2.surf = m.surf;
      q2.point[0] = px + fx * d; q2.point[2] = pz + fz * d; q2.point[1] = this.terrain.height(q2.point[0], q2.point[2]); q2.n[0] = n[0]; q2.n[1] = n[1]; q2.n[2] = n[2];
      set(q2.t, fx, 0, fz); set(q2.sv, -fz, 0, fx); q2.slipV = (front ? 0 : m.spinUp * 7) + lat + (m.brake > 0.5 && on ? m.slide * 4 : 0); q2.kappa = front ? 0 : m.spinUp * 0.5; q2.spin = v / 0.34 + (front ? 0 : m.spinUp * 12);
    }
    this.posture(dt, ground);
  }
  /** Automatic rider: up and forward on the gas, back and low on the brakes, folds on landings, stands over rough ground. */
  posture(dt, ground) {
    const m = this.sim, r = this.bike.rider, o = this.body;
    if (dt) {
      const rough = m.air > 0.08 || m.preload > 0 || Math.abs(m.slopePitch) > 0.13 || Math.abs(m.load - G) > 7; o.up = rough ? 0.7 : Math.max(0, o.up - dt); const corner = Math.abs(m.roll) > 0.3 && ground;
      o.stand = damp(o.stand, m.air > 0.08 || (o.up > 0 && !corner) ? 1 : ground && !corner ? 0.55 * Math.max(0, m.body) : 0, 7, dt);
      const tx = clamp((m.body > 0 ? 0.15 : 0.23) * m.body + m.lean * 0.20 - (ground ? 0 : 0.05), -0.25, 0.22); o.vx += ((tx - o.x) * 130 - o.vx * 20) * dt; o.x += o.vx * dt;
      const push = ground ? -(m.load - G) * 1.5 : 0, ty = -0.13 * sat(m.preload * 3) - 0.03 * o.stand + (ground && !m.preload ? (m.body > 0 ? 0.07 : 0.05) * m.body : 0); o.vy += ((ty - o.y) * 170 - o.vy * 17 + push) * dt; o.y = clamp(o.y + o.vy * dt, -0.27, 0.10); if (o.y <= -0.27 || o.y >= 0.10) o.vy = 0;
      o.z = damp(o.z, clamp(ground ? -m.roll * 0.13 : -m.roll * 0.10, -0.12, 0.12), 7, dt);         // stay on top of the bike as it leans
    }
    const s = o.stand, y = o.y * (0.45 + 0.55 * s); r.stand = s; r.standing = s > 0.5;
    set(r.rel, RIDER.seated[0] + (RIDER.standing[0] - RIDER.seated[0]) * s - B.chassisCoM[0] + o.x, RIDER.seated[1] + (RIDER.standing[1] - RIDER.seated[1]) * s - B.chassisCoM[1] + y, o.z);
    mulMV(r.pos, this.bike.R, r.rel); for (let i = 0; i < 3; i++) { r.pos[i] += this.bike.pos[i]; r.vel[i] = this.bike.vel[i]; }
  }
  snapshot(a) {
    const b = this.bike, m = this.sim; a.set(b.pos, 0); a.set(b.q, 3); a[7] = this.fork; a[8] = this.theta; a[9] = b.steer; a[10] = m.wheelF; a[11] = m.wheelR; a.set(b.rider.rel, 12); a[15] = b.rider.stand; a.set(b.com, 16); a[19] = b.rider.rel[2];
    if (this.ragdoll.active) a.set(this.ragdoll.p, 20);
  }
}
