#!/usr/bin/env node
/*
 * The trace monitor — src/ui/ecgmonitor.js (roadmap E1, part 7d): the live scrolling ECG on a canvas, and the one-shot
 * blip an answer draws.
 *
 *   node tests/verify-ecgmonitor-pure.js
 *
 * Pure Node: the module runs in a context with a canvas, a frame clock, an IntersectionObserver, matchMedia and timers
 * written here, each recording what it was handed, so what the monitor draws and when shows in the record.
 *
 * What is measured, rather than assumed:
 *   - bind(env): a class; a monitor fits its canvas to its box at the device's pixel ratio, capped at 3, and a box with
 *     no size leaves the canvas as it was;
 *   - every sample comes from env.rhythmMV, with the monitor's rhythm, its own state and the sample's time, and is handed
 *     to onSample; setRhythm() starts the strip again;
 *   - start(): one frame asked for however many times it is called; a step of more than 80 ms counted as 80; a canvas out
 *     of view keeps asking for frames and draws nothing, its time standing still; under reduced motion one still strip
 *     drawn and no frame asked for; stop() cancels the frame; destroy() lets go of the observer and nothing starts again;
 *   - blip(host,ok,env): nothing without a host or under reduced motion; else a canvas classed blip-canvas added to host,
 *     the env's monitor made on it (sinus, #34D399, amplitude 30 when right; asystole, #F87171, amplitude 6 when wrong)
 *     and started, destroyed after 1500 ms (1200 ms when wrong) with the canvas classed blip-out, and removed 420 ms later;
 *   - the page: ECGMonitor a const made by bind(ECG_MONITOR_ENV) and feedbackBlip one line, each declared once; no class
 *     of its own; the slot, then the env, then the const, all above LAB_ENV, mountHero and every monitor the page makes;
 *     and ECG_MONITOR_ENV, read from the page and run, reaches the page's rhythmMV and its ECGMonitor.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const MODULE = read('src/ui/ecgmonitor.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n' + t);
const J = x => JSON.stringify(x);
/* A part that throws is a FAIL of its own, counted, and the parts after it still run. */
const section = (t, fn) => { head(t); try { fn(); } catch (err) { ok('the part ran to its end', false, String(err && err.message)); } };

/* A browser of stand-ins. box is the canvas's size on the page; reduce answers the reduced-motion query. */
function world({ dpr = 2, reduce = false, box = { width: 200, height: 50 }, io = true } = {}) {
  const log = [], frames = [], timers = [], observers = [];
  let nextFrame = 1;
  const ctx = new Proxy({}, {
    get: (t, k) => k in t ? t[k] : (...a) => log.push(['ctx.' + String(k)].concat(a)),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  const canvas = () => {
    const classes = [];
    return { width: 0, height: 0, getContext: () => ctx, getBoundingClientRect: () => box,
      classList: { add: c => classes.push(c), list: classes }, className: '', removed: false, remove() { this.removed = true; } };
  };
  const c = {
    log, frames, timers, observers, ctx, canvas,
    window: { devicePixelRatio: dpr, matchMedia: q => ({ matches: reduce && /prefers-reduced-motion/.test(q) }) },
    requestAnimationFrame: f => { frames.push({ id: nextFrame, f }); return nextFrame++; },
    cancelAnimationFrame: id => log.push(['cancel', id]),
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; },
    document: { createElement: t => { const e = canvas(); e.tag = t; return e; } },
  };
  if (io) c.IntersectionObserver = function (cb) { const o = { cb, watched: [], gone: false, observe: e => o.watched.push(e), disconnect: () => { o.gone = true; } };
    observers.push(o); return o; };
  c.window.window = c.window;
  vm.createContext(c);
  vm.runInContext(MODULE, c);
  c.M = vm.runInContext('window.EcgMonitor', c) || c.EcgMonitor;
  c.frame = now => { const f = frames.shift(); if (f) f.f(now); return !!f; };
  return c;
}

section('bind(env): the monitor, fitted to its canvas', () => {
  const w = world({ dpr: 4 });
  const samples = [];
  const Mon = w.M.bind({ rhythmMV: (k, t, st) => { samples.push([k, t, st]); return 0.5; } });
  ok('bind(env) gives a class', typeof Mon === 'function' && /^class\b/.test(Function.prototype.toString.call(Mon)));
  const cv = w.canvas();
  const m = new Mon(cv, { kind: 'afib' });
  ok('a monitor fits its canvas to its box at the device\'s pixel ratio, capped at 3', cv.width === 600 && cv.height === 150 && m.w === 200 && m.h === 50
     && w.log.some(e => e[0] === 'ctx.setTransform' && e[1] === 3 && e[4] === 3), J([cv.width, cv.height, m.w, m.h]));
  ok('its options are the page\'s defaults, with those handed in over them', m.o.kind === 'afib' && m.o.speed === 0.13 && m.o.amp === 52 && m.o.color === '#5EEAD4' && m.o.glow === true);
  ok('it watches its own canvas for whether it is in view', w.observers.length === 1 && w.observers[0].watched[0] === cv);
  const flat = world({ box: { width: 0, height: 0 } });
  const cv0 = flat.canvas(); cv0.width = 7;
  const m0 = new (flat.M.bind({ rhythmMV: () => 0 }))(cv0, {});
  ok('a box with no size leaves the canvas as it was', cv0.width === 7 && m0.w === undefined);
});

section('the samples: from env.rhythmMV, with the rhythm, the state and the time', () => {
  const w = world();
  const asked = [], heard = [];
  const Mon = w.M.bind({ rhythmMV: (k, t, st) => { asked.push([k, t, st]); return t / 1000; } });
  const m = new Mon(w.canvas(), { kind: 'vt', onSample: (k, t, v) => heard.push([k, t, v]) });
  m.t = 20; m.step(20);
  ok('every sample in a step comes from env.rhythmMV with the monitor\'s rhythm and its own state, at 240 a second',
     asked.length === 5 && asked.every(a => a[0] === 'vt' && a[2] === m.state) && asked[0][1] === 0 && Math.abs(asked[4][1] - 4 * 1000 / 240) < 1e-9, J(asked.map(a => a[1])));
  ok('and is handed to onSample with its value', heard.length === 5 && heard.every((h, i) => h[0] === 'vt' && h[1] === asked[i][1] && h[2] === asked[i][1] / 1000));
  ok('the step draws the strip', w.log.some(e => e[0] === 'ctx.stroke') && w.log.some(e => e[0] === 'ctx.lineTo'));
  m.setRhythm('sinus');
  ok('setRhythm() starts the strip again, with a state of its own', m.o.kind === 'sinus' && m.pts.length === 0 && m.t === 0 && J(m.state) === '{}' && m.state !== asked[0][2]);
});

section('start(): once a frame, at most 80 ms a step, nothing drawn out of view', () => {
  const w = world();
  const Mon = w.M.bind({ rhythmMV: () => 0 });
  const frameSeen = [];
  const m = new Mon(w.canvas(), { onFrame: t => frameSeen.push(t) });
  m.start(); m.start();
  ok('one frame asked for however many times it is started', w.frames.length === 1);
  w.frame(1000); w.frame(1016); w.frame(1500);
  ok('the first frame sets the clock; a step of more than 80 ms is counted as 80', J(frameSeen) === J([0, 16, 96]), J(frameSeen));
  w.observers[0].cb([{ isIntersecting: false }]);
  const drawnBefore = w.log.filter(e => e[0] === 'ctx.stroke').length;
  w.frame(1600); w.frame(1700);
  ok('out of view it keeps asking for frames, its time standing still and nothing drawn',
     w.frames.length === 1 && m.t === 96 && frameSeen.length === 3 && w.log.filter(e => e[0] === 'ctx.stroke').length === drawnBefore, J([m.t, frameSeen.length, w.frames.length]));
  w.observers[0].cb([{ isIntersecting: true }]);
  w.frame(1716);
  ok('back in view it goes on from where it waited', m.t === 112 && frameSeen.length === 4, String(m.t));
  const id = m.raf;
  m.stop();
  ok('stop() cancels the frame asked for', w.log.some(e => e[0] === 'cancel' && e[1] === id) && m.raf === null && m.last === null);
  m.start(); m.destroy();
  const left = w.frames.length;
  w.frame(1800); m.start();
  ok('destroy() lets go of the observer, and nothing starts again', w.observers[0].gone && m.dead && w.frames.length === left - 1 && frameSeen.length === 4);
  const noIo = world({ io: false });
  const n = new (noIo.M.bind({ rhythmMV: () => 0 }))(noIo.canvas(), {});
  n.start(); noIo.frame(10); noIo.frame(26);
  ok('without IntersectionObserver it draws as before', n.inView && n.t === 16 && noIo.log.some(e => e[0] === 'ctx.stroke'), String(n.t));
});

section('start() under reduced motion: one still strip', () => {
  const w = world({ reduce: true });
  const asked = [];
  const m = new (w.M.bind({ rhythmMV: (k, t) => { asked.push(t); return 0; } }))(w.canvas(), { kind: 'flutter', speed: 0.5 });
  m.start();
  ok('no frame is asked for, and one strip across the canvas is drawn from env.rhythmMV',
     w.frames.length === 0 && m.raf === null && asked.length === Math.ceil(200 / ((1000 / 240) * 0.5)) && w.log.some(e => e[0] === 'ctx.stroke'), J([w.frames.length, asked.length]));
});

section('blip(host,ok,env): a beat for right, a flatline for wrong', () => {
  const made = [];
  const blipIn = (o, ok_) => {
    const w = world(o);
    const host = o.noHost ? null : { kids: [], appendChild(e) { this.kids.push(e); } };
    class Fake { constructor(cv, op) { this.cv = cv; this.op = op; this.log = []; made.push(this); } start() { this.log.push('start'); } destroy() { this.log.push('destroy'); } }
    const r = w.M.blip(host, ok_, { ECGMonitor: Fake, rhythmMV: () => 0 });
    return { w, host, r, made: made.splice(0) };
  };
  const none = blipIn({ noHost: true }, true);
  ok('nothing without a host', none.made.length === 0 && none.w.timers.length === 0);
  const still = blipIn({ reduce: true }, true);
  ok('nothing under reduced motion', still.made.length === 0 && still.host.kids.length === 0 && still.w.timers.length === 0);
  const right = blipIn({}, true);
  const cv = right.host.kids[0];
  ok('right: a canvas classed blip-canvas on the host, and the env\'s monitor made on it, a sinus beat in green, and started',
     right.host.kids.length === 1 && cv.tag === 'canvas' && cv.className === 'blip-canvas' && right.made.length === 1 && right.made[0].cv === cv
     && J(right.made[0].op) === J({ kind: 'sinus', speed: 0.30, color: '#34D399', amp: 30, lineWidth: 2.2 }) && J(right.made[0].log) === J(['start']), J(right.made.map(m => m.op)));
  ok('after 1500 ms the monitor is destroyed and the canvas classed blip-out; removed 420 ms after',
     right.w.timers.length === 1 && right.w.timers[0].ms === 1500 && (right.w.timers[0].f(), J(right.made[0].log) === J(['start', 'destroy']))
     && J(cv.classList.list) === J(['blip-out']) && !cv.removed && right.w.timers[1].ms === 420 && (right.w.timers[1].f(), cv.removed), J(right.w.timers.map(t => t.ms)));
  const wrong = blipIn({}, false);
  ok('wrong: a flatline in red, small, taken down after 1200 ms',
     J(wrong.made[0].op) === J({ kind: 'asystole', speed: 0.30, color: '#F87171', amp: 6, lineWidth: 2.2 }) && wrong.w.timers[0].ms === 1200, J([wrong.made[0].op, wrong.w.timers[0].ms]));
  const real = world();
  const host = { kids: [], appendChild(e) { this.kids.push(e); } };
  const env = { rhythmMV: () => 0 };
  env.ECGMonitor = real.M.bind(env);
  real.M.blip(host, true, env);
  ok('with the page\'s own monitor, the blip sweeps: a frame asked for', real.frames.length === 1 && host.kids.length === 1);
});

section('the page: ECGMonitor a const, feedbackBlip one line, the slot above every monitor the page makes', () => {
  const raw = read('app/systole.html');
  const page = blankComments(raw);
  const count = t => page.split(t).length - 1;
  const CONST = 'const ECGMonitor=EcgMonitor.bind(ECG_MONITOR_ENV);', LINE = 'function feedbackBlip(host,ok){ return EcgMonitor.blip(host,ok,ECG_MONITOR_ENV); }';
  ok('ECGMonitor is a const made by bind(ECG_MONITOR_ENV), and feedbackBlip one line into the module, each declared once',
     count(CONST) === 1 && count(LINE) === 1 && count('function feedbackBlip(') === 1 && (page.match(/\bECGMonitor\s*=/g) || []).length === 1, J([count(CONST), count(LINE)]));
  ok('the page keeps no monitor class of its own', !/\bclass\s+ECGMonitor\b/.test(page) && !/new\s+ECGMonitor\(cv,\{kind:ok/.test(page));
  const SLOT = '@@SLOT[src:src/ui/ecgmonitor.js]@@', ENV = 'const ECG_MONITOR_ENV=';
  const at = t => page.indexOf(t);
  /* Home's strip is made by src/ui/heroheart.js since roadmap E1, part 7t, over HERO_ENV, which lends it the const. */
  const users = ['const LAB_ENV=', 'function mountHero(', 'const HERO_ENV='].map(t => [t, at(t)]);
  ok('the slot once, then ECG_MONITOR_ENV, then the const, above LAB_ENV, mountHero, HERO_ENV and every monitor the page makes',
     count(SLOT) === 1 && count(ENV) === 1 && at(SLOT) < at(ENV) && at(ENV) < at(CONST) && at('function rhythmMV(') < at(ENV)
     && users.every(([, i]) => i > at(CONST)) && [...page.matchAll(/new ECGMonitor\(/g)].every(m => m.index > at(CONST)), J(users));
  const envLine = (page.match(/const ECG_MONITOR_ENV=[^\n]*\n/) || [''])[0];
  const c = { calls: [] };
  vm.createContext(c);
  const ran = (() => { try {
    vm.runInContext('function rhythmMV(k,t,st){ calls.push([k,t,st]); return 0.25; }\n' + envLine.replace(/^const /, 'var ') + '\nvar ECGMonitor="page class";\nvar v=ECG_MONITOR_ENV.rhythmMV("sinus",12,"st");', c);
    return J(vm.runInContext('[v, calls, ECG_MONITOR_ENV.ECGMonitor]', c)); } catch (err) { return 'THREW ' + err.message; } })();
  ok('ECG_MONITOR_ENV, read from the page and run, reaches the page\'s rhythmMV and its ECGMonitor', ran === J([0.25, [['sinus', 12, 'st']], 'page class']), ran);
  const mod = blankComments(MODULE);
  const KEYS = ['ECGMonitor', 'rhythmMV'];
  const asked = [...new Set([...mod.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...new Set([...envLine.matchAll(/[{,](?:get |set )?(\w+)\s*[:(]/g)].map(m => m[1]))].sort();
  ok('every part the module asks of env, the page\'s env gives, and it gives nothing more', J(asked) === J(KEYS) && J(given) === J(KEYS), J([asked, given]));
  ok('the module samples only through env, never the page\'s rhythmMV by name', !/(?<![.\w$])rhythmMV\(/.test(mod));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
