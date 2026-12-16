#!/usr/bin/env node
// Checks game folders and the language files.   npm run validate -- games/sample      (no argument: every folder in games/)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { loadGame } = require(path.join(ROOT, 'lib', 'game.js'));
const lang = require(path.join(ROOT, 'lib', 'lang.js'));

const c = process.stdout.isTTY ? { red: s => `\x1b[31m${s}\x1b[0m`, green: s => `\x1b[32m${s}\x1b[0m`, yellow: s => `\x1b[33m${s}\x1b[0m`, dim: s => `\x1b[2m${s}\x1b[0m` } : { red: s => s, green: s => s, yellow: s => s, dim: s => s };
let failed = false;

// ---------- language files ----------
function checkLang() {
  const problems = [], notes = [];
  const files = lang.available();
  const en = JSON.parse(fs.readFileSync(path.join(lang.DIR, 'en.json'), 'utf8'));
  // every key the pages ask for must exist in English
  const used = new Set();
  const dir = path.join(ROOT, 'public');
  const sources = [...fs.readdirSync(dir).filter(f => /\.(html|js)$/.test(f)).map(f => path.join(dir, f)), path.join(ROOT, 'server.js'), path.join(ROOT, 'lib', 'game.js')];
  for (const f of sources) {
    const s = fs.readFileSync(f, 'utf8');
    for (const m of s.matchAll(/(?<![\w.])(?:QS\.)?(?:t|h|T|list)\(\s*'([\w]+\.[\w.]+)'/g)) used.add(m[1]);
    for (const m of s.matchAll(/\{\{([\w]+\.[\w.-]+)\}\}/g)) used.add(m[1]);
    for (const m of s.matchAll(/'((?:sfx|sounds|host|dock|play|roast|intro|dd|hdr|pod|clue|queue|reveal|final|lobby|explain|board|qa|err|player|round|winner)\.[\w.]+)'/g)) used.add(m[1]);
  }
  for (let i = 1; i <= 3; i++) used.add('host.place' + i);
  used.delete('host.place');
  for (const k of used) if (!(k in en)) problems.push(`public/lang/en.json is missing the key "${k}"`);
  for (const k of Object.keys(en)) if (!k.startsWith('_') && !used.has(k)) notes.push(`en.json key "${k}" is not used by any page`);
  for (const f of files) {
    if (f === 'en') continue;
    const other = JSON.parse(fs.readFileSync(path.join(lang.DIR, f + '.json'), 'utf8'));
    const extra = Object.keys(other).filter(k => !(k in en));
    const missing = Object.keys(en).filter(k => !k.startsWith('_') && !(k in other));
    if (extra.length) problems.push(`${f}.json has keys that do not exist in en.json: ${extra.join(', ')}`);
    if (missing.length) notes.push(`${f}.json falls back to English for ${missing.length} key(s)`);
    for (const [k, v] of Object.entries(other)) {   // placeholders must match the English text
      const a = JSON.stringify(en[k] ?? ''), b = JSON.stringify(v);
      const ph = s => new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]));
      const pe = ph(a), po = ph(b);
      for (const p of po) if (!pe.has(p) && !(typeof v === 'object')) problems.push(`${f}.json "${k}" uses {${p}} which the English text does not have`);
    }
  }
  console.log(`Language files: ${files.join(', ')} · ${used.size} keys used by the pages`);
  for (const n of notes.slice(0, 5)) console.log('  ' + c.dim('note: ' + n));
  if (notes.length > 5) console.log('  ' + c.dim(`note: …and ${notes.length - 5} more`));
  for (const p of problems) console.log('  ' + c.red('✗ ' + p));
  if (problems.length) failed = true; else console.log('  ' + c.green('✓ language files OK'));
  console.log('');
}

// ---------- games ----------
function checkGame(arg) {
  const dir = path.resolve(process.cwd(), arg);
  const g = loadGame(dir);
  console.log(`Game: ${path.relative(process.cwd(), dir) || dir}`);
  if (g.errors.length) {
    failed = true;
    for (const e of g.errors) console.log('  ' + c.red('✗ ' + e));
  }
  for (const w of g.warnings) console.log('  ' + c.yellow('! ' + w));
  if (!g.errors.length) {
    const rounds = g.Q.rounds.map(r => `${r.categories.length}×${r.values.length}`).join(' + ');
    const clues = g.Q.rounds.reduce((n, r) => n + r.categories.reduce((m, cat) => m + cat.clues.length, 0), 0);
    console.log('  ' + c.green('✓ OK') + c.dim(` · ${g.Q.rounds.length} round(s) (${rounds}) · ${clues} clues · ${g.PLAYERS.length} players · final: ${g.Q.final ? 'yes' : 'no'} · lang ${g.SHOW.lang}`));
  }
  console.log('');
}

const args = process.argv.slice(2).filter(a => !a.startsWith('-'));
checkLang();
let targets = args;
if (!targets.length) { const gd = path.join(ROOT, 'games'); targets = fs.existsSync(gd) ? fs.readdirSync(gd).filter(d => fs.statSync(path.join(gd, d)).isDirectory()).map(d => path.join('games', d)) : []; }
for (const t of targets) checkGame(t);
if (failed) { console.log(c.red('Validation failed.')); process.exit(1); }
console.log(c.green('All good.'));
