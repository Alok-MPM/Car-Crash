// TRIP CALCULATOR: a stopwatch for a drive. Real time, distance, average and moving-average speed, top speed, seconds per km, a split for every kilometre, progress along the test highway
//   (Patna - Muzaffarpur) and the game clock (1 game hour = 10 real minutes, 6x). It reads the player from the game every frame, so repairing / swapping the car does NOT reset anything: only the Reset button does.
//   States: idle -> (Start) armed, waits for the car to move -> running -> (Stop, or the end of the highway when the run began at one end) done. Distance = the odometer of the Bharat engine (true metres).
const CSS = `
#tcPill{position:fixed;left:50%;transform:translateX(-50%);top:calc(78px + var(--sat,0px));z-index:7;display:none;padding:5px 12px;background:rgba(10,11,13,.72);border:1px solid rgba(255,255,255,.14);border-radius:20px;font:700 12.5px/1.25 system-ui,sans-serif;letter-spacing:.02em;color:#eceef1;white-space:nowrap;max-width:min(560px,70vw);overflow:hidden;text-overflow:ellipsis;pointer-events:auto;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
#tcPill b{color:var(--accent,#f5c400)}#tcPill i{font-style:normal;color:#8d939c}#tcPill.run{border-color:var(--accent,#f5c400)}#tcPill.done{border-color:#46c37b}
#tcPanel{position:fixed;right:calc(12px + var(--sar,0px));top:calc(112px + var(--sat,0px));z-index:8;display:none;width:min(430px,94vw);max-height:calc(100vh - 130px - var(--sat,0px));overflow:auto;padding:12px 14px;background:rgba(10,11,13,.94);border:1px solid rgba(255,255,255,.14);border-radius:12px;color:#eceef1;font:13px/1.35 system-ui,sans-serif;pointer-events:auto;-webkit-overflow-scrolling:touch}
#tcPanel h5{margin:0 0 6px;font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;color:#8d939c;font-weight:700}
#tcPanel .big{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}
#tcPanel .c{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);border-radius:8px;padding:6px 8px}
#tcPanel .c small{display:block;color:#8d939c;font-size:10.5px;letter-spacing:.05em;text-transform:uppercase}
#tcPanel .c b{font-size:19px;font-variant-numeric:tabular-nums}
#tcPanel .row{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
#tcPanel button{background:rgba(255,255,255,.08);color:#eceef1;border:1px solid rgba(255,255,255,.16);border-radius:8px;padding:10px 12px;font:700 13px system-ui,sans-serif;min-height:44px;touch-action:manipulation}
#tcPanel button.go{background:var(--accent,#f5c400);color:#111;border:0}
#tcPanel .note{color:#8d939c;font-size:11.5px}
#tcPanel table{border-collapse:collapse;width:100%;font-size:12.5px;font-variant-numeric:tabular-nums}#tcPanel td{padding:2px 6px;border-bottom:1px solid rgba(255,255,255,.07)}
#tcPanel .bar{height:8px;background:rgba(255,255,255,.1);border-radius:4px;overflow:hidden;margin:4px 0 2px}#tcPanel .bar div{height:100%;background:var(--accent,#f5c400)}
body:has(#menu:not(.hidden)) #tcPill,body:has(#menu:not(.hidden)) #tcPanel{display:none!important}
@media (max-height:560px){#tcPill{font-size:11px;padding:3px 9px;top:calc(40px + var(--sat,0px))}#tcPanel{top:calc(68px + var(--sat,0px));right:calc(8px + var(--sar,0px));max-height:calc(100vh - 80px);font-size:12px}#tcPanel .c b{font-size:16px}}
`;
const GAME_X = 6, GAME_START = 7 * 3600;     // game clock: 1 game hour = 10 real minutes; a trip starts at 07:00
const fmt = (s) => { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), q = Math.floor(s % 60); return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(q).padStart(2, '0'); };
const clock = (s) => { s = ((s % 86400) + 86400) % 86400; return String(Math.floor(s / 3600)).padStart(2, '0') + ':' + String(Math.floor((s % 3600) / 60)).padStart(2, '0'); };

export function initTripCalc({ bharat, getPlayer, inMenu, toast }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const pill = document.createElement('div'); pill.id = 'tcPill'; document.body.appendChild(pill);
  const panel = document.createElement('div'); panel.id = 'tcPanel'; document.body.appendChild(panel);
  const hw = bharat.hw;
  const T = { st: 'idle', t: 0, dist: 0, vmax: 0, tMove: 0, km: [], auto: null, vNow: 0, result: null };
  let open = false, o0 = null, p0 = 0, uiT = 0, built = false;
  const reset = () => { Object.assign(T, { st: 'idle', t: 0, dist: 0, vmax: 0, tMove: 0, km: [], auto: null, result: null }); o0 = null; };
  const arm = (auto) => { reset(); T.st = 'armed'; T.auto = auto || null; T.arm = 0; o0 = bharat.odo; };
  const finish = (why) => {
    if (T.st !== 'run' && T.st !== 'armed') return;
    T.st = 'done'; T.result = why;
    if (why === 'end') { const L = hw.length / 1000; toast(`${hw.from} → ${hw.to}: ${fmt(T.t)}  ·  avg ${(T.dist / T.t * 3.6).toFixed(0)} km/h  ·  max ${(T.vmax * 3.6).toFixed(0)} km/h  ·  ${L.toFixed(1)} km`, 'Trip finished'); }
  };
  pill.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); open = !open; panel.style.display = open ? 'block' : 'none'; built = false; });
  panel.addEventListener('pointerdown', (e) => e.stopPropagation());
  panel.addEventListener('click', (e) => e.stopPropagation());

  // one frame: read the player and the odometer, advance the clock
  function tick() {
    const now = performance.now() / 1000, dtr = Math.min(1, Math.max(0, now - p0)); p0 = now;
    const p = getPlayer(), vs = p && p.vehicle ? Math.abs(p.vehicle.speed || 0) : 0; T.vNow = vs;
    let d = o0 === null ? 0 : bharat.odo - o0; o0 = bharat.odo; if (d < 0 || d > 120) d = 0;
    const paused = inMenu && inMenu();
    if (T.st === 'armed' && !paused) { T.arm = (T.arm || 0) + d; if (T.arm > 2.5 && vs > 1.5) { T.st = 'run'; T.t = 0; T.dist = 0; T.arm = 0; } }
    if (T.st === 'run' && !paused) {
      T.t += dtr; T.dist += d; if (vs > T.vmax) T.vmax = vs; if (vs > 0.5) T.tMove += dtr;
      while (T.dist >= (T.km.length + 1) * 1000) T.km.push(T.t);
      const h = hw.here;
      if (T.auto && h && T.t > 20) { if ((T.auto === 'fwd' && h.s >= hw.length - 40) || (T.auto === 'back' && h.s <= 40)) finish('end'); }       // the finish gantry stands 40 m from each end
    }
  }
  // the pill sits in the middle of the screen right under the rows of top buttons (never over them); the panel opens on the right, under the pill
  let lastTop = -1;
  function place() {
    const tb = document.getElementById('topbtns'); if (!tb) return;
    const r = tb.getBoundingClientRect(); if (!r.height) return;
    const top = Math.round(r.bottom + 6); if (top === lastTop && pill.offsetHeight) return; lastTop = top;
    pill.style.top = top + 'px'; panel.style.top = (top + (pill.offsetHeight || 28) + 6) + 'px';
    panel.style.maxHeight = 'calc(100vh - ' + (top + (pill.offsetHeight || 28) + 18) + 'px)';
  }
  window.addEventListener('resize', () => { lastTop = -1; });
  function render() {
    const h = hw.here, L = hw.length, run = T.st === 'run' || T.st === 'done', avg = T.t > 1 ? T.dist / T.t * 3.6 : 0, mv = T.tMove > 1 ? T.dist / T.tMove * 3.6 : 0;
    const spk = T.dist > 50 ? T.t / (T.dist / 1000) : 0, last = T.km.length ? T.km[T.km.length - 1] - (T.km.length > 1 ? T.km[T.km.length - 2] : 0) : 0;
    const label = T.st === 'idle' ? 'TRIP · tap' : T.st === 'armed' ? 'TRIP · drive to start' : T.st === 'done' ? 'DONE' : 'TRIP';
    pill.className = T.st === 'run' ? 'run' : T.st === 'done' ? 'done' : '';
    pill.innerHTML = T.st === 'idle' ? '<b>TRIP</b> <i>·</i> tap for the trip calculator' : `<b>${label}</b> <i>·</i> ${fmt(T.t)} <i>·</i> ${(T.dist / 1000).toFixed(2)} km <i>·</i> avg <b>${avg.toFixed(0)}</b> <i>·</i> max <b>${(T.vmax * 3.6).toFixed(0)}</b> km/h`;
    if (!open) return;
    const prog = h ? h.s / L : null, remain = h ? (T.auto === 'back' ? h.s : L - h.s) : 0;
    const eta = avg > 5 && h ? remain / 1000 / avg * 3600 : 0;
    const gameT = GAME_START + T.t * GAME_X;
    if (!built) {
      panel.innerHTML = `<h5>Trip calculator · ${hw.from} → ${hw.to}</h5><div id="tcBody"></div>
<div class="row"><button class="go" id="tcGo"></button><button id="tcReset">Reset</button></div>
<h5>Stand on the road (test tool)</h5>
<div class="row"><button id="tcS">At ${hw.from} · drive to ${hw.to}</button><button id="tcE">At ${hw.to} · drive back</button></div>
<p class="note">Timer, distance and top speed are kept when you repair or change the car: only Reset clears them. When a run starts at one end of the highway it stops by itself at the other end.</p>`;
      built = true;
      panel.querySelector('#tcGo').onclick = () => { if (T.st === 'run' || T.st === 'armed') { if (T.st === 'armed') reset(); else finish('stop'); } else arm(null); built = false; };
      panel.querySelector('#tcReset').onclick = () => { reset(); built = false; };
      const go = async (which, rev) => { if (!hw.ready) { toast(hw.state, 'Highway'); return; } const q = hw.pose(which, rev); open = false; panel.style.display = 'none'; const ok = await bharat.teleport(q.lat, q.lon, q.yaw); if (ok) { arm(rev ? 'back' : 'fwd'); toast('Drive. The timer starts when the car moves.', 'Trip armed'); } };
      panel.querySelector('#tcS').onclick = () => go('start', false);
      panel.querySelector('#tcE').onclick = () => go('end', true);
    }
    panel.querySelector('#tcGo').textContent = T.st === 'run' ? 'Stop' : T.st === 'armed' ? 'Cancel' : T.st === 'done' ? 'Start new' : 'Start';
    const rows = T.km.slice(-8).map((t, i, a) => { const k = T.km.length - a.length + i, dt = t - (k > 0 ? T.km[k - 1] : 0); return `<tr><td>km ${k + 1}</td><td>${fmt(dt)}</td><td>${(3600 / dt).toFixed(0)} km/h</td></tr>`; }).join('');
    const bl = hw.bridges().map((b) => `${b.name} ${(b.len / 1000).toFixed(1)} km at km ${(b.s0 / 1000).toFixed(1)}`).join(' · ');
    panel.querySelector('#tcBody').innerHTML = `<div class="big">
<div class="c"><small>Real time</small><b>${fmt(T.t)}</b></div><div class="c"><small>Distance</small><b>${(T.dist / 1000).toFixed(2)} km</b></div><div class="c"><small>Speed now</small><b>${(T.vNow * 3.6).toFixed(0)}</b> <small style="display:inline">km/h</small></div>
<div class="c"><small>Average</small><b>${avg.toFixed(0)}</b> <small style="display:inline">km/h</small></div><div class="c"><small>Moving avg</small><b>${mv.toFixed(0)}</b> <small style="display:inline">km/h</small></div><div class="c"><small>Top speed</small><b>${(T.vmax * 3.6).toFixed(0)}</b> <small style="display:inline">km/h</small></div>
<div class="c"><small>1 km takes (avg)</small><b>${spk ? fmt(spk) : '-'}</b></div><div class="c"><small>Last km</small><b>${last ? fmt(last) : '-'}</b></div><div class="c"><small>Game clock</small><b>${run || T.st === 'armed' ? clock(gameT) : '07:00'}</b></div></div>
${h ? `<div class="note">On the highway: km ${(h.s / 1000).toFixed(1)} of ${(L / 1000).toFixed(1)} · limit ${h.limit} km/h${h.span ? ' · bridge over the ' + h.span : ''}${eta ? ' · about ' + fmt(eta) + ' to go at your average' : ''}</div><div class="bar"><div style="width:${(prog * 100).toFixed(1)}%"></div></div>` : `<div class="note">Not on the highway (${(L / 1000).toFixed(1)} km long${hw.ready ? '' : ' · ' + hw.state}).</div>`}
${rows ? `<table>${rows}</table>` : ''}
<div class="note" style="margin-top:6px">Game clock: 1 game hour = 10 real minutes (6x), starting 07:00 - ${T.dist > 300 ? `${(T.t / (T.dist / 1000)).toFixed(0)} real s per km = ${fmt(T.t / (T.dist / 1000) * GAME_X)} on the game clock.` : 'the sky does not follow it yet.'}${bl ? '<br>Bridges: ' + bl : ''}</div>`;
  }
  return {
    tick(dt) {
      tick();
      const on = !!bharat.on && !(inMenu && inMenu());
      pill.style.display = on ? 'block' : 'none'; if (!on) { panel.style.display = 'none'; return; }
      if (open) panel.style.display = 'block';
      place();
      uiT -= dt; if (uiT > 0) return; uiT = 0.25; render();
    },
    state: T, arm, reset, finish,
  };
}
