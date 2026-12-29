import { SURFACES } from './config.js';
// Everything is synthesised: a loop of single-cylinder exhaust pulses for the engine, filtered noise for the rest.
export class Audio {
  constructor() { this.ctx = null; this.muted = false; this.volume = 0.8; }
  /** Must be called from a user gesture (iOS). */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.build(new AC()); } catch (_) { this.ctx = null; }
  }
  build(c) {
    this.ctx = c; const sr = c.sampleRate, gain = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.master = gain(0, c.destination); const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.connect(this.master);
    // 12 firing cycles at 6000 rpm = 50 pulses/s. "on" is bright and hard, "off" is dull with overrun crackle
    this.base = 6000; const mk = (load) => {
      const cyc = Math.round(sr / 50), n = 12, b = c.createBuffer(1, cyc * n, sr), d = b.getChannelData(0); let lp = 0, seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
      for (let k = 0; k < n; k++) { const amp = 1 + 0.10 * rnd(), j = Math.floor(cyc * 0.012 * rnd()); for (let i = 0; i < cyc; i++) { const t = i / sr, p = k * cyc + i + j; const e = Math.exp(-t * (load ? 210 : 300)); let v = amp * e * (Math.sin(6.283 * 118 * t) + 0.75 * Math.sin(6.283 * 236 * t + 0.6) * Math.exp(-t * 90) + (load ? 0.55 : 0.2) * Math.sin(6.283 * 640 * t) * Math.exp(-t * 420)); v += (load ? 0.30 : 0.16) * rnd() * Math.exp(-t * (load ? 330 : 160)); v += 0.18 * Math.sin(6.283 * 100 * t) * (load ? 1 : 0.6); d[(p + d.length) % d.length] += v; } }
      for (let i = 0; i < d.length; i++) { lp += (d[i] - lp) * (load ? 0.55 : 0.25); d[i] = Math.tanh(lp * 1.5) * 0.7; } return b;
    };
    const loop = (buf, to) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(); return s; };
    this.engLP = c.createBiquadFilter(); this.engLP.type = 'lowpass'; this.engLP.Q.value = 0.8; this.engLP.connect(comp);
    this.gOn = gain(0, this.engLP); this.gOff = gain(0, this.engLP); this.sOn = loop(mk(true), this.gOn); this.sOff = loop(mk(false), this.gOff);
    const nb = c.createBuffer(1, sr * 2, sr), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; this.noise = nb;
    const band = (type, f, q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = gain(0, comp); b.connect(g); loop(nb, b); return { b, g }; };
    this.roll = band('lowpass', 260, 0.7); this.slide = band('bandpass', 900, 0.8); this.wind = band('bandpass', 520, 0.4); this.mech = band('bandpass', 3100, 1.2); this.comp = comp;
  }
  set(p, v, t = 0.03) { p.setTargetAtTime(v, this.ctx.currentTime, t); }
  update(bike, active) {
    if (!this.ctx) return; this.set(this.master.gain, this.muted || !active ? 0 : this.volume, 0.05); if (!active) return;
    const rpm = Math.max(900, bike.rpm), e = bike.engine, load = e.dead ? 0 : e.throttle * (e.limiting && Math.random() < 0.5 ? 0.15 : 1) * (bike.gearbox.cutting ? 0.2 : 1), r = rpm / this.base, n = rpm / 13800;
    this.set(this.sOn.playbackRate, r, 0.012); this.set(this.sOff.playbackRate, r, 0.012);
    const v = e.dead ? Math.max(0, (rpm - 900) / 4000) * 0.3 : 0.42 + 0.35 * n; this.set(this.gOn.gain, v * (0.18 + 0.82 * load), 0.02); this.set(this.gOff.gain, v * (0.75 - 0.6 * load), 0.03); this.set(this.engLP.frequency, 700 + 2600 * n + 5200 * load * n, 0.03); this.set(this.mech.g.gain, 0.012 * n + 0.008);
    const w = bike.rear, f = bike.front, sp = bike.speed, S = SURFACES[w.surf], on = (w.contact ? 0.6 : 0) + (f.contact ? 0.4 : 0), sl = Math.min(1, ((w.contact ? w.slipV : 0) + (f.contact ? f.slipV * 0.7 : 0)) / 9);
    this.set(this.roll.g.gain, on * Math.min(1, sp / 25) * 0.38); this.set(this.roll.b.frequency, 160 + sp * 14); this.set(this.slide.g.gain, on * sl * 0.30 * (0.6 + 0.4 * S.dust)); this.set(this.slide.b.frequency, 500 + 900 * sl); this.set(this.wind.g.gain, Math.min(1, (sp / 38) ** 2) * 0.30); this.set(this.wind.b.frequency, 350 + sp * 22);
  }
  hit(freq, dur, vol, noise = 0.5) {
    const c = this.ctx; if (!c || this.muted) return; const t = c.currentTime, g = c.createGain(), o = c.createOscillator(); o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.45, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(this.comp); o.start(t); o.stop(t + dur);
    if (noise) { const s = c.createBufferSource(), f = c.createBiquadFilter(), h = c.createGain(); s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = 900; h.gain.setValueAtTime(vol * noise, t); h.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.3); s.connect(f); f.connect(h); h.connect(this.comp); s.start(t, Math.random()); s.stop(t + dur * 1.3); }
  }
  landing(v) { this.hit(95, 0.16 + v * 0.02, Math.min(0.75, v * 0.11), 0.7); }
  bottom() { this.hit(210, 0.09, 0.35, 0.4); }
  crash(v) { this.hit(70, 0.5, Math.min(0.9, 0.35 + v * 0.05), 1.1); setTimeout(() => this.hit(160, 0.22, 0.4, 0.8), 130); setTimeout(() => this.hit(110, 0.3, 0.3, 0.9), 340); }
  beep(f) { this.hit(f, 0.14, 0.22, 0); }
  suspend() { if (this.ctx) this.ctx.suspend(); } resume() { if (this.ctx) this.ctx.resume(); }
}
