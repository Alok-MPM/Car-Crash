// RECORDER: records the game's own canvas and the game's own sound straight to a video file on the device (no screen recorder, no HUD buttons in the picture).
//   While recording, the video is written chunk by chunk into the browser's private file storage (OPFS) by a worker: it never fills RAM, and a clip survives a crash or reload
//   (every chunk is flushed; MP4/WebM written like this stays playable, and on stop or on the next start the MP4 gets a proper length header). Fallback when private storage is unavailable: the chunks are kept in memory.
//   "Save" puts the finished file into the device's Downloads (or opens the share sheet). Quality is set by bits per pixel, so the size stays small at a good picture.
import { BUILD } from '../version.js';
import { mp4Finalize } from './mp4fix.js';

const CSS = `
#bRec.rec{background:#d92d2d;border-color:#d92d2d;color:#fff}
#recCard{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(92px + var(--sab,0px));z-index:7;display:none;align-items:center;gap:10px;padding:8px 12px;background:rgba(10,11,13,.93);border:1px solid rgba(255,255,255,.18);border-radius:10px;color:#eceef1;font:600 13px/1.3 system-ui,sans-serif;max-width:94vw;flex-wrap:nowrap;justify-content:center;pointer-events:auto}
body:has(#menu:not(.hidden)) #recCard{display:none!important}
#recCard button[data-a=x]{padding:9px 12px}
#recCard small,.recRow small{display:block;color:#8d939c;font-weight:500;font-size:11.5px}
#recCard button,.recRow button{padding:9px 14px;border-radius:6px;font-weight:700;font-size:13px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);color:#eceef1;min-height:40px}
#recCard button.go,.recRow button.go{background:var(--accent,#f5c400);border-color:var(--accent,#f5c400);color:#14110a}
.recRow{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.08);font-size:13px;color:#eceef1}
.recRow b{display:block;font-weight:600;word-break:break-all;font-size:12.5px}
.recRow .bt{display:flex;gap:6px}
`;

// the container + codec options, best first. mp4/H.264 is the most compatible with editors (CapCut, gallery, YouTube); HEVC is smaller where the device can encode it
const H264 = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const HEVC = ['video/mp4;codecs=hvc1,mp4a.40.2', 'video/mp4;codecs=hvc1', 'video/mp4;codecs=hev1', ...H264];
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
  let cfg = Object.assign({ q: 'std', fps: 30, codec: 'h264', cam: 'keep' }, rd(LC, {}));
  let clips = rd(LS, []), rec = null, busy = false, timer = 0, memBlobs = {}, listEl = null, infoEl = null;
  const canOPFS = () => typeof Worker !== 'undefined' && !!(navigator.storage && navigator.storage.getDirectory);
  const dir = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true });
  const persist = () => wr(LS, clips.map((c) => ({ ...c })));

  function pickMime() {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
    for (const m of cfg.codec === 'hevc' ? HEVC : H264) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) { /* try the next one */ } }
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

  async function start() {
    if (rec || busy) return; busy = true;
    try {
      if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) { toast('This browser cannot record video (try Chrome)', 'Rec'); return; }
      const fps = cfg.fps, w = canvas.width, h = canvas.height, stream = canvas.captureStream(fps);
      const as = sfx && sfx.recStream && sfx.recStream(); if (as) for (const t of as.getAudioTracks()) stream.addTrack(t);
      const mime = pickMime(), bps = Math.round(Math.min(30e6, Math.max(1.2e6, w * h * fps * BPP[cfg.q])));
      let mr; const opt = { videoBitsPerSecond: bps, audioBitsPerSecond: 128000 };
      try { mr = new MediaRecorder(stream, mime ? { ...opt, mimeType: mime } : opt); } catch (e) { mr = new MediaRecorder(stream); }
      const usedMime = mr.mimeType || mime || 'video/webm', ext = /mp4/.test(usedMime) ? 'mp4' : 'webm';
      const name = `CrashYard_${stamp()}_${BUILD}_${w}x${h}.${ext}`, when = Date.now();
      let worker = null, note = '';
      if (canOPFS()) { try { worker = await openWorker(name); } catch (e) { worker = null; note = ' (kept in memory: save it before closing the page)'; } } else note = ' (kept in memory: save it before closing the page)';
      rec = { mr, stream, name, mime: usedMime, w, h, fps, bps, when, t0: performance.now(), worker, chunks: [], q: Promise.resolve(), bytes: 0, fail: null, gate: 0 };
      if (worker) worker.onmessage = (e) => { if (e.data.op === 'error') fail(new Error(e.data.msg)); else if (e.data.op === 'wrote') rec && (rec.bytes = e.data.size); };
      mr.ondataavailable = (e) => {
        const r = rec; if (!r || !e.data || !e.data.size) return; r.n = (r.n || 0) + 1;
        if (r.worker) r.q = r.q.then(() => e.data.arrayBuffer()).then((buf) => { r.worker.postMessage({ op: 'write', buf }, [buf]); }).catch(fail);
        else { r.chunks.push(e.data); r.bytes += e.data.size; }
      };
      mr.onerror = (e) => fail((e && e.error) || new Error('recorder error'));
      mr.onstop = () => finish(false);
      clips = clips.filter((c) => c.name !== name); clips.unshift({ name, t: when, mime: usedMime, w, h, fps, open: true, store: worker ? 'opfs' : 'mem' }); persist();
      if (cfg.cam === 'cine' && cine) { try { cine(true); rec.cine = true; } catch (e) { /* camera stays as it is */ } }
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
  function stop() { if (!rec) return; const r = rec; if (r.mr.state !== 'inactive') { try { r.mr.stop(); } catch (e) { finish(true); } } else finish(true); }

  async function finish() {
    const r = rec; if (!r || r.done) return; r.done = true;
    clearInterval(timer); btn.classList.remove('rec'); btn.textContent = 'Rec';
    if (r.cine && cine) { try { cine(false); } catch (e) { /* ignore */ } }
    try { for (const t of r.stream.getTracks()) t.stop(); } catch (e) {}
    if (sfx && sfx.recRelease) sfx.recRelease();
    let size = r.bytes;
    try {
      await r.q;
      if (r.worker) {
        const cl = await new Promise((res) => { const to = setTimeout(() => res({ size: r.bytes }), 20000); r.worker.onmessage = (e) => { if (e.data.op === 'closed') { clearTimeout(to); res(e.data); } }; r.worker.postMessage({ op: 'close', fix: /mp4/.test(r.mime) }); });
        r.worker.terminate(); size = cl.size; if (cl.fix && cl.fix.ok) r.fixDur = cl.fix.dur; else if (cl.fix) r.fixWhy = cl.fix.reason;
      } else { memBlobs[r.name] = new Blob(r.chunks, { type: r.mime.split(';')[0] }); size = memBlobs[r.name].size; }
    } catch (e) { /* keep the bytes counted so far */ }
    const dur = r.fixDur || (performance.now() - r.t0) / 1000, entry = { name: r.name, t: r.when, dur, size, mime: r.mime, w: r.w, h: r.h, fps: r.fps, store: r.worker ? 'opfs' : 'mem', fixed: !!r.fixDur };
    clips = clips.filter((c) => c.name !== r.name); clips.unshift(entry); persist();
    if (r.fixWhy) toast('Clip saved, but its length header could not be fixed: ' + r.fixWhy, 'Rec');
    rec = null; refresh(); showCard(entry);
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
  function showCard(c) {
    card.dataset.name = c.name; card.style.display = 'flex';
    card.innerHTML = `<div>Clip ready<small>${info(c)}</small></div><button class="go" data-a="save">Save</button><button data-a="share">Share</button><button data-a="x">✕</button>`;
    card.onclick = (e) => { const a = e.target.closest('button'); if (!a) return; e.stopPropagation(); if (a.dataset.a === 'save') save(c); else if (a.dataset.a === 'share') share(c); else card.style.display = 'none'; };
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
      row.innerHTML = `<div><b>${c.name}</b><small>${info(c)}</small></div><div class="bt"><button class="go" data-a="save">Save</button><button data-a="share">Share</button><button data-a="del">Delete</button></div>`;
      row.onclick = (e) => { const a = e.target.closest('button'); if (!a) return; if (a.dataset.a === 'save') save(c); else if (a.dataset.a === 'share') share(c); else del(c); };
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
<div class="note" id="recInfo"></div><div id="recList"></div>`;
    const note = sheet.querySelector('.note'); sheet.insertBefore(box, note);
    listEl = box.querySelector('#recList'); infoEl = box.querySelector('#recInfo');
    const seg = (id, key) => { const el = box.querySelector(id), sync = () => [...el.children].forEach((b) => b.classList.toggle('sel', String(cfg[key]) === b.dataset.v)); [...el.children].forEach((b) => { b.onclick = () => { cfg[key] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; wr(LC, cfg); sync(); }; }); sync(); };
    seg('#recQ', 'q'); seg('#recF', 'fps'); seg('#recC', 'codec'); seg('#recM', 'cam');
    for (const id of ['nSet', 'bSet']) { const e = $(id); if (e) e.addEventListener('click', () => refresh()); }
  }
  refresh();
  addEventListener('pagehide', () => { try { if (rec && rec.mr.state !== 'inactive') rec.mr.stop(); } catch (e) {} });

  return { toggle: () => (rec ? stop() : start()), start, stop, isRec: () => !!rec, dbg: () => rec && { bytes: rec.bytes, chunks: rec.n || 0, state: rec.mr.state }, clips: () => clips, save, cfg: () => cfg };
}
