// Track data only, no code paths. Metres. x east, z south, y up.
// Control points: [x, z, elevation, width]. Features start at the centreline point closest to `at`
// and run in riding direction.
//   table  { h, up, top, down }           ramp, flat top, landing
//   double { h, up, gap, h2, down }       ramp, gap, landing crest
//   single { h, up, down }
//   rollers{ h, len, n }                  n rounded humps, len = spacing
//   whoops { h, len, n }
//   bumps  { h, len, n }                  mild braking bumps
export const CIRCUIT = {
  name: 'Pippo Poppi Circuit',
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
    { type: 'table', at: [124, 48], h: 1.15, up: 7, top: 6.5, down: 6.5, label: 'First tabletop' },
    { type: 'single', at: [94, 48], h: 0.45, up: 3.8, down: 4.5 },
    { type: 'double', at: [82, 67], h: 1.25, up: 6.2, gap: 7, h2: 1.1, down: 6, label: 'Double' },
    { type: 'bumps', at: [120, 67], h: 0.06, len: 2.3, n: 6 },
    { type: 'whoops', at: [126, 97], h: 0.38, len: 3.3, n: 11, label: 'Whoops' },
    { type: 'rollers', at: [80, 97], h: 0.65, len: 6.6, n: 3, label: 'Rhythm' },
    { type: 'table', at: [58, 119], h: 1.35, up: 7.2, top: 7.5, down: 7, label: 'Uphill table' },
    { type: 'table', at: [86, 145], h: 1.7, up: 8.5, top: 10, down: 9, label: 'Big table' },
    { type: 'single', at: [36, 145], h: 0.85, up: 5, down: 6.5 },
    { type: 'double', at: [-44, 103], h: 1.2, up: 6.2, gap: 6.5, h2: 1.05, down: 6, label: 'Second double' },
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
