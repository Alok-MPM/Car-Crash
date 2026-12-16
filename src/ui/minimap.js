// MINIMAP: a small north-up relief map in the corner of the screen so the player always knows WHERE they are and WHICH WAY the car (or the walker) is pointing.
//   - the relief is drawn from real elevation (Terrarium tiles, its own small loaders, the terrain's loader is never touched), hill-shaded, in the same natural colours as the Bihar map;
//   - the Bihar border is our own outline (bihardata.js), the rivers are the baked / OpenStreetMap routes (lines only: no water is drawn anywhere), a few towns as labelled dots;
//   - the arrow shows the heading, the number top left is the compass bearing (008° N), N↑ is north, the tag bottom left is how wide the map is; tap the map = next zoom (2 km, 10 km, 45 km, all Bihar);
//   - MAP opens the big Bihar map sheet. Relief work is spread over frames (about 3 ms a frame at most), the drawing is 15 times a second.
import { Dem } from '../engines/bharat/dem.js';
import { BIHAR_OUTLINE, BIHAR_BBOX } from '../engines/bharat/bihardata.js';
import { toTile } from '../engines/bharat/geo.js';
import { BiharMap, tint } from './biharmap.js';
import { ZONE } from '../engines/bharat/routes.js';

const D2R = Math.PI / 180, MN = 110900;                 // metres per degree of latitude (about 26 N)
const ZOOMS = [2, 10, 45, 0];                           // kilometres across the map; 0 = the whole of Bihar
const R = 192;                                          // relief window resolution; the window is 1.6 x the view so the map can slide before it has to be redrawn
const [S0, W0, N0, E0] = BIHAR_BBOX;
const CLAT = (S0 + N0) / 2, CLON = (W0 + E0) / 2;
// towns (approximate district headquarters), for the labels and the "near ..." line
const PL = [
  ['Patna', 25.5941, 85.1376], ['Muzaffarpur', 26.1209, 85.3647], ['Gaya', 24.7955, 85.0002], ['Bodh Gaya', 24.6961, 84.9869], ['Bhagalpur', 25.2425, 86.9842],
  ['Darbhanga', 26.1542, 85.8918], ['Purnia', 25.7771, 87.4753], ['Munger', 25.3708, 86.4734], ['Kishanganj', 26.1, 87.95], ['Raxaul', 26.9837, 84.8504],
  ['Valmiki Nagar', 27.43, 84.0], ['Sasaram', 24.95, 84.03], ['Hajipur', 25.685, 85.209], ['Rajgir', 25.027, 85.421], ['Bhabua (Kaimur)', 25.045, 83.612],
  ['Buxar', 25.5647, 83.9778], ['Arrah', 25.556, 84.66], ['Chhapra', 25.78, 84.75], ['Siwan', 26.22, 84.36], ['Gopalganj', 26.47, 84.44],
  ['Motihari', 26.65, 84.92], ['Bettiah', 26.8, 84.5], ['Sitamarhi', 26.59, 85.49], ['Madhubani', 26.35, 86.07], ['Samastipur', 25.86, 85.78],
  ['Begusarai', 25.42, 86.13], ['Saharsa', 25.88, 86.6], ['Supaul', 26.12, 86.6], ['Madhepura', 25.92, 86.79], ['Araria', 26.15, 87.47],
  ['Katihar', 25.54, 87.57], ['Jamui', 24.92, 86.22], ['Nawada', 24.88, 85.54], ['Aurangabad', 24.75, 84.37], ['Jehanabad', 25.21, 84.99],
  ['Bihar Sharif', 25.2, 85.52], ['Lakhisarai', 25.17, 86.1], ['Banka', 24.89, 86.92], ['Sheikhpura', 25.14, 85.84], ['Khagaria', 25.5, 86.47],
  ['Dehri', 24.91, 84.18], ['Mokama', 25.4, 85.92], ['Barh', 25.48, 85.71], ['Udgam (sankshipt)', 27.4596, 84.1133],
];
const BIG = new Set(['Patna', 'Muzaffarpur', 'Gaya', 'Bhagalpur', 'Darbhanga', 'Purnia', 'Munger', 'Kishanganj', 'Raxaul', 'Valmiki Nagar', 'Udgam (sankshipt)', 'Sasaram', 'Bhabua (Kaimur)', 'Buxar', 'Motihari', 'Saharsa', 'Katihar']);
const CARD = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const card = (b) => CARD[Math.round((((b % 360) + 360) % 360) / 45) % 8];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const CSS = `
#bhMini{position:absolute;left:calc(282px + var(--sal,0px));top:calc(12px + var(--sat,0px));width:var(--mm,132px);pointer-events:auto;touch-action:none;display:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
#bhMini canvas{display:block;width:var(--mm,132px);height:var(--mm,132px);border-radius:12px;border:1px solid rgba(255,255,255,.2);background:#101317;box-shadow:0 2px 10px rgba(0,0,0,.5)}
#bhMiniLoc{margin-top:3px;font:600 10.5px/1.25 system-ui,sans-serif;color:#e6e9ee;background:rgba(10,11,13,.68);border:1px solid rgba(255,255,255,.08);border-radius:7px;padding:2px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bhMiniBtn{position:absolute;right:4px;top:calc(var(--mm,132px) - 25px);padding:3px 8px;min-height:0;font:800 10px/1.2 system-ui,sans-serif;letter-spacing:.1em;color:#14110a;background:var(--accent,#f5c400);border:0;border-radius:6px;pointer-events:auto}
#bhMiniBtn::after{content:'';position:absolute;inset:-7px -7px -7px -12px}
body:has(#menu:not(.hidden)) #bhMini,body:has(#lab:not(.hidden)) #bhMini{display:none!important}
@media (max-height:560px){
  #bhMini{--mm:96px;left:calc(8px + min(150px,22vw) + 8px + var(--sal,0px));top:calc(6px + var(--sat,0px))}
  #bhMiniLoc{display:none}
  #bhMiniBtn{right:3px;top:calc(var(--mm) - 21px);padding:2px 6px;font-size:8.5px}
}
`;

export function initMiniMap({ bharat, getView, hud, openMap }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const wrap = document.createElement('div'); wrap.id = 'bhMini';
  wrap.innerHTML = '<canvas id="bhMiniCv"></canvas><div id="bhMiniLoc"></div><button id="bhMiniBtn" type="button">MAP</button>';
  (hud || document.body).appendChild(wrap);
  const cv = wrap.querySelector('canvas'), loc = wrap.querySelector('#bhMiniLoc'), btn = wrap.querySelector('#bhMiniBtn'), ctx = cv.getContext('2d');
  let zi = 2; try { const v = parseInt(localStorage.getItem('cy_mm'), 10); if (v >= 0 && v < ZOOMS.length) zi = v; } catch (e) { /* storage may be blocked */ }
  const dems = {}, demFor = (z) => dems[z] || (dems[z] = new Dem({ zoom: z, maxTiles: 44, maxActive: 4 }));
  let hwPoly = null, rel = null, job = null, acc = 0, askT = 0, nearT = 0, near = '', shown = false, bm = null, bmNote = '', lines = [], linesT = -99, linesKey = '', clock = 0;

  // ---- relief window, built a few rows per frame
  function startJob(d, z, lat, lon, span) {
    job = { d, z, lat, lon, span, Wm: span * 800, E: new Float32Array(R * R), j: 0, nan: 0, loaded: d.stats.loaded };
  }
  function stepJob(ms) {
    const J = job, t0 = performance.now(), mE = 111320 * Math.cos(J.lat * D2R), cell = 2 * J.Wm / R, n = 2 ** J.z * 256;
    while (J.j < R && performance.now() - t0 < ms) {
      const lat = J.lat + (R / 2 - (J.j + 0.5)) * cell / MN, gy = toTile(lat, J.lon, J.z)[1] * 256, row = J.j * R;
      for (let i = 0; i < R; i++) {
        const lon = J.lon + (i + 0.5 - R / 2) * cell / mE, e = J.d.bicubic(J.z, (lon + 180) / 360 * n, gy);
        if (e !== e) { J.E[row + i] = -9999; J.nan++; } else J.E[row + i] = e;
      }
      J.j++;
    }
    if (J.j < R) return;
    // shade: the same natural colours as the Bihar map, light from the north-west
    const c = document.createElement('canvas'); c.width = c.height = R;
    const x = c.getContext('2d'), img = x.createImageData(R, R), px = img.data, col = [0, 0, 0], EX = J.span <= 12 ? 16 : 9, E = J.E, lx = -0.55, ly = -0.55, lz = 0.63;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const o = (j * R + i) * 4, e = E[j * R + i];
      if (e < -9000) { px[o] = 20; px[o + 1] = 23; px[o + 2] = 28; px[o + 3] = 255; continue; }
      const i0 = Math.max(0, i - 1), i1 = Math.min(R - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(R - 1, j + 1);
      const dzx = (E[j * R + i1] - E[j * R + i0]) / ((i1 - i0) * cell) * EX, dzy = (E[j1 * R + i] - E[j0 * R + i]) / ((j1 - j0) * cell) * EX;
      const l = Math.hypot(dzx, dzy, 1), sh = clamp((-dzx * lx - dzy * ly + lz) / l, 0, 1.2), k = 0.55 + 0.62 * sh;
      tint(e, col); px[o] = clamp(col[0] * k, 0, 255); px[o + 1] = clamp(col[1] * k, 0, 255); px[o + 2] = clamp(col[2] * k, 0, 255); px[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    rel = { cv: c, lat: J.lat, lon: J.lon, span: J.span, Wm: J.Wm, z: J.z, nan: J.nan, loaded: J.loaded, d: J.d };
    job = null;
  }

  // ---- the whole of Bihar (relief built once, on demand)
  function ensureBihar() {
    if (bm) return;
    const c = document.createElement('canvas'); bm = new BiharMap(c); bm.build((m) => { bmNote = m; }).catch(() => { bmNote = 'relief not loaded'; });
  }

  const cycle = () => { zi = (zi + 1) % ZOOMS.length; try { localStorage.setItem('cy_mm', String(zi)); } catch (e) { /* ignore */ } acc = 1; if (!ZOOMS[zi]) ensureBihar(); };
  wrap.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (e.target === btn) return; cycle(); });
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (openMap) openMap(); });
  wrap.addEventListener('click', (e) => e.stopPropagation());
  if (!ZOOMS[zi]) ensureBihar();

  // ---- drawing
  function riverLines() {
    if (clock - linesT < 4) return lines; linesT = clock;
    const raw = bharat.rivers.lines(), key = raw.length + ':' + (raw[0] ? raw[0].l.length : 0) + ':' + bharat.rivers.status;
    if (key === linesKey) return lines; linesKey = key;
    lines = raw.map((r) => { let a = 99, b = -99, c = 999, d = -999; for (const p of r.l) { if (p[0] < a) a = p[0]; if (p[0] > b) b = p[0]; if (p[1] < c) c = p[1]; if (p[1] > d) d = p[1]; } return { l: r.l, W: r.W, bb: [a, b, c, d] }; });
    return lines;
  }
  function draw(g, hdg) {
    const cw = cv.clientWidth; if (!cw) return;
    const want = Math.round(cw * Math.min(2.5, window.devicePixelRatio || 1)); if (cv.width !== want) { cv.width = cv.height = want; }
    const span = ZOOMS[zi], S = cv.width, u = S / cw, cx = S / 2, cy = S / 2;
    const mE = 111320 * Math.cos((span ? g.lat : 26) * D2R);
    let P, k;
    if (span) { k = S / (span * 1000); P = (la, lo) => [cx + (lo - g.lon) * mE * k, cy - (la - g.lat) * MN * k]; }
    else { k = S / ((E0 - W0) * mE * 1.05); P = (la, lo) => [cx + (lo - CLON) * mE * k, cy - (la - CLAT) * MN * k]; }
    ctx.fillStyle = '#101317'; ctx.fillRect(0, 0, S, S);
    const outline = () => { ctx.beginPath(); for (let i = 0; i < BIHAR_OUTLINE.length; i++) { const q = P(BIHAR_OUTLINE[i][0], BIHAR_OUTLINE[i][1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); } ctx.closePath(); };
    const relief = () => {
      if (span) {
        if (!rel) return false;
        const e = (rel.lon - g.lon) * mE, n = (rel.lat - g.lat) * MN;
        ctx.drawImage(rel.cv, cx + (e - rel.Wm) * k, cy - (n + rel.Wm) * k, 2 * rel.Wm * k, 2 * rel.Wm * k); return true;
      }
      if (!bm || !bm.base) return false;
      const a = P(N0, W0), b = P(S0, E0); ctx.drawImage(bm.base, a[0], a[1], b[0] - a[0], b[1] - a[1]); return true;
    };
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const have = relief();
    if (have) { ctx.fillStyle = 'rgba(12,14,17,.55)'; ctx.fillRect(0, 0, S, S); ctx.save(); outline(); ctx.clip(); relief(); ctx.restore(); }
    else { ctx.fillStyle = '#8d939c'; ctx.font = `600 ${9 * u}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(!span && bmNote.indexOf('not') >= 0 ? 'no relief (network)' : 'loading relief', cx, cy + 14 * u); }
    outline(); ctx.lineWidth = 1.6 * u; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,248,225,.9)'; ctx.stroke();
    // rivers (lines only)
    const half = span ? span * 500 : 1e9, dLat = half / MN + 0.02, dLon = half / mE + 0.02, vLat = span ? g.lat : CLAT, vLon = span ? g.lon : CLON;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#3d8be0';
    for (const r of riverLines()) {
      const bb = r.bb; if (bb[1] < vLat - dLat || bb[0] > vLat + dLat || bb[3] < vLon - dLon || bb[2] > vLon + dLon) continue;
      ctx.beginPath(); for (let i = 0; i < r.l.length; i++) { const q = P(r.l[i][0], r.l[i][1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }
      ctx.lineWidth = clamp(r.W * k / u, 1.1, 5) * u * (span ? 1 : 0.7); ctx.stroke();
    }
    // the home zone (solid 3 km core, dashed 12 km ring) and the test highway
    { const zc = P(ZONE.lat, ZONE.lon); ctx.save(); ctx.lineWidth = 1.6 * u; ctx.strokeStyle = '#ff9d2e'; ctx.setLineDash([4 * u, 3 * u]); ctx.beginPath(); ctx.arc(zc[0], zc[1], ZONE.r2 * k, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,157,46,.2)'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(zc[0], zc[1], Math.max(2.5 * u, ZONE.r1 * k), 0, 7); ctx.fill(); ctx.stroke(); ctx.restore(); }
    if (bharat.hw) {
      if (!hwPoly) hwPoly = bharat.hw.polyline(200);
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath(); for (let i = 0; i < hwPoly.length; i++) { const q = P(hwPoly[i][0], hwPoly[i][1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }
      const hwW = span ? clamp(19 * k, 2.2 * u, 7 * u) : 2.6 * u; ctx.lineWidth = hwW + 2.2 * u; ctx.strokeStyle = 'rgba(8,10,14,.85)'; ctx.stroke(); ctx.lineWidth = hwW; ctx.strokeStyle = '#ffd23a'; ctx.stroke(); ctx.restore();
    }
    // towns: dot + label, labels never overlap
    const placed = [], fs = 8.5 * u; ctx.font = `700 ${fs}px system-ui,sans-serif`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const cand = [];
    for (const p of PL) { const q = P(p[1], p[2]); if (q[0] < 2 * u || q[0] > S - 2 * u || q[1] < 2 * u || q[1] > S - 2 * u) continue; cand.push([p, q, Math.hypot(q[0] - cx, q[1] - cy)]); }
    cand.sort((a, b) => a[2] - b[2]);
    let nl = 0;
    for (const [p, q] of cand) {
      ctx.fillStyle = '#fff4d0'; ctx.beginPath(); ctx.arc(q[0], q[1], 1.9 * u, 0, 7); ctx.fill();
      if (!span && !BIG.has(p[0])) continue;
      if (nl >= (span ? 4 : Math.max(3, Math.floor(cw / 24)))) continue;
      const w = ctx.measureText(p[0]).width, h = fs;
      for (const [dx, dy, al] of [[4, -6, 0], [4, 7, 0], [-4, -6, 1], [-4, 7, 1]]) {
        const x0 = (al ? q[0] - w : q[0]) + dx * u, y = q[1] + dy * u;
        if (x0 < 2 * u || x0 + w > S - 2 * u || y < 14 * u || y > S - 16 * u) continue;
        if (placed.some((r) => x0 < r[2] && x0 + w > r[0] && y - h / 2 < r[3] && y + h / 2 > r[1])) continue;
        placed.push([x0, y - h / 2, x0 + w, y + h / 2]); nl++;
        ctx.lineWidth = 2.6 * u; ctx.strokeStyle = 'rgba(8,10,14,.85)'; ctx.strokeText(p[0], x0, y); ctx.fillStyle = '#fff4d0'; ctx.fillText(p[0], x0, y); break;
      }
    }
    // the player: arrow pointing the way the car faces
    const pq = P(g.lat, g.lon), a = S * 0.07;
    ctx.save(); ctx.translate(pq[0], pq[1]); ctx.rotate(hdg);
    ctx.beginPath(); ctx.moveTo(0, -a); ctx.lineTo(a * 0.74, a * 0.92); ctx.lineTo(0, a * 0.46); ctx.lineTo(-a * 0.74, a * 0.92); ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 2.6 * u; ctx.strokeStyle = '#0b0d10'; ctx.stroke(); ctx.fillStyle = '#f5c400'; ctx.fill(); ctx.restore();
    // texts
    const deg = (((hdg / D2R) % 360) + 360) % 360, dt = String(Math.round(deg) % 360).padStart(3, '0') + '° ' + card(deg);
    const txt = (t, x, y, al, size, fill) => { ctx.font = `800 ${size * u}px system-ui,sans-serif`; ctx.textAlign = al; ctx.textBaseline = 'middle'; ctx.lineWidth = 3 * u; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(8,10,14,.9)'; ctx.strokeText(t, x, y); ctx.fillStyle = fill; ctx.fillText(t, x, y); };
    wrap.dataset.hdg = dt; wrap.dataset.zoom = span ? span + ' km' : 'BIHAR';
    txt(dt, 5 * u, 10 * u, 'left', 10.5, '#ffffff'); txt('N↑', S - 5 * u, 10 * u, 'right', 10.5, '#ff7b6e');
    const tag = span ? span + ' km' : 'BIHAR', tw = (tag.length * 5.6 + 9) * u;
    ctx.fillStyle = 'rgba(10,11,13,.72)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(4 * u, S - 21 * u, tw, 17 * u, 5 * u) : ctx.rect(4 * u, S - 21 * u, tw, 17 * u); ctx.fill();
    txt(tag, 8 * u, S - 12.5 * u, 'left', 9.5, '#fff4d0');
  }

  function tick(dt) {
    clock += dt;
    const on = !!bharat.on;
    if (on !== shown) { shown = on; wrap.style.display = on ? 'block' : 'none'; }
    if (!on) return;
    const v = getView(); if (!v) return;
    const span = ZOOMS[zi], g = bharat.geo(v.pos[0], v.pos[1], v.pos[2]);
    // live relief: ask for the tiles round the player (3 times a second), rebuild the window when it is needed
    if (span) {
      const z = span <= 12 ? 12 : 10, d = demFor(z);
      d.tick();
      askT -= dt;
      if (askT <= 0) { askT = 0.33; const p = toTile(g.lat, g.lon, z); d.loadAround(z, p[0] * 256, p[1] * 256, span * 800 / (156543.03 * Math.cos(g.lat * D2R) / 2 ** z) + 30); }
      const mE = 111320 * Math.cos(g.lat * D2R);
      const off = rel ? Math.hypot((rel.lon - g.lon) * mE, (rel.lat - g.lat) * MN) : 1e9;
      const need = !rel || rel.z !== z || rel.span !== span || off > 0.3 * span * 1000 || (rel.nan > 0 && rel.d.stats.loaded !== rel.loaded);
      if (job && (job.z !== z || job.span !== span)) job = null;
      if (need && !job) startJob(d, z, g.lat, g.lon, span);
      if (job) stepJob(3);
    }
    // nearest town, twice a second
    nearT -= dt;
    if (nearT <= 0) {
      nearT = 0.5; const mE = 111320 * Math.cos(g.lat * D2R); let bi = -1, bd = 1e9;
      for (let i = 0; i < PL.length; i++) { const dx = (PL[i][2] - g.lon) * mE, dy = (PL[i][1] - g.lat) * MN, dd = Math.hypot(dx, dy); if (dd < bd) { bd = dd; bi = i; } }
      if (bi >= 0 && bd < 120000) {
        const p = PL[bi], km = bd / 1000, b = Math.atan2(-(p[2] - g.lon) * mE, -(p[1] - g.lat) * MN) / D2R, nm = p[0];
        near = km < 0.8 ? 'at ' + nm : (km < 10 ? km.toFixed(1) : Math.round(km)) + ' km ' + card(b) + ' of ' + nm;
      } else near = '';
      if (loc.textContent !== near) loc.textContent = near;
      loc.style.visibility = near ? 'visible' : 'hidden';
    }
    acc += dt; if (acc < 0.066) return; acc = 0;
    draw(g, v.hdg);
  }
  return { tick, cycle, near: () => near, biharBase: () => (bm && bm.base) || null };
}
