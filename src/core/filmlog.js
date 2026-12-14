// FILM LOG: the small text files that go with a construction clip (made from the timeline the film controller wrote while recording).
//   srt():  subtitles for any video editor: which stage is on screen, and where the picture is sped up (time-lapse)
//   json(): the full log: every shot with its frame rate and slowest frame, every stutter, what the clip is. It is also how Claude (which cannot watch the clip) learns whether a take was clean.
//
// tl = { v, site, siteId, stage, stageNo, take, part, events:[{t, k:'stage'|'speed', ph, name, v}], shots:[{t, t1, key, label, n, fps, worst, blocked}], hitches:[{t, ms}], sum:{ frames, avg, worst, over50, over100 }, dur }
const pad = (n, k = 2) => String(Math.floor(n)).padStart(k, '0');
const ts = (s) => { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60, ms = Math.round((x - Math.floor(x)) * 1000); return `${pad(h)}:${pad(m)}:${pad(x)},${pad(ms, 3)}`; };
const nice = (n) => String(n || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export function srt(tl) {
  if (!tl) return '';
  const cues = [], end = tl.dur || 1;
  const stages = (tl.events || []).filter((e) => e.k === 'stage');
  let open = null;
  for (const e of stages) {
    if (e.ph === 'start') open = e;
    else if (e.ph === 'end' && open) { cues.push([open.t, e.t, `Stage ${tl.stageNo} - ${nice(open.name)}`]); open = null; }
  }
  if (open) cues.push([open.t, end, `Stage ${tl.stageNo} - ${nice(open.name)}`]);
  if (!cues.length) cues.push([0, end, `${nice(tl.stage)} (${tl.site || 'site'})`]);
  // time-lapse stretches
  let from = null;
  for (const e of (tl.events || []).filter((x) => x.k === 'speed')) {
    if (e.v >= 1.5 && from === null) from = e.t;
    else if (e.v < 1.5 && from !== null) { cues.push([from, e.t, 'Time-lapse']); from = null; }
  }
  if (from !== null) cues.push([from, end, 'Time-lapse']);
  cues.sort((a, b) => a[0] - b[0]);
  return cues.map((c, i) => `${i + 1}\n${ts(c[0])} --> ${ts(Math.max(c[1], c[0] + 0.5))}\n${c[2]}\n`).join('\n');
}

export function json(tl) { return JSON.stringify(tl || {}, null, 1); }

// one plain sentence for the "clip ready" card and for the connector's one-line answers
export function summary(tl) {
  if (!tl) return '';
  const s = tl.sum || {}, sh = tl.shots || [];
  const bad = sh.filter((x) => x.worst > 100 || (x.fps && x.fps < 20)).length;
  let t = `${sh.length} shot${sh.length === 1 ? '' : 's'} · avg ${s.avg ? Math.round(s.avg) : '?'} fps · slowest frame ${s.worst ? Math.round(s.worst) : '?'} ms`;
  if (s.over100) t += ` · ${s.over100} stutter${s.over100 === 1 ? '' : 's'} over 100 ms`;
  if (bad) t += ` · ${bad} shot${bad === 1 ? '' : 's'} not smooth (see log)`;
  const bl = sh.reduce((a, x) => a + (x.blocked || 0), 0);
  if (bl) t += ` · view blocked ${bl.toFixed ? bl.toFixed(1) : bl} s`;
  return t;
}
