// RIVERS: the named rivers of a state as real, deep, dry channels in the ground (water comes later, as a separate engine, and will fill these).
//   Route: the real centre-line of every river. Baked fallback (Natural Earth for the big five, hand-placed for the rest: bihardata.js); at run time the real routes are fetched from OpenStreetMap
//   (Overpass), kept on the device (IndexedDB) and used instead as soon as they are here.
//   Depth: every river has a width W (active channel at low water) and a depth D (deepest bed below the dry-season water surface). The channel is carved into the one height function
//   (Terrain.h), so what you see, drive on and fall into is the same ground: steep banks, a flat sandy bed that wanders from side to side (thalweg), pools and sand bars,
//   and for the braided rivers (Kosi, Son, Gandak ...) several threads with islands between them. Sand / silt colour and damp bed come through ground().
//   W and D are estimates from the river type (not survey data): the numbers are in bihardata.js and shown in the Bharat panel next to each river.
import { toTile, fromTile } from './geo.js';
import { vnoise } from './regions.js';
import { SI, SN, SMAX, DUMP } from './soilset.js';
import { RIVER_TABLE, BAKED, BIHAR_BBOX, BIHAR_OUTLINE, REACHES } from './bihardata.js';

const Z = 12, MPP = 34.3, CS = 512, LIM = 22000, KC = 256;       // zoom of the pixel grid, ground metres per pixel (Bihar), grid cell (m), only rivers within 22 km of the frame origin are used
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hstr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const SILT = [0.17, 0.14, 0.1], SAND = [0.42, 0.37, 0.28];
const HIMAL = { gandak: 1, kosi: 1, bagmati: 1, kamla: 1, mahananda: 1, ghaghara: 1, burhigandak: 0.6 };     // rivers that come straight down from the Himalaya carry gravel and stones
const WL = 0.4;          // the dry-season water surface lies this share of the bankfull depth D below the bank top (bank height 0.4 D, water 0.6 D at the pools); the water engine reads it

// names the real map uses for each river (lower case)
const ALIAS = {
  burhigandak: ['burhi gandak', 'budhi gandak', 'burhi gandaki', 'sikrahna', 'बूढ़ी गंडक', 'बूढी गंडक', 'बूढ़ी गण्डक'],
  ganga: ['ganga', 'ganges', 'गंगा', 'गङ्गा', 'ganga river'],
  gandak: ['gandak', 'gandaki', 'narayani', 'गंडक', 'गण्डक', 'नारायणी', 'kali gandaki', 'great gandak'],
  kosi: ['kosi', 'koshi', 'sapt kosi', 'saptakoshi', 'sapta koshi', 'कोसी', 'कोशी'],
  ghaghara: ['ghaghara', 'ghagra', 'ghaghra', 'karnali', 'sarayu', 'saryu', 'घाघरा', 'सरयू'],
  son: ['son', 'sone', 'son river', 'सोन', 'शोण'],
  bagmati: ['bagmati', 'बागमती'], kamla: ['kamla', 'kamala', 'kamla balan', 'कमला', 'कमला बलान'], mahananda: ['mahananda', 'महानंदा'],
  punpun: ['punpun', 'punpuna', 'पुनपुन'], falgu: ['falgu', 'phalgu', 'फल्गु', 'niranjana', 'lilajan', 'निरंजना', 'फाल्गु'],
  kiul: ['kiul', 'किउल'], chandan: ['chandan', 'चंदन'], karmanasa: ['karmanasa', 'karmnasa', 'कर्मनाशा'],
};
const BAD = /canal|nahar|नहर|drain|nala|nalla|distributary|branch of/i;
function matchKnown(names) {
  for (const raw of names) {
    if (!raw) continue; const n = String(raw).toLowerCase().replace(/\s+(river|nadi)$/, '').replace(/\s+नदी$/, '').trim();
    if (!n || BAD.test(n)) continue;
    for (const id of Object.keys(ALIAS)) for (const a of ALIAS[id]) if (n === a || (a.length > 5 && n.includes(a) && !(id === 'gandak' && n.includes('burhi')))) return id;
  }
  return null;
}
// ---- width / depth along a river: anchors (bihardata REACHES) become points on the map via the baked route, then every vertex of ANY route (baked or real) takes the blend of its two nearest anchors
const ANCH = new Map();
function anchorsFor(id) {
  if (ANCH.has(id)) return ANCH.get(id);
  const spec = REACHES[id], b = BAKED[id], out = [];
  if (spec && b) for (const [axis, val, W, D] of spec.reach) {
    const k = axis === 'lat' ? 0 : 1; let hit = null;
    for (const ln of b.lines) {
      for (let i = 1; i < ln.length && !hit; i++) {
        const a = ln[i - 1], c = ln[i];
        if ((a[k] - val) * (c[k] - val) <= 0 && a[k] !== c[k]) { const f = (val - a[k]) / (c[k] - a[k]); hit = [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f]; }
      }
      if (hit) break;
    }
    if (hit) { const t = toTile(hit[0], hit[1], Z); out.push({ x: t[0] * 256, y: t[1] * 256, W, D }); }
  }
  ANCH.set(id, out); return out;
}
function reachAt(anch, x, y, W0, D0, out) {
  const n = anch.length;
  if (n === 0) { out[0] = W0; out[1] = D0; return; }
  if (n === 1) { out[0] = anch[0].W; out[1] = anch[0].D; return; }
  let bi = 0, bt = 0, bd = 1e30;
  for (let i = 0; i < n - 1; i++) {
    const a = anch[i], c = anch[i + 1], dx = c.x - a.x, dy = c.y - a.y; let t = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - (a.x + dx * t), ey = y - (a.y + dy * t), d = ex * ex + ey * ey; if (d < bd) { bd = d; bi = i; bt = t; }
  }
  const a = anch[bi], c = anch[bi + 1];
  out[0] = Math.exp(Math.log(a.W) + (Math.log(c.W) - Math.log(a.W)) * bt); out[1] = a.D + (c.D - a.D) * bt;
}
function blur(a, r) {   // box filter along the river (twice): no jump where the nearest anchor segment changes
  const n = a.length, t = new Float32Array(n);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) { s += a[j]; c++; } t[i] = s / c; }
    a.set(t);
  }
}
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, '-').replace(/^-|-$/g, '');

// ---- polyline helpers on flat [x, y, x, y ...] arrays (global pixel coordinates)
function chaikin(p) {
  const n = p.length / 2; if (n < 3) return p;
  const o = [p[0], p[1]];
  for (let i = 0; i < n - 1; i++) {
    const ax = p[2 * i], ay = p[2 * i + 1], bx = p[2 * i + 2], by = p[2 * i + 3];
    o.push(0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by, 0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by);
  }
  o.push(p[2 * n - 2], p[2 * n - 1]); return o;
}
function densify(p, maxD) {
  const o = [p[0], p[1]];
  for (let i = 1; i < p.length / 2; i++) {
    const ax = p[2 * i - 2], ay = p[2 * i - 1], bx = p[2 * i], by = p[2 * i + 1], d = Math.hypot(bx - ax, by - ay), k = Math.max(1, Math.ceil(d / maxD));
    for (let q = 1; q <= k; q++) o.push(ax + (bx - ax) * q / k, ay + (by - ay) * q / k);
  }
  return o;
}
function simplify(p, tol) {   // Douglas-Peucker, iterative
  const n = p.length / 2; if (n < 3) return p;
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let dm = 0, im = -1;
    const ax = p[2 * a], ay = p[2 * a + 1], dx = p[2 * b] - ax, dy = p[2 * b + 1] - ay, L = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const px = p[2 * i] - ax, py = p[2 * i + 1] - ay; let t = L ? (px * dx + py * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(px - t * dx, py - t * dy); if (d > dm) { dm = d; im = i; }
    }
    if (dm > tol && im > 0) { keep[im] = 1; st.push([a, im], [im, b]); }
  }
  const o = []; for (let i = 0; i < n; i++) if (keep[i]) o.push(p[2 * i], p[2 * i + 1]); return o;
}
// ways that share end points become one line (OpenStreetMap splits a river into many ways, all drawn downstream)
function stitch(ways) {
  const key = (p) => p[0].toFixed(5) + ',' + p[1].toFixed(5), byStart = new Map(), ends = new Set();
  ways.forEach((w, i) => { const k = key(w[0]); if (!byStart.has(k)) byStart.set(k, i); ends.add(key(w[w.length - 1])); });
  const used = new Set(), out = [];
  const run = (i0) => {
    let line = ways[i0].slice(), i = i0; used.add(i);
    for (let g = 0; g < ways.length; g++) { const nx = byStart.get(key(line[line.length - 1])); if (nx === undefined || used.has(nx)) break; used.add(nx); line = line.concat(ways[nx].slice(1)); i = nx; }
    out.push(line);
  };
  ways.forEach((w, i) => { if (!used.has(i) && !ends.has(key(w[0]))) run(i); });
  ways.forEach((w, i) => { if (!used.has(i)) run(i); });
  return out;
}

// ---- IndexedDB cache of the fetched routes (best effort)
const DB = 'crashyard-rivers', KEY = 'bihar-osm-v1';
function idb() { return new Promise((res, rej) => { try { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); } catch (e) { rej(e); } }); }
async function idbGet(k) { try { const d = await idb(); return await new Promise((res) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); } catch (e) { return null; } }
async function idbSet(k, v) { try { const d = await idb(); await new Promise((res) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => res(); }); } catch (e) { /* no cache */ } }

const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const QUERY = () => { const b = `${BIHAR_BBOX[0]},${BIHAR_BBOX[1]},${BIHAR_BBOX[2]},${BIHAR_BBOX[3]}`; return `[out:json][timeout:90];(way["waterway"="river"]["name"](${b});way["waterway"="river"]["name:en"](${b}););out geom;`; };

export function inBihar(lat, lon) {
  const P = BIHAR_OUTLINE; let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    if ((P[i][0] > lat) !== (P[j][0] > lat) && lon < (P[j][1] - P[i][1]) * (lat - P[i][0]) / (P[j][0] - P[i][0]) + P[i][1]) c = !c;
  }
  return c;
}

export class Rivers {
  constructor(T) {
    this.T = T; this.rivers = []; this.on = false; this.source = 'none'; this.status = 'not loaded'; this.onChange = null;
    this.grid = new Map(); this.nSeg = 0; this.cells = 0;
    this.tone = 1; this._c = { x: NaN, z: NaN, depth: 0, k: 0, belt: 0, ri: -1, a: 9, dr: 0, W: 0, D: 0, bk: 0 };
    this._bd = new Float64Array(0); this._bs = new Int32Array(0); this._bt = new Float64Array(0); this._tt = new Int32Array(0);
    this.useBaked();
  }
  // ---------------------------------------------------------------- data
  _make(meta, lines, q, smooth) {
    const W = meta.W, spec = REACHES[meta.id] || {}, anch = anchorsFor(meta.id), tmp = [0, 0];
    const rv = { id: meta.id, name: meta.name, hi: meta.hi || '', W, D: meta.D, braid: meta.braid || 0, sand: meta.sand === undefined ? 0.4 : meta.sand, source: meta.source || '', route: meta.route || '', q, parts: [], len: 0, ph: hstr(meta.id) * 6.283,
      bar: spec.bar || 0, basis: anch.length > 1 ? spec.basis || 'estimated' : 'estimated', facts: spec.facts || '', Wmin: 1e9, Wmax: 0, Dmax: 0 };
    for (const ln of lines) {
      let p = []; for (const [la, lo] of ln) { const t = toTile(la, lo, Z); p.push(t[0] * 256, t[1] * 256); }
      if (p.length < 4) continue;
      if (smooth) { p = chaikin(chaikin(p)); }
      p = densify(p, 300 / MPP);
      const n = p.length / 2, cum = new Float64Array(n);
      for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]) * MPP;
      rv.parts.push({ p: Float64Array.from(p), cum }); rv.len += cum[n - 1] / 1000;
    }
    this._reach(rv, anch, tmp);
    return rv;
  }
  // width and depth at every vertex of every part (anchors, or the river's own constants)
  _reach(rv, anch, tmp) {
    rv.Wmin = 1e9; rv.Wmax = 0; rv.Dmax = 0; let sw = 0, sn = 0;
    for (const pt of rv.parts) {
      const n = pt.p.length / 2; pt.W = new Float32Array(n); pt.D = new Float32Array(n);
      for (let i = 0; i < n; i++) { reachAt(anch, pt.p[2 * i], pt.p[2 * i + 1], rv.W, rv.D, tmp); pt.W[i] = Math.log(tmp[0]); pt.D[i] = tmp[1]; }
      if (anch.length > 1) { blur(pt.W, 10); blur(pt.D, 10); }
      for (let i = 0; i < n; i++) { pt.W[i] = Math.exp(pt.W[i]); if (pt.W[i] < rv.Wmin) rv.Wmin = pt.W[i]; if (pt.W[i] > rv.Wmax) rv.Wmax = pt.W[i]; if (pt.D[i] > rv.Dmax) rv.Dmax = pt.D[i]; sw += pt.W[i]; sn++; }
    }
    if (sn) rv.W = sw / sn; else { rv.Wmin = rv.Wmax = rv.W; rv.Dmax = rv.D; }
    // the river's overall flow direction (first to last anchor, or the two ends of the route): bars and threads are stretched along it, so islands are long and thin like real chars, not round blobs
    let ax, ay, bx, by;
    if (anch.length > 1) { ax = anch[0].x; ay = anch[0].y; bx = anch[anch.length - 1].x; by = anch[anch.length - 1].y; }
    else { const p0 = rv.parts[0], p1 = rv.parts[rv.parts.length - 1]; if (p0 && p1) { ax = p0.p[0]; ay = p0.p[1]; bx = p1.p[p1.p.length - 2]; by = p1.p[p1.p.length - 1]; } }
    const ang = ax === undefined ? 0 : Math.atan2(by - ay, bx - ax); rv.cs = Math.cos(ang); rv.sn = Math.sin(ang);
  }
  useBaked() {
    const list = [];
    for (const m of RIVER_TABLE) { const b = BAKED[m.id]; if (b) list.push(this._make(m, b.lines, b.q, true)); }
    this._set(list, 'baked', 'Baked routes (Natural Earth for the big rivers, hand placed for the rest): approximate until the real routes arrive');
  }
  _set(list, source, status) {
    this.rivers = list; this.source = source; this.status = status;
    const n = list.length; this._bd = new Float64Array(n); this._bs = new Int32Array(n).fill(-1); this._bt = new Float64Array(n); this._tt = new Int32Array(n);
    this.rebuild(); if (this.onChange) this.onChange(this);
  }
  // OSM ways (compact: {n, h, g: [lat, lon, lat, lon ...]}) -> rivers. Known rivers get their table values, other named rivers a size from their length.
  fromWays(ways) {
    const groups = new Map();
    for (const w of ways) {
      if (!w.g || w.g.length < 4) continue;
      const id = matchKnown([w.e, w.n, w.h]); if (!id && (!w.n && !w.e || BAD.test(w.n || w.e || ''))) continue;
      const key = id || 'osm:' + slug(w.e || w.n); let gr = groups.get(key);
      if (!gr) { gr = { id, name: w.e || w.n, hi: w.h || '', ways: [] }; groups.set(key, gr); }
      const poly = []; for (let i = 0; i < w.g.length; i += 2) poly.push([w.g[i], w.g[i + 1]]);
      gr.ways.push(poly);
    }
    const list = [], seen = new Set();
    for (const [key, gr] of groups) {
      const lines = stitch(gr.ways);
      let meta;
      if (gr.id) { meta = RIVER_TABLE.find((m) => m.id === gr.id); seen.add(gr.id); }
      else {
        let L = 0; for (const ln of lines) for (let i = 1; i < ln.length; i++) L += Math.hypot((ln[i][0] - ln[i - 1][0]) * 111, (ln[i][1] - ln[i - 1][1]) * 100);
        if (L < 5) continue;
        meta = { id: key, name: gr.name, hi: gr.hi, W: L > 100 ? 70 : L > 40 ? 45 : 30, D: L > 100 ? 4.5 : L > 40 ? 3.5 : 3, braid: 0, sand: 0.4, source: '', route: 'Named on the map (OpenStreetMap); size estimated from its length' };
      }
      const r = this._make(meta, lines, 3, false);
      for (const pt of r.parts) { const s = simplify(Array.from(pt.p), 0.3); const n = s.length / 2, cum = new Float64Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(s[2 * i] - s[2 * i - 2], s[2 * i + 1] - s[2 * i - 1]) * MPP; pt.p = Float64Array.from(densify(s, 300 / MPP)); const m2 = pt.p.length / 2, c2 = new Float64Array(m2); for (let i = 1; i < m2; i++) c2[i] = c2[i - 1] + Math.hypot(pt.p[2 * i] - pt.p[2 * i - 2], pt.p[2 * i + 1] - pt.p[2 * i - 1]) * MPP; pt.cum = c2; }
      this._reach(r, anchorsFor(meta.id), [0, 0]);
      list.push(r);
    }
    // a known river the real data does not have (not mapped as a way here): keep its baked route
    for (const m of RIVER_TABLE) if (!seen.has(m.id) && BAKED[m.id]) list.push(this._make(m, BAKED[m.id].lines, BAKED[m.id].q, true));
    return list;
  }
  applyWays(ways, source) {
    const list = this.fromWays(ways);
    if (!list.length) return false;
    const real = list.filter((r) => r.q === 3).length;
    this._set(list, source, `Real routes from OpenStreetMap (${source === 'osm-cache' ? 'kept on this device' : 'just fetched'}): ${real} rivers`);
    return true;
  }
  async fetchWays(timeoutMs = 30000) {
    const body = 'data=' + encodeURIComponent(QUERY());
    for (const url of MIRRORS) {
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), timeoutMs);
        const res = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
        if (!res.ok) { clearTimeout(to); continue; }
        const j = await res.json(); clearTimeout(to);
        if (j && j.elements && j.elements.length) {
          const ways = [];
          for (const el of j.elements) { if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue; const g = []; for (const q of el.geometry) g.push(Math.round(q.lat * 1e5) / 1e5, Math.round(q.lon * 1e5) / 1e5); const t = el.tags || {}; ways.push({ n: t.name || '', e: t['name:en'] || '', h: t['name:hi'] || '', g }); }
          return ways;
        }
      } catch (e) { /* next mirror */ }
    }
    return null;
  }
  // cache first (instant), else the network. resolves true when real routes are in use
  async loadReal(timeoutMs = 30000) {
    this.status = 'Fetching the real river routes ...';
    const c = await idbGet(KEY);
    if (c && c.ways && c.ways.length && Date.now() - c.t < 60 * 864e5) { if (this.applyWays(c.ways, 'osm-cache')) return true; }
    const ways = await this.fetchWays(timeoutMs);
    if (!ways) { this.status = 'Could not reach the map server: baked routes in use (approximate). It will try again next time.'; return false; }
    const ok = this.applyWays(ways, 'osm');
    if (ok) idbSet(KEY, { t: Date.now(), ways });
    return ok;
  }
  // ---------------------------------------------------------------- the frame: segments in local metres + a grid (rebuilt whenever the frame changes)
  rebuild() {
    const T = this.T; this.grid = new Map(); this.nSeg = 0; this.on = false; this._c.x = NaN;
    if (!T || !T.frame) return;
    const gx0 = T.gx0, gy0 = T.gy0, sx = T.sx, sz = T.sz;
    this.ox = gx0 * MPP; this.oz = gy0 * MPP; this.kx = MPP / sx; this.kz = MPP / sz;     // noise is read in absolute (frame independent) coordinates: the bed never changes when the world is re-centred
    let cnt = 0;
    for (const rv of this.rivers) for (const pt of rv.parts) cnt += pt.p.length / 2;
    const SX0 = new Float32Array(cnt), SZ0 = new Float32Array(cnt), SX1 = new Float32Array(cnt), SZ1 = new Float32Array(cnt), RIV = new Int16Array(cnt), CUM = new Float32Array(cnt), LN = new Float32Array(cnt), W0 = new Float32Array(cnt), W1 = new Float32Array(cnt), D0 = new Float32Array(cnt), D1 = new Float32Array(cnt);
    let k = 0; const grid = this.grid;
    this.rivers.forEach((rv, ri) => {
      for (const pt of rv.parts) {
        const p = pt.p, n = p.length / 2;
        let x0 = (p[0] - gx0) * sx, z0 = (p[1] - gy0) * sz;
        for (let i = 1; i < n; i++) {
          const x1 = (p[2 * i] - gx0) * sx, z1 = (p[2 * i + 1] - gy0) * sz;
          if (!((x0 < -LIM && x1 < -LIM) || (x0 > LIM && x1 > LIM) || (z0 < -LIM && z1 < -LIM) || (z0 > LIM && z1 > LIM))) {
            SX0[k] = x0; SZ0[k] = z0; SX1[k] = x1; SZ1[k] = z1; RIV[k] = ri; CUM[k] = pt.cum[i - 1]; LN[k] = pt.cum[i] - pt.cum[i - 1]; W0[k] = pt.W[i - 1]; W1[k] = pt.W[i]; D0[k] = pt.D[i - 1]; D1[k] = pt.D[i];
            const R = Math.max(W0[k], W1[k]) + 30, ca = Math.floor((Math.min(x0, x1) - R) / CS), cb = Math.floor((Math.max(x0, x1) + R) / CS), da = Math.floor((Math.min(z0, z1) - R) / CS), db = Math.floor((Math.max(z0, z1) + R) / CS);
            for (let cj = da; cj <= db; cj++) for (let ci = ca; ci <= cb; ci++) { const key = (ci + 2048) * 4096 + cj + 2048; let l = grid.get(key); if (!l) grid.set(key, l = []); l.push(k); }
            k++;
          }
          x0 = x1; z0 = z1;
        }
      }
    });
    this.S = { SX0, SZ0, SX1, SZ1, RIV, CUM, LN, W0, W1, D0, D1 }; this.nSeg = k; this.cells = grid.size; this.on = k > 0;
    this._khadar(k);
  }
  // KHADAR: how near the ground is to a big river (0 .. 1), on a coarse 256 m grid. Every river has a flood-plain reach (about half a kilometre plus its own width, up to 5 km for the Ganga); inside it the plain is young pale
  // river silt (khadar), outside it the older brown bhangar. The grid holds "reach minus distance" (max over the rivers) and is filled by a two-pass chamfer sweep: cheap, and it only runs when the frame changes.
  _khadar(nSeg) {
    const n = Math.ceil(2 * LIM / KC), K = new Float32Array(n * n).fill(-1e9), S = this.S;
    for (let s = 0; s < nSeg; s++) {
      const x0 = S.SX0[s], z0 = S.SZ0[s], x1 = S.SX1[s], z1 = S.SZ1[s], R = clamp(500 + 0.9 * Math.max(S.W0[s], S.W1[s]), 500, 5200), len = Math.hypot(x1 - x0, z1 - z0), st = Math.max(1, Math.ceil(len / (KC * 0.5)));
      for (let q = 0; q <= st; q++) {
        const ci = Math.floor((x0 + (x1 - x0) * q / st + LIM) / KC), cj = Math.floor((z0 + (z1 - z0) * q / st + LIM) / KC);
        if (ci >= 0 && ci < n && cj >= 0 && cj < n && K[cj * n + ci] < R) K[cj * n + ci] = R;
      }
    }
    const D1 = KC, D2 = KC * 1.4142;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = j * n + i; let v = K[o];
      if (i > 0 && K[o - 1] - D1 > v) v = K[o - 1] - D1;
      if (j > 0) { if (K[o - n] - D1 > v) v = K[o - n] - D1; if (i > 0 && K[o - n - 1] - D2 > v) v = K[o - n - 1] - D2; if (i < n - 1 && K[o - n + 1] - D2 > v) v = K[o - n + 1] - D2; }
      K[o] = v;
    }
    for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) {
      const o = j * n + i; let v = K[o];
      if (i < n - 1 && K[o + 1] - D1 > v) v = K[o + 1] - D1;
      if (j < n - 1) { if (K[o + n] - D1 > v) v = K[o + n] - D1; if (i < n - 1 && K[o + n + 1] - D2 > v) v = K[o + n + 1] - D2; if (i > 0 && K[o + n - 1] - D2 > v) v = K[o + n - 1] - D2; }
      K[o] = v;
    }
    this.KH = K; this.KN = n;
  }
  // 0 .. 1: young river alluvium (khadar) share of the plain here. Without rivers (or outside the grid) a middling 0.4: neither.
  khadar(x, z) {
    const K = this.KH; if (!K || !this.on) return 0.4;
    const n = this.KN, u = (x + LIM) / KC - 0.5, v = (z + LIM) / KC - 0.5, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return 0.4;
    const fu = u - i, fv = v - j, o = j * n + i, a = K[o], b = K[o + 1], c = K[o + n], d = K[o + n + 1];
    return clamp(((a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv) / 800, 0, 1);
  }
  // ---------------------------------------------------------------- the channel at a point of the frame: {depth (m below the surface), k (sand / bed colour weight), ri (river index), a (|distance from the thalweg| / half width), dr (depth / D)}
  eval(x, z) {
    const c = this._c;
    if (x === c.x && z === c.z) return c;
    c.x = x; c.z = z; c.depth = 0; c.k = 0; c.belt = 0; c.ri = -1; c.a = 9; c.dr = 0; c.W = 0; c.D = 0; c.bk = 0;
    if (!this.on) return c;
    const list = this.grid.get((Math.floor(x / CS) + 2048) * 4096 + Math.floor(z / CS) + 2048);
    if (!list) return c;
    const S = this.S, SX0 = S.SX0, SZ0 = S.SZ0, SX1 = S.SX1, SZ1 = S.SZ1, RIV = S.RIV, bd = this._bd, bs = this._bs, bt = this._bt, tt = this._tt;
    let nt = 0;
    for (let q = 0, n = list.length; q < n; q++) {
      const s = list[q], x0 = SX0[s], z0 = SZ0[s], dx = SX1[s] - x0, dz = SZ1[s] - z0, px = x - x0, pz = z - z0;
      let t = (px * dx + pz * dz) / (dx * dx + dz * dz || 1); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - t * dx, ez = pz - t * dz, d2 = ex * ex + ez * ez, r = RIV[s];
      if (bs[r] < 0) { bs[r] = s; bd[r] = d2; bt[r] = t; tt[nt++] = r; }
      else if (d2 < bd[r]) { bd[r] = d2; bs[r] = s; bt[r] = t; }
    }
    const X = this.ox + x * this.kx, Zc = this.oz + z * this.kz, W0 = S.W0, W1 = S.W1, D0 = S.D0, D1 = S.D1;
    let bestNet = 0, bestK = 0, bestBelt = 0, bestKey = 0, bestRi = -1, bestA = 9, bestDr = 0, bestW = 0, bestD = 0, bestBk = 0;
    for (let q = 0; q < nt; q++) {
      const r = tt[q], s = bs[r], t = bt[r]; bs[r] = -1;
      const rv = this.rivers[r], d = Math.sqrt(bd[r]);
      const W = W0[s] + (W1[s] - W0[s]) * t, Dl = D0[s] + (D1[s] - D0[s]) * t;       // width and depth of the river HERE (they change along its course)
      if (d > W + 30) continue;
      const ua = X * rv.cs + Zc * rv.sn, va = -X * rv.sn + Zc * rv.cs;          // along / across the river's overall direction (a fixed rotation per river: continuous)
      const hw = W / 2, ph = rv.ph, Wn = rv.W;       // noise scales use the river's MEAN width: a scale that changed with the local width would shift the noise (X is ~1e7 m) and tear the ground
      // The channel depends ONLY on the distance to the river line (continuous everywhere, whichever segment is nearest): no side / chainage terms, because those jump where two segments meet
      // (the inside of a bend, a long straight segment) and cut vertical walls into the ground. The deepest line still wanders from bank to bank, through a smooth low-frequency noise.
      // W and Dl vary slowly and smoothly along the river (blurred over about 6 km), so they do not break that.
      let a = (d - 0.22 * hw * vnoise(X / (Wn * 3 + 150) + ph, Zc / (Wn * 3 + 150) + 2.7)) / hw;
      a += 0.07 * vnoise(X / (Wn * 0.5 + 6) + ph, Zc / (Wn * 0.5 + 6));                              // ragged banks
      // THE CROSS-SECTION: a real river is a trough, not a dimple. The banks fall steeply (about 1 : 2.5) over a few metres to the bed; the bed is deepest along the thalweg (the wandering line a = 0)
      // and shallower toward the banks; pools and shoals vary it along the river. Wide rivers are therefore deepest in the middle, narrow ones deep bank to bank.
      const e = (1 - a) * hw;                                                                      // metres inside the bank edge (negative outside)
      const o = -e;                                                                                // metres outside the bank edge
      const run = Math.min(clamp(Dl * 2.5, 6, 70), hw * 0.7);                                      // horizontal run of the bank slope
      const bank = e <= 0 ? 0 : e >= run ? 1 : sstep(0, run, e);
      const k = 1 - sstep(-4, 8, o);                                                               // the bed colour stops at the bank (metres, not a share of the width: a 6 km river does not paint its whole plain)
      const bw = Math.max(30, 20 + 0.012 * W);                                                     // the strip of river silt / natural levee beside the bank: 30 .. 100 m whatever the river's width
      const belt = 1 - sstep(0, bw, o);
      if (belt <= 0) continue;
      let net = 0, dr = 0;
      if (bank > 0) {
        const ac = a < 0 ? 0 : a > 1 ? 1 : a;
        const cross = 1 - 0.32 * ac * ac;                                                          // thalweg deepest, edges shallower
        const pool = 0.5 + 0.5 * vnoise(ua / (Wn * 0.9 + 14) / 2 + ph, va / (Wn * 0.9 + 14));       // pools and shoals along the bed
        let f = (0.55 + 0.45 * pool) * cross;
        if (rv.braid > 0) { const thr = sstep(0.25, 0.75, 1 - Math.abs(vnoise(ua / (Wn * 0.3 + 8) / 3.5 + ph * 2, va / (Wn * 0.3 + 8) - ph))); f *= 1 - rv.braid + rv.braid * (0.2 + 0.8 * thr); }   // threads and islands
        // sand bars (chars): in the wide sand-bed rivers some of the bed stands above the dry-season water (WL below the bank top), but never the banks
        const bm = rv.bar > 0 && W > 300 ? sstep(0.56, 0.74, vnoise(ua / (Wn * 0.4 + 25) / 3 + ph * 3 + 9, va / (Wn * 0.4 + 25) - 5)) * (1 - sstep(0.55, 0.95, a)) : 0;
        dr = bank * f * (1 - bm); net = Dl * dr + Math.max(0, Dl * WL - rv.bar) * bm * bank;
      } else if (o < 90) {
        // the natural levee: the bank top stands a little above the plain behind it (silt dropped by the floods), a metre or so
        const lw = bw * 0.8, lv = clamp(0.07 * Dl, 0.3, 1.2) * sstep(0, lw * 0.25, o) * (1 - sstep(lw * 0.25, lw, o));
        net = -lv;
      }
      const key = k > 0 ? k : belt * 0.5;
      if (key > bestKey) { bestKey = key; bestRi = r; bestA = a; bestW = W; bestD = Dl; }
      if (Math.abs(net) > Math.abs(bestNet)) { bestNet = net; bestDr = dr; bestBk = bank; }
      if (k > bestK) bestK = k; if (belt > bestBelt) bestBelt = belt;
    }
    c.depth = bestNet; c.k = bestK; c.belt = bestBelt; c.ri = bestRi; c.a = bestA; c.dr = bestDr; c.W = bestW; c.D = bestD; c.bk = bestBk;
    return c;
  }
  depth(x, z) { return this.on ? this.eval(x, z).depth : 0; }
  // THE GROUND OF A CHANNEL, as Gemini's soils. Writes the soil weights of the river (sum = how much of the ground the river decides) into W, the moisture the bed has into out[3], and bare / not hard into out[4], out[5].
  //   Across the channel: the cut BANK FACE (river_bank) on the slope; on the bed by height above the dry-season water: dry sand on the bars and high bed, damp sand on the margin of the water, below the waterline wet silt mud
  //   (silty rivers) or pebble-sand bed (sandy rivers; stones and gravel in patches, more in the rivers that come down from the Himalaya), flood mud (drying) on the dry bed of silty rivers, and flood silt on the strip beside the bank.
  //   Returns the share of the ground that is river (0 = none: leave the land alone) and sets this.tone (a large-scale colour variation, as the land has).
  ground(x, z, out, W, wet = 0) {
    this.tone = 1;
    if (!this.on) return 0;
    const c = this.eval(x, z); if (c.belt < 0.01) return 0;
    const rv = this.rivers[c.ri], X = this.ox + x * this.kx, Zc = this.oz + z * this.kz, s = rv.sand;
    this.tone = 0.92 + 0.1 * vnoise(X * 0.6 + 3, Zc * 0.6 - 4) + 0.06 * vnoise(X * 0.07, Zc * 0.07);
    const kIn = c.k, strip = (c.belt - c.k > 0 ? c.belt - c.k : 0) * (0.3 + 0.55 * (1 - s * 0.5)) * clamp(c.W / 300, 0.35, 1);
    const cr = Math.min(1, kIn + strip); if (cr < 0.004) return 0;
    const wr = this._wr || (this._wr = new Float32Array(SMAX + 1)); wr.fill(0);
    const iRB = SI.river_bank ?? DUMP, iDS = SI.dry_sand ?? DUMP, iPB = SI.pebble_bed ?? DUMP, iFM = SI.flood_mud ?? DUMP, iDM = SI.damp_sand ?? DUMP, iWM = SI.waterline_mud ?? DUMP, iKH = SI.khadar ?? DUMP;   // a name the installed soil set lacks = the dump slot
    let raw = 0;
    if (kIn > 0.004) {
      const rel = c.D > 0 ? Math.max(0, c.depth) / (c.D * WL) : 0;                                        // 1 = the dry-season water surface; below 1 the bed is dry, above 1 it is under water
      const face = clamp(4 * c.bk * (1 - c.bk) * 1.35, 0, 1), bed = 1 - face;
      const wf = sstep(0.1, 0.4, wet);                                                                    // damp and under-water soils only when the ground really is wet; a dry year leaves a dry bed
      const under = sstep(0.95, 1.3, rel), wSub = under * wf, wDamp = sstep(0.5, 0.85, rel) * (1 - under) * wf, wDry = 1 - wSub - wDamp;
      const gp = 0.5 + 0.5 * vnoise(X * 0.045 + 5, Zc * 0.045 - 1), G = clamp((HIMAL[rv.id] ? 0.75 : rv.id === 'son' ? 0.45 : 0.22) + 0.35 * (vnoise(X * 0.004, Zc * 0.004) - 0.1), 0, 1) * sstep(0.42, 0.68, gp);
      wr[iRB] += kIn * face;
      wr[iDS] += kIn * bed * wDry * s * (1 - 0.6 * G);
      wr[iPB] += kIn * bed * (wDry * s * 0.6 * G + wDamp * s * G * 0.8 + wSub * s * G);
      wr[iFM] += kIn * bed * wDry * (1 - s);
      wr[iDM] += kIn * bed * (wDamp * s * (1 - 0.8 * G) + wSub * s * (1 - G) * 0.6);
      wr[iWM] += kIn * bed * (wDamp * (1 - s) + wSub * (1 - s) + wSub * s * (1 - G) * 0.4);
    }
    if (strip > 0.004) { wr[iFM] += strip * 0.8; wr[iKH] += strip * 0.2; }
    if (kIn > 0.3) { out[4] = 0; out[5] = 0; }                                                          // the bed is bare, never grass or crop, never rock (also when the installed soil set has none of the river soils)
    for (let i = 0; i < SN; i++) raw += wr[i];
    if (raw < 1e-5) return kIn > 0.3 ? cr : 0;
    const k = cr / raw;
    for (let i = 0; i < SN; i++) W[i] = W[i] * (1 - cr) + wr[i] * k;
    return cr;
  }
  // what a point is in terms of rivers (HUD): { name, hi, depth, dist, inChannel, W, D } or null
  at(x, z) {
    const c = this.eval(x, z); if (c.ri < 0 || c.k < 0.05) return null;
    const rv = this.rivers[c.ri];
    return { id: rv.id, name: rv.name, hi: rv.hi, depth: c.depth, dr: c.dr, a: c.a, inChannel: c.a < 1.0, W: c.W, D: c.D, wl: c.D * WL, q: rv.q };
  }
  // ---------------------------------------------------------------- UI helpers
  waterLevel(x, z) { const c = this.eval(x, z); return c.ri >= 0 && c.k > 0.05 ? c.D * WL : 0; }      // the dry-season water surface, metres BELOW the bank top (what the water engine will fill to); 0 outside a channel
  list() { return this.rivers.map((r) => ({ id: r.id, name: r.name, hi: r.hi, W: r.W, Wmin: r.Wmin, Wmax: r.Wmax, D: r.Dmax || r.D, braid: r.braid, bar: r.bar, basis: r.basis, facts: r.facts, len: r.len, q: r.q, source: r.source, route: r.route })).sort((a, b) => b.len - a.len); }
  // a place on the river to stand at (developer inspection): the vertex of its longest part that lies inside the state, nearest the middle of those
  stand(id) {
    const r = this.rivers.find((q) => q.id === id); if (!r) return null;
    let best = null;
    for (const pt of r.parts) {
      const n = pt.p.length / 2, inside = [];
      for (let i = 0; i < n; i += 2) { const g = fromTile(pt.p[2 * i] / 256, pt.p[2 * i + 1] / 256, Z); if (inBihar(g[0], g[1])) inside.push(g); }
      if (inside.length && (!best || inside.length > best.length)) best = inside;
    }
    if (!best) return null;
    const m = best[Math.floor(best.length / 2)]; return { lat: m[0], lon: m[1] };
  }
  // all the routes as lines of [lat, lon] (the 2D map draws these)
  lines() {
    const out = [];
    for (const r of this.rivers) for (const pt of r.parts) {
      const n = pt.p.length / 2, l = [], w = [], add = (i) => { l.push(fromTile(pt.p[2 * i] / 256, pt.p[2 * i + 1] / 256, Z)); w.push(pt.W && pt.W.length === n ? pt.W[i] : r.W); };
      for (let i = 0; i < n; i += 3) add(i); add(n - 1); out.push({ id: r.id, name: r.name, hi: r.hi, W: r.W, l, w });       // w: the bed's width at every point, metres
    }
    return out;
  }
}
