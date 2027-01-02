# Crash Yard — World Plan (foundation first)

Written 2026-12-06 with Alok. Purpose: decide the foundation once, so adding roads, rail, buildings, NPC construction or mandirs never means rebuilding the map or moving things.

## 1. Rules that never change
- Scale is strictly 1:1. Time: 1 game hour = 10 real minutes (24 h day = 4 h real). Start 07:00.
- Every object has a permanent address: latitude / longitude (plus ground-relative height). The local metre frame is only a view that follows the player; nothing is ever stored in it.
- The world is a stack of layers. A layer may read the layers below it, never above. New content is added as a new entry in a layer; old entries are never edited to make room.
- The saved world is only CHANGES on top of the real base (sparse edits), never a copy of the whole ground.
- The player never teleports (dev panel excepted). Everything shown is real in-game footage; no faking, no hiding flaws.
- The engine is the brain; Gemini / other accounts design modules; Claude integrates them faithfully (does not redesign them).

## 2. Layers (bottom to top)
| L | Layer | Status |
|---|-------|--------|
| 0 | Terrain: real DEM heights | done (Bihar, Terrarium tiles) |
| 1 | Ground: soil strata (topsoil … bedrock ~100 m), material codes, physics | soil module being written (other account); integrate when delivered |
| 2 | Water: rivers (dry channels with depth now), later water engine | channels done; water later |
| 3 | Corridors: highway, rail, city roads, canals | highway done (Patna–Muzaffarpur test route); rail / city roads / canals to follow the same engine |
| 4 | Zoning plan: parcels typed town core, old bazaar, colony, village, farm, ghat belt, mandir plot, highway strip | draft below |
| 5 | Buildings and objects placed in parcels | building engine exists; placement follows zoning |

## 3. One owner of the ground height (Earthwork registry)
Anything that changes the ground (highway embankment, rail bed, building plinth, ghat steps, canal, a pit dug by a JCB) registers: footprint, target level, side slopes, material of the fill.
The ground height function = natural terrain + registered earthworks. Nothing else may modify height.
Two ways to create the same earthwork, writing into the same edit store:
- Instant: the pre-built world far from the player appears as if it was always there.
- Live: NPC machines dig, truck, fill, compact in front of the player, in the same stages.

## 4. Construction stages (every building, road, mandir)
0. **Bhumi poojan** — mandatory first stage before anything is dug, for every construction including mandirs (pandit, kalash, nariyal, offering). Nothing is dug until it is done.
1. Marking / survey  2. Clearing  3. Excavation  4. Base (gravel, sand bed, PCC)  5. Foundation  6. Structure  7. Finishing.
Updates later appear in the game as this construction sequence, so players feel it was always like that.

## 5. Corridors
Road, rail and canal share one engine: alignment (waypoints + fillets) → profile → formation (soil first, then the road) → cross-section (only the section differs: lanes + barrier, rails + ballast + poles, channel).
Crossings (bridge, underpass, level crossing) are decided in one place. The rail route is reserved in the plan now, even before it is built.

## 6. Zoning plan draft (home zone Patna – Hajipur – Sonpur, 3 km dense + ~12 km sparse ring)
- Maa Ganga ghat belt (stairs, chhatris, mandir plots) → old bazaar behind it (tight lanes) → colonies (houses with lawn + parking set back from the road) → highway strip (pump, dhaba, toll) → villages and farms in the ring.
- A mandir plot at every ghat and village crossing; mandir is the identity of every place.
- Real geography decides placement. The plan is a data file on real coordinates.

## 7. Recording and replay
- In-game video recorder (pkg20): game canvas + sound, written to device storage while recording, Save to Downloads. File name carries date and build number.
- Replay with slow motion (later): record every moving body's position/rotation (small file, shareable); players can make accident/story scenes and upload them. The recorder hook goes into the engine early.

## 8. Open decisions
- Final zoning of the 3 km core (to be decided with Alok).
- Real rail alignment source (GPX / route data).
- Which machines and NPC jobs the first construction demo needs.

## 9. Plan change 2026-12-14: "Bharat in Bihar"
Why: two people, free plan, little time: not even one state can be done properly state by state. Decision (Alok): put the best of all states inside Bihar's own map, designed by us, nothing left empty; when money comes, build resources and unlock the real states one by one.
- Stays real: Bihar's outline, real heights, the real Ganga / Gandak / Son / Kosi courses, Patna - Hajipur - Sonpur home zone, 1:1 scale, no player teleport.
- Becomes designed: extra regions placed where Bihar's real land already fits them best (north-west Himalaya with Maa Ganga's udgam, Terai Sal jungle, Mithila orchards and tal, north-east tea gardens and Kosi sands, east Bengal-style ghats, south-west Kaimur/Rohtas with waterfalls and a dry "Rajasthan-lite" patch, Gaya - Rajgir, south-east red-soil hills).
- Rule: every designed region is a self-contained REGION PACK (one data file: height stamp over the real DEM, soil ids, tree rules, hero places, names). When the real state is built later, its pack is replaced or moved without touching the rest.
- Designed places that are not the real thing are labelled "sankshipt roop" on the map and in captions (for example Gangotri-type udgam in the north-west), so nothing pretends to be real geography.
- Water is made by Alok on the other side; trees are made by Gemini in batches of 3 species (prompt written in chat); Claude integrates and places by rules (altitude, slope, river distance, village distance).
- Build order: one thorough vertical slice first (the film corridor: north-west udgam valley, river line to the Sonpur - Hajipur sangam, Patna ghat), then zone by zone.
- 2026-12-14 11:00 refinement (Alok): the mountain belt runs along the whole NORTH border (Nepal side) and wraps round the east tip (Kosi / Kishanganj); the WEST side stays plain (no extra height). Real Kaimur / Rajgir / Gaya hills in the south keep their real heights. Only one hero valley (Maa Ganga udgam, north-west) gets full detail; the rest of the belt is cheap (fewer trees, distance fog) to save work.
- Trees: the v4 file "Indian Tree Wall Physics v4" (Gemini, debugged) is the quality bar and the source of the tree-fall physics (root pull, wall lean, bricks). Its physics is not in the game yet (checked in src: no root-pull code); integrate it with the game's trunk bodies after the new tree looks are accepted.

## 10. Himalaya belt and Maa Ganga udgam (built in pkg25) — `src/engines/bharat/design.js`
What it is: a designed mountain belt that lifts the real ground (it never lowers it): `height = smooth-max(real DEM, designed)`. Every DEM consumer (terrain, minimap, Bihar map, highway, bharat.js) goes through `Dem.bicubic`, so one hook (`HOOK` in dem.js) covers all. Cost: build about 150 ms, about 1-2 microseconds per height call inside the belt, none outside.
- Where: along Bihar's NORTH border from the Gandak corner (outline index 360) round the east tip (down to about 25.5 N); strength fades to zero toward the west (lon 83.8 - 84.15 E) and the far south-east, so the west stays plain. The belt starts roughly 35-60 km north of the Muzaffarpur-side plain; the home zone is untouched.
- Shape: signed distance `s` to the border (km, plus = inside Bihar) gives the envelope T(s) (crest about 5,500 m a little north of the border, 1,000 m at 26 km inside, 50 m at 50 km, nothing at 58 km); the surface is a domain-warped, ridged, erosion-damped multifractal (7 octaves, finest about 270 m) times that envelope. Slopes (30 m grid): p50 15 deg, p90 45 deg, p98 66 deg (the steepest 0.5 percent are near-vertical rock faces at 4,000-4,800 m, inherent to the noise; nobody drives there).
- (REPLACED in pkg26, see section 11) Rivers: real river routes cut gorges through the belt (valley raster, floor + 0.7 slope), virtual northward valley extensions for rivers that end at the belt foot. When real OSM routes arrive the valleys are re-carved (`Rivers.onChange`).
- **Maa Ganga udgam (sankshipt roop)**, the hero valley: axis `UDGAM.axis` (north-west tip, about 32 km long, winding by up to 0.9 km), head 3,800 m, mouth 95 m at the Gandak. The bed is `bed(l)`: smooth steep profile plus four stepped waterfalls (jharne) at 20 / 40 / 60 / 80 percent of the length with drops 55 / 40 / 30 / 22 m over about 50 m each. Walls keep all of the mountain's own ridges and gullies, scaled by `g` (steep at the floor, rounding into the mountain; Wv 2.5-3.5 km), and the massif around the head is lifted by up to 1,400 m so the source sits under high peaks. The falls are only bed steps: **the water itself comes from Alok's water engine** (it must use `UDGAM`/`Design.bed(l)` for the fall positions).
- Soil / snow: `regions.js` fades plain soils out above 450-1,000 m, grass-to-rock above 3,200 m (lowered by 550 m north of 26.3 N), rock on steep slopes. (pkg29: no painted snow; snow and glacier will come from Alok's weather / water engine.)
- Terrain mesh: skirts are relief-aware (`terrain.js`): they hide LOD cracks on steep ground.
- Labels: "Himalaya (sankshipt roop)", "East Himalaya hills (sankshipt)", "Maa Ganga udgam (sankshipt roop)" on the Bihar map, "Udgam (sankshipt)" on the minimap. Dev places: Udgam upper valley / jharne / gorge / mouth, Himalaya foothills, East Himalaya hills (Bihar panel).
- Known limits (honest): (1) terrain is only drawn about 6.2 km around the camera and the exponential fog washes out beyond about 2 km, so the far mountains are not visible from the plain yet: a far-terrain / horizon layer and altitude-thinned fog are the next terrain job. (2) The mountain is procedural, not a real DEM: ridge networks are noise-like (a few loop-shaped creases), a real erosion pass would be better. (3) Steep faces show stretched textures (planar projection); triplanar rock is future work. (4) Not yet tested on the tablet GPU (headless software GL only). (5) Test with a flat synthetic plain (`FLAT=75` in `tools/tiles.js`), otherwise the synthetic real terrain at 27 N dominates.


## 11. Rivers that only run downhill, crags, boulders, solid ground (built in pkg26)
Alok's 2026-12-16 notes: water must never climb a slope (a mountain in mid-river is a mistake: the river goes round it), the mountains must be crooked and rocky like the photos, a river network like nerves, waterfalls, big rocks, and the ground must not be a paper sheet.
- **Drainage network (`hydro.js`, used by `design.js` `setRivers`)**: the designed mountain is sampled on a 1 km grid, hollows are BREACHED (a notch through the lowest rim, never filled into a flat plateau), water is routed (D8 tree, contributing area), streams start at 5 km2 (20 km2 on the foot slope; the flat foot below 30 m above the plain has no streams of its own). Every stream's bed is cut from the mountain surface, never rises downstream (`SMIN` 0.004) and its width and depth grow with the catchment. Stream paths are smooth B-splines (not 1 km zigzags). Steep reaches get waterfalls (at most one step of 45 m per reach, about 35 % of reaches that drop 40 m or more). Valley walls rise from the bed at slope 0.7 times a relief factor, so the mountain keeps its ridges and gullies.
- **Real river routes** (`Rivers.rivers`, Gandak / Kosi / Bagmati / Kamla / Mahananda ...): each part is oriented downstream (the end with less mountain), cut into 400 m samples and given a bed profile first (`_routes`): never rises downstream (min 0.3 m/km), climbs at most 35 m/km (a deep gorge where the designed mountain is higher, water cuts down), follows the surface minus 45 m otherwise; a river's SOURCE is where the bed would have to stand 40 m clear of the ground (nothing further up is carved by the belt). The tributaries join these beds. Bed width = the river's own width (up to 3 km), a little narrower high up. Checked: every real route in the belt has 0 downstream rises (tools: `scratchpad/hy/mono2.mjs`), no stream segment floor rises downstream, no NaN in 300 000 belt samples, 0.9 us per height call, 0.33 s to build at start (and again when the OSM routes replace the baked ones).
- **Hooks for the water engine**: `design.falls` = list of waterfalls `{x, y (z12 pixels), drop (m), f (bed height at the lip), A (catchment, cells)}`; `design.net` = the stream segments (`ax, ay, bx, by` z12 pixels, `fa, fb` bed height, `wa, wb` half width m, `sl` wall slope) plus `UDGAM` / `Design.bed(l)` for the hero valley. The glacier: the heads of the streams (cells at the top of the tree with the highest `Df`) are where glacier snouts should be fed in. Alok's own water / glacier engines replace the look and the flow, the bed heights and routes stay the data.
- **Crooked, crags** (`terrain.js` `_crag`, `design.js` `_U`): range front wobble, 60 km massifs and saddles (T x 0.82 .. 1.04), ridged ribs from 300 m down to 50 m and layered strata ledges (26-50 m treads), growing with height (from 800 m, full by 2,600 m) and relief; plain and low hills (Kaimur, Rajgir) untouched. A function of position only, so all LODs agree. Alok's mountain soil (`pahad ka mitti`) replaces the colours later (regions.js rules stay).
- **Boulders** (`boulders.js`): lumpy stones, PLACEHOLDER SHAPES until Alok's rocks arrive (replace `makeVariants()` only). Rules: height, steepness, mountain river beds (water-worn, paler), none on construction stamps; up to 16 m; fixed physics boxes for the ones of 1.3 m and up within 80 m.
- **Solid ground**: skirts are at least 3 m deep; the collider is the analytic height (solid below). The ground mesh is drawn from both sides ONLY while the camera is under the surface (then it shows darker earth, never the world through it). (Two-sided all the time drew dark dashed lines on slopes, so it is switched.) Landslide physics later; thickness for it is the same function.
- **NPC roads cut into mountains (next)**: the cut and fill are Earthwork stamps (applied after the design in `Terrain.h`, so a cut lowers the mountain and a fill raises it); the NPC builder will register a stamp for the cut first, then the road construction. Not built yet.
- Known limits (honest): (1) real routes beyond the belt's north flank (the design falls off north of the crest) are not carved by the belt: a shallow groove only; (2) the belt is procedural, not a real DEM; (3) steep faces stretch the textures; (4) boulders are placeholders and their colliders are boxes; (5) far mountains are still not visible beyond about 6.2 km / the fog; (6) not tablet-tested yet.

## 12. Plug-in slots, boulder colliders, ground mesh = ground physics (built in pkg27)
Alok's 2026-12-17 / 12-19 notes: his soil (with depth and layers), 35 trees, grass, 5 weeds, 10 plants, the two mountain soils, the rock textures and the upgraded 12 Bihar soils are made elsewhere and will be handed over. "Clean rakho jisse ki contradict na kare do alag alag code."
- **Slots** (`src/modules/`, one file each, all `export default null` for now; contracts and how to replace a file: `docs/PLUGIN_SLOTS.md`): soil set, soil with depth, mountain soil function, vegetation, rock skin. `modules/check.js` looks at a module before it is installed and refuses a bad one with a message; `modules/index.js` installs them at start.
- **Removed**: the engine's own soil physics (digging, clods, dust/drift, tyre prints, torn grass, heaps) and its own grass; Gemini's 12 soils (textures, strata, physics, baker). The engine ground is `engines/land/ground.js` (`Ground`): neutral until a soil module is installed. The map keeps only the PLACEMENT of soils (`regions.js` plain, `rivers.js` channel) and flat stand-in colours (`engines/bharat/soilset.js`) so a river bed does not look like farmland. HUD names say "(stand-in)". A soil set installed through `Bharat.installSoilSet` replaces all of it (colours, moisture, names, textures, flags).
- **Nothing green that does not grow**: the far-away green average and the crop rows in the ground shader are tied to `uVegAvg` (1 only while a vegetation module is installed); HUD names no longer say "grass" or "crop".
- **Boulder collider = the drawn rock** (`boulders.js`): the physics is made FROM the rock's own mesh: stepped column boxes (grid 2 / 4 / 7 / 12 cells by size), each box from the highest underside to the middle of the top surface, one persistent body per rock (not rebuilt every 30 frames as before), rocks of 0.7 m and up within 80 m (<= 220 bodies, <= 2,400 boxes). Measured against the drawn mesh: boxes at most 1.7 % outside the mesh, median surface error about 0; a lone 8 m rock is within -0.55 .. +0.3 m (p10..p90). Honest limit: steps up to about 0.5 m on 8 m rocks, and 1.4-4.5 m only at the steep rims of the giants. A clear zone (`clear(x, z, r)`, 40 m) keeps the car from being put inside a rock when it is placed or teleported.
- **Why the car looked like hovering beside the rocks**: the old collider box was about 0.62 s half-extent while the drawn rock was 0.74-1.4 s, and the ground mesh (4 m grid) differed from the analytic ground the physics uses by RMS 0.63 m / max 1.7 m on steep rocky ground (crag creases, ledge risers, a 6 m noise octave). Fixed at the source in `terrain.js` (rounded ridges, ledge height scaled by relief, finest noise octave dropped on rough ground): RMS 0.10 m, max 0.37 m.
- Not yet done: his real modules, rock textures, NPC mountain-road earthwork, the far-terrain horizon, v4 tree-fall physics.

## 13. Alok's soils in the game (pkg28, 2026-12-20 .. 22)
"Abhi sirf soils add karo sab jagah ... apna physics mat daalna ... nadi ke route mein bhi patthar bhar bhar ke daalna pahad side wala."
- 15 soils with his textures and physics, rock texture on the boulders, jungle patches beside rivers, packed boulders on hill-side river stretches. Details and assumptions: `docs/SOIL_INTEGRATION.md`.
- Fixed on the way: a hole in the ground when the camera was far from the car; tyre dust that hid the view; a crash when a spinning wheel threw clods; soil texture only near the car.
- Next: grass, 35 trees, 5 weeds, 10 plants (his files), then the water engine.

## 14. Alok's tablet test of 2026-12-22 / 24 (pkg29)
- **Dry land**: base moisture 0.06 everywhere, river beds included (`terrain.js` `DRY`). For the water / weather engine: set `bharat.T.wetness = (x, z) => 0..1`; moisture, damp river soils and mud follow from it (soils refresh as their tiles are rebuilt).
- **No painted snow or glacier**: soil and rock up to the top; rocky ground takes the dry hill soil.
- **No thin sheet seen through on curves**: the 36 m soil patch blends into the land mesh at its rim and has a 1.5 m hanging skirt.
- **Boulders on flanks**: flank up to 1.6 m, gentle ground 2.4 m, tops 7 m, river beds 16 m; flank rocks are tipped with the slope and half buried. One or two perched blocks (2.6-4.2 m) per steep 600 m block with rubble below (they look ready to slide; they do not move yet).
- **Maps**: river beds brown at true width with the width written; no blue.
- **Dust, spray, mud** (`modules/soil.js` `THROW`, `core/fx.js`): per soil; dust only when dry, mud in proportion to moisture; the car picks up dust / mud (`body.dirt`), Repair gives a clean car. Asphalt keeps rubber smoke.
- Fixed: black skid ribbon drawn across the sky after a jump.


## 15. Alok's tablet test of 2027-01-01 (pkg30)
- **Standing curtain walls on the mountains**: fixed in `design.js` `_valley`. Near streams were looked up only within about 750 m, so a deep gorge stopped mattering all at once and the ground jumped hundreds of metres. Each stream now fades into the far field (the lowest ceiling of all streams), and ridges stand at most 120 m above it. Measured with a test gorge at 26.5728N 85.8430E: worst rise across 60 m went from 443 m to 147 m (the same as the mountain without a river).
- **Thrown soil**: fewer and smaller lumps, low short arcs, no swelling in flight, ground colour and ground lighting. Soil never passes through a car (`core/fx.js`): it splats on bodywork, or is knocked down under the floor and carries on. Dust is unchanged.
- **Dry ground is matte**: damp patches, dark ruts and reflections need moisture.
- **No black marks on soil**: body hits on soil dent it and raise its dust; road gouges and craters are for hard ground only.
- Known limit: at very high speed far ground can look rough for a moment while chunks are built; steep faces still stretch the textures a little.
