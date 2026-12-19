// Ember Isles: a hand-placed archipelago. Terrain height is one analytic function, so the
// mesh, the collision test, the minimap and the runway flattening all agree exactly.

export const WORLD = 3400;            // half-extent of the playable square, metres
export const RUNWAY = { x: -1150, z: 1050, heading: 0.62, length: 520, width: 46, elev: 26 };

// Island peaks: [x, z, radius, height]. The runway island is first and deliberately gentle.
const ISLANDS = [
  [-1150, 1050, 720, 34], [250, 1250, 620, 150], [1250, 850, 700, 210],
  [-350, 250, 560, 120], [950, -150, 760, 260], [-1250, -250, 640, 175],
  [150, -850, 700, 230], [1400, -1050, 620, 190], [-850, -1250, 700, 205],
  [-1750, 250, 520, 130], [1850, 250, 560, 160], [350, 2050, 640, 140],
  [-450, -2050, 680, 180], [1650, 1750, 520, 120], [-1850, -1450, 560, 150],
];

function noise(x, z) {
  return Math.sin(x * 0.0041 + z * 0.0027) * 0.55
       + Math.sin(x * 0.011 - z * 0.0073) * 0.30
       + Math.sin((x + z) * 0.021) * 0.15;
}

export function terrainHeight(x, z) {
  let h = -14;
  for (const [ix, iz, r, peak] of ISLANDS) {
    const dx = x - ix, dz = z - iz;
    const d2 = (dx * dx + dz * dz) / (r * r);
    if (d2 < 4) h += peak * Math.exp(-d2 * 1.55);
  }
  if (h > 2) h += noise(x, z) * Math.min(26, h * 0.22);
  // Flatten a shelf for the runway strip, blended at the edges so it reads as graded earth.
  const dx = x - RUNWAY.x, dz = z - RUNWAY.z;
  const along = dx * Math.sin(RUNWAY.heading) - dz * Math.cos(RUNWAY.heading);
  const across = dx * Math.cos(RUNWAY.heading) + dz * Math.sin(RUNWAY.heading);
  const da = Math.max(0, Math.abs(along) - RUNWAY.length / 2);
  const dc = Math.max(0, Math.abs(across) - RUNWAY.width);
  const dist = Math.hypot(da, dc);
  if (dist < 190) {
    const t = dist / 190, blend = t * t * (3 - 2 * t);
    h = RUNWAY.elev * (1 - blend) + h * blend;
  }
  return h;
}

export function onRunway(x, z, margin = 0) {
  const dx = x - RUNWAY.x, dz = z - RUNWAY.z;
  const along = dx * Math.sin(RUNWAY.heading) - dz * Math.cos(RUNWAY.heading);
  const across = dx * Math.cos(RUNWAY.heading) + dz * Math.sin(RUNWAY.heading);
  return Math.abs(along) < RUNWAY.length / 2 + margin && Math.abs(across) < RUNWAY.width / 2 + margin;
}

// The mail route: twelve rings threading the islands, climbing and diving, ending lined up
// with the runway so a good pilot flows straight into the landing.
const RING_SPOTS = [
  [-820, 190, 620], [-260, 250, 980], [420, 320, 760], [1080, 260, 250],
  [820, 430, -420], [180, 300, -980], [-520, 210, -760], [-1180, 330, -180],
  [-760, 470, 180], [-60, 380, 420], [560, 240, 1180], [-420, 150, 1420],
];

export function makeRings() {
  return RING_SPOTS.map(([x, y, z], i) => {
    const next = RING_SPOTS[(i + 1) % RING_SPOTS.length];
    const prev = RING_SPOTS[(i + RING_SPOTS.length - 1) % RING_SPOTS.length];
    // Face each ring along the route so flying the line threads it squarely.
    const heading = Math.atan2(next[0] - prev[0], -(next[2] - prev[2]));
    return { x, y, z, heading, radius: i % 4 === 3 ? 34 : 42, state: 'waiting' };
  });
}

export const START = { x: -1500, y: 210, z: 1560, heading: 0.95, pitch: 0.02, speed: 62 };

export function seededTrees(count = 900) {
  // Deterministic scatter: same forest every load, only on green slopes above the beach.
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const trees = [];
  let guard = 0;
  while (trees.length < count && guard++ < count * 30) {
    const x = (rnd() * 2 - 1) * 2600, z = (rnd() * 2 - 1) * 2600;
    const h = terrainHeight(x, z);
    if (h < 14 || h > 150 || onRunway(x, z, 90)) continue;
    trees.push({ x, z, h, s: 0.75 + rnd() * 0.9, lean: rnd() * Math.PI * 2 });
  }
  return trees;
}

export function seededClouds(count = 46) {
  let seed = 987654;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  return Array.from({ length: count }, () => ({
    x: (rnd() * 2 - 1) * 3000, y: 520 + rnd() * 420, z: (rnd() * 2 - 1) * 3000,
    s: 130 + rnd() * 260, drift: 2 + rnd() * 4,
  }));
}
