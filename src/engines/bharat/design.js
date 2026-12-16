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

const MPP = 34.3, KM = MPP / 1000;            // metres / kilometres per z12 pixel
const REACH = 70;                             // km the belt raster reaches either side of the border
const CELL = 30;                              // px per belt cell (about 1 km)
const VC = 16;                                // px per river-valley cell (about 550 m)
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
const F_KNOTS = [[-70, 420], [-50, 190], [-35, 130], [-20, 105], [-8, 80], [0, 66], [10, 60], [70, 60]];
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
    this.on = true; this.nRiver = 0; this.valley = null;
    this.tl = lutOf(T_KNOTS, -REACH, REACH, 0.1); this.fl = lutOf(F_KNOTS, -REACH, REACH, 0.1);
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
  // ------------------------------------------------------------------------------------------------------------------ river valleys
  // list: Rivers.rivers (parts[].p = z12 pixel pairs, parts[].W = widths). Called again whenever the routes change (the real ones replace the baked ones).
  setRivers(list) {
    const t0 = performance.now();
    const x0 = this.x0, y0 = this.y0, nx = Math.ceil((this.x1 - x0) / VC), ny = Math.ceil((this.y1 - y0) / VC), N = nx * ny;
    const dr = new Float32Array(N).fill(1e9), fl = new Float32Array(N), wf = new Float32Array(N);
    const stamp = (x, y, f, w) => {
      const ci = Math.floor((x - x0) / VC), cj = Math.floor((y - y0) / VC);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
        const d = Math.hypot(x0 + (i + 0.5) * VC - x, y0 + (j + 0.5) * VC - y), o = j * nx + i;
        if (d < dr[o]) { dr[o] = d; fl[o] = f; wf[o] = w; }
      }
    };
    let nSeg = 0, nExt = 0;
    for (const rv of list) for (const pt of rv.parts) {
      const p = pt.p, n = p.length / 2, W = pt.W;
      const floorAt = (x, y) => { this._at(x, y); return this._fl(this._s); };
      for (let i = 0; i < n - 1; i++) {
        const ax = p[2 * i], ay = p[2 * i + 1], bx = p[2 * i + 2], by = p[2 * i + 3], L = Math.hypot(bx - ax, by - ay), st = Math.max(1, Math.ceil(L / 6));
        if (ax < x0 - 200 || ax > this.x1 + 200 || ay < y0 - 200 || ay > this.y1 + 200) continue;
        const w = W ? Math.min(2500, W[i] * 0.5) : 100;
        for (let k = i === 0 ? 0 : 1; k <= st; k++) { const t = k / st, x = ax + (bx - ax) * t, y = ay + (by - ay) * t; stamp(x, y, floorAt(x, y), w); }
        nSeg++;
      }
      // a river that starts at the border: its valley goes on into the mountains
      for (const end of [0, 1]) {
        const ei = end ? n - 1 : 0, ex = p[2 * ei], ey = p[2 * ei + 1];
        if (ex < x0 || ex > this.x1 || ey < y0 || ey > this.y1) continue;
        this._at(ex, ey); const sE = this._s; if (sE < -9 || sE > 7) continue;
        const kb = Math.max(0, Math.min(n - 1, end ? n - 1 - 14 : 14)), dx = ex - p[2 * kb], dy = ey - p[2 * kb + 1], dl = Math.hypot(dx, dy);
        if (dl < 1) continue;
        const ux = dx / dl, uy = dy / dl; this._at(ex + ux * 10 / KM, ey + uy * 10 / KM);
        if (this._s > sE - 4) continue;                              // it does not head into the range
        const w = W ? Math.min(1000, W[ei] * 0.5) + 120 : 200, f0 = floorAt(ex, ey), ph = (ex * 0.013 + ey * 0.007) % 6.28;
        for (let l = 0; l <= 48; l += 0.2) {
          const t = l / KM, sw = Math.sin(l / 9 * 6.283 + ph) * 1.2 / KM * Math.min(1, l / 6);
          stamp(ex + ux * t - uy * sw, ey + uy * t + ux * sw, f0 + 22 * l, w);
        }
        nExt++;
      }
    }
    // chamfer sweeps (5-7-11 style, knight moves) spread the nearest seed's distance and payload over the grid
    const W1 = 1, W2 = Math.SQRT2, W3 = Math.sqrt(5);
    const relax = (o, q, w) => { const d = dr[q] + w; if (d < dr[o]) { dr[o] = d; fl[o] = fl[q]; wf[o] = wf[q]; } };
    for (let o = 0; o < N; o++) if (dr[o] < 1e8) dr[o] /= VC;           // seeds are in px: now in cells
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
    for (let o = 0; o < N; o++) dr[o] = dr[o] > 1e8 ? 1e6 : dr[o] * VC * MPP;      // metres
    this.valley = { nx, ny, dr, fl, wf };
    this.nRiver = list.length; this.stats = { segs: nSeg, ext: nExt, ms: performance.now() - t0 };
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
  _fl(s) { const q = (clamp(s, -REACH + 0.2, REACH - 0.2) + REACH) * 10, i = q | 0, f = q - i; return this.fl[i] * (1 - f) + this.fl[i + 1] * f; }
  // ------------------------------------------------------------------------------------------------------------------ the height
  // z, gx, gy: pixel coordinates at zoom z; e: the real height there (m). Returns the real height lifted by the designed land.
  apply(z, gx, gy, e) {
    if (!this.on) return e;
    const k = z === 12 ? 1 : 1 << (12 - z), x = gx * k, y = gy * k;
    if (x < this.x0 || x >= this.x1 || y < this.y0 || y >= this.y1) return e;
    this._at(x, y);
    let s = this._s; const sc = this._c;
    const H = this.hero, nearHero = x > H.x0 && x < H.x1 && y > H.y0 && y < H.y1;
    let U = 0, qs = 0.5;
    if (sc > 0.01 && s > -REACH + 1 && s < 62) {
      const X = x * KM, Y = y * KM;
      noise(X / 24 + 3.7, Y / 24 + 8.9); s += (nv - 0.5) * 12 * Math.min(1, sc * 2);                 // the foot of the range wanders
      const T = this._env(s, sc);
      if (T > 8) {
        const q0 = (shape(X, Y) - this.lo) / (this.hi - this.lo), q1 = 0.5 * (q0 + Math.sqrt(q0 * q0 + 0.02)), q = Math.tanh(1.25 * q1) * 1.179;     // smooth at both ends: no flat mesas on the tops, no flat valley bottoms
        U = T * (0.18 + 0.82 * Math.pow(q, 1.15)); qs = q;
      }
    }
    if (U < 1 && !nearHero) return e;
    let D = BASE + U;
    if (U > 1 && this.valley) {                                                                      // gorges of the rivers that cross the range
      const V = this.valley, cx = (x - this.x0) / VC - 0.5, cy = (y - this.y0) / VC - 0.5;
      if (cx >= 0 && cy >= 0 && cx < V.nx - 1 && cy < V.ny - 1) {
        const i = cx | 0, j = cy | 0, u = cx - i, v = cy - j, o = j * V.nx + i, w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v;
        const dm = V.dr[o] * w0 + V.dr[o + 1] * w1 + V.dr[o + V.nx] * w2 + V.dr[o + V.nx + 1] * w3;
        if (dm < 1e5) {
          const f = V.fl[o] * w0 + V.fl[o + 1] * w1 + V.fl[o + V.nx] * w2 + V.fl[o + V.nx + 1] * w3, wf = V.wf[o] * w0 + V.wf[o + 1] * w1 + V.wf[o + V.nx] * w2 + V.wf[o + V.nx + 1] * w3;
          const cap = f + VALLEY_SLOPE * Math.max(0, dm - wf - 150);
          if (cap < D) D = cap;
        }
      }
    }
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
