// MP4 FINALIZE: MediaRecorder writes a *fragmented* MP4 (ftyp, moov with empty tables, then moof+mdat pairs). Players that read the header only (Samsung Gallery, editors) see the length of the
// first fragment (about 3 s) and cannot seek. This turns the file into a normal MP4 IN PLACE: it builds sample tables (stts, stsz, stsc, stco, stss, ctts) from the fragment headers, appends a real
// moov at the end of the file that points at the sample data where it already is, and renames the old moov / moof / mfra boxes to "free". No media bytes are copied or moved, so it takes a moment
// and needs no extra storage. A file cut short by a crash is repaired the same way (an incomplete last fragment is dropped / clamped).
//
// SELF-CONTAINED ON PURPOSE: this function is also embedded as text into the storage worker (recorder.js), so it must not use anything from outside itself.
// io = { size(), read(at, len) -> Uint8Array, write(at, Uint8Array), truncate(n) }
export function mp4Finalize(io) {
  const U = Uint8Array;
  const u32 = (b, o) => b[o] * 16777216 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
  const i32 = (b, o) => (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
  const u64 = (b, o) => u32(b, o) * 4294967296 + u32(b, o + 4);
  const tag = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  const str = (s) => new U([s.charCodeAt(0), s.charCodeAt(1), s.charCodeAt(2), s.charCodeAt(3)]);
  const be32 = (n) => new U([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  const be64 = (n) => { const o = new U(8); o.set(be32(Math.floor(n / 4294967296)), 0); o.set(be32(n >>> 0), 4); return o; };
  const cat = (arr) => { let n = 0; for (const a of arr) n += a.length; const o = new U(n); let p = 0; for (const a of arr) { o.set(a, p); p += a.length; } return o; };
  const box = (type, ...parts) => { const body = cat(parts); return cat([be32(8 + body.length), str(type), body]); };
  const fbox = (type, ver, flags, ...parts) => box(type, new U([ver, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255]), ...parts);
  const words = (list, signed) => { const o = new U(list.length * 4), dv = new DataView(o.buffer); for (let i = 0; i < list.length; i++) { if (signed) dv.setInt32(i * 4, list[i]); else dv.setUint32(i * 4, list[i] >>> 0); } return o; };
  const kids = (b, s, e) => { const r = []; while (s + 8 <= e) { let sz = u32(b, s), h = 8; if (sz === 1) { sz = u64(b, s + 8); h = 16; } else if (sz === 0) sz = e - s; if (sz < h || s + sz > e) break; r.push({ t: tag(b, s + 4), s, h, e: s + sz }); s += sz; } return r; };
  const find = (list, t) => list.find((x) => x.t === t);

  // ---- 1. top-level boxes (a crash can leave the last one incomplete)
  let total = io.size(); const tops = []; let pos = 0;
  while (pos + 8 <= total) {
    const hb = io.read(pos, Math.min(16, total - pos)); let sz = u32(hb, 0), h = 8; const t = tag(hb, 4);
    if (sz === 1 && hb.length >= 16) { sz = u64(hb, 8); h = 16; } else if (sz === 0) sz = total - pos;
    if (sz < h) break;
    const rec = { t, pos, sz, h }; tops.push(rec);
    if (pos + sz > total) {                       // cut short: keep what is there, as a box that ends exactly at the end of the file
      const avail = total - pos;
      if (t === 'mdat' && h === 8) { io.write(pos, be32(avail)); rec.sz = avail; } else { io.write(pos, be32(avail)); io.write(pos + 4, str('free')); rec.t = 'free'; rec.sz = avail; }
      pos = total; break;
    }
    pos += sz;
  }
  if (pos < total) { io.truncate(pos); total = pos; }        // a few stray bytes after the last complete box
  const moofs = tops.filter((x) => x.t === 'moof'), init = find(tops, 'moov');
  if (!moofs.length) return { ok: false, reason: 'not fragmented (already normal, or empty)' };
  if (!init) return { ok: false, reason: 'no header found' };

  // ---- 2. header: movie + tracks + fragment defaults
  const mb = io.read(init.pos, init.sz), root = kids(mb, init.h, init.sz);
  const mvhd = find(root, 'mvhd'); if (!mvhd) return { ok: false, reason: 'no movie header' };
  const mvp = mvhd.s + mvhd.h, mv1 = mb[mvp] === 1; let mts = u32(mb, mvp + (mv1 ? 20 : 12)); const mtsFixed = !mts; if (!mts) mts = 1000;
  const tracks = {}, order = [], trex = {};
  const mvex = find(root, 'mvex'); if (mvex) for (const x of kids(mb, mvex.s + mvex.h, mvex.e)) if (x.t === 'trex') { const p = x.s + x.h; trex[u32(mb, p + 4)] = { dd: u32(mb, p + 12), ds: u32(mb, p + 16), df: u32(mb, p + 20) }; }
  for (const tk of root.filter((x) => x.t === 'trak')) {
    const tkK = kids(mb, tk.s + tk.h, tk.e), tkhd = find(tkK, 'tkhd'), mdia = find(tkK, 'mdia'); if (!tkhd || !mdia) continue;
    const mdK = kids(mb, mdia.s + mdia.h, mdia.e), mdhd = find(mdK, 'mdhd'), hdlr = find(mdK, 'hdlr'), minf = find(mdK, 'minf'); if (!mdhd || !hdlr || !minf) continue;
    const miK = kids(mb, minf.s + minf.h, minf.e), stbl = find(miK, 'stbl'); if (!stbl) continue;
    const stsd = find(kids(mb, stbl.s + stbl.h, stbl.e), 'stsd'); if (!stsd) continue;
    const tp = tkhd.s + tkhd.h, id = u32(mb, tp + (mb[tp] === 1 ? 20 : 12)), dp = mdhd.s + mdhd.h, ts = u32(mb, dp + (mb[dp] === 1 ? 20 : 12));
    if (!ts) continue;
    const d = trex[id] || { dd: 0, ds: 0, df: 0 };
    tracks[id] = { id, ts, kind: tag(mb, hdlr.s + hdlr.h + 8), tkK, tkhd, mdia, mdK, mdhd, minf, miK, stbl, stsd, dd: d.dd, ds: d.ds, df: d.df, sz: [], du: [], sync: [], cts: [], hasCts: false, neg: false, chunks: [], sum: 0, start: -1 };
    order.push(id);
  }
  if (!order.length) return { ok: false, reason: 'no tracks' };

  // ---- 3. every fragment: sample sizes, durations, key-frame flags, where the data lies
  let stop = false;
  for (const m of moofs) {
    if (stop) break;
    const mf = io.read(m.pos, m.sz), trafs = kids(mf, m.h, m.sz).filter((x) => x.t === 'traf'); let prevEnd = m.pos;
    for (let ti = 0; ti < trafs.length && !stop; ti++) {
      const k = kids(mf, trafs[ti].s + trafs[ti].h, trafs[ti].e), th = find(k, 'tfhd'); if (!th) continue;
      const p = th.s + th.h, fl = u32(mf, p) & 0xffffff, T = tracks[u32(mf, p + 4)]; if (!T) continue;
      let q = p + 8, bdo = null, dd = T.dd, ds = T.ds, df = T.df;
      if (fl & 1) { bdo = u64(mf, q); q += 8; } if (fl & 2) q += 4; if (fl & 8) { dd = u32(mf, q); q += 4; } if (fl & 16) { ds = u32(mf, q); q += 4; } if (fl & 32) { df = u32(mf, q); q += 4; }
      const td = find(k, 'tfdt');
      if (td) {
        const pv = td.s + td.h, bt = mf[pv] === 1 ? u64(mf, pv + 4) : u32(mf, pv + 4);
        if (T.start < 0) T.start = bt;
        else if (T.du.length) { const gap = bt - T.start - T.sum; if (gap && T.du[T.du.length - 1] + gap >= 1) { T.du[T.du.length - 1] += gap; T.sum += gap; } }   // keep the timeline exactly as the encoder stamped it
      }
      const base = bdo != null ? bdo : ((fl & 0x20000) || ti === 0 ? m.pos : prevEnd); let runEnd = base;
      for (const r of k) {
        if (r.t !== 'trun' || stop) continue;
        const rp = r.s + r.h, rf = u32(mf, rp) & 0xffffff, ver = mf[rp], n = u32(mf, rp + 4); let o = rp + 8, dpos = runEnd, ff = null;
        if (rf & 1) { dpos = base + i32(mf, o); o += 4; } if (rf & 4) { ff = u32(mf, o); o += 4; }
        const first = dpos; let used = 0;
        for (let i = 0; i < n; i++) {
          let d = dd, s = ds, f = df, c = 0;
          if (rf & 0x100) { d = u32(mf, o); o += 4; } if (rf & 0x200) { s = u32(mf, o); o += 4; }
          if (rf & 0x400) { f = u32(mf, o); o += 4; } else if (i === 0 && ff !== null) f = ff;
          if (rf & 0x800) { c = ver ? i32(mf, o) : u32(mf, o); o += 4; }
          if (dpos + s > total) { stop = true; break; }       // the data of this sample was never written (crash)
          if (!d) d = 1;                                       // a zero length would break the time order
          T.sz.push(s); T.du.push(d); T.sync.push(f & 0x10000 ? 0 : 1); T.cts.push(c); T.sum += d; if (c) { T.hasCts = true; if (c < 0) T.neg = true; }
          dpos += s; used++;
        }
        if (used) T.chunks.push({ off: first, n: used });
        runEnd = dpos;
      }
      prevEnd = runEnd;
    }
  }
  const live = order.filter((id) => tracks[id].sz.length);
  if (!live.length) return { ok: false, reason: 'no complete samples' };

  // ---- 4. new header (sample tables) -> appended at the end of the file
  const use64 = total > 4294000000;
  let t0 = Infinity; for (const id of live) { const T = tracks[id]; T.startSec = (T.start < 0 ? 0 : T.start) / T.ts; if (T.startSec < t0) t0 = T.startSec; }
  let movieDur = 0;
  const patch = (node, off, val, wide) => { const c = mb.slice(node.s, node.e); c.set(wide ? be64(val) : be32(val), off); return c; };
  const trakBytes = (T) => {
    const rle = (vals) => { const out = []; let i = 0; while (i < vals.length) { let j = i; while (j < vals.length && vals[j] === vals[i]) j++; out.push(j - i, vals[i]); i = j; } return out; };
    const stts = rle(T.du), sttsB = fbox('stts', 0, 0, be32(stts.length / 2), words(stts));
    const szB = fbox('stsz', 0, 0, be32(0), be32(T.sz.length), words(T.sz));
    const ch = []; let lastN = -1; T.chunks.forEach((c, i) => { if (c.n !== lastN) { ch.push(i + 1, c.n, 1); lastN = c.n; } });
    const scB = fbox('stsc', 0, 0, be32(ch.length / 3), words(ch));
    const coB = use64 ? fbox('co64', 0, 0, be32(T.chunks.length), cat(T.chunks.map((c) => be64(c.off)))) : fbox('stco', 0, 0, be32(T.chunks.length), words(T.chunks.map((c) => c.off)));
    const parts = [mb.subarray(T.stsd.s, T.stsd.e), sttsB];
    const ns = []; T.sync.forEach((v, i) => { if (v) ns.push(i + 1); });
    if (T.kind === 'vide' && ns.length < T.sync.length) parts.push(fbox('stss', 0, 0, be32(ns.length), words(ns)));
    if (T.hasCts) { const cr = []; let i = 0; while (i < T.cts.length) { let j = i; while (j < T.cts.length && T.cts[j] === T.cts[i]) j++; cr.push(j - i, T.cts[i]); i = j; } const lst = new U(cr.length * 4), dv = new DataView(lst.buffer); for (let x = 0; x < cr.length; x += 2) { dv.setUint32(x * 4, cr[x]); dv.setInt32(x * 4 + 4, cr[x + 1]); } parts.push(fbox('ctts', T.neg ? 1 : 0, 0, be32(cr.length / 2), lst)); }
    parts.push(scB, szB, coB);
    const stbl = box('stbl', ...parts), minfParts = T.miK.map((x) => (x.t === 'stbl' ? stbl : mb.slice(x.s, x.e)));
    const dur = T.sum, mdhdB = patch(T.mdhd, T.mdhd.h + (mb[T.mdhd.s + T.mdhd.h] === 1 ? 24 : 16), dur, mb[T.mdhd.s + T.mdhd.h] === 1);
    const mdiaB = box('mdia', ...T.mdK.map((x) => (x.t === 'mdhd' ? mdhdB : x.t === 'minf' ? box('minf', ...minfParts) : mb.slice(x.s, x.e))));
    const durM = Math.round(dur / T.ts * mts), offM = Math.round((T.startSec - t0) * mts); movieDur = Math.max(movieDur, offM + durM);
    const wide = mb[T.tkhd.s + T.tkhd.h] === 1, tkhdB = patch(T.tkhd, T.tkhd.h + (wide ? 28 : 20), durM, wide);
    const el = []; if (offM > 0) el.push(offM, 0xFFFFFFFF, 0x00010000); el.push(durM, 0, 0x00010000);
    const edts = box('edts', fbox('elst', 0, 0, be32(el.length / 3), words(el)));
    const out = []; for (const x of T.tkK) { if (x.t === 'tkhd') out.push(tkhdB); else if (x.t === 'edts') continue; else if (x.t === 'mdia') { out.push(edts, mdiaB); } else out.push(mb.slice(x.s, x.e)); }
    return box('trak', ...out);
  };
  const traks = live.map((id) => trakBytes(tracks[id]));
  const mvhdB = patch(mvhd, mvhd.h + (mv1 ? 24 : 16), movieDur, mv1); if (mtsFixed) mvhdB.set(be32(mts), mvhd.h + (mv1 ? 20 : 12));
  const rest = []; for (const x of root) if (x.t !== 'mvhd' && x.t !== 'trak' && x.t !== 'mvex') rest.push(mb.slice(x.s, x.e));
  const moov = box('moov', mvhdB, ...traks, ...rest);

  // ---- 5. write: new header first (the file stays valid as before if we are interrupted), then retire the fragment boxes
  io.write(total, moov);
  for (const x of tops) if (x.t === 'moof' || x.t === 'mfra' || x === init) io.write(x.pos + 4, str('free'));
  if (tops[0] && tops[0].t === 'ftyp') io.write(8, str('isom'));
  let frames = 0; for (const id of live) if (tracks[id].kind === 'vide') frames += tracks[id].sz.length;
  return { ok: true, dur: movieDur / mts, frames, tracks: live.length };
}
