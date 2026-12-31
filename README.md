# Pippo Poppi MX 2

3D motocross in the browser, made to be easy to ride: steer with one thumb, gas, brake and jump with the other. The rider's body moves automatically. Plain HTML, CSS and JavaScript with a local copy of Three.js; no build step, no account.

## Play

**Ride the circuit** for timed laps with a saved best lap, or **Training area** to practise jumps.

| | Touch | Keyboard | Gamepad |
| --- | --- | --- | --- |
| Steer | Left thumb, sideways | A / D or left / right | Left stick |
| Gas | GAS | W | Right trigger |
| Brake | BRAKE | S | Left trigger |
| Jump | JUMP: hold up the ramp, let go at the top | Space | A |
| Lean by hand (optional) | Turn on in Settings, Controls | Up / down | Left stick |
| Reset, camera, pause, mute | Buttons at the top | R, V, P, M | B, Y, Start |

**Riding help:** Easy, Normal (default) or Pro. Help lines the bike up with landings, follows the track gently when you let go of the steering, and holds wheelies. It also decides how big a mistake the rider can save. Settings also has automatic gas, flips and swapped sides.

**Six bikes**, each with its own strengths in speed, acceleration, agility, suspension and brakes: Honda, Yamaha, KTM, Husqvarna, Kawasaki and Suzuki. They are balanced so that lap times come out alike (`GARAGE` in `js/config.js`).

## How it rides

The suspension, jumps and landings are simulated with a spring and damper on each wheel, and each wheel has its own weight on a springy tyre, so it takes a bump first and the frame follows (`SHOCK` in `js/physics/bike.js`; values after the motocross model of J. K. Moore's EME 171 course and damping curves measured by Vasquez et al.). The rider's legs are soft springs: his hips stay level while the bike moves below him. The bike turns because it leans, and leaning takes time: steering sets the lean the rider wants, and the mass of bike and rider (190 kg), their roll inertia and the spinning wheels resist it, more so at speed. It never needs balancing. Tyres need a little way before they grip, twice as far in sand. Brakes load the front wheel, which then bites; gas unloads it and the bike runs wide. The walls of a rut turn the front wheel and hold the bike, so climbing out takes steering. These numbers are `HEFT` in `js/physics/bike.js`. Easy help makes the bike lean faster. Each tyre has one share of grip for turning and for gas or brake: too much of both and the bike slides. The rider moves up and forward on the gas and back on the brakes, which shifts the bike's balance a little. He stands up for jumps, folds when he lands, puts the inside leg out in corners and a foot down when parked. Gravity is stronger than on Earth to keep jumps quick. The numbers are in `js/physics/bike.js`.

**Ways to crash:** landing nose-first, sideways or far too hard; full gas and full steering until the back slides out; closing the gas suddenly in a big slide; braking hard while leaned over; looping a wheelie; hitting trees, rocks or the start's hay bales; or several rough moments in a row. In the air gas lifts the nose and the brake drops it.

The handling model is adapted from [Riding Dirty](https://github.com/willtran87/project-riding-dirty) by Will Tran (MIT). See [THIRD_PARTY.md](THIRD_PARTY.md).

**Shadows:** the bike and rider have a small, sharp shadow map that follows them. Everything that stands still (hills, jumps, trees, rocks, fences) is drawn into one large shadow map when the track loads (`js/graphics/sunlight.js`), so it costs little while riding. Settings > View > Shadows turns both off.

**A worn track** (`js/track/wear.js`, `WEAR` in the config): ruts through the bends, braking bumps before them, chop after them, long waves, holes, lumps and loose dirt along the edges. Bends and braking places are found from the shape of the track. It is real ground on a finer grid (0.2 m) on top of the smooth track: the wheels ride on exactly what is drawn, and water gathers in it. How worn a track is: `worn` in the track data.

**Mud and puddles** (`js/graphics/wetness.js`): water stands where the track is level or lies low. Settings > View > Mud and puddles: Off, Some (each track has its own amount, `mud` in the track data) or After rain. Bike and rider get dirty from mud, puddles, dust and crashes; the sea washes them, and a restart cleans them. This only changes the look: grip stays the same, so lap times stay comparable. The numbers are `WET` and `DIRT` in `js/config.js`.

**Dust, clumps, water and smoke** (`js/graphics/particles.js`): dust in the colour of the track, clumps thrown by the tyres that stay on the ground for a moment, splashes, bursts on landings and crashes, thin exhaust smoke. How much depends on gas, slip, speed, ground and how hard the bike lands. The graphics card moves them. Settings > View > Dust, clumps and smoke: Off, Light or Full; the numbers are `FX` in `js/config.js`.

**Cloud shadows** drift over the land with the wind (`CLOUDS` in `js/config.js`, how cloudy each track is in `js/graphics/moods.js`). **Light glow** (`js/graphics/glow.js`, `GLOW` in the config: threshold, strength, radius) puts a halo on floodlights and on sun glints; it needs High or Ultra graphics. Both can be turned off in Settings > View. **Ultra** shows more detail further away, finer shadows and more dust, and is meant for computers with a separate graphics card.

**Mirror images in puddles** (`js/graphics/pond.js`, `POND` in the config): bike and rider are drawn a second time, seen from below the water, only while there is water between them and the camera. Needs High or Ultra graphics. Trees and jumps are not mirrored. **Light from the ground** (`js/graphics/bounce.js`, `BOUNCE`): bike and rider pick up the colour of the ground around them, and get less light from the sky under trees and between slopes. Rocks and buildings do not count. Both can be turned off in Settings > View.

**Performance:** Settings > View > Performance display (or F3) shows frames per second, time per frame, graphics time where the browser can measure it, draw calls and triangles while riding. The game aims for 16.7 ms per frame. Rocks and props have three levels of detail (`js/graphics/thicket.js`). On computers edges are smoothed in one cheap step at the end (`js/graphics/glow.js`), which saves about a third of the time on built-in graphics; Ultra draws them several times instead, and phones use the smoothing built into their chips.

## Run and test

`python3 -m http.server 8000`, then open `http://localhost:8000`. Needs WebGL 2. `npm test` (Node 18 or later) rides the circuit with simulated riders of different skill.

## Known limitations

Trees are solid, but fences and banners are not. Ruts and holes are part of the track and do not grow while you ride.

## Privacy

Best lap and settings stay in the browser. The page loads a GoatCounter visit counter (no cookies); the game works without it.

## Licence

MIT, Pippo Poppi Games. Third-party notices: [THIRD_PARTY.md](THIRD_PARTY.md).
