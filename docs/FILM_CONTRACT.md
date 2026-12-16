# FILM CONTRACT: what a construction module must provide so the game can film it

For whoever builds the construction module (NPC engineers, machines, bhumi poojan, the mandir, buildings).
You do NOT write any camera or recording code. You only make your module a **site** that follows this page. The game does the rest:

- one video clip per construction stage (bhumi poojan, clear, excavate, base, structure, roof ...), started by itself;
- the camera goes where the work is (the active worker or machine), opens with a wide establishing shot and closes with a reveal;
- the ground, shadows and physics around the site are kept ready (not around the player's car);
- automatic time-lapse (the game speeds up your clock so a stage fits a clip of about 30 to 120 seconds);
- a log file saved next to every clip (what was filmed, frame rate, stutters) and captions (.srt);
- retakes: a stage can be filmed again from other cameras and shows exactly the same work.

A working example that follows this page exactly is `src/core/filmdemo.js` (coloured boxes, clearly labelled placeholder). Read it first; it is about 120 lines. The real module replaces it, nothing else changes.

Stage 0 is always the **bhumi poojan**. Nothing is built (and nothing is filmed as building) before it. Mandir and every other building start only after it.

## How to hand the site to the game

```js
const site = createMySite(...);            // your object, see below
const r = window.__game.film.register(site);   // in the game code: film.register(site)
// r = { ok, errors[], notes[], report }  - a plain-words report of what is missing
```

In the game, **Garage > Settings > Construction films > Check module** shows the same report on the tablet, and runs the repeatability self-test (below). Run it before every delivery.

## Required (the game refuses the site without these)

| Member | What it does |
|---|---|
| `id` | short string, unique, e.g. `'mandir1'`. Used in clip names. |
| `info()` | `{ pos:[x,y,z], radius, height, maxRadius?, maxHeight?, front? }`. `pos` is the ground centre of the work in **game coordinates, metres**. `radius` is how far the work spreads now (m, > 0). `height` is how tall the building is **right now** (m, >= 0). `maxRadius` / `maxHeight`: size when finished (lets the camera pick a distance that stays right for the whole build). `front`: yaw (radians) the site faces, so the "same view every stage" tripod shot looks at the front. |
| `update(dt)` | advance the module by `dt` **sim seconds**. See "Time" below. |
| `focus()` | list of what the camera may follow: `[{ id, kind, pos:[x,y,z], hdg, speed, state, size }]`. `kind`: 'worker', 'excavator', 'truck', 'mixer', 'crane' ... (free text). `hdg`: yaw in radians. `speed` m/s. `state`: one word ('digging', 'dumping', 'mixing', 'carrying', 'praying', 'idle' ...). **`'idle'` means the camera will not follow it**, so be honest with the state. `size`: rough length in metres (sets the camera distance). May be empty. |
| `site.onStage` | **you do not write this, the game assigns it**: a callback you call, see below. |

## Stage events (how the game knows a stage started)

Call `site.onStage({ site: site.id, name, phase, pos, radius })` (`pos`/`radius` as in `info()`):

- `phase:'prepare'`: **at least 3 s of sim time before** the stage starts. The game uses this to get the ground, the cameras and the recorder ready, so the clip begins cleanly. (Without it the first second or so of a stage can be missed.)
- `phase:'start'`: the stage really starts now.
- `phase:'end'`: the stage is finished (the game films a short reveal of the result, then stops the clip).

`name` is a short stable word with underscores: `bhumi_poojan`, `clear`, `excavate`, `base`, `concrete_pour`, `structure`, `roof`, `finish` ... Names are yours; the game only uses them in file names and captions. One `prepare`, one `start`, one `end` per stage, in this order. The next stage's `prepare` may come before the previous `end` (they overlap) - the game handles that.

## Time (the most important rule)

The game speeds the clock up for time-lapse by calling `update(dt)` with `dt` = real time x speed (up to 32x), but **always split into steps of at most 0.25 s**. So you may get ten calls with `dt = 0.25` in a single frame.

- Your world must not depend on how `dt` is cut up. Moving 8 s in one step or in 480 steps must end in the **same state**. (Typical bug: integrating with `x += v * dt` plus a collision test that only works at small steps.) Make your module a function of the site clock where you can.
- No `Math.random()`, no `Date.now()`, no `performance.now()`, no frame counters in anything that shows or moves. Use a **seeded** random whose state you save in the checkpoint.
- Do not allocate per step in `update` (it can run ten times per frame while recording). Keep one step cheap; budget about 2 ms per call on a mid tablet.
- Machines and workers must not wait for the real camera, the player or the frame rate.

## Optional, but each one removes a visible flaw

| Member | Effect if present | If missing |
|---|---|---|
| `eta()` | sim seconds left in the current stage. The game picks the time-lapse speed itself so the clip is about the length chosen in Settings. | stages are filmed at normal speed. |
| `prepare(stageName)`, `ready()`, `begin(stageName)` | clean start: the game calls `prepare`, waits until `ready()` is true (assets loaded, ground built, workers placed), then starts recording, then calls `begin`. A site that is idle until `begin()` is fine and is the recommended way. | the clip starts when the stage starts; the first second can be missed. |
| `nextStage()` | name of the stage `begin()` would start now, or `''` if none is waiting. Used by the Settings button "Start and film next stage". | that button says nothing is waiting. |
| `checkpoint()` / `restore(cp)` / `hash()` | retakes and the self-test. `checkpoint()` returns **plain JSON data** (no functions, no object references, no meshes): the whole state of the work (clock, every worker and machine, soil state, what is built, the random seed). `restore(cp)` puts the module back **exactly** to that state. `hash()` returns a short string that changes when anything visible differs (positions rounded to ~1 cm, built parts count, stage). | no retake. |
| `mute(on)` | called with `true` when the speed is above 3x (so the hammering, engines and voices do not turn into noise) and `false` when it goes back. Lower or stop your own sounds. | construction sound stays loud in the time-lapse. |
| `shift(sx, dy, sz)` | the world re-centres itself far from the origin (about 7 km). The game subtracts `(sx, dy, sz)` from every position: you must too (your own meshes, bodies, soil grids, markers). | after a re-centre your site would be in the wrong place. |
| `draw(r)` | only for the placeholder (it draws boxes itself). A real module draws through the game's normal renderer. | |

## What the game does around you (so you do not have to)

- Streaming: the terrain around the **site** is built at full detail before a take starts and kept while filming, not around the car.
- Physics: the site area is kept awake while filming (physics watchers include it), so do not add your own "wake" logic for the camera; do create your bodies normally.
- Shadows follow the camera look point while filming, so the work is sharp.
- Cameras: `s_establish`, `s_crane`, `s_top`, `s_tripod` (fixed marks around the site, **same view every stage**, good for before/after), `s_reveal`, `s_detail`, and the usual orbit/low/front/drone on the active worker or machine. If a wall is in front of the lens the director cuts away (but a shot on a site always runs at least 2.5 s, a shorter one is a flash, not a shot; only a lost subject or a long-blocked view cuts it sooner). The reveal at the end of a stage plays out in full unless the next stage's own clip is already waiting. Your own scaffolds and walls inside `radius + 2` m are allowed in front of the middle (the site's own walls).
- The game stops a clip, and says why, when the garage, Perf Lab or a lab tool is opened, or when the player taps Rec. The log written up to then is kept.

## Self-check on the tablet

Garage > Settings > Construction films:

1. **Check module**: the plain-words report. Anything under "must fix" blocks the site. Notes list the optional parts that are missing and what that costs.
2. The same button then runs a **self-test**: it takes a checkpoint, runs 20 s of work three times (twice in small steps, once in big steps) and compares `hash()`.
   - `repeatable: YES` means a retake shows the same work.
   - `time-lapse safe: YES` means the speed-up does not change the result.
   - A module that is idle gets a stage started for the test (through `begin()`) and is restored afterwards. If it still does nothing the test says *inconclusive* and does not pretend.
3. **Auto-film ON** films every stage that starts by itself; **Start and film next stage** starts the next waiting stage and films it.

From the browser console (for developers): `__game.film.status()` (what is running, what is being filmed, the checkpoint labels), `__game.film.check(site)`, `__game.film.selfTest('mandir1')`, `__game.film.retake('mandir1_3_excavate', ['s_tripod','s_reveal'])` (label = site id, stage number, stage name; the first shot opens the clip), `__game.film.hist` (what happened and why something was not filmed).

## Files the game saves per clip

- `CrashYard_<siteId>_S<NN>_<stage>[_takeN][_pN]_<date>_<build>_<WxH>.mp4` (the stage number NN is 01 for the bhumi poojan; `_takeN` is a retake; `_pN` is part N+1 of a stage longer than 5 minutes).
- Captions (`.srt`): stage start/end and time-lapse speed changes, readable in any video player.
- Log (`.json`): every shot with its average frame rate, slowest frame and stutters over 100 ms, the stage events, the speeds. If a shot was not smooth the clip card says so; nothing is hidden.

## Things that make a clip bad (check these in your module)

- Objects that pop in or out (a wall appears whole in one frame). Build up piece by piece, even if fast.
- Floating or buried machines: sample the ground with the same height function the terrain uses (`gAt`), every step, not once.
- Workers sliding without walking, machines driving through the wall they are building.
- A stage that never sends `end`, or sends `start` twice.
- Costs that grow with the build (all bricks as separate draw calls). Batch or instance parts; the clip is filmed on a tablet.
- Anything that needs the player's car nearby to run (the site is filmed with the car far away).
- Tiny details that shimmer at 1:1 scale from 40 m away (flicker is visible in video far more than in play).

## Versioning

Contract version: 1 (pkg24). A change here is announced in the build notes; optional members are only ever added, never removed.
