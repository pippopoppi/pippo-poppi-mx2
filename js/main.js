import { Game } from './game.js';
import { loadSettings } from './ui.js';
import { CIRCUITS } from './track/trackDefinition.js';
import { loadModels, loadTextures, loadTheme } from './graphics/assets.js';
const fail = (m) => { const e = document.getElementById('loading'); e.hidden = false; e.innerHTML = '<p></p>'; e.firstChild.textContent = m; };
try {
  const t = document.createElement('canvas').getContext('webgl2');
  if (!t) fail('This game needs WebGL 2. Update your browser or turn on hardware acceleration.');
  else { t.getExtension('WEBGL_lose_context')?.loseContext(); Promise.all([loadTextures(), loadModels(loadSettings().bike, loadSettings().rider), loadTheme(CIRCUITS.find((c) => c.id === loadSettings().track)?.theme)]).then(() => { try { window.PippoMX2 = new Game(document.getElementById('view')); document.getElementById('loading').hidden = true; } catch (e) { console.error(e); fail('The game could not start: ' + e.message); } }, (e) => { console.error(e); fail('The game files did not load. Check your connection and reload the page.'); }); }
} catch (e) { fail('The game could not start: ' + e.message); }
