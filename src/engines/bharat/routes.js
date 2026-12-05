// ROUTES: the test highway and the home zone.
//   The highway is a hand-placed ALIGNMENT (not the surveyed NH route): waypoints [lat, lon, curve radius m] with straight legs between them and circular arcs at the bends.
//   Patna -> Gandhi Setu (the Ganga) -> Hajipur -> Muzaffarpur, about 70 km, so a drive at 150 km/h takes about 28 minutes. Every curve is a wide one (radius 2 km and more, as on a real expressway) so a car at 400 km/h can still hold it. The real OSM route replaces this later.
//   ZONE: the launch home zone (Patna - Hajipur - Sonpur, where the Ganga and the Gandak meet): a dense 3 km core and a sparse 12 km ring, drawn on the maps.
export const ZONE = { name: 'Patna - Hajipur - Sonpur', lat: 25.655, lon: 85.185, r1: 3000, r2: 12000 };

export const HIGHWAYS = [{
  id: 'ptm',
  name: 'Patna - Muzaffarpur test highway',
  from: 'Patna', to: 'Muzaffarpur',
  pts: [
    [25.5750, 85.1000, 0],      // Patna (west end)
    [25.6050, 85.1850, 2500],   // gentle bend towards the Ganga
    [25.7050, 85.2080, 3000],   // long straight over the Ganga, wide bend on the Hajipur side
    [25.7600, 85.2700, 4000],   // wide sweeping curve
    [25.8300, 85.2800, 3000],
    [25.9300, 85.3500, 4000],   // long straight
    [26.0100, 85.3300, 3000],
    [26.0800, 85.3700, 2500],
    [26.1050, 85.3640, 0],      // Muzaffarpur (south entry)
  ],
  limit: 100,                   // km/h on the open highway (4-lane NH, cars)
  limitTown: 60,                // first / last 1.5 km and on bridges
}];
