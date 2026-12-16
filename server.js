// quiz-show-kit: game server (no dependencies, Node 18+)
// Run: node server.js [game-folder]     e.g.  node server.js games/sample
// Env: PORT (default 3000), PUBLIC_URL (address printed in the links), GAME_DIR (same as the folder argument)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadGame } = require('./lib/game');
const themes = require('./lib/theme');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

// ---------- game folder ----------
const gameArg = process.argv[2] || process.env.GAME_DIR || 'games/sample';
let gameDir = path.resolve(process.cwd(), gameArg);
if (!fs.existsSync(gameDir) && fs.existsSync(path.resolve(ROOT, gameArg))) gameDir = path.resolve(ROOT, gameArg);
const G = loadGame(gameDir);
if (G.errors.length) {
  console.error(`\nCannot start "${gameArg}":`);
  for (const e of G.errors) console.error('  - ' + e);
  console.error('\nFix these (run "npm run validate -- ' + gameArg + '" for the full list) and start again.\n');
  process.exit(1);
}
const { Q, PLAYERS, SHOW } = G;
const GAME = G.dir;
const STATE_FILE = path.join(GAME, 'state.json');
const TOKENS_FILE = path.join(GAME, 'tokens.json');
const STR = G.langStrings;
const FINAL = Q.final || null;
const TM = SHOW.timings, RULES = SHOW.rules;
const BUZZ_WINDOW_MS = TM.buzzWindowMs;   // collect buzzes this long after the first one arrives (lag headroom)
const FINAL_SECONDS = TM.finalSeconds;

const fmtStr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));
const T = (key, v) => fmtStr(STR[key] != null ? STR[key] : key, v);   // server-side messages in the show language

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
SHOW.winnerLine = fmtStr(SHOW.winnerLine || T('winner.line'), { group: SHOW.group });

// what the pages may know about the show
const PUBLIC_SHOW = {
  logo: SHOW.logo, logo2: SHOW.logo2, full: SHOW.full, group: SHOW.group, winnerLine: SHOW.winnerLine,
  teams: !!SHOW.teams, playersPickNames: !!SHOW.playersPickNames, lateJoin: !!SHOW.lateJoin, intro: !!SHOW.intro,
  dailyDouble: SHOW.dailyDouble, finalSeconds: FINAL_SECONDS, hasFinal: !!FINAL,
  finalCloseRatio: RULES.finalCloseRatio, finalDebtBonus: RULES.finalDebtBonus,
};

// ---------- tokens (stable across restarts) ----------
let TOKENS = readJSON(TOKENS_FILE, null);
if (!TOKENS) TOKENS = { host: crypto.randomBytes(6).toString('hex'), board: crypto.randomBytes(6).toString('hex'), players: {} };
if (!TOKENS.players) TOKENS.players = {};
for (const p of PLAYERS) if (!TOKENS.players[p.id]) TOKENS.players[p.id] = crypto.randomBytes(4).toString('hex');
fs.writeFileSync(TOKENS_FILE, JSON.stringify(TOKENS, null, 2));

// ---------- sounds that actually exist (the pages stay silent for the rest) ----------
let soundCache = { at: 0, list: [] };
function sounds() {
  if (Date.now() - soundCache.at < 4000) return soundCache.list;
  const list = [];
  for (const dir of ['sfx', 'music', 'buzz']) {
    try { for (const f of fs.readdirSync(path.join(ROOT, 'media', dir))) if (/\.mp3$/i.test(f)) list.push(dir + '/' + f.replace(/\.[^.]+$/, '')); } catch {}
  }
  soundCache = { at: Date.now(), list };
  return list;
}

// ---------- state ----------
const settingsFromConfig = () => ({ wps: TM.wordsPerSecond, tick: false, noBuzzSec: TM.noBuzzTimeoutSec, answerLimitSec: TM.answerLimitSec });
const fresh = () => ({
  phase: 'lobby',            // lobby|board|clue|answering|reveal|dd-intro|dd-clue|dd-reveal|final-intro|final-question|final-reveal|winner
  round: 0,
  played: {},                // "r-c-v": true
  scores: Object.fromEntries(PLAYERS.map(p => [p.id, 0])),
  control: null,
  clue: null,
  result: null,
  dd: null,                  // daily double: {player, max, wager}
  final: { wagers: {}, answers: {}, answer: FINAL ? FINAL.answer : null, step: 0, order: [], results: null, endsAt: null },
  fx: [], fxSeq: 0,
  music: null,
  settings: settingsFromConfig(),
  names: {},                 // names players typed themselves (only when show.playersPickNames)
  active: [],                // who is in the game (when show.playersFlexible; otherwise everyone plays)
  intro: null,               // {at, dur, n, hold, part2At}: show intro playing on the board (overlay, does not change phase)
  rev: 0,
});
let S = readJSON(STATE_FILE, null) || fresh();
if (['clue', 'answering'].includes(S.phase)) { S.phase = 'board'; S.clue = null; }   // never resume mid-clue after a crash
if (S.round > Q.rounds.length) S.round = 0;
{ // settings follow the show config; if the config changed since the save, the config wins, otherwise the host's live tweaks are kept
  const cfg = settingsFromConfig(), sig = JSON.stringify(cfg);
  S.settings = S.cfgSig === sig ? { ...cfg, ...(S.settings || {}) } : cfg; S.cfgSig = sig;
}
if (!S.names) S.names = {};
for (const p of PLAYERS) if (S.scores[p.id] == null) S.scores[p.id] = 0;   // a player added after the game was saved
if (!Array.isArray(S.active)) S.active = [];
if (!S.final) S.final = fresh().final;
S.intro = null;   // never resume an intro after a restart

let saveTimer = null;
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => fs.writeFile(STATE_FILE, JSON.stringify(S), () => {}), 200); };

const roundDef = () => Q.rounds[S.round - 1];
const topValue = r => Math.max(...r.values);
// playersFlexible: a player joins by opening their link in the lobby; the host can add / remove people
const FLEX = !!SHOW.playersFlexible;
const MIN_PLAYERS = 2;
const isIn = id => !FLEX || S.active.includes(id);
const inPlayers = () => PLAYERS.filter(p => isIn(p.id));
function join(id) { if (FLEX && !S.active.includes(id) && PLAYERS.some(p => p.id === id)) { S.active.push(id); S.active.sort((a, b) => PLAYERS.findIndex(p => p.id === a) - PLAYERS.findIndex(p => p.id === b)); return true; } return false; }
const pname = id => S.names[id] || (PLAYERS.find(p => p.id === id) || {}).name || id;
const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 16).toUpperCase();

function fx(...names) { for (const n of names) S.fx.push({ id: ++S.fxSeq, name: n }); S.fx = S.fx.slice(-12); }

// ---------- SSE clients ----------
const clients = new Set();   // {res, role, id}
const ping = {};             // playerId -> {rtt, seen}

function viewFor(c) {
  const v = {
    rev: S.rev, now: Date.now(), show: PUBLIC_SHOW, phase: S.phase, round: S.round, roundName: roundDef() ? roundDef().name : '',
    rounds: Q.rounds.map((r, i) => ({ n: i + 1, name: r.name, values: r.values })), hasFinal: !!FINAL,
    players: inPlayers().map(p => pview(p)),
    bench: c.role === 'host' && FLEX ? PLAYERS.filter(p => !isIn(p.id)).map(p => pview(p)) : [],
    self: c.role === 'player' ? { ...pview(PLAYERS.find(p => p.id === c.id) || { id: c.id }), in: isIn(c.id) } : null,
    flex: FLEX, minPlayers: MIN_PLAYERS, maxPlayers: PLAYERS.length,
    control: S.control, fx: S.fx, music: S.music, settings: S.settings, intro: S.intro, sounds: sounds(),
    board: null, clue: null, result: S.result, dd: null, final: null,
  };
  if (S.round) {
    const r = roundDef();
    v.board = { values: r.values, categories: r.categories.map((cat, ci) => ({ name: cat.name, hint: cat.hint, letters: cat.letters || null,
      tiles: r.values.map((val, vi) => ({ value: val, played: !!S.played[`${S.round}-${ci}-${vi}`], dd: c.role === 'host' ? !!cat.clues[vi].aura : undefined })) })) };
  }
  if (S.clue) {
    const k = S.clue, src = k.src, shown = ['reveal', 'dd-reveal'].includes(S.phase);
    v.clue = { id: k.id, seg: k.seg, cat: k.catName, value: k.value, type: src.type, words: k.words, startIndex: k.startIndex, instant: k.instant,
      image: src.image || null, letters: k.letters, locked: k.locked, winner: k.winner, frozenAt: k.frozenAt, dd: !!k.dd, hint: k.hint || null,
      queue: queueOf(k), answerEndsAt: k.answerEndsAt || null,
      answer: (c.role === 'host' || shown) ? src.answer : null,
      orig: shown ? (src.orig || null) : null,
      youtube: shown ? (src.youtube || null) : null,
      hostNote: c.role === 'host' ? (src.hostNote || null) : null,
      sender: (src.type === 'chat' && shown) ? src.answer : null };
  }
  if (S.explain && S.phase === 'board' && S.round) {
    const cat = roundDef().categories[S.explain.ci] || {}, ex = cat.example || {};
    v.explain = { ci: S.explain.ci, step: S.explain.step, name: cat.name, hint: cat.hint || '', about: cat.about || '', q: ex.q || '', a: (S.explain.step >= 1 || c.role === 'host') ? (ex.a || '') : null };
  }
  if (S.dd) {
    const a = S.dd;
    v.dd = { player: a.player, max: a.max, wagered: a.wager != null,
      wager: (c.role === 'host' || S.phase === 'dd-reveal' || (c.role === 'player' && c.id === a.player)) ? a.wager : null };
  }
  if (S.phase === 'winner') {
    const P = podiumPlaces(), shown = S.final.podium || 0;
    v.podium = { places: P, step: shown, top: ranking().slice(0, P).map((r, i) => ({ ...r, place: i + 1 })).filter(r => c.role === 'host' || r.place > P - shown) };
  }
  if (scoresHidden(c)) {
    v.players = v.players.map(p => ({ ...p, score: null }));
    if (v.self) v.self = { ...v.self, score: null };
    v.scoresHidden = true;
  }
  if (S.phase.startsWith('final') || S.phase === 'winner') {
    const f = S.final, intro = S.phase === 'final-intro';
    v.final = { category: FINAL ? FINAL.category : '', question: FINAL && !intro ? FINAL.question : null, image: FINAL && !intro ? FINAL.image || null : null, unit: FINAL ? FINAL.unit || '' : '',
      seconds: FINAL_SECONDS, endsAt: f.endsAt, step: f.step,
      wagered: Object.keys(f.wagers), answered: Object.keys(f.answers),
      myWager: c.role === 'player' ? f.wagers[c.id] : undefined, myAnswer: c.role === 'player' ? f.answers[c.id] : undefined,
      maxWager: c.role === 'player' ? finalCap(c.id) : undefined,
      answer: (c.role === 'host' || (S.phase === 'final-reveal' && f.step > f.order.length) || S.phase === 'winner') ? f.answer : null,
      wagers: c.role === 'host' ? f.wagers : null, answers: c.role === 'host' ? f.answers : null,
      revealed: S.phase === 'final-reveal' || S.phase === 'winner' ? f.order.slice(0, f.step).map(id => ({ id, ...f.results[id], ...(scoresHidden(c) ? { delta: null, wager: null } : {}), ...(c.role !== 'host' && S.phase === 'final-reveal' && f.step <= f.order.length ? { kind: null } : {}) })) : [],
      allResults: c.role === 'host' && f.results ? f.order.map(id => ({ id, ...f.results[id] })) : null };
  }
  if (c.role === 'host') v.links = links();
  return v;
}

function pview(p) { return { ...p, name: pname(p.id), named: !!S.names[p.id], score: S.scores[p.id], online: [...clients].some(x => x.role === 'player' && x.id === p.id), rtt: ping[p.id] ? ping[p.id].rtt : null }; }

function broadcast() {
  S.rev++; save();
  for (const c of clients) send(c);
}
function send(c) { try { c.res.write(`event: state\ndata: ${JSON.stringify(viewFor(c))}\n\n`); } catch {} }

function links() {
  return { board: `${PUBLIC_URL}/board?key=${TOKENS.board}`, host: `${PUBLIC_URL}/host?key=${TOKENS.host}`,
    players: PLAYERS.map(p => ({ id: p.id, name: pname(p.id), url: `${PUBLIC_URL}/play?id=${p.id}&t=${TOKENS.players[p.id]}` })) };
}

// ---------- game logic ----------
let clueSeq = 0, buzzWin = null, clueTimer = null, finalTimer = null, introTimer = null, introRoundTimer = null;
// show intro timing: keep in sync with public/intro.js (cards start at 13.2 s, 2.6 s per player, then the lineup, then 4.6 s)
const introDur = n => 13.2 + n * 2.6 + 0.1 + 4.6;
const INTRO_HOLD = 12.6;   // part 1 (title) stops on the big logo here; the host presses "Players" for part 2 (player cards)
let introPlayedAt = 0;     // Round 1 skips the theme if the intro played in the last 3 minutes
function startRound(r) {
  S.explain = null;
  S.round = r; S.phase = 'board'; S.clue = null; S.result = null; S.dd = null;
  if (r === 1 && Date.now() - introPlayedAt < 180000) fx('board-fill'); else fx(r === 1 ? 'theme' : 'theme-sting', 'board-fill');
}
function stopIntro() { clearTimeout(introTimer); clearTimeout(introRoundTimer); S.intro = null; }

function startClue(ci, vi) {
  S.explain = null;
  const r = roundDef(), cat = r.categories[ci], src = cat.clues[vi], value = r.values[vi];
  S.played[`${S.round}-${ci}-${vi}`] = true;
  const instant = src.type !== 'text' && src.type !== 'chat';
  clueSeq = Math.max(clueSeq + 1, Date.now());
  S.clue = { id: clueSeq, seg: 0, ci, vi, catName: cat.name, value, src, words: src.text.split(/\s+/), startIndex: 0,
    instant, letters: cat.letters || null, locked: [], winner: null, frozenAt: null, buzzes: [], dd: !!src.aura, segAt: Date.now() };
  S.result = null;
  if (src.aura) {
    S.dd = { player: S.control, max: Math.max(S.scores[S.control] || 0, topValue(r)), wager: null };
    S.phase = 'dd-intro'; fx('dd-riser');
  } else {
    S.dd = null; S.phase = 'clue'; fx('ding');
    armTimeout();
  }
}

function armTimeout() {
  clearTimeout(clueTimer);
  const k = S.clue; if (!k) return;
  const remaining = k.instant ? 0 : Math.max(0, k.words.length - k.startIndex) / S.settings.wps;
  const ms = (remaining + (S.settings.noBuzzSec || TM.noBuzzTimeoutSec) + 1.2) * 1000;
  const id = k.id, seg = k.seg;
  clueTimer = setTimeout(() => { if (S.phase === 'clue' && S.clue && S.clue.id === id && S.clue.seg === seg) nobody(); }, ms);
}

// Hint: first letter of each word of the answer, the rest as blanks (or the clue's own "hint"). Halves the value and
// reopens buzzing with the full clue shown and a fresh buzz timer. Once per clue, only while waiting for a buzz.
function hintText(src) {
  if (src.hint) return src.hint;
  const a = String(src.answer || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
  return a.split(/\s+/).map(w => [...w].map((ch, i) => i === 0 || !/[\p{L}\d]/u.test(ch) ? ch : '•').join(' ')).join('   ');
}
function giveHint() {
  const k = S.clue;
  if (S.phase !== 'clue' || !k || k.hint || buzzWin || k.src.type === 'word') return T('err.noHint');
  k.hint = hintText(k.src); k.value = Math.round(k.value / 2);
  k.seg++; k.startIndex = k.words.length; k.winner = null; k.frozenAt = null; k.first = null; k.segAt = Date.now();
  armTimeout(); fx('ding');
}

function nobody() { clearTimeout(clueTimer); S.result = { kind: 'nobody' }; S.phase = 'reveal'; fx('timesup'); broadcast(); }

// Buzz order for the current segment: the answerer first, then everyone else by their own reaction time.
function queueOf(k) {
  const list = k.buzzes.filter(b => b.seg === k.seg).sort((a, b) => a.elapsed - b.elapsed);
  if (k.first) { const i = list.findIndex(b => b.pid === k.first); if (i > 0) list.unshift(list.splice(i, 1)[0]); }
  const t0 = list.length ? list[0].elapsed : 0;
  return list.map(b => ({ id: b.pid, elapsed: Math.round(b.elapsed), gap: Math.round(b.elapsed - t0), out: k.locked.includes(b.pid) }));
}

// Optional answer clock (answerLimitSec, 0 = off): when it runs out the board plays time's up; the host still judges.
let answerTimer = null;
function armAnswerClock(phase) {
  clearTimeout(answerTimer);
  const k = S.clue; if (!k) return;
  if (!S.settings.answerLimitSec) { k.answerEndsAt = null; return; }
  k.answerEndsAt = Date.now() + S.settings.answerLimitSec * 1000;
  const id = k.id, seg = k.seg, who = k.winner && k.winner.id;
  answerTimer = setTimeout(() => {
    if (S.phase === phase && S.clue && S.clue.id === id && S.clue.seg === seg && (S.clue.winner && S.clue.winner.id) === who) { fx('timesup'); broadcast(); }
  }, k.answerEndsAt - Date.now());
}

function setAnswerer(pid) {
  const k = S.clue;
  const b = k.buzzes.find(x => x.pid === pid && x.seg === k.seg);
  k.winner = { id: pid, elapsed: b ? Math.round(b.elapsed) : null, word: k.frozenAt };
  S.phase = 'answering';
  armAnswerClock('answering');
}

function onBuzz(pid, clueId, seg, elapsed) {
  const k = S.clue;
  if (!['clue', 'answering'].includes(S.phase) || !k || k.id !== clueId || k.seg !== seg) return 'late';
  if (k.locked.includes(pid) || k.buzzes.some(b => b.pid === pid && b.seg === seg)) return 'dup';
  if (!(elapsed >= 0 && elapsed < 600000)) return 'bad';
  k.buzzes.push({ pid, seg, elapsed });
  if (S.phase === 'clue') { if (!buzzWin) buzzWin = setTimeout(resolveBuzz, BUZZ_WINDOW_MS); }
  else broadcast();   // already answering: just join the queue
  return 'ok';
}

function resolveBuzz() {
  buzzWin = null;
  const k = S.clue; if (!k || S.phase !== 'clue') return;
  const cands = k.buzzes.filter(b => b.seg === k.seg && !k.locked.includes(b.pid)).sort((a, b) => a.elapsed - b.elapsed);
  if (!cands.length) return;
  const w = cands[0];
  // Freeze at the FURTHEST point anyone saw: the buzzer's own phone, or the board/other screens (which follow the server
  // clock and can be ahead of a laggy phone; they keep typing during the buzz window). The server clock now is >= what
  // any screen shows when the freeze reaches it, so nothing ever un-reveals.
  const phoneIdx = k.startIndex + Math.floor(w.elapsed / 1000 * S.settings.wps) + 1;
  const serverIdx = k.startIndex + Math.floor((Date.now() - (k.segAt || Date.now())) / 1000 * S.settings.wps) + 1;
  const idx = k.instant ? k.words.length : Math.min(k.words.length, Math.max(phoneIdx, serverIdx));
  k.frozenAt = idx; k.first = w.pid;
  clearTimeout(clueTimer);
  setAnswerer(w.pid); fx('buzz:' + w.pid);
  broadcast();
}

function judge(correct) {
  const k = S.clue; if (!k || S.phase !== 'answering') return;
  const pid = k.winner.id;
  clearTimeout(answerTimer); k.answerEndsAt = null;
  if (correct) {
    S.scores[pid] += k.value; S.control = pid;
    S.result = { kind: 'correct', id: pid, delta: k.value };
    S.phase = 'reveal'; fx('correct');
  } else {
    S.scores[pid] -= k.value; k.locked.push(pid);
    S.result = { kind: 'wrong', id: pid, delta: -k.value };
    fx('wrong');
    const next = queueOf(k).find(q => !q.out);
    const left = inPlayers().filter(p => !k.locked.includes(p.id));
    if (!left.length) { S.phase = 'reveal'; S.result = { kind: 'nobody', last: pid }; }
    else if (next) setAnswerer(next.id);   // next in the buzz queue answers straight away
    else {   // nobody else in line: keep revealing so others can steal
      k.seg++; k.startIndex = k.instant ? 0 : Math.min(k.words.length, k.frozenAt); k.winner = null; k.frozenAt = null; k.first = null; k.segAt = Date.now();
      S.phase = 'clue'; armTimeout();
    }
  }
  broadcast();
}

// ---------- final ----------
let podTimer = null;
const podiumPlaces = () => Math.min(3, inPlayers().length);
const ranking = () => inPlayers().map(p => ({ id: p.id, name: pname(p.id), score: S.scores[p.id] || 0 })).sort((a, b) => b.score - a.score);
// Scores stay secret from the Final question until the podium has shown 1st place (the host always sees them).
const scoresHidden = c => c.role !== 'host' && (['final-question', 'final-reveal'].includes(S.phase) || (S.phase === 'winner' && (S.final.podium || 0) < podiumPlaces()));
// Final wager cap: above 0 -> up to your score; 0 or below -> your debt + finalDebtBonus (default 200), so anyone can still overtake.
function finalCap(id) { const s = S.scores[id] || 0; return s > 0 ? s : -s + RULES.finalDebtBonus; }
function finalCompute() {
  const f = S.final, truth = Number(f.answer);
  const ids = inPlayers().map(p => p.id).filter(id => f.wagers[id] != null);
  const dist = {}; for (const id of ids) { const a = Number(f.answers[id]); dist[id] = Number.isFinite(a) && f.answers[id] !== '' ? Math.abs(a - truth) : Infinity; }
  const best = Math.min(...ids.map(id => dist[id]));
  f.results = {};
  for (const id of ids) {
    const w = Number(f.wagers[id]) || 0, d = dist[id];
    let kind, delta;
    if (d === best && d !== Infinity) { kind = 'closest'; delta = 2 * w; }
    else if (d !== Infinity && d <= Math.abs(truth) * RULES.finalCloseRatio) { kind = 'close'; delta = w; }
    else { kind = 'miss'; delta = -w; }
    f.results[id] = { answer: f.answers[id] ?? null, wager: w, kind, delta, dist: d === Infinity ? null : d };
  }
  f.order = ids.sort((a, b) => (dist[b] === Infinity ? 1e18 : dist[b]) - (dist[a] === Infinity ? 1e18 : dist[a]));   // farthest first
}
function toWinner() { S.clue = null; S.dd = null; S.phase = 'winner'; S.final.podium = 0; clearTimeout(podTimer); fx('whoosh'); }

// ---------- host actions ----------
const needPlayers = () => FLEX && S.active.length < MIN_PLAYERS ? T('err.needPlayers', { min: MIN_PLAYERS, now: S.active.length }) : null;
function hostAction(a) {
  switch (a.action) {
    case 'intro': { if (!SHOW.intro) return T('err.noIntro'); const e = needPlayers(); if (e) return e; stopIntro(); const n = inPlayers().length, dur = introDur(n);
      S.intro = { at: Date.now() + 400, dur, n, hold: INTRO_HOLD, part2At: null }; introPlayedAt = Date.now(); break; }
    case 'intro-continue': { if (!S.intro || S.intro.part2At) return T('err.noIntroWaiting');
      // pressed before the logo landed? part 1 still plays in full, then goes straight on without stopping
      S.intro.part2At = Math.max(Date.now() + 300, S.intro.at + INTRO_HOLD * 1000); introPlayedAt = Date.now();
      const left = S.intro.part2At - Date.now() + (S.intro.dur - INTRO_HOLD) * 1000, fromLobby = !S.round;
      // Round 1 opens UNDER the intro's last 0.8 s fade, so the fade reveals the board (not the lobby); then the intro is cleared
      if (fromLobby) introRoundTimer = setTimeout(() => { if (S.intro && !S.round) { startRound(1); broadcast(); } }, left - 800);
      introTimer = setTimeout(() => { S.intro = null; broadcast(); }, left + 200); break; }
    case 'intro-stop': stopIntro(); break;
    case 'start-round': { stopIntro(); const e = needPlayers(); if (e) return e; const r = Number(a.round); if (!(r >= 1 && r <= Q.rounds.length)) return T('err.noRound'); startRound(r); break; }
    // category explainer on the TV (board phase): tap a category = rules + example question, again = example answer, again = hide
    case 'explain': { if (S.phase !== 'board' || !S.round) return T('err.notOnBoard'); const ci = Number(a.ci);
      if (a.hide || (S.explain && S.explain.ci === ci && S.explain.step >= 1)) S.explain = null;
      else if (S.explain && S.explain.ci === ci) S.explain.step = 1;
      else S.explain = { ci, step: 0 }; break; }
    case 'set-control': S.control = a.id; break;
    case 'pick': { if (S.phase !== 'board' || !S.round) return T('err.notOnBoard'); const cat = roundDef().categories[a.ci], clue = cat && cat.clues[a.vi]; if (!clue) return T('err.noTile');
      if (!S.control && clue.aura) return T('err.whoPicks'); startClue(Number(a.ci), Number(a.vi)); break; }
    case 'correct': judge(true); return;
    case 'wrong': judge(false); return;
    case 'nobody': if (['clue', 'answering'].includes(S.phase)) { clearTimeout(clueTimer); clearTimeout(answerTimer); S.result = { kind: 'nobody' }; S.phase = 'reveal'; fx('timesup'); } break;
    case 'hint': { const e = giveHint(); if (e) return e; break; }
    case 'reveal-now': if (S.clue && S.phase !== 'reveal') { clearTimeout(clueTimer); clearTimeout(answerTimer); S.phase = 'reveal'; S.result = S.result || { kind: 'nobody' }; fx('timesup'); } break;
    case 'answerer': if (S.clue && ['clue', 'answering'].includes(S.phase) && !S.clue.locked.includes(a.id)) {
        clearTimeout(clueTimer); clearTimeout(buzzWin); buzzWin = null;
        if (S.clue.frozenAt == null) S.clue.frozenAt = S.clue.instant ? S.clue.words.length : Math.min(S.clue.words.length, S.clue.startIndex + Math.floor((Date.now() - (S.clue.segAt || Date.now())) / 1000 * S.settings.wps) + 1);
        setAnswerer(a.id);
      } break;
    case 'back': clearTimeout(clueTimer); clearTimeout(answerTimer); S.clue = null; S.result = null; S.dd = null; S.phase = S.round ? 'board' : 'lobby'; break;
    case 'unplay': delete S.played[`${S.round}-${a.ci}-${a.vi}`]; break;
    case 'adjust': S.scores[a.id] = (S.scores[a.id] || 0) + Number(a.delta || 0); break;
    case 'set-score': S.scores[a.id] = Number(a.score || 0); break;
    case 'rename': { const n = cleanName(a.name); if (n) S.names[a.id] = n; else delete S.names[a.id]; break; }
    case 'fx': fx(String(a.name || '').slice(0, 40)); break;
    case 'music': S.music = a.name || null; break;
    case 'settings': { const s = a.settings || {}; for (const k of ['wps', 'noBuzzSec', 'answerLimitSec']) if (s[k] != null && Number.isFinite(Number(s[k]))) S.settings[k] = Number(s[k]); if (s.tick != null) S.settings.tick = !!s.tick; break; }
    // daily double
    case 'dd-player': if (S.dd) { S.dd.player = a.id; S.dd.max = Math.max(S.scores[a.id] || 0, topValue(roundDef())); S.dd.wager = null; } break;
    case 'dd-wager': if (S.dd) S.dd.wager = Math.max(0, Math.min(S.dd.max, Number(a.wager) || 0)); break;
    case 'dd-show': if (S.phase === 'dd-intro' && S.dd && S.dd.wager != null) { S.phase = 'dd-clue'; S.clue.winner = { id: S.dd.player, elapsed: 0, word: S.clue.words.length }; armAnswerClock('dd-clue'); fx('whoosh'); } else return T('err.wagerFirst'); break;
    case 'dd-judge': if (S.phase === 'dd-clue') { clearTimeout(answerTimer); S.clue.answerEndsAt = null; const ok = !!a.correct, w = S.dd.wager; S.scores[S.dd.player] += ok ? w : -w; if (ok) S.control = S.dd.player; S.result = { kind: ok ? 'dd-win' : 'dd-loss', id: S.dd.player, delta: ok ? w : -w }; S.phase = 'dd-reveal'; fx(ok ? 'dd-gain' : 'dd-loss'); } break;
    // final
    case 'final-start': if (!FINAL) return T('err.noFinal'); S.phase = 'final-intro'; S.clue = null; S.dd = null; S.result = null; S.final = { wagers: {}, answers: {}, answer: S.final.answer ?? FINAL.answer, step: 0, order: [], results: null, endsAt: null }; S.music = null; S.explain = null; fx('fanfare-long'); break;
    case 'final-wager':
      if (a.wager === '' || a.wager == null) delete S.final.wagers[a.id];
      else S.final.wagers[a.id] = Math.max(0, Math.min(finalCap(a.id), Math.round(Number(a.wager) || 0)));
      break;
    case 'final-question': if (!FINAL) return T('err.noFinal'); S.phase = 'final-question'; S.final.endsAt = Date.now() + FINAL_SECONDS * 1000; fx('think'); clearTimeout(finalTimer); finalTimer = setTimeout(() => { if (S.phase === 'final-question') { fx('timesup'); broadcast(); } }, FINAL_SECONDS * 1000); break;
    case 'final-answer-set': S.final.answer = a.answer === '' || a.answer == null ? null : Number(a.answer); break;
    case 'final-player-answer': {
      const v = String(a.value ?? '').replace(/[^\d.,-]/g, '').replace(',', '.');
      if (v === '') delete S.final.answers[a.id]; else S.final.answers[a.id] = v;
      break;
    }
    case 'final-reveal':
      if (S.final.answer == null || !Number.isFinite(Number(S.final.answer))) return T('err.setAnswer');
      if (S.phase !== 'final-reveal') { finalCompute(); S.phase = 'final-reveal'; S.final.step = 0; }
      else if (S.final.step <= S.final.order.length) { S.final.step++; fx(S.final.step > S.final.order.length ? 'correct' : 'drumroll'); }
      break;
    case 'final-apply':
      if (S.final.results && !S.final.applied) { for (const [id, r] of Object.entries(S.final.results)) S.scores[id] += r.delta; S.final.applied = true; }
      toWinner(); break;
    case 'finish': toWinner(); break;   // end the game without a final (or skip it): straight to the podium
    // top-3 podium: each press = drumroll, then 3rd -> 2nd -> 1st lands 1.8 s later (the board animates with the same delay)
    case 'podium-next': { if (S.phase !== 'winner') return T('err.notOnResults'); const P = podiumPlaces();
      if ((S.final.podium || 0) >= P) return T('err.allRevealed');
      const step = S.final.podium = (S.final.podium || 0) + 1; fx('drumroll'); clearTimeout(podTimer);
      podTimer = setTimeout(() => { if (S.phase !== 'winner' || S.final.podium !== step) return;
        if (step === P) fx('fanfare-long', 'cheer'); else if (step === P - 1) fx('fanfare-trumpets', 'applause'); else fx('correct', 'applause');
        broadcast(); }, 1800);
      break; }
    case 'lobby': S.phase = 'lobby'; break;
    case 'reset': { const names = S.names, active = S.active, kicked = S.kicked; S = fresh(); S.cfgSig = JSON.stringify(settingsFromConfig()); S.names = names; S.active = active; S.kicked = kicked; stopIntro(); break; }   // keep names + who plays
    case 'player-in': S.kicked = (S.kicked || []).filter(id => id !== a.id); if (!join(a.id)) return T('err.alreadyIn'); break;
    case 'player-out': S.kicked = [...new Set([...(S.kicked || []), a.id])]; S.active = S.active.filter(id => id !== a.id); if (S.control === a.id) S.control = null; break;
    default: return T('err.unknownAction');
  }
  broadcast();
}

// ---------- http ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.ico': 'image/x-icon' };
const GAME_PUBLIC = /\.(png|jpe?g|webp|gif|svg|mp3|wav|ogg|m4a)$/i;   // the game folder also holds tokens.json / state.json: only media is ever served from it

function serveFile(res, file, req) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    const head = { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': /\.(html|js|css|mp3)$/.test(file) ? 'no-cache' : 'public, max-age=3600' };
    // byte ranges: Chrome can only seek inside an <audio> file (intro part 2 starts the music mid-way) when the server answers Range requests
    const m = req && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      let a = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2])), b = m[1] && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
      if (a > b || a >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 });
      return fs.createReadStream(file, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { ...head, 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  });
}

// HTML pages: {{key}} is replaced with the language string, and the language + theme are injected before the page's own scripts.
const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const THEME_CSS = themes.css(G.theme);
const INJECT = `<script>window.__QS=${JSON.stringify({ lang: SHOW.lang, strings: STR }).replace(/</g, '\\u003c')};</script>\n<style id="theme">${THEME_CSS}</style>`;
function servePage(res, name) {
  fs.readFile(path.join(ROOT, 'public', name + '.html'), 'utf8', (err, html) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    html = html.replace(/\{\{([\w.-]+)\}\}/g, (m, k) => STR[k] != null && typeof STR[k] === 'string' ? escHtml(STR[k]) : m)
      .replace('<html lang="en">', `<html lang="${SHOW.lang}">`)
      .replace('</head>', INJECT + '\n</head>');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(html);
  });
}

function inside(root, f) { const rel = path.relative(root, f); return rel && !rel.startsWith('..') && !path.isAbsolute(rel); }
function body(req) { return new Promise(r => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); }); }
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
const isPlayer = (id, t) => TOKENS.players[id] && TOKENS.players[id] === t;

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  let p; try { p = decodeURIComponent(u.pathname); } catch { res.writeHead(400); return res.end(); }
  try {
    if (p === '/') { res.writeHead(302, { Location: '/play' + u.search }); return res.end(); }
    if (['/board', '/host', '/play', '/qa', '/sounds'].includes(p)) return servePage(res, p.slice(1));
    if (p.startsWith('/public/') || p.startsWith('/media/')) {
      const f = path.normalize(path.join(ROOT, p));
      if (!inside(path.join(ROOT, p.startsWith('/public/') ? 'public' : 'media'), f)) { res.writeHead(403); return res.end(); }
      return serveFile(res, f, req);
    }
    if (p.startsWith('/game/media/')) {   // the current game's own pictures (and sounds)
      const f = path.normalize(path.join(GAME, p.slice(6)));
      if (!inside(path.join(GAME, 'media'), f) || !GAME_PUBLIC.test(f)) { res.writeHead(403); return res.end(); }
      return serveFile(res, f, req);
    }
    if (p === '/events') {
      const role = u.searchParams.get('role'), key = u.searchParams.get('key'), id = u.searchParams.get('id'), t = u.searchParams.get('t');
      let ok = (role === 'host' && key === TOKENS.host) || (role === 'board' && key === TOKENS.board) || (role === 'player' && isPlayer(id, t));
      if (!ok) { res.writeHead(403); return res.end('bad link'); }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 1500\n\n');
      const c = { res, role, id: role === 'player' ? id : null };
      clients.add(c);
      // opening your link in the lobby = joining; with show.lateJoin also mid-game, unless the host removed you
      if (role === 'player' && (S.phase === 'lobby' || (SHOW.lateJoin && !(S.kicked || []).includes(id)))) join(id);
      send(c);
      if (role === 'player') broadcast();
      const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch {} }, 15000);
      req.on('close', () => { clearInterval(hb); clients.delete(c); if (role === 'player') broadcast(); });
      return;
    }
    if (req.method === 'POST' && p.startsWith('/api/')) {
      const b = await body(req);
      if (p === '/api/host') { if (b.key !== TOKENS.host) return json(res, 403, { error: T('err.badKey') }); const err = hostAction(b); return json(res, err ? 400 : 200, err ? { error: err } : { ok: true }); }
      if (!isPlayer(b.id, b.t)) return json(res, 403, { error: T('err.badLink') });
      if (p === '/api/ping') { ping[b.id] = { rtt: Math.round(Number(b.rtt) || 0), seen: Date.now() }; return json(res, 200, { now: Date.now() }); }
      if (p === '/api/name') {
        if (!SHOW.playersPickNames) return json(res, 400, { error: T('err.hostSetsNames') });
        const n = cleanName(b.name); if (!n) return json(res, 400, { error: T('err.enterName') });
        S.names[b.id] = n; broadcast(); return json(res, 200, { ok: true, name: n });
      }
      if (FLEX && !isIn(b.id) && ['/api/buzz', '/api/dd-wager', '/api/final-wager', '/api/final-answer'].includes(p)) return json(res, 400, { error: T('err.notInGame') });
      if (p === '/api/buzz') return json(res, 200, { r: onBuzz(b.id, b.clueId, b.seg, Number(b.elapsed)) });
      if (p === '/api/dd-wager') {
        if (S.phase !== 'dd-intro' || !S.dd || S.dd.player !== b.id) return json(res, 400, { error: T('err.notNow') });
        S.dd.wager = Math.max(0, Math.min(S.dd.max, Math.round(Number(b.wager) || 0))); broadcast(); return json(res, 200, { ok: true });
      }
      if (p === '/api/final-wager') {
        if (S.phase !== 'final-intro') return json(res, 400, { error: T('err.wagersClosed') });
        S.final.wagers[b.id] = Math.max(0, Math.min(finalCap(b.id), Math.round(Number(b.wager) || 0))); broadcast(); return json(res, 200, { ok: true });
      }
      if (p === '/api/final-answer') {
        if (S.phase !== 'final-question' || Date.now() > S.final.endsAt + 3000) return json(res, 400, { error: T('err.timeUp') });
        const v = String(b.value).replace(/[^\d.,-]/g, '').replace(',', '.'); if (v === '') return json(res, 400, { error: T('err.numberOnly') });
        S.final.answers[b.id] = v; broadcast(); return json(res, 200, { ok: true });
      }
      return json(res, 404, { error: 'no such api' });
    }
    res.writeHead(404); res.end('not found');
  } catch (e) { console.error(e); try { json(res, 500, { error: 'server error' }); } catch {} }
});

server.listen(PORT, () => {
  const L = links();
  console.log(`\n${SHOW.full} running on ${PUBLIC_URL}   (game: ${path.relative(process.cwd(), GAME) || GAME})\n`);
  for (const w of G.warnings) console.log('  note: ' + w);
  if (G.warnings.length) console.log('');
  console.log(`  BOARD (OBS / screen share): ${L.board}`);
  console.log(`  HOST  (only you):           ${L.host}\n`);
  const w = Math.max(...L.players.map(p => p.name.length), 6);
  for (const p of L.players) console.log(`  ${p.name.padEnd(w)} ${p.url}`);
  console.log('');
});
