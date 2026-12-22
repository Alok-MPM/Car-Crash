// SOIL LIBRARY (GPU side): the textures of an installed soil set as three texture ARRAYS, one layer per soil, with mipmaps and anisotropic filtering.
//   A = albedo (sRGB, so the hardware filters it in linear light) + local roughness in alpha;  B = normal x, normal y, crack field, height;  C = the cut side profile (strata).
//   `size` x `size` per layer = exactly 1 m x 1 m of ground.
//   THIS FILE HAS NO SOIL DATA OF ITS OWN (pkg27): it only uploads what the set gives (soilset.js says how). Without a set there is no SoilLib and the ground is flat colour.
//   Baking is the only expensive part, so it never runs on the main thread when the set has a worker: soils arrive one after the other, each is uploaded the moment it is here and the ground starts
//   using it at once. Without a worker the set's bake() runs between frames, one soil per tick.
//   The shader reads M[i] = (mean colour, ready) and P[i] = (rough dry, rough wet, mean local roughness, depth of the strata) per soil.
import { SMAX } from './soilset.js';

export class SoilLib {
  constructor(gl, aniso, set) {
    this.gl = gl; this.aniso = aniso; this.set = set;
    this.N = Math.min(SMAX, set.soils.length); this.size = Math.max(16, Math.min(1024, set.size | 0 || 256));
    this.M = new Float32Array(SMAX * 4); this.P = new Float32Array(SMAX * 4); this.K = new Float32Array(SMAX); this.S = new Float32Array(SMAX).fill(1);
    for (let i = 0; i < this.N; i++) { const s = set.soils[i], r = s.rough || [0.9, 0.5]; this.P[i * 4] = r[0]; this.P[i * 4 + 1] = r[1]; this.P[i * 4 + 2] = 0.5; this.P[i * 4 + 3] = Math.max(0.05, s.depth || 1); this.K[i] = s.aligned ? 1 : 0; this.S[i] = 1 / (s.tile || 1); }
    this.ready = 0; this.mode = 'idle'; this.t0 = 0; this.ms = 0; this.errors = []; this.dead = false;
    const lv = Math.floor(Math.log2(this.size)) + 1;
    this.A = this._arr(gl.SRGB8_ALPHA8, lv); this.B = this._arr(gl.RGBA8, lv); this.C = this._arr(gl.SRGB8_ALPHA8, lv);
  }
  _arr(fmt, levels) {
    const gl = this.gl, t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + 8); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, fmt, this.size, this.size, this.N);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(this.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.activeTexture(gl.TEXTURE0);
    return t;
  }
  _ok(a) { return a && a.length === this.size * this.size * 4; }
  // one baked soil arrives: upload its layers, rebuild the mip chains, switch it on. A wrong-sized array is refused (reported in .errors), never uploaded.
  put(i, A, B, C, mean, rm, extra) {
    if (this.dead || i < 0 || i >= this.N) return;
    const s = this.set.soils[i], key = s ? s.key : i;
    if (s && extra) { s.extra = extra; if (this.onExtra) this.onExtra(i, extra); }   // whatever else the baker knows about this soil (his stones ...): the soil module reads it through soilInfo(id).extra
    if (!this._ok(A) || !this._ok(B)) { this.errors.push(`soil ${key}: texture A/B must be Uint8Array(${this.size * this.size * 4})`); return; }
    const gl = this.gl, S = this.size;
    gl.activeTexture(gl.TEXTURE0 + 8);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.A); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, A); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.B); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, B); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    if (this._ok(C)) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.C); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, C); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
    gl.activeTexture(gl.TEXTURE0);
    const m = mean || (s && (s.mean || (s.colour && s.colour.dry))) || [0.3, 0.25, 0.18];
    this.M[i * 4] = m[0]; this.M[i * 4 + 1] = m[1]; this.M[i * 4 + 2] = m[2]; this.M[i * 4 + 3] = 1; if (rm > 0) this.P[i * 4 + 2] = rm;
    this.ready++; this.ms = performance.now() - this.t0;
    if (this.ready >= this.N) this.mode = this.mode === 'worker' ? 'worker done' : 'steps done';
  }
  start() {
    if (this.mode !== 'idle') return;
    this.t0 = performance.now();
    const set = this.set;
    if (typeof set.worker === 'string' && set.worker && typeof Worker !== 'undefined') {
      try {
        const url = URL.createObjectURL(new Blob([set.worker], { type: 'text/javascript' }));
        const w = new Worker(url); this.worker = w; this.mode = 'worker';
        w.onmessage = (e) => { const d = e.data; if (d && d.error) this.errors.push(`soil ${d.i}: ${d.error}`); else if (d && typeof d.i === 'number') this.put(d.i, d.A, d.B, d.C, d.mean, d.rm, d.extra); };
        w.onerror = () => { if (this.ready < this.N && this.mode === 'worker') { this.worker = null; this._steps(); } };
        w.postMessage({ size: this.size });
        return;
      } catch (e) { /* fall through to the steps */ }
    }
    this._steps();
  }
  // one soil per timer tick on the main thread (a set with bake(), or ready textures)
  _steps() {
    this.mode = 'steps'; const set = this.set, size = this.size;
    const done = new Set();
    for (let i = 0; i < this.N; i++) if (this.M[i * 4 + 3] > 0) done.add(i);
    const go = (i) => {
      if (this.dead || i >= this.N) return;
      const s = set.soils[i];
      const next = () => setTimeout(() => go(i + 1), 40);
      if (done.has(i)) return next();
      try {
        const p = s.textures || (typeof s.bake === 'function' ? s.bake(size) : null);
        if (p && typeof p.then === 'function') p.then((q) => { if (q) this.put(i, q.A, q.B, q.C, q.mean, q.rm, q.extra); next(); }, (e) => { this.errors.push(`soil ${s.key}: ${e && e.message}`); next(); });
        else { if (p) this.put(i, p.A, p.B, p.C, p.mean, p.rm, p.extra); next(); }
      } catch (e) { this.errors.push(`soil ${s.key}: ${e && e.message}`); next(); }
    };
    setTimeout(() => go(0), 400);
  }
  dispose() {
    this.dead = true; if (this.worker) { try { this.worker.terminate(); } catch (e) { /* ignore */ } this.worker = null; }
    const gl = this.gl; gl.deleteTexture(this.A); gl.deleteTexture(this.B); gl.deleteTexture(this.C);
  }
}
