// Edit timeline under the preview: one lane per voice, drag to select, cut or mute, saved to show-config.json.
(() => {
  const cv = document.getElementById('tl'), g = cv.getContext('2d');
  const LABEL = 170, RULER = 24, LANE = 26;
  let span = 60, sel = null, drag = null, noteDrag = null, selSfx = -1, sfxDrag = null, hcDrag = null, fxDrag = null;
  const lanes = () => (window.VOICES ? VOICES.lanes : []);
  const DUR = () => (V.duration || 0);
  let envs = null;
  function decode() {
    if (envs || !window.VOICES) return;
    envs = VOICES.lanes.map(l => { const h = l.env, a = new Uint8Array(h.length / 2); for (let i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; });
  }
  function size() {
    const w = cv.clientWidth, h = RULER + LANE * (Math.max(1, lanes().length) + 1) + 4;
    if (cv.width !== w * devicePixelRatio || cv.height !== h * devicePixelRatio) {
      cv.width = w * devicePixelRatio; cv.height = h * devicePixelRatio; cv.style.height = h + 'px';
    }
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    return [w, h];
  }
  let view0 = 0, follow = true, lastDrawT = 0;
  const nofollow = document.getElementById('nofollow');
  // 'hide cut parts': the timeline runs in episode time (cuts collapsed to a seam)
  const hidecuts = document.getElementById('hidecuts');
  const HIDE = () => hidecuts.checked && (CFG.cuts || []).length > 0;
  const CUTS = () => [...(CFG.cuts || [])].sort((p, q) => p[0] - q[0]);
  // pauses (freeze / quiz) are inserted into the timeline as their own stretch: the video before and after keeps its
  // timing, everything after the pause moves right by the pause's length, and the playhead runs through it
  const inCut = t => (CFG.cuts || []).some(([a, b]) => a <= t && t < b);
  const PAUSES = () => (CFG.fx || []).filter(f => (f.type === 'freeze' || f.type === 'quiz') && !(HIDE() && inCut(f.t)));
  const plen = f => Math.max(0, f.dur - (f.in || 0));
  let EV = null;   // cuts + pauses in time order, rebuilt every frame (draw) and when missing
  function events() {
    if (EV) return EV;
    const ev = [];
    if (HIDE()) CUTS().forEach(([a, b]) => ev.push({ t: a, cut: b - a, b }));
    PAUSES().forEach(f => ev.push({ t: f.t, f, L: plen(f) }));
    return EV = ev.sort((p, q) => p.t - q.t || (p.f ? 1 : -1));
  }
  function toE(t) {
    let e = t;
    for (const x of events()) {
      if (x.cut != null) { if (t >= x.b) e -= x.cut; else if (t > x.t) e -= t - x.t; }
      else if (x.t < t) e += x.L;
    }
    return e;
  }
  // view time → video time; inside a pause → { t: pause time, f, off: seconds into the pause }
  function fromEx(e) {
    let sh = 0;   // view = video + sh in the current piece
    for (const x of events()) {
      if (x.cut != null) { if (e < x.t + sh) break; sh -= x.cut; continue; }
      const s0 = x.t + sh, L = x.L;
      if (e <= s0) break;
      if (e < s0 + L) return { t: x.f.t, f: x.f, off: e - s0 };
      sh += L;
    }
    return { t: e - sh };
  }
  const fromE = e => fromEx(e).t;
  // sounds: { t, p? } — p = second of a pause's animation when the sound sits inside the pause at t
  const pauseOf = x => x.p == null ? null : PAUSES().find(f => Math.abs(f.t - x.t) < 0.01);
  function sfxE(x) { const f = pauseOf(x); return toE(x.t) + (f ? Math.max(0, Math.min(plen(f), x.p - (f.in || 0))) : 0); }
  function setSfxE(x, e) {
    const m = fromEx(Math.max(0, e));
    if (m.f) { x.t = m.f.t; x.p = Math.round(((m.f.in || 0) + m.off) * 100) / 100; }
    else { x.t = Math.max(0, Math.round(m.t * 100) / 100); delete x.p; }
  }
  const sfxSort = () => CFG.sfx.sort((a, b) => (a.t - b.t) || ((a.p ?? -1) - (b.p ?? -1)));
  // the playhead in view time (inside a pause it keeps moving although the video stands still)
  function playE() { const P = window.FX && FX.pausePos(); return P ? toE(P.f.t) + P.off : toE(V.currentTime); }
  // jump to a view time: inside a pause → park there
  function seekE(e) {
    const m = fromEx(e);
    if (m.f) { if (!V.paused || FX.frozen()) playPause(); seek(m.t); FX.park(m.f, (m.f.in || 0) + m.off); }
    else seek(m.t);
  }
  const DURV = () => toE(DUR());
  const tx = (t, w) => LABEL + (toE(t) - view0) / span * (w - LABEL);
  const xt = (x, w) => fromE(view0 + (x - LABEL) / (w - LABEL) * span);
  const fmt = x => { x = Math.max(0, x); const h = Math.floor(x / 3600), m = Math.floor(x / 60) % 60, s = Math.floor(x % 60);
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0') + '.' + Math.floor((x % 1) * 10); };

  function draw(T) {
    decode(); EV = null;
    const [w, h] = size();
    // keep the playhead in view
    // follow the video unless 'don't follow' is ticked; while paused you can scroll freely until the time changes
    follow = !nofollow.checked;
    const moved = !V.paused || Math.abs(T - lastDrawT) > 0.05; lastDrawT = T;
    const PP = window.FX && FX.pausePos(), ET = playE();
    if (follow && moved && (ET < view0 + span * 0.05 || ET > view0 + span * 0.9)) view0 = Math.max(0, ET - span * 0.25);
    view0 = Math.max(0, Math.min(view0, DURV() - span));
    const sb = document.getElementById('tlscroll');
    sb.max = Math.max(0, DURV() - span); if (document.activeElement !== sb) sb.value = view0;
    g.fillStyle = '#120c33'; g.fillRect(0, 0, w, h);
    // ruler
    g.fillStyle = '#1B1446'; g.fillRect(LABEL, 0, w - LABEL, RULER);
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(s => span / s <= (w - LABEL) / 85) || 600;
    g.font = '11px Consolas, monospace'; g.fillStyle = '#8E86C9'; g.strokeStyle = '#2A1F6B';
    for (let t = Math.ceil(view0 / step) * step; t < view0 + span; t += step) {
      const x = LABEL + (t - view0) / span * (w - LABEL); g.beginPath(); g.moveTo(x, RULER - 6); g.lineTo(x, h); g.stroke(); g.fillText(fmt(t).replace(/\.\d$/, ''), x + 3, 16);
    }
    // lanes
    const L = lanes();
    L.forEach((l, i) => {
      const y = RULER + i * LANE;
      g.fillStyle = i % 2 ? '#150f3c' : '#191246'; g.fillRect(LABEL, y, w - LABEL, LANE);
      g.fillStyle = '#FFF4DC'; g.font = '12px system-ui, sans-serif';
      g.fillText(l.name.length > 24 ? l.name.slice(0, 23) + '…' : l.name, 8, y + 17);
      const ld = (CFG.lane_db || {})[l.path];
      if (ld) { g.fillStyle = '#5CC8FF'; g.font = 'bold 11px system-ui'; g.fillText((ld > 0 ? '+' : '') + ld + ' dB', LABEL - 46, y + 17); }
      // waveform
      const e = envs && envs[i], rate = VOICES.rate;
      if (e) {
        g.fillStyle = l.path === CFG.game[0] ? '#2EC5E6' : '#FFC93C';
        const px = (w - LABEL), per = span * rate / px;
        for (let x = 0; x < px; x++) {
          if (fromEx(view0 + x / px * span).f) continue;
          const a = Math.floor(xt(LABEL + x, w) * rate), b = Math.max(a + 1, Math.floor(xt(LABEL + x + 1, w) * rate));
          let m = 0; for (let k = a; k < b && k < e.length; k++) if (e[k] > m) m = e[k];
          const tm = (a + b) / 2 / rate;
          if (window.mutedAt && mutedAt(l.path, tm)) m = 0; else if (window.dbVal) m += dbVal(l.path, tm) * 4.25;
          const hh = Math.max(0, (m - 60) / 195) * (LANE - 8);
          if (hh > 0.5) g.fillRect(LABEL + x, y + LANE / 2 - hh / 2, 1, hh);
        }
      }
      // volume parts on this lane
      for (const [a, b, d] of ((CFG.vol || {})[l.path] || [])) {
        if (toE(b) < view0 || toE(a) > view0 + span) continue;
        const x0 = Math.max(LABEL, tx(a, w)), x1 = Math.min(w, tx(b, w));
        g.fillStyle = 'rgba(92,200,255,.25)'; g.fillRect(x0, y + 2, x1 - x0, LANE - 4);
        g.fillStyle = '#5CC8FF'; g.font = 'bold 11px system-ui'; if (x1 - x0 > 30) g.fillText('🔉 ' + (d > 0 ? '+' : '') + d + ' dB', x0 + 4, y + 13);
      }
      // mutes on this lane
      for (const [a, b] of ((CFG.mutes || {})[l.path] || [])) {
        if (toE(b) < view0 || toE(a) > view0 + span) continue;
        const x0 = Math.max(LABEL, tx(a, w)), x1 = Math.min(w, tx(b, w));
        g.fillStyle = 'rgba(255,77,109,.35)'; g.fillRect(x0, y + 2, x1 - x0, LANE - 4);
        g.fillStyle = '#FF4D6D'; g.font = '11px system-ui'; if (x1 - x0 > 40) g.fillText('🔇 mute', x0 + 4, y + 13);
      }
    });
    // sound effects lane
    {
      const y = RULER + L.length * LANE;
      g.fillStyle = '#20113f'; g.fillRect(LABEL, y, w - LABEL, LANE);
      g.fillStyle = '#FF9F43'; g.font = '12px system-ui, sans-serif'; g.fillText('💥 SOUNDS (effects)', 8, y + 17);
      (CFG.sfx || []).forEach((x, i) => {
        const d = (window.SFXDUR || {})[x.f] || 1.5;
        const e0 = sfxE(x); if (e0 + d < view0 || e0 > view0 + span) return;
        const ex = e => LABEL + (e - view0) / span * (w - LABEL);
        const x0 = Math.max(LABEL, ex(e0)), x1 = Math.min(w, Math.max(x0 + 4, ex(e0 + d)));
        g.fillStyle = i === selSfx ? 'rgba(255,201,60,.55)' : 'rgba(255,159,67,.35)'; g.fillRect(x0, y + 3, x1 - x0, LANE - 6);
        g.fillStyle = i === selSfx ? '#FFC93C' : '#FF9F43'; g.fillRect(x0, y + 3, 2, LANE - 6);
        g.font = '11px system-ui'; g.fillText(x.f.replace('.mp3', '') + (x.db ? ` ${x.db > 0 ? '+' : ''}${x.db}dB` : ''), x0 + 5, y + 17);
      });
    }
    // cuts over everything
    for (const [a, b] of (CFG.cuts || [])) {
      if (toE(b) < view0 || toE(a) > view0 + span) continue;
      if (HIDE()) { const xs = tx(a, w); g.fillStyle = '#FF4D6D'; g.fillRect(xs - 1, 0, 3, h); g.font = 'bold 10px system-ui'; g.fillText('✂ ' + Math.round(b - a) + 's', xs + 3, RULER + 10); continue; }
      const x0 = Math.max(LABEL, tx(a, w)), x1 = Math.min(w, tx(b, w));
      g.fillStyle = document.getElementById('showcuts').checked ? 'rgba(255,77,109,.12)' : 'rgba(14,10,36,.72)'; g.fillRect(x0, 0, x1 - x0, h);
      g.strokeStyle = '#FF4D6D'; g.setLineDash([5, 4]); g.strokeRect(x0, 1, x1 - x0, h - 2); g.setLineDash([]);
      g.fillStyle = '#FF4D6D'; g.font = 'bold 12px system-ui'; if (x1 - x0 > 50) g.fillText('✂ cut', x0 + 6, 16);
    }
    // edit effects (fx): slow motion = cyan bar over its part; a pause (freeze / quiz) = its own stretch of the timeline
    (CFG.fx || []).forEach(f => {
      const [xa, xb] = fxX(f, w);
      if (xb < LABEL || xa > w) return;
      const x0 = Math.max(LABEL, xa), x1 = Math.min(w, Math.max(x0 + 4, xb));
      if (f.a == null) {   // the inserted pause: striped band through every lane
        g.fillStyle = 'rgba(54,214,231,.16)'; g.fillRect(x0, 0, x1 - x0, h);
        g.save(); g.beginPath(); g.rect(x0, RULER, x1 - x0, h - RULER); g.clip();
        g.strokeStyle = 'rgba(54,214,231,.18)'; g.lineWidth = 6;
        for (let k = x0 - h; k < x1; k += 18) { g.beginPath(); g.moveTo(k, h); g.lineTo(k + h, 0); g.stroke(); }
        g.restore(); g.lineWidth = 1;
        g.fillStyle = '#36D6E7'; if (xa >= LABEL) g.fillRect(xa - 1, 0, 2, h); if (xb <= w) g.fillRect(xb - 1, 0, 2, h);
      }
      if (f.type === 'bw') {   // black and white: grey bar just under the cyan row (it often sits under a slow-mo)
        g.fillStyle = 'rgba(200,200,210,.9)'; g.fillRect(x0, 10, x1 - x0, 4);
        g.fillStyle = '#E6E6EE'; if (xa >= LABEL) g.fillRect(x0, 0, 3, 14); if (xb <= w) g.fillRect(x1 - 3, 0, 3, 14);
        g.font = 'bold 11px system-ui'; if (x1 - x0 > 90) g.fillText('⚫ b/w', x1 - 44, 21);
        return;
      }
      g.fillStyle = 'rgba(54,214,231,.9)'; g.fillRect(x0, 0, x1 - x0, 10);
      g.fillStyle = '#E6FCFF'; if (xa >= LABEL) g.fillRect(x0, 0, 3, 13); if (xb <= w) g.fillRect(x1 - 3, 0, 3, 13);
      g.fillStyle = '#36D6E7'; g.font = 'bold 11px system-ui';
      const len = f.a != null ? '' : ` ${plen(f).toFixed(1)}s` + (f.in ? ` (−${f.in.toFixed(1)}s)` : '');
      if (x1 - x0 > 40) g.fillText(f.type === 'bw' ? '⚫ b/w' : f.type === 'slow' ? `🐢 ×${f.rate}` : (f.type === 'quiz' ? '❓ quiz' : '⏸ stop') + len, x0 + 5, 21);
    });
    // host cam parts: gold bar at the bottom of the ruler
    (CFG.hostcam || []).forEach(p => {
      if (toE(p.b) < view0 || toE(p.a) > view0 + span) return;
      const x0 = Math.max(LABEL, tx(p.a, w)), x1 = Math.min(w, Math.max(x0 + 3, tx(p.b, w)));
      g.fillStyle = 'rgba(249,201,56,.85)'; g.fillRect(x0, RULER - 8, x1 - x0, 8);
      g.fillStyle = '#FFF3C4'; if (tx(p.a, w) >= LABEL) g.fillRect(x0, RULER - 12, 3, 12); if (tx(p.b, w) <= w) g.fillRect(x1 - 3, RULER - 12, 3, 12);
      g.font = 'bold 11px system-ui'; if (x1 - x0 > 70) g.fillText('🎥 host', x0 + 6, RULER - 10);
    });
    // notes: pink flags on the ruler + a thin band over the lanes
    (CFG.notes || []).forEach(n => {
      const b = Math.max(n.b, n.a + 0.3);
      if (toE(b) < view0 || toE(n.a) > view0 + span) return;
      const x0 = Math.max(LABEL, tx(n.a, w)), x1 = Math.min(w, Math.max(x0 + 3, tx(b, w)));
      g.fillStyle = 'rgba(255,92,205,.13)'; g.fillRect(x0, RULER, x1 - x0, h - RULER);
      g.fillStyle = '#FF5CCD'; g.fillRect(x0, 0, x1 - x0, 7); g.fillRect(x0, 0, 2, h); if (n.b > n.a) g.fillRect(x1 - 2, 0, 2, h);
      const ym = RULER + (h - RULER) / 2;   // grab handles on both ends (drag = longer / shorter)
      if (tx(n.a, w) >= LABEL) g.fillRect(x0 - 2, ym - 9, 6, 18);
      if (tx(b, w) <= w) g.fillRect(x1 - 4, ym - 9, 6, 18);
      g.font = 'bold 11px system-ui'; g.fillText('📝 ' + (n.text.length > 40 ? n.text.slice(0, 39) + '…' : n.text), x0 + 4, 20);
    });
    // selection
    if (sel) {
      const x0 = Math.max(LABEL, tx(Math.min(sel.a, sel.b), w)), x1 = Math.min(w, tx(Math.max(sel.a, sel.b), w));
      const y = sel.lane == null ? RULER : RULER + sel.lane * LANE, hh = sel.lane == null ? h - RULER : LANE;
      g.fillStyle = 'rgba(255,201,60,.25)'; g.fillRect(x0, y, x1 - x0, hh);
      g.strokeStyle = '#FFC93C'; g.strokeRect(x0, y, x1 - x0, hh);
    }
    // playhead
    const px = PP ? tx(PP.f.t, w) + PP.off / span * (w - LABEL) : tx(T, w); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(px, 0); g.lineTo(px, h); g.stroke(); g.lineWidth = 1;
    updateSelInfo();
    curNote(T);
  }

  // ---- mouse: drag on a lane = select that voice; drag on the ruler = select all; click = seek
  cv.addEventListener('mousedown', e => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, w = r.width;
    const li = y < RULER ? null : Math.floor((y - RULER) / LANE);
    if (x < LABEL) { if (li != null && li < lanes().length) openVol({ lane: li }); return; }
    const ne = noteEdge(x, y, w);
    if (ne) { noteDrag = { ...ne, before: snap(), moved: false }; return; }
    if (li === lanes().length) {   // sound effects lane
      const E = view0 + (x - LABEL) / (w - LABEL) * span;
      selSfx = sfxAt(E);
      if (selSfx >= 0) { sfxDrag = { x, dE: E - sfxE(CFG.sfx[selSfx]), before: snap(), moved: false }; showTab('psfx'); sfxList(); }
      else { selSfx = -1; follow = true; seekE(E); }
      return;
    }
    const fe = fxEdge(x, y, w);
    if (fe) { fxDrag = { ...fe, before: snap(), moved: false }; return; }
    if (y <= 14) { const si = (CFG.fx || []).findIndex(f => { if (f.type !== 'slow') return false; const [a, b] = fxX(f, w); return x >= a && x <= b; }); if (si >= 0) { openSlow(si); return; } }
    const he = hcEdge(x, y, w);
    if (he) { hcDrag = { ...he, before: snap(), moved: false }; return; }
    const lane = y < RULER ? null : Math.min(lanes().length - 1, li);
    drag = { x, t: xt(x, w), lane };
  });
  // notes: drag either end in the lanes (pink handles) to make the note longer or shorter; double-click a note to edit / delete it
  function noteEdge(x, y, w) {
    if (y < RULER || y > RULER + lanes().length * LANE) return null;
    let best = null;
    (CFG.notes || []).forEach((n, i) => [['a', tx(n.a, w)], ['b', tx(Math.max(n.b, n.a + 0.3), w)]].forEach(([side, ex]) => {
      const d = Math.abs(ex - x);
      if (d <= 6 && (!best || d < best.d || (d === best.d && side === 'b'))) best = { i, side, d };
    }));
    return best;
  }
  function noteAtX(x, w) {
    const N = CFG.notes || []; let hit = -1;
    N.forEach((n, i) => { if (x >= tx(n.a, w) - 3 && x <= tx(Math.max(n.b, n.a + 0.3), w) + 3) hit = i; });
    return hit;
  }
  cv.addEventListener('dblclick', e => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (x < LABEL || y < RULER) return;
    const i = noteAtX(x, r.width); if (i >= 0) { sel = null; openNote(i); }
  });
  // the sound under time T on the sounds lane (the latest one wins where they overlap)
  function sfxAt(E) {   // E = view time
    const S = CFG.sfx || []; let hit = -1;
    S.forEach((s, i) => { const e = sfxE(s); if (E >= e - span * 0.01 && E <= e + Math.max((window.SFXDUR || {})[s.f] || 1.5, span * 0.01)) hit = i; });
    return hit;
  }
  // effect blocks: slow = [a, b]; a pause (freeze / quiz) is inserted at t: [t + in, t + dur] = the part that plays
  // x of an effect block's two ends (a pause: its inserted stretch)
  function fxX(f, w) {
    if (f.a != null) return [tx(f.a, w), tx(f.b, w)];   // a range (slow, bw)
    const s = tx(f.t, w); return [s, s + plen(f) / span * (w - LABEL)];
  }
  function fxEdge(x, y, w) {
    if (y > 14) return null;
    let best = null;
    (CFG.fx || []).forEach((f, i) => fxX(f, w).forEach((v, k) => {
      const d = Math.abs(v - x) + ((f.type === 'bw') === (y >= 10) ? 0 : 0.5);   // same ends: low row grabs the b/w block
      if (d <= 7 && (!best || d < best.d)) best = { i, k, d };
    }));
    if (best) { const f = CFG.fx[best.i]; best.x0 = x; best.in0 = f.in || 0; best.dur0 = f.dur; }
    return best;
  }
  function fxMove(dragInfo, x, w) {
    const f = CFG.fx[dragInfo.i];
    if (f.a != null) { const t = xt(x, w); if (dragInfo.k === 0) f.a = Math.max(0, Math.min(t, f.b - 0.3)); else f.b = Math.max(f.a + 0.3, t); return; }
    // a pause stays anchored at its video time: dragging an end changes how much of it plays
    const d = Math.round((x - dragInfo.x0) / (w - LABEL) * span * 10) / 10;
    if (dragInfo.k === 0) f.in = Math.max(0, Math.min(dragInfo.in0 + d, f.dur - 0.3));        // trim the start of the pause
    else f.dur = Math.max((f.in || 0) + 0.3, Math.min(dragInfo.dur0 + d, 60));                // trim / extend its end
    if (!f.in) delete f.in;
  }
  // host cam bars: drag an end to make that part longer or shorter
  function hcEdge(x, y, w) {
    if (y < RULER - 14 || y > RULER + 6) return null;
    let best = null;
    (CFG.hostcam || []).forEach((p, i) => ['a', 'b'].forEach(side => {
      const d = Math.abs(tx(p[side], w) - x);
      if (d <= 7 && (!best || d < best.d)) best = { i, side, d };
    }));
    if (best) {   // a seam between two touching parts: both ends move together
      const t = CFG.hostcam[best.i][best.side], other = best.side === 'a' ? 'b' : 'a';
      const m = CFG.hostcam.findIndex((q, j) => j !== best.i && Math.abs(q[other] - t) < 0.05);
      if (m >= 0) best.mate = { i: m, side: other };
    }
    return best;
  }
  window.addEventListener('mousemove', e => {
    const rr = cv.getBoundingClientRect();
    if (noteDrag) {
      const n = CFG.notes[noteDrag.i], t = Math.round(xt(Math.max(LABEL, Math.min(rr.width, e.clientX - rr.left)), rr.width) * 10) / 10;
      if (noteDrag.side === 'a') n.a = Math.max(0, Math.min(t, n.b)); else n.b = Math.max(n.a, t);
      noteDrag.moved = true; return;
    }
    if (fxDrag) { fxMove(fxDrag, Math.max(LABEL, Math.min(rr.width, e.clientX - rr.left)), rr.width); fxDrag.moved = true; return; }
    if (hcDrag) {
      const p = CFG.hostcam[hcDrag.i], t = Math.round(xt(Math.max(LABEL, Math.min(rr.width, e.clientX - rr.left)), rr.width) * 10) / 10;
      let lo = 0, hi = DUR();
      if (hcDrag.side === 'a') hi = p.b - 0.3; else lo = p.a + 0.3;
      const mt = hcDrag.mate && CFG.hostcam[hcDrag.mate.i];
      if (mt) { if (hcDrag.mate.side === 'a') hi = Math.min(hi, mt.b - 0.3); else lo = Math.max(lo, mt.a + 0.3); }
      const v = Math.max(lo, Math.min(hi, t));
      p[hcDrag.side] = v; if (mt) mt[hcDrag.mate.side] = v;
      hcDrag.moved = true; return;
    }
    if (sfxDrag) cv.style.cursor = 'grabbing';
    else if (!drag && e.target === cv) {
      const mx = e.clientX - rr.left, my = e.clientY - rr.top, onSfx = mx > LABEL && Math.floor((my - RULER) / LANE) === lanes().length && sfxAt(view0 + (mx - LABEL) / (rr.width - LABEL) * span) >= 0;
      const onSlow = my <= 14 && (CFG.fx || []).some(f => { if (f.type !== 'slow') return false; const [a, b] = fxX(f, rr.width); return mx >= a && mx <= b; });
      cv.style.cursor = (fxEdge(mx, my, rr.width) || hcEdge(mx, my, rr.width) || noteEdge(mx, my, rr.width)) ? 'ew-resize' : onSfx || onSlow ? 'pointer' : '';
    }
    if (sfxDrag) {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
      if (Math.abs(x - sfxDrag.x) > 3) { sfxDrag.moved = true; setSfxE(CFG.sfx[selSfx], view0 + (x - LABEL) / (r.width - LABEL) * span - sfxDrag.dE); }
      return;
    }
    if (!drag) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
    if (Math.abs(x - drag.x) > 4) sel = { a: drag.t, b: xt(Math.max(LABEL, Math.min(r.width, x)), r.width), lane: drag.lane };
  });
  window.addEventListener('mouseup', e => {
    if (noteDrag) { if (noteDrag.moved) { const n = CFG.notes[noteDrag.i]; CFG.notes.sort((p, q) => p.a - q.a); undo.push(noteDrag.before); redo.length = 0; save(); } noteDrag = null; return; }
    if (fxDrag) { if (fxDrag.moved) { undo.push(fxDrag.before); redo.length = 0; save(); } fxDrag = null; return; }
    if (hcDrag) {
      if (hcDrag.moved) { HC.normalize(hcDrag.i); undo.push(hcDrag.before); redo.length = 0; save(); }
      hcDrag = null; return;
    }
    if (sfxDrag) {
      if (sfxDrag.moved) { const x = CFG.sfx[selSfx]; sfxSort(); selSfx = CFG.sfx.indexOf(x); undo.push(sfxDrag.before); redo.length = 0; save(); }
      sfxDrag = null; cv.style.cursor = ''; return;
    }
    if (!drag) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
    if (Math.abs(x - drag.x) <= 4) {
      sel = null; follow = true;
      seekE(view0 + (x - LABEL) / (r.width - LABEL) * span);
    }
    drag = null;
  });

  function selRange() { return sel ? [Math.round(Math.min(sel.a, sel.b) * 10) / 10, Math.round(Math.max(sel.a, sel.b) * 10) / 10] : null; }
  function updateSelInfo() {
    const s = selRange(), el = document.getElementById('selinfo');
    if (!s) { el.textContent = 'Drag on a lane to select. Click = jump.'; return; }
    const who = sel.lane == null ? 'all lanes' : lanes()[sel.lane].name;
    el.textContent = `Selected ${fmt(s[0])} – ${fmt(s[1])} (${(s[1] - s[0]).toFixed(1)} s) · ${who}`;
  }
  // undo / redo: snapshots of {cuts, mutes} before every change
  const undo = [], redo = [];
  const snap = () => JSON.stringify({ cuts: CFG.cuts || [], mutes: CFG.mutes || {}, notes: CFG.notes || [], sfx: CFG.sfx || [], vol: CFG.vol || {}, lane_db: CFG.lane_db || {}, hostcam: CFG.hostcam || [], host: CFG.host || null, fx: CFG.fx || [] });
  let before = null;
  function change(fn) { before = snap(); fn(); undo.push(before); redo.length = 0; save(); }
  async function save() {
    const r = await fetch('/edits', { method: 'POST', body: snap() });
    CFG = await r.json(); list(); if (window.HC) HC.list();
    const st = document.getElementById('savestate'); if (st) st.textContent = '✓ autosaved ' + new Date().toLocaleTimeString().slice(0, 5);
  }
  function restore(from, to) {
    if (!from.length) return;
    to.push(snap()); const s = JSON.parse(from.pop()); CFG.cuts = s.cuts; CFG.mutes = s.mutes; CFG.notes = s.notes || []; CFG.sfx = s.sfx || []; CFG.vol = s.vol || {}; CFG.lane_db = s.lane_db || {}; CFG.hostcam = s.hostcam || []; if (s.host) CFG.host = s.host; CFG.fx = s.fx || []; selSfx = -1; save();
  }
  const doUndo = () => restore(undo, redo), doRedo = () => restore(redo, undo);
  function merge(arr, a, b) {   // add [a,b] and merge overlaps
    const out = [...arr, [a, b]].sort((p, q) => p[0] - q[0]), m = [];
    for (const r of out) { if (m.length && r[0] <= m[m.length - 1][1]) m[m.length - 1][1] = Math.max(m[m.length - 1][1], r[1]); else m.push([...r]); }
    return m;
  }
  function subtract(arr, a, b) {   // remove [a,b] from a list of ranges (splits a range if needed)
    const out = [];
    for (const [x, y] of arr) {
      if (y <= a || x >= b) { out.push([x, y]); continue; }
      if (x < a) out.push([x, a]);
      if (y > b) out.push([b, y]);
    }
    return out.filter(([x, y]) => y - x >= 0.1);
  }
  function subtractVol(arr, a, b) {   // like subtract, keeps each part's dB
    const out = [];
    for (const [x, y, d] of arr) {
      if (y <= a || x >= b) { out.push([x, y, d]); continue; }
      if (x < a) out.push([x, a, d]);
      if (y > b) out.push([b, y, d]);
    }
    return out.filter(([x, y]) => y - x >= 0.1);
  }
  // ---- volume popup: a part of a lane (selection) or a whole lane (click its name)
  let volFor = null;
  const vbox = document.getElementById('volbox'), vrange = document.getElementById('volrange');
  function openVol(opt) {
    const s = selRange();
    if (!opt) { if (!s || !sel || sel.lane == null) { alert('Select a part on the lane of the voice you want (or click the lane name to change the whole lane).'); return; } opt = { lane: sel.lane, range: s }; }
    volFor = opt; const p = lanes()[opt.lane].path;
    let cur = 0;
    if (opt.range) { const hit = ((CFG.vol || {})[p] || []).find(([a, b]) => a <= opt.range[0] && opt.range[0] < b); cur = hit ? hit[2] : 0; }
    else cur = (CFG.lane_db || {})[p] || 0;
    vrange.value = cur;
    window.VOLPREVIEW = { path: p, range: opt.range || null, db: cur, loop: document.getElementById('volloop').checked };
    vrange.oninput();
    if (opt.range) { seek(opt.range[0]); if (V.paused) playPause(); }
    document.getElementById('volwhat').textContent = lanes()[opt.lane].name + (opt.range ? ` · ${fmt(opt.range[0])} – ${fmt(opt.range[1])}` : ' · whole lane');
    vbox.style.display = 'flex'; vrange.focus({ preventScroll: true });
  }
  vrange.oninput = () => {
    const d = +vrange.value, f = Math.pow(10, d / 20);
    if (window.VOLPREVIEW) VOLPREVIEW.db = d;
    document.getElementById('volval').textContent = (d > 0 ? '+' : '') + d + ' dB';
    document.getElementById('volsay').textContent = d === 0 ? 'as recorded' : d > 0 ? `louder by ${f.toFixed(1)} times` : `quieter by ${(1 / f).toFixed(1)} times`;
    document.querySelectorAll('[data-vdb]').forEach(b => b.classList.toggle('on', +b.dataset.vdb === d));
  };
  document.querySelectorAll('[data-vdb]').forEach(b => b.onclick = () => { vrange.value = b.dataset.vdb; vrange.oninput(); });
  document.getElementById('volloop').onchange = e => { if (window.VOLPREVIEW) VOLPREVIEW.loop = e.target.checked; };
  document.getElementById('volplay').onclick = () => { if (window.VOLPREVIEW && VOLPREVIEW.range && V.paused) seek(VOLPREVIEW.range[0]); playPause(); };
  vbox.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); vrange.value = +vrange.value - 1; vrange.oninput(); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); vrange.value = +vrange.value + 1; vrange.oninput(); }
    if (e.key === 'Enter') saveVol(+vrange.value);
    if (e.key === 'Escape') document.getElementById('volcancel').click();
    if (e.code === 'Space') { e.preventDefault(); document.getElementById('volplay').click(); }
  });
  function closeVol() { vbox.style.display = 'none'; window.VOLPREVIEW = null; if (!V.paused) playPause(); }
  function saveVol(d) {
    closeVol(); if (!volFor) return;
    const p = lanes()[volFor.lane].path, r = volFor.range;
    change(() => {
      if (r) { CFG.vol = CFG.vol || {}; const rest = subtractVol(CFG.vol[p] || [], r[0], r[1]); if (d) rest.push([r[0], r[1], d]); CFG.vol[p] = rest.sort((x, y) => x[0] - y[0]); if (!CFG.vol[p].length) delete CFG.vol[p]; }
      else { CFG.lane_db = CFG.lane_db || {}; if (d) CFG.lane_db[p] = d; else delete CFG.lane_db[p]; }
    });
    volFor = null; sel = null;
  }
  document.getElementById('volsave').onclick = () => saveVol(+vrange.value);
  document.getElementById('volreset').onclick = () => saveVol(0);
  document.getElementById('volcancel').onclick = () => { closeVol(); volFor = null; };
  document.getElementById('bvol').onclick = () => openVol();
  // ---- sound effects: library + placed sounds
  window.SFXDUR = window.SFXDUR || {};
  let SFXNAMES = [];
  fetch('/sfxlist').then(r => r.json()).then(n => {
    SFXNAMES = n;
    n.forEach(f => { const a = new Audio('/sfx/' + f); a.preload = 'metadata'; a.onloadedmetadata = () => { SFXDUR[f] = a.duration; }; });
    sfxList();
  });
  function addSfx(f) {
    change(() => { CFG.sfx = CFG.sfx || []; const x = { t: 0, f, db: 0 }; setSfxE(x, playE()); CFG.sfx.push(x); sfxSort(); });
    selSfx = -1;
  }
  function sfxList() {
    const S = CFG.sfx || [], box = document.getElementById('sfxplaced');
    box.innerHTML = `<div class="sum">On the timeline: ${S.length}</div>` + S.map((x, i) =>
      `<span class="it${i === selSfx ? ' sel' : ''}"><button data-sgo="${i}">${fmt(x.t)}${x.p != null ? ` ⏸+${x.p.toFixed(1)}` : ''}</button><button data-splay="${i}" class="nt">▶ ${x.f.replace('.mp3', '')}</button>` +
      `<input type="number" step="1" min="-30" max="15" value="${x.db}" data-sdb="${i}" title="volume, dB" style="width:52px"><button data-smv="${i}" title="move to the playhead">⇥ here</button><button data-sx="${i}" title="delete">✕</button></span>`).join('');
    box.querySelectorAll('[data-sgo]').forEach(b => b.onclick = () => { selSfx = +b.dataset.sgo; seek(Math.max(0, S[selSfx].t - 2)); sfxList(); });
    box.querySelectorAll('[data-splay]').forEach(b => b.onclick = () => { const x = S[+b.dataset.splay]; playSfx(x.f, x.db, 0); });
    box.querySelectorAll('[data-sdb]').forEach(b => b.onchange = () => change(() => { S[+b.dataset.sdb].db = Math.max(-30, Math.min(15, +b.value || 0)); }));
    box.querySelectorAll('[data-sx]').forEach(b => b.onclick = () => { change(() => S.splice(+b.dataset.sx, 1)); selSfx = -1; });
    box.querySelectorAll('[data-smv]').forEach(b => b.onclick = () => { selSfx = +b.dataset.smv; moveSfx(playE()); });
    const lib = document.getElementById('sfxlib');
    if (lib.dataset.n != SFXNAMES.length) {
      lib.dataset.n = SFXNAMES.length;
      lib.innerHTML = SFXNAMES.map(f => `<span class="it"><button data-lplay="${f}" class="nt">▶ ${f.replace('.mp3', '')}${SFXDUR[f] ? '' : ''}</button><button data-ladd="${f}" title="put at the current second">+ here</button></span>`).join('');
      lib.querySelectorAll('[data-lplay]').forEach(b => b.onclick = () => playSfx(b.dataset.lplay, 0, 0));
      lib.querySelectorAll('[data-ladd]').forEach(b => b.onclick = () => addSfx(b.dataset.ladd));
    }
  }
  function moveSfx(e) {   // selected sound → view time e (kept sorted, stays selected)
    if (selSfx < 0 || !CFG.sfx || !CFG.sfx[selSfx]) return;
    const x = CFG.sfx[selSfx];
    change(() => { setSfxE(x, e); sfxSort(); });
    selSfx = CFG.sfx.indexOf(x); sfxList();
  }
  function delSfx() { if (selSfx < 0 || !CFG.sfx || !CFG.sfx[selSfx]) return; change(() => CFG.sfx.splice(selSfx, 1)); selSfx = -1; }
  function giveBack() {   // ruler selection = bring a cut part back; lane selection = un-mute that voice there
    const s = selRange(); if (!s) { alert('Select a part: on the time ruler to give back something cut, on a lane to clear mute.'); return; }
    change(() => {
      if (sel.lane == null) CFG.cuts = subtract(CFG.cuts || [], s[0], s[1]);
      else { const p = lanes()[sel.lane].path; CFG.mutes = CFG.mutes || {}; CFG.mutes[p] = subtract(CFG.mutes[p] || [], s[0], s[1]); if (!CFG.mutes[p].length) delete CFG.mutes[p];
        CFG.vol = CFG.vol || {}; CFG.vol[p] = subtractVol(CFG.vol[p] || [], s[0], s[1]); if (!CFG.vol[p].length) delete CFG.vol[p]; }
    });
    sel = null;
  }
  function cut() { const s = selRange(); if (!s || s[1] - s[0] < 0.2) return; change(() => { CFG.cuts = merge(CFG.cuts || [], s[0], s[1]); }); sel = null; }
  function mute() {
    const s = selRange(); if (!s || sel.lane == null) { alert('For mute select a part on the lane of the person you want.'); return; }
    const p = lanes()[sel.lane].path; change(() => { CFG.mutes = CFG.mutes || {}; CFG.mutes[p] = merge(CFG.mutes[p] || [], s[0], s[1]); }); sel = null;
  }
  function list() {
    const L = lanes(), name = p => (L.find(l => l.path === p) || { name: p }).name;
    const items = [...(CFG.cuts || []).map(([a, b], i) => ({ a, b, html: `✂ ${fmt(a)} – ${fmt(b)}`, del: () => { CFG.cuts.splice(i, 1); } })),
      ...Object.entries(CFG.vol || {}).flatMap(([p, rs]) => rs.map(([a, b, d], i) => ({ a, b, html: `🔉 ${name(p)} ${d > 0 ? '+' : ''}${d} dB · ${fmt(a)} – ${fmt(b)}`, del: () => { CFG.vol[p].splice(i, 1); } }))),
      ...Object.entries(CFG.lane_db || {}).map(([p, d]) => ({ a: 0, b: 0, html: `🔉 ${name(p)} whole lane ${d > 0 ? '+' : ''}${d} dB`, del: () => { delete CFG.lane_db[p]; } })),
      ...Object.entries(CFG.mutes || {}).flatMap(([p, rs]) => rs.map(([a, b], i) => ({ a, b, html: `🔇 ${name(p)} · ${fmt(a)} – ${fmt(b)}`, del: () => { CFG.mutes[p].splice(i, 1); } })))]
      .sort((x, y) => x.a - y.a);
    const cutTotal = (CFG.cuts || []).reduce((s, [a, b]) => s + b - a, 0);
    const box = document.getElementById('edits');
    box.innerHTML = `<div class="sum">Total cut: ${fmt(cutTotal).replace(/\.\d$/, '')} · length after editing ≈ ${fmt(DUR() - cutTotal).replace(/\.\d$/, '')}</div>` +
      items.map((it, i) => `<span class="it"><button data-go="${i}">${it.html}</button><button data-x="${i}" title="delete">✕</button></span>`).join('');
    box.querySelectorAll('[data-go]').forEach(b => b.onclick = () => seek(Math.max(0, items[+b.dataset.go].a - 2)));
    box.querySelectorAll('[data-x]').forEach(b => b.onclick = () => change(() => items[+b.dataset.x].del()));
    noteList(); sfxList();
  }
  // ---- notes: N = note on the selection (or at the playhead); the editor box sits under the timeline
  let noteAt = null, noteEdit = -1;
  const nbox = document.getElementById('notebox'), ntext = document.getElementById('notetext');
  function openNote(i) {
    if (!V.paused) playPause();
    if (i >= 0) { const n = CFG.notes[i]; noteAt = [n.a, n.b]; noteEdit = i; ntext.value = n.text; }
    else { const s = selRange(); noteAt = s ? s : [Math.round(V.currentTime * 10) / 10, Math.round(V.currentTime * 10) / 10]; noteEdit = -1; ntext.value = ''; }
    document.getElementById('notewhen').textContent = noteAt[1] > noteAt[0] ? `${fmt(noteAt[0])} – ${fmt(noteAt[1])}` : fmt(noteAt[0]);
    document.getElementById('notedel').style.display = i >= 0 ? '' : 'none';
    nbox.style.display = 'flex'; ntext.focus({ preventScroll: true });
  }
  document.getElementById('notedel').onclick = () => {
    nbox.style.display = 'none'; if (noteEdit < 0) return;
    const i = noteEdit; change(() => CFG.notes.splice(i, 1)); noteAt = null; noteEdit = -1;
  };
  function saveNote() {
    const text = ntext.value.trim(); nbox.style.display = 'none';
    if (!noteAt) return;
    change(() => {
      CFG.notes = CFG.notes || [];
      if (noteEdit >= 0) { if (text) CFG.notes[noteEdit].text = text; else CFG.notes.splice(noteEdit, 1); }
      else if (text) CFG.notes.push({ a: noteAt[0], b: noteAt[1], text });
      CFG.notes.sort((x, y) => x.a - y.a);
    });
    noteAt = null; sel = null;
  }
  document.getElementById('bnote').onclick = () => openNote(-1);
  document.getElementById('notesave').onclick = saveNote;
  document.getElementById('notecancel').onclick = () => { nbox.style.display = 'none'; noteAt = null; };
  ntext.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveNote(); }
    if (e.key === 'Escape') { nbox.style.display = 'none'; noteAt = null; }
  });
  document.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => { ntext.value = (ntext.value ? ntext.value.trimEnd() + ' ' : '') + b.dataset.chip + ' '; ntext.focus(); });
  function noteList() {
    const N = CFG.notes || [], box = document.getElementById('notes');
    box.innerHTML = `<div class="sum">Notes: ${N.length}</div>` + N.map((n, i) =>
      `<span class="it"><button data-ngo="${i}">${n.b > n.a ? fmt(n.a) + '–' + fmt(n.b) : fmt(n.a)}</button><button data-ned="${i}" class="nt">📝 ${n.text.replace(/</g, '&lt;')}</button><button data-nx="${i}" title="delete">✕</button></span>`).join('');
    box.querySelectorAll('[data-ngo]').forEach(b => b.onclick = () => seek(Math.max(0, N[+b.dataset.ngo].a - 2)));
    box.querySelectorAll('[data-ned]').forEach(b => b.onclick = () => openNote(+b.dataset.ned));
    box.querySelectorAll('[data-nx]').forEach(b => b.onclick = () => change(() => CFG.notes.splice(+b.dataset.nx, 1)));
  }
  function curNote(T) {
    const on = (CFG.notes || []).filter(n => T >= n.a - 0.5 && T <= Math.max(n.b, n.a + 2));
    const el = document.getElementById('curnote');
    const s = on.map(n => '📝 ' + n.text).join('   ·   ');
    if (el.textContent !== s) el.textContent = s;
  }
  // ---- slow motion card: speed and voice depth, the part loops while you turn them
  const sbox = document.getElementById('slowbox'), srate = document.getElementById('slowrate'), spitch = document.getElementById('slowpitch');
  let slowI = -1, slowBefore = null, slowNew = false;
  const semis = p => Math.round(12 * Math.log2(p));
  function slowAt(T) { return (CFG.fx || []).findIndex(f => f.type === 'slow' && f.a - 0.05 <= T && T <= f.b + 0.05); }
  function newSlow() {   // L: slow-mo on the selection, or open the one under the playhead
    const s = selRange();
    if (!s || s[1] - s[0] < 0.2) { const i = slowAt(V.currentTime); if (i >= 0) openSlow(i); else alert('Select a part on the timeline (on the ruler), then L — or put the playhead on the blue slow-mo bar.'); return; }
    const before = snap(); CFG.fx = CFG.fx || [];
    CFG.fx.push({ type: 'slow', a: s[0], b: s[1], rate: 0.7, pitch: 0.5 }); sel = null;
    openSlow(CFG.fx.length - 1, before);
  }
  function openSlow(i, before) {
    slowI = i; slowNew = !!before; slowBefore = before || snap();
    const f = CFG.fx[i];
    srate.value = f.rate || 0.7; spitch.value = f.deep === false ? 0 : semis(f.pitch || 0.5);
    showSlow();
    document.getElementById('slowwhat').textContent = `${fmt(f.a)} – ${fmt(f.b)}` + (f.note ? ` · ${f.note}` : '');
    window.VOLPREVIEW = { path: null, range: [Math.max(0, f.a - 1), f.b + 0.5], loop: true };
    seek(VOLPREVIEW.range[0]); if (V.paused) playPause();
    sbox.style.display = 'flex'; srate.focus({ preventScroll: true });
  }
  function showSlow() {   // apply the sliders to the part right away (fx.js reads it every frame)
    const f = CFG.fx[slowI]; if (!f) return;
    f.rate = Math.round(+srate.value * 100) / 100; f.pitch = Math.round(Math.pow(2, +spitch.value / 12) * 1000) / 1000; delete f.deep;
    document.getElementById('slowrv').textContent = '×' + f.rate.toFixed(2);
    const st = +spitch.value;
    document.getElementById('slowpv').textContent = st === 0 ? 'normal' : st + ' st';
    document.querySelectorAll('[data-srate]').forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.srate - f.rate) < 0.001));
    document.querySelectorAll('[data-spitch]').forEach(b => b.classList.toggle('on', +b.dataset.spitch === st));
  }
  srate.oninput = spitch.oninput = showSlow;
  document.querySelectorAll('[data-srate]').forEach(b => b.onclick = () => { srate.value = b.dataset.srate; showSlow(); });
  document.querySelectorAll('[data-spitch]').forEach(b => b.onclick = () => { spitch.value = b.dataset.spitch; showSlow(); });
  document.getElementById('slowplay').onclick = () => { if (window.VOLPREVIEW && V.paused) seek(VOLPREVIEW.range[0]); playPause(); };
  function closeSlow() { sbox.style.display = 'none'; window.VOLPREVIEW = null; if (!V.paused) playPause(); slowI = -1; }
  function saveSlow() { const b = slowBefore; closeSlow(); undo.push(b); redo.length = 0; save(); }
  function cancelSlow() { const s = JSON.parse(slowBefore); closeSlow(); CFG.fx = s.fx || []; }
  document.getElementById('slowsave').onclick = saveSlow;
  document.getElementById('slowcancel').onclick = cancelSlow;
  document.getElementById('slowdel').onclick = () => { const i = slowI, b = slowBefore; closeSlow(); CFG.fx.splice(i, 1); undo.push(b); redo.length = 0; save(); };
  sbox.addEventListener('keydown', e => {
    e.stopPropagation();
    const step = (el, d) => { e.preventDefault(); el.value = +el.value + d * +el.step; showSlow(); };
    if (e.key === 'ArrowLeft') step(srate, -1);
    if (e.key === 'ArrowRight') step(srate, 1);
    if (e.key === 'ArrowDown') step(spitch, -1);
    if (e.key === 'ArrowUp') step(spitch, 1);
    if (e.key === 'Enter') saveSlow();
    if (e.key === 'Escape') cancelSlow();
    if (e.code === 'Space') { e.preventDefault(); document.getElementById('slowplay').click(); }
  });
  document.getElementById('bslow').onclick = newSlow;
  document.getElementById('bcut').onclick = cut;
  document.getElementById('bmute').onclick = mute;
  document.getElementById('bclear').onclick = () => { sel = null; };
  document.getElementById('bundo').onclick = doUndo;
  document.getElementById('bback').onclick = giveBack;
  const sb = document.getElementById('tlscroll');
  sb.oninput = () => { follow = false; view0 = +sb.value; };
  nofollow.onchange = () => { if (!nofollow.checked) view0 = Math.max(0, toE(V.currentTime) - span * 0.25); };
  hidecuts.onchange = () => { view0 = Math.max(0, toE(V.currentTime) - span * 0.25); };
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.ctrlKey) {   // zoom around the mouse
      const r = cv.getBoundingClientRect(), at = xt(e.clientX - r.left, r.width);
      span = Math.max(5, Math.min(3600, span * (e.deltaY > 0 ? 1.25 : 0.8)));
      view0 = Math.max(0, toE(at) - (e.clientX - r.left - LABEL) / (r.width - LABEL) * span);
    } else {
      follow = false;
      view0 = Math.max(0, Math.min(DURV() - span, view0 + (e.deltaX || e.deltaY) / 100 * span * 0.15));
    }
  }, { passive: false });
  document.getElementById('bredo').onclick = doRedo;
  document.querySelectorAll('[data-span]').forEach(b => b.onclick = () => { span = +b.dataset.span; view0 = Math.max(0, toE(V.currentTime) - span * 0.25);
    document.querySelectorAll('[data-span]').forEach(x => x.classList.toggle('on', x === b)); });
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') return;
    if (e.key === 'n') { e.preventDefault(); openNote(-1); return; }
    if (e.key === 'v') openVol();
    if (e.key === 'l') { e.preventDefault(); newSlow(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selSfx >= 0) { e.preventDefault(); delSfx(); }
    if (e.altKey && selSfx >= 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault(); e.stopImmediatePropagation();
      const step = (e.shiftKey ? 0.5 : 1 / 30) * (e.key === 'ArrowLeft' ? -1 : 1); moveSfx(sfxE(CFG.sfx[selSfx]) + step); return;
    }
    if (e.key === 'x') cut();
    if (e.key === 'm') mute();
    if (e.key === 'Escape') sel = null;
    if (e.key === 'r') giveBack();
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z')) { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y')) { e.preventDefault(); doRedo(); }
  });
  function showTab(id) { const b = document.querySelector(`#tabs [data-tab="${id}"]`); if (b) b.click(); }
  document.getElementById('bsave').onclick = async () => {
    const st = document.getElementById('savestate'); st.textContent = 'saving…';
    try { const r = await (await fetch('/snapshot', { method: 'POST' })).json(); st.textContent = '💾 ' + r.msg + ' · ' + new Date().toLocaleTimeString().slice(0, 5); }
    catch (e) { st.textContent = '⚠ server not responding: start the preview server again'; }
  };
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && (e.key === 's')) { e.preventDefault(); document.getElementById('bsave').click(); } });
  window.TL = { draw, list, change, selRange, clearSel: () => { sel = null; } };
  const wait = setInterval(() => { if (window.CFG && window.VOICES) { list(); size(); draw(V.currentTime || 0); clearInterval(wait); } }, 300);
  window.addEventListener('resize', () => draw(V.currentTime || 0));
})();
