#!/usr/bin/env node
/*
 * The time calipers of the figure viewer — src/ui/figcalipers.js: the arithmetic, and how the page lends them.
 *
 *   node tests/verify-figcalipers-pure.js
 *
 * Pure Node. The lines dragged over a real figure, zoomed and turned, are verify-figzoom's.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { blankComments } = require('./_source.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => { cond ? passed++ : failed++; console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : '')); };
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify;
const C = require('../src/ui/figcalipers.js').FigCalipers;

head('the arithmetic');
{
  /* A strip 1000 wide whose large box is 50: one box is a twentieth of its width, and the whole of it is 4000 ms. */
  const one = C.scale(50 / 1000, 1), five = C.scale(250 / 1000, 5), at = (px, s) => C.read(px / 1000, s);
  ok('a large box is 200 ms, one marked or five', Math.abs(one - 4000) < 1e-9 && Math.abs(five - 4000) < 1e-9, J([one, five]));
  ok('four large boxes from R to R is 800 ms and 75 a minute; three is 100, two is 150', J([200, 150, 100].map(p => at(p, one))) === J([{ ms: 800, rate: 75 }, { ms: 600, rate: 100 }, { ms: 400, rate: 150 }]), J([200, 150, 100].map(p => at(p, one))));
  ok('a PR of four small boxes is 160 ms and a QRS of two and a half is 100 ms, and neither is given a rate', J([40, 25].map(p => at(p, one))) === J([{ ms: 160, rate: null }, { ms: 100, rate: null }]), J([40, 25].map(p => at(p, one))));
  ok('it is told to the nearest 10 ms and no finer', J([41, 41.3, 42].map(p => at(p, one).ms)) === J([160, 170, 170]), J([41, 41.3, 42].map(p => at(p, one).ms)));
  ok('nor a rate past 3 s, where it is not one', at(750, one).rate === 20 && at(751, one).rate === null, J([at(750, one), at(751, one)]));
  ok('nothing is measured before a scale is set, nor with the lines together, and lines together set none', C.read(.2, 0) === null && C.read(0, one) === null && C.scale(0, 1) === 0);
  ok('and in words the rate is said to be one only from R to R', C.say({ ms: 800, rate: 75 }) === '800 ms · 75 a minute if R to R' && C.say({ ms: 160, rate: null }) === '160 ms', C.say({ ms: 800, rate: 75 }));
}

head('the page and the viewer');
{
  const page = blankComments(read('app/systole.html')), one = t => page.split(t).length === 2;
  ok('the module is slotted once, before the viewer, which is lent it', one('@@SLOT[src:src/ui/figcalipers.js]@@') && page.indexOf('@@SLOT[src:src/ui/figcalipers.js]@@') < page.indexOf('@@SLOT[src:src/ui/figviewer.js]@@') && one('calipers:ps=>FigCalipers.mount(ps),'));
  /* Safari before 15.4 skips a :focus-visible rule, so the browser's outline must still be there for it to fall back on. */
  const lines = [...blankComments(read('app/css/figviewer.css')).matchAll(/([^{}]*\.figv-line[^{}]*)\{([^}]*)\}/g)];
  ok('the line the keyboard is on is outlined, and no rule takes the browser\'s own outline away', lines.length > 2 && !lines.some(m => /outline\s*:\s*(0|none)/.test(m[2])) && lines.some(m => /:focus-visible\s*$/.test(m[1]) && /outline\s*:\s*2px/.test(m[2])), lines.length + ' rules');
  /* The viewer over a library that only notes what is registered on it. */
  const open = async calipers => { const els = [], ctx = { document: { activeElement: null, querySelectorAll: () => [], body: { classList: { add() {}, remove() {} } } }, requestAnimationFrame() {} };
    vm.createContext(ctx); vm.runInContext(read('src/ui/figviewer.js'), ctx);
    class PS { constructor() { this.h = {}; this.ui = { registerElement: d => els.push(d) }; } on(k, f) { this.h[k] = f; } init() { this.h.uiRegister(); } }
    let held = null;
    await ctx.FigViewer.open([{ src: 'a' }], 0, { figPs: () => held, setFigPs: v => { held = v; }, closePeek() {}, syncHomeMotion() {}, figLib: () => Promise.resolve(PS), figMeasure: it => Promise.resolve(Object.assign({ width: 9, height: 9 }, it)), step: () => 1.4, err: () => '', e: String, toast() {}, calipers });
    return els; };
  (async () => {
    let turned = 0; const w = await open(() => ({ toggle: () => { turned++; } })), without = await open(undefined);
    const b = w.find(d => d.name === 'figv-cal'), attrs = {};
    if (b) { b.onInit({ setAttribute: (k, v) => { attrs[k] = v; } }); b.onClick(); }
    ok('its button is in the bar, named, not pressed at first, and turns them on', !!b && b.appendTo === 'bar' && b.isButton && b.ariaLabel === 'Calipers' && attrs['aria-pressed'] === 'false' && turned === 1, J([!!b, attrs, turned]));
    ok('and a page that lends none has no button', without.length > 0 && !without.some(d => d.name === 'figv-cal'));
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  })().catch(err => { console.log('  FAIL  the viewer opened  → ' + err.message); process.exit(1); });
}
process.on('exit', code => { if (!code && !passed) process.exitCode = 1; });
