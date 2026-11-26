'use strict';

const presets = [];
function addGroup(group, rows) {
  for (const row of rows.trim().split('\n')) {
    const [name, definition] = row.trim().split(' = ');
    const segments = definition.startsWith('M')
      ? Curve.fromPath(definition)
      : Curve.cubic(...definition.split(' ').map(Number));
    presets.push({ group, name, segments });
  }
}
addGroup(
  'Osmo Favorites',
  `
Osmo = 0.625 0.05 0 1
Energy = 0.32 0.72 0 1
Smooth = 0.38 0.005 0.215 1
Punch = 0.19 1 0.22 1
Relaxed = 0.7 0 0.3 1
Expo.inOut = 0.87 0 0.13 1
Jump = 0.35 1.5 0.6 1
Pop = 0.17 0.67 0.3 1.33
Elastic = M0,0 C0.0127,0.0956 0.0562,0.434 0.076,0.5737 C0.0958,0.7134 0.1077,0.7761 0.1187,0.8382 C0.1297,0.9003 0.1341,0.9145 0.1419,0.9463 C0.1497,0.9781 0.1574,1.0055 0.1654,1.0292 C0.1734,1.0529 0.1814,1.0725 0.1897,1.0886 C0.198,1.1047 0.2086,1.1177 0.2153,1.1258 C0.222,1.1339 0.2248,1.1342 0.2297,1.137 C0.2346,1.1398 0.2396,1.1415 0.2448,1.1424 C0.25,1.1433 0.2554,1.1433 0.261,1.1423 C0.2666,1.1413 0.2704,1.1409 0.2786,1.1366 C0.2868,1.1323 0.2922,1.1308 0.3101,1.1165 C0.328,1.1022 0.3669,1.0665 0.3862,1.0507 C0.4055,1.0349 0.4118,1.0304 0.4257,1.0219 C0.4397,1.0134 0.4548,1.0053 0.4699,0.9995 C0.485,0.9937 0.4967,0.9898 0.5163,0.9872 C0.5359,0.9846 0.5383,0.9819 0.5877,0.9842 C0.6371,0.9865 0.7439,0.9985 0.8126,1.0011 C0.8813,1.0037 0.9688,1.0002 1,1
Anticipate = 0.8 -0.4 0.5 1
Bounce = M0,0 C0.03,0 0.08,0.02 0.12,0.08 C0.18,0.2 0.22,0.5 0.28,0.85 C0.32,1.05 0.38,1.12 0.45,1.08 C0.52,1.02 0.6,0.98 0.7,1 C0.8,1.02 0.9,1 1,1
Fade = 0.25 0.1 0.25 1
`,
);
addGroup(
  'GSAP',
  `
Sine.in = 0.12 0 0.39 0
Sine.out = 0.61 1 0.88 1
Sine.inOut = 0.37 0 0.63 1
Power1.in = 0.11 0 0.5 0
Power1.out = 0.5 1 0.89 1
Power1.inOut = 0.45 0 0.55 1
Power2.in = 0.32 0 0.67 0
Power2.out = 0.33 1 0.68 1
Power2.inOut = 0.65 0 0.35 1
Power3.in = 0.5 0 0.75 0
Power3.out = 0.25 1 0.5 1
Power3.inOut = 0.76 0 0.24 1
Power4.in = 0.64 0 0.78 0
Power4.out = 0.22 1 0.36 1
Power4.inOut = 0.83 0 0.17 1
Expo.in = 0.7 0 0.84 0
Expo.out = 0.16 1 0.3 1
Expo.inOut = 0.87 0 0.13 1
Circ.in = 0.55 0 1 0.45
Circ.out = 0 0.55 0.45 1
Circ.inOut = 0.85 0 0.15 1
Back.in = 0.36 0 0.66 -0.56
Back.out = 0.34 1.56 0.64 1
Back.inOut = 0.68 -0.7 0.32 1.7
`,
);
addGroup(
  'Figma',
  `
Ease in = 0.42 0 1 1
Ease out = 0 0 0.58 1
Ease in-out = 0.42 0 0.58 1
Ease in back = 0.3 -0.05 0.7 -0.5
Ease out back = 0.45 1.45 0.8 1
Ease in-out back = 0.7 -0.4 0.4 1.4
Gentle = 0.2 1.3 0.6 1
Bouncy = M0,0 C0.2063,0.9689 0.2923,1.1756 0.5398,1.0425 C0.6589,0.9785 0.6625,0.9826 0.7462,1.009 C0.8127,1.03 0.9107,0.9845 1,1
Quick = 0.34 1.56 0.64 1
Slow = 0.17 0.55 0.15 1
`,
);
addGroup(
  'Jitter',
  `
Smooth = 0.5 0 0 1
Natural = 0.8 0 0.2 1
Slow down = 0 0 0 1
Accelerate = 1 0 1 1
`,
);
addGroup(
  'Google Material',
  `
Standard = 0.2 0 0 1
Standard Decelerate = 0 0 0 1
Standard Accelerate = 0.3 0 1 1
Emphasized = M0,0 C0.05,0 0.133333,0.06 0.166666,0.4 C0.208333,0.82 0.25,1 1,1
Emphasized Decelerate = 0.05 0.7 0.1 1
Emphasized Accelerate = 0.3 0 0.8 0.15
`,
);
