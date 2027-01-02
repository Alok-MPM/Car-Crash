// TERRAIN WINDOW: the real ground right round the camera, as two small textures the shaders read.
//   heights (R32F) and ground (RGBA8: sqrt colour, alpha = cover * 50 + moisture * 49), 256 x 256 cells of 0.5 m = a 128 m square, toroidal
//   (moving the window only recomputes the cells that scrolled in, nearest 16 x 16 blocks first, a fixed number of cells per frame).
//   The soil patch (tyre prints, pits) and the instanced grass sit on these heights, and the patch takes its colour from them, so the deformable lawn near the car
//   is the same ground as the big terrain chunks around it.
//   A block that scrolls in is first filled COARSELY at once (heights from a 5 x 5 grid, ground from a 4 x 4 grid: about a twentieth of the cost) and refined to the exact cells nearest-first inside a time
//   budget, so however fast the car goes the window never shows what was in that slot 128 m ago (that was a rectangular pit / wall of stale heights at high speed).
import { COVER } from './regions.js';

export const WN = 256, WC = 0.5, WSIZE = WN * WC, BS = 16;
// FAR SOIL IDS: the same Gemini soil ids as the window's I texture, but 256 x 256 cells of 2 m = a 512 m square round the camera (unit 11). The ids in the near window stop 50 m from the eye, so the soil textures used to
// exist only in a small circle that moved with the car (soil appeared ahead and vanished behind). With this the soils are drawn out to ~220 m everywhere, the same on every side, at a cheaper level of detail.
export const FN = 256, FC = 2, FSIZE = FN * FC, FB = 8;      // cells, metres per cell, window size, block size in cells (16 m)

export class TerrainWindow {
  constructor(gl) {
    this.gl = gl;
    this.H = new Float32Array(WN * WN); this.G = new Uint8Array(WN * WN * 4); this.I = new Uint8Array(WN * WN * 4);     // I = Gemini soil ids: soil 1, soil 2, share of soil 2, loose stones
    this.th = gl.createTexture(); this.tg = gl.createTexture(); this.ti = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + 5); gl.bindTexture(gl.TEXTURE_2D, this.th);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, WN, WN, 0, gl.RED, gl.FLOAT, this.H);
    for (const [pn, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, pn, v);
    gl.activeTexture(gl.TEXTURE0 + 6); gl.bindTexture(gl.TEXTURE_2D, this.tg);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, WN, WN, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.G);
    for (const [pn, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, pn, v);
    gl.activeTexture(gl.TEXTURE0 + 7); gl.bindTexture(gl.TEXTURE_2D, this.ti);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, WN, WN, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.I);
    for (const [pn, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, pn, v);
    gl.activeTexture(gl.TEXTURE0);
    this.ci = 1 << 30; this.cj = 1 << 30;   // origin cell of the window
    this.ox = 0; this.oz = 0; this.size = WSIZE; this.on = false;
    this.queue = []; this.queued = new Set(); this.dirty = false; this.cl = null; this.cx = 0; this.cz = 0;
    this.out = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; this.stats = { cells: 0, coarse: 0 };
    this.fine = new Uint8Array((WN / BS) * (WN / BS)); this._hs = new Float32Array(25);
    // far soil ids (unit 11): soil 1, soil 2, share of 2, loose stones (not used far away) per 2 m cell
    this.F = new Uint8Array(FN * FN * 4); this.tf = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + 11); gl.bindTexture(gl.TEXTURE_2D, this.tf);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, FN, FN, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.F);
    for (const [pn, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, pn, v);
    gl.activeTexture(gl.TEXTURE0);
    this.fci = 1 << 30; this.fcj = 1 << 30; this.fox = 0; this.foz = 0; this.fsize = FSIZE; this.fon = false;
    this.fq = []; this.fqd = new Set(); this.fdirty = false; this.fcl = null; this.fcells = 0;
  }
  // ---- the far window (soil ids only)
  _fReset() { this.fci = 1 << 30; this.fcj = 1 << 30; this.fq.length = 0; this.fqd.clear(); this.fon = false; }
  _fRebase(sx, sz) {
    if (this.fci === 1 << 30) return;
    const di = sx / FC, dj = sz / FC;      // sx, sz are multiples of 128 m, so whole cells
    this.fci -= di; this.fcj -= dj; this.fox = this.fci * FC; this.foz = this.fcj * FC;
    const q = this.fq.slice(); this.fq.length = 0; this.fqd.clear();
    for (let k = 0; k < q.length; k += 2) this._fEnq(q[k] - di, q[k + 1] - dj);
  }
  _fEnq(bi, bj) { const k = bi * 131072 + bj; if (!this.fqd.has(k)) { this.fqd.add(k); this.fq.push(bi, bj); } }
  _fUpdate(T, x, z, full) {
    const t0 = performance.now();
    const ci = Math.floor(x / FC) - FN / 2, cj = Math.floor(z / FC) - FN / 2;
    if (Math.abs(ci - this.fci) >= FB || Math.abs(cj - this.fcj) >= FB) {
      const first = this.fci === 1 << 30, oi = this.fci, oj = this.fcj;
      this.fci = ci - (ci % FB + FB) % FB; this.fcj = cj - (cj % FB + FB) % FB;
      this.fox = this.fci * FC; this.foz = this.fcj * FC;
      this.fcl = T.baseClimate(this.fox + FSIZE / 2, this.foz + FSIZE / 2);
      const old = this.fq.slice(); this.fq.length = 0; this.fqd.clear();
      for (let k = 0; k < old.length; k += 2) if (old[k] >= this.fci && old[k] < this.fci + FN && old[k + 1] >= this.fcj && old[k + 1] < this.fcj + FN) this._fEnq(old[k], old[k + 1]);
      const F = this.F;
      for (let bj = 0; bj < FN / FB; bj++) for (let bi = 0; bi < FN / FB; bi++) {
        const gi = this.fci + bi * FB, gj = this.fcj + bj * FB;
        if (!first && gi >= oi && gi < oi + FN && gj >= oj && gj < oj + FN) continue;     // this block was already in the old window
        this._fEnq(gi, gj);
        // the slot still holds the ids of the block that was here 512 m ago: no soil (plain ground colour) is better than the wrong soil until the real ids are computed
        for (let j = 0; j < FB; j++) { const wj = (((gj + j) % FN) + FN) % FN; for (let i = 0; i < FB; i++) { const wi = (((gi + i) % FN) + FN) % FN, o = (wj * FN + wi) * 4; F[o] = 0; F[o + 1] = 0; F[o + 2] = 0; F[o + 3] = 0; } }
      }
      this.fdirty = true;
    }
    if (this.fq.length) {
      // nearest blocks first; at a boot / teleport (full) everything within 170 m at once, the rest in the following frames
      const q = this.fq, n = q.length / 2, d = [];
      for (let k = 0; k < n; k++) d.push([Math.hypot((q[2 * k] + FB / 2) * FC - x, (q[2 * k + 1] + FB / 2) * FC - z), q[2 * k], q[2 * k + 1]]);
      d.sort((a, b) => a[0] - b[0]);
      let k = 0;
      for (; k < d.length && ((full && d[k][0] < 170) || k < 1 || performance.now() - t0 < 1.6); k++) { this._fFill(T, d[k][1], d[k][2]); this.fqd.delete(d[k][1] * 131072 + d[k][2]); }
      this.fq.length = 0; for (let m = k; m < d.length; m++) this.fq.push(d[m][1], d[m][2]);
      this.fdirty = true;
    }
    if (this.fdirty) this._fUpload();
    if (!this.fon && this.fci !== 1 << 30) { let near = true; for (let k = 0; k < this.fq.length; k += 2) if (Math.hypot((this.fq[k] + FB / 2) * FC - x, (this.fq[k + 1] + FB / 2) * FC - z) < 60) { near = false; break; } this.fon = near; }
  }
  _fFill(T, gi, gj) {
    const F = this.F, out = this.out, cl = this.fcl, E0 = T.E0;
    for (let j = 0; j < FB; j++) for (let i = 0; i < FB; i++) {
      const ci = gi + i, cj = gj + j, x = (ci + 0.5) * FC, z = (cj + 0.5) * FC;
      const wi = ((ci % FN) + FN) % FN, wj = ((cj % FN) + FN) % FN, o = (wj * FN + wi) * 4;
      T.groundAt(x, z, T.elev(x, z), T.slopeNy(x, z), cl, out);
      const h = out[5] > 0.5;                                   // rock, snow, asphalt: not soil
      F[o] = h ? 0 : out[6]; F[o + 1] = h ? 0 : out[7]; F[o + 2] = Math.round(out[8] * 255); F[o + 3] = Math.round(out[9] * 255);
    }
    this.fcells += FB * FB;
  }
  _fUpload() {
    const gl = this.gl; this.fdirty = false;
    gl.activeTexture(gl.TEXTURE0 + 11); gl.bindTexture(gl.TEXTURE_2D, this.tf);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FN, FN, gl.RGBA, gl.UNSIGNED_BYTE, this.F);
    gl.activeTexture(gl.TEXTURE0);
  }
  _slot(gi, gj) { const n = WN / BS; return ((((gj / BS) % n) + n) % n) * n + ((((gi / BS) % n) + n) % n); }
  // everything is stale (a new frame of reference, new stamps / river carve)
  reset() { this.ci = 1 << 30; this.cj = 1 << 30; this.queue.length = 0; this.queued.clear(); this.on = false; this.fine.fill(0); this._fReset(); }
  // the world is re-centred by (sx, sz) (multiples of the 128 m window, so every cell keeps its slot) and all heights move by dyB: nothing is recomputed, the ground stays where it is
  rebase(sx, sz, dyB) {
    if (this.ci === 1 << 30) return;
    this._fRebase(sx, sz);
    const di = sx / WC, dj = sz / WC;
    this.ci -= di; this.cj -= dj; this.ox = this.ci * WC; this.oz = this.cj * WC; this.cx -= sx; this.cz -= sz;
    const H = this.H; for (let i = 0; i < H.length; i++) H[i] += dyB;
    const q = this.queue.slice(); this.queue.length = 0; this.queued.clear();
    for (let k = 0; k < q.length; k += 2) this._enqueue(q[k] - di, q[k + 1] - dj);
    this.dirty = true;
  }
  _enqueue(bi, bj) { const k = bi * 131072 + bj; if (!this.queued.has(k)) { this.queued.add(k); this.queue.push(bi, bj); } }
  // terrain: the Terrain; (x, z): camera. budget: cells to compute this call (the first call after a reset fills what is needed to start at once)
  update(T, x, z, budget = 1400) {
    if (!T.frame) return;
    const ci = Math.floor(x / WC) - WN / 2, cj = Math.floor(z / WC) - WN / 2;
    const full = budget >= 1e8, t0 = performance.now();
    if (Math.abs(ci - this.ci) >= 16 || Math.abs(cj - this.cj) >= 16) {
      const first = this.ci === 1 << 30, oi = this.ci, oj = this.cj;
      this.ci = ci - (ci % BS + BS) % BS; this.cj = cj - (cj % BS + BS) % BS;   // blocks stay aligned to a 16-cell grid
      this.ox = this.ci * WC; this.oz = this.cj * WC;
      this.cl = T.baseClimate(this.ox + WSIZE / 2, this.oz + WSIZE / 2);
      // blocks still waiting from before stay in the queue if they are still inside the window (they used to be dropped, and stayed stale for good); the others are gone
      const old = this.queue.slice(); this.queue.length = 0; this.queued.clear();
      for (let k = 0; k < old.length; k += 2) if (old[k] >= this.ci && old[k] < this.ci + WN && old[k + 1] >= this.cj && old[k + 1] < this.cj + WN) this._enqueue(old[k], old[k + 1]);
      const fresh = [];
      for (let bj = 0; bj < WN / BS; bj++) for (let bi = 0; bi < WN / BS; bi++) {
        const gi = this.ci + bi * BS, gj = this.cj + bj * BS;
        if (!first && gi >= oi && gi < oi + WN && gj >= oj && gj < oj + WN) continue;     // this block was already in the old window
        this._enqueue(gi, gj); fresh.push(gi, gj);
      }
      if (!full) for (let k = 0; k < fresh.length; k += 2) this._coarse(T, fresh[k], fresh[k + 1]);   // never leave the slot's old (wrong) data showing
      else for (let k = 0; k < fresh.length; k += 2) this.fine[this._slot(fresh[k], fresh[k + 1])] = 0;
    }
    this.cx = x; this.cz = z;
    if (this.queue.length) {
      // nearest blocks first, as many as fit in the time budget (at least a few every call)
      const q = this.queue, n = q.length / 2; const d = [];
      for (let k = 0; k < n; k++) d.push([Math.hypot((q[2 * k] + BS / 2) * WC - x, (q[2 * k + 1] + BS / 2) * WC - z), q[2 * k], q[2 * k + 1]]);
      d.sort((a, b) => a[0] - b[0]);
      const ms = full ? 1e9 : 3.2; let used = 0, k = 0;
      for (; k < d.length && (full || used < 512 || performance.now() - t0 < ms); k++) { this._fill(T, d[k][1], d[k][2]); used += BS * BS; this.queued.delete(d[k][1] * 131072 + d[k][2]); }
      this.queue.length = 0; for (let m = k; m < d.length; m++) this.queue.push(d[m][1], d[m][2]);
      this.dirty = true;
    }
    if (this.dirty) this._upload();
    this._fUpdate(T, x, z, full);
    // switched on once the blocks round the camera exist (the far blocks may still be on their way)
    if (!this.on && this.ci !== 1 << 30) { let near = true; for (let k = 0; k < this.queue.length; k += 2) if (Math.hypot((this.queue[k] + BS / 2) * WC - x, (this.queue[k + 1] + BS / 2) * WC - z) < 40) { near = false; break; } this.on = near; }
  }
  // all remaining blocks now (boot, teleport)
  finish(T) { if (!T.frame) return; this.update(T, this.cx, this.cz, 1e9); }
  _fill(T, gi, gj) {
    const H = this.H, G = this.G, out = this.out, cl = this.cl, E0 = T.E0;
    // a one-cell margin is not needed: ground classification uses the coarse slope from the elevation data, not the cell neighbours
    for (let j = 0; j < BS; j++) for (let i = 0; i < BS; i++) {
      const ci = gi + i, cj = gj + j, x = (ci + 0.5) * WC, z = (cj + 0.5) * WC;
      const y = T.h(x, z), wi = ((ci % WN) + WN) % WN, wj = ((cj % WN) + WN) % WN, o = wj * WN + wi;
      H[o] = y;
      T.groundAt(x, z, y + E0, T.slopeNy(x, z), cl, out);
      const code = out[5] > 2.5 ? 253 : out[5] > 0.5 ? (out[0] > 0.5 ? 255 : 254) : Math.round(out[4] / 0.25) * 50 + Math.min(49, Math.round(out[3] * 49));   // 253 = asphalt (highway), 254 = bare rock / scree, 255 = snow and ice (hard ground)
      G[o * 4] = Math.round(Math.sqrt(Math.min(1, out[0])) * 255); G[o * 4 + 1] = Math.round(Math.sqrt(Math.min(1, out[1])) * 255); G[o * 4 + 2] = Math.round(Math.sqrt(Math.min(1, out[2])) * 255); G[o * 4 + 3] = code;
      this._ids(o, out);
    }
    this.fine[this._slot(gi, gj)] = 1;
    this.stats.cells += BS * BS;
  }
  // the soil ids of a cell (rock and snow are not soil: id 0)
  _ids(o, out) { const I = this.I, q = o * 4, h = out[5] > 0.5; I[q] = h ? 0 : out[6]; I[q + 1] = h ? 0 : out[7]; I[q + 2] = Math.round(out[8] * 255); I[q + 3] = Math.round(out[9] * 255); }
  // a quick version of a block: heights bilinear from 5 x 5 samples (2 m apart), ground from 4 x 4 samples; replaced by the exact cells (_fill) as soon as there is time
  _coarse(T, gi, gj) {
    const H = this.H, G = this.G, out = this.out, cl = this.cl, E0 = T.E0, hs = this._hs, S = 4;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) hs[j * 5 + i] = T.h((gi + i * S) * WC, (gj + j * S) * WC);
    for (let j = 0; j < BS; j++) for (let i = 0; i < BS; i++) {
      const u = (i + 0.5) / S, v = (j + 0.5) / S, i0 = Math.min(3, Math.floor(u)), j0 = Math.min(3, Math.floor(v)), fu = u - i0, fv = v - j0;
      const y = (hs[j0 * 5 + i0] * (1 - fu) + hs[j0 * 5 + i0 + 1] * fu) * (1 - fv) + (hs[(j0 + 1) * 5 + i0] * (1 - fu) + hs[(j0 + 1) * 5 + i0 + 1] * fu) * fv;
      const wi = (((gi + i) % WN) + WN) % WN, wj = (((gj + j) % WN) + WN) % WN, o = wj * WN + wi;
      H[o] = y;
    }
    for (let gj4 = 0; gj4 < S; gj4++) for (let gi4 = 0; gi4 < S; gi4++) {
      const cx = gi + gi4 * S + 2, cz = gj + gj4 * S + 2, x = cx * WC, z = cz * WC, y = H[((((cz) % WN) + WN) % WN) * WN + ((cx % WN) + WN) % WN];
      T.groundAt(x, z, y + E0, T.slopeNy(x, z), cl, out);
      const code = out[5] > 2.5 ? 253 : out[5] > 0.5 ? (out[0] > 0.5 ? 255 : 254) : Math.round(out[4] / 0.25) * 50 + Math.min(49, Math.round(out[3] * 49));
      const r = Math.round(Math.sqrt(Math.min(1, out[0])) * 255), g = Math.round(Math.sqrt(Math.min(1, out[1])) * 255), b = Math.round(Math.sqrt(Math.min(1, out[2])) * 255);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const wi = ((gi + gi4 * S + i) % WN + WN) % WN, wj = ((gj + gj4 * S + j) % WN + WN) % WN, o = (wj * WN + wi) * 4;
        G[o] = r; G[o + 1] = g; G[o + 2] = b; G[o + 3] = code; this._ids(o >> 2, out);
      }
    }
    this.fine[this._slot(gi, gj)] = 0; this.stats.coarse++;
  }
  _upload() {
    const gl = this.gl; this.dirty = false;
    gl.activeTexture(gl.TEXTURE0 + 5); gl.bindTexture(gl.TEXTURE_2D, this.th);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WN, WN, gl.RED, gl.FLOAT, this.H);
    gl.activeTexture(gl.TEXTURE0 + 6); gl.bindTexture(gl.TEXTURE_2D, this.tg);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WN, WN, gl.RGBA, gl.UNSIGNED_BYTE, this.G);
    gl.activeTexture(gl.TEXTURE0 + 7); gl.bindTexture(gl.TEXTURE_2D, this.ti);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WN, WN, gl.RGBA, gl.UNSIGNED_BYTE, this.I);
    gl.activeTexture(gl.TEXTURE0);
  }
  // cover / moisture / height at a point straight from the window (CPU side: the soil classifier and the physics use it)
  at(x, z, out) {
    const ci = Math.floor(x / WC), cj = Math.floor(z / WC), wi = ((ci % WN) + WN) % WN, wj = ((cj % WN) + WN) % WN, o = wj * WN + wi;
    if (ci < this.ci || ci >= this.ci + WN || cj < this.cj || cj >= this.cj + WN) return false;
    const code = this.G[o * 4 + 3], k = Math.floor(code / 50), q = o * 4;
    { const cr = this.G[q] / 255, cg = this.G[q + 1] / 255, cb = this.G[q + 2] / 255; out.r = cr * cr; out.g = cg * cg; out.b = cb * cb; }   // the ground colour drawn here (linear): what a tyre throws up has this colour
    out.s1 = this.I[q]; out.s2 = this.I[q + 1]; out.sb = this.I[q + 2] / 255; out.stone = this.I[q + 3] / 255;      // Gemini soil under this point: ids (0 = none), share of the second, loose stones
    if (code >= 253) { out.cover = -1; out.moist = 0.4; out.hard = code === 255 ? 2 : code === 253 ? 3 : 1; return true; }
    out.hard = 0; out.cover = k * 0.25; out.moist = (code - k * 50) / 49; return true;
  }
}
export { COVER };
