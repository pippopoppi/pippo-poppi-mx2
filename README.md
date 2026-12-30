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

## How it rides

The suspension, jumps and landings are simulated with a spring and damper on each wheel. Steering and leaning are direct, so the bike never needs balancing. Each tyre has one share of grip for turning and for gas or brake: too much of both and the bike slides. The rider moves up and forward on the gas and back on the brakes, which shifts the bike's balance a little. He stands up for jumps, folds when he lands, puts the inside leg out in corners and a foot down when parked. Gravity is stronger than on Earth to keep jumps quick. The numbers are in `js/physics/bike.js`.

**Ways to crash:** landing nose-first, sideways or far too hard; full gas and full steering until the back slides out; closing the gas suddenly in a big slide; braking hard while leaned over; looping a wheelie; hitting trees, rocks or the start's hay bales; or several rough moments in a row. In the air gas lifts the nose and the brake drops it.

The handling model is adapted from [Riding Dirty](https://github.com/willtran87/project-riding-dirty) by Will Tran (MIT). See [THIRD_PARTY.md](THIRD_PARTY.md).

**Shadows:** the bike and rider have a small, sharp shadow map that follows them. Everything that stands still (hills, jumps, trees, rocks, fences) is drawn into one large shadow map when the track loads (`js/graphics/sunlight.js`), so it costs little while riding. Settings > View > Shadows turns both off.

**Mud and puddles** (`js/graphics/wetness.js`): water stands where the track is level or lies low. Settings > View > Mud and puddles: Off, Some (each track has its own amount, `mud` in the track data) or After rain. Bike and rider get dirty from mud, puddles, dust and crashes; the sea washes them, and a restart cleans them. This only changes the look: grip stays the same, so lap times stay comparable. The numbers are `WET` and `DIRT` in `js/config.js`.

**Dust, clumps, water and smoke** (`js/graphics/particles.js`): dust in the colour of the track, clumps thrown by the tyres that stay on the ground for a moment, splashes, bursts on landings and crashes, thin exhaust smoke. How much depends on gas, slip, speed, ground and how hard the bike lands. The graphics card moves them. Settings > View > Dust, clumps and smoke: Off, Light or Full; the numbers are `FX` in `js/config.js`.

**Cloud shadows** drift over the land with the wind (`CLOUDS` in `js/config.js`, how cloudy each track is in `js/graphics/moods.js`). **Light glow** (`js/graphics/glow.js`, `GLOW` in the config: threshold, strength, radius) puts a halo on floodlights and on sun glints; it needs High or Ultra graphics. Both can be turned off in Settings > View. **Ultra** shows more detail further away, finer shadows and more dust, and is meant for computers with a separate graphics card.

**Performance:** Settings > View > Performance display (or F3) shows frames per second, time per frame, graphics time where the browser can measure it, draw calls and triangles while riding. The game aims for 16.7 ms per frame. Rocks and props have three levels of detail (`js/graphics/thicket.js`).

## Run and test

`python3 -m http.server 8000`, then open `http://localhost:8000`. Needs WebGL 2. `npm test` (Node 18 or later) rides the circuit with simulated riders of different skill.

## Known limitations

Trees are solid, but fences and banners are not. The ground does not form ruts.

## Privacy

Best lap and settings stay in the browser. The page loads a GoatCounter visit counter (no cookies); the game works without it.

## Licence

MIT, Pippo Poppi Games. Third-party notices: [THIRD_PARTY.md](THIRD_PARTY.md).
