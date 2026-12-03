// SOIL TEXTURES: Gemini's twelve Bihar / Ganga-plain soils (khadar, bhangar, ploughed, paddy mud, tal clay, waterline silt, ghat path, river-cut bank, dry sand, damp sand, flood mud, pebble bed).
// The recipes (SOILS) and the generator are Gemini's, kept as they came (bihar_soils_preview_fixed.html), only: the canvases are plain pixel buffers (no DOM, so it also runs in node and in a worker),
// the texture size is a variable (256 by default, 512 as designed) and the result is packed for the ground shader (packSoil).
function mkCanvas() { const c = { width: 0, height: 0, _d: null, getContext() { return { createImageData: (w, h) => { c._d = new Uint8ClampedArray(w * h * 4); return { data: c._d }; }, putImageData() {} }; } }; return c; }
'use strict';
export const SOILS = {
  khadar: {
    name: '1. Khadar Alluvium',
    shortName: '1 Khadar',
    group: 'farm',
    colour: { dry: '#aba08e', wet: '#6b6052' },
    roughness: { dry: 0.93, wet: 0.42 },
    grain: { size: 1.05, contrast: 0.40 },
    crack: 0.05,
    pebbles: 0.0,
    ripple: 0.0,
    glitter: 0.85,
    defaultMoisture: 0.16,
    furrow: 0.0,
    clods: 0.44,
    kankar: 0.0,
    footprints: 0.0,
    curl: 0.0,
    crackScale: 8.0,
    pebbleSize: 0.4,
    compaction: 0.12,
    strataMix: 0.36,
    layerNoise: 0.35,
    seed: 101,
    layers: [
      { depthCm: 16, colour: '#a69b89' },
      { depthCm: 18, colour: '#958978' },
      { depthCm: 14, colour: '#b2a796' },
      { depthCm: 12, colour: '#847868' }
    ]
  },

  bhangar: {
    name: '2. Bhangar Alluvium',
    shortName: '2 Bhangar',
    group: 'farm',
    colour: { dry: '#8f7a5d', wet: '#544431' },
    roughness: { dry: 0.89, wet: 0.36 },
    grain: { size: 1.20, contrast: 0.50 },
    crack: 0.24,
    pebbles: 0.03,
    ripple: 0.0,
    glitter: 0.12,
    defaultMoisture: 0.20,
    furrow: 0.0,
    clods: 0.36,
    kankar: 0.88,
    footprints: 0.0,
    curl: 0.0,
    crackScale: 7.5,
    pebbleSize: 0.35,
    compaction: 0.34,
    strataMix: 0.28,
    layerNoise: 0.42,
    seed: 202,
    layers: [
      { depthCm: 15, colour: '#8b775b' },
      { depthCm: 17, colour: '#79664c' },
      { depthCm: 16, colour: '#8e8068' },
      { depthCm: 12, colour: '#6d5c46' }
    ]
  },

  ploughed: {
    name: '3. Freshly Ploughed Field',
    shortName: '3 Ploughed',
    group: 'farm',
    colour: { dry: '#867560', wet: '#4c3e30' },
    roughness: { dry: 0.95, wet: 0.44 },
    grain: { size: 1.38, contrast: 0.64 },
    crack: 0.06,
    pebbles: 0.02,
    ripple: 0.0,
    glitter: 0.22,
    defaultMoisture: 0.26,
    furrow: 0.96,
    clods: 0.95,
    kankar: 0.08,
    footprints: 0.0,
    curl: 0.0,
    crackScale: 9.0,
    pebbleSize: 0.35,
    compaction: 0.0,
    strataMix: 0.22,
    layerNoise: 0.48,
    seed: 303,
    layers: [
      { depthCm: 20, colour: '#7e6e5a' },
      { depthCm: 10, colour: '#695b49' },
      { depthCm: 16, colour: '#847663' },
      { depthCm: 14, colour: '#756857' }
    ]
  },

  paddy: {
    name: '4. Paddy Puddled Mud',
    shortName: '4 Paddy Mud',
    group: 'farm',
    colour: { dry: '#8f887b', wet: '#565047' },
    roughness: { dry: 0.85, wet: 0.26 },
    grain: { size: 0.65, contrast: 0.24 },
    crack: 0.42,
    pebbles: 0.0,
    ripple: 0.14,
    glitter: 0.14,
    defaultMoisture: 0.86,
    furrow: 0.0,
    clods: 0.05,
    kankar: 0.02,
    footprints: 0.20,
    curl: 0.14,
    crackScale: 8.5,
    pebbleSize: 0.3,
    compaction: 0.84,
    strataMix: 0.30,
    layerNoise: 0.30,
    seed: 404,
    layers: [
      { depthCm: 15, colour: '#665f55' },
      { depthCm: 12, colour: '#524c44' },
      { depthCm: 18, colour: '#736a5c' },
      { depthCm: 15, colour: '#827664' }
    ]
  },

  tal_clay: {
    name: '5. Tal / Chaur Black Clay',
    shortName: '5 Tal Clay',
    group: 'farm',
    colour: { dry: '#534e47', wet: '#2a2723' },
    roughness: { dry: 0.86, wet: 0.25 },
    grain: { size: 0.82, contrast: 0.36 },
    crack: 0.98,
    pebbles: 0.0,
    ripple: 0.0,
    glitter: 0.06,
    defaultMoisture: 0.10,
    furrow: 0.0,
    clods: 0.22,
    kankar: 0.12,
    footprints: 0.0,
    curl: 0.28,
    crackScale: 5.5,
    pebbleSize: 0.3,
    compaction: 0.56,
    strataMix: 0.20,
    layerNoise: 0.44,
    seed: 505,
    layers: [
      { depthCm: 22, colour: '#4b4640' },
      { depthCm: 18, colour: '#3d3934' },
      { depthCm: 20, colour: '#60584d' }
    ]
  },

  waterline_mud: {
    name: '6. Wet Silt Mud (Waterline)',
    shortName: '6 Waterline',
    group: 'ghat',
    colour: { dry: '#918778', wet: '#554e44' },
    roughness: { dry: 0.86, wet: 0.24 },
    grain: { size: 0.78, contrast: 0.30 },
    crack: 0.20,
    pebbles: 0.04,
    ripple: 0.08,
    glitter: 0.40,
    defaultMoisture: 0.82,
    furrow: 0.0,
    clods: 0.14,
    kankar: 0.03,
    footprints: 0.96,
    curl: 0.08,
    crackScale: 9.0,
    pebbleSize: 0.4,
    compaction: 0.38,
    strataMix: 0.46,
    layerNoise: 0.36,
    seed: 606,
    layers: [
      { depthCm: 14, colour: '#676055' },
      { depthCm: 14, colour: '#83796b' },
      { depthCm: 16, colour: '#6b6357' },
      { depthCm: 16, colour: '#8e8372' }
    ]
  },

  ghat_path: {
    name: '7. Packed Earthen Ghat Path',
    shortName: '7 Ghat Path',
    group: 'ghat',
    colour: { dry: '#9d8c74', wet: '#635542' },
    roughness: { dry: 0.90, wet: 0.46 },
    grain: { size: 1.18, contrast: 0.48 },
    crack: 0.18,
    pebbles: 0.38,
    ripple: 0.0,
    glitter: 0.20,
    defaultMoisture: 0.14,
    furrow: 0.0,
    clods: 0.10,
    kankar: 0.66,
    footprints: 0.14,
    curl: 0.0,
    crackScale: 8.5,
    pebbleSize: 0.34,
    compaction: 0.92,
    strataMix: 0.28,
    layerNoise: 0.28,
    seed: 707,
    layers: [
      { depthCm: 10, colour: '#9d8c74' },
      { depthCm: 18, colour: '#897861' },
      { depthCm: 16, colour: '#796954' },
      { depthCm: 16, colour: '#90816a' }
    ]
  },

  river_bank: {
    name: '8. River-Cut Bank Face',
    shortName: '8 River Bank',
    group: 'ghat',
    colour: { dry: '#9f917c', wet: '#645848' },
    roughness: { dry: 0.92, wet: 0.42 },
    grain: { size: 1.08, contrast: 0.52 },
    crack: 0.18,
    pebbles: 0.03,
    ripple: 0.12,
    glitter: 0.58,
    defaultMoisture: 0.22,
    furrow: 0.0,
    clods: 0.26,
    kankar: 0.10,
    footprints: 0.0,
    curl: 0.0,
    crackScale: 8.5,
    pebbleSize: 0.4,
    compaction: 0.44,
    strataMix: 0.96,
    layerNoise: 0.18,
    seed: 808,
    layers: [
      { depthCm: 14, colour: '#9b8d79' },
      { depthCm: 13, colour: '#c4b8a1' },
      { depthCm: 17, colour: '#6a5f53' },
      { depthCm: 16, colour: '#b0a088' }
    ]
  },

  dry_sand: {
    name: '9. Dry River Sand',
    shortName: '9 Dry Sand',
    group: 'river',
    colour: { dry: '#c0b6a3', wet: '#7e7463' },
    roughness: { dry: 0.94, wet: 0.40 },
    grain: { size: 1.88, contrast: 0.56 },
    crack: 0.0,
    pebbles: 0.02,
    ripple: 0.96,
    glitter: 0.90,
    defaultMoisture: 0.04,
    furrow: 0.0,
    clods: 0.0,
    kankar: 0.0,
    footprints: 0.0,
    curl: 0.0,
    crackScale: 8.0,
    pebbleSize: 0.35,
    compaction: 0.05,
    strataMix: 0.56,
    layerNoise: 0.22,
    seed: 909,
    layers: [
      { depthCm: 18, colour: '#c2b8a5' },
      { depthCm: 14, colour: '#aea390' },
      { depthCm: 14, colour: '#968b79' },
      { depthCm: 14, colour: '#b4aa97' }
    ]
  },

  damp_sand: {
    name: '10. Damp River Sand',
    shortName: '10 Damp Sand',
    group: 'river',
    colour: { dry: '#b6ab98', wet: '#6e6455' },
    roughness: { dry: 0.91, wet: 0.33 },
    grain: { size: 1.75, contrast: 0.50 },
    crack: 0.0,
    pebbles: 0.05,
    ripple: 0.58,
    glitter: 0.64,
    defaultMoisture: 0.74,
    furrow: 0.0,
    clods: 0.0,
    kankar: 0.0,
    footprints: 0.14,
    curl: 0.0,
    crackScale: 8.0,
    pebbleSize: 0.4,
    compaction: 0.42,
    strataMix: 0.50,
    layerNoise: 0.24,
    seed: 1010,
    layers: [
      { depthCm: 16, colour: '#998e7c' },
      { depthCm: 16, colour: '#897f6e' },
      { depthCm: 14, colour: '#a09582' },
      { depthCm: 14, colour: '#7c7262' }
    ]
  },

  flood_mud: {
    name: '11. Drying Flood Mud',
    shortName: '11 Flood Mud',
    group: 'river',
    colour: { dry: '#8f8474', wet: '#50483e' },
    roughness: { dry: 0.85, wet: 0.26 },
    grain: { size: 0.74, contrast: 0.32 },
    crack: 0.96,
    pebbles: 0.0,
    ripple: 0.05,
    glitter: 0.30,
    defaultMoisture: 0.12,
    furrow: 0.0,
    clods: 0.08,
    kankar: 0.0,
    footprints: 0.0,
    curl: 0.98,
    crackScale: 8.8,
    pebbleSize: 0.35,
    compaction: 0.66,
    strataMix: 0.58,
    layerNoise: 0.24,
    seed: 1111,
    layers: [
      { depthCm: 9, colour: '#8e8373' },
      { depthCm: 16, colour: '#6f665a' },
      { depthCm: 18, colour: '#9e9380' },
      { depthCm: 17, colour: '#796f61' }
    ]
  },

  pebble_bed: {
    name: '12. Pebble-Sand Riverbed',
    shortName: '12 Pebble Bed',
    group: 'river',
    colour: { dry: '#a79d8c', wet: '#696053' },
    roughness: { dry: 0.89, wet: 0.32 },
    grain: { size: 2.0, contrast: 0.58 },
    crack: 0.0,
    pebbles: 0.95,
    ripple: 0.24,
    glitter: 0.45,
    defaultMoisture: 0.30,
    furrow: 0.0,
    clods: 0.0,
    kankar: 0.0,
    footprints: 0.0,
    curl: 0.0,
    crackScale: 8.0,
    pebbleSize: 0.92,
    compaction: 0.28,
    strataMix: 0.60,
    layerNoise: 0.30,
    seed: 1212,
    layers: [
      { depthCm: 18, colour: '#a09685' },
      { depthCm: 16, colour: '#8d8373' },
      { depthCm: 14, colour: '#a99e8b' },
      { depthCm: 12, colour: '#7b7264' }
    ]
  }
};

// ============================================================================
// UTILITY MATH & DETERMINISTIC PROCEDURAL NOISE (PERIODIC / TILEABLE)
// ============================================================================
let TEX_SIZE = 256;
export function setTexSize(n) { TEX_SIZE = n; }

function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2i(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function makeRng(seed) {
  let s = seed | 0;
  return function() {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function valueNoise2D(u, v, period, seed) {
  const fx = u * period;
  const fy = v * period;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;

  const n00 = hash2i(x0, y0, seed);
  const n10 = hash2i(x1, y0, seed);
  const n01 = hash2i(x0, y1, seed);
  const n11 = hash2i(x1, y1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbm2D(u, v, basePeriod, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise2D(u, v, p, seed + o * 37) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function createWorleyGrid(cells, seed, jitter) {
  const n = Math.max(2, Math.round(cells));
  const px = new Float32Array(n * n);
  const py = new Float32Array(n * n);
  const val = new Float32Array(n * n);
  const j = jitter === undefined ? 0.84 : jitter;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const idx = y * n + x;
      px[idx] = x + 0.5 + (hash2i(x, y, seed) - 0.5) * j;
      py[idx] = y + 0.5 + (hash2i(x, y, seed + 19) - 0.5) * j;
      val[idx] = hash2i(x, y, seed + 53);
    }
  }
  return { n, px, py, val };
}

function sampleWorley(grid, u, v, out) {
  const n = grid.n;
  const gx = ((u % 1) + 1) % 1 * n;
  const gy = ((v % 1) + 1) % 1 * n;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let d1 = 99, d2 = 99;
  let id1 = 0;

  for (let oy = -1; oy <= 1; oy++) {
    let ny = cy + oy;
    let wy = 0;
    if (ny < 0) { ny += n; wy = -n; }
    else if (ny >= n) { ny -= n; wy = n; }
    const row = ny * n;
    for (let ox = -1; ox <= 1; ox++) {
      let nx = cx + ox;
      let wx = 0;
      if (nx < 0) { nx += n; wx = -n; }
      else if (nx >= n) { nx -= n; wx = n; }
      const idx = row + nx;
      const dx = (grid.px[idx] + wx) - gx;
      const dy = (grid.py[idx] + wy) - gy;
      const d = dx * dx + dy * dy;
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id1 = idx;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  const r1 = Math.sqrt(d1);
  const r2 = Math.sqrt(d2);
  out[0] = r1;
  out[1] = r2 - r1;
  out[2] = grid.val[id1];
}

// ============================================================================
// PROCEDURAL 512x512 SOIL TEXTURE GENERATOR (ALL CANVASES 100% OPAQUE A=255!)
// ============================================================================
const PEBBLE_PALETTE = [
  [148, 142, 132],
  [124, 118, 110],
  [164, 154, 138],
  [96, 94, 90],
  [136, 119, 102],
  [112, 106, 98],
  [154, 150, 142]
];

function stampFootprints(colR, colG, colB, heightBuf, roughBuf, intensity, seed) {
  if (intensity <= 0.01) return;
  const rng = makeRng(seed + 777);
  const count = Math.round(6 + intensity * 12);
  const S = TEX_SIZE;

  for (let i = 0; i < count; i++) {
    const cx = rng() * S;
    const cy = rng() * S;
    const ang = rng() * Math.PI * 2;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const scale = 0.72 + rng() * 0.42;
    const depth = (0.45 + rng() * 0.55) * intensity;
    const len = 54 * scale;
    const wid = 24 * scale;
    const rad = Math.ceil(len * 1.45);

    for (let dy = -rad; dy <= rad; dy++) {
      const py = ((Math.round(cy) + dy) % S + S) % S;
      const row = py * S;
      for (let dx = -rad; dx <= rad; dx++) {
        const lx = (dx * ca + dy * sa) / len;
        const ly = (-dx * sa + dy * ca) / wid;
        const pinch = 1.0 - 0.16 * Math.exp(-((lx + 0.08) * (lx + 0.08)) * 10.0);
        const ny = ly / pinch;
        const r2 = lx * lx + ny * ny;
        if (r2 > 2.2) continue;

        const r = Math.sqrt(r2);
        const px = ((Math.round(cx) + dx) % S + S) % S;
        const idx = row + px;

        if (r < 1.0) {
          const bowl = Math.pow(1.0 - r * r, 0.75);
          heightBuf[idx] -= bowl * depth * 0.36;
          roughBuf[idx] = clamp(roughBuf[idx] - bowl * depth * 0.24, 0.05, 1.0);
          // Pressed wet silt inside print is slightly darker
          const shade = 1.0 - bowl * depth * 0.14;
          colR[idx] *= shade;
          colG[idx] *= shade;
          colB[idx] *= shade;
        }
        const rim = Math.exp(-((r - 1.08) * (r - 1.08)) * 16.0);
        heightBuf[idx] += rim * depth * 0.14;
      }
    }
  }
}

function stampPebbles(colR, colG, colB, heightBuf, roughBuf, amount, sizeScale, seed, isSide) {
  if (amount <= 0.01) return;
  const rng = makeRng(seed + (isSide ? 931 : 419));
  const S = TEX_SIZE;
  const passes = [
    { count: Math.round(amount * (isSide ? 45 : 75)), rMin: 12, rMax: 27 },
    { count: Math.round(amount * (isSide ? 85 : 150)), rMin: 6, rMax: 13 },
    { count: Math.round(amount * (isSide ? 110 : 190)), rMin: 2.5, rMax: 6.5 }
  ];

  for (let p = 0; p < passes.length; p++) {
    const pass = passes[p];
    const sz = lerp(0.42, 1.15, sizeScale);
    for (let i = 0; i < pass.count; i++) {
      const cx = rng() * S;
      const cy = rng() * S;
      const rx = (pass.rMin + rng() * (pass.rMax - pass.rMin)) * sz;
      const ry = rx * (0.58 + rng() * 0.36);
      const ang = isSide ? (rng() - 0.5) * 0.55 : rng() * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const pal = PEBBLE_PALETTE[Math.floor(rng() * PEBBLE_PALETTE.length)];
      const shade = 0.86 + rng() * 0.26;
      const pr = clamp(pal[0] * shade, 40, 220);
      const pg = clamp(pal[1] * shade, 38, 215);
      const pb = clamp(pal[2] * shade, 36, 208);
      const protrude = (0.38 + rng() * 0.62) * (0.45 + 0.55 * sizeScale);
      const stoneRough = 0.40 + rng() * 0.24;
      const bound = Math.ceil(Math.max(rx, ry) + 2);

      for (let dy = -bound; dy <= bound; dy++) {
        const pyRaw = Math.round(cy) + dy;
        if (isSide && (pyRaw < 0 || pyRaw >= S)) continue;
        const py = ((pyRaw % S) + S) % S;
        const row = py * S;
        for (let dx = -bound; dx <= bound; dx++) {
          const lx = (dx * ca + dy * sa) / rx;
          const ly = (-dx * sa + dy * ca) / ry;
          const r2 = lx * lx + ly * ly;
          if (r2 >= 1.0) continue;

          const px = ((Math.round(cx) + dx) % S + S) % S;
          const idx = row + px;

          const dome = Math.pow(1.0 - r2, 0.58);
          const hNew = dome * protrude * 0.34;
          const edgeBlend = smoothstep(1.0, 0.72, Math.sqrt(r2));

          const hCur = heightBuf[idx];
          const lift = hNew - Math.max(0, (hCur - 0.45) * 0.5);
          if (lift > 0.01) {
            const blend = clamp(edgeBlend * (0.76 + 0.24 * dome), 0, 1);
            const micro = (hash2i(px, py, seed + i) - 0.5) * 14;
            const rimAO = 0.82 + 0.18 * smoothstep(0.0, 0.45, dome);
            colR[idx] = lerp(colR[idx], (pr + micro) * rimAO, blend);
            colG[idx] = lerp(colG[idx], (pg + micro) * rimAO, blend);
            colB[idx] = lerp(colB[idx], (pb + micro) * rimAO, blend);
            heightBuf[idx] = Math.max(hCur, hCur * 0.55 + 0.22 + hNew);
            roughBuf[idx] = lerp(roughBuf[idx], stoneRough, blend);
          }
        }
      }
    }
  }
}

function stampKankar(colR, colG, colB, heightBuf, roughBuf, amount, seed, isSide) {
  if (amount <= 0.01) return;
  const rng = makeRng(seed + (isSide ? 1551 : 613));
  const S = TEX_SIZE;
  const count = Math.round(amount * (isSide ? 135 : 145));

  for (let i = 0; i < count; i++) {
    const cx = rng() * S;
    const cy = isSide ? (0.14 + rng() * 0.82) * S : rng() * S;
    const rx = 2.4 + rng() * 6.5;
    const ry = rx * (0.62 + rng() * 0.45);
    const ang = rng() * Math.PI * 2;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const bright = 0.86 + rng() * 0.16;
    const kr = 212 * bright, kg = 204 * bright, kb = 186 * bright;
    const bound = Math.ceil(Math.max(rx, ry) + 3);

    for (let dy = -bound; dy <= bound; dy++) {
      const pyRaw = Math.round(cy) + dy;
      if (isSide && (pyRaw < 0 || pyRaw >= S)) continue;
      const py = ((pyRaw % S) + S) % S;
      const row = py * S;
      for (let dx = -bound; dx <= bound; dx++) {
        const nWarp = (hash2i(dx + i * 7, dy - i * 3, seed + 17) - 0.5) * 0.24;
        const lx = (dx * ca + dy * sa) / rx;
        const ly = (-dx * sa + dy * ca) / ry;
        const r2 = lx * lx + ly * ly + nWarp;
        if (r2 >= 1.0) continue;

        const px = ((Math.round(cx) + dx) % S + S) % S;
        const idx = row + px;
        const dome = Math.pow(Math.max(0, 1.0 - r2), 0.65);
        const blend = smoothstep(0.0, 0.44, dome) * 0.84;
        const dusty = (hash2i(px, py, seed + 99) - 0.5) * 16;

        colR[idx] = lerp(colR[idx], kr + dusty, blend);
        colG[idx] = lerp(colG[idx], kg + dusty, blend);
        colB[idx] = lerp(colB[idx], kb + dusty, blend);
        heightBuf[idx] += dome * 0.14;
        roughBuf[idx] = lerp(roughBuf[idx], 0.94, blend);
      }
    }
  }
}

function buildNormalCanvasFromHeight(heightBuf, normalStrength, wrapY) {
  const S = TEX_SIZE;
  const c = mkCanvas();
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;

  for (let y = 0; y < S; y++) {
    const ym = wrapY ? ((y - 1 + S) % S) : Math.max(0, y - 1);
    const yp = wrapY ? ((y + 1) % S) : Math.min(S - 1, y + 1);
    const row = y * S;
    const rowM = ym * S;
    const rowP = yp * S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S;
      const xp = (x + 1) % S;

      const tl = heightBuf[rowM + xm], t = heightBuf[rowM + x], tr = heightBuf[rowM + xp];
      const l  = heightBuf[row  + xm], r = heightBuf[row  + xp];
      const bl = heightBuf[rowP + xm], b = heightBuf[rowP + x], br = heightBuf[rowP + xp];

      const gx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const gy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -gx * normalStrength;
      let ny = -gy * normalStrength;
      let nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen; ny *= invLen; nz *= invLen;

      const o = (row + x) * 4;
      d[o]     = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
      d[o + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
      d[o + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
      d[o + 3] = 255; // ALWAYS 255 so Canvas2D never premultiplies normals!
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function generateSoilTextures(soil) {
  const S = TEX_SIZE;
  const N = S * S;
  const seed = soil.seed || 100;
  const baseDry = hexToRgb(soil.colour.dry);

  // ---------------- TOP SURFACE (512x512, TILEABLE) ----------------
  const topR = new Float32Array(N);
  const topG = new Float32Array(N);
  const topB = new Float32Array(N);
  const topH = new Float32Array(N);
  const topRough = new Float32Array(N);
  const topCrackField = new Float32Array(N); // 0.55..1.0 = fissure core, 0..0.55 = curled rim ramp
  const topCrackCore = new Float32Array(N);  // for vertex displacement
  const topCurlVal = new Float32Array(N);    // for vertex displacement

  const crackGrid1 = soil.crack > 0.01 ? createWorleyGrid(soil.crackScale || 7.5, seed + 31, 0.88) : null;
  const crackGrid2 = soil.crack > 0.35 ? createWorleyGrid((soil.crackScale || 7.5) * 2.1, seed + 89, 0.85) : null;
  const clodGrid1  = soil.clods > 0.05 ? createWorleyGrid(14, seed + 141, 0.92) : null;
  const clodGrid2  = soil.clods > 0.25 ? createWorleyGrid(30, seed + 193, 0.90) : null;
  const wOut = [0, 0, 0];

  const grainScale = Math.max(1, Math.round(32 * soil.grain.size));
  const fineScale  = Math.min(256, Math.max(64, Math.round(96 * soil.grain.size)));
  const gContrast  = soil.grain.contrast;

  for (let y = 0; y < S; y++) {
    const v = y / S;
    const row = y * S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const idx = row + x;

      const nMacro = fbm2D(u, v, 4, 3, seed + 1);
      const nMid   = fbm2D(u, v, 12, 2, seed + 17);
      const nGrain = valueNoise2D(u, v, grainScale, seed + 43);
      const nFine  = valueNoise2D(u, v, fineScale, seed + 71);
      const nSalt  = hash2i(x, y, seed + 113);

      let h = 0.50;
      h += (nMacro - 0.5) * (0.14 - soil.compaction * 0.09);
      h += (nMid - 0.5) * (0.09 - soil.compaction * 0.06);
      h += (nGrain - 0.5) * 0.055 * gContrast;
      h += (nFine - 0.5) * 0.032 * gContrast;

      let rippleShade = 0;
      if (soil.ripple > 0.01) {
        const warp = (nMacro - 0.5) * 0.85 + (nMid - 0.5) * 0.22;
        const phase = (v * 8.0 + u * 1.0 + warp) * Math.PI * 2.0;
        const rip = Math.sin(phase) * 0.68 + Math.sin(phase * 2.0 - 0.85) * 0.24;
        h += rip * 0.145 * soil.ripple;
        rippleShade = rip * 0.065 * soil.ripple;
      }

      let furrowShade = 0;
      if (soil.furrow > 0.01) {
        const fwarp = (nMacro - 0.5) * 0.36;
        const fphase = (u * 4.0 + fwarp) * Math.PI * 2.0;
        const ridge = Math.sin(fphase) * 0.72 + Math.cos(fphase * 2.0 + 0.4) * 0.18;
        h += ridge * 0.28 * soil.furrow;
        furrowShade = ridge * 0.10 * soil.furrow;
      }

      let clodAO = 1.0;
      if (clodGrid1) {
        const wu = u + (nMid - 0.5) * 0.035;
        const wv = v + (nMacro - 0.5) * 0.035;
        sampleWorley(clodGrid1, wu, wv, wOut);
        const c1 = Math.max(0, 1.0 - wOut[0] * 1.35);
        const edge1 = smoothstep(0.0, 0.26, wOut[1]);
        let clodH = (c1 * 0.65 + edge1 * 0.35) * (0.65 + 0.7 * wOut[2]);
        if (clodGrid2) {
          sampleWorley(clodGrid2, u + 0.13, v + 0.27, wOut);
          const c2 = Math.max(0, 1.0 - wOut[0] * 1.3);
          clodH = clodH * 0.65 + c2 * 0.55;
        }
        h += (clodH - 0.42) * 0.24 * soil.clods;
        clodAO = 1.0 - (1.0 - edge1) * 0.24 * soil.clods;
      }

      // Unified crack + curled-flake field stored in opaque G channel:
      // 1.0..0.55 = crack fissure core; 0.55..0.0 = outer polygon rim (curls up when soil.curl > 0)
      let cField = 0;
      let cCore = 0;
      let cCurl = 0;
      if (crackGrid1) {
        const cwU = u + (nMid - 0.5) * 0.048 + (nGrain - 0.5) * 0.008;
        const cwV = v + (nMacro - 0.5) * 0.048 + (nFine - 0.5) * 0.008;
        sampleWorley(crackGrid1, cwU, cwV, wOut);
        const ed1 = wOut[1];
        const wCore = 0.042 + soil.crack * 0.098;
        const wRim = wCore * 3.8;

        if (ed1 < wCore) {
          cField = 0.55 + 0.45 * (1.0 - ed1 / wCore);
          cCore = 1.0 - ed1 / wCore;
        } else if (ed1 < wRim) {
          cField = 0.55 * (1.0 - (ed1 - wCore) / (wRim - wCore));
        }

        if (crackGrid2) {
          sampleWorley(crackGrid2, cwU + 0.17, cwV + 0.31, wOut);
          const ed2 = wOut[1];
          const wCore2 = wCore * 0.52;
          if (ed2 < wCore2) {
            const c2 = 0.55 + 0.35 * (1.0 - ed2 / wCore2);
            if (c2 > cField) cField = c2;
            cCore = Math.max(cCore, (1.0 - ed2 / wCore2) * 0.65);
          }
        }

        if (soil.curl > 0.01) {
          const rimBand = smoothstep(wCore * 0.7, wCore * 1.5, ed1) *
                          (1.0 - smoothstep(wCore * 1.5, wRim, ed1));
          cCurl = rimBand * soil.curl * (0.75 + 0.4 * nMid);
        }
      }

      let compactShade = 0;
      if (soil.compaction > 0.35) {
        const track = Math.sin((u * 2.0 + (nMacro - 0.5) * 0.12) * Math.PI * 2.0) * 0.5 + 0.5;
        compactShade = (track - 0.5) * 0.045 * soil.compaction;
      }

      const mottling = (nMacro - 0.5) * 0.16 + (nMid - 0.5) * 0.12;
      const grit = ((nGrain - 0.5) * 0.15 + (nFine - 0.5) * 0.11 + (nSalt - 0.5) * 0.13) * gContrast;
      const tone = (1.0 + mottling + grit + rippleShade + furrowShade + compactShade) * clodAO;

      const darkSpeck = nSalt < 0.055 * gContrast ? 0.72 : 1.0;
      const paleSpeck = nSalt > (1.0 - 0.05 * gContrast) ? 1.15 : 1.0;
      const speck = darkSpeck * paleSpeck;

      topR[idx] = clamp(baseDry[0] * tone * speck + (nMacro - 0.5) * 8, 14, 240);
      topG[idx] = clamp(baseDry[1] * tone * speck + (nMid - 0.5) * 5, 13, 236);
      topB[idx] = clamp(baseDry[2] * tone * speck - (nMacro - 0.5) * 5, 12, 230);

      topH[idx] = h;
      topRough[idx] = clamp(0.5 + (nMid - 0.5) * 0.36 + (nFine - 0.5) * 0.26 - soil.compaction * 0.12, 0.08, 0.98);
      topCrackField[idx] = cField;
      topCrackCore[idx] = cCore;
      topCurlVal[idx] = cCurl;
    }
  }

  stampFootprints(topR, topG, topB, topH, topRough, soil.footprints, seed);
  stampKankar(topR, topG, topB, topH, topRough, soil.kankar, seed, false);
  stampPebbles(topR, topG, topB, topH, topRough, soil.pebbles, soil.pebbleSize, seed, false);

  const topColCanvas = mkCanvas();
  topColCanvas.width = S; topColCanvas.height = S;
  const topColCtx = topColCanvas.getContext('2d');
  const topColImg = topColCtx.createImageData(S, S);
  const tcd = topColImg.data;

  const topRoughCanvas = mkCanvas();
  topRoughCanvas.width = S; topRoughCanvas.height = S;
  const topRoughCtx = topRoughCanvas.getContext('2d');
  const topRoughImg = topRoughCtx.createImageData(S, S);
  const trd = topRoughImg.data;

  for (let i = 0; i < N; i++) {
    const o = i * 4;
    tcd[o]     = clamp(Math.round(topR[i]), 0, 255);
    tcd[o + 1] = clamp(Math.round(topG[i]), 0, 255);
    tcd[o + 2] = clamp(Math.round(topB[i]), 0, 255);
    tcd[o + 3] = 255; // ALWAYS opaque!

    trd[o]     = clamp(Math.round(clamp(topRough[i], 0, 1) * 255), 0, 255);
    trd[o + 1] = clamp(Math.round(clamp(topCrackField[i], 0, 1) * 255), 0, 255);
    trd[o + 2] = clamp(Math.round(clamp(topH[i], 0, 1) * 255), 0, 255);
    trd[o + 3] = 255; // ALWAYS opaque!
  }
  topColCtx.putImageData(topColImg, 0, 0);
  topRoughCtx.putImageData(topRoughImg, 0, 0);

  const topNormStrength = 3.4 + soil.furrow * 2.2 + soil.clods * 1.9 + soil.pebbles * 1.7 + soil.footprints * 1.6;
  const topNormCanvas = buildNormalCanvasFromHeight(topH, topNormStrength, true);

  // ---------------- CUT SIDE PROFILE (512x512, STRATIFIED LAYERS) ----------------
  const sideR = new Float32Array(N);
  const sideG = new Float32Array(N);
  const sideB = new Float32Array(N);
  const sideH = new Float32Array(N);
  const sideRough = new Float32Array(N);
  const sideCrackField = new Float32Array(N);

  let totalDepth = 0;
  for (let i = 0; i < soil.layers.length; i++) totalDepth += soil.layers[i].depthCm;
  const layerBounds = [];
  let acc = 0;
  for (let i = 0; i < soil.layers.length; i++) {
    acc += soil.layers[i].depthCm;
    layerBounds.push({
      end: acc / totalDepth,
      rgb: hexToRgb(soil.layers[i].colour)
    });
  }

  const sideCrackCols = soil.crack > 0.12 ? Math.max(4, Math.round((soil.crackScale || 7.5) * 0.9)) : 0;
  const strataStrength = soil.strataMix || 0.35;
  const layerWaveAmp = 0.048 * (soil.layerNoise || 0.3);

  for (let y = 0; y < S; y++) {
    const v = y / (S - 1);
    const row = y * S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const idx = row + x;

      const nMacro = fbm2D(u, v, 4, 3, seed + 311);
      const nMid   = fbm2D(u, v, 14, 2, seed + 353);
      const nGrain = valueNoise2D(u, v, grainScale, seed + 389);
      const nFine  = valueNoise2D(u, v, fineScale, seed + 421);
      const nSalt  = hash2i(x, y, seed + 467);

      const wave = (valueNoise2D(u, 0.25, 3, seed + 521) - 0.5) * layerWaveAmp +
                   (valueNoise2D(u, v * 0.5, 8, seed + 547) - 0.5) * layerWaveAmp * 0.45;
      const d = clamp(v + wave, 0, 0.9999);

      let li = 0;
      while (li < layerBounds.length - 1 && d > layerBounds[li].end) li++;
      let lr = layerBounds[li].rgb[0];
      let lg = layerBounds[li].rgb[1];
      let lb = layerBounds[li].rgb[2];

      const transBand = lerp(0.055, 0.012, strataStrength);
      if (li < layerBounds.length - 1) {
        const distToNext = layerBounds[li].end - d;
        if (distToNext < transBand) {
          const t = smoothstep(transBand, 0.0, distToNext) * 0.5;
          lr = lerp(lr, layerBounds[li + 1].rgb[0], t);
          lg = lerp(lg, layerBounds[li + 1].rgb[1], t);
          lb = lerp(lb, layerBounds[li + 1].rgb[2], t);
        }
      }
      if (li > 0) {
        const distFromPrev = d - layerBounds[li - 1].end;
        if (distFromPrev < transBand) {
          const t = smoothstep(transBand, 0.0, distFromPrev) * 0.5;
          lr = lerp(lr, layerBounds[li - 1].rgb[0], t);
          lg = lerp(lg, layerBounds[li - 1].rgb[1], t);
          lb = lerp(lb, layerBounds[li - 1].rgb[2], t);
        }
      }

      const lamNoise = valueNoise2D(u * 0.3, v * 2.4 + wave * 1.4, 16, seed + 601);
      const lamBand = (Math.sin((v * 26.0 + wave * 20.0 + lamNoise * 1.8) * Math.PI) * 0.5 + 0.5);
      const lamShade = (lamBand - 0.5) * 0.17 * strataStrength;
      const vertStreak = (valueNoise2D(u, v * 0.18, 22, seed + 641) - 0.5) * 0.08;

      const depthTone = 1.0 - v * 0.08;
      const mottling = (nMacro - 0.5) * 0.14 + (nMid - 0.5) * 0.10;
      const grit = ((nGrain - 0.5) * 0.15 + (nFine - 0.5) * 0.11 + (nSalt - 0.5) * 0.12) * gContrast;
      const tone = (1.0 + mottling + grit + lamShade + vertStreak) * depthTone;

      sideR[idx] = clamp(lr * tone, 14, 240);
      sideG[idx] = clamp(lg * tone, 13, 236);
      sideB[idx] = clamp(lb * tone, 12, 230);

      let sh = 0.50;
      sh += (lamBand - 0.5) * 0.16 * strataStrength;
      sh += (nMacro - 0.5) * 0.12 + (nMid - 0.5) * 0.09 + (nGrain - 0.5) * 0.06;
      sh += vertStreak * 0.25;
      sideH[idx] = sh;
      sideRough[idx] = clamp(0.54 + (nMid - 0.5) * 0.32 - lamBand * 0.08 * strataStrength, 0.1, 0.98);

      // Vertical desiccation cracks penetrating from top surface into upper cut face
      let vCrack = 0;
      if (sideCrackCols > 0 && v < 0.45) {
        const wU = ((u + (nMid - 0.5) * 0.032) % 1 + 1) % 1;
        const pos = wU * sideCrackCols;
        const cell = Math.floor(pos);
        const jitter = 0.2 + 0.6 * hash2i(cell, 3, seed + 701);
        const dist = Math.abs((pos - cell) - jitter);
        const penDepth = (0.14 + 0.26 * hash2i(cell, 7, seed + 709)) * soil.crack;
        const depthFade = 1.0 - smoothstep(0.0, penDepth, v);
        const cWidth = (0.04 + 0.07 * soil.crack) * (0.25 + 0.75 * depthFade);
        if (depthFade > 0.01 && dist < cWidth) {
          vCrack = 0.55 + 0.45 * (1.0 - dist / cWidth) * depthFade;
        }
      }
      sideCrackField[idx] = vCrack;
    }
  }

  stampKankar(sideR, sideG, sideB, sideH, sideRough, soil.kankar * 1.15, seed, true);
  stampPebbles(sideR, sideG, sideB, sideH, sideRough, soil.pebbles * 0.85, soil.pebbleSize, seed, true);

  const sideColCanvas = mkCanvas();
  sideColCanvas.width = S; sideColCanvas.height = S;
  const sideColCtx = sideColCanvas.getContext('2d');
  const sideColImg = sideColCtx.createImageData(S, S);
  const scd = sideColImg.data;

  const sideRoughCanvas = mkCanvas();
  sideRoughCanvas.width = S; sideRoughCanvas.height = S;
  const sideRoughCtx = sideRoughCanvas.getContext('2d');
  const sideRoughImg = sideRoughCtx.createImageData(S, S);
  const srd = sideRoughImg.data;

  for (let i = 0; i < N; i++) {
    const o = i * 4;
    scd[o]     = clamp(Math.round(sideR[i]), 0, 255);
    scd[o + 1] = clamp(Math.round(sideG[i]), 0, 255);
    scd[o + 2] = clamp(Math.round(sideB[i]), 0, 255);
    scd[o + 3] = 255; // ALWAYS opaque!

    srd[o]     = clamp(Math.round(clamp(sideRough[i], 0, 1) * 255), 0, 255);
    srd[o + 1] = clamp(Math.round(clamp(sideCrackField[i], 0, 1) * 255), 0, 255);
    srd[o + 2] = clamp(Math.round(clamp(sideH[i], 0, 1) * 255), 0, 255);
    srd[o + 3] = 255; // ALWAYS opaque!
  }
  sideColCtx.putImageData(sideColImg, 0, 0);
  sideRoughCtx.putImageData(sideRoughImg, 0, 0);

  const sideNormCanvas = buildNormalCanvasFromHeight(sideH, 3.8 + strataStrength * 2.4, false);

  return {
    topColCanvas, topNormCanvas, topRoughCanvas,
    sideColCanvas, sideNormCanvas, sideRoughCanvas,
    topH, topCrackCore, topCurlVal, sideH
  };
}


export const SOIL_KEYS = Object.keys(SOILS);                       // id = index + 1 (0 = no designed soil: the older region ground)
export const SOIL_ID = {}; SOIL_KEYS.forEach((k, i) => { SOIL_ID[k] = i + 1; });
// linear colour of a hex string
const lin = (h) => { const c = hexToRgb(h); return [Math.pow(c[0] / 255, 2.2), Math.pow(c[1] / 255, 2.2), Math.pow(c[2] / 255, 2.2)]; };
// per soil, once: the dry and the wet colour (linear), used for the ground colour that the far chunks and the terrain window carry
export const SOIL_LIN = SOIL_KEYS.map((k) => ({ dry: lin(SOILS[k].colour.dry), wet: lin(SOILS[k].colour.wet), m0: SOILS[k].defaultMoisture }));
// the soil's colour at a moisture (0 dry .. 1 wet), linear, written into out
export function soilColour(id, moist, out) {
  const s = SOIL_LIN[id - 1], t = moist < 0 ? 0 : moist > 1 ? 1 : moist;
  out[0] = s.dry[0] + (s.wet[0] - s.dry[0]) * t; out[1] = s.dry[1] + (s.wet[1] - s.dry[1]) * t; out[2] = s.dry[2] + (s.wet[2] - s.dry[2]) * t; return out;
}
// bake one soil and pack it for the GPU: A = RGBA8 (albedo rgb, local roughness a), B = RGBA8 (normal x, normal y, crack field, height). mean = average linear colour of the texture (the shader uses detail / mean)
export function packSoil(key) {
  const soil = SOILS[key], r = generateSoilTextures(soil), S = TEX_SIZE, N = S * S, A = new Uint8Array(N * 4), B = new Uint8Array(N * 4);
  const c = r.topColCanvas._d, n = r.topNormCanvas._d, q = r.topRoughCanvas._d, sc = r.sideColCanvas._d, sq = r.sideRoughCanvas._d, C = new Uint8Array(N * 4); let mr = 0, mg = 0, mb = 0, rr = 0;
  for (let i = 0; i < N; i++) {
    const o = i * 4; A[o] = c[o]; A[o + 1] = c[o + 1]; A[o + 2] = c[o + 2]; A[o + 3] = q[o];
    B[o] = n[o]; B[o + 1] = n[o + 1]; B[o + 2] = q[o + 1]; B[o + 3] = q[o + 2];
    C[o] = sc[o]; C[o + 1] = sc[o + 1]; C[o + 2] = sc[o + 2]; C[o + 3] = sq[o];       // C = the cut side profile (strata): what a pit wall shows
    mr += Math.pow(c[o] / 255, 2.2); mg += Math.pow(c[o + 1] / 255, 2.2); mb += Math.pow(c[o + 2] / 255, 2.2); rr += q[o];
  }
  return { A, B, C, size: S, mean: [mr / N, mg / N, mb / N], rm: rr / N / 255, soil };
}

// per soil, for the ground shader: roughness when dry / when wet (Gemini's own numbers)
export const SOIL_ROUGH = SOIL_KEYS.map((k) => [SOILS[k].roughness.dry, SOILS[k].roughness.wet]);
