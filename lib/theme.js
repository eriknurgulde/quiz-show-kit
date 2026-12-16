'use strict';
// Themes: a preset name from themes/ ("classic", "neon", "minimal" or a full file name), or an inline object:
//   { "preset": "neon", "colors": { "gold": "#ff0" }, "fonts": { "display": "'Oswald', sans-serif", "googleFontsUrl": "https://..." }, "background": "https://... or /game/media/bg.jpg" }
// Colour keys map 1:1 to the CSS variables in public/style.css (camelCase -> --kebab-case).
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'themes');
const DEFAULT = 'classic';

function presets() {
  try { return fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)); } catch { return []; }
}
function findPreset(name) {
  const all = presets(), n = String(name || '').toLowerCase();
  const hit = all.find(p => p === n) || all.find(p => p.startsWith(n + '-')) || all.find(p => p.startsWith(n));
  if (!hit) return null;
  try { return JSON.parse(fs.readFileSync(path.join(DIR, hit + '.json'), 'utf8')); } catch { return null; }
}

// -> { theme, problems: [] }
function resolve(spec) {
  const problems = [];
  let base = findPreset(DEFAULT) || { colors: {}, fonts: {} };
  let own = {};
  if (typeof spec === 'string' && spec) {
    const p = findPreset(spec);
    if (p) base = p; else problems.push(`unknown theme "${spec}" (presets: ${presets().join(', ')}); using "${DEFAULT}"`);
  } else if (spec && typeof spec === 'object') {
    own = spec;
    if (spec.preset) {
      const p = findPreset(spec.preset);
      if (p) base = p; else problems.push(`unknown theme preset "${spec.preset}" (presets: ${presets().join(', ')})`);
    }
  }
  const theme = {
    colors: { ...(base.colors || {}), ...(own.colors || {}) },
    fonts: { ...(base.fonts || {}), ...(own.fonts || {}) },
    background: own.background !== undefined ? own.background : (base.background || null),
  };
  return { theme, problems };
}

const kebab = s => s.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
const safe = v => String(v).replace(/[;{}<>]/g, '');   // theme values never get to break out of a declaration

function css(theme) {
  const d = [];
  for (const [k, v] of Object.entries(theme.colors || {})) if (/^[a-zA-Z0-9]+$/.test(k)) d.push(`--${kebab(k)}: ${safe(v)};`);
  const f = theme.fonts || {};
  for (const k of ['display', 'body', 'mono']) if (f[k]) d.push(`--${k}: ${safe(f[k])};`);
  if (theme.background) d.push(`--bg-image: url("${safe(theme.background).replace(/"/g, '')}");`);
  let out = '';
  if (f.googleFontsUrl && /^https:\/\/fonts\.googleapis\.com\//.test(f.googleFontsUrl)) out += `@import url("${f.googleFontsUrl.replace(/"/g, '')}");\n`;
  return out + `:root { ${d.join(' ')} }\n`;
}

module.exports = { resolve, css, presets, DEFAULT };
