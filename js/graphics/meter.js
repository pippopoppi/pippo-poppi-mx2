/** Performance display (Settings > View, or F3): frames per second, time per frame, graphics time, draw calls and triangles. Costs nothing while it is off. */
export class Meter {
  constructor(renderer) {
    this.r = renderer; this.on = false; this.n = 120; this.ms = new Float32Array(this.n); this.i = 0; this.count = 0; this.cpu = 0; this.gpu = null; this.queue = []; this.t = 0;
    const box = this.box = document.createElement('div'); box.id = 'meter'; box.hidden = true; box.setAttribute('aria-hidden', 'true'); this.text = document.createElement('pre'); this.plot = document.createElement('canvas'); this.plot.width = 240; this.plot.height = 50; box.append(this.text, this.plot); document.body.append(box);
    this.gl = renderer.getContext();
  }
  show(on) { this.on = on; this.box.hidden = true; this.count = this.i = 0; if (on && this.ext === undefined) this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); }      // graphics timer: most computers, few phones
  begin() { if (!this.on) return; this.t0 = performance.now(); }
  /** Around the drawing itself. */
  draw(f) {
    const { gl, ext } = this; if (!this.on || !ext || this.queue.length > 4) return f(); const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); f(); gl.endQuery(ext.TIME_ELAPSED_EXT); this.queue.push(q);
  }
  end(raw, note, riding) {
    if (!this.on) return; if (this.box.hidden === riding) this.box.hidden = !riding; const { gl, ext, ms, n } = this; this.cpu += (performance.now() - this.t0 - this.cpu) * 0.1; ms[this.i] = raw * 1000; this.i = (this.i + 1) % n; this.count = Math.min(n, this.count + 1);
    while (this.queue.length && gl.getQueryParameter(this.queue[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.queue.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { const v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpu = this.gpu === null ? v : this.gpu + (v - this.gpu) * 0.1; } gl.deleteQuery(q); }
    if ((this.t += raw) < 0.25) return; this.t = 0; const a = [...ms.subarray(0, this.count)].sort((x, y) => x - y), avg = a.reduce((s, v) => s + v, 0) / a.length, o = this.r.info.render, c = this.r.domElement;
    this.text.textContent = `${(1000 / avg).toFixed(0)} FPS   ${avg.toFixed(1)} ms   slowest ${a[a.length - 1].toFixed(0)} ms\ngraphics ${this.gpu === null ? 'not measurable here' : this.gpu.toFixed(1) + ' ms'}   script ${this.cpu.toFixed(1)} ms\n${o.calls} draw calls   ${(o.triangles / 1000).toFixed(0)}k triangles\n${c.width} x ${c.height}   ${note}`;
    const x = this.plot.getContext('2d'), H = 50; x.clearRect(0, 0, 240, H); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(0, H - 16.7 * 1.2, 240, 1); for (let k = 0; k < this.count; k++) { const v = ms[(this.i - this.count + k + n) % n]; x.fillStyle = v < 17.5 ? '#3fe0c5' : v < 34 ? '#ffd166' : '#ff4f7b'; const h = Math.min(H, v * 1.2); x.fillRect(k * 2, H - h, 2, h); }
  }
}
