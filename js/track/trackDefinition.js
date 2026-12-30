// Track data only, no code paths. Metres. x east, z south, y up.
// Control points: [x, z, elevation, width]. Features start at the centreline point closest to `at`
// and run in riding direction.
//   table  { h, up, top, down }           ramp, flat top, landing
//   double { h, up, gap, h2, down }       ramp, gap, landing crest
//   triple { h, up, gap, h2, down }       like double, with a hump in the middle of the gap
//   single { h, up, down }
// Sizes: `top` or `gap` is about 0.6 of the distance flown at a good speed and the landing ends at about 1.3 of it, so a good jump lands on the slope.
//   dip    { h, len }                     hollow, h deep
//   rollers{ h, len, n }                  n rounded humps, len = spacing
//   whoops { h, len, n }
//   bumps  { h, len, n }                  mild braking bumps
// Natural tracks also have:
//   worn    how deep ruts, bumps and holes are (js/track/wear.js), none = 1, 0 = freshly graded
//   mud     0..1, how much of the level ground is always muddy (js/graphics/wetness.js); none = dry until it rains
//   theme   extra files to load (js/graphics/assets.js), sky and light (js/graphics/moods.js) and scenery: mountain, beach, forest, canyon or stadium
//   arena   [x0, z0, x1, z1]: a stadium stands around this rectangle
//   rocks   stretches with stones in the track: { at, half (length), h }
//   land    shape of the country: rise (gentle hills far away), ridges [height, spacing], peaks [[x, z, height, radius]], crag (small roughness),
//           ravines [{ a, b, half (width), depth }], mesas [height, size]: flat-topped rocks, flat: true = level ground, sea (z of the shoreline: water to the south, level 0)
//   gate    [x, z]: boulders with a slab across, ridden through
// `ground` is the surface of the whole track (default 0), `look` its colours (soft: 1 = smooth like sand), `blurb` the line shown in the menu.
export const CIRCUIT = {
  mud: 0.9,
  id: 'circuit', name: 'Pippo Poppi Circuit', blurb: 'The original. A bit of everything', version: 4,
  bounds: [-84, -40, 208, 185], cell: 0.4,
  points: [
    [-18, 0, 0, 12], [20, 0, 0, 12], [60, 0, 0, 12], [100, 0, 0, 12], [130, 0, 0.3, 12],
    [145, 0, 0.5, 12], [162, 7, 0.8, 12], [169, 24, 1.2, 12], [162, 41, 1.5, 12], [145, 48, 1.6, 11],      // T1 sweeper
    [115, 48, 1.5, 10], [85, 48, 1.2, 10], [68, 48, 1.0, 10],
    [58, 48, 0.9, 9.5], [50.6, 50.6, 0.9, 9.5], [48, 57.5, 0.8, 9.5], [50.6, 64.4, 0.8, 9.5], [58, 67, 0.8, 9.5], // T2 hairpin
    [85, 67, 0.8, 10], [115, 67, 1.2, 10], [136, 67, 2.0, 10],
    [145, 67, 2.2, 10], [155.6, 71.4, 2.4, 10], [160, 82, 2.6, 10], [155.6, 92.6, 2.8, 10], [145, 97, 3.0, 10],   // T3 berm
    [110, 97, 3.2, 10], [75, 97, 3.0, 10], [45, 97, 3.0, 10],
    [32, 97, 3.0, 9.5], [24.2, 100.2, 3.1, 9.5], [21, 108, 3.2, 9.5], [24.2, 115.8, 3.4, 9.5], [32, 119, 3.6, 9.5], // T4 flat
    [55, 119, 5.0, 10], [80, 119, 7.2, 10], [100, 119, 8.4, 10],
    [110, 119, 8.8, 10], [119.2, 122.8, 9.0, 10], [123, 132, 9.0, 10], [119.2, 141.2, 9.0, 10], [110, 145, 8.8, 10], // T5 sand
    [80, 145, 7.6, 11], [50, 145, 5.2, 11], [20, 145, 3.0, 11], [0, 145, 2.0, 11],
    [-18, 145, 1.6, 11], [-36.4, 137.4, 1.4, 11], [-44, 119, 1.2, 11],                                      // T6 fast, flat
    [-44, 90, 1.0, 10], [-44, 60, 0.8, 10], [-44, 35, 0.4, 10],
    [-44, 26, 0.2, 11], [-36.4, 7.6, 0, 12],                                                                // T7 back to the straight
  ],
  start: [2, 0], finish: [10, 0],
  features: [
    { type: 'bumps', at: [112, 0], h: 0.07, len: 2.4, n: 7 },
    { type: 'table', at: [137.4, 48.7], h: 1.3, up: 7.8, top: 11, down: 15.5, label: 'First tabletop' },
    { type: 'single', at: [94, 48], h: 0.45, up: 3.8, down: 19 },
    { type: 'double', at: [79.4, 67.1], h: 1.4, up: 6.9, gap: 12, h2: 1.25, down: 12.5, label: 'Double' },
    { type: 'bumps', at: [120, 67], h: 0.06, len: 2.3, n: 6 },
    { type: 'whoops', at: [126, 97], h: 0.38, len: 3.3, n: 11, label: 'Whoops' },
    { type: 'rollers', at: [80, 97], h: 0.65, len: 6.6, n: 3, label: 'Rhythm' },
    { type: 'table', at: [58, 119], h: 1.5, up: 8.1, top: 9.5, down: 16, label: 'Uphill table' },
    { type: 'table', at: [86, 145], h: 1.9, up: 9.5, top: 14.5, down: 17, label: 'Big table' },
    { type: 'table', at: [36, 145], h: 0.95, up: 5.6, top: 15, down: 16 },
    { type: 'double', at: [-44.6, 113.1], h: 1.35, up: 6.9, gap: 13, h2: 1.2, down: 14, label: 'Second double' },
    { type: 'rollers', at: [-44, 70], h: 0.5, len: 6, n: 4 },
  ],
  // banked outside edge: height at the edge, centred on the apex, half length along the track
  berms: [
    { at: [169, 24], h: 1.5, half: 40 }, { at: [48, 57.5], h: 1.5, half: 19 }, { at: [160, 82], h: 1.6, half: 27 },
    { at: [123, 132], h: 0.9, half: 22 }, { at: [-36.4, 7.6], h: 1.3, half: 24 },
  ],
  surfaces: [
    { at: [21, 108], half: 20, surf: 1 }, { at: [123, 132], half: 21, surf: 3 }, { at: [-36.4, 137.4], half: 14, surf: 1 },
  ],
};

// Deep sand between pines, after the sand tracks of Flanders: tight bends that snake through the trees, and long straights with big jumps.
export const SANDS = {
  mud: 0.5,
  id: 'sands', name: 'Pine Sands', blurb: 'Deep sand in a pine forest at sunset', version: 4, theme: 'forest',
  bounds: [-88, -44, 204, 200], cell: 0.4, ground: 3,
  points: [
    [-30, 0, 0, 12], [0, 0, 0, 13], [40, 0, 0, 13], [80, 0, 0.2, 13], [110, 0, 0.5, 12], [126, 4, 0.8, 11], [133, 18, 1.0, 11], [136, 34, 1.3, 11],
    [148, 44, 1.6, 11], [164, 48, 1.8, 11], [174, 58, 2.0, 10], [172, 71, 2.1, 10], [158, 78, 2.2, 10], [130, 78, 2.4, 11], [100, 77, 2.4, 11],      // out into the woods and round
    [84, 70, 2.3, 10], [73, 58, 2.1, 10], [58, 52, 2.0, 10], [42, 55, 2.0, 10], [28, 64, 2.2, 10], [22, 78, 2.4, 10], [29, 92, 2.7, 10],      // esses
    [44, 97, 3.0, 11], [74, 97, 3.3, 11], [104, 97, 3.6, 11], [126, 97, 3.8, 11], [139, 101, 4.0, 10], [145, 111, 4.2, 10], [140, 122, 4.2, 10],
    [126, 126, 4.0, 11], [96, 126, 3.6, 11], [64, 126, 3.2, 11], [32, 126, 3.0, 11], [16, 128, 3.0, 10], [9, 139, 3.0, 10], [15, 150, 3.0, 10],
    [28, 154, 3.0, 11], [56, 154, 3.2, 11], [84, 154, 3.4, 11], [110, 154, 3.4, 11], [124, 158, 3.4, 10], [130, 168, 3.3, 10], [123, 179, 3.2, 10],
    [108, 183, 3.0, 12], [70, 183, 2.8, 12], [30, 183, 2.6, 12], [-12, 183, 2.4, 12], [-34, 180, 2.3, 11], [-45, 168, 2.2, 10], [-42, 152, 2.0, 10],
    [-28, 142, 1.9, 10], [-18, 129, 1.8, 10], [-22, 114, 1.7, 10], [-37, 105, 1.6, 10], [-47, 92, 1.5, 10], [-42, 77, 1.3, 10], [-27, 68, 1.2, 10],      // snake back through the pines
    [-19, 55, 1.0, 10], [-25, 41, 0.8, 10], [-42, 35, 0.6, 10], [-56, 25, 0.4, 10], [-57, 10, 0.2, 11], [-46, 1, 0, 12],
  ],
  start: [0, 0], finish: [8, 0],
  features: [
    { type: 'table', at: [36, 0], h: 2.6, up: 11, top: 13, down: 20, label: 'First table' },
    { type: 'rollers', at: [150, 78], h: 0.6, len: 7.5, n: 5, label: 'Rollers' },
    { type: 'table', at: [70, 97], h: 2.3, up: 10, top: 10, down: 16, label: 'Pine table' },
    { type: 'double', at: [98, 126], h: 2.3, up: 10, gap: 11.5, h2: 2.2, down: 17, label: 'Sand double' },
    { type: 'whoops', at: [56, 154], h: 0.40, len: 3.6, n: 8, label: 'Whoops' },
    { type: 'table', at: [70, 183], h: 3.1, up: 12, top: 15, down: 23, label: 'The big one' },
  ],
  berms: [
    { at: [128, 7], h: 1.3, half: 18 }, { at: [174, 63], h: 1.6, half: 24 }, { at: [22, 78], h: 1.5, half: 24 }, { at: [145, 111], h: 1.6, half: 22 }, { at: [9, 139], h: 1.6, half: 22 }, { at: [130, 168], h: 1.6, half: 22 },
    { at: [-45, 168], h: 1.5, half: 24 }, { at: [-19, 125], h: 1.0, half: 14 }, { at: [-47, 90], h: 1.3, half: 18 }, { at: [-20, 52], h: 1.2, half: 16 }, { at: [-58, 14], h: 1.5, half: 24 },
  ],
  surfaces: [],
  land: { rise: 5, ridges: [6, 30] },
  look: { ground: 'beach', soft: 0.4, dirt: 0xd8c096, sand: 0xe2cda4, loose: 0xd6be92, grass: [0x77704f, 0x8a8058, 0xa3906a] },
};

// Long climbs and drops between the red cliffs of a desert canyon.
export const HILL = {
  id: 'hill', name: 'Red Canyon', blurb: 'Big climbs and drops between desert cliffs', version: 4, theme: 'canyon',
  bounds: [-92, -44, 180, 212], cell: 0.4,
  points: [
    [-12, 0, 0, 12], [0, 0, 0, 12], [45, 0, 0, 12], [88, 0, 0, 12], [111, 9, 0.6, 12], [122, 31, 2.6, 12],
    [122, 60, 7, 11], [122, 90, 12, 11], [122, 120, 16.5, 11], [117, 143, 18.4, 11], [102, 158, 19, 11], [82, 160, 19, 11], [65, 151, 18.6, 10],
    [58, 133, 17, 11], [58, 105, 12.5, 11], [58, 78, 7.8, 11], [57, 58, 5.0, 10], [50, 46, 4.0, 10], [38, 42, 3.8, 10], [26, 46, 4.0, 10],
    [18, 60, 5.0, 10], [24, 73, 6.9, 10], [18, 86, 8.9, 10], [11, 97, 10.6, 10], [17, 109, 12.5, 10], [23, 120, 14.2, 10], [17, 133, 16.0, 10], [11, 146, 17.4, 10],      // climbing esses [0, 158, 18.4, 11], [-20, 159, 18.2, 11], [-35, 147, 17.2, 11],
    [-40, 126, 14.6, 12], [-40, 95, 9.2, 12], [-40, 65, 4.4, 12], [-40, 38, 1.2, 12], [-39, 24, 0.4, 12], [-29, 7, 0, 12],
  ],
  start: [2, 0], finish: [10, 0],
  features: [
    { type: 'table', at: [40, 0], h: 1.9, up: 9, top: 17, down: 20.5, label: 'Valley table' },
    { type: 'double', at: [122, 70], h: 1.35, up: 7.2, gap: 11, h2: 1.45, down: 15.5, label: 'Uphill double' },
    { type: 'rollers', at: [106, 156.5], h: 0.4, len: 6, n: 4 },
    { type: 'table', at: [58, 118], h: 1.25, up: 7.8, top: 16, down: 17.5, label: 'The drop' },
    { type: 'table', at: [-40.4, 112.4], h: 1.45, up: 8.4, top: 18, down: 19, label: 'Skyline' },
    { type: 'bumps', at: [-40, 58], h: 0.12, len: 3.6, n: 5 },
  ],
  berms: [
    { at: [111, 9], h: 1.6, half: 34 }, { at: [105, 155], h: 1.4, half: 34 }, { at: [62, 146], h: 1.2, half: 20 }, { at: [38, 42], h: 1.6, half: 30 }, { at: [24, 73], h: 1.0, half: 12 }, { at: [11, 97], h: 1.0, half: 12 }, { at: [23, 120], h: 1.0, half: 12 }, { at: [3, 155], h: 1.3, half: 22 }, { at: [-36, 144], h: 1.4, half: 24 }, { at: [-33, 11], h: 1.4, half: 28 },
  ],
  surfaces: [{ at: [38, 42], half: 16, surf: 1 }],
  land: { rise: 3, mesas: [19, 46] }, gate: [58, 72],
  look: { ground: 'trail', turf: 'beach', dirt: 0xb07e5a, loose: 0xc0906c, rock: 0xb07458, stone: [1.18, 0.80, 0.62], grass: [0xb98a66, 0xc79a75, 0xa87856] },
};

// Tight lanes full of jumps, after stadium supercross.
export const RHYTHM = {
  id: 'rhythm', name: 'Rhythm Park', blurb: 'Supercross night in a full stadium', version: 4, theme: 'stadium', arena: [-54, -20, 130, 120],
  bounds: [-84, -44, 164, 146], cell: 0.4,
  points: [
    [-12, 0, 0, 11], [0, 0, 0, 11], [50, 0, 0, 11], [98, 0, 0, 10], [105.1, 2.9, 0, 10], [108, 10, 0, 10], [105.1, 17.1, 0, 10], [98, 20, 0, 10],
    [56, 20, 0, 10], [14, 20, 0, 10], [6.9, 22.9, 0, 10], [4, 30, 0, 10], [6.9, 37.1, 0, 10], [14, 40, 0, 10],
    [56, 40, 0, 10], [98, 40, 0, 10], [105.1, 42.9, 0, 10], [108, 50, 0, 10], [105.1, 57.1, 0, 10], [98, 60, 0, 10],
    [56, 60, 0, 10], [14, 60, 0, 10], [6.9, 62.9, 0, 10], [4, 70, 0, 10], [6.9, 77.1, 0, 10], [14, 80, 0, 10],
    [56, 80, 0, 10], [98, 80, 0, 10], [105.1, 82.9, 0, 10], [108, 90, 0, 10], [105.1, 97.1, 0, 10], [98, 100, 0, 10],
    [56, 100, 0, 10], [10, 100, 0, 10], [-10, 100, 0, 11], [-26, 93, 0, 11], [-32, 78, 0, 11], [-32, 50, 0, 11], [-32, 22, 0, 11], [-26, 7, 0, 11],
  ],
  start: [0, 0], finish: [8, 0],
  features: [
    { type: 'triple', at: [40, 0], h: 1.7, up: 7.8, gap: 17.5, h2: 1.5, down: 17, label: 'The triple' },
    { type: 'rollers', at: [92, 20], h: 0.8, len: 9, n: 7, label: 'Rhythm lane' },
    { type: 'table', at: [23.4, 40.7], h: 1.35, up: 6.7, top: 9.5, down: 12 }, { type: 'double', at: [58, 40], h: 1.35, up: 6.7, gap: 14, h2: 1.25, down: 13 },
    { type: 'whoops', at: [80, 60], h: 0.36, len: 3.4, n: 12, label: 'Whoops' },
    { type: 'single', at: [17.9, 80.5], h: 0.8, up: 5, down: 15 }, { type: 'double', at: [44, 80], h: 1.1, up: 6, gap: 10.5, h2: 1.2, down: 10 }, { type: 'single', at: [73, 80], h: 0.6, up: 4.5, down: 9.5 },
    { type: 'table', at: [86, 100], h: 1.7, up: 7.8, top: 10.5, down: 14.5, label: 'Finish table' }, { type: 'table', at: [44, 100], h: 0.9, up: 5.6, top: 11.5, down: 12.5 },
    { type: 'rollers', at: [-32, 68], h: 0.55, len: 6.5, n: 5 },
  ],
  berms: [
    { at: [108, 10], h: 1.7, half: 22 }, { at: [4, 30], h: 1.7, half: 22 }, { at: [108, 50], h: 1.7, half: 22 }, { at: [4, 70], h: 1.7, half: 22 }, { at: [108, 90], h: 1.7, half: 22 }, { at: [-28, 90], h: 1.4, half: 24 }, { at: [-28, 10], h: 1.4, half: 24 },
  ],
  surfaces: [],
  land: { flat: true },
  look: { turf: 'dirt', dirt: 0xab8562, loose: 0xb8926e, grass: [0x8a6c50, 0x96775a, 0x806248] },
};

// From an alpine meadow to a rocky summit and back: steep pitches with shelves between them, stones, ledges, and a leap over a ravine.
export const MOUNTAIN = {
  mud: 0.9, worn: 0.85,
  id: 'mountain', name: 'Eagle Peak', blurb: 'Long and hard: up to the snow, two ravines, steep hairpins down', version: 6, theme: 'mountain',
  bounds: [-206, -206, 216, 230], cell: 0.4,
  points: [
    [-34, 171, 0.2, 13], [-10, 172, 0, 13], [30, 172, 0.2, 13], [66, 171, 0.8, 12], [100, 170, 2.4, 11], [128, 162, 4.6, 11],
    [146, 143, 6.4, 10], [153, 121, 9.5, 9], [152, 99, 15.5, 9], [142, 82, 19.4, 9], [124, 76, 20.4, 10], [101, 79, 21.2, 10], [80, 86, 23.5, 9],
    [60, 86, 28.0, 9], [46, 74, 31.2, 9], [46, 56, 32.6, 9], [59, 44, 34.0, 9], [80, 40, 37.0, 9], [101, 37, 42.0, 9], [122, 27, 46.0, 9],
    [133, 8, 49.6, 10], [128, -14, 52.4, 11], [110, -25, 52, 12], [90, -27, 50.2, 12], [72, -27, 48.6, 12], [54, -26, 48.4, 11], [32, -28, 49.4, 10],
    // the upper mountain: ledges up to the snow, a second leap on the summit
    [10, -34, 52, 9], [-6, -48, 56, 8.5], [-8, -68, 60.5, 8.5], [6, -84, 64, 8.5], [30, -90, 67, 8.5], [56, -89, 70, 8.5], [82, -92, 74, 8.5], [102, -104, 78, 9],
    [106, -124, 81, 9.5], [94, -141, 83.5, 10], [72, -147, 85, 11], [46, -147, 85.5, 12], [20, -146, 84.5, 12], [-6, -148, 82.6, 11],
    // the way down: steep, narrow, with hairpins
    [-32, -152, 78.5, 9.5], [-58, -154, 72.5, 9], [-84, -148, 67, 9], [-100, -132, 63, 9], [-94, -114, 59, 8], [-74, -108, 54, 8], [-54, -100, 49, 8], [-46, -82, 46.5, 8.5],
    [-58, -66, 44, 8], [-82, -66, 41, 8], [-108, -72, 36, 8], [-132, -68, 31.5, 8], [-144, -50, 30.5, 9], [-134, -32, 28.5, 9], [-110, -28, 27, 9], [-84, -30, 25.6, 9], [-60, -26, 24.6, 9],
    [-46, -8, 23.6, 9], [-56, 12, 22, 9], [-80, 16, 18.4, 8], [-106, 14, 14.6, 8], [-128, 22, 13.8, 9.5], [-134, 42, 12.2, 10], [-120, 58, 11.4, 10], [-96, 60, 11, 10],
    [-70, 56, 11.4, 10], [-44, 52, 12.2, 9.5], [-20, 54, 12.8, 9], [-4, 66, 12.6, 9], [-2, 84, 11.4, 9], [-14, 100, 9.8, 9], [-38, 104, 7.8, 10], [-64, 104, 5.4, 11], [-84, 116, 3.4, 11], [-86, 138, 2, 12], [-72, 158, 0.8, 12], [-54, 169, 0.3, 13],
  ],
  start: [-14, 172], finish: [-6, 172],
  features: [
    { type: 'table', at: [22, 172], h: 1.25, up: 9, top: 13.5, down: 14, label: 'Meadow hump' },
    { type: 'dip', at: [70, 171], h: 0.9, len: 13 },
    { type: 'single', at: [116, 76.5], h: 0.9, up: 8, down: 15.5 },
    { type: 'single', at: [62, 43.4], h: 0.8, up: 7, down: 12 },
    { type: 'double', at: [96, -26.4], h: 1.5, up: 8.5, gap: 9.5, h2: 0.9, down: 16.5, label: 'The ravine' },
    { type: 'whoops', at: [28, -90], h: 0.36, len: 3.8, n: 8 },
    { type: 'double', at: [46, -147], h: 2, up: 9.5, gap: 13, h2: 1.2, down: 22.5, label: 'Summit gap' },
    { type: 'table', at: [-10, -148.4], h: 1.1, up: 10.1, top: 11, down: 14, label: 'Over the edge' },
    { type: 'table', at: [-70, -65.5], h: 1.35, up: 7.8, top: 12.5, down: 13.5, label: 'The shelf' },
    { type: 'rollers', at: [-108, -28], h: 0.55, len: 8, n: 4 },
    { type: 'table', at: [-67.6, 15.5], h: 1.25, up: 7.8, top: 10.5, down: 11 },
    { type: 'double', at: [-106, 60], h: 1.55, up: 8.4, gap: 12, h2: 1, down: 11.5, label: 'Meadow double' },
    { type: 'whoops', at: [-66, 55.5], h: 0.38, len: 3.8, n: 8 },
    { type: 'table', at: [-24.5, 103], h: 1.25, up: 8.8, top: 9, down: 11.5, label: 'Last ledge' },
  ],
  berms: [{ at: [142, 82], h: 1.0, half: 22 }, { at: [46, 64], h: 1.2, half: 24 }, { at: [131, -10], h: 1.1, half: 24 }, { at: [-7, -60], h: 1.0, half: 22 }, { at: [105, -122], h: 1.2, half: 26 }, { at: [-99, -132], h: 1.4, half: 26 }, { at: [-47, -82], h: 1.2, half: 22 }, { at: [-143, -50], h: 1.3, half: 26 }, { at: [-47, -8], h: 1.2, half: 24 }, { at: [-133, 42], h: 1.2, half: 26 }, { at: [-2, 80], h: 1.1, half: 24 }, { at: [-87, 134], h: 1.3, half: 26 }],
  surfaces: [{ at: [152, 104], half: 24, surf: 1 }, { at: [101, 37], half: 26, surf: 1 }, { at: [92, -141], half: 40, surf: 1 }, { at: [-58, -154], half: 34, surf: 1 }, { at: [-108, -72], half: 26, surf: 1 }, { at: [-90, 15], half: 26, surf: 1 }],
  rocks: [{ at: [153, 118], half: 13, h: 0.13 }, { at: [70, 87], half: 12, h: 0.17 }, { at: [112, 33], half: 11, h: 0.13 }, { at: [2, -80], half: 14, h: 0.21 }, { at: [86, -93], half: 16, h: 0.20 }, { at: [-66, -105], half: 16, h: 0.21 }, { at: [-112, -72], half: 16, h: 0.20 }, { at: [-116, 17], half: 14, h: 0.20 }, { at: [-14, 98], half: 9, h: 0.17 }],
  land: { rise: 6, ridges: [26, 58], crag: 1.7, peaks: [[88, 8, 20, 34], [175, 40, 26, 60], [14, 14, 26, 44], [186, -60, 46, 90], [150, -180, 52, 80], [-170, -150, 50, 90], [-190, 0, 24, 60], [-90, -6, 7, 20]], ravines: [{ a: [30, -186], b: [30, -120], half: 6.6, depth: 7 }, { a: [83, -60], b: [83, 2], half: 6, depth: 6 }] },
  gate: [84, 86],
  look: { ground: 'trail', dirt: 0xa08c76, loose: 0xaf9c86, rock: 0x8f8a84, grass: [0x62793f, 0x7d8c4c, 0x98975f], snow: 62 },
};

// Out along the waterline, back over the dunes, after the beach races of Le Touquet and Scheveningen.
export const BEACH = {
  id: 'beach', name: 'Shipwreck Bay', blurb: 'Splash through the surf, fly over the dunes', version: 4, theme: 'beach',
  bounds: [-140, -92, 232, 176], cell: 0.4, ground: 3,
  points: [
    [-50, 92, 1.1, 15], [-20, 93, 1.0, 17], [20, 94, 0.9, 17], [54, 96, 0.7, 14], [72, 91, 0.7, 12], [88, 93, 0.4, 12], [100, 102, 0.0, 12], [115, 107, -0.18, 13], [129, 101, 0.0, 12], [138, 89, 0.9, 11], [152, 83, 1.8, 11],
    [165, 77, 3.0, 11], [167, 64, 4.8, 11], [159, 51, 7.0, 10], [143, 43, 7.6, 10], [126, 49, 6.4, 10], [112, 60, 4.8, 10], [96, 61, 5.0, 10], [84, 50, 6.0, 10],
    [80, 34, 7.4, 10], [68, 23, 8.2, 10], [52, 24, 7.8, 10], [42, 36, 6.6, 10], [34, 50, 5.2, 10], [19, 58, 4.8, 10], [4, 51, 5.2, 10], [-1, 36, 6.4, 10], [4, 20, 7.8, 10],      // through the dunes
    [14, 7, 8.8, 10], [30, 0, 9.2, 11], [60, 0, 9.4, 11], [92, 0, 9.4, 11], [116, -1, 9.6, 11], [130, -6, 9.8, 10], [135, -17, 10.0, 10], [129, -29, 10.2, 10],
    [114, -34, 10.4, 11], [80, -34, 10.4, 11], [46, -34, 10.4, 11], [14, -34, 10.2, 11], [-2, -37, 10.0, 10], [-13, -47, 9.8, 10], [-27, -55, 9.4, 10], [-43, -51, 8.8, 10],
    [-50, -37, 8.0, 10], [-42, -23, 7.2, 10], [-28, -13, 6.6, 10], [-24, 2, 6.0, 10], [-35, 14, 5.4, 10], [-50, 22, 4.8, 10], [-54, 37, 4.2, 10], [-44, 50, 3.8, 10],
    [-46, 62, 3.4, 10], [-60, 66, 2.8, 11], [-76, 63, 2.2, 11], [-90, 69, 1.8, 11], [-93, 82, 1.5, 12], [-80, 91, 1.2, 14],
  ],
  start: [-44, 92], finish: [-36, 92.4],
  features: [
    { type: 'table', at: [-0.5, 93.4], h: 2.4, up: 10.5, top: 12, down: 19, label: 'Beach table' },
    { type: 'whoops', at: [43, 95.5], h: 0.32, len: 3.8, n: 4 },
    { type: 'table', at: [55, 0], h: 2.5, up: 10.5, top: 11, down: 18, label: 'High dune' },
    { type: 'double', at: [82, -34], h: 2.6, up: 11, gap: 12, h2: 2.5, down: 19, label: 'Dune gap' },
  ],
  berms: [{ at: [78, 91], h: 1.0, half: 14 }, { at: [136, 92], h: 1.0, half: 14 }, { at: [167, 70], h: 1.5, half: 24 }, { at: [143, 43], h: 1.2, half: 16 }, { at: [104, 62], h: 1.1, half: 16 }, { at: [60, 21], h: 1.3, half: 20 }, { at: [2, 48], h: 1.5, half: 26 }, { at: [135, -17], h: 1.7, half: 24 }, { at: [-36, -55], h: 1.6, half: 28 }, { at: [-24, 0], h: 1.1, half: 16 }, { at: [-54, 36], h: 1.3, half: 18 }, { at: [-93, 78], h: 1.5, half: 24 }],
  surfaces: [{ at: [10, 94], half: 48, surf: 0 }],
  land: { rise: 5, ridges: [6.5, 34], sea: 108 },
  look: { ground: 'beach', turf: 'beach', dirt: 0xad946c, sand: 0xd6b987, loose: 0xcbae7c, rock: 0x9a8f80, grass: [0xd2b27c, 0xc5a670, 0xa99a62] },
};
export const CIRCUITS = [CIRCUIT, MOUNTAIN, BEACH, SANDS, HILL, RHYTHM];

// Training ground: an oval of lanes on flat ground. Rectangles are [x0, z0, x1, z1].
export const TRAINING = {
  name: 'Training area',
  bounds: [-56, -34, 216, 92], cell: 0.4,
  start: [4, 0, 0],
  dirt: [[-8, -6, 162, 6], [-8, 10, 162, 20], [-8, 22, 162, 34]],
  turns: [{ c: [162, 14], r0: 8, r1: 20.5, side: 1, bank: 1.5 }, { c: [-8, 14], r0: 8, r1: 20.5, side: -1, bank: 0 }],
  ramps: [
    { x: 40, z: 15, w: 8, h: 0.7, up: 4.6, top: 3, down: 4.5 },
    { x: 92, z: 15, w: 8, h: 1.4, up: 7, top: 7, down: 7 },
  ],
  bumps: { x: 128, z: 28, w: 10, h: 0.20, len: 4, n: 14, dir: -1 },
  patches: [[-4, 42, 36, 54, 0], [40, 42, 80, 54, 1], [84, 42, 124, 54, 2], [128, 42, 168, 54, 3]],
};
