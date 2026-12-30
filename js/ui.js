import { BIKES, RIDERS } from './graphics/assets.js';
import { GARAGE } from './config.js';
import { CIRCUITS } from './track/trackDefinition.js';
import { buildCenterline } from './track/trackGenerator.js';

const $ = (id) => document.getElementById(id);
const KEY = 'pippo-poppi-mx2';
export const DEFAULTS = {
  help: 'normal', autoGas: false, flips: false, quality: 1, shadows: true, marks: true, wet: 1, dirt: true, fx: 2, clouds: true, glow: true, pond: true, bounce: true, meter: false, camera: 0, fov: 62, camHeight: 1, stabilise: 0.55,
  volume: 0.8, muted: false, size: 100, steerSens: 1, deadZone: 0.06, touchLean: false, swap: false, opacity: 0.55, autoQuality: true, seen: false,
  bike: 'red', rider: 'pro', kit: 2, track: 'circuit', bests: {},   // bests: track id -> { t, splits, v = version of the track it was ridden on }
};
export function loadSettings() {
  let s = {}; try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { /* private mode */ } const out = { ...DEFAULTS, bests: {} }; for (const k in DEFAULTS) if (k !== 'bests' && k in s && typeof s[k] === typeof DEFAULTS[k]) out[k] = s[k];
  for (const { id, version = 1 } of CIRCUITS) { const b = s.bests?.[id]; if (b && b.t > 0 && (b.v || 1) === version) out.bests[id] = { t: b.t, v: version, splits: Array.isArray(b.splits) ? b.splits : [] }; }
  if (s.kit !== DEFAULTS.kit) { out.rider = DEFAULTS.rider; out.kit = DEFAULTS.kit; }      // show a newly made rider once; after that the player's choice counts
  if (!out.bests.circuit && s.best > 0) out.bests.circuit = { t: s.best, splits: s.bestSplits || [] };   // saved before there were several tracks
  if (!BIKES.some((b) => b.id === out.bike)) out.bike = DEFAULTS.bike; if (!RIDERS.some((r) => r.id === out.rider)) out.rider = DEFAULTS.rider; if (!CIRCUITS.some((c) => c.id === out.track)) out.track = DEFAULTS.track;
  return out;
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) { /* private mode */ } }
export const fmt = (t) => (t === null || t === undefined ? '--:--.--' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`);

// key, label, type, options
const FIELDS = {
  Riding: [['help', 'Riding help', 'choice', [['easy', 'Easy'], ['normal', 'Normal'], ['pro', 'Pro']]], ['autoGas', 'Automatic gas', 'bool'], ['flips', 'Flips (push the steering thumb up or down in a big jump)', 'bool']],
  Controls: [['steerSens', 'Steering sensitivity', 'range', 0.6, 1.5, 0.05], ['size', 'Button size (%)', 'range', 80, 130, 5], ['opacity', 'Button opacity', 'range', 0.2, 1, 0.05], ['touchLean', 'Lean with the steering thumb', 'bool'], ['swap', 'Swap left and right', 'bool']],
  View: [['camera', 'Camera', 'choice', [[0, 'Chase'], [1, 'Close'], [2, 'First person']]], ['fov', 'Field of view', 'range', 50, 85, 1], ['camHeight', 'Camera height', 'range', 0.6, 1.6, 0.05], ['stabilise', 'First-person horizon', 'range', 0, 1, 0.05], ['quality', 'Graphics', 'choice', [[0, 'Low'], [1, 'Medium'], [2, 'High'], [3, 'Ultra']]], ['autoQuality', 'Adapt resolution', 'bool'], ['shadows', 'Shadows', 'bool'], ['clouds', 'Moving cloud shadows', 'bool'], ['glow', 'Light glow (High and Ultra)', 'bool'], ['bounce', 'Light from the ground on bike and rider', 'bool'], ['marks', 'Tyre marks', 'bool'], ['wet', 'Mud and puddles', 'choice', [[0, 'Off'], [1, 'Some'], [2, 'After rain']]], ['pond', 'Bike mirrored in puddles (High and Ultra)', 'bool'], ['dirt', 'Bike and rider get dirty', 'bool'], ['fx', 'Dust, clumps and smoke', 'choice', [[0, 'Off'], [1, 'Light'], [2, 'Full']]], ['meter', 'Performance display while riding (F3)', 'bool']],
  Sound: [['volume', 'Volume', 'range', 0, 1, 0.05], ['muted', 'Mute', 'bool']],
};

export class UI {
  constructor(settings, onChange) {
    this.s = settings; this.change = onChange; this.el = {}; for (const id of ['speed', 'gear', 'rpmBar', 'lap', 'best', 'delta', 'msg', 'hud', 'menu', 'pause', 'settings', 'controls', 'hint', 'assistTag']) this.el[id] = $(id);
    this.last = {}; this.build(); this.layout(); this.pickers();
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
  /** Track, bike and rider choosers in the menu: arrows step through the list. */
  pickers() {
    const list = { bike: BIKES, rider: RIDERS, track: CIRCUITS };
    for (const [key, items] of Object.entries(list)) for (const [id, d] of [[key + 'Prev', -1], [key + 'Next', 1]]) $(id).onclick = () => { const i = items.findIndex((q) => q.id === this.s[key]); this.s[key] = items[(i + d + items.length) % items.length].id; saveSettings(this.s); this.picked(); this.change(key); };
    this.picked();
  }
  /** loading: which of the three is on its way. */
  picked(loading = '') {
    const w = RIDERS.find((q) => q.id === this.s.rider), b = BIKES.find((q) => q.id === this.s.bike), t = CIRCUITS.find((q) => q.id === this.s.track), best = this.s.bests[t.id];
    $('bikeName').textContent = b.name; $('bikeNote').textContent = loading === 'bike' ? 'Loading…' : b.blurb; $('bikeStats').innerHTML = Object.entries({ speed: 'Speed', gas: 'Acceleration', agility: 'Agility', suspension: 'Suspension', brakes: 'Brakes' }).map(([k, n]) => `<div><dt>${n}</dt><dd aria-label="${GARAGE[b.id][k]} of 5">${'<i></i>'.repeat(GARAGE[b.id][k])}${'<i class="off"></i>'.repeat(5 - GARAGE[b.id][k])}</dd></div>`).join(''); $('riderName').textContent = w.name; $('riderNote').textContent = loading === 'rider' ? 'Loading…' : w.blurb; $('trackName').textContent = t.name; $('trackNote').textContent = loading === 'track' ? 'Loading…' : best ? `${t.blurb}. Best ${fmt(best.t)}` : t.blurb;
    const L = buildCenterline(t.points, 2), [x0, z0, x1, z1] = [Math.min(...L.x), Math.min(...L.z), Math.max(...L.x), Math.max(...L.z)], p = Array.from(L.x, (x, i) => `${x.toFixed(0)} ${L.z[i].toFixed(0)}`);
    $('trackMap').setAttribute('viewBox', `${x0 - 9} ${z0 - 9} ${x1 - x0 + 18} ${z1 - z0 + 18}`); $('trackMap').firstElementChild.setAttribute('d', `M${p.join('L')}Z`);
  }
  tab(n) { [...$('tabs').children].forEach((t, i) => t.setAttribute('aria-selected', i === n)); [...$('fields').children].forEach((s, i) => { s.hidden = i !== n; }); }
  refresh() { this.sync.forEach((f) => f()); }
  layout() { const r = document.documentElement.style, s = this.s; r.setProperty('--k', s.size / 100); r.setProperty('--op', s.opacity); const c = this.el.controls.classList; c.toggle('swap', s.swap); }
  screen(name) { for (const k of ['menu', 'pause', 'settings']) this.el[k].hidden = k !== name; const play = name === 'play'; this.el.hud.hidden = !play; this.el.controls.hidden = !play; document.body.dataset.screen = name; }
  text(id, v) { if (this.last[id] !== v) { this.last[id] = v; this.el[id].textContent = v; } }
  hud(b, game) {
    this.text('speed', String(Math.round(Math.max(0, b.forwardSpeed) * 3.6))); this.text('gear', String(b.gearbox.gear));
    const r = Math.min(1, b.rpm / 14000); this.el.rpmBar.style.transform = `scaleX(${r.toFixed(3)})`; const red = b.rpm > 12600; if (red !== this.red) { this.red = red; this.el.rpmBar.classList.toggle('red', red); }
    if (game.track.kind === 'circuit') { this.text('lap', game.lapTime === null ? 'Go!' : fmt(game.lapTime)); const b = this.s.bests[game.track.id]; this.text('best', b ? 'Best ' + fmt(b.t) : ''); } else { this.text('lap', 'Training area'); this.text('best', ''); }
  }
  delta(txt, good) { const e = this.el.delta; e.textContent = txt; e.className = good === null ? '' : good ? 'good' : 'bad'; e.hidden = false; clearTimeout(this.dt); this.dt = setTimeout(() => { e.hidden = true; }, 2600); }
  message(t, sub = '') { const m = this.el.msg; m.hidden = !t; if (t) { m.firstElementChild.textContent = t; m.lastElementChild.textContent = sub; } }
}
