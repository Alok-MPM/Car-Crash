// SOIL MAP: where each of Gemini's twelve soils lies, as weights, and what they add up to (colour, moisture, the two strongest ids for the shader).
//   The weights come from regions.js (plain: khadar / bhangar / tal clay / ploughed / paddy) and rivers.js (river bed, bars, waterline, bank face, flood silt). Everything here is data-only and cheap.
//   Colour and moisture are Gemini's own numbers (SOILS[].colour dry / wet, defaultMoisture): a dry soil really is dry (moisture 0.04 .. 0.26), puddled paddy mud really is soaked (0.86).
import { SOIL_KEYS, SOIL_LIN, SOILS } from './soiltex.js';

export const SN = SOIL_KEYS.length;                                   // 12
export const SI = {}; SOIL_KEYS.forEach((k, i) => { SI[k] = i; });     // index in a weight array (id = index + 1)
export const M0 = SOIL_KEYS.map((k) => SOILS[k].defaultMoisture);
// the average linear colour of each baked soil texture (256 px), measured once: the far ground (vertex colours) is exactly the average of what the near ground (the texture) shows, so nothing pops between them
export const MEAN = [[0.397, 0.3413, 0.2612], [0.2897, 0.2188, 0.1367], [0.2109, 0.1591, 0.1046], [0.2798, 0.2493, 0.1995], [0.0879, 0.0777, 0.0632], [0.2562, 0.2195, 0.1692], [0.35, 0.2825, 0.1994], [0.3381, 0.2771, 0.198], [0.5266, 0.4685, 0.3682], [0.4624, 0.4029, 0.3117], [0.2711, 0.2282, 0.1723], [0.2758, 0.2387, 0.1912]];
export const COMP = SOIL_KEYS.map((k) => SOILS[k].compaction);

// the weights total, their mean colour (linear) and mean moisture. out = [r, g, b, moisture]; returns the total weight (0 = no designed soil here)
export function mixSoils(W, season, out) {
  let tw = 0, r = 0, g = 0, b = 0, m = 0;
  for (let i = 0; i < SN; i++) {
    const w = W[i]; if (w <= 0.0005) continue;
    const mi = Math.min(1, Math.max(0, M0[i] + season * 0.3)), s = SOIL_LIN[i], mn = MEAN[i];
    // the texture is Gemini's dry look; moisture darkens it toward his wet colour (the ratio wet / dry of his colour table)
    const cr = mn[0] * (1 + (s.wet[0] / s.dry[0] - 1) * mi), cg = mn[1] * (1 + (s.wet[1] / s.dry[1] - 1) * mi), cb = mn[2] * (1 + (s.wet[2] / s.dry[2] - 1) * mi);
    tw += w; r += cr * w; g += cg * w; b += cb * w; m += mi * w;
  }
  if (tw < 0.0005) return 0;
  out[0] = r / tw; out[1] = g / tw; out[2] = b / tw; out[3] = m / tw;
  return tw > 1 ? 1 : tw;
}

// the two strongest of the thirteen things the ground can be (id 0 = the older region ground, with the weight that the soils leave over): out[o] = id of the first (0..12), out[o+1] = id of the second,
// out[o+2] = the second one's share of the pair (0 .. 0.5)
export function topTwo(W, tw, out, o) {
  let a = 0, b = 0, wa = 1 - tw, wb = 0;                              // id 0 competes with the weight the soils leave over
  for (let i = 0; i < SN; i++) { const w = W[i]; if (w > wa) { b = a; wb = wa; a = i + 1; wa = w; } else if (w > wb) { b = i + 1; wb = w; } }
  out[o] = a; out[o + 1] = wb > 0.004 ? b : a; out[o + 2] = wb > 0.004 ? wb / (wa + wb) : 0;
}

// HOW A TYRE BEHAVES ON EACH SOIL. Hardness and moisture are Gemini's own numbers (compaction, defaultMoisture); what a soil is MADE of decides the rest:
//   coh   cohesion (0 = loose sand / tilled soil that digs at once, 1 = holds together when dry: a dry crust resists a spinning wheel; wet it lets go),
//   clay   how much moisture softens it (a clay turns to soup when it is wet, sand does not), loose   extra softness when dry (loose tilled soil, dry sand) or less (hard-packed path, crust),
//   dust   how much dust it throws when dry, dig   how easily a spinning wheel digs it, gripD / gripW   grip dry / wet (1 = firm dry ground), mud   how much mud it flicks when wet, swamp   moisture at which it is a bog.
export const PHYS = {
  khadar:        { coh: 0.8, clay: 1.0,  loose: 0.12,  dust: 1.0,  dig: 0.8,  gripD: 0.95, gripW: 0.55, mud: 0.8,  swamp: 9,    nm: 'Khadar alluvium' },
  bhangar:       { coh: 1, clay: 1.0,  loose: 0.0,   dust: 0.7,  dig: 0.75, gripD: 1.0,  gripW: 0.6,  mud: 0.8,  swamp: 9,    nm: 'Bhangar alluvium' },
  ploughed:      { coh: 0.35, clay: 1.0,  loose: 0.35,  dust: 0.9,  dig: 1.2,  gripD: 0.82, gripW: 0.5,  mud: 0.9,  swamp: 9,    nm: 'Ploughed field' },
  paddy:         { coh: 1, clay: 1.25, loose: 0.2,   dust: 0.1,  dig: 1.4,  gripD: 0.7,  gripW: 0.3,  mud: 1.2,  swamp: 0.7,  nm: 'Paddy mud' },
  tal_clay:      { coh: 1, clay: 1.3,  loose: 0.0,   dust: 0.55, dig: 0.55, gripD: 1.0,  gripW: 0.25, mud: 1.2,  swamp: 0.9,  nm: 'Tal black clay' },
  waterline_mud: { coh: 1, clay: 1.3,  loose: 0.1,   dust: 0.0,  dig: 1.2,  gripD: 0.6,  gripW: 0.3,  mud: 1.3,  swamp: 0.78, nm: 'Wet silt mud' },
  ghat_path:     { coh: 1, clay: 0.7,  loose: -0.14, dust: 0.35, dig: 0.12, gripD: 1.04, gripW: 0.78, mud: 0.4,  swamp: 9,    nm: 'Packed ghat path' },
  river_bank:    { coh: 1, clay: 0.9,  loose: 0.0,   dust: 0.5,  dig: 0.5,  gripD: 0.95, gripW: 0.55, mud: 0.7,  swamp: 9,    nm: 'River-cut bank' },
  dry_sand:      { coh: 0, clay: 0.35, loose: 0.55,  dust: 1.0,  dig: 1.5,  gripD: 0.72, gripW: 0.9,  mud: 0.15, swamp: 9,    nm: 'Dry river sand' },
  damp_sand:     { coh: 0.25, clay: 0.5,  loose: -0.08, dust: 0.1,  dig: 1.0,  gripD: 1.0,  gripW: 1.02, mud: 0.35, swamp: 9,    nm: 'Damp river sand' },
  flood_mud:     { coh: 1, clay: 1.15, loose: 0.0,   dust: 0.6,  dig: 0.6,  gripD: 0.95, gripW: 0.35, mud: 1.0,  swamp: 0.88, nm: 'Drying flood mud' },
  pebble_bed:    { coh: 0.1, clay: 0.45, loose: 0.12,  dust: 0.25, dig: 0.6,  gripD: 0.88, gripW: 0.96, mud: 0.1,  swamp: 9,    nm: 'Pebble-sand bed' }
};
export const PHYS_A = SOIL_KEYS.map((k) => Object.assign({ comp: SOILS[k].compaction, m0: SOILS[k].defaultMoisture }, PHYS[k]));
// the strata of each soil (Gemini's layers): cumulative depth in metres and colour (linear), for the clods a wheel throws out of the ground
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)].map((v) => Math.pow(v / 255, 2.2));
export const LAYERS = SOIL_KEYS.map((k) => { let d = 0; return SOILS[k].layers.map((l) => { d += l.depthCm * 0.01; return { end: d, col: hex(l.colour) }; }); });
