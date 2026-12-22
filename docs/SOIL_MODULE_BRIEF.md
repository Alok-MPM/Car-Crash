> pkg28: the soil module is now in `src/modules/soil.js`, built from Alok's two labs. See `docs/SOIL_INTEGRATION.md`.

# Soil / excavation module — what the host game needs (integration brief)

For whoever writes the soil module. The host game (Crash Yard, hand-written WebGL2, runs on a Samsung Tab S10 FE+ browser, 30 fps target) will plug the module in without redesigning it. Deliver the module's own logic as plain JS (ES module, no libraries) plus a small demo page, and keep the points below true so the plug-in is a thin adapter, not a rewrite.

## Update pkg27: what the host looks like now (read this first)
- The engine has NO soil physics and NO grass of its own any more, and Gemini's 12 Bihar soils are gone (the textures, strata and physics numbers). The host side is `src/engines/land/ground.js` (`Ground`): it hands every hook of the contract below to your module once it is installed (`src/modules/soil.js`), and answers "nothing special / plain firm ground" without it.
- The soils that lie on the MAP (the upgraded Bihar soils + the two mountain soils: colours, moisture, textures) are a separate door, the **soil set** (`src/modules/soilset.js`, contract at the top of `src/engines/bharat/soilset.js`). Your depth module can read them through `host.win` (soil ids per ground cell) and `host.soilSet.info(id)` (key, name, phys, layers, depth); the ids are indexes into the installed set (id = index + 1, 0 = region ground).
- Plug-in procedure and what is checked: `docs/PLUGIN_SLOTS.md`.

## Coordinates and units
- Metres. x = east, z = south, y = up. The module knows nothing about latitude/longitude; the host converts.
- The host owns the natural terrain (real elevation). The module works on top of it as DEPTH below the surface.

## What the module must expose
1. `heightAt(x, z)` → current surface height offset (metres) relative to the natural surface (negative = dug, positive = piled). O(1), no allocation. Called many times per frame by physics (tyre contacts) and by the terrain mesh builder.
2. `materialAt(x, z, depth)` → material id of the layer at `depth` metres below the CURRENT surface (topsoil, subsoil, clay, sand, gravel, murram, rock, bedrock, and construction materials: compacted fill, sand bed, PCC, asphalt). Plus `surfaceMaterial(x, z)` for tyre friction, dust, mud, colour. O(1).
3. `layerColumn(x, z)` → the stack of layers (material + thickness) down to bedrock (~100 m). Default stratigraphy comes from the host per place (alluvial Bihar: khadar near rivers, bhangar uplands, etc.); the module may have its own default if the host gives nothing.
4. Tools, called by machine/NPC code (not part of the module): `dig(tool, x, z, yaw, depthLimit)` returns the removed volume per material (a bucket load that can be carried and dumped); `dump(x, z, material, volume)`; `spread`, `level(x, z, r, targetHeight)`, `compact(x, z, r)`. A tool is `{shape: 'bucket'|'blade'|'auger'|'tyre', width, depth, force}`.
5. Events for sound and particles: `onDig`, `onDump`, `onCollapse` (slope slump when a wall is steeper than the material's angle of repose).
6. `serialize()` / `deserialize()` of CHANGES ONLY (sparse edited tiles). Never the full 100 m column, never untouched ground.

## Performance and memory (hard limits)
- Only an active window around work sites and around the player is simulated (about 30–50 m radius). Everything else is a frozen snapshot (no per-frame cost). API: `activate(centre, radius)`, `freeze()`.
- Fine cells near (0.5 m), coarser far. Memory cap about 64 MB total. No per-frame allocation. Average cost when idle under 1 ms per frame.
- Stored depth below the surface is by layer thickness per column, not a dense 3D voxel grid. Dig only changes the columns it touches. Bedrock is a floor that cannot be dug through in play.

## Rendering contract
- Output a height field plus a material-code texture for the window the player is in; the host terrain shader already samples height and material-code textures at 0.5 m cells, so give the same data in a texture-friendly layout and the host adapter will upload it.
- Pit walls must show the real strata colours of the layers (topsoil, clay, sand, murram...), not one flat colour.
- Real soil colours only (no green paint on the ground; grass blades are separate). Dry soil must not show wet-mud tracks.

## Physics expectations
- Per soil material: grip (dry / damp / wet), sinkage and rolling resistance, cohesion and angle of repose, compaction, dust vs mud response to moisture. The host reads these through `materialAt` / `surfaceMaterial`, so keep them in ONE table that visuals, physics, particles and sound all read.
- A wheel that spins digs a rut; a loaded truck on soft soil sinks more than an empty one.

## Do not
- Do not include machines, NPCs, trees, water or buildings in this module. They call into it.
- Do not assume the construction sequence. The host's construction system starts every construction with a bhumi poojan stage before any digging; the soil module just digs when told.
- Do not require a specific rendering library.

## Please also provide
- A short list of every public function with its inputs and outputs, and a one-page note on what is approximated (so nothing is claimed as real that is not).
- A test page that digs a pit 3 m deep with a bucket, dumps the spoil, compacts a base, and drives a car over it.

## Hooks for the game's recorder (small, but please include them)
The game films construction automatically (see CONNECTOR_PLAN.md). Anything that does visible work should tell the host what is happening, so a camera can be sent there:
- `onStage({ site, name, phase, pos, radius })` where `phase` is `'start'` or `'end'`, `pos` is the centre of the work in the module's own coordinates, `radius` is how big the area is in metres. Stage names are the host's (for example bhumi_poojan, clear, excavate, base, concrete_pour, structure); the module only forwards the name it was given.
- `focus()` on every machine / worker: the current position and heading (so the camera can follow the excavator, truck or mixer), plus a one-word state such as `digging`, `dumping`, `mixing`, `idle`.
- No camera code, no recording code in the module. It only reports.

## Filming (pkg24)
The hooks above (`onStage`, `focus`) are now part of a full film contract: see `docs/FILM_CONTRACT.md` (required `id/info/update/focus`, stage phases `prepare`/`start`/`end`, determinism and time-step rules, optional `eta/prepare/ready/begin/nextStage/checkpoint/restore/hash/mute/shift`). Run Settings > Construction films > Check module before delivering.
