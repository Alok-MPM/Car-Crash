// GROUND: the one place where the engine talks to "the soil that can be dug, driven in, grown on".
//
//   THE ENGINE ITSELF HAS NO SOIL PHYSICS. No digging, no sinking, no clods or dust thrown by tyres, no torn grass, no heaps. The ground is the terrain: a car stands on it, nothing more.
//   (pkg26 and before had the engine's own SoilField here. It is gone, on purpose: two soil codes in one game contradict each other. The old file is not shipped.)
//
//   What lives here is the DOOR for the real soil module (the one with depth and layers, rocks, the two mountain soils). When that module is installed with `install(mod)`, this adapter
//   hands every engine hook to it, so nothing else in the game has to change:
//       vehicle.js     world.soil.ext / soft(x, z) / heightAt(x, z)        a wheel ray looks `ext` metres further and meets the module's surface; w.sink = how deep
//       main.js        world.soil.wheel(w, body, dt, isPlayer)             called every frame for a wheel that stands on the module's ground (it prints, digs, throws, sets w.gripS / w.rrS)
//       fx.js          fx.soil.heightAt(x, z)                              flying bits come to rest on the module's surface
//       treefield.js   world.soil.dent(x, z, r, depth)                     a fallen fruit / dropped weight leaves a dent
//       gfx.js         renderer.soil = { tex, meta, ox, oz, size, patch }  (optional) the ground shader reads the module's state texture; null = nothing to read
//       bharat.js      surfaceAt(x, z, ...) for the HUD name of the ground, rebase / reset / setLegacy when the frame of the world moves
//   WITHOUT a module every one of these answers "nothing special": soft() is false, heightAt() is 0, the wheel sees plain firm ground.
//
//   MODULE CONTRACT (every member is optional; what is missing falls back to "nothing special"). Units: metres, x east, z south, y up, in the frame of the world (the engine re-centres it
//   from time to time and calls rebase(sx, sz) with the shift: x_new = x_old - sx, z_new = z_old - sz). Full text with the soil team's brief: docs/SOIL_MODULE_BRIEF.md.
//       init(host)                        once, when installed. host = { r (renderer), gl, world, fx, T (terrain: h(x, z), n(x, z, out)), win (ground window: ids, moisture, cover), legacy, soilSet { name(id), mean(id), info(id) -> { key, name, phys, layers, depth, rough } of the installed soil set; id = index + 1 }, isHard(x, z), region }
//       update(dt, focus)                 every frame, focus = { x, z, y } the player (car or person), the module decides what to keep awake round it
//       draw(r, cam)                      every frame, the module adds its own meshes (a displaced ground patch, heaps ...) to the renderer
//       gpu(cam)                          optional: returns { tex, meta, ox, oz, size, patch: { cx, cz, half } } for the ground shader, or null
//       soft(x, z) -> bool                is this ground the module's (deformable)? default: true everywhere the module is active
//       heightAt(x, z) -> m               surface offset against the natural terrain (+ heap, - hole)
//       ext                               m, deepest hole a wheel ray has to look for (default 1)
//       wheel(w, body, dt, isPlayer)      a wheel stands on the module's ground this frame
//       dent(x, z, radius, depth)         a small local dent
//       materialAt(x, z, depth) / surfaceMaterial(x, z) / layerColumn(x, z)   what the ground is made of (name, colour, grip ...)
//       dig / dump / spread / level / compact (tools), onDig / onDump / onCollapse (events), serialize / deserialize, activate(centre, radius) / freeze()
//       rebase(sx, sz), reset(), setLegacy(on)
//       onStage / focus                   the film hooks of docs/FILM_CONTRACT.md
import { clamp } from '../../core/math.js';
import { COVER } from '../bharat/regions.js';
import { soilName, soilMean, soilInfo } from '../bharat/soilset.js';

// the HUD name of the ground (the engine names what the soil set's map says is under the player; it never changes how the ground behaves)
const SWAMP = 0.84;
export class Ground {
  // trees / isHard: what the old city knew (kept so the call in city.js stays the same). r: the renderer.
  constructor({ r, trees, isHard } = {}) {
    this.r = r; this.gl = r ? r.gl : null; this.isHard = isHard || (() => false); this.trees = trees || [];
    this.world = null; this.fx = null; this.mod = null;
    this.T = null; this.win = null;          // the real terrain and its ground window (set by Bharat)
    this.legacy = null;                       // { on, plateau }: the old proving ground / city
    this.region = null;                       // the look of the region under the player [density, height, dryness, crop growth] (for the vegetation module)
    this.ext = 0; this._sf = {}; this._ph = { moist: 0.3, cover: 0.25 };
  }
  get on() { return !!this.mod; }
  // ---- the door
  install(mod) {
    if (this.mod && this.mod !== mod) this.uninstall();
    this.mod = mod || null; if (!mod) return;
    if (mod.init) mod.init({ r: this.r, gl: this.gl, world: this.world, fx: this.fx, T: this.T, win: this.win, legacy: this.legacy, soilSet: { name: soilName, mean: soilMean, info: soilInfo }, isHard: this.isHard, region: this.region });
    this.ext = mod.ext ?? 1;
  }
  uninstall() {
    const m = this.mod; this.mod = null; this.ext = 0; this.r.soil = null;
    if (m && m.dispose) m.dispose();
  }
  attach(world, fx) { this.world = world; this.fx = fx; world.soil = this; fx.soil = this; }
  // ---- per frame
  update(dt, focus) { if (this.mod && this.mod.update) this.mod.update(dt, focus); }
  grow(dt) { if (this.mod && this.mod.grow) this.mod.grow(dt); }
  draw(cam) {
    const r = this.r, m = this.mod;
    const g = m && m.gpu ? m.gpu(cam) : null;
    r.soil = g ? { tex: g.tex, meta: g.meta, ox: g.ox, oz: g.oz, size: g.size, on: 1, patch: g.patch } : null;
    if (m && m.draw) m.draw(r, cam);
  }
  // ---- what the vehicle / fx / trees ask
  soft(x, z) { const m = this.mod; return !!m && (m.soft ? !!m.soft(x, z) : !!m.heightAt); }
  heightAt(x, z) { const m = this.mod; return m && m.heightAt ? m.heightAt(x, z) : 0; }
  apply(w, x, z) { const m = this.mod; if (m && m.apply) m.apply(w, x, z); }
  wheel(w, body, dt, isPlayer) { const m = this.mod; if (m && m.wheel) m.wheel(w, body, dt, isPlayer); }
  dent(x, z, r, depth) { const m = this.mod; if (m && m.dent) m.dent(x, z, r, depth); }
  impact(x, y, z, r, depth) { const m = this.mod; if (m && m.impact) m.impact(x, y, z, r, depth); else this.dent(x, z, r, depth); }   // the car's body hits or scrapes soft ground
  stateAt(x, z) { const m = this.mod; return m && m.stateAt ? m.stateAt(x, z) : [0, 0]; }
  // ---- the frame of the world moved / was reset / the old city came or went
  rebase(sx, sz) { if (this.mod && this.mod.rebase) this.mod.rebase(sx, sz); }
  reset() { if (this.mod && this.mod.reset) this.mod.reset(); }
  setLegacy(on) { if (this.legacy) this.legacy.on = !!on; if (this.mod && this.mod.setLegacy) this.mod.setLegacy(on); }   // the old city's platform exists only while the world's frame is the home frame
  // ---- the HUD name of the ground under (x, z). Only a name: the numbers that decide how a tyre behaves are NOT made here.
  surfaceAt(x, z, Fn, speed, slip, out) {
    const o = out || {};
    o.sink = 0; o.grip = 1; o.rr = 1; o.dust = 0; o.mud = 0; o.tearK = 0; o.dig = 0; o.digBase = 0; o.id = 0; o.stone = 0; o.dustCol = null; o.daldal = false; o.grassy = false;
    const L = this.legacy, inLeg = L && L.on && x > L.plateau[0] && x < L.plateau[2] && z > L.plateau[1] && z < L.plateau[3];
    let m = 0.3, cov = COVER.GRASS, s1 = 0, s2 = 0, sb = 0, hard = 0;
    if (!inLeg && this.win && this.win.at(x, z, this._ph)) { const ph = this._ph; m = ph.moist; cov = ph.cover; hard = ph.hard || 0; s1 = ph.s1 | 0; s2 = ph.s2 | 0; sb = ph.sb || 0; }
    o.m = m; o.cover = cov;
    const sm = this.mod && this.mod.surfaceMaterial ? this.mod.surfaceMaterial(x, z) : null;
    if (sm && sm.name) { o.name = sm.name; return o; }                                                              // the soil module names its own ground
    if (hard) { o.cover = 0; o.name = hard === 2 ? 'Snow and ice' : hard === 3 ? 'Asphalt (highway)' : 'Bare rock'; return o; }
    const id = (sb < 0.5 ? s1 : s2) || s1, gem = id > 0, nm = gem ? soilName(id) : '';
    const inf = gem ? soilInfo(id) : null, swamp = inf && inf.phys && inf.phys.swamp > 0 ? inf.phys.swamp : SWAMP;     // a set may say at which moisture its soil is a bog (phys.swamp); the number is the set's, not the engine's
    o.grassy = false; o.id = id;                                                                                    // nothing grows here until a vegetation module is installed: the name says only what the ground is
    const dal = clamp((m - swamp) * 3.5, 0, 1); o.daldal = dal > 0.45;
    o.name = o.daldal ? 'Daldal (swamp)' : gem && nm ? nm + (m > 0.65 ? ' (soaked)' : m < 0.12 ? ' (dry)' : '')
      : m > 0.65 ? 'Keechar (mud)' : m > 0.32 ? 'Moist loam' : m < 0.14 ? 'Dry cracked loam' : 'Alluvial loam';
    const mc = gem ? soilMean(id) : null; if (mc) o.dustCol = [mc[0], mc[1], mc[2]];
    return o;
  }
}
