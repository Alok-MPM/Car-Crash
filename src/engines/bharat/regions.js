// REGIONS: what the ground is made of and what grows on it, anywhere in Bharat.
//  The soil colours are EdgeSoil's own (Gemini's soil profiles): dry loam, garden soil, tilled soil, wet mud. They are NEVER painted over: the ground colour returned here is always the soil's own colour
//  (rock and snow excepted). Grass and crops are blades (instanced geometry) that grow OUT of that soil, in their own green; what is growing is told only by the cover code. The only green on the ground
//  itself is the far-away average (the ground shader mixes the blade area in with distance, because beyond about 20 m there are no blades to draw): never near the camera.
//    arid   Thar, Kutch, Ladakh-Spiti, the Deccan rain-shadow -> dry cracked loam, bare or thorny scrub
//    alluvial  Indo-Gangetic plain -> garden / tilled loam, the farmland (small fields: ploughed, young crop, ripe crop / stubble, fallow, with grass bunds between them)
//    humid  Assam, Bengal, Konkan, Kerala, the Terai -> wetter, darker soil, thick ground cover
//    hills / mountains -> leaf-litter forest floor, meadow, bare rock, scree, snow by height and slope
//  Bihar (the first state layer) has its own provinces: the pale silty khadar by the rivers, the black clay of the tal (Barh-Mokama, Kanwar), the red laterite of the south hills and the Kaimur plateau,
//  the dark wet Terai under Nepal. Rivers add their own sand (rivers.js).
//  Moisture is a static regional value for now (no rain / water here: the water engine comes later and will move `wet` through setSeason()).
import { SI, SN, SMAX, DUMP } from './soilset.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash2 = (i, j) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1), su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv) * 2 - 1;
}
// a soft elliptical blob: 1 at the centre, 0 outside
const blob = (lat, lon, c) => { const a = (lat - c[0]) / c[2], b = (lon - c[1]) / c[3]; return Math.exp(-(a * a + b * b)); };
// [lat, lon, sigma lat, sigma lon, strength]
const ARID = [[27.2, 71.0, 3.0, 3.4, 1.0], [23.7, 69.9, 1.5, 2.3, 0.95], [25.3, 71.0, 2.2, 1.8, 0.5], [33.6, 77.8, 2.0, 2.8, 0.85], [32.2, 78.2, 1.3, 1.6, 0.7], [15.0, 77.2, 1.8, 2.2, 0.62], [18.6, 75.8, 1.3, 1.9, 0.38], [11.2, 78.3, 1.1, 1.2, 0.3], [30.0, 75.3, 1.2, 1.5, 0.32], [26.0, 74.8, 2.0, 2.0, 0.3]];
const HUMID = [[26.2, 92.4, 2.2, 3.6, 0.95], [22.8, 88.8, 1.6, 2.0, 0.75], [15.2, 74.1, 5.0, 0.7, 0.9], [10.4, 76.4, 2.4, 0.8, 0.95], [20.6, 85.6, 1.8, 1.8, 0.45], [27.0, 85.0, 0.6, 3.2, 0.42], [27.2, 88.5, 0.9, 0.9, 0.7], [12.0, 92.7, 3.0, 1.0, 0.9], [19.0, 82.0, 2.0, 1.6, 0.3]];
// Bihar: black clay depressions (tal / chaur): [lat, lon, sigma lat, sigma lon, strength]
const TAL = [[25.45, 85.95, 0.16, 0.5, 1.0], [25.6, 86.1, 0.12, 0.3, 0.9], [25.38, 85.3, 0.12, 0.3, 0.7], [26.0, 86.6, 0.3, 0.5, 0.45], [26.55, 85.55, 0.2, 0.3, 0.35]];

// Dense jungle belts [lat, lon, sigma lat, sigma lon, strength]: Claude's own layout from the real forest tracts (a short, approximate version, not survey data): the Valmiki / West Champaran Terai, the Kaimur,
// Gaya-Nawada-Jamui and Munger-Banka hill forests of Bihar, then Chota Nagpur, Simlipal, Bastar, Kanha, the Sundarbans, Corbett, the North East and the Ghats. Besides these, wet country (low aridity) grows
// jungle on its hills and in large patches, and patches of jungle stand along the rivers. Jungle soil lies where this is high; the mountain soils (modules/mountainsoil.js) read it as c.forest.
const FOREST = [[27.35, 84.05, 0.28, 0.34, 1.0], [26.5, 87.25, 0.14, 0.7, 0.45], [24.98, 83.75, 0.3, 0.45, 0.7], [24.75, 85.85, 0.3, 0.6, 0.7], [24.95, 86.5, 0.2, 0.3, 0.55], [22.6, 85.3, 0.8, 0.9, 0.9],
  [21.8, 86.3, 0.4, 0.5, 0.85], [19.4, 81.8, 1.3, 1.3, 0.9], [22.4, 80.6, 0.8, 1.2, 0.8], [21.95, 89.0, 0.35, 0.6, 1.0], [29.5, 78.9, 0.35, 0.8, 0.85], [27.0, 94.0, 1.3, 2.0, 0.95], [25.6, 91.4, 0.5, 1.0, 0.9],
  [15.2, 74.4, 4.5, 0.55, 0.95], [10.4, 76.6, 2.2, 0.6, 0.95], [12.0, 92.7, 3.0, 0.7, 0.9], [27.0, 88.5, 0.5, 0.6, 0.85], [31.0, 77.0, 0.8, 1.6, 0.55]];
export const COVER = { BARE: 0, GRASS: 0.25, PLOUGHED: 0.5, CROP: 0.75, RIPE: 1 };

// EdgeSoil's soil colours (linear): dry loam sRGB (158,123,86), garden soil (124,92,62), tilled soil (102,71,47), wet mud
export const SOIL = { dry: [0.342, 0.198, 0.093], garden: [0.202, 0.107, 0.048], tilled: [0.133, 0.063, 0.028], mud: [0.062, 0.042, 0.024] };
const LATERITE = [0.30, 0.115, 0.055], TALC = [0.07, 0.06, 0.05], PALE = [0.30, 0.25, 0.18];
// dead leaf litter of a forest floor (brown, linear). Grass and crop colours are not here: they belong to the blades (grass shader) and the far-away average (ground shader).
const LITTER = [0.07, 0.065, 0.04];

export class Regions {
  constructor() { this.season = 0; this._f = [0, 0, 0, 0]; this.sw = new Float32Array(SMAX + 1); this.tone = 1; this.nbv = 0; this.mountainSoil = null; this._wm = 0; this._mm = 0; this._mc = { put: (name, w) => { const i = SI[name]; if (i !== undefined && w > 0) { this.sw[i] = w; this._wm += w; this._mm |= 1 << i; } } }; }
  // THE DOOR FOR THE MOUNTAIN SOILS (Alok's two): a function fn(c) called for every ground sample in the mountains (above 450 m, Bihar frame), AFTER the plain's soils have faded out and the rock /
  // snow shares are known, BEFORE the rock and snow take their share. c = { e (m above sea), lat, ny (1 = flat), steep (0..1), rockK, snow, alp (0..1 alpine), n1, n2 (noise -1..1), m (moisture),
  // gx, gy (global pixel), put(name, weight) }. It writes the weight of each of its soils with c.put('his_soil_key', w); the keys are those of the installed soil set (src/modules/soilset.js: the two
  // mountain soils are entries of that set like the others; an unknown key is ignored), weights summing to <= 1 - rockK - snow. c is ONE object reused for every sample: read it, never keep it.
  // The ground window, the chunk colours and the HUD name all read the weights afterwards, nothing else has to change.
  // Install with Bharat.setMountainSoil(fn); null removes it. Until then the mountains are rock / scree / snow and the forest floor as before.
  setMountainSoil(fn) { this.mountainSoil = fn || null; }
  setSeason(wet) { this.season = wet; }                       // -1 .. +1, added to the moisture of every place (the water engine will drive this)
  // the part of the climate that changes over hundreds of km (monsoon belts, deserts): aridity before the height terms. Cheap to cache per chunk.
  base(lat, lon) {
    let a = 0.3;
    for (const c of ARID) a += c[4] * blob(lat, lon, c) * 0.62;
    for (const c of HUMID) a -= c[4] * blob(lat, lon, c) * 0.5;
    return a;
  }
  // a field of about 60 x 40 m: its row / column in a slightly rotated, warped grid, how far it is from its edge (0 .. 0.5) and its two random numbers
  _field(gx, gy) {
    const w1 = 0.5 * vnoise(gx * 0.17, gy * 0.17) + 0.14 * vnoise(gx * 0.9 + 5, gy * 0.9 - 2), w2 = 0.5 * vnoise(gx * 0.17 + 9, gy * 0.17 + 3) + 0.14 * vnoise(gx * 0.9 - 7, gy * 0.9 + 4);   // crooked edges
    const u0 = (gx * 0.9 + gy * 0.43) * 0.52 + w1, v0 = (gy * 0.9 - gx * 0.43) * 0.8 + w2;
    const iu = Math.floor(u0), iv = Math.floor(v0), fu = u0 - iu, fv = v0 - iv, f = this._f;
    f[0] = hash2(iu, iv); f[1] = hash2(iu + 77, iv - 31); f[2] = hash2(Math.floor(iu / 4) + 500, Math.floor(iv / 4) - 200);
    f[3] = Math.min(fu, 1 - fu, fv, 1 - fv);
    return f;
  }
  // ground at a point (a0 = base(lat, lon)). gx, gy: absolute global pixel coordinates (so fields are the same in every frame); e: metres above sea level; ny: slope (1 = flat).
  // res: metres between the samples (0.5 for the soil window, 4 .. 128 for the terrain chunks): detail smaller than that is averaged away, so a far chunk is not speckled.
  // out: [r, g, b (colour, before the lawn shader's own tint), moisture 0..1, cover code 0..1, hard 0/1]
  // kh: how much of the plain is young river alluvium (0 .. 1, from rivers.khadar). Besides the colour this fills this.sw: the weight of each soil of the installed soil set here (soilset.js, sums to <= 1)
  at(a0, lat, e, ny, gx, gy, out, res = 0.5, kh = 0.4) {
    const lon = gx / 1048576 * 360 - 180;                                  // pixel -> degrees (zoom 12, 256 px tiles)
    let A = a0 + sstep(2800, 4300, e) * 0.35 * (lat > 29 ? 1 : 0.4) - sstep(900, 2200, e) * (1 - sstep(2800, 3600, e)) * 0.18;   // high and dry: Ladakh, Spiti; mid-height mountains catch the rain
    A = clamp(A, 0, 1);
    const moistBase = clamp(0.5 - 0.5 * A + 0.03 + this.season * 0.3, 0.04, 0.9);
    const n1 = vnoise(gx * 0.33, gy * 0.33), n2 = vnoise(gx * 1.9 + 4.2, gy * 1.9 - 7.7), nf = vnoise(gx * 0.07 + 40, gy * 0.07 + 11), nb = vnoise(gx * 0.8 + 90, gy * 0.8 + 3);
    const nM = vnoise(gx * 0.012 + 3, gy * 0.012 - 5), nA = vnoise(gx * 0.03 - 8, gy * 0.03 + 2);          // 3 km and 1 km patches
    const steep = clamp((1 - ny - 0.1) / 0.32, 0, 1);
    const tone = 0.9 + 0.1 * n2 + 0.08 * nM;
    let m = moistBase + 0.06 * n1;
    // ---- the soil itself: dry loam -> garden soil -> tilled / wet mud with moisture, then the province tints
    let soil = mixc(SOIL.dry, SOIL.garden, sstep(0.08, 0.45, m));
    soil = mixc(soil, SOIL.tilled, sstep(0.5, 0.8, m) * 0.7);
    soil = mixc(soil, SOIL.dry, sstep(0.6, 0.95, A) * 0.6);                 // desert: pale loam again
    const bihar = lat > 24.2 && lat < 27.6 && lon > 83.2 && lon < 88.4;
    let tal = 0, lat3 = 0;
    if (bihar) {
      for (const c of TAL) { const w = c[4] * blob(lat, lon, c); if (w > tal) tal = w; }
      tal *= 1 - sstep(60, 110, e);
      lat3 = lat < 25.4 ? sstep(110, 240, e + 40 * nM) : 0;                 // south: lateritic red ground on the highlands (Gaya, Nawada, Jamui, Kaimur, Rohtas)
      soil = mixc(soil, PALE, 0.22 * sstep(0.1, 0.9, nA * 0.5 + 0.5) * (1 - tal));      // sandy-silty pale patches of the plain
      soil = mixc(soil, TALC, tal * 0.75);
      soil = mixc(soil, LATERITE, lat3 * 0.65);
      if (lat > 26.75 && e < 160) { soil = mixc(soil, SOIL.tilled, 0.3); m = Math.min(0.9, m + 0.06); }   // the Terai: dark, damp
      m = Math.min(0.9, m + 0.14 * tal);
    }
    // ---- what covers it
    // ---- jungle (0..1): the named belts, wet country's hills and patches, jungle patches beside the rivers; none above the tree line or in the desert
    let forest = 0;
    for (const c of FOREST) { if (Math.abs(lat - c[0]) > 3.2 * c[2] || Math.abs(lon - c[1]) > 3.2 * c[3]) continue; const w = c[4] * blob(lat, lon, c); if (w > forest) forest = w; }
    { const hum = 1 - sstep(0.16, 0.42, A), gen = hum * sstep(0.1, 0.55, nM * 0.9 + nA * 0.5 + (1 - ny) * 9), rj = sstep(0.5, 0.78, kh) * sstep(0.04, 0.36, nA * 0.7 + nb * 0.4) * (1 - sstep(0.5, 0.8, A)) * sstep(0.08, 0.14, Math.hypot(lat - 25.65, lon - 85.17));   // patches of jungle along the rivers, none on the Patna - Hajipur - Sonpur home ground
      forest = Math.max(forest * (0.7 + 0.5 * sstep(-0.5, 0.5, nM + 0.4 * nA)), gen, rj); }
    forest = clamp(forest, 0, 1) * (1 - sstep(2900, 3700, e)) * (1 - sstep(0.6, 0.85, A));
    const cultivable = ny > 0.985 && e < 800 && A < 0.78 && tal < 0.55 && forest < 0.35;       // flat low ground that is not desert, a clay pan or jungle: the farmland
    const f = (nf + 1) * 0.5;
    let cover = COVER.GRASS, g, fdv = null, cvv = -1, ampv = 0, bundv = 0;
    // grass: blades over the soil (drawn as geometry; the ground colour stays the soil). Aridity thins it and thorny scrub fades into bare ground.
    if (A > 0.7) cover = COVER.BARE;                                        // desert: bare cracked loam
    else if (A > 0.5) cover = sstep(0.5, 0.7, A) > 0.5 ? COVER.BARE : COVER.GRASS;
    const g0 = soil;
    g = g0;
    if (cultivable) {
      // small fields (60 x 40 m): ploughed, young crop, ripe crop / stubble, fallow; grass bunds between them. Only the cover code and the soil tone differ: the crop itself is blades.
      const fd = this._field(gx, gy), amp = 1 - sstep(10, 22, res);
      const k = fd[0] * 0.6 + fd[2] * 0.4, mm = clamp(m + (fd[1] - 0.5) * 0.14, 0.04, 0.9);
      const tilledS = mixc(soil, SOIL.tilled, 0.4 + 0.25 * fd[1]);
      let c = tilledS, cv;
      if (k < 0.27) cv = COVER.PLOUGHED;
      else if (k < 0.54) cv = COVER.CROP;
      else if (k < 0.74) cv = COVER.RIPE;
      else { cv = COVER.GRASS; c = soil; }
      const bund = (1 - sstep(1, 3, res)) * (1 - sstep(0.03, 0.09, fd[3]));     // bunds are thinner than a far vertex spacing: only where the ground is sampled finely
      if (bund > 0.01) { c = soil; if (bund > 0.5) cv = COVER.GRASS; }
      const avg = mixc(soil, SOIL.tilled, 0.3);
      c = mixc(c, avg, 0.3);                                                    // fields differ a little in tone, not like painted tiles
      g = amp < 1 ? mixc(avg, c, amp) : c; cover = amp > 0.35 ? cv : COVER.CROP; m = mm;
      fdv = fd; cvv = cv; ampv = amp; bundv = bund;   // far chunks: the average of a farmland is a crop (the shader mixes the green in with distance)
    } else if ((e > 180 && ny > 0.8 && A < 0.5) || forest > 0.4) {
      cover = COVER.GRASS; g = mixc(g, mixc(LITTER, soil, 0.25), sstep(180, 520, e) * 0.7);          // forest floor: leaf litter (brown) over the soil
    }
    // forest belts and meadow with height (the trees themselves come with the forest layer)
    if (A < 0.6) g = mixc(g, mixc(LITTER, soil, 0.2), sstep(1500, 2000, e) * (1 - sstep(3000, 3400, e)) * 0.8);
    // ---- the soil set's soils: which one lies here (weights; the colour and moisture they give are put together in terrain.js once the rivers have added theirs)
    const W = this.sw; W.fill(0);
    const inB = sstep(23.9, 24.5, lat) * (1 - sstep(27.4, 28.0, lat)) * sstep(82.6, 83.4, lon) * (1 - sstep(88.2, 88.9, lon));
    if (inB > 0.01) {
      // young river alluvium (khadar, pale silt) near the big rivers, the older brown bhangar terraces and the plateau away from them; the line between them is ragged, never a ruled edge
      const nK = 0.12 * vnoise(gx * 0.004 + 11, gy * 0.004 - 3) + 0.06 * vnoise(gx * 0.03 + 2, gy * 0.03 + 8);
      const khW = sstep(0.36, 0.62, kh + nK) * (1 - lat3);
      const wTal = sstep(0.2, 0.6, tal);
      let wK = khW * (1 - wTal), wB = (1 - khW) * (1 - wTal), wT = wTal, wP = 0, wD = 0;
      if (cvv >= 0) {
        // farmland: a ploughed field is ploughed soil; some standing crop fields (the wetter, lower and river-side ones) are puddled paddy mud; the rest is the plain's own soil. Far away: the average of these.
        const pad = Math.min(0.9, 0.12 + 0.55 * clamp((m - 0.3) / 0.25, 0, 1) + 0.3 * kh);
        let fP = 0, fD = 0;
        const fE = sstep(0.04, 0.085, fdv[3]);                                  // the edge of a field is a smooth ramp over 2 m, not a stair of 0.5 m cells (the bund between fields is the plain's own soil)
        if (cvv === COVER.PLOUGHED) fP = fE;
        else if (cvv === COVER.CROP && fdv[1] < pad) fD = fE;
        const aP = ampv * fP + (1 - ampv) * 0.12, aD = ampv * fD + (1 - ampv) * Math.min(0.16, pad * 0.2), keep = 1 - aP - aD;
        wK *= keep; wB *= keep; wT *= keep; wP = aP; wD = aD;
      }
      W[SI.khadar ?? DUMP] = wK * inB; W[SI.bhangar ?? DUMP] = wB * inB; W[SI.tal_clay ?? DUMP] = wT * inB; W[SI.ploughed ?? DUMP] = wP * inB; W[SI.paddy ?? DUMP] = wD * inB;   // a name the installed soil set does not have goes to the dump slot (ignored)
    }
    if (inB < 0.99) {
      // THE REST OF INDIA ("sab jagah"): there is no soil survey in here, so this is a simple stand-in rule with Alok's plain soils: river country is khadar, the desert is dry sand, farmland has ploughed
      // and paddy fields, everything else is the old bhangar plain. Only 0.62 of the ground, so the region's own colour (red, black, pale) still shows through.
      const out1 = (1 - inB) * 0.62, khW = sstep(0.4, 0.66, kh), dry = sstep(0.62, 0.8, A);
      let wK = khW * (1 - dry), wS = dry, wB = (1 - khW) * (1 - dry), wP = 0, wD = 0;
      if (cvv >= 0) {
        const pad = clamp((m - 0.3) / 0.25, 0, 1) * 0.7 + 0.1, fE = sstep(0.04, 0.085, fdv[3]);
        if (cvv === COVER.PLOUGHED) wP = fE * ampv + (1 - ampv) * 0.12;
        else if (cvv === COVER.CROP && fdv[1] < pad) wD = fE * ampv + (1 - ampv) * 0.1;
        const keep = 1 - wP - wD; wK *= keep; wS *= keep; wB *= keep;
      }
      const add = (k, w) => { const i = SI[k]; if (i !== undefined) W[i] += w * out1; };
      add('khadar', wK); add('dry_sand', wS); add('bhangar', wB); add('ploughed', wP); add('paddy', wD);
    }
    // rocky heights and steep faces. No snow and no bare hard sheet (Alok, 2026-12-22): it is all stony mountain soil, the real rocks lie on it, and snow / glaciers will come from his weather and water later. The designed Himalaya of the north (design.js, "sankshipt roop": a short range, so its rock line stands lower than the real one) starts these 550 m lower;
    // the plain's soils end where the mountains begin (above about 450 m they fade out, the forest floor / meadow / scree / snow ground takes over)
    const dn = bihar && lat > 26.3 ? 550 : 0;
    if (bihar && e > 450) { const mt = 1 - sstep(450, 1000, e); if (mt < 1) for (let i = 0; i < SN; i++) W[i] *= mt; }
    const rockC = mixc([0.2, 0.19, 0.18], [0.26, 0.23, 0.2], (n2 + 1) * 0.5);
    const alp = sstep(3200 - dn, 4300 - dn, e);                             // alpine: thin meadow and scree, no grass blades higher up
    if (alp > 0) { g = mixc(g, rockC, alp * 0.55); if (alp > 0.6) cover = COVER.BARE; }
    const rockK = Math.max(sstep(4200 - dn, 4900 - dn, e), steep * 0.95);
    const hard = 0, snow = 0;
    g = mixc(g, rockC, rockK * 0.6);
    if (rockK > 0.4) { cover = COVER.BARE; m = 0.4; }                        // rocky ground: no grass, not mud
    if (this.mountainSoil && (e > 450 || ny < 0.985 || forest > 0.04)) {
      // the soil set's mountain / forest soils (Jungle, Shivalik, Sukha Pahad): the function writes its weights with c.put; whatever it puts takes that share of the ground from the plain's soils
      const c = this._mc; c.e = e; c.lat = lat; c.lon = lon; c.ny = ny; c.steep = steep; c.rockK = rockK; c.snow = snow; c.alp = alp; c.n1 = n1; c.n2 = n2; c.m = m; c.gx = gx; c.gy = gy; c.A = A; c.forest = forest; c.kh = kh; c.cult = cultivable ? 1 : 0;
      this._wm = 0; this._mm = 0; this.mountainSoil(c);
      if (this._wm > 0) { const k = 1 - Math.min(1, this._wm), mm = this._mm; for (let i = 0; i < SN; i++) if (!((mm >> i) & 1)) W[i] *= k; }
    }
    if (rockK > 0.001) {                                                        // rocky ground is soil too: the dry, stony mountain soil takes it over
      const d = SI.sukha_pahad;
      if (d !== undefined) { for (let i = 0; i < SN; i++) if (i !== d) W[i] *= 1 - rockK; W[d] += (1 - W[d]) * rockK; }
    }
    this.lastSoil = soil;                                                       // the bare soil colour here (clods thrown by a wheel are this colour, whatever grows on it)
    this.tone = tone; this.nbv = 0.05 * nb;
    out[0] = g[0] * tone; out[1] = g[1] * tone; out[2] = g[2] * tone;
    out[3] = clamp(m + 0.05 * nb, 0.03, 0.95); out[4] = cover; out[5] = hard;
    return out;
  }
}
function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
