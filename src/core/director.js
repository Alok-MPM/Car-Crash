// DIRECTOR: an automatic cinematic camera. It cuts between a small library of film shots around a SUBJECT (the player's car now; later an NPC, a machine or a construction site: anything that
// can say where it is, how it moves and how big it is). It opens with a slow high establishing shot, then picks shots that suit the speed (tracking, low side, flyby, drone, orbit, hood),
// never repeats the same shot twice in a row, and cuts to a close orbit when something is hit. Cameras never go under the ground or inside walls (a ray from the subject pulls them in).
//
// subject = { pos:[x,y,z], vel:[x,y,z], hdg (yaw, forward = (sin, cos) on x/z), speed (m/s), len, height, impact (0..1.4), hood:() => ({eye, look}) }
export function createDirector({ gAt, ray }) {
  const rnd = Math.random, PI = Math.PI, MIN_SHOT = 2.5;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (u) => u * u * (3 - 2 * u);
  const lerp = (a, b, u) => a + (b - a) * u;
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const dirs = (s) => { const f = [Math.sin(s.hdg), 0, Math.cos(s.hdg)]; return { f, r: [f[2], 0, -f[0]] }; };   // forward and right on the ground plane

  // keep a smoothed point moving with the same speed as its target, so a fast subject does not drift out of frame (the steady-state lag of a first-order filter is v / rate, so aim v / rate ahead)
  const chase = (cur, target, vel, rate, dt) => { const k = 1 - Math.exp(-rate * dt); return [0, 1, 2].map((i) => cur[i] + (target[i] + vel[i] / rate - cur[i]) * k); };

  // pull a camera in front of a wall / the ground
  function clear(eye, s) {
    const o = [s.pos[0], s.pos[1] + 1, s.pos[2]], d = sub(eye, o), L = len3(d);
    if (L > 1.5 && ray) { const n = [d[0] / L, d[1] / L, d[2] / L], hit = ray(o, n, L + 0.4); if (hit) return add(o, n, Math.max(1.2, hit.t - 0.35)); }
    return eye;
  }
  const groundSafe = (e) => { const g = gAt(e[0], e[2]) + 0.45; if (e[1] < g) e[1] = g; return e; };
  const sizeOf = (s) => Math.max(3.5, s.len || 4.5);
  // choose the side of the subject that is not blocked by a wall / median divider / barrier (a ray at wheel height from the car to where the camera would stand)
  const sideFree = (s, side, lat) => { if (!ray) return true; const r = dirs(s).r; return !ray([s.pos[0], s.pos[1] + 0.3, s.pos[2]], [r[0] * side, 0, r[2] * side], lat + 0.6); };
  const pickSide = (s, lat) => { const a = rnd() < 0.5 ? -1 : 1; return sideFree(s, a, lat) ? a : sideFree(s, -a, lat) ? -a : a; };

  // ---- the shot library. init(s) is called at the cut, step(dt, s, t, u) returns { eye, look, fov } (u = 0..1 progress through the planned length)
  const SHOTS = {
    establish: {   // slow high wide shot that sinks towards the subject: the opening "poster" shot
      label: 'Establishing', moving: false, base: 6.5,
      init(s, sh) { const { f, r } = dirs(s), side = rnd() < 0.5 ? -1 : 1, L = sizeOf(s); sh.r0 = add(add([0, 40 + rnd() * 18, 0], r, side * (46 + rnd() * 24)), f, -(30 + rnd() * 30)); sh.r1 = add(add([0, 9 + rnd() * 4, 0], r, side * (L * 3.2)), f, -(L * 3.4)); sh.eye = add(s.pos, sh.r0); },
      step(dt, s, t, u, sh) { const e = ease(u), rel = [lerp(sh.r0[0], sh.r1[0], e), lerp(sh.r0[1], sh.r1[1], e), lerp(sh.r0[2], sh.r1[2], e)]; sh.eye = chase(sh.eye, add(s.pos, rel), s.vel, 4, dt); return { eye: sh.eye, look: add(s.pos, [0, 1, 0]), fov: lerp(46, 56, e) }; },
    },
    chase: {
      label: 'Chase low', moving: true, base: 5,
      init(s, sh) { sh.eye = add(s.pos, [0, 1, 0]); sh.k = 0.8 + rnd() * 0.5; },
      step(dt, s, t, u, sh) { const { f } = dirs(s), L = sizeOf(s), sp = clamp(s.speed / 60, 0, 1); sh.eye = chase(sh.eye, add(add(s.pos, f, -(L * 0.9 + 2.8) * sh.k), [0, 0.85 + sp * 0.3, 0]), s.vel, 9, dt); return { eye: sh.eye, look: add(add(s.pos, f, 6), [0, 0.55, 0]), fov: 58 + sp * 14 }; },
    },
    low: {         // alongside at wheel height, tracking
      label: 'Low side', moving: true, base: 4.5,
      init(s, sh) { sh.side = pickSide(s, sizeOf(s) * 0.5 + 2.6); sh.shift = lerp(-0.4, 0.9, rnd()); sh.eye = add(s.pos, [0, 0.6, 0]); },
      step(dt, s, t, u, sh) { const { f, r } = dirs(s), L = sizeOf(s); sh.eye = chase(sh.eye, add(add(add(s.pos, r, sh.side * (L * 0.5 + 2.6)), f, sh.shift * L), [0, 0.75, 0]), s.vel, 10, dt); return { eye: sh.eye, look: add(add(s.pos, f, 1.2), [0, 0.5, 0]), fov: 40 + clamp(s.speed / 80, 0, 1) * 8 }; },
    },
    front: {       // ahead of the car, low, looking back at it
      label: 'Front low', moving: true, base: 3.6,
      init(s, sh) { sh.side = rnd() < 0.5 ? -1 : 1; sh.eye = add(s.pos, [0, 0.7, 0]); },
      step(dt, s, t, u, sh) { const { f, r } = dirs(s), L = sizeOf(s); sh.eye = chase(sh.eye, add(add(add(s.pos, f, 7 + L * 0.9 + clamp(s.speed / 8, 0, 6)), r, sh.side * 1.1), [0, 0.65, 0]), s.vel, 8, dt); return { eye: sh.eye, look: add(s.pos, [0, 0.55, 0]), fov: 54 }; },
    },
    orbit: {
      label: 'Orbit', moving: false, base: 5.5,
      init(s, sh) { sh.a = rnd() * PI * 2; sh.w = (rnd() < 0.5 ? -1 : 1) * (0.3 + rnd() * 0.15) / (1 + s.speed / 12); sh.R = sizeOf(s) * 1.6 + 3 + rnd() * 3; sh.h = 1.3 + rnd() * 1.2; sh.eye = add(s.pos, [Math.sin(sh.a) * sh.R, sh.h, Math.cos(sh.a) * sh.R]); },
      step(dt, s, t, u, sh) { sh.a += sh.w * dt; sh.eye = chase(sh.eye, add(s.pos, [Math.sin(sh.a) * sh.R, sh.h, Math.cos(sh.a) * sh.R]), s.vel, 12, dt); return { eye: sh.eye, look: add(s.pos, [0, 0.6, 0]), fov: 50 }; },
    },
    drone: {       // high three-quarter rear
      label: 'Drone', moving: true, base: 5.5,
      init(s, sh) { sh.side = pickSide(s, 7); sh.eye = add(s.pos, [0, 8, 0]); },
      step(dt, s, t, u, sh) { const { f, r } = dirs(s); sh.eye = chase(sh.eye, add(add(add(s.pos, f, -(13 + s.speed * 0.18)), r, sh.side * 7), [0, 7 + s.speed * 0.06, 0]), s.vel, 5, dt); return { eye: sh.eye, look: add(add(s.pos, f, 3), [0, 0.8, 0]), fov: 55 }; },
    },
    flyby: {       // tripod set ahead beside the road; the car drives past while the camera pans with it
      label: 'Fly-by', moving: true, base: 7, needSpeed: 7,
      init(s, sh) {
        const { f, r } = dirs(s), side = pickSide(s, 12), d = clamp(s.speed * 3.2, 28, 85);
        let p = add(add(s.pos, f, d), r, side * (8 + rnd() * 6)); p[1] = gAt(p[0], p[2]) + 1.2 + rnd() * 0.9; p = clear(p, { pos: s.pos });
        sh.eye = p; sh.look = add(s.pos, [0, 0.7, 0]);
      },
      step(dt, s, t, u, sh) { const { f } = dirs(s), tgt = add(s.pos, [0, 0.7, 0]), dist = len3(sub(tgt, sh.eye)); sh.look = chase(sh.look, tgt, s.vel, 16, dt); sh.done = (s.pos[0] - sh.eye[0]) * f[0] + (s.pos[2] - sh.eye[2]) * f[2] > 14; return { eye: sh.eye, look: sh.look, fov: clamp(16 + 800 / Math.max(14, dist), 18, 58) }; },
    },
    hood: {
      label: 'Hood', moving: true, base: 4,
      init() {},
      step(dt, s) { const h = s.hood ? s.hood() : null; return h ? { eye: h.eye, look: h.look, fov: 70 } : null; },
    },
    impact: {      // close slow orbit after a hit
      label: 'Impact', moving: false, base: 3.6,
      init(s, sh) { sh.a = rnd() * PI * 2; sh.w = (rnd() < 0.5 ? -1 : 1) * 0.5; sh.R = sizeOf(s) * 1.2 + 2.5; sh.eye = add(s.pos, [Math.sin(sh.a) * sh.R, 1.2, Math.cos(sh.a) * sh.R]); },
      step(dt, s, t, u, sh) { sh.a += sh.w * dt; sh.eye = chase(sh.eye, add(s.pos, [Math.sin(sh.a) * sh.R, 1.1 + u * 0.8, Math.cos(sh.a) * sh.R]), s.vel, 12, dt); return { eye: sh.eye, look: add(s.pos, [0, 0.5, 0]), fov: 46 }; },
    },
  };


  // ---- CONSTRUCTION SITE shots. The subject is a site: { kind:'site', c:[x,y,z] ground centre of the work, R radius (m), H built height (m), front (yaw the site faces), marks:[{eye,look,fov}], t: focus target or null }
  // The target t (an excavator, a truck, a worker) is an ordinary car-like subject, so the car shots (orbit, low, front, drone) also work on it.
  const ring = (c, a, d, h) => [c[0] + Math.sin(a) * d, c[1] + h, c[2] + Math.cos(a) * d];
  const aimAt = (s, k = 0.35) => [s.c[0], s.c[1] + s.H * k + 1.5, s.c[2]];
  const SITE = {
    s_establish: {   // the opening poster shot: high and wide, sinking towards the site
      site: true, label: 'Site establishing', moving: false, base: 7,
      init(s, sh) { sh.a = s.front + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.5); sh.d0 = 3 * s.R + 26; sh.h0 = 1.6 * s.R + s.H + 24; sh.d1 = 1.9 * s.R + 14; sh.h1 = 0.45 * s.R + s.H + 7; sh.eye = ring(s.c, sh.a, sh.d0, sh.h0); },
      step(dt, s, t, u, sh) { const e = ease(u); sh.eye = ring(s.c, sh.a + e * 0.18, lerp(sh.d0, sh.d1, e), lerp(sh.h0, sh.h1, e)); return { eye: sh.eye, look: aimAt(s), fov: lerp(46, 56, e) }; },
    },
    s_crane: {       // slow orbit round the whole site, high enough to see over the work
      site: true, label: 'Crane orbit', moving: false, base: 8,
      init(s, sh) { sh.a = s.front + (rnd() - 0.5) * 1.6; sh.w = (rnd() < 0.5 ? -1 : 1) * (PI * 2) / (46 + rnd() * 14); sh.d = 1.45 * s.R + 14; sh.h = 0.35 * s.R + 0.9 * s.H + 6; sh.eye = ring(s.c, sh.a, sh.d, sh.h); },
      step(dt, s, t, u, sh) { sh.a += sh.w * dt; sh.eye = ring(s.c, sh.a, sh.d + s.H * 0.4, sh.h); return { eye: sh.eye, look: aimAt(s), fov: 52 }; },
    },
    s_top: {         // high, steeply down, slowly drifting: the layout of the whole site
      site: true, label: 'Top view', moving: false, base: 5.5,
      init(s, sh) { sh.a = s.front + rnd() * PI * 2; sh.w = (rnd() < 0.5 ? -1 : 1) * 0.07; },
      step(dt, s, t, u, sh) { sh.a += sh.w * dt; const hgt = 1.5 * s.R + s.H + 32, off = hgt * 0.5; sh.eye = [s.c[0] + Math.sin(sh.a) * off, s.c[1] + hgt, s.c[2] + Math.cos(sh.a) * off]; return { eye: sh.eye, look: [s.c[0], s.c[1] + s.H * 0.4, s.c[2]], fov: 58 }; },
    },
    s_tripod: {      // a fixed camera on a marked spot: the same view in every stage, so the stages can be cut together and compared
      site: true, label: 'Tripod', moving: false, base: 8, fixed: true,
      init(s, sh) { const n = s.marks && s.marks.length ? s.marks.length : 0; sh.k = n ? (s.tripodNext = (s.tripodNext || 0) + 1) - 1 : 0; sh.m = n ? s.marks[sh.k % n] : null; },
      step(dt, s, t, u, sh) { const m = sh.m; if (!m) return null; return { eye: m.eye, look: m.look, fov: m.fov }; },
    },
    s_reveal: {      // end of a stage: starts close and low, rises and pulls back to show what was built
      site: true, label: 'Reveal', moving: false, base: 6, endShot: true,
      init(s, sh) { sh.a = s.front + (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.3); sh.d0 = 0.9 * s.R + 9; sh.h0 = 1.8 + 0.12 * s.H; sh.d1 = 2.1 * s.R + 18; sh.h1 = 0.5 * s.R + s.H + 8; sh.eye = ring(s.c, sh.a, sh.d0, sh.h0); },
      step(dt, s, t, u, sh) { const e = ease(u); sh.eye = ring(s.c, sh.a - e * 0.4, lerp(sh.d0, sh.d1, e), lerp(sh.h0, sh.h1, e)); return { eye: sh.eye, look: aimAt(s, 0.45), fov: lerp(48, 54, e) }; },
    },
    s_detail: {      // close on the machine or worker that is doing the work (needs a target)
      site: true, needT: true, label: 'Close on the work', moving: true, base: 4.5,
      init(s, sh) { const t = s.t; sh.side = rnd() < 0.5 ? -1 : 1; sh.k = 0.9 + rnd() * 0.5; sh.eye = t ? add(t.pos, [sh.side * 4, 1.5, 4]) : s.c.slice(); },
      step(dt, s, t, u, sh) {
        const tg = s.t; if (!tg) return null; const { f, r } = dirs(tg), L = sizeOf(tg);
        const want = add(add(add(tg.pos, r, sh.side * (L * 0.5 + 2.6) * sh.k), f, -L * 0.15), [0, clamp(0.8 + L * 0.18, 1.2, 2.6), 0]);
        sh.eye = chase(sh.eye, want, tg.vel, 7, dt);
        return { eye: sh.eye, look: add(tg.pos, [0, clamp(L * 0.2, 0.6, 1.8), 0]), fov: 42 };
      },
    },
  };
  Object.assign(SHOTS, SITE);
  // target shots that also work on a site's focus target (they take the target as the subject)
  const T_SHOTS = ['orbit', 'low', 'front', 'drone'];

  let cur = null, sh = null, name = '', shotT = 0, shotLen = 5, hist = [], lastPos = null, lastImpact = 0, sinceCut = 0, hitWait = 0, fpsS = 60, held = false, blockedT = 0, tKey = '', hook = null, queue = null;
  const out = { eye: [0, 0, 0], look: [0, 0, 0], fov: 55, shot: '' };

  function chooseSite(s) {
    const t = s.t, act = t && t.state && t.state !== 'idle';
    const w = { s_crane: 1, s_tripod: 1.1, s_top: 0.45, s_detail: t ? (act ? 1.5 : 0.5) : 0, orbit: t ? 0.9 : 0, low: t ? 0.8 : 0, drone: t ? 0.4 : 0, front: t && t.speed > 0.5 ? 0.5 : 0 };
    if (queue && queue.length) { const q = queue.shift(); if (SHOTS[q] && (!SHOTS[q].needT || t)) return q; }
    for (const k of hist) if (k in w) w[k] *= 0.25;
    const last = hist[hist.length - 1]; if (last in w) w[last] = 0;
    let tot = 0; for (const k in w) tot += w[k];
    let x = rnd() * tot; for (const k in w) { x -= w[k]; if (x <= 0 && w[k] > 0) return k; }
    return 's_crane';
  }
  function choose(s) {
    if (s.kind === 'site') return chooseSite(s);
    const fast = s.speed > 14, idle = s.speed < 2.5;
    const w = { chase: fast ? 1 : 0.3, low: fast ? 1.2 : 0.7, front: fast ? 0.9 : 0.5, orbit: idle ? 1.4 : 0.35, drone: 0.9, flyby: s.speed >= 7 ? 1.1 : 0, hood: s.hood && !idle ? 0.5 : 0 };
    if (fpsS < 35) { w.flyby *= 0.25; w.chase *= 1.5; w.low *= 1.3; }     // on a slow frame rate a fixed camera watching a fast car judders; shots that travel with the car look smoother
    for (const k of hist) if (k in w) w[k] *= 0.25;     // do not repeat what was just shown
    const last = hist[hist.length - 1]; if (last in w) w[last] = 0;
    let tot = 0; for (const k in w) tot += w[k];
    let x = rnd() * tot; for (const k in w) { x -= w[k]; if (x <= 0 && w[k] > 0) return k; }
    return 'chase';
  }
  const subjFor = (s, shot) => (s.kind === 'site' && !shot.site ? s.t || null : s);
  function cut(s, key) {
    const shot = SHOTS[key], sj = subjFor(s, shot);
    if (!sj) { key = 's_crane'; return cut(s, key); }          // a target shot but nothing to follow any more
    name = key; cur = shot; sh = {}; shotT = 0; sinceCut = 0; blockedT = 0;
    shotLen = cur.base * lerp(0.8, 1.25, rnd()) * (sj.speed > 30 && key !== 'establish' ? 0.75 : 1);
    cur.init(sj, sh); hist.push(key); if (hist.length > 3) hist.shift();
    if (hook) hook('cut', { key, label: cur.label });
  }

  // is the view from the camera to what it films blocked by something that is not part of the work itself? (site shots only)
  function viewBlocked(eye, aim, s, sj) {
    if (!ray) return false;
    const d = sub(aim, eye), L = len3(d); if (L < 4) return false;
    const n = [d[0] / L, d[1] / L, d[2] / L], own = s.kind === 'site' ? (sj === s ? s.R + 2 : 1.5) : 1.5;     // the site's own walls may stand in front of the very middle, nothing else may
    const hit = ray(eye, n, L - own);
    return !!hit;
  }

  return {
    label: () => (cur ? cur.label : ''),
    key: () => name,
    onEvent(fn) { hook = fn; },
    // start a sequence: always opens with the establishing shot (a site opens with its own)
    begin(s) { hist = []; lastPos = null; lastImpact = s.impact || 0; blockedT = 0; tKey = ''; let first = s.kind === 'site' ? 's_establish' : 'establish'; if (s.kind === 'site') { s.tripodNext = 0; while (queue && queue.length) { const q = queue.shift(); if (SHOTS[q] && (!SHOTS[q].needT || s.t)) { first = q; break; } } } cut(s, first); },
    next(s) { cut(s, choose(s)); },
    force(s, key) { if (SHOTS[key]) cut(s, key); },
    plan(list) { queue = list && list.length ? list.slice() : null; },       // shots the next cuts take, in this order (a retake with other cameras); then the normal choice goes on
    hold(on) { held = !!on; },                           // freeze the current shot (used by the on-device camera test)     // for tests / future scene scripts
    update(dt, s) {
      if (!cur) this.begin(s);
      fpsS += (Math.min(1 / Math.max(dt, 1e-3), 120) - fpsS) * Math.min(1, dt * 0.5);
      dt = Math.min(dt, 0.1); shotT += dt; sinceCut += dt;
      const site = s.kind === 'site';
      const jumped = lastPos && len3(sub(s.pos, lastPos)) > (site ? 400 : 30); lastPos = s.pos.slice();       // repair / teleport: new scene, new shot
      if (!site && (s.impact || 0) > 0.55 && lastImpact <= 0.55) hitWait = 1.5; lastImpact = s.impact || 0;     // a hit asks for the close shot; it waits a moment if we just cut
      hitWait = Math.max(0, hitWait - dt); const hit = !site && hitWait > 0 && sinceCut > 0.45;
      // on a site: the camera goes where the work is. A different machine / worker starts working (or the one we watch stops): cut to a shot of it
      let tNew = false;
      if (site) { const k = s.t ? s.t.id + ':' + (s.t.state || '') : ''; tNew = k !== tKey && !!s.t && s.t.state && s.t.state !== 'idle' && sinceCut > 2.5; tKey = k; }
      const sj0 = cur && subjFor(s, cur);
      if (held) { /* a test holds one shot: no automatic cuts */ }
      else if (jumped) cut(s, site ? 's_establish' : 'establish');
      else if (hit && name !== 'impact') { hitWait = 0; cut(s, 'impact'); }
      else if (tNew) cut(s, choose(s));
      // a shot on a site always runs at least MIN_SHOT seconds (a shot that ends sooner is a flash, not a shot); only a lost subject, a jump, a hit or a blocked view may cut it short
      else if (!sj0 || ((shotT > shotLen || (sh && sh.done) || (cur.needSpeed && sj0.speed < cur.needSpeed * 0.4 && shotT > 1.5)) && (!site || sinceCut > MIN_SHOT))) cut(s, choose(s));
      let sj = subjFor(s, cur) || s;
      let r = cur.step(dt, sj, shotT, held ? 0.5 : clamp(shotT / shotLen, 0, 1), sh);
      if (!r) { cut(s, held ? name : choose(s)); sj = subjFor(s, cur) || s; r = cur.step(dt, sj, shotT, 0, sh); if (!r) r = { eye: add(s.pos, [0, 3, -8]), look: s.pos, fov: 58 }; }
      let e;
      if (site) {
        e = groundSafe(r.eye.slice());
        if (!held && !cur.fixed) {      // something that is not the work stands between the lens and the subject for too long: cut to another shot
          blockedT = viewBlocked(e, r.look, s, sj) ? blockedT + dt : Math.max(0, blockedT - dt * 2);
          if (blockedT > 0.7 && sinceCut > MIN_SHOT * 0.8) { if (hook) hook('blocked', { key: name, label: cur.label }); const bad = name; cut(s, choose(s)); if (name === bad) cut(s, 's_top'); }
        }
      } else e = groundSafe(clear(r.eye.slice(), s));
      out.eye = e; out.look = r.look; out.fov = r.fov; out.shot = cur.label;
      return out;
    },
  };
}
