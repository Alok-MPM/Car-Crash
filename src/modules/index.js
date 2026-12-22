// THE SLOTS. Every file next to this one is a slot with one job, empty ("export default null") until the real thing is put in. To bring a module in: replace that ONE file; nothing else in the game
// has to change. The checker (check.js) looks at the module first and says in plain words (HUD message + console) what does not fit; a module that fails is left out, never half-installed.
//   soilset.js        the soils that lie on the map (upgraded Bihar soils + the two mountain soils: colours, moisture, textures) -> Bharat.installSoilSet (engines/bharat/soilset.js)
//   soil.js           the soil with depth and layers, rocks inside it, digging, tyre interaction     -> Ground.install       (engines/land/ground.js)
//   vegetation.js     the 35 trees, grass, 5 weeds, 10 plants                                      -> Vegetation.install   (engines/bharat/vegetation.js)
//   mountainsoil.js   the two mountain soils (a function that writes soil weights)                  -> Regions.setMountainSoil (engines/bharat/regions.js)
//   rockskin.js       the rock shapes / rock texture applied to every boulder                       -> Boulders.setSkin     (engines/bharat/boulders.js)
// Full contracts: docs/PLUGIN_SLOTS.md (and docs/SOIL_MODULE_BRIEF.md for the soil).
import soilSet from './soilset.js';
import soil from './soil.js';
import vegetation from './vegetation.js';
import mountainSoil from './mountainsoil.js';
import rockSkin from './rockskin.js';
import { checkModule } from './check.js';
import { SI } from '../engines/bharat/soilset.js';

export function installModules(bharat, say) {
  const report = []; let setKeys = Object.keys(SI);   // the soil keys a module may write: the stand-ins until a soil set is installed
  const put = (kind, label, mod, apply) => {
    const c = checkModule(kind, mod, { keys: setKeys });
    if (c.empty) { report.push(label + ': slot empty'); return; }
    for (const w of c.warnings) console.warn('[modules] ' + label + ': ' + w);
    if (!c.ok) { for (const e of c.errors) console.error('[modules] ' + label + ' NOT installed: ' + e); report.push(label + ': NOT installed (' + c.errors[0] + ')'); if (say) say(label + ' module not installed: ' + c.errors[0], 'Modules'); return; }
    try { apply(mod); report.push(label + ': installed' + (c.warnings.length ? ' (' + c.warnings.length + ' warning)' : '')); }
    catch (e) { console.error('[modules] ' + label + ' failed while installing', e); report.push(label + ': FAILED (' + e.message + ')'); if (say) say(label + ' module failed: ' + e.message, 'Modules'); }
  };
  put('soilSet', 'soil set', soilSet, (m) => {
    const rep = bharat.installSoilSet(m); setKeys = m.soils.map((s) => s.key);
    if (rep.missing.length) console.warn('[modules] soil set has no soil for these map places (nothing is placed there): ' + rep.missing.join(', '));
    if (rep.notPlaced.length) console.warn('[modules] soil set soils the map does not place by itself (they need the mountain soil function or a placement rule): ' + rep.notPlaced.join(', '));
    if (rep.textureError) throw new Error(rep.textureError);
  });
  put('soil', 'soil', soil, (m) => bharat.soil.install(m));
  put('vegetation', 'vegetation', vegetation, (m) => bharat.veg.install(m));
  put('mountainSoil', 'mountain soil', mountainSoil, (m) => bharat.setMountainSoil(m));
  put('rockSkin', 'rock skin', rockSkin, (m) => { bharat.boulders.setSkin(m); if (m.load) m.load(bharat.boulders.r); });   // load(renderer): bakes the rock texture in the background and puts it into the material
  bharat.moduleReport = report;
  return report;
}
