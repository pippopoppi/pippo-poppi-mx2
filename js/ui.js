const $ = (id) => document.getElementById(id);
const KEY = 'pippo-poppi-mx2';
export const DEFAULTS = {
  help: 'normal', autoGas: false, flips: false, quality: 1, shadows: true, marks: true, camera: 0, fov: 62, camHeight: 1, stabilise: 0.55,
  volume: 0.8, muted: false, size: 100, steerSens: 1, deadZone: 0.06, touchLean: false, swap: false, opacity: 0.55, autoQuality: true, best: null, bestSplits: null, seen: false,
};
export function loadSettings() { let s = {}; try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { /* private mode */ } const out = { ...DEFAULTS }; for (const k in DEFAULTS) if (k in s && (DEFAULTS[k] === null || typeof s[k] === typeof DEFAULTS[k])) out[k] = s[k]; return out; }
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) { /* private mode */ } }
export const fmt = (t) => (t === null || t === undefined ? '--:--.--' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`);

// key, label, type, options
const FIELDS = {
  Riding: [['help', 'Riding help', 'choice', [['easy', 'Easy'], ['normal', 'Normal'], ['pro', 'Pro']]], ['autoGas', 'Automatic gas', 'bool'], ['flips', 'Flips (push the steering thumb up or down in a big jump)', 'bool']],
  Controls: [['steerSens', 'Steering sensitivity', 'range', 0.6, 1.5, 0.05], ['size', 'Button size (%)', 'range', 80, 130, 5], ['opacity', 'Button opacity', 'range', 0.2, 1, 0.05], ['touchLean', 'Lean with the steering thumb', 'bool'], ['swap', 'Swap left and right', 'bool']],
  View: [['camera', 'Camera', 'choice', [[0, 'Chase'], [1, 'Close'], [2, 'First person']]], ['fov', 'Field of view', 'range', 50, 85, 1], ['camHeight', 'Camera height', 'range', 0.6, 1.6, 0.05], ['stabilise', 'First-person horizon', 'range', 0, 1, 0.05], ['quality', 'Graphics', 'choice', [[0, 'Low'], [1, 'Medium'], [2, 'High']]], ['autoQuality', 'Adapt resolution', 'bool'], ['shadows', 'Shadows', 'bool'], ['marks', 'Tyre marks', 'bool']],
  Sound: [['volume', 'Volume', 'range', 0, 1, 0.05], ['muted', 'Mute', 'bool']],
};

export class UI {
  constructor(settings, onChange) {
    this.s = settings; this.change = onChange; this.el = {}; for (const id of ['speed', 'gear', 'rpmBar', 'lap', 'best', 'delta', 'msg', 'hud', 'menu', 'pause', 'settings', 'controls', 'hint', 'assistTag']) this.el[id] = $(id);
    this.last = {}; this.build(); this.layout();
  }
  build() {
    const root = $('fields'), tabs = $('tabs'); root.textContent = tabs.textContent = ''; this.sync = [];
    Object.entries(FIELDS).forEach(([name, list], n) => {
      const tab = document.createElement('button'); tab.textContent = name; tab.type = 'button'; tab.onclick = () => this.tab(n); tabs.append(tab); const sec = document.createElement('section'); root.append(sec);
      for (const [key, label, type, a, b, st] of list) {
        const row = document.createElement('div'); row.className = 'row'; const l = document.createElement('label'); l.textContent = label; l.htmlFor = 'f_' + key; row.append(l);
        const set = (v) => { this.s[key] = v; saveSettings(this.s); this.change(key); this.layout(); };
        if (type === 'choice') { const g = document.createElement('div'); g.className = 'seg'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', label); l.removeAttribute('for'); const bs = a.map(([v, t]) => { const q = document.createElement('button'); q.type = 'button'; q.textContent = t; q.onclick = () => { set(v); up(); }; g.append(q); return [q, v]; }); const up = () => bs.forEach(([q, v]) => q.setAttribute('aria-pressed', this.s[key] === v)); this.sync.push(up); row.append(g); }
        else if (type === 'range') { const i = document.createElement('input'); Object.assign(i, { type: 'range', min: a, max: b, step: st, id: 'f_' + key }); const o = document.createElement('output'); i.oninput = () => { o.textContent = +(+i.value).toFixed(2); set(+i.value); }; this.sync.push(() => { i.value = this.s[key]; o.textContent = +(+this.s[key]).toFixed(2); }); row.append(i, o); }
        else { const i = document.createElement('input'); i.type = 'checkbox'; i.id = 'f_' + key; i.onchange = () => set(i.checked); this.sync.push(() => { i.checked = this.s[key]; }); row.append(i); }
        sec.append(row);
      }
    });
    this.refresh(); this.tab(0);
  }
  tab(n) { [...$('tabs').children].forEach((t, i) => t.setAttribute('aria-selected', i === n)); [...$('fields').children].forEach((s, i) => { s.hidden = i !== n; }); }
  refresh() { this.sync.forEach((f) => f()); }
  layout() { const r = document.documentElement.style, s = this.s; r.setProperty('--k', s.size / 100); r.setProperty('--op', s.opacity); const c = this.el.controls.classList; c.toggle('swap', s.swap); }
  screen(name) { for (const k of ['menu', 'pause', 'settings']) this.el[k].hidden = k !== name; const play = name === 'play'; this.el.hud.hidden = !play; this.el.controls.hidden = !play; document.body.dataset.screen = name; }
  text(id, v) { if (this.last[id] !== v) { this.last[id] = v; this.el[id].textContent = v; } }
  hud(b, game) {
    this.text('speed', String(Math.round(Math.max(0, b.forwardSpeed) * 3.6))); this.text('gear', String(b.gearbox.gear));
    const r = Math.min(1, b.rpm / 14000); this.el.rpmBar.style.transform = `scaleX(${r.toFixed(3)})`; const red = b.rpm > 12600; if (red !== this.red) { this.red = red; this.el.rpmBar.classList.toggle('red', red); }
    if (game.track.kind === 'circuit') { this.text('lap', game.lapTime === null ? 'Go!' : fmt(game.lapTime)); this.text('best', this.s.best ? 'Best ' + fmt(this.s.best) : ''); } else { this.text('lap', 'Training area'); this.text('best', ''); }
  }
  delta(txt, good) { const e = this.el.delta; e.textContent = txt; e.className = good === null ? '' : good ? 'good' : 'bad'; e.hidden = false; clearTimeout(this.dt); this.dt = setTimeout(() => { e.hidden = true; }, 2600); }
  message(t, sub = '') { const m = this.el.msg; m.hidden = !t; if (t) { m.firstElementChild.textContent = t; m.lastElementChild.textContent = sub; } }
}
