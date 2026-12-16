'use strict';
// Language files live in public/lang/<code>.json. English is always the base: a missing key in another language
// falls back to the English text, so a half-finished translation still works.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'public', 'lang');

function read(name) {
  try { return JSON.parse(fs.readFileSync(path.join(DIR, name + '.json'), 'utf8')); } catch { return null; }
}

function available() {
  try { return fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)); } catch { return []; }
}

// returns { lang, strings } (strings = English overlaid with the chosen language); unknown lang -> English
function load(lang) {
  const en = read('en') || {};
  const wanted = String(lang || 'en').toLowerCase();
  const own = wanted === 'en' ? null : read(wanted);
  return { lang: own ? wanted : 'en', found: wanted === 'en' || !!own, strings: { ...en, ...(own || {}) } };
}

module.exports = { load, available, DIR };
