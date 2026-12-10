# Scene Studio — how players (and we) make cinematic stories

Research done 2026-12-09/10 on how BeamNG.drive creators build story videos, plus what we copy. Tags: [documented] = official docs, [community] = forums/mods/videos, [judgement] = engineering opinion. Facts marked documented that the author checked personally: replay saves a simulation recording (not video) and the Path Camera works inside replays.

## 1. What BeamNG gives creators
- **Replay** records the simulation (a .rpl file), not video; any camera can be used when watching it again, so one event can be filmed many times from new angles. It breaks if mods or the game version change. [documented]
- **Path Camera**: a list of markers (position, rotation, FOV, time, smoothing); works inside replays. Free camera, photo mode (time of day, FOV, depth of field). [documented]
- **Flowgraph**: node-based visual scripting (no code, but real logic). A story is a chain of states; triggers, timers, spawning cars/props, AI control, camera, UI messages, win/lose. Mission editor starts from templates (intro / gameplay / outro; drive-to-area + time limit). [documented]
- **Drive Path Editor / Script AI**: draw a path or press Record and drive it yourself; AI cars then follow it with a speed profile and options (aggression, avoid cars, drive in lane, delay). The AI follows the path, it is not an exact 1:1 replay. [documented + community]
- **AI modes**: random, span, manual, chase, flee, follow, stopping, traffic. Navigation graph is built from road splines (drivability, speed limit, one-way, lanes); an NPC picks a route over the graph, drives it with steering and speed limits, and a behaviour label decides its target. [documented]
- **Police**: only the traffic/police group spawn is documented; chase logic (heat level, evade timer) is known from community mods. [community]
- **Dummies / occupants**: nobody "plays" the dummy. It is a seat occupant or prop (official occupants arrived in recent versions; mods add crash-test dummies and a walking dummy). The creator drives the hero car; the others use AI or recorded paths. [documented + community]
- **Disasters**: no fluid simulation. Water is a plane/box whose height is raised over time (flood mod = move the plane up at a set speed; buoyancy and drowning read the plane). Bridge collapse = soft-body objects with a break trigger. Explosions = mods applying radial forces. A real dam break: no source found. [documented + community]
- **Sharing**: in-game mod repository; scenarios packaged as mods. [documented]

## 2. A creator's normal workflow (2 to 5 min story)
1. Pick map, add cars and a dummy mod. 2. Place props and cars; traffic or Drive Paths for NPCs. 3. Record the hero take as a replay and let physics make the crash. 4. Open the replay, build camera paths (still shots, tracking shots, jump cuts), screen-record. 5. Re-film the same replay with different camera paths. 6. Edit outside the game (shots 4 to 8 s, action 2 to 4 s), add sound and music.
Replay + camera paths are GUI work (days to learn). Flowgraph is weeks. Lua only for water/explosion mods. [community / judgement]

## 3. The same idea in other games
Rockstar Editor (GTA V), Source demos / SFM, Garry's Mod demos all record WORLD STATE over time and re-render it with a new camera. A video cannot do that. That is the principle to copy.

## 4. What we copy (ranked by value to ordinary players; cost in a WebGL browser game)
1. **State replay + free camera**: store transforms of every moving body at 20 to 30 Hz, interpolate on playback, re-film any angle. Cheap (without deformation); deformation / destruction needs extra events. NEXT BIG STEP.
2. **Keyframed camera path over a replay** (position, rotation, FOV, time, cuts). Cheap.
3. **Auto-director** (live): DONE in pkg21 (core/director.js).
4. **Record your drive and replay it as an NPC** (ghost, kinematic). Cheap. Real AI-follow later.
5. **One-tap disaster presets**: flood (rise a water plane + buoyancy test), explosion (radial impulse), collapse (breakable joints). Cheap to medium; fluid dam break expensive.
6. **Actors**: dummies/occupants, pedestrians, police with roles. Medium.
7. **Rule cards** ("when X happens, do Y after N seconds") instead of a node editor. Cheap; a tablet node editor is expensive.
8. **AI mode presets** (follow, chase, flee, route) with speed/risk sliders. Cheap with waypoints/road graph.
9. **Slow motion + photo mode**: slow motion exists; photo mode medium.
10. **Share**: video export DONE (pkg20/21); scene/replay file + link next (Supabase).
11. **Starter templates** (intro, gameplay, outro, win/lose). Cheap.

## 5. Our architecture (fits docs/WORLD_PLAN.md)
- **Actor** = anything with a pose that can be filmed (player car, NPC, machine, prop). The director already works on a "subject" object, so any actor can be filmed.
- **Replay file** = actors' poses over time + discrete events (impact, dig, dump, concrete pour, bhumi poojan steps) + the world position in lat/lon. Small, shareable, re-filmable.
- **Scene file** (JSON, lat/lon addressed): actors, recorded paths, rule cards, events (flood, explosion), camera marks. Same file format for players and for our own NPC construction videos.
- **Construction videos**: run the NPC construction once, record it as a replay, film it several times with the director / camera paths (opening river or mandir establishing shot, concrete mixing, base, structure), edit outside the game. Starts with the bhumi poojan stage.

## 6. Roadmap
P1 state replay + slow motion + free camera. P2 camera path over replay + auto-director on replay. P3 actors + recorded paths (ghost NPCs). P4 rule cards + events (flood, explosion, collapse). P5 share scene/replay files, templates.

## 7. Caveats from the research
- No source found for a real dam-break fluid in BeamNG; assume a fast water rise.
- Police pursuit logic is undocumented officially (community mods only).
- One article claims many viral "BeamNG-style" shorts are AI-generated video (unverified).
- BeamNG's Script AI is not a 1:1 replay; for exact actor motion we record poses instead.
