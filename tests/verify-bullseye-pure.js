#!/usr/bin/env node
/*
 * The bullseye on Home's Brain door — src/ui/bullseye.js.
 *
 *   node tests/verify-bullseye-pure.js
 *
 * Pure Node, no browser: a recording 2D context and a window with its own frames, visibility and observer.
 * What is measured, rather than assumed:
 *   - the layout: one segment per chapter, a centre, a middle ring of about two fifths of the rest, an outer
 *     ring of the remainder; each ring's segments meet round the whole circle without overlapping;
 *   - the drawing: each chapter's track, then its seen fill and its mastery fill out from the ring's inner edge in
 *     proportion; no fill drawn for nothing seen or nothing mastered; a colour the canvas cannot read falls back
 *     rather than wearing the last segment's; the sweep only when moving;
 *   - drawn at the screen's pixel density, three at most;
 *   - live: the fills ease from what was last shown to what is true now, across mounts;
 *   - drawn only in an animation frame; stopped while the page is hidden or the canvas out of view, and started
 *     again when either comes back; with Reduce Motion drawn once, still, with no frame after; and let go on
 *     destroy, listener and observer with it;
 *   - the page draws it each time Home is drawn, from the Brain page's own mastery, its colours resolved.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const B = require('../src/ui/bullseye.js').Bullseye;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  if (cond) { passed++; console.log(`  PASS  ${label}${detail ? '  → ' + detail : ''}`); }
  else { failed++; console.log(`  FAIL  ${label}${detail ? '  → ' + detail : ''}`); }
};
const head = s => console.log(`\n── ${s} ──`);
const J = JSON.stringify;
const TAU = Math.PI * 2, near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

head('the layout');
{
  const count = n => { const L = B.layout(n), by = {}; L.forEach(s => { by[s.ring] = (by[s.ring] || 0) + 1; }); return J(by); };
  ok('eleven chapters: one at the centre, four in the middle, six outside', count(11) === J({ 0: 1, 1: 4, 2: 6 }), count(11));
  ok('seventeen: one, six, ten', count(17) === J({ 0: 1, 1: 6, 2: 10 }), count(17));
  ok('a few: one at the centre and the rest in one ring; one alone is the centre; none, nothing',
     count(3) === J({ 0: 1, 1: 2 }) && count(4) === J({ 0: 1, 1: 3 }) && count(1) === J({ 0: 1 }) && B.layout(0).length === 0 && B.layout(-2).length === 0);
  const whole = [2, 5, 11, 17, 30].every(n => {
    const L = B.layout(n); if (L.length !== n) return false;
    const rings = [...new Set(L.map(s => s.ring))];
    return rings.every(r => { const S = L.filter(s => s.ring === r).sort((a, b) => a.a0 - b.a0);
      return near(S[0].a0, 0) && near(S[S.length - 1].a1, TAU) && S.every((s, i) => i === 0 || near(s.a0, S[i - 1].a1)); });
  });
  ok('every ring goes round the whole circle, each segment starting where the last ended', whole);
  const L = B.layout(11), radii = [0, 1, 2].map(r => L.find(s => s.ring === r)).map(s => [s.r0, s.r1]);
  ok('the rings go outward without touching: centre, then middle, then outside, out to the edge', radii[0][0] === 0 && radii[0][1] < radii[1][0] && radii[1][1] < radii[2][0] && radii[2][1] === 1, J(radii));
}

/* A recording context: each fill as the path that was filled (its arcs' radii) and the style and alpha it was filled with. */
function recorder(){
  const log = [], ctx = { _fs: '#000000', globalAlpha: 1, lineWidth: 1, strokeStyle: '' , path: [] };
  Object.defineProperty(ctx, 'fillStyle', { get(){ return this._fs; }, set(v){ if (typeof v !== 'string' || /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\(.*\))$/i.test(v)) this._fs = v; } });
  Object.assign(ctx, {
    clearRect: () => log.push(['clear']), beginPath(){ this.path = []; }, closePath(){},
    arc(x, y, r, a0, a1, ccw){ this.path.push(+r.toFixed(3)); }, fill(){ log.push(['fill', this.fillStyle, +this.globalAlpha.toFixed(2), this.path.slice()]); },
    stroke(){ log.push(['stroke']); }, createConicGradient: (a) => { log.push(['conic']); return { addColorStop(){} }; },
  });
  return { ctx, log };
}

head('the drawing');
{
  const segs = B.layout(3), R = 100 / 2 - 2;     // 48
  const { ctx, log } = recorder();
  B.draw(ctx, 100, 100, segs, [{ m: 0.5, seen: 0.75, color: '#112233' }, { m: 0, seen: 0, color: '#445566' }, { m: 1, seen: 1, color: '#778899' }], null, false);
  const fills = log.filter(l => l[0] === 'fill');
  ok('the canvas is cleared first', J(log[0]) === J(['clear']));
  /* The centre (r 0 to .27 of 48): a full disc, track to 12.96, seen to 9.72, mastered to 6.48. */
  ok('each chapter its track, then its seen fill, then its mastery, out from its ring\'s inner edge in proportion',
     J(fills.slice(0, 3)) === J([['fill', '#112233', 0.2, [12.96]], ['fill', '#112233', 0.38, [9.72]], ['fill', '#112233', 1, [6.48]]]), J(fills.slice(0, 3)));
  const outer = fills.slice(3);
  ok('nothing seen and nothing mastered: the track alone', J(outer[0]) === J(['fill', '#445566', 0.2, [48, 14.88]]) && outer[1][1] === '#778899', J(outer.slice(0, 2)));
  ok('all seen and all mastered: filled to the edge', J(outer.slice(1)) === J([['fill', '#778899', 0.2, [48, 14.88]], ['fill', '#778899', 0.38, [48, 14.88]], ['fill', '#778899', 1, [48, 14.88]]]), J(outer.slice(1)));
  ok('no sweep when still', !log.some(l => l[0] === 'conic'));
  /* An outer segment half seen: its fill runs from its inner edge (.31 of 48 = 14.88) half way to its outer one, to 31.44. */
  const half = recorder(); B.draw(half.ctx, 100, 100, B.layout(2), [{ m: 0, seen: 0, color: '#112233' }, { m: 0, seen: 0.5, color: '#445566' }], null, false);
  ok('in the outer ring too, a fill runs from the ring\'s inner edge, in proportion to its share', J(half.log.filter(l => l[0] === 'fill').pop()) === J(['fill', '#445566', 0.38, [31.44, 14.88]]), J(half.log.filter(l => l[0] === 'fill').pop()));
  const dark = recorder(); B.draw(dark.ctx, 100, 100, segs, [{ m: 0, seen: 0, color: '#112233' }], null, true);
  ok('the track stronger on a dark theme', dark.log.find(l => l[0] === 'fill')[2] === 0.3);
  const bad = recorder();
  B.draw(bad.ctx, 100, 100, B.layout(2), [{ m: 0, seen: 0, color: '#123456' }, { m: 0, seen: 0, color: 'var(--chapter-x)' }], 0.3, false);
  const bf = bad.log.filter(l => l[0] === 'fill' && l[1] !== bad.log[0]);
  ok('a colour the canvas cannot read falls back to teal, not to the last segment\'s colour', bf[0][1] === '#123456' && bf[1][1] === B.FALLBACK && B.FALLBACK === 'teal', J(bf.map(f => f[1])));
  ok('and moving, the sweep is drawn over it', bad.log.some(l => l[0] === 'conic'));
}

/* A window: frames run only when asked for, one at a time by tick(); the page's visibility; an observer to say the canvas
   is in or out of view. */
function world(o = {}){
  const W = { frames: [], cancelled: 0, listeners: [], observed: [], disconnected: 0, t: 0, devicePixelRatio: o.dpr || 2 };
  W.document = { hidden: false, addEventListener: (t, f) => W.listeners.push([t, f]), removeEventListener: (t, f) => { W.listeners = W.listeners.filter(l => l[1] !== f); } };
  W.requestAnimationFrame = f => { W.frames.push(f); return W.frames.length; };
  W.cancelAnimationFrame = () => { W.cancelled++; W.frames = []; };
  W.IntersectionObserver = function (cb) { W.io = cb; this.observe = el => W.observed.push(el); this.disconnect = () => { W.disconnected++; }; };
  W.tick = ms => { const f = W.frames; W.frames = []; W.t += ms; f.forEach(fn => fn(W.t)); };
  const rec = recorder();
  W.canvas = { width: 0, height: 0, getContext: () => rec.ctx, getBoundingClientRect: () => ({ width: o.w || 80, height: o.w || 80 }) };
  W.log = rec.log;
  W.data = o.data || [{ name: 'A', m: 0.5, seen: 0.5, color: '#112233' }];
  W.mount = () => B.mount(W.canvas, { root: W, data: () => W.data, reduced: () => !!o.reduced, dark: () => false });
  return W;
}
/* A chapter's fills: a colour, not the sweep's gradient. */
const fillsOf = log => log.filter(l => l[0] === 'fill' && typeof l[1] === 'string');

head('drawn sharp, and live');
{
  B._shown.clear();
  const w = world({ dpr: 2, w: 84 });
  w.mount(); w.tick(16);
  ok('at the screen\'s pixel density', w.canvas.width === 168 && w.canvas.height === 168, w.canvas.width + 'x' + w.canvas.height);
  const w3 = world({ dpr: 4, w: 84 }); w3.mount(); w3.tick(16);
  ok('three at most', w3.canvas.width === 252, String(w3.canvas.width));
  B._shown.clear();
  const a = world({ data: [{ name: 'A', m: 0.8, seen: 0.8, color: '#112233' }] });
  a.mount(); a.tick(1);
  const first = fillsOf(a.log).filter(f => f[2] === 1);
  ok('the first time, the fills start from nothing: no mastery drawn in the first frame', first.length === 0, J(first));
  a.tick(600);
  const mid = fillsOf(a.log).filter(f => f[2] === 1).pop();
  a.tick(1200);
  const end = fillsOf(a.log).filter(f => f[2] === 1).pop();
  /* Centre of 80 px at 2x: R = 78, track r1 = .27 → 21.06; mastery .8 → 16.848 when the ease is done. */
  ok('and grow to what is true by the end of the ease', mid && end && mid[3][0] > 0 && mid[3][0] < end[3][0] && near(end[3][0], 16.848, 1e-3), J([mid && mid[3], end && end[3]]));
  ok('what was shown is remembered', J(B._shown.get('A')) === J({ m: 0.8, seen: 0.8 }));
  const b = world({ data: [{ name: 'A', m: 0.4, seen: 0.9, color: '#112233' }] });
  b.mount(); b.tick(1);
  const from = fillsOf(b.log).filter(f => f[2] === 1)[0];
  ok('the next time Home is drawn, it eases from what was shown, not from nothing', from && near(from[3][0], 16.848, 1e-3), J(from && from[3]));
}

head('drawn only when it can be seen');
{
  B._shown.clear();
  const w = world(); w.mount();
  ok('it asks for a frame, and draws nothing until one comes', w.frames.length === 1 && w.log.length === 0);
  w.tick(16);
  ok('and keeps asking while it moves', w.frames.length === 1 && w.log.length > 0);
  w.io([{ isIntersecting: false }]);
  ok('out of view, it stops asking', w.frames.length === 0 && w.cancelled === 1);
  w.io([{ isIntersecting: true }]);
  ok('back in view, it starts again', w.frames.length === 1);
  w.document.hidden = true; w.listeners.forEach(l => l[1]());
  ok('the page hidden, it stops', w.frames.length === 0);
  const before = w.log.length; w.tick(16);
  ok('and draws nothing while hidden', w.log.length === before);
  w.document.hidden = false; w.listeners.forEach(l => l[1]());
  ok('shown again, it starts again', w.frames.length === 1);
  const hid = world(); hid.document.hidden = true; hid.mount(); hid.tick(16);
  ok('mounted while the page is hidden, it draws nothing', hid.log.length === 0, String(hid.log.length));
  const r = world({ reduced: true }); r.mount(); r.tick(16);
  ok('with Reduce Motion: drawn once, still, with no sweep, and no frame asked for after it', r.log.filter(l => l[0] === 'clear').length === 1 && !r.log.some(l => l[0] === 'conic') && r.frames.length === 0);
  const d = world(); const h = d.mount(); h.destroy();
  ok('destroyed: its frame cancelled, its listener taken off, its observer let go', d.cancelled === 1 && d.listeners.length === 0 && d.disconnected === 1);
  d.tick(16);
  ok('and nothing drawn after', d.log.length === 0);
  const rd = world({ reduced: true }); rd.mount().destroy(); rd.tick(16);
  ok('a still drawing still waiting for its frame is not drawn once destroyed', rd.log.length === 0, String(rd.log.length));
  const nw = world();
  const none = (() => { try { const h = B.mount({ getContext: () => null, getBoundingClientRect: () => ({ width: 10, height: 10 }) }, { root: nw, data: () => [], reduced: () => false, dark: () => false }); nw.tick(16); return h; } catch (err) { return 'THREW ' + err.message; } })();
  ok('a canvas with no 2D context is left alone: nothing asked for, nothing thrown', typeof none === 'object' && typeof none.destroy === 'function' && nw.frames.length === 0, typeof none === 'string' ? none : String(nw.frames.length));
}

head('the page draws it with Home, from the Brain page\'s mastery');
{
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => page.split(t).length - 1;
  const slot = page.indexOf('@@SLOT[src:src/ui/bullseye.js]@@');
  /* cssColor() and mountBullseye() are the module's since roadmap E1, part 7t; the page keeps each as one line, and
     mountHero(), which mounts it each time Home is, is src/ui/heroheart.js's (tests/verify-heroheart-pure.js). */
  const LINES = ['function cssColor(v){ return Bullseye.cssColor(v); }', 'function mountBullseye(){ return Bullseye.mountHome(HERO_ENV); }'];
  ok('the module is slotted once, above the page\'s two lines into it, each declared once',
     slot >= 0 && n('@@SLOT[src:src/ui/bullseye.js]@@') === 1 && LINES.every(l => n(l) === 1 && page.indexOf(l) > slot) && n('function cssColor(') === 1 && n('function mountBullseye(') === 1);
  ok('and their bodies are no longer the page\'s', n('homeBull') === 0 && n('data:()=>CHAPTERS.filter(') === 0 && n('const tok=name=>getComputedStyle(') === 0);
}

head('mounted on Home over HERO_ENV, from the Brain page\'s mastery (part 7t)');
{
  const vm = require('vm');
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'bullseye.js'), 'utf8');
  /* The module in a context of its own, whose window is a world above, its document holding Home's canvas or not. */
  const home = (o = {}) => {
    const W = world({ reduced: o.reduced }), log = [];
    W.matchMedia = q => ({ matches: q === '(prefers-reduced-motion: reduce)' && !!o.reduced });
    const tokens = o.tokens || { '--chapter-x': ' #102030 ', '--teal': '#0f766e' };
    const c = { window: W, document: { getElementById: id => id === 'homeBullseye' && !o.noCanvas ? W.canvas : null, documentElement: {} },
      getComputedStyle: () => ({ getPropertyValue: k => tokens[k] || '' }) };
    vm.createContext(c); vm.runInContext(SRC, c);
    const M = W.Bullseye;
    const env = { CHAPTERS: ['A', 'B', 'C'], POOL: [{ id: 1, ch: 'A' }, { id: 2, ch: 'A' }, { id: 3, ch: 'B' }], S: { srs: { 1: {} } },
      CH_COLORS: { A: 'var(--chapter-x)', B: '#aabbcc' },
      masteryFor: ch => { log.push('masteryFor ' + ch); return ch === 'A' ? 0.25 : 0; },
      cssColor: v => { log.push('cssColor ' + v); return M.cssColor(v); },
      themeIsDark: () => !!o.dark };
    return { W, M, env, log, run: () => { try { M.mountHome(env); return 'ran'; } catch (err) { return 'THREW ' + err.message; } } };
  };
  const a = home(), ran = a.run(); a.W.tick(16); a.W.tick(1500);
  ok('with the canvas on Home, it is mounted there and draws in a frame', ran === 'ran' && a.W.log.length > 0 && a.W.observed[0] === a.W.canvas, ran);
  ok('each chapter with questions: its mastery from the page\'s masteryFor(), its share seen from the cards started; a chapter with none left out',
     J(a.M._shown.get('A')) === J({ m: 0.25, seen: 0.5 }) && J(a.M._shown.get('B')) === J({ m: 0, seen: 0 }) && a.log.includes('masteryFor A') && !a.M._shown.has('C'), J([...a.M._shown]));
  const cols = [...new Set(fillsOf(a.W.log).map(f => f[1]))];
  ok('its colour resolved by the page\'s cssColor(): a token to the theme\'s value, a plain colour kept', a.log.includes('cssColor var(--chapter-x)') && a.log.includes('cssColor #aabbcc') && J(cols) === J(['#102030', '#aabbcc']), J(cols));
  a.run();
  ok('mounted again, the last one is destroyed first', a.W.disconnected === 1 && a.W.observed.length === 2);
  const none = home({ noCanvas: true });
  ok('with no canvas on the screen, nothing is mounted', none.run() === 'ran' && none.W.frames.length === 0 && none.W.observed.length === 0);
  const r = home({ reduced: true }); r.run(); r.W.tick(16);
  ok('Reduce Motion is the window\'s answer: drawn once, still', r.W.log.filter(l => l[0] === 'clear').length === 1 && r.W.frames.length === 0);
  const lt = home(), dk = home({ dark: true }); lt.run(); dk.run(); lt.W.tick(16); dk.W.tick(16);
  ok('and the dark theme the page\'s themeIsDark()', fillsOf(lt.W.log)[0][2] === 0.2 && fillsOf(dk.W.log)[0][2] === 0.3, J([fillsOf(lt.W.log)[0], fillsOf(dk.W.log)[0]]));
  const t = home();
  ok('a token is read as the theme sets it; a plain colour is kept; an unknown token is the theme\'s teal; with no teal, the keyword',
     t.M.cssColor('var(--chapter-x)') === '#102030' && t.M.cssColor('#abcdef') === '#abcdef' && t.M.cssColor('var(--nope)') === '#0f766e' && home({ tokens: {} }).M.cssColor('var(--nope)') === 'teal',
     [t.M.cssColor('var(--chapter-x)'), t.M.cssColor('var(--nope)')].join(' '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
