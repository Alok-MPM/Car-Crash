// BHARAT: the real ground of the sub-continent, 1 : 1, built round the player (about 6 km in every direction) from real elevation tiles.
//   One local frame (x east, z south, y up, true metres) is centred on the player; every ~8 km of driving it is re-centred by a multiple of 4096 m: all movable bodies, particles and the
//   terrain / soil / ground-window caches move together, the big far chunks stay, so nothing blinks and numbers never grow past ~13 km (float32 stays millimetre exact in the renderer).
//   The hand-built proving ground + city of Muzaffarpur (the old test world) is 'legacy': it lives in the HOME frame on a flat platform, is parked (out of physics and out of sight) when the
//   frame is not its own, and comes back when the player returns. There is no teleport for the player: the player drives, or later rides. Teleport exists only as a developer's inspection tool.
//   Water is not in here (separate engine, later): rivers are dry channels, the regional moisture is a static value, Regions.setSeason() is the hook for the water engine.
import { Dem } from './dem.js';
import { Terrain } from './terrain.js';
import { TerrainWindow } from './terrainwin.js';
import { SoilLib } from './soilgpu.js';
import * as soilset from './soilset.js';
import { Vegetation } from './vegetation.js';
import { Frame, toTile, geoDist } from './geo.js';
import { BIHAR_BBOX } from './bihardata.js';
import { inBihar } from './rivers.js';
import { Highway } from './highway.js';
import { Design } from './design.js';
import { Boulders } from './boulders.js';

export const HOME = { lat: 26.1209, lon: 85.3647, name: 'Muzaffarpur', E0: 54 };
export const LEGACY = true;                          // the old hand-built proving ground + city is back (home: Muzaffarpur) so anyone can play there; the real Bihar land is all round it
export const PLATEAU = [-700, -6300, 4100, 500];     // x0, z0, x1, z1 of the flat platform under the legacy world (home frame)
const STAMP = { x0: PLATEAU[0], z0: PLATEAU[1], x1: PLATEAU[2], z1: PLATEAU[3], y: 0, blend: 300 };
const REB = 7000, SNAP = 4096;                         // re-centre when the player is 7 km from the origin; shift by a multiple of the biggest chunk
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Bharat {
  // api (provided by the game): keepBodies() -> Set of bodies that travel with the player, setLegacy(on), shift(sx, dy, sz), lift(dy), clearTransients(), place(x, y, z, yaw), busy(text|null), toast(a, b), pos() -> [x, y, z]
  constructor({ r, world, fx, soil, api }) {
    this.r = r; this.world = world; this.fx = fx; this.soil = soil; this.api = api;
    this.design = new Design(); this.design.install();      // the designed land (Himalaya belt, Maa Ganga udgam): added to the real heights inside Dem.bicubic, for every reader of the ground
    this.dem = new Dem({ zoom: 12 });
    this.T = new Terrain(this.dem, r);
    this.tw = new TerrainWindow(r.gl);
    this.soilLib = null; r.soilLib = null; this.soilReport = soilset.useStandIn();      // no soil textures until a soil set is installed (installSoilSet); the map only has flat stand-in colours
    this.on = false; this.atHome = true; this.off = [0, 0]; this.parked = [];
    this.homeFrame = null; this.status = 'starting';
    this.odo = 0; this._last = null; this.region = [1, 1, 0, 1]; this.surface = ''; this._surfT = 0; this.rebases = 0;
    this.moist = 0.3; this.cover = 0.25; this._pb = { moist: 0.3, cover: 0.25 };
    this.rivers = this.T.rivers; this.riverNow = null; this._riverT = 0;
    this.design.setRivers(this.rivers.rivers);          // the gorges of the rivers that cross the mountains follow the routes (again whenever the real routes replace the baked ones)
    this.rivers.onChange = () => { this.design.setRivers(this.rivers.rivers); this._riversChanged(); };
    // the test highway Patna - Muzaffarpur (alignment + profile + bridges): the terrain asks it for the road's ground height (Terrain.h)
    this.hw = new Highway({ T: this.T, r, world });
    this.boulders = new Boulders({ T: this.T, r, world });          // big rocks on the mountains and in the mountain river beds (placeholder shapes, rules in boulders.js)
    this.veg = new Vegetation({ r, world, fx, T: this.T, tw: this.tw, hw: this.hw, boulders: this.boulders, getRegion: () => this.region, legacyTrees: (on) => { if (this.api.legacyTrees) this.api.legacyTrees(on); } });   // the door for trees / grass / weeds / plants
    this.moduleReport = [];
    this.T.road = this.hw;
    this.hw.onReady = () => { if (this.on) this._roadChanged(); };
  }
  // the real river routes arrived (or the baked ones were replaced) while the game runs: the channels are carved again, and the car is lifted if the ground came up under it
  // the road's profile arrived (it is added to the ground): same as the rivers changing
  _roadChanged() { this._riversChanged(true); }
  _riversChanged(roadOnly) {
    if (!this.on) return;
    const T = this.T, p = this.api.pos();
    if (!roadOnly) this.hw.onFrame();           // the bridges depend on where the channels are
    this.hw.streamNow(p);
    T.invalidate(); this.tw.reset(); this.tw.update(T, p[0], p[2], 1e9); T.update(p[0], p[2], 400);
    // the real river routes changed the ground under the car: if it now sits inside the ground, lift the BODY (never the render world: that moves the picture away from the physics)
    const gy = T.h(p[0], p[2]); if (p[1] < gy + 0.3) this.api.lift(gy + 0.6 - p[1]);
  }
  // ---------------------------------------------------------------- the doors (see docs/PLUGIN_SLOTS.md; src/modules/ installs through them at start)
  // the soil set: the soils that lie on the map (colours, moisture, textures). null = back to the flat stand-in colours. Returns the report.
  installSoilSet(set) {
    const rep = soilset.installSoilSet(set);
    if (this.soilLib) { this.soilLib.dispose(); this.soilLib = null; this.r.soilLib = null; }
    if (set && rep.textures) { try { this.soilLib = new SoilLib(this.r.gl, this.r.aniso, set); this.r.soilLib = this.soilLib; this.soilLib.start(); } catch (e) { console.error('[soil set] textures could not start', e); rep.textureError = e.message; } }
    this.soilReport = rep; this._groundChanged();
    return rep;
  }
  // the two mountain soils: a function that writes soil weights (regions.js says how). null removes it.
  setMountainSoil(fn) { this.T.reg.setMountainSoil(fn); this._groundChanged(); }
  // everything about the ground colours / soil ids changed: the chunks and the ground window are made again
  _groundChanged() {
    if (!this.on) return;
    const p = this.api.pos(); this.T.invalidate(); this.tw.reset(); this.tw.update(this.T, p[0], p[2], 1e9); this.T.update(p[0], p[2], 400);
  }
  get Z() { return this.dem.zoom; }
  _pix(lat, lon) { const t = toTile(lat, lon, this.Z); return [t[0] * 256, t[1] * 256]; }
  _mpp(lat) { return 156543.034 * Math.cos(lat * Math.PI / 180) / 2 ** this.Z; }
  // wait (pumping the loader) until the tiles within `radiusM` of a lat / lon are here
  async _tiles(lat, lon, radiusM, ms) {
    const p = this._pix(lat, lon), rp = radiusM / this._mpp(lat), t0 = performance.now();
    while (performance.now() - t0 < ms) {
      this.dem.loadAround(this.Z, p[0], p[1], rp); this.dem.tick();
      if (this.dem.readyAround(this.Z, p[0], p[1], rp)) return true;
      await sleep(50);
    }
    return false;
  }
  // boot: fetch the heights round home; with them the real terrain is on, without them (offline) the game runs on its flat legacy ground and keeps trying
  async init(ms = 9000) {
    const rp = this.rivers.loadReal(30000).catch(() => false);          // the real river routes (instant when kept on the device)
    const ok = await this._tiles(HOME.lat, HOME.lon, 3200, ms);
    if (ok) { await Promise.race([rp, sleep(5000)]); this.enable(); return true; }
    this.status = 'offline';
    return false;
  }
  enable() {
    const e = this.dem.elevGeo(HOME.lat, HOME.lon);
    this.homeFrame = new Frame(HOME.lat, HOME.lon, e === e ? Math.round(e * 100) / 100 : HOME.E0);
    this.T.stamps = LEGACY ? [STAMP] : [];
    this.T.setFrame(this.homeFrame);
    this.world.terrain = this.T; this.r.terrWin = this.tw;
    const s = this.soil; s.T = this.T; s.win = this.tw; s.legacy = { on: LEGACY, plateau: PLATEAU };
    this.tw.reset(); const p = this.api.pos(); this.tw.update(this.T, p[0], p[2], 1e9);
    this.on = true; this.atHome = true; this.off = [0, 0]; this.status = 'on';
    if (LEGACY) s.setLegacy(true); else this._park();      // hidden: out of physics, out of sight
    this.T.update(p[0], p[2], 800);
  }
  // each frame, before physics: re-centre the world when the player has driven 7 km from the origin
  preFrame(pl) {
    this.dem.tick();
    if (!this.on) { if (this.status === 'offline' && this._tick(2) && this.dem.readyAround(this.Z, ...this._pix(HOME.lat, HOME.lon), 3200 / this._mpp(HOME.lat))) { const p = this.api.pos(); if (Math.hypot(p[0], p[2]) < 4000) this.enable(); } return false; }
    const ax = Math.abs(pl[0]), az = Math.abs(pl[2]);
    if (ax < REB && az < REB) return false;
    this._rebase(ax >= REB ? Math.round(pl[0] / SNAP) * SNAP : 0, az >= REB ? Math.round(pl[2] / SNAP) * SNAP : 0);
    return true;
  }
  _tick(n) { this._c = ((this._c || 0) + 1) % n; return this._c === 0; }
  _park() {
    const keep = this.api.keepBodies(), list = this.world.bodies.filter((b) => !keep.has(b) && !b.hw);       // (the highway's bridge decks stay: they belong to every frame)
    this.parked = list; this.world.removeMany(list);
    this.api.setLegacy(false); this.soil.setLegacy(false);
    this.atHome = false;
  }
  _unpark() {
    this.world.addMany(this.parked); this.parked = [];
    this.api.setLegacy(true); this.soil.setLegacy(true);
    this.atHome = true;
  }
  _rebase(sx, sz) {
    const T = this.T, w = this.world, was = this.atHome;
    const newOff = this.off ? [this.off[0] + sx, this.off[1] + sz] : null;
    const toHome = LEGACY && !!newOff && newOff[0] === 0 && newOff[1] === 0;
    let frame;
    if (toHome) frame = this.homeFrame;
    else { const g = T.localToGeo(sx, sz), e = T.elev(sx, sz); frame = new Frame(g[0], g[1], Math.round(e)); }
    const dyB = T.E0 - frame.E0;
    const hint = this.api.pos();
    if (was && !toHome) this._park();
    w.shiftDyn(-sx, dyB, -sz);
    // the platform under the legacy world appears / disappears: chunks and window cells that touch it are rebuilt
    const rects = [], toggled = was !== toHome;
    if (toggled) { const o = this.off || [0, 0], m = STAMP.blend + 200; rects.push([PLATEAU[0] - o[0] - m, PLATEAU[1] - o[1] - m, PLATEAU[2] - o[0] + m, PLATEAU[3] - o[1] + m]); }
    T.stamps = toHome ? [STAMP] : [];
    T.rebase(frame, sx, sz, dyB, { dropRects: rects });
    this.tw.rebase(sx, sz, dyB);
    this.soil.rebase(sx, sz); this.veg.rebase(sx, sz);
    if (toggled) { this.tw.reset(); this.tw.update(T, hint[0] - sx, hint[2] - sz, 1e9); }
    if (!was && toHome) this._unpark();
    this.api.shift(sx, dyB, sz);
    this.off = newOff; this.atHome = toHome; this.rebases++;
    if (this._last) { this._last[0] -= sx; this._last[2] -= sz; }
    this.T.update(hint[0] - sx, hint[2] - sz, 120);
    this.hw.streamNow([hint[0] - sx, hint[1], hint[2] - sz]);
  }
  // each frame, after the camera is known: load / build / scroll the ground round it
  update(dt, cam, pl) {
    if (!this.on) return;
    const T = this.T;
    T.prefetch(cam[0], cam[2]);
    T.update(cam[0], cam[2], 4);
    this.hw.update(dt, cam, pl);
    this.boulders.update(dt, pl);
    this.veg.update(dt, pl);
    this.tw.update(T, cam[0], cam[2], 900);
    // odometer (true metres driven, whatever the re-centring did)
    if (this._last) { const d = Math.hypot(pl[0] - this._last[0], pl[2] - this._last[2]); if (d < 60) this.odo += d; }
    this._last = [pl[0], pl[1], pl[2]];
    // what the player is standing on: moisture / cover -> the grass look of the region and the name of the ground
    this._surfT -= dt;
    if (this._surfT <= 0) {
      this._surfT = 0.25;
      if (this.tw.on && this.tw.at(pl[0], pl[2], this._pb)) {
        const m = this._pb.moist, k = 0.25, R = this.region;
        const dens = clamp(0.3 + 1.6 * m, 0.25, 1.3), hgt = clamp(0.6 + 1.0 * m, 0.6, 1.3), dry = clamp((0.38 - m) * 3.5, 0, 1);
        R[0] += (dens - R[0]) * k; R[1] += (hgt - R[1]) * k; R[2] += (dry - R[2]) * k; R[3] = 1;
        this.moist = m; this.cover = this._pb.cover;
      }
      const sf = this.soil.surfaceAt(pl[0], pl[2], 3500, 0, 0, this.soil._sf); this.surface = sf.name;
      this.riverNow = this.T.rivers.at(pl[0], pl[2]);
    }
    this.soil.region = this.region;
  }
  draw() { if (this.on) { this.T.draw(); this.hw.draw(); this.boulders.draw(); this.veg.draw(); } }
  groundReady(x, z) { return !this.on || this.T.hasChunkAt(x, z); }
  // geographic facts about a point of the frame (HUD)
  geo(x, y, z) {
    const g = this.on ? this.T.localToGeo(x, z) : [HOME.lat - z / 110789, HOME.lon + x / 100015];
    return { lat: g[0], lon: g[1], alt: (this.on ? this.T.E0 : HOME.E0) + y };
  }
  // ---------------------------------------------------------------- developer tools
  // the real height at a lat / lon (loads the tiles first); NaN when they cannot be fetched
  async heightAt(lat, lon, ms = 12000) {
    if (!(await this._tiles(lat, lon, 400, ms))) return NaN;
    return this.dem.elevGeo(lat, lon);
  }
  // known heights: does the data we fetch agree with the real world?
  async selfCheck(list, onRow) {
    const out = [];
    for (const [name, lat, lon, want, tol] of list) {
      const e = await this.heightAt(lat, lon, 15000), ok = e === e && Math.abs(e - want) <= tol;
      const row = { name, lat, lon, want, tol, got: e, ok }; out.push(row); if (onRow) onRow(row);
    }
    return out;
  }
  // the developer's inspection tool: stand at a lat / lon (there is no teleport in the game itself)
  async teleport(lat, lon, yaw = 0) {
    if (this._tp) return false;                 // a second tap while the first jump is still loading is ignored
    this._tp = true;
    try { return await this._teleport(lat, lon, yaw); } finally { this._tp = false; }
  }
  async _teleport(lat, lon, yaw) {
    if (!this.on && !this.homeFrame) { this.api.toast('Height data is not available (offline)', 'Terrain'); return false; }
    if (!(lat >= BIHAR_BBOX[0] - 0.3 && lat <= BIHAR_BBOX[2] + 0.3 && lon >= BIHAR_BBOX[1] - 0.3 && lon <= BIHAR_BBOX[3] + 0.3)) { this.api.toast('Only Bihar is built so far (state by state)', 'Go to'); return false; }
    this.api.busy('Loading the ground at ' + lat.toFixed(4) + ', ' + lon.toFixed(4) + ' ...');
    const ok = await this._tiles(lat, lon, 3200, 25000);
    if (!ok) { this.api.busy(null); this.api.toast('The height tiles did not arrive (network)', 'Terrain'); return false; }
    const home = LEGACY && geoDist(lat, lon, HOME.lat, HOME.lon) < 3;
    const T = this.T;
    if (this.atHome && !home) this._park();
    this.api.clearTransients();
    const keep = this.api.keepBodies();
    const stray = this.world.bodies.filter((b) => !keep.has(b) && !b.fixed && !b.hw); this.world.removeMany(stray);
    let frame;
    if (home) frame = this.homeFrame;
    else { const e = this.dem.elevGeo(lat, lon); frame = new Frame(lat, lon, Math.round(e)); }
    T.stamps = home ? [STAMP] : [];
    T.setFrame(frame); this.tw.reset(); this.soil.reset(); this.veg.reset(); this.fx.ps.length = 0;
    if (home && !this.atHome) this._unpark();
    this.atHome = home; this.off = home ? [0, 0] : null; this._last = null; this.odo = 0;
    const x = home ? 0 : 0, z = home ? 40 : 0, dk = this.hw.deckAt(x, z), gy = dk !== null ? dk : T.h(x, z);     // on a bridge: on the deck
    this.api.place(x, gy, z, yaw); this.boulders.clear(x, z, 40);
    this.hw.streamNow([x, gy, z]);
    T.update(x, z, 900); this.tw.update(T, x, z, 1e9); this.soil.setLegacy(home);
    this.api.busy(null);
    return true;
  }
  stats() { const d = this.dem.stats; return { tilesLoaded: d.loaded, tilesFailed: d.failed, tilesReq: d.requested, chunks: this.T.chunks.size, leaves: this.T.stats.leaves, built: this.T.stats.built, pending: !!this.T.pending, rebases: this.rebases, win: this.tw.stats.cells }; }
}

// known places and their real heights (m): [name, lat, lon, height, tolerance]
export const KNOWN = [
  ['Muzaffarpur', 26.1209, 85.3647, 54, 25], ['Patna', 25.5941, 85.1376, 53, 25], ['Gaya', 24.7955, 84.9994, 111, 35], ['Bhagalpur', 25.2425, 86.9842, 50, 25],
  ['Darbhanga', 26.1542, 85.8918, 50, 25], ['Purnia', 25.7771, 87.4753, 35, 25], ['Raxaul', 26.9837, 84.8504, 70, 30], ['Kishanganj', 26.1000, 87.9500, 40, 25],
];
// places to stand at, for looking at Bihar's ground and rivers (developer tool): [name, lat, lon, note]
export const PLACES = [
  ['Muzaffarpur (home)', 26.1209, 85.3647, 'alluvial plain, Burhi Gandak city'],
  ['Patna (Ganga)', 25.6215, 85.1700, 'the Ganga at the capital'],
  ['Hajipur-Sonepur', 25.6900, 85.1900, 'Gandak meets the Ganga'],
  ['Gaya (Falgu)', 24.7955, 84.9994, 'dry sandy Falgu, hills round'],
  ['Bodh Gaya', 24.6961, 84.9869, 'Falgu, lateritic soil'],
  ['Rajgir hills', 25.0270, 85.4210, 'hills of south Bihar'],
  ['Bhagalpur (Ganga)', 25.2425, 86.9842, 'wide Ganga, Chandan'],
  ['Munger', 25.3708, 86.4734, 'Ganga bend, hills'],
  ['Darbhanga', 26.1542, 85.8918, 'Kamla-Bagmati plain'],
  ['Purnia', 25.7771, 87.4753, 'Kosi-Mahananda plain'],
  ['Kishanganj', 26.1000, 87.9500, 'humid north-east, Mahananda'],
  ['Valmiki Nagar', 27.4300, 84.0000, 'Gandak barrage, the foot of the designed Himalaya'],
  ['Raxaul', 26.9837, 84.8504, 'Nepal border, in the designed Himalaya (sankshipt roop)'],
  ['Himalaya foothills (sankshipt)', 26.7200, 85.0500, 'designed: the range rises out of the plain'],
  ['Udgam upper valley (sankshipt)', 27.4596, 84.1133, 'designed: Maa Ganga udgam, about 3,000 m'],
  ['Udgam jharne (sankshipt)', 27.4350, 84.1030, 'designed: top of the first jharna, about 2,400 m'],
  ['Udgam gorge (sankshipt)', 27.3877, 84.0592, 'designed: the stepped gorge, about 1,150 m'],
  ['Udgam mouth (sankshipt)', 27.3069, 83.9238, 'designed: where the valley meets the Gandak'],
  ['East Himalaya hills (sankshipt)', 26.3500, 88.1500, 'designed: the narrower range round the Kishanganj tip'],
  ['Sasaram', 24.9500, 84.0300, 'west, near Kaimur'],
  ['Kaimur hills', 24.7500, 83.6000, 'plateau and forest'],
  ['Kursela (Kosi-Ganga)', 25.4333, 87.2667, 'Kosi meets the Ganga'],
  ['Buxar (Ganga enters)', 25.5650, 83.9780, 'Ganga at the UP border'],
];
export { inBihar };
