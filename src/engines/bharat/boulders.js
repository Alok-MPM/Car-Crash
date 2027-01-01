// BOULDERS: big rocks on the mountains and in the beds of the mountain rivers.
//   PLACEHOLDER SHAPES AND SKIN: the rocks are plain lumpy stones made here (6 variants), until Alok's own rocks arrive. Everything he brings goes through ONE door, `setSkin()` (below):
//   his rock shapes (if any), his rock material / texture (applied to every boulder), his colour rule. The placement rules and the physics never change with the skin.
//   Placement (deterministic in the global pixel grid, so the same rock stands in the same place after a re-centre and when you come back):
//     - height: none on the plain; they begin on the low hills (above ~250 m, rare) and thicken toward the high country (thick from ~2000 m), bigger with height;
//     - steepness: more of them on steep ground (rock fall / scree below the cliffs), fewer on the gentle slopes;
//     - river beds above ~120 m, and every river stretch that runs in or beside hills: rocks in and beside the channel, packed thick on the mountain side (up to three in a cell),
//       none on a built-up site (platform / road stamp).
//     - sizes by place (Alok, 2026-12-22): a FLANK holds only small and medium rocks, lying with the slope and half buried; the big ones are in river beds and on the tops; here and there one or two big
//       blocks sit on a steep flank with rubble below them, looking ready to slide.
//     - no rock hangs in the air: an upright rock goes a little under the LOWEST ground of its footprint; a rock on a flank is tipped with the slope and sunk until the whole of its lower half is in the ground.
//   Window: cells of about 14 m round the player (420 m), rebuilt in slices of a few ms when the player has moved 150 m (never in one frame).
//   PHYSICS = THE DRAWN ROCK. Every rock of 0.7 m and up within 80 m of the player gets fixed boxes made FROM ITS OWN MESH: a stepped copy of the drawn stone, in a grid of 2, 4, 7 or 12 cells by size (the box tops follow the middle of the surface: on a flank the step is as often above the stone as below it). So nothing hangs in the air and nothing passes through the rock. Bodies are kept per rock (added when the player comes within 80 m, removed beyond 100 m), never torn down and rebuilt together.
import { Body, GROUP } from '../../core/physics.js';

const SLOPE = 0.4, SB = 44;      // steeper than this (rise / run) is a flank; side of a 'slide block' in cells (about 600 m)
const R = 420, CELL = 0.4, MOVE = 150, MAXN = 1800, PHYS_R = 80, PHYS_OUT = 100, PHYS_MIN = 0.7, MAXB = 220, MAXBOX = 2400, BUDGET_MS = 3, EMBED = 0.12;
const sstep = (a, b, x) => { const t = x < a ? 0 : x > b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
const hash = (a, b, s) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(s | 0, 2147483647)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

// ---- the placeholder shapes: an icosahedron (subdivided once: 42 vertices, 80 faces) with every vertex pushed in or out; the underside flattened. Unit size (radius about 1).
//      A variant is { P: [[x,y,z]], N: [[x,y,z]], F: [[a,b,c]] } in unit space (y up). Anything with this shape can be a rock (see setSkin).
export function makeVariants() {
  const t = (1 + Math.sqrt(5)) / 2;
  const v0 = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => { const l = Math.hypot(...p); return p.map((c) => c / l); });
  const f0 = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const AX = [1.0, 1.25, 0.86, 1.15, 0.95, 1.3, 0.9, 1.1], AZ = [1.0, 0.9, 1.2, 0.8, 1.15, 0.85, 1.25, 1.0];     // each variant has its own length / width: the boulders are all one size scale, only the shape differs
  const out = [];
  for (let vi = 0; vi < 8; vi++) {
    const V = v0.map((p) => p.slice()), F = [], mid = new Map();
    const mp = (a, b) => { const k = a < b ? a * 64 + b : b * 64 + a; let i = mid.get(k); if (i === undefined) { const p = [(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2, (V[a][2] + V[b][2]) / 2], l = Math.hypot(...p); i = V.length; V.push(p.map((c) => c / l)); mid.set(k, i); } return i; };
    for (const [a, b, c] of f0) { const ab = mp(a, b), bc = mp(b, c), ca = mp(c, a); F.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    const P = V.map((p, i) => {                                                                                      // lumpy: a few big bumps plus an angular facet pattern; the bottom is cut flat
      const r = 0.9 + 0.16 * hash(i, vi, 11) + 0.2 * Math.sin(p[0] * (2 + vi) + vi) * Math.cos(p[2] * (3 - vi * 0.3) + 1.7 * vi);
      let x = p[0] * r * AX[vi], y = p[1] * r * 0.78, z = p[2] * r * AZ[vi];
      if (y < -0.3) y = -0.3 - (-0.3 - y) * 0.15;
      return [x, y, z];
    });
    out.push({ P, N: normals(P, F), F });
  }
  return out;
}
function normals(P, F) {
  const N = P.map(() => [0, 0, 0]);
  for (const [a, b, c] of F) {
    const ux = P[b][0] - P[a][0], uy = P[b][1] - P[a][1], uz = P[b][2] - P[a][2], wx = P[c][0] - P[a][0], wy = P[c][1] - P[a][1], wz = P[c][2] - P[a][2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const i of [a, b, c]) { N[i][0] += nx; N[i][1] += ny; N[i][2] += nz; }
  }
  for (const n of N) { const l = Math.hypot(...n) || 1; n[0] /= l; n[1] /= l; n[2] /= l; }
  return N;
}

// ---- the physics of one shape (unit space), made from the mesh itself.
//      A rock is a lump with one top and one underside along every vertical line. The footprint is cut into a G x G grid; in every cell that holds rock a box stands from the highest underside to the
//      middle of the top surface of the samples inside the cell. So the boxes are a stepped copy of the stone drawn INSIDE it (nothing hangs in the air) and the step is only a fraction of the rock's size
//      (nothing passes through it). G follows the size of the rock: 2 for a small stone, 4 for a medium one, 6 for a big boulder, 9 for the giants (7 m and up): at most 4 / 14 / 30 / 70 boxes.
//      boxes[level]: [{ c: [x, y, z] centre, h: [hx, hy, hz] half sizes }] in unit space.
const LEVELS = [2, 4, 7, 12];
export function analyse(V) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const p of V.P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  const tb = (x, z) => {                                                                                              // highest and lowest surface of the mesh on the vertical line at (x, z)
    let top = -Infinity, bot = Infinity;
    for (const f of V.F) {
      const A = V.P[f[0]], B = V.P[f[1]], C = V.P[f[2]], det = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]);
      if (Math.abs(det) < 1e-12) continue;
      const l1 = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / det, l2 = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / det, l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue;
      const y = l1 * A[1] + l2 * B[1] + l3 * C[1]; if (y > top) top = y; if (y < bot) bot = y;
    }
    return [top, bot];
  };
  const cols = (G) => {
    const out = [], dx = (x1 - x0) / G, dz = (z1 - z0) / G;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      let n = 0, top = Infinity, tmax = -Infinity, bot = -Infinity, ax0 = 1e9, ax1 = -1e9, az0 = 1e9, az1 = -1e9;
      for (let v = 0; v < 3; v++) for (let u = 0; u < 3; u++) {
        const x = x0 + (i + u / 2) * dx, z = z0 + (j + v / 2) * dz, [t, b] = tb(x, z);
        if (t < -1e8) continue;
        n++; top = Math.min(top, t); tmax = Math.max(tmax, t); bot = Math.max(bot, b); ax0 = Math.min(ax0, x); ax1 = Math.max(ax1, x); az0 = Math.min(az0, z); az1 = Math.max(az1, z);
      }
      if (n < 2) continue;                                                                                            // a sliver at the rim: left out (it is inside the step of the next box anyway)
      top = (top + tmax) / 2;                                                                                         // the top is the middle of the surface in the cell: on a flank the step is as often above as below the stone, never twice as deep
      const hx = Math.max((ax1 - ax0) / 2, dx * 0.2), hz = Math.max((az1 - az0) / 2, dz * 0.2), hy = (top - bot) / 2;
      if (hy < 0.05) continue;
      out.push({ c: [(ax0 + ax1) / 2, (top + bot) / 2, (az0 + az1) / 2], h: [hx, hy, hz] });
    }
    return out;
  };
  return { x0, x1, y0, y1, z0, z1, tb, boxes: LEVELS.map(cols) };
}

// rotation matrix (row major) of a quaternion [x, y, z, w]
function rotation([x, y, z, w]) {
  return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
}

export class Boulders {
  // T: Terrain, r: renderer, world: physics world
  constructor({ T, r, world }) {
    this.T = T; this.r = r; this.world = world; this.on = true;
    this.mat = { kind: 0, base: [1, 1, 1], rough: 0.96, texScale: 1 };
    this.colour = null;                                                                                              // skin colour rule: (rock) => [r, g, b] (default below)
    this.mesh = null; this.model = new Float32Array(16); this.model[0] = this.model[5] = this.model[10] = this.model[15] = 1;
    this.bmap = new Map(); this.hills = new Map(); this.slides = new Map(); this.job = null; this.center = null; this.key = ''; this.list = null;
    this.stats = { n: 0, bodies: 0, boxes: 0, ms: 0, builds: 0 };
    this.V = null; this.A = null; this.setSkin({});
  }
  // THE DOOR FOR ALOK'S ROCKS. All fields are optional; what is missing stays the placeholder.
  //   variants: [{ P: [[x,y,z]...], N: [[nx,ny,nz]...], F: [[a,b,c]...] }]   rock shapes in unit space (radius about 1, y up, the underside at the lowest y; any number of shapes)
  //   material: a renderer material ({ kind, base, rough, texScale, map ...}) used for EVERY boulder: his rock texture goes here
  //   colour:   (rock) => [r, g, b]   per-rock vertex tint (rock = { id, s, t, e, river }); return [1,1,1] to show his texture untouched
  //   uvScale:  texture coordinates are metres on the rock; uvScale 0.33 = the texture repeats every 3 m
  // Physics follows the shapes by itself (the boxes are made from whatever mesh is set here).
  setSkin({ variants, material, colour, uvScale } = {}) {
    if (uvScale) this.uvScale = uvScale;
    if (variants && variants.length) { this.V = variants.map((v) => ({ P: v.P, N: v.N || normals(v.P, v.F), F: v.F })); } else if (!this.V || variants === null) this.V = makeVariants();
    this.A = this.V.map(analyse);
    if (material) this.mat = material;
    if (colour !== undefined) this.colour = colour;
    if (this.mesh || this.bmap.size) this._clear();                                                                   // the rocks standing now are rebuilt with the new skin
  }
  // no rock within r metres of (x, z): the place where the player is put down (developer teleport) must not be inside a boulder. Zones are kept in global pixel coordinates (they survive a re-centre).
  clear(x, z, r = 40) {
    const p = this.T.toPix(x, z); (this.zones || (this.zones = [])).push({ gx: p[0], gy: p[1], r }); if (this.zones.length > 8) this.zones.shift();
    this._clear();
  }
  // rules: how likely is a rock in this cell, how big (all from height, slope, river)
  // how close a river stretch is to hill country (0 = open plain .. 1 = in the hills): the highest ground 300 and 800 m round it against the bed here; the highest ground is kept per 96 m block
  _hill(x, z, y, e) {
    const key = Math.floor(x / 96) * 65536 + Math.floor(z / 96);
    let top = this.hills.get(key);
    if (top === undefined) {
      top = -1e9;
      for (let q = 0; q < 16; q++) { const an = q * 0.7854, d = q < 8 ? 300 : 800, h = this.T.h(x + Math.cos(an) * d, z + Math.sin(an) * d); if (h > top) top = h; }
      this.hills.set(key, top);
    }
    return Math.max(sstep(35, 130, top - y), sstep(220, 420, e));
  }
  _density(x, z, e, rv) {
    const T = this.T, wet = !!(rv && rv.k > 0.25), hill = wet ? this._hill(x, z, T.h(x, z), e) : 0;
    if (e < 250 && !(wet && (e > 120 || hill > 0.02))) return null;                                                // the open plain: silt and sand, no boulders
    const hx = T.h(x + 5, z), hxm = T.h(x - 5, z), hz = T.h(x, z + 5), hzm = T.h(x, z - 5);
    const slope = Math.hypot(hx - hxm, hz - hzm) / 10, steep = sstep(0.35, 1.3, slope), alt = sstep(700, 3000, e);
    let p = (0.012 * sstep(250, 700, e) + alt * (0.07 + 0.25 * steep)) * (slope > 1.4 ? 0.35 : 1);          // a cliff face holds little
    let sz = 0.9 + 1.8 * alt + 1.2 * steep, river = 0;
    let n = 1;
    if (wet) {
      // the mountain side of a river is packed with boulders (the water engine will run into them): up to three in a cell
      river = sstep(0.25, 0.9, rv.k); p = Math.max(p, river * Math.max(0.42 * sstep(120, 600, e), 0.9 * hill));
      sz = Math.min(sz, 0.9 + 1.6 * sstep(120, 1800, e) + 0.4 * hill); n = 1 + Math.round(2 * hill);
    }
    return p > 0.003 ? { p, sz, river, n } : null;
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
      const dn = this._place(J, ci, cj, 0, null);                                                                  // the cell's first rock decides how many the cell may hold
      // the extra rocks only near the player: far rocks beyond the list's cap would be thrown away anyway
      if (dn && dn.n > 1 && Math.hypot(((ci + 0.5) * CELL - T.gx0) * T.sx - J.pl[0], ((cj + 0.5) * CELL - T.gy0) * T.sz - J.pl[1]) < 260) for (let k = 1; k < dn.n; k++) this._place(J, ci, cj, k, dn);
    }
    if (J.i < J.n) return;
    this._slides(J);
    this.job = null; this.center = J.pl; this.key = J.key;
    this._build(J.list);
  }
  // rock number k of the cell (ci, cj): the same hash every time, so it stands in the same place when you come back. Returns the cell's rules (first rock only needs them).
  _place(J, ci, cj, k, cellRules) {
    const T = this.T, o = k * 16;
    const h0 = hash(ci, cj, o + 1), px = (ci + hash(ci, cj, o + 2)) * CELL, py = (cj + hash(ci, cj, o + 3)) * CELL;
    const x = (px - T.gx0) * T.sx, z = (py - T.gy0) * T.sz, d = Math.hypot(x - J.pl[0], z - J.pl[1]);
    if (d > R) return null;
    if (T.stampW(x, z) > 0.01) return null;                                                                        // a platform / road / construction site: no rocks
    if (this.zones) for (const q of this.zones) if (Math.hypot((px - q.gx) * T.sx, (py - q.gy) * T.sz) < q.r) return null;   // a clear zone (where the player was put down)
    const y = T.h(x, z), e = T.E0 + y;
    if (e < 45) return null;
    const rv = e < 1800 ? T.rivers.eval(x, z) : null, dn = cellRules ? (rv && rv.k > 0.25 ? cellRules : null) : this._density(x, z, e, rv);
    if (!dn || h0 > dn.p * 2) return dn;
    // what kind of place: river bed, top of a rise, flank, or gentle ground
    const g = this._grad(x, z);
    let kind = 'gentle';
    if (rv && rv.k > 0.25) kind = 'bed';
    else if (g.slope < 0.6 && y - (T.h(x + 45, z) + T.h(x - 45, z) + T.h(x, z + 45) + T.h(x, z - 45)) / 4 > 5) kind = 'top';
    else if (g.slope > SLOPE) kind = 'slope';
    if (h0 > dn.p * (kind === 'top' ? 2 : 1)) return dn;
    const u = hash(ci, cj, o + 4), j = 0.7 + 0.6 * hash(ci, cj, o + 5);
    const size = kind === 'bed' ? Math.min(16, dn.sz * (0.35 + 5.5 * u * u * u * u) * j)
      : kind === 'top' ? Math.min(7, Math.max(dn.sz, 1.2) * (0.5 + 4 * u * u * u) * j)
        : kind === 'slope' ? Math.min(1.6, (0.3 + 1.15 * u * u * u) * j)
          : Math.min(2.4, dn.sz * (0.35 + 2 * u * u * u * u) * j);
    const rock = { id: (ci * 1000003 + cj) * 4 + k, x, y, z, ground: y, d, s: size, f: 0.9, q: null, v: (hash(ci, cj, o + 7) * this.V.length) | 0, t: hash(ci, cj, o + 10), e, river: dn.river };
    const yaw = hash(ci, cj, o + 6) * 6.283;
    if (kind === 'slope') { rock.f = 0.6; this._lean(rock, g, yaw, 1); } else this._stand(rock, yaw);
    J.list.push(rock);
    return dn;
  }
  _grad(x, z) {
    const T = this.T, gx = (T.h(x + 3, z) - T.h(x - 3, z)) / 6, gz = (T.h(x, z + 3) - T.h(x, z - 3)) / 6;
    return { gx, gz, slope: Math.hypot(gx, gz) };
  }
  // upright, the underside a little under the LOWEST ground of the footprint (8 points round the rock)
  _stand(b, yaw) {
    const T = this.T, A = this.A[b.v], ext = 0.7 * b.s * Math.max(A.x1, -A.x0, A.z1, -A.z0);
    let low = b.ground;
    for (let q = 0; q < 8; q++) { const an = q * 0.7854, hq = T.h(b.x + Math.cos(an) * ext, b.z + Math.sin(an) * ext); if (hq < low) low = hq; }
    b.q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    b.y = low - A.y0 * b.s * b.f - EMBED * b.s;
  }
  // tipped with the slope (lean 1 = lies flat on it), then sunk until every drawn point of its lower half is inside the ground
  _lean(b, g, yaw, lean) {
    const l = Math.hypot(g.gx, g.gz), a = Math.atan(l) * lean, sa = Math.sin(a / 2), ax = l > 1e-6 ? -g.gz / l * sa : 0, az = l > 1e-6 ? g.gx / l * sa : 0, aw = Math.cos(a / 2);
    const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
    b.q = [ax * cy - az * sy, aw * sy, ax * sy + az * cy, aw * cy];                                                // tilt (x, 0, z, w) times yaw (0, y, 0, w)
    const V = this.V[b.v], M = rotation(b.q);
    let over = 0;
    for (const p of V.P) {
      if (p[1] > 0.02) continue;
      const lx = p[0] * b.s, ly = p[1] * b.s * b.f, lz = p[2] * b.s;
      const h = this.T.h(b.x + M[0] * lx + M[1] * ly + M[2] * lz, b.z + M[6] * lx + M[7] * ly + M[8] * lz), over1 = b.ground + M[3] * lx + M[4] * ly + M[5] * lz - h;
      if (over1 > over) over = over1;
    }
    b.y = b.ground - over - 0.04 * b.s;
  }
  // one or two big blocks per steep 600 m block, perched on the flank with small rubble down the fall line below them: they look ready to go
  _slides(J) {
    const T = this.T, x0 = Math.floor((J.cx - J.rc) / SB), x1 = Math.floor((J.cx + J.rc) / SB), y0 = Math.floor((J.cy - J.rc) / SB), y1 = Math.floor((J.cy + J.rc) / SB);
    for (let bj = y0; bj <= y1; bj++) for (let bi = x0; bi <= x1; bi++) {
      const key = bi * 131072 + bj;
      let got = this.slides.get(key);
      if (got === undefined) {
        got = [];
        const want = hash(bi, bj, 901) < 0.5 ? 1 : 2;
        for (let t = 0; t < 14 && got.length < want; t++) {
          const px = (bi + hash(bi, bj, 910 + t)) * SB * CELL, py = (bj + hash(bi, bj, 940 + t)) * SB * CELL;
          const x = (px - T.gx0) * T.sx, z = (py - T.gy0) * T.sz, y = T.h(x, z), e = T.E0 + y;
          if (e < 500 || T.stampW(x, z) > 0.01) continue;
          const g = this._grad(x, z); if (g.slope < 0.55 || g.slope > 1.3) continue;
          const rv = e < 1800 ? T.rivers.eval(x, z) : null; if (rv && rv.k > 0.2) continue;
          got.push({ px, py, k: got.length });
        }
        this.slides.set(key, got);
      }
      for (const q of got) this._addSlide(J, bi, bj, q);
    }
  }
  _addSlide(J, bi, bj, q) {
    const T = this.T, x = (q.px - T.gx0) * T.sx, z = (q.py - T.gy0) * T.sz, d = Math.hypot(x - J.pl[0], z - J.pl[1]);
    if (d > R) return;
    if (this.zones) for (const c of this.zones) if (Math.hypot((q.px - c.gx) * T.sx, (q.py - c.gy) * T.sz) < c.r) return;
    const g = this._grad(x, z), y = T.h(x, z), e = T.E0 + y, id0 = -((((bi * 1000003 + bj) * 2 + q.k) * 16) + 16);
    const big = { id: id0, x, y, z, ground: y, d: d * 0.5, s: 2.6 + 1.6 * hash(bi, bj, 960 + q.k), f: 0.78, q: null, v: (hash(bi, bj, 965 + q.k) * this.V.length) | 0, t: hash(bi, bj, 970 + q.k), e, river: 0, loose: true };
    this._lean(big, g, hash(bi, bj, 975 + q.k) * 6.283, 0.85);
    J.list.push(big);
    const l = g.slope || 1, dx = -g.gx / l, dz = -g.gz / l;                                                        // straight down the slope
    for (let n = 0; n < 7; n++) {
      const run = 3 + n * 3 + 2 * hash(bi, bj, 980 + n), side = (hash(bi, bj, 990 + n) - 0.5) * (2 + n), rx = x + dx * run - dz * side, rz = z + dz * run + dx * side, ry = T.h(rx, rz);
      const small = { id: id0 - 1 - n, x: rx, y: ry, z: rz, ground: ry, d: Math.hypot(rx - J.pl[0], rz - J.pl[1]), s: 0.5 + 0.7 * hash(bi, bj, 1000 + n), f: 0.65, q: null, v: (hash(bi, bj, 1010 + n) * this.V.length) | 0, t: hash(bi, bj, 1020 + n), e: T.E0 + ry, river: 0 };
      this._lean(small, this._grad(rx, rz), hash(bi, bj, 1030 + n) * 6.283, 1);
      J.list.push(small);
    }
  }
  _build(list) {
    const t0 = performance.now();
    list.sort((a, b) => a.d - b.d); if (list.length > MAXN) list.length = MAXN;
    let nv = 0, nf = 0; for (const b of list) { const V = this.V[b.v]; nv += V.P.length; nf += V.F.length; }
    this.list = list; this._grid = new Map();
    for (const b of list) { const k = Math.floor(b.x / 32) + ':' + Math.floor(b.z / 32); const c = this._grid.get(k); if (c) c.push(b); else this._grid.set(k, [b]); }
    if (this.mesh) { this.r.deleteMesh(this.mesh); this.mesh = null; }
    if (!list.length) { this.stats.n = 0; return; }
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(nf * 3);
    let o = 0, k = 0;
    const uvk = this.uvScale || 1;
    for (const b of list) {
      const V = this.V[b.v], M = rotation(b.q), sx = b.s, sy = b.s * b.f, sz = b.s;
      let cr, cg, cb;
      if (this.colour) { const q = this.colour(b); cr = q[0]; cg = q[1]; cb = q[2]; }
      else {
        const cold = b.river ? 0.46 : sstep(1800, 4200, b.e);                                                        // water-worn river stones are paler; high rock is greyer, low rock browner
        const tone = 0.45 + 0.35 * b.t; cr = (0.33 + 0.1 * cold) * tone; cg = (0.30 + 0.1 * cold) * tone; cb = (0.26 + 0.11 * cold) * tone;
      }
      const base = o;
      for (let i = 0; i < V.P.length; i++, o++) {
        const p = V.P[i], n = V.N[i], lx = p[0] * sx, ly = p[1] * sy, lz = p[2] * sz;
        pos[o * 3] = b.x + M[0] * lx + M[1] * ly + M[2] * lz; pos[o * 3 + 1] = b.y + M[3] * lx + M[4] * ly + M[5] * lz; pos[o * 3 + 2] = b.z + M[6] * lx + M[7] * ly + M[8] * lz;
        const my = n[1] / b.f, nl = 1 / Math.hypot(n[0], my, n[2]), nx = n[0] * nl, ny = my * nl, nz = n[2] * nl;       // a flattened stone has flatter faces
        const wny = M[3] * nx + M[4] * ny + M[5] * nz;
        nrm[o * 3] = M[0] * nx + M[1] * ny + M[2] * nz; nrm[o * 3 + 1] = wny; nrm[o * 3 + 2] = M[6] * nx + M[7] * ny + M[8] * nz;
        const sh = 0.82 + 0.3 * (wny * 0.5 + 0.5);
        col[o * 3] = cr * sh; col[o * 3 + 1] = cg * sh; col[o * 3 + 2] = cb * sh;
        // texture coordinates: a box mapping at real size (1 unit = 1 m), so a texture has the same grain on a small and on a big rock
        const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
        if (ay >= ax && ay >= az) { uv[o * 2] = lx; uv[o * 2 + 1] = lz; } else if (ax >= az) { uv[o * 2] = lz; uv[o * 2 + 1] = ly; } else { uv[o * 2] = lx; uv[o * 2 + 1] = ly; }
        uv[o * 2] *= uvk; uv[o * 2 + 1] *= uvk;
      }
      for (const f of V.F) { idx[k++] = base + f[0]; idx[k++] = base + f[1]; idx[k++] = base + f[2]; }
    }
    this.mesh = this.r.createMesh({ pos, nrm, col, uv, idx }, { mat: this.mat, radius: R + 50 });
    this.stats.n = list.length; this.stats.builds++; this.stats.ms = performance.now() - t0;
  }
  // is (x, z) inside a boulder (grown by pad metres)? Used by the vegetation / placement code: nothing grows through a rock. (a rock counts as a disc of 0.9 of its size)
  rockNear(x, z, pad = 0) {
    if (!this._grid) return false;
    const ci = Math.floor(x / 32), cj = Math.floor(z / 32);
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const c = this._grid.get(i + ':' + j); if (c) for (const b of c) if (Math.hypot(b.x - x, b.z - z) < b.s * 0.9 + pad) return true; }
    return false;
  }
  // fixed physics boxes for the rocks near the player: one body per rock, made from the rock's own mesh
  _bodies(pl) {
    if (!this.list || !this.list.length) { this._dropBodies(); return; }
    this._bt = (this._bt || 0) - 1; if (this._bt > 0) return; this._bt = 10;
    const keep = new Set(); let fresh = 0;
    for (const b of this.list) {
      if (b.s < PHYS_MIN) continue;
      const d = Math.hypot(b.x - pl[0], b.z - pl[2]), has = this.bmap.has(b.id);
      if (d > (has ? PHYS_OUT : PHYS_R)) continue;
      if (has) { keep.add(b.id); continue; }
      if (this.bmap.size + fresh >= MAXB || fresh >= 30 || this.stats.boxes >= MAXBOX) continue;
      const body = this._makeBody(b); if (!body) continue;
      this.world.add(body); this.bmap.set(b.id, body); keep.add(b.id); fresh++;
    }
    let gone = null;
    for (const [id, body] of this.bmap) if (!keep.has(id)) (gone || (gone = [])).push([id, body]);
    if (gone) { this.world.removeMany(gone.map((g) => g[1])); for (const g of gone) this.bmap.delete(g[0]); }
    this._count();
  }
  _makeBody(b) {
    const L = b.s < 1.2 ? 0 : b.s < 3 ? 1 : b.s < 7 ? 2 : 3, bx = this.A[b.v].boxes[L]; if (!bx || !bx.length) return null;
    const sy = b.s * b.f;
    const body = new Body({ fixed: true, raycast: true, pos: [b.x, b.y, b.z], q: b.q.slice(), fric: 0.8, group: GROUP.STATIC });
    for (const k of bx) body.addBox([k.h[0] * b.s, k.h[1] * sy, k.h[2] * b.s], [k.c[0] * b.s, k.c[1] * sy, k.c[2] * b.s]);
    body.boulder = true; return body;
  }
  _count() { let n = 0; for (const b of this.bmap.values()) n += b.shapes.length; this.stats.bodies = this.bmap.size; this.stats.boxes = n; }
  _dropBodies() { if (this.bmap.size) { this.world.removeMany([...this.bmap.values()]); this.bmap.clear(); } this.stats.bodies = 0; this.stats.boxes = 0; }
  _clear() { this.hills.clear(); this.slides.clear(); this._dropBodies(); if (this.mesh) { this.r.deleteMesh(this.mesh); this.mesh = null; } this.list = null; this._grid = null; this.center = null; this.job = null; this.stats.n = 0; }
  draw() { if (this.on && this.mesh) this.r.add(this.mesh, this.model, { cast: false }); }
  // everything goes (the layer is switched off, or Bharat is left)
  dispose() { this._clear(); }
}
