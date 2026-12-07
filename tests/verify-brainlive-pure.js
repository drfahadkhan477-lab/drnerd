#!/usr/bin/env node
/**
 * The Brain page, live, src/ui/brainlive.js, over a drawing, a BrainMap and a frame clock written here (roadmap E1).
 *
 *   node tests/verify-brainlive-pure.js
 *
 * It is motion on a study app, so it is held to when it may move: never with reduced motion asked for, no brain drawn, no
 * BrainMap or no frames; about thirty draws a second at most, a step of a tenth of a second at most after a pause; paused,
 * still asking for frames, while the Brain page is covered, the app hidden, a figure or full Apex over it, or motion turned
 * off after it started; stopped for good once the drawing leaves the page, the screen changes, or a newer run replaces it.
 * A run on the same layout continues the last one. What it draws: a spark shown, placed and coloured by its state, its tail
 * behind it, and hidden when it ends; a neuron flashing in proportion to what is left of its flash (half for one never
 * opened) and dark again after; the wiring a spark runs on marked hot while it does. And the turn: a slow sway that moves
 * the light the other way and the wiring a little against the tissue; held still under a finger; leaning to a hovering
 * pointer and settling there exactly; swaying again once it leaves. And the page keeps mountBrainLive as one line, beside
 * an env with every part the module asks for. tests/verify-homepager.js counts the real one's frames.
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
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'brainlive.js'), 'utf8');

function el(o = {}) {
  const x = Object.assign({ attrs: {}, style: {}, isConnected: true }, o);
  x.setAttribute = (k, v) => { x.attrs[k] = String(v); };
  x.getAttribute = k => (k in x.attrs ? x.attrs[k] : null);
  x.removeAttribute = k => { delete x.attrs[k]; };
  return x;
}
function world(over = {}) {
  const sparkEls = [0, 1].map(() => { const g = el(); g.tails = [el(), el()]; g.head = el(); g.halo = el();
    g.querySelectorAll = s => s === '.tail' ? g.tails : []; g.querySelector = s => ({ '.head': g.head, '.halo': g.halo })[s]; return g; });
  const flashes = [el({ attrs: { 'data-i': '0' } }), el({ attrs: { 'data-i': '1' } })];
  const axons = [el({ attrs: { 'data-e': 'e0' } }), el({ attrs: { 'data-e': 'e1' } })];
  const tissue = el(), shade = el();
  const art = el({ querySelectorAll: s => ({ '.bspark': sparkEls, '.flash': flashes, '.brain-axons path': axons })[s] || [],
    querySelector: s => ({ '#sbTissue': tissue, '#sbShade': shade })[s] || null });
  const tilt = el(), net = el();
  { let tf = ''; tilt.writes = 0; Object.defineProperty(tilt.style, 'transform', { get: () => tf, set: v => { tf = v; tilt.writes++; } }); }
  const stage = el({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }) });
  const ids = over.noArt ? {} : { brainArt: art, brainTilt: tilt, brain3d: stage, brainNet: net };
  const frames = [];
  const doc = { hidden: false, getElementById: id => ids[id] || null };
  const ctx = { document: doc, window: { requestAnimationFrame: over.noRaf ? undefined : () => 0 },
    requestAnimationFrame: f => { frames.push(f); return frames.length; }, Math };
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  const L = over.L || { nodes: [{ state: 'due' }, { state: 'new' }] };
  const steps = [];
  const BrainMap = {
    liveInit: (l, tune) => ({ inited: true, tune, sparks: [], flash: {}, live: { FLASH_MS: 200 }, fired: 0 }),
    liveStep: (st, l, dt) => { steps.push(dt); if (over.step) over.step(st, steps.length); },
    sparkAt: (l, st, s, back) => ({ x: s.x - back * 100, y: s.y }),
  };
  let run = over.run || null;
  const S = { screen: 'home' }, page = { home: 1, figPs: null, full: false, motion: true };
  const env = { run: () => run, setRun: v => (run = v), brainArtL: () => ({ L }), BRAIN_TUNE: () => 'TUNE', S: () => S,
    homePage: () => page.home, figPs: () => page.figPs, BrainMap: () => over.noBrainMap ? undefined : BrainMap,
    homeMotionOK: () => over.still ? false : page.motion, apexIsFull: () => page.full };
  /* One frame at time ts, if one was asked for. */
  const tick = ts => { const f = frames.shift(); if (f) f(ts); return !!f; };
  return { ctx, env, doc, art, tilt, net, stage, tissue, shade, sparkEls, flashes, axons, L, S, page, steps, frames, tick,
    run: () => run, mount: () => ctx.window.BrainLive.mount(env) };
}

head('when it moves at all');
{
  const cases = { 'reduced motion': { still: true }, 'no brain drawn': { noArt: true }, 'no BrainMap': { noBrainMap: true }, 'no frames': { noRaf: true } };
  const r = Object.entries(cases).map(([k, o]) => { const w = world(Object.assign({ run: { old: true } }, o)); w.mount(); return [k, w.run() === null && w.frames.length === 0]; });
  ok('never with reduced motion, no brain drawn, no BrainMap or no frames, and the last run forgotten', r.every(x => x[1]), r.filter(x => !x[1]).map(x => x[0]).join(', '));
  const w = world(); w.mount(); const run = w.run();
  ok('otherwise a run on the layout, from the tuning, counting frames, kept by the page, and a frame asked for',
     run && run.L === w.L && run.st.inited && run.st.tune === 'TUNE' && run.frames === 0 && run.running === true && w.frames.length === 1);
  run.frames = 7; run.st.mark = 'kept'; w.mount();
  ok('mounted again on the same layout, it carries on where it was', w.run() !== run && w.run().st.mark === 'kept' && w.run().frames === 7);
  const n = world({ run: { L: { nodes: [] }, st: { mark: 'old' }, frames: 9 } }); n.mount();
  ok('on a new layout, it starts again', n.run().st.inited && n.run().st.mark === undefined && n.run().frames === 0);
}

head('how often it draws');
{
  const w = world(); w.mount();
  w.tick(1000); w.tick(1010); w.tick(1020); w.tick(1035); w.tick(1100);
  ok('at most every thirty milliseconds', w.steps.length === 3 && w.run().frames === 3, `${w.steps.length} steps in 100 ms`);
  ok('the first step is still, then the time since the last, a tenth of a second at most', w.steps[0] === 0 && Math.abs(w.steps[1] - 0.035) < 1e-9 && Math.abs(w.steps[2] - 0.065) < 1e-9, w.steps.join(' '));
  w.tick(5000);
  ok('after a long gap, a tenth of a second', w.steps[3] === 0.1);
  ok('and it asks for the next frame each time', w.frames.length === 1);
}

head('paused, and stopped');
{
  const pauses = { 'Home on another page': w => { w.page.home = 0; }, 'the app hidden': w => { w.doc.hidden = true; }, 'a figure open': w => { w.page.figPs = {}; },
    'Apex full': w => { w.page.full = true; }, 'motion turned off': w => { w.page.motion = false; } };
  const r = Object.entries(pauses).map(([k, f]) => { const w = world(); w.mount(); f(w); w.tick(1000); w.tick(2000); return [k, w.steps.length === 0 && w.frames.length === 1 && w.run().running]; });
  ok('paused, still asking for frames, while covered, hidden, under a figure or full Apex, or with motion turned off', r.every(x => x[1]), r.filter(x => !x[1]).map(x => x[0]).join(', '));
  const back = world(); back.mount(); back.page.home = 0; back.tick(1000); back.tick(5000); back.page.home = 1; back.tick(5010);
  ok('and on coming back, the time paused is not stepped', back.steps.length === 1 && Math.abs(back.steps[0] - 0.01) < 1e-9, back.steps.join(' '));
  const gone = world(); gone.mount(); gone.art.isConnected = false; gone.tick(1000);
  const away = world(); away.mount(); away.S.screen = 'quiz'; away.tick(1000);
  ok('stopped for good when the drawing leaves the page, or the screen changes', !gone.run().running && gone.frames.length === 0 && !away.run().running && away.frames.length === 0);
  const old = world(); old.mount(); const first = old.run(); old.mount(); old.frames.shift()(1000);
  ok('and a run replaced by a newer one stops, leaving the newer one', old.steps.length === 0 && first.running === true && old.run() !== first && old.frames.length === 1);
}

head('what it draws');
{
  const w = world({ step: (st, n) => {
    if (n === 1) { st.sparks = [{ state: 'new', x: 50, y: 20, e: 'e0' }]; st.flash = { 0: 100, 1: 200 }; }
    if (n === 2) { st.sparks = [{ state: 'due', x: 60, y: 20, e: 'e1' }]; st.flash = {}; }
  } });
  w.mount(); w.tick(1000);
  const [s0] = w.sparkEls;
  ok('a spark is shown, its head where BrainMap puts it, its tail behind', s0.style.display === '' && s0.head.attrs.transform === 'translate(50.0 20.0)' && s0.tails[0].attrs.cx === '45.5' && s0.tails[1].attrs.cx === '41.0');
  ok('coloured by its state, a new one as a spark', s0.attrs['data-state'] === 'new' && s0.halo.attrs.fill === 'url(#sbGlowSpark)');
  ok('a neuron flashes in proportion to what is left of its flash, half as bright for one never opened', w.flashes[0].style.opacity === '0.50' && w.flashes[1].style.opacity === '0.50', `${w.flashes[0].style.opacity} ${w.flashes[1].style.opacity}`);
  ok('the wiring a spark runs on is hot', 'data-hot' in w.axons[0].attrs && !('data-hot' in w.axons[1].attrs));
  w.tick(1040);
  ok('its state changing, its colour follows', s0.attrs['data-state'] === 'due' && s0.halo.attrs.fill === 'url(#sbGlowDue)');
  ok('a flash that has ended is dark again', w.flashes[0].style.opacity === '0' && w.flashes[1].style.opacity === '0');
  ok('and the wiring it left is cool, the wiring it is on hot', !('data-hot' in w.axons[0].attrs) && 'data-hot' in w.axons[1].attrs);
  const end = world({ step: (st, n) => { st.sparks = n === 1 ? [{ state: 'due', x: 1, y: 1, e: 'e0' }] : []; } });
  end.mount(); end.tick(1000); end.tick(1040);
  ok('and one that has ended is hidden', end.sparkEls[0].style.display === 'none');
}

head('the turn');
{
  const angle = w => { const m = /rotateX\((-?[\d.]+)deg\) rotateY\((-?[\d.]+)deg\)/.exec(w.tilt.style.transform || ''); return m ? [+m[1], +m[2]] : null; };
  const w = world(); w.mount(); w.tick(1000); const a0 = angle(w); w.tick(3000); const a1 = angle(w);
  ok('it sways on its own', a0 && a1 && (a0[0] !== a1[0] || a0[1] !== a1[1]), `${a0} → ${a1}`);
  ok('the light moves the other way, and the wiring slides against the tissue', (() => { const k = w.run().turn;
    return w.net.attrs.transform === `translate(${(k.y * 0.9).toFixed(1)} ${(-k.x * 0.9).toFixed(1)})` && w.tissue.attrs.cx === (42 - k.y * 1.6).toFixed(1) + '%' && w.tissue.attrs.cy === (36 + k.x * 1.8).toFixed(1) + '%' && w.shade.attrs.cx === (68 - k.y * 1.2).toFixed(1) + '%'; })());
  const h = world(); h.mount(); h.tick(1000); const before = angle(h);
  h.stage.onpointerdown({ pointerType: 'touch' }); h.tick(4000); h.tick(7000);
  ok('under a finger it holds still', JSON.stringify(angle(h)) === JSON.stringify(before), `${before} → ${angle(h)}`);
  h.stage.onpointerleave(); h.tick(9000);
  ok('and sways again once the finger leaves', JSON.stringify(angle(h)) !== JSON.stringify(before));
  const p = world(); p.mount();
  p.stage.onpointermove({ pointerType: 'mouse', clientX: 200, clientY: 0 });
  for (let t = 1000; t < 4000; t += 40) p.tick(t);
  const k = p.run().turn;
  ok('it leans to a hovering pointer and settles there exactly', k.y === 14 && k.x === 8, `${k.x} ${k.y}`);
  const writes = p.tilt.writes; p.tick(5000); p.tick(5040);
  ok('and, settled, draws nothing new', p.tilt.writes === writes, `${p.tilt.writes - writes} new writes`);
  p.stage.onpointerleave(); for (let t = 6000; t < 6400; t += 40) p.tick(t);
  ok('the pointer gone, it sways again', p.run().turn.y !== 14);
}

head('the page keeps the name, and hands the module every part it asks for');
{
  const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const line = 'function mountBrainLive(){ return BrainLive.mount(BRAIN_LIVE_ENV); }';
  ok('mountBrainLive is one line into the module, and the page keeps the run', app.split(line).length === 2 && /\nlet brainLiveRun=null, brainSel=-1;/.test(app));
  /* The layout the live brain reads is the Brain page's own, kept in BRAIN_STATE since E1 part 5e; brainArtL is a view of it. */
  ok('BRAIN_LIVE_ENV reads the layout through brainArtL, the page\'s view of BRAIN_STATE.art', app.split('brainArtL:()=>brainArtL,').length === 2
     && app.split("Object.defineProperties(window,{brainArtL:{get(){ return BRAIN_STATE.art; },set(v){ BRAIN_STATE.art=v; },configurable:true}});").length === 2);
  const slot = app.indexOf('@@SLOT[src:src/ui/brainlive.js]@@'), env = app.indexOf('const BRAIN_LIVE_ENV={');
  ok('the module is slotted once, before the env and the name', app.split('@@SLOT[src:src/ui/brainlive.js]@@').length === 2 && slot >= 0 && slot < env && env < app.indexOf(line));
  const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...app.slice(env, app.indexOf(line)).matchAll(/[{,]\s*(\w+)(?=\s*[:,}])/g)].map(m => m[1]);
  const missing = asked.filter(k => !given.includes(k));
  ok('every part the module asks of env, the page\'s env gives', asked.length >= 10 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
