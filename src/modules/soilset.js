// THE SOIL SET: Alok's 15 soils (pkg28). 12 upgraded Bihar soils (from "bihar_12_soils_10_layer_solid_physics_4_mode_tyre_lab.html") + 3 mountain / forest soils (from the jungle soil lab: Jungle,
// Shivalik, Sukha Pahad). Everything that is HIS is copied, not redrawn:
//   - the 12 soil tables with every number (soils/bihar_data.js, verbatim)             - the three biome profiles (soils/jungle_data.js, verbatim)
//   - the texture generators (soils/bake.src.txt: his code, verbatim, runs in a Web Worker so the tablet never stalls; the glue that turns his canvases into A / B / C is soils/bake_glue.txt)
// What is mine here: the arrangement into the set format (docs/PLUGIN_SLOTS.md), the sRGB -> linear conversion of his colours, and the wet look of the three mountain soils which is HIS formula
// from the jungle lab (updateSoilMoistureAppearance: colour x (1 - 0.46 w), roughness 0.96 - 0.72 w). Keys of the first 12 are the map's own placement names, so they land where they always did.
import { SOILS } from './soils/bihar_data.js';
import { BIOME_PROFILES } from './soils/jungle_data.js';
import BAKE_SRC from './soils/bake.src.txt';
import BAKE_GLUE from './soils/bake_glue.txt';

const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hex = (h) => { const v = parseInt(h.slice(1), 16); return [lin(((v >> 16) & 255) / 255), lin(((v >> 8) & 255) / 255), lin((v & 255) / 255)]; };

// the order is the id order (id = index + 1). The first 12 are his Bihar soils, then the three mountain / forest soils.
const BIHAR_ORDER = ['khadar', 'bhangar', 'tal_clay', 'ploughed', 'paddy', 'river_bank', 'dry_sand', 'pebble_bed', 'flood_mud', 'damp_sand', 'waterline_mud', 'ghat_path'];
const MOUNTAIN = [
  // key, his biome id, HUD name, his default root grip (applyBiome: jungle 0.88, shivalik 0.78, ladakh 0.38), his 'looseBoost' (ladakh scree is looser), strata depth (m) of his cut-away texture,
  // mean colour of his baked texture (linear, measured from the bake), how much loose stone lies on top (0..1: only a placement hint, his stones are inside the texture), strata (his cut-away gradient stops)
  { key: 'jungle', biome: 'jungle', name: 'Jungle soil (root-bound humus)', rootGrip: 0.88, loose: 1, depth: 1, mean: [0.048, 0.021, 0.009], stones: 0.04,
    layers: [{ end: 0.18, col: hex('#382413') }, { end: 0.55, col: hex('#4d301a') }, { end: 0.82, col: hex('#693c1e') }, { end: 1, col: hex('#542d16') }] },
  { key: 'shivalik', biome: 'shivalik', name: 'Shivalik hill soil', rootGrip: 0.78, loose: 1, depth: 14, mean: [0.098, 0.068, 0.048], stones: 0.22,
    layers: [{ end: 0.11, col: hex('#4d3f34') }, { end: 0.42, col: hex('#524032') }, { end: 0.74, col: hex('#363536') }, { end: 1, col: hex('#191b1f') }] },
  { key: 'sukha_pahad', biome: 'ladakh', name: 'Sukha Pahad (dry hill soil)', rootGrip: 0.38, loose: 1.85, depth: 14, mean: [0.298, 0.189, 0.083], stones: 0.34,
    layers: [{ end: 0.12, col: hex('#9c7d52') }, { end: 0.44, col: hex('#70583c') }, { end: 0.75, col: hex('#423d39') }, { end: 1, col: hex('#1c1d21') }] },
];
const ORDER = BIHAR_ORDER.concat(MOUNTAIN.map((m) => m.key));
const SEED = 7001;

// ---- the baking: the worker source = his generators + his 12 soil tables + the glue that answers postMessage({ size })
const dataSrc = '\nvar SOILS = ' + JSON.stringify(SOILS) + ';\nvar ORDER = ' + JSON.stringify(ORDER) + ';\n';
const SOURCE = BAKE_SRC + dataSrc + BAKE_GLUE;
let fn = null;   // main-thread fallback (only used when a Web Worker cannot start): the same source, evaluated once
const bakeHere = (key, size) => { if (!fn) fn = new Function(SOURCE + '\nreturn bakeSoil;')(); return fn(key, size, SEED + ORDER.indexOf(key)); };

const soils = [];
for (const k of BIHAR_ORDER) {
  const s = SOILS[k];
  let acc = 0; const tot = s.layers.reduce((a, l) => a + l.depthCm, 0);
  const layers = s.layers.map((l) => { acc += l.depthCm; return { end: acc / tot, col: hex(l.colour) }; });
  soils.push({
    key: k, name: s.name.replace(/^\d+\.\s*/, ''), moisture: s.defaultMoisture,
    colour: { dry: hex(s.colour.dry), wet: hex(s.colour.wet) }, rough: [s.roughness.dry, s.roughness.wet],
    stones: s.pebbles >= 0.5 ? s.pebbles : 0, depth: 0.6, aligned: s.furrow > 0.01, tile: 1, layers,
    // everything of his that is not a picture, untouched: the physics table, farming, construction, the 100 m strata. The soil module (soil.js) reads it from here.
    phys: { kind: 'bihar', key: k, shortName: s.shortName, group: s.group, physics: s.physics, farming: s.farming, construction: s.construction, deepStyle: s.deepStyle, deepLayers: s.deepLayers, defaultMoisture: s.defaultMoisture, swamp: 0.84 },
    bake: (size) => bakeHere(k, size),
  });
}
for (const m of MOUNTAIN) {
  const wet = [m.mean[0] * 0.54, m.mean[1] * 0.54 * 0.95, m.mean[2] * 0.54 * 0.92];   // his shade at full moisture: (1 - 0.46 w), g x (1 - 0.05 w), b x (1 - 0.08 w)
  soils.push({
    key: m.key, name: m.name, moisture: 0.12, colour: { dry: m.mean.slice(), wet }, mean: m.mean.slice(), rough: [0.96, 0.24], stones: m.stones, depth: m.depth, aligned: false, tile: 4, layers: m.layers,
    phys: { kind: 'jungle', key: m.key, biome: m.biome, rootGrip: m.rootGrip, looseBoost: m.loose, profile: BIOME_PROFILES[m.biome], defaultMoisture: 0.12, swamp: 0.84 },
    bake: (size) => bakeHere(m.key, size),
  });
}

export default { name: 'Alok soils v2 (15)', size: 512, worker: SOURCE, soils };
