// DIRECTOR: an automatic cinematic camera. It cuts between a small library of film shots around a SUBJECT (the player's car now; later an NPC, a machine or a construction site: anything that
// can say where it is, how it moves and how big it is). It opens with a slow high establishing shot, then picks shots that suit the speed (tracking, low side, flyby, drone, orbit, hood),
// never repeats the same shot twice in a row, and cuts to a close orbit when something is hit. Cameras never go under the ground or inside walls (a ray from the subject pulls them in).
//
// subject = { pos:[x,y,z], vel:[x,y,z], hdg (yaw, forward = (sin, cos) on x/z), speed (m/s), len, height, impact (0..1.4), hood:() => ({eye, look}) }
export function createDirector({ gAt, ray }) {
  const rnd = Math.random, PI = Math.PI;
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

  let cur = null, sh = null, name = '', shotT = 0, shotLen = 5, hist = [], lastPos = null, lastImpact = 0, sinceCut = 0, hitWait = 0, fpsS = 60, held = false;
  const out = { eye: [0, 0, 0], look: [0, 0, 0], fov: 55, shot: '' };

  function choose(s) {
    const fast = s.speed > 14, idle = s.speed < 2.5;
    const w = { chase: fast ? 1 : 0.3, low: fast ? 1.2 : 0.7, front: fast ? 0.9 : 0.5, orbit: idle ? 1.4 : 0.35, drone: 0.9, flyby: s.speed >= 7 ? 1.1 : 0, hood: s.hood && !idle ? 0.5 : 0 };
    if (fpsS < 35) { w.flyby *= 0.25; w.chase *= 1.5; w.low *= 1.3; }     // on a slow frame rate a fixed camera watching a fast car judders; shots that travel with the car look smoother
    for (const k of hist) if (k in w) w[k] *= 0.25;     // do not repeat what was just shown
    const last = hist[hist.length - 1]; if (last in w) w[last] = 0;
    let tot = 0; for (const k in w) tot += w[k];
    let x = rnd() * tot; for (const k in w) { x -= w[k]; if (x <= 0 && w[k] > 0) return k; }
    return 'chase';
  }
  function cut(s, key) {
    name = key; cur = SHOTS[key]; sh = {}; shotT = 0; sinceCut = 0;
    shotLen = cur.base * lerp(0.8, 1.25, rnd()) * (s.speed > 30 && key !== 'establish' ? 0.75 : 1);
    cur.init(s, sh); hist.push(key); if (hist.length > 3) hist.shift();
  }

  return {
    label: () => (cur ? cur.label : ''),
    // start a sequence: always opens with the establishing shot
    begin(s) { hist = []; lastPos = null; lastImpact = s.impact || 0; cut(s, 'establish'); },
    next(s) { cut(s, choose(s)); },
    force(s, key) { if (SHOTS[key]) cut(s, key); },
    hold(on) { held = !!on; },                           // freeze the current shot (used by the on-device camera test)     // for tests / future scene scripts
    update(dt, s) {
      if (!cur) this.begin(s);
      fpsS += (Math.min(1 / Math.max(dt, 1e-3), 120) - fpsS) * Math.min(1, dt * 0.5);
      dt = Math.min(dt, 0.1); shotT += dt; sinceCut += dt;
      const jumped = lastPos && len3(sub(s.pos, lastPos)) > 30; lastPos = s.pos.slice();       // repair / teleport: new scene, new shot
      if ((s.impact || 0) > 0.55 && lastImpact <= 0.55) hitWait = 1.5; lastImpact = s.impact || 0;     // a hit asks for the close shot; it waits a moment if we just cut
      hitWait = Math.max(0, hitWait - dt); const hit = hitWait > 0 && sinceCut > 0.45;
      if (held) { /* a test holds one shot: no automatic cuts */ }
      else if (jumped) cut(s, 'establish');
      else if (hit && name !== 'impact') { hitWait = 0; cut(s, 'impact'); }
      else if (shotT > shotLen || (sh && sh.done) || (cur.needSpeed && s.speed < cur.needSpeed * 0.4 && shotT > 1.5)) cut(s, choose(s));
      let r = cur.step(dt, s, shotT, held ? 0.5 : clamp(shotT / shotLen, 0, 1), sh);
      if (!r) { cut(s, held ? name : choose(s)); r = cur.step(dt, s, shotT, 0, sh); if (!r) r = { eye: add(s.pos, [0, 3, -8]), look: s.pos, fov: 58 }; }
      const e = groundSafe(clear(r.eye.slice(), s));
      out.eye = e; out.look = r.look; out.fov = r.fov; out.shot = cur.label;
      return out;
    },
  };
}
