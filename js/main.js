import { Game } from './game.js';
const fail = (m) => { const e = document.getElementById('loading'); e.hidden = false; e.innerHTML = '<p></p>'; e.firstChild.textContent = m; };
try {
  const t = document.createElement('canvas').getContext('webgl2');
  if (!t) fail('This game needs WebGL 2. Update your browser or turn on hardware acceleration.');
  else { t.getExtension('WEBGL_lose_context')?.loseContext(); setTimeout(() => { try { window.PippoMX2 = new Game(document.getElementById('view')); document.getElementById('loading').hidden = true; } catch (e) { console.error(e); fail('The game could not start: ' + e.message); } }, 30); }
} catch (e) { fail('The game could not start: ' + e.message); }
