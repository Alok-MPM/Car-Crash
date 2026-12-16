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
- Rivers: real river routes cut gorges through the belt (valley raster, floor + 0.7 slope), virtual northward valley extensions for rivers that end at the belt foot. When real OSM routes arrive the valleys are re-carved (`Rivers.onChange`).
- **Maa Ganga udgam (sankshipt roop)**, the hero valley: axis `UDGAM.axis` (north-west tip, about 32 km long, winding by up to 0.9 km), head 3,800 m, mouth 95 m at the Gandak. The bed is `bed(l)`: smooth steep profile plus four stepped waterfalls (jharne) at 20 / 40 / 60 / 80 percent of the length with drops 55 / 40 / 30 / 22 m over about 50 m each. Walls keep all of the mountain's own ridges and gullies, scaled by `g` (steep at the floor, rounding into the mountain; Wv 2.5-3.5 km), and the massif around the head is lifted by up to 1,400 m so the source sits under high peaks. The falls are only bed steps: **the water itself comes from Alok's water engine** (it must use `UDGAM`/`Design.bed(l)` for the fall positions).
- Soil / snow: `regions.js` fades plain soils out above 450-1,000 m, grass-to-rock above 3,200 m (lowered by 550 m north of 26.3 N), rock on steep slopes, snow from 4,900 m.
- Terrain mesh: skirts are relief-aware (`terrain.js`): they hide LOD cracks on steep ground.
- Labels: "Himalaya (sankshipt roop)", "East Himalaya hills (sankshipt)", "Maa Ganga udgam (sankshipt roop)" on the Bihar map, "Udgam (sankshipt)" on the minimap. Dev places: Udgam upper valley / jharne / gorge / mouth, Himalaya foothills, East Himalaya hills (Bihar panel).
- Known limits (honest): (1) terrain is only drawn about 6.2 km around the camera and the exponential fog washes out beyond about 2 km, so the far mountains are not visible from the plain yet: a far-terrain / horizon layer and altitude-thinned fog are the next terrain job. (2) The mountain is procedural, not a real DEM: ridge networks are noise-like (a few loop-shaped creases), a real erosion pass would be better. (3) Steep faces show stretched textures (planar projection); triplanar rock is future work. (4) Not yet tested on the tablet GPU (headless software GL only). (5) Test with a flat synthetic plain (`FLAT=75` in `tools/tiles.js`), otherwise the synthetic real terrain at 27 N dominates.

