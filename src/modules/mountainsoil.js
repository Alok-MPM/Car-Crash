// WHERE THE THREE MOUNTAIN / FOREST SOILS LIE (Alok's rules of 2026-12-20, placed by Claude):
//   jungle       dense jungle on low and gentle ground                                  (the forest belts of regions.js: Valmiki, Terai, Kaimur, Chota Nagpur, Sundarbans, the Ghats, the North East ... and jungle by the rivers)
//   shivalik     hills and slopes where rain falls and trees / plants grow: the hill jungle
//   sukha_pahad  mountains and slope areas where trees and plants are few: dry, bare, high ground (Ladakh, Spiti, dry ridges) and the steep slopes of any hill
// The rivers keep their own soils (rivers.js writes the beds after this), rocky heights and faces go over to Sukha Pahad (regions.js), and whatever is written here takes that share of the plain's soils.
// c: { e (m), lat, lon, ny (1 = flat), steep, rockK, snow, alp, A (aridity 0..1), forest (jungle density 0..1), m (moisture), kh, cult, n1, n2, gx, gy, put(key, weight) } : ONE reused object, read it, never keep it.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export default function (c) {
  const treeline = 1 - ss(2900, 3700, c.e);                          // no trees above about 3,000 - 3,700 m
  const rain = 1 - ss(0.2, 0.55, c.A);                               // rain country: low aridity
  const bare = ss(0.08, 0.24, 1 - c.ny) * (1 - 0.6 * c.forest);      // a steep slope (about 23 .. 40 degrees) holds few plants, less so inside a jungle belt
  const trees = clamp(Math.max(c.forest, rain * 0.85 * (1 - c.alp)) * treeline, 0, 1) * (1 - 0.8 * bare);   // how much plant cover grows here
  const slope = ss(0.012, 0.06, 1 - c.ny);                           // a slope area (not the flat plain)
  const high = ss(350, 750, c.e);                                    // mountain country, also its flat valley floors and plateaus
  const hill = Math.max(slope * ss(40, 140, c.e), high);             // hill or mountain ground
  const wJ = c.forest * (1 - hill);                                  // jungle on the low, gentle ground
  const wS = hill * trees;                                           // hills with rain and trees: Shivalik (hill jungle)
  const wD = hill * (1 - trees);                                     // hills with few trees: Sukha Pahad
  if (wJ > 0.003) c.put('jungle', wJ);
  if (wS > 0.003) c.put('shivalik', wS);
  if (wD > 0.003) c.put('sukha_pahad', wD);
}
