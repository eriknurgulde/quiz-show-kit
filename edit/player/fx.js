// Edit effects in the live preview (show-config.json → fx). Times are recording seconds.
//   {type:'slow',   a, b, rate:0.7, pitch:0.5}            slow motion at `rate`; voices sound `pitch` × lower (0.5 = an octave, the 'slow and deep' voice); deep:false keeps pitch
//   {type:'freeze', t, dur, arrow:{to:'p3', text}}      everything stops on this frame, an arrow points at a podium
//   {type:'quiz',   t, dur, cd, q, opts, answer, sfx, revealSfx}  everything stops: quiz card, countdown from cd, then the right answer (index) is revealed
// Not in the final render yet (edit/render.py ignores fx).
(() => {
  const FXL = () => (CFG && CFG.fx) || [];
  let frozen = null, lastT = null, curRate = null, parked = null;   // parked = {f, el}: stopped inside a pause

  // ---------- slow motion: change the playback speed inside the part
  function applySlow(T) {
    const s = FXL().find(f => f.type === 'slow' && f.a <= T && T < f.b);
    const rate = s ? s.rate || 0.7 : 1, want = (typeof RATE !== 'undefined' ? RATE : 1) * rate;
    // voice pitch in the part = `pitch` (0.5 = an octave lower). Slowing the tape lowers it by `rate`; the pitch
    // shifter takes it the rest of the way down. A pitch above the rate: keep the tape's pitch, then shift to `pitch`.
    const pitch = s ? (s.deep === false ? 1 : s.pitch || 0.5) : 1;
    const deep = !!s && pitch < rate, shift = !s ? 1 : deep ? pitch / rate : pitch;
    const key = want + '|' + deep + '|' + shift;
    if (key === curRate) return;
    curRate = key; V.playbackRate = want;
    TRACKS.forEach(t => { t.el.preservesPitch = !deep; t.el.playbackRate = want; });
    setShift(shift);
  }
  // ---------- pitch shifter between the voices and the master volume (two crossfaded delay taps)
  const SHIFTER = `class P extends AudioWorkletProcessor {
    static get parameterDescriptors() { return [{ name: 'ratio', defaultValue: 1, minValue: 0.25, maxValue: 1, automationRate: 'k-rate' }]; }
    constructor() { super(); this.N = 8192; this.buf = [new Float32Array(this.N), new Float32Array(this.N)]; this.w = 0; this.ph = 0; this.W = Math.round(sampleRate * 0.05); }
    process(ins, outs, p) {
      const r = p.ratio[0], inp = ins[0], out = outs[0]; if (!inp.length) return true;
      const N = this.N, W = this.W, n = out[0].length;
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < out.length; c++) this.buf[c][this.w] = (inp[c] || inp[0])[i];
        if (r >= 0.999) { for (let c = 0; c < out.length; c++) out[c][i] = (inp[c] || inp[0])[i]; }
        else {
          this.ph = (this.ph + (1 - r) / W) % 1;
          for (let c = 0; c < out.length; c++) {
            let s = 0;
            for (const o of [0, 0.5]) {
              const f = (this.ph + o) % 1, d = f * W, g = Math.sin(Math.PI * f);
              let k = this.w - d; if (k < 0) k += N; const k0 = Math.floor(k), fr = k - k0, b = this.buf[c];
              s += g * g * (b[k0] * (1 - fr) + b[(k0 + 1) % N] * fr);
            }
            out[c][i] = s;
          }
        }
        this.w = (this.w + 1) % N;
      }
      return true;
    }
  }
  registerProcessor('fx-pitch', P);`;
  let shiftNode = null, shiftWant = 1, wiring = false;
  function setShift(r) {
    shiftWant = r;
    if (shiftNode) { shiftNode.parameters.get('ratio').value = r; return; }
    if (r >= 1 || wiring || typeof ACTX === 'undefined' || !ACTX || !window.MASTERNODE) return;
    wiring = true;   // first slow part: put the shifter in front of the master volume
    const url = URL.createObjectURL(new Blob([SHIFTER], { type: 'application/javascript' }));
    ACTX.audioWorklet.addModule(url).then(() => {
      const m = MASTERNODE, node = new AudioWorkletNode(ACTX, 'fx-pitch', { outputChannelCount: [2] });
      const ups = ACTX.createGain(); m.disconnect(); m.connect(node); node.connect(ACTX.destination);
      shiftNode = node; node.parameters.get('ratio').value = shiftWant;
    }).catch(e => console.warn('pitch shifter', e));
  }

  // ---------- freezes (freeze + quiz): the video and every voice stop for dur seconds
  function stops() { return FXL().filter(f => f.type === 'freeze' || f.type === 'quiz'); }
  // el0 = where to start inside the pause's animation (default: its trimmed start `in`)
  // No seeking here or at the end: the video and voices just pause where they are (a seek on every pause made
  // playback stutter). Sounds already ringing keep ringing over the pause, like on normal footage.
  function startFreeze(f, el0) {
    const st = el0 == null ? (f.in || 0) : el0;
    V.pause(); TRACKS.forEach(t => t.el.pause()); parked = null;
    frozen = { f, st, last: st - 1e-6, t0: performance.now(), vt: V.currentTime, revealed: f.answer != null && st > (f.cd || f.dur - 1) + 0.2 };
    if (f.sfx && st < (f.cd || f.dur)) playSfx(f.sfx, f.sfxdb || -4, st);
  }
  // sounds placed inside a pause: sfx { t: pause time, p: second of the pause's animation }
  const inPause = (x, f) => x.p != null && Math.abs(x.t - f.t) < 0.01;
  function pauseSfx(f, a, b) { for (const x of ((CFG && CFG.sfx) || [])) if (inPause(x, f) && x.p > a && x.p <= b) playSfx(x.f, x.db, b - x.p); }
  // seconds into the pause's animation (a trimmed start skips the first `in` seconds)
  function elapsed() { return frozen.st + (performance.now() - frozen.t0) / 1000 * (typeof RATE !== 'undefined' ? RATE : 1); }
  // Space / Pause during a pause: stop right there (the timeline playhead stays inside the pause)
  function hold() { if (!frozen) return; parked = { f: frozen.f, el: Math.min(frozen.f.dur, elapsed()), vt: frozen.vt }; frozen = null; stopSfx(); }
  // park inside pause f at animation second el (a click inside the pause on the timeline)
  function park(f, el) { frozen = null; stopSfx(); parked = { f, el: Math.max(f.in || 0, Math.min(f.dur, el)), vt: V.currentTime }; }
  const parkOk = () => parked && V.paused && Math.abs(V.currentTime - parked.vt) < 0.01;
  // Play while parked inside a pause: the pause goes on from there (the video stays paused until it ends)
  function resume() { if (!parkOk()) return false; const p = parked; startFreeze(p.f, p.el); lastT = p.f.t; return true; }
  // move inside the current pause (frame stepping while parked)
  function step(d) {
    if (!parkOk()) return false;
    const el = parked.el + d; if (el < (parked.f.in || 0) - 1e-6 || el > parked.f.dur + 1e-6) return false;   // past its ends: normal frames
    parked.el = el; return true;
  }
  // where the playhead is inside a pause: { f, off } (off = seconds after the pause's visible start) or null
  function pausePos() {
    if (frozen) return { f: frozen.f, off: Math.max(0, Math.min(frozen.f.dur, elapsed()) - (frozen.f.in || 0)) };
    if (parkOk()) return { f: parked.f, off: parked.el - (parked.f.in || 0) };
    return null;
  }
  function endFreeze() {
    if (!frozen) return; frozen = null;
    V.play(); playAll();
  }
  function tick(T) {
    if (frozen) {
      if (!V.paused) { frozen = null; return; }
      const el = Math.min(frozen.f.dur, elapsed());
      pauseSfx(frozen.f, frozen.last, el); frozen.last = el;
      if (elapsed() >= frozen.f.dur) endFreeze();
      return;
    }
    if (parked && !V.paused) parked = null;
    if (parked && !parkOk() && V.paused) parked = null;
    if (!V.paused && lastT != null && T > lastT && T - lastT < 0.6) {
      const f = stops().find(f => lastT < f.t && f.t <= T);
      if (f) { startFreeze(f); lastT = f.t; return; }
    }
    lastT = V.paused ? null : T;
  }

  // ---------- drawing
  const ease = x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
  const pop = x => { x = Math.max(0, Math.min(1, x)); return x < 0.7 ? ease(x / 0.7) * 1.08 : 1.08 - 0.08 * ease((x - 0.7) / 0.3); };
  // podium count at time T: show-config.json -> podiumCountAt [[from_seconds, count], ...]; default = the largest key of "players"
  function podiumCount(T) { let n = Math.max(...Object.keys(CFG.players).map(Number)); for (const [t, c] of (CFG.podiumCountAt || [])) if (t <= T) n = c; return n; }
  function podRect(pid, T) {
    const n = podiumCount(T), order = CFG.players[n], k = order.indexOf(pid);
    return k < 0 ? null : faceRects(n)[k];
  }
  function outlinedText(s, x, y, size, fill, rot = 0) {
    X.save(); X.translate(x, y); X.rotate(rot);
    X.font = `900 ${size}px "Segoe UI Black", "Segoe UI", Arial, sans-serif`; X.textAlign = 'center'; X.textBaseline = 'middle';
    X.lineJoin = 'round'; X.lineWidth = size * 0.22; X.strokeStyle = '#000'; X.strokeText(s, 0, 0);
    X.fillStyle = fill; X.fillText(s, 0, 0); X.restore();
  }
  function drawArrow(f, el, T) {
    const r = podRect(f.arrow.to, f.t); if (!r) return;
    const p = pop(el / 0.35), bob = Math.sin(el * 6) * 6;
    const tx = r[0] + r[2] / 2, ty = r[1] - 14 + bob;                 // tip: just above the podium
    const sx = tx - 260, sy = ty - 300;                                // tail: up and to the left
    X.save(); X.globalAlpha = Math.min(1, el / 0.15);
    X.translate(tx, ty); X.scale(p, p); X.translate(-tx, -ty);
    const curve = () => { X.beginPath(); X.moveTo(sx, sy); X.quadraticCurveTo(sx + 40, ty - 60, tx, ty); };
    const head = () => { const a = Math.atan2(ty - (ty - 60), tx - (sx + 40)); X.beginPath();
      X.moveTo(tx, ty); X.lineTo(tx - 48 * Math.cos(a - 0.45), ty - 48 * Math.sin(a - 0.45)); X.lineTo(tx - 48 * Math.cos(a + 0.45), ty - 48 * Math.sin(a + 0.45)); X.closePath(); };
    X.lineCap = 'round'; X.lineJoin = 'round';
    X.strokeStyle = '#000'; X.lineWidth = 26; curve(); X.stroke(); X.lineWidth = 12; head(); X.stroke(); X.fillStyle = '#000'; head(); X.fill();
    X.strokeStyle = '#fff'; X.lineWidth = 14; curve(); X.stroke(); X.fillStyle = '#fff'; head(); X.fill();
    // label on a yellow sticker so it reads over anything
    X.save(); X.translate(sx, sy - 56); X.rotate(-0.06); X.font = '900 58px "Segoe UI Black", "Segoe UI", Arial, sans-serif';
    const tw = X.measureText(f.arrow.text).width;
    X.fillStyle = '#000'; X.beginPath(); X.roundRect(-tw / 2 - 30, -46, tw + 60, 92, 18); X.fill();
    X.fillStyle = '#FFE14D'; X.beginPath(); X.roundRect(-tw / 2 - 24, -40, tw + 48, 80, 14); X.fill();
    X.fillStyle = '#111'; X.textAlign = 'center'; X.textBaseline = 'middle'; X.fillText(f.arrow.text, 0, 3); X.restore();
    X.restore();
  }
  const QUIZ = [['#E21B3C', 'tri'], ['#1368CE', 'dia'], ['#D89E00', 'cir'], ['#26890C', 'sq']];
  function shape(kind, cx, cy, s) {
    X.fillStyle = '#fff'; X.beginPath();
    if (kind === 'tri') { X.moveTo(cx, cy - s); X.lineTo(cx + s, cy + s * 0.8); X.lineTo(cx - s, cy + s * 0.8); }
    if (kind === 'dia') { X.moveTo(cx, cy - s); X.lineTo(cx + s, cy); X.lineTo(cx, cy + s); X.lineTo(cx - s, cy); }
    if (kind === 'cir') X.arc(cx, cy, s * 0.9, 0, Math.PI * 2);
    if (kind === 'sq') X.rect(cx - s * 0.8, cy - s * 0.8, s * 1.6, s * 1.6);
    X.closePath(); X.fill();
  }
  function drawQuiz(f, el) {
    const inA = ease(el / 0.3), outA = f.dur - el < 0.25 ? ease((f.dur - el) / 0.25) : 1, a = Math.min(inA, outA);
    X.save(); X.globalAlpha = a;
    X.fillStyle = 'rgba(46,16,101,.97)'; X.fillRect(0, 0, 1920, 1080);
    // question
    X.fillStyle = '#fff'; X.shadowColor = 'rgba(0,0,0,.35)'; X.shadowBlur = 18; X.beginPath(); X.roundRect(160, 60, 1600, 150, 18); X.fill(); X.shadowBlur = 0;
    X.fillStyle = '#222'; X.font = '800 64px "Segoe UI", Arial, sans-serif'; X.textAlign = 'center'; X.textBaseline = 'middle'; X.fillText(f.q, 960, 137);
    // countdown circle
    const left = Math.max(0, Math.ceil((f.cd || f.dur - 1) - el));
    X.fillStyle = '#864CBF'; X.beginPath(); X.arc(260, 420, 105, 0, Math.PI * 2); X.fill();
    X.fillStyle = '#fff'; X.font = '900 110px "Segoe UI", Arial, sans-serif'; X.fillText(left ? String(left) : '0', 260, 428);
    X.font = '700 30px "Segoe UI", Arial, sans-serif'; X.fillText(left ? 'seconds' : 'time!', 260, 560);
    // answers 2×2; after the countdown the right one stays lit with a ✓, the rest fade
    const cdEnd = f.cd || f.dur - 1, rev = f.answer != null && el >= cdEnd, rv = rev ? ease((el - cdEnd) / 0.35) : 0;
    if (rev && frozen && frozen.f === f && !frozen.revealed) { frozen.revealed = true; stopSfx(); playSfx(f.revealSfx || 'correct.mp3', -2, 0); }
    const W = 840, H = 170, G = 20, x0 = 960 - W - G / 2, y0 = 640;
    f.opts.forEach((o, i) => {
      const [col, kind] = QUIZ[i], x = x0 + (i % 2) * (W + G), y = y0 + Math.floor(i / 2) * (H + G);
      const right = rev && i === f.answer;
      const s = pop((el - 0.15 - i * 0.08) / 0.35) * (right ? 1 + 0.06 * rv : 1); if (s <= 0) return;
      X.save(); X.translate(x + W / 2, y + H / 2); X.scale(s, s); X.translate(-(x + W / 2), -(y + H / 2));
      if (rev && !right) X.globalAlpha *= 1 - 0.75 * rv;
      X.fillStyle = 'rgba(0,0,0,.25)'; X.beginPath(); X.roundRect(x, y + 6, W, H, 10); X.fill();
      X.fillStyle = col; X.beginPath(); X.roundRect(x, y, W, H, 10); X.fill();
      shape(kind, x + 70, y + H / 2, 34);
      X.fillStyle = '#fff'; X.font = '800 52px "Segoe UI", Arial, sans-serif'; X.textAlign = 'left'; X.fillText(o, x + 140, y + H / 2 + 2);
      if (right) {   // white ring + check mark
        X.globalAlpha *= rv; X.strokeStyle = '#fff'; X.lineWidth = 8; X.beginPath(); X.roundRect(x - 6, y - 6, W + 12, H + 12, 14); X.stroke();
        X.lineWidth = 16; X.lineCap = 'round'; X.lineJoin = 'round'; X.beginPath();
        X.moveTo(x + W - 120, y + H / 2); X.lineTo(x + W - 85, y + H / 2 + 35); X.lineTo(x + W - 30, y + H / 2 - 40); X.stroke();
      }
      X.restore();
    });
    X.restore();
  }
  function draw(T) {
    if (!CFG || $('raw').checked) return;
    tick(T); applySlow(T);
    // black and white: { type: 'bw', a, b } — the whole picture (host cam and tags too) loses its colour
    if (FXL().some(f => f.type === 'bw' && f.a <= T && T < f.b)) { X.save(); X.filter = 'grayscale(1) contrast(1.1)'; X.drawImage(X.canvas, 0, 0); X.restore(); }
    let f = frozen && frozen.f, el = 0;
    if (frozen) el = elapsed();
    else if (parkOk()) { f = parked.f; el = parked.el; }
    else if (V.paused) { f = stops().find(s => Math.abs(T - s.t) < 0.05); el = f ? Math.min(1.2, f.dur / 2) : 0; }   // parked on it: show it
    if (!f) return;
    if (f.type === 'freeze' && f.arrow) drawArrow(f, el, T);
    if (f.type === 'quiz') drawQuiz(f, el);
  }
  window.FX = { draw, frozen: () => !!frozen, hold, park, pausePos, resume, step, unpark: () => { parked = null; }, shift: () => shiftNode && shiftNode.parameters.get('ratio').value };
})();
