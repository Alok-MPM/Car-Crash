# Soils, soil physics and rock texture (pkg28; pkg29 changes at the end)

Source: Alok's two labs (12 upgraded Bihar soils; 3 jungle / mountain soils) and his rock lab. Generator code and data tables are copied verbatim into `src/modules/soils/` (`bihar_data.js`, `jungle_data.js`, `bake.src.txt`, `rock.src.txt`).

## What is his, unchanged
- All 15 texture generators and data tables (colours, layers, farming, construction, deep strata).
- Bihar soils: his `evaluateSoilPhysics` (bearing, grip, rolling drag, stickiness, repose angle, sink depth) and his rut / footprint stamping.
- Jungle soils: his rut depth formula (rootGrip, moisture, looseBoost).

## What Claude added or assumed (change it if it is wrong)
- Jungle / Shivalik / Sukha Pahad have no grip or drag numbers in his lab. ASSUMED: grip = rootGrip (dry) down to 0.55 x rootGrip (soaked), drag 0.06 (dry) to 0.20 (soaked).
- Wheel load scales the rut: (Fn / 3500)^0.7, kept between 0.55 and 1.5.
- Stone impact (`queryStoneImpact`) is in the code but not wired to the car. Dig / dump / level / compact are simple versions (no tools in the game yet).
- Tyre dust, spray and mud: see "pkg29" below.

## Where each soil lies (map rules, Claude's)
- Plain: khadar near big rivers, bhangar away from them, tal clay in the tal / chaur depressions, ploughed and paddy in fields.
- River channel: bank face, dry sand, damp sand, waterline mud, pebble bed, flood mud.
- Jungle: forest belts (approximate layout, not survey data) and patches along rivers (none on the Patna - Hajipur - Sonpur home ground).
- Shivalik: hills and slopes with rain and trees. Sukha Pahad: dry or high ground and the steep slopes of any hill.
- Outside the Bihar frame (only a border strip can be reached today): a simple stand-in with the plain soils at 0.62 strength.
- `ghat_path` is not placed yet (no ghats yet).
- The mountain is one height field. His layers are drawn on cut sides (pits, ruts) under the surface; a slope that breaks away and slumps is NOT simulated.

## Rocks
- His rock texture on all boulders (baked in a worker), tinted by his five rock types. The type choice rule is Claude's. His normal map is not used.
- Shapes and colliders are the engine's (collider made from the drawn mesh).
- River stretches in or beside hills are packed: up to three rocks per 14 m cell near the player, 1,800 rocks at most. For a water engine: `bharat.boulders.list` holds every rock within 420 m (x, y, z, s); colliders exist within 80 m.

## pkg29 (2026-12-22 .. 2027-01-01)
- All land and river beds are dry (moisture 0.06) until a water / weather engine sets `bharat.T.wetness`.
- Particles were redone at Alok's request (his words: Gemini had them wrong). Claude's numbers, per soil, in the `THROW` table of `modules/soil.js`: dust amount, hang time, grain throw; dry sand throws much spray and less dust. His soil physics (grip, drag, ruts) is unchanged.
- The patch of soil with depth has a hanging skirt and blends into the land at its rim.

