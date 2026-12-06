#!/usr/bin/env node
/**
 * The figure viewer, src/ui/figviewer.js, over a PhotoSwipe and a page written here (roadmap E1).
 *
 *   node tests/verify-figviewer-pure.js
 *
 * What opening a figure promises: a peek is closed first; an empty list, or one with no picture in it, opens nothing; the
 * index is held to the list; a second open before the first is ready replaces it, and the first resolves null; a figure that
 * would not load is shown as the message and never handed to the library to try again; a tap magnifies the picture and
 * closes anywhere else; a tap zooms to twice the fit or the picture's own pixels, and pinching goes to six times the fit or
 * three, whichever is more; the bar has −, the readout, + and Fit, the root a caption with its source, escaped, and the
 * gestures' hint; +, − and 0 zoom as a browser does; the page beneath is held still while it is open and let go when it
 * closes; and a library that cannot load says so. And the page keeps openFigures as one line, beside an env with every part
 * the module asks for. tests/verify-figzoom.js opens the real one.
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
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'figviewer.js'), 'utf8');
const ERR = 'This figure could not be loaded.';

/* A PhotoSwipe that keeps its options, its handlers and the elements registered on its UI. */
class FakePS {
  constructor(o) { this.o = o; this.h = {}; this.els = []; this.inited = 0; this.closed = 0; this.attrs = {};
    this.ui = { registerElement: d => this.els.push(d) };
    this.element = { setAttribute: (k, v) => { this.attrs[k] = v; } }; }
  on(k, f) { (this.h[k] = this.h[k] || []).push(f); }
  fire(k, ...a) { (this.h[k] || []).forEach(f => f(...a)); }
  init() { this.inited++; this.fire('uiRegister'); this.fire('bindEvents'); }
  close() { this.closed++; }
}
function world(over = {}) {
  const calls = [], body = new Set(), toasts = [];
  const ctx = { document: { querySelectorAll: () => [], body: { classList: { add: c => body.add(c), remove: c => body.delete(c) } } },
    requestAnimationFrame: f => { calls.push('raf'); f(); } };
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  let figPs = over.figPs || null;
  const lib = over.lib || (() => Promise.resolve(FakePS));
  const env = {
    figPs: () => figPs, setFigPs: v => { figPs = v; },
    closePeek: () => calls.push('peek'), syncHomeMotion: () => calls.push('motion'),
    figLib: lib, figMeasure: it => Promise.resolve(Object.assign({ width: 800, height: 600 }, it)),
    figZoomBy: (ps, k) => calls.push(['zoom', k]), figFit: ps => calls.push('fit'), figSyncZoom: ps => calls.push('sync'),
    step: () => 1.5, err: () => ERR, e: s => String(s).replace(/</g, '&lt;'), toast: m => toasts.push(m),
  };
  return { ctx, env, calls, body, toasts, figPs: () => figPs, open: (l, i) => ctx.FigViewer.open(l, i, env).catch(e => ({ threw: e, o: { dataSource: [] }, els: [], attrs: {} })) };
}
const els = ps => Object.fromEntries(ps.els.map(d => [d.name, d]));

(async () => {
  head('what opens');
  {
    const w = world();
    const none = await w.open([], 0), blank = await w.open([{ caption: 'no src' }, null], 0), nul = await w.open(null);
    ok('nothing to show opens nothing', none === null && blank === null && nul === null && w.figPs() === null);
    ok('a peek is closed first, even then', w.calls.filter(c => c === 'peek').length === 3);
    const ps = await w.open([{ src: 'a.png', caption: 'A' }, { caption: 'skipped' }, { src: 'b.png' }], 9);
    ok('only the items with a picture, at the index held to the list', ps.o.dataSource.length === 2 && ps.o.index === 1);
    ok('a negative or missing index is the first', (await world().open([{ src: 'a' }, { src: 'b' }], -3)).o.index === 0 && (await world().open([{ src: 'a' }])).o.index === 0);
    ok('the page keeps the open viewer, and it is opened', w.figPs() === ps && ps.inited === 1);
  }

  head('a second open before the first is ready');
  {
    let release; const slow = new Promise(r => { release = r; });
    const w = world({ lib: () => slow });
    const first = w.open([{ src: 'a' }]), second = w.open([{ src: 'b' }]);
    release(FakePS);
    const [a, b] = await Promise.all([first, second]);
    ok('replaces it: the first resolves null and the second is the one open', a === null && b && b.o.dataSource[0].src === 'b' && w.figPs() === b);
  }

  head('what the library is handed');
  {
    const w = world();
    const ps = await w.open([{ src: 'a.png', caption: 'Mitral <valve>', source: 'Book', element: 'EL' }, { src: 'x.png', broken: true, caption: 'Lost' }], 0);
    const [ok1, bad] = ps.o.dataSource;
    ok('a figure, with its size, its caption as alt, and its thumbnail to zoom from', ok1.src === 'a.png' && ok1.width === 800 && ok1.height === 600 && ok1.alt === 'Mitral <valve>' && ok1.element === 'EL' && ok1.source === 'Book');
    ok('one that would not load is the message, never a src to try again', !('src' in bad) && bad.broken === true && bad.html.includes(ERR) && bad.caption === 'Lost');
    ok('a figure with no caption is called a Figure', (await world().open([{ src: 'a' }])).o.dataSource[0].alt === 'Figure');
    ok('it grows from its thumbnail, or fades when there is none or it is broken',
       ps.o.showHideAnimationType === 'zoom' && (await world().open([{ src: 'a' }])).o.showHideAnimationType === 'fade' && (await world().open([{ src: 'a', element: 'E', broken: true }])).o.showHideAnimationType === 'fade');
    ok('a tap zooms to twice the fit, at least the picture\'s own pixels', ps.o.secondaryZoomLevel({ fit: 0.25 }) === 1 && ps.o.secondaryZoomLevel({ fit: 0.8 }) === 1.6);
    ok('and pinching goes to six times the fit, at least three', ps.o.maxZoomLevel({ fit: 0.25 }) === 3 && ps.o.maxZoomLevel({ fit: 1 }) === 6);
    ok('fitted at first, no looping, the backdrop closes, and the message the same', ps.o.initialZoomLevel === 'fit' && ps.o.loop === false && ps.o.bgClickAction === 'close' && ps.o.errorMsg === ERR && ps.o.indexIndicatorSep === ' of ');
    let toggled = 0; const that = { currSlide: { toggleZoom: () => toggled++ }, close() { this.closedBy = 'tap'; } };
    ps.o.tapAction.call(that, {}, { target: { classList: { contains: c => c === 'pswp__img' } } });
    ps.o.tapAction.call(that, {}, { target: { classList: { contains: () => false } } });
    ok('a tap on the picture magnifies it; anywhere else closes', toggled === 1 && that.closedBy === 'tap');
  }

  head('the bar, the caption and the keys');
  {
    const w = world();
    const ps = await w.open([{ src: 'a', caption: 'Aortic <b>', source: 'Ref <1>' }, { src: 'b' }], 0);
    const E = els(ps);
    ok('−, the readout, + and Fit on the bar, in that order', ['figv-out', 'figv-pct', 'figv-in', 'figv-fit'].map(n => E[n] && E[n].order).join() === '8,9,10,11' && ['figv-out', 'figv-pct', 'figv-in', 'figv-fit'].every(n => E[n].appendTo === 'bar'));
    E['figv-out'].onClick(); E['figv-in'].onClick(); E['figv-fit'].onClick();
    ok('− and + zoom by the step, and Fit fits', JSON.stringify(w.calls.filter(c => Array.isArray(c) || c === 'fit')) === JSON.stringify([['zoom', 1 / 1.5], ['zoom', 1.5], 'fit']));
    const pct = { setAttribute: (k, v) => { pct[k] = v; } }; E['figv-pct'].onInit(pct, ps);
    const syncs = () => w.calls.filter(c => c === 'sync').length;
    ps.fire('zoomPanUpdate'); ps.fire('change'); ps.fire('beforeZoomTo');
    ok('the readout keeps up with gestures, the last one a frame later, and is not read aloud', syncs() === 3 && w.calls.includes('raf') && pct['aria-live'] === 'off');
    const cap = {}; E['figv-cap'].onInit(cap, ps);
    ps.currSlide = { data: ps.o.dataSource[0] }; ps.fire('change');
    ok('the caption shows the figure\'s, with its source, escaped, and names the viewer', cap.hidden === false && cap.innerHTML === 'Aortic &lt;b><span>Ref &lt;1></span>' && ps.attrs['aria-label'] === 'Aortic <b>', cap.innerHTML);
    ps.currSlide = { data: ps.o.dataSource[1] }; ps.fire('change');
    ok('and is hidden for one with none', cap.hidden === true && cap.innerHTML === '' && ps.attrs['aria-label'] === 'Figure');
    ok('the gestures\' hint is there', /tap to magnify/.test(E['figv-hint'].html) && E['figv-cap'].tagName === 'figcaption');
    const keys = []; for (const k of ['+', '=', '-', '_', '0', 'x']) { let pd = 0; ps.fire('keydown', { originalEvent: { key: k }, preventDefault: () => pd++ }); keys.push(pd); }
    ok('+ and = zoom in, − and _ out, 0 fits, and nothing else is taken', keys.join() === '1,1,1,1,1,0' && JSON.stringify(w.calls.filter(c => Array.isArray(c)).slice(2)) === JSON.stringify([['zoom', 1.5], ['zoom', 1.5], ['zoom', 1 / 1.5], ['zoom', 1 / 1.5]]));
    ok('it says it is modal', ps.attrs['aria-modal'] === 'true');
  }

  head('the page beneath');
  {
    const w = world();
    const ps = await w.open([{ src: 'a' }]);
    ok('is held still while it is open, and Home\'s motion told', w.body.has('peek-locked') && w.calls.filter(c => c === 'motion').length >= 1);
    const before = w.calls.filter(c => c === 'motion').length;
    ps.fire('destroy');
    ok('and let go when it closes: the page forgets it, and Home\'s motion is told again', !w.body.has('peek-locked') && w.figPs() === null && w.calls.filter(c => c === 'motion').length === before + 1);
    const two = world(); const a = await two.open([{ src: 'a' }]); const b = await two.open([{ src: 'b' }]);
    a.fire('destroy');
    ok('an older viewer closing leaves the newer one, and the page, as they are', two.figPs() === b && two.body.has('peek-locked'));
  }

  head('a library that cannot load');
  {
    const w = world({ lib: () => Promise.reject(new Error('offline')) });
    const r = await w.open([{ src: 'a' }]);
    ok('resolves null, forgets the open, and says why', r === null && w.figPs() === null && w.toasts[0] === 'offline');
    const q = world({ lib: () => Promise.reject({}) }); await q.open([{ src: 'a' }]);
    ok('or that it could not open, when there is no reason', q.toasts[0] === 'The figure could not be opened');
  }

  head('the page keeps the name, and hands the module every part it asks for');
  {
    const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
    const line = 'function openFigures(list,index,trigger){ return FigViewer.open(list,index,FIG_VIEWER_ENV,trigger); }';
    ok('openFigures is one line into the module, and the page keeps the open viewer', app.split(line).length === 2 && /\nlet figPs=null;/.test(app));
    const slot = app.indexOf('@@SLOT[src:src/ui/figviewer.js]@@'), env = app.indexOf('const FIG_VIEWER_ENV={');
    ok('the module is slotted once, before the env and the name', app.split('@@SLOT[src:src/ui/figviewer.js]@@').length === 2 && slot >= 0 && slot < env && env < app.indexOf(line));
    const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
    const given = [...app.slice(env, app.indexOf(line)).matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]);
    const missing = asked.filter(k => !given.includes(k));
    ok('every part the module asks of env, the page\'s env gives', asked.length >= 13 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
