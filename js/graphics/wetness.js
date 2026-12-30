import { THREE } from './geo.js';
import { WET, DIRT } from '../config.js';
import { noise } from '../track/trackGenerator.js';
import { LIGHT, BOUNCE_HEAD, BOUNCE_GLSL } from './bounce.js';
/** Mud, puddles and a bike that gets dirty. Only looks: grip and terrain heights stay the same, so lap times stay comparable.
 *  Where water stands depends on the shape of the track: flat places and the bottom of dips, never slopes or crests. */
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, sat = (x) => Math.min(1, Math.max(0, x)), lerp = (a, b, t) => a + (b - a) * t;

/** Two bytes per terrain node: always muddy, wet after rain. Made once per track. */
export function wetMap(track) {
  const T = track.terrain; if (T.wet) return T.wet; const W = T.wet = new Uint8Array(T.h.length * 2), n = [0, 1, 0], R = Math.round(WET.dip / T.cell), amount = track.def.mud ?? 0, cut = lerp(0.6, -0.05, amount);
  for (let j = R; j < T.nz - R; j++) for (let i = R; i < T.nx - R; i++) {
    const k = j * T.nx + i, e = T.edge[k]; if (e > 0.6 || (T.sea !== undefined && T.h[k] < T.sea + 0.35)) continue;
    const x = T.x0 + i * T.cell, z = T.z0 + j * T.cell; T.broad(x, z, n);
    const low = (T.h[k - R] + T.h[k + R] + T.h[k - R * T.nx] + T.h[k + R * T.nx]) / 4 - T.h[k];                  // > 0 at the bottom of a dip
    const holds = smooth(WET.slope[0], WET.slope[1], n[1]) * sat(0.6 + low * 9) * (1 - smooth(-0.7, 0.6, e));
    W[k * 2 + 1] = holds * 255; if (amount) W[k * 2] = holds * smooth(cut, cut + 0.22, noise(x / 21 + 7, z / 21 + 3)) * 255;
  }
  return W;
}
/** The same shape of puddles in the shader and here, so that water splashes where water is seen. */
const pools = (x, z) => 0.5 + 0.25 * (Math.sin(x * 0.83 + 1.7 * Math.sin(z * 0.41)) + Math.sin(z * 1.07 + 1.3 * Math.sin(x * 0.57 + 2))) + 0.075 * (Math.sin(x * 2.3 + 1.9 * Math.sin(z * 1.9)) + Math.sin(z * 2.7 + 2.1 * Math.sin(x * 1.6 + 1)));
const POOLS = 'float pools(highp vec2 p) { return 0.5 + 0.25 * (sin(p.x * 0.83 + 1.7 * sin(p.y * 0.41)) + sin(p.y * 1.07 + 1.3 * sin(p.x * 0.57 + 2.0))) + 0.075 * (sin(p.x * 2.3 + 1.9 * sin(p.y * 1.9)) + sin(p.y * 2.7 + 2.1 * sin(p.x * 1.6 + 1.0))); }';
const mix2 = new THREE.Vector2();
export const WATER = { uWet: { value: mix2 }, tSky: { value: null }, uSkyTurn: { value: 0 }, uSkyTint: { value: new THREE.Color() }, uBank: { value: new THREE.Color() }, uBankH: { value: 0.2 }, uSunDir: { value: null }, uGlint: { value: new THREE.Color() }, uMud: { value: new THREE.Color() }, uTime: { value: 0 },
  tPond: { value: null }, uPondView: { value: new THREE.Matrix4() }, uPond: { value: new THREE.Vector4() } };      // picture of the bike from below (pond.js), where it looks from, middle of the bike and 1 = in use

/** Sets wet[0] = how wet the ground is, wet[1] = depth of a puddle, both 0..1. */
export function wetAt(T, x, z, wet) {
  const W = T.wet, k = T.index(x, z) * 2; if (!W || !(mix2.x || mix2.y)) { wet[0] = wet[1] = 0; return wet; }
  const w = wet[0] = Math.min(1, W[k] / 255 * mix2.x + W[k + 1] / 255 * mix2.y); wet[1] = w > 0.05 ? smooth(0, 0.11, pools(x, z) - T.worn(x, z) * WET.sink - lerp(WET.pool[0], WET.pool[1], w)) : 0; return wet;
}
/** level: 0 off, 1 some mud, 2 after rain. */
export function setWater(env, level, quality) {
  const U = WATER, d = env.dome, m = env.now, [some, rain] = WET.levels[level]; mix2.set(some, rain); wetMap(env.track);
  U.tSky.value = d.material.map; U.uSkyTurn.value = d.rotation.y; U.uSkyTint.value.copy(d.material.color); U.uSunDir.value = env.sunDir; U.uGlint.value.copy(env.sun.color).multiplyScalar(env.sun.intensity); U.uTime = env.time;
  const [colour, high] = m.bank || [0x1c2414, 0.2]; U.uBank.value.set(colour); U.uBankH.value = high; U.uMud.value.setRGB(...env.pal.dirt).multiplyScalar(0.16);
  for (const [mat, n] of [[env.terrainMat, level ? quality + 1 : 0], [env.farMat, level ? 1 : 0]]) if ((mat.defines.WET || 0) !== n) { if (n) mat.defines.WET = n; else delete mat.defines.WET; mat.needsUpdate = true; }
}
/** Pieces of the ground shader (assets.js). WET 1 = Low: plain sky colour, 2 = Medium: mirrors the sky, 3 = High: ripples and the bike too. */
export const WET_GLSL = {
  vertexHead: '\n#ifdef WET\nuniform vec2 uWet; varying float vWet;\n#endif\n', vertex: '\n#ifdef WET\nvWet = dot(wet.xy, uWet);\n#endif\n',
  head: `
    #ifdef WET
      varying float vWet; uniform sampler2D tSky; uniform float uSkyTurn, uBankH; uniform highp float uTime; uniform vec3 uSkyTint, uBank, uSunDir, uGlint, uMud; ${POOLS}
      #if WET > 2
        uniform sampler2D tPond; uniform highp mat4 uPondView; uniform highp vec4 uPond;
      #endif
      vec3 skyAt(vec3 d) {
        #if WET > 1
          float c = cos(uSkyTurn), s = sin(uSkyTurn); vec3 l = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
          float az = atan(l.z, -l.x) * 0.15915494, v = 1.0 - acos(clamp(l.y, 0.02, 1.0)) * 0.31830989 * ${(2048 / 1088).toFixed(5)};
          return mix(mix(uBank, vec3(0.30, 0.36, 0.42) * uSkyTint, 0.35), textureLod(tSky, vec2(fract(az), v), 2.0).rgb * uSkyTint, smoothstep(-0.03, 0.05, d.y - uBankH * (0.75 + 0.18 * sin(az * 75.0) + 0.12 * sin(az * 201.0))));      // trees or hills stand in front of the lowest part of the sky
        #else
          return mix(uBank, vec3(0.42, 0.52, 0.62) * uSkyTint, smoothstep(0.0, 0.3, d.y));
        #endif
      }
    #endif`,
  /** after the dry colour is known; needs gGrass */
  colour: `
    #ifdef WET
      float gWet = min(1.0, vWet) * (1.0 - gGrass), gPool = 0.0;
      #ifndef FAR
        if (gWet > 0.05) gPool = smoothstep(0.0, 0.11, pools(vXZ) - vWorn * ${WET.sink.toFixed(1)} + (dA.g - 0.46) * 0.38 - mix(${WET.pool[0].toFixed(3)}, ${WET.pool[1].toFixed(3)}, gWet)) * nearby;
      #endif
      diffuseColor.rgb *= 1.0 - ${WET.darken.toFixed(2)} * smoothstep(0.0, 0.6, gWet); diffuseColor.rgb = mix(diffuseColor.rgb, uMud, gPool * 0.85);
    #endif`,
  /** water is flat, whatever the stones below */
  relief: '\n#if defined(WET) && !defined(FAR)\nnn *= 1.0 - gPool;\n#endif\n',
  shine: `
    #if defined(WET) && !defined(FAR)
      if (gWet > 0.05) {
        vec3 toEye = normalize(cameraPosition - vWP), wn = mix(normalize((vec4(normal, 0.0) * viewMatrix).xyz), vec3(0.0, 1.0, 0.0), gPool);
        #if WET > 2
          vec2 rp = vXZ + 0.22 * sin(vXZ.yx * 2.3 + uTime * 0.4); wn.xz += gPool * (1.0 - smoothstep(8.0, 26.0, length(vViewPosition))) * 0.007 * (vec2(0.80, 0.60) * sin(dot(rp, vec2(8.8, 6.6)) + uTime * 2.6) + vec2(-0.35, 0.94) * sin(dot(rp, vec2(-5.9, 15.8)) - uTime * 3.3) + vec2(0.97, -0.24) * sin(dot(rp, vec2(21.3, -5.3)) + uTime * 4.1));
        #endif
        wn = normalize(wn); vec3 rd = reflect(-toEye, wn); rd.y = abs(rd.y); float fr = 0.03 + 0.97 * pow(1.0 - max(0.0, dot(wn, toEye)), 4.0), sd = max(0.0, dot(rd, uSunDir)), lit = 1.0;
        #if defined(SUN_MAP) || defined(CLOUDS)
          lit = sunLeft(-vViewPosition);
        #endif
        vec3 seen = skyAt(rd);
        #if WET > 2
          if (uPond.w > 0.5) {      // where the mirrored ray passes the bike
            highp vec4 pq = uPondView * vec4(vWP + rd * max(0.0, dot(uPond.xyz - vWP, rd)), 1.0); vec2 pu = pq.xy / pq.w;
            if (pq.w > 0.0 && all(greaterThan(pu, vec2(0.0))) && all(lessThan(pu, vec2(1.0)))) { vec4 pb = textureLod(tPond, pu, mix(4.0, 0.7, gPool)); seen = seen * (1.0 - pb.a) + pb.rgb; lit *= 1.0 - pb.a; }
          }
        #endif
        outgoingLight = mix(outgoingLight, seen * mix(vec3(1.0), vec3(0.86, 0.76, 0.64), gPool), clamp(fr * 1.15, 0.0, 0.68) * max(gPool, 0.22 * gWet * nearby));
        outgoingLight += uGlint * lit * (gPool * 1.2 * pow(sd, 420.0) + gWet * nearby * (1.0 - gPool) * 0.05 * pow(sd, 22.0));
      }
    #endif
    #include <opaque_fragment>`,
};

/** Dirt on the bike and the rider: one shared state, since only one of each is seen. */
export const GRIME = { uDirt: { value: new THREE.Vector2() }, uSoil: { value: new THREE.Color(0x6b4a30) }, uBody: { value: new THREE.Matrix4() } };
/** Lets a material get dirty. low, high: heights between which the dirt thins out, in the bike's frame, or for the rider standing in his own model. */
export function soil(m, low, high, skinned = false) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, GRIME, LIGHT);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSoil; varying float vUp; uniform mat4 uBody;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvSoil = position * ${skinned ? '1.0' : 'vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz))'}; vUp = ${skinned ? 'position.y' : '(uBody * (modelMatrix * vec4(position, 1.0))).y'};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSoil; varying float vUp; uniform vec2 uDirt; uniform vec3 uSoil; float gSoil = 0.0; ${BOUNCE_HEAD}
      float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (uDirt.x > 0.01) { const mat3 TW = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.0, 0.48, 0.64, 0.60); vec3 sp = TW * vSoil, sq = TW * sp; float a = n3(sp * 14.0 + 20.0), b = n3(sq * 43.0 + 50.0), c = n3(TW * sq * 130.0 + 90.0), need = 0.10 + 0.32 * a + 0.32 * b + 0.26 * c, has = uDirt.x * mix(1.15, 0.50, smoothstep(${low.toFixed(2)}, ${high.toFixed(2)}, vUp));
        gSoil = smoothstep(need - 0.09, need + 0.11, has) * 0.94; diffuseColor.rgb = mix(diffuseColor.rgb, uSoil * (0.70 + 0.35 * b + 0.25 * c), gSoil); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, mix(0.95, 0.45, uDirt.y), gSoil);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - gSoil;').replace('#include <lights_fragment_end>', BOUNCE_GLSL);
  }; m.customProgramCacheKey = () => `soil${low}${high}${skinned}`; return m;
}
const w = [0, 0], tone = new THREE.Color();
/** Gathers dirt while riding: slowly from dry dust, fast from mud and puddles. The sea washes it off. */
export class Grime {
  constructor() { this.on = true; this.clean(); }
  clean() { this.v = this.damp = 0; this.put(); }
  put() { GRIME.uDirt.value.set(this.on ? this.v : 0, this.damp); }
  splat(k) { this.v = Math.min(DIRT.max, this.v + k); this.put(); }
  ride(bike, pal, dt) {
    const T = bike.terrain, go = Math.min(1.5, bike.speed / 14); let wet = 0;
    for (const q of [bike.rear, bike.front]) {
      if (!q.contact || go < 0.05) continue; const p = q.point;
      if (T.sea !== undefined && p[1] < T.sea + 0.02) { this.v = Math.max(0, this.v - DIRT.wash * go * dt); wet = 1; continue; }
      wetAt(T, p[0], p[2], w); wet = Math.max(wet, w[0]); const top = w[0] > 0.1 ? DIRT.max : DIRT.dust;
      if (this.v < top) this.v = Math.min(top, this.v + go * dt * (w[0] > 0.1 ? DIRT.mud * w[0] + DIRT.puddle * w[1] : DIRT.dry));
      const c = q.surf === 3 ? pal.sand : pal.dirt; tone.setRGB(c[0], c[1], c[2]).multiplyScalar(lerp(0.62, 0.36, this.damp)); GRIME.uSoil.value.lerp(tone, Math.min(1, dt * 1.5));
    }
    this.damp += (wet - this.damp) * Math.min(1, dt * (wet > this.damp ? 2 : 0.08)); this.put();      // mud dries slowly
  }
  /** Where the bike is, so that dirt sits low on it even when it lies on its side. */
  follow(root) { root.updateMatrix(); GRIME.uBody.value.copy(root.matrix).invert(); }
}
