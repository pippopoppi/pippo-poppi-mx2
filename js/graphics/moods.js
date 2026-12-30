// Sky, light and haze of each kind of track. Pure data.
//   sky     picture (js/graphics/assets.js) and where its sun is in it (0..1 around), tint for the picture
//   dir     where the light comes from; for the night it stands for the floodlights
//   hemi    light from above, light from the ground, strength
//   fog     colour of the haze (same as the bottom of the sky), start and end in metres
//   bank    what stands before the lowest sky in the mirror of a puddle: colour and height (0..1)
//   clouds  shadows of clouds that drift over the ground: how clear it is (0 = all cloud, 1 = none) and how much sun they take
//   cut     tint for trees and grass (tuft: another one for the grass), which are pictures and do not react to the light
export const MOODS = {
  day:      { sky: 'sky', u: 0.6016, dir: [0.52, 0.62, 0.42], sun: [0xffedcc, 3.5], hemi: [0xbfdcff, 0x8a6a4a, 0.95], fog: [0xc6d3de, 90, 520], bank: [0x3a4226, 0.11], clouds: [0.60, 0.42] },
  mountain: { sky: 'skyAlpine', u: 0.5973, dir: [-0.50, 0.55, 0.60], sun: [0xfff4e2, 3.9], hemi: [0xa9ccff, 0x77705f, 1.0], fog: [0xbfd3ea, 120, 760], bank: [0x3a4632, 0.14], clouds: [0.62, 0.42] },
  beach:    { sky: 'skyBay', u: 0.5914, dir: [0.45, 0.62, 0.58], sun: [0xffe9c0, 3.6], hemi: [0xc6e0ff, 0xcfb080, 1.0], fog: [0xb9c8d6, 110, 620], bank: [0x8c8468, 0.05], clouds: [0.62, 0.36] },
  forest:   { sky: 'skyDusk', u: 0.604, dir: [0.80, 0.34, 0.36], sun: [0xffc083, 4.0], hemi: [0xb4c4d4, 0x76664c, 1.1], fog: [0xb4b29c, 45, 380], cut: 0xffdcae, bank: [0x2a2814, 0.24], clouds: [0.56, 0.42] },
  canyon:   { sky: 'skyCanyon', u: 0.6422, dir: [0.62, 0.46, -0.52], sun: [0xffe2bd, 3.9], hemi: [0xbccbee, 0x9c7458, 1.15], fog: [0xcfcac4, 90, 620], cut: 0xfff0dc, tuft: 0xf0c888, bank: [0x8a5236, 0.16], clouds: [0.60, 0.42] },
  stadium:  { sky: 'skyNight', u: 0.6217, tint: 0x3a4258, dir: [0.30, 0.86, 0.34], sun: [0xf0f5ff, 3.6], hemi: [0x8494bd, 0x5c4634, 0.95], fog: [0x141822, 130, 700], cut: 0x8f97a8, night: true, bank: [0x8a8ca6, 0.42] },
};
