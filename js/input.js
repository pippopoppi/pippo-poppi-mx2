// Touch, keyboard and gamepad -> { steer, throttle, brake, lean, preload }.
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const $ = (id) => document.getElementById(id);
const PEDALS = [['gas', 'pedGas'], ['brake', 'pedBrake'], ['jump', 'pedJump']];

export class Input {
  constructor(settings) {
    this.s = settings; this.enabled = false; this.out = { steer: 0, throttle: 0, brake: 0, lean: 0, preload: false };
    this.stick = { el: $('stick'), knob: $('stick').querySelector('i'), zone: $('zoneSteer'), id: null, x: 0, y: 0, cx: 0, cy: 0, r: 60 };
    this.fingers = new Map(); this.held = { gas: false, brake: false, jump: false }; this.keys = {}; this.k = { steer: 0, lean: 0, thr: 0, brk: 0 }; this.on = {}; this.padPrev = [];
    this.steerZone(); this.pedals(); for (const [id, name] of [['btnReset', 'reset'], ['btnCam', 'camera'], ['btnPause', 'pause']]) $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); this.fire(name); });
    this.keyboard(); this.guards();
  }
  /** Register a callback for: reset, camera, pause, mute */
  bind(name, fn) { this.on[name] = fn; }
  fire(name) { if (this.on[name]) this.on[name](); }

  /** Put the thumb down anywhere on the steering side: that spot is the centre. */
  steerZone() {
    const st = this.stick, z = st.zone;
    const move = (e) => { const dx = e.clientX - st.cx, dy = e.clientY - st.cy, R = st.r; st.x = clamp(dx / (R * 0.85), -1, 1); st.y = clamp(-dy / (R * 0.85), -1, 1); const d = Math.hypot(dx, dy), k = d > R ? R / d : 1; st.knob.style.transform = `translate(${(dx * k).toFixed(1)}px,${(dy * k).toFixed(1)}px)`; };
    z.addEventListener('pointerdown', (e) => {
      if (st.id !== null || !this.enabled) return; e.preventDefault(); const h = $('controls').getBoundingClientRect(); st.r = st.el.offsetWidth / 2; st.id = e.pointerId; st.cx = e.clientX; st.cy = clamp(e.clientY, h.top + st.r * 0.6, h.bottom - st.r * 0.6);
      try { z.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ } st.el.style.left = st.cx - st.r - h.left + 'px'; st.el.style.top = st.cy - st.r - h.top + 'px'; st.el.style.right = st.el.style.bottom = 'auto'; st.el.classList.add('on'); move(e);
    });
    z.addEventListener('pointermove', (e) => { if (e.pointerId === st.id) move(e); });
    const end = (e) => { if (e.pointerId === st.id) this.center(); }; for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(t, end);
  }
  center() { const st = this.stick; st.id = null; st.x = st.y = 0; st.knob.style.transform = ''; st.el.style.cssText = ''; st.el.classList.remove('on'); }

  /** One pad for the other thumb: slide between gas, brake and jump without lifting. */
  pedals() {
    const z = $('zonePedals'), P = PEDALS.map(([name, id]) => ({ name, el: $(id) }));
    const pick = (e) => { let b = null, bd = 1e9; for (const p of P) { const r = p.el.getBoundingClientRect(), dx = Math.max(r.left - e.clientX, e.clientX - r.right, 0), dy = Math.max(r.top - e.clientY, e.clientY - r.bottom, 0), d = Math.hypot(dx, dy); if (d < bd) { bd = d; b = p.name; } } return bd < 46 ? b : null; };
    const apply = () => { const v = [...this.fingers.values()]; for (const p of P) { const on = v.includes(p.name); this.held[p.name] = on; p.el.classList.toggle('on', on); } };
    z.addEventListener('pointerdown', (e) => { if (!this.enabled) return; e.preventDefault(); try { z.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ } this.fingers.set(e.pointerId, pick(e)); apply(); });
    z.addEventListener('pointermove', (e) => { if (this.fingers.has(e.pointerId)) { const n = pick(e); if (n !== this.fingers.get(e.pointerId)) { this.fingers.set(e.pointerId, n); apply(); } } });
    const up = (e) => { if (this.fingers.delete(e.pointerId)) apply(); }; for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(t, up); this.applyPedals = apply;
  }
  release() { this.center(); this.fingers.clear(); this.applyPedals(); this.keys = {}; Object.assign(this.k, { steer: 0, lean: 0, thr: 0, brk: 0 }); }

  keyboard() {
    const once = { KeyV: 'camera', KeyR: 'reset', KeyP: 'pause', Escape: 'pause', KeyM: 'mute', F3: 'meter' };
    addEventListener('keydown', (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) && !this.enabled) return;
      if ((/^(Arrow|Space)/.test(e.code) && this.enabled) || e.code === 'F3') e.preventDefault();
      if (!e.repeat && once[e.code] && !e.ctrlKey && !e.metaKey) this.fire(once[e.code]); this.keys[e.code] = true;
    });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; }); addEventListener('blur', () => this.release());
  }
  guards() {      // no scrolling, zooming, selection or long-press menus while riding
    const stop = (e) => { if (!e.target.closest?.('.scroll')) e.preventDefault(); };
    for (const t of ['touchmove', 'gesturestart', 'gesturechange', 'contextmenu', 'selectstart', 'dragstart']) document.addEventListener(t, stop, { passive: false });
    $('controls').addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    let last = 0; document.addEventListener('touchend', (e) => { const n = Date.now(); if (n - last < 320 && !e.target.closest('button,input,select,label')) e.preventDefault(); last = n; }, { passive: false });
  }
  curve(v, dz, expo) { const a = Math.abs(v); if (a <= dz) return 0; const t = (a - dz) / (1 - dz); return Math.sign(v) * Math.pow(t, 1 + expo); }

  update(dt) {
    const o = this.out, s = this.s, K = this.keys, k = this.k, st = this.stick, to = (n, on, up, down) => { const r = (on === 0 || on * k[n] < 0 ? down : up) * dt; k[n] += clamp(on - k[n], -r, r); return k[n]; };
    const any = (...c) => (c.some((q) => K[q]) ? 1 : 0);
    let steer = this.curve(st.x, s.deadZone, 0.25) * s.steerSens, lean = s.touchLean || s.flips ? this.curve(st.y, 0.45, 0) : 0;      // a big dead zone: steering never leans by accident
    steer += to('steer', any('KeyD', 'ArrowRight') - any('KeyA', 'ArrowLeft'), 4.5, 9); lean += to('lean', any('ArrowUp') - any('ArrowDown'), 7, 9);
    let gas = this.held.gas || any('KeyW') || (s.autoGas && !this.held.brake && !any('KeyS') && this.enabled) ? 1 : 0, brk = this.held.brake || any('KeyS') ? 1 : 0, jump = this.held.jump || !!K.Space;
    if (this.held.jump) gas = 1;                                                      // the jump thumb came from the gas pedal
    let thr = to('thr', gas, 6, 10), brake = to('brk', brk, 5.5, 12);
    for (const p of navigator.getGamepads ? navigator.getGamepads() : []) if (p && p.connected && p.mapping === 'standard') {
      const B = p.buttons, v = (i) => B[i]?.value || 0; steer += this.curve(p.axes[0], 0.1, 0.3); lean -= this.curve(p.axes[1], 0.25, 0); thr += v(7); brake += v(6); if (v(0) > 0.5) jump = true;
      [[1, 'reset'], [3, 'camera'], [9, 'pause']].forEach(([i, n]) => { const d = B[i]?.pressed; if (d && !this.padPrev[i]) this.fire(n); this.padPrev[i] = d; }); break;
    }
    o.steer = clamp(steer, -1, 1); o.throttle = clamp(thr, 0, 1); o.brake = clamp(brake, 0, 1); o.lean = clamp(lean, -1, 1); o.preload = jump; if (Math.abs(o.steer) < 0.004) o.steer = 0; return o;
  }
}
