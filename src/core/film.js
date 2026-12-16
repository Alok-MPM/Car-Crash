// FILM: films a construction site without anyone touching the camera.
//
// A construction module (the NPC engineers, the machines, the mandir) registers itself as a SITE (contract: docs/FILM_CONTRACT.md). The film controller then
//   - drives the site's clock (and speeds it up for time-lapse: the site gets dt x speed, in small steps),
//   - turns the stage events (bhumi_poojan, excavate, base, ...) into one clip per stage: roll, open with the establishing shot, follow the work, finish with a reveal, stop,
//   - sends the camera where the work is (the active machine or worker), keeps the ground, shadows and physics awake THERE and not round the player's car,
//   - keeps a timeline of what it filmed (shots, frame rate, stutters) that is saved next to the clip,
//   - takes a checkpoint before each stage so a stage can be filmed again with other cameras (retake), and can test whether a module is repeatable enough for that.
// It contains no building code: it only watches and films. The module only reports.
import { srt, json, summary } from './filmlog.js';
export { srt, json, summary };

const LS = 'crashyard_film';
const MAXSTEP = 0.25;                                   // the biggest step (sim seconds) a site is asked to take at once; time-lapse is many of these per frame
const REVEAL = 6;                                       // seconds of reveal shot after a stage ends
const finite3 = (a) => Array.isArray(a) && a.length >= 3 && a.slice(0, 3).every(Number.isFinite);

export function createFilm(h) {
  // h: { rec, toast, dirOf, camOn(on), gAt, ray, groundReady(x, z), playerPos(), busy(), onRebase? }
  let cfg = { auto: false, speed: 'auto', clipSecs: 60, maxClip: 300, retake: true };
  try { Object.assign(cfg, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { /* defaults */ }
  const saveCfg = () => { try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch (e) { /* ignore */ } };

  const sites = new Map();            // id -> E
  let cur = null;                     // the clip being filmed
  let testing = false;                // a self-test is running: stage events are ignored
  let calm = 0, ema = 0.033;          // consecutive steady frames (a take starts only on a steady frame rate: steady for THIS device, a 20 fps tablet can be steady too)
  let view = { eye: [0, 0, 0], look: [0, 0, 0] };
  let warm = null;                    // the site whose ground is being made ready before a take (the world streams there meanwhile)
  const cps = new Map();              // label -> { json, stage, stageNo, site }
  const hist = [];                    // what happened (latest last): stages seen, clips made, why something was not filmed
  const say = (t) => { try { h.toast(t, 'Film'); } catch (e) { /* ignore */ } };
  const note = (t) => { hist.push(t); if (hist.length > 60) hist.shift(); };

  // ---------------------------------------------------------------- contract check
  function check(site) {
    const errors = [], notes = [], feat = {};
    if (!site || typeof site !== 'object') return { ok: false, errors: ['not an object'], notes, feat };
    if (typeof site.id !== 'string' || !site.id) errors.push('id: a short string (for example "mandir1") is missing');
    for (const f of ['info', 'update', 'focus']) if (typeof site[f] !== 'function') errors.push(`${f}() is missing`);
    let inf = null;
    if (typeof site.info === 'function') {
      try { inf = site.info(); } catch (e) { errors.push('info() threw: ' + (e && e.message)); }
      if (inf) {
        if (!finite3(inf.pos)) errors.push('info().pos must be [x, y, z] (metres, game coordinates)');
        if (!(inf.radius > 0)) errors.push('info().radius must be a number > 0 (metres)');
        if (!(inf.height >= 0)) errors.push('info().height must be a number >= 0 (metres of building built so far)');
      }
    }
    if (typeof site.focus === 'function') {
      try {
        const f = site.focus();
        if (!Array.isArray(f)) errors.push('focus() must return a list (it may be empty)');
        else for (const t of f.slice(0, 40)) { if (!finite3(t.pos)) { errors.push('focus() items need pos [x, y, z]'); break; } if (typeof t.id !== 'string' && typeof t.id !== 'number') { errors.push('focus() items need an id'); break; } }
      } catch (e) { errors.push('focus() threw: ' + (e && e.message)); }
    }
    const has = (f) => typeof site[f] === 'function';
    feat.stageClips = true;     // the host hands the site an onStage callback; whether the site calls it is only seen when it runs
    feat.timelapse = has('eta');
    feat.handshake = has('prepare') && has('ready') && has('begin');
    feat.retake = has('checkpoint') && has('restore') && has('hash');
    feat.mute = has('mute'); feat.rebase = has('shift'); feat.next = has('nextStage');
    if (!feat.timelapse) notes.push('no eta(): stages are filmed at normal speed (no automatic time-lapse)');
    if (!feat.handshake) notes.push('no prepare()/ready()/begin(): a clip starts when the stage starts, the first second can be missed (send a "prepare" stage event a few seconds before "start" to fix this)');
    if (!feat.retake) notes.push('no checkpoint()/restore()/hash(): a stage cannot be filmed again with other cameras');
    if (!feat.mute) notes.push('no mute(): construction sound stays on in a time-lapse');
    if (!feat.rebase) notes.push('no shift(): if the world is re-centred (7 km from the origin) positions will be wrong');
    return { ok: errors.length === 0, errors, notes, feat, info: inf };
  }
  const reportText = (site, r) => {
    const f = r.feat, y = (b) => (b ? 'yes' : 'NO');
    let t = `${site.name || site.id}: ${r.ok ? 'contract OK' : 'CONTRACT BROKEN'}`;
    if (r.errors.length) t += '\n  must fix: ' + r.errors.join('; ');
    if (r.ok) t += `\n  stage clips: yes · time-lapse (eta): ${y(f.timelapse)} · clean start (prepare/ready/begin): ${y(f.handshake)} · retake (checkpoint/restore/hash): ${y(f.retake)} · sound duck: ${y(f.mute)} · re-centre (shift): ${y(f.rebase)}`;
    if (r.notes.length) t += '\n  ' + r.notes.join('\n  ');
    return t;
  };

  // ---------------------------------------------------------------- sites
  function marksFor(E, inf) {
    const c = [inf.pos[0], h.gAt(inf.pos[0], inf.pos[2]), inf.pos[2]], R = inf.maxRadius || inf.radius, H = Math.max(inf.maxHeight || 0, inf.height);
    let front = inf.front;
    if (front === undefined) { const p = h.playerPos(); front = p ? Math.atan2(p[0] - c[0], p[2] - c[2]) : 0; }
    const out = [], want = [[0.6, 2.0 * R + 20, 0.3 * R + 6 + 0.5 * H], [-0.6, 2.0 * R + 20, 0.3 * R + 6 + 0.5 * H], [1.57, 1.8 * R + 18, 0.25 * R + 5 + 0.4 * H], [0, 1.25 * R + 12, 1.0 * R + H + 16]];
    const aim = [c[0], c[1] + H * 0.35 + 1.5, c[2]];
    for (const [da, d, hh] of want) {
      let best = null;
      for (let k = 0; k < 7 && !best; k++) {                        // a spot where the view is not blocked: turn round the site a little until one is found
        const a = front + da + (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.32);
        const x = c[0] + Math.sin(a) * d, z = c[2] + Math.cos(a) * d, eye = [x, h.gAt(x, z) + hh, z];
        const dx = aim[0] - eye[0], dy = aim[1] - eye[1], dz = aim[2] - eye[2], L = Math.hypot(dx, dy, dz);
        const blocked = h.ray ? h.ray(eye, [dx / L, dy / L, dz / L], L - R - 2) : null;
        if (!blocked) best = { eye, look: aim.slice(), fov: 52 };
      }
      if (best) out.push(best);
    }
    return out;
  }

  function register(site) {
    const r = check(site);
    if (!r.ok) { const t = reportText(site, r); note(t); say(`${(site && (site.name || site.id)) || 'site'}: contract broken, not filmed (see Settings > Recording)`); return { ok: false, report: t, ...r }; }
    if (sites.has(site.id)) unregister(site.id);
    const E = { id: site.id, site, report: r, stageNo: 0, stage: '', subj: null, tsub: null, tmem: new Map(), fails: 0, front: r.info.front, simT: 0, marksFor: 0, marks: [] };
    E.subj = { kind: 'site', pos: [0, 0, 0], c: [0, 0, 0], R: 10, H: 0, front: 0, marks: [], vel: [0, 0, 0], hdg: 0, speed: 0, len: 10, height: 0, impact: 0, t: null, tripodNext: 0 };
    sites.set(site.id, E);
    site.onStage = (e) => stageEvent(E, e);
    refreshSubject(E, 0, true);
    note(reportText(site, r));
    return { ok: true, report: reportText(site, r), ...r };
  }
  function unregister(id) { const E = sites.get(id); if (!E) return; if (cur && cur.E === E) abort('site removed'); E.site.onStage = null; sites.delete(id); }

  const guard = (E, fn, what) => {
    try { return fn(); } catch (e) {
      E.fails++; note(`${E.id}.${what} threw: ${e && e.message}`);
      if (E.fails >= 3 && !E.dead) { E.dead = true; say(`${E.site.name || E.id}: stopped (it failed 3 times in ${what}); the game goes on`); if (cur && cur.E === E) abort('site failed'); }
      return undefined;
    }
  };

  // ---------------------------------------------------------------- subject for the director
  function refreshSubject(E, dt, force) {
    const inf = guard(E, () => E.site.info(), 'info'); if (!inf) return;
    const s = E.subj;
    s.c[0] = inf.pos[0]; s.c[2] = inf.pos[2]; s.c[1] = h.gAt(inf.pos[0], inf.pos[2]);
    s.R = Math.max(4, inf.radius); s.H = inf.height || 0; s.len = s.R; s.height = s.H;
    if (E.front === undefined) { const p = h.playerPos(); if (p) E.front = Math.atan2(p[0] - s.c[0], p[2] - s.c[2]); }
    s.front = inf.front !== undefined ? inf.front : E.front || 0;
    s.pos[0] = s.c[0]; s.pos[1] = s.c[1] + 1; s.pos[2] = s.c[2];
    // the marked tripod spots are fixed once (the same view in every stage); only rebuilt when the site moved or its planned size changed a lot
    const key = [Math.round(s.c[0]), Math.round(s.c[2]), Math.round(inf.maxRadius || inf.radius), Math.round(inf.maxHeight || 0)].join(':');
    if (force || E.marksKey !== key) { E.marksKey = key; E.marks = marksFor(E, inf); s.marks = E.marks; }
    // the focus target: whoever is working (sticky for a few seconds so the camera does not hop)
    if (dt >= 0) {
      const list = guard(E, () => E.site.focus(), 'focus') || [];
      let pick = null;
      const act = (t) => t.state && t.state !== 'idle';
      const prev = E.tid !== undefined ? list.find((t) => t.id === E.tid) : null;
      E.tHold = (E.tHold || 0) + dt;
      if (prev && (act(prev) || !list.some(act) || E.tHold < 4)) pick = prev;
      else { let bw = -1; for (const t of list) { const w = (act(t) ? 10 : 1) + Math.min(5, t.size || 1) * 0.3; if (w > bw) { bw = w; pick = t; } } if (pick && pick.id !== E.tid) E.tHold = 0; }
      E.tid = pick ? pick.id : undefined;
      if (!pick) { s.t = null; }
      else {
        const m = E.tmem.get(pick.id) || { p: pick.pos.slice(), v: [0, 0, 0] };
        if (dt > 1e-4) for (let i = 0; i < 3; i++) { const v = (pick.pos[i] - m.p[i]) / dt, k = Math.min(1, dt * 6); m.v[i] += (v - m.v[i]) * k; }
        m.p = pick.pos.slice(); E.tmem.set(pick.id, m);
        const t = E.tsub || (E.tsub = { id: '', pos: [0, 0, 0], vel: [0, 0, 0], hdg: 0, speed: 0, len: 4, height: 2, impact: 0, hood: null, state: '' });
        t.id = String(pick.id); t.pos[0] = pick.pos[0]; t.pos[1] = pick.pos[1]; t.pos[2] = pick.pos[2];
        const sp = Math.hypot(m.v[0], m.v[2]); t.vel[0] = Math.abs(m.v[0]) < 40 ? m.v[0] : 0; t.vel[1] = 0; t.vel[2] = Math.abs(m.v[2]) < 40 ? m.v[2] : 0; t.speed = sp < 40 ? sp : 0;
        t.hdg = Number.isFinite(pick.hdg) ? pick.hdg : Math.atan2(t.vel[0], t.vel[2]); t.len = Math.max(1, pick.size || 2); t.height = Math.max(0.5, (pick.size || 2) * 0.5); t.state = pick.state || '';
        s.t = t;
      }
    }
  }

  // ---------------------------------------------------------------- the clock
  function speedFor(E) {
    if (!cur || cur.E !== E) return 1;
    let k = 1;
    if (cfg.speed === 'auto') { const eta = E.site.eta ? guard(E, () => E.site.eta(), 'eta') : 0; k = eta > 0 ? Math.min(32, Math.max(1, eta / Math.max(10, cfg.clipSecs))) : 1; }
    else k = +cfg.speed || 1;
    return k;
  }
  const hint = (E, k) => { if (E.site.mute && (k > 3) !== !!E.muted) { E.muted = k > 3; guard(E, () => E.site.mute(E.muted), 'mute'); } };

  function tick(dt, real) {
    if (!sites.size) return;
    real = real === undefined ? dt : real;
    if (real > 0 && real < 1) { ema += (Math.min(real, 0.5) - ema) * (real < ema * 3 ? 0.08 : 0.03); if (real < Math.max(0.05, ema * 1.5)) calm++; else if (real > Math.max(0.08, ema * 2.5)) calm = 0; }
    for (const E of sites.values()) {
      if (E.dead) continue;
      let k = speedFor(E);
      if (cur && cur.E === E) { cur.k += (k - cur.k) * Math.min(1, dt * 2); k = cur.k; if (Math.abs(k - cur.kLog) > 0.5 && cur.rolling) { cur.log.events.push({ t: rt(), k: 'speed', v: +k.toFixed(1) }); cur.kLog = k; } cur.speedNow = k; hint(E, k); }
      else if (E.muted) hint(E, 1);
      let left = dt * k;
      while (left > 1e-6) { const st = Math.min(MAXSTEP, left); guard(E, () => E.site.update(st), 'update'); E.simT += st; left -= st; if (E.dead) break; }
    }
    if (cur) filmTick(dt, real);
    else for (const E of sites.values()) if (!E.dead) refreshSubject(E, dt, false);
  }
  const rt = () => (h.rec.time ? h.rec.time() : 0);

  // ---------------------------------------------------------------- clips
  function filmTick(dt, real) {
    const E = cur.E;
    refreshSubject(E, dt, false);
    if (!cur.rolling) return;
    // frame statistics for the shot on screen (real frame time, not sped up)
    const sh = cur.shot; if (sh) { sh.n++; sh.sum += real; if (real * 1000 > sh.worst) sh.worst = real * 1000; }
    const S = cur.sum; S.frames++; S.sum += real; if (real * 1000 > S.worst) S.worst = real * 1000;
    if (real > 0.05) S.over50++;
    if (real > 0.1) { S.over100++; cur.log.hitches.push({ t: +rt().toFixed(2), ms: Math.round(real * 1000) }); if (cur.log.hitches.length > 200) cur.log.hitches.shift(); }
    if (cur.blockedNow) { if (sh) sh.blocked += real; }
    if (h.busy()) { say('Film stopped: the garage / a tool opened'); stopClip('busy'); return; }
    if (cur.phase === 'reveal' && (performance.now() - cur.revealT0) / 1000 > REVEAL) { stopClip('stage over'); return; }
    if (rt() > cfg.maxClip && cur.phase === 'rolling') { cur.nextPart = true; stopClip('clip length limit'); }
  }

  function openShot(key, label) {
    if (!cur) return;
    closeShot();
    cur.shot = { t: +rt().toFixed(2), key, label, n: 0, sum: 0, worst: 0, blocked: 0 };
  }
  function closeShot() {
    if (!cur || !cur.shot) return; const s = cur.shot; cur.shot = null;
    if (s.n < 1) return;
    cur.log.shots.push({ t: s.t, t1: +rt().toFixed(2), key: s.key, label: s.label, n: s.n, fps: +(s.n / Math.max(s.sum, 1e-3)).toFixed(1), worst: Math.round(s.worst), blocked: +s.blocked.toFixed(2) });
  }

  const tagOf = (E, stageNo, stage, take, part) => `${E.id}_S${String(stageNo).padStart(2, '0')}_${String(stage || 'film').replace(/[^A-Za-z0-9]+/g, '-')}${take > 1 ? '_take' + take : ''}${part > 1 ? '_p' + part : ''}`;

  async function startClip(E, stage, o = {}) {
    if (cur || testing) return false;
    if (h.rec.isRec()) { note(`not filmed: a recording was already running (${stage})`); return false; }
    if (h.busy()) { note(`not filmed: the garage or a tool was open (${stage})`); say(`${stage}: not filmed (garage / tool was open)`); return false; }
    const take = o.take || 1, part = o.part || 1;
    cur = {
      E, stage, stageNo: E.stageNo, take, part, phase: 'starting', rolling: false, k: 1, kLog: 1, speedNow: 1, shot: null, blockedNow: false, stageStarted: !!o.stageStarted,
      sum: { frames: 0, sum: 0, worst: 0, over50: 0, over100: 0 }, revealT0: 0, nextPart: false,
      log: { v: 1, site: E.site.name || E.id, siteId: E.id, stage, stageNo: E.stageNo, take, part, events: [], shots: [], hitches: [] },
      shots: o.shots || null,
    };
    refreshSubject(E, 0, false);
    h.dirOf().plan(cur.shots);                               // a retake names its own cameras: the first of them opens the clip
    h.camOn(true, E.subj);                                   // the film camera takes over (the director opens with the establishing shot unless a plan says otherwise)
    const d = h.dirOf(); d.onEvent(dirEvent);
    try { await h.rec.start({ tag: tagOf(E, E.stageNo, stage, take, part), nocam: true, onDone: clipDone, onStop: () => finalize('stopped by the player') }); } catch (e) { /* handled below */ }
    if (!cur) return false;
    if (!h.rec.isRec()) { abortClean('the recorder did not start'); return false; }
    cur.rolling = true; cur.phase = 'rolling';
    openShot(d.key(), d.label());
    cur.log.events.push({ t: 0, k: 'stage', ph: cur.stageStarted ? 'start' : 'prepare', name: stage });
    say(`Filming: ${E.site.name || E.id} - ${stage}`);
    return true;
  }

  const dirEvent = (type, d) => {
    if (!cur) return;
    if (type === 'cut') openShot(d.key, d.label);
    else if (type === 'blocked') { if (cur.shot) cur.shot.blocked += 0.7; }
  };

  // closes the log of the clip (the recorder calls this too when the PLAYER taps Rec to stop, so the log is never lost)
  function finalize(why) {
    if (!cur || cur.phase === 'stopping') return;
    closeShot();
    cur.phase = 'stopping'; cur.rolling = false; cur.why = why;
    cur.log.dur = +rt().toFixed(2);
    cur.log.sum = { frames: cur.sum.frames, avg: cur.sum.sum > 0 ? cur.sum.frames / cur.sum.sum : 0, worst: Math.round(cur.sum.worst), over50: cur.sum.over50, over100: cur.sum.over100 };
    cur.log.speedMax = cur.log.events.filter((e) => e.k === 'speed').reduce((a, e) => Math.max(a, e.v), 1);
    h.rec.meta(cur.log);
  }
  function stopClip(why) { if (!cur || cur.phase === 'stopping') return; finalize(why); h.rec.stop(); }
  // the recorder has written the file
  function clipDone(entry) {
    const c = cur; if (!c) return;
    cur = null;
    h.camOn(false); h.dirOf().plan(null);
    if (c.E.muted) { c.E.muted = false; guard(c.E, () => c.E.site.mute(false), 'mute'); }
    note(`clip ${entry ? entry.name : '?'} (${c.why})`);
    if (c.nextPart && c.E.running) { startClip(c.E, c.stage, { part: c.part + 1, take: c.take, shots: c.shots }); return; }
    c.E.retaking = false;
    const q = c.E.queued; c.E.queued = null;
    if (q) startClip(c.E, q.name, { stageStarted: q.started });
  }
  function abortClean(why) { const c = cur; cur = null; if (c) { h.camOn(false); note('film stopped: ' + why); say('Film could not start: ' + why); } }
  function abort(why) { if (!cur) return; if (h.rec.isRec()) { cur.why = why; stopClip(why); } else abortClean(why); }

  // ---------------------------------------------------------------- stage events from the site
  // phase 'prepare' (optional, a few seconds ahead), 'start', 'end'
  function stageEvent(E, e) {
    if (testing || !e) return;
    const ph = e.phase, name = e.name;
    if (ph === 'end') {
      note(`${E.id}: end ${name}`);
      E.running = false;
      if (cur && cur.E === E) {
        cur.log.events.push({ t: +rt().toFixed(2), k: 'stage', ph: 'end', name });
        if (cur.phase === 'rolling') { cur.phase = 'reveal'; cur.revealT0 = performance.now(); h.dirOf().force(E.subj, 's_reveal'); }
      }
      return;
    }
    if (ph !== 'prepare' && ph !== 'start') return;
    if (!E.retaking) {
      if (E.counted !== name) { E.stageNo++; E.counted = name; if (cfg.retake && E.site.checkpoint) checkpoint(`${E.id}_${E.stageNo}_${name}`, E, name); }     // the first event of a stage numbers it and takes the checkpoint
      if (ph === 'start') E.counted = null;
    }
    E.stage = name; if (ph === 'start') { E.running = true; E.stageT = E.simT; }
    note(`${E.id}: ${ph} ${name} (#${E.stageNo})`);
    if (cur && cur.E === E) {
      if (cur.phase === 'reveal') { if (cfg.auto && cur.take === 1) { E.queued = { name, started: ph === 'start' }; cur.revealT0 = Math.min(cur.revealT0, performance.now() - (REVEAL - 2) * 1000); } }   // the next stage begins: only if its own clip is waiting is the reveal finished quickly; otherwise the reveal plays out in full
      else if (ph === 'start' && !cur.stageStarted) { cur.stageStarted = true; cur.log.events.push({ t: +rt().toFixed(2), k: 'stage', ph: 'start', name }); }
      return;
    }
    if (!cfg.auto || cur || E.retaking) return;
    startClip(E, name, { stageStarted: ph === 'start' });
  }

  // ---------------------------------------------------------------- explicit run (the player's button / the connector): prepare, wait until calm, roll, begin
  async function runStage(id, name, o = {}) {
    const E = sites.get(id || [...sites.keys()][0]); if (!E) return { ok: false, why: 'no such site' };
    if (cur) return { ok: false, why: 'already filming' };
    const s = E.site;
    if (!name) name = s.nextStage ? s.nextStage() : '';
    if (!name) return { ok: false, why: 'no stage is waiting to start' };
    if (s.prepare) guard(E, () => s.prepare(name), 'prepare');
    const t0 = performance.now();
    let why = ''; warm = E;
    for (;;) {
      const sr = !s.ready || guard(E, () => s.ready(), 'ready'), gr = h.groundReady(E.subj.c[0], E.subj.c[2]);
      why = !sr ? 'the site said it is not ready (ready() is still false)' : !gr ? 'the ground under the site is not built yet' : calm < 24 ? `the frame rate is not steady (${calm}/24 steady frames)` : '';
      if (!why) break;
      if (performance.now() - t0 > 30000) { warm = null; return { ok: false, why: 'not ready after 30 s: ' + why }; }
      await new Promise((r) => setTimeout(r, 100));
    }
    warm = null;
    E.counted = name; E.stageNo++;                                           // number the stage and take its checkpoint now: the module's own "start" event will find it already counted
    if (cfg.retake && s.checkpoint) checkpoint(`${E.id}_${E.stageNo}_${name}`, E, name);
    const ok = await startClip(E, name, { ...o, stageStarted: false });
    if (!ok) return { ok: false, why: 'could not start the clip' };
    await new Promise((r) => setTimeout(r, 700));         // the first frames are the establishing shot
    if (s.begin) guard(E, () => s.begin(name), 'begin');
    return { ok: true };
  }

  // ---------------------------------------------------------------- checkpoints and retakes
  function checkpoint(label, E, stage) {
    E = E || sites.values().next().value; if (!E || !E.site.checkpoint) return false;
    stage = stage || E.stage;
    try {
      const js = JSON.stringify({ sim: E.simT, stageNo: E.stageNo, stage, data: E.site.checkpoint() });
      cps.set(label, { js, siteId: E.id, stage, stageNo: E.stageNo });
      while (cps.size > 10) cps.delete(cps.keys().next().value);
      return true;
    } catch (e) { note(`checkpoint failed: ${e && e.message} (it must be plain data that JSON can hold)`); return false; }
  }
  // film the stage that follows a checkpoint again: the world goes back, the same work happens, other cameras film it
  async function retake(label, shots) {
    const c = cps.get(label); if (!c) return { ok: false, why: 'no such checkpoint: ' + label + ' (have: ' + [...cps.keys()].join(', ') + ')' };
    const E = sites.get(c.siteId); if (!E || !E.site.restore) return { ok: false, why: 'the site cannot restore' };
    if (cur) return { ok: false, why: 'already filming' };
    const o = JSON.parse(c.js);
    E.retaking = true;
    guard(E, () => E.site.restore(o.data), 'restore'); E.simT = o.sim; E.stageNo = o.stageNo; E.stage = o.stage; E.counted = null;
    E.take = (E.take || 1) + 1;
    const ok = await startClip(E, c.stage, { take: E.take, shots: shots || ['s_tripod', 's_detail', 's_crane'], stageStarted: true });
    if (!ok) { E.retaking = false; return { ok: false, why: 'could not start the clip' }; }
    E.running = true; if (E.site.begin) guard(E, () => E.site.begin(c.stage), 'begin');
    return { ok: true };
  }

  // can the module be filmed twice with the same result? (a retake and a time-lapse both rely on it)
  function selfTest(id, secs = 20) {
    const E = sites.get(id || [...sites.keys()][0]); if (!E) return { ok: false, text: 'No construction site is registered.' };
    const s = E.site, r = check(s);
    if (!s.checkpoint || !s.restore || !s.hash) return { ok: false, text: reportText(s, r) + '\n  self-test needs checkpoint() / restore() / hash().' };
    testing = true;
    const out = [];
    try {
      const cp0 = JSON.stringify(s.checkpoint());
      const run = (step) => { s.restore(JSON.parse(cp0)); let t = 0; while (t < secs - 1e-9) { const d = Math.min(step, secs - t); s.update(d); t += d; } return String(s.hash()); };
      s.restore(JSON.parse(cp0)); const h0 = String(s.hash());
      let a = run(1 / 30), began = false;
      if (a === h0 && s.begin) { try { s.restore(JSON.parse(cp0)); s.begin(); began = true; a = run1(); } catch (e) { /* module needs a stage name: reported below */ } }
      function run1() { let t = 0; while (t < secs - 1e-9) { const d = Math.min(1 / 30, secs - t); s.update(d); t += d; } return String(s.hash()); }
      if (a === h0) { s.restore(JSON.parse(cp0)); return { ok: false, inconclusive: true, text: `${s.name || s.id}: nothing happened in ${secs} s of work (the site is idle), so repeatability cannot be tested. Run the check while a stage is running.` }; }
      const again = (step) => { s.restore(JSON.parse(cp0)); if (began) s.begin(); let t = 0; while (t < secs - 1e-9) { const d = Math.min(step, secs - t); s.update(d); t += d; } return String(s.hash()); };
      const b = again(1 / 30), c = again(1 / 4);
      s.restore(JSON.parse(cp0));
      const same = a === b, big = a === c;
      out.push(`${s.name || s.id}: ran ${secs} s of work three times from one checkpoint${began ? ' (it was idle, so a stage was started for the test and undone afterwards)' : ''}`);
      out.push(same ? '  repeatable: YES (same result twice) - retakes will show the same work' : '  repeatable: NO - two runs from the same checkpoint differ (something uses Math.random() or the real clock). A retake would show different work.');
      out.push(big ? '  time-lapse safe: YES (small and big steps give the same result)' : '  time-lapse safe: NO - big steps (1/4 s, what time-lapse uses) give a different result than small steps (1/30 s). Make update(dt) step in a fixed small step inside.');
      return { ok: same && big, same, big, text: out.join('\n') };
    } catch (e) { return { ok: false, text: `self-test failed: ${e && e.message}` }; }
    finally { testing = false; }
  }

  // ---------------------------------------------------------------- what the game asks
  const any = () => sites.values().next().value;
  return {
    cfg, saveCfg, sites, register, unregister, check, reportText, tick, startClip, runStage, checkpoint, retake, selfTest, hist, cps,
    active: () => !!cur,
    rolling: () => !!cur && cur.rolling,
    subject: () => (cur ? cur.E.subj : null),
    // where the ground / physics must be kept ready: the site, not the car. eye is where the camera is.
    // null when no site is being prepared or filmed (the game then streams round the player as always)
    anchor(eye) { const E = cur ? cur.E : warm; if (!E) return null; const c = E.subj.c, R = E.subj.R + 60, dx = eye[0] - c[0], dz = eye[2] - c[2], d = Math.hypot(dx, dz); if (!cur) return [c[0], c[1] + 2, c[2]]; return d > R ? [c[0] + dx / d * R, eye[1], c[2] + dz / d * R] : eye; },
    setView(eye, look) { view.eye = eye; view.look = look; },
    focusPoint: () => (cur ? view.look : null),
    watch(player) {
      const pts = [];
      for (const E of sites.values()) { const c = E.subj.c, p = player; if (cur && cur.E === E || !p || Math.hypot(p[0] - c[0], p[2] - c[2]) < 700) pts.push({ x: c[0], z: c[2], x2: c[0], z2: c[2], r: E.subj.R + 8, own: null }); }
      return pts;
    },
    rebase(sx, dy, sz) { for (const E of sites.values()) { E.subj.c[0] -= sx; E.subj.c[2] -= sz; E.marksKey = ''; E.tmem.clear(); if (E.site.shift) guard(E, () => E.site.shift(sx, dy, sz), 'shift'); } },
    draw(r) { for (const E of sites.values()) if (E.site.draw && !E.dead) guard(E, () => E.site.draw(r), 'draw'); },
    label() { if (!cur) return ''; const d = h.dirOf(); return `${cur.E.site.name || cur.E.id} · ${cur.stage.replace(/_/g, ' ')} · ${d.label()}${cur.speedNow > 1.3 ? ' · ' + cur.speedNow.toFixed(0) + 'x' : ''}`; },
    status() {
      const out = { auto: cfg.auto, speed: cfg.speed, sites: [...sites.values()].map((E) => ({ id: E.id, stage: E.stage, stageNo: E.stageNo, running: !!E.running })), filming: cur ? { site: cur.E.id, stage: cur.stage, phase: cur.phase, t: +rt().toFixed(1), speed: +cur.speedNow.toFixed(1) } : null, checkpoints: [...cps.keys()] };
      return out;
    },
    setBlocked(b) { if (cur) cur.blockedNow = b; },
    any,
  };
}
