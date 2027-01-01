// SOIL SET: which soil lies where on the map, and the one door through which Alok's upgraded Bihar soils come in.
//
//   THE TWELVE OLD SOILS ARE GONE (pkg27): their textures, strata, physics numbers and the baker are not in the game any more. What stays here is only the MAP side, which is mine:
//     - the NAMES of the places a soil can lie (PLACEMENT below: khadar, bhangar, tal_clay ... the real Bihar soil provinces and the river's bed / bar / bank / waterline),
//     - the rule that says where each lies (regions.js for the plain, rivers.js for the river beds), and
//     - plain flat STAND-IN colours so a river bed does not look like farmland while no set is installed. They have NO texture and NO physics and they say "(stand-in)" in the HUD.
//   The moment a real set is installed (src/modules/soilset.js, see docs/PLUGIN_SLOTS.md) the stand-ins are dropped completely and every colour, texture, moisture and name comes from the set.
//
//   SET CONTRACT  (src/modules/soilset.js default-exports one of these):
//     { name, size?, worker?, soils: [ SOIL, ... ] }       at most SMAX (24) soils; the order is the id order (id = index + 1, 0 = "no designed soil here")
//     SOIL = {
//       key        string, unique. A key listed in PLACEMENT gets that placement (its weights come from regions.js / rivers.js). Any other key (the two mountain soils, say) gets weights from
//                  the mountain-soil function (setMountainSoil) or from nothing, and is reported as "not placed".
//       name       HUD name ('Khadar alluvium')
//       moisture   default moisture 0..1 (dry khadar 0.16, paddy mud 0.86): the ground's wetness where this soil lies, season moves it
//       colour     { dry: [r,g,b], wet: [r,g,b] }   LINEAR 0..1. The ground colour at dry / wet. If only `mean` is given the wet colour is 0.55 of it.
//       mean       [r,g,b] linear average colour of the baked texture (default colour.dry). The far ground is exactly this, so near and far never pop.
//       stones     0..1 how much loose stone lies on top (default 0)
//       rough      [dry, wet] roughness (default [0.9, 0.5]),  depth  total depth of the strata in metres (default 1)
//       aligned    true = the tile is never turned / mirrored / shifted when it is laid on the ground (straight furrows of a ploughed field must stay parallel). Default false: tiles are varied so nothing repeats.
//                  Texture channels: A = sRGB albedo, alpha = local roughness;  B = r, g: normal x, y * 0.5 + 0.5 with n.xy = -(dh/dx, dh/dv), v along world z;  b: crack field 0..1;  a: height 0..1
//       layers     [{ end: cumulative metres, col: [r,g,b] linear }, ...] the strata (optional: the soil module may read them through host.soilSet)
//       phys       anything: passed to the soil module untouched (host.soilSet.info(id).phys)
//       bake(size) -> { A, B, C, mean, rm }  (or a Promise of it)  the textures, ONE METRE x ONE METRE each, `size` x `size` RGBA8 (Uint8Array, size*size*4):
//                      A albedo (sRGB) with local roughness in alpha;  B normal x, normal y, crack field, height;  C the cut side profile (optional, may be null).  mean/rm optional.
//       textures   { A, B, C }  instead of bake(): ready arrays
//     }
//     size    texture size in px (default 256)
//     worker  optional JavaScript source (a string) of a Web Worker that answers postMessage({ size }) with one postMessage({ i, A, B, C, mean, rm }, [buffers]) per soil: baking off the main
//             thread. Without it bake() runs on the main thread, one soil per 40 ms.
//   A set without bake()/textures (colours only) is fine: flat colours, no texture.
//
//   Everything here is cheap data: it runs for every ground sample of the terrain.
export const SMAX = 24, DUMP = SMAX;                   // weight arrays have SMAX + 1 slots: the last one is a dump for a placement name the installed set does not have
// the names the map placement writes (regions.js plain + rivers.js channel). A set that has none of them still installs: its soils simply are not placed.
export const PLACEMENT = ['khadar', 'bhangar', 'tal_clay', 'ploughed', 'paddy', 'river_bank', 'dry_sand', 'pebble_bed', 'flood_mud', 'damp_sand', 'waterline_mud', 'ghat_path'];

// [key, HUD name, mean colour (linear), dry colour, wet colour, default moisture, loose stones on top]. Flat stand-in colours: no texture, no physics.
const STAND = [
  ['khadar', 'Khadar alluvium', [0.397, 0.3413, 0.2612], [0.4151, 0.3587, 0.2758], [0.148, 0.1166, 0.0824], 0.16, 0],
  ['bhangar', 'Bhangar alluvium', [0.2897, 0.2188, 0.1367], [0.2801, 0.1975, 0.1087], [0.0869, 0.0546, 0.0265], 0.2, 0.03],
  ['ploughed', 'Ploughed field', [0.2109, 0.1591, 0.1046], [0.2428, 0.1801, 0.1166], [0.0697, 0.0446, 0.0254], 0.26, 0],
  ['paddy', 'Paddy mud', [0.2798, 0.2493, 0.1995], [0.2801, 0.2508, 0.2011], [0.0915, 0.0781, 0.06], 0.86, 0],
  ['tal_clay', 'Tal black clay', [0.0879, 0.0777, 0.0632], [0.0846, 0.0738, 0.06], [0.0189, 0.0161, 0.0127], 0.1, 0],
  ['waterline_mud', 'Wet silt mud', [0.2562, 0.2195, 0.1692], [0.2888, 0.2468, 0.1905], [0.0892, 0.0738, 0.0546], 0.82, 0],
  ['ghat_path', 'Packed ghat path', [0.35, 0.2825, 0.1994], [0.344, 0.2674, 0.1768], [0.1247, 0.0892, 0.0511], 0.14, 0],
  ['river_bank', 'River-cut bank', [0.3381, 0.2771, 0.198], [0.3537, 0.2888, 0.2047], [0.1275, 0.0963, 0.0619], 0.22, 0.12],
  ['dry_sand', 'Dry river sand', [0.5266, 0.4685, 0.3682], [0.5356, 0.4762, 0.3736], [0.212, 0.1768, 0.1247], 0.04, 0],
  ['damp_sand', 'Damp river sand', [0.4624, 0.4029, 0.3117], [0.4762, 0.4151, 0.3204], [0.1573, 0.1275, 0.0892], 0.74, 0],
  ['flood_mud', 'Drying flood mud', [0.2711, 0.2282, 0.1723], [0.2801, 0.2349, 0.1768], [0.0781, 0.0619, 0.0446], 0.12, 0],
  ['pebble_bed', 'Pebble-sand bed', [0.2758, 0.2387, 0.1912], [0.3941, 0.344, 0.2674], [0.142, 0.1166, 0.0846], 0.3, 0.9]
];

// ---- the live state (importers see the current values: ES live bindings)
export let SN = 0;                                       // how many soils are installed (stand-ins included)
export const SI = {};                                    // key -> index in a weight array (id = index + 1)
export let STANDIN = true;                               // true while the flat stand-in colours are in use
export let SET = null;                                   // the installed set (null while the stand-ins are in use)
const MEAN = [], RAT = [], M0 = [], STONE = [], NAME = [], INFO = [];

function reset() { SN = 0; for (const k of Object.keys(SI)) delete SI[k]; MEAN.length = RAT.length = M0.length = STONE.length = NAME.length = INFO.length = 0; }
function add(key, name, mean, dry, wet, m0, stones, info) {
  const i = SN++; SI[key] = i; NAME[i] = name; MEAN[i] = mean; M0[i] = m0; STONE[i] = stones; INFO[i] = info;
  RAT[i] = [wet[0] / Math.max(dry[0], 1e-4), wet[1] / Math.max(dry[1], 1e-4), wet[2] / Math.max(dry[2], 1e-4)];
}

export function useStandIn() {
  reset(); SET = null; STANDIN = true;
  for (const s of STAND) add(s[0], s[1] + ' (stand-in)', s[2], s[3], s[4], s[5], s[6], { key: s[0], standIn: true });
  return { ok: true, standIn: true, soils: SN };
}
// install a checked set (modules/check.js has looked at it). Returns a report: { ok, soils, placed: [keys], notPlaced: [keys], missing: [PLACEMENT names the set does not have], textures: bool }
export function installSoilSet(set) {
  if (!set || !Array.isArray(set.soils) || !set.soils.length) return Object.assign(useStandIn(), { note: 'no set: stand-in colours' });
  reset(); SET = set; STANDIN = false;
  const rep = { ok: true, standIn: false, soils: 0, placed: [], notPlaced: [], missing: [], textures: false, name: set.name || '' };
  for (const s of set.soils.slice(0, SMAX)) {
    const dry = (s.colour && s.colour.dry) || s.mean || [0.3, 0.25, 0.18], wet = (s.colour && s.colour.wet) || [dry[0] * 0.55, dry[1] * 0.55, dry[2] * 0.55], mean = s.mean || dry;
    add(s.key, s.name || s.key, mean, dry, wet, s.moisture ?? 0.3, s.stones || 0, { key: s.key, name: s.name || s.key, phys: s.phys, layers: s.layers, depth: s.depth, rough: s.rough, tile: s.tile || 1, get extra() { return s.extra || null; }, standIn: false });
    (PLACEMENT.includes(s.key) ? rep.placed : rep.notPlaced).push(s.key);
    if (typeof s.bake === 'function' || s.textures) rep.textures = true;
  }
  for (const k of PLACEMENT) if (SI[k] === undefined) rep.missing.push(k);
  rep.soils = SN;
  return rep;
}
useStandIn();

// ---- weights
export const wput = (W, key, v) => { const i = SI[key]; if (i !== undefined) W[i] = v; };
export const wget = (W, key) => { const i = SI[key]; return i === undefined ? 0 : W[i]; };
// the weights total, their mean colour (linear) and mean moisture. out = [r, g, b, moisture]; returns the total weight (0 = no designed soil here)
export function mixSoils(W, season, out, wet) {
  let tw = 0, r = 0, g = 0, b = 0, m = 0;
  for (let i = 0; i < SN; i++) {
    const w = W[i]; if (w <= 0.0005) continue;
    const mi = wet !== undefined ? wet : Math.min(1, Math.max(0, M0[i] + season * 0.3)), mn = MEAN[i], k = RAT[i];
    // the texture is the dry look; moisture darkens it toward the wet colour (the ratio wet / dry of the soil's colour table)
    const cr = mn[0] * (1 + (k[0] - 1) * mi), cg = mn[1] * (1 + (k[1] - 1) * mi), cb = mn[2] * (1 + (k[2] - 1) * mi);
    tw += w; r += cr * w; g += cg * w; b += cb * w; m += mi * w;
  }
  if (tw < 0.0005) return 0;
  out[0] = r / tw; out[1] = g / tw; out[2] = b / tw; out[3] = m / tw;
  return tw > 1 ? 1 : tw;
}
// the two strongest of the things the ground can be (id 0 = the older region ground, with the weight that the soils leave over): out[o] = id of the first (0..SN), out[o+1] = id of the second,
// out[o+2] = the second one's share of the pair (0 .. 0.5)
export function topTwo(W, tw, out, o) {
  let a = 0, b = 0, wa = 1 - tw, wb = 0;
  for (let i = 0; i < SN; i++) { const w = W[i]; if (w > wa) { b = a; wb = wa; a = i + 1; wa = w; } else if (w > wb) { b = i + 1; wb = w; } }
  out[o] = a; out[o + 1] = wb > 0.004 ? b : a; out[o + 2] = wb > 0.004 ? wb / (wa + wb) : 0;
}
// loose stones lying on the ground here (0 .. 1): the weighted `stones` of the soils
export function stonesOf(W) { let s = 0; for (let i = 0; i < SN; i++) { const w = W[i]; if (w > 0.0005 && STONE[i] > 0) s += w * STONE[i]; } return s > 1 ? 1 : s; }
// ---- by id (id = index + 1)
export const soilName = (id) => (id > 0 && id <= SN ? NAME[id - 1] : '');
export const soilMean = (id) => (id > 0 && id <= SN ? MEAN[id - 1] : null);
export const soilInfo = (id) => (id > 0 && id <= SN ? INFO[id - 1] : null);
export const soilMoisture = (id) => (id > 0 && id <= SN ? M0[id - 1] : 0.3);
