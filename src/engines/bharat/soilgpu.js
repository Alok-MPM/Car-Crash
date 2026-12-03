// SOIL LIBRARY (GPU side): Gemini's twelve soils as two texture ARRAYS, one layer per soil, with mipmaps and anisotropic filtering.
//   A = albedo (sRGB, so the hardware filters it in linear light) + local roughness in alpha;  B = normal x, normal y, crack field, height.  256 x 256 per layer = exactly 1 m x 1 m of ground (Gemini's plot size).
//   Baking the textures is the only expensive part (about 1.2 s on a desktop, several seconds on a tablet), so it never runs on the main thread: a Web Worker bakes one soil after the other and posts it
//   back (transferred, no copy); each one is uploaded the moment it arrives and the ground starts using it at once. No worker (blocked, file://) = the same work in small steps between frames.
//   The shader reads M[i] = (mean colour, ready) and P[i] = (rough dry, rough wet, mean local roughness) per soil.
import { SOIL_KEYS, SOIL_ROUGH, SOILS, packSoil, setTexSize } from './soiltex.js';
import WORKER_SRC from '../../../dist/soilworker.txt';

export const SOIL_N = 12, SOIL_SIZE = 256;

export class SoilLib {
  constructor(gl, aniso) {
    this.gl = gl; this.aniso = aniso;
    this.M = new Float32Array(SOIL_N * 4); this.P = new Float32Array(SOIL_N * 4);
    for (let i = 0; i < SOIL_N; i++) { this.P[i * 4] = SOIL_ROUGH[i][0]; this.P[i * 4 + 1] = SOIL_ROUGH[i][1]; this.P[i * 4 + 2] = 0.5; this.P[i * 4 + 3] = SOILS[SOIL_KEYS[i]].layers.reduce((a, l) => a + l.depthCm, 0) * 0.01; }   // .w = total depth of the strata (m)
    this.ready = 0; this.mode = 'idle'; this.t0 = 0; this.ms = 0;
    const lv = Math.floor(Math.log2(SOIL_SIZE)) + 1;
    this.A = this._arr(gl.SRGB8_ALPHA8, lv); this.B = this._arr(gl.RGBA8, lv); this.C = this._arr(gl.SRGB8_ALPHA8, lv);   // C = the cut side profile (strata)
  }
  _arr(fmt, levels) {
    const gl = this.gl, t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + 8); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, fmt, SOIL_SIZE, SOIL_SIZE, SOIL_N);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(this.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.activeTexture(gl.TEXTURE0);
    return t;
  }
  // one baked soil arrives: upload both layers, rebuild the mip chains, switch it on
  put(i, A, B, C, mean, rm) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + 8);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.A); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, SOIL_SIZE, SOIL_SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, A); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.B); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, SOIL_SIZE, SOIL_SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, B); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.C); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, SOIL_SIZE, SOIL_SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, C); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.activeTexture(gl.TEXTURE0);
    this.M[i * 4] = mean[0]; this.M[i * 4 + 1] = mean[1]; this.M[i * 4 + 2] = mean[2]; this.M[i * 4 + 3] = 1; this.P[i * 4 + 2] = rm;
    this.ready++; this.ms = performance.now() - this.t0;
    if (this.ready >= SOIL_N) this.mode = this.mode === 'worker' ? 'worker done' : 'steps done';
  }
  start() {
    if (this.mode !== 'idle') return;
    this.t0 = performance.now();
    try {
      const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
      const w = new Worker(url); this.worker = w; this.mode = 'worker';
      w.onmessage = (e) => { const d = e.data; this.put(d.i, d.A, d.B, d.C, d.mean, d.rm); };
      w.onerror = () => { if (this.ready < SOIL_N && this.mode === 'worker') { this.worker = null; this._steps(this.ready); } };
      w.postMessage({ size: SOIL_SIZE });
    } catch (e) { this._steps(0); }
  }
  // fallback: one soil per timer tick on the main thread
  _steps(from) {
    this.mode = 'steps'; setTexSize(SOIL_SIZE);
    const go = (i) => { if (i >= SOIL_N) return; const p = packSoil(SOIL_KEYS[i]); this.put(i, p.A, p.B, p.C, p.mean, p.rm); setTimeout(() => go(i + 1), 40); };
    setTimeout(() => go(from), 400);
  }
}
