// MODULE CHECKER: looks at a module before it is installed, so a module that does not fit is reported in plain words instead of failing silently in the middle of the game.
//   errors   -> the module is NOT installed (it would break something): a member of the wrong type, a function that returns NaN, a shape with a face that points at a missing vertex
//   warnings -> installed, but "this name is not in the contract" (usually a spelling mistake such as heigthAt that would otherwise do nothing)
const KNOWN = {
  soil: ['name', 'version', 'init', 'update', 'grow', 'draw', 'gpu', 'soft', 'heightAt', 'ext', 'wheel', 'dent', 'stateAt', 'materialAt', 'surfaceMaterial', 'layerColumn', 'dig', 'dump', 'spread', 'level', 'compact',
    'onDig', 'onDump', 'onCollapse', 'serialize', 'deserialize', 'activate', 'freeze', 'rebase', 'reset', 'setLegacy', 'onStage', 'focus', 'dispose', 'apply'],
  vegetation: ['name', 'version', 'species', 'init', 'update', 'draw', 'rebase', 'reset', 'replacesLegacyTrees', 'farAverage', 'dispose'],
};
const FUNCS = {
  soil: ['init', 'update', 'grow', 'draw', 'gpu', 'soft', 'heightAt', 'apply', 'wheel', 'dent', 'stateAt', 'materialAt', 'surfaceMaterial', 'layerColumn', 'dig', 'dump', 'spread', 'level', 'compact', 'serialize', 'deserialize', 'activate', 'freeze', 'rebase', 'reset', 'setLegacy', 'dispose'],
  vegetation: ['init', 'update', 'draw', 'rebase', 'reset', 'dispose'],
};
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function checkModule(kind, mod, opts) {
  const errors = [], warnings = [];
  if (mod === null || mod === undefined) return { ok: true, empty: true, errors, warnings };
  if (kind === 'mountainSoil') {
    if (typeof mod !== 'function') { errors.push('mountain soil must be a function fn(c): it writes the weight of each of its soils with c.put(key, weight)'); return { ok: false, errors, warnings }; }
    // a dry run on a few made-up mountain samples: it must not throw, must not write NaN or negative weights, and the keys it writes must be soils of the installed soil set (opts.keys)
    const seen = new Set(), bad = [];
    const c = { e: 0, lat: 27, lon: 85, A: 0.3, forest: 0.4, kh: 0.3, cult: 0, ny: 0.8, steep: 0.2, rockK: 0, snow: 0, alp: 0, n1: 0, n2: 0, m: 0.4, gx: 0, gy: 0, put: (k, w) => { seen.add(k); if (!fin(w) || w < 0 || w > 1.0001) bad.push(k + '=' + w); } };
    try {
      for (const [e, ny, steep, alp, n1] of [[600, 0.9, 0.05, 0, 0.2], [1500, 0.7, 0.3, 0, -0.4], [2600, 0.55, 0.55, 0.1, 0.5], [3600, 0.8, 0.2, 0.6, 0.1], [4300, 0.5, 0.6, 1, -0.7]]) {
        Object.assign(c, { e, ny, steep, alp, n1, n2: -n1, rockK: steep > 0.5 ? 0.5 : 0, snow: e > 4000 ? 0.2 : 0 }); mod(c);
      }
    } catch (e) { errors.push('mountain soil threw on a test sample: ' + e.message); }
    if (bad.length) errors.push('mountain soil wrote bad weights (must be 0..1): ' + bad.slice(0, 3).join(', '));
    if (opts && opts.keys) for (const k of seen) if (!opts.keys.includes(k)) warnings.push('mountain soil writes "' + k + '" which is not a soil of the installed soil set (it is ignored): put it in src/modules/soilset.js');
    if (!seen.size && !errors.length) warnings.push('mountain soil wrote no weights on any test sample');
    return { ok: !errors.length, errors, warnings, keys: [...seen] };
  }
  if (kind === 'soilSet') {
    if (typeof mod !== 'object' || !Array.isArray(mod.soils) || !mod.soils.length) { errors.push('soil set must be an object { name, size?, worker?, soils: [ ... ] } with at least one soil'); return { ok: false, errors, warnings }; }
    if (mod.soils.length > 24) warnings.push('only the first 24 soils are used (' + mod.soils.length + ' given)');
    for (const k of Object.keys(mod)) if (!['name', 'version', 'size', 'worker', 'soils'].includes(k)) warnings.push('"' + k + '" is not in the soil set contract (name, size, worker, soils)');
    if (mod.size !== undefined && (!Number.isInteger(mod.size) || mod.size < 16 || mod.size > 1024)) errors.push('size must be a whole number of pixels between 16 and 1024');
    if (mod.worker !== undefined && typeof mod.worker !== 'string') errors.push('worker must be the JavaScript source text of a Web Worker');
    const rgb = (a) => Array.isArray(a) && a.length === 3 && a.every((v) => fin(v) && v >= 0 && v <= 1.5);
    const keys = new Set();
    mod.soils.slice(0, 24).forEach((s, i) => {
      const w = 'soil ' + i + (s && s.key ? ' (' + s.key + ')' : '') + ': ';
      if (!s || typeof s !== 'object') { errors.push(w + 'must be an object'); return; }
      if (typeof s.key !== 'string' || !s.key) { errors.push(w + 'key must be a text'); return; }
      if (keys.has(s.key)) errors.push(w + 'key used twice'); keys.add(s.key);
      for (const k of Object.keys(s)) if (!['key', 'name', 'moisture', 'colour', 'mean', 'stones', 'rough', 'depth', 'aligned', 'tile', 'layers', 'phys', 'bake', 'textures'].includes(k)) warnings.push(w + '"' + k + '" is not in the soil contract (ignored)');
      if (s.moisture !== undefined && !(fin(s.moisture) && s.moisture >= 0 && s.moisture <= 1)) errors.push(w + 'moisture must be 0..1');
      if (s.colour === undefined && s.mean === undefined) errors.push(w + 'needs colour { dry: [r,g,b], wet: [r,g,b] } (linear 0..1) or mean: [r,g,b]');
      if (s.colour !== undefined && !(s.colour && rgb(s.colour.dry) && (s.colour.wet === undefined || rgb(s.colour.wet)))) errors.push(w + 'colour.dry / colour.wet must be [r, g, b] numbers, linear 0..1');
      if (s.mean !== undefined && !rgb(s.mean)) errors.push(w + 'mean must be [r, g, b], linear 0..1');
      if (s.stones !== undefined && !(fin(s.stones) && s.stones >= 0 && s.stones <= 1)) errors.push(w + 'stones must be 0..1');
      if (s.rough !== undefined && !(Array.isArray(s.rough) && s.rough.length === 2 && s.rough.every(fin))) errors.push(w + 'rough must be [dry, wet]');
      if (s.depth !== undefined && !(fin(s.depth) && s.depth > 0)) errors.push(w + 'depth must be metres > 0');
      if (s.tile !== undefined && !(Number.isInteger(s.tile) && s.tile >= 1 && s.tile <= 64 && (s.tile & (s.tile - 1)) === 0)) errors.push(w + 'tile must be 1, 2, 4, 8, 16, 32 or 64 (metres covered by one texture; a power of two keeps the 512 m world wrap seamless)');
      if (s.layers !== undefined && !(Array.isArray(s.layers) && s.layers.every((l) => l && fin(l.end) && rgb(l.col)))) errors.push(w + 'layers must be [{ end: metres, col: [r, g, b] }, ...]');
      if (s.bake !== undefined && typeof s.bake !== 'function') errors.push(w + 'bake must be a function (size) => { A, B, C }');
      if (s.textures !== undefined && !(s.textures && s.textures.A && s.textures.B)) errors.push(w + 'textures must be { A, B, C? } (Uint8Array size x size x 4)');
    });
    return { ok: !errors.length, errors, warnings, keys: [...keys] };
  }
  if (kind === 'rockSkin') {
    if (typeof mod !== 'object') { errors.push('rock skin must be an object { variants, material, colour }'); return { ok: false, errors, warnings }; }
    for (const k of Object.keys(mod)) if (!['variants', 'material', 'colour', 'uvScale', 'load', 'name', 'version'].includes(k)) warnings.push('"' + k + '" is not in the rock skin contract (variants, material, colour, uvScale, load)');
    if (mod.variants) {
      if (!Array.isArray(mod.variants) || !mod.variants.length) errors.push('variants must be a non-empty array');
      else mod.variants.forEach((v, i) => {
        if (!Array.isArray(v.P) || v.P.length < 4 || !v.P.every((p) => Array.isArray(p) && p.length === 3 && p.every(fin))) { errors.push('variant ' + i + ': P must be a list of [x, y, z] numbers'); return; }
        if (!Array.isArray(v.F) || !v.F.length || !v.F.every((f) => Array.isArray(f) && f.length === 3 && f.every((q) => Number.isInteger(q) && q >= 0 && q < v.P.length))) errors.push('variant ' + i + ': F must be a list of [a, b, c] with a, b, c inside P');
        if (v.N && (!Array.isArray(v.N) || v.N.length !== v.P.length)) errors.push('variant ' + i + ': N needs one normal per vertex');
      });
    }
    if (mod.material && typeof mod.material !== 'object') errors.push('material must be a renderer material object');
    if (mod.colour && typeof mod.colour !== 'function') errors.push('colour must be a function (rock) => [r, g, b]');
    return { ok: !errors.length, errors, warnings };
  }
  if (typeof mod !== 'object') { errors.push(kind + ' module must be an object'); return { ok: false, errors, warnings }; }
  // a plain object is checked for misspelt names; a class instance keeps its own fields (data, textures ...) and is checked for its functions only
  if (Object.getPrototypeOf(mod) === Object.prototype) for (const k of Object.keys(mod)) if (!KNOWN[kind].includes(k)) warnings.push('"' + k + '" is not in the ' + kind + ' contract (a spelling mistake? it is ignored)');
  for (const k of FUNCS[kind]) if (mod[k] !== undefined && typeof mod[k] !== 'function') errors.push('"' + k + '" must be a function');
  if (kind === 'soil') {
    if (mod.ext !== undefined && !fin(mod.ext)) errors.push('ext must be a number (metres)');
    if (!errors.length && mod.heightAt) { for (const [x, z] of [[0, 0], [12.5, -40], [-300, 7]]) { let v; try { v = mod.heightAt(x, z); } catch (e) { errors.push('heightAt(' + x + ', ' + z + ') threw: ' + e.message); break; } if (!fin(v)) { errors.push('heightAt(' + x + ', ' + z + ') must return a number, got ' + v); break; } } }
    if (!errors.length && mod.soft) { try { mod.soft(0, 0); } catch (e) { errors.push('soft(0, 0) threw: ' + e.message); } }
  }
  if (kind === 'vegetation') {
    if (!mod.draw && !mod.update) errors.push('a vegetation module needs draw(r) or update(dt, focus)');
    if (mod.species !== undefined && typeof mod.species !== 'object') errors.push('species must be an object { trees, weeds, plants, grass }');
  }
  return { ok: !errors.length, errors, warnings };
}
