# Game connector (MCP): Claude plays director and tuner

Decided with Alok on 2026-12-10. Talk first, build after; nothing of this is built yet except the pieces listed under "Already in the game".

## What it is
- A small server on the internet (an MCP server) with one URL. A player adds the URL once in Claude (custom connector; the free plan allows one) and then simply chats. Claude is the only AI supported for now (Gemini's custom connectors are US-only and English-only, ChatGPT's plan requirements were not confirmed).
- No JSON, no scripts and no code for players. The commands between Claude and the game are internal and never shown.
- Pairing: the game shows a short code, the player tells Claude "connect K7M2QX".
- A relay (planned: Supabase, which Alok already uses) carries commands to the game page and short results back. The game must be open and visible; commands wait in a queue until the game is in front, then play.

## What Claude gets on connect (one compact table, read once)
Cars, engines, tuning parts, and for each its power, weight, price and limits. So "I want a car that does 400 km/h" is answered by Claude choosing parts, not by the player reading menus.

## Tools (few, small, on purpose: tool text costs tokens in every chat)
1. `connect(code)`: returns the garage table and the rules for talking to the player.
2. ~~`tune(plan)`~~ **dropped (2026-12-13)**: Alok has tuning/engines built separately on another account. The connector no longer needs it; it can be added later if that module's results are exposed.
3. `film(plan)`: shots (name, subject, seconds), start/stop recording, plus "recipes" such as "film every construction stage for 15 s with these shots". The game side of the construction recipes exists since pkg24 (`__game.film`, see docs/FILM_CONTRACT.md): `film.cfg` (auto-film, speed, clip length), `film.status()`, `film.runStage(siteId, stage)`, `film.retake(label, shots)`, `film.checkpoint`, `film.selfTest(siteId)`, `film.hist`. The connector only has to call these and read back the one-line results; it adds no film logic of its own.
4. `status()`: short state (car, speed, recording, last clip). No pictures unless asked.
Results are one line ("6 shots, 38 s, saved 14 MB").

## Rules written into the connector's instructions
- After a tuning order: tell the player to go to the game and stay there; the work plays while they watch; then ask them to drive and say how it feels.
- Never narrate JSON. Short, plain answers. Keep tool calls few.

## Recording
- Claude cannot film from its own sandbox (no GPU), so the player's device records, directed by Claude. The in-game recorder is the product: no screen recorder, no buttons in the picture, sound included, saved straight to the device.
- Director vocabulary already in the game: establish, chase, low side, front, orbit, drone, flyby, hood, impact.
- Construction films: Claude sets a recipe once, then the game films every stage by itself while it is open (needs the stage events in SOIL_MODULE_BRIEF.md). Stage 0 is always the bhumi poojan.
- Claude cannot see the clip; the player judges and Claude changes only the shot that was wrong.

## Safety and cost
- Commands are a fixed whitelist with validated numbers; no code from the connector is ever run in the game.
- Each player pays only with their own Claude account. The relay does almost nothing, so it stays on a free tier.

## Already in the game (pkg20 to pkg22)
In-game recorder with correct clip length, auto director (Cinematic camera), sound check (Test sound button, per-clip sound line), WebM option, clip recovery after a crash.

## Order of work
1. Recording sound and lag (done in pkg22, needs the tablet test).
2. Garage table (`tune` dropped, see above).
3. Relay + connector (pairing, queue, short results).
4. `film` with recipes, and construction stage events once the soil module is in.

## Camera lag investigation (2026-12-12, pkg23)
- Tablet report: TV cam and Cinematic lag, chase cam and plain recording are fine.
- Measured off-device (headless Chromium, software GL): draw calls, triangles, shadow draws, ground streaming, director CPU time, and TAA still-vs-moving path show NO extra cost for TV / cinematic compared with the chase cam. So the cause cannot be read from the sandbox.
- pkg23 adds the answer-on-the-device tool: Garage > Settings > Perf Lab now first times every camera (chase, far chase, TV, 8 cinematic shots) with the same car in the same place, then times each feature (shadows, grass, trees, buildings, soil, resolution, TAA...) inside the slowest camera. One screenshot of that table tells which camera is slow and what makes it slow.
- Small safe changes kept from pkg22: ground streaming anchor stays near the car for TV / cinematic cameras, TAA history restarts on camera cuts, director prefers following shots when the frame rate is low.

## Construction film system (2026-12-14, pkg24)
- Built: a site contract (docs/FILM_CONTRACT.md), a film controller (one clip per stage, establishing and reveal shots, worker/machine following, time-lapse, retakes from checkpoints, a repeatability self-test, a clip log and .srt captions) and a clearly labelled placeholder site (coloured boxes) to try it on the tablet. Settings > Construction films.
- Not built: the real construction module (other account). The connector will drive `film` the same way the Settings buttons do.
