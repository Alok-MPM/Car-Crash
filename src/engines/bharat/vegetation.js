// VEGETATION: the door for everything that grows (Alok's 35 tree types, grass, the 5 weeds, the 10 plants).
//
//   THE ENGINE HAS NO VEGETATION OF ITS OWN IN BHARAT. (pkg26 and before had instanced grass blades with the old soil field: removed in pkg27. The old procedural trees of the hand-built home city
//   are the only plants left; they stay as they are until a vegetation module is installed, then they are switched off, so two tree codes never grow in one place.)
//
//   Install with Vegetation.install(mod) (the file is src/modules/vegetation.js, see docs/PLUGIN_SLOTS.md). The module is an object; every member is optional except draw or update:
//       species                       { trees: [...], weeds: [...], plants: [...], grass: {...} }  what it brings (the engine only lists it in the checker report)
//       init(host)                    once, when installed (and again after uninstall + install)
//       update(dt, focus)             every frame; focus = { x, y, z } the player. The module streams its plants in and out round the focus by itself.
//       draw(r)                       every frame: add meshes / instances to the renderer r (r.add(mesh, model, opts)), same as the engine's own meshes
//       rebase(sx, sz)                the world was re-centred: x_new = x_old - sx, z_new = z_old - sz (keep anything you stored in world coordinates in step)
//       reset()                       the player was put somewhere else (developer teleport): forget what you streamed in
//       farAverage                    default true: beyond ~6 m the ground shader mixes the average colour of soil + plants into the ground (what a real field looks like from far). false = the module draws its own far look.
//       replacesLegacyTrees           default true: the old city trees are switched off while the module is installed. Set false to keep them.
//       dispose()                     uninstalled
//   host (what the engine gives the module):
//       r, gl, world (physics: world.add / world.remove / world.raycastStatic), fx (particles), T (terrain: T.h(x, z), T.slopeNy(x, z), T.E0 = height of the frame's origin above sea level)
//       site(x, z, out) -> out        everything about a place in ONE call: { h, e (m above sea), ny (1 = flat), moist 0..1, cover (code), hard (0 soil, 1 rock / scree, 2 snow, 3 asphalt),
//                                     s1, s2, sb (the soils: ids of the two strongest, share of the second), river 0..1 (channel / bed), built (platform, site, road, bridge deck), rock (inside a boulder) }
//       blocked(x, z, radius)         true where nothing may stand: water channel, road, built site, boulder. (cheap: call it for every candidate spot)
//       region                        [density, height, dryness, crop growth] of the ground under the player, smoothed (0.25 s), for a grass / plant look
//       season                        -1 .. 1 (moisture shift; the water engine will drive it)
//       rock: Boulders                the boulder layer (rockNear(x, z, pad))
//   The module owns its plants (draw, physics bodies, falling trees). The engine only tells it where the player is, where the ground is and when the world moves.
export class Vegetation {
  constructor({ r, world, fx, T, tw, hw, boulders, getRegion, legacyTrees }) {
    this.r = r; this.world = world; this.fx = fx; this.T = T; this.tw = tw; this.hw = hw; this.boulders = boulders; this.getRegion = getRegion || (() => [1, 1, 0, 1]); this.legacyTrees = legacyTrees || (() => {});
    this.mod = null; this._pb = { moist: 0.3, cover: 0.25 }; this._rv = null;
    const self = this;
    this.host = {
      r, gl: r.gl, world, fx, T,
      site: (x, z, o) => self.site(x, z, o), blocked: (x, z, rad) => self.blocked(x, z, rad), rock: boulders,
      get region() { return self.getRegion(); }, get season() { return self.T.reg.season; },
    };
  }
  get on() { return !!this.mod; }
  install(mod) {
    if (this.mod && this.mod !== mod) this.uninstall();
    this.mod = mod || null; if (!mod) return;
    this.r.vegAvg = mod.farAverage === false ? 0 : 1;     // far away the ground takes on the average of soil + plants (the ground shader); a module that draws its own far look sets farAverage: false
    if (mod.init) mod.init(this.host);
    if (mod.replacesLegacyTrees !== false) this.legacyTrees(false);
  }
  uninstall() { const m = this.mod; this.mod = null; this.r.vegAvg = 0; this.legacyTrees(true); if (m && m.dispose) m.dispose(); }
  update(dt, pl) { if (this.mod && this.mod.update) this.mod.update(dt, pl ? { x: pl[0], y: pl[1], z: pl[2] } : null); }
  draw() { if (this.mod && this.mod.draw) this.mod.draw(this.r); }
  rebase(sx, sz) { if (this.mod && this.mod.rebase) this.mod.rebase(sx, sz); }
  reset() { if (this.mod && this.mod.reset) this.mod.reset(); }
  // ---- what the module asks
  site(x, z, o = {}) {
    const T = this.T, pb = this._pb;
    o.h = T.h(x, z); o.e = T.E0 + o.h; o.ny = T.slopeNy(x, z);
    if (this.tw.on && this.tw.at(x, z, pb)) { o.moist = pb.moist; o.cover = pb.cover; o.hard = pb.hard || 0; o.s1 = pb.s1 | 0; o.s2 = pb.s2 | 0; o.sb = pb.sb || 0; }
    else { o.moist = 0.3; o.cover = 0.25; o.hard = 0; o.s1 = 0; o.s2 = 0; o.sb = 0; }
    const rv = T.rivers.eval(x, z); o.river = rv ? Math.max(0, Math.min(1, rv.k || 0)) : 0;
    o.built = T.stampW(x, z) > 0.01 || this.hw.paved(x, z) || this.hw.deckAt(x, z, 4) !== null;
    o.rock = this.boulders.rockNear(x, z, 0);
    return o;
  }
  blocked(x, z, rad = 0) {
    const T = this.T, rv = T.rivers.eval(x, z);
    if (rv && rv.k > 0.3) return true;
    if (T.stampW(x, z) > 0.01 || this.hw.paved(x, z) || this.hw.deckAt(x, z, 4 + rad) !== null) return true;
    return this.boulders.rockNear(x, z, rad);
  }
}
