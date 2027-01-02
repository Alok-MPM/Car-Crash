// DESIGN: the designed land of "Bharat in Bihar". Not real ground: Alok's own plan (2026-12-14), labelled "sankshipt roop" (the short form) wherever the player can read it.
//   The real Bihar plain, the real Kaimur / Rajgir / Gaya hills and the real rivers stay exactly as the elevation data has them (1 : 1). Only what Bihar does not have is designed:
//     1. the HIMALAYA BELT along the whole north border, wrapping round the east tip (Kishanganj) down to about 25.5 N; the WEST side stays plain (the belt fades out at the Gandak);
//     2. the MAA GANGA UDGAM valley (the source valley, in the north-west tip): one hero valley with a stepped bed (waterfalls) from a high cirque down to the Gandak.
//   It is added to the real height inside Dem.bicubic (dem.js HOOK), so terrain meshes, physics, soil classes, the mini map and the Bihar map all see the same mountains.
//   A designed region is a self-contained pack (this file): when a real state is added later, the pack is removed or moved and nothing else changes.
//
//   HOW THE BELT IS BUILT (everything in z12 global pixel space, 1 px = 34.3 m, so it lines up with the real tiles and the river routes):
//     - a coarse raster (about 1 km cells) holds, for every cell, s = signed distance to the north border in km (+ inside Bihar) and sc = how strong the belt is there (0 at its west end and
//       its far east end, 0.5 round the east tip, 1 along the north);
//     - the height is an envelope T(s) (how tall the range is s km from the border; crest 6,200 m just inside) times a ridged, domain-warped, derivative-eroded noise shape, so the range has
//       ridge lines, spurs and side valleys that are different everywhere, never a copy of itself;
//     - river valleys: every river that crosses the belt cuts a gorge (walls at most 0.7 rise per run, floor rising upriver); a river that starts at the border gets its valley carried 48 km
//       into the mountains (the dry valley only: the water engine fills it later);
//     - the final height is the smooth maximum of the real height and the designed height, so the real terrain (Nepal side, Siwaliks, anything real) is never lowered and there is no seam.
import { BIHAR_OUTLINE } from './bihardata.js';
import { toTile } from './geo.js';
import { HOOK } from './dem.js';
import { drainage, segments, AMIN, OUT } from './hydro.js';

const MPP = 34.3, KM = MPP / 1000;            // metres / kilometres per z12 pixel
const REACH = 70;                             // km the belt raster reaches either side of the border
const CELL = 30;                              // px per belt cell (about 1 km)
const VC = 16;                                // px per far-field valley cell (about 550 m)
const GCN = 45, RN = 22, RN2 = RN * RN;       // near field: segment index cells (px), how far (px, about 750 m) the exact streams are looked up
const R1 = 250, R2 = RN * MPP;                // metres: the exact streams rule inside R1, the far raster takes over by R2
const FADE = 0.55 * R2, RIDGE = 120;          // metres: an exact stream fades into the far field from FADE to R2; ridges may stand RIDGE above the far field
const BASE = 60;                              // metres above sea level of the designed plain (the belt adds to it)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- noise: value noise with analytic derivatives (C2), the derivative is what lets the shape erode itself like real mountains
let nv = 0, nx = 0, ny = 0;
function hash(ix, iy) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const dux = 30 * fx * fx * (fx * (fx - 2) + 1), duy = 30 * fy * fy * (fy * (fy - 2) + 1);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  const k1 = b - a, k2 = c - a, k4 = a - b - c + d;
  nv = a + k1 * ux + k2 * uy + k4 * ux * uy; nx = dux * (k1 + k4 * uy); ny = duy * (k2 + k4 * ux);
}
const OCT = 7, KD = 0.55, GAIN = 0.42;           // 7 octaves down to about 270 m; the gain keeps the fine octaves gentle so a coarse far chunk and a fine near chunk never differ by much (LOD steps)
// ridged multifractal, domain warped, with erosion damping (X, Y in km): about 0 .. 1 (the build maps its 6th..97th percentile to 0 .. 1)
function shape(X, Y) {
  noise(X * 0.085 + 5.3, Y * 0.085 + 9.1); const wx = nv - 0.5;
  noise(X * 0.085 + 41.7, Y * 0.085 + 23.9); const wy = nv - 0.5;
  let x = (X + wx * 8) / 21, y = (Y + wy * 8) / 21, a = 0.5, sum = 0, norm = 0, dx = 0, dy = 0;
  for (let o = 0; o < OCT; o++) {
    noise(x + o * 13.7, y + o * 7.3);
    const t = nv * 2 - 1, sq = Math.sqrt(t * t + 0.012), r0 = 1 - sq, sg = -2 * t / sq;          // 1 - |t| with the crest rounded a little
    dx += sg * nx * 2 * r0 * 0.5; dy += sg * ny * 2 * r0 * 0.5;
    sum += a * (r0 * r0) / (1 + (dx * dx + dy * dy) * KD); norm += a; a *= GAIN;
    const x2 = (0.8 * x - 0.6 * y) * 2, y2 = (0.6 * x + 0.8 * y) * 2; x = x2; y = y2;
  }
  return sum / norm;
}

// ---- monotone cubic through knots [[x, y] ...] sampled into a LUT: lut[i] is the value at lo + i * step
function lutOf(knots, lo, hi, step) {
  const n = knots.length, m = new Float64Array(n), d = [];
  for (let i = 0; i < n - 1; i++) d.push((knots[i + 1][1] - knots[i][1]) / (knots[i + 1][0] - knots[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  const N = Math.round((hi - lo) / step) + 1, out = new Float32Array(N);
  let k = 0;
  for (let q = 0; q < N; q++) {
    const x = lo + q * step;
    if (x <= knots[0][0]) { out[q] = knots[0][1]; continue; }
    if (x >= knots[n - 1][0]) { out[q] = knots[n - 1][1]; continue; }
    while (k < n - 2 && x > knots[k + 1][0]) k++;
    const h = knots[k + 1][0] - knots[k][0], t = (x - knots[k][0]) / h, t2 = t * t, t3 = t2 * t;
    out[q] = (2 * t3 - 3 * t2 + 1) * knots[k][1] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * knots[k + 1][1] + (t3 - t2) * h * m[k + 1];
  }
  return out;
}
// how tall the range is, s km inside (+) / outside (-) the border (metres above the plain); the crest stands just inside
const T_KNOTS = [[-70, 0], [-62, 25], [-48, 1000], [-30, 3700], [-14, 5000], [-2, 5500], [6, 4900], [12, 3500], [18, 2200], [26, 1050], [34, 460], [42, 160], [50, 50], [58, 0]];
// lowest a river valley floor may be, by s: the real river beds are lower than this almost everywhere, so a real gorge is never filled (the design only ever caps the mountains round a river)
const HERO_LIFT = 1400;                       // metres the massif around the Udgam head is lifted (fades out down the valley)
const VALLEY_SLOPE = 0.7;                     // gorge walls: 0.7 rise per run (35 degrees)

// the hero valley: Maa Ganga udgam (sankshipt roop). [lat, lon] down from the cirque to the Gandak
export const UDGAM = {
  name: 'Maa Ganga udgam (sankshipt roop)',
  axis: [[27.485, 84.125], [27.455, 84.100], [27.420, 84.085], [27.385, 84.045], [27.350, 83.995], [27.320, 83.950], [27.290, 83.900]],
  head: 3800, mouth: 95,                      // bed height at the cirque and where it meets the Gandak (m above sea level)
  falls: [[0.20, 55], [0.40, 40], [0.60, 30], [0.80, 22]],   // [where along the valley 0..1, drop in metres]: the jharne, each over a short steep step
};
export const LABELS = [
  { name: 'Himalaya (sankshipt roop)', lat: 26.78, lon: 85.50, size: 1 },
  { name: 'Himalaya (sankshipt roop)', lat: 26.30, lon: 88.05, size: 0.8 },
  { name: UDGAM.name, lat: 27.47, lon: 84.12, size: 0.8 },
];

export class Design {
  constructor() {
    const t0 = performance.now();
    this.on = true; this.nRiver = 0; this.net = null; this.falls = [];
    this.tl = lutOf(T_KNOTS, -REACH, REACH, 0.1);
    const pxOf = (lat, lon) => { const t = toTile(lat, lon, 12); return [t[0] * 256, t[1] * 256]; };
    this._pxOf = pxOf;
    this._belt(pxOf); this._norm(); this._hero(pxOf);
    this.ms = performance.now() - t0;
  }
  // ------------------------------------------------------------------------------------------------------------------ belt raster
  _belt(pxOf) {
    const ol = BIHAR_OUTLINE.map(([la, lo]) => pxOf(la, lo));
    const a = pxOf(28.30, 83.30), b = pxOf(25.30, 88.50);
    this.x0 = a[0]; this.y0 = a[1]; this.inv = 1 / CELL;
    const nx = this.nx = Math.ceil((b[0] - a[0]) / CELL), ny = this.ny = Math.ceil((b[1] - a[1]) / CELL);
    this.x1 = this.x0 + nx * CELL; this.y1 = this.y0 + ny * CELL;
    // the belt line: north border, from the Gandak (west end) round the east tip
    const idx = []; for (let k = 360; k <= 464; k++) idx.push(k); for (let k = 1; k <= 56; k++) idx.push(k);
    const P = idx.map((k) => ol[k]), n = P.length, arc = new Float64Array(n);
    for (let i = 1; i < n; i++) arc[i] = arc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) * KM;
    const total = arc[n - 1];
    this.beltLen = total;
    // which side is Bihar: the unit normal of every belt segment points into Bihar (probe points tested against the outline), vertex normals are the sum of the two neighbours
    const inPoly = (x, y) => { let c = false; for (let k = 0; k < ol.length - 1; k++) { const p = ol[k], q = ol[k + 1]; if ((p[1] > y) !== (q[1] > y) && x < p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])) c = !c; } return c; };
    const sn = [], vote = [];
    for (let i = 0; i < n - 1; i++) {
      const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dx, dy) || 1, nx0 = dy / l, ny0 = -dx / l;
      const mx = (P[i][0] + P[i + 1][0]) / 2, my = (P[i][1] + P[i + 1][1]) / 2;
      sn.push([nx0, ny0]); vote.push(inPoly(mx + nx0 * 6, my + ny0 * 6) && !inPoly(mx - nx0 * 6, my - ny0 * 6) ? 1 : inPoly(mx - nx0 * 6, my - ny0 * 6) && !inPoly(mx + nx0 * 6, my + ny0 * 6) ? -1 : 0);
    }
    const flip = vote.reduce((q, v) => q + v, 0) >= 0 ? 1 : -1;
    this.sideVotes = [vote.filter((v) => v === flip).length, vote.filter((v) => v === -flip).length, vote.filter((v) => v === 0).length];
    for (const q of sn) { q[0] *= flip; q[1] *= flip; }
    const vn = P.map((_, i) => { const u = i > 0 ? sn[i - 1] : [0, 0], w = i < n - 1 ? sn[i] : [0, 0], X = u[0] + w[0], Y = u[1] + w[1], l = Math.hypot(X, Y) || 1; return [X / l, Y / l]; });
    const S = this.S = new Float32Array(nx * ny).fill(REACH), C = this.C = new Float32Array(nx * ny);
    const D = new Float32Array(nx * ny).fill(REACH / KM), G = new Int8Array(nx * ny);       // distance in px, side
    const RC = Math.ceil(REACH / KM / CELL);
    for (let i = 0; i < n - 1; i++) {
      const [ax, ay] = P[i], [bx, by] = P[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, nn = sn[i];
      const ci0 = Math.max(0, Math.floor((Math.min(ax, bx) - this.x0) / CELL) - RC), ci1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) - this.x0) / CELL) + RC);
      const cj0 = Math.max(0, Math.floor((Math.min(ay, by) - this.y0) / CELL) - RC), cj1 = Math.min(ny - 1, Math.floor((Math.max(ay, by) - this.y0) / CELL) + RC);
      for (let j = cj0; j <= cj1; j++) {
        const py = this.y0 + (j + 0.5) * CELL;
        for (let ii = ci0; ii <= ci1; ii++) {
          const px = this.x0 + (ii + 0.5) * CELL, t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1), d = Math.hypot(px - ax - t * dx, py - ay - t * dy), o = j * nx + ii;
          if (d < D[o]) {
            D[o] = d;
            const nv0 = t <= 0 ? vn[i] : t >= 1 ? vn[i + 1] : nn, dot = (px - ax - t * dx) * nv0[0] + (py - ay - t * dy) * nv0[1];
            G[o] = dot < 0 ? -1 : 1;
          }
        }
      }
    }
    // cells further than REACH from the belt take the side of their nearest neighbour that was reached (so no sign seam is ever interpolated across)
    for (let pass = 0; pass < 4; pass++) {
      for (let j = 0; j < ny; j++) for (let ii = 0; ii < nx; ii++) { const o = j * nx + ii; if (!G[o]) G[o] = ii > 0 && G[o - 1] ? G[o - 1] : j > 0 && G[o - nx] ? G[o - nx] : 0; }
      for (let j = ny - 1; j >= 0; j--) for (let ii = nx - 1; ii >= 0; ii--) { const o = j * nx + ii; if (!G[o]) G[o] = ii < nx - 1 && G[o + 1] ? G[o + 1] : j < ny - 1 && G[o + nx] ? G[o + nx] : 0; }
    }
    for (let o = 0; o < nx * ny; o++) {
      const d = Math.min(REACH, D[o] * KM);
      S[o] = (G[o] || 1) * d;
      // how strong the belt is here: a smooth function of the place itself (never of the nearest border point, which would leave seams): none west of the Gandak, full from the tip east,
      // half round the east tip, fading out toward Bengal in the south-east
      const cx = o % nx, cy = (o / nx) | 0, lon = ((this.x0 + (cx + 0.5) * CELL) / 1048576) * 360 - 180, lat = this._latOf(this.y0 + (cy + 0.5) * CELL);
      C[o] = d >= REACH ? 0 : sstep(83.80, 84.15, lon) * sstep(25.45, 26.10, lat) * (1 - 0.5 * sstep(87.45, 88.05, lon));
    }
    // the coarse relief strength (sizes the fine ground detail): 0 .. 255
    const R = this.R = new Uint8Array(nx * ny);
    for (let o = 0; o < nx * ny; o++) { const sc = C[o]; if (sc > 0.01) R[o] = Math.min(255, this._env(S[o], sc) / 20); }
  }
  _latOf(y) { const n = Math.PI - 2 * Math.PI * y / 1048576; return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }
  // envelope (m above the plain) at signed distance s with strength sc
  _env(s, sc) {
    const e = s / Math.max(sc, 0.05);
    if (e <= -REACH || e >= REACH) return 0;
    const q = (e + REACH) * 10, i = q | 0, f = q - i;
    return (this.tl[i] * (1 - f) + this.tl[i + 1] * f) * Math.pow(sc, 0.7);
  }
  // the noise shape is stretched so its 6th .. 97th percentile fills 0 .. 1 (measured, so the look does not depend on the noise's raw statistics)
  _norm() {
    const v = []; for (let k = 0; k < 6000; k++) v.push(shape(((k * 7919) % 1000) * 0.31, ((k * 104729) % 977) * 0.33));
    v.sort((p, q) => p - q);
    this.lo = v[Math.floor(v.length * 0.06)]; this.hi = v[Math.floor(v.length * 0.97)];
  }
  // ------------------------------------------------------------------------------------------------------------------ hero valley
  _hero(pxOf) {
    const P = UDGAM.axis.map(([la, lo]) => pxOf(la, lo)), n = P.length, cum = new Float64Array(n);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) * KM;
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const m = 7 / KM;
    this.hero = { P, cum, L: cum[n - 1], x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
  }
  // bed height (m above sea level) at distance l km down the valley: steep at the head, gentler toward the Gandak, with the falls as short steps
  bed(l) {
    const H = this.hero, x = clamp(l / H.L, 0, 1), u = UDGAM;
    let z = u.mouth + (u.head - u.mouth - 147) * Math.pow(1 - x, 2.4);
    for (const [fx, drop] of u.falls) z += drop * (1 - sstep(fx - 0.0008, fx + 0.0008, x));
    return z;
  }
  // nearest point on the valley axis: sets this._hl (km along), this._hd (km away)
  _axis(x, y) {
    const { P, cum } = this.hero; let best = 1e18, bl = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const ax = P[i][0], ay = P[i][1], dx = P[i + 1][0] - ax, dy = P[i + 1][1] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
      const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
      if (d < best) { best = d; bl = cum[i] + t * (cum[i + 1] - cum[i]); }
    }
    this._hl = bl; this._hd = best * KM;
  }
  // ------------------------------------------------------------------------------------------------------------------ the mountain without valleys
  // U: metres above the plain at a z12 pixel; sets this._qs (the noise shape, 0 .. 1.18, high on the ridges)
  _U(x, y) {
    this._at(x, y); let s = this._s; const sc = this._c; this._qs = 0.5;
    if (!(sc > 0.01 && s > -REACH + 1 && s < 62)) return 0;
    const X = x * KM, Y = y * KM;
    noise(X / 24 + 3.7, Y / 24 + 8.9); s += (nv - 0.5) * 12 * Math.min(1, sc * 2);                 // the foot of the range wanders
    let T = this._env(s, sc);
    if (T <= 8) return 0;
    noise(X / 60 + 11.3, Y / 60 + 4.1); T *= 0.82 + 0.22 * nv;                                       // great massifs and low saddles along the range (wavelength about 60 km)
    const q0 = (shape(X, Y) - this.lo) / (this.hi - this.lo), q1 = 0.5 * (q0 + Math.sqrt(q0 * q0 + 0.02)), q = Math.tanh(1.25 * q1) * 1.179;     // smooth at both ends: no flat mesas on the tops, no flat valley bottoms
    this._qs = q;
    return T * (0.18 + 0.82 * Math.pow(q, 1.15));
  }
  // ------------------------------------------------------------------------------------------------------------------ the drainage network ("nerves")
  // list: Rivers.rivers (parts[].p = z12 pixel pairs, parts[].W = widths). Called again whenever the routes change (the real ones replace the baked ones).
  // The water of the whole belt is routed (hydro.js): every stream runs down to the plain, real river routes are part of the network, steep reaches become waterfalls.
  setRivers(list) {
    const t0 = performance.now();
    const nx = this.nx, ny = this.ny, N = nx * ny, x0 = this.x0, y0 = this.y0;
    if (!this._D0) {                                                                                 // the mountain at the cell centres (once)
      const D0 = this._D0 = new Float32Array(N).fill(BASE);
      for (let o = 0; o < N; o++) if (this.C[o] > 0.01) D0[o] = BASE + this._U(x0 + ((o % nx) + 0.5) * CELL, y0 + (((o / nx) | 0) + 0.5) * CELL);
    }
    const D0 = this._D0, D = Float32Array.from(D0), outlet = new Uint8Array(N), fixF = new Float32Array(N), fixW = new Float32Array(N), rx = new Float32Array(N), ry = new Float32Array(N);
    for (let o = 0; o < N; o++) if (D0[o] <= BASE + OUT) outlet[o] = 1;                               // the plain and the flat foot: the water leaves the belt here
    const rts = this._routes(list);                                                      // real routes: their own bed profile first (never rises downstream), the mountain's water joins them
    let nSeg = 0;
    for (const r of rts) {
      for (let k = 0; k < r.n; k++) {
        const x = r.x[k], y = r.y[k], ci = Math.floor((x - x0) / CELL), cj = Math.floor((y - y0) / CELL);
        if (ci < 0 || cj < 0 || ci >= nx || cj >= ny || !r.belt[k]) continue;
        const o = cj * nx + ci, d2 = Math.hypot(x0 + (ci + 0.5) * CELL - x, y0 + (cj + 0.5) * CELL - y);
        if (fixF[o] > 0 && r.F[k] > fixF[o]) continue;                                               // two routes in one cell: the lower bed counts
        if (fixF[o] > 0 && Math.abs(r.F[k] - fixF[o]) < 1e-3 && d2 > Math.hypot(x0 + (ci + 0.5) * CELL - rx[o], y0 + (cj + 0.5) * CELL - ry[o])) continue;
        outlet[o] = 1; fixF[o] = r.F[k]; fixW[o] = r.hw[k]; rx[o] = x; ry[o] = y; D[o] = r.F[k];
      }
      nSeg += r.n;
    }
    const cfg = { nx, ny, x0, y0, HC: CELL, D, outlet, fixF, fixW, rx, ry, base: BASE };
    const R = drainage(cfg);
    const seg = segments(cfg, R), net = this._index(this._addRoutes(seg, rts));
    this.net = net; this._far(net);
    this.falls = seg.falls; this.nRiver = list.length;
    let nch = 0; for (let o = 0; o < N; o++) if (R.chan[o]) nch++;
    this.stats = { routeSamples: nSeg, streams: nch, segs: net.n, falls: seg.falls.length, ms: performance.now() - t0 };
  }
  // Real river routes through the belt. Each part is cut into 400 m samples, oriented downstream (the end with the lower mountain), and every run of samples inside the belt
  // gets a bed profile: it never rises downstream (at least SMINR per m), climbs at most SMAXR per m (so the mountain is cut into a gorge around the river where the designed
  // mountain is higher: water cuts down, it does not climb), and otherwise follows the mountain's surface minus a margin.
  _routes(list) {
    const out = [], x0 = this.x0, y0 = this.y0, nx = this.nx, ny = this.ny, D0 = this._D0, SP = 400 / MPP, SMINR = 0.0003, SMAXR = 0.035;
    const d0 = (x, y) => {                                                                           // mountain height at a point (bilinear over the cell centres); the plain outside the belt
      const cx = (x - x0) / CELL - 0.5, cy = (y - y0) / CELL - 0.5;
      if (cx < 0 || cy < 0 || cx >= nx - 1 || cy >= ny - 1) return BASE;
      const i = cx | 0, j = cy | 0, u = cx - i, v = cy - j, o = j * nx + i;
      return D0[o] * (1 - u) * (1 - v) + D0[o + 1] * u * (1 - v) + D0[o + nx] * (1 - u) * v + D0[o + nx + 1] * u * v;
    };
    for (const rv of list) for (const pt of rv.parts) {
      const p = pt.p, n = p.length / 2, W = pt.W; if (n < 2) continue;
      let L = 0; const cum = new Float64Array(n); for (let i = 1; i < n; i++) cum[i] = L += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
      const m = Math.max(2, Math.ceil(L / SP) + 1), x = new Float64Array(m), y = new Float64Array(m), wd = new Float32Array(m), dd = new Float32Array(m);
      let seg = 0, anyBelt = false;
      for (let k = 0; k < m; k++) {
        const l = Math.min(L, k * SP); while (seg < n - 2 && cum[seg + 1] < l) seg++;
        const t = (l - cum[seg]) / ((cum[seg + 1] - cum[seg]) || 1);
        x[k] = p[2 * seg] + (p[2 * seg + 2] - p[2 * seg]) * t; y[k] = p[2 * seg + 1] + (p[2 * seg + 3] - p[2 * seg + 1]) * t;
        wd[k] = W ? W[seg] + (W[seg + 1] - W[seg]) * t : 100; dd[k] = d0(x[k], y[k]); if (dd[k] > BASE + 4) anyBelt = true;
      }
      if (!anyBelt) continue;
      let up = 0, lo = 0; const h = m >> 1;                                                          // downstream end = the half with less mountain
      for (let k = 0; k < h; k++) up += Math.max(0, dd[k] - BASE); for (let k = m - h; k < m; k++) lo += Math.max(0, dd[k] - BASE);
      const rev = up > lo * 1.15;                                                                    // (when it is a toss-up the given order is source -> mouth)
      const ix = (k) => (rev ? m - 1 - k : k);
      const X = new Float64Array(m), Y = new Float64Array(m), F = new Float32Array(m), HW = new Float32Array(m), BL = new Uint8Array(m), DD = new Float32Array(m);
      for (let k = 0; k < m; k++) { const i = ix(k); X[k] = x[i]; Y[k] = y[i]; HW[k] = wd[i] * 0.5; DD[k] = dd[i]; BL[k] = dd[i] > BASE + 4 ? 1 : 0; }
      const len = SP * MPP; let fp = BASE, upc = BASE;
      let src = false;                                                                               // the source: where the bed would have to stand clear above the ground, the river starts (a spring / glacier foot): nothing further up is a river of the belt
      for (let k = 0; k < m; k++) {
        if (src) { BL[k] = 0; F[k] = BASE; continue; }
        if (!BL[k]) { F[k] = BASE; fp = BASE; upc = BASE; continue; }                              // the plain: the bed is the plain, the next run starts from here
        const tg = Math.max(BASE, DD[k] - 45);
        upc = Math.min(tg, upc + SMAXR * len);
        F[k] = fp = Math.max(upc, fp + SMINR * len);
        if (k > 0 && !BL[k - 1]) { F[k] = fp = Math.max(upc, BASE + SMINR * len); }
        if (fp > DD[k] + 40 && k > 2) { src = true; BL[k] = 0; }
      }
      for (let k = 0; k < m; k++) HW[k] = Math.max(15, Math.min(HW[k], 1500) * (1 - 0.35 * sstep(800, 3500, F[k] - BASE)));   // the flat bed is as wide as the river is (braided gravel floors of the mountain valleys), a little narrower high up
      out.push({ n: m, x: X, y: Y, F, hw: HW, belt: BL });
    }
    return out;
  }
  // the route segments join the stream segments (waterfall free: the big rivers are the real ones)
  _addRoutes(seg, rts) {
    let extra = 0; for (const r of rts) extra += r.n - 1;
    const n0 = seg.n, n = n0 + extra, o = { ax: new Float32Array(n), ay: new Float32Array(n), bx: new Float32Array(n), by: new Float32Array(n), fa: new Float32Array(n), fb: new Float32Array(n), wa: new Float32Array(n), wb: new Float32Array(n), sl: new Float32Array(n) };
    for (const k of Object.keys(o)) o[k].set(seg[k]);
    let c = n0;
    for (const r of rts) for (let k = 0; k < r.n - 1; k++) {
      if (!r.belt[k] && !r.belt[k + 1]) continue;
      o.ax[c] = r.x[k]; o.ay[c] = r.y[k]; o.bx[c] = r.x[k + 1]; o.by[c] = r.y[k + 1]; o.fa[c] = r.F[k]; o.fb[c] = r.F[k + 1]; o.wa[c] = r.hw[k]; o.wb[c] = r.hw[k + 1]; o.sl[c] = 0.7; c++;
    }
    for (const k of Object.keys(o)) o[k] = o[k].subarray(0, c);
    o.n = c; o.falls = seg.falls; return o;
  }
  // spatial index of the stream segments: cells of GCN px, every segment is listed in each cell its box (grown by the near radius) touches
  _index(seg) {
    const n = seg.n, gnx = Math.ceil((this.x1 - this.x0) / GCN), gny = Math.ceil((this.y1 - this.y0) / GCN), il = new Float32Array(n), cs = new Int32Array(gnx * gny + 1);
    for (let i = 0; i < n; i++) { const dx = seg.bx[i] - seg.ax[i], dy = seg.by[i] - seg.ay[i]; il[i] = 1 / (dx * dx + dy * dy || 1); }
    const span = (i) => [Math.max(0, Math.floor((Math.min(seg.ax[i], seg.bx[i]) - RN - this.x0) / GCN)), Math.min(gnx - 1, Math.floor((Math.max(seg.ax[i], seg.bx[i]) + RN - this.x0) / GCN)),
      Math.max(0, Math.floor((Math.min(seg.ay[i], seg.by[i]) - RN - this.y0) / GCN)), Math.min(gny - 1, Math.floor((Math.max(seg.ay[i], seg.by[i]) + RN - this.y0) / GCN))];
    for (let i = 0; i < n; i++) { const [a, b, c, d] = span(i); for (let j = c; j <= d; j++) for (let k = a; k <= b; k++) cs[j * gnx + k + 1]++; }
    for (let c = 0; c < gnx * gny; c++) cs[c + 1] += cs[c];
    const it = new Int32Array(cs[gnx * gny]), fill = cs.slice(0, gnx * gny);
    for (let i = 0; i < n; i++) { const [a, b, c, d] = span(i); for (let j = c; j <= d; j++) for (let k = a; k <= b; k++) it[fill[j * gnx + k]++] = i; }
    return { n, ax: seg.ax, ay: seg.ay, bx: seg.bx, by: seg.by, fa: seg.fa, fb: seg.fb, wa: seg.wa, wb: seg.wb, sl: seg.sl, il, gnx, gny, cs, it, pit: null, cap: null, dm: null, vx: 0, vy: 0 };
  }
  // far field: the cap of the nearest streams on a 550 m raster (min-plus distance transform: every cell takes the lowest of floor + 0.7 x distance), and the distance to the nearest stream
  _far(net) {
    const nx = net.vx = Math.ceil((this.x1 - this.x0) / VC), ny = net.vy = Math.ceil((this.y1 - this.y0) / VC), N = nx * ny, x0 = this.x0, y0 = this.y0;
    const cap = new Float32Array(N).fill(1e6), dm = new Float32Array(N).fill(1e6), seg = net;
    for (let i = 0; i < seg.n; i++) {
      const ax = seg.ax[i], ay = seg.ay[i], dx = seg.bx[i] - ax, dy = seg.by[i] - ay, st = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (VC * 0.5)));
      for (let k = 0; k <= st; k++) {
        const t = k / st, x = ax + dx * t, y = ay + dy * t, f = seg.fa[i] + (seg.fb[i] - seg.fa[i]) * t, w = seg.wa[i] + (seg.wb[i] - seg.wa[i]) * t, ci = Math.floor((x - x0) / VC), cj = Math.floor((y - y0) / VC);
        for (let j = cj - 1; j <= cj + 1; j++) for (let ii = ci - 1; ii <= ci + 1; ii++) {
          if (ii < 0 || j < 0 || ii >= nx || j >= ny) continue;
          const d = Math.hypot(x0 + (ii + 0.5) * VC - x, y0 + (j + 0.5) * VC - y) * MPP, c = f + VALLEY_SLOPE * (d > w ? d - w : 0), o = j * nx + ii;
          if (c < cap[o]) { cap[o] = c; dm[o] = d; }
        }
      }
    }
    const step = VC * MPP, relax = (o, q, wg) => { const c = cap[q] + VALLEY_SLOPE * step * wg; if (c < cap[o]) { cap[o] = c; dm[o] = dm[q] + step * wg; } };
    const W1 = 1, W2 = Math.SQRT2, W3 = Math.sqrt(5);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const o = j * nx + i;
      if (i > 0) relax(o, o - 1, W1);
      if (j > 0) { relax(o, o - nx, W1); if (i > 0) relax(o, o - nx - 1, W2); if (i < nx - 1) relax(o, o - nx + 1, W2); if (j > 1 && i > 0) relax(o, o - 2 * nx - 1, W3); if (j > 1 && i < nx - 1) relax(o, o - 2 * nx + 1, W3); if (i > 1) relax(o, o - nx - 2, W3); if (i < nx - 2) relax(o, o - nx + 2, W3); }
    }
    for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
      const o = j * nx + i;
      if (i < nx - 1) relax(o, o + 1, W1);
      if (j < ny - 1) { relax(o, o + nx, W1); if (i < nx - 1) relax(o, o + nx + 1, W2); if (i > 0) relax(o, o + nx - 1, W2); if (j < ny - 2 && i < nx - 1) relax(o, o + 2 * nx + 1, W3); if (j < ny - 2 && i > 0) relax(o, o + 2 * nx - 1, W3); if (i < nx - 2) relax(o, o + nx + 2, W3); if (i > 1) relax(o, o + nx - 2, W3); }
    }
    net.cap = cap; net.dm = dm;
  }
  // the highest the ground may stand here because of the streams around, and the filled hollows: returns the mountain height D (never above its own cap)
  _valley(x, y, D, qs) {
    const N = this.net, nx = this.nx;
    const m = 0.6 + 0.8 * qs;                                                                        // the wall is steeper on a ridge, softer in a gully: the walls keep the mountain's relief
    let cm = 1e9, dn = 1e9, lift = 0;
    // the far field first: the lowest ceiling of ALL streams (550 m raster). Exact near streams are only looked up within R2, so without this a deep gorge stopped mattering all at
    // once at that distance and the ground jumped up hundreds of metres there: a standing wall (Alok's photo, 2027-01-01)
    let far = 1e9;
    {
      const cx = (x - this.x0) / VC - 0.5, cy = (y - this.y0) / VC - 0.5;
      if (cx >= 0 && cy >= 0 && cx < N.vx - 1 && cy < N.vy - 1) {
        const i = cx | 0, j = cy | 0, u = cx - i, v = cy - j, o = j * N.vx + i, a = N.cap[o], b = N.cap[o + 1], c2 = N.cap[o + N.vx], d2 = N.cap[o + N.vx + 1];
        if (a < 5e5 && b < 5e5 && c2 < 5e5 && d2 < 5e5) {
          const far0 = a * (1 - u) * (1 - v) + b * u * (1 - v) + c2 * (1 - u) * v + d2 * u * v;
          const dmf = N.dm[o] * (1 - u) * (1 - v) + N.dm[o + 1] * u * (1 - v) + N.dm[o + N.vx] * (1 - u) * v + N.dm[o + N.vx + 1] * u * v;
          far = far0 + VALLEY_SLOPE * (dmf > 60 ? dmf - 60 : 0) * (m - 1);
        }
      }
    }
    const top = far + RIDGE;                                                                          // no ground stands higher than this over the far field
    const gx = ((x - this.x0) / GCN) | 0, gy = ((y - this.y0) / GCN) | 0;
    if (gx >= 0 && gy >= 0 && gx < N.gnx && gy < N.gny) {
      const c = gy * N.gnx + gx, ax = N.ax, ay = N.ay, bx = N.bx, by = N.by, il = N.il;
      for (let k = N.cs[c], ke = N.cs[c + 1]; k < ke; k++) {
        const i = N.it[k], px = ax[i], py = ay[i], dx = bx[i] - px, dy = by[i] - py;
        let t = ((x - px) * dx + (y - py) * dy) * il[i]; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = x - px - t * dx, ey = y - py - t * dy, d2 = ex * ex + ey * ey;
        if (d2 > RN2) continue;
        const d = Math.sqrt(d2) * MPP, w = N.wa[i] + (N.wb[i] - N.wa[i]) * t, cap = N.fa[i] + (N.fb[i] - N.fa[i]) * t + N.sl[i] * m * (d > w ? d - w : 0);
        const e = d > FADE && cap < top ? cap + (top - cap) * sstep(FADE, R2, d) : cap;          // a stream's say fades out before it is dropped from the look-up, never all at once
        if (e < cm) cm = e; if (d < dn) dn = d;
        const fl = cap - N.sl[i] * m * (d > w ? d - w : 0);                                       // the bed here
        if (fl > D && d < w * 2.5) { const lf = (fl - D) * (1 - sstep(w, w * 2.5, d)); if (lf > lift) lift = lf; }   // a hollow on the bed's way down is filled up to the bed (water never climbs)
      }
    }
    let cap = cm;
    if (dn > R1 && far < 1e8) cap = cm > 1e8 || dn >= R2 ? far : cm + (far - cm) * sstep(R1, R2, dn);
    if (cap > top) cap = top;
    const res = cap < D ? cap : D;
    return lift > 0 && D + lift > res ? D + lift : res;
  }
  // belt strength and signed distance at a point (sets this._s, this._c)
  _at(x, y) {
    const cx = (x - this.x0) * this.inv - 0.5, cy = (y - this.y0) * this.inv - 0.5;
    if (cx < 0 || cy < 0 || cx >= this.nx - 1 || cy >= this.ny - 1) { this._s = x > this.x0 && x < this.x1 && y > this.y0 && y < this.y1 ? 0 : -REACH; this._c = 0; return; }
    const i = cx | 0, j = cy | 0, u = cx - i, v = cy - j, o = j * this.nx + i, nx = this.nx, S = this.S, C = this.C;
    const w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v;
    this._s = S[o] * w0 + S[o + 1] * w1 + S[o + nx] * w2 + S[o + nx + 1] * w3;
    this._c = C[o] * w0 + C[o + 1] * w1 + C[o + nx] * w2 + C[o + nx + 1] * w3;
  }
  // ------------------------------------------------------------------------------------------------------------------ the height
  // z, gx, gy: pixel coordinates at zoom z; e: the real height there (m). Returns the real height lifted by the designed land.
  apply(z, gx, gy, e) {
    if (!this.on) return e;
    const k = z === 12 ? 1 : 1 << (12 - z), x = gx * k, y = gy * k;
    if (x < this.x0 || x >= this.x1 || y < this.y0 || y >= this.y1) return e;
    const U = this._U(x, y), qs = this._qs;
    const H = this.hero, nearHero = x > H.x0 && x < H.x1 && y > H.y0 && y < H.y1;
    if (U < 1 && !nearHero) return e;
    let D = BASE + U;
    if (U > 1 && this.net) D = this._valley(x, y, D, qs);                                            // the drainage network: every stream runs down; the walls keep the mountain's relief
    if (nearHero) {                                                                                  // Maa Ganga udgam
      const X = x * KM, Y = y * KM;
      noise(X / 6.5 + 12.3, Y / 6.5 + 4.1); const ox = (nv - 0.5) * 1.8 / KM;                         // the valley winds: the axis is moved by up to 0.9 km
      noise(X / 6.5 + 77.7, Y / 6.5 + 31.9); const oy = (nv - 0.5) * 1.8 / KM;
      this._axis(x + ox, y + oy);
      const hd = this._hd;
      if (hd < 6.0) {
        noise(X / 2.8 + 5.5, Y / 2.8 + 9.9); const irr = 0.7 + 0.6 * nv;                              // the walls are not parallel: some bays, some buttresses
        const l = this._hl, x01 = l / H.L, zf = this.bed(l);
        // a source valley sits under high peaks: the massif around the head stands higher, fading out along the valley (the mountain's own ridges and gullies stay on top of it)
        const lift = HERO_LIFT * Math.pow(1 - x01, 1.3) * Math.exp(-(hd / 3.8) * (hd / 3.8)) * (1 - sstep(3.0, 5.2, hd));
        const D0 = D + lift, d = hd * irr;
        if (D0 > zf && d < 4.0) {
          const wfm = 40 + 140 * Math.pow(1 - x01, 3) + 100 * Math.pow(x01, 5);
          noise(X / 5.2 + 40.2, Y / 5.2 + 17.7); const Wv = 2500 + 1000 * nv;                              // how far the walls take to reach the mountain
          const tt = Math.min(1, Math.max(0, d * 1000 - wfm) / Wv), g = 1 - Math.pow(1 - tt, 1.3);       // the walls rise steeply from the floor and round off into the mountain: all of the mountain's own relief is kept, scaled by g
          D = zf + (D0 - zf) * g;
        } else D = D0;
      }
    }
    if (D <= e - 200) return e;
    const kk = Math.min(200, 0.3 * (D - BASE));
    if (kk < 1) return D > e ? D : e;
    const df = D - e, h = Math.max(kk - Math.abs(df), 0) / kk;
    return (df > 0 ? D : e) + h * h * kk * 0.25;
  }
  // relief strength (the fine ground detail grows with it); i, j: z12 pixel indices; r: the real tile's own value
  relAt(z, i, j, r) {
    if (z !== 12) return r;
    const cx = Math.floor((i - this.x0) * this.inv), cy = Math.floor((j - this.y0) * this.inv);
    if (cx < 0 || cy < 0 || cx >= this.nx || cy >= this.ny) return r;
    const v = this.R[cy * this.nx + cx];
    return v > r ? v : r;
  }
  install() { HOOK.apply = (z, gx, gy, e) => this.apply(z, gx, gy, e); HOOK.rel = (z, i, j, r) => this.relAt(z, i, j, r); }
}
