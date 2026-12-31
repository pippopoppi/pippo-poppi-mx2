import { THREE } from './graphics/geo.js';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angDiff = (a, b) => { let d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
export const CAMERAS = ['Chase', 'Close', 'First person'];

/** Reads the interpolated state only; never feeds anything back into the physics. */
export class CameraRig {
  constructor(camera) { this.cam = camera; this.mode = 0; this.yaw = 0; this.roll = 0; this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.y = 0; this.dip = 0; this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.snap = true; }
  next() { this.mode = (this.mode + 1) % 3; this.snap = true; }
  update(dt, world, rider, terrain, opt) {
    const s = world.view, b = world.bike, cam = this.cam, crashed = b.crashed;
    const x = s[16], y = s[17], z = s[18];             // combined centre of mass: smoother than the chassis
    const vx = b.comVel[0], vy = b.comVel[1], vz = b.comVel[2], hs = Math.hypot(vx, vz);
    // yaw follows a mix of heading and travel direction, so slides and whips stay readable
    let target = b.heading; if (hs > 3) target += 0.6 * angDiff(Math.atan2(-vz, vx), b.heading); if (crashed && hs < 2) target = this.yaw;
    const rate = this.mode === 1 ? 7.5 : 4.6; if (this.snap) this.yaw = target; else this.yaw += angDiff(target, this.yaw) * (1 - Math.exp(-rate * dt));
    const fovBase = opt.fov, sp = Math.min(1, hs / 32); let fov = fovBase + 9 * sp;
    if (this.mode === 2 && !crashed) return this.first(dt, s, b, rider, opt);
    rider.setFirstPerson(false);
    const close = this.mode === 1, D = (close ? 3.1 : 4.7) + sp * 0.8, H = (close ? 1.15 : 1.55) * opt.height;
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    // vertical: follow fast on the ground, lazily in flight; look down the trajectory before landing
    if (this.snap) this.y = y; const gap = Math.abs(y - this.y); this.y = damp(this.y, y, (close ? 4 : 2.8) + 14 * Math.max(0, gap - 0.28), dt);      // small bumps move the bike, not the picture
    const air = b.airTime > 0.15 ? 1 : 0; this.dip = damp(this.dip, air * Math.max(-0.4, Math.min(1.8, -vy * 0.20)), 3, dt);
    const p = this.a.set(x - fx * D, this.y + H - 0.55 + this.dip * 0.35, z - fz * D);
    const ground = Math.max(terrain.height(p.x, p.z), terrain.height((p.x + x) / 2, (p.z + z) / 2) - 0.2) + 0.65; if (p.y < ground) p.y = ground;
    cam.position.copy(p);
    const ahead = close ? 3.5 : 5 + 6 * sp, tx = x + fx * ahead, tz = z + fz * ahead;
    const slope = Math.max(-1.6, Math.min(1.6, terrain.height(tx, tz) + 1.0 - this.y)) * (air ? 0.55 : 0.35);
    const l = this.b.set(tx, this.y + 0.28 + slope - this.dip * 0.6, tz); if (this.snap) this.look.copy(l); this.look.lerp(l, 1 - Math.exp(-16 * dt)); this.look.x = l.x; this.look.z = l.z;
    this.roll = damp(this.roll, Math.max(-0.9, Math.min(0.9, b.upY > 0.2 ? b.lean : 0)) * (close ? 0.28 : 0.13), 6, dt);
    cam.up.set(0, 1, 0); cam.lookAt(this.look); cam.rotateZ(-this.roll);
    this.setFov(fov, dt); this.snap = false;
  }
  first(dt, s, b, rider, opt) {
    const cam = this.cam; rider.setFirstPerson(true); cam.position.copy(rider.eye);
    const q = this.q.set(s[3], s[4], s[5], s[6]), f = this.a.set(1, 0, 0).applyQuaternion(q), up = this.b.set(0, 1, 0).applyQuaternion(q);
    const hl = Math.hypot(f.x, f.z) || 1, pitch = Math.atan2(f.y, hl), st = opt.stabilise;   // 0 = locked to the bike, 1 = level horizon
    this.roll = this.snap ? 0 : damp(this.roll, b.lean * (1 - st), 12, dt); this.dip = this.snap ? pitch : damp(this.dip, pitch * (1 - 0.6 * st), 10, dt);
    const look = this.yaw = this.snap ? b.heading : this.yaw + angDiff(b.heading - Math.max(-0.25, Math.min(0.25, b.steer * 0.7)), this.yaw) * (1 - Math.exp(-14 * dt));
    up.set(0, 1, 0); cam.up.copy(up); cam.lookAt(cam.position.x + Math.cos(look), cam.position.y + Math.tan(Math.max(-1.2, Math.min(1.2, this.dip))) - 0.30, cam.position.z - Math.sin(look)); cam.rotateZ(-this.roll);
    this.setFov(opt.fov + 14, dt); this.snap = false;
  }
  setFov(f, dt) { const c = this.cam; f = damp(c.fov, f, 5, dt); if (this.snap) f = c.fov; if (Math.abs(f - c.fov) > 0.01) { c.fov = f; c.updateProjectionMatrix(); } }
}
