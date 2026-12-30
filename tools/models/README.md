# 3D models

The bikes and the rider are downloaded models (see `THIRD_PARTY.md`), adapted by these scripts: split into moving pieces, thinned out and joined; colours and graphics are kept. Needs Blender 5 and, in a folder of your choice (`<mods>` below), `npm i sharp @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions`. Download the originals from Sketchfab as glTF and unzip each into its own folder.

    blender -b --factory-startup -P honda.py -- red <red bike/scene.gltf> ../../assets/models/bike.glb bike.png -
    blender -b --factory-startup -P honda.py -- blue <blue bike/scene.gltf> ../../assets/models/bike-blue.glb bike-blue.png -
    blender -b --factory-startup -P ktm.py -- <orange bike/scene.gltf> ../../assets/models/bike-orange.glb bike-orange.png -
    blender -b --factory-startup -P ktm.py -- <orange bike/scene.gltf> ../../assets/models/bike-white.glb sheet.png - plan.npz     # white bike: same model...
    python husky.py plan.npz sheet.png bike-white.png                                                                           # ...with its own graphics (numpy, Pillow)
    blender -b --factory-startup -P racer.py -- <body/scene.gltf> <helmet/scene.gltf> <boot/scene.gltf> ../../assets/models/rider.glb rider.png rider_n.png -
    node pack.mjs <mods> ../../assets/models/bike.glb     # makes the file smaller; same for the others

Then save the pictures as `bike.webp`, `bike-blue.webp`, `bike-orange.webp`, `bike-white.webp` (2048), `rider.webp` (2048) and `rider_n.webp` (1024) in `assets/models`. A name instead of the last `-` also renders test pictures. Axes: x forward, y up, z right, in metres. Pivot points must match `js/graphics/motorcycleModel.js` and `joints.py`; the list of bikes is in `js/graphics/assets.js`; joints and bone names must match `js/graphics/riderModel.js`.

Scenery of the mountain and beach tracks: `scenery.py` packs the scans (one folder per Poly Haven model, glTF 1k), `palms.py` renders the palms, `scenery.mjs` finishes both pictures; then `pack.mjs` on `scenery.glb` and `lods.mjs` (needs `npm i meshoptimizer` too) for the two simpler versions of every piece.

Default rider (scanned person): `node number.cjs <mods>/node_modules back.png` draws name and number, `eric.py` builds him (arguments at the top of the file), then `pack.mjs`; pictures saved as `rider-pro.webp` (4096 x 2048) and `rider-pro_n.webp` (2048 wide). His joints, printed as `REST`, go into `js/graphics/assets.js`.

Second rider (motocross gear): `node back.cjs <mods>` draws the back plate, `mxrider.py` builds the body (arguments at the top of the file), then `pack.mjs`; pictures saved as `rider-mx.webp` (4096 x 2048) and `rider-mx_n.webp` (1536 wide). Skies and desert plants: plants with `sprites.py`, then `skies.mjs`.
