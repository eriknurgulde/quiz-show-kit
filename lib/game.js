'use strict';
// Loads and checks a game folder (questions.json, players.json, optional show.json). Used by server.js and scripts/validate.mjs.
const fs = require('fs');
const path = require('path');
const lang = require('./lang');
const themes = require('./theme');

const ROOT = path.join(__dirname, '..');
const CLUE_TYPES = ['text', 'chat', 'image', 'sticker', 'word'];
const MIN_PLAYERS = 2, MAX_PLAYERS = 12;

const DEFAULT_SHOW = {
  logo: 'QUIZ', logo2: 'NIGHT', group: '', winnerLine: '',
  lang: 'en', theme: 'classic',
  dailyDouble: { name: 'DOUBLE', icon: '★', unit: '', perRound: 1 },
  playersPickNames: false, playersFlexible: true, lateJoin: true, teams: false, intro: true,
  timings: { buzzWindowMs: 500, noBuzzTimeoutSec: 37, answerLimitSec: 0, finalSeconds: 30, wordsPerSecond: 4 },
  rules: { finalDebtBonus: 200, finalCloseRatio: 0.1 },
};

function readJSON(file) {
  let txt;
  try { txt = fs.readFileSync(file, 'utf8'); } catch { return { missing: true }; }
  try { return { data: JSON.parse(txt.replace(/^﻿/, '')) }; } catch (e) { return { error: e.message }; }
}

const isNum = n => typeof n === 'number' && Number.isFinite(n);

// image paths: "media/x.svg" (inside the game folder) -> "/game/media/x.svg"; "/media/..." (kit-wide) and http(s) stay as they are
function imageUrl(p) {
  if (!p) return null;
  if (/^https?:\/\//i.test(p) || p.startsWith('/')) return p;
  return '/game/' + p.replace(/\\/g, '/').replace(/^\.\//, '');
}
function imageFile(dir, p) {
  if (!p || /^https?:\/\//i.test(p)) return null;
  if (p.startsWith('/media/')) return path.join(ROOT, p);   // kit-wide /media/... lives in the kit root
  if (p.startsWith('/')) return null;
  return path.join(dir, p);
}

function loadGame(dirArg) {
  const dir = path.resolve(dirArg);
  const errors = [], warnings = [];
  const err = m => errors.push(m), warn = m => warnings.push(m);
  const out = { dir, name: path.basename(dir), Q: null, PLAYERS: null, SHOW: null, theme: null, errors, warnings };

  if (!fs.existsSync(dir)) { err(`game folder not found: ${dir}`); return out; }

  // ----- files
  const q = readJSON(path.join(dir, 'questions.json')), pl = readJSON(path.join(dir, 'players.json')), sh = readJSON(path.join(dir, 'show.json'));
  if (q.missing) err('questions.json is missing'); else if (q.error) err('questions.json is not valid JSON: ' + q.error);
  if (pl.missing) err('players.json is missing'); else if (pl.error) err('players.json is not valid JSON: ' + pl.error);
  if (sh.error) err('show.json is not valid JSON: ' + sh.error);
  if (errors.length) return out;
  const Q = q.data;
  if (!Q || typeof Q !== 'object' || Array.isArray(Q)) { err('questions.json must be an object with "rounds"'); return out; }

  // ----- show config: defaults < questions.json "show" (older format) < show.json
  const raw = { ...(Q.show || {}), ...(sh.data || {}) };
  delete raw._help;
  const SHOW = {
    ...DEFAULT_SHOW, ...raw,
    dailyDouble: { ...DEFAULT_SHOW.dailyDouble, ...(raw.dailyDouble || {}) },
    timings: { ...DEFAULT_SHOW.timings, ...(Q.wordsPerSecond ? { wordsPerSecond: Q.wordsPerSecond } : {}), ...(raw.timings || {}) },
    rules: { ...DEFAULT_SHOW.rules, ...(raw.rules || {}) },
  };
  delete SHOW.timings._help; delete SHOW.rules._help;
  if (typeof SHOW.logo !== 'string' || !SHOW.logo) err('show.logo must be a non-empty string');
  if (SHOW.logo2 == null) SHOW.logo2 = '';
  SHOW.full = [SHOW.logo, SHOW.logo2].filter(Boolean).join(' ');
  const T = SHOW.timings;
  for (const [k, lo] of [['buzzWindowMs', 50], ['noBuzzTimeoutSec', 3], ['finalSeconds', 5], ['wordsPerSecond', 0.5]]) if (!isNum(T[k]) || T[k] < lo) err(`show.timings.${k} must be a number >= ${lo}`);
  if (!isNum(T.answerLimitSec) || T.answerLimitSec < 0) err('show.timings.answerLimitSec must be a number >= 0 (0 = no limit)');
  if (!isNum(SHOW.rules.finalDebtBonus) || SHOW.rules.finalDebtBonus < 0) err('show.rules.finalDebtBonus must be a number >= 0');
  if (!isNum(SHOW.rules.finalCloseRatio) || SHOW.rules.finalCloseRatio < 0) err('show.rules.finalCloseRatio must be a number >= 0 (0.1 = within 10%)');
  if (!isNum(SHOW.dailyDouble.perRound) || SHOW.dailyDouble.perRound < 0) err('show.dailyDouble.perRound must be a number >= 0');
  if (typeof SHOW.dailyDouble.name !== 'string' || !SHOW.dailyDouble.name) err('show.dailyDouble.name must be a non-empty string');

  const L = lang.load(SHOW.lang);
  if (!L.found) warn(`language "${SHOW.lang}" has no file in public/lang/ (available: ${lang.available().join(', ')}); using English`);
  SHOW.lang = L.lang;
  const th = themes.resolve(SHOW.theme);
  th.problems.forEach(warn);
  out.theme = th.theme; out.langStrings = L.strings;

  // ----- players
  const P = pl.data;
  if (!Array.isArray(P)) { err('players.json must be a list of players'); }
  else {
    if (P.length < MIN_PLAYERS || P.length > MAX_PLAYERS) err(`players.json has ${P.length} players; the game supports ${MIN_PLAYERS} to ${MAX_PLAYERS}`);
    const seen = new Set();
    P.forEach((p, i) => {
      if (!p || typeof p !== 'object') return err(`players[${i}] must be an object`);
      if (typeof p.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(p.id)) err(`players[${i}].id must be a short text like "p1" (letters, digits, - and _)`);
      else if (seen.has(p.id)) err(`players[${i}].id "${p.id}" is used twice`);
      else seen.add(p.id);
      if (p.name == null || p.name === '') p.name = L.strings['player.default'].replace('{n}', i + 1);
      if (p.gender != null && !['m', 'f'].includes(p.gender)) warn(`players[${i}].gender should be "m" or "f" (or left out)`);
      if (p.tz) { try { new Intl.DateTimeFormat('en', { timeZone: p.tz }); } catch { warn(`players[${i}].tz "${p.tz}" is not a valid time zone (e.g. "Europe/Berlin")`); } }
    });
  }

  // ----- rounds
  if (!Array.isArray(Q.rounds) || !Q.rounds.length) { err('questions.json needs a "rounds" list with at least one round'); }
  else Q.rounds.forEach((r, ri) => {
    const rn = `round ${ri + 1}`;
    if (!r || typeof r !== 'object') return err(`${rn} must be an object`);
    if (!r.name) r.name = L.strings['round.default'].replace('{n}', ri + 1);
    if (!Array.isArray(r.values) || !r.values.length || !r.values.every(v => isNum(v) && v > 0)) { err(`${rn}: "values" must be a list of positive numbers, e.g. [100, 200, 300]`); return; }
    if (r.values.length > 10) warn(`${rn}: ${r.values.length} values per category is a lot; tiles get small`);
    if (!Array.isArray(r.categories) || !r.categories.length) { err(`${rn}: "categories" must be a list with at least one category`); return; }
    if (r.categories.length > 10) warn(`${rn}: ${r.categories.length} categories is a lot; columns get narrow`);
    let dd = 0;
    r.categories.forEach((cat, ci) => {
      const cn = `${rn}, category ${ci + 1}${cat && cat.name ? ` "${cat.name}"` : ''}`;
      if (!cat || typeof cat !== 'object') return err(`${cn}: must be an object`);
      if (typeof cat.name !== 'string' || !cat.name) err(`${cn}: needs a "name"`);
      if (cat.example != null && (typeof cat.example !== 'object' || typeof cat.example.q !== 'string')) err(`${cn}: "example" must look like {"q": "...", "a": "..."}`);
      if (!Array.isArray(cat.clues)) return err(`${cn}: needs a "clues" list`);
      if (cat.clues.length !== r.values.length) err(`${cn}: has ${cat.clues.length} clues but the round has ${r.values.length} values (${r.values.join(', ')})`);
      cat.clues.forEach((c, vi) => {
        const kn = `${cn}, clue ${vi + 1}`;
        if (!c || typeof c !== 'object') return err(`${kn}: must be an object`);
        if (c.dailyDouble === true) c.aura = true;
        if (!CLUE_TYPES.includes(c.type)) return err(`${kn}: type "${c.type}" is not one of ${CLUE_TYPES.join(', ')}`);
        if (c.text == null) c.text = '';
        if (typeof c.text !== 'string') err(`${kn}: "text" must be text`);
        if (['text', 'chat', 'word'].includes(c.type) && !String(c.text).trim()) err(`${kn} (${c.type}): needs "text"`);
        if (typeof c.answer !== 'string' || !c.answer.trim()) err(`${kn}: needs an "answer"`);
        if (c.hint != null && typeof c.hint !== 'string') err(`${kn}: "hint" must be text`);
        if (c.type === 'image' || c.type === 'sticker') { if (!c.image) err(`${kn} (${c.type}): needs "image"`); }
        for (const f of ['image', 'orig']) if (c[f]) {
          const file = imageFile(dir, c[f]);
          if (file && !c[f].startsWith('/') && !/^media[\\/]/.test(c[f])) err(`${kn}: ${f} "${c[f]}" must start with "media/" (put the file in the game's media folder)`);
          else if (file && !fs.existsSync(file)) err(`${kn}: ${f} file not found: ${c[f]}`);
        }
        if (c.youtube != null && (!c.youtube || typeof c.youtube.id !== 'string')) err(`${kn}: "youtube" must look like {"id": "...", "start": 0}`);
        if (c.aura) dd++;
      });
    });
    if (dd > SHOW.dailyDouble.perRound) err(`${rn}: ${dd} daily-double tiles ("aura": true), at most ${SHOW.dailyDouble.perRound} allowed per round (change show.dailyDouble.perRound to allow more)`);
    if (dd === 0 && SHOW.dailyDouble.perRound > 0) warn(`${rn}: no daily-double tile ("aura": true on one clue)`);
  });

  // ----- final (optional)
  if (Q.final != null) {
    const f = Q.final;
    if (typeof f !== 'object') err('"final" must be an object (or leave it out for no final round)');
    else {
      if (typeof f.question !== 'string' || !f.question.trim()) err('final: needs a "question"');
      if (!f.category) f.category = '';
      if (f.answer != null && !isNum(f.answer)) err('final: "answer" must be a number (the final is a closest-number question), or null to type it in during the show');
      if (f.answer == null) warn('final: no "answer" set; you must type the real answer in the host panel during the show');
      if (f.image) { const file = imageFile(dir, f.image); if (file && !/^media[\\/]/.test(f.image) && !f.image.startsWith('/')) err(`final: image "${f.image}" must start with "media/"`); else if (file && !fs.existsSync(file)) err(`final: image file not found: ${f.image}`); }
    }
  }

  // normalise image URLs for the server (after validation so messages show the original path)
  if (!errors.length) {
    for (const r of Q.rounds) for (const cat of r.categories) for (const c of cat.clues) { if (c.image) c.image = imageUrl(c.image); if (c.orig) c.orig = imageUrl(c.orig); }
    if (Q.final && Q.final.image) Q.final.image = imageUrl(Q.final.image);
  }
  out.Q = Q; out.PLAYERS = Array.isArray(P) ? P : []; out.SHOW = SHOW;
  return out;
}

module.exports = { loadGame, DEFAULT_SHOW, MIN_PLAYERS, MAX_PLAYERS, CLUE_TYPES, ROOT };
