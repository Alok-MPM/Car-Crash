// BIHAR MAP: our own 2D shaded-relief map of Bihar, drawn at run time from real elevation (Terrarium tiles, zoom 8), with the state outline, the river routes and names, the places and the player.
//   Natural-colour relief: green low land, tan and brown going up, hill-shading from the north-west. The land outside the state is dimmed. (A 3D version of the map comes later.)
import { Dem } from '../engines/bharat/dem.js';
import { BIHAR_OUTLINE, BIHAR_BBOX } from '../engines/bharat/bihardata.js';
import { toTile } from '../engines/bharat/geo.js';
import { LABELS } from '../engines/bharat/design.js';

const [S, WE, N, EA] = BIHAR_BBOX;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// hypsometric tint (m -> rgb 0..255): lowland green, plains pale green-yellow, foothills tan, mountains brown, high rock grey
const RAMP = [[-20, 78, 118, 74], [20, 92, 138, 80], [60, 128, 160, 90], [110, 160, 172, 100], [220, 190, 176, 108], [450, 186, 150, 98], [900, 160, 124, 88], [1600, 140, 112, 88], [3000, 150, 135, 122], [5000, 220, 220, 224]];
export function tint(e, out) {
  let i = 0; while (i < RAMP.length - 2 && e > RAMP[i + 1][0]) i++;
  const a = RAMP[i], b = RAMP[i + 1], t = clamp((e - a[0]) / (b[0] - a[0]), 0, 1);
  out[0] = a[1] + (b[1] - a[1]) * t; out[1] = a[2] + (b[2] - a[2]) * t; out[2] = a[3] + (b[3] - a[3]) * t;
}
// RIVERS ON THE MAPS: the dry bed in brown at its TRUE width (a river 1.5 km wide is drawn 1.5 km wide at the map's scale), a thin dark bank line round it. No blue: there is no water yet.
export const BED = '#a9804f', BANK = '#3a2815';
export const widthText = (w) => (w >= 950 ? (w / 1000).toFixed(1) + ' km' : Math.round(w / 10) * 10 + ' m');
// lines: from Rivers.lines(); P(lat, lon) -> [x, y]; k = pixels per metre; minPx: a thin stream still shows; edge: width of the bank line each side. Stretches of nearly the same width share one path.
export function drawBeds(ctx, lines, P, k, minPx, edge, view) {
  const by = new Map();
  for (const ln of lines) {
    const l = ln.l; let prev = null;
    for (let i = 0; i < l.length; i++) {
      const q = P(l[i][0], l[i][1]);
      if (prev) {
        const w = ln.w ? (ln.w[i - 1] + ln.w[i]) / 2 : ln.W, px = Math.max(minPx, w * k);
        if (!view || (Math.max(prev[0], q[0]) > -px && Math.min(prev[0], q[0]) < view + px && Math.max(prev[1], q[1]) > -px && Math.min(prev[1], q[1]) < view + px)) {
          const key = Math.round(Math.log2(px) * 6);
          let b = by.get(key); if (!b) by.set(key, b = []);
          b.push(prev[0], prev[1], q[0], q[1]);
        }
      }
      prev = q;
    }
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [style, extra] of [[BANK, 2 * edge], [BED, 0]]) {
    ctx.strokeStyle = style;
    for (const [key, b] of by) {
      ctx.lineWidth = Math.pow(2, key / 6) + extra; ctx.beginPath();
      let x = NaN, y = NaN;
      for (let i = 0; i < b.length; i += 4) { if (b[i] !== x || b[i + 1] !== y) ctx.moveTo(b[i], b[i + 1]); x = b[i + 2]; y = b[i + 3]; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }
}

export class BiharMap {
  constructor(canvas) {
    this.cv = canvas; this.W = 760; this.H = Math.round(this.W * (N - S) / ((EA - WE) * Math.cos(26 * Math.PI / 180)));
    canvas.width = this.W; canvas.height = this.H; this.base = null; this.loading = false; this.msg = '';
  }
  xy(lat, lon) { return [(lon - WE) / (EA - WE) * this.W, (N - lat) / (N - S) * this.H]; }
  geo(px, py) { return [N - py / this.H * (N - S), WE + px / this.W * (EA - WE)]; }
  // the relief (once): fetch the z8 tiles, shade
  async build(onMsg) {
    if (this.base || this.loading) return; this.loading = true;
    const dem = new Dem({ zoom: 8, maxTiles: 60 }), Z = 8, W = this.W, H = this.H;
    const a = toTile(N, WE, Z), b = toTile(S, EA, Z), gx = (a[0] + b[0]) / 2 * 256, gy = (a[1] + b[1]) / 2 * 256, r = Math.max(b[0] - a[0], b[1] - a[1]) * 128 + 40;
    const t0 = performance.now();
    while (performance.now() - t0 < 30000) {
      dem.loadAround(Z, gx, gy, r); dem.tick();
      if (dem.readyAround(Z, gx, gy, r)) break;
      if (onMsg) onMsg(`relief tiles ${dem.stats.loaded} / ${Math.ceil(b[0]) - Math.floor(a[0]) + 1} x ${Math.ceil(b[1]) - Math.floor(a[1]) + 1}`);
      await sleep(80);
    }
    if (!dem.readyAround(Z, gx, gy, r)) { this.loading = false; if (onMsg) onMsg('the relief tiles did not arrive (network)'); return; }
    const E = new Float32Array(W * H);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) { const g = this.geo(i + 0.5, j + 0.5), e = dem.elevGeo(g[0], g[1]); E[j * W + i] = e === e ? e : 0; }
      if (j % 40 === 0) await sleep(0);
    }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const cx = cv.getContext('2d'), img = cx.createImageData(W, H), px = img.data, c = [0, 0, 0];
    const mx = (EA - WE) * 111320 * Math.cos(26 * Math.PI / 180) / W, my = (N - S) * 110900 / H, EX = 9;
    const lx = -0.55, ly = -0.55, lz = 0.63;           // light from the north-west, 40 degrees up
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(W - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(H - 1, j + 1);
      const dzx = (E[j * W + i1] - E[j * W + i0]) / ((i1 - i0) * mx) * EX, dzy = (E[j1 * W + i] - E[j0 * W + i]) / ((j1 - j0) * my) * EX;
      const l = Math.hypot(dzx, dzy, 1), sh = clamp((-dzx * lx + -dzy * ly + lz) / l, 0, 1.2), k = 0.55 + 0.62 * sh;
      tint(E[j * W + i], c); const o = (j * W + i) * 4;
      px[o] = clamp(c[0] * k, 0, 255); px[o + 1] = clamp(c[1] * k, 0, 255); px[o + 2] = clamp(c[2] * k, 0, 255); px[o + 3] = 255;
    }
    cx.putImageData(img, 0, 0); this.base = cv; this.loading = false; if (onMsg) onMsg('');
  }
  // everything on top: outline, rivers + names, places, the player
  draw({ lines, places, player, tapNote, hw, zone }) {
    const ctx = this.cv.getContext('2d'), W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0d0f12'; ctx.fillRect(0, 0, W, H);
    if (this.base) {
      ctx.drawImage(this.base, 0, 0);
      ctx.fillStyle = 'rgba(12,14,17,.58)'; ctx.fillRect(0, 0, W, H);          // outside Bihar: dimmed
      ctx.save(); ctx.beginPath(); BIHAR_OUTLINE.forEach((p, i) => { const q = this.xy(p[0], p[1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.clip(); ctx.drawImage(this.base, 0, 0); ctx.restore();
    } else { ctx.fillStyle = '#8d939c'; ctx.font = '14px system-ui,sans-serif'; ctx.fillText(this.msg || 'loading the relief ...', 18, 28); }
    ctx.beginPath(); BIHAR_OUTLINE.forEach((p, i) => { const q = this.xy(p[0], p[1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,248,225,.9)'; ctx.stroke();
    // rivers: dry brown beds at true width
    drawBeds(ctx, lines, (la, lo) => this.xy(la, lo), this.W / ((EA - WE) * 111320 * Math.cos(26 * Math.PI / 180)), 0.9, 0.55);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // the home zone (a solid 3 km circle for the dense core, a dashed 12 km ring for the sparse land round it) and the test highway
    if (zone) {
      const c = this.xy(zone.lat, zone.lon), pxm = this.W / ((EA - WE) * 111320 * Math.cos(zone.lat * Math.PI / 180));
      ctx.save(); ctx.lineWidth = 2.2; ctx.strokeStyle = '#ff9d2e'; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.arc(c[0], c[1], zone.r2 * pxm, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,157,46,.22)'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(c[0], c[1], Math.max(3.5, zone.r1 * pxm), 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    if (hw && hw.poly && hw.poly.length > 1) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath(); hw.poly.forEach((p, i) => { const q = this.xy(p[0], p[1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(8,10,14,.85)'; ctx.stroke(); ctx.lineWidth = 2.6; ctx.strokeStyle = '#ffd23a'; ctx.stroke(); ctx.restore();
    }
    // names: one label per river, on the middle of its longest run inside the map; labels never sit on each other (each tries a few spots round its anchor)
    const placed = [], put = (t, ax, ay, font, fill) => {
      ctx.font = font; const w = ctx.measureText(t).width, h = 13;
      for (const [dx, dy, al] of [[8, -9, 'l'], [8, 12, 'l'], [-8, -9, 'r'], [-8, 12, 'r'], [8, -24, 'l'], [8, 27, 'l'], [-8, -24, 'r'], [-8, 27, 'r'], [0, -38, 'c'], [0, 40, 'c']]) {
        const x = ax + dx, y = ay + dy, x0 = al === 'l' ? x : al === 'r' ? x - w : x - w / 2;
        if (x0 < 2 || x0 + w > W - 2 || y < 8 || y > H - 8) continue;
        if (placed.some((r) => x0 < r[2] && x0 + w > r[0] && y - h / 2 < r[3] && y + h / 2 > r[1])) continue;
        placed.push([x0, y - h / 2, x0 + w, y + h / 2]);
        ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,10,14,.85)'; ctx.strokeText(t, x0, y); ctx.fillStyle = fill; ctx.fillText(t, x0, y); return true;
      }
      return false;
    };
    ctx.textBaseline = 'middle';
    placed.push([0, H - 50, 235, H], [W - 40, 4, W, 30]);      // keep the legend, scale bar and north mark clear of names
    const done = new Set(), big = lines.slice().sort((p, q) => q.W - p.W);
    for (const ln of big) {
      if (done.has(ln.id) || ln.l.length < 3) continue;
      const inside = ln.l.filter((p) => p[0] > S && p[0] < N && p[1] > WE && p[1] < EA); if (inside.length < 3) continue;
      const m = inside[Math.floor(inside.length / 2)], q = this.xy(m[0], m[1]); done.add(ln.id);
      const w = ln.w ? ln.w[ln.l.indexOf(m)] : ln.W;
      put(ln.name + (ln.hi ? ' ' + ln.hi : '') + ' · ' + widthText(w), q[0], q[1], '600 11.5px system-ui,sans-serif', '#ffdcae');
    }
    // places
    for (const pl of places) { const q = this.xy(pl[1], pl[2]); ctx.fillStyle = '#fff4d0'; ctx.beginPath(); ctx.arc(q[0], q[1], 2.6, 0, 7); ctx.fill(); put(pl[0], q[0], q[1], '600 10.5px system-ui,sans-serif', '#fff4d0'); }
    // the designed land (sankshipt roop = the short form: made for this game, not the real ground)
    for (const lb of LABELS) { const q = this.xy(lb.lat, lb.lon); put(lb.name, q[0], q[1], '700 11.5px system-ui,sans-serif', '#e6ecff'); }
    // the player
    if (player) { const q = this.xy(player.lat, player.lon); ctx.lineWidth = 3; ctx.strokeStyle = '#0b0d10'; ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, 7); ctx.stroke(); ctx.lineWidth = 2.4; ctx.strokeStyle = '#f5c400'; ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, 7); ctx.stroke(); ctx.fillStyle = '#f5c400'; ctx.beginPath(); ctx.arc(q[0], q[1], 2.6, 0, 7); ctx.fill(); }
    if (zone) { const c = this.xy(zone.lat, zone.lon); put('Home zone: ' + zone.name + ' (3 km core, 12 km ring)', c[0] + zone.r2 * this.W / ((EA - WE) * 111320 * Math.cos(zone.lat * Math.PI / 180)), c[1], '700 11px system-ui,sans-serif', '#ffb85c'); }
    if (hw) { const q = this.xy(hw.poly[Math.floor(hw.poly.length * 0.62)][0], hw.poly[Math.floor(hw.poly.length * 0.62)][1]); put(hw.name, q[0], q[1], '700 11px system-ui,sans-serif', '#ffd23a'); }
    // scale bar (100 km) and north
    const km = this.W / ((EA - WE) * 111.32 * Math.cos(26 * Math.PI / 180)) * 100;
    ctx.strokeStyle = '#fff4d0'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(18, H - 18); ctx.lineTo(18 + km, H - 18); ctx.moveTo(18, H - 23); ctx.lineTo(18, H - 13); ctx.moveTo(18 + km, H - 23); ctx.lineTo(18 + km, H - 13); ctx.stroke();
    ctx.fillStyle = '#fff4d0'; ctx.textAlign = 'left'; ctx.font = '600 11px system-ui,sans-serif'; ctx.fillText('100 km', 24 + km, H - 18);
    ctx.fillStyle = BANK; ctx.fillRect(17, H - 45, 26, 11); ctx.fillStyle = BED; ctx.fillRect(18, H - 44, 24, 9);
    ctx.fillStyle = '#ffdcae'; ctx.fillText('river bed, true width (dry now)', 49, H - 39);
    ctx.textAlign = 'right'; ctx.fillText('N ↑', W - 14, 18);
    if (tapNote) { ctx.textAlign = 'right'; ctx.fillStyle = '#c9ced6'; ctx.fillText(tapNote, W - 14, H - 14); }
  }
}
