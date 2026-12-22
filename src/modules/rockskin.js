// ROCK SKIN (pkg28): Alok's mossy rock texture (createMossyJungleRockTextures of his jungle lab, copied verbatim in soils/rock.src.txt) on EVERY boulder, and his five rock types as the per-rock tint
// (granite, basalt, sandstone, slate, jagged: the base RGB multipliers of his spawnSolidJungleRock). The shapes and the colliders stay MINE (boulders.js: stepped column boxes from the rock mesh):
// his rock physics was faulty, so none of it is used; only his texture and his tints.
// WHICH TYPE GOES WHERE is my rule (his lab places them by hand): river stones are basalt / granite / slate (water-worn, dark), high rock (above 2500 m) is jagged / granite / basalt, the rest is granite, sandstone
// (reddish laterite), slate and some basalt. The texture is baked in a Web Worker a moment after start; until it is ready the rocks are plain grey stones.
import ROCKSRC from './soils/rock.src.txt';

const TYPES = { granite: [0.88, 0.87, 0.84], basalt: [0.46, 0.47, 0.50], sandstone: [1.05, 0.72, 0.52], slate: [0.72, 0.74, 0.72], jagged: [0.76, 0.72, 0.66] };   // his tints, verbatim
const hash01 = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const typeOf = (b) => {
  const t = b.t;
  if (b.river) return t < 0.4 ? 'basalt' : t < 0.8 ? 'granite' : 'slate';
  if (b.e > 2500) return t < 0.5 ? 'jagged' : t < 0.85 ? 'granite' : 'basalt';
  return t < 0.3 ? 'sandstone' : t < 0.7 ? 'granite' : t < 0.85 ? 'slate' : 'basalt';
};
const GLUE = `
self.onmessage = function () {
  try {
    var t = createMossyJungleRockTextures(), cv = t.rockDiff.image, im = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
    self.postMessage({ w: cv.width, h: cv.height, data: im.data.buffer }, [im.data.buffer]);
  } catch (e) { self.postMessage({ error: String((e && e.message) || e) }); }
};`;

const material = { kind: 13, base: [1, 1, 1], rough: 0.92, texScale: 1, tex: null };
export default {
  name: 'Alok rock skin (mossy rock texture, 5 rock types)', version: 'pkg28',
  material,
  uvScale: 1 / 3,                                                       // his texture repeats every 3 m of rock
  colour: (b) => { const c = TYPES[typeOf(b)], tone = 0.85 + hash01(b.id) * 0.26; return [c[0] * tone, c[1] * tone, c[2] * tone]; },     // his toneShift 0.85 .. 1.11
  load(r) {
    const put = (w, h, data) => { material.tex = r.makeTex(w, h, new Uint8Array(data), { repeat: true }); };
    try {
      const url = URL.createObjectURL(new Blob([ROCKSRC + GLUE], { type: 'text/javascript' })), wk = new Worker(url);
      wk.onmessage = (e) => { wk.terminate(); URL.revokeObjectURL(url); if (e.data.error) console.error('[rock skin] bake failed: ' + e.data.error); else put(e.data.w, e.data.h, e.data.data); };
      wk.onerror = (e) => { console.error('[rock skin] worker failed', e.message); wk.terminate(); };
      wk.postMessage(1);
    } catch (e) { console.error('[rock skin] no worker', e); }
  },
};
