// ALOK'S SOIL PHYSICS (the soil slot, pkg28): the physics of his 15 soils, with his formulas copied as they are, on top of the engine's deformable ground (sparse 0.125 m blocks, a 1024 x 1024 state texture
// the ground shader reads, a terrain patch that follows the camera and is displaced by that texture).
//
//   WHAT IS HIS (verbatim, from his two labs; every number is read from the soil set, nothing is made up here):
//     evaluateSoilPhysics        Bihar lab: bearing, grip, rolling drag, stickiness, repose angle and how deep a car sinks (dry firm / top-crust kichar / daldal), from the soil's `physics` table + moisture + daldal + tilth
//     stampVehicleOrFoot         Bihar lab: the equilibrium rut (bowl), the raised shoulder berm, the pile that a tyre shoves aside and deposits left and right ahead of itself, tilth added
//     depositPileAt              Bihar lab: soil goes pit-first (backfills), then a rounded dome, never a spike
//     relaxAngleOfRepose         Bihar lab: 8-neighbour avalanche, effective angle = repose * 0.76 clamped 26 .. 36.5 degrees
//     queryStoneImpact           Bihar lab: stones under the tyre (kept as a function; see LIMITS)
//     jungle rut + burnout pit   Jungle lab: root-bound soil (Jungle / Shivalik / Sukha Pahad): rootResistance, looseBoost, wetnessSoftening, maxDepth (spin x1.45), step depth, berm when wet, and the stationary
//                                burnout pit (pitMaxDepth 0.22 + 0.03 w, digRate (0.145 + 0.070 w) * rootFactor, ellipse tyre footprint)
//   WHAT IS ONLY GLUE (labelled, the adapter between his lab car and the game's cars):
//     - the game gives a wheel load: his sinkage is for his test car, so it is scaled by (load / 3500 N) ^ 0.7 (0.55 .. 1.5)
//     - his `grip` is used as the tyre's friction multiplier as it is; his rolling `drag` becomes the engine's rolling resistance factor (engine: 0.013 * rrS + 0.012 + 0.5 * sink = his drag)
//     - the Jungle lab has no grip / drag numbers (only rut depth and rootGrip): for those 3 soils grip = rootGrip (dry) falling to 0.55 * rootGrip soaked, drag = 0.06 dry rising to 0.20 soaked. THESE TWO ARE MY ASSUMPTION
//     - moisture comes from the map's ground window; daldal = clamp((m - swamp) * 3.5, 0, 1) (the soil's own `swamp` number)
//     - the soil under a tyre is the window's two strongest soils; every number is blended by the share of the second
//   LIMITS (honest): stones are not wired (the shader's stone positions come from a GLSL hash, his stone list from his generator: they cannot match); dig / dump are simple bucket / pour versions of his
//   rules; serialize / deserialize are not written; rain does not change the ground yet (the water engine will).
import { clamp } from '../core/math.js';
import { COVER } from '../engines/bharat/regions.js';

const CELL = 0.125, BLK = 32, NB = 32, N = BLK * NB, WIN = N * CELL, BM = BLK * CELL;
const PHALF = 18, PQ = 0.25, PY = 0.0045, SKIRT = 1.5;
const DIG = 0.6 / 255, MND = 0.2 / 255;
const mod = (a, n) => ((a % n) + n) % n;
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (i, j, s) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const stoch = (x) => (x + Math.random()) | 0;

// ---- his Bihar lab, verbatim (soil.physics is the soil's own table)
function evaluateSoilPhysics(soil, moisture, daldalLevel, tilthBonus) {
  const p = soil.physics;
  const m = clamp(moisture, 0, 1);
  const dd = clamp(daldalLevel, 0, 1);
  const densityKgM3 = lerp(p.densityDryKgM3, p.densityWetKgM3, m);
  const isSandy = p.permeability > 0.80;
  let bearingKpa, maxCarSinkM;
  if (isSandy) {
    const cap = Math.sin(m * Math.PI);
    bearingKpa = lerp(p.bearingDryKpa, p.bearingWetKpa, cap * 0.85 + m * 0.15);
    if (m > 0.88) bearingKpa *= (1.0 - ((m - 0.88) / 0.12) * 0.35);
    maxCarSinkM = (0.044 * (1.0 - cap * 0.56) + 0.014 * dd) * p.sinkRate;
  } else {
    bearingKpa = lerp(p.bearingDryKpa, p.bearingWetKpa, Math.pow(m, 1.15));
    const dryBaseM = (130.0 / Math.max(p.bearingDryKpa, 40.0)) * 0.013 * p.sinkRate;
    const rainWetFactor = smoothstep(0.28, 0.88, m);
    const kicharM = (0.050 + 0.024 * p.sinkRate) * p.kicharScale * rainWetFactor;
    const daldalM = (0.095 * p.sinkRate * p.daldalScale) * dd * smoothstep(0.65, 0.96, m);
    maxCarSinkM = dryBaseM + kicharM + daldalM;
  }
  maxCarSinkM = clamp(maxCarSinkM + clamp(tilthBonus, 0, 1) * 0.015, 0.002, 0.19);
  const maxFootSinkM = clamp(maxCarSinkM * 0.42, 0.001, 0.095);
  const grip = lerp(p.gripDry, p.gripWet, isSandy ? m : Math.pow(m, 0.9)) * (1.0 - dd * 0.22);
  const drag = lerp(p.rollingDragDry, p.rollingDragWet, m) + dd * 0.12;
  const stick = p.stickiness * smoothstep(0.24, 0.84, m);
  const reposeDeg = isSandy ? lerp(p.reposeDeg, 46, Math.sin(m * Math.PI)) : lerp(p.reposeDeg, 26, dd * 0.8 + m * 0.2);
  return { densityKgM3, bearingKpa, grip: clamp(grip, 0.10, 0.95), drag, stick, maxCarSinkM, maxFootSinkM, reposeDeg };
}
function queryStoneImpact(stones, wx, wz, contactRadius, speedMps, hardnessScale) {
  if (!stones || stones.length === 0 || hardnessScale <= 0.05) return { hit: false, liftM: 0, impulseN: 0, kind: '' };
  let maxLift = 0, totalImpulse = 0, hitKind = '';
  for (let i = 0; i < stones.length; i++) {
    const st = stones[i], dx = wx - st.x, dz = wz - st.z, rr = contactRadius + st.r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr) {
      const overlap = clamp(1.0 - Math.sqrt(d2) / rr, 0, 1);
      const lift = st.h * overlap * hardnessScale;
      if (lift > maxLift) { maxLift = lift; hitKind = st.kind; }
      totalImpulse += 1800 * st.hardness * hardnessScale * overlap * (0.65 + clamp(speedMps, 0, 3.0) * 1.15);
    }
  }
  return { hit: maxLift > 0.002, liftM: maxLift, impulseN: Math.min(totalImpulse, 6200), kind: hitKind };
}
// ---- his Jungle lab (stampTyreTrack): the depth numbers
function jungleDepth(biome, rootGrip, looseBoost, w, isSpin, isSkid) {
  const rootResistance = 1.0 - rootGrip * 0.62;
  const wetnessSoftening = w < 0.30 ? (0.008 + w * 0.015) * looseBoost
    : w < 0.68 ? (0.014 + (w - 0.30) * 0.042) * (biome === 'ladakh' ? 1.35 : 1.0)
    : (0.030 + Math.pow((w - 0.68) / 0.32, 1.4) * 0.068);
  return wetnessSoftening * (0.65 + rootResistance * 0.85) * (isSpin ? 1.45 : (isSkid ? 1.32 : 1.0));
}
const TYRE_R = 0.39, TYRE_W = 0.26;        // his jungle lab's test tyre

const DEFCOL = [0.3, 0.22, 0.14];
// WHAT EACH SOIL THROWS up from a tyre (the look of the particles only; grip, sinking and ruts are Alok's soil physics, untouched).
//   dust: cloud amount when dry, hang: how long it stays, fall: heavy grains that drop fast (sand), grain / lump / stone: how much of each is flung and its size (gs / ls / ss, m),
//   brittle: chance that a lump breaks on landing, sc: stone colour, litter: leaves off a jungle floor
const THROW = {
  khadar:        { dust: 1.0,  hang: 2.1, grain: 0.55, gs: 0.012, lump: 0.35, ls: 0.028, brittle: 0.9,  stone: 0,    ss: 0.03 },
  bhangar:       { dust: 0.65, hang: 1.6, grain: 0.35, gs: 0.013, lump: 0.7,  ls: 0.038, brittle: 0.35, stone: 0.3,  ss: 0.022, sc: [0.36, 0.32, 0.24] },
  ploughed:      { dust: 0.8,  hang: 1.7, grain: 0.5,  gs: 0.015, lump: 1.0,  ls: 0.046, brittle: 0.6,  stone: 0.02, ss: 0.025 },
  paddy:         { dust: 0.3,  hang: 1.1, grain: 0.15, gs: 0.012, lump: 0.75, ls: 0.044, brittle: 0.15, stone: 0,    ss: 0.03 },
  tal_clay:      { dust: 0.18, hang: 1.1, grain: 0.12, gs: 0.012, lump: 0.85, ls: 0.052, brittle: 0.08, stone: 0,    ss: 0.03 },
  waterline_mud: { dust: 0.45, hang: 1.4, grain: 0.25, gs: 0.012, lump: 0.65, ls: 0.04,  brittle: 0.4,  stone: 0.05, ss: 0.025 },
  ghat_path:     { dust: 0.75, hang: 1.6, grain: 0.45, gs: 0.012, lump: 0.18, ls: 0.025, brittle: 0.3,  stone: 0.45, ss: 0.024 },
  river_bank:    { dust: 0.75, hang: 1.8, grain: 0.5,  gs: 0.013, lump: 0.55, ls: 0.038, brittle: 0.65, stone: 0.1,  ss: 0.025 },
  dry_sand:      { dust: 0.62, hang: 0.9, fall: true, grain: 2.2, gs: 0.018, lump: 0,   ls: 0.02,  brittle: 1,    stone: 0.02, ss: 0.02 },
  damp_sand:     { dust: 0.1,  hang: 0.7, grain: 1.1,  gs: 0.019, lump: 0.4,  ls: 0.03,  brittle: 0.95, stone: 0.04, ss: 0.022 },
  flood_mud:     { dust: 0.65, hang: 1.7, grain: 0.3,  gs: 0.012, lump: 0.8,  ls: 0.04,  brittle: 0.55, stone: 0,    ss: 0.03 },
  pebble_bed:    { dust: 0.16, hang: 0.8, grain: 0.55, gs: 0.02,  lump: 0,    ls: 0.02,  brittle: 1,    stone: 1.25, ss: 0.036 },
  jungle:        { dust: 0.1,  hang: 1.0, grain: 0.15, gs: 0.012, lump: 0.9,  ls: 0.03,  brittle: 0.5,  stone: 0.03, ss: 0.024, litter: 0.7 },
  shivalik:      { dust: 0.55, hang: 1.5, grain: 0.45, gs: 0.014, lump: 0.55, ls: 0.036, brittle: 0.6,  stone: 0.55, ss: 0.03 },
  sukha_pahad:   { dust: 0.95, hang: 1.9, grain: 0.9,  gs: 0.015, lump: 0.15, ls: 0.03,  brittle: 0.8,  stone: 0.8,  ss: 0.03 },
};
const ZERO = { grip: 0.8, drag: 0.07, stick: 0, maxCarSinkM: 0.01, maxFootSinkM: 0.004, reposeDeg: 38, densityKgM3: 1500, bearingKpa: 150 };

class AlokSoil {
  constructor() {
    this.name = 'Alok soil physics'; this.version = 'pkg30'; this.ext = 0.6;
    this.host = null; this.r = null; this.gl = null; this.world = null; this.fx = null; this.T = null; this.win = null; this.legacy = null; this.isHard = () => false;
    this.set = null; this.P = []; this.defId = 0;
    this.data = new Uint8Array(N * N * 4);
    const NS = NB * NB;
    this.sbx = new Int32Array(NS).fill(1 << 30); this.sbz = new Int32Array(NS).fill(1 << 30);
    this.dirty = new Uint8Array(NS); this.gpuF = new Uint8Array(NS); this.gpuList = [];
    this.store = new Map(); this.bx0 = 1 << 30; this.bz0 = 1 << 30; this.mq = []; this._first = true;
    this.metaData = new Uint8Array(N * N);
    this._ph = { moist: 0.3, cover: 0.25 }; this._sf = {}; this.dug = 0; this.clock = 0;
    this.patch = { cx: 0, cz: 0, half: PHALF }; this.patchModel = new Float32Array(16); this.patchModel[0] = this.patchModel[5] = this.patchModel[10] = this.patchModel[15] = 1;
  }
  // ------------------------------------------------------------------ the door
  init(host) {
    this.host = host; this.r = host.r; this.gl = host.gl; this.world = host.world; this.fx = host.fx; this.T = host.T; this.win = host.win; this.legacy = host.legacy; this.isHard = host.isHard || this.isHard; this.set = host.soilSet;
    const gl = this.gl;
    this.meta = gl.createTexture(); this.tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + 3); gl.bindTexture(gl.TEXTURE_2D, this.meta);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, this.metaData);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.activeTexture(gl.TEXTURE0 + 2); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.data);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.activeTexture(gl.TEXTURE0);
    this.patchMesh = this._makePatch();
    // his physics per soil of the installed set
    for (let id = 1; id < 40; id++) {
      const inf = this.set && this.set.info ? this.set.info(id) : null; if (!inf) break;
      const ph = inf.phys || {}, k = ph.kind || 'none';
      const e = { id, key: inf.key, kind: k, swamp: ph.swamp > 0 ? ph.swamp : 0.84, layers: inf.layers || null, depth: inf.depth || 0.6, soil: null, rootGrip: 0.6, looseBoost: 1, biome: 'jungle', dust: 0.35, spray: 0.5, stoneHard: 0, def: ph.defaultMoisture ?? 0.2 };
      if (k === 'bihar' && ph.physics) { e.soil = { physics: ph.physics }; e.dust = ph.physics.dustDry ?? 0.5; e.spray = ph.physics.sprayWet ?? 0.5; e.stoneHard = ph.physics.stoneHardness || 0; }
      else if (k === 'jungle') { e.rootGrip = ph.rootGrip ?? 0.6; e.looseBoost = ph.looseBoost ?? 1; e.biome = ph.biome || 'jungle'; e.dust = e.biome === 'ladakh' ? 0.75 : 0.2; e.spray = 0.45; }
      this.P[id] = e; if (e.key === 'bhangar') this.defId = id;
    }
    if (!this.defId) this.defId = 1;
  }
  dispose() { const gl = this.gl; if (gl) { if (this.tex) gl.deleteTexture(this.tex); if (this.meta) gl.deleteTexture(this.meta); } if (this.r) this.r.soil = null; }
  update() {}
  grow(dt) { this.clock += dt; }
  _makePatch() {
    const n = Math.round(2 * PHALF / PQ), v = n + 1, V = v * v, SK = 4 * v, pos = new Float32Array((V + SK) * 3), nrm = new Float32Array((V + SK) * 3), col = new Float32Array((V + SK) * 3).fill(1), uv = new Float32Array((V + SK) * 2), idx = new Uint32Array(n * n * 6 + 4 * n * 12);
    for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) { const k = j * v + i; pos[k * 3] = -PHALF + i * PQ; pos[k * 3 + 2] = -PHALF + j * PQ; nrm[k * 3 + 1] = 1; uv[k * 2] = i * PQ; uv[k * 2 + 1] = j * PQ; }
    let o = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * v + i, b = a + 1, c = a + v, d = c + 1; idx[o++] = a; idx[o++] = c; idx[o++] = d; idx[o++] = a; idx[o++] = d; idx[o++] = b; }
    // a hanging rim round the patch (both faces): should the big mesh under its edge be lower for a moment (still streaming), soil is seen there, never the sky through a slit
    let k = V;
    for (const [i0, j0, di, dj] of [[0, 0, 1, 0], [0, n, 1, 0], [0, 0, 0, 1], [n, 0, 0, 1]]) {
      const base = k;
      for (let q = 0; q < v; q++, k++) { const s = (j0 + dj * q) * v + i0 + di * q; pos[k * 3] = pos[s * 3]; pos[k * 3 + 1] = -SKIRT; pos[k * 3 + 2] = pos[s * 3 + 2]; nrm[k * 3 + 1] = 1; uv[k * 2] = uv[s * 2]; uv[k * 2 + 1] = uv[s * 2 + 1]; }
      for (let q = 0; q < n; q++) { const a = (j0 + dj * q) * v + i0 + di * q, b = (j0 + dj * (q + 1)) * v + i0 + di * (q + 1), a2 = base + q, b2 = a2 + 1; for (const t of [a, b, a2, b, b2, a2, a, a2, b, b, a2, b2]) idx[o++] = t; }
    }
    // flake 2 = bare soil: a rut shows the soil's colour at once (there is no turf to tear any more)
    const mat = { kind: 7, flake: 2, base: [0.11, 0.1, 0.07], texScale: 1, poly: 1, terr: true };
    this.mat = mat; this.matIn = { ...mat, doubleSided: true };                     // double-sided only while the camera is under the surface (as the big mesh does)
    const m = this.r.createMesh({ pos, nrm, col, uv, idx }, { groups: [{ start: 0, count: idx.length, mat }], radius: 30 });
    m.brad = 1e6;
    return m;
  }
  // ------------------------------------------------------------------ window, blocks, texture (as the engine's deformable ground has always worked)
  gpu(cam) {
    const cbx = Math.floor(cam[0] / BM), cbz = Math.floor(cam[2] / BM);
    if (Math.abs(cbx - (this.bx0 + NB / 2)) > 3 || Math.abs(cbz - (this.bz0 + NB / 2)) > 3) this._recentre(cbx - NB / 2, cbz - NB / 2);
    this._classify(cam, this._first ? 140 : 2.5); this._first = false;
    this._sync();
    const r = this.r, c = r.cam || {}, e = r.eye;
    let fx = c.target ? c.target[0] - e[0] : 0, fz = c.target ? c.target[2] - e[2] : 0; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    // The patch takes its heights from the terrain window (128 m round the streaming camera), so it must stay INSIDE that window: a TV / cinematic / drone eye can be far from it, and a patch outside the
    // window reads the heights of a place 128 m away (on a slope: a 36 m hole in the ground). Until the window is ready there is no patch at all (the chunks draw the ground alone).
    const W = this.win;
    this._patchOn = !W || W.on;
    const pc = this.patch; let cx = e[0] + fx * 6, cz = e[2] + fz * 6;
    if (W && W.on) { const lim = W.size / 2 - PHALF - 5, mx = W.ox + W.size / 2, mz = W.oz + W.size / 2; cx = clamp(cx, mx - lim, mx + lim); cz = clamp(cz, mz - lim, mz + lim); }
    pc.cx = Math.round(cx / PQ) * PQ; pc.cz = Math.round(cz / PQ) * PQ;
    this.patchModel[12] = pc.cx; this.patchModel[13] = PY; this.patchModel[14] = pc.cz;
    return { tex: this.tex, meta: this.meta, ox: this.bx0 * BM, oz: this.bz0 * BM, size: WIN, patch: this._patchOn ? pc : null };
  }
  draw(r) {
    if (!this._patchOn) return;
    const e = r.eye, T = this.T;
    if (e && T && T.h) this.patchMesh.groups[0].mat = e[1] < T.h(e[0], e[2]) + 0.8 ? this.matIn : this.mat;
    r.add(this.patchMesh, this.patchModel, { cast: false });
  }
  _recentre(bx0, bz0) {
    this.bx0 = bx0; this.bz0 = bz0;
    for (let sz = 0; sz < NB; sz++) for (let sx = 0; sx < NB; sx++) {
      const bx = bx0 + mod(sx - bx0, NB), bz = bz0 + mod(sz - bz0, NB), si = sz * NB + sx;
      if (this.sbx[si] === bx && this.sbz[si] === bz) continue;
      if (this.dirty[si]) { this.store.set(this.sbx[si] + ':' + this.sbz[si], this._copyOut(si)); }
      this.dirty[si] = 0; this.sbx[si] = bx; this.sbz[si] = bz;
      const st = this.store.get(bx + ':' + bz);
      if (st) { this._copyIn(si, st); this.store.delete(bx + ':' + bz); this.dirty[si] = 1; }
      else for (let r = 0; r < BLK; r++) this.data.fill(0, ((sz * BLK + r) * N + sx * BLK) * 4, ((sz * BLK + r) * N + sx * BLK + BLK) * 4);
      for (let r = 0; r < BLK; r++) this.metaData.fill(0, (sz * BLK + r) * N + sx * BLK, (sz * BLK + r) * N + sx * BLK + BLK);
      this.mq.push(si); this._gpu(si);
    }
  }
  _copyOut(si) { const sx = si % NB, sz = (si / NB) | 0, out = new Uint8Array(BLK * BLK * 4); for (let r = 0; r < BLK; r++) out.set(this.data.subarray(((sz * BLK + r) * N + sx * BLK) * 4, ((sz * BLK + r) * N + sx * BLK + BLK) * 4), r * BLK * 4); return out; }
  _copyIn(si, arr) { const sx = si % NB, sz = (si / NB) | 0; for (let r = 0; r < BLK; r++) this.data.set(arr.subarray(r * BLK * 4, (r + 1) * BLK * 4), ((sz * BLK + r) * N + sx * BLK) * 4); }
  _gpu(si) { if (!this.gpuF[si]) { this.gpuF[si] = 1; this.gpuList.push(si); } }
  _classify(cam, ms) {
    if (!this.mq.length) return;
    const t0 = performance.now(), cb = [Math.floor(cam[0] / BM), Math.floor(cam[2] / BM)];
    while (this.mq.length) {
      let bi = 0, bd = 1e9;
      for (let i = 0; i < this.mq.length; i++) { const si = this.mq[i], d = Math.hypot(this.sbx[si] - cb[0], this.sbz[si] - cb[1]); if (d < bd) { bd = d; bi = i; } }
      const si = this.mq[bi]; this.mq[bi] = this.mq[this.mq.length - 1]; this.mq.pop();
      this._metaBlock(si);
      if (bd > 8 && performance.now() - t0 > ms) break;
    }
  }
  // meta code of the ground at a point: 0 = hard (road, rock, snow, floor), else soft soil (the codes of the old ground sheets are kept: 255 lawn / 200 crop / 170 ripe crop / 140 bare or ploughed)
  _cover(x, z) {
    const L = this.legacy;
    if (L && L.on && x > L.plateau[0] && x < L.plateau[2] && z > L.plateau[1] && z < L.plateau[3]) return 255;
    const W = this.win;
    if (!W || !W.at(x, z, this._ph)) return 255;
    const c = this._ph.cover;
    if (c < 0 || this._ph.hard) return 0;
    return c > 0.9 ? 170 : c > 0.65 ? 200 : c > 0.4 ? 140 : c > 0.1 ? 255 : 140;
  }
  _metaBlock(si) {
    const sx = si % NB, sz = (si / NB) | 0, bx = this.sbx[si], bz = this.sbz[si], x0 = bx * BM, z0 = bz * BM, md = this.metaData, L = this.legacy;
    const hard = (x, z) => !!(L && L.on && this.isHard(x, z));
    const code = this.T ? this._cover(x0 + BM / 2, z0 + BM / 2) : 255;
    let s0 = 0, s1 = 0;
    if (code === 0) s0 = 1; else for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { if (hard(x0 + (i + 0.5) * 0.5, z0 + (j + 0.5) * 0.5)) s0 = 1; else s1 = 1; if (s0 && s1) break; }
    for (let r = 0; r < BLK; r++) {
      const o = (sz * BLK + r) * N + sx * BLK;
      if (!s0 || !s1) md.fill(s1 ? code : 0, o, o + BLK);
      else for (let i = 0; i < BLK; i++) md[o + i] = hard(x0 + (i + 0.5) * CELL, z0 + (r + 0.5) * CELL) ? 0 : code;
    }
    this._gpu(si);
  }
  _sync() {
    if (!this.gpuList.length) return;
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.activeTexture(gl.TEXTURE0 + 2); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    const full = this.gpuList.length > 96;
    if (full) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, this.data);
    else {
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, N);
      for (const si of this.gpuList) { const sx = (si % NB) * BLK, sz = ((si / NB) | 0) * BLK; gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, sx); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, sz); gl.texSubImage2D(gl.TEXTURE_2D, 0, sx, sz, BLK, BLK, gl.RGBA, gl.UNSIGNED_BYTE, this.data); }
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    }
    gl.activeTexture(gl.TEXTURE0 + 3); gl.bindTexture(gl.TEXTURE_2D, this.meta);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (full) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RED, gl.UNSIGNED_BYTE, this.metaData);
    else {
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, N);
      for (const si of this.gpuList) { const sx = (si % NB) * BLK, sz = ((si / NB) | 0) * BLK; gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, sx); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, sz); gl.texSubImage2D(gl.TEXTURE_2D, 0, sx, sz, BLK, BLK, gl.RED, gl.UNSIGNED_BYTE, this.metaData); }
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const si of this.gpuList) this.gpuF[si] = 0;
    this.gpuList.length = 0;
    gl.activeTexture(gl.TEXTURE0);
  }
  reset() {
    this.store.clear(); this.data.fill(0); this.metaData.fill(0);
    this.sbx.fill(1 << 30); this.sbz.fill(1 << 30); this.dirty.fill(0); this.mq.length = 0; this.gpuList.length = 0; this.gpuF.fill(0); this.bx0 = 1 << 30; this.bz0 = 1 << 30; this._first = true;
    const gl = this.gl; if (gl && this.tex) { gl.activeTexture(gl.TEXTURE0 + 2); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, this.data); gl.activeTexture(gl.TEXTURE0); }
  }
  rebase(sx, sz) {
    const bi = sx / BM, bj = sz / BM;
    for (let si = 0; si < this.sbx.length; si++) if (this.sbx[si] !== 1 << 30) { this.sbx[si] -= bi; this.sbz[si] -= bj; }
    if (this.bx0 !== 1 << 30) { this.bx0 -= bi; this.bz0 -= bj; }
    const st = new Map();
    for (const [k, v] of this.store) { const c = k.indexOf(':'); st.set((+k.slice(0, c) - bi) + ':' + (+k.slice(c + 1) - bj), v); }
    this.store = st;
  }
  setLegacy(on) {
    const L = this.legacy; if (!L) return;
    L.on = on; this.mq.length = 0; this._first = true;
    for (let si = 0; si < this.sbx.length; si++) if (this.sbx[si] !== 1 << 30) this.mq.push(si);
  }
  // ------------------------------------------------------------------ cells
  _off(i, j) { const bx = Math.floor(i / BLK), bz = Math.floor(j / BLK); if (bx < this.bx0 || bx >= this.bx0 + NB || bz < this.bz0 || bz >= this.bz0 + NB) return -1; return (mod(j, N) * N + mod(i, N)) * 4; }
  _mark(i, j) { const si = mod(Math.floor(j / BLK), NB) * NB + mod(Math.floor(i / BLK), NB); this.dirty[si] = 1; this._gpu(si); }
  soft(x, z) { const o = this._off(Math.floor(x / CELL), Math.floor(z / CELL)); return o >= 0 && this.metaData[o >> 2] > 127; }
  heightAt(x, z) {
    const fx = x / CELL - 0.5, fz = z / CELL - 0.5, i0 = Math.floor(fx), j0 = Math.floor(fz), tx = fx - i0, tz = fz - j0, d = this.data;
    let h = 0;
    for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) { const o = this._off(i0 + di, j0 + dj); if (o < 0) continue; h += (di ? tx : 1 - tx) * (dj ? tz : 1 - tz) * (d[o + 3] * MND - d[o] * DIG); }
    return h;
  }
  stateAt(x, z) { const o = this._off(Math.floor(x / CELL), Math.floor(z / CELL)); return o < 0 ? [0, 0] : [this.data[o] * DIG, this.data[o + 1] / 255]; }
  // ------------------------------------------------------------------ the ground under a point: his physics of the soil(s) that lie there
  _one(id, m, dd, tilth, load, spin, skid) {
    const e = this.P[id] || this.P[this.defId];
    if (e && e.kind === 'bihar') { const r = evaluateSoilPhysics(e.soil, m, dd, tilth); r.maxCarSinkM = clamp(r.maxCarSinkM * load, 0.002, 0.19); return r; }
    if (e && e.kind === 'jungle') {
      // the Jungle lab: rut depth from rootGrip / moisture / looseBoost (his formula). Grip and drag: ASSUMED (see the header)
      const depth = jungleDepth(e.biome, e.rootGrip, e.looseBoost, m, spin, skid) * load;
      const grip = clamp(e.rootGrip * lerp(1, 0.55, clamp(m, 0, 1)) * (1 - dd * 0.22), 0.10, 0.95), drag = lerp(0.06, 0.20, clamp(m, 0, 1)) + dd * 0.12;
      return { densityKgM3: lerp(1400, 1900, m), bearingKpa: lerp(160, 50, m), grip, drag, stick: 0.5 * smoothstep(0.24, 0.84, m), maxCarSinkM: depth, maxFootSinkM: depth * 0.42, reposeDeg: e.biome === 'ladakh' ? 36 : 34 };
    }
    return ZERO;
  }
  // out: his numbers blended over the two strongest soils of the window (share sb of the second), plus moisture, daldal, dust / spray, kind of the stronger soil
  surface(x, z, Fn, spin, skid, out) {
    const o = out || {};
    let m = 0.3, s1 = 0, s2 = 0, sb = 0, hard = 0;
    if (this.win && this.win.at(x, z, this._ph)) { const ph = this._ph; m = ph.moist; hard = ph.hard || 0; s1 = ph.s1 | 0; s2 = ph.s2 | 0; sb = ph.sb || 0; }
    if (!s1) { s1 = this.defId; s2 = s1; sb = 0; }
    if (!s2) s2 = s1;
    const t = s1 === s2 ? 0 : sb, A = this.P[s1] || this.P[this.defId], B = this.P[s2] || A, dom = t < 0.5 ? A : B;
    const dd = clamp((m - dom.swamp) * 3.5, 0, 1);
    let tilth = 0; { const oo = this._off(Math.floor(x / CELL), Math.floor(z / CELL)); if (oo >= 0) tilth = this.data[oo + 1] / 255; }
    const load = clamp(Math.pow(Math.max(Fn, 600) / 3500, 0.7), 0.55, 1.5);            // GLUE: his test car's sinkage, scaled by the wheel load
    const a = this._one(A.id, m, dd, tilth, load, spin, skid), b = t > 0 ? this._one(B.id, m, dd, tilth, load, spin, skid) : a;
    o.grip = lerp(a.grip, b.grip, t); o.drag = lerp(a.drag, b.drag, t); o.stick = lerp(a.stick, b.stick, t); o.sink = lerp(a.maxCarSinkM, b.maxCarSinkM, t); o.repose = lerp(a.reposeDeg, b.reposeDeg, t);
    o.density = lerp(a.densityKgM3, b.densityKgM3, t); o.m = m; o.dal = dd; o.id = dom.id; o.id1 = A.id; o.kind = dom.kind; o.hard = hard; o.dust = lerp(A.dust, B.dust, t); o.spray = lerp(A.spray, B.spray, t); o.biome = dom.biome; o.rootGrip = dom.rootGrip; o.looseBoost = dom.looseBoost;
    return o;
  }
  // the engine calls this for a wheel right after soft() said yes (vehicle.js): the wheel's friction and rolling resistance for THIS step. (The tyre's own mu is multiplied by gripS.)
  apply(w, x, z) {
    const sf = this.surface(x, z, w.Fn || 3500, false, false, this._sf);
    w.gripS = sf.grip;
    w.rrS = Math.max(0.15, (sf.drag - 0.017) / 0.013);
  }
  // ------------------------------------------------------------------ tyres
  wheel(w, body, dt, player) {
    const cp = w.contact, Fn = w.Fn || 0;
    if (!cp || !w.grounded || !w.soft || Fn < 120) { w._sx = undefined; return; }
    const x = cp[0], z = cp[2], Rm = body.R, cs = Math.cos(w.steer || 0), sn = Math.sin(w.steer || 0);
    let fx = -Rm[6] * cs + Rm[0] * sn, fz = -Rm[8] * cs + Rm[2] * sn;
    const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const lx = -fz, lz = fx;
    const wr = (w.omega || 0) * w.R, vl = w.vlong || 0, vt = w.vlat || 0;
    const pxv = (vl - wr) * fx + vt * lx, pzv = (vl - wr) * fz + vt * lz;
    const vs = Math.hypot(pxv, pzv), spd = Math.hypot(vl, vt), slip = clamp(vs / Math.max(spd, 3), 0, 1);
    const spin = vs > 1.2, skid = !spin && Math.abs(vt) > 2.5;
    const sf = this.surface(x, z, Fn, spin, skid, this._sf);
    w.gripS = sf.grip; w.rrS = Math.max(0.15, (sf.drag - 0.017) / 0.013);
    const gy = cp[1];
    if (w._sx === undefined || Math.hypot(x - w._sx, z - w._sz) > 3) { w._sx = x; w._sz = z; }
    const sx0 = w._sx, sz0 = w._sz, dx = x - sx0, dz = z - sz0, len = Math.hypot(dx, dz), steps = clamp(Math.ceil(len / 0.07), 1, 14);
    const hw = (w.tw || 0.22) * 0.5, dirX = len > 0.002 ? dx / len : fx, dirZ = len > 0.002 ? dz / len : fz;
    let vol = 0;
    for (let s = 1; s <= steps; s++) {
      const cx = sx0 + dx * s / steps, cz = sz0 + dz * s / steps;
      if (sf.kind === 'jungle') this._stampJungle(cx, cz, sf, Math.max(TYRE_W * 0.72, hw * 0.9), spin ? 0.26 : 0.48);
      else vol += this._stampBihar(cx, cz, dirX, dirZ, Math.max(0.078, hw), sf.sink, 0.9, 0.14);
    }
    w._sx = x; w._sz = z;
    // the stationary burnout pit (his Jungle lab): a spinning tyre that is not going anywhere digs a tight pit under itself and piles the soil behind it
    if (sf.kind === 'jungle' && spin && spd < 2.5) vol += this._burnout(x, z, lx, lz, fx, fz, sf, dt);
    if (vol > 1e-5) {
      const ux = pxv / (vs || 1), uz = pzv / (vs || 1), back = 0.4 + 0.04 * Math.min(vs, 12);
      this._deposit(x + ux * back, z + uz * back, 0.3, vol * 1.0);
      this._relax(x + ux * back, z + uz * back, 0.7, sf.repose, 2);
    }
    this._fx(w, x, gy, hw, pxv, pzv, vs, spd, sf, dt, player, body);
  }
  // his stampVehicleOrFoot (the stone shield is left out, see LIMITS): equilibrium rut, shoulder berm, shoved pile
  _stampBihar(wx, wz, dirX, dirZ, radiusM, target, bermScale, tilthAdd) {
    const d = this.data, i0 = Math.floor((wx - radiusM * 1.75) / CELL), i1 = Math.floor((wx + radiusM * 1.75) / CELL), j0 = Math.floor((wz - radiusM * 1.75) / CELL), j1 = Math.floor((wz + radiusM * 1.75) / CELL);
    let shoved = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = this._off(i, j); if (o < 0 || this.metaData[o >> 2] < 128) continue;
      const nr = Math.hypot((i + 0.5) * CELL - wx, (j + 0.5) * CELL - wz) / radiusM;
      if (nr > 1.75) continue;
      if (nr < 1.0) {
        const bowl = Math.pow(1.0 - nr * nr, 0.72);
        if (d[o + 3] > 1) { const cut = d[o + 3] * MND * bowl * 0.42; d[o + 3] = Math.max(0, d[o + 3] - Math.ceil(cut / MND)); shoved += cut * CELL * CELL; }
        const desired = target * bowl, pit = d[o] * DIG;
        if (pit < desired) d[o] = Math.min(255, d[o] + stoch((desired - pit) * 0.48 / DIG));
        d[o + 1] = Math.min(255, d[o + 1] + stoch(tilthAdd * bowl * 255));
        d[o + 2] = Math.max(d[o + 2], Math.round(160 * bowl));
      } else {
        const rim = Math.exp(-((nr - 1.18) * (nr - 1.18)) * 10.5), maxBerm = Math.min(target * 0.36, 0.045), addBerm = maxBerm * bermScale * rim;
        if (d[o + 3] * MND < maxBerm) d[o + 3] = Math.min(255, d[o + 3] + stoch(addBerm * 0.35 / MND));
        d[o + 1] = Math.min(255, d[o + 1] + stoch(tilthAdd * rim * 0.55 * 255));
      }
      this._mark(i, j);
    }
    if (shoved > 1e-5) { const sx = -dirZ, sz = dirX, f = radiusM * 1.25; this._deposit(wx + dirX * f * 0.65 + sx * f * 0.85, wz + dirZ * f * 0.65 + sz * f * 0.85, radiusM * 1.15, shoved * 0.48); this._deposit(wx + dirX * f * 0.65 - sx * f * 0.85, wz + dirZ * f * 0.65 - sz * f * 0.85, radiusM * 1.15, shoved * 0.48); }
    return 0;
  }
  // his Jungle lab stampTyreTrack: the rut (smooth bowl up to maxDepth), and when it is wet a lifted shoulder
  _stampJungle(wx, wz, sf, radius, stepK) {
    const maxD = sf.sink, stepDepth = maxD * stepK, outerR = radius * 1.55, w = sf.m, d = this.data;
    const i0 = Math.floor((wx - outerR) / CELL), i1 = Math.floor((wx + outerR) / CELL), j0 = Math.floor((wz - outerR) / CELL), j1 = Math.floor((wz + outerR) / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = this._off(i, j); if (o < 0 || this.metaData[o >> 2] < 128) continue;
      const dist = Math.hypot(((i + 0.5) * CELL - wx) * 0.85, (j + 0.5) * CELL - wz);
      if (dist < radius) {
        const t = 1 - dist / radius, sm = t * t * (3 - 2 * t), cur = d[o] * DIG, next = Math.min(maxD, cur + stepDepth * sm);
        if (next > cur) { d[o] = Math.min(255, Math.max(d[o], Math.round(next / DIG - 0.3 + Math.random()))); d[o + 2] = Math.max(d[o + 2], Math.round(150 * sm)); this._mark(i, j); }
      } else if (dist < outerR && w > 0.55 && d[o] < 2) {
        const bt = (dist - radius) / (outerR - radius), lift = stepDepth * 0.25 * Math.sin(bt * Math.PI), cap = maxD * 0.35;
        if (d[o + 3] * MND < cap) { d[o + 3] = Math.min(255, d[o + 3] + stoch(lift / MND)); this._mark(i, j); }
      }
    }
  }
  // his Jungle lab excavateBurnoutPit: an ellipse under the tyre, depth capped at 0.22 + 0.03 w, rate (0.145 + 0.070 w) * (1.25 - 0.35 rootGrip) m/s, slower the deeper it gets
  _burnout(tx, tz, lx, lz, fx, fz, sf, dt) {
    const w = sf.m, pitMax = 0.22 + w * 0.03, rootFactor = 1.25 - sf.rootGrip * 0.35, digRate = (0.145 + w * 0.070) * rootFactor * dt;
    const pitRx = TYRE_R * 0.96, pitRz = TYRE_W * 0.88, R = Math.max(pitRx, pitRz), d = this.data;
    const i0 = Math.floor((tx - R) / CELL), i1 = Math.floor((tx + R) / CELL), j0 = Math.floor((tz - R) / CELL), j1 = Math.floor((tz + R) / CELL);
    let vol = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = this._off(i, j); if (o < 0 || this.metaData[o >> 2] < 128) continue;
      const px = (i + 0.5) * CELL - tx, pz = (j + 0.5) * CELL - tz, nx = (px * fx + pz * fz) / pitRx, nz = (px * lx + pz * lz) / pitRz, e = Math.hypot(nx, nz);
      if (e >= 1) continue;
      const t = 1 - e, shape = t * t * (3 - 2 * t), cur = d[o] * DIG, ratio = cur / pitMax, step = digRate * shape * Math.max(0.18, 1 - ratio * 0.72), next = Math.min(pitMax, cur + step);
      const inc = stoch((next - cur) / DIG); if (inc > 0 && d[o] < 255) { d[o] = Math.min(255, d[o] + inc); vol += inc * DIG * CELL * CELL; this.dug += inc; this._mark(i, j); }
    }
    return vol;
  }
  // his depositPileAt: pit-first backfill, then a rounded dome, never a spike
  _deposit(cx, cz, radiusM, vol) {
    const d = this.data, existing = (() => { const o = this._off(Math.floor(cx / CELL), Math.floor(cz / CELL)); return o < 0 ? 0 : d[o + 3] * MND; })();
    const effRad = clamp(radiusM + existing * 1.15, radiusM, 0.42 * 2.2), i0 = Math.floor((cx - effRad) / CELL), i1 = Math.floor((cx + effRad) / CELL), j0 = Math.floor((cz - effRad) / CELL), j1 = Math.floor((cz + effRad) / CELL);
    let ws = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = this._off(i, j); if (o < 0) continue;
      const nr = Math.hypot((i + 0.5) * CELL - cx, (j + 0.5) * CELL - cz) / effRad; if (nr >= 1) continue;
      const c = Math.cos(nr * Math.PI * 0.5); ws += c * c * (1 + Math.min(2.6, d[o] * DIG * 10));
    }
    if (ws <= 0.001) return;
    const peak = clamp(vol / (ws * CELL * CELL), 0.001, 0.11);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = this._off(i, j); if (o < 0) continue;
      const nr = Math.hypot((i + 0.5) * CELL - cx, (j + 0.5) * CELL - cz) / effRad; if (nr >= 1) continue;
      const c = Math.cos(nr * Math.PI * 0.5), add = peak * c * c * (1 + Math.min(2.6, d[o] * DIG * 10));
      if (d[o] > 0) { const fill = Math.min(d[o] * DIG, add); d[o] = Math.max(0, d[o] - Math.round(fill / DIG)); const rem = add - fill; if (rem > 0) d[o + 3] = Math.min(255, d[o + 3] + stoch(rem / MND)); }
      else d[o + 3] = Math.min(255, d[o + 3] + stoch(add / MND));
      this._mark(i, j);
    }
  }
  // his relaxAngleOfRepose on the cells round (cx, cz): 8 neighbours, the loose soil slides down, into pits first
  _relax(cx, cz, rad, reposeDeg, passes) {
    const d = this.data, eff = clamp(reposeDeg * 0.76, 26.0, 36.5), maxO = Math.tan(eff * Math.PI / 180) * CELL, maxD = maxO * 1.4142;
    const i0 = Math.floor((cx - rad) / CELL), i1 = Math.floor((cx + rad) / CELL), j0 = Math.floor((cz - rad) / CELL), j1 = Math.floor((cz + rad) / CELL);
    const NBR = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (let p = 0; p < passes; p++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = this._off(i, j); if (o < 0) continue;
      let hp = d[o + 3] * MND; if (hp < 0.002) continue;
      let surf = hp - d[o] * DIG;
      for (let k = 0; k < 8; k++) {
        const on = this._off(i + NBR[k][0], j + NBR[k][1]); if (on < 0) continue;
        const lim = k < 4 ? maxO : maxD, diff = surf - (d[on + 3] * MND - d[on] * DIG);
        if (diff > lim) {
          const tr = Math.min(hp * 0.45, (diff - lim) * 0.26); if (tr <= 0.0002) continue;
          hp -= tr; d[o + 3] = Math.max(0, Math.round(hp / MND)); surf = hp - d[o] * DIG;
          const pit = d[on] * DIG;
          if (pit > 0.0005) { const fill = Math.min(pit, tr); d[on] = Math.max(0, d[on] - stoch(fill / DIG)); const rem = tr - fill; if (rem > 0) d[on + 3] = Math.min(255, d[on + 3] + stoch(rem / MND)); }
          else d[on + 3] = Math.min(255, d[on + 3] + stoch(tr / MND));
          this._mark(i + NBR[k][0], j + NBR[k][1]);
        }
      }
      this._mark(i, j);
    }
  }
  // WHAT COMES OFF A TYRE, in the soil's own colour. Dry soil: dust only (no white smoke on soil): a soft cloud that billows big in a hard drift or burnout, a low trail in ordinary driving that hangs and
  // settles slowly, and close behind the tyre the dense spray of grains, lumps and stones. Sand: much spray that drops fast, only a thin cloud. The wetter the ground, the less dust and the more mud.
  _fx(w, x, gy, hw, pxv, pzv, vs, spd, sf, dt, player, body) {
    const fxs = this.fx; if (!fxs || !fxs.ps || (vs < 1 && spd < 2)) return;
    const z = w.contact[2], e = this.P[sf.id] || this.P[this.defId], T = THROW[e.key] || THROW.bhangar;
    const dry = 1 - smoothstep(0.10, 0.40, sf.m), wet = smoothstep(0.22, 0.66, sf.m);
    const power = smoothstep(0.6, 5.5, vs), heavy = smoothstep(4, 15, vs);
    const roll = Math.min(1, spd / 14), cruise = smoothstep(2, 22, spd), loose = Math.sqrt(e.looseBoost || 1), rear = !w.front;
    const k = (player ? 1 : 0.35) * (0.45 + 0.55 * (fxs.quality ?? 1)) * dt * clamp(0.6 + 0.4 * (w.Fn || 3500) / 3500, 0.6, 1.3) * loose;
    const count = (rate) => { const n = rate * k; return (n | 0) + (Math.random() < n % 1 ? 1 : 0); };
    const ux = pxv / (vs || 1), uz = pzv / (vs || 1), se = Math.min(vs, 28), depth = this.stateAt(x, z)[0];
    const at = () => { const side = (Math.random() - 0.5) * hw * 1.9, back = Math.random() * 0.24; return [x + ux * back - uz * side, gy + 0.05, z + uz * back + ux * side]; };
    const fling = (lo, hi, el0, el1) => { const sp = Math.min(8.5, se * (lo + (hi - lo) * Math.random())), up = el0 + (el1 - el0) * Math.random(), side = (Math.random() - 0.5) * sp * 0.4; return [ux * sp - uz * side, Math.min(2.9, sp * up * 0.8) + 0.25, uz * sp + ux * side]; };   // soil is heavy: a low, short arc, never a fountain
    const mean = this._groundCol(x, z, sf.id), under = this._layerCol(sf.id, depth, 0.5), deep = clamp((depth - 0.04) / 0.2, 0, 0.4);   // surface soil has the ground's own colour; only a deep pit brings up the layer below
    const tint = (q) => { const d = (0.7 + 0.3 * q) * (1 - 0.2 * wet); return [lerp(mean[0], under[0], deep) * d, lerp(mean[1], under[1], deep) * d, lerp(mean[2], under[2], deep) * d]; };
    const amount = T.dust * (0.55 + 0.45 * sf.dust) * dry * Math.sqrt(dry);
    this._dirty(body, mean, dry, wet, T, spd, power, dt);
    if (amount > 0.02 && fxs.billow) {
      const room = clamp((fxs.dustCap - fxs.nDust) / (fxs.dustCap * 0.4), 0.06, 1), some = 0.4 + 0.6 * Math.min(1, amount);
      const bx = body.v[0], bz = body.v[2], settle = T.fall ? 0.4 : 0.05;
      const shade = () => { const g = (0.9 + Math.random() * 0.22) * (T.fall ? 0.86 : 1); return [Math.min(1, mean[0] * 1.3 * g + 0.018), Math.min(1, mean[1] * 1.3 * g + 0.015), Math.min(1, mean[2] * 1.3 * g + 0.012)]; };
      const trail = () => { const p = at(), b = Math.random() * Math.min(0.9, spd * 0.035); p[0] -= bx / (spd || 1) * b; p[2] -= bz / (spd || 1) * b; return p; };
      for (let n = count((spd * (rear ? 0.5 : 0.17) * smoothstep(2, 9, spd) + power * (rear ? 15 : 8)) * some * room); n > 0; n--) {
        const p = trail(), s0 = 0.24 + 0.22 * power + Math.random() * 0.1, s1 = s0 + 0.45 + 0.6 * cruise + (0.9 + 0.9 * Math.random()) * heavy * Math.min(1, 0.4 + amount) + 0.3 * Math.random();
        p[1] = gy + s0 * 0.7;
        fxs.billow(p, [pxv * 0.2 * power + bx * 0.13 + (Math.random() - 0.5) * (1.2 + 2 * heavy), 0.15 + Math.random() * (0.35 + 0.5 * cruise + 2.3 * heavy), pzv * 0.2 * power + bz * 0.13 + (Math.random() - 0.5) * (1.2 + 2 * heavy)],
          s0, s1, shade(), (0.17 + 0.15 * power + 0.08 * heavy) * Math.min(1.15, 0.3 + amount) * (T.fall ? 1.3 : 1), (1.5 + T.hang * 1.6 + 1.6 * heavy) * (0.7 + 0.6 * Math.random()), settle, gy);
      }
      for (let n = count((power * (rear ? 20 : 12) + cruise * (rear ? 4 : 1.5)) * some * room); n > 0; n--) {
        const p = at(), c = shade(), s0 = 0.13 + Math.random() * 0.07;
        p[1] = gy + s0 * 0.6;
        fxs.billow(p, [pxv * (0.22 + 0.18 * Math.random()) + bx * 0.22 + (Math.random() - 0.5) * 1.1, 0.25 + Math.random() * (0.4 + power), pzv * (0.22 + 0.18 * Math.random()) + bz * 0.22 + (Math.random() - 0.5) * 1.1],
          s0, s0 + 0.24 + 0.4 * power, [c[0] * 0.82, c[1] * 0.82, c[2] * 0.82], (0.34 + 0.3 * power) * Math.min(1, 0.35 + amount), 0.45 + 0.5 * Math.random(), settle * 3, gy);
      }
    }
    if (fxs.ps.length < 1400 && fxs.spray) {
      for (let n = count(power * (T.grain * (rear ? 32 : 22) * (T.fall ? 2.2 : 0.4) + 2) * (1 - 0.85 * wet)); n > 0; n--) fxs.spray(at(), fling(0.2, 0.68, 0.2, 1.05), (0.032 + Math.random() * 0.032) * (T.fall ? 1.7 : 1), tint(T.fall ? 0.62 + Math.random() * 0.45 : 0.75 + Math.random() * 0.5), 0.3 + Math.random() * 0.45, gy, Math.random() < 0.5 ? 0 : 1);
      if (T.fall) for (let n = count(cruise * (rear ? 9 : 4) * (1 - wet)); n > 0; n--) fxs.spray(at(), [body.v[0] * 0.22 + (Math.random() - 0.5) * 1.6, 0.7 + Math.random() * 1.5, body.v[2] * 0.22 + (Math.random() - 0.5) * 1.6], 0.045 + Math.random() * 0.045, tint(1), 0.3 + Math.random() * 0.3, gy, Math.random() < 0.5 ? 0 : 1);
      for (let n = count(power * (T.lump * 1.4 + T.stone * 0.7) * (1 - wet) + wet * (power * 8 + roll * 1.2)); n > 0; n--) fxs.spray(at(), fling(0.14, 0.52, 0.25, 1.1), 0.028 + Math.random() * 0.03, tint(wet > 0.3 ? 0.55 : 0.85), 0.4 + Math.random() * 0.5, gy, Math.random() < 0.5 ? 2 : 3);
    }
    if (fxs.ps.length < 1500 && fxs.soilBit) {
      for (let n = fxs.ps.length < 1100 ? count(T.grain * (1 - 0.7 * wet) * 42 * power) : 0; n > 0; n--) fxs.soilBit(0, at(), fling(0.22, 0.78, 0.18, 1.05), tint(0.62 + Math.random() * 0.55), T.gs * (1 + Math.random() * 1.2), gy);
      for (let n = count((T.lump * (1 - wet) * 0.13 + 0.36 * sf.spray * wet) * (30 * power + 2.5 * wet * roll)); n > 0; n--) { const u = Math.random(); fxs.soilBit(1, at(), fling(0.15, 0.55, 0.22, 1.1), tint(0.85), T.ls * (0.34 + 0.4 * u * u), gy, T.brittle * (1 - wet), wet > 0.3); }
      for (let n = count(T.stone * (3.5 * power + 0.35 * roll)); n > 0; n--) { const u = Math.random(), g = 0.75 + Math.random() * 0.5, c = T.sc || tint(1), m = T.sc ? 0 : 0.5; fxs.soilBit(2, at(), fling(0.15, 0.6, 0.12, 0.75), [lerp(c[0], 0.2, m) * g, lerp(c[1], 0.185, m) * g, lerp(c[2], 0.165, m) * g], T.ss * (0.42 + 0.45 * u * u), gy); }
      if (T.litter) for (let n = count(T.litter * (6 * power + 0.8 * roll)); n > 0; n--) { const g = 0.7 + Math.random() * 0.8; fxs.leaf(at(), fling(0.08, 0.3, 0.3, 1.2), [0.12 * g, 0.066 * g, 0.022 * g]); }
    }
  }
  // the colour the ground is really DRAWN with at (x, z): thrown soil, dust and the dirt on the car all use it, so nothing comes out darker than what it came from
  _groundCol(x, z, id) {
    if (this.win && this.win.at(x, z, this._ph) && this._ph.r !== undefined) return [this._ph.r, this._ph.g, this._ph.b];
    return (this.set && this.set.mean ? this.set.mean(id) : null) || DEFCOL;
  }
  // the car's BODY (not a tyre) lands on or scrapes the soil: a real hollow and soil-coloured dust. (No road marks on soil.)
  impact(x, y, z, r, depth) {
    if (!this.soft(x, z)) return;
    this.dent(x, z, r, depth);
    const fxs = this.fx; if (!fxs || !fxs.ps || depth < 0.04) return;
    const sf = this.surface(x, z, 3500, false, false, {}), dry = 1 - smoothstep(0.10, 0.40, sf.m), col = this._groundCol(x, z, sf.id);
    const gy = (this.T ? this.T.h(x, z) : 0);
    if (dry > 0.2 && fxs.billow) for (let i = 0; i < 7; i++) fxs.billow([x + (Math.random() - 0.5) * r, gy + 0.2, z + (Math.random() - 0.5) * r], [(Math.random() - 0.5) * 3, 0.5 + Math.random() * 1.4, (Math.random() - 0.5) * 3], 0.25, 0.8 + Math.random() * 0.8, [col[0] * 1.25, col[1] * 1.25, col[2] * 1.25], 0.22 * dry, 1.6 + Math.random(), 0.05, gy);
    if (fxs.soilBit) for (let i = 0; i < 14; i++) fxs.soilBit(0, [x, gy + 0.06, z], [(Math.random() - 0.5) * 5, 1 + Math.random() * 3, (Math.random() - 0.5) * 5], [col[0], col[1], col[2]], 0.014 + Math.random() * 0.016, gy);
  }
  // the car gathers the soil it drives in: a film of dry dust, or splashes of mud when the ground is wet (kept on the car body; a repaired / new car is clean)
  _dirty(body, col, dry, wet, T, spd, power, dt) {
    if (!body) return;
    const D = body.dirt || (body.dirt = { d: 0, m: 0, c: [col[0] * 1.25, col[1] * 1.25, col[2] * 1.25], mc: [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5] });
    const v = Math.min(spd, 40) / 10;
    const ad = dt * dry * (0.35 + 0.65 * T.dust) * (0.0007 * v + 0.005 * power);
    if (ad > 0) { const f = ad / (D.d * 0.3 + ad); for (let i = 0; i < 3; i++) D.c[i] = lerp(D.c[i], Math.min(1, col[i] * 1.25 + 0.012), f); D.d = Math.min(1, D.d + ad * (1 - D.d * 0.55)); }
    const am = dt * wet * (0.003 * v + 0.018 * power);
    if (am > 0) { const f = am / (D.m * 0.3 + am); for (let i = 0; i < 3; i++) D.mc[i] = lerp(D.mc[i], col[i] * 0.5, f); D.m = Math.min(1, D.m + am * (1 - D.m * 0.5)); }
  }
  // the colour (linear) of the stratum at depth dep (m) of soil id, his layers, a little lighter or darker clod by clod
  _layerCol(id, dep, k) {
    const e = this.P[id] || this.P[this.defId], LY = e && e.layers; const e2 = 0.85 + k * 0.3;
    if (!LY || !LY.length) { const c = (this.set && this.set.mean ? this.set.mean(id) : null) || DEFCOL; return [c[0] * e2, c[1] * e2, c[2] * e2]; }
    const f = clamp(dep / (e.depth || 0.6), 0, 1); let a = 0; while (a < LY.length - 1 && f > LY[a].end) a++;
    const c = LY[a].col; return [c[0] * e2, c[1] * e2, c[2] * e2];
  }
  // a hard round object lands (fruit, rock): a small crater with a rim
  dent(x, z, r, depth) {
    if (!this.soft(x, z)) return;
    const R = r * 1.6, i0 = Math.floor((x - R) / CELL), i1 = Math.floor((x + R) / CELL), j0 = Math.floor((z - R) / CELL), j1 = Math.floor((z + R) / CELL), d = this.data;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = this._off(i, j); if (o < 0) continue;
      const dd = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) + (hash(i, j, 9) - 0.5) * 0.03;
      if (dd < r) { const w = 1 - dd / r, k = w * w * (3 - 2 * w); d[o] = Math.max(d[o], Math.round(depth * k / DIG)); d[o + 2] = Math.max(d[o + 2], Math.round(200 * k)); }
      else if (dd < R) { const k = 1 - (dd - r) / (R - r); d[o + 3] = Math.min(255, d[o + 3] + stoch(depth * 0.25 * k / MND)); }
      this._mark(i, j);
    }
  }
  // ------------------------------------------------------------------ tools for later (machines / NPC earthwork): simple versions of his rules, mass conserved
  materialAt(x, z, depth) { const w = this.win; if (!w || !w.at(x, z, this._ph)) return 'soil'; const id = this._ph.s1 | 0, e = this.P[id]; return e ? e.key : 'soil'; }
  layerColumn(x, z) { const w = this.win; if (!w || !w.at(x, z, this._ph)) return []; const e = this.P[this._ph.s1 | 0]; return e && e.layers ? e.layers.map((l, i) => ({ material: e.key + ':' + i, thickness: (l.end - (i ? e.layers[i - 1].end : 0)) * e.depth })) : []; }
  // bucket: removes soil in a disc (width) down to depthLimit (never deeper than the 0.6 m the field stores) and returns the volume; the digging ground is left as a pit
  dig(tool, x, z, yaw, depthLimit) {
    const rad = (tool && tool.width ? tool.width : 0.6) * 0.5, lim = Math.min(depthLimit || 0.3, 0.6), d = this.data;
    const i0 = Math.floor((x - rad) / CELL), i1 = Math.floor((x + rad) / CELL), j0 = Math.floor((z - rad) / CELL), j1 = Math.floor((z + rad) / CELL);
    let vol = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = this._off(i, j); if (o < 0 || this.metaData[o >> 2] < 128) continue;
      const nr = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) / rad; if (nr >= 1) continue;
      const loose = d[o + 3] * MND; if (loose > 0) { vol += loose * CELL * CELL; d[o + 3] = 0; }
      const cur = d[o] * DIG, tgt = lim * (1 - nr * nr * 0.5); if (cur < tgt) { d[o] = Math.min(255, Math.round(tgt / DIG)); vol += (tgt - cur) * CELL * CELL; }
      this._mark(i, j);
    }
    return { volume: vol };
  }
  dump(x, z, material, volume) { this._deposit(x, z, 0.35, volume); this._relax(x, z, 0.9, 34, 4); }
  level(x, z, r, targetHeight) { const d = this.data, i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = this._off(i, j); if (o < 0) continue; if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) > r) continue; const h = d[o + 3] * MND - d[o] * DIG; if (h > targetHeight) d[o + 3] = Math.max(0, d[o + 3] - Math.round((h - targetHeight) / MND)); else d[o] = Math.max(0, d[o] - Math.round((targetHeight - h) / DIG)); this._mark(i, j); } }
  compact(x, z, r) { const d = this.data, i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = this._off(i, j); if (o < 0) continue; d[o + 2] = 255; d[o + 1] = 0; this._mark(i, j); } }
}
export { queryStoneImpact };
export default new AlokSoil();
