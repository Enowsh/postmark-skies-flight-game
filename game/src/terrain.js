// terrain.js — the Gilded Archipelago: a deterministic heightfield of
// golden-hour islands, the home runway plateau, and the colours the
// renderer paints them with. No assets: every hill is arithmetic.

export const SEA_LEVEL = 0;
export const RUNWAY = { x: 0, z: 0, halfWidth: 26, halfLength: 300, height: 11 };

// Island blobs: [centreX, centreZ, radius, peakHeight]. The home island
// sits at the origin under the runway; the rest ring it so a circuit of
// delivery rings always has recognisable land under the wing.
export const ISLANDS = [
  [0, 0, 980, 74],          // home island, runway plateau carved in
  [-1650, -1500, 820, 150], // north-west peaks, snow on top
  [1500, -1750, 760, 128],  // north-east ridge
  [2350, 350, 900, 96],     // east village island (parcel drop)
  [-2250, 700, 860, 112],   // west forest island
  [-900, 2350, 780, 88],    // south-west lighthouse rock
  [1100, 2500, 940, 142],   // south-east high island
  [3400, -1400, 700, 104],
  [-3500, -700, 760, 92],
  [300, -3300, 880, 160],
  [-2600, 3000, 720, 80],
  [3600, 2200, 820, 118],
];

function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export function fbm(x, z, octaves = 4) {
  let sum = 0, amp = 0.55, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    norm += amp;
    amp *= 0.52;
    freq *= 2.13;
  }
  return sum / norm; // 0..1
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Ground height in metres at world (x, z). Sea floor sits below 0. */
export function terrainHeight(x, z) {
  let h = -22;
  for (const [cx, cz, r, peak] of ISLANDS) {
    const dx = x - cx, dz = z - cz;
    const d2 = (dx * dx + dz * dz) / (r * r);
    if (d2 > 2.6) continue;
    const dome = Math.exp(-d2 * 1.9);
    // Ridged detail so coasts and summits are not smooth cones.
    const ridge = 1 - Math.abs(2 * fbm(x * 0.0016 + cx * 0.01, z * 0.0016 + cz * 0.01, 4) - 1);
    const detail = 0.52 + 0.72 * ridge * ridge;
    h = Math.max(h, -14 + (peak + 14) * dome * detail);
  }
  // Home-island apron: keep the ground around the strip gentle.
  const apron = smooth(620, 260, Math.hypot(x, z));
  h = h * (1 - apron * 0.55) + 13 * apron * 0.55;
  // Carve the runway plateau: a flat bench the strip is painted on.
  const px = Math.abs(x) - RUNWAY.halfWidth;
  const pz = Math.abs(z) - RUNWAY.halfLength;
  const outside = Math.hypot(Math.max(px, 0), Math.max(pz, 0));
  const bench = smooth(150, 0, outside);
  h = h * (1 - bench) + RUNWAY.height * bench;
  return h;
}

export function terrainSlope(x, z) {
  const e = 14;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

export function onRunway(x, z, margin = 0) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth + margin &&
         Math.abs(z - RUNWAY.z) <= RUNWAY.halfLength + margin;
}

// Golden-hour palette, mixed by height, slope and a whisper of noise so
// fields read as patches rather than one flat green.
const PALETTE = {
  sand: [0.93, 0.80, 0.55],
  meadow: [0.42, 0.62, 0.30],
  meadowDry: [0.72, 0.64, 0.30],
  forest: [0.16, 0.38, 0.24],
  rock: [0.48, 0.40, 0.36],
  rockWarm: [0.62, 0.46, 0.36],
  snow: [0.97, 0.96, 0.94],
  seabed: [0.13, 0.36, 0.42],
};

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function terrainColour(x, z, h, slope) {
  const patch = fbm(x * 0.004 + 40, z * 0.004 - 17, 3);
  let c = mix(PALETTE.meadow, PALETTE.meadowDry, smooth(0.30, 0.78, patch));
  const contour = 0.96 + 0.07 * Math.sin(h * 0.55 + patch * 4.0);
  c = [c[0] * contour, c[1] * contour, c[2] * contour];
  c = mix(c, PALETTE.forest, Math.max(smooth(24, 56, h) * 0.8, smooth(0.62, 0.34, patch) * smooth(4, 14, h) * 0.65));
  c = mix(PALETTE.sand, c, smooth(1.2, 6.5, h));
  c = mix(PALETTE.seabed, c, smooth(-9, 0.5, h));
  const rockiness = smooth(0.55, 1.15, slope);
  c = mix(c, mix(PALETTE.rock, PALETTE.rockWarm, patch), rockiness);
  c = mix(c, PALETTE.snow, smooth(104, 132, h) * (1 - rockiness * 0.45));
  // Warm the whole island toward the setting sun.
  const warm = 0.05 + 0.05 * patch;
  return [Math.min(1, c[0] + warm), c[1] + warm * 0.35, Math.max(0, c[2] - warm * 0.5)];
}

/**
 * Deterministic scatter points (trees, houses) in a square around a
 * centre, from a hashed grid so the forest never swims between frames.
 * kind: 'tree' | 'house'. Returns [{x, z, h, scale, turn}].
 */
export function scatterPoints(cx, cz, radius, cell, kind) {
  const out = [];
  const x0 = Math.floor((cx - radius) / cell), x1 = Math.ceil((cx + radius) / cell);
  const z0 = Math.floor((cz - radius) / cell), z1 = Math.ceil((cz + radius) / cell);
  for (let ix = x0; ix <= x1; ix++) {
    for (let iz = z0; iz <= z1; iz++) {
      const r = hash2(ix * 7 + (kind === 'house' ? 991 : 13), iz * 11 + 5);
      if (kind === 'tree' && r > 0.42) continue;
      if (kind === 'house' && r > 0.095) continue;
      const x = (ix + hash2(ix, iz * 3)) * cell;
      const z = (iz + hash2(ix * 5, iz)) * cell;
      if (onRunway(x, z, 150)) continue;
      const h = terrainHeight(x, z);
      if (kind === 'tree' && (h < 3.5 || h > 66)) continue;
      if (kind === 'house' && (h < 4 || h > 34)) continue;
      if (terrainSlope(x, z) > (kind === 'tree' ? 0.85 : 0.4)) continue;
      out.push({ x, z, h, scale: 0.75 + r * 0.9, turn: r * Math.PI * 2 });
    }
  }
  return out;
}

// Fixed landmarks the missions point at.
export const LIGHTHOUSE = { x: -900, z: 2350 };
export const VILLAGE = { x: 2350, z: 350 };
export const HARBOUR = { x: 1500, z: -1750 };
