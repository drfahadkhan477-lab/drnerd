#!/usr/bin/env node
/**
 * The pen's layer over one host, src/ui/ink.js, on a host, a canvas and pointer events written here (roadmap E1).
 *
 *   node tests/verify-ink-pure.js
 *
 * The rules a hand meets: a host has no canvas until there is ink to show or a pen in hand (a canvas the host's size at
 * the screen's density is megabytes, and most questions are never marked); a finger within four seconds of the Pencil is
 * a palm and draws nothing; a stroke is kept simplified, with its tool, colour and size, and saved; the eraser takes the
 * one stroke under it, measured with the vertical squeezed; the pen's stroke is written on a live canvas of its own, the
 * highlighter's never; the Pencil touching a put-away rail brings the tools back; the canvas is not resized, and so not
 * cleared, when its size has not changed. And the page keeps attachInk as one line, beside an env with every part the
 * module asks for. tests/verify-ink.js draws the real thing in a browser.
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
const J = x => JSON.stringify(x);
const { blankComments } = require('./_source.js');
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'ink.js'), 'utf8');

/* A canvas that keeps what is done to it. */
function canvas() {
  const ops = [];
  const ctx = new Proxy({ ops }, { get: (o, k) => k in o ? o[k] : (...a) => { ops.push([k, a]); }, set: (o, k, v) => { o[k] = v; ops.push(['=' + String(k), [v]]); return true; } });
  const c = { className: '', width: 0, height: 0, sized: 0, listeners: {}, ctx,
    setAttribute() {}, getContext: () => ctx, addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
    setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 200 }) };
  let w = 0;
  Object.defineProperty(c, 'width', { get: () => w, set: v => { w = v; c.sized++; } });
  return c;
}
function world(over = {}) {
  const made = [];
  const ctx = {
    document: { createElement: () => { const c = canvas(); made.push(c); return c; } },
    window: { devicePixelRatio: over.dpr || 2, addEventListener() {} },
    ResizeObserver: class { constructor(f) { this.f = f; } observe() {} },
    Date: { now: () => ctx.__now },
    __now: 100000,
  };
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  const T = Object.assign({ active: false, erase: false, tool: 'pen', color: '#123', sizeKey: 'M', min: false, autoMin: false }, over.T || {});
  const INK = over.ink || {}, hosts = new Set(), calls = [];
  let seen = over.penSeen || 0;
  const rec = (k, f) => (...a) => { calls.push(k); return f ? f(...a) : undefined; };
  const env = {
    T: () => T, ink: () => INK, tools: () => ({ pen: { w: 2, alpha: 1 }, hl: { w: 14, alpha: 0.35 } }), hosts: () => hosts,
    fx: () => ({ widthFor: () => 2, tiltFactor: (x, y) => 0.5 }), penSeen: () => seen, setPenSeen: v => { seen = v; },
    inkLib: () => over.lib === undefined ? null : over.lib, inkComp: () => 'source-over', fillOutline: rec('fillOutline'), penOutline: () => [],
    roundPt: p => p.map(v => Math.round(v * 1e4) / 1e4), simplifyStroke: rec('simplify', s => Object.assign({}, s, { simplified: true })),
    saveInkSoon: rec('save'), refreshRail: rec('rail'), armAutoMinimize: rec('arm'), disarmAutoMinimize: rec('disarm'),
    railMin: rec('railMin'), pencilOn: () => over.pencilOn !== false,
  };
  const host = { clientWidth: 400, clientHeight: 200, kids: [], classList: { add(c) { host.cls = c; } }, appendChild(k) { host.kids.push(k); } };
  return { ctx, env, T, INK, hosts, calls, host, made, seen: () => seen,
    attach: (key = 'q1:q') => ctx.window.Ink.attach(host, key, env),
    ev: (type, o) => { const cv = host.kids.find(k => k.className === 'ink-canvas'); const e = Object.assign({ pointerId: 1, clientX: 100, clientY: 50, pressure: 0.5, buttons: 1, preventDefault() {} }, o);
      (cv.listeners[type] || []).forEach(f => f(e)); } };
}
const n = w => (w.INK['q1:q'] || []).length;
const dot = (x, y) => ({ t: 'pen', c: '#000', sz: 'M', p: [[x, y, 0.5, 0]] });

head('a canvas only when there is something to show or a hand to draw with');
{
  const w = world(); w.attach();
  ok('a host with no ink and the pen off is marked, kept, and has no canvas', w.host.__ink === 'q1:q' && w.host.cls === 'ink-host' && w.hosts.has(w.host) && w.made.length === 0);
  const twice = world({ ink: { 'q1:q': [dot(0.5, 0.5)] } }); twice.attach(); twice.attach('q2:q');
  ok('and asked again, it is not bound twice', twice.made.length === 1 && twice.host.__ink === 'q1:q');
  w.host.__make();
  ok('when the pen is picked up, the canvas is made: the host\'s size at the screen\'s density', w.made.length === 1 && w.made[0].width === 800 && w.made[0].height === 400 && w.made[0].className === 'ink-canvas');
  const s = world({ ink: { 'q1:q': [dot(0.5, 0.5)] } }); s.attach();
  ok('a host with saved strokes has its canvas at once', s.made.length === 1);
  const a = world({ T: { active: true } }); a.attach();
  ok('and so has one with the pen in hand', a.made.length === 1);
  const d = world({ dpr: 5, T: { active: true } }); d.attach();
  ok('the density is held to three at most', d.made[0].width === 1200);
  const before = s.made[0].sized; s.host.__fit();
  ok('fitted again at the same size, the canvas is not resized, and so not cleared', s.made[0].sized === before);
  s.host.clientWidth = 500; s.host.__fit();
  ok('and resized when the host is', s.made[0].width === 1000 && s.made[0].sized > before);
}

head('a stroke');
{
  const w = world({ T: { active: true } }); w.attach('q1:q');
  w.ev('pointerdown', { pointerType: 'pen', clientX: 40, clientY: 20 });
  w.ev('pointermove', { pointerType: 'pen', clientX: 80, clientY: 40 });
  w.ev('pointerup', { pointerType: 'pen' });
  const s = (w.INK['q1:q'] || [])[0];
  ok('is kept simplified, with its tool, colour and size, in fractions of the host', s && s.simplified && s.t === 'pen' && s.c === '#123' && s.sz === 'M' && s.p.length === 2 && s.p[0][0] === 0.1 && s.p[0][1] === 0.1, JSON.stringify(s));
  ok('and is saved, and the rail told', w.calls.includes('save') && w.calls.includes('rail'));
  ok('pressure is the pen\'s, or half when it gives none', s.p[0][2] === 0.5 && (() => { const v = world({ T: { active: true } }); v.attach(); v.ev('pointerdown', { pointerType: 'pen', pressure: 0 }); v.ev('pointerup', {}); return v.INK['q1:q'][0].p[0][2] === 0.5; })()
     && (() => { const v = world({ T: { active: true } }); v.attach(); v.ev('pointerdown', { pointerType: 'pen', pressure: 0.8 }); v.ev('pointerup', {}); return v.INK['q1:q'][0].p[0][2] === 0.8; })());
  ok('and its tilt is read when it has one', (() => { const v = world({ T: { active: true } }); v.attach(); v.ev('pointerdown', { pointerType: 'pen', tiltX: 30 }); v.ev('pointerup', {}); return v.INK['q1:q'][0].p[0][3] === 0.5; })());
  const off = world(); off.attach(); off.host.__make(); off.ev('pointerdown', { pointerType: 'pen' }); off.ev('pointerup', {});
  ok('with the pen put down, nothing is drawn', !(off.INK['q1:q'] || []).length);
}

head('the palm');
{
  const w = world({ T: { active: true } }); w.attach();
  w.ev('pointerdown', { pointerType: 'pen' }); w.ev('pointerup', {});
  ok('the Pencil, first seen, is remembered and the rail told', w.seen() === 100000 && w.calls.filter(c => c === 'rail').length >= 2);
  w.ctx.__now = 103000; w.ev('pointerdown', { pointerType: 'touch' }); w.ev('pointerup', {});
  ok('a finger within four seconds of it is a palm, and draws nothing', n(w) === 1);
  w.ctx.__now = 104500; w.ev('pointerdown', { pointerType: 'touch' }); w.ev('pointerup', {});
  ok('after four seconds a finger draws', n(w) === 2);
  const m = world({ T: { active: true }, penSeen: 100000 }); m.attach(); m.ev('pointerdown', { pointerType: 'mouse' }); m.ev('pointerup', {});
  ok('a mouse always draws', n(m) === 1);
}
{
  /* The hand resting on the glass while the Pencil writes: a pointer of its own, put down before the Pencil or after it. */
  const PEN = { pointerType: 'pen', pointerId: 1 }, PALM = { pointerType: 'touch', pointerId: 2, clientX: 300, clientY: 150 };
  const write = (type, first) => {
    const w = world({ T: { active: true }, penSeen: first ? 0 : 99000 }); w.attach();
    if (first) w.ev('pointerdown', PALM);
    w.ev('pointerdown', Object.assign({}, PEN, { clientX: 40, clientY: 20 })); if (!first) w.ev('pointerdown', PALM);
    for (let i = 1; i <= 10; i++) { w.ev('pointermove', Object.assign({}, PEN, { clientX: 40 + i, clientY: 20 })); if (i === 2) w.ev('pointermove', PALM); if (i === 4) w.ev(type, PALM); }
    w.ev('pointerup', PEN);
    return (w.INK['q1:q'] || []).map(s => s.p.length + ' to ' + s.p[s.p.length - 1][0]).join('; ');
  };
  const got = [['pointerup', false], ['pointercancel', false], ['pointerleave', false], ['pointerup', true], ['pointercancel', true]].map(([t, f]) => write(t, f));
  ok('a palm lifted, taken back or slid off while the Pencil writes does not cut its stroke, nor put a point in it', got.every(g => g === '11 to 0.125'), got.join(' | '));
  const w = world({ T: { active: true } }); w.attach(); w.ev('pointerdown', PEN); w.ctx.__now = 105000; w.ev('pointerdown', PALM); w.ev('pointermove', PEN); w.ev('pointerup', PEN); w.ev('pointerup', PALM);
  ok('nor does one put down while the Pencil has been held still for longer than a palm is watched for', n(w) === 1 && w.INK['q1:q'][0].p.length === 2, JSON.stringify(w.INK));
  const F = (id, x) => ({ pointerType: 'touch', pointerId: id, clientX: x, clientY: 100 }), f = world({ T: { active: true } }); f.attach();
  f.ev('pointerdown', F(3, 40)); f.ev('pointerdown', F(4, 200)); f.ev('pointermove', F(3, 60)); f.ev('pointermove', F(4, 220)); f.ev('pointerup', F(4, 220)); f.ev('pointerup', F(3, 60));
  ok('and of two fingers one draws, and the other puts no point in its line', n(f) === 1 && f.INK['q1:q'][0].p.map(p => p[0]).join() === '0.5,0.55', JSON.stringify(f.INK));
}

head('the eraser');
{
  const strokes = () => [dot(0.10, 0.10), dot(0.50, 0.50), dot(0.52, 0.50)];
  const w = world({ T: { active: true, erase: true }, ink: { 'q1:q': strokes() } }); w.attach();
  w.ev('pointerdown', { pointerType: 'mouse', clientX: 204, clientY: 100 });
  ok('takes the one stroke under it, the last drawn first, and saves', n(w) === 2 && w.INK['q1:q'][1].p[0][0] === 0.5 && w.calls.includes('save'), JSON.stringify(w.INK['q1:q'].map(s => s.p[0][0])));
  const far = world({ T: { active: true, erase: true }, ink: { 'q1:q': strokes() } }); far.attach();
  far.ev('pointerdown', { pointerType: 'mouse', clientX: 300, clientY: 180 });
  ok('and nothing where there is no stroke', n(far) === 3 && !far.calls.includes('save'));
  /* The reach is 0.022 of the host's width, and three-fifths as far up and down counts the same: a point 0.03 of the height
     away (0.018 weighed) is reached, one 0.03 of the width away is not. */
  const y = world({ T: { active: true, erase: true }, ink: { 'q1:q': [dot(0.5, 0.5)] } }); y.attach(); y.ev('pointerdown', { pointerType: 'mouse', clientX: 200, clientY: 106 });
  const x = world({ T: { active: true, erase: true }, ink: { 'q1:q': [dot(0.5, 0.5)] } }); x.attach(); x.ev('pointerdown', { pointerType: 'mouse', clientX: 212, clientY: 100 });
  ok('its reach is squeezed up and down', n(y) === 0 && n(x) === 1);
}

head('the live canvas, and the rail');
{
  const p = world({ T: { active: true }, lib: {} }); p.attach(); p.ev('pointerdown', { pointerType: 'pen' });
  ok('the pen\'s stroke, with the pen\'s library there, is written on a live canvas of its own', p.host.kids.some(k => k.className === 'ink-live'));
  const h = world({ T: { active: true, tool: 'hl' }, lib: {} }); h.attach(); h.ev('pointerdown', { pointerType: 'pen' });
  ok('the highlighter\'s never is', !h.host.kids.some(k => k.className === 'ink-live'));
  const n = world({ T: { active: true } }); n.attach(); n.ev('pointerdown', { pointerType: 'pen' });
  ok('nor is any stroke without the library', !n.host.kids.some(k => k.className === 'ink-live'));
  const r = world({ T: { active: false, min: true, autoMin: true } }); r.attach(); r.host.__make(); r.ev('pointerdown', { pointerType: 'pen' });
  ok('the Pencil touching a rail put away brings the tools back', r.T.active === true && r.calls.includes('railMin'));
  const s = world({ T: { active: false, min: true, autoMin: true }, pencilOn: false }); s.attach(); s.host.__make(); s.ev('pointerdown', { pointerType: 'pen' });
  ok('but not while Settings has the tools away', s.T.active === false);
}

head('the page keeps the name, and hands the module every part it asks for');
{
  const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const line = 'function attachInk(host,key){ return Ink.attach(host,key,INK_ENV); }';
  ok('attachInk is one line into the module, and the page keeps penSeen', app.split(line).length === 2 && /\nlet penSeen=0;/.test(app));
  const slot = app.indexOf('@@SLOT[src:src/ui/ink.js]@@'), env = app.indexOf('const INK_ENV={');
  ok('the module is slotted once, before the env and the name', app.split('@@SLOT[src:src/ui/ink.js]@@').length === 2 && slot >= 0 && slot < env && env < app.indexOf(line));
  /* The layer's env, INK_ENV; the saving's (E1, part 7e) is INK_SAVE_ENV, held below. */
  const LAYER = MOD.slice(0, MOD.indexOf('/* saveNow(env), saveSoon(env) and flush(env)'));
  const asked = [...new Set([...LAYER.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...app.slice(env, app.indexOf(line)).matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]);
  const missing = asked.filter(k => !given.includes(k));
  ok('every part the module asks of env, the page\'s env gives', asked.length >= 15 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
}

head('whether a question carries marks, moved from the page (roadmap E1, the readers)');
{
  const c = { window: {} }; vm.createContext(c); vm.runInContext(MOD, c);
  const I = c.window.Ink;
  const val = f => { try { return String(f()); } catch (err) { return 'THREW ' + err.message; } };
  const INK = { 'q1:q': [[1]], 'q1:f0': [], 'q10:q': [[2]], 'q2:e': [] }, NOTES = { q3: [{ id: 'n' }], q4: [] };
  const got = ['q1', 'q3', 'q2', 'q4', 'q5', 'q'].map(q => q + ':' + val(() => I.hasMarkup(INK, NOTES, q))).join(' ');
  ok('a stroke on any host, or a note, marks it; empty strokes, empty notes, another question\'s ink, or a prefix of its id, do not',
     got === 'q1:true q3:true q2:false q4:false q5:false q:false', got);
  ok('ink on q10 is not ink on q1', val(() => I.hasMarkup({ 'q10:q': [[1]] }, {}, 'q1')) === 'false');
  const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const LINE = 'function hasMarkup(qid){ return Ink.hasMarkup(INK,NOTES,qid); }';
  ok('the page keeps hasMarkup() as one line handing over INK and NOTES, defined once, below the module\'s slot, and no copy',
     app.split(LINE).length === 2 && app.split('function hasMarkup(').length === 2 && app.indexOf(LINE) > app.indexOf('@@SLOT[src:src/ui/ink.js]@@') && !app.includes("k.startsWith(qid+':')&&INK[k].length"),
     String(app.split(LINE).length - 1));
}

head('when the ink is saved, moved from the page (roadmap E1, part 7e)');
{
  /* A clock and timers held by hand: Date.now() is t, each setTimeout is kept until it is run. */
  const c = { window: {}, t: 1000 };
  c.timers = []; c.setTimeout = (f, ms) => { c.timers.push({ f, ms, live: true }); return c.timers.length; }; c.clearTimeout = id => { if (c.timers[id - 1]) c.timers[id - 1].live = false; };
  c.Date = { now: () => c.t };
  vm.createContext(c); vm.runInContext(MOD, c);
  const I = c.window.Ink;
  const saves = [];
  let hydrated = false;
  const env = { saveJSON: (k, v) => (saves.push(k + '=' + v), 'wrote'), key: () => 'K', ink: () => 'INK', store: () => ({ isHydrated: () => hydrated }), idle: () => 900, max: () => 10000,
    saveNow: () => I.saveNow(env), flush: () => I.flush(env) };
  const live = () => c.timers.filter(x => x.live);
  I.saveSoon(env);
  ok('before the store has hydrated, the ink is saved at once and no timer is left', J(saves) === J(['K=INK']) && live().length === 0, J(saves) + ' ' + live().length);
  hydrated = true; saves.length = 0; c.timers.length = 0;
  I.saveSoon(env);
  ok('after, it waits for the pen to be still: one timer, of the idle time', live().length === 1 && live()[0].ms === 900 && saves.length === 0, J(live().map(x => x.ms)));
  c.t += 9500; I.saveSoon(env);
  ok('a stroke later starts the wait again, never past the outside limit from the first stroke not yet saved', live().length === 1 && live()[0].ms === 500, J(live().map(x => x.ms)));
  live()[0].f();
  ok('when the wait ends, the ink is saved once and nothing waits', J(saves) === J(['K=INK']) && live().length === 0, J(saves));
  saves.length = 0; I.flush(env);
  ok('a flush with nothing new saves nothing', saves.length === 0, J(saves));
  I.saveSoon(env); const back = I.saveNow(env);
  ok('saving now clears the wait, saves, and hands back what the write said', back === 'wrote' && J(saves) === J(['K=INK']) && live().length === 0, String(back) + ' ' + live().length);
  saves.length = 0; I.saveSoon(env); I.flush(env);
  ok('a flush with a stroke waiting saves it at once', J(saves) === J(['K=INK']) && live().length === 0, J(saves));
  const app = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
  const LINES = ['function saveInkNow(){ return Ink.saveNow(INK_SAVE_ENV); }', 'function saveInkSoon(){ Ink.saveSoon(INK_SAVE_ENV); }', 'function flushInk(){ Ink.flush(INK_SAVE_ENV); }'];
  ok('the page keeps saveInkNow(), saveInkSoon() and flushInk() as one line each, declared once', LINES.every(l => app.split(l).length === 2) && ['saveInkNow', 'saveInkSoon', 'flushInk'].every(n => app.split('function ' + n + '(').length === 2), LINES.map(l => app.split(l).length - 1).join(' '));
  const envLine = (app.match(/const INK_SAVE_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const pc = { calls: [] }; vm.createContext(pc);
  const ran = (() => { try { vm.runInContext("var INK_KEY='IK', INK={i:1}, Store='ST', INK_IDLE_MS=911, INK_MAX_MS=10007;\nfunction saveJSON(k,v){ calls.push('saveJSON '+k); return 'S'; }\nfunction saveInkNow(){ calls.push('saveInkNow'); }\nfunction flushInk(){ calls.push('flushInk'); }\n" + envLine.replace(/^const /, 'var '), pc);
    const E = pc.INK_SAVE_ENV; return J([E.saveJSON('k', 1), E.key(), E.ink(), E.store(), E.idle(), E.max(), E.saveNow(), E.flush(), pc.calls]); } catch (err) { return 'THREW ' + err.message; } })();
  ok('INK_SAVE_ENV, read from the page and run, reaches the page\'s saveJSON, INK_KEY, INK, Store, the two waits, saveInkNow and flushInk',
     ran === J(['S', 'IK', { i: 1 }, 'ST', 911, 10007, null, null, ['saveJSON k', 'saveInkNow', 'flushInk']]), ran);
  const SAVE = MOD.slice(MOD.indexOf('/* saveNow(env), saveSoon(env) and flush(env)'), MOD.indexOf('/* Moved from the page in E1, part 7i'));
  const askedS = [...new Set([...SAVE.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const givenS = [...envLine.matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]).sort();
  ok('every part the saving asks of env, INK_SAVE_ENV gives, and nothing more', askedS.length > 0 && J(askedS) === J(givenS), J(askedS) + ' / ' + J(givenS));
  ok('and the page keeps no copy of the pen\'s stillness', !/\binkDirtyAt\b|\binkTimer\b/.test(app), (app.match(/\binkDirtyAt\b|\binkTimer\b/) || [''])[0]);
}

head('moved from the page in E1, part 7i: hosts released, the highlighter\'s blend, the canvases repainted, the pen wired in');
{
  const world = (over = {}) => {
    const log = [], removed = [], hosts = over.hosts || [], els = over.els || {};
    const root = { getAttribute: k => (over.theme && k === 'data-theme' ? over.theme : null), hasAttribute: k => !!(over.theme && k === 'data-theme') };
    const c = { document: { documentElement: root, querySelectorAll: sel => (sel === '.ink-host' ? hosts : sel === '.fig-card' ? (over.figs || []) : []), querySelector: sel => els[sel] || null },
      window: {} };
    c.window.removeEventListener = (t, f) => removed.push(t); c.window.matchMedia = q => ({ matches: !!over.systemDark });
    vm.createContext(c); vm.runInContext(MOD, c);
    const env = { INK_HOSTS: () => over.set || new Set(), T: () => over.T || { active: false }, INK: () => over.INK || {}, S: () => over.S || { screen: 'quiz' },
      currentQ: () => (over.noQ ? null : { id: 'q1' }), drawNotes: (h, q) => log.push('drawNotes ' + q), sweepInkHosts: () => log.push('sweep'), buildRail: () => log.push('buildRail'),
      syncRailShown: () => log.push('shown'), attachInk: (h, k) => log.push('attachInk ' + k), attachNotes: (h, q) => log.push('attachNotes ' + q), syncInkMode: () => log.push('sync') };
    return { I: c.window.Ink || {}, env, log, removed };
  };
  { const gone = { isConnected: false, __ro: { disconnect() { gone.dis = 1; } }, __onResize: () => {}, __ink: 'k', __notes: 'n', __redraw: 1, __fit: 1, __make: 1, __noteLayer: 1 }, here = { isConnected: true, __ink: 'x' };
    const set = new Set([gone, here]); const w = world({ set }); w.I.sweep(w.env);
    ok('a host that left the document is released: its observer disconnected, its resize listener removed, its references dropped, and it leaves the set; one still there is kept',
       gone.dis === 1 && J(w.removed) === J(['resize']) && gone.__ink === null && gone.__noteLayer === null && gone.__make === null && !set.has(gone) && set.has(here) && here.__ink === 'x', J(w.removed)); }
  { const comp = (cfg, over) => { const w = world(over); return w.I.comp(cfg); };
    ok('the highlighter multiplies on a light theme and screens on a dark one, set or followed from the system; any other tool keeps its own',
       comp({ comp: 'multiply' }, {}) === 'multiply' && comp({ comp: 'multiply' }, { theme: 'dark' }) === 'screen' && comp({ comp: 'multiply' }, { systemDark: true }) === 'screen'
       && comp({ comp: 'multiply' }, { theme: 'light', systemDark: true }) === 'multiply' && comp({ comp: 'source-over' }, { theme: 'dark' }) === 'source-over'); }
  { const made = [], drawn = [];
    const h = (n, ink, layer) => ({ __ink: ink, __make: () => made.push(n), __redraw: () => drawn.push(n), __noteLayer: layer });
    const w = world({ hosts: [h('a', 'k1', true), h('b', 'k2'), h('c', 'k3')], INK: { k1: [[1]], k2: [] } }); w.I.repaintAll(w.env);
    ok('repainting makes a canvas only where there are strokes (or the pen is in hand), redraws every host, and draws each host\'s notes for the question on screen',
       J(made) === J(['a']) && J(drawn) === J(['a', 'b', 'c']) && J(w.log) === J(['drawNotes q1']), J([made, drawn, w.log]));
    made.length = 0; const p = world({ hosts: [h('b', 'k2')], T: { active: true } }); p.I.repaintAll(p.env);
    ok('with the pen in hand, every host has its canvas', J(made) === J(['b']), J(made)); }
  { const qc = {}, rc = {}; const w = world({ figs: [{ dataset: { fig: '0' } }, { dataset: { fig: '2' } }], els: { '.q-card': qc, '.reveal-body': rc } }); w.I.mount(w.env);
    ok('wiring a question: hosts swept, the rail drawn and shown, a layer on each figure by its place in the question\'s list (the second of three may not be on the screen), the card (with its notes) and the explanation, then the pen\'s mode, in that order',
       J(w.log) === J(['sweep', 'buildRail', 'shown', 'attachInk q1:f0', 'attachInk q1:f2', 'attachInk q1:q', 'attachNotes q1', 'attachInk q1:e', 'sync']), J(w.log));
    const off = world({ S: { screen: 'home' } }); off.I.mount(off.env);
    ok('off a question, only the sweep and the rail', J(off.log) === J(['sweep', 'buildRail', 'shown']), J(off.log)); }
  const app = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
  const LINES = ['function sweepInkHosts(){ Ink.sweep(PEN_ENV); }', 'function inkComp(cfg){ return Ink.comp(cfg); }', 'function repaintAll(){ Ink.repaintAll(PEN_ENV); }', 'function mountInk(){ Ink.mount(PEN_ENV); }'];
  ok('the page keeps the four as one line each into Ink', LINES.every(l => app.split(l).length === 2), LINES.filter(l => app.split(l).length !== 2).join(' | '));
  /* PEN_ENV, the env of both modules' 7i parts. */
  const envLine = (app.match(/const PEN_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const RAIL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'rail.js'), 'utf8');
  const part = t => blankComments(t.slice(t.indexOf('/* Moved from the page in E1, part 7i')));
  const askedP = [...new Set([...part(MOD).matchAll(/\benv\.(\w+)/g), ...part(RAIL).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const givenP = [...new Set([...envLine.matchAll(/[{,]\s*(?:get |set )?(\w+)\s*[:(]/g)].map(m => m[1]))].sort();
  ok('every part the moved functions ask of env, PEN_ENV gives, and nothing more', askedP.length > 10 && J(askedP) === J(givenP), J(askedP.filter(k => !givenP.includes(k))) + ' / ' + J(givenP.filter(k => !askedP.includes(k))));
  const names = ['disarmAutoMinimize', 'railMin', 'syncInkMode', 'buildRail', 'drawNotes', 'buildSticky', 'currentQ', 'sweepInkHosts', 'syncRailShown', 'attachInk', 'attachNotes', 'pencilOn', 'displaySettings'];
  const pc = { calls: [] }; vm.createContext(pc);
  const ran = (() => { try {
    vm.runInContext(names.map(n => `function ${n}(){ calls.push('${n} ' + JSON.stringify([].slice.call(arguments))); return '${n}'; }`).join('\n')
      + "\nvar T='T', INK='I', NOTES='N', S='S', INK_HOSTS='H', PencilFX='P', autoMinTimer=null;\n" + envLine.replace(/^const /, 'var '), pc);
    const E = pc.PEN_ENV; const vals = ['T', 'INK', 'NOTES', 'S', 'INK_HOSTS', 'PencilFX'].map(k => E[k]());
    const back = names.map(n => E[n]('a', 'b', 'c')); const t0 = E.autoMinTimer; E.autoMinTimer = 'X';
    return J([vals, back.every((v, i) => v === names[i]), t0, vm.runInContext('autoMinTimer', pc)]); } catch (err) { return 'THREW ' + err.message; } })();
  ok('PEN_ENV, read from the page and run, hands the page\'s names, reaches each page function, and reads and writes autoMinTimer',
     ran === J([['T', 'I', 'N', 'S', 'H', 'P'], true, null, 'X']), ran);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
