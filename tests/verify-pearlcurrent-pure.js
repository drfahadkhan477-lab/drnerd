#!/usr/bin/env node
/**
 * The ECG along the foot of the pearl's card, src/ui/pearlcurrent.js, on a canvas and a frame clock written here
 * (roadmap E1).
 *
 *   node tests/verify-pearlcurrent-pure.js
 *
 * It is background, so it is held to its budget: it draws only while Home's first page is showing and the page is
 * visible, and stops for good otherwise; a mount replaces the trace already running; the canvas is the card's size at the
 * screen's density, held to three; the trace is sinus from the shared generator, sampled once per column (120 to 1400),
 * low in the card and small, and sampled again only when the card's size changes; every alpha is the contrast budget,
 * halved on a dark theme; the tail is one stroke, not one per segment; the head goes round once in 5.2 seconds; reduced
 * motion gets the trace with no head and no frames after the first. And the page keeps mountPearlCurrent as one line,
 * beside an env with every part the module asks for. tests/verify-pearl.js measures the real one's contrast in a browser.
 */
'use strict';
process.on('uncaughtException', e => { console.log('  FAIL  the suite threw  → ' + e.stack); process.exit(1); });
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
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'pearlcurrent.js'), 'utf8');

/* A 2D context that keeps every call and every property set, and reads back what was set. */
function context() {
  const ops = [], props = {};
  return { ops, ctx: new Proxy(props, {
    get: (o, k) => k in o ? o[k] : k === 'createLinearGradient'
      ? (...a) => { const g = { args: a, stops: [], addColorStop: (at, c) => g.stops.push([at, c]) }; ops.push(['gradient', g]); return g; }
      : (...a) => { ops.push([k, a]); },
    set: (o, k, v) => { o[k] = v; ops.push(['=' + String(k), v]); return true; } }) };
}
function world(over = {}) {
  const frames = [], cancelled = [], c = context();
  const cv = { isConnected: true, width: 0, height: 0, sized: 0, rect: { width: over.w || 600, height: over.h || 200 },
    getBoundingClientRect: () => cv.rect, getContext: () => over.noCtx ? null : c.ctx };
  let w = 0; Object.defineProperty(cv, 'width', { get: () => w, set: v => { w = v; cv.sized++; } });
  const doc = { visibilityState: 'visible', getElementById: id => id === 'pearlCurrent' && over.canvas !== false ? cv : null,
    documentElement: {} };
  let rafId = 0;
  const ctx = {
    document: doc,
    window: { devicePixelRatio: over.dpr || 2, matchMedia: q => ({ matches: /reduce/.test(q) && !!over.still }) },
    requestAnimationFrame: f => { frames.push({ id: ++rafId, f }); return rafId; },
    cancelAnimationFrame: id => { cancelled.push(id); const i = frames.findIndex(x => x.id === id); if (i >= 0) frames.splice(i, 1); },
    getComputedStyle: () => ({ getPropertyValue: k => k === '--teal' ? ' #0284c7 ' : '' }),
  };
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  const S = { screen: 'home' }, page = { home: 0 };
  let trace = over.trace || null, sampled = 0;
  const rhythm = (kind, t, st) => { sampled++; st.kind = kind; return over.mv === undefined ? 0 : over.mv; };
  const env = { trace: () => trace, setTrace: v => { trace = v; }, S: () => S, homePage: () => page.home,
    rhythmMV: () => over.noRhythm ? undefined : rhythm, themeIsDark: () => over.dark === undefined ? undefined : () => over.dark };
  const threw = [];
  const run = (now) => { const x = frames.shift(); if (x) { try { x.f(now); } catch (e) { threw.push(e); } } return !!x; };
  return { cv, doc, S, page, c, frames, cancelled, env, threw, trace: () => trace, sampled: () => sampled, run,
    mount: () => ctx.window.PearlCurrent.mount(env) };
}
/* The ops of one frame, and the alphas and strokes in it. */
const frameOps = (w, now) => { w.c.ops.length = 0; w.run(now); return w.c.ops.slice(); };
const alphas = ops => ops.filter(o => o[0] === '=globalAlpha').map(o => Math.round(o[1] * 1000) / 1000);
const count = (ops, k) => ops.filter(o => o[0] === k).length;
const firstPath = ops => { const a = ops.findIndex(o => o[0] === 'beginPath'), b = ops.findIndex(o => o[0] === 'stroke'); return ops.slice(a, b); };

head('when it draws at all');
{
  const w = world(); w.mount();
  ok('a mount asks for a frame, and the page keeps the trace', w.frames.length === 1 && w.trace() && typeof w.trace().pause === 'function');
  const first = w.trace(), w2 = w; w2.mount();
  ok('a second mount cancels the frame of the one running and replaces it', w2.cancelled.length === 1 && w2.frames.length === 1 && w2.trace() !== first);
  const none = world({ canvas: false, trace: { raf: 7 } }); none.mount();
  ok('with no canvas on the screen, the one running is cancelled and forgotten, and nothing asked', none.cancelled[0] === 7 && none.trace() === null && none.frames.length === 0);
  const nr = world({ noRhythm: true }); nr.mount();
  const nc = world({ noCtx: true }); nc.mount();
  ok('without the rhythm generator or a 2D context, nothing', nr.frames.length === 0 && nc.frames.length === 0);
  const go = (fn) => { const v = world(); v.mount(); fn(v); const ops = frameOps(v, 1000); return { drew: count(ops, 'stroke') > 0, next: v.frames.length }; };
  const home = go(() => {});
  ok('on Home\'s first page, visible, it draws and asks for the next frame', home.drew && home.next === 1);
  const off = [go(v => { v.S.screen = 'quiz'; }), go(v => { v.page.home = 1; }), go(v => { v.doc.visibilityState = 'hidden'; }), go(v => { v.cv.isConnected = false; })];
  ok('anywhere else (another screen, another page of Home, hidden, the card gone) it draws nothing and stops', off.every(r => !r.drew && r.next === 0), JSON.stringify(off));
  const z = world(); z.mount(); z.cv.rect = { width: 0, height: 0 }; const zo = frameOps(z, 1000);
  ok('a card not yet laid out waits a frame', count(zo, 'stroke') === 0 && z.frames.length === 1);
  const t = world(); t.mount(); t.trace().pause(); const paused = t.cancelled.length;
  t.trace().resume(); t.trace().resume();
  ok('the trace pauses, and resumes once', paused === 1 && t.frames.length === 1 && t.trace().raf > 0);
}

head('the canvas and the trace');
{
  const w = world({ w: 600, h: 200 }); w.mount(); const ops = frameOps(w, 1000);
  ok('the canvas is the card\'s size at the screen\'s density', w.cv.width === 1200 && w.cv.height === 400);
  const d = world({ dpr: 5 }); d.mount(); d.run(1000);
  ok('the density held to three', d.cv.width === 1800);
  const sized = w.cv.sized; w.run(1016);
  ok('not set again while the size holds', w.cv.sized === sized);
  const p = firstPath(ops), move = p.find(o => o[0] === 'moveTo');
  ok('the trace is sampled once per column', count(p, 'lineTo') === 600 && w.sampled() === 601, `${count(p, 'lineTo')} segments, ${w.sampled()} samples`);
  const narrow = world({ w: 50 }); narrow.mount(); const wide = world({ w: 3000 }); wide.mount();
  ok('and never fewer than 120 or more than 1400', count(firstPath(frameOps(narrow, 1000)), 'lineTo') === 120 && count(firstPath(frameOps(wide, 1000)), 'lineTo') === 1400);
  ok('a flat line runs low in the card, at 0.87 of its height', !!move && move[1][1] === 174);
  const tall = world({ h: 200, mv: 1 }); tall.mount(); const big = world({ h: 400, mv: 1 }); big.mount();
  const y = w => ((firstPath(frameOps(w, 1000)).find(o => o[0] === 'moveTo') || [])[1] || [])[1];
  ok('a millivolt is 0.13 of the card\'s height, and 34 pixels at most', Math.abs(y(tall) - (174 - 26)) < 1e-9 && Math.abs(y(big) - (348 - 34)) < 1e-9, `${y(tall)}, ${y(big)}`);
  const n = w.sampled(); w.run(1032);
  ok('sampled again only when the card\'s size changes', w.sampled() === n && (w.cv.rect = { width: 700, height: 200 }, w.run(1048), w.sampled() === n + 701));
  ok('the rhythm is sinus', (() => { let k; const v = world(); v.env.rhythmMV = () => (kind, t, st) => { k = kind; return 0; }; v.mount(); v.run(1000); return k === 'sinus'; })());
}

head('the budget');
{
  const light = world({ dark: false }); light.mount(); const lo = frameOps(light, 1000);
  const dark = world({ dark: true }); dark.mount(); const dk = frameOps(dark, 1000);
  ok('the resting trace at .16, the head at .42 and its glow at .09, in a light theme', JSON.stringify(alphas(lo)) === JSON.stringify([0.16, 1, 0.42, 0.09, 1]), JSON.stringify(alphas(lo)));
  ok('every one halved in a dark theme', JSON.stringify(alphas(dk)) === JSON.stringify([0.08, 1, 0.21, 0.045, 1]), JSON.stringify(alphas(dk)));
  const nd = world(); nd.mount();
  ok('with no theme reader, the light budget', alphas(frameOps(nd, 1000))[0] === 0.16 && !nd.threw.length);
  const g = (lo.find(o => o[0] === 'gradient') || [0, { stops: [], args: [] }])[1], gd = (dk.find(o => o[0] === 'gradient') || [0, { stops: [[], []], args: [] }])[1];
  ok('the tail fades from nothing to .30 of the accent (.15 dark), along x', JSON.stringify(g.stops) === JSON.stringify([[0, 'rgba(2,132,199,0)'], [1, 'rgba(2,132,199,0.3)']]) && gd.stops[1][1] === 'rgba(2,132,199,0.15)' && g.args[1] === 0 && g.args[3] === 0, JSON.stringify(g.stops));
  ok('the colour is the page\'s --teal', lo.some(o => o[0] === '=strokeStyle' && o[1] === '#0284c7'));
  /* Halfway round, where the tail is many segments long. */
  const mid = frameOps(light, 1000 + 2600);
  ok('the tail is one stroke, not one per segment: two strokes a frame', count(lo, 'stroke') === 2 && count(mid, 'stroke') === 2 && count(firstPath(mid.slice(mid.findIndex(o => o[0] === 'stroke') + 1)), 'lineTo') > 50, String(count(mid, 'stroke')));
  const arcs = lo.filter(o => o[0] === 'arc').map(o => o[1][2]);
  ok('the head is a dot of 2.2 in a glow of 6.5', JSON.stringify(arcs) === '[2.2,6.5]');
}

head('the head goes round');
{
  const at = ms => { const w = world({ w: 600 }); w.mount(); w.run(1000); const ops = frameOps(w, 1000 + ms); return ((ops.filter(o => o[0] === 'arc')[0] || [])[1] || [])[0]; };
  ok('halfway through 5.2 seconds it is halfway across', at(2600) === 300, String(at(2600)));
  ok('and at 5.2 seconds it is back at the start', at(5200) === 1 && at(5200 + 1300) === 150);
}

head('reduced motion');
{
  const w = world({ still: true }); w.mount(); const ops = frameOps(w, 1000);
  ok('the trace, and no head', count(ops, 'stroke') === 1 && count(ops, 'arc') === 0 && count(ops, 'gradient') === 0);
  ok('and no frame after it', w.frames.length === 0);
}

head('the page keeps the name, and hands the module every part it asks for');
{
  const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const line = 'function mountPearlCurrent(){ return PearlCurrent.mount(PEARL_CURRENT_ENV); }';
  ok('mountPearlCurrent is one line into the module, and the page keeps the trace', app.split(line).length === 2 && /\nlet pearlTrace=null;/.test(app));
  const slot = app.indexOf('@@SLOT[src:src/ui/pearlcurrent.js]@@'), env = app.indexOf('const PEARL_CURRENT_ENV={');
  ok('the module is slotted once, before the env and the name', app.split('@@SLOT[src:src/ui/pearlcurrent.js]@@').length === 2 && slot >= 0 && slot < env && env < app.indexOf(line));
  const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...app.slice(env, app.indexOf(line)).matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]);
  const missing = asked.filter(k => !given.includes(k));
  ok('every part the module asks of env, the page\'s env gives', asked.length >= 6 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
