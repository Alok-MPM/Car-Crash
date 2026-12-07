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
