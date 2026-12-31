// Pippo Poppi MX 2 - shape of the bike and rider, surfaces and riding-help levels. Metres.
// Handling numbers (engine, grip, springs, air control) are in physics/bike.js.
// Local frame: x forward, y up, z right. "Design frame": origin on the ground under the rear axle.
export const PHYS = { g: 9.81, step: 1 / 120, maxCatchUp: 8 };

export const BIKE = {
  chassisCoM: [0.728, 0.677],
  wheelbase: 1.48, rake: 27 * Math.PI / 180, forkOffset: 0.045, swingPivot: [0.585, 0.435], designSagF: 0.075, designSagR: 0.10,
  front: { radius: 0.35, tube: 0.045 }, rear: { radius: 0.33, tube: 0.055 },
};
export const RIDER = { seated: [0.60, 1.10], standing: [0.64, 1.33] };
export const SURFACES = [
  // dust: how much of it; clods, grain: how many clumps the tyres throw and how coarse they are
  { name: 'Compact dirt', dust: 0.7, clods: 0.8, grain: 1 }, { name: 'Loose dirt', dust: 1.0, clods: 1.2, grain: 1.1 }, { name: 'Grass', dust: 0.25, clods: 0.7, grain: 1.2 }, { name: 'Sand', dust: 0.9, clods: 1.9, grain: 0.55 },
];
/** assist: 0 = you do everything, 1 = strong help lining up landings, following the track and holding wheelies.
 *  nerve: how big a mistake the rider can save. 1 = normal; more saves more. */
export const HELP = { easy: { assist: 1.0, nerve: 1.6 }, normal: { assist: 0.55, nerve: 1.0 }, pro: { assist: 0.12, nerve: 0.85 } };
/** What each bike is good at, 1 to 5; 3 is average. STEP is what one point is worth. In lap time a point of brakes counts for less than the others, so the sums differ: what counts is that every bike can win (tests/rideTests.js checks it).
 *  Agility also gives grip in bends, suspension also grip and less drag on rough ground, and it forgives harder landings. */
export const GARAGE = {
  red: { speed: 3, gas: 3, agility: 5, suspension: 2, brakes: 3 }, blue: { speed: 3, gas: 4, agility: 2, suspension: 5, brakes: 2 }, orange: { speed: 4, gas: 3, agility: 3, suspension: 3, brakes: 5 },
  white: { speed: 4, gas: 5, agility: 2, suspension: 3, brakes: 2 }, green: { speed: 5, gas: 4, agility: 2, suspension: 3, brakes: 3 }, yellow: { speed: 2, gas: 3, agility: 4, suspension: 4, brakes: 4 },
};
export const STEP = { speed: 0.02, gas: 0.035, agility: 0.09, suspension: 0.14, brakes: 0.12 };
export const CRASH = { respawnDelay: 2.1 };
/** A worn track (js/track/wear.js), metres. Real ground: it is ridden on, so changing it changes lap times. rut: depth in bends, groove: on straights, width: half width of a rut; brake and chop: height of the bumps before and after bends, and their lengths; swell: long uneven waves everywhere, which make the bike heave and pitch;
 *  holes: how many (0..1), hole: how deep; lump: small unevenness; side: loose dirt along the edges. How worn each track is: `worn` in the track data (none = 1). */
export const WEAR = { cell: 0.2, rut: 0.29, groove: 0.065, width: 0.32, brake: 0.21, brakeLength: 3.1, chop: 0.09, chopLength: 1.9, swell: 0.17, swellLength: 4.6, holes: 0.30, hole: 0.09, lump: 0.028, side: 0.10 };
/** Mud and puddles (js/graphics/wetness.js), looks only. levels: how much of the muddy places and of the rain counts, for Off, Some and After rain.
 *  pool: how much of the ground is under water, from damp to soaked (lower = more). slope: how level it must be. sink: how much water prefers ruts and holes; dip: metres around a point that decide whether it lies low. */
export const WET = { levels: [[0, 0], [1, 0], [1, 0.85]], pool: [0.98, 0.56], slope: [0.975, 0.996], dip: 2, darken: 0.45, sink: 4 };
/** Dirt on the bike, 0..1. Per second at 50 km/h and per wheel: dry ground, mud, puddle, sea. dust = most that dry ground gives. splat = one crash. */
export const DIRT = { dry: 0.004, mud: 0.011, puddle: 0.03, wash: 0.25, dust: 0.28, max: 0.85, splat: 0.12 };
/** Dust, clumps, water and smoke (js/graphics/particles.js). levels: Off, Light, Full. pools (most at once) and rate: for Low, Medium, High, Ultra graphics.
 *  Numbers per second at full strength: trail = dust behind a rolling wheel, dig = dust from a spinning or sliding tyre, roost = thrown clumps, thick = how much dust hides, splash = drops, slide = rider sliding after a crash.
 *  near: closer to the camera than this (metres) dust fades away, so it never hides the track. stay: seconds that clumps lie on the ground. */
export const FX = {
  levels: [0, 0.5, 1], pools: { puffs: [70, 170, 320, 480], bits: [160, 420, 800, 1200] }, rate: [0.45, 1, 1.6, 2.2], near: [0.9, 2.8], wind: [0.55, 0, 0.30], drag: 2.4, stay: [1.2, 3.0],
  thick: 0.55, trail: 85, dig: 60, roost: 170, splash: 380, slide: 1.4, burst: { dust: 30, clods: 34, water: 60 },
  smoke: { idle: 14, gas: 9, burst: 42, puff: 0.16, alpha: 0.20, tone: [0.40, 0.42, 0.47] }, foam: [0.85, 0.92, 0.95], murk: [0.34, 0.26, 0.19],
};
/** Shadows of drifting clouds: metres before the pattern repeats, wind in metres per second. How cloudy each track is: js/graphics/moods.js. */
export const CLOUDS = { size: 460, wind: [7, 3] };
/** Bike and rider mirrored in puddles (js/graphics/pond.js): size of the picture in pixels for Low, Medium, High, Ultra graphics, 0 = none. */
export const POND = { size: [0, 0, 384, 512] };
/** Light on the bike and rider that depends on the place (js/graphics/bounce.js). strength: how much of the light on the ground comes back up (the bike shades part of it itself); shade: how much sky one tree hides at most; least: sky that is always left; settle: how fast it follows, per second. */
export const BOUNCE = { strength: 0.55, shade: 0.55, least: 0.35, settle: 6 };
/** Light glow (js/graphics/glow.js). threshold: only light brighter than this glows (white paint in full sun is about 1.5); limit: the most one point can give; radius: how far it spreads, 0..1; from: lowest graphics level that has it; samples: smoothing of edges per graphics level by drawing them several times, by far the dearest part; 0 = smooth them cheaply at the end. */
export const GLOW = { threshold: 2.0, limit: 8, strength: 0.16, radius: 0.75, steps: 4, from: 2, samples: [0, 0, 0, 4] };
