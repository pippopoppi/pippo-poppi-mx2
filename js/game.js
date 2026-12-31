import { THREE } from './graphics/geo.js';
import { CRASH } from './config.js';
import { World } from './physics/world.js';
import { Colliders } from './physics/bike.js';
import { buildCircuit, buildTraining } from './track/trackGenerator.js';
import { CIRCUITS, TRAINING } from './track/trackDefinition.js';
import { Sunlight } from './graphics/sunlight.js';
import { Glow } from './graphics/glow.js';
import { Pond } from './graphics/pond.js';
import { Bounce } from './graphics/bounce.js';
import { GLOW, POND } from './config.js';
import { Grime } from './graphics/wetness.js';
import { DIRT } from './config.js';
import { Meter } from './graphics/meter.js';
import { Environment, SUN } from './graphics/environment.js';
import { loadBike, loadRider, loadTheme } from './graphics/assets.js';
import { MotorcycleModel } from './graphics/motorcycleModel.js';
import { RiderModel } from './graphics/riderModel.js';
import { Particles } from './graphics/particles.js';
import { CameraRig, CAMERAS } from './camera.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { UI, DEFAULTS, loadSettings, saveSettings, fmt } from './ui.js';

const $ = (id) => document.getElementById(id);
const SPLITS = 8;

export class Game {
  constructor(canvas) {
    this.canvas = canvas; this.settings = loadSettings(); this.state = 'menu'; this.tracks = {}; this.crashes = 0;
    this.tiles = matchMedia('(pointer: coarse)').matches;      // phones smooth edges almost for free while drawing; computers do it at the end (glow.js)
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.tiles, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; r.shadowMap.type = THREE.PCFSoftShadowMap; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(62, 2, 0.12, 1100);
    this.env = new Environment(this.scene); this.sunlight = new Sunlight(this.scene); this.grime = new Grime(); this.env.wet = this.settings.wet; const es = this.mirror = new THREE.Scene(); this.shine = {};
    const sky = this.env.dome.clone(); sky.scale.setScalar(50 / 900); es.add(sky);
    const floor = this.mirrorFloor = new THREE.Mesh(new THREE.CircleGeometry(45, 20), new THREE.MeshBasicMaterial({ color: 0x8a6446 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -3; es.add(floor);
    const lamp = this.lamp = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 12, 9) })); es.add(lamp); this.reflect();
    this.bikes = {}; this.bikeModel = this.bikes[this.settings.bike] = new MotorcycleModel(this.envMap, this.settings.bike); this.riders = {}; this.rider = this.riders[this.settings.rider] = new RiderModel(this.envMap, this.settings.rider); this.scene.add(this.bikeModel.root, this.rider.root);
    this.particles = new Particles(this.scene); this.rig = new CameraRig(this.camera); this.audio = new Audio();
    this.blob = this.makeBlob(); this.scene.add(this.blob); const sh = this.env.sun.shadow; sh.camera.left = sh.camera.bottom = -3.4; sh.camera.right = sh.camera.top = 3.4; sh.camera.near = 5; sh.camera.far = 60; sh.bias = -0.00018; sh.normalBias = 0.008;      // small, so that the shadow starts right at the tyres
    this.treads = [0, 1].map(() => { const m = this.makeBlob(); m.scale.set(0.30, 1, 0.42); m.material.opacity = 0; this.scene.add(m); return m; });
    this.input = new Input(this.settings); this.ui = new UI(this.settings, (k) => this.apply(k)); this.bindings();
    this.meter = new Meter(r); this.glow = new Glow(r); this.pond = new Pond(r, [this.env.sun, this.env.hemi]); this.bounce = new Bounce();
    this.fps = 60; this.res = 1; this.slowT = 0; this.fastT = 0; this.shadowDist = 0;
    this.select(this.settings.track); for (const k of ['quality', 'camera', 'volume', 'marks', 'meter', 'dirt', 'bounce']) this.apply(k);
    addEventListener('resize', () => this.resize()); addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250)); this.resize();
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.state === 'play') this.pause(); this.audio.suspend(); } else { this.lastT = 0; if (this.audio.ctx) this.audio.resume(); } });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.state === 'play') this.pause(); }); canvas.addEventListener('webglcontextrestored', () => this.select(this.track.id, true));
    this.ui.screen('menu'); this.lastT = 0; this.frame = this.frame.bind(this); requestAnimationFrame(this.frame);
  }
  /** What shiny parts mirror: the sky, ground and sun of the track. One picture per mood, made once. */
  reflect() {
    const e = this.env, k = e.moodName || 'day';
    if (!this.shine[k]) { const pm = new THREE.PMREMGenerator(this.renderer), night = e.now?.night; this.mirror.children[0].rotation.copy(e.dome.rotation); this.mirrorFloor.material.color.set(e.hemi.groundColor); this.lamp.position.copy(SUN).multiplyScalar(40); this.lamp.material.color.setRGB(14, 12, 9).multiplyScalar(night ? 0.7 : 1); this.shine[k] = pm.fromScene(this.mirror, 0.03).texture; pm.dispose(); }
    this.envMap = this.shine[k]; for (const m of [...Object.values(this.bikes || {}), ...Object.values(this.riders || {})]) m.root.traverse((o) => { if (o.material?.envMap) o.material.envMap = this.envMap; });
  }
  makeBlob() { const g = new THREE.PlaneGeometry(2.3, 0.85).rotateX(-Math.PI / 2); const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 2, 32, 32, 31); q.addColorStop(0, 'rgba(0,0,0,.62)'); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, fog: false })); }

  bindings() {
    const on = (id, f) => $(id).addEventListener('click', f), I = this.input;
    on('btnRide', () => this.start(this.settings.track)); on('btnTraining', () => this.start('training')); on('btnSettings', () => this.openSettings('menu')); on('btnResume', () => this.resume()); on('btnRestart', () => { this.toStart(); this.resume(); }); on('btnSettings2', () => this.openSettings('pause')); on('btnMenu', () => this.menu()); on('btnHome', () => this.menu()); on('btnBack', () => this.closeSettings());
    on('btnMute', () => { this.settings.muted = !this.settings.muted; saveSettings(this.settings); this.apply('muted'); this.ui.refresh(); });
    on('btnReset2', () => { const { bike, rider, track, bests } = this.settings; Object.assign(this.settings, DEFAULTS, { bike, rider, track, bests, seen: true }); saveSettings(this.settings); this.ui.refresh(); this.ui.layout(); for (const k of ['help', 'wet', 'dirt', 'fx', 'quality', 'clouds', 'bounce', 'camera', 'volume', 'marks', 'meter']) this.apply(k); });
    document.addEventListener('pointerdown', (e) => { if (this.state === 'play' && this.world.bike.crashed && this.world.t.crash > 0.5 && !e.target.closest('#top')) this.respawn(); });
    I.bind('reset', () => { if (this.state === 'play') this.respawn(); });
    I.bind('camera', () => { if (this.state !== 'play') return; this.rig.next(); this.settings.camera = this.rig.mode; saveSettings(this.settings); this.ui.refresh(); this.ui.delta(CAMERAS[this.rig.mode], null); });
    I.bind('pause', () => (this.state === 'play' ? this.pause() : this.state === 'pause' ? this.resume() : this.state === 'settings' ? this.closeSettings() : 0)); I.bind('mute', () => $('btnMute').click()); I.bind('meter', () => { this.settings.meter = !this.settings.meter; saveSettings(this.settings); this.apply('meter'); this.ui.refresh(); });
  }
  apply(k) {
    const s = this.settings; if (this.world && (k === 'help' || k === 'flips')) { this.world.setHelp(s.help, s.flips); $('assistTag').textContent = { easy: 'Easy', normal: 'Normal', pro: 'Pro' }[s.help]; }
    if (k === 'quality' || k === 'shadows') { this.env.setQuality(s.quality); this.particles.set(s.fx, s.quality); const on = s.shadows; this.renderer.shadowMap.enabled = on; this.env.sun.castShadow = on; const z = [512, 1024, 2048, 2048][s.quality], sh = this.env.sun.shadow; if (sh.mapSize.x !== z) { sh.mapSize.set(z, z); sh.map?.dispose(); sh.map = null; } this.blob.visible = !on; this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); this.res = 1; this.resize(); this.bakeSun(); }
    if (k === 'meter') this.meter.show(s.meter); if (k === 'wet') this.env.setWet(s.wet); if (k === 'glow' || k === 'quality') { const halo = s.glow && s.quality >= GLOW.from; this.glow.set(halo || !this.tiles, GLOW.samples[s.quality], halo); } if (k === 'pond' || k === 'quality') this.pond.set(s.pond ? POND.size[s.quality] : 0); if (k === 'bounce') this.bounce.on = s.bounce; if (k === 'clouds') this.bakeSun(); if (k === 'fx') this.particles.set(s.fx, s.quality); if (k === 'dirt') { this.grime.on = s.dirt; this.grime.put(); }
    if (k === 'bike') this.wear(s.bike); if (k === 'rider') this.dressUp(s.rider); if (k === 'track') this.visit(s.track); if (k === 'camera') { this.rig.mode = s.camera; this.rig.snap = true; } if (k === 'volume' || k === 'muted') { this.audio.volume = s.volume; this.audio.muted = s.muted; $('btnMute').textContent = s.muted ? 'Sound off' : 'Sound on'; } if (k === 'marks') { this.particles.enableMarks = s.marks; this.particles.clear(); }
  }
  resize() { const w = innerWidth, h = innerHeight, cap = [1.25, 2, 2.5, 3][this.settings.quality]; this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, cap) * this.res); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  // ------------------------------------------------------------------ tracks and riding
  select(id, force) {
    if (this.track?.id === id && !force) return; const def = CIRCUITS.find((c) => c.id === id); this.track = this.tracks[id] ||= def ? buildCircuit(def) : buildTraining(TRAINING);
    this.world = new World(this.track); this.world.onStep = (w, dt) => this.step(w, dt); this.world.setBike(this.bikeId || this.settings.bike); this.apply('help'); this.env.load(this.track, this.settings.quality); this.reflect(); this.particles.light(this.env); this.bakeSun(); this.world.sim.colliders = new Colliders(this.env.trunks); this.toStart();
  }
  /** Shadows of the whole track, once per track and quality. */
  bakeSun() { if (!this.env.track) return; const { shadows, quality: q } = this.settings; this.sunlight.bake(this.renderer, this.env, SUN, shadows ? [1024, 2048, 4096, 6144][q] : 0, [1, 4, 4, 4][q], this.settings.clouds ? this.env.now.clouds : null); this.sunlight.dress(this.particles.root); for (const m of [...Object.values(this.bikes || {}), ...Object.values(this.riders || {})]) this.sunlight.dress(m.root); }
  /** The sharp shadow follows the bike, and the rider too when he is thrown off. It moves in whole pixels, so that its edges do not shimmer. */
  followSun(s, thrown) {
    const L = this.env.sun, c = L.shadow.camera, t = L.target.position.set(s[0], s[1] - 0.3, s[2]), v = this._sv ||= new THREE.Vector3(), M = this._sm ||= new THREE.Matrix4(); let half = 3.4;
    if (thrown) { v.set(s[26], s[27], s[28]); half = Math.min(16, Math.ceil(Math.max(3.4, t.distanceTo(v) / 2 + 2))); t.lerp(v, 0.5); }
    if (c.right !== half) { c.left = c.bottom = -half; c.right = c.top = half; c.updateProjectionMatrix(); }
    M.lookAt(SUN, v.set(0, 0, 0), L.up); const px = 2 * half / L.shadow.mapSize.x; for (const k of [0, 1]) { v.setFromMatrixColumn(M, k); const d = t.dot(v); t.addScaledVector(v, Math.round(d / px) * px - d); } L.position.copy(t).addScaledVector(SUN, 30);
  }
  toStart() { this.grime.clean(); const t = this.track; if (t.kind === 'circuit') { const L = t.line, i = t.start; this.place(L.x[i], L.z[i], t.heading(i)); } else this.place(...t.start); this.resetLap(); this.lastS = 0; }
  place(x, z, h, v = 0) { this.world.spawn(x, z, h, v); this.rig.snap = true; this.particles.clear(); this.ui.message(''); this.safe = [x, z, h]; this.hist = []; this.histT = 0; this.offT = 0; }
  respawn() { const t = this.track; if (t.kind === 'circuit') { const i = t.safeBefore(this.lastS); this.place(t.line.x[i], t.line.z[i], t.heading(i), 6); this.lastS = i * t.line.ds; } else { const p = this.hist[0] || this.safe; this.place(...p, 3); } }
  /** Put the chosen bike under the rider, fetching its file the first time. If that fails, the old one stays. */
  async wear(id) {
    const old = this.bikeModel;
    if (!this.bikes[id]) { this.ui.picked('bike'); try { await loadBike(id); } catch (e) { console.error(e); if (this.settings.bike === id) { this.settings.bike = Object.keys(this.bikes).find((k) => this.bikes[k] === this.bikeModel); saveSettings(this.settings); this.ui.picked(); $('bikeNote').textContent = 'That bike did not load. Check your connection'; } return; } }
    if (this.settings.bike !== id) return;    // somebody has already picked another one
    this.bikeModel = this.bikes[id] ||= new MotorcycleModel(this.envMap, id); if (this.bikeModel !== old) { this.scene.remove(old.root); this.scene.add(this.bikeModel.root); this.sunlight.dress(this.bikeModel.root); } this.bikeId = id; this.world.setBike(id); this.ui.picked();
  }
  /** The same for the rider's clothes. */
  async dressUp(id) {
    const old = this.rider; if (!this.riders[id]) { this.ui.picked('rider'); try { await loadRider(id); } catch (e) { console.error(e); if (this.settings.rider === id) { this.settings.rider = Object.keys(this.riders).find((k) => this.riders[k] === this.rider); saveSettings(this.settings); this.ui.picked(); $('riderNote').textContent = 'Did not load. Check your connection'; } return; } }
    if (this.settings.rider !== id) return; this.rider = this.riders[id] ||= new RiderModel(this.envMap, id); if (this.rider !== old) { this.scene.remove(old.root); this.scene.add(this.rider.root); this.sunlight.dress(this.rider.root); } this.ui.picked();
  }
  /** Shows the picked track behind the menu, once the player stops clicking through the list. */
  visit(id) {
    clearTimeout(this.visitT); if (this.track.id === id) return this.ui.picked();
    this.visitT = setTimeout(async () => { this.ui.picked('track'); await loadTheme(CIRCUITS.find((c) => c.id === id)?.theme); setTimeout(() => { if (this.state === 'menu' && this.settings.track === id) { this.select(id); this.lastT = 0; } this.ui.picked(); }, 30); }, 350);
  }
  start(id) {
    clearTimeout(this.visitT); this.audio.unlock(); this.fullscreen(); this.loading(id !== this.track.id, CIRCUITS.find((c) => c.id === id)?.theme, () => { this.select(id); this.toStart(); this.resume(); }); }
  loading(show, theme, f) { if (!show) return f(); $('loading').hidden = false; loadTheme(theme).then(() => setTimeout(() => { f(); $('loading').hidden = true; }, 40)); }
  fullscreen() { const e = document.documentElement; if (matchMedia('(pointer: coarse)').matches && e.requestFullscreen && !document.fullscreenElement) e.requestFullscreen().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); }
  resume() { this.audio.unlock(); this.state = 'play'; this.input.release(); this.input.enabled = true; this.ui.screen('play'); this.lastT = 0; this.world.acc = 0; this.hint(); }
  pause() { this.state = 'pause'; this.input.enabled = false; this.input.release(); this.ui.screen('pause'); }
  menu() { this.state = 'menu'; this.input.enabled = false; this.input.release(); this.ui.screen('menu'); this.ui.picked(); if (this.track.kind === 'circuit') this.toStart(); else this.visit(this.settings.track); }
  openSettings(from) { this.back = from; this.state = 'settings'; this.ui.refresh(); this.ui.screen('settings'); }
  closeSettings() { this.state = this.back; this.ui.screen(this.back); }

  /** First ride only: say what the thumbs do, then get out of the way. */
  hint() { const s = this.settings, e = $('hint'); if (s.seen) return; s.seen = true; saveSettings(s); e.hidden = false; setTimeout(() => { e.hidden = true; }, 7000); }

  resetLap() { this.lapTime = null; this.next = 0; this.splits = []; this.cut = false; }
  /** After every fixed physics step: timing, checkpoints, safe positions, telemetry. */
  step(w, dt) {
    const b = w.bike, t = this.track; 
    if (this.lapTime !== null) this.lapTime += dt;
    if (t.kind === 'circuit') {
      const k = t.terrain.index(b.pos[0], b.pos[2]), s = t.terrain.s[k], on = s >= 0 && t.terrain.edge[k] < 3; if (!on) { this.offT += dt; return; } this.offT = 0;
      const len = t.line.length, rel = (s - t.finish + len) % len; let d = s - this.lastS; if (d > len / 2) d -= len; if (d < -len / 2) d += len;
      if (Math.abs(d) < 25 || b.airTime > 0) {
        const g = Math.floor(rel / len * SPLITS); // sector 0 begins at the line
        if (g === this.next % SPLITS && d >= 0) { if (g === 0) this.line(); else if (this.lapTime !== null) this.split(g); }
      }
      else if (this.lapTime !== null && !this.cut) { this.cut = true; this.ui.delta('Shortcut: lap not counted', false); }
      this.lastS = s;
    } else if ((this.histT += dt) > 0.5) { this.histT = 0; if (!b.crashed && b.front.contact && b.rear.contact && Math.abs(b.lean) < 0.3 && t.terrain.edge[t.terrain.index(b.pos[0], b.pos[2])] < 0 && b.front.n[1] > 0.995) { this.hist.push([b.pos[0], b.pos[2], b.heading]); if (this.hist.length > 5) this.hist.shift(); } }
  }
  line() {
    const s = this.settings, L = this.lapTime;
    if (L !== null && this.next === SPLITS && !this.cut) { const best = s.bests[this.track.id]?.t ?? null, rec = best === null || L < best; if (rec) { s.bests[this.track.id] = { t: L, v: this.track.def.version || 1, splits: [...this.splits] }; saveSettings(s); this.ui.picked(); } this.ui.delta(`${fmt(L)}${best === null ? '' : `  ${L < best ? '−' : '+'}${Math.abs(L - best).toFixed(2)}`}`, rec); this.audio.beep(rec ? 1320 : 880); this.lastLap = L; } else this.audio.beep(660);
    this.lapTime = 0; this.next = 1; this.splits = []; this.cut = false;
  }
  split(g) { this.splits[g] = this.lapTime; this.next = g + 1; const b = this.settings.bests[this.track.id]?.splits[g]; if (b) { const d = this.lapTime - b; this.ui.delta(`${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`, d < 0); } }

  events() {
    const w = this.world, b = w.bike, A = this.audio;
    for (const e of w.events) {
      if (e.type === 'landing') {
        if (e.v > 1.6) A.landing(e.v * 0.8); if (e.v > 2.2) { const c = b.rear.contact ? b.rear : b.front; this.particles.burst(b.terrain, c.point, Math.min(7, e.v), c.surf, 1, b.vel); }
        if (e.air > 0.6 && e.dist > 8) this.ui.delta(`${e.flips ? (Math.abs(e.flips) > 1 ? Math.abs(e.flips) + ' flips! ' : 'Flip! ') : e.grade === 'perfect' ? 'Perfect ' : ''}${e.dist.toFixed(0)} m`, e.grade === 'rough' ? null : true);
      } else if (e.type === 'bump') { A.bottom(); } else if (e.type === 'knock') { A.landing(Math.min(3.2, (e.v - 2.6) * 0.9)); } else if (e.type === 'crash') { A.crash(e.v); this.grime.splat(DIRT.splat); this.particles.burst(b.terrain, b.pos, 6, b.rear.surf, 1.3, b.vel); this.ui.message(e.reason, ++this.crashes % 3 === 0 && this.settings.help !== 'easy' ? 'Easy help is in Settings, under Riding' : 'Tap to get back on'); }
      else if (e.type === 'nan') { this.ui.delta('Physics reset', null); this.world.bad = false; this.respawn(); }
    } w.events.length = 0;
    if (b.crashed && w.t.crash > CRASH.respawnDelay) this.respawn(); if (!this.track.terrain.inside(b.pos[0], b.pos[2], 7) || this.offT > 6) this.respawn();
    const T = this.track.terrain; if (!b.crashed && b.airTime === 0 && (this.track.pit?.(b.pos[0], b.pos[2]) || (T.sea !== undefined && T.height(b.pos[0], b.pos[2]) < T.sea - 1.1))) { this.respawn(); this.ui.delta(this.track.def.sea === undefined && T.sea === undefined ? 'Into the ravine!' : 'Too deep!', false); }
  }

  // ------------------------------------------------------------------ frame
  frame(t) {
    requestAnimationFrame(this.frame); const now = t / 1000, raw = this.lastT ? now - this.lastT : 1 / 60; this.lastT = now; const dt = Math.min(0.1, Math.max(0, raw)); if (raw > 0) this.fps += (1 / Math.max(raw, 1e-3) - this.fps) * 0.05;
    this.meter.begin(); this.tick(dt); this.meter.end(raw, ['Low', 'Medium', 'High', 'Ultra'][this.settings.quality], this.state === 'play'); if (this.state === 'play') this.adapt(raw);
  }
  tick(dt) {
    const w = this.world, b = w.bike, play = this.state === 'play', sdt = play ? dt : 0;
    if (play) { Object.assign(w.input, this.input.update(dt)); if (this.demo) this.demo(w); w.update(dt); this.events(); this.particles.emit(b, sdt, this.bikeModel.pipe); this.slideDust(w, sdt); if (!b.crashed) this.grime.ride(b, this.env.pal, sdt); }
    else if (this.state === 'menu') this.orbit(dt);
    this.draw(dt, sdt); this.audio.update(b, play); if (play) this.ui.hud(b, this);
  }
  /** Dust where the thrown rider slides along. */
  slideDust(w, dt) { const s = w.view, o = this._hip ||= [0, 0, 0, false]; if (w.ragdoll.active && o[3] && dt > 0) this.particles.drag(w.bike.terrain, s[26], s[27], s[28], (s[26] - o[0]) / dt, (s[28] - o[2]) / dt, dt); o[0] = s[26]; o[1] = s[27]; o[2] = s[28]; o[3] = w.ragdoll.active; }
  draw(dt, sdt) {
    const w = this.world, s = w.view, b = w.bike, T = this.track.terrain; this.bikeModel.update(s); this.grime.follow(this.bikeModel.root); if (w.ragdoll.active) this.rider.ragdoll(s, dt); else this.rider.pose(s, this.bikeModel);
    if (this.state !== 'menu') this.rig.update(this.state === 'play' ? dt : 0, w, this.rider, T, { fov: this.settings.fov, height: this.settings.camHeight, stabilise: this.settings.stabilise });
    this.particles.update(sdt); this.env.update(this.camera, dt); this.followSun(s, w.ragdoll.active); this.sunlight.drift(dt); this.bounce.update(this.env, s[0], s[1], s[2], dt);
    // the dark patch where a tyre presses on the ground; it fades as the wheel lifts
    [b.front, b.rear].forEach((q, i) => { const d = this.treads[i], p = q.point, lift = w.ragdoll.active || b.crashed ? 1 : q.contact ? 0 : 0.6; d.material.opacity += ((1 - lift) * (0.75 + 0.25 * Math.min(1, q.N / 1500)) - d.material.opacity) * Math.min(1, (dt || 1) * 30); if (!(d.visible = d.material.opacity > 0.03)) return;
      const dx = s[0] - b.pos[0], dz = s[2] - b.pos[2], x = p[0] + dx, z = p[2] + dz, n = this._n ||= [0, 1, 0]; d.position.set(x, T.normal(x, z, n) + 0.012, z); d.quaternion.setFromUnitVectors(this._u ||= new THREE.Vector3(0, 1, 0), (this._v ||= new THREE.Vector3()).set(...n)); d.rotateY(b.heading); });
    if (this.blob.visible) { const h = T.height(s[0], s[2]), k = Math.max(0.25, 1 - (s[1] - h - 0.6) * 0.22), n = this._n ||= [0, 1, 0]; T.normal(s[0], s[2], n); this.blob.position.set(s[0], h + 0.03, s[2]); this.blob.quaternion.setFromUnitVectors(this._u ||= new THREE.Vector3(0, 1, 0), (this._v ||= new THREE.Vector3()).set(...n)); this.blob.rotateY(b.heading); this.blob.material.opacity = k; }
    this.meter.draw(() => this.paint());
  }
  paint() {
    const r = this.renderer, w = this.world; r.info.reset();
    r.shadowMap.autoUpdate = !this.pond.render(this.scene, this.camera.position, this.track.terrain, w.view, w.ragdoll.active, this.bikeModel, this.rider);      // the bike's shadow is drawn once, whoever comes first
    this.glow.render(this.scene, this.camera); r.shadowMap.autoUpdate = true;
  }
  orbit(dt) { this.ang = (this.ang ?? 0.55) + dt * 0.10; const s = this.world.view, c = this.camera, a = this.ang, r = innerWidth > innerHeight ? 3.7 : 5.2; this.rider.setFirstPerson(false); const x = s[0] + Math.cos(a) * r, z = s[2] + Math.sin(a) * r; c.position.set(x, Math.max(s[1] + 0.55, this.track.terrain.height(x, z) + 0.5), z); c.up.set(0, 1, 0); const k = innerWidth > innerHeight ? 0.85 : 0; c.lookAt(s[0] - Math.sin(a) * k, s[1] + 0.18, s[2] + Math.cos(a) * k); if (c.fov !== 45) { c.fov = 45; c.updateProjectionMatrix(); } }
  /** Lower the render resolution when frames are late, raise it again when there is headroom. */
  adapt(raw) { if (!this.settings.autoQuality || raw > 0.25) return; const f = this.fps; this.slowT = f < 55 ? this.slowT + raw : 0; this.fastT = f > 58 ? this.fastT + raw : 0; if (this.slowT > 1.2 && this.res > 0.5) { this.res = Math.max(0.5, this.res * 0.85); this.slowT = 0; this.resize(); } else if (this.fastT > 12 && this.res < 1) { this.res = Math.min(1, this.res * 1.1); this.fastT = 0; this.resize(); } }
}
