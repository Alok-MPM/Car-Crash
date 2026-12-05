// BHARAT UI: the position strip (lat / lon / height / distance driven / ground / the river under the car) and the developer panel
//   (Bihar relief map with the rivers, the rivers with their width and depth, stand at a place or on a river to look at it, check the fetched heights against known real heights, terrain loader state).
//   The panel is an inspection tool for the builder; the game itself has no teleport (the player drives).
import { KNOWN, PLACES, HOME, LEGACY, inBihar } from '../engines/bharat/bharat.js';
import { BRIDGES } from '../engines/bharat/bihardata.js';
import { BiharMap } from './biharmap.js';
import { initMiniMap } from './minimap.js';
import { initTripCalc } from './tripcalc.js';
import { ZONE } from '../engines/bharat/routes.js';

const CSS = `
#bhHud{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(46px + var(--sab,0px));z-index:6;pointer-events:none;display:none;padding:5px 12px;background:rgba(10,11,13,.66);border:1px solid rgba(255,255,255,.1);border-radius:20px;font:600 12.5px/1.25 system-ui,sans-serif;letter-spacing:.02em;color:#eceef1;white-space:nowrap;max-width:94vw;overflow:hidden;text-overflow:ellipsis}
#bhHud b{color:var(--accent,#f5c400);font-weight:700}#bhHud i{font-style:normal;color:#8d939c}
#bhSheet{position:fixed;z-index:30;inset:calc(54px + var(--sat,0px)) calc(14px + var(--sar,0px)) calc(14px + var(--sab,0px)) calc(14px + var(--sal,0px));background:rgba(10,11,13,.97);border:1px solid rgba(255,255,255,.12);overflow:auto;-webkit-overflow-scrolling:touch;padding:16px 18px;display:none;color:#eceef1;font:14px/1.4 system-ui,sans-serif}
#bhSheet h3{margin:0 0 4px;font-size:24px;font-style:italic;font-weight:900;letter-spacing:.05em;text-transform:uppercase}
#bhSheet h4{margin:18px 0 8px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#8d939c}
#bhSheet .x{position:absolute;right:12px;top:12px;width:42px;height:42px;border-radius:50%;font-size:20px;padding:0}
#bhSheet .note{color:#8d939c;font-size:12.5px;margin:0 0 6px;max-width:70ch}
#bhSheet .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:8px}
#bhSheet .pl{text-align:left;padding:9px 11px;border-radius:6px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);color:#eceef1;font:inherit;min-height:48px}
#bhSheet .pl b{display:block;font-size:14px}#bhSheet .pl small{display:block;color:#8d939c;font-size:11.5px}
#bhSheet .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
#bhSheet input{background:#14161a;border:1px solid rgba(255,255,255,.18);color:#eceef1;border-radius:6px;padding:9px 10px;font:inherit;width:130px}
#bhSheet .go{background:var(--accent,#f5c400);color:#000;border:0;border-radius:6px;padding:10px 16px;font-weight:700}
#bhSheet table{border-collapse:collapse;width:100%;max-width:640px;font-size:13px}#bhSheet td,#bhSheet th{padding:5px 8px;border-bottom:1px solid rgba(255,255,255,.08);text-align:left}
#bhSheet canvas{width:100%;max-width:880px;height:auto;display:block;border:1px solid rgba(255,255,255,.14);border-radius:6px;background:#0d0f12}
#bhSheet .rv{display:grid;grid-template-columns:1fr auto;gap:2px 10px;align-items:center;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.08);max-width:880px}
#bhSheet .rv b{font-size:14.5px}#bhSheet .rv small{color:#8d939c;font-size:11.5px;display:block;line-height:1.35}
#bhSheet .rv button{background:rgba(255,255,255,.07);color:#eceef1;border:1px solid rgba(255,255,255,.16);border-radius:6px;padding:9px 14px;font-weight:700}
#bhSheet .ok{color:#46c37b}#bhSheet .bad{color:#e5484d}
#bhSheet pre{margin:0;font:12px/1.5 ui-monospace,monospace;color:#cfd3d9;white-space:pre-wrap}
`;

const fmtLL = (lat, lon) => Math.abs(lat).toFixed(4) + '°' + (lat >= 0 ? 'N' : 'S') + ' ' + Math.abs(lon).toFixed(4) + '°' + (lon >= 0 ? 'E' : 'W');

export function initBharatUI({ bharat, getPlayer, getView, toast, $, inMenu }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const hud = document.createElement('div'); hud.id = 'bhHud'; document.body.appendChild(hud);
  const btn = document.createElement('button'); btn.id = 'bBharat'; btn.textContent = 'Bharat';
  const tb = $('topbtns'); if (tb) tb.appendChild(btn);
  const sh = document.createElement('div'); sh.id = 'bhSheet'; document.body.appendChild(sh);
  let open = false, t = 0, map = null, mapBase = null, mapT = 0, hwPoly = null;

  const stats = () => { const s = bharat.stats(); return `status      ${bharat.status}${bharat.on ? (bharat.atHome ? ' (home frame, old proving ground present)' : ' (away from home)') : ''}\nheight tiles  loaded ${s.tilesLoaded}   failed ${s.tilesFailed}   asked ${s.tilesReq}\nterrain     chunks ${s.chunks}   visible ${s.leaves}   built ${s.built}   ${s.pending ? 'building...' : 'complete'}\nre-centres  ${s.rebases}   ground cells ${s.win}`; };
  function render() {
    const p = getPlayer(), here = p ? bharat.geo(p.body.pos[0], p.body.pos[1], p.body.pos[2]) : null;
    const rl = bharat.rivers.list(), qn = (q) => (q === 3 ? 'real route (OpenStreetMap)' : q === 1 ? 'Natural Earth route (about 1 km)' : 'hand-placed route (approximate)');
    sh.innerHTML = `<button class="x" id="bhX">✕</button><h3>Bihar</h3>
<p class="note">Real ground, 1 : 1, state by state: Bihar first. The game has no teleport for the player: you drive. This panel is the builder's inspection tool.</p>
${bharat.on ? '' : '<p class="note bad">Height data is not available right now (no network or tile server blocked): the old flat ground is in use. It keeps retrying by itself.</p>'}
<h4>Now</h4><pre id="bhNow">${here ? fmtLL(here.lat, here.lon) + '   height ' + here.alt.toFixed(0) + ' m' : ''}</pre>
<h4>Map of Bihar (tap a spot to stand there)</h4>
<canvas id="bhMap"></canvas><p class="note" id="bhMapNote"></p>
<h4>Rivers: width and depth of each channel</h4>
<p class="note">${bharat.rivers.status}. Width changes along each river (tributaries add to its flow); the pool depths are estimates because nobody has surveyed them. The channels are dry for now, the water engine comes later and fills them.</p>
<div id="bhRivers">${rl.map((r) => `<div class="rv"><div><b>${r.name}</b> ${r.hi}<small>width ${Math.round(r.Wmin) === Math.round(r.Wmax) ? Math.round(r.W) : Math.round(r.Wmin) + ' - ' + Math.round(r.Wmax)} m along its course · deepest pool ${r.D.toFixed(1)} m below the bank top (the dry-season water stands ${(r.D * 0.4).toFixed(1)} m below it)${r.bar > 0 ? ' · sand bars ' + r.bar.toFixed(1) + ' m above the water' : ''}${r.braid > 0.3 ? ' · braided (threads and islands)' : ''} · ${r.len.toFixed(0)} km in the map area<br>${r.basis === 'anchored' ? 'width anchored to real bridges / barrages / gauge reports' : 'width ESTIMATED (no measured width found)'} · ${qn(r.q)}${r.source ? ' · from ' + r.source : ''}${r.facts ? '<br>' + r.facts : ''}</small></div><button data-id="${r.id}">Stand here</button></div>`).join('')}</div>
<h4>Bridges planned (nothing built yet, roads come later)</h4>
<table id="bhBridges">${BRIDGES.map((b) => `<tr><td>${b.name}</td><td>${(b.len / 1000).toFixed(2)} km</td><td>${b.note}${b.approx ? ' (position approx.)' : ''}</td></tr>`).join('')}</table>
<h4>Places</h4>
<div class="grid" id="bhPlaces">${PLACES.map((q, i) => `<button class="pl" data-i="${i}"><b>${q[0]}</b><small>${q[3]}</small></button>`).join('')}</div>
<h4>Go to lat / lon (inspection, Bihar only)</h4>
<div class="row"><input id="bhLat" inputmode="decimal" placeholder="lat  26.1209"><input id="bhLon" inputmode="decimal" placeholder="lon  85.3647"><button class="go" id="bhGo">Go</button></div>
<h4>Loader</h4><pre id="bhStats">${stats()}</pre>
<h4>Check heights against the real world</h4>
<div class="row"><button class="go" id="bhCheck">Run height self-check</button><span class="note" id="bhCheckNote"></span></div>
<table id="bhTable"></table>`;
    startMap();
    sh.querySelector('#bhX').onclick = () => close();
    sh.querySelector('#bhGo').onclick = async () => { const la = parseFloat(sh.querySelector('#bhLat').value), lo = parseFloat(sh.querySelector('#bhLon').value); if (!(la > 24 && la < 27.9 && lo > 83 && lo < 88.7)) { toast('Only Bihar so far: latitude 24.3 - 27.5, longitude 83.3 - 88.3', 'Go to'); return; } close(); await bharat.teleport(la, lo, 0); };
    for (const b of sh.querySelectorAll('#bhRivers button')) b.onclick = async () => { const q = bharat.rivers.stand(b.dataset.id); if (!q) { toast('No part of this river lies inside the map area', 'Rivers'); return; } close(); await bharat.teleport(q.lat, q.lon, 0); toast('On the river bank', b.dataset.id); };
    for (const b of sh.querySelectorAll('.pl')) b.onclick = async () => { const q = PLACES[+b.dataset.i]; close(); await bharat.teleport(q[1], q[2], 0); toast(q[0], q[3]); };
    sh.querySelector('#bhCheck').onclick = async () => {
      const tab = sh.querySelector('#bhTable'), note = sh.querySelector('#bhCheckNote'); tab.innerHTML = '<tr><th>Place</th><th>Real</th><th>Fetched</th><th></th></tr>'; note.textContent = 'fetching tiles...';
      const rows = await bharat.selfCheck(KNOWN, (r) => { tab.insertAdjacentHTML('beforeend', `<tr><td>${r.name}</td><td>${r.want} m</td><td>${r.got === r.got ? r.got.toFixed(1) + ' m' : 'not fetched'}</td><td class="${r.ok ? 'ok' : 'bad'}">${r.ok ? 'OK' : 'CHECK'}</td></tr>`); });
      const ok = rows.filter((r) => r.ok).length; note.textContent = `${ok} of ${rows.length} agree with the real heights (within the tolerance for each place)`;
    };
  }
  function mapOverlay() {
    if (!map) return;
    const p = getPlayer(), g = p ? bharat.geo(p.body.pos[0], p.body.pos[1], p.body.pos[2]) : null;
    map.draw({ lines: bharat.rivers.lines(), places: PLACES, player: g && bharat.on ? g : null, tapNote: map.base ? 'tap = stand there' : '', zone: ZONE, hw: { poly: hwPoly || (hwPoly = bharat.hw.polyline(250)), name: bharat.hw.name } });
  }
  function startMap() {
    const cv = sh.querySelector('#bhMap'), note = sh.querySelector('#bhMapNote'); if (!cv) return;
    map = new BiharMap(cv);
    cv.onclick = async (e) => {
      const r = cv.getBoundingClientRect(), g = map.geo((e.clientX - r.left) / r.width * map.W, (e.clientY - r.top) / r.height * map.H);
      if (!inBihar(g[0], g[1])) { toast('That is outside Bihar', 'Map'); return; }
      close(); await bharat.teleport(g[0], g[1], 0); toast(fmtLL(g[0], g[1]), 'Map');
    };
    if (mapBase) { map.base = mapBase; mapOverlay(); return; }
    mapOverlay();
    map.build((m) => { map.msg = m; if (note) note.textContent = m; if (!map.base) mapOverlay(); }).then(() => { if (map && map.base) { mapBase = map.base; mapOverlay(); } });
  }
  function show() { open = true; render(); sh.style.display = 'block'; btn.classList.add('on'); }
  function close() { open = false; sh.style.display = 'none'; btn.classList.remove('on'); }
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); open ? close() : show(); });
  btn.addEventListener('click', (e) => e.stopPropagation());

  const mini = getView ? initMiniMap({ bharat, getView, hud: $('hud'), openMap: () => { open ? close() : show(); } }) : null;
  const calc = initTripCalc({ bharat, getPlayer, inMenu, toast });
  function tick(dt) {
    if (mini) mini.tick(dt);
    calc.tick(dt);
    t -= dt; if (t > 0) return; t = 0.2;
    const p = getPlayer(); if (!p) return;
    const b = p.body.pos, g = bharat.geo(b[0], b[1], b[2]);
    if (bharat.on && !LEGACY) for (const id of ['bSpawn', 'bCity', 'bStreet']) { const e = $(id); if (e && e.style.display !== 'none') e.style.display = 'none'; }   // the old city / NPC world is hidden
    if (bharat.on && !(inMenu && inMenu())) {
      const km = bharat.odo / 1000;
      hud.style.display = 'block';
      const rn = bharat.riverNow, rtxt = rn ? (rn.inChannel ? ` <i>·</i> <b>${rn.name}${rn.hi ? ' ' + rn.hi : ''}</b> ${Math.round(rn.W)} m wide here, ` + (rn.depth < rn.wl - 0.05 && rn.dr < 0.02 ? `sand bar ${(rn.wl - rn.depth).toFixed(1)} m above the dry-season water, ${rn.depth.toFixed(1)} m below the bank top` : `bed ${Math.max(0, rn.depth).toFixed(1)} m below the bank top (dry-season water ${rn.wl.toFixed(1)} m below it)`) : ` <i>·</i> by the ${rn.name}${rn.hi ? ' ' + rn.hi : ''}`) : '';
      const nr = mini && mini.near(); hud.innerHTML = `<b>${fmtLL(g.lat, g.lon)}</b> <i>·</i> ${g.alt.toFixed(0)} m${nr ? ' <i>·</i> ' + nr : ''} <i>·</i> ${bharat.surface || ''}${rtxt} <i>·</i> ${km < 10 ? km.toFixed(2) : km.toFixed(1)} km driven`;
    } else hud.style.display = 'none';
    if (open) {
      const n = sh.querySelector('#bhNow'); if (n) n.textContent = fmtLL(g.lat, g.lon) + '   height ' + g.alt.toFixed(0) + ' m';
      const s = sh.querySelector('#bhStats'); if (s) s.textContent = stats();
      mapT -= 0.2; if (mapT <= 0) { mapT = 1; mapOverlay(); }
    }
  }
  return { tick, show, close, calc };
}
