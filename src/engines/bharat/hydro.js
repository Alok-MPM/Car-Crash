// HYDRO: the drainage network of the designed mountain belt ("nerves": every stream runs down, joins a bigger one, and the biggest reach the plain).
//   Water is not a car: it never climbs. So the valleys of the belt are not made from the mountain's noise, they are made from where the water would go:
//     1. the mountain (without valleys) is sampled on a coarse grid and every closed hollow is filled (priority flood), so every cell drains to the plain / the edge of the belt;
//     2. each cell passes its water to its lowest neighbour (a tree), the water of all the cells upstream adds up (contributing area);
//     3. every cell with enough area is a stream. Its floor is cut from the surface (deeper for bigger streams) but is NEVER allowed to rise downstream
//        (floor = max(downstream floor + a little slope, filled surface - cut)): a stream flows down, always, from the glacier line to the plain;
//     4. real river routes (Rivers) get their own bed profile first (design.js, never rises downstream, a gorge cut as deep as needed) and the water of the mountain joins them;
//     5. a steep reach becomes a WATERFALL: the floor stays high and then drops in a step (hanging valleys at a junction come out the same way).
//   The result is a list of short segments (position, floor height, half width, wall slope) that Design.apply turns into valleys.
const MPP = 34.3;                                   // metres per z12 pixel at Bihar's latitude
const NB = [[1, 0, 1], [1, 1, 1.4142], [0, 1, 1], [-1, 1, 1.4142], [-1, 0, 1], [-1, -1, 1.4142], [0, -1, 1], [1, -1, 1.4142]];
const hash = (i, j) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sstep = (a, b, x) => { const t = x < a ? 0 : x > b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };

export const EPS = 6;           // m: the slope given to flat ground / filled hollows per step (a diagonal step is 1.41 km: 4 m per km at least)
export const SMIN = 0.004;      // minimum fall of a stream floor, m per m
export const OUT = 30;          // m above the plain: below this the mountain is over, the streams end (the flat foot has no channels of its own: D8 on flat ground only makes straight lines)
export const AMIN = 5;          // contributing cells (about 1 km2 each) that make a stream
export const wOf = (A) => 15 + 6 * Math.sqrt(A);                 // half width of the flat floor (m)
export const cutOf = (A) => Math.min(1000, 22 + 9 * Math.sqrt(A)); // how far below the filled surface the floor is cut (m)

// binary min-heap (key, value) on typed arrays
class Heap {
  constructor(n) { this.k = new Float64Array(n + 1); this.v = new Int32Array(n + 1); this.n = 0; }
  push(key, val) {
    let i = ++this.n; const k = this.k, v = this.v;
    while (i > 1) { const p = i >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, out = v[1], key = k[this.n], val = v[this.n--]; let i = 1;
    for (;;) { let c = i << 1; if (c > this.n) break; if (c < this.n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; }
    k[i] = key; v[i] = val; return out;
  }
}

// cfg: { nx, ny, x0, y0, HC (px per cell), D: Float32Array (mountain height at the cell centres), outlet: Uint8Array (1 = the water leaves here),
//        fixF / fixW: Float32Array (real river route cells: their floor and half width are given by the route profile, the water of the mountain joins them; floor 0 = not a route cell),
//        base: height of the plain }
export function drainage(cfg) {
  const { nx, ny, D, outlet, fixF, fixW, base } = cfg, N = nx * ny, HCm = cfg.HC * MPP;
  const Df = new Float32Array(N), parent = new Int32Array(N).fill(-2), order = new Int32Array(N);
  const heap = new Heap(N); let cnt = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const o = j * nx + i;
    if (outlet[o] || i === 0 || j === 0 || i === nx - 1 || j === ny - 1) { Df[o] = D[o]; parent[o] = -1; heap.push(D[o], o); }
  }
  while (heap.n) {
    const o = heap.pop(); order[cnt++] = o; const oi = o % nx, oj = (o / nx) | 0;
    for (let k = 0; k < 8; k++) {
      const i = oi + NB[k][0], j = oj + NB[k][1];
      if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
      const q = j * nx + i; if (parent[q] !== -2) continue;
      Df[q] = Math.max(D[q], Df[o] + EPS); parent[q] = o; heap.push(Df[q], q);
    }
  }
  // Closed hollows are BREACHED, not filled: the water of a hollow cuts a notch through its lowest rim (the cells downstream of a pit are lowered so that every cell is at least EPS below
  // every cell that drains into it). A filled hollow would be a flat plateau inside a rim; a breached one is a gorge. V is the surface the streams are cut from.
  const V = Float32Array.from(D);
  for (let k = cnt - 1; k >= 0; k--) { const o = order[k], p = parent[o]; if (p >= 0 && !(fixF[p] > 0) && V[p] > V[o] - EPS) V[p] = Math.max(base - 2, V[o] - EPS); }
  // contributing area (cells), the main child of every cell (the one with the largest area: it carries the width of the river upstream)
  const A = new Float32Array(N).fill(1), main = new Int32Array(N).fill(-1);
  for (let k = cnt - 1; k >= 0; k--) { const o = order[k], p = parent[o]; if (p >= 0) A[p] += A[o]; }
  for (let k = 0; k < cnt; k++) { const o = order[k], p = parent[o]; if (p >= 0 && (main[p] < 0 || A[o] > A[main[p]])) main[p] = o; }
  // streams: floor, half width (parents first, so the floor of the downstream cell is known)
  const chan = new Uint8Array(N), f = new Float32Array(N), w = new Float32Array(N), cut = new Float32Array(N);
  for (let k = 0; k < cnt; k++) {
    const o = order[k], p = parent[o];
    if (p < 0) {
      if (fixF[o] > 0) { f[o] = fixF[o]; w[o] = fixW[o]; chan[o] = 1; cut[o] = 60; }                // a cell of a real river route: its bed is the route profile
      else { f[o] = V[o] <= base + OUT ? base : V[o] - cutOf(AMIN); w[o] = wOf(Math.max(AMIN, A[o])); }   // the plain, or the edge of the belt (high: the stream just leaves the map there)
      continue;
    }
    if (A[o] < (V[o] < base + 300 ? AMIN * 4 : AMIN) || !chan[p] && parent[p] >= 0) continue;   // fewer, bigger streams on the foot slope (parallel D8 lines)                                 // a stream only drains into a stream (or the plain / a river route)
    const oi = o % nx, oj = (o / nx) | 0, pi = p % nx, pj = (p / nx) | 0, len = Math.hypot(oi - pi, oj - pj) * HCm;
    let c = cutOf(A[o]);
    if (main[p] === o && cut[p] > c) c = c + 0.5 * (cut[p] - c);                          // the main stem keeps most of the depth it has downstream
    cut[o] = c;
    f[o] = Math.max(f[p] + SMIN * len, V[o] - c);                                         // never rises downstream
    let ww = wOf(A[o]);
    if (main[p] === o) ww = Math.max(ww, w[p] * 0.9);                                    // a big river is wide for a while upstream of where it was measured
    w[o] = Math.min(ww, 1200); chan[o] = 1;
  }
  return { Df, V, parent, order, cnt, A, f, w, chan, main };
}

// Smooth streams (quadratic B-spline through the link midpoints, so every junction stays connected) cut into short segments; steep reaches get a waterfall.
// Writes into plain arrays. Returns { n, ax, ay, bx, by, fa, fb, wa, wb, sl, falls: [{x, y, drop, f}] }
export function segments(cfg, R) {
  const { nx, ny, x0, y0, HC, base, fixF, rx, ry } = cfg, { parent, f, w, chan, Df } = R, N = nx * ny;
  const pos = (o) => { const i = o % nx, j = (o / nx) | 0, jx = (hash(i, j) - 0.5) * 0.55, jy = (hash(j + 91, i + 17) - 0.5) * 0.55; return [x0 + (i + 0.5 + jx) * HC, y0 + (j + 0.5 + jy) * HC]; };
  const P = new Float64Array(2 * N); for (let o = 0; o < N; o++) if (chan[o] || parent[o] < 0) { if (fixF[o] > 0) { P[2 * o] = rx[o]; P[2 * o + 1] = ry[o]; } else { const q = pos(o); P[2 * o] = q[0]; P[2 * o + 1] = q[1]; } }
  const hasChild = new Uint8Array(N); for (let o = 0; o < N; o++) if (chan[o] && parent[o] >= 0) hasChild[parent[o]] = 1;
  const out = { ax: [], ay: [], bx: [], by: [], fa: [], fb: [], wa: [], wb: [], sl: [], falls: [] };
  const push = (ax, ay, bx, by, fa, fb, wa, wb, sl) => { out.ax.push(ax); out.ay.push(ay); out.bx.push(bx); out.by.push(by); out.fa.push(fa); out.fb.push(fb); out.wa.push(wa); out.wb.push(wb); out.sl.push(sl); };
  const fOf = (o) => (parent[o] < 0 && !(fixF[o] > 0) && f[o] <= base + OUT ? Math.min(f[o], base + 1) : f[o]);
  for (let o = 0; o < N; o++) {
    if (!chan[o]) continue; const p = parent[o]; if (p < 0) continue;
    const q = parent[p];
    const ox = P[2 * o], oy = P[2 * o + 1], px = P[2 * p], py = P[2 * p + 1];
    const m1x = 0.5 * (ox + px), m1y = 0.5 * (oy + py);
    let m2x = px, m2y = py, f2 = fOf(p), w2 = w[p];
    if (q >= 0 && (chan[p] || parent[q] < 0)) { m2x = 0.5 * (px + P[2 * q]); m2y = 0.5 * (py + P[2 * q + 1]); f2 = 0.5 * (f[p] + fOf(q)); w2 = 0.5 * (w[p] + w[q]); }
    // the head of a stream: from its own cell to the first midpoint
    if (!hasChild[o]) {
      const fh = f[o], fm = 0.5 * (f[o] + f[p]);
      push(ox, oy, m1x, m1y, fh, fm, w[o], 0.5 * (w[o] + w[p]), 0.7);
    }
    const f1 = 0.5 * (f[o] + f[p]), w1 = 0.5 * (w[o] + w[p]), drop = f1 - f2;
    // a waterfall where the reach falls fast enough (the floor stays high, then steps down); the step is placed by the cell's own hash so it never moves
    const len = Math.hypot(m2x - m1x, m2y - m1y) * MPP;
    let tF = -1;
    if (drop >= 40 && A_ok(R, o) && hash(o % nx, (o / nx) | 0) < 0.35) tF = 0.25 + 0.5 * hash(o + 7, p + 3);
    const ts = [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1];
    const tw = tF >= 0 ? Math.max(0.012, 22 / Math.max(60, len)) : 0;
    if (tF >= 0) { ts.push(tF - tw, tF + tw); ts.sort((a, b) => a - b); }
    const bez = (t) => { const u = 1 - t; return [u * u * m1x + 2 * u * t * px + t * t * m2x, u * u * m1y + 2 * u * t * py + t * t * m2y]; };
    const step = tF >= 0 ? Math.min(drop * 0.65, 45) : 0, flo = (t) => (tF >= 0 ? f1 - (drop - step) * t - step * sstep(tF - tw, tF + tw, t) : f1 - drop * t);
    let prev = bez(0), pf = flo(0), pw = w1;
    for (let k = 1; k < ts.length; k++) {
      if (ts[k] - ts[k - 1] < 1e-4) continue;
      const t = ts[k], cur = bez(t), cf = flo(t), cw = w1 + (w2 - w1) * t, inFall = tF >= 0 && ts[k - 1] >= tF - tw - 1e-6 && t <= tF + tw + 1e-6;
      push(prev[0], prev[1], cur[0], cur[1], pf, cf, pw, cw, inFall ? 2.6 : 0.7);
      if (inFall && out.falls.length < 4000 && ts[k - 1] < tF - tw + 1e-6) out.falls.push({ x: cur[0], y: cur[1], drop: step, f: cf, A: R.A[o] });
      prev = cur; pf = cf; pw = cw;
    }
  }
  const n = out.ax.length;
  for (const k of ['ax', 'ay', 'bx', 'by', 'fa', 'fb', 'wa', 'wb', 'sl']) out[k] = Float32Array.from(out[k]);
  out.n = n; return out;
}
const A_ok = (R, o) => R.A[o] >= AMIN * 1.5;
