// Host cam: your tile from the video call drawn on top of the board in the parts you choose.
// Select an interval on the timeline → H (or the 🎥 button) adds the cam there at the default spot.
// Then drag it on the video to move it, drag a corner to resize (Shift = free aspect). Saved in show-config.json → hostcam.
// edit/hostcam.py draws exactly the same thing in the final render.
(() => {
  const SRC = () => (CFG.host && CFG.host.src) || [401, 423, 466, 263];     // the host tile in the Discord half
  const DEF = () => (CFG.host && CFG.host.def) || [1574, 578, 288, 162];    // default spot (board coords)
  const ADD_SEC = 5, JOIN = 0.05, GLIDE = 0.3, FADE = 0.2, MIN_W = 120, SNAP = 14, EDGE = 32, HANDLE = 22;
  const GOLD = '#F9C938', MUTED = '#4E428C';
  let hover = null, act = null;   // act: {i, mode, mx, my, r0}
  const LABEL = () => (CFG && CFG.hostLabel) || 'HOST';
  const parts = () => (CFG.hostcam = CFG.hostcam || []);
  const at = T => parts().findIndex(p => p.a <= T && T < p.b);
  const rectOf = p => [p.x, p.y, p.w, p.h];

  function drawBox(x, y, w, h, alpha, edit) {
    const [sx, sy, sw, sh] = SRC();
    const r = Math.max(6, Math.round(w * 0.042)), sc = Math.max(0.6, Math.min(2.2, w / 288));
    X.save(); X.globalAlpha = alpha;
    // cover-fit the tile into the box
    const k = Math.max(w / sw, h / sh), cw = w / k, ch = h / k;
    X.beginPath(); X.roundRect(x, y, w, h, r); X.save(); X.clip();
    const held = typeof CAMSRC !== 'undefined' && CAMSRC !== V;   // Discord freeze: use the held picture like the podiums
    X.drawImage(held ? CAMSRC : V, (held ? 0 : 1920) + sx + (sw - cw) / 2, sy + (sh - ch) / 2, cw, ch, x, y, w, h); X.restore();
    X.lineWidth = Math.max(2, 2 * sc); X.strokeStyle = MUTED; X.beginPath(); X.roundRect(x, y, w, h, r); X.stroke();
    // host tag, same look as the podium tags
    X.font = `bold ${Math.round(15 * sc)}px Consolas, monospace`;
    const tw = X.measureText(LABEL()).width, px = x + 8 * sc, py = y + 8 * sc, ph = 24 * sc;
    X.fillStyle = '#1E1646'; X.beginPath(); X.roundRect(px, py, tw + 18 * sc, ph, ph / 2); X.fill();
    X.fillStyle = GOLD; X.textBaseline = 'middle'; X.fillText(LABEL(), px + 9 * sc, py + ph / 2 + 1);
    X.restore();
    if (edit) {   // outline + corner handles while you hover / drag it
      X.save(); X.strokeStyle = GOLD; X.lineWidth = 2; X.setLineDash([8, 6]); X.strokeRect(x - 4, y - 4, w + 8, h + 8); X.setLineDash([]);
      X.fillStyle = GOLD; for (const [hx, hy] of corners(x, y, w, h)) X.fillRect(hx - 7, hy - 7, 14, 14);
      X.font = 'bold 18px system-ui'; X.textBaseline = 'bottom'; X.fillText(`${Math.round(x)}, ${Math.round(y)} · ${Math.round(w)}×${Math.round(h)}`, x, y - 10);
      X.restore();
    }
  }
  const corners = (x, y, w, h) => [[x, y], [x + w, y], [x, y + h], [x + w, y + h]];

  function draw(T) {
    if (!CFG || $('raw').checked) return;
    const i = at(T); if (i < 0) return;
    const P = parts(), p = P[i], editing = (hover && hover.i === i) || (act && act.i === i);
    // parts that touch play as one cam: no fade at the seam, and it glides to the new spot
    const prev = P.find(q => q !== p && Math.abs(q.b - p.a) < JOIN), next = P.find(q => q !== p && Math.abs(q.a - p.b) < JOIN);
    const alpha = act ? 1 : Math.max(0, Math.min(1, prev ? 1 : (T - p.a) / FADE, next ? 1 : (p.b - T) / FADE));
    let [x, y, w, h] = rectOf(p);
    const g = (T - p.a) / Math.min(GLIDE, (p.b - p.a) / 2);
    if (prev && !editing && g < 1) {
      const k = g < 0.5 ? 2 * g * g : 1 - Math.pow(-2 * g + 2, 2) / 2;      // ease in-out
      [x, y, w, h] = rectOf(prev).map((v, j) => v + ([x, y, w, h][j] - v) * k);
    }
    drawBox(x, y, w, h, alpha, editing);
  }
  // the part at index `win` keeps its time; every other part loses whatever overlaps it
  function normalize(win) {
    const P = parts(), keep = P[win], out = [];
    for (const p of P) {
      if (p === keep || p.b <= keep.a || p.a >= keep.b) { out.push(p); continue; }
      if (p.a < keep.a) out.push({ ...p, b: keep.a });
      if (p.b > keep.b) out.push({ ...p, a: keep.b });
    }
    CFG.hostcam = out.filter(p => p.b - p.a >= 0.1).sort((m, n) => m.a - n.a);
  }

  // ---- mouse on the video
  function pos(e) { const r = C.getBoundingClientRect(); return [(e.clientX - r.left) * 1920 / r.width, (e.clientY - r.top) * 1080 / r.height]; }
  function hit(mx, my) {
    const i = at(V.currentTime); if (i < 0) return null;
    const p = parts()[i], cs = corners(p.x, p.y, p.w, p.h);
    const c = cs.findIndex(([hx, hy]) => Math.abs(mx - hx) < HANDLE && Math.abs(my - hy) < HANDLE);
    if (c >= 0) return { i, mode: 'r' + c };
    if (mx >= p.x && mx <= p.x + p.w && my >= p.y && my <= p.y + p.h) return { i, mode: 'move' };
    return null;
  }
  function snapV(v, targets) { for (const t of targets) if (Math.abs(v - t) < SNAP) return t; return v; }
  C.addEventListener('mousedown', e => {
    const [mx, my] = pos(e), h = hit(mx, my); if (!h) return;
    e.preventDefault(); act = { ...h, mx, my, r0: rectOf(parts()[h.i]) };
  });
  window.addEventListener('mousemove', e => {
    const [mx, my] = pos(e);
    if (!act) { hover = hit(mx, my); C.style.cursor = !hover ? '' : hover.mode === 'move' ? 'move' : (hover.mode === 'r0' || hover.mode === 'r3') ? 'nwse-resize' : 'nesw-resize'; return; }
    const p = parts()[act.i], [x0, y0, w0, h0] = act.r0, dx = mx - act.mx, dy = my - act.my;
    if (act.mode === 'move') {
      let x = x0 + dx, y = y0 + dy;
      x = snapV(x, [EDGE, 960 - w0 / 2, 1920 - EDGE - w0]); y = snapV(y, [EDGE, 540 - h0 / 2, 1080 - EDGE - h0]);
      p.x = Math.round(Math.max(0, Math.min(1920 - w0, x))); p.y = Math.round(Math.max(0, Math.min(1080 - h0, y)));
    } else {
      const c = +act.mode[1], left = c === 0 || c === 2, top = c === 0 || c === 1;
      const ax = left ? x0 + w0 : x0, ay = top ? y0 + h0 : y0;     // the opposite corner stays put
      let w = Math.max(MIN_W, left ? ax - mx : mx - ax), h = Math.max(MIN_W * 9 / 16, top ? ay - my : my - ay);
      if (!e.shiftKey) h = w * h0 / w0;                              // keep the shape unless Shift
      w = Math.min(w, left ? ax : 1920 - ax); h = Math.min(h, top ? ay : 1080 - ay);
      if (!e.shiftKey) { const k = Math.min(w / w0, h / h0); w = w0 * k; h = h0 * k; }
      p.w = Math.round(w); p.h = Math.round(h); p.x = Math.round(left ? ax - w : ax); p.y = Math.round(top ? ay - h : ay);
    }
    if (V.paused) draw(V.currentTime);
  });
  window.addEventListener('mouseup', () => {
    if (!act) return;
    const p = parts()[act.i], now = rectOf(p), [x0, y0, w0, h0] = act.r0; act = null;
    if (now.join() === [x0, y0, w0, h0].join()) return;
    Object.assign(p, { x: x0, y: y0, w: w0, h: h0 });               // undo snapshot must see the old spot
    TL.change(() => Object.assign(p, { x: now[0], y: now[1], w: now[2], h: now[3] }));
  });

  // ---- adding / removing parts
  function add() {
    // a selection on the timeline → exactly that part; no selection → ADD_SEC from the playhead
    let s = TL.selRange();
    if (!s || s[1] - s[0] < 0.3) { const t = Math.round(V.currentTime * 10) / 10; s = [t, Math.min(V.duration || 0, t + ADD_SEC)]; }
    // the new part replaces whatever host-cam parts overlap it; it takes the size of the part it lands on (or the default)
    const under = parts().find(p => p.a < s[1] && s[0] < p.b), [x, y, w, h] = under ? rectOf(under) : DEF();
    TL.change(() => { parts().push({ a: s[0], b: s[1], x, y, w, h }); normalize(parts().length - 1); });
    TL.clearSel();
  }
  function remove(i) { TL.change(() => parts().splice(i, 1)); }
  function reset(i) { const [x, y, w, h] = DEF(); TL.change(() => Object.assign(parts()[i], { x, y, w, h })); }
  function toAll(i) { const { x, y, w, h } = parts()[i]; TL.change(() => parts().forEach(p => Object.assign(p, { x, y, w, h }))); }
  function asDefault(i) { const { x, y, w, h } = parts()[i]; TL.change(() => { CFG.host = { ...(CFG.host || {}), src: SRC(), def: [x, y, w, h] }; }); }

  function list() {
    const box = $('hostparts'); if (!box) return;
    const P = parts(), cur = at(V.currentTime);
    box.innerHTML = P.length ? P.map((p, i) => `<div class="it${i === cur ? ' sel' : ''}"><button data-hgo="${i}">${fmt(p.a).replace(/\.\d$/, '')}–${fmt(p.b).replace(/\.\d$/, '')}</button>` +
      `<span class="k">${p.w}×${p.h}</span><button data-hdef="${i}" title="Put back at the default spot">↺</button><button data-hall="${i}" title="This spot and size for all parts">⇉ all</button>` +
      `<button data-hset="${i}" title="Make this spot the default for new parts">★</button><button data-hx="${i}" title="Remove the cam from this part">✕</button></div>`).join('')
      : '<p class="k">Nowhere yet. Press <b>H</b>: adds the cam for 5 s from the playhead (or over the selected part).</p>';
    box.querySelectorAll('[data-hgo]').forEach(b => b.onclick = () => seek(parts()[+b.dataset.hgo].a + 0.01));
    box.querySelectorAll('[data-hdef]').forEach(b => b.onclick = () => reset(+b.dataset.hdef));
    box.querySelectorAll('[data-hall]').forEach(b => b.onclick = () => toAll(+b.dataset.hall));
    box.querySelectorAll('[data-hset]').forEach(b => b.onclick = () => asDefault(+b.dataset.hset));
    box.querySelectorAll('[data-hx]').forEach(b => b.onclick = () => remove(+b.dataset.hx));
  }
  $('bhost').onclick = add;
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.ctrlKey || e.metaKey) return;
    if (e.key === 'h') { e.preventDefault(); add(); }
  });
  let lastCur = -2;
  setInterval(() => { if (!window.CFG) return; const c = at(V.currentTime); if (c !== lastCur) { lastCur = c; list(); } }, 400);
  window.HC = { draw, list, normalize };
})();
