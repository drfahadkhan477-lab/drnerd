#!/usr/bin/env node
/**
 * The on-device self-test, src/app/selftest.js, over a page, a figure viewer and storage written here (roadmap E1).
 *
 *   node tests/verify-selftest-pure.js
 *
 * A self-test is a check, so it is held to telling the truth. The device line says which engine, what size and which way
 * round, and counts every figure, not one per question. The figure check opens real figures, at most twenty-four spread
 * through the bank, measures what the viewer drew against the viewer, and fails past a pixel, naming the worst; a figure it
 * cannot open is unreachable, not a pass, and none at all is a failure that says what to do; it closes the viewer before
 * each and after. Sideways overflow fails past a pixel. The Apex figures fail if they arrive open. Storage fails if a write
 * does not come back, if there is no IndexedDB, or if it throws. A check that throws is a failure, not a pass. Runs queue,
 * one after another. The panel shows each check running, then its result, counts only the real checks in its foot, and
 * escapes what it shows; a second tap while it runs does nothing; Close takes it and #selftest away. And the page keeps
 * runSelfTest, openSelfTest and closeSelfTest as one line each, beside an env with every part the module asks for.
 */
'use strict';
process.on('uncaughtException', e => { console.log('  FAIL  the suite threw  → ' + e.stack); process.exit(1); });
process.on('unhandledRejection', e => { console.log('  FAIL  the suite threw  → ' + (e && e.stack || e)); process.exit(1); });
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'app', 'selftest.js'), 'utf8');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* A figure: where the viewer draws it, by how far it runs past the viewer (0 fits), or that it will not open. */
function world(over = {}) {
  const log = [], opened = [];
  const box = { left: 0, top: 0, right: 1000, bottom: 700 };
  const figs = over.figs || {};
  const IMGS = over.IMGS || { q1: Object.keys(figs).slice(0, 1), q2: Object.keys(figs).slice(1) };
  let panel = null;
  const body = { appendChild: el => { panel = el; el.removed = false; } };
  const ids = {};
  const doc = {
    documentElement: { scrollWidth: over.scrollWidth || 1000, clientWidth: 1000 },
    querySelector: s => s === '.fig-strip' ? over.strip || null : null,
    getElementById: id => id === 'selftest' ? (panel && !panel.removed ? panel : null) : (ids[id] || null),
    createElement: () => { const el = { remove() { el.removed = true; } }; let h = '';
      Object.defineProperty(el, 'innerHTML', { get: () => h, set: v => { h = v; ids.stClose = { id: 'stClose' }; ids.stRun = { id: 'stRun' }; } }); return el; },
    body,
  };
  const store = new Map();
  const ctx = {
    document: doc, navigator: { userAgent: over.ua || 'Mozilla/5.0 (iPad) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15' },
    innerWidth: over.w || 1180, innerHeight: over.h || 820, devicePixelRatio: 2,
    localStorage: { setItem: (k, v) => { if (over.storageThrows) { const e = new Error('q'); e.name = 'QuotaExceededError'; throw e; } store.set(k, over.storageLies ? 'x' : v); }, getItem: k => store.has(k) ? store.get(k) : null, removeItem: k => store.delete(k) },
    indexedDB: over.noIdb ? undefined : {},
    requestAnimationFrame: f => setImmediate(f), setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 5)),
    location: { hash: over.hash || '', pathname: '/app', search: '?x' },
    history: { replaceState: (a, b, u) => log.push('replace ' + u) },
    Promise, Math, String, Object,
  };
  if (over.noIdb) delete ctx.indexedDB;
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  const env = {
    IMGS: () => IMGS, closePeek: () => log.push('peek'), icon: (n, c) => `<i:${n}>`, e: esc,
    openFigure: async (url) => {
      log.push('open ' + url); opened.push(url);
      const f = figs[url];
      if (!f) return null;
      const img = { complete: true, naturalWidth: 800, naturalHeight: 600,
        getBoundingClientRect: () => ({ left: box.left - (f.left || 0), top: 10, right: box.right + (f.right || 0), bottom: 600 }) };
      return { currSlide: { data: f === 'broken' ? { broken: true } : {}, content: { element: img } }, opener: { isOpen: true }, element: { getBoundingClientRect: () => box }, on() {} };
    },
  };
  ctx.SelfTest.use(env);
  return { ctx, env, log, opened, store, S: ctx.SelfTest, panel: () => (panel && !panel.removed ? panel : null), ids };
}
const run = (w, name) => w.S.ST_CHECKS.find(c => c[0] === name)[1]();

(async () => {
  head('the device');
  {
    const w = world({ figs: { a: {}, b: {}, c: {} }, IMGS: { q1: ['a', 'b'], q2: ['c', '', null], q3: null } });
    const r = await run(w, 'this device and orientation');
    ok('says which engine, what size, which way round and the density, and is a line to read, not a check', r.ok === null && r.detail === 'WebKit · 1180x820 landscape · dpr 2 · 3 figures', r.detail);
    ok('counts every figure, not one per question, and skips what is not one', /· 3 figures$/.test(r.detail));
    const chrome = await run(world({ ua: 'Mozilla/5.0 Chrome/120', w: 800, h: 1100 }), 'this device and orientation');
    const ff = await run(world({ ua: 'Mozilla/5.0 Firefox/120' }), 'this device and orientation');
    ok('Blink, Gecko, and portrait', /^Blink · 800x1100 portrait/.test(chrome.detail) && /^Gecko/.test(ff.detail), chrome.detail);
  }

  head('every figure fits the viewer');
  {
    const none = await run(world(), 'every figure fits the viewer at Fit');
    ok('a build with no figures says so, and is not a pass', none.ok === null && /carries no figures/.test(none.detail));
    const figs = {}; for (let i = 0; i < 100; i++) figs['f' + i] = {};
    const many = world({ figs, IMGS: { q: Object.keys(figs) } });
    const r = await run(many, 'every figure fits the viewer at Fit');
    ok('opens twenty-four at most, spread through the bank', many.opened.length === 24 && many.opened[0] === 'f0' && many.opened[1] === 'f4' && many.opened[23] === 'f92', many.opened.slice(0, 3).join(' ') + ' … ' + many.opened[23]);
    ok('and all fitting, it passes and says how many', r.ok === true && r.detail === '24 sampled · worst overflow 0px', r.detail);
    const over = await run(world({ figs: { a: {}, b: { right: 9 }, c: { left: 4 } } }), 'every figure fits the viewer at Fit');
    ok('a figure drawn past the viewer fails, naming the worst and its size', over.ok === false && over.detail === '3 sampled · worst overflow 9px on a 800x600 figure', over.detail);
    const px = await run(world({ figs: { a: { right: 1 } } }), 'every figure fits the viewer at Fit');
    ok('a pixel is rounding, not overflow', px.ok === true && /worst overflow 1px$/.test(px.detail), px.detail);
    const mixed = await run(world({ figs: { a: {}, b: 'broken', c: undefined }, IMGS: { q: ['a', 'b', 'c'] } }), 'every figure fits the viewer at Fit');
    ok('one that will not open is unreachable, not a pass', mixed.ok === true && mixed.detail === '1 sampled · worst overflow 0px · 2 unreachable', mixed.detail);
    const lost = await run(world({ figs: { a: 'broken' }, IMGS: { q: ['a', 'b'] } }), 'every figure fits the viewer at Fit');
    ok('and none that open is a failure that says to download them', lost.ok === false && /2 figures could not be loaded — download them on this device first/.test(lost.detail), lost.detail);
    const w = world({ figs: { a: {}, b: {} } }); await run(w, 'every figure fits the viewer at Fit');
    ok('the viewer is closed before each figure and after the last', w.log.join(' ') === 'peek open a peek open b peek', w.log.join(' '));
  }

  head('the other checks');
  {
    const flat = run(world(), 'nothing scrolls sideways'), wide = run(world({ scrollWidth: 1012 }), 'nothing scrolls sideways'), one = run(world({ scrollWidth: 1001 }), 'nothing scrolls sideways');
    ok('sideways: past a pixel fails and says by how much', flat.ok === true && one.ok === true && wide.ok === false && wide.detail === '12px wider than the screen', wide.detail);
    const none = run(world(), 'the Apex figures arrive folded');
    const open = run(world({ strip: { classList: { contains: c => c === 'open' } } }), 'the Apex figures arrive folded');
    const shut = run(world({ strip: { classList: { contains: () => false } } }), 'the Apex figures arrive folded');
    ok('the Apex figures: nothing to check without an answer, a failure if open, a pass if folded', none.ok === null && open.ok === false && /opened by itself/.test(open.detail) && shut.ok === true);
    const s = world(); const good = run(s, 'annotations can be saved here');
    ok('storage that writes and reads back, with IndexedDB, passes, and leaves nothing behind', good.ok === true && good.detail === 'readable and writable' && s.store.size === 0);
    const noIdb = run(world({ noIdb: true }), 'annotations can be saved here');
    const lies = run(world({ storageLies: true }), 'annotations can be saved here');
    const throws = run(world({ storageThrows: true }), 'annotations can be saved here');
    ok('no IndexedDB, a write that does not come back, or a refusal: each fails, and says which', noIdb.ok === false && /IndexedDB missing/.test(noIdb.detail) && lies.ok === false && /not coming back/.test(lies.detail) && throws.ok === false && throws.detail === 'storage refused: QuotaExceededError', throws.detail);
  }

  head('running them');
  {
    const w = world({ figs: { a: {} } });
    const rows = await w.S.runSelfTestNow();
    ok('every check, in order, each with its name, result and detail', rows.map(r => r.name).join(' | ') === w.S.ST_CHECKS.map(c => c[0]).join(' | ') && rows.length === 5 && rows.every(r => 'ok' in r && 'detail' in r));
    w.S.ST_CHECKS[2][1] = () => { throw new Error('boom'); };
    const bad = await w.S.runSelfTestNow();
    ok('a check that throws is a failure that says so, and the rest still run', bad[2].ok === false && bad[2].detail === 'threw: boom' && bad[4].ok === true);
    const q = world({ figs: { a: {}, b: {} } }); const order = [];
    const one = q.S.runSelfTest().then(() => order.push('first')), two = q.S.runSelfTest().then(() => order.push('second'));
    await Promise.all([one, two]);
    ok('runs queue, one after another, each with a real answer', order.join(' ') === 'first second' && q.opened.join(' ') === 'a b a b', q.opened.join(' '));
  }

  head('the panel');
  {
    const w = world({ figs: { a: {} }, hash: '#selftest' });
    const p = w.S.openSelfTest();
    const busy = (w.panel() || { innerHTML: '' }).innerHTML;
    ok('shows every check running first, Run again disabled', (busy.match(/class="st-row"/g) || []).length === 5 && /running…/.test(busy) && /id="stRun" disabled/.test(busy));
    await w.S.openSelfTest();
    await p;
    const html = w.panel().innerHTML;
    ok('a second tap while it runs does nothing', w.opened.length === 1, String(w.opened.length));
    ok('then each result: a tick, a cross, or i for a line to read', (html.match(/st-dot pass">✓/g) || []).length === 3 && (html.match(/st-dot info">i/g) || []).length === 2 && !/disabled/.test(html), html.slice(0, 80));
    ok('the foot counts only the real checks', /all 3 holding here/.test(html));
    w.S.ST_CHECKS[2][1] = () => ({ ok: false, detail: 'wide <b>' });
    await w.S.openSelfTest();
    ok('and says how many fail, what it shows escaped', /1 of 3 failing/.test(w.panel().innerHTML) && w.panel().innerHTML.includes('wide &lt;b&gt;') && /st-dot fail">✗/.test(w.panel().innerHTML));
    ok('its close button is named', /<button class="st-x" id="stClose" aria-label="Close"><i:x><\/button>/.test(w.panel().innerHTML));
    w.S.closeSelfTest();
    ok('Close takes it away, and #selftest off the address', w.panel() === null && w.log.includes('replace /app?x'));
    const plain = world(); plain.S.renderSelfTest([], false); plain.S.closeSelfTest();
    ok('without #selftest, the address is left alone', !plain.log.some(l => l.startsWith('replace')));
  }

  head('the page keeps the names, and hands the module every part it asks for');
  {
    const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
    const lines = ['function runSelfTest(){ return Lazy.runSelfTest(SELF_TEST_ENV); }', 'async function openSelfTest(){ return Lazy.openSelfTest(SELF_TEST_ENV,m=>toast(m)); }', 'function closeSelfTest(){ return Lazy.closeSelfTest(); }'];
    ok('the three are one line each into the load that brings the module and hands it its env (verify-lazy-pure)', lines.every(l => app.split(l).length === 2) && app.split('SelfTest.use(').length === 1);
    const slot = app.indexOf('@@SLOT[src:src/app/selftest.js]@@'), env = app.indexOf('const SELF_TEST_ENV={');
    ok('the module is slotted once, before the env and the names', app.split('@@SLOT[src:src/app/selftest.js]@@').length === 2 && slot >= 0 && slot < env && lines.every(l => env < app.indexOf(l)));
    const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
    const given = [...app.slice(env, app.indexOf(lines[0])).matchAll(/[{,]\s*(\w+)(?=\s*[:,}])/g)].map(m => m[1]);
    const missing = asked.filter(k => !given.includes(k));
    ok('every part the module asks of env, the page\'s env gives', asked.length >= 5 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
