import { THREE } from './geo.js';
import { WATER, WET_GLSL } from './wetness.js';
import { CLOUD_GLSL } from './sunlight.js';
import { GLTFLoader } from '../../vendor/GLTFLoader.js';

/** Picture files used by the scenery (sources and licences in THIRD_PARTY.md). Loaded once, before the game starts. */
const FILES = { sky: ['sky', true], dirt: ['dirt', false], dirtN: ['dirt_n', false], grass: ['grass', false], grassN: ['grass_n', false], wood: ['wood', true], straw: ['straw', true], trees: ['trees', true], tufts: ['tufts', true] };
/** Extra files for tracks with a `theme`, fetched when such a track is ridden. */
const EXTRA = { rock: ['rock', false], rockN: ['rock_n', false], trail: ['trail', false], trailN: ['trail_n', false], beach: ['beach', false], beachN: ['beach_n', false], palms: ['palms', true], desert: ['desert', true], skyAlpine: ['sky-alpine', true], skyBay: ['sky-bay', true], skyDusk: ['sky-dusk', true], skyCanyon: ['sky-canyon', true], skyNight: ['sky-night', true] };
const THEMES = { mountain: ['rock', 'rockN', 'trail', 'trailN', 'skyAlpine'], beach: ['rock', 'rockN', 'beach', 'beachN', 'palms', 'skyBay'], canyon: ['rock', 'rockN', 'trail', 'trailN', 'beach', 'beachN', 'desert', 'skyCanyon'], forest: ['beach', 'beachN', 'skyDusk'], stadium: ['skyNight'] }, CUT = ['sky', 'skyAlpine', 'skyBay', 'skyDusk', 'skyCanyon', 'skyNight', 'desert', 'trees', 'tufts', 'palms', 'scenery', 'sceneryN'];
export const TEX = {};
const grey = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };

/** Never rejects: a file that fails to load becomes a plain colour, so the game still starts. */
const fetchAll = (list) => {
  const L = new THREE.TextureLoader();
  return Promise.all(list.filter(([k]) => !TEX[k]).map(async ([k, [file, colour]]) => {
    let t; try { t = await L.loadAsync(new URL(`../../assets/textures/${file}.webp`, import.meta.url).href); } catch (_) { console.warn(`Texture ${file} did not load`); t = k.startsWith('sky') ? grey(150, 185, 220) : k.endsWith('N') ? grey(128, 128, 255) : grey(118, 118, 118); }
    if (colour) t.colorSpace = THREE.SRGBColorSpace; if (!CUT.includes(k)) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    TEX[k] = t;
  }));
};
export const loadTextures = () => fetchAll(Object.entries(FILES));
/** Rocks, trunks, ship...: name -> geometry. Stays empty if the file does not load; the track is then just barer. */
export const SCENERY = {};
const themes = {};
export const loadTheme = (theme) => (!theme ? Promise.resolve() : themes[theme] ||= Promise.all([fetchAll(THEMES[theme].map((k) => [k, EXTRA[k]])), theme === 'stadium' ? null : loadModel('scenery').then(({ scene, sheet, relief }) => {
  if (TEX.scenery) return;
  scene.updateMatrixWorld(true); scene.traverse((o) => {
    if (!o.isMesh) return; const g = o.geometry.clone(), a = g.attributes.position, P = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { P[i * 3] = a.getX(i); P[i * 3 + 1] = a.getY(i); P[i * 3 + 2] = a.getZ(i); }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.applyMatrix4(o.matrixWorld); SCENERY[o.name] = g;      // the file stores small integers, which cannot hold metres
  }); TEX.scenery = sheet; TEX.sceneryN = relief;
}).catch((e) => { console.warn('Scenery did not load', e); delete themes[theme]; })]));

/** Sharpness of the ground at shallow angles. By far the most expensive part of the ground on small GPUs. */
export function setSharpness(q) { for (const k in TEX) { const a = CUT.includes(k) ? 1 : [1, 2, 4, 8][q]; if (TEX[k].anisotropy !== a) { TEX[k].anisotropy = a; TEX[k].needsUpdate = true; } } }

/** Ground: photo textures laid out in world metres, tinted by the vertex colour. Vertex alpha = how grassy it is. */
export const GROUND = { uSoft: { value: 0 }, tD: { value: null }, tDN: { value: null }, tR: { value: null }, tG: { value: null }, tGN: { value: null }, tRN: { value: null }, uRock: { value: new THREE.Color() }, uSnow: { value: 999 } };   // soft: 0 = stony dirt, 1 = smooth sand
/** Dresses the ground for a track: which photo the trail wears, bare rock on steep faces, snow above a height, wet sand by the sea. */
export function dressGround(m, { ground = 'dirt', soft = 0, turf = 'grass', rock = 0x8f8a84, snow = 999 } = {}, theme = '') {
  const G = GROUND; G.uSoft.value = soft; G.tD.value = TEX[ground] || TEX.dirt; G.tDN.value = TEX[ground + 'N'] || TEX.dirtN; G.tG.value = TEX[turf] || TEX.grass; G.tGN.value = TEX[turf + 'N'] || TEX.grassN; G.tR.value = TEX.rock; G.tRN.value = TEX.rockN; G.uRock.value.set(rock); G.uSnow.value = snow;
  for (const [k, on] of [['ROCK', ['mountain', 'beach', 'canyon'].includes(theme) && TEX.rock], ['SHORE', theme === 'beach'], ['STRATA', theme === 'canyon']]) if (!!m.defines[k] !== !!on) { if (on) m.defines[k] = 1; else delete m.defines[k]; m.needsUpdate = true; }
}
/** far = true: the same colours without the small relief and ruts nobody can see beyond 90 m. The near one fades them out before that distance. */
export function groundMaterial(far = false) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.defines = far ? { FINE: 1, FAR: 1 } : { FINE: 1 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, GROUND, WATER);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 track; attribute vec4 wet; varying float vWorn; varying highp vec2 vXZ, vTr; varying highp vec3 vWN; varying highp float vY; varying highp vec3 vWP;' + WET_GLSL.vertexHead)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvXZ = (modelMatrix * vec4(transformed, 1.0)).xz; vTr = track; vWorn = wet.w > 0.5 ? (wet.z - 0.50196) * 0.85 : 0.0; vWN = normal; vY = transformed.y; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;' + WET_GLSL.vertex);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vWorn; varying highp vec2 vXZ, vTr; uniform sampler2D tD, tDN, tG, tGN; uniform float uSoft; float gGrass; varying highp vec3 vWN; varying highp float vY; uniform sampler2D tR, tRN; uniform vec3 uRock; uniform float uSnow; float gRock = 0.0, gSnow = 0.0; vec2 rUV;
      const mat2 TURN = mat2(0.80, 0.60, -0.60, 0.80); varying highp vec3 vWP;${WET_GLSL.head}`)
      .replace('#include <color_fragment>', `
      // photos that cannot show here are not read: no grass on the bare track, no rock on flat ground
      highp vec2 dX = dFdx(vXZ), dZ = dFdy(vXZ); bool green = vColor.a > 0.03; vec3 dA = texture2D(tD, vXZ * 0.42).rgb, gA = vec3(0.46); if (green) gA = textureGrad(tG, vXZ * 0.36, dX * 0.36, dZ * 0.36).rgb;
      #ifdef FINE   // a second, larger and turned copy hides the repetition
        dA = mix(dA, texture2D(tD, TURN * vXZ * 0.137).rgb, 0.45); if (green) gA = mix(gA, textureGrad(tG, TURN * vXZ * 0.113, TURN * dX * 0.113, TURN * dZ * 0.113).rgb, 0.45);
      #endif
      dA = mix(dA, vec3(0.463), uSoft * 0.7);
      gGrass = green ? smoothstep(0.30, 0.70, vColor.a + (gA.g - dA.g) * 0.55) : 0.0;
      vec3 tx = mix(dA, gA, gGrass) * 2.16; tx = mix(vec3(dot(tx, vec3(0.33))), tx, 0.45);
      diffuseColor.rgb *= vColor.rgb * pow(tx, vec3(1.45));
      // worn track: long scrapes along the riding direction and wandering tyre ruts. vTr = (sideways, along) in metres
      float onT = (1.0 - gGrass) * (1.0 - smoothstep(4.2, 6.2, abs(vTr.x)));
      #ifdef FAR
        diffuseColor.rgb *= 1.0 - 0.02 * onT;
      #else
      float nearby = 1.0 - smoothstep(48.0, 84.0, length(vViewPosition));
      if (onT > 0.01) {
        float sc = texture2D(tD, vec2(vTr.x * 0.33, vTr.y * 0.045)).g + texture2D(tD, vec2(vTr.x * 0.83 + 0.4, vTr.y * 0.090)).g - 0.92, rut = 0.0;
        rut = (1.0 - smoothstep(-0.10, -0.03, vWorn)) * (0.55 + 0.45 * step(0.45, fract(vTr.y * 7.0 + 0.5 * step(0.5, fract(vTr.x * 9.0)))));      // knobs printed into the bottom of real ruts
        diffuseColor.rgb *= 1.0 + onT * mix(-0.02, sc * 0.55 - 0.22 * rut, nearby);
      }
      #endif
      diffuseColor.rgb *= 1.0 + (1.0 - gGrass) * clamp(vWorn * (vWorn < 0.0 ? 3.2 : 2.2), -0.45, 0.22);      // damp and shaded below, dry and pale on top
      #ifdef ROCK
        vec3 wn = normalize(vWN), an = abs(wn); float off = smoothstep(4.5, 7.5, abs(vTr.x));
        rUV = (an.y > 0.86 ? vXZ : vec2(an.x > an.z ? vXZ.y : vXZ.x, vY)) * 0.13;
        highp vec2 rX = dFdx(rUV), rZ = dFdy(rUV); gRock = off * (1.0 - smoothstep(0.74, 0.88, wn.y + (gA.g - 0.46) * 0.35));
        vec3 rk = vec3(1.0); if (gRock > 0.004 || vY > uSnow - 14.0) rk = mix(textureGrad(tR, rUV, rX, rZ).rgb, textureGrad(tR, rUV * 0.31 + 0.3, rX * 0.31, rZ * 0.31).rgb, 0.45) * 2.16; rk = mix(vec3(dot(rk, vec3(0.33))), rk, 0.55);
        #ifdef STRATA      // layers of red, orange and pale stone
          float ly = vY * 0.62 + (rk.g - 1.0) * 1.1 + 0.8 * sin(vXZ.x * 0.05) + 0.7 * sin(vXZ.y * 0.041), l1 = sin(ly * 1.9) * 0.5 + sin(ly * 4.7 + 1.3) * 0.3 + sin(ly * 11.0) * 0.2;
          rk *= mix(vec3(0.86, 0.78, 0.74), vec3(1.16, 1.20, 1.20), smoothstep(-0.7, 0.8, l1));
        #endif
        diffuseColor.rgb = mix(diffuseColor.rgb, uRock * pow(rk, vec3(1.7)), gRock);
        gSnow = (0.35 + 0.65 * off) * smoothstep(uSnow - 5.0, uSnow + 7.0, vY + (rk.g - 1.0) * 14.0) * smoothstep(0.58, 0.78, wn.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.85, 0.93), gSnow);
      #endif
      #ifdef SHORE
        float wet = 1.0 - smoothstep(0.10, 0.75, vY + (dA.g - 0.46) * 0.5); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.50, 0.49, 0.50), wet);
      #endif${WET_GLSL.colour}`)
      .replace('#include <opaque_fragment>', WET_GLSL.shine)
      .replace('#include <normal_fragment_maps>', `
      #if defined(FINE) && !defined(FAR)
        vec2 nD = texture2D(tDN, vXZ * 0.42).xy * 2.0 - 1.0, nG = green ? textureGrad(tGN, vXZ * 0.36, dX * 0.36, dZ * 0.36).xy * 2.0 - 1.0 : vec2(0.0);
        vec2 nn = mix(nD * (0.75 - 0.5 * uSoft), nG * 0.6, gGrass) * nearby;
        #ifdef ROCK
          if (gRock > 0.004) nn = mix(nn, (textureGrad(tRN, rUV, rX, rZ).xy * 2.0 - 1.0) * 1.1 * nearby, gRock); nn *= 1.0 - 0.8 * gSnow;
        #endif
${WET_GLSL.relief}        normal = normalize(normal + (viewMatrix * vec4(nn.x, 0.0, nn.y, 0.0)).xyz);
      #endif`);
  };
  return m;
}

/** Surface photo laid on boxes in world metres (fences, bales). */
export function boxMaterial(tex, scale, gain = 1) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.tB = { value: tex };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBP, vBN;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vBN = normal; vec4 bp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        vBN = mat3(instanceMatrix) * vBN; bp = instanceMatrix * bp;
      #endif
      vBP = bp.xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBP, vBN; uniform sampler2D tB;').replace('#include <color_fragment>', `#include <color_fragment>
      vec3 bn = abs(vBN); vec2 bu = bn.y > max(bn.x, bn.z) ? vBP.xz : vec2(bn.x > bn.z ? vBP.z : vBP.x, vBP.y);
      diffuseColor.rgb *= texture2D(tB, bu.yx * ${scale.toFixed(2)}).rgb * ${gain.toFixed(2)};`);
  }; m.customProgramCacheKey = () => `box${scale}${gain}`; return m;
}

/** Cut-out plants. list: [x, y, z, size, cell, flip, brightness]. Upright pictures that turn to face the camera, or crossed pairs (grass). */
export function cutouts(tex, list, { cols, rows, aspect = 1, cross = false, sun, tint = 0xffffff, cheer = null }) {
  const g = new THREE.InstancedBufferGeometry(), P = [], U = [], I = [];
  for (let k = 0; k < (cross ? 2 : 1); k++) { const o = P.length / 3; for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { P.push(x, y, k); U.push(x + 0.5, y); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((t) => t.slice(0, 4))), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((t) => t.slice(4, 7))), 3)); g.instanceCount = list.length;
  const m = new THREE.MeshBasicMaterial({ map: tex, color: tint, alphaTest: 0.35, side: THREE.DoubleSide }); m.alphaToCoverage = true; m.userData.grass = !cheer;
  Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });   // soft edges must not make the page show through
  m.onBeforeCompile = (s) => {
    s.uniforms.uSun = { value: sun }; if (cheer) s.uniforms.uT = cheer;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 iA; attribute vec3 iB; uniform vec3 uSun; varying float vLit;\n#ifdef SUN_MAP\nuniform highp sampler2DShadow sunMap; uniform highp mat4 sunWorld;\n#elif defined(CLOUDS)\nuniform highp mat4 sunWorld;\n#endif\n${CLOUD_GLSL}\n ${cheer ? 'uniform float uT;' : ''}`).replace('#include <uv_vertex>', `
      float cu = iB.y > 0.5 ? 1.0 - uv.x : uv.x; cu = 0.004 + cu * 0.992;
      vMapUv = vec2((mod(iB.x, ${cols.toFixed(1)}) + cu) / ${cols.toFixed(1)}, 1.0 - (floor(iB.x / ${cols.toFixed(1)}) + 1.0 - (0.004 + uv.y * 0.992)) / ${rows.toFixed(1)});`)
      .replace('#include <begin_vertex>', `
      vec2 tc = normalize(cameraPosition.xz - iA.xz), rt = ${cross ? 'vec2(cos(iB.y * 40.0 + position.z * 1.57), sin(iB.y * 40.0 + position.z * 1.57))' : 'vec2(tc.y, -tc.x)'};
      vec3 transformed = iA.xyz + vec3(rt.x * position.x, position.y * ${(1 / aspect).toFixed(3)}, rt.y * position.x) * iA.w;
      vLit = iB.z * (${cross ? 'mix(0.70, 1.12, position.y)' : '0.98 + 0.24 * dot(tc, normalize(uSun.xz))'});${cross ? '\n#ifdef SUN_MAP\n{ vec3 sp = (sunWorld * vec4(iA.xyz + vec3(0.0, 0.25, 0.0), 1.0)).xyz; if (all(greaterThan(sp, vec3(0.002))) && all(lessThan(sp, vec3(0.998)))) vLit *= mix(0.50, 1.0, texture(sunMap, sp)); }\n#endif\n' : ''}
#ifdef CLOUDS
vLit *= mix(1.0, cloudSeen((sunWorld * vec4(iA.xyz, 1.0)).xy), ${cross ? '0.65' : '0.60'});
#endif
${cheer ? ` float ph = fract(sin(dot(iA.xz, vec2(12.9898, 78.233))) * 43758.5); transformed.y += 0.16 * max(0.0, sin(uT * (3.0 + 2.5 * ph) + ph * 40.0)) * step(0.35, ph);
      vLit += 5.0 * step(0.99965, fract(sin(ph * 91.7 + floor(uT * 9.0) * 0.37) * 4375.85));` : ''}`);   // jumping people, camera flashes
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit;').replace('#include <color_fragment>', 'diffuseColor.rgb *= vLit;');
  }; m.customProgramCacheKey = () => `cut${cols}${rows}${aspect}${cross}${!!cheer}`;
  const mesh = new THREE.Mesh(g, m); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); mesh.frustumCulled = false; mesh.userData.n = list.length; return mesh;
}

/** The bikes to choose from. Grips: position in the frame of the bars. Pipe: end of the exhaust. What each is good at: GARAGE in config.js.
 *  skin and tint: a bike that shares the 3D model of the red one wears its own graphics sheet, and its red paint gets this colour. */
export const BIKES = [
  { id: 'red', file: 'bike', name: 'Honda 450', blurb: 'Leans quickest', spring: 0xd80000, grip: [-0.032, 1.094, 0.355], pipe: [0.00, 0.845, 0.100] },
  { id: 'blue', file: 'bike-blue', name: 'Yamaha 450', blurb: 'Best suspension, strong pull', spring: 0x1a22d8, grip: [-0.032, 1.094, 0.355], pipe: [0.00, 0.845, 0.100] },
  { id: 'orange', file: 'bike-orange', name: 'KTM 450', blurb: 'Best brakes', spring: 0xe8e8e8, grip: [-0.045, 1.068, 0.380], pipe: [-0.10, 0.928, 0.104] },
  { id: 'white', file: 'bike-white', name: 'Husqvarna 450', blurb: 'Strongest acceleration', spring: 0xf2f2f2, grip: [-0.045, 1.068, 0.380], pipe: [-0.10, 0.928, 0.104] },
  { id: 'green', file: 'bike', skin: 'bike-green', tint: 0x40be12, name: 'Kawasaki 450', blurb: 'Highest top speed', spring: 0x40be12, grip: [-0.032, 1.094, 0.355], pipe: [0.00, 0.845, 0.100] },
  { id: 'yellow', file: 'bike', skin: 'bike-yellow', tint: 0xf6c200, name: 'Suzuki 450', blurb: 'Handles, rides and stops well, less power', spring: 0xf6c200, grip: [-0.032, 1.094, 0.355], pipe: [0.00, 0.845, 0.100] },
];
/** The riders to choose from. Joints: where they are in the model as it was made (standing, arms out); right side, the left is its mirror image. own: keeps the lengths of his own arms, legs and back. */
export const RIDERS = [
  { id: 'pro', file: 'rider-pro', name: 'Pro rider', blurb: 'Scanned person in team kit', own: true, rest: { hips: [0, 0.9302, 0], mid: [0, 1.1712, 0], neck: [0, 1.5014, 0], head: [0.0096, 1.6128, 0], clav: [0, 1.4621, 0.0298], shoulder: [0, 1.439, 0.1613], elbow: [0, 1.2259, 0.3744], wrist: [0.095, 1.0819, 0.5184], knuckle: [0.1411, 1.0301, 0.5856], hip: [0, 0.9302, 0.0876], knee: [0.011, 0.5276, 0.0876], ankle: [-0.0192, 0.1238, 0.0901] } },
  { id: 'mx', file: 'rider-mx', name: 'Motocross gear', blurb: 'Jersey and chest guard', rest: { neck: [-0.045, 1.520, 0], hips: [0, 0.985, 0], head: [0, 1.715, 0], shoulder: [-0.045, 1.440, 0.185], elbow: [-0.045, 1.185, 0.285], wrist: [0, 0.985, 0.345], knuckle: [0.029, 0.906, 0.392], hip: [0, 0.950, 0.095], knee: [0.005, 0.565, 0.150], ankle: [-0.03, 0.125, 0.168] } },
];
/** Bikes and rider, prepared by the Blender scripts in tools/models. Rejects if a file is missing: there is no game without them. */
export const MODELS = {};
const loads = {};
const loadModel = (k) => loads[k] ||= (async () => {
    const at = (f) => new URL(`../../assets/models/${f}`, import.meta.url).href, G = new GLTFLoader(), L = new THREE.TextureLoader();
    const [g, sheet, relief] = await Promise.all([G.loadAsync(at(k + '.glb')), L.loadAsync(at(k + '.webp')), k.startsWith('rider') || k === 'scenery' ? L.loadAsync(at(k + '_n.webp')) : null]);
    sheet.colorSpace = THREE.SRGBColorSpace; for (const t of [sheet, relief]) if (t) { t.flipY = false; t.anisotropy = 4; } return MODELS[k] = { scene: g.scene, sheet, relief };
})().catch((e) => { delete loads[k]; throw e; });   // may be tried again
/** The rider and the chosen bike; the other bikes are fetched when somebody picks them. */
export const loadBike = (id) => { const { file, skin } = BIKES.find((b) => b.id === id); return Promise.all([loadModel(file), skin && !SKINS[skin] ? new THREE.TextureLoader().loadAsync(new URL(`../../assets/models/${skin}.webp`, import.meta.url).href).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; SKINS[skin] = t; }) : null]); };
/** Graphics sheets of the bikes that share a model. */
export const SKINS = {};
export const loadRider = (id) => loadModel(RIDERS.find((r) => r.id === id).file);
export const loadModels = (bike, rider) => Promise.all([loadRider(rider), loadBike(bike)]);
/** A fresh copy of one named piece, inside its own group, wearing the given materials (by name). */
export function piece(model, name, mats) {
  const o = MODELS[model].scene.getObjectByName(name).clone(), g = new THREE.Group(); g.add(o);
  o.traverse((m) => { if (m.isMesh) { m.material = mats[m.material.name]; m.castShadow = m.receiveShadow = true; } }); return g;
}
