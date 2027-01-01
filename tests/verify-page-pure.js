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
 *   - display(): each reading width written; split against focused, with and without an explanation on screen; fig-split
 *     at the 56em + 24px edge, just under and just over, and not with the explanation beside the question; no #app, and
 *     no question card (16px); syncRailShown last and once; the page's order; and the page: applyDisplaySettings() one
 *     line, DISPLAY_ENV read from the page's own line, above the first line that reaches the draw at load, and run;
 *   - the ENV keys the design fixes (docs/ARCHITECTURE.md, "What every screen calls"): in every `const <NAME>_ENV=`
 *     of the page, each of render, toast, top, save, saveJSON, buildAI, syncHomeMotion, applyTheme, display, hosted, away and
 *     closePeek is an arrow into the page's function of that name, each key is found at least once, and the one
 *     recorded exception (NOTESEARCH_ENV's top, the window alone) still stands;
 *   - render() (E1, part 6b): a screen change starts one view transition, and the draw runs in its callback, after
 *     render() has returned; the crash screen hears a throw in that callback and the transition's other two promises
 *     are swallowed; lastScreen is written before the transition starts; a redraw of the same screen, the first draw,
 *     reduced motion and a document with no startViewTransition (asked again at each call) draw at once; a throw in
 *     the plain draw reaches the crash screen and render() itself does not throw; the draw is always env.renderNow;
 *   - renderNow(): the bar, the screen with its title, the display settings, the Apex brain, the events, the mounts,
 *     the scroll reveal and focus, in the page's order; the same view drawn again wears .again and settles its
 *     entrances, except on a quiz; a question's figures are drawn once and put back while the same question is drawn
 *     unzoomed; the Apex panel is drawn again only when it is open;
 *   - the page's side: render() one line and renderNow() with the line break verify-failsafe writes after, the bodies
 *     gone, lastScreen still the page's let, every RENDER_ENV key a function or an accessor, each function an arrow into
 *     the page's function of the same name, every key the module reads handed, and RENDER_ENV made before the load first
 *     reaches render().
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
    'function applyTheme(){ Page.applyTheme(document,themeDrawn(),themeIsDark,THEME_BY_ID.daylight.bar); }'];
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
    applyTheme: /^\(\)=>applyTheme\(\)/, display: /^\(\)=>applyDisplaySettings\(\)/, hosted: /^\(\)=>apexHosted\(\)/, away: /^\(\)=>apexAway\(\)/, closePeek: /^\(\)=>closePeek\(\)/,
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

head('render(): a screen change takes the view transition, and nothing else does');
/* A stub for render(): a document whose startViewTransition records the callback and hands back three promises whose
   catch handlers are kept, a window whose matchMedia answers reduced motion, and an env that logs what it is asked. */
function renderWorld({ vt = true, reduced = false, last = 'home', screen = 'quiz', drawThrows = false } = {}) {
  const log = [], book = { lastScreen: last }, vts = [];
  const promise = name => ({ handlers: [], catch(f) { this.handlers.push(f); log.push(name + '.catch'); return this; } });
  const doc = {};
  if (vt) doc.startViewTransition = cb => { const t = { cb, updateCallbackDone: promise('updateCallbackDone'), ready: promise('ready'), finished: promise('finished') }; vts.push(t); log.push('startViewTransition'); return t; };
  const win = { matchMedia: q => ({ matches: reduced && /reduce/.test(q) }) };
  const env = { doc: () => doc, win: () => win, state: () => ({ screen }),
    get lastScreen() { return book.lastScreen; }, set lastScreen(v) { log.push('lastScreen=' + v); book.lastScreen = v; },
    renderNow: () => { log.push('renderNow'); if (drawThrows) throw new Error('drawn wrong'); },
    showCrashScreen: e => log.push('crash:' + (e && e.message)) };
  return { log, book, vts, doc, env };
}
{
  const w = renderWorld();
  const threw = r(() => { P.render(w.env); return 'returned'; });
  const atReturn = w.log.slice();
  ok('a screen change starts one view transition, and the draw is not made before render() returns',
     threw === 'returned' && w.vts.length === 1 && !atReturn.includes('renderNow'), J(atReturn));
  if (w.vts[0]) w.vts[0].cb();
  ok('and the draw runs in the transition\'s callback, through the page\'s renderNow', w.log.filter(x => x === 'renderNow').length === 1, J(w.log));
  ok('lastScreen is the screen now, written before the transition starts',
     w.book.lastScreen === 'quiz' && w.log.indexOf('lastScreen=quiz') > -1 && w.log.indexOf('lastScreen=quiz') < w.log.indexOf('startViewTransition'), J(w.log));
  const t = w.vts[0] || { updateCallbackDone: { handlers: [] }, ready: { handlers: [] }, finished: { handlers: [] } };
  const crash = t.updateCallbackDone.handlers[0];
  if (crash) crash(new Error('in the callback'));
  ok('a throw in the callback reaches the crash screen through updateCallbackDone', w.log.includes('crash:in the callback'), J(w.log));
  const quiet = [t.ready.handlers[0], t.finished.handlers[0]];
  ok('and ready and finished are caught, so a transition skipped by the next is no error',
     quiet.every(f => typeof f === 'function' && !String(r(() => f(new Error('AbortError')))).startsWith('THREW')) && !w.log.some(x => /crash:AbortError/.test(x)), J(w.log));
}
for (const [label, opts] of [
  ['a redraw of the same screen draws at once, with no transition', { last: 'quiz', screen: 'quiz' }],
  ['the first draw, with no screen before it, draws at once', { last: null, screen: 'home' }],
  ['with reduced motion a screen change draws at once', { reduced: true }],
  ['a document with no startViewTransition (an older Safari, the WebKit harness) draws at once', { vt: false }],
]) {
  const w = renderWorld(opts);
  P.render(w.env);
  ok(label, w.vts.length === 0 && J(w.log.filter(x => x === 'renderNow' || x === 'startViewTransition')) === J(['renderNow']), J(w.log));
}
{
  const w = renderWorld();
  P.render(w.env); if (w.vts[0]) w.vts[0].cb();
  delete w.doc.startViewTransition; w.env.state = () => ({ screen: 'stats' });
  P.render(w.env);
  ok('startViewTransition is asked for at each draw, not kept from the first', w.vts.length === 1 && w.log.filter(x => x === 'renderNow').length === 2, J(w.log));
  const t = renderWorld({ last: 'quiz', screen: 'quiz', drawThrows: true });
  const res = r(() => { P.render(t.env); return 'returned'; });
  ok('a throw in the plain draw reaches the crash screen, and render() itself does not throw', res === 'returned' && t.log.includes('crash:drawn wrong'), res + ' ' + J(t.log));
}

head('renderNow(): the draw, in the page\'s order');
/* A stub page for renderNow(): #app, the navbar, the shell, a body and a figure zone, and an env whose functions log. */
function drawWorld({ screen = 'home', q = null, zoomed = -1, aiOpen = false, zone = false, after = false } = {}) {
  const log = [], book = { lastView: '', figCache: { id: null, node: null } };
  const cls = () => { const set = new Set(); return { set, toggle(c, on) { on ? set.add(c) : set.delete(c); }, contains: c => set.has(c) }; };
  const zoneEl = zone ? { innerHTML: '', replaceWith(n) { log.push('replaceWith:' + (n === zoneEl ? 'itself' : 'cached')); } } : null;
  const world = { after }, afterEl = { innerHTML: '', replaceWith(n) { log.push('after:' + (n === afterEl ? 'itself' : 'cached')); } };
  const app = { dataset: {}, innerHTML: '', classList: cls(), querySelector: s => s === '.fig-zone' ? zoneEl : s === '.fig-after' && world.after ? afterEl : null };
  const shell = { classList: cls() }; if (aiOpen) shell.classList.set.add('ai-open');
  const nav = { innerHTML: '' };
  const doc = { getElementById: id => ({ app, navbar: nav, shell }[id] || null), body: { classList: cls() },
    querySelectorAll: () => [], querySelector: () => null };
  const S = { screen, zoomed, answered: false, mode: 'all' };
  const env = { doc: () => doc, raf: f => log.push('raf'), state: () => S,
    get lastView() { return book.lastView; }, set lastView(v) { book.lastView = v; },
    get figCache() { return book.figCache; }, set figCache(v) { book.figCache = v; },
    get offlineJob() { return { counted: false, busy: false }; }, renderQ: () => q, todayISO: () => '2026-12-22' };
  for (const n of ['buildNav', 'gnavSync', 'buildScreen', 'offlinePaint', 'display', 'syncApexBrain', 'attachEvents',
    'mountHero', 'mountHomePager', 'mountBrainLive', 'mountPhysio', 'mountLab', 'mountPractice', 'mountEcho', 'mountInk', 'mockMount', 'mountChapterBars',
    'mountRefPager', 'mountScrollReveal', 'applyFocus', 'buildAI', 'setInert', 'settleEntrances'])
    env[n] = () => { log.push(n); return n === 'buildNav' ? '<nav>' : n === 'buildScreen' ? '<screen>' : undefined; };
  env.withScreenTitle = h => { log.push('withScreenTitle'); return '<h1>' + h; };
  env.buildFigures = (q, after) => { log.push(after ? 'buildAfter' : 'buildFigures'); return '<figs ' + q.id + '>'; };
  return { world, afterEl, log, book, app, nav, doc, env, S };
}
{
  const w = drawWorld();
  P.renderNow(w.env);
  const ORDER = ['buildNav', 'gnavSync', 'buildScreen', 'withScreenTitle', 'display', 'syncApexBrain', 'attachEvents', 'mountHero',
    'mountHomePager', 'mountBrainLive', 'mountPhysio', 'mountLab', 'mountPractice', 'mountEcho', 'mountInk', 'mockMount', 'mountChapterBars', 'mountRefPager',
    'mountScrollReveal', 'applyFocus', 'raf'];
  ok('the bar, the screen with its title, the display settings, the Apex brain, the events, the mounts, the scroll reveal and focus, in order',
     J(w.log) === J(ORDER), J(w.log));
  ok('and what was drawn is in the page: the bar, the screen under its title, and which screen it is',
     w.nav.innerHTML === '<nav>' && w.app.innerHTML === '<h1><screen>' && w.app.dataset.screen === 'home');
  /* An iPad keeps the app overnight; Shared.newDay() reads this when the app is seen again. */
  ok('and the day it was drawn for', w.app.dataset.day === '2026-12-22', String(w.app.dataset.day));
  w.log.length = 0; P.renderNow(w.env);
  ok('the same view drawn again wears .again and settles its entrances', w.app.classList.contains('again') && w.log.includes('settleEntrances'), J(w.log.slice(-2)));
  const qz = drawWorld({ screen: 'quiz', q: { id: 'q1' } });
  P.renderNow(qz.env); qz.log.length = 0; P.renderNow(qz.env);
  ok('but a quiz drawn again says what is new and settles nothing', qz.app.classList.contains('again') && !qz.log.includes('settleEntrances'), J(qz.log.slice(-3)));
}
{
  const w = drawWorld({ screen: 'quiz', q: { id: 'q7' }, zone: true });
  P.renderNow(w.env);
  const first = w.log.includes('buildFigures') && w.book.figCache.id === 'q7';
  w.log.length = 0; P.renderNow(w.env);
  ok('a question\'s figures are drawn once, and put back while the same question is drawn unzoomed',
     first && !w.log.includes('buildFigures') && w.log.includes('replaceWith:itself'), J(w.log));
  w.S.zoomed = 0; w.log.length = 0; P.renderNow(w.env);
  ok('and drawn again when a figure is zoomed', w.log.includes('buildFigures'), J(w.log));
  /* The commentary's figures arrive with the answer, under it; the question's own stay the node they were, ink and all. */
  { const a = drawWorld({ screen: 'quiz', q: { id: 'q7' }, zone: true }); P.renderNow(a.env);
    const early = a.log.includes('buildAfter'); a.log.length = 0; a.world.after = true; P.renderNow(a.env); const answered = a.log.filter(l => /build(After|Figures)|replaceWith|after:/.test(l));
    ok('the commentary\'s figures are drawn when the answer brings them, and the question\'s are put back, not drawn again', !early && J(answered) === J(['replaceWith:itself', 'buildAfter']) && a.afterEl.innerHTML === '<figs q7>', J(answered));
    a.log.length = 0; P.renderNow(a.env);
    ok('and a later draw of the same answer puts both back', a.log.includes('after:itself') && !a.log.includes('buildAfter') && !a.log.includes('buildFigures'), J(a.log.filter(l => /build(After|Figures)|replaceWith|after:/.test(l)))); }
  const none = drawWorld(); none.book.figCache = { id: 'q7', node: {} }; P.renderNow(none.env);
  ok('a screen with no question lets the kept figures go', none.book.figCache.id === null);
  const open = drawWorld({ aiOpen: true }); P.renderNow(open.env);
  ok('the Apex panel is drawn again only when it is open', open.log.includes('buildAI') && !drawWorld().log.includes('buildAI') && (() => { const c = drawWorld(); P.renderNow(c.env); return !c.log.includes('buildAI'); })());
}

head('the page hands its draw to this');
{
  ok('render() is one line into Page, and renderNow() hands over with the line break verify-failsafe writes after',
     count('function render(){ Page.render(RENDER_ENV); }') === 1 && count('function renderNow(){\n  Page.renderNow(RENDER_ENV);\n}') === 1
     && count('function render(') === 1 && count('function renderNow(') === 1);
  ok('the draw\'s bodies are no longer in the page, and lastScreen is still its let',
     count('startViewTransition') === 0 && count("bar.innerHTML=buildNav()") === 0 && count('let lastScreen=null;') === 1 && count('let lastView=') === 1 && count('let figCache=') === 1);
  const envText = (pg.match(/const RENDER_ENV=\{([\s\S]*?)\};\n/) || [])[1] || '';
  const parts = []; { let depth = 0, cur = ''; for (const ch of envText) { if ('({['.includes(ch)) depth++; if (')}]'.includes(ch)) depth--; if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) parts.push(cur.trim()); }
  const bad = parts.filter(p => !/^(get|set) \w+\(\w*\)\{/.test(p) && !/^\w+:(\(\w*(,\w+)*\)|\w+)=>/.test(p));
  ok('every RENDER_ENV key is a function or a getter and setter, never a value', parts.length > 0 && bad.length === 0, bad.join(' | ') || parts.length + ' keys');
  /* A fixed key of the design's list goes by that key, into the page's function it names: display is applyDisplaySettings. */
  const FIXED = { display: 'applyDisplaySettings' };
  const BROWSER = { doc: /^\(\)=>document$/, win: /^\(\)=>window$/, raf: /^(\w+)=>requestAnimationFrame\(\1\)$/, state: /^\(\)=>S$/ };
  const notSame = parts.filter(p => /^\w+:/.test(p)).filter(p => {
    const key = p.slice(0, p.indexOf(':')), val = p.slice(p.indexOf(':') + 1);
    if (BROWSER[key]) return !BROWSER[key].test(val);
    const m = val.match(/^\(?([\w,]*)\)?=>(\w+)\(([\w,]*)\)$/);
    return !m || m[2] !== (FIXED[key] || key) || m[1] !== m[3];
  });
  ok('each function in it is an arrow into the page\'s function of the same name (display, the fixed key, into applyDisplaySettings), so a swap of one reaches the draw', notSame.length === 0, notSame.join(' | '));
  const names = new Set(parts.map(p => (p.match(/^(?:(?:get|set) )?(\w+)/) || [])[1]));
  const modText = blankComments(read('src/app/page.js'));
  const body = (modText.match(/function render\(env\)\{[\s\S]*?\n\}\n\nfunction renderNow\(env\)\{[\s\S]*?\n\}\n/) || [''])[0];
  const used = [...new Set([...body.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))];
  ok('and it hands every key the draw reads', body.length > 0 && used.length > 10 && used.every(k => names.has(k)), 'missing: ' + used.filter(k => !names.has(k)).join(' '));
  /* The map says where the load first reaches render(); RENDER_ENV must be made above it. */
  const map = read('docs/SHELL-MAP.md');
  const first = +((map.match(/^- `render` \(line \d+\): first at line (\d+)/m) || [])[1] || 0);
  const envLine = raw.slice(0, raw.indexOf('const RENDER_ENV={')).split('\n').length;
  ok('RENDER_ENV is made above the first statement that reaches render() as the script loads', first > 0 && envLine > 0 && envLine < first, `RENDER_ENV at ${envLine}, first reach at ${first}`);
}

head('display(): the reading settings on the screen as it is');
/* A stub page for display(): <html>, #app with its classes, width and padding, a question card with its text size, an
   explanation and a figure row where asked for, and an env whose functions log what they were asked, in order. */
function dispWorld({ width = 'standard', layout = 'split', app = true, card = true, font = '20px', reveal = false, figs = false, clientWidth = 2000, padL = '10px', padR = '14px' } = {}) {
  const log = [];
  const set = new Set();
  const html = { dataset: {} };
  Object.defineProperty(html.dataset, 'readingWidth', { set(v) { log.push('width ' + v); this._w = v; }, get() { return this._w; }, enumerable: true });
  const appEl = app ? { id: 'app', clientWidth, classList: { toggle(c, on) { log.push('toggle ' + c + ' ' + on); on ? set.add(c) : set.delete(c); }, contains: c => set.has(c) },
    querySelector: q => (q === '.reading-figs' ? (figs ? { figs: 1 } : null) : null) } : null;
  const cardEl = card ? { card: 1 } : null;
  const doc = { documentElement: html,
    getElementById: id => { log.push('find #' + id); return id === 'app' ? appEl : null; },
    querySelector: q => { log.push('query ' + q); return q === '.q-card' ? cardEl : q === '.reveal-card' ? (reveal ? { reveal: 1 } : null) : null; } };
  const env = { doc: () => doc,
    getComputedStyle: el => { log.push('style ' + (el === cardEl ? 'card' : el === appEl ? 'app' : '?')); return el === cardEl ? { fontSize: font } : { paddingLeft: padL, paddingRight: padR }; },
    displaySettings: () => { log.push('displaySettings'); return { width, layout }; },
    syncRailShown: () => log.push('syncRailShown') };
  return { log, set, html, env, run: () => { try { P.display(env); return 'ok'; } catch (err) { return 'THREW ' + err.message; } } };
}
{
  const widths = ['narrow', 'standard', 'wide', 'full'].map(width => { const w = dispWorld({ width }); w.run(); return w.html.dataset.readingWidth; });
  ok('each width the settings hold is written on <html>', J(widths) === J(['narrow', 'standard', 'wide', 'full']), J(widths));

  const cls = o => { const w = dispWorld(o); const r = w.run(); return r === 'ok' ? [...w.set].sort().join(' ') || '(none)' : r; };
  const split = cls({ layout: 'split', reveal: true }), focused = cls({ layout: 'focused', reveal: true }), noReveal = cls({ layout: 'split', reveal: false });
  ok('split with an explanation on screen and room: laid out wide, and split', split === 'reading-split reading-wide-layout', split);
  ok('focused, or split with no explanation on screen: neither', focused === '(none)' && noReveal === '(none)', focused + ' / ' + noReveal);
  const narrow = cls({ layout: 'split', reveal: true, clientWidth: 600 });
  ok('split with an explanation but no room for two columns: wide, not split', narrow === 'reading-wide-layout', narrow);

  /* 20px text: 56em is 1120px, and 24px more; #app's padding is 10 + 14. So the edge is a clientWidth of 1168. */
  const edge = cw => cls({ layout: 'focused', figs: true, clientWidth: cw });
  ok('fig-split at the edge of 56em + 24px, inside the padding: on at 1168, off at 1167, on at 1169',
     edge(1168) === 'fig-split' && edge(1167) === '(none)' && edge(1169) === 'fig-split', [1167, 1168, 1169].map(edge).join(' / '));
  ok('and only for a figure question', cls({ layout: 'focused', figs: false, clientWidth: 3000 }) === '(none)');
  const three = cls({ layout: 'split', reveal: true, figs: true, clientWidth: 3000 });
  ok('not while the explanation stands beside the question: split, and no fig-split', three === 'reading-split reading-wide-layout', three);

  /* With no question card the text size is 16px: 896 + 24, and the 24px of padding: the edge is 944. */
  const bare = cw => cls({ layout: 'focused', card: false, figs: true, clientWidth: cw });
  ok('with no .q-card the size is 16px: fig-split on at 944, off at 943', bare(944) === 'fig-split' && bare(943) === '(none)', bare(943) + ' / ' + bare(944));
  const none = dispWorld({ app: false, reveal: true, figs: true });
  const nr = none.run();
  ok('with no #app: no error, the width still written, nothing toggled, and the rail still synced',
     nr === 'ok' && none.html.dataset.readingWidth === 'standard' && !none.log.some(l => l.startsWith('toggle')) && none.log[none.log.length - 1] === 'syncRailShown', nr + ' ' + J(none.log));

  const w = dispWorld({ layout: 'split', reveal: true, figs: true });
  w.run();
  ok('syncRailShown is called last, and once', w.log[w.log.length - 1] === 'syncRailShown' && w.log.filter(l => l === 'syncRailShown').length === 1, J(w.log.slice(-3)));
  ok('in the page\'s order: the settings, the width, #app and the card found, the card measured, the layout, the split, then the figures, then the rail',
     J(w.log) === J(['displaySettings', 'width standard', 'find #app', 'query .q-card', 'style card', 'query .reveal-card', 'toggle reading-wide-layout true', 'query .reveal-card', 'style app', 'style app',
       'toggle reading-split true', 'toggle fig-split false', 'syncRailShown']), J(w.log));
}

head('the page hands its display settings to this');
{
  const LINE = 'function applyDisplaySettings(){ return Page.display(DISPLAY_ENV); }';
  ok('applyDisplaySettings() is one line into Page.display, handed DISPLAY_ENV, defined once', count(LINE) === 1 && count('function applyDisplaySettings(') === 1, count(LINE) + ' of that line');
  const GONE = ["h.dataset.readingWidth=v.width;", "app.classList.toggle('fig-split'", "app.classList.toggle('reading-split'"];
  ok('and its body is no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 26) + ':' + count(t)).join(' '));
  const ENV = (pg.match(/const DISPLAY_ENV=\{[^\n]*\};/) || [''])[0];
  const WANT = 'const DISPLAY_ENV={doc:()=>document,getComputedStyle:el=>getComputedStyle(el),displaySettings:()=>displaySettings(),syncRailShown:()=>syncRailShown()};';
  ok('DISPLAY_ENV lends the document, getComputedStyle, displaySettings() and syncRailShown(), each an arrow into the page\'s own, and nothing else',
     ENV === WANT && count('const DISPLAY_ENV=') === 1, ENV.slice(0, 160));
  /* Each is one line into its module since E1 parts 7g (Page.displaySettings) and 7i (Rail.syncRailShown); DISPLAY_ENV reaches them by the page's names. */
  ok('displaySettings() and syncRailShown() keep their page names, declared once', count('function displaySettings(){') === 1 && count('function syncRailShown(){') === 1);
  const map = read('docs/SHELL-MAP.md');
  const first = +((map.match(/^- `render` \(line \d+\): first at line (\d+)/m) || [])[1] || 0);
  const envLine = raw.slice(0, raw.indexOf('const DISPLAY_ENV={')).split('\n').length;
  const slotLine = raw.slice(0, raw.indexOf('@@SLOT[src:src/app/page.js]@@')).split('\n').length;
  ok('the module\'s slot and DISPLAY_ENV both stand above the first line that reaches the draw, and so applyDisplaySettings(), as the script loads',
     first > 0 && slotLine > 1 && envLine > slotLine && envLine < first, `slot at ${slotLine}, DISPLAY_ENV at ${envLine}, first reach at ${first}`);
  /* The page's own line and env, run over stand-ins named as the page names them, with this module as Page. */
  const ran = (() => {
    const calls = [], set = new Set();
    const app = { clientWidth: 1168, classList: { toggle: (c, on) => { calls.push(c + ' ' + on); on ? set.add(c) : set.delete(c); }, contains: c => set.has(c) }, querySelector: q => (q === '.reading-figs' ? {} : null) };
    const card = {};
    const c2 = { calls, Page: P, document: { documentElement: { dataset: {} }, getElementById: id => (id === 'app' ? app : null), querySelector: q => (q === '.q-card' ? card : null) },
      getComputedStyle: el => (calls.push('style'), el === card ? { fontSize: '20px' } : { paddingLeft: '10px', paddingRight: '14px' }),
      displaySettings: () => (calls.push('displaySettings'), { width: 'wide', layout: 'focused' }), syncRailShown: () => calls.push('syncRailShown') };
    vm.createContext(c2);
    try { vm.runInContext(ENV.replace(/^const /, 'var ') + '\n' + LINE + '\napplyDisplaySettings();', c2); } catch (err) { return 'THREW ' + err.message; }
    return J(calls) + ' ' + c2.document.documentElement.dataset.readingWidth;
  })();
  ok('and the page\'s own line and env, run, reach the page\'s displaySettings(), getComputedStyle and syncRailShown()',
     ran === J(['displaySettings', 'style', 'reading-wide-layout false', 'reading-split false', 'style', 'style', 'fig-split true', 'syncRailShown']) + ' wide', ran);
}

head('moved from the page in E1, part 7g: reading, theme and focus');
{
  /* A world: page.js with a stub document root that records its attributes, a stub localStorage, and frames and timers
     held by hand. */
  const world = (store = {}, extra = {}) => {
    const attrs = {}, style = {}, calls = [];
    const root = { setAttribute: (k, v) => { attrs[k] = String(v); }, removeAttribute: k => { delete attrs[k]; }, hasAttribute: k => k in attrs, getAttribute: k => (k in attrs ? attrs[k] : null),
      style: { setProperty: (k, v) => { style[k] = v; }, removeProperty: k => { delete style[k]; } } };
    const els = {}, frames = [], timers = [];
    const document = { documentElement: root, getElementById: id => els[id] || null, querySelectorAll: () => [], body: { children: [] } };
    const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
    const c = Object.assign({ document, localStorage, requestAnimationFrame: f => (frames.push(f), frames.length), setTimeout: (f, ms) => timers.push([f, ms]),
      getComputedStyle: () => ({ getPropertyValue: () => extra.card || '' }), calls }, extra.globals || {});
    c.window = c; vm.createContext(c); vm.runInContext(read('src/app/page.js'), c);
    return { P: c.Page, attrs, style, store, els, frames, timers, calls, c };
  };
  const R = { READ_KEY: () => 'RK', READ_SIZES: () => ['Standard', 'Large', 'Larger', 'Largest'], WIDTH_KEY: () => 'WK', READ_WIDTHS: () => ['Narrow', 'Medium', 'Wide', 'Full'],
    WIDTH_DEFAULT: () => 2, DISPLAY_KEY: () => 'DK' };
  const renv = (w, log) => Object.assign({}, R, { readSize: () => w.P.readSize(renv(w, log)), readWidth: () => w.P.readWidth(renv(w, log)), applyReadSize: () => { log.push('applyReadSize'); w.P.applyReadSize(renv(w, log)); },
    applyReadWidth: () => { log.push('applyReadWidth'); w.P.applyReadWidth(renv(w, log)); }, readingAnchor: () => (log.push('anchor'), () => log.push('restore')), applyDisplaySettings: () => log.push('display') });
  const sizes = ['2', 'x', '7', '-1', '1.5'].map(v => { const w = world({ RK: v }); return w.P.readSize(renv(w, [])); });
  ok('the text size is the stored step, and Standard for anything that is not one', J(sizes) === J([2, 0, 0, 0, 0]), J(sizes));
  const widths = [null, '', '0', '3', '9'].map(v => { const w = world(v === null ? {} : { WK: v }); return w.P.readWidth(renv(w, [])); });
  ok('the reading width is the stored step, and Wide for nothing, a blank or anything else', J(widths) === J([2, 2, 0, 3, 2]), J(widths));
  { const w = world({ RK: '3' }); w.P.applyReadSize(renv(w, [])); const on = w.attrs['data-read']; const v = world({}); v.P.applyReadSize(renv(v, []));
    ok('a size is data-read on <html>, and Standard is no attribute at all', on === '3' && !('data-read' in v.attrs), J([on, v.attrs])); }
  { const w = world({ WK: '0' }); w.P.applyReadWidth(renv(w, [])); ok('the width is data-width on <html>', w.attrs['data-width'] === '0', J(w.attrs)); }
  { const w = world({}), log = []; w.P.setReadSize(2, renv(w, log));
    ok('choosing a size: the place is held, the size kept, applied, the reading settings measured, the place put back, in that order', w.store.RK === '2' && J(log) === J(['anchor', 'applyReadSize', 'display', 'restore']) && w.attrs['data-read'] === '2', J(log) + ' ' + J(w.store));
    w.P.setReadSize(0, renv(w, [])); const back = 'RK' in w.store;
    const v = world({}), vlog = []; v.P.setReadSize(9, renv(v, vlog));
    ok('Standard removes the stored size, and a step that is not one does nothing', !back && vlog.length === 0 && J(v.store) === '{}', J([back, vlog])); }
  { const w = world({ WK: '0' }), log = []; w.P.setReadWidth(2, renv(w, log));
    ok('choosing Wide removes the stored width; another is kept; each held, applied and measured in order', !('WK' in w.store) && J(log) === J(['anchor', 'applyReadWidth', 'display', 'restore']) && (w.P.setReadWidth(3, renv(w, [])), w.store.WK === '3'), J(w.store) + ' ' + J(log)); }
  { const ds = (store) => { const w = world(store); return J(w.P.displaySettings(renv(w, []))); };
    ok('the display settings: focused unless split is stored, the width named, the pencil off unless on, and storage that does not parse is nothing',
       ds({}) === J({ layout: 'focused', width: 'wide', pencil: 'off' }) && ds({ DK: '{"layout":"split","pencil":"on"}', WK: '0' }) === J({ layout: 'split', width: 'narrow', pencil: 'on' }) && ds({ DK: '{oops' }) === J({ layout: 'focused', width: 'wide', pencil: 'off' }),
       ds({ DK: '{"layout":"split","pencil":"on"}', WK: '0' })); }
  { const w = world({}), log = []; const e = Object.assign({}, R, { applyDisplaySettings: () => log.push('display') });
    w.P.scheduleDisplay(e); w.P.scheduleDisplay(e); const asked = w.frames.length; w.frames[0](); w.P.scheduleDisplay(e);
    ok('the display is measured once a frame however many ask, and asked again after', asked === 1 && J(log) === J(['display']) && w.frames.length === 2, J([asked, log, w.frames.length])); }
  { const w = world({ 'systole.tune': 'x', 'systole.display': '{"brightness":1,"layout":"split"}' }); w.style.filter = 'x'; w.P.clearTune();
    ok('brightness and contrast are cleared once: the tune gone, the display\'s brightness gone and its layout kept, the root unfiltered',
       !('systole.tune' in w.store) && w.store['systole.display'] === '{"layout":"split"}' && !('filter' in w.style), J(w.store)); }

  const T = (w, S, log, over = {}) => Object.assign({ S: () => S, save: () => log.push('save'), render: () => log.push('render'), applyTheme: () => log.push('applyTheme'), themeIsDark: () => true,
    themeFollowsSystem: () => true, notifyThemeRenderers: () => log.push('notify'), themeSystemChanged: () => log.push('systemChanged'), refreshSettingsThemes: () => log.push('refresh'),
    heroHeart3d: () => undefined, twelve: () => undefined, physio: () => undefined }, over);
  { const w = world(); const S = { focusMode: true, screen: 'quiz' }; w.P.applyFocus(T(w, S, [])); const on = w.attrs['data-focus'];
    S.screen = 'home'; w.P.applyFocus(T(w, S, []));
    ok('focus mode is data-focus only while it is on and the quiz is the screen', on === '1' && !('data-focus' in w.attrs), J([on, w.attrs])); }
  { const w = world(), log = [], S = { focusMode: false }; w.P.toggleFocusMode(T(w, S, log));
    ok('toggling focus mode flips it, saves and draws', S.focusMode === true && J(log) === J(['save', 'render']), J(log)); }
  { const w = world(), told = []; const r = n => ({ setDark: d => told.push(n + ' ' + d) });
    w.P.notifyThemeRenderers(T(w, {}, [], { heroHeart3d: () => r('heart'), twelve: () => r('twelve'), physio: () => undefined, themeIsDark: () => false }));
    ok('the renderers that exist are told whether the theme is dark; one not made is passed over', J(told) === J(['heart false', 'twelve false']), J(told)); }
  { const safe = f => { try { f(); } catch (err) { return 'THREW ' + err.message; } };
    const w = world(), log = []; safe(() => w.P.themeSystemChanged(T(w, {}, log))); const v = world(), vlog = []; safe(() => v.P.themeSystemChanged(T(v, {}, vlog, { themeFollowsSystem: () => false })));
    const x = world(), xlog = []; const threw = safe(() => x.P.themeSystemChanged(T(x, {}, xlog, { render: () => { xlog.push('render'); throw new Error('mid-draw'); } }))); if (threw) xlog.push(threw);
    ok('the system\'s change is followed only by a theme that follows it: applied, drawn, the renderers told; a draw that throws does not stop the renderers',
       J(log) === J(['applyTheme', 'render', 'notify']) && vlog.length === 0 && J(xlog) === J(['applyTheme', 'render', 'notify']), J([log, vlog, xlog])); }
  { const heard = []; const mq = { addEventListener: (t, f) => heard.push(['add', t, f]) };
    const w = world({}, { globals: { matchMedia: q => (heard.push(['q', q]), mq) } });
    const e = T(w, {}, []); const got = w.P.watchSystemTheme(e);
    const old = world({}, { globals: { matchMedia: () => ({ addListener: f => heard.push(['old', f]) }) } }); const e2 = T(old, {}, []); old.P.watchSystemTheme(e2);
    const none = world({}, { globals: {} }); const n = none.P.watchSystemTheme(T(none, {}, []));
    ok('the system\'s scheme is watched with the page\'s themeSystemChanged, by addEventListener or, before Safari 14, addListener; none without matchMedia',
       got === mq && J((heard[0] || []).slice(0, 2)) === J(['q', '(prefers-color-scheme: dark)']) && J((heard[1] || []).slice(0, 2)) === J(['add', 'change']) && (heard[1] || [])[2] === e.themeSystemChanged
         && J((heard[2] || []).slice(0, 2)) === J(['old', e2.themeSystemChanged]) && n === null, J(heard.map(h => h.slice(0, 2)))); }
  { const w = world(), log = [], S = { theme: 'a' }; w.P.setTheme('midnight', T(w, S, log)); const open = world(); open.els.generalSettings = {}; const olog = [];
    open.P.setTheme('b', T(open, {}, olog));
    ok('a theme chosen: kept, applied, saved, the page drawn and the renderers told; Settings\' own rows redrawn only while it is open',
       S.theme === 'midnight' && J(log) === J(['applyTheme', 'save', 'render', 'notify']) && J(olog) === J(['applyTheme', 'save', 'refresh', 'render', 'notify']), J([log, olog])); }
  { const g = card => { const w = world({}, { card }); w.P.glassSync({ GLASS_ALPHA: () => 0.62 }); return w.style['--card-glass']; };
    ok('the glass is the theme\'s card at the alpha it is handed, from #rgb, #rrggbb or rgb(), and none for a colour it cannot read',
       g('#fff') === 'rgba(255,255,255,0.62)' && g('#102030') === 'rgba(16,32,48,0.62)' && g('rgb(1, 2, 3)') === 'rgba(1,2,3,0.62)' && g('var(--x)') === undefined, J([g('#fff'), g('#102030'), g('rgb(1, 2, 3)'), g('var(--x)')])); }
  { const w = world({}, { card: '#6366F1' }); const ink = (hex, dark) => w.P.chInk(hex, { themeIsDark: () => dark });
    ok('a chapter\'s ink is its colour taken towards white on a dark theme and towards slate on a light one; a colour it cannot read is the teal ink',
       ink('#000000', true) === '#737373' && ink('#ffffff', false) === '#93979f' && ink('var(--chapter-x)', false) === '#3d4297' && ink('red', false) === 'var(--teal-ink)', J([ink('#000000', true), ink('#ffffff', false), ink('var(--chapter-x)', false), ink('red', false)])); }
  { const mk = tab => { const a = {}; if (tab !== undefined) a.tabindex = tab; return { a, hasAttribute: k => k in a, getAttribute: k => (k in a ? a[k] : null), setAttribute: (k, v) => { a[k] = String(v); }, removeAttribute: k => { delete a[k]; }, closest: () => null }; };
    const kids = [mk(), mk('3')];
    const el = Object.assign(mk(), { querySelectorAll: () => kids });
    const w = world({}, { globals: { HTMLElement: function () {} } }); w.c.HTMLElement.prototype = {};
    w.P.inert(el, true); const during = J([el.inert, el.a.inert, kids.map(k => [k.a.tabindex, k.a['data-inert-tab']])]);
    w.P.inert(el, false); const after = J([el.inert, 'inert' in el.a, kids.map(k => [k.a.tabindex, 'data-inert-tab' in k.a])]);
    ok('where the browser has no inert, each focusable inside is taken out of the tab order and given back as it was', during === J([true, '', [['-1', 'none'], ['-1', '3']]]) && after === J([false, false, [[undefined, false], ['3', false]]]), during + ' ' + after);
    ok('and no element is no error', (() => { try { w.P.inert(null, true); return true; } catch (_) { return false; } })()); }
  { const w = world(); const k = ev => w.P.keysSeen(Object.assign({ isTrusted: true, key: 'a', target: { tagName: 'DIV' } }, ev));
    k({ key: 'Shift' }); k({ metaKey: true }); k({ target: { tagName: 'INPUT' } }); k({ isTrusted: false }); const before = J([w.attrs, w.store]);
    k({});
    ok('the keyboard hints are offered once a real key is pressed outside a field, a modifier alone or a synthetic key saying nothing, and the device keeps it',
       before === J([{}, {}]) && w.attrs['data-keys'] === '1' && w.store['systole.keys'] === '1', before + ' ' + J([w.attrs, w.store])); }
  { const w = world(); const sp = { classList: { add: c => w.calls.push('add ' + c) }, parentNode: {}, remove: () => w.calls.push('remove') }; w.els.splash = sp;
    w.P.dismissSplash(); const before = w.calls.length; w.frames[0](); w.timers[0][0]();
    const none = world(); none.P.dismissSplash();
    ok('the splash fades on the next frame and is taken out after its fade; a page without one is left alone', before === 0 && J(w.calls) === J(['add gone', 'remove']) && w.timers[0][1] === 520 && none.frames.length === 0, J(w.calls)); }

  const page = blankComments(read('app/systole.html'));
  const count = t => page.split(t).length - 1;
  const LINES = ['function readSize(){ return Page.readSize(READING_ENV); }', 'function applyReadSize(){ Page.applyReadSize(READING_ENV); }', 'function setReadSize(n){ Page.setReadSize(n,READING_ENV); }',
    'function readWidth(){ return Page.readWidth(READING_ENV); }', 'function applyReadWidth(){ Page.applyReadWidth(READING_ENV); }', 'function setReadWidth(n){ Page.setReadWidth(n,READING_ENV); }',
    'function clearTune(){ Page.clearTune(); }', 'function readingAnchor(){ return Page.readingAnchor(); }', 'function displaySettings(){ return Page.displaySettings(READING_ENV); }',
    'const scheduleDisplaySettings=()=>Page.scheduleDisplay(READING_ENV);', 'function applyFocus(){ Page.applyFocus(THEME_ENV); }', 'function toggleFocusMode(){ Page.toggleFocusMode(THEME_ENV); }',
    'function notifyThemeRenderers(){ Page.notifyThemeRenderers(THEME_ENV); }', 'function themeSystemChanged(){ Page.themeSystemChanged(THEME_ENV); }',
    'function watchSystemTheme(){ return Page.watchSystemTheme(THEME_ENV); }', 'function setTheme(id){ Page.setTheme(id,THEME_ENV); }', 'function glassSync(){ Page.glassSync(GLASS_ENV); }',
    'function setInert(el,on){ Page.inert(el,on); }', 'function keysSeen(ev){ Page.keysSeen(ev); }', 'function chInk(hex){ return Page.chInk(hex,THEME_ENV); }', 'function dismissSplash(){ Page.dismissSplash(); }'];
  ok('the page keeps each of the twenty-one names as one line into Page', LINES.every(l => count(l) === 1), LINES.filter(l => count(l) !== 1).join(' | '));
  const GONE = ['let displayRaf', "'(prefers-color-scheme: dark)').matches)?", "'Text size: '", "'Reading width: '", "ev.isTrusted", "'--card-glass'", 'data-inert-tab'];
  ok('and keeps none of their bodies', GONE.every(t => count(t) === 0), GONE.filter(t => count(t)).join(' '));
  /* Each env, read from the page and run over stand-ins for the page's names. */
  const envOf = name => (page.match(new RegExp('const ' + name + '=\\{[\\s\\S]*?\\};\\n')) || [''])[0];
  const PAGE_NAMES = ['readSize', 'applyReadSize', 'readWidth', 'applyReadWidth', 'readingAnchor', 'applyDisplaySettings', 'save', 'render', 'applyTheme', 'themeIsDark', 'themeFollowsSystem',
    'notifyThemeRenderers', 'themeSystemChanged', 'refreshSettingsThemes'];
  const ec = { calls: [] }; vm.createContext(ec);
  vm.runInContext(PAGE_NAMES.map(n => `function ${n}(){ calls.push('${n}'); return '${n}'; }`).join('\n') + "\nvar READ_KEY='RK', READ_SIZES='RS', WIDTH_KEY='WK', READ_WIDTHS='RW', WIDTH_DEFAULT=2, DISPLAY_KEY='DK', S={s:1}, GLASS_ALPHA=0.5, heroHeart3d='H', physio='PH';\n"
    + ['READING_ENV', 'THEME_ENV', 'GLASS_ENV'].map(n => envOf(n).replace(/^const /, 'var ')).join('\n'), ec);
  const run = (env, keys) => keys.map(k => { try { return ec[env][k](); } catch (err) { return 'THREW ' + err.message; } });
  const rk = ['READ_KEY', 'READ_SIZES', 'WIDTH_KEY', 'READ_WIDTHS', 'WIDTH_DEFAULT', 'DISPLAY_KEY', 'readSize', 'applyReadSize', 'readWidth', 'applyReadWidth', 'readingAnchor', 'applyDisplaySettings'];
  const tk = ['S', 'save', 'render', 'applyTheme', 'themeIsDark', 'themeFollowsSystem', 'notifyThemeRenderers', 'themeSystemChanged', 'refreshSettingsThemes', 'heroHeart3d', 'twelve', 'physio'];
  ok('READING_ENV, read from the page and run, hands the page\'s keys and lists and reaches each page name',
     J(run('READING_ENV', rk)) === J(['RK', 'RS', 'WK', 'RW', 2, 'DK', 'readSize', 'applyReadSize', 'readWidth', 'applyReadWidth', 'readingAnchor', 'applyDisplaySettings']), J(run('READING_ENV', rk)));
  ok('THEME_ENV, read from the page and run, hands S, reaches each page name, and asks for each renderer, a missing one undefined',
     J(run('THEME_ENV', tk)) === J([{ s: 1 }, 'save', 'render', 'applyTheme', 'themeIsDark', 'themeFollowsSystem', 'notifyThemeRenderers', 'themeSystemChanged', 'refreshSettingsThemes', 'H', null, 'PH']), J(run('THEME_ENV', tk)));
  ok('GLASS_ENV hands the page\'s alpha', J(run('GLASS_ENV', ['GLASS_ALPHA'])) === J([0.5]));
  const MOD = read('src/app/page.js'), moved = MOD.slice(MOD.indexOf('/* Moved from the page in E1, part 7g'), MOD.indexOf('/* Moved from the page in E1, part 7j'));
  const asked = [...new Set([...moved.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...new Set(['READING_ENV', 'THEME_ENV', 'GLASS_ENV'].flatMap(n => [...envOf(n).matchAll(/[{,]\s*(\w+):/g)].map(m => m[1])))].sort();
  ok('every part the moved functions ask of env, the three envs give, and they give nothing more', asked.length > 0 && J(asked) === J(given), J(asked.filter(k => !given.includes(k))) + ' / ' + J(given.filter(k => !asked.includes(k))));
  const slot = page.indexOf('@@SLOT[src:src/app/page.js]@@'), glass = page.indexOf('const GLASS_ENV='), iife = page.indexOf("glassSync();\n    if(typeof MutationObserver");
  const boot = page.indexOf('\napplyReadSize();'), renvAt = page.indexOf('const READING_ENV='), tenv = page.indexOf('const THEME_ENV='), watch = page.indexOf('\nwatchSystemTheme();');
  ok('the slot stands above the glass IIFE, which runs glassSync as the script loads, with GLASS_ENV between; READING_ENV above the boot\'s applyReadSize(); THEME_ENV above its watchSystemTheme()',
     slot >= 0 && slot < glass && glass < iife && iife > 0 && renvAt > 0 && renvAt < boot && tenv > 0 && tenv < watch, J([slot, glass, iife, renvAt, boot, tenv, watch]));
}

head('moved from the page in E1, part 7j: the crash screen, the entrances settled, the reveal, the screen\'s builder, the chapter bars, the answer\'s taps');
{
  const mk = () => { const l = {}; return { listeners: l, innerHTML: '', addEventListener(t, f) { l[t] = f; }, querySelector() { return this.btn; }, classList: { add() {} } }; };
  const world = (globals = {}) => { const c = Object.assign({ console: { error() {} } }, globals); c.window = c; vm.createContext(c); vm.runInContext(read('src/app/page.js'), c); return c; };
  { const app = mk(); app.btn = mk(); let reloaded = 0;
    const c = world({ document: { getElementById: id => (id === 'app' ? app : null), body: {} }, location: { reload: () => reloaded++ } });
    c.Page.crash(new Error('<boom>'), { e: x => String(x).replace(/</g, '&lt;') }); try { app.btn.listeners.click(); } catch (_) {}
    ok('a screen that fails is replaced by the crash screen: what went wrong escaped by the page\'s e(), and its own Reload, which reloads',
       /Something went wrong/.test(app.innerHTML) && app.innerHTML.includes('&lt;boom>') && !app.innerHTML.includes('<boom>') && reloaded === 1, app.innerHTML.slice(0, 60));
    const body = {}; const d = world({ document: { getElementById: () => { throw new Error('gone'); }, body } }); d.Page.crash('x', { e: x => x });
    ok('and if even that fails, the body is a link back to the page', /<a href="">Reload<\/a>/.test(body.innerHTML || ''), String(body.innerHTML)); }
  { const fin = []; const root = { contains: t => t !== 'outside' };
    const anim = (t, it, state = 'running') => ({ playState: state, effect: { target: t, getComputedTiming: () => ({ iterations: it }) }, finish() { fin.push(t); this.playState = 'finished'; } });
    const list = [anim('a', 1), anim('b', Infinity), anim('outside', 1), anim('c', 1, 'finished')];
    const c = world({ document: { getAnimations: () => list.filter(a => a.playState === 'running') } }); c.Page.settle(root);
    ok('a redrawn screen\'s running entrances are put at their end; one that runs for ever, one outside, and one done are left', J(fin) === J(['a']), J(fin));
    const n = world({ document: {} }); ok('and an engine that cannot list its animations is no error', (() => { try { n.Page.settle(root); return true; } catch (_) { return false; } })()); }
  { const seen = [];
    const env = { S: () => ({ screen: 'stats' }), e: x => x };
    for (const b of ['buildHome', 'buildQuiz', 'buildResults', 'buildRefs', 'buildNoteSearch', 'buildEchoScreen', 'buildMemory', 'buildStudy', 'buildSearch', 'buildAnnotations', 'buildMock', 'buildMockReport', 'buildStats', 'buildLab', 'buildPractice', 'buildSessions'])
      env[b] = () => (seen.push(b), b);
    const c = world({}); const got = c.Page.buildScreen(env); const S2 = { screen: 'nowhere' };
    ok('the screen S says is drawn by its builder, and only that one; a screen with none draws nothing', got === 'buildStats' && J(seen) === J(['buildStats']) && c.Page.buildScreen(Object.assign({}, env, { S: () => S2 })) === '', J(seen)); }
  { const frames = []; const bars = [{ dataset: { w: '40' }, style: {} }, { dataset: {}, style: {} }];
    const c = world({ document: { querySelectorAll: () => bars }, requestAnimationFrame: f => frames.push(f) });
    c.Page.mountChapterBars(); const before = bars[0].style.width; const next = () => { const f = frames.shift(); if (typeof f === 'function') f(); }; next(); const mid = bars[0].style.width; next();
    ok('the chapter bars are given their width two frames on, none without a width at 0%', before === undefined && mid === undefined && bars[0].style.width === '40%' && bars[1].style.width === '0%', J(bars.map(b => b.style.width))); }
  { const fig = { dataset: { fig: '2' }, l: {}, addEventListener(t, f) { this.l[t] = f; } }, opt = { dataset: { idx: '1' }, l: {}, addEventListener(t, f) { this.l[t] = f; } };
    const calls = []; const S = { answered: false };
    const c = world({ document: { querySelectorAll: sel => (sel === '[data-fig]' ? [fig] : sel === '[data-idx]' ? [opt] : []) } });
    const env = { S: () => S, toggleZoom: i => calls.push('zoom ' + i), selectOpt: i => calls.push('select ' + i) };
    c.Page.attachEvents(env); c.Page.attachEvents(env); fig.l.click(); opt.l.click(); S.answered = true; opt.l.click();
    ok('a figure card zooms its own figure, bound once however often the screen is wired; an option is chosen only before the answer', J(calls) === J(['zoom 2', 'select 1']) && fig.__bound === true, J(calls)); }
  const page = blankComments(read('app/systole.html'));
  const count = t => page.split(t).length - 1;
  const LINES = ['function showCrashScreen(err){ Page.crash(err,DRAW_ENV); }', 'function settleEntrances(root){ Page.settle(root); }', 'function mountScrollReveal(){ Page.mountScrollReveal(); }',
    'function buildScreen(){ return Page.buildScreen(DRAW_ENV); }', 'function mountChapterBars(){ Page.mountChapterBars(); }', 'function attachEvents(){ Page.attachEvents(DRAW_ENV); }'];
  ok('the page keeps the six as one line each into Page, and none of their state', LINES.every(l => count(l) === 1) && count('surfaceRevealObserver') === 0, LINES.filter(l => count(l) !== 1).join(' | '));
  const envText = (page.match(/const DRAW_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const M7 = read('src/app/page.js'); const part = blankComments(M7.slice(M7.indexOf('/* Moved from the page in E1, part 7j'), M7.indexOf('/* Moved from the page in E1, part 7m')));   // 7m's two are handed GO_ENV
  const asked = [...new Set([...part.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...envText.matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]).sort();
  ok('every part the six ask of env, DRAW_ENV gives, and nothing more', asked.length > 10 && J(asked) === J(given), J(asked.filter(k => !given.includes(k))) + ' / ' + J(given.filter(k => !asked.includes(k))));
  const fnKeys = given.filter(k => k !== 'S' && k !== 'e');
  const ec = { calls: [] }; vm.createContext(ec);
  const ran = (() => { try { vm.runInContext(fnKeys.map(n => `function ${n}(){ calls.push('${n} ' + JSON.stringify([].slice.call(arguments))); return '${n}'; }`).join('\n')
      + "\nvar S='S'; function e(x){ return 'E' + x; }\n" + envText.replace(/^const /, 'var '), ec);
    const E = ec.DRAW_ENV; return J([E.S(), E.e('x'), fnKeys.every(k => E[k](3) === k), ec.calls.filter(c => / \[3\]$/.test(c)).map(c => c.split(' ')[0]).sort()]); } catch (err) { return 'THREW ' + err.message; } })();
  ok('DRAW_ENV, read from the page and run, hands S and the page\'s e(), each builder reaches the page\'s, and the two handlers are handed what they are given',
     ran === J(['S', 'Ex', true, ['selectOpt', 'toggleZoom']]), ran);
}

summarised = true;
head('moved from the page in E1, part 7m: the ways to Home, the Lab, Practice and Labs, and the focus put on a thing');
{
  /* The four ways out over GO_ENV, each module run in a context of its own. */
  const mod = (file, name) => { const c = { module: { exports: {} } }; vm.createContext(c); try { vm.runInContext(read(file), c); } catch (_) {} return c[name] || c.module.exports[name] || {}; };   // practicescreen.js writes itself on module.exports where there is no window
  const world = (o = {}) => {
    const log = [], S = Object.assign({ screen: 'quiz', selected: 2, answered: true, zoomed: 1 }, o.S || {});
    let home = o.homePage || 0;
    const env = { S: () => S, render: () => log.push('render'), toTop: () => log.push('top'), goHome: () => log.push('goHome'),
      get closePeek() { return o.noPeek ? undefined : () => log.push('closePeek'); }, get homePage() { return home; }, set homePage(v) { home = v; log.push('homePage ' + v); } };
    return { env, S, log, home: () => home };
  };
  const safe = f => { try { f(); return ''; } catch (e) { return 'THREW ' + e.message; } };
  { const w = world(); const e = safe(() => mod('src/app/page.js', 'Page').goHome(w.env));
    ok('Home: any open peek closed, the answer state put down, Home drawn and the page to the top', !e && J(w.log) === J(['closePeek', 'render', 'top'])
       && w.S.screen === 'home' && w.S.selected === null && w.S.answered === false && w.S.zoomed === -1, e + J([w.log, w.S]));
    const n = world({ noPeek: true }); const e2 = safe(() => mod('src/app/page.js', 'Page').goHome(n.env));
    ok('and with no peek to close, the same without it', !e2 && J(n.log) === J(['render', 'top']) && n.S.screen === 'home', e2 + J(n.log)); }
  { const a = world(), b = world(), c = world({ homePage: 0 });
    const e = safe(() => { mod('src/app/rhythmlab.js', 'RhythmLabScreen').goLab(a.env); mod('src/app/practicescreen.js', 'PracticeScreen').goPractice(b.env); mod('src/app/home.js', 'HomeScreen').goLabs(c.env); });
    ok('the Lab and Practice are each their screen, drawn, to the top; Labs is Home\'s third page, by Home', !e && a.S.screen === 'lab' && J(a.log) === J(['render', 'top'])
       && b.S.screen === 'practice' && J(b.log) === J(['render', 'top']) && c.home() === 2 && J(c.log) === J(['homePage 2', 'goHome']), e + J([a.log, b.log, c.log])); }
  { const calls = []; const el = { focus: o => { calls.push(J(o)); if (o) throw new Error('old'); } };
    const c = { document: { querySelector: s => (s === '#x' ? el : null) } }; c.window = c; vm.createContext(c); vm.runInContext(read('src/app/page.js'), c);
    const e = safe(() => { c.Page.focusEl('#x'); c.Page.focusEl('#none'); });
    ok('the focus is put on what is asked for without scrolling, or plainly where that is refused; nothing found, no error', !e && J(calls) === J(['{"preventScroll":true}', undefined]), e + J(calls)); }
  const app = blankComments(read('app/systole.html'));
  const LINES = ['function goHome(){ Page.goHome(GO_ENV); }', 'function focusEl(sel){ Page.focusEl(sel); }', 'function goLab(){ RhythmLabScreen.goLab(GO_ENV); }',
    'function goPractice(to){ PracticeScreen.goPractice(GO_ENV,to); }', 'function goLabs(){ HomeScreen.goLabs(GO_ENV); }'];
  ok('the page keeps the five as one line each into their modules', LINES.every(l => app.split(l).length === 2), LINES.filter(l => app.split(l).length !== 2).join(' | '));
  const ENV = "const GO_ENV={S:()=>S,render:()=>render(),toTop:()=>toTop(),goHome:()=>goHome(),get closePeek(){ return typeof closePeek==='function'?closePeek:undefined; },\n  get homePage(){ return homePage; },set homePage(v){ homePage=v; }};";
  const part = (file, from) => { const m = blankComments(read(file)); const i = m.indexOf(from); return i < 0 ? '' : m.slice(i, m.indexOf('\n}', i)); };
  const bodies = [part('src/app/page.js', 'function goHome('), part('src/app/rhythmlab.js', 'function goLab('), part('src/app/practicescreen.js', 'function goPractice('), part('src/app/home.js', 'function goLabs(')];
  const asked = [...new Set(bodies.join('\n').match(/\benv\.(\w+)/g) || [])].map(s => s.slice(4)).sort();
  ok('GO_ENV lends the page\'s own names, and only what the four ask', app.split(ENV).length === 2 && bodies.every(Boolean) && J(asked) === J(['S', 'closePeek', 'goHome', 'homePage', 'render', 'toTop']), J(asked));
  ok('and GO_ENV stands above the first of them', app.indexOf('const GO_ENV=') >= 0 && app.indexOf('const GO_ENV=') < app.indexOf('function goLab(){'));
}

head('the Apex button steps aside from a list scrolled down (fabAside)');
{
  /* A stand-in document: its body's classes, the window's scroller, and the one listener the module puts on it. */
  const world = screen => { const cls = new Set(), ls = [], win = { id: '', scrollTop: 0 }, S = { screen };
    const doc = { scrollingElement: win, body: { classList: { add: c => cls.add(c), remove: c => cls.delete(c) } }, addEventListener: (t, f, o) => ls.push([t, f, o]) };
    P.fabAside(doc, { S: () => S });
    const to = (y, el) => { const t = el || win; t.scrollTop = y; ls.forEach(l => l[1]({ target: t === win ? doc : t })); return cls.has('fab-aside'); };
    return { ls, to, S }; };
  const w = world('stats');
  ok('one listener, for scroll, capturing (a list may scroll in a box of its own) and passive', w.ls.length === 1 && w.ls[0][0] === 'scroll' && w.ls[0][2].capture === true && w.ls[0][2].passive === true);
  const seen = [w.to(4), w.to(60), w.to(62), w.to(58), w.to(40), w.to(200), w.to(0)];
  ok('down and it is aside; a tremble either way changes nothing; up and it is back; so is the top', J(seen) === J([false, true, true, true, false, true, false]), J(seen));
  ok('arriving part-way down, as a page restored or jumped does, it is aside at once', world('search').to(300) === true);
  const next = world('stats'); next.to(900); next.S.screen = 'search';
  ok('a new screen is counted from its own top, not from where the last one was left', next.to(300) === true);
  const boxed = world('study'); ok('an iPad held upright scrolls #app, and Brain and Labs their own page of Home', boxed.to(300, { id: 'app' }) === true && ['homePage1', 'homePage2'].every(id => world('home').to(300, { id }) === true));
  ok('not on a question, a block, an instrument or Home\'s first page, nor for a box inside a list', ['quiz', 'mock', 'lab', 'echo', 'home'].every(s => world(s).to(300) === false) && world('stats').to(300, { id: 'somethingElse' }) === false);
  const glide = world('home'); glide.to(300, { id: 'homePage1' });
  ok('leaving Brain along Home\'s pager brings it back', glide.to(0, { id: 'homePager' }) === false);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
