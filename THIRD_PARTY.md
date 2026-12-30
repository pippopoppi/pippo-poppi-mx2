# Third-party code

## Riding Dirty

The handling model (`js/physics/bike.js`) and the test rider (`js/driver.js`) are adapted from `threejs/src/sim/bike.ts` and `driver.ts` in https://github.com/willtran87/project-riding-dirty (commit c8593ec).

```
MIT License

Copyright (c) 2026 Will Tran

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Three.js

`vendor/three.module.min.js`, `vendor/GLTFLoader.js` and `vendor/BufferGeometryUtils.js` are from Three.js r170, MIT licence (`vendor/three.LICENSE.txt`). In the last two only the import paths were changed.

## Poly Haven

The ground and sky pictures in `assets/textures/` are made from Poly Haven assets, released under CC0 (https://polyhaven.com/license): Brown Mud Dry (`dirt`), Leafy Grass (`grass`) and Kloofendal 48d Partly Cloudy Pure Sky (`sky`), Weathered Planks (`wood`), Reed Roof 03 (`straw`), and pictures rendered from the models Fir Sapling Medium, Tree Small 02, Island Tree 02, Jacaranda Tree (`trees`) and Grass Medium 01 (`tufts`). For the mountain and beach tracks also Rock Face 03 (`rock`), Rocky Trail (`trail`), Coast Sand 01 (`beach`), and in `assets/models/scenery.*` the models Rock Moss Set 01, Namaqualand Boulder 03 and 05, Boulder 01, Rock Face 01 and 02, Dead Tree Trunk and Dead Tree Trunk 02, Tree Stump 01, Dead Quiver Trunk, Ocean Buoy, Lifebuoy, Dutch Ship Medium and Wooden Barrels 01. They were resized, evened out in colour and, for the sky, faded into haze at the horizon.

## Skies, desert plants

The skies of the tracks are from [Poly Haven](https://polyhaven.com/hdris), CC0: Rustig Koppie, Kloofendal 43d Clear, Wasteland Clouds, Table Mountain 1 and Qwantani Night (all "Pure Sky"). `assets/textures/desert.webp` is rendered from the Poly Haven models Quiver Tree 01 and 02 and Searsia Burchellii, CC0.

## Motocross gear

`assets/models/rider-pro.*`: This work is based on ["Eric Rigged 001 - Rigged 3D Business Man"](https://sketchfab.com/3d-models/eric-rigged-001-rigged-3d-business-man-a46bc9f67aaa415bb4f3241eef900e7f) by [Renderpeople](https://sketchfab.com/renderpeople) licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: suit turned into motocross clothes and gloves, hands closed, head and shoes replaced by the helmet and boots listed below (boot panels recoloured).

`assets/models/rider-mx.*`: body from [Motocross Rider Character](https://mint.gg/free-3d-models/motocross-rider-character) by Mint, CC0, with the helmet, boots and gloves of the models listed below; the back plate and number were added.

## Palms

`assets/textures/palms.webp` is rendered from ["Free palm treeZ v3"](https://opengameart.org/content/free-palm-treez-v3) by Yughues (Nobiax), CC0.

## Bike and rider models

All licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed for this game: simplified, combined into one rider, sleeves made slimmer, knee guards replaced, gloves added, made movable. Colours and graphics are the authors' own, except on the white, green and yellow bikes.

- Red bike: based on ["(FREE) Honda CRF 450"](https://sketchfab.com/3d-models/free-honda-crf-450-c80f0e732e844580af412958c9d67315) by Jacobdesigns.
- Blue bike: based on ["2022 Yamaha YZ450F"](https://sketchfab.com/3d-models/2022-yamaha-yz450f-dfff1637219f44d6bfa3ed3c9708d523) by Res1n.
- Orange bike: based on ["Realistic KTM Dirt Bike v2 (Game Ready Low Poly)"](https://sketchfab.com/3d-models/realistic-ktm-dirt-bike-v2-game-ready-low-poly-4b513038dad44d4e814010f1b0424b33) by Octane. Stand removed, stood upright, bars straightened.
- Green and yellow bikes: the red bike's model by Jacobdesigns, with new colours and lettering made for this game (`tools/models/repaint.py`).
- White bike: the same model by Octane, with new white, yellow and blue graphics made for this game.
- Helmet: based on ["off road helmet"](https://sketchfab.com/3d-models/off-road-helmet-c9d968e024b749a7a9d0e257277a2d5c) by Pieter Ferreira.
- Boots: based on ["Moto GP Rider Shoe"](https://sketchfab.com/3d-models/moto-gp-rider-shoe-c75a871c38054f31bcb256bbd42342ea) by Shyam Deep Rudrala.

Brand names on the bikes belong to their owners. This game is a fan project, not connected with or approved by them.
