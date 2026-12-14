// PLACEHOLDER CONSTRUCTION SITE: not the real construction. It exists so the film system (cameras, stage clips, time-lapse, checkpoints, the module checker) can be tried and tested on the
// device before the real construction module is added. It is made of plain coloured boxes: a marked plot, a few workers, an excavator, a truck, a mixer, and a "building" that rises stage by
// stage (bhumi_poojan, clear, excavate, base, structure, roof). It follows docs/FILM_CONTRACT.md exactly, so it also shows what a real module has to provide.
//
// Everything is a pure function of the site clock (no Math.random, no real clock), so a retake and a time-lapse give the same picture. options.bug = 'random' | 'steps' makes it deliberately
// NOT repeatable (so the module checker can be shown catching it).
import { box } from './geo.js';

const STAGES = [['bhumi_poojan', 16], ['clear', 20], ['excavate', 36], ['base', 28], ['structure', 48], ['roof', 20]];
const TOTAL = STAGES.reduce((a, s) => a + s[1], 0);
const PREP = 3;                                            // the "prepare" event goes out this many sim seconds before a stage starts

export function createDemoSite({ gAt, x, z, front = 0, bug = '' }) {
  const S = { id: 'demo1', name: 'Placeholder site', t: 0, ix: -1, started: false, prep: -1, fuzz: 0, x, z, y0: gAt(x, z), R: 16, front };
  let meshes = {}, ent = [];
  const stageAt = (t) => { let a = 0; for (let i = 0; i < STAGES.length; i++) { if (t < a + STAGES[i][1]) return { i, p: (t - a) / STAGES[i][1], left: a + STAGES[i][1] - t, a }; a += STAGES[i][1]; } return { i: STAGES.length, p: 1, left: 0, a: TOTAL }; };
  const local = (u, v) => [S.x + Math.sin(S.front) * v + Math.cos(S.front) * u, S.z + Math.cos(S.front) * v - Math.sin(S.front) * u];      // u across, v along "front" (the way the site faces)

  // ---- the clock. Stage events go out when the clock crosses a boundary; nothing before begin()
  S.onStage = null;
  const emit = (phase, i) => { if (S.onStage) { const c = local(0, 0); S.onStage({ site: S.id, name: STAGES[i][0], phase, pos: [c[0], S.y0, c[1]], radius: S.R }); } };
  S.update = (dt) => {
    if (!S.started) return;
    if (bug === 'random') dt *= 1 + (Math.random() - 0.5) * 0.02;          // deliberately not repeatable
    if (bug === 'steps') dt *= 1 + dt * 0.4;                              // deliberately depends on the size of the step
    const t0 = S.t; S.t = Math.min(TOTAL, S.t + dt);
    // events: prepare (a few seconds ahead), end / start at a boundary
    let a = 0;
    for (let i = 0; i < STAGES.length; i++) {
      const s = a, e = a + STAGES[i][1];
      if (i > 0 && t0 < s - PREP && S.t >= s - PREP && S.prep !== i) { S.prep = i; emit('prepare', i); }
      if (t0 < s && S.t >= s) { if (i > 0) emit('end', i - 1); emit('start', i); S.ix = i; }
      if (i === STAGES.length - 1 && t0 < e && S.t >= e) emit('end', i);
      a = e;
    }
  };
  S.begin = (name) => {                                    // the host says go 
    if (S.started) return;
    S.started = true; S.ix = -1; S.prep = -1;
    emit('start', 0); S.ix = 0;
  };
  S.nextStage = () => (S.started ? '' : STAGES[0][0]);        // the stage begin() would start now ('' when none is waiting)
  S.prepare = () => {};
  S.ready = () => true;
  S.info = () => { const st = stageAt(S.t), h = wallH(S.t) + (st.i >= 5 ? 0.35 : 0); return { pos: [S.x, S.y0, S.z], radius: S.R, height: h, maxRadius: S.R + 3, maxHeight: 8, front: S.front }; };
  S.eta = () => (S.started && S.t < TOTAL ? stageAt(S.t).left : 0);
  S.checkpoint = () => ({ t: S.t, ix: S.ix, started: S.started, prep: S.prep });
  S.restore = (c) => { S.t = c.t; S.ix = c.ix; S.started = c.started; S.prep = c.prep; };
  S.hash = () => { const f = S.focus().map((e) => `${e.id}:${e.pos[0].toFixed(2)},${e.pos[2].toFixed(2)}:${e.state}`).join('|'); return `${S.t.toFixed(3)}|${S.ix}|${f}`; };
  S.mute = () => {};
  S.shift = (sx, dy, sz) => { S.x -= sx; S.z -= sz; S.y0 += dy; };

  // ---- the people and machines: positions are functions of the clock
  const wallH = (t) => { const st = stageAt(t); return st.i < 4 ? 0 : st.i === 4 ? 7 * st.p : 7; };
  S.focus = () => {
    const t = S.t, st = stageAt(t), on = S.started && t < TOTAL, out = [];
    const P = (u, v) => { const c = local(u, v); return [c[0], gAt(c[0], c[1]), c[1]]; };
    const walk = (u0, v0, u1, v1, per, ph) => { const k = ((t / per + ph) % 1), d = k < 0.5 ? k * 2 : 2 - k * 2, uu = u0 + (u1 - u0) * d, vv = v0 + (v1 - v0) * d; return { pos: P(uu, vv), dir: k < 0.5 ? 1 : -1, u0, v0, u1, v1 }; };
    const hd = (w) => S.front + Math.atan2((w.u1 - w.u0) * w.dir, (w.v1 - w.v0) * w.dir);
    // excavator: works at the pit edge from "clear" to "base"
    { const dig = on && st.i >= 1 && st.i <= 3; out.push({ id: 'exc1', kind: 'excavator', pos: dig ? P(-9 + 5 * Math.abs(Math.sin(t * 0.5)), 8) : P(-12, 10), hdg: S.front + 1.2, speed: dig ? 0.8 : 0, state: dig ? 'digging' : 'idle', size: 7 }); }
    // truck: shuttles in and out during excavate and base
    { const run = on && (st.i === 2 || st.i === 3), k = (t / 12) % 1, d = k < 0.5 ? k * 2 : 2 - k * 2; out.push({ id: 'trk1', kind: 'truck', pos: run ? P(12, 26 - 24 * d) : P(14, 26), hdg: S.front + Math.PI + (k < 0.5 ? 0 : Math.PI), speed: run ? 4 : 0, state: run ? (d > 0.95 ? 'dumping' : 'moving') : 'idle', size: 8 }); }
    // mixer: concrete for base and structure
    { const run = on && (st.i === 3 || st.i === 4); out.push({ id: 'mix1', kind: 'mixer', pos: P(11, 6), hdg: S.front - 1.2, speed: 0, state: run ? 'mixing' : 'idle', size: 7 }); }
    // workers
    for (let i = 0; i < 3; i++) {
      const busy = on && (st.i === 0 ? true : st.i >= 3);
      const w = st.i === 0 ? { pos: P(Math.sin(t * 0.4 + i * 2.1) * 3, 1 + Math.cos(t * 0.4 + i * 2.1) * 3), dir: 1, u0: 0, v0: 0, u1: 1, v1: 0 } : walk(-6 + i * 5, -8, -4 + i * 5, 4, 18 + i * 3, i * 0.31);
      out.push({ id: 'w' + (i + 1), kind: 'worker', pos: w.pos, hdg: st.i === 0 ? S.front + t * 0.4 + i * 2.1 + 1.57 : hd(w), speed: busy ? 1.2 : 0, state: st.i === 0 ? 'praying' : busy ? 'carrying' : 'idle', size: 1.8 });
    }
    return out;
  };

  // ---- drawing (coloured boxes, nothing else)
  const mesh = (r, key, col, rough = 0.85) => meshes[key] || (meshes[key] = r.createMesh(box(0.5, 0.5, 0.5), { mat: { kind: 0, base: col, rough, metal: 0 }, radius: 600 }));
  const m = new Float32Array(16);
  const put = (r, key, col, cx, cy, cz, yaw, sx, sy, sz, cast = true) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    m.fill(0); m[0] = c * sx; m[2] = -s * sx; m[5] = sy; m[8] = s * sz; m[10] = c * sz; m[12] = cx; m[13] = cy; m[14] = cz; m[15] = 1;
    r.add(mesh(r, key, col), m, { cast });
  };
  S.draw = (r) => {
    const t = S.t, st = stageAt(t), g = S.y0;
    const at = (u, v, hh, key, col, yaw, sx, sy, sz, cast) => { const c = local(u, v); put(r, key, col, c[0], gAt(c[0], c[1]) + hh, c[1], S.front + yaw, sx, sy, sz, cast); };
    // the marked plot: four thin boards on the ground
    for (const [u, v, w, d] of [[0, -8, 16, 0.3], [0, 8, 16, 0.3], [-8, 0, 0.3, 16], [8, 0, 0.3, 16]]) at(u, v, 0.08, 'plot', [0.9, 0.9, 0.85], 0, w, 0.16, d, false);
    if (st.i >= 1) at(0, 0, 0.03, 'clr', [0.45, 0.33, 0.2], 0, 15 * Math.min(1, st.i > 1 ? 1 : st.p), 0.06, 15 * Math.min(1, st.i > 1 ? 1 : st.p), false);
    if (st.i >= 2) at(0, 0, 0.05, 'pit', [0.18, 0.12, 0.08], 0, 12 * Math.min(1, st.i > 2 ? 1 : st.p), 0.06, 12 * Math.min(1, st.i > 2 ? 1 : st.p), false);
    if (st.i >= 2) at(-11, 3, 0.9 * Math.min(1, st.i > 2 ? 1 : st.p) * 0.5, 'mound', [0.5, 0.36, 0.22], 0.3, 4, 1.8 * Math.min(1, st.i > 2 ? 1 : st.p) + 0.1, 4);
    if (st.i === 0 || st.i === 1) { at(0, 1, 0.5, 'altar', [0.85, 0.82, 0.7], 0, 1.4, 1, 1.4); for (let k = 0; k < 3; k++) at(-0.8 + k * 0.8, 1.9, 1.05, 'diya', [1, 0.6, 0.1], 0, 0.2, 0.2, 0.2, false); }
    if (st.i >= 3) { const th = st.i === 3 ? 0.6 * st.p : 0.6; at(0, 0, th * 0.5, 'slab', [0.62, 0.62, 0.6], 0, 14, th, 14); }
    if (st.i >= 4) {
      const h = wallH(t), th = 0.6;
      if (h > 0.05) for (const [u, v, w, d] of [[0, -7, 14, th], [0, 7, 14, th], [-7, 0, th, 14], [7, 0, th, 14]]) at(u, v, 0.6 + h / 2, 'wall', [0.62, 0.26, 0.2], 0, w, h, d);
      if (st.i === 4) for (const [u, v] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) at(u, v, 0.6 + h * 0.5 + 0.5, 'pole', [0.55, 0.5, 0.4], 0, 0.15, h + 1.2, 0.15, false);
    }
    if (st.i >= 5) { const p = st.i > 5 ? 1 : st.p; at(0, 0, 0.6 + 7 + 0.2 + (1 - p) * 4, 'roof', [0.28, 0.27, 0.3], 0, 15, 0.4, 15); }
    // machines and people
    for (const e of S.focus()) {
      const y = e.pos[1], yaw = e.hdg;
      if (e.kind === 'excavator') { put(r, 'exb', [0.95, 0.72, 0.05], e.pos[0], y + 0.9, e.pos[2], yaw, 2.6, 1.5, 4); put(r, 'exa', [0.9, 0.68, 0.05], e.pos[0] + Math.sin(yaw) * 3.2, y + 1.8 + (e.state === 'digging' ? 0.8 * Math.sin(t * 2) : 0), e.pos[2] + Math.cos(yaw) * 3.2, yaw, 0.5, 0.5, 3.6); }
      else if (e.kind === 'truck') { put(r, 'trb', [0.15, 0.3, 0.7], e.pos[0], y + 1.5, e.pos[2], yaw, 2.5, 2.2, 6); put(r, 'trc', [0.12, 0.25, 0.6], e.pos[0] + Math.sin(yaw) * 3.3, y + 1.2, e.pos[2] + Math.cos(yaw) * 3.3, yaw, 2.4, 1.8, 1.6); }
      else if (e.kind === 'mixer') { put(r, 'mxb', [0.95, 0.45, 0.1], e.pos[0], y + 1.7, e.pos[2], yaw + (e.state === 'mixing' ? t * 0.3 : 0) * 0, 2.4, 2.4, 5); put(r, 'mxc', [0.85, 0.85, 0.85], e.pos[0] + Math.sin(yaw) * 3, y + 1.2, e.pos[2] + Math.cos(yaw) * 3, yaw, 2.3, 1.6, 1.4); }
      else put(r, 'wk', [1, 0.55, 0.1], e.pos[0], y + 0.9, e.pos[2], yaw, 0.5, 1.8, 0.35);
    }
  };
  S.dispose = () => { meshes = {}; ent = []; };
  return S;
}
