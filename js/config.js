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
  { name: 'Compact dirt', dust: 0.7 }, { name: 'Loose dirt', dust: 1.0 }, { name: 'Grass', dust: 0.25 }, { name: 'Sand', dust: 1.2 },
];
/** assist: 0 = you do everything, 1 = strong help lining up landings, following the track and holding wheelies.
 *  nerve: how big a mistake the rider can save. 1 = normal; more saves more. */
export const HELP = { easy: { assist: 1.0, nerve: 1.6 }, normal: { assist: 0.55, nerve: 1.0 }, pro: { assist: 0.12, nerve: 0.85 } };
export const CRASH = { respawnDelay: 2.1 };
