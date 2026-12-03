// Web Worker entry: bakes the twelve soil textures off the main thread (no frame is ever spent on it) and posts them back one by one (transferred, not copied).
import { SOIL_KEYS, packSoil, setTexSize } from './soiltex.js';
self.onmessage = (e) => {
  setTexSize(e.data.size || 256);
  for (let i = 0; i < SOIL_KEYS.length; i++) {
    const p = packSoil(SOIL_KEYS[i]);
    self.postMessage({ i, A: p.A, B: p.B, C: p.C, mean: p.mean, rm: p.rm, size: p.size }, [p.A.buffer, p.B.buffer, p.C.buffer]);
  }
};
