# Crash Yard — plug-in slots (pkg29)

Alok builds soil, trees, grass, weeds, plants, mountain soils and rock textures elsewhere. The game has **five clean slots**. Each slot is ONE file in `src/modules/`. Since pkg28 four are filled (soil set, soil, mountain soils, rock skin: see `docs/SOIL_INTEGRATION.md`); `vegetation.js` still says `export default null;`. To plug something in, **replace that one file** with the real module (its `export default` is the module). Nothing else in the game changes.

At start `src/modules/index.js` looks at every slot, **checks** what is in it (`check.js`), installs what is fine and tells you in the browser console (and a toast for errors) what it did. A bad module never crashes the game: it is refused with a clear message and the slot stays empty. The report is also in `window.__game.bharat.moduleReport`.

| File | What goes in | Host door | Contract |
|---|---|---|---|
| `soilset.js` | the soils that lie on the map: upgraded Bihar soils + the two mountain soils (colours, moisture, textures) | `Bharat.installSoilSet(set)` | top of `src/engines/bharat/soilset.js` |
| `soil.js` | the soil WITH DEPTH AND LAYERS: digging, tyre prints, dust, heaps, bedrock (physics) | `Ground.install(mod)` (`bharat.soil`) | top of `src/engines/land/ground.js`, `docs/SOIL_MODULE_BRIEF.md` |
| `mountainsoil.js` | where the two mountain soils lie: a function | `Bharat.setMountainSoil(fn)` | above `Regions.setMountainSoil` in `src/engines/bharat/regions.js` |
| `vegetation.js` | 35 trees, grass, 5 weeds, 10 plants | `Vegetation.install(mod)` (`bharat.veg`) | top of `src/engines/bharat/vegetation.js` |
| `rockskin.js` | rock shapes + rock texture for ALL boulders | `Boulders.setSkin(skin)` | above `Boulders.setSkin` in `src/engines/bharat/boulders.js` |

The files are tiny doors; the real description of every member is in the header comment of the engine file named in the last column. Short version below.

## What is gone from the engine (so nothing contradicts)
- My own soil physics: digging, clods, drift/dust, tyre prints, torn grass, heaps. Without a soil module the ground is plain firm ground (`soft()` false, `heightAt()` 0). Skid marks and rubber smoke appear on every ground until the soil module takes over.
- My own grass (instanced blades). Nothing grows until the vegetation module is installed. The ground shader's "far away green average" and the faint crop rows are tied to it (`uVegAvg`): off while no vegetation module is installed, so the ground is the plain soil colour at every distance.
- Gemini's 12 Bihar soils: their textures, strata, physics numbers and the baker (`soiltex.js`, `soilworker.js`, `soilmap.js`) are deleted. What stays is the **map side** (which soil lies where, `regions.js` for the plain, `rivers.js` for the beds) and **flat stand-in colours** with no texture and no physics. They are labelled "(stand-in)" in the HUD and are dropped completely the moment a soil set is installed.
- The only plants left are the old procedural trees of the hand-built home city (Muzaffarpur proving ground and city). They switch off by themselves while a vegetation module is installed (`replacesLegacyTrees`), back on if it is removed.

## 1. Soil set (`modules/soilset.js`)
```js
export default {
  name: 'Bihar soils v2', size: 256,                     // texture px per 1 m x 1 m (default 256)
  // worker: '<source of a Web Worker>',                  // optional: baking off the main thread (see soilset.js)
  soils: [
    { key: 'khadar', name: 'Khadar alluvium', moisture: 0.16,
      colour: { dry: [r,g,b], wet: [r,g,b] },            // LINEAR 0..1: ground colour at dry / wet (far ground = mean)
      mean: [r,g,b],                                      // optional, linear average of the baked texture (default colour.dry)
      stones: 0, rough: [0.9, 0.5], depth: 1.2,           // optional
      aligned: false,                                     // true: the tile is never turned / shifted (ploughed furrows stay parallel)
      tile: 1,                                            // metres one texture tile covers: 1, 2, 4 ... 64 (a power of two)
      layers: [{ end: 0.2, col: [r,g,b] }, ...],          // optional strata
      phys: { swamp: 0.84 },                              // optional, passed to the soil module / HUD untouched
      bake(size) { return { A, B, C }; },                 // textures (or textures: {A,B,C}); may return a Promise
    }, ...
  ],
};
```
- **A** albedo sRGB RGBA8 (alpha = local roughness); **B** r,g = normal x,y*0.5+0.5 with n.xy = -(dh/dx, dh/dv), v along world z; b = crack field; a = height; **C** the cut side profile (optional, may be null). All `size*size*4` `Uint8Array`, **`tile` x `tile` metres of ground** (default 1), tiling.
- Up to 24 soils; the order is the id order. A set with only colours (no `bake`) is fine: flat colours.
- **Which key goes where**: these keys are placed by the map itself: `khadar bhangar tal_clay ploughed paddy` (the plain), `river_bank dry_sand pebble_bed flood_mud damp_sand waterline_mud` (the river channel), `ghat_path` (later, ghats). Keep these names for the upgraded Bihar soils and they land exactly where they did. A key the map does not place (the two mountain soils) gets its weights from `mountainsoil.js`. A map place whose key the set does not have is simply not placed there (the ground shows the region colour); the console says which.
- The checker refuses wrong sizes/ranges/duplicate keys with a message that names the soil and the field.

## 2. Soil with depth (`modules/soil.js`)
The module with layers, bedrock, digging, tyre prints, dust, heaps: members and units in `ground.js` (also `apply(w, x, z)`: the module sets `w.gripS` / `w.rrS` for a wheel that has just met its ground); the brief he gave to the other account is `docs/SOIL_MODULE_BRIEF.md`. The engine hands every hook to it (wheels, particles, tree/fruit dents, the ground shader's state texture) and calls `rebase`, `reset`, `setLegacy` when the world frame moves. If it also draws its own ground texture, it uses `gpu(cam)`.

## 3. Mountain soils (`modules/mountainsoil.js`)
`export default function (c) { c.put('mt_a', w1); c.put('mt_b', w2); }`. Called for every ground sample above 450 m, on any slope or in any jungle patch with `c = { e, lat, lon, ny, steep, rockK, snow, alp, A, forest, kh, cult, n1, n2, m, gx, gy, put }` (`c` is ONE reused object: read it, never keep it). Weights 0..1, total at most `1 - rockK - snow`. The checker dry-runs it on five made-up mountain samples and reports a throw, a bad weight, or a key that is not in the soil set.

## 4. Vegetation (`modules/vegetation.js`)
An object with `init(host)`, `update(dt, focus)`, `draw(r)`, `rebase(sx, sz)`, `reset()`, `dispose()` (every member optional except `draw` or `update`). `host` gives `site(x, z, out)` (height, steepness, moisture, cover code, soil ids, river, built, inside-rock in ONE call), `blocked(x, z, radius)`, `region`, `season`, `world` (physics), `fx`, `T`, `rock`. Flags: `farAverage` (default true), `replacesLegacyTrees` (default true). The module owns its plants, their physics bodies and falling trees; the engine tells it where the player is, where the ground is, and when the world moves.

## 5. Rock skin (`modules/rockskin.js`)
`{ variants: [{ P, N, F }], material, colour, uvScale, load(renderer) }` — any number of shapes (unit space, radius about 1, y up, underside at the lowest y), one material for ALL boulders (his rock texture), `colour(rock)` per-rock tint (return `[1,1,1]` to show his texture untouched). The **physics follows the shape by itself**: the collider is made from whatever mesh is set.

## Testing a module before it goes in
- Replace the slot file, build, open the game: the console prints `[modules] ...` lines. `window.__game.bharat.moduleReport` has the same list, `window.__game.bharat.soilReport` the soil set (placed / not placed / missing, textures on or off).
- A module can also be tried at runtime from the console: `__game.bharat.installSoilSet(set)`, `__game.bharat.setMountainSoil(fn)`, `__game.bharat.veg.install(mod)`, `__game.bharat.boulders.setSkin(skin)`, `__game.bharat.soil.install(mod)`; `installSoilSet(null)` goes back to stand-ins.

## Water / weather engine
Set `bharat.T.wetness = (x, z) => 0..1` (0 = dry). Land and river soils, dust and mud follow from it.

## Honest limits
- Four slots are filled since pkg28; the vegetation slot has only been tested with stand-ins.
- The soil textures bake in a Web Worker (about 12 s in the headless test); until a soil is ready its ground shows flat colour.
