// world.js — the Ember Isles: one volcanic island, its heightfield, the airstrip
// on the south shore, the ring courses, and the light each sortie flies in.
// Everything is analytic and seeded, so the island is the same every visit and
// nothing is loaded from disk.

export const SEA_LEVEL = 0;
export const WORLD_RADIUS = 5600; // terrain is drawn out to here; past it is open sea and sky

// --- small deterministic helpers -------------------------------------------

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Value noise on a hashed lattice: smooth, cheap, and identical on every machine.
function latticeHash(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = latticeHash(ix, iz), b = latticeHash(ix + 1, iz);
  const c = latticeHash(ix, iz + 1), d = latticeHash(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}
function fbm(x, z) {
  return valueNoise(x, z) * 0.55
       + valueNoise(x * 2.13 + 7.3, z * 2.13 + 3.1) * 0.28
       + valueNoise(x * 4.41 + 13.7, z * 4.41 + 9.2) * 0.17;
}

// --- the airstrip ------------------------------------------------------------
// A single north-facing strip on the flat south shore. Take off to the north,
// over the bay, and the whole island opens up ahead of you.
export const RUNWAY = {
  x: -260, z: 1180,          // centre of the strip, metres east / south of island centre
  heading: 0,                // radians, 0 = north
  length: 760, width: 48,
  elevation: 13,
};

// Distance from a point to the runway centreline segment (for flattening and landing checks).
export function runwayDistance(x, z) {
  const half = RUNWAY.length / 2;
  const dz = clamp(z - RUNWAY.z, -half, half);
  const dx = x - RUNWAY.x;
  const along = z - RUNWAY.z;
  return { lateral: Math.abs(dx), along, dist: Math.hypot(dx, (z - RUNWAY.z) - dz) };
}
export function onRunway(x, z, margin = 0) {
  const r = runwayDistance(x, z);
  return r.lateral <= RUNWAY.width / 2 + margin && Math.abs(r.along) <= RUNWAY.length / 2 + margin;
}

// --- terrain height ----------------------------------------------------------
// Volcanic cones on a broad shelf, ridged noise for the foothills, a lagoon
// shelf to the south-east, and a flattened pad under the airstrip.
const CONES = [
  { x: -720, z: -560, height: 560, radius: 680 },  // Mount Cinder, the big one
  { x: 560,  z: -980, height: 440, radius: 580 },  // Sister peak
  { x: 1050, z: 260,  height: 300, radius: 520 },  // east ridge
  { x: -1250, z: 420, height: 270, radius: 560 },  // west shoulder
  { x: 120,  z: -80,  height: 210, radius: 760 },  // central dome
  { x: -420, z: -1450, height: 240, radius: 520 }, // north cape
  { x: 1500, z: -700, height: 190, radius: 460 },  // far east islet shoulder
];

export function terrainHeight(x, z) {
  const d = Math.hypot(x, z);
  const shelf = smoothstep(3300, 1100, d);           // 1 on the island, 0 out at sea
  let h = -30 + shelf * 46;
  for (const cone of CONES) {
    const cd = Math.hypot(x - cone.x, z - cone.z) / cone.radius;
    if (cd < 1.6) h += cone.height * Math.exp(-cd * cd * 2.1) * (0.35 + 0.65 * shelf);
  }
  const ridge = fbm(x * 0.0011 + 4.7, z * 0.0011 + 1.9);
  h += shelf * (ridge - 0.42) * 150 * smoothstep(0, 160, h + 30);
  h += shelf * (fbm(x * 0.006, z * 0.006) - 0.5) * 14; // small lumps so fields are not billiard-flat
  // Lagoon shelf south-east: shallow turquoise water over sand.
  const lagoon = Math.hypot(x - 1150, z - 1350);
  h = lerp(-7, h, smoothstep(350, 950, lagoon));
  // Flatten the airstrip pad and its apron.
  const pad = runwayDistance(x, z).dist;
  const flat = smoothstep(300, 90, pad);
  h = lerp(h, RUNWAY.elevation, flat);
  return h;
}

export function terrainSlope(x, z) {
  const e = 14;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

// --- ring courses --------------------------------------------------------------
// Each ring: centre, the heading you should be flying through it, radius.
// Courses are hand-placed over the island's landmarks.
function ring(x, y, z, headingDeg, radius = 46) {
  return { x, y, z, heading: headingDeg * Math.PI / 180, radius };
}

export const MISSIONS = [
  {
    id: 'dawn',
    name: 'Sortie 1 · Dawn Ring Run',
    brief: 'Eight gold rings over the bay and the foothills. Calm air, full tank.',
    light: 'dawn', wind: 0, gust: 0, par: 150, fuel: 100,
    rings: [
      ring(-260, 150, 420, 0), ring(-120, 340, -180, 12), ring(320, 320, -620, 48),
      ring(820, 400, -980, 78), ring(1180, 300, -420, 128), ring(1050, 410, 320, 172),
      ring(520, 190, 820, 218), ring(-60, 160, 1020, 262),
    ],
    finish: 'rings',
  },
  {
    id: 'canyon',
    name: 'Sortie 2 · Canyon Mail Run',
    brief: 'Seven low rings threaded through the valleys. A crosswind pushes you east.',
    light: 'noon', wind: 7, gust: 2.5, par: 170, fuel: 88,
    rings: [
      ring(-300, 150, 380, -6, 40), ring(-620, 350, -60, -38, 40), ring(-260, 410, -520, 24, 40),
      ring(240, 320, -760, 62, 40), ring(760, 280, -520, 116, 40), ring(880, 290, 60, 168, 40),
      ring(420, 140, 640, 224, 40),
    ],
    finish: 'rings',
  },
  {
    id: 'dusk',
    name: 'Sortie 3 · Last Light Landing',
    brief: 'Five rings in the dusk, then bring her home: land on the strip before the fuel does.',
    light: 'dusk', wind: 3, gust: 5, par: 210, fuel: 62,
    rings: [
      ring(-240, 170, 300, 4, 44), ring(180, 280, -340, 42, 44), ring(760, 340, -760, 88, 44),
      ring(1120, 260, -60, 150, 44), ring(640, 190, 620, 205, 44),
    ],
    finish: 'land',
  },
];

// --- light ---------------------------------------------------------------------
// One palette per time of day; the renderer lerps nothing, each sortie commits
// to its hour so dawn feels like dawn and dusk feels like dusk.
export const LIGHTS = {
  dawn: {
    skyTop: '#274a7d', skyMid: '#7fa6c9', horizon: '#ffb877', fog: [246, 183, 130],
    sunAzimuth: 1.25, sunElevation: 0.16, sunColor: '#ffd9a0',
    sunLight: [1.0, 0.72, 0.48], ambient: [0.56, 0.6, 0.72],
    seaDeep: [18, 74, 96], seaShallow: [64, 168, 166], glitter: [255, 190, 120],
  },
  noon: {
    skyTop: '#1d5fa8', skyMid: '#6db3e8', horizon: '#d8f0f4', fog: [196, 226, 238],
    sunAzimuth: 2.6, sunElevation: 0.95, sunColor: '#fff6dd',
    sunLight: [1.05, 1.0, 0.92], ambient: [0.52, 0.58, 0.66],
    seaDeep: [14, 82, 122], seaShallow: [72, 186, 190], glitter: [255, 252, 230],
  },
  dusk: {
    skyTop: '#2c2a5e', skyMid: '#8a5a8e', horizon: '#ff8a5c', fog: [222, 138, 116],
    sunAzimuth: -1.85, sunElevation: 0.07, sunColor: '#ffb37a',
    sunLight: [1.0, 0.58, 0.4], ambient: [0.5, 0.48, 0.66],
    seaDeep: [22, 52, 86], seaShallow: [70, 130, 150], glitter: [255, 160, 100],
  },
};
export function sunDirection(light) {
  const ce = Math.cos(light.sunElevation);
  return {
    x: Math.sin(light.sunAzimuth) * ce,
    y: Math.sin(light.sunElevation),
    z: -Math.cos(light.sunAzimuth) * ce,
  };
}

// --- scatter: trees, clouds, buildings -----------------------------------------
// Placed once from a seed; the renderer culls by distance each frame.
export function scatterTrees(count = 900) {
  const rand = mulberry32(20261221);
  const trees = [];
  let guard = 0;
  while (trees.length < count && guard++ < count * 30) {
    const x = (rand() * 2 - 1) * 2600;
    const z = (rand() * 2 - 1) * 2600;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 230) continue;
    if (onRunway(x, z, 90)) continue;
    if (terrainSlope(x, z) > 0.55) continue;
    trees.push({ x, y: h, z, size: 9 + rand() * 13, tone: rand() });
  }
  return trees;
}

export function scatterClouds(count = 46) {
  const rand = mulberry32(777);
  const clouds = [];
  for (let i = 0; i < count; i++) {
    clouds.push({
      x: (rand() * 2 - 1) * 4200,
      y: 620 + rand() * 520,
      z: (rand() * 2 - 1) * 4200,
      size: 130 + rand() * 260,
      puffs: 4 + Math.floor(rand() * 4),
      seed: rand() * 100,
    });
  }
  return clouds;
}

// Airstrip furniture: hangars, a tower, fuel drums, and the lighthouse on the
// south point that you line up on for the dusk landing.
export const BUILDINGS = [
  { x: -168, z: 1010, w: 34, d: 26, h: 11, roof: '#b5542f', wall: '#e8dcc4', label: 'hangar' },
  { x: -160, z: 1090, w: 28, d: 22, h: 9, roof: '#8a4a34', wall: '#ded0b2', label: 'hangar' },
  { x: -352, z: 1060, w: 12, d: 12, h: 26, roof: '#3c4a5a', wall: '#f0e6d2', label: 'tower' },
  { x: -340, z: 980, w: 18, d: 14, h: 7, roof: '#6b7c8c', wall: '#e2d6bc', label: 'office' },
  { x: -180, z: 900, w: 16, d: 12, h: 6, roof: '#a03d2a', wall: '#e8dcc4', label: 'fuel' },
];
export const LIGHTHOUSE = { x: -620, z: 1720 };
