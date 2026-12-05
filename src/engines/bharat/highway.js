// HIGHWAY: a complete 4-lane divided national highway laid on the real ground (alignment of straights + circular curves, graded profile, bridges over river channels).
//   Alignment (routes.js): waypoints in lat / lon with a curve radius at each bend; straights between them, circular arcs at the bends, sampled every 10 m. Chainage s = true metres from the start.
//   Profile: the smoothed real ground (zoom-11 elevation, its own loader) + 0.9 m of fill, so the road stands on a low embankment like the real ones; where the route crosses a river channel
//   the road becomes a BRIDGE: a flat deck a few metres above the banks, grade-eased ramps up to it, piers, parapets, and a fixed physics deck (the wheel rays and the chassis meet it like any building).
//   Ground: Terrain.h calls road.apply(): inside the formation (12 m each side of the centre line) the ground IS the road's level, outside it falls (fill 1 : 2) or rises (cut 1 : 1.5) to meet the land.
//   So the car, the rays, the meshes and the soil window all see one surface. The road itself is a ribbon of meshes (blocks of 480 m, a detailed near version and a plain far one).
//   Section (NH 4-lane): 2.0 m median | 2 x 3.5 m lanes | 1.5 m paved shoulder each side = 19 m. White edge lines, dashed lane lines, yellow median edge lines, km stones, delineators, crash barrier on high fill.
import { toTile, fromTile, Frame } from './geo.js';
import { Dem } from './dem.js';
import { HIGHWAYS } from './routes.js';
import { Body, GROUP } from '../../core/physics.js';
import { GROUND, ASPHALT_TINT } from '../../data/land.js';

const Z12 = 12, DS = 10, CI = 1 / 64, RM = 36, RM2 = RM * RM, D2R = Math.PI / 180;
const HALF = 9.5, FORM = 12, FILL = 0.5, CUT = 1 / 1.5, BIAS = 1.4, BLK = 48, NEAR = 1500, FAR = 5600, WIN = 16000, MERGE = 150;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

const MAT = {
  asph: { kind: 4, base: [ASPHALT_TINT.highway, ASPHALT_TINT.highway, ASPHALT_TINT.highway], texScale: 1, poly: 4 },
  shld: { kind: 4, base: [1.7, 1.7, 1.7], texScale: 1, poly: 5 },
  far: { kind: 4, base: [ASPHALT_TINT.highway, ASPHALT_TINT.highway, ASPHALT_TINT.highway], texScale: 1, poly: 5 },
  grass: { kind: 7, base: [0.1, 0.2, 0.06], texScale: 1, poly: 6 },
  white: { kind: 0, base: GROUND.white.color, rough: 0.7, poly: 7 },
  yellow: { kind: 0, base: GROUND.yellow.color, rough: 0.7, poly: 7 },
  conc: { kind: 0, base: [0.5, 0.49, 0.46], rough: 0.9, doubleSided: true },
  steel: { kind: 0, base: [0.62, 0.64, 0.66], metal: 0.8, rough: 0.35 },
  sign: { kind: 0, base: [0.02, 0.28, 0.12], rough: 0.5 },
  signW: { kind: 0, base: [0.85, 0.85, 0.85], rough: 0.5 },
  stone: { kind: 0, base: [0.78, 0.77, 0.72], rough: 0.85 },
};

// ---------------------------------------------------------------- alignment: tangents + circular fillets, sampled every DS metres
function buildAlign(spec) {
  const pts = spec.pts, k = 360 / (256 * 2 ** Z12);
  let la = 0, lo = 0; for (const p of pts) { la += p[0]; lo += p[1]; } la /= pts.length; lo /= pts.length;
  const fr = new Frame(la, lo), sxm = fr.mPerDegLon * k, szm = fr.mPerDegLat * Math.cos(la * D2R) * k;
  const P = pts.map((p) => { const t = toTile(p[0], p[1], Z12); return [t[0] * 256 * sxm, t[1] * 256 * szm, p[2] || 0]; });
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const line = (a, b) => { const L = dist(a, b); return { len: L, at: (u) => [a[0] + (b[0] - a[0]) * u / L, a[1] + (b[1] - a[1]) * u / L] }; };
  const pieces = []; let cur = P[0];
  for (let i = 1; i < P.length; i++) {
    const W = P[i];
    if (i === P.length - 1) { pieces.push(line(cur, W)); break; }
    const a = P[i - 1], b = P[i + 1], l1 = dist(a, W), l2 = dist(W, b);
    const d1 = [(W[0] - a[0]) / l1, (W[1] - a[1]) / l1], d2 = [(b[0] - W[0]) / l2, (b[1] - W[1]) / l2];
    const cross = d1[0] * d2[1] - d1[1] * d2[0], dot = d1[0] * d2[0] + d1[1] * d2[1], th = Math.atan2(Math.abs(cross), dot);
    let R = W[2];
    if (!R || th < 1e-3) { pieces.push(line(cur, W)); cur = W; continue; }
    let t = R * Math.tan(th / 2); const tmax = Math.min(dist(cur, W), l2 * 0.5) * 0.98;
    if (t > tmax) { t = tmax; R = t / Math.tan(th / 2); }
    const T1 = [W[0] - d1[0] * t, W[1] - d1[1] * t], T2 = [W[0] + d2[0] * t, W[1] + d2[1] * t];
    pieces.push(line(cur, T1));
    const sg = cross > 0 ? 1 : -1, nx = sg > 0 ? -d1[1] : d1[1], ny = sg > 0 ? d1[0] : -d1[0], c = [T1[0] + nx * R, T1[1] + ny * R], a0 = Math.atan2(T1[1] - c[1], T1[0] - c[0]);
    pieces.push({ len: R * th, at: (u) => { const an = a0 + sg * u / R; return [c[0] + R * Math.cos(an), c[1] + R * Math.sin(an)]; } });
    cur = T2;
  }
  let total = 0; for (const p of pieces) total += p.len;
  const n = Math.floor(total / DS) + 1, gx = new Float64Array(n), gy = new Float64Array(n);
  let pi = 0, base = 0;
  for (let j = 0; j < n; j++) {
    const s = j * DS; while (pi < pieces.length - 1 && s > base + pieces[pi].len) { base += pieces[pi].len; pi++; }
    const q = pieces[pi].at(Math.min(pieces[pi].len, s - base)); gx[j] = q[0] / sxm; gy[j] = q[1] / szm;
  }
  // true chainage: the pixel grid stretches with latitude, so each step is measured with its own latitude's scale
  const S = new Float64Array(n);
  for (let j = 1; j < n; j++) {
    const g = fromTile(gx[j] / 256, gy[j] / 256, Z12), f = new Frame(g[0], g[1]), sx = f.mPerDegLon * k, sz = f.mPerDegLat * Math.cos(g[0] * D2R) * k;
    S[j] = S[j - 1] + Math.hypot((gx[j] - gx[j - 1]) * sx, (gy[j] - gy[j - 1]) * sz);
  }
  return { gx, gy, S, n, length: S[n - 1] };
}

// ---------------------------------------------------------------- mesh builder (positions relative to the block origin)
class MB {
  constructor(o) { this.o = o; this.pos = []; this.nrm = []; this.col = []; this.uv = []; this.g = new Map(); this.nv = 0; }
  v(p, n, u = 3, w = 3, c0 = 1, c1 = 1, c2 = 1) { const o = this.o; this.pos.push(p[0] - o[0], p[1] - o[1], p[2] - o[2]); this.nrm.push(n[0], n[1], n[2]); this.col.push(c0, c1, c2); this.uv.push(u, w); return this.nv++; }
  // quad p0..p3 with the wanted normal n: winding is fixed from the geometry. uvs: 4 x [u, v] (optional), c: colour triple
  q(k, P, n, uvs, c) {
    const a = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], b = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
    const gx = a[1] * b[2] - a[2] * b[1], gy = a[2] * b[0] - a[0] * b[2], gz = a[0] * b[1] - a[1] * b[0];
    const ord = gx * n[0] + gy * n[1] + gz * n[2] >= 0 ? [0, 1, 2, 3] : [0, 3, 2, 1];
    const ix = ord.map((i) => this.v(P[i], n, uvs ? uvs[i][0] : 3, uvs ? uvs[i][1] : 3, c ? c[0] : 1, c ? c[1] : 1, c ? c[2] : 1));
    let l = this.g.get(k); if (!l) this.g.set(k, l = []); l.push(ix[0], ix[1], ix[2], ix[0], ix[2], ix[3]);
  }
  // oriented box: centre C, lateral axis ex (unit, xz), along axis ez (unit, xz), half sizes hx (lateral), hy, hz (along)
  box(k, C, ex, ez, hx, hy, hz) {
    const pt = (sx, sy, sz) => [C[0] + ex[0] * hx * sx + ez[0] * hz * sz, C[1] + hy * sy, C[2] + ex[1] * hx * sx + ez[1] * hz * sz];
    this.q(k, [pt(-1, 1, -1), pt(1, 1, -1), pt(1, 1, 1), pt(-1, 1, 1)], [0, 1, 0]);
    this.q(k, [pt(-1, -1, -1), pt(1, -1, -1), pt(1, -1, 1), pt(-1, -1, 1)], [0, -1, 0]);
    this.q(k, [pt(1, -1, -1), pt(1, 1, -1), pt(1, 1, 1), pt(1, -1, 1)], [ex[0], 0, ex[1]]);
    this.q(k, [pt(-1, -1, -1), pt(-1, 1, -1), pt(-1, 1, 1), pt(-1, -1, 1)], [-ex[0], 0, -ex[1]]);
    this.q(k, [pt(-1, -1, 1), pt(1, -1, 1), pt(1, 1, 1), pt(-1, 1, 1)], [ez[0], 0, ez[1]]);
    this.q(k, [pt(-1, -1, -1), pt(1, -1, -1), pt(1, 1, -1), pt(-1, 1, -1)], [-ez[0], 0, -ez[1]]);
  }
}

export class Highway {
  // api: { world }  (r: renderer, T: terrain)
  constructor({ T, r, world, spec = HIGHWAYS[0] }) {
    this.T = T; this.r = r; this.world = world; this.spec = spec;
    Object.assign(this, { name: spec.name, from: spec.from, to: spec.to });
    const A = buildAlign(spec);
    this.gx = A.gx; this.gy = A.gy; this.S = A.S; this.n = A.n; this.length = A.length;
    const n = this.n;
    this.X = new Float64Array(n); this.Z = new Float64Array(n); this.YL = new Float64Array(n); this.TX = new Float64Array(n); this.TZ = new Float64Array(n);
    this.yb = null; this.ydem = null; this.yf = null; this.ready = false; this.on = false; this.spanF = new Uint8Array(n); this.spans = []; this.cells = new Map();
    this.prof = new Dem({ zoom: 11, maxTiles: 48, maxActive: 4 }); this.profNeed = this._profTiles(); this._askT = 0; this.state = 'loading road heights 0 / ' + this.profNeed.length;
    this.blocks = new Map(); this.vis = []; this._visT = 0; this._cam = [1e12, 1e12]; this.bodies = new Map(); this._bT = 0;
    this.here = null; this._qn = { i: 0, t: 0, d2: 0 }; this.onReady = null; this.nBuilt = 0;
  }
  // ---------------------------------------------------------------- the height profile
  _profTiles() {
    const set = new Map();
    for (let i = 0; i < this.n; i += 3) for (const [dx, dy] of [[-4, -4], [4, -4], [-4, 4], [4, 4], [0, 0]]) {
      const tx = Math.floor((this.gx[i] / 2 + dx) / 256), ty = Math.floor((this.gy[i] / 2 + dy) / 256); set.set(tx * 100000 + ty, [tx, ty]);
    }
    return [...set.values()];
  }
  _loadProfile(dt) {
    if (this.ready) return;
    this.prof.tick(); this._askT -= dt;
    if (this._askT > 0) return; this._askT = 0.4;
    let ok = 0; for (const [tx, ty] of this.profNeed) { const t = this.prof.load(11, tx, ty); if (t && t.state === 1) ok++; }
    this.state = 'loading road heights ' + ok + ' / ' + this.profNeed.length;
    if (ok < this.profNeed.length) return;
    this._profile(); this.ready = true; this.state = 'ready';
    this.onFrame(); if (this.onReady) this.onReady();
  }
  _profile() {
    const n = this.n, e = new Float64Array(n); let last = 50;
    for (let i = 0; i < n; i++) { const v = this.prof.bicubic(11, this.gx[i] / 2, this.gy[i] / 2); e[i] = v === v ? (last = v) : last; }
    const box = (src, K) => { let sm = src; for (let pass = 0; pass < 2; pass++) { const o = new Float64Array(n); for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let k = -K; k <= K; k++) { const j = i + k; if (j >= 0 && j < n) { a += sm[j]; c++; } } o[i] = a / c; } sm = o; } return sm; };
    // The road is built the way a real one is: the soil is heaped up FIRST to a level above the highest ground near the route, and only then is the road laid on that level fill.
    // So the profile follows the UPPER ENVELOPE of the ground (highest point within 400 m either way), smoothed, plus the fill: no mound, bund or village hump can ever stand above the road surface.
    const env = new Float64Array(n);
    for (let i = 0; i < n; i++) { let m = -1e9; for (let k = -40; k <= 40; k++) { const j = i + k; if (j >= 0 && j < n && e[j] > m) m = e[j]; } env[i] = m; }
    this.ydem = box(e, 15); const top = box(env, 20); this.yb = new Float64Array(n);
    for (let i = 0; i < n; i++) this.yb[i] = top[i] + BIAS;
  }
  // ---------------------------------------------------------------- the road in the current frame (called whenever the frame, the rivers or the profile change)
  onFrame() {
    const T = this.T; if (!T.frame || !this.ready) { this.on = false; return; }
    const n = this.n, X = this.X, Z = this.Z, sx = T.sx, sz = T.sz;
    for (let i = 0; i < n; i++) { X[i] = (this.gx[i] - T.gx0) * sx; Z[i] = (this.gy[i] - T.gy0) * sz; }
    this._dropBlocks(); this._clearBodies();
    // bridges: where the centre line (or either edge) lies in a river channel
    this.spans = []; this.spanF.fill(0);
    const yf = Float64Array.from(this.yb), rv = T.rivers, tx = this.TX, tz = this.TZ;
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let dx = X[b] - X[a], dz = Z[b] - Z[a]; const l = Math.hypot(dx, dz) || 1; tx[i] = dx / l; tz[i] = dz / l; }
    const inWin = (i) => Math.abs(X[i]) < WIN && Math.abs(Z[i]) < WIN;
    if (rv && rv.on) {
      let a = -1, gap = 0, lastHit = -1; const raw = [];
      const wet = (i) => { for (const o of [0, -HALF, HALF]) { const c = rv.eval(X[i] - tz[i] * o, Z[i] + tx[i] * o); if (c.depth > 1.0) return c; } return null; };
      const close = (a0, b0) => {
        const w = (b0 - a0) * DS; if (w < 60) return;
        const mid = Math.round((a0 + b0) / 2), c = rv.eval(X[mid], Z[mid]);
        raw.push({ a0, b0, name: c.ri >= 0 && rv.rivers[c.ri] ? rv.rivers[c.ri].name : 'river' });
      };
      for (let i = 0; i < n; i++) {
        if (!inWin(i)) { if (a >= 0) { close(a, lastHit); a = -1; } continue; }
        const c = wet(i);
        if (c) { if (a < 0) a = i; lastHit = i; gap = 0; } else if (a >= 0 && ++gap > 6) { close(a, lastHit); a = -1; }
      }
      if (a >= 0) close(a, lastHit);
      // two bridges less than 1.5 km apart (the Ganga and the Gandak at their meeting) are ONE viaduct: the road never dips down between them (a dip is a ski jump at speed)
      const mg = [];
      for (const r of raw) { const l = mg[mg.length - 1]; if (l && r.a0 - l.b0 <= MERGE) { l.b0 = r.b0; if (l.names.indexOf(r.name) < 0) l.names.push(r.name); l.W += (r.b0 - r.a0) * DS; } else mg.push({ a0: r.a0, b0: r.b0, names: [r.name], W: (r.b0 - r.a0) * DS }); }
      for (const m of mg) {
        const i0 = Math.max(1, m.a0 - 4), i1 = Math.min(n - 2, m.b0 + 4), w = (m.b0 - m.a0) * DS;
        const clear = w > 800 ? 9 : w > 200 ? 6.5 : 5, Hb = Math.max(this.yb[i0 - 1], this.yb[i1 + 1]) + clear;
        this.spans.push({ i0, i1, s0: this.S[i0], s1: this.S[i1], Hb, name: m.names.join(' + '), W: w });
      }
    }
    for (const sp of this.spans) {
      for (let i = sp.i0; i <= sp.i1; i++) yf[i] = sp.Hb;
      for (let i = sp.i0; i < sp.i1; i++) this.spanF[i] = 1;
      for (const side of [-1, 1]) {
        const foot = side < 0 ? sp.i0 : sp.i1, Lm = Math.max(300, 60 * (sp.Hb - this.yb[clamp(foot + side, 0, n - 1)])), cnt = Math.ceil(Lm / DS);
        for (let k = 1; k <= cnt; k++) { const i = foot + side * k; if (i < 0 || i >= n) break; const u = 1 - (k * DS) / Lm; if (u <= 0) break; yf[i] = Math.max(yf[i], this.yb[i] + (sp.Hb - this.yb[i]) * sstep(u)); }
      }
    }
    this.yf = yf; const E0 = T.E0; for (let i = 0; i < n; i++) this.YL[i] = yf[i] - E0;
    // spatial hash of the segments near the player (64 m cells, each segment in every cell its 36 m neighbourhood touches)
    const cells = new Map(); this.cells = cells;
    for (let i = 0; i < n - 1; i++) {
      if (!inWin(i) || !inWin(i + 1)) continue;
      const x0 = Math.min(X[i], X[i + 1]) - RM, x1 = Math.max(X[i], X[i + 1]) + RM, z0 = Math.min(Z[i], Z[i + 1]) - RM, z1 = Math.max(Z[i], Z[i + 1]) + RM;
      for (let cz = Math.floor(z0 * CI); cz <= Math.floor(z1 * CI); cz++) for (let cx = Math.floor(x0 * CI); cx <= Math.floor(x1 * CI); cx++) { const key = (cx + 4096) * 8192 + cz + 4096; let l = cells.get(key); if (!l) cells.set(key, l = []); l.push(i); }
    }
    this.on = true; this._cam = [1e12, 1e12];
  }
  // nearest segment to (x, z): fills this._qn = { i, t, d2 }; false when no road within 36 m
  _near(x, z) {
    const l = this.cells.get((Math.floor(x * CI) + 4096) * 8192 + Math.floor(z * CI) + 4096);
    if (l === undefined) return false;
    const X = this.X, Z = this.Z; let bd = 1e30, bi = -1, bt = 0;
    for (let q = 0; q < l.length; q++) {
      const i = l[q], ax = X[i], az = Z[i], dx = X[i + 1] - ax, dz = Z[i + 1] - az, px = x - ax, pz = z - az;
      let t = (px * dx + pz * dz) / (dx * dx + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - t * dx, ez = pz - t * dz, d2 = ex * ex + ez * ez; if (d2 < bd) { bd = d2; bi = i; bt = t; }
    }
    if (bd > RM2) return false;
    const o = this._qn; o.i = bi; o.t = bt; o.d2 = bd; return true;
  }
  // the ground height at (x, z) given the natural height y: formation + embankment / cutting slopes (bridges leave the natural ground alone)
  apply(x, z, y) {
    if (!this.on || !this._near(x, z)) return y;
    const o = this._qn, i = o.i; if (this.spanF[i]) return y;
    const yf = this.YL[i] + (this.YL[i + 1] - this.YL[i]) * o.t, d = Math.sqrt(o.d2);
    if (d <= FORM) return yf;
    const e = d - FORM;
    return y < yf ? Math.max(y, yf - e * FILL) : Math.min(y, yf + e * CUT);
  }
  // is this point on the paved road (carriageways, median, shoulders) and not on a bridge?
  paved(x, z) { return this.on && this._near(x, z) && !this.spanF[this._qn.i] && this._qn.d2 <= HALF * HALF; }
  // the terrain MESH is lowered 4 cm under the road (and in a cutting beside it) so the ribbon is always above it
  trench(x, z, y) {
    if (!this.on || !this._near(x, z)) return y;
    const o = this._qn, i = o.i; if (this.spanF[i]) return y;
    if (o.d2 > (FORM + 5) * (FORM + 5)) return y;
    const yf = this.YL[i] + (this.YL[i + 1] - this.YL[i]) * o.t - 0.04; return y > yf ? yf : y;
  }
  // the deck height if (x, z) is on a bridge deck, else null (the developer's stand-here tool puts the car on the deck, not on the river bed under it)
  deckAt(x, z, slack = 0) { if (!this.on || !this._near(x, z)) return null; const o = this._qn, r = HALF + slack; if (!this.spanF[o.i] || o.d2 > r * r) return null; return this.YL[o.i] + (this.YL[o.i + 1] - this.YL[o.i]) * o.t; }
  // the bridge pieces round the player exist at once (after a re-centre / teleport) instead of within the next 0.2 s
  streamNow(pl) { if (!this.on) return; this._bT = 0; this._stream(0.001, pl); this.prime(pl); }
  // where is this point on the road: { s (chainage m), lat (m from the centre line, +right of travel), d, span (bridge name or ''), limit (km/h) } or null
  query(x, z, out) {
    if (!this.on || !this._near(x, z)) return null;
    const o = this._qn, i = o.i, X = this.X, Z = this.Z, dx = X[i + 1] - X[i], dz = Z[i + 1] - Z[i], px = x - X[i], pz = z - Z[i];
    const s = this.S[i] + (this.S[i + 1] - this.S[i]) * o.t, lat = (px * dz - pz * dx) / (Math.hypot(dx, dz) || 1);
    const r = out || {}; r.s = s; r.lat = lat; r.d = Math.sqrt(o.d2); r.i = i; r.span = ''; r.tx = this.TX[i]; r.tz = this.TZ[i];
    if (this.spanF[i]) for (const sp of this.spans) if (i >= sp.i0 && i < sp.i1) { r.span = sp.name; break; }
    r.limit = this.limitAt(s, !!r.span); return r;
  }
  limitAt(s, bridge) { return bridge || s < 1500 || s > this.length - 1500 ? this.spec.limitTown : this.spec.limit; }
  // ---------------------------------------------------------------- for the maps and the panel
  polyline(step = 200) { const out = [], k = Math.max(1, Math.round(step / DS)); for (let i = 0; i < this.n; i += k) out.push(fromTile(this.gx[i] / 256, this.gy[i] / 256, Z12)); out.push(fromTile(this.gx[this.n - 1] / 256, this.gy[this.n - 1] / 256, Z12)); return out; }
  // a place to stand on the road: which = 'start' | 'end' | chainage in km; yaw is the heading along the road (towards the far end), or back along it when reverse
  pose(which, reverse) {
    const i = which === 'start' ? 4 : which === 'end' ? this.n - 5 : clamp(Math.round(which * 1000 / DS), 4, this.n - 5), j = reverse ? i - 1 : i + 1;
    const g = fromTile(this.gx[i] / 256, this.gy[i] / 256, Z12), f = new Frame(g[0], g[1]), k = 360 / (256 * 2 ** Z12), sx = f.mPerDegLon * k, sz = f.mPerDegLat * Math.cos(g[0] * D2R) * k;
    const dx = (this.gx[j] - this.gx[i]) * sx, dz = (this.gy[j] - this.gy[i]) * sz, l = Math.hypot(dx, dz) || 1;
    // traffic keeps left in India: stand in the middle of the inner lane on the left of the direction of travel (2.75 m from the centre line), not on the median
    const o = fromTile((this.gx[i] + 2.75 * (dz / l) / sx) / 256, (this.gy[i] - 2.75 * (dx / l) / sz) / 256, Z12);
    return { lat: o[0], lon: o[1], yaw: Math.atan2(-dx, -dz), s: this.S[i] };
  }
  bridges() { return this.spans.map((s) => ({ name: s.name, s0: s.s0, s1: s.s1, len: s.s1 - s.s0 })); }
  // ---------------------------------------------------------------- frame loop
  update(dt, cam, pl, ms = 3) {
    if (!this.ready) { this._loadProfile(dt); return; }
    if (!this.on) return;
    this.here = this.query(pl[0], pl[2], this.here || {}); if (!this.here) this.here = null;
    // which blocks are wanted: nearest first (twice a second, or when the camera has moved)
    this._visT -= dt;
    if (this._visT <= 0 || Math.hypot(cam[0] - this._cam[0], cam[2] - this._cam[1]) > 30) this._want(cam);
    const t0 = performance.now(); let built = 0;
    for (const [d, b] of this.vis) {
      const near = d < NEAR, bl = this.blocks.get(b);
      if (bl && (bl.near || !near)) continue;
      if (built > 0 && performance.now() - t0 > ms) break;
      const nb = this._block(b, near); if (bl) this.r.deleteMesh(bl.mesh); this.blocks.set(b, nb); built++;
    }
    this._stream(dt, pl);
  }
  _want(cam) {
    this._visT = 0.4; this._cam = [cam[0], cam[2]]; const nb = Math.ceil((this.n - 1) / BLK), list = [];
    for (let b = 0; b < nb; b++) {
      const c = Math.min(this.n - 1, b * BLK + (BLK >> 1)); if (Math.abs(this.X[c]) > WIN + 4000 || Math.abs(this.Z[c]) > WIN + 4000) continue;
      const d = Math.hypot(this.X[c] - cam[0], this.Z[c] - cam[2]); if (d < FAR + 300) list.push([d, b]);
    }
    list.sort((p, q) => p[0] - q[0]); this.vis = list;
    for (const [k, bl] of this.blocks) { const c = Math.min(this.n - 1, k * BLK + (BLK >> 1)); if (Math.hypot(this.X[c] - cam[0], this.Z[c] - cam[2]) > FAR + 1500) { this.r.deleteMesh(bl.mesh); this.blocks.delete(k); } }
  }
  // the road round a point exists at once (after a re-centre of the world or a jump): the blocks within ~1 km are built now, the far ones follow over the next frames,
  // so the road never "disappears" for a moment while a new frame is being filled in
  prime(pl) {
    if (!this.on) return;
    this._want(pl); let k = 0;
    for (const [d, b] of this.vis) {
      if (d > 1100 || k > 6) break; const bl = this.blocks.get(b); if (bl && bl.near) continue;
      const nb = this._block(b, true); if (bl) this.r.deleteMesh(bl.mesh); this.blocks.set(b, nb); k++;
    }
  }
  draw() {
    if (!this.on) return;
    for (const [d, b] of this.vis) { const bl = this.blocks.get(b); if (bl) this.r.add(bl.mesh, bl.model, { cast: false }); }
  }
  _dropBlocks() { for (const bl of this.blocks.values()) this.r.deleteMesh(bl.mesh); this.blocks.clear(); this.vis = []; }
  // ---------------------------------------------------------------- physics deck of the bridges (streamed: only the 20 m pieces within ~300 m of the player exist)
  _clearBodies() { if (this.bodies.size) { this.world.removeMany([...this.bodies.values()]); this.bodies.clear(); } }
  // Physics of the road furniture, streamed round the player (a 20 m piece = 2 samples, about 450 m each way, ~45 fixed bodies):
  //   - a BRIDGE piece: the deck, the two parapets and the median divider;
  //   - everywhere else: the crash barrier on both sides of the whole highway. Its collision boxes are 3 m thick (the visible barrier is only the inner 0.65 m of it), so even
  //     a car at 400+ km/h, which moves about a metre per physics step, can never get "through" the middle of the wall; they are 1.0 m high and a little under the road level.
  _stream(dt, pl) {
    this._bT -= dt; if (this._bT > 0) return; this._bT = 0.2;
    if (!this.on) return;
    if (this._near(pl[0], pl[2])) this._si = this._qn.i;
    if (this._si === undefined) return;
    const X = this.X, Z = this.Z, YL = this.YL, SF = this.spanF, want = new Set(), n = this.n;
    const j0 = Math.max(0, ((this._si - 45) >> 1) << 1), j1m = Math.min(n - 3, this._si + 45);
    for (let j = j0; j <= j1m; j += 2) {
      const j1 = j + 2, cx = (X[j] + X[j1]) / 2, cz = (Z[j] + Z[j1]) / 2;
      if (Math.hypot(pl[0] - cx, pl[2] - cz) > 420) continue;
      want.add(j); if (this.bodies.has(j)) continue;
      const deck = SF[j] || SF[j + 1];
      const dx = X[j1] - X[j], dz = Z[j1] - Z[j], dy = YL[j1] - YL[j], len = Math.hypot(dx, dy, dz), psi = Math.atan2(dx, dz), al = -Math.asin(clamp(dy / len, -1, 1));
      const sx = Math.sin(al / 2), cxh = Math.cos(al / 2), sy = Math.sin(psi / 2), cy = Math.cos(psi / 2), hl = len / 2 + 0.05;
      const b = new Body({ fixed: true, raycast: true, pos: [cx, (YL[j] + YL[j1]) / 2, cz], q: [cy * sx, cxh * sy, -sy * sx, cy * cxh], fric: deck ? 0.9 : 0.45, group: GROUP.STATIC });
      if (deck) { b.addBox([9.9, 0.7, hl], [0, -0.7, 0]); b.addBox([0.25, 0.45, hl], [0, 0.45, 0]); }
      for (const a of [-1, 1]) b.addBox([1.5, 0.65, hl], [a * (9.6 + 1.5), 0.4, 0]);        // the barrier / parapet: inner face at 9.6 m from the centre line, top 1.05 m above the road
      b.hw = true; this.world.add(b); this.bodies.set(j, b);
    }
    const gone = []; for (const [j, b] of this.bodies) if (!want.has(j)) { gone.push(b); this.bodies.delete(j); }
    if (gone.length) this.world.removeMany(gone);
  }
  // ---------------------------------------------------------------- road meshes
  _block(b, near) {
    const n = this.n, X = this.X, Z = this.Z, YL = this.YL, S = this.S, TX = this.TX, TZ = this.TZ, i0 = b * BLK, i1 = Math.min(n - 1, i0 + BLK), c = (i0 + i1) >> 1;
    const mb = new MB([X[c], YL[c], Z[c]]);
    const P = (i, a, dy) => [X[i] - TZ[i] * a, YL[i] + dy, Z[i] + TX[i] * a];                      // a point of row i, a metres to the side
    const Pf = (i, f, a, dy) => { const p = P(i, a, dy), q = P(i + 1, a, dy); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]; };
    const UP = [0, 1, 0], LANE = [3.5, 1, 2], FLAT = [1, 1, 1];
    const strip = (k, i, a0, a1, dy, lane) => mb.q(k, [P(i, a0, dy), P(i, a1, dy), P(i + 1, a1, dy), P(i + 1, a0, dy)], UP, lane ? [[a0, S[i]], [a1, S[i]], [a1, S[i + 1]], [a0, S[i + 1]]] : null, lane ? LANE : null);
    const stripF = (k, i, a0, a1, dy) => mb.q(k, [P(i, a0, dy), P(i, a1, dy), P(i + 1, a1, dy), P(i + 1, a0, dy)], UP, [[a0, S[i]], [a1, S[i]], [a1, S[i + 1]], [a0, S[i + 1]]], FLAT);
    if (!near) {
      for (let i = i0; i < i1; i += 4) { const e = Math.min(i + 4, i1); if (e <= i) break; mb.q('far', [P(i, -HALF, 0.05), P(i, HALF, 0.05), P(e, HALF, 0.05), P(e, -HALF, 0.05)], UP, [[0, S[i]], [1, S[i]], [1, S[e]], [0, S[e]]], FLAT); }
      return this._mesh(mb, c);
    }
    const dash = (i, a, w, on, per, k) => {
      const s0 = S[i], s1 = S[i + 1], ds = s1 - s0;
      for (let m = Math.floor(s0 / per) - 1; m <= Math.floor(s1 / per) + 1; m++) {
        const u0 = Math.max(s0, m * per), u1 = Math.min(s1, m * per + on); if (u1 - u0 < 0.05) continue;
        const f0 = (u0 - s0) / ds, f1 = (u1 - s0) / ds;
        mb.q(k, [Pf(i, f0, a - w / 2, 0.0072), Pf(i, f0, a + w / 2, 0.0072), Pf(i, f1, a + w / 2, 0.0072), Pf(i, f1, a - w / 2, 0.0072)], UP);
      }
    };
    for (let i = i0; i < i1; i++) {
      const sp = this.spanF[i];
      strip('asph', i, -8, -1, 0.004, true); strip('asph', i, 1, 8, 0.004, true);
      stripF('shld', i, -HALF, -8, 0.0048); stripF('shld', i, 8, HALF, 0.0048);
      if (sp) stripF('conc', i, -1, 1, 0.0056); else mb.q('grass', [P(i, -1, 0.0056), P(i, 1, 0.0056), P(i + 1, 1, 0.0056), P(i + 1, -1, 0.0056)], UP);
      for (const a of [-1, 1]) {
        mb.q('white', [P(i, a * 7.8, 0.0064), P(i, a * 8.0, 0.0064), P(i + 1, a * 8.0, 0.0064), P(i + 1, a * 7.8, 0.0064)], UP);
        mb.q('yellow', [P(i, a * 1.05, 0.0064), P(i, a * 1.2, 0.0064), P(i + 1, a * 1.2, 0.0064), P(i + 1, a * 1.05, 0.0064)], UP);
        dash(i, a * 4.5, 0.15, 3, 9, 'white');
      }
      if (sp) this._deck(mb, i, P, S);
      else {   // the concrete crash barrier (single-slope, 0.95 m) on both edges of the whole highway; solid in the physics too (_stream)
        for (const a of [-1, 1]) {
          const o = [-TZ[i] * a, 0, TX[i] * a], ni = [-o[0] * 0.96, 0.27, -o[2] * 0.96];
          mb.q('conc', [P(i, a * 9.6, 0), P(i, a * 9.95, 0.95), P(i + 1, a * 9.95, 0.95), P(i + 1, a * 9.6, 0)], ni);
          mb.q('conc', [P(i, a * 9.95, 0.95), P(i, a * 10.25, 0.95), P(i + 1, a * 10.25, 0.95), P(i + 1, a * 9.95, 0.95)], UP);
          mb.q('conc', [P(i, a * 10.25, 0.95), P(i, a * 10.25, -0.1), P(i + 1, a * 10.25, -0.1), P(i + 1, a * 10.25, 0.95)], o);
          mb.q('yellow', [P(i, a * 9.9, 0.7), P(i, a * 9.9, 0.8), P(i + 1, a * 9.9, 0.8), P(i + 1, a * 9.9, 0.7)], ni);       // the reflective band along the barrier
        }
      }
      // reflector posts on top of the barrier every 50 m; km stones every 1000 m
      if (!sp && i % 5 === 0) for (const a of [-1, 1]) mb.box('white', P(i, a * 10.1, 1.1), [-TZ[i], TX[i]], [TX[i], TZ[i]], 0.05, 0.15, 0.05);
      if (i > 0 && Math.floor(S[i] / 1000) > Math.floor(S[i - 1] / 1000) && !sp) { mb.box('stone', P(i, 11.0, 0.45), [-TZ[i], TX[i]], [TX[i], TZ[i]], 0.2, 0.45, 0.1); mb.box('yellow', P(i, 11.0, 0.95), [-TZ[i], TX[i]], [TX[i], TZ[i]], 0.2, 0.08, 0.1); }
    }
    // start / finish: a white line across the carriageways and a gantry over the road
    for (const e of [4, n - 5]) if (e >= i0 && e < i1) {
      for (const [a0, a1] of [[-8, -1], [1, 8]]) mb.q('white', [Pf(e, 0, a0, 0.0075), Pf(e, 0, a1, 0.0075), Pf(e, 0.12, a1, 0.0075), Pf(e, 0.12, a0, 0.0075)], UP);
      const ex = [-TZ[e], TX[e]], ez = [TX[e], TZ[e]];
      for (const a of [-1, 1]) mb.box('steel', P(e, a * 11.2, 3.4), ex, ez, 0.3, 3.4, 0.3);
      mb.box('steel', P(e, 0, 6.6), ex, ez, 11.5, 0.3, 0.35); mb.box('sign', P(e, 0, 5.3), ex, ez, 6, 0.9, 0.1); mb.box('signW', P(e, 0, 5.3), ex, ez, 5.7, 0.07, 0.12);
    }
    return this._mesh(mb, c);
  }
  // the bridge deck below segment i: girder, parapets, median divider, piers
  _deck(mb, i, P, S) {
    const TX = this.TX, TZ = this.TZ, up = [0, 1, 0];
    const sideN = (a) => [-TZ[i] * a, 0, TX[i] * a];
    mb.q('conc', [P(i, -9.9, -1.4), P(i, 9.9, -1.4), P(i + 1, 9.9, -1.4), P(i + 1, -9.9, -1.4)], [0, -1, 0]);
    for (const a of [-1, 1]) {
      mb.q('conc', [P(i, a * 9.9, -1.4), P(i, a * 9.9, 1.25), P(i + 1, a * 9.9, 1.25), P(i + 1, a * 9.9, -1.4)], sideN(a));
      mb.q('conc', [P(i, a * 9.5, 0), P(i, a * 9.5, 1.25), P(i + 1, a * 9.5, 1.25), P(i + 1, a * 9.5, 0)], sideN(-a));
      mb.q('conc', [P(i, a * 9.5, 1.25), P(i, a * 9.9, 1.25), P(i + 1, a * 9.9, 1.25), P(i + 1, a * 9.5, 1.25)], up);
      mb.q('conc', [P(i, a * 0.3, 0), P(i, a * 0.3, 0.9), P(i + 1, a * 0.3, 0.9), P(i + 1, a * 0.3, 0)], sideN(a));
    }
    mb.q('conc', [P(i, -0.3, 0.9), P(i, 0.3, 0.9), P(i + 1, 0.3, 0.9), P(i + 1, -0.3, 0.9)], up);
    // piers every 40 m: column down to the river bed + cap under the girder
    if ((i - this.spans.find((s) => i >= s.i0 && i < s.i1).i0) % 4 === 2) {
      const gy = this.T.h(this.X[i], this.Z[i]), top = this.YL[i] - 1.4, ex = [-TZ[i], TX[i]], ez = [TX[i], TZ[i]], bot = Math.min(gy - 2.5, top - 1);
      mb.box('conc', [this.X[i], (top + bot) / 2, this.Z[i]], ex, ez, 4.6, (top - bot) / 2, 1.0);
      mb.box('conc', [this.X[i], top - 0.45, this.Z[i]], ex, ez, 8.6, 0.45, 1.5);
    }
  }
  _mesh(mb, c) {
    const keys = [...mb.g.keys()]; let total = 0; for (const k of keys) total += mb.g.get(k).length;
    const idx = new Uint32Array(total), groups = []; let o = 0;
    for (const k of keys) { const l = mb.g.get(k); idx.set(l, o); groups.push({ start: o, count: l.length, mat: MAT[k] }); o += l.length; }
    const mesh = this.r.createMesh({ pos: new Float32Array(mb.pos), nrm: new Float32Array(mb.nrm), col: new Float32Array(mb.col), uv: new Float32Array(mb.uv), idx }, { groups, radius: 330 });
    const model = new Float32Array(16); model[0] = model[5] = model[10] = model[15] = 1; model[12] = mb.o[0]; model[13] = mb.o[1]; model[14] = mb.o[2];
    this.nBuilt++;
    return { mesh, model, near: keys.indexOf('white') >= 0 || keys.indexOf('asph') >= 0 };
  }
}
