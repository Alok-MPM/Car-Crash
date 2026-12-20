// SLOT: the soils that lie on the map. Empty until Alok's upgraded Bihar soils (and the two mountain soils) are put in here.
//   Replace this file with one that default-exports a soil set. The exact format is the contract at the top of src/engines/bharat/soilset.js and in docs/PLUGIN_SLOTS.md:
//     export default { name: 'Bihar soils', size: 256, soils: [ { key: 'khadar', name: 'Khadar alluvium', moisture: 0.16, colour: { dry: [r,g,b], wet: [r,g,b] }, bake(size) { ... return { A, B, C } } }, ... ] };
//   The keys that the map places by itself: khadar, bhangar, tal_clay, ploughed, paddy (the plain) and river_bank, dry_sand, pebble_bed, flood_mud, damp_sand, waterline_mud (the river beds), ghat_path (later).
//   Any other key (the two mountain soils) is filled by the mountain soil function (mountainsoil.js). While this slot is empty the ground uses flat stand-in colours, no texture, no physics.
export default null;
