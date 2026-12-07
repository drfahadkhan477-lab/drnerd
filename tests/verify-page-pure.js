#!/usr/bin/env node
/*
 * What every screen calls of the page itself — src/app/page.js (roadmap E1, part 4b).
 *
 *   node tests/verify-page-pure.js
 *
 * Pure Node: the module is run on a stub document and window that record what is asked of them, so each line of the
 * module shows in what the stubs were told.
 *
 * What is measured, rather than assumed:
 *   - toast(): the bar is made once, on the body, styled above the home indicator (the larger of --sab and the
 *     safe-area inset), shown with the words, and hidden after its time; a second message reuses the bar, keeps the
 *     style it has, and starts the time again, clearing the first;
 *   - top(): the window and #app both go to the top; a window that throws on scrolling still has #app put back, and a
 *     page with no #app is no error;
 *   - applyTheme(): Auto removes data-theme and a mode sets it; a palette sets data-palette or removes it; theme-color
 *     takes the theme's bar where the page's own test says dark and the light bar where it says light, and that test
 *     is asked only when there is a meta to set;
 *   - the page: its toast(), toTop() and applyTheme() are one line each into this, with the document, the window and
 *     themeIsDark as the function; the bodies are gone from it; the module is slotted once, after store.js's slot and
 *     above everything that can reach one of the three while the script loads (saveJSON, Store.onFailure, the boot's
 *     applyTheme()) and above every screen's slot;
 *   - the ENV keys the design fixes (docs/ARCHITECTURE.md, "What every screen calls"): in every `const <NAME>_ENV=`
 *     of the page, each of render, toast, top, save, saveJSON, buildAI, syncHomeMotion, applyTheme, hosted, away and
 *     closePeek is an arrow into the page's function of that name, each key is found at least once, and the one
 *     recorded exception (NOTESEARCH_ENV's top, the window alone) still stands.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(read('src/app/page.js'), ctx);
const P = ctx.Page || {};

let passed = 0, failed = 0, summarised = false;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify;
const r = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
process.on('exit', () => { if (!summarised) { console.log('  FAIL  the suite ended before its summary'); process.exitCode = 1; } });

/* A stub element: attributes, a style, children; and a stub document and window that log what they are asked. */
function el(tag) {
  const attrs = {};
  return { tag, id: '', textContent: '', style: { cssText: '', opacity: '' }, children: [], scrollTop: 0,
    setAttribute(k, v) { attrs[k] = String(v); }, removeAttribute(k) { delete attrs[k]; }, getAttribute(k) { return k in attrs ? attrs[k] : null; },
    hasAttribute(k) { return k in attrs; }, appendChild(c) { this.children.push(c); return c; }, attrs };
}
function world({ app = true, meta = true, scrollThrows = false } = {}) {
  const log = [], ids = {}, body = el('body'), html = el('html'), metaEl = meta ? el('meta') : null;
  if (app) { ids.app = el('div'); ids.app.id = 'app'; ids.app.scrollTop = 480; }
  const doc = {
    body, documentElement: html,
    getElementById: id => ids[id] || body.children.find(c => c.id === id) || null,
    createElement: t => { log.push('create ' + t); return el(t); },
    querySelector: q => { log.push('query ' + q); return q === 'meta[name="theme-color"]' ? metaEl : null; },
  };
  let next = 1;
  const timers = {};
  const win = {
    setTimeout: (f, ms) => { const h = next++; timers[h] = f; log.push('set ' + h + ' ' + ms); return h; },
    clearTimeout: h => { delete timers[h]; log.push('clear ' + h); },
    scrollTo: (x, y) => { log.push('scrollTo ' + x + ',' + y); if (scrollThrows) throw new Error('no scrolling here'); },
    run: h => timers[h] && timers[h](),
  };
  return { doc, win, log, ids, body, html, meta: metaEl };
}

head('toast(): the words at the foot of the screen, for a while');
{
  const w = world();
  r(() => P.toast('Saved', w.doc, w.win));
  const bars = w.body.children.filter(c => c.id === 'toast'), t = bars[0] || el('none');
  ok('the first message makes one #toast, a div, on the body', bars.length === 1 && t.tag === 'div' && w.log.filter(l => l === 'create div').length === 1, J(w.log));
  ok('styled fixed above the home indicator: the larger of --sab and the safe-area inset, 80px clear of it',
     t.style.cssText.includes('position:fixed;') && t.style.cssText.includes('bottom:calc(80px + max(var(--sab,0px),env(safe-area-inset-bottom,0px)));')
     && t.style.cssText.includes('z-index:200;') && t.style.cssText.includes('background:var(--toast-bg);'), t.style.cssText.slice(0, 120));
  ok('and shows the words', t.textContent === 'Saved' && t.style.opacity === '1', t.textContent + ' ' + t.style.opacity);
  ok('for its time, then hides', w.log.includes('set 1 ' + P.TOAST_MS) && P.TOAST_MS === 3200 && (w.win.run(1), t.style.opacity === '0'), J(w.log) + ' ' + t.style.opacity);

  const w2 = world();
  r(() => P.toast('One', w2.doc, w2.win));
  const t2 = w2.body.children[0] || el('none');
  t2.style.cssText = 'kept';
  r(() => P.toast('Two', w2.doc, w2.win));
  ok('a second message reuses the bar and leaves its style alone', w2.body.children.length === 1 && w2.log.filter(l => l === 'create div').length === 1 && t2.style.cssText === 'kept', J(w2.log));
  ok('and starts the time again: the first timer cleared, a new one set, the new words shown',
     w2.log.includes('clear 1') && w2.log.indexOf('clear 1') < w2.log.indexOf('set 2 3200') && t2.textContent === 'Two' && t2.style.opacity === '1'
     && (w2.win.run(1), t2.style.opacity === '1') && (w2.win.run(2), t2.style.opacity === '0'), J(w2.log));
}

head('top(): to the top, whichever scrolls');
{
  const w = world();
  r(() => P.top(w.win, w.doc));
  ok('the window to 0,0 and #app to 0', w.log.includes('scrollTo 0,0') && w.ids.app.scrollTop === 0, J(w.log) + ' app ' + w.ids.app.scrollTop);
  const w2 = world({ scrollThrows: true });
  const got = r(() => { P.top(w2.win, w2.doc); return 'ok'; });
  ok('a window that throws on scrolling still has #app put back', got === 'ok' && w2.ids.app.scrollTop === 0, got + ' app ' + w2.ids.app.scrollTop);
  const w3 = world({ app: false });
  ok('a page with no #app is no error', r(() => { P.top(w3.win, w3.doc); return 'ok'; }) === 'ok' && w3.log.includes('scrollTo 0,0'), J(w3.log));
}

head('applyTheme(): the theme, as the stylesheets and the browser read it');
{
  const asked = [];
  const dark = v => t => { asked.push(t.id); return v; };
  const w = world();
  w.html.setAttribute('data-theme', 'dark'); w.html.setAttribute('data-palette', 'old');
  r(() => P.applyTheme(w.doc, { id: 'auto', mode: 'auto', bar: '#AUTO' }, dark(false), '#LIGHT'));
  ok('Auto removes data-theme, so prefers-color-scheme decides; no palette removes data-palette',
     !w.html.hasAttribute('data-theme') && !w.html.hasAttribute('data-palette'), J(w.html.attrs));
  ok('theme-color takes the light bar where the page\'s test says light, and the test is asked of this theme',
     w.meta.getAttribute('content') === '#LIGHT' && J(asked) === J(['auto']), w.meta.getAttribute('content') + ' ' + J(asked));
  r(() => P.applyTheme(w.doc, { id: 'cathlab', mode: 'dark', palette: 'cathlab', bar: '#CATH' }, dark(true), '#LIGHT'));
  ok('a mode sets data-theme and a palette data-palette', w.html.getAttribute('data-theme') === 'dark' && w.html.getAttribute('data-palette') === 'cathlab', J(w.html.attrs));
  ok('theme-color takes the theme\'s own bar where the test says dark', w.meta.getAttribute('content') === '#CATH', w.meta.getAttribute('content'));
  const w2 = world({ meta: false }), asked2 = [];
  const got = r(() => { P.applyTheme(w2.doc, { id: 'light', mode: 'light', bar: '#L' }, t => { asked2.push(t.id); return false; }, '#LIGHT'); return 'ok'; });
  ok('with no theme-color meta: the attributes are still set, and the test is not asked', got === 'ok' && w2.html.getAttribute('data-theme') === 'light' && asked2.length === 0, got + ' ' + J(asked2));
}

head('the page hands its three to this');
const raw = read('app/systole.html'), pg = blankComments(raw);
const count = t => pg.split(t).length - 1;
{
  const LINES = ['function toast(msg){ Page.toast(msg,document,window); }', 'function toTop(){ Page.top(window,document); }',
    'function applyTheme(){ Page.applyTheme(document,themeDef(),themeIsDark,THEME_BY_ID.daylight.bar); }'];
  ok('toast(), toTop() and applyTheme() are one line each into Page, with the document, the window and themeIsDark as the function',
     LINES.every(l => count(l) === 1) && ['function toast(', 'function toTop(', 'function applyTheme('].every(n => count(n) === 1), LINES.map(l => count(l)).join(' '));
  const GONE = ['background:var(--toast-bg)', "t.id='toast'", 'window.scrollTo(0,0); }catch', "else h.removeAttribute('data-palette')", 'THEME_BY_ID.daylight.bar);\n}'];
  ok('and their bodies are no longer in the page', GONE.every(t => count(t) === 0), GONE.map(t => count(t)).join(' '));
  const SLOT = '@@SLOT[src:src/app/page.js]@@', slot = pg.indexOf(SLOT), store = pg.indexOf('@@SLOT[src:src/core/store.js]@@');
  const firstScreen = (() => { let best = -1; const re = /@@SLOT\[src:src\/app\/([\w-]+)\.js\]@@/g; let m; while ((m = re.exec(pg))) if (m[1] !== 'page' && (best < 0 || m.index < best)) best = m.index; return best; })();
  const loads = { saveJSON: pg.indexOf('function saveJSON('), onFailure: pg.indexOf('Store.onFailure(warnStorage)'), bootTheme: pg.search(/\napplyTheme\(\);/), firstScreen };
  ok('the module is slotted once, after store.js\'s slot', slot >= 0 && count(SLOT) === 1 && store >= 0 && store < slot, `slot ${slot}, store ${store}`);
  ok('and above saveJSON, Store.onFailure, the boot\'s applyTheme() and every screen\'s slot', Object.values(loads).every(i => i > slot), J(loads));
}

head('the ENV keys the design fixes');
{
  /* Each `const <NAME>_ENV={...}`, to its closing brace, strings stepped over. */
  const envs = [];
  const re = /const (\w+_ENV)=\{/g; let m;
  while ((m = re.exec(pg))) {
    let i = m.index + m[0].length, depth = 1, q = null;
    for (; i < pg.length && depth; i++) {
      const c = pg[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') q = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
    }
    envs.push({ name: m[1], text: pg.slice(m.index + m[0].length - 1, i) });
  }
  const FORMS = {
    render: /^\(\)=>render\(\)/, toast: /^(\w+)=>toast\(\1\)/, top: /^\(\)=>toTop\(\)/, save: /^\(\)=>save\(\)/,
    saveJSON: /^\((\w+),(\w+)\)=>saveJSON\(\1,\2\)/, buildAI: /^\(\)=>buildAI\(\)/, syncHomeMotion: /^\(\)=>syncHomeMotion\(\)/,
    applyTheme: /^\(\)=>applyTheme\(\)/, hosted: /^\(\)=>apexHosted\(\)/, away: /^\(\)=>apexAway\(\)/, closePeek: /^\(\)=>closePeek\(\)/,
  };
  const EXCEPT = { 'NOTESEARCH_ENV.top': /^\(\)=>window\.scrollTo\(0,0\)/ };
  const seen = {}, wrong = [], excepted = [];
  for (const { name, text } of envs) {
    const keyRe = /[{,\s](\w+):/g; let k;
    while ((k = keyRe.exec(text))) {
      const key = k[1]; if (!FORMS[key]) continue;
      const val = text.slice(k.index + k[0].length).replace(/^\s+/, '');
      const ex = EXCEPT[name + '.' + key];
      if (ex && ex.test(val)) { excepted.push(name + '.' + key); continue; }
      seen[key] = (seen[key] || 0) + 1;
      if (!FORMS[key].test(val)) wrong.push(name + '.' + key + ' = ' + val.slice(0, 40));
    }
  }
  ok('the page\'s ENVs are found and read', envs.length > 0 && envs.some(e => e.name === 'STATS_ENV') && envs.every(e => e.text.endsWith('}')), envs.map(e => e.name).slice(0, 6).join(' '));
  ok('each fixed key is an arrow into the page\'s function of that name', wrong.length === 0, wrong.join(' | '));
  const missing = Object.keys(FORMS).filter(k => !seen[k]);
  ok('and every one of them is found in some ENV, so the check is not reading past them', missing.length === 0, 'not found: ' + missing.join(' '));
  ok('the one recorded exception still stands: NOTESEARCH_ENV\'s top scrolls the window alone (settle it, then drop it here)',
     J(excepted) === J(['NOTESEARCH_ENV.top']), J(excepted));
}

summarised = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
