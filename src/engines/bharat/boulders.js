// BOULDERS: big rocks on the mountains and in the beds of the mountain rivers.
//   PLACEHOLDER SHAPES: the rocks are plain lumpy stones made here (6 variants), until Alok's own rocks arrive. Replace `makeVariants()` only; the placement rules below stay.
//   Placement (deterministic in the global pixel grid, so the same rock stands in the same place after a re-centre and when you come back):
//     - height: none on the plain; they begin on the low hills (above ~250 m, rare) and thicken toward the high country (thick from ~2000 m), bigger with height;
//     - steepness: more of them on steep ground (rock fall / scree below the cliffs), fewer on the gentle slopes;
//     - river beds above ~120 m (the rivers of the mountains): rocks in and beside the channel, smaller ones (water-worn), none on a built-up site (platform / road stamp).
//   Window: cells of about 14 m round the player (420 m), rebuilt in slices of a few ms when the player has moved 150 m (never in one frame). Big ones (1.3 m and up) within 80 m get a fixed physics
//   box so a car can hit them (a box is a stand-in for the lumpy shape).
import { Body, GROUP } from '../../core/physics.js';

const R = 420, CELL = 0.4, MOVE = 150, MAXN = 1800, PHYS_R = 80, PHYS_MIN = 1.3, BUDGET_MS = 3;
const sstep = (a, b, x) => { const t = x < a ? 0 : x > b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
const hash = (a, b, s) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(s | 0, 2147483647)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

// ---- the shapes: an icosahedron (subdivided once: 42 vertices, 80 faces) with every vertex pushed in or out; the underside flattened. Unit size (radius about 1).
function makeVariants() {
  const t = (1 + Math.sqrt(5)) / 2;
  const v0 = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => { const l = Math.hypot(...p); return p.map((c) => c / l); });
  const f0 = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const out = [];
  for (let vi = 0; vi < 6; vi++) {
    const V = v0.map((p) => p.slice()), F = [], mid = new Map();
    const mp = (a, b) => { const k = a < b ? a * 64 + b : b * 64 + a; let i = mid.get(k); if (i === undefined) { const p = [(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2, (V[a][2] + V[b][2]) / 2], l = Math.hypot(...p); i = V.length; V.push(p.map((c) => c / l)); mid.set(k, i); } return i; };
    for (const [a, b, c] of f0) { const ab = mp(a, b), bc = mp(b, c), ca = mp(c, a); F.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    const P = V.map((p, i) => {                                                                                      // lumpy: a few big bumps plus an angular facet pattern; the bottom is cut flat
      const r = 0.74 + 0.5 * hash(i, vi, 11) + 0.18 * Math.sin(p[0] * (2 + vi) + vi) * Math.cos(p[2] * (3 - vi * 0.3) + 1.7 * vi);
      let x = p[0] * r * (1 + 0.12 * vi * 0.2), y = p[1] * r * 0.78, z = p[2] * r * (1.1 - 0.05 * vi);
      if (y < -0.3) y = -0.3 - (-0.3 - y) * 0.15;
      return [x, y, z];
    });
    const N = P.map(() => [0, 0, 0]);
    for (const [a, b, c] of F) {
      const ux = P[b][0] - P[a][0], uy = P[b][1] - P[a][1], uz = P[b][2] - P[a][2], wx = P[c][0] - P[a][0], wy = P[c][1] - P[a][1], wz = P[c][2] - P[a][2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      for (const i of [a, b, c]) { N[i][0] += nx; N[i][1] += ny; N[i][2] += nz; }
    }
    for (const n of N) { const l = Math.hypot(...n) || 1; n[0] /= l; n[1] /= l; n[2] /= l; }
    out.push({ P, N, F });
  }
  return out;
}

export class Boulders {
  // T: Terrain, r: renderer, world: physics world
  constructor({ T, r, world }) {
    this.T = T; this.r = r; this.world = world; this.on = true;
    this.V = makeVariants();
    this.mat = { kind: 0, base: [1, 1, 1], rough: 0.96, texScale: 1 };
    this.mesh = null; this.model = new Float32Array(16); this.model[0] = this.model[5] = this.model[10] = this.model[15] = 1;
    this.bodies = []; this.job = null; this.center = null; this.key = '';
    this.stats = { n: 0, bodies: 0, ms: 0, builds: 0 };
  }
  // rules: how likely is a rock in this cell, how big (all from height, slope, river)
  _density(x, z, e, rv) {
    const T = this.T;
    if (e < 250) { if (!(e > 120 && rv && rv.k > 0.25)) return null; }
    const hx = T.h(x + 5, z), hxm = T.h(x - 5, z), hz = T.h(x, z + 5), hzm = T.h(x, z - 5);
    const slope = Math.hypot(hx - hxm, hz - hzm) / 10, steep = sstep(0.35, 1.3, slope), alt = sstep(700, 3000, e);
    let p = 0.012 * sstep(250, 700, e) + alt * (0.08 + 0.5 * steep);
    let sz = 0.9 + 1.8 * alt + 1.2 * steep, river = 0;
    if (rv && rv.k > 0.25 && e > 120) { river = sstep(0.25, 0.9, rv.k); p = Math.max(p, 0.42 * river * sstep(120, 600, e)); sz = Math.min(sz, 0.9 + 1.6 * sstep(120, 1800, e)); }
    return p > 0.003 ? { p, sz, river } : null;
  }
  _start(pl) {
    const T = this.T, pp = T.toPix(pl[0], pl[2]), cx = Math.floor(pp[0] / CELL), cy = Math.floor(pp[1] / CELL), rc = Math.ceil(R / (T.sx * CELL));
    this.job = { pl: [pl[0], pl[2]], cx, cy, rc, i: 0, n: (2 * rc + 1) * (2 * rc + 1), list: [], key: this._key() };
  }
  _key() { const T = this.T; return T.E0 + ':' + Math.round(T.gx0) + ':' + Math.round(T.gy0); }
  update(dt, pl) {
    if (!this.on) return;
    const k = this._key();
    if (k !== this.key && this.mesh) this._clear();                                                                 // the frame moved (re-centre): rocks are built again where they stand now
    if (!this.job) {
      const c = this.center;
      if (!c || k !== this.key || Math.hypot(pl[0] - c[0], pl[2] - c[2]) > MOVE) this._start(pl);
    }
    if (this.job) this._step(pl);
    this._bodies(pl);
  }
  _step(pl) {
    const J = this.job, T = this.T, t0 = performance.now(), W = 2 * J.rc + 1;
    while (J.i < J.n && performance.now() - t0 < BUDGET_MS) {
      const i = J.i++, ci = J.cx - J.rc + (i % W), cj = J.cy - J.rc + ((i / W) | 0);
      const h0 = hash(ci, cj, 1), px = (ci + hash(ci, cj, 2)) * CELL, py = (cj + hash(ci, cj, 3)) * CELL;
      const x = (px - T.gx0) * T.sx, z = (py - T.gy0) * T.sz, d = Math.hypot(x - J.pl[0], z - J.pl[1]);
      if (d > R) continue;
      if (T.stampW(x, z) > 0.01) continue;                                                                          // a platform / road / construction site: no rocks
      const y = T.h(x, z), e = T.E0 + y;
      if (e < 120) continue;
      const rv = e < 1800 ? T.rivers.eval(x, z) : null, dn = this._density(x, z, e, rv);
      if (!dn || h0 > dn.p) continue;
      const u = hash(ci, cj, 4), size = dn.sz * (0.35 + 5.5 * u * u * u * u) * (0.7 + 0.6 * hash(ci, cj, 5));
      J.list.push({ x, y, z, d, s: Math.min(size, 16), yaw: hash(ci, cj, 6) * 6.283, v: (hash(ci, cj, 7) * 6) | 0, a: 0.8 + 0.5 * hash(ci, cj, 8), b: 0.75 + 0.5 * hash(ci, cj, 9), t: hash(ci, cj, 10), e, river: dn.river });
    }
    if (J.i < J.n) return;
    this.job = null; this.center = J.pl; this.key = J.key;
    this._build(J.list);
  }
  _build(list) {
    const t0 = performance.now();
    list.sort((a, b) => a.d - b.d); if (list.length > MAXN) list.length = MAXN;
    let nv = 0, nf = 0; for (const b of list) { const V = this.V[b.v]; nv += V.P.length; nf += V.F.length; }
    this.list = list;
    if (this.mesh) { this.r.deleteMesh(this.mesh); this.mesh = null; }
    if (!list.length) { this.stats.n = 0; return; }
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(nf * 3);
    let o = 0, k = 0;
    for (const b of list) {
      const V = this.V[b.v], c = Math.cos(b.yaw), s = Math.sin(b.yaw), sx = b.s * b.a, sy = b.s * 0.9, sz = b.s * b.b;
      const cold = b.river ? 0.46 : sstep(1800, 4200, b.e);                                                          // water-worn river stones are paler; high rock is greyer, low rock browner
      const tone = 0.45 + 0.35 * b.t, cr = (0.33 + 0.1 * cold) * tone, cg = (0.30 + 0.1 * cold) * tone, cb = (0.26 + 0.11 * cold) * tone;
      const base = o;
      for (let i = 0; i < V.P.length; i++, o++) {
        const p = V.P[i], n = V.N[i], lx = p[0] * sx, ly = p[1] * sy, lz = p[2] * sz;
        pos[o * 3] = b.x + lx * c + lz * s; pos[o * 3 + 1] = b.y + ly + sy * 0.08; pos[o * 3 + 2] = b.z - lx * s + lz * c;
        nrm[o * 3] = n[0] * c + n[2] * s; nrm[o * 3 + 1] = n[1]; nrm[o * 3 + 2] = -n[0] * s + n[2] * c;
        const sh = 0.82 + 0.3 * (n[1] * 0.5 + 0.5);
        col[o * 3] = cr * sh; col[o * 3 + 1] = cg * sh; col[o * 3 + 2] = cb * sh;
      }
      for (const f of V.F) { idx[k++] = base + f[0]; idx[k++] = base + f[1]; idx[k++] = base + f[2]; }
    }
    this.mesh = this.r.createMesh({ pos, nrm, col, uv, idx }, { mat: this.mat, radius: R + 50 });
    this.stats.n = list.length; this.stats.builds++; this.stats.ms = performance.now() - t0;
  }
  // fixed physics boxes for the big rocks near the player
  _bodies(pl) {
    if (!this.list || !this.list.length) { this._dropBodies(); return; }
    this._bt = (this._bt || 0) - 1; if (this._bt > 0) return; this._bt = 30;
    this._dropBodies();
    let n = 0;
    for (const b of this.list) {
      if (b.s < PHYS_MIN || Math.hypot(b.x - pl[0], b.z - pl[2]) > PHYS_R) continue;
      const sy = Math.sin(b.yaw / 2), cy = Math.cos(b.yaw / 2);
      const body = new Body({ fixed: true, raycast: true, pos: [b.x, b.y + b.s * 0.3, b.z], q: [0, sy, 0, cy], fric: 0.8, group: GROUP.STATIC });
      body.addBox([b.s * b.a * 0.62, b.s * 0.55, b.s * b.b * 0.62], [0, 0, 0]);
      body.boulder = true; this.world.add(body); this.bodies.push(body);
      if (++n >= 160) break;
    }
    this.stats.bodies = n;
  }
  _dropBodies() { if (this.bodies.length) { this.world.removeMany(this.bodies); this.bodies.length = 0; } this.stats.bodies = 0; }
  _clear() { this._dropBodies(); if (this.mesh) { this.r.deleteMesh(this.mesh); this.mesh = null; } this.list = null; this.center = null; this.job = null; this.stats.n = 0; }
  draw() { if (this.on && this.mesh) this.r.add(this.mesh, this.model, { cast: false }); }
  // everything goes (the layer is switched off, or Bharat is left)
  dispose() { this._clear(); }
}
