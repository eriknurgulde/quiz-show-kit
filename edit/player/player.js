// Live preview of the edit, Dailies-style: the browser plays the recording natively and
// draws the podium cameras / tags on a canvas every frame.
// Data: show-config.json (who is where), podtrack.json (board scan), voices.json (loudness lanes).
// The final video is still rendered by edit/render.py; this is a close live approximation.
const C = document.getElementById('c'), X = C.getContext('2d');
const V = document.getElementById('v'), A = document.getElementById('a');
const $ = id => document.getElementById(id);
var CFG, POD, ONSET = [];
// Jump-to markers come from show-config.json -> "events": [[seconds, "label"], ...]
const EVENTS = () => (CFG && CFG.events) || [];

const fmt = x => { x = Math.max(0, x); const h = Math.floor(x / 3600), m = Math.floor(x / 60) % 60, s = Math.floor(x % 60);
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0') + '.' + Math.floor((x % 1) * 10); };

// ---------- data ----------
async function load() {
  const j = u => fetch(u, { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
  let VO;
  [CFG, POD, VO] = await Promise.all([j('/data/show-config.json'), j('/data/podtrack.json'), j('/data/voices.json')]);
  setupVoices(VO); window.VOICES = VO;
  // when each player's current state started (for the character animation)
  if (POD) {
    const since = {};
    for (const [t, n, pods] of POD.entries) {
      const order = n ? CFG.players[n] : [];
      ONSET.push(pods.map((p, k) => {
        if (!p) return t;
        const pid = order[k], s = since[pid];
        if (!s || s[0] !== p[0]) since[pid] = [p[0], t];
        return since[pid][1];
      }));
    }
  }
  $('msg').textContent = POD ? 'Ready. Space = play/pause, left/right = 3 s.' : 'The board scan is missing: cameras are drawn in standard podiums, without tags or dimming. Run python edit/podtrack.py first.';
}
function entryAt(T) {
  const e = POD.entries; let lo = 0, hi = e.length - 1;
  if (!e.length || T < e[0][0]) return -1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (e[m][0] <= T) lo = m; else hi = m - 1; }
  return lo;
}
const segAt = T => CFG.segments.find(s => s.from <= T && T < s.to);
// cameras hold their last good picture during "freezes" (Discord disrupted)
const HOLD = document.createElement('canvas'); HOLD.width = 1920; HOLD.height = 1080; const HX = HOLD.getContext('2d'); let holdOk = false;
let CAMSRC = V;   // where camera pixels come from this frame (the video, or the held copy)
function updateHold(T) {
  const fr = (CFG.freezes || []).find(([a, b]) => a <= T && T < b);
  if (fr) { CAMSRC = holdOk ? HOLD : V; return; }
  CAMSRC = V;
  if ((CFG.freezes || []).some(([a]) => a - T > 0 && a - T < 1.5)) { HX.drawImage(V, 1920, 0, 1920, 1080, 0, 0, 1920, 1080); holdOk = true; }
}
// Discord paused previews (flat grey tiles) make the cams blink: keep each tile's last good picture
const TILEHOLD = {}, PROBE = document.createElement('canvas'); PROBE.width = 16; PROBE.height = 9;
const PX = PROBE.getContext('2d', { willReadFrequently: true }); let probeT = -1, probeMemo = {};
function camTile([cx, cy, cw, ch]) {
  if (CAMSRC !== V) return { S: HOLD, ox: 1920, oy: 0 };          // freeze window: whole Discord half held
  const T = V.currentTime; if (T !== probeT) { probeT = T; probeMemo = {}; }
  const key = cx + ',' + cy; if (key in probeMemo) return probeMemo[key];
  const tx = 1920 + cx + 4, ty = cy + 4, tw = cw - 8, th = ch - 8;
  PX.drawImage(V, tx, ty, tw, th, 0, 0, 16, 9);
  const d = PX.getImageData(0, 0, 16, 9).data; let s = 0, s2 = 0;
  for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; s += l; s2 += l * l; }
  const n = d.length / 4, mean = s / n, sd = Math.sqrt(Math.max(0, s2 / n - mean * mean));
  let h = TILEHOLD[key], res;
  if (!(sd < 6 && mean < 60)) {                                   // live picture: show it and remember it
    if (!h) { h = TILEHOLD[key] = document.createElement('canvas'); h.width = tw; h.height = th; }
    h.getContext('2d').drawImage(V, tx, ty, tw, th, 0, 0, tw, th); h.ok = true;
    res = { S: V, ox: 0, oy: 0 };
  } else res = h && h.ok ? { S: h, ox: tx, oy: ty } : null;      // paused: hold the last good picture
  return (probeMemo[key] = res);
}
// ---------- podium drawing ----------
function rr(x, y, w, h, r) { X.beginPath(); X.roundRect(x, y, w, h, r); }
function coverDraw(src, sx, sy, sw, sh, dx, dy, dw, dh, focus = [0.5, 0.45]) {
  const a = dw / dh;
  let cw = sw, ch = sh;
  if (sw / sh > a) cw = sh * a; else ch = sw / a;
  const x = sx + Math.min(Math.max(focus[0] * sw - cw / 2, 0), sw - cw), y = sy + Math.min(Math.max(focus[1] * sh - ch / 2, 0), sh - ch);
  X.drawImage(src, x, y, cw, ch, dx, dy, dw, dh);
}
function drawPod(pid, p, onset, T) {
  const [st, dim, x0, y0, x1, y1, moved, pill] = p;
  const seg = segAt(T); if (!seg) return;
  let src = seg.sources[pid]; if (!src) return;
  const w = x1 - x0, h = y1 - y0;
  X.save();
  if (st === 'b' && moved) { X.translate(x0 + w / 2, y0 + h / 2); X.rotate(-2 * Math.PI / 180); X.translate(-(x0 + w / 2), -(y0 + h / 2)); rr(x0 + 5, y0 + 6, w - 10, h - 12, 12); }
  else rr(x0, y0, w, h, 12);
  X.clip();
  const ct = src[0] === 'cam' ? camTile(src[1]) : null;
  if (src[0] === 'cam' && !ct) { X.restore(); return; }   // no picture yet: leave the board's own face
  if (src[0] === 'cam') {
    const [cx, cy, cw, ch] = src[1], z = src[3] || [0, 0, 1, 0.9];
    const tx = 1920 + cx + 4 - ct.ox, ty = cy + 4 - ct.oy, tw = cw - 8, th = ch - 8;
    coverDraw(ct.S, tx + tw * z[0], ty + th * z[1], tw * (z[2] - z[0]), th * (z[3] - z[1]), x0, y0, w, h, src[2] || [0.5, 0.42]);
  }
  const g = X.createLinearGradient(0, y0 + h * 0.5, 0, y1); g.addColorStop(0, 'rgba(8,6,23,0)'); g.addColorStop(1, 'rgba(8,6,23,.62)');
  X.fillStyle = g; X.fillRect(x0, y0, w, h);
  if (dim) { X.fillStyle = 'rgba(13,17,44,.62)'; X.fillRect(x0, y0, w, h); }
  X.restore();
  // city / time line: the board's own text, kept where it is brighter than the picture
  X.save(); X.globalCompositeOperation = 'lighten'; X.globalAlpha = dim ? 0.5 : 1;
  X.drawImage(V, x0, y1 - 32, w * 0.9, 30, x0, y1 - 32, w * 0.9, 30); X.restore();
  // tag pill: the board's own pill as a clean capsule with a soft shadow
  if (pill) {
    const [px0, py0, px1, py1] = pill, pw = px1 - px0, ph = py1 - py0;
    X.save(); X.shadowColor = 'rgba(0,0,0,.45)'; X.shadowBlur = 10; X.shadowOffsetY = 3;
    rr(px0, py0, pw, ph, ph / 2); X.fillStyle = '#000'; X.fill(); X.restore();
    X.save(); rr(px0, py0, pw, ph, ph / 2); X.clip(); X.drawImage(V, px0, py0, pw, ph, px0, py0, pw, ph); X.restore();
  }
}
// standard podium boxes (used until / beyond the board scan): same geometry as compose.face_rects
function faceRects(n) { const w = (1856 - 22 * (n - 1)) / n; return [...Array(n)].map((_, i) => [Math.round(32 + i * (w + 22)), 800, Math.round(w), 176]); }
function draw() {
  const T = V.currentTime;
  X.drawImage(V, 0, 0, 1920, 1080, 0, 0, 1920, 1080);
  if (CFG) { updateHold(T); applyMutes(T); skipCuts(T); sfxTick(T); }
  // volume popup open on a part: loop that part while you adjust
  if (window.VOLPREVIEW && VOLPREVIEW.range && VOLPREVIEW.loop && !V.paused && T >= VOLPREVIEW.range[1]) seek(VOLPREVIEW.range[0]);
  if (window.TL) TL.draw(T);
  if (!$('raw').checked && CFG) {
    const last = POD && POD.entries.length ? POD.entries[POD.entries.length - 1][0] : -1;
    if (POD && T <= last + 1) {
      const i = entryAt(T);
      if (i >= 0) {
        const [, n, pods] = POD.entries[i], order = n ? CFG.players[n] : [];
        pods.forEach((p, k) => p && order[k] && drawPod(order[k], p, ONSET[i][k], T));
      }
    } else if (segAt(T)) {   // no scan data here yet: plain boxes, idle state, no tags
      const counts = Object.keys(CFG.players).map(Number), n = CFG.defaultPodiums || Math.max(...counts), order = CFG.players[n];
      faceRects(n).forEach(([x, y, w, h], k) => drawPod(order[k], ['i', 0, x + 2, y + 2, x + w - 2, y + h - 2, 0, 0], T - 1, T));
    }
  }
  if (window.HC) HC.draw(T);
  if (window.FX) FX.draw(T);
  $('t').textContent = fmt(T);
  if (!dragging) $('seek').value = T;
}

// ---------- playback + audio sync ----------
let dragging = false, lastHalf = -1;
function loop() { if (V.readyState >= 2) draw(); requestAnimationFrame(loop); }
// audio: one element per voice lane (so each can be muted), or the pre-mixed file as fallback
let TRACKS = [{ el: A }];          // audio elements kept in sync with the video (just one)
let LANES = null, ACTX = null;      // per-voice gain nodes on the 7-channel lanes file
const MASTER = { v: 0.9 };
function setupVoices(VO) {
  if (!VO) return;
  A.src = '/lanes7.wav';            // all voice lanes in one file (one connection), split in Web Audio
  LANES = VO.lanes.map(l => ({ path: l.path, gain: l.path === CFG.game[0] ? Math.pow(10, CFG.game[1] / 20) : 1, node: null }));
}
function startAudioGraph() {        // needs a user gesture (first play)
  if (ACTX || !LANES) return;
  ACTX = new AudioContext();
  const src = ACTX.createMediaElementSource(A), split = ACTX.createChannelSplitter(LANES.length), out = ACTX.createChannelMerger(2);
  src.connect(split);
  LANES.forEach((l, i) => { l.node = ACTX.createGain(); split.connect(l.node, i); l.node.connect(out, 0, 0); l.node.connect(out, 0, 1); });
  const master = ACTX.createGain(); master.gain.value = 0.55; out.connect(master); master.connect(ACTX.destination);
  window.MASTERNODE = master;
}
function mutedAt(path, T) { return ((CFG.mutes || {})[path] || []).some(([a, b]) => a <= T && T < b); }
// volume edits: whole-lane dB (CFG.lane_db) + dB on parts (CFG.vol)
function dbVal(path, T) {   // dB change for a lane at time T; the open volume popup (VOLPREVIEW) overrides live
  const P = window.VOLPREVIEW && window.VOLPREVIEW.path === path ? window.VOLPREVIEW : null;
  let d = P && !P.range ? P.db : ((CFG.lane_db || {})[path] || 0);
  if (P && P.range && P.range[0] <= T && T < P.range[1]) return d + P.db;
  for (const [a, b, x] of ((CFG.vol || {})[path] || [])) if (a <= T && T < b) d += x;
  return d;
}
function dbAt(path, T) { return Math.pow(10, dbVal(path, T) / 20); }
window.dbVal = dbVal;
// sound effects placed on the timeline (CFG.sfx = [{t, f, db}]), played through Web Audio
const SFXBUF = {};
function sfxBuffer(f) {
  if (!SFXBUF[f]) SFXBUF[f] = fetch('/sfx/' + f).then(r => r.arrayBuffer()).then(b => ACTX.decodeAudioData(b)).catch(() => null);
  return SFXBUF[f];
}
const SFXPLAYING = [];
function playSfx(f, db, offset) {
  startAudioGraph(); if (!ACTX) return;
  if (ACTX.state !== 'running') ACTX.resume();
  sfxBuffer(f).then(buf => {
    if (!buf || offset >= buf.duration) return;
    const s = ACTX.createBufferSource(), g = ACTX.createGain();
    s.buffer = buf; s.playbackRate.value = RATE; g.gain.value = Math.pow(10, ((db || 0) + (CFG.game ? CFG.game[1] : 0)) / 20);
    s.connect(g); g.connect(window.MASTERNODE || ACTX.destination); s.start(0, offset || 0);
    SFXPLAYING.push(s); s.onended = () => SFXPLAYING.splice(SFXPLAYING.indexOf(s), 1);
  });
}
function stopSfx() { SFXPLAYING.splice(0).forEach(s => { try { s.stop(); } catch (e) {} }); }
let sfxLastT = null;
function sfxTick(T) {
  if (V.paused || sfxLastT == null || T < sfxLastT || T - sfxLastT > 0.5) { sfxLastT = V.paused ? null : T; return; }
  for (const x of (CFG.sfx || [])) if (x.p == null && x.t > sfxLastT && x.t <= T) playSfx(x.f, x.db, T - x.t);   // x.p: inside a pause (fx.js plays it)
  sfxLastT = T;
}
window.playSfx = playSfx;
function applyMutes(T) {
  if (!LANES || !ACTX) { A.volume = MASTER.v; return; }
  A.volume = MASTER.v;
  for (const l of LANES) if (l.node) l.node.gain.value = mutedAt(l.path, T) ? 0 : l.gain * dbAt(l.path, T);
}
function syncAudio(force) { for (const t of TRACKS) if (force || Math.abs(t.el.currentTime - V.currentTime) > 0.12) t.el.currentTime = V.currentTime; }
// playback speed (1× / 1.5× / 2×): video, voices and sound effects together, voices keep their pitch
let RATE = 1;
function setRate(r) {
  RATE = r; V.playbackRate = r; TRACKS.forEach(t => { t.el.playbackRate = r; t.el.preservesPitch = true; });
  document.querySelectorAll('[data-rate]').forEach(b => b.classList.toggle('on', +b.dataset.rate === r));
  syncAudio(true);
}
const playAll = () => { startAudioGraph(); if (ACTX && ACTX.state !== 'running') ACTX.resume(); TRACKS.forEach(t => { t.el.playbackRate = RATE; t.el.play().catch(() => {}); }); };
const pauseAll = () => TRACKS.forEach(t => t.el.pause());
function playPause() {
  if (window.FX && FX.frozen()) { FX.hold(); $('play').textContent = '▶ Play'; $('play').classList.remove('on'); return; }   // stop inside a pause
  if (window.FX && FX.resume()) { $('play').textContent = '❚❚ Pause'; $('play').classList.add('on'); return; }              // go on inside it
  if (V.paused) { syncAudio(true); V.play(); playAll(); $('play').textContent = '❚❚ Pause'; $('play').classList.add('on'); }
  else { V.pause(); pauseAll(); stopSfx(); $('play').textContent = '▶ Play'; $('play').classList.remove('on'); }
}
function seek(t) { if (window.FX) FX.unpark(); stopSfx(); sfxLastT = null; V.currentTime = Math.max(0, Math.min(t, V.duration || 0)); syncAudio(true); location.hash = Math.floor(V.currentTime); }
setInterval(() => { if (!V.paused) syncAudio(false); }, 1000);
V.addEventListener('waiting', pauseAll);
V.addEventListener('playing', () => { syncAudio(false); playAll(); });   // only fix real drift: a forced re-seek of every voice stutters
// cuts: playback jumps over them
function skipCuts(T) { if (V.paused || document.getElementById('showcuts').checked) return; const c = (CFG.cuts || []).find(([a, b]) => a <= T && T < b - 0.05); if (c) seek(c[1]); }
$('play').onclick = playPause;
document.querySelectorAll('[data-rate]').forEach(b => b.onclick = () => setRate(+b.dataset.rate));
document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => seek(V.currentTime + +b.dataset.d));
$('seek').oninput = () => { dragging = true; $('t').textContent = fmt(+$('seek').value); };
$('seek').onchange = () => { dragging = false; seek(+$('seek').value); };
$('vol').oninput = e => { MASTER.v = +e.target.value; };
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') return;
  if (e.code === 'Space') { e.preventDefault(); playPause(); }
  if (e.code === 'ArrowLeft' && !e.altKey) seek(V.currentTime - 3);
  if (e.code === 'ArrowRight' && !e.altKey) seek(V.currentTime + 3);
  if (e.code === 'KeyS' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setRate(RATE === 1 ? 2 : 1); }
  // D / A: one frame forward / back (30 fps), pauses first; works on any keyboard layout
  if ((e.code === 'KeyD' || e.code === 'KeyA') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault(); if (!V.paused || (window.FX && FX.frozen())) playPause();
    if (window.FX && FX.step(e.code === 'KeyD' ? 1 / 30 : -1 / 30)) return;   // frame stepping inside a pause
    const f = Math.round(V.currentTime * 30) + (e.code === 'KeyD' ? 1 : -1);
    seek(f / 30 + 0.001);
  }
});
load().then(() => { $('ev').innerHTML = EVENTS().map(([t, n]) => `<button data-t="${t}">${fmt(t).replace(/\.\d$/, '')} · ${n}</button>`).join(''); document.querySelectorAll('#ev [data-t]').forEach(b => b.onclick = () => seek(+b.dataset.t)); V.addEventListener('loadedmetadata', () => seek(+(location.hash.slice(1) || 0)), { once: true }); if (V.readyState >= 1) seek(+(location.hash.slice(1) || 0)); requestAnimationFrame(loop); });
