import { BIKE as B } from '../config.js';
// Where the drawn fork, swingarm and wheels sit on the chassis.
const cr = Math.cos(B.rake), sr = Math.sin(B.rake);
const loc = (p) => [p[0] - B.chassisCoM[0], p[1] - B.chassisCoM[1], p[2] || 0];

// --- geometry derived once from the design frame ---------------------------------------------
export const GEO = (() => {
  const s = [-sr, cr, 0], f0 = [cr, sr, 0];         // steering axis (up) and its forward normal
  const pivot = loc([...B.swingPivot, 0]);
  const L = Math.hypot(B.swingPivot[0], B.swingPivot[1] - B.rear.radius);
  const sinD = (B.rear.radius - B.swingPivot[1]) / L;
  const sinExt = sinD - B.designSagR / L;
  // point on the steering axis such that the axle sits at design position with design sag
  const ax = loc([B.wheelbase, B.front.radius, 0]);
  const axis0 = [0, 1, 2].map((i) => ax[i] - B.forkOffset * f0[i] - B.designSagF * s[i]); // axis point at x=0
  return { s, f0, pivot, L, sinExt, thetaDesign: Math.asin(sinD), thetaExt: Math.asin(sinExt), axis0 };
})();

