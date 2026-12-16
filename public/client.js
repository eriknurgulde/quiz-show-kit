// Shared client helpers for board / host / play: language, live state, clocks, sound names.
'use strict';
const QS = (() => {
  const CFG = window.__QS || { lang: 'en', strings: {} };
  const strs = CFG.strings, lang = CFG.lang;
  const locale = strs._locale || lang;
  let plural; try { plural = new Intl.PluralRules(locale); } catch { plural = new Intl.PluralRules('en'); }
  const qs = new URLSearchParams(location.search);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- language ----------
  // t('key', {n: 3, name: 'Ann'}): plain text. A string with plural forms is an object {one, few, many, other}; the form is picked from vars.n.
  // h(...): same but safe to put into innerHTML (variables are escaped, \n becomes <br>).
  const raw = (key, v) => {
    let s = strs[key];
    if (s == null) return key;
    if (s && typeof s === 'object' && !Array.isArray(s)) s = s[plural.select(Number(v && v.n) || 0)] ?? s.other ?? Object.values(s)[0];
    return String(s);
  };
  const fill = (s, v, e) => s.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? e(v[k]) : m));
  const t = (key, v) => fill(raw(key, v), v, x => x);
  const h = (key, v) => fill(esc(raw(key, v)), v, x => esc(x)).replace(/\n/g, '<br>');
  const list = key => (Array.isArray(strs[key]) ? strs[key] : []);

  // ---------- numbers, time ----------
  const fmt = n => (n < 0 ? '−' : '') + Math.abs(n).toLocaleString(locale);
  const sign = n => (n < 0 ? '−' : '+') + Math.abs(n).toLocaleString(locale);
  function localTime(tz) { try { return new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: tz }); } catch { return ''; } }
  function localHour(tz) { try { return Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: tz }).format(new Date())); } catch { return NaN; } }

  // ---------- live state over Server-Sent Events, auto-reconnect ----------
  function connect(params, onState, onStatus) {
    let es;
    const open = () => {
      es = new EventSource('/events?' + new URLSearchParams(params));
      es.addEventListener('state', e => { onStatus && onStatus(true); onState(JSON.parse(e.data), performance.now()); });
      es.onerror = () => { onStatus && onStatus(false); };
    };
    open();
    setInterval(() => { if (es.readyState === 2) open(); }, 3000);
    return { close: () => es.close() };
  }

  // Word-by-word clock: each client starts its own reveal the moment a (clueId, seg) arrives.
  function revealClock() {
    let key = null, t0 = 0;
    return {
      sync(clue, receivedAt) {
        const k = clue ? clue.id + ':' + clue.seg : null;
        if (k !== key) { key = k; t0 = receivedAt; return true; }
        return false;
      },
      elapsed() { return performance.now() - t0; },
      visible(clue, wps) {
        if (!clue) return 0;
        if (clue.frozenAt != null) return clue.frozenAt;
        if (clue.instant) return clue.words.length;
        return Math.min(clue.words.length, clue.startIndex + Math.floor(this.elapsed() / 1000 * wps) + 1);
      },
    };
  }

  async function post(url, data) { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); let j = {}; try { j = await r.json(); } catch {} return { ok: r.ok, ...j }; }

  // ---------- daily double wording ----------
  const ddName = v => (v && v.show && v.show.dailyDouble && v.show.dailyDouble.name) || 'DOUBLE';
  const ddIcon = v => (v && v.show && v.show.dailyDouble && v.show.dailyDouble.icon) || '★';
  const ddResult = (v, delta) => t('dd.result', { sign: delta >= 0 ? '+' : '−', n: Math.abs(delta).toLocaleString(locale), unit: (v.show.dailyDouble && v.show.dailyDouble.unit) || '' }).trim();

  // ---------- sounds: names the game plays -> files under /media. Missing files are skipped silently. ----------
  const SPECIAL = { theme: 'music/theme', 'theme-sting': 'music/theme-sting', think: 'music/think-30s', bed: 'music/board-bed' };
  const soundKey = n => SPECIAL[n] || (n.startsWith('buzz:') ? 'buzz/' + n.slice(5) : 'sfx/' + n);
  const soundUrl = n => '/media/' + soundKey(n) + '.mp3';
  const hasSound = (v, n) => !!(v && v.sounds && v.sounds.includes(soundKey(n)));

  return { lang, locale, qs, esc, t, h, list, fmt, sign, localTime, localHour, connect, revealClock, post, ddName, ddIcon, ddResult, soundKey, soundUrl, hasSound };
})();
