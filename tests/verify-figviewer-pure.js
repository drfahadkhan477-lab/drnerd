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

let passed = 0, failed = 0, summarised = false;
/* A check whose promise nothing settles would let Node exit before the tally, with status 0: that is a failure. */
process.on('exit', () => { if (!summarised) { console.log('  FAIL  the suite ended before its tally'); process.exitCode = 1; } });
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

  head('the room kept for the bar');
  {
    /* The browser's part, written here: an element whose padding-top is --sat resolves to the status bar's height. */
    const w = world(); let left = 0, asked = '';
    w.ctx.document.createElement = () => ({ style: {}, remove() { left--; } });
    w.ctx.document.body.appendChild = el => { left++; asked = el.style.cssText; };
    let sat = '47px'; w.ctx.getComputedStyle = () => ({ paddingTop: sat });
    const ps = await w.open([{ src: 'a' }], 0);
    const pad = () => (ps.o.paddingFn ? ps.o.paddingFn() : ps.o.padding);
    const notch = pad().top; sat = '0px'; const flat = pad().top;
    ok('a figure is fitted below the bar where the bar stands under a status bar, and as before where there is none', notch === 103 && flat === 56, notch + ' ' + flat);
    ok('read from --sat, and the element it is read on is taken away', /padding-top:var\(--sat/.test(asked) && left === 0, asked);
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

  head('moved from the page in E1, part 7k: a figure measured, one opened, the figures around one, a question\'s');
  {
    /* measure(): an Image and timers made here, run by hand. */
    const mw = (o = {}) => {
      const made = [], timers = [];
      class Img { constructor() { made.push(this); this.complete = false; this.naturalWidth = 0; } }
      const ctx = { document: {}, Image: Img, setTimeout: (f, ms) => timers.push([f, ms]), Promise, Object };
      vm.createContext(ctx); vm.runInContext(MOD, ctx);
      return { V: ctx.FigViewer, made, timers };
    };
    /* What a measure has come to so far: its value, or PENDING while nothing has settled it. */
    const settled = async p => { let out = 'PENDING'; p.then(v => { out = v; }); for (let k = 0; k < 3; k++) await new Promise(r => setImmediate(r)); return out; };
    { const w = mw(); const known = { tagName: 'IMG', complete: true, naturalWidth: 640, naturalHeight: 480, currentSrc: 'a.png' };
      const r = await settled(w.V.measure({ src: 'a.png', element: known, caption: 'C' }));
      ok('a picture already on the page with the same file is measured from it, without loading another', r.width === 640 && r.height === 480 && r.caption === 'C' && w.made.length === 0, JSON.stringify(r)); }
    { const w = mw(); const card = { tagName: 'DIV', querySelector: () => ({ complete: true, naturalWidth: 10, naturalHeight: 20, src: 'other.png' }) };
      const p = w.V.measure({ src: 'a.png', element: card }); const im = w.made[0];
      ok('one inside a card is looked for, but a different file is loaded', w.made.length === 1 && im.src === 'a.png' && w.timers.length === 1 && w.timers[0][1] === 8000);
      im.naturalWidth = 300; im.naturalHeight = 200; im.onload(); im.onerror(); const r = await settled(p);
      ok('a loaded picture gives its own size, not the broken one an error after it would', r.width === 300 && r.height === 200 && !r.broken, JSON.stringify(r)); }
    { const w = mw(); const p = w.V.measure({ src: 'gone.png' }); w.made[0].onerror(); const r = await settled(p);
      ok('one that will not load opens at a placeholder size, marked broken', r.width === 1200 && r.height === 900 && r.broken === true, JSON.stringify(r)); }
    { const w = mw(); const p = w.V.measure({ src: 'slow.png' }); const fire = (w.timers[0] || [() => {}])[0]; fire(); const r = await settled(p);
      ok('and one that never answers is given up on after eight seconds, broken', r.broken === true, JSON.stringify(r)); }
    /* The three ways one opens, over a stand-in env whose openFigures records what it was handed. */
    const ow = (o = {}) => {
      const log = [];
      const cards = o.cards || [];
      const ctx = { document: { querySelectorAll: sel => (sel === '.fig-card' ? cards : []) } };
      vm.createContext(ctx); vm.runInContext(MOD, ctx);
      const env = { openFigures: (l, i, t) => (log.push([l, i, t]), 'OPENED'), FigZoom: () => ({ gather: el => ({ items: ['g:' + el.id], at: 4 }) }),
        QBYID: () => o.byId || {}, IMGS: () => o.imgs || {}, S: () => o.S || { screen: 'quiz' }, figLabel: (q, j, n) => 'Fig ' + (j + 1) + '/' + n, figsHeld: () => o.held || [] };
      return { V: ctx.FigViewer, env, log };
    };
    { const w = ow(); const none = await w.V.openOne('', 'c', 's', w.env); const r = w.V.openOne('x.png', 'Cap', 'Src', w.env);
      ok('openFigure: nothing without a picture; otherwise that one figure, at the first place, through the page\'s openFigures', none === null && r === 'OPENED'
         && JSON.stringify(w.log) === JSON.stringify([[[{ src: 'x.png', caption: 'Cap', source: 'Src' }], 0, null]]), JSON.stringify(w.log)); }
    { const w = ow(); const none = await w.V.openFrom(null, w.env); w.V.openFrom({ id: 'el' }, w.env);
      ok('openFigureFrom: nothing without an element; otherwise what gather() finds, at its place, the element handed on to return focus to', none === null
         && JSON.stringify(w.log) === JSON.stringify([[['g:el'], 4, { id: 'el' }]]), JSON.stringify(w.log)); }
    { const cards = [0, 1].map(j => ({ dataset: { fig: String(j) }, querySelector: sel => (sel === '.fig-img' ? 'IMG' + j : null) }));
      const q = { id: 'q1', n: 12 };
      const w = ow({ cards, byId: { q1: q }, imgs: { q1: ['a.png', 'b.png'] } });
      let stopped = 0, prevented = 0; const ev = { stopPropagation: () => stopped++, preventDefault: () => prevented++ };
      w.V.openQuestion('q1', 1, ev, 'BTN', w.env);
      ok('openQuestionFigures: the tap goes no further, and every figure of the question opens at the one tapped, each from its card',
         stopped === 1 && prevented === 1 && JSON.stringify(w.log) === JSON.stringify([[[{ src: 'a.png', caption: 'Fig 1/2', source: 'Question 12', element: 'IMG0' }, { src: 'b.png', caption: 'Fig 2/2', source: 'Question 12', element: 'IMG1' }], 1, 'BTN']]),
         JSON.stringify(w.log));
      /* The commentary's figure is second of three and waits: the viewer pages from the first to the third. */
      const late = ow({ cards: [{ dataset: { fig: '0' }, querySelector: () => 'IMG0' }, { dataset: { fig: '2' }, querySelector: () => 'IMG2' }], byId: { q1: q }, imgs: { q1: ['a.png', 'b.png', 'c.png'] }, held: [1] });
      late.V.openQuestion('q1', 2, null, 'BTN', late.env); const kept = await late.V.openQuestion('q1', 1, null, 'BTN', late.env);
      ok('a figure that waits for the answer is not in the viewer, and cannot be opened; the others keep their names and their cards', kept === null && late.log.length === 1 && late.log[0][1] === 1
         && JSON.stringify(late.log[0][0].map(f => [f.src, f.caption, f.element])) === JSON.stringify([['a.png', 'Fig 1/3', 'IMG0'], ['c.png', 'Fig 3/3', 'IMG2']]), JSON.stringify(late.log));
      const m = ow({ byId: { q1: q }, imgs: { q1: ['a.png'] }, S: { screen: 'mock', mock: { i: 6 } } }); m.V.openQuestion('q1', 0, null, null, m.env);
      ok('in a mock block the source is the block\'s question number, not the bank\'s', m.log[0][0][0].source === 'Question 7' && m.log[0][0][0].element === undefined, JSON.stringify(m.log));
      const n = ow({ byId: { q1: q, q2: { id: 'q2', n: 2 } }, imgs: { q1: [] } }); const empty = await n.V.openQuestion('q1', 0, null, null, n.env);
      const none = await n.V.openQuestion('q2', 0, null, null, n.env); const gone = await n.V.openQuestion('zz', 0, null, null, n.env);
      ok('and a question with an empty list of figures, none listed, or no question at all, opens nothing', empty === null && none === null && gone === null && n.log.length === 0, JSON.stringify(n.log)); }
    const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
    const LINES = ['function figMeasure(it){ return FigViewer.measure(it); }', 'function openFigure(src,caption,source){ return FigViewer.openOne(src,caption,source,FIG_VIEWER_ENV); }',
      'function openFigureFrom(el){ return FigViewer.openFrom(el,FIG_VIEWER_ENV); }', 'function openQuestionFigures(qid,i,ev,trigger){ return FigViewer.openQuestion(qid,i,ev,trigger,FIG_VIEWER_ENV); }'];
    const once = ['function figMeasure(', 'function openFigure(', 'function openFigureFrom(', 'function openQuestionFigures('];
    const bad = LINES.filter(l => app.split(l).length !== 2).concat(once.filter(f => app.split(f).length !== 2).map(f => f + ' not defined once'));
    ok('the page keeps the four as one line each into FigViewer, each defined once, and no body', bad.length === 0 && !app.includes('const im=new Image();') && !app.includes("document.querySelectorAll('.fig-card');"), bad.join(' | '));
    /* FIG_VIEWER_ENV read from the page and run: each arrow reaches the page name it is named for. */
    const envText = (app.match(/\nconst FIG_VIEWER_ENV=\{[\s\S]*?\};\n/) || [''])[0];
    const names = ['openFigures', 'figLabel', 'figsHeld', 'closePeek', 'figMeasure'];
    const called = [];
    const c = { QBYID: 'THE_QBYID', IMGS: 'THE_IMGS', S: 'THE_S', FigZoom: 'THE_FIGZOOM', figPs: null };
    for (const n of names) c[n] = () => (called.push(n), n);
    vm.createContext(c);
    let E = null; try { vm.runInContext(envText.replace('const FIG_VIEWER_ENV=', 'var FIG_VIEWER_ENV=') + ';', c); E = c.FIG_VIEWER_ENV; } catch (err) { E = null; }
    const reached = E ? names.filter(n => { try { return E[n]() === n; } catch (_) { return false; } }) : [];
    ok('FIG_VIEWER_ENV, run, reaches the page\'s openFigures, figLabel, figsHeld, closePeek and figMeasure by their names, and hands QBYID, IMGS, S and FigZoom as they are',
       !!E && JSON.stringify(reached) === JSON.stringify(names) && E.QBYID() === 'THE_QBYID' && E.IMGS() === 'THE_IMGS' && E.S() === 'THE_S' && E.FigZoom() === 'THE_FIGZOOM',
       JSON.stringify(names.filter(n => !reached.includes(n))));
  }

  summarised = true;
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
