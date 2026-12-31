// node tests/rideTests.js [part a, b or c] [track id] : can people actually ride it? Without arguments: every part on every track, a few at a time.
import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { buildCircuit, buildTraining } from '../js/track/trackGenerator.js';
import { CIRCUITS, TRAINING } from '../js/track/trackDefinition.js';
import { World } from '../js/physics/world.js';
import { Driver } from '../js/driver.js';
import { G } from '../js/physics/bike.js';
import { GARAGE } from '../js/config.js';
if (!process.argv[2]) {
  const jobs = CIRCUITS.flatMap((d) => ['a', 'b', 'c'].map((p) => [p, d.id])), out = []; let next = 0, failed = 0;
  const work = async () => { while (next < jobs.length) { const n = next++; let t = ''; const code = await new Promise((k) => { const q = spawn(process.execPath, [fileURLToPath(import.meta.url), ...jobs[n]]); q.stdout.on('data', (d) => { t += d; }); q.stderr.on('data', (d) => { t += d; }); q.on('close', k); }); if (code) failed++; out[n] = t; } };
  await Promise.all([1, 2, 3, 4].map(work)); console.log(out.join('').trimEnd()); process.exit(failed ? 1 : 0);
}
const id = process.argv[3] || 'circuit', c = buildCircuit(CIRCUITS.find((d) => d.id === id)), L = c.line, T = c.terrain; let bad = 0; const long = Math.max(1, L.length / 1060);      // longer tracks get longer rides
const check = (n, ok, x = '') => { if (!ok) bad++; console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id}, ${n}: ${x}`); };
const rng = (s) => () => (s = s * 16807 % 2147483647) / 2147483647;

/** A ride of `sec` seconds. shape(o, t, r, m) turns the ideal input into what this rider's thumbs really do. */
function ride(help, pace, sec, seed = 1, delay = 0, shape = null, bike = null) {
  const w = new World(c), m = w.sim, bot = new Driver(c, pace), q = [], r = rng(seed), out = { laps: [], clean: [], crashes: [], air: 0, maxDist: 0, off: 0, grades: {}, bad: false }; w.setHelp(help); if (bike) w.setBike(bike); w.spawn(L.x[c.start], L.z[c.start], c.heading(c.start)); let prev = c.start * L.ds, t0 = 0, seen = false, offT = 0, helped = false; out.pit = 0;
  for (let k = 0; k < 120 * sec; k++) {
    const o = bot.drive(m, {}); if (shape) shape(o, k / 120, r, m); q.push(o); Object.assign(w.input, q.length > delay * 120 ? q.shift() : q[0]); w.step(); if (w.bad) { out.bad = true; break; }
    const i = T.index(m.x, m.z), s = T.s[i]; if (!(s >= 0) || T.edge[i] > 2) out.off += 1 / 120;
    for (const e of w.events) { if (e.type === 'crash') out.crashes.push(`${e.reason}@${Math.round(prev)}`); if (e.type === 'landing') { out.grades[e.grade] = (out.grades[e.grade] || 0) + 1; out.air = Math.max(out.air, e.air); out.maxDist = Math.max(out.maxDist, e.dist); } } w.events.length = 0;
    offT = s >= 0 && T.edge[i] < 3 ? 0 : offT + 1 / 120; if (c.pit(m.x, m.z) && m.grounded) { offT = 9; out.pit++; }   // the game puts riders back in the same cases
    if (m.crashed > 1.7 || offT > 6 || !T.inside(m.x, m.z, 7)) { offT = 0; helped = true; const j = c.safeBefore(prev); w.spawn(L.x[j], L.z[j], c.heading(j), 6); q.length = 0; }
    if (s >= 0) { const jump = Math.abs(s - prev); if (Math.min(jump, L.length - jump) > 25) helped = true;      // a shortcut: the game does not count such laps either
      if (prev > L.length * 0.9 && s < L.length * 0.1 && !(seen && k - t0 < 2400)) { if (seen) { out.laps.push((k - t0) / 120); if (!helped) out.clean.push((k - t0) / 120); } helped = false; seen = true; t0 = k; } prev = s; }
  } return out;
}
const say = (r) => `laps ${r.laps.map((x) => x.toFixed(1)).join(' ')} s | crashes ${r.crashes.length} ${r.crashes.join(', ')} | longest jump ${r.maxDist.toFixed(1)} m, ${r.air.toFixed(2)} s | landings ${JSON.stringify(r.grades)} | off track ${r.off.toFixed(0)} s${r.pit ? `, in the ravine ${r.pit}x` : ''}`;
const thumb = (o, t, r, m) => { m.n1 = (m.n1 || 0) * 0.985 + (r() - 0.5) * 0.16; o.steer = Math.max(-1, Math.min(1, o.steer + m.n1)); o.throttle = o.throttle > 0.45 ? 1 : 0; o.brake = o.brake > 0.3 ? 1 : 0; };
const only = process.argv[2];
if (!only || only === 'a') {
  for (const h of ['easy', 'normal', 'pro']) { const r = ride(h, 0.9, 170 * long); check(`good rider, ${h}`, !r.bad && r.crashes.length <= { easy: 0, normal: 1, pro: 3 }[h] && r.laps.length >= 1, say(r)); }
  { const w = new World(c), m = w.sim; w.spawn(L.x[c.start], L.z[c.start], c.heading(c.start)); for (let k = 0; k < 360; k++) w.step(); check('stands still at rest', Math.abs(m.speed) < 0.02 && Math.abs(m.cF - 0.1) < 0.01 && Math.abs(m.roll) < 0.01, `speed ${m.speed.toFixed(3)}, springs ${m.cF.toFixed(3)} ${m.cR.toFixed(3)} m`); }
  if (id === 'circuit') { const flat = { kind: 'training', terrain: { height: (x, z) => 0, normal: (x, z, n) => { n[0] = n[2] = 0; n[1] = 1; return 0; }, surface: () => 0, index: () => 0, s: [-1], edge: [0] } }, w = new World(flat), m = w.sim; w.spawn(0, 0, 0); let t50 = 0, d = 0; for (let k = 0; k < 1200; k++) { w.input.throttle = 1; w.step(); if (!t50 && m.vT > 50 / 3.6) t50 = k / 120; } const top = m.vT * 3.6; const x0 = m.x; const v0 = m.vT; w.input.throttle = 0; w.input.brake = 1; let k = 0; while (m.vT > 0.5 && k++ < 1200) w.step(); d = (m.x - x0) * (400 / v0 ** 2); check('straight line', t50 > 1.3 && t50 < 3 && d > 14 && d < 32, `0-50 km/h ${t50.toFixed(2)} s, ${top.toFixed(0)} km/h after 10 s, stops from 72 km/h in ${d.toFixed(1)} m`); 
    w.spawn(0, 0, 0, 12); w.input.brake = 0; let lean = 0; for (let i = 0; i < 360; i++) { w.input.throttle = 0.5; w.input.steer = 1; w.step(); lean = m.roll; } const bal = Math.atan(Math.abs(m.wYaw) * m.vT / G); check('lean matches the turn', Math.abs(lean - bal) < 0.06 && lean > 0.5, `lean ${(lean * 57.3).toFixed(1)} deg, balance ${(bal * 57.3).toFixed(1)} deg, radius ${(m.vT / Math.abs(m.wYaw)).toFixed(1)} m`); }
}
if (!only || only === 'a') {      // every bike must have a chance: best of three paces, all close together
  const best = Object.fromEntries(Object.keys(GARAGE).map((b) => [b, Math.min(...[0.94, 1, 1.06].map((p) => Math.min(...ride('normal', p, 170 * long, 1, 0, null, b).clean)))])), T = Object.values(best), mean = T.reduce((a, b) => a + b, 0) / T.length;
  check('six bikes, alike in lap time', T.length === 6 && T.every((t) => Math.abs(t / mean - 1) < 0.04), Object.entries(best).map(([b, t]) => `${b} ${t.toFixed(1)}`).join(', '));
}
if (!only || only === 'b') for (const [h, max] of [['easy', 2], ['normal', 5]]) for (const seed of [5, 99, 7]) { const r = ride(h, 0.8, 300 * long, seed, 0.18, thumb); check(`average thumbs (0.18 s late, on/off gas), ${h}, ${Math.round(5 * long)} min, seed ${seed}`, !r.bad && r.crashes.length <= max && r.laps.length >= 1, say(r)); }
if (!only || only === 'c') {
  for (const seed of [3, 8]) { const r = ride('normal', 1.15, 300 * long, seed, 0.25, thumb); check(`overconfident beginner (0.25 s late, too fast), seed ${seed}`, !r.bad && r.crashes.length >= 1 && r.crashes.length <= 16 * long, say(r)); }
  { const r = ride('easy', 1, 120, 4, 0.2, (o) => { o.throttle = 1; o.brake = 0; }); check('gas held all the time, easy', !r.bad && r.crashes.length <= 4, say(r)); }
  let nan = 0, vmax = 0, crashes = 0; const R = rng(11), tr = buildTraining(TRAINING); for (let run = 0; run < 24; run++) { const t = run % 4 === 3 ? tr : c, w = new World(t); w.setHelp(['easy', 'normal', 'pro'][run % 3], run % 2 === 0); const drop = () => { const i = Math.floor(R() * L.n); if (t === c) w.spawn(L.x[i], L.z[i], R() * 6.28, R() * 28); else w.spawn(R() * 150, 15, 0, R() * 28); }; drop(); for (let k = 0; k < 2400; k++) { if (k % 25 === 0) { const q = () => (R() < 0.3 ? 0 : R() * 2 - 1); Object.assign(w.input, { steer: q(), throttle: R() < 0.7 ? R() : 0, brake: R() < 0.2 ? 1 : 0, lean: q(), preload: R() < 0.3 }); } w.step(); if (w.bad) { nan++; break; } for (const e of w.events) if (e.type === 'crash') crashes++; w.events.length = 0; vmax = Math.max(vmax, w.sim.speed); if (w.sim.crashed > 1.7) drop(); } }
  check('random input, 24 x 20 s', nan === 0 && vmax < 45, `NaN ${nan}, crashes ${crashes}, top ${vmax.toFixed(0)} m/s`);
}
if (only === 'c' && id === 'circuit') { // mistakes must cost something, and help must help
  const plane = (surf) => ({ kind: 'training', terrain: { height: () => 0, normal: (x, z, n) => { n[0] = n[2] = 0; n[1] = 1; return 0; }, surface: () => surf, index: () => 0, s: [-1], edge: [0] } });
  const err = (help, surf, v, up, set) => { const w = new World(plane(surf)), m = w.sim; w.setHelp(help); w.spawn(0, 0, 0, v); m.invuln = 0; if (up) { m.y += up; m.vy = 3; } for (let k = 0; k < 600; k++) { Object.assign(w.input, { steer: 0, throttle: 0, brake: 0, lean: 0, preload: false }, set(k / 120)); w.step(); for (const e of w.events) if (e.type === 'crash') return e.reason; w.events.length = 0; } return ''; };
  const must = [['full gas and full steering on loose dirt', 1, 18, 0, () => ({ steer: 1, throttle: 1 })], ['brake held in the air', 0, 18, 3, () => ({ brake: 1 })], ['steering held in the air', 0, 18, 3, () => ({ steer: 1, throttle: 0.3 })], ['a 9 m drop onto flat ground', 0, 18, 9, () => ({ throttle: 0.3 })]];
  for (const [n, ...a] of must) { const r = err('normal', ...a); check(`mistake: ${n}`, !!r, r || 'nothing happened'); }
  const fine = [['half gas and full steering', 0, 14, 0, () => ({ steer: 1, throttle: 0.5 })], ['full brake in a straight line', 0, 20, 0, () => ({ brake: 1 })], ['a calm 3 m jump', 0, 18, 3, () => ({ throttle: 0.3 })], ['full gas in a straight line', 0, 0, 0, () => ({ throttle: 1 })]];
  for (const [n, ...a] of fine) { const r = err('normal', ...a); check(`no crash: ${n}`, !r, r || 'fine'); }
  { const r = err('easy', ...must[0].slice(1)); check('easy help saves a power slide', !r, r || 'saved'); }
  const fall = (help, flips, set, up = 9) => { const w = new World(c); w.setHelp(help, flips); const i = c.start; w.spawn(L.x[i], L.z[i], c.heading(i), 14); w.sim.y += up; w.sim.vy = 3; let why = ''; for (let k = 0; k < 480 && !why; k++) { set(w.input, k / 120, w.sim); w.step(); for (const e of w.events) if (e.type === 'crash') why = e.reason; w.events.length = 0; } return why; };
  const flip = fall('pro', true, (o, t) => { o.lean = -1; }), side = fall('pro', false, (o) => { o.steer = 1; o.lean = 0; }), calm = fall('normal', false, () => {}, 3);
  check('an endless backflip or a sideways landing ends badly, a calm one does not', !!flip && !calm, `flip "${flip}", held whip "${side || 'saved'}", calm "${calm || 'landed'}"`);
}
process.exit(bad ? 1 : 0);
