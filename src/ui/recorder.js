// RECORDER: records the game's own canvas and the game's own sound straight to a video file on the device (no screen recorder, no HUD buttons in the picture).
//   While recording, the video is written chunk by chunk into the browser's private file storage (OPFS) by a worker: it never fills RAM, and a clip survives a crash or reload
//   (every chunk is flushed; MP4/WebM written like this stays playable, and on stop or on the next start the MP4 gets a proper length header). Fallback when private storage is unavailable: the chunks are kept in memory.
//   "Save" puts the finished file into the device's Downloads (or opens the share sheet). Quality is set by bits per pixel, so the size stays small at a good picture.
import { BUILD } from '../version.js';
import { mp4Finalize } from './mp4fix.js';
import { srt, json, summary } from '../core/filmlog.js';

const CSS = `
#bRec.rec{background:#d92d2d;border-color:#d92d2d;color:#fff}
#recCard{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(92px + var(--sab,0px));z-index:7;display:none;align-items:center;gap:10px;padding:8px 12px;background:rgba(10,11,13,.93);border:1px solid rgba(255,255,255,.18);border-radius:10px;color:#eceef1;font:600 13px/1.3 system-ui,sans-serif;max-width:94vw;flex-wrap:nowrap;justify-content:center;pointer-events:auto}
body:has(#menu:not(.hidden)) #recCard{display:none!important}
#recCard button[data-a=x]{padding:9px 12px}
#recCard small,.recRow small{display:block;color:#8d939c;font-weight:500;font-size:11.5px}
#recCard small.warn,.recRow small.warn{color:#ff9a6b;font-weight:700}
#recCard button,.recRow button{padding:9px 14px;border-radius:6px;font-weight:700;font-size:13px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);color:#eceef1;min-height:40px}
#recCard button.go,.recRow button.go{background:var(--accent,#f5c400);border-color:var(--accent,#f5c400);color:#14110a}
.recRow{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.08);font-size:13px;color:#eceef1}
.recRow b{display:block;font-weight:600;word-break:break-all;font-size:12.5px}
.recRow .bt{display:flex;gap:6px}
`;

// the container + codec options, best first. mp4/H.264 is the most compatible with editors (CapCut, gallery, YouTube); HEVC is smaller where the device can encode it
const H264 = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const HEVC = ['video/mp4;codecs=hvc1,mp4a.40.2', 'video/mp4;codecs=hvc1', 'video/mp4;codecs=hev1', ...H264];
// "WebM" format: the escape hatch if a device's gallery plays the MP4 without sound (Android always plays WebM with Opus sound)
const WEBM = ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];
const BPP = { small: 0.035, std: 0.06, high: 0.1 };   // bits per pixel per frame: ~16 / ~27 / ~45 MB per minute on a 1960 x 1226 canvas at 30 fps
const LS = 'crashyard_clips', LC = 'crashyard_rec';

// runs in a worker: writes the chunks into a file of the private file system and flushes it, so nothing piles up in RAM and a crash loses at most a few seconds.
// On close it also turns the fragmented MP4 into a normal MP4 (correct length, seekable) with mp4Finalize, whose source text is embedded here.
const WORKER = `
let ah = null, off = 0; const fin = (${mp4Finalize});
const io = () => ({ size: () => ah.getSize(), read: (at, len) => { const b = new Uint8Array(len), n = ah.read(b, { at }); return n < len ? b.subarray(0, n) : b; }, write: (at, u) => { ah.write(u, { at }); }, truncate: (n) => ah.truncate(n) });
onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.op === 'open') {
      const root = await navigator.storage.getDirectory(), dir = await root.getDirectoryHandle('clips', { create: true }), fh = await dir.getFileHandle(m.name, { create: true });
      ah = await fh.createSyncAccessHandle(); if (!m.keep) ah.truncate(0); off = ah.getSize(); postMessage({ op: 'opened' });
    } else if (m.op === 'write') {
      off += ah.write(new Uint8Array(m.buf), { at: off }); ah.flush(); postMessage({ op: 'wrote', size: off });
    } else if (m.op === 'close') {
      let fx = null, size = off;
      if (ah) {
        ah.flush();
        if (m.fix) { try { fx = fin(io()); ah.flush(); } catch (err) { fx = { ok: false, reason: String((err && err.message) || err) }; } }
        size = ah.getSize(); ah.close(); ah = null;
      }
      postMessage({ op: 'closed', size, fix: fx });
    }
  } catch (err) { postMessage({ op: 'error', msg: String((err && err.message) || err) }); }
};`;

const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };
const mb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b < 1e6 ? Math.max(1, Math.round(b / 1e3)) + ' KB' : (b / 1e6).toFixed(b < 1e7 ? 1 : 0) + ' MB');
const mmss = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()); };
const codecName = (mime) => (/hvc1|hev1/.test(mime) ? 'HEVC' : /avc1|h264/.test(mime) ? 'H.264' : /vp9/.test(mime) ? 'VP9' : /vp8/.test(mime) ? 'VP8' : 'video');

export function initRecorder({ canvas, sfx, toast, $, cine }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const btn = $('bRec'), card = document.createElement('div'); card.id = 'recCard'; document.body.appendChild(card);
  let cfg = Object.assign({ q: 'std', fps: 30, codec: 'h264', cam: 'keep', fmt: 'mp4' }, rd(LC, {}));
  let clips = rd(LS, []), rec = null, busy = false, timer = 0, memBlobs = {}, listEl = null, infoEl = null, testEl = null;
  const canOPFS = () => typeof Worker !== 'undefined' && !!(navigator.storage && navigator.storage.getDirectory);
  const dir = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true });
  const persist = () => wr(LS, clips.map((c) => ({ ...c })));

  function pickMime() {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
    for (const m of cfg.fmt === 'webm' ? WEBM : cfg.codec === 'hevc' ? HEVC : H264) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) { /* try the next one */ } }
    return '';
  }
  function openWorker(name, keep) {
    return new Promise((res, rej) => {
      let url, w; const to = setTimeout(() => { try { w && w.terminate(); } catch (e) {} rej(new Error('storage worker timeout')); }, 5000);
      try { url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })); w = new Worker(url); } catch (e) { clearTimeout(to); rej(e); return; }
      w.onmessage = (e) => { if (e.data.op === 'opened') { clearTimeout(to); URL.revokeObjectURL(url); res(w); } else if (e.data.op === 'error') { clearTimeout(to); rej(new Error(e.data.msg)); } };
      w.onerror = () => { clearTimeout(to); rej(new Error('storage worker failed')); };
      w.postMessage({ op: 'open', name, keep: !!keep });
    });
  }

  async function start(opts) {
    if (rec || busy) return; busy = true;
    try {
      if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) { toast('This browser cannot record video (try Chrome)', 'Rec'); return; }
      const fps = cfg.fps, w = canvas.width, h = canvas.height, stream = canvas.captureStream(fps);
      const as = sfx && sfx.recStream && sfx.recStream(); let hasAudio = false; if (as) for (const t of as.getAudioTracks()) if (t.readyState === 'live') { stream.addTrack(t); hasAudio = true; }
      const snd0 = sfx && sfx.recState ? sfx.recState() : { state: 'none', muted: false };
      const mime = pickMime(), bps = Math.round(Math.min(30e6, Math.max(1.2e6, w * h * fps * BPP[cfg.q])));
      let mr; const opt = { videoBitsPerSecond: bps, audioBitsPerSecond: 128000 };
      try { mr = new MediaRecorder(stream, mime ? { ...opt, mimeType: mime } : opt); } catch (e) { mr = new MediaRecorder(stream); }
      const usedMime = mr.mimeType || mime || 'video/webm', ext = /mp4/.test(usedMime) ? 'mp4' : 'webm';
      const tag = opts && opts.tag ? String(opts.tag).replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 60) + '_' : '';
      const name = `CrashYard_${tag}${stamp()}_${BUILD}_${w}x${h}.${ext}`, when = Date.now();
      let worker = null, note = '';
      if (canOPFS()) { try { worker = await openWorker(name); } catch (e) { worker = null; note = ' (kept in memory: save it before closing the page)'; } } else note = ' (kept in memory: save it before closing the page)';
      if (snd0.muted) note += ' · SOUND IS OFF, no sound in this clip';
      else if (!hasAudio) note += ' · no game sound available (tap PLAY first)';
      rec = { mr, stream, name, mime: usedMime, w, h, fps, bps, when, t0: performance.now(), worker, chunks: [], q: Promise.resolve(), bytes: 0, fail: null, gate: 0, test: !!(opts && opts.test), onDone: opts && opts.onDone, onStop: opts && opts.onStop, tl: null, hasAudio, snd0, pk: 0, live: 0, ticks: 0 };
      // level meter: how much of the recording really had sound going in (checked ~8 times a second)
      rec.meter = setInterval(() => { const r = rec; if (!r) return; const p = sfx && sfx.recPeak ? sfx.recPeak() : 0; r.ticks++; if (p > r.pk) r.pk = p; if (p > 0.003) r.live++; }, 120);
      if (worker) worker.onmessage = (e) => { if (e.data.op === 'error') fail(new Error(e.data.msg)); else if (e.data.op === 'wrote') rec && (rec.bytes = e.data.size); };
      mr.ondataavailable = (e) => {
        const r = rec; if (!r || !e.data || !e.data.size) return; r.n = (r.n || 0) + 1;
        if (r.worker) r.q = r.q.then(() => e.data.arrayBuffer()).then((buf) => { r.worker.postMessage({ op: 'write', buf }, [buf]); }).catch(fail);
        else { r.chunks.push(e.data); r.bytes += e.data.size; }
      };
      mr.onerror = (e) => fail((e && e.error) || new Error('recorder error'));
      mr.onstop = () => finish(false);
      clips = clips.filter((c) => c.name !== name); clips.unshift({ name, t: when, mime: usedMime, w, h, fps, open: true, store: worker ? 'opfs' : 'mem' }); persist();
      if (cfg.cam === 'cine' && cine && !(opts && opts.nocam)) { try { cine(true); rec.cine = true; } catch (e) { /* camera stays as it is */ } }
      mr.start(1000);   // a chunk every second (WebM) / every key-frame group, about 3 s (MP4); both stay playable if the page dies mid-recording
      card.style.display = 'none';
      btn.classList.add('rec'); tickBtn(); timer = setInterval(tickBtn, 500);
      toast(`Recording ${w}x${h} · ${codecName(usedMime)} · ${cfg.fps} fps${note}`, 'Rec');
    } catch (e) { rec = null; if (sfx && sfx.recRelease) sfx.recRelease(); toast('Could not start recording: ' + (e && e.message || e), 'Rec'); }
    finally { busy = false; }
  }
  function tickBtn() {
    if (!rec) return; const s = (performance.now() - rec.t0) / 1000; btn.textContent = '● ' + mmss(s);
    // free space guard: stop cleanly before the device runs out
    if (++rec.gate % 20 === 0 && navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then((q) => { if (rec && q && q.quota && q.quota - q.usage < 250e6) { toast('Storage almost full - recording stopped and saved', 'Rec'); stop(); } }).catch(() => {});
  }
  function fail(err) { if (!rec || rec.fail) return; rec.fail = String((err && err.message) || err); toast('Recording problem: ' + rec.fail, 'Rec'); stop(); }
  function stop() { if (!rec) return; const r = rec; if (r.onStop && !r.stopSeen) { r.stopSeen = true; try { r.onStop(); } catch (e) { /* ignore */ } } if (r.mr.state !== 'inactive') { try { r.mr.stop(); } catch (e) { finish(true); } } else finish(true); }

  async function finish() {
    const r = rec; if (!r || r.done) return; r.done = true;
    clearInterval(timer); clearInterval(r.meter); btn.classList.remove('rec'); btn.textContent = 'Rec';
    if (r.cine && cine) { try { cine(false); } catch (e) { /* ignore */ } }
    try { for (const t of r.stream.getTracks()) t.stop(); } catch (e) {}
    if (sfx && sfx.recRelease) sfx.recRelease();
    let size = r.bytes;
    try {
      await r.q;
      if (r.worker) {
        const cl = await new Promise((res) => { const to = setTimeout(() => res({ size: r.bytes }), 20000); r.worker.onmessage = (e) => { if (e.data.op === 'closed') { clearTimeout(to); res(e.data); } }; r.worker.postMessage({ op: 'close', fix: /mp4/.test(r.mime) }); });
        r.worker.terminate(); size = cl.size; if (cl.fix && cl.fix.ok) { r.fixDur = cl.fix.dur; r.fixTracks = cl.fix.tracks; } else if (cl.fix) r.fixWhy = cl.fix.reason;
      } else { memBlobs[r.name] = new Blob(r.chunks, { type: r.mime.split(';')[0] }); size = memBlobs[r.name].size; }
    } catch (e) { /* keep the bytes counted so far */ }
    const dur = r.fixDur || (performance.now() - r.t0) / 1000, entry = { name: r.name, t: r.when, dur, size, mime: r.mime, w: r.w, h: r.h, fps: r.fps, store: r.worker ? 'opfs' : 'mem', fixed: !!r.fixDur };
    const sn = sfx && sfx.recState ? sfx.recState() : { state: 'none', muted: false };
    if (r.tl) { entry.tl = r.tl; entry.note = summary(r.tl); }
    entry.snd = { track: r.hasAudio, pk: r.pk, live: r.ticks ? r.live / r.ticks : 0, ctx: sn.state, muted: r.snd0.muted || sn.muted, file: r.fixTracks == null ? null : r.fixTracks >= 2 };
    clips = clips.filter((c) => c.name !== r.name); clips.unshift(entry); persist();
    if (r.fixWhy) toast('Clip saved, but its length header could not be fixed: ' + r.fixWhy, 'Rec');
    rec = null; refresh();
    if (r.onDone) { try { r.onDone(entry); } catch (e) { /* the film controller must not break saving */ } }
    if (r.test) { card.style.display = 'none'; verify(entry); } else showCard(entry);
  }

  async function getFile(c) {
    if (c.store === 'mem') return memBlobs[c.name] || null;
    const fh = await (await dir()).getFileHandle(c.name); return fh.getFile();
  }
  async function save(c) {
    try {
      const f = await getFile(c); if (!f) { toast('This clip is gone (it was kept in memory only)', 'Rec'); return; }
      const url = URL.createObjectURL(f.slice(0, f.size, c.mime.split(';')[0])), a = document.createElement('a');
      a.href = url; a.download = c.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 120000);
      toast(c.name, 'Saving to Downloads');
    } catch (e) { toast('Could not save: ' + (e && e.message || e), 'Rec'); }
  }
  function saveText(name, text, mime) {
    try {
      const url = URL.createObjectURL(new Blob([text], { type: mime })), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast(name, 'Saving to Downloads');
    } catch (e) { toast('Could not save: ' + (e && e.message || e), 'Rec'); }
  }
  const base = (c) => c.name.replace(/\.[a-z0-9]+$/i, '');
  const sideBtns = (c) => (c.tl ? '<button data-a="srt">Captions</button><button data-a="log">Log</button>' : '');
  const noteHtml = (c) => (c.note ? `<small>${c.note}</small>` : '');
  function side(a, c) { if (a === 'srt') { saveText(base(c) + '.srt', srt(c.tl), 'text/plain'); return true; } if (a === 'log') { saveText(base(c) + '.json', json(c.tl), 'application/json'); return true; } return false; }
  async function share(c) {
    try {
      const f = await getFile(c); if (!f) return;
      const file = new File([f.slice(0, f.size, c.mime.split(';')[0])], c.name, { type: c.mime.split(';')[0] });
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Crash Yard clip' }); else { toast('Share is not available here - using Save', 'Rec'); save(c); }
    } catch (e) { if (!e || e.name !== 'AbortError') toast('Could not share: ' + (e && e.message || e), 'Rec'); }
  }
  async function del(c) {
    try { if (c.store === 'opfs') await (await dir()).removeEntry(c.name); } catch (e) { /* already gone */ }
    delete memBlobs[c.name]; clips = clips.filter((x) => x.name !== c.name); persist(); refresh(); if (card.dataset.name === c.name) card.style.display = 'none';
  }

  const info = (c) => `${c.dur != null ? mmss(c.dur) : 'unfinished'} · ${c.size ? mb(c.size) : '?'} · ${codecName(c.mime || '')} · ${c.w}x${c.h} · ${c.fps} fps`;
  // what the meter saw while recording: did game sound really go into the clip?
  const dB = (v) => (v > 0 ? Math.round(20 * Math.log10(v)) : -99);
  function sndLine(c) {
    const s = c.snd; if (!s) return '';
    if (s.muted) return { ok: false, t: 'No sound: the Sound button was off' };
    if (!s.track) return { ok: false, t: 'No sound: game sound was not started (tap PLAY first)' };
    if (s.ctx !== 'running') return { ok: false, t: 'No sound: the browser had paused the game audio' };
    if (s.live < 0.05) return { ok: false, t: `No sound: nothing was playing (peak ${dB(s.pk)} dB)` };
    if (s.file === false) return { ok: false, t: 'No sound in the file: this device recorded the picture only (set Format to WebM)' };
    return { ok: true, t: `Sound OK (peak ${dB(s.pk)} dB)` };
  }
  const sndHtml = (c) => { const s = sndLine(c); return s ? `<small class="${s.ok ? '' : 'warn'}">${s.t}</small>` : ''; };
  // Sound test: records 3 s, then opens the finished file again and listens to it (decodes the audio inside the file), so the result is about the real file, not about the game
  async function verify(c) {
    const out = testEl, say = (t) => { if (out) out.textContent = t; toast(t, 'Sound test'); };
    try {
      const f = await getFile(c); if (!f) { say('Sound test: the test clip could not be read back'); return; }
      const buf = await f.arrayBuffer(), AC = window.AudioContext || window.webkitAudioContext, ac = new AC();
      let ab; try { ab = await ac.decodeAudioData(buf); } finally { try { ac.close(); } catch (e) { /* closed */ } }
      let pk = 0; for (let ch = 0; ch < ab.numberOfChannels; ch++) { const d = ab.getChannelData(ch); for (let i = 0; i < d.length; i += 3) { const v = Math.abs(d[i]); if (v > pk) pk = v; } }
      const live = sndLine(c), fmt = `${codecName(c.mime)} ${/mp4/.test(c.mime) ? 'MP4' : 'WebM'}`;
      if (pk > 0.003) say(`Sound test: the file HAS sound (peak ${dB(pk)} dB, ${ab.duration.toFixed(1)} s, ${fmt}). If your gallery still plays it silent, set Format to WebM below.`);
      else if (live && live.ok) say(`Sound test: game sound was fine but the saved file is SILENT (${fmt}). Set Format to WebM below and test again.`);
      else say(`Sound test: ${live ? live.t : 'no sound reached the recorder'}.`);
    } catch (e) { say(`Sound test: could not open the file to listen (${(e && e.name) || 'error'}); ${sndLine(c).t || ''}`); }
    try { await del(c); } catch (e) { /* ignore */ }
  }
  function showCard(c) {
    card.dataset.name = c.name; card.style.display = 'flex';
    card.innerHTML = `<div>Clip ready<small>${info(c)}</small>${noteHtml(c)}${sndHtml(c)}</div><button class="go" data-a="save">Save</button><button data-a="share">Share</button>${sideBtns(c)}<button data-a="x">✕</button>`;
    card.onclick = (e) => { const a = e.target.closest('button'); if (!a) return; e.stopPropagation(); if (side(a.dataset.a, c)) return; if (a.dataset.a === 'save') save(c); else if (a.dataset.a === 'share') share(c); else card.style.display = 'none'; };
    card.onpointerdown = (e) => e.stopPropagation();
  }
  async function refresh() {
    if (!listEl) return;
    // a clip left "open" by a crash or a reload is offered as recovered: its flushed part is still in storage, and it gets the same length fix as a normal clip
    if (!rec) for (const c of clips) if (c.open) {
      c.open = false; c.size = 0;
      try {
        if (c.store === 'opfs' && /mp4/.test(c.mime || '')) {
          const w = await openWorker(c.name, true);
          const cl = await new Promise((res) => { const to = setTimeout(() => res({ size: 0 }), 20000); w.onmessage = (e) => { if (e.data.op === 'closed') { clearTimeout(to); res(e.data); } }; w.postMessage({ op: 'close', fix: true }); });
          w.terminate(); c.size = cl.size; if (cl.fix && cl.fix.ok) { c.dur = cl.fix.dur; c.fixed = true; }
        } else { const f = await getFile(c); c.size = f ? f.size : 0; }
      } catch (e) { try { const f = await getFile(c); c.size = f ? f.size : 0; } catch (e2) { c.size = 0; } }
      if (!c.size && c.store === 'opfs') { try { await (await dir()).removeEntry(c.name); } catch (e) { /* nothing to remove */ } }
    }
    clips = clips.filter((c) => c.open || c.size > 0 || (c.store === 'mem' && memBlobs[c.name])); persist();
    listEl.innerHTML = clips.length ? '' : '<div class="note">No clips yet. Tap Rec in the game to start, tap it again to stop.</div>';
    for (const c of clips) {
      const row = document.createElement('div'); row.className = 'recRow';
      row.innerHTML = `<div><b>${c.name}</b><small>${info(c)}</small>${noteHtml(c)}${sndHtml(c)}</div><div class="bt"><button class="go" data-a="save">Save</button><button data-a="share">Share</button>${sideBtns(c)}<button data-a="del">Delete</button></div>`;
      row.onclick = (e) => { const a = e.target.closest('button'); if (!a) return; if (side(a.dataset.a, c)) return; if (a.dataset.a === 'save') save(c); else if (a.dataset.a === 'share') share(c); else del(c); };
      listEl.appendChild(row);
    }
    if (infoEl) {
      let free = '';
      try { const q = await navigator.storage.estimate(); if (q && q.quota) free = ` Free space for clips: about ${mb(q.quota - q.usage)}.`; } catch (e) {}
      infoEl.textContent = `Build ${BUILD}. The picture is the game only (no buttons). The clip is written to the device while you record, then Save puts it in Downloads.${free}`;
    }
  }

  // settings sheet: quality / fps / codec + the list of clips
  const sheet = $('setSheet');
  if (sheet) {
    const box = document.createElement('div');
    box.innerHTML = `<label class="t">Recording</label>
<div class="seg" id="recQ"><button data-v="small">Small file</button><button data-v="std">Standard</button><button data-v="high">High quality</button></div>
<div class="seg" id="recF"><button data-v="30">30 fps</button><button data-v="60">60 fps</button></div>
<div class="seg" id="recM"><button data-v="keep">Keep my camera</button><button data-v="cine">Cinematic (auto shots)</button></div>
<div class="seg" id="recC"><button data-v="h264">H.264 (works everywhere)</button><button data-v="hevc">HEVC (smaller, if this device can)</button></div>
<div class="seg" id="recX"><button data-v="mp4">Format: MP4 (best for editing)</button><button data-v="webm">Format: WebM (if MP4 has no sound)</button></div>
<div class="seg" id="recS"><button id="recT">Test sound (3 s)</button></div>
<div class="note" id="recTest"></div>
<div class="note" id="recInfo"></div><div id="recList"></div>`;
    const note = sheet.querySelector('.note'); sheet.insertBefore(box, note);
    listEl = box.querySelector('#recList'); infoEl = box.querySelector('#recInfo'); testEl = box.querySelector('#recTest');
    const seg = (id, key) => { const el = box.querySelector(id), sync = () => [...el.children].forEach((b) => b.classList.toggle('sel', String(cfg[key]) === b.dataset.v)); [...el.children].forEach((b) => { b.onclick = () => { cfg[key] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; wr(LC, cfg); sync(); }; }); sync(); };
    seg('#recQ', 'q'); seg('#recF', 'fps'); seg('#recC', 'codec'); seg('#recM', 'cam'); seg('#recX', 'fmt');
    box.querySelector('#recT').onclick = () => { if (rec) { toast('Stop the recording first', 'Rec'); return; } if (testEl) testEl.textContent = 'Sound test: recording 3 seconds - keep the game sound on and, if you like, drive a little'; { const g = $('go'); if (g) g.click(); } start({ test: true }); setTimeout(() => { if (rec && rec.test) stop(); }, 3000); };
    for (const id of ['nSet', 'bSet']) { const e = $(id); if (e) e.addEventListener('click', () => refresh()); }
  }
  refresh();
  addEventListener('pagehide', () => { try { if (rec && rec.mr.state !== 'inactive') rec.mr.stop(); } catch (e) {} });

  return { toggle: () => (rec ? stop() : start()), start, stop, time: () => (rec ? (performance.now() - rec.t0) / 1000 : 0), meta: (tl) => { if (rec) rec.tl = tl; }, test: () => { start({ test: true }); setTimeout(() => { if (rec && rec.test) stop(); }, 3000); }, isRec: () => !!rec, dbg: () => rec && { bytes: rec.bytes, chunks: rec.n || 0, state: rec.mr.state }, clips: () => clips, save, cfg: () => cfg };
}
