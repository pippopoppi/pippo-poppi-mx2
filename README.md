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

**Riding help:** Easy, Normal (default) or Pro. Help lines the bike up with landings, follows the track gently when you let go of the steering, and holds wheelies. Settings also has automatic gas, flips and swapped sides.

## How it rides

The suspension, jumps and landings are simulated with a spring and damper on each wheel. Steering and leaning are direct and limited by grip, so the bike never needs balancing. The rider moves up and forward on the gas and back on the brakes, which shifts the bike's balance a little. Gravity is stronger than on Earth to keep jumps quick. The numbers are in `js/physics/bike.js`.

The handling model is adapted from [Riding Dirty](https://github.com/willtran87/project-riding-dirty) by Will Tran (MIT). See [THIRD_PARTY.md](THIRD_PARTY.md).

## Run and test

`python3 -m http.server 8000`, then open `http://localhost:8000`. Needs WebGL 2. `npm test` (Node 18 or later) rides the circuit with simulated riders of different skill.

## Known limitations

Trees are solid, but fences and banners are not. The ground does not form ruts.

## Privacy

Best lap and settings stay in the browser. The page loads a GoatCounter visit counter (no cookies); the game works without it.

## Licence

MIT, Pippo Poppi Games. Third-party notices: [THIRD_PARTY.md](THIRD_PARTY.md).
