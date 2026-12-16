// Show intro for the board: title fly-through, tile wave, logo slams, one card per player, then the lineup.
// Runs live on the 1920x1080 stage. One clock (performance.now) drives every frame; the music, if there is any, follows it.
// With no music file the intro still plays and ends on its own timers.
// Timing must match server.js introDur() and scripts/mix-intro.py: cards start at 13.2 s, D = 2.6 s each, lineup, end = lineup + 4.6.
'use strict';
window.Intro = (() => {
  const D = 2.6, CARD0 = 13.2;   // seconds per player card
  const lineupAt = n => CARD0 + 0.1 + n * D;
  const total = n => lineupAt(n) + 4.6;

  const css = `
  #intro { position: absolute; inset: 0; z-index: 8; overflow: hidden; }
  #intro .ibg { background: var(--bg-image, none) center / cover no-repeat, radial-gradient(ellipse 70% 45% at 50% -8%, var(--gold-soft), transparent 70%), linear-gradient(180deg, var(--bg) 0%, var(--bg2) 100%); }
  #intro .ia { position: absolute; left: 50%; top: 50%; will-change: transform, opacity; }
  #intro .full { position: absolute; inset: 0; }
  #intro .black { background: #000; }
  #intro .lamp { background: radial-gradient(ellipse 34% 46% at 50% 12%, var(--gold-glow), transparent 70%); }
  #intro .persp { position: absolute; inset: 0; perspective: 800px; perspective-origin: 50% 50%; }
  #intro .fly { font-family: var(--display); font-weight: 900; font-size: 520px; line-height: 1; color: var(--gold); text-shadow: 0 14px 0 var(--gold-deep), 0 0 60px var(--gold-glow); }
  #intro .streak { width: 520px; height: 6px; border-radius: 3px; background: linear-gradient(90deg, transparent, var(--gold)); }
  #intro .itile { width: 250px; height: 140px; display: flex; align-items: center; justify-content: center; font-size: 64px; }
  #intro .iglint { width: 180px; height: 1700px; background: linear-gradient(90deg, transparent, rgba(255,255,255,.55), transparent); }
  #intro .kicker { white-space: nowrap; font-family: var(--mono); font-weight: 700; font-size: 34px; letter-spacing: .28em; color: var(--cream); padding: 18px 40px; border: 3px solid var(--gold); border-radius: 12px; background: color-mix(in srgb, var(--deep) 78%, transparent); box-shadow: 0 0 40px var(--gold-soft); }
  #intro .kicker b { color: var(--gold); }
  #intro .logoA { white-space: nowrap; font-family: var(--display); font-weight: 900; font-size: 330px; line-height: .9; color: var(--gold); text-shadow: 0 12px 0 var(--gold-deep), 0 0 70px var(--gold-glow); }
  #intro .logoB { white-space: nowrap; font-family: var(--display); font-weight: 800; font-size: 150px; line-height: 1; color: var(--cream); letter-spacing: .04em; text-shadow: 0 6px 0 rgba(0,0,0,.4); }
  #intro .iplate { white-space: nowrap; padding: 16px 44px; border: 4px solid var(--gold); border-radius: 12px; font-family: var(--mono); font-weight: 700; letter-spacing: .3em; font-size: 40px; color: var(--gold); background: color-mix(in srgb, var(--deep) 75%, transparent); }
  #intro .iflash { background: radial-gradient(circle at 50% 45%, rgba(255,255,255,.95), rgba(255,240,200,.35) 40%, transparent 72%); }
  #intro .ilabel { white-space: nowrap; font-family: var(--mono); font-weight: 700; letter-spacing: .3em; font-size: 30px; color: var(--sky); }
  #intro .icard { width: 1500px; height: 540px; border-width: 4px; border-radius: 34px; padding: 64px 90px; display: flex; flex-direction: column; justify-content: center; gap: 34px; }
  #intro .icard .nm { font-family: var(--display); font-weight: 900; line-height: .95; color: var(--gold); text-shadow: 0 10px 0 var(--gold-deep), 0 0 60px var(--gold-glow); white-space: nowrap; }
  #intro .icard .tags { display: flex; gap: 24px; }
  #intro .icard .tags span { font-family: var(--mono); font-weight: 700; font-size: 36px; padding: 12px 26px; border-radius: 999px; background: var(--gold); color: var(--on-gold); }
  #intro .icard .tags span.ping { background: color-mix(in srgb, var(--deep) 70%, transparent); color: var(--mint); border: 2px solid var(--mint); }
  #intro .icard .tags span.ping.bad { color: #fff; background: var(--coral); border-color: var(--coral); }
  #intro .icard .tl { font-family: var(--display); font-weight: 800; font-size: 58px; line-height: 1.15; color: var(--cream); }
  #intro .icard .cnt { position: absolute; right: 50px; top: 40px; font-family: var(--mono); font-weight: 700; font-size: 28px; color: var(--muted); letter-spacing: .2em; }
  #intro .ihold { position: absolute; inset: 0; display: none; pointer-events: none; overflow: hidden; }
  #intro.holding .ihold { display: block; }
  #intro .iglow { position: absolute; left: 50%; top: 50%; width: 1500px; height: 900px; margin: -450px 0 0 -750px; background: radial-gradient(ellipse 50% 50% at 50% 50%, color-mix(in srgb, var(--gold) 22%, transparent), transparent 70%); animation: ibreathe 2.6s ease-in-out infinite; }
  #intro .isweep { position: absolute; left: 50%; top: -300px; width: 160px; height: 1700px; background: linear-gradient(90deg, transparent, rgba(255,255,255,.45), transparent); animation: isweep 4.5s ease-in-out infinite; }
  @keyframes ibreathe { 50% { opacity: .35; } }
  @keyframes isweep { 0% { transform: translateX(-1300px) rotate(22deg); } 30%, 100% { transform: translateX(1300px) rotate(22deg); } }
  #intro .ipod { width: 250px; height: 280px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 0 12px; text-align: center; }
  #intro .ipod b { font-family: var(--display); font-weight: 900; color: var(--cream); white-space: nowrap; }
  #intro .ipod i { font-style: normal; font-family: var(--mono); font-weight: 700; font-size: 20px; color: var(--sky); letter-spacing: .1em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  #intro .ipod .sc { font-family: var(--display); font-weight: 900; font-size: 50px; color: var(--gold); text-shadow: 0 0 20px var(--gold-glow); }`;

  // ---------- tiny keyframe engine ----------
  const E = { lin: k => k, out: k => 1 - (1 - k) ** 3, in: k => k * k * k, io: k => k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2,
    back: k => { const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; } };
  const DEF = { x: 0, y: 0, z: 0, s: 1, r: 0, rx: 0, o: 1 };
  let items = [];   // {el, tr: {prop: [tracks sorted]}, last}
  function el(parent, cls, html, base) {
    const e = document.createElement('div'); e.className = cls; if (html != null) e.innerHTML = html; parent.appendChild(e);
    const it = { el: e, tr: {}, base: { ...DEF, ...(base || {}) }, last: '' }; items.push(it); return it;
  }
  function A(it, t0, t1, props, ease = 'out') {   // props: {x: [from, to], ...}
    for (const [p, [a, b]] of Object.entries(props)) (it.tr[p] = it.tr[p] || []).push({ t0, t1, a, b, e: E[ease] });
    return it;
  }
  function shake(it, t, amp) {
    const xs = [amp, -amp * .8, amp * .6, -amp * .4, amp * .2, 0], ys = [-amp * .5, amp * .6, -amp * .3, amp * .2, -amp * .1, 0];
    let px = 0, py = 0; xs.forEach((x, i) => { A(it, t + i * .04, t + (i + 1) * .04, { x: [px, x], y: [py, ys[i]] }, 'lin'); px = x; py = ys[i]; });
  }
  function valueAt(it, p, t) {
    const ts = it.tr[p]; if (!ts) return it.base[p];
    let cur = null; for (const k of ts) { if (k.t0 <= t) cur = k; else break; }
    if (!cur) return ts[0].a;
    const k = cur.t1 > cur.t0 ? Math.min(1, (t - cur.t0) / (cur.t1 - cur.t0)) : 1;
    return cur.a + (cur.b - cur.a) * cur.e(k);
  }
  function draw(t) {
    for (const it of items) {
      const v = {}; for (const p in DEF) v[p] = valueAt(it, p, t);
      const s = `${v.o.toFixed(3)}|${v.x.toFixed(1)}|${v.y.toFixed(1)}|${v.z.toFixed(1)}|${v.s.toFixed(4)}|${v.r.toFixed(2)}|${v.rx.toFixed(2)}`;
      if (s === it.last) continue; it.last = s;
      const centered = it.el.classList.contains('ia');
      it.el.style.opacity = v.o; it.el.style.visibility = v.o <= 0.001 ? 'hidden' : 'visible';
      it.el.style.transform = `${centered ? 'translate(-50%,-50%) ' : ''}translate3d(${v.x}px,${v.y}px,${v.z}px) rotateX(${v.rx}deg) rotate(${v.r}deg) scale(${v.s})`;
    }
  }

  // ---------- roast lines (text lives in public/lang/*.json: roast.*) ----------
  // Who gets what: 1) "tagline" from players.json; 2) the HIGHEST ping of the night gets the internet joke;
  // 3) someone whose local time is 00-05 gets the sleep joke; 4) the rest get pool lines, never repeated.
  // Gendered lines use "gender": "m"/"f" from players.json; players without it only get neutral lines. Teams get plural lines.
  function taglines(players, teams) {
    const out = {}, used = new Set();
    const NEUTRAL = QS.list('roast.neutral'), GENDERED = QS.list('roast.gendered'), TEAM = QS.list('roast.team');
    for (const p of players) if (p.tagline) out[p.id] = p.tagline;
    const pinged = players.filter(p => p.rtt != null && !out[p.id]);
    if (pinged.length && QS.t('roast.ping') !== 'roast.ping') { const worst = pinged.reduce((a, b) => b.rtt > a.rtt ? b : a); out[worst.id] = QS.t('roast.ping'); }
    const night = players.find(p => !out[p.id] && p.tz && (hh => hh >= 0 && hh < 5)(QS.localHour(p.tz)));
    if (night) out[night.id] = QS.t(teams ? 'roast.nightTeam' : 'roast.night');
    if (teams) { let k = 0; for (const p of players) if (!out[p.id]) out[p.id] = TEAM.length ? TEAM[k++ % TEAM.length] : ''; return out; }
    for (const p of players) {
      if (out[p.id]) continue;
      const g = p.gender === 'f' ? 1 : p.gender === 'm' ? 0 : -1, cands = [];
      for (let i = 0; i < Math.max(NEUTRAL.length, GENDERED.length); i++) {
        if (g >= 0 && GENDERED[i]) cands.push(['g' + i, GENDERED[i][g] || GENDERED[i][0]]);
        if (NEUTRAL[i]) cands.push(['n' + i, NEUTRAL[i]]);
      }
      if (!cands.length) { out[p.id] = ''; continue; }
      const c = cands.find(([k]) => !used.has(k)) || cands[0]; used.add(c[0]); out[p.id] = c[1];
    }
    return out;
  }

  // ---------- build the whole timeline ----------
  function build(root, show, players) {
    items = []; root.innerHTML = '';
    const n = players.length, L = lineupAt(n), END = total(n), esc = QS.esc, TL = taglines(players, !!show.teams);
    const ddIcon = (show.dailyDouble && show.dailyDouble.icon) || '★';
    const bg = el(root, 'full ibg'); A(bg, END - .6, END, { o: [1, 0] }, 'lin');   // whole overlay fades out at the end
    const W = bg.el;   // everything lives inside W so one fade ends it

    // 0-3.2 black, lamp, fly-through letters
    const black = el(W, 'full black'); A(black, 2.7, 3.25, { o: [1, 0] }, 'io');
    const lamp = el(W, 'full lamp'); A(lamp, 0.2, 1.4, { o: [0, 1] }, 'io');
    const persp = el(W, 'persp');
    const chars = [...(show.full || 'SHOW').replace(/\s+/g, '')].slice(0, 4);
    chars.forEach((c, i) => {
      const t0 = 0.4 + i * 0.66, side = i % 2 ? 1 : -1;
      const f = el(persp.el, 'ia fly', esc(c));
      A(f, t0, t0 + 1.7, { z: [-1300, 740], x: [side * 160, side * 620], y: [i % 3 === 1 ? -120 : 90, i % 3 === 1 ? -330 : 260] }, 'io');
      A(f, t0, t0 + .35, { o: [0, 1] }, 'lin'); A(f, t0 + 1.45, t0 + 1.7, { o: [1, 0] }, 'lin');
    });
    for (let i = 0; i < 10; i++) {   // speed streaks flying out from the centre
      const ang = i * 36 + 12, t0 = 0.5 + (i % 5) * .5;
      const st = el(W, 'ia streak', null, { r: ang });
      const rad = Math.PI * ang / 180, d0 = 160, d1 = 1300;
      A(st, t0, t0 + .7, { x: [Math.cos(rad) * d0, Math.cos(rad) * d1], y: [Math.sin(rad) * d0, Math.sin(rad) * d1], s: [.3, 1.4] }, 'in');
      A(st, t0, t0 + .15, { o: [0, .9] }, 'lin'); A(st, t0 + .55, t0 + .7, { o: [.9, 0] }, 'lin');
      if (t0 + 1.3 < 3) { A(st, t0 + 1.3, t0 + 2, { x: [Math.cos(rad) * d0, Math.cos(rad) * d1], y: [Math.sin(rad) * d0, Math.sin(rad) * d1] }, 'in'); A(st, t0 + 1.3, t0 + 1.45, { o: [0, .9] }, 'lin'); A(st, t0 + 1.85, t0 + 2, { o: [.9, 0] }, 'lin'); }
    }

    // 3.2 tile wave, slow push, kicker line, dim at 7.4
    const tg = el(W, 'full persp'); A(tg, 3.2, 7.4, { s: [.92, 1.02] }, 'lin'); A(tg, 7.4, 8.3, { s: [1.02, .86], o: [1, .22] }, 'io'); A(tg, 12.6, 13.1, { o: [.22, .08] }, 'lin');
    const vals = [[100, 200, 300, 400, 500, 300], [200, 400, 600, 800, 1000, 600], [500, 100, 300, ddIcon, 400, 200]];
    vals.forEach((row, r) => row.forEach((val, c) => {
      const t0 = 3.2 + (c + r) * 0.07;
      const tl = el(tg.el, 'ia itile lit', `<span class="value-text">${esc(val)}</span>`, { x: (c - 2.5) * 284, y: (r - 1) * 172 - 20 });
      A(tl, t0, t0 + .5, { rx: [-100, 0], o: [0, 1] }, 'back');
    }));
    const g1 = el(W, 'ia iglint', null, { r: 22 }); A(g1, 4.35, 5.1, { x: [-1300, 1300], o: [.9, .9] }, 'io'); A(g1, 5.1, 5.11, { o: [.9, 0] }, 'lin');
    const countWord = QS.t(show.teams ? 'intro.teams' : 'intro.players', { n });
    const kp = QS.t('intro.kicker', { count: '\u0000' }).split('\u0000');
    const kick = el(W, 'ia kicker', `${esc(kp[0])}<b>${esc(countWord)}</b>${esc(kp[1] || '')}`, { y: 380 });
    A(kick, 5.0, 5.4, { o: [0, 1], y: [430, 380] }, 'out'); A(kick, 7.3, 7.7, { o: [1, 0] }, 'lin');

    // 8.6 / 9.6 / 10.4 / 10.9 logo slams (the music's stop-time hits)
    const shaker = el(W, 'full');
    const logo = el(shaker.el, 'full');
    A(logo, 12.6, 13.15, { y: [0, -372], s: [1, .42] }, 'io');
    const idle = document.createElement('div'); idle.className = 'ihold'; idle.innerHTML = '<i class="iglow"></i><i class="isweep"></i>'; logo.el.appendChild(idle);
    const la = el(logo.el, 'ia logoA', esc(show.logo || ''), { y: -120 });
    A(la, 8.44, 8.6, { s: [3.6, .93], o: [0, 1] }, 'in'); A(la, 8.6, 8.85, { s: [.93, 1] }, 'out');
    const lb = el(logo.el, 'ia logoB', esc(show.logo2 || ''), { y: 120 });
    A(lb, 9.44, 9.6, { s: [3.2, .93], o: [0, 1] }, 'in'); A(lb, 9.6, 9.85, { s: [.93, 1] }, 'out');
    const d = new Date(), date = String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0');
    const pl = el(logo.el, 'ia iplate', esc(QS.t('intro.episode', { date })), { y: 285 });
    A(pl, 10.28, 10.42, { s: [1.7, 1], r: [-5, 0], o: [0, 1] }, 'in');
    shake(shaker, 8.6, 18); shake(shaker, 9.6, 18); shake(shaker, 10.4, 8); shake(shaker, 10.9, 30);
    const g2 = el(logo.el, 'ia iglint', null, { r: 22 }); A(g2, 10.9, 11.55, { x: [-1100, 1100], o: [1, 1] }, 'io'); A(g2, 11.55, 11.56, { o: [1, 0] }, 'lin');
    const fl = el(W, 'full iflash'); A(fl, 10.88, 10.93, { o: [0, 1] }, 'lin'); A(fl, 10.93, 11.6, { o: [1, 0] }, 'out');
    A(fl, 0, 0.01, { o: [0, 0] }, 'lin');

    // 12.9 "tonight's players", one card per player
    const lab = el(W, 'ia ilabel', esc(QS.t('intro.playingToday')), { y: -205 });
    A(lab, 12.9, 13.2, { o: [0, 1], y: [-185, -205] }, 'out');
    A(lab, L - .2, L + .2, { o: [1, 0] }, 'lin');
    players.forEach((p, i) => {
      const T = CARD0 + i * D, nm = p.name || '';
      const size = Math.min(220, Math.floor(1320 / (Math.max(1, nm.length) * .82)));
      const tm = p.tz ? QS.localTime(p.tz) : '';
      const where = [p.city, tm].filter(Boolean).join(' · ');
      const ping = p.rtt != null ? `<span class="ping ${p.rtt > 250 ? 'bad' : ''}">${esc(QS.t('intro.ping', { n: Math.round(p.rtt) }))}</span>` : '';
      const c = el(W, 'ia icard lit', `<div class="cnt">${i + 1} / ${n}</div><div class="nm" style="font-size:${size}px">${esc(nm)}</div>
        ${where || ping ? `<div class="tags">${where ? `<span>${esc(where)}</span>` : ''}${ping}</div>` : ''}${TL[p.id] ? `<div class="tl">«${esc(TL[p.id])}»</div>` : ''}`, { y: 150 });
      A(c, T - .24, T, { x: [1500, 0], r: [9, -2], s: [.9, 1], o: [1, 1] }, 'out');
      A(c, T + D - .32, T + D - .06, { x: [0, -1600], r: [-2, -9] }, 'in');
      A(c, 0, 0.01, { o: [0, 0] }, 'lin'); A(c, T - .24, T - .23, { o: [0, 1] }, 'lin'); A(c, T + D - .06, T + D - .05, { o: [1, 0] }, 'lin');
    });

    // lineup: podium row under the small logo; any number of players fits the 1856 px row
    const GAP = n > 8 ? 10 : n > 6 ? 16 : 24, PW = Math.min(250, Math.floor((1856 - GAP * (n - 1)) / n)), w = n * PW + (n - 1) * GAP;
    players.forEach((p, i) => {
      const nm = p.name || '', fs = Math.max(14, Math.min(40, Math.floor((PW - 24) / (Math.max(1, nm.length) * .78))));
      const info = p.city || (p.rtt != null ? QS.t('intro.pingShort', { n: Math.round(p.rtt) }) : '');
      const pod = el(W, 'ia ipod lit', `<b style="font-size:${fs}px">${esc(nm)}</b>${info ? `<i>${esc(info)}</i>` : ''}<span class="sc">0</span>`, { x: -w / 2 + PW / 2 + i * (PW + GAP), y: 110 }); pod.el.style.width = PW + 'px';
      const t0 = L + i * .08;
      A(pod, t0, t0 + .5, { y: [520, 110], o: [0, 1], s: [.8, 1] }, 'back');
    });
    const go = el(W, 'ia ilabel', esc(QS.t('intro.starting')), { y: 330 }); A(go, L + .8, L + 1.2, { o: [0, 1], y: [350, 330] }, 'out');
    // tidy: order tracks by start time
    for (const it of items) for (const p in it.tr) it.tr[p].sort((a, b) => a.t0 - b.t0);
    return END;
  }

  // ---------- playback (the timeline is the clock; music follows it when there is some) ----------
  let root = null, audio = null, perf0 = 0, raf = 0, END = 0, key = null, paused = false, tFix = 0, hold = null, tail = null, SND = [];
  const raw = () => paused ? tFix : (performance.now() - perf0) / 1000;
  const now = () => hold != null ? Math.min(raw(), hold) : raw();
  function frame() {
    raf = requestAnimationFrame(frame);
    const r = raw();
    if (audio && !audio.paused && !audio.seeking && !paused && audio.currentTime > 0 && (hold == null || r < hold - .4)) { const drift = audio.currentTime - r; if (Math.abs(drift) > 2) { try { audio.currentTime = r; } catch {} } else if (Math.abs(drift) > 0.05) perf0 -= drift * 1000; }
    // the cheer would stop dead at the hold: a separate cheer tail (optional file) crossfades in and dies away naturally (~3 s)
    if (hold != null && audio && !audio.paused && !tail && r >= hold - .35 && audio.currentTime > hold - 1.5 && audio.currentTime < hold + .5 && SND.includes('sfx/intro-cheer-tail')) { tail = new Audio('/media/sfx/intro-cheer-tail.mp3'); tail.play().catch(() => {}); }
    if (hold != null && audio && !audio.paused && r >= hold - .35) audio.volume = Math.max(0, Math.min(1, (hold - r) / .35));   // fade the tail into the hold
    if (hold != null && audio && r >= hold && !audio.paused) audio.pause();
    root.classList.toggle('holding', hold != null && r >= hold);
    const t = now(); draw(t);
    if (t >= END && !paused) stop();
  }
  // sounds = names of the files that exist (server view). Music: music/intro-<players>.mp3, else music/theme.mp3, else silence.
  function start(stage, { show, players, sounds = [], offset = 0, sound = true, id = null, pause = false, holdAt = null }) {
    stop();
    if (!document.getElementById('introCss')) { const s = document.createElement('style'); s.id = 'introCss'; s.textContent = css; document.head.appendChild(s); }
    root = document.createElement('div'); root.id = 'intro'; stage.appendChild(root);
    SND = sounds || [];
    END = build(root, show, players); key = id; paused = pause; tFix = offset; hold = holdAt; tail = null;
    if (offset >= END) { stop(); return; }
    perf0 = performance.now() - offset * 1000; draw(Math.max(0, offset));
    const file = SND.includes('music/intro-' + players.length) ? 'music/intro-' + players.length : SND.includes('music/theme') ? 'music/theme' : null;
    if (sound && !pause && file) {
      const a = new Audio('/media/' + file + '.mp3');
      a.preload = 'auto'; audio = a;
      a.addEventListener('error', () => { if (audio === a) audio = null; });   // unreadable file: carry on silently
      // start the music exactly when the timeline reaches 0 (the server schedules the intro ~0.4 s ahead)
      // part 2 / late join: seek only once the file's metadata is in (setting currentTime earlier is ignored)
      const go = () => { if (audio !== a) return; const to = Math.max(0, now()); if (to < .05) return void a.play().catch(() => {});
        a.addEventListener('seeked', () => { if (audio === a) a.play().catch(() => {}); }, { once: true }); try { a.currentTime = to; } catch { a.play().catch(() => {}); } };
      setTimeout(() => { if (audio !== a) return; if (a.readyState >= 1) go(); else a.addEventListener('loadedmetadata', go, { once: true }); }, Math.max(0, -offset * 1000));
    }
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    if (audio) { const a = audio; audio = null; let v = a.volume; const t = setInterval(() => { v -= .1; if (v <= 0) { a.pause(); clearInterval(t); } else a.volume = v; }, 30); }
    if (root) { root.remove(); root = null; } items = []; key = null;
  }
  return { start, stop, total, HOLD: 12.6, active: () => !!root, key: () => key, _draw: t => draw(t) };   // _draw: for timing tests
})();
