#!/usr/bin/env node
/**
 * The 3D heart on Home, src/ui/heroheart.js, over a slot, a document and a Heart3D written here (roadmap E1).
 *
 *   node tests/verify-heroheart-pure.js
 *
 * WebKit caps a page at sixteen WebGL contexts, so the heart is built once and then only moved: with no slot on the
 * screen its loop stops and the heart is kept; with the heart built, a mount moves its canvas into the slot and wakes it
 * in the theme, rhythm and mode of the moment, and builds nothing; the first mount builds it on a canvas of its own,
 * #heroHeart3d, at the grid the bake uses, dark as the page is dark, and loads the scan; no WebGL2 falls back to the
 * photograph; a lost context drops the canvas so the next mount builds again, and a restored one remounts only on Home.
 * In the split build, with Heart3D not yet loaded, the first mount asks the page to load it and mounts again once it is.
 * And the page keeps mountHeroHeart3d as one line, beside an env with every part the module asks for.
 * tests/verify-heroart.js and tests/verify-heartreuse.js draw the real heart in a browser.
 */
'use strict';
process.on('uncaughtException', e => { console.log('  FAIL  the suite threw  → ' + e.stack); process.exit(1); });
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'heroheart.js'), 'utf8');
const PART_7T = '/* ── Home\'s heart, its strip and its menu (roadmap E1, part 7t)';
const J = JSON.stringify;
/* The checks that wait on a promise; the tally waits for every one of them, so none is skipped by Node exiting first. */
const pending = [];

function el(id) {
  const e = { id, kids: [], parentNode: null, style: {}, disabled: undefined, cls: new Set(), appended: 0,
    classList: { add: c => e.cls.add(c), remove: c => e.cls.delete(c), contains: c => e.cls.has(c) },
    appendChild(k) { if (k.parentNode) k.parentNode.kids = k.parentNode.kids.filter(x => x !== k); k.parentNode = e; e.kids.push(k); e.appended++; return k; },
    remove() { if (e.parentNode) { e.parentNode.kids = e.parentNode.kids.filter(x => x !== e); e.parentNode = null; } e.removed = true; } };
  return e;
}
/* A page: which elements are on screen, the theme, the page's state, and a Heart3D that records what it is asked. */
function world(over = {}) {
  const byId = {}, calls = [], made = [], threw = [];
  const on = id => { byId[id] = el(id); return byId[id]; };
  if (over.slot !== false) on('heroHeart3dSlot');
  on('heroHeart'); on('heroMechanics');
  let theme = over.theme;                    // the data-theme attribute, or undefined
  const ctx = {
    document: {
      getElementById: id => byId[id] || null,
      createElement: () => { const c = el(''); made.push(c); return c; },
      documentElement: { getAttribute: () => theme === undefined ? null : theme, hasAttribute: () => theme !== undefined },
    },
    window: { matchMedia: q => ({ matches: q.includes('dark') && !!over.prefersDark }) },
  };
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  const S = { screen: over.screen || 'home' };
  let heart = over.heart || null, canvas = over.canvas || null;
  const Heart3D = over.noHeart3D ? undefined : {
    create(cv, opts) {
      calls.push(['create', cv, opts]);
      if (over.noGL) return null;
      const h = { opts, log: [] };
      ['stop', 'start', 'setDark', 'setRhythm', 'setMode', 'setAutoRotate'].forEach(k => { h[k] = (...a) => h.log.push([k, ...a]); });
      return h;
    },
  };
  const rec = k => (...a) => calls.push([k, ...a]);
  const env = {
    Heart3D: () => Heart3D, S: () => S,
    heart: () => heart, setHeart: v => { heart = v; }, canvas: () => canvas, setCanvas: v => { canvas = v; },
    heroCurrentKind: () => over.kind === undefined ? 'afib' : over.kind, heroCutaway: () => !!over.cutaway,
    applyHeroLesion: rec('lesion'), paintHeroScanCredit: rec('credit'), syncHomeMotion: rec('motion'), heroLoadScan: rec('scan'),
    remount: rec('remount'),
  };
  /* The page's loadHeart3d, as a thenable this suite settles by hand, so the wait is measured without a clock. */
  if (over.load) env.load = () => { calls.push(['load']); return { then: f => { over.load.pending.push(f); } }; };
  return { byId, calls, made, S, env, heart: () => heart, canvas: () => canvas, mount: () => { try { ctx.window.HeroHeart.mount(env); } catch (e) { threw.push(e); } }, threw,
    did: k => calls.filter(c => c[0] === k), setTheme: v => { theme = v; } };
}
const built = h => { const w = world(); w.mount(); return w; };

head('no slot on the screen');
{
  const h = { log: [], stop() { this.log.push(['stop']); } };
  const w = world({ slot: false, heart: h }); w.mount();
  ok('the heart\'s loop stops, and the heart is kept, not built again', h.log.length === 1 && h.log[0][0] === 'stop' && w.heart() === h && w.did('create').length === 0);
  const n = world({ slot: false }); n.mount();
  ok('and with no heart yet, nothing is built, and nothing throws', n.did('create').length === 0 && n.made.length === 0 && !n.threw.length);
}

head('the first mount');
{
  const w = built();
  const [, cv, o] = w.did('create')[0] || [];
  ok('builds the heart once, on a canvas of its own in the slot, named #heroHeart3d', w.did('create').length === 1 && cv && cv.id === 'heroHeart3d' && cv.parentNode === w.byId.heroHeart3dSlot);
  /* Still, and beating (the owner's choice, December 2026): held at one anterior view, not turning. */
  ok('at the grid the bake uses, in the mechanistic style, held at one view and not turning', JSON.stringify(o.resolution) === '[58,76,48]' && o.style === 'mechanistic' && o.autoRotate === false && o.distance === 26 && o.yaw === 0.32 && o.pitch === 0.1);
  /* Each frame's contraction to the slot as --pulse, rounded to a fiftieth, and written only when it changes. */
  const set = [];
  cv.parentNode.style = { setProperty: (k, v) => set.push([k, v]) };
  [{ v: 0 }, { v: 0.001 }, { v: 0.5 }, { v: 0.51 }, { v: 1.7 }, { v: -1 }, {}].forEach(c => o.onCycle(c));
  ok('each frame\'s contraction goes to the slot as --pulse, held to 0 to 1, and only when it changes',
     JSON.stringify(set) === JSON.stringify([['--pulse', '0'], ['--pulse', '0.5'], ['--pulse', '0.52'], ['--pulse', '1'], ['--pulse', '0']]), JSON.stringify(set));
  ok('and a canvas out of its slot is left alone', (() => { const keep = cv.parentNode; cv.parentNode = null; try { o.onCycle({ v: 0.3 }); return true; } catch (_) { return false; } finally { cv.parentNode = keep; } })());
  ok('in the rhythm of the moment, or sinus', o.rhythm === 'afib' && (() => { const s = world({ kind: null }); s.mount(); return s.did('create')[0][2].rhythm === 'sinus'; })());
  ok('cut away when the hero is', o.mode === 'whole' && (() => { const c = world({ cutaway: true }); c.mount(); return c.did('create')[0][2].mode === 'cutaway'; })());
  ok('and kept: the page holds the heart and its canvas', w.heart() && w.heart().opts === o && w.canvas() === cv);
  ok('the canvas never takes a touch, and the hero says the heart is drawn', cv.style.pointerEvents === 'none' && w.byId.heroHeart.cls.has('heart-3d-active') && w.byId.heroMechanics.disabled === false);
  ok('the lesion is applied, the motion synced, and the scan loaded onto this heart', w.did('lesion').length === 1 && w.did('motion').length === 1 && w.did('scan').length === 1 && w.did('scan')[0][1] === w.heart());
}

head('dark as the page is dark');
{
  const dark = o => { const w = world(o); w.mount(); return w.did('create')[0][2].dark; };
  ok('a dark theme set is dark', dark({ theme: 'dark' }) === true);
  ok('no theme set follows the system', dark({ prefersDark: true }) === true && dark({}) === false);
  ok('a light theme set is light, whatever the system prefers', dark({ theme: 'light', prefersDark: true }) === false);
}

head('every mount after the first');
{
  const w = built(), h = w.heart(), cv = w.canvas();
  w.byId.heroHeart3dSlot = el('heroHeart3dSlot');            // render() drew Home again: a new slot
  w.byId.heroHeart.cls.clear();
  w.setTheme('dark');
  w.mount();
  ok('builds nothing', w.did('create').length === 1 && w.made.length === 1 && w.heart() === h);
  ok('moves the heart\'s canvas into the new slot', cv.parentNode === w.byId.heroHeart3dSlot);
  const names = h.log.map(c => c[0]);
  ok('and wakes it in the theme, rhythm and mode of the moment, still', JSON.stringify(h.log.filter(c => c[0] !== 'start')) === JSON.stringify([['setDark', true], ['setRhythm', 'afib'], ['setMode', 'whole'], ['setAutoRotate', false]]) && names[names.length - 1] === 'start', JSON.stringify(h.log));
  ok('the hero says the heart is drawn, its credit painted, lesion and motion again', w.byId.heroHeart.cls.has('heart-3d-active') && w.did('credit').length === 1 && w.did('lesion').length === 2 && w.did('motion').length === 2);
  const slot = w.byId.heroHeart3dSlot, before = slot.appended; w.mount();
  ok('a canvas already in the slot is left where it is', slot.appended === before && cv.parentNode === slot);
}

head('without WebGL2, and without the module');
{
  const w = world({ noGL: true }); w.byId.heroHeart.cls.add('heart-3d-active'); w.mount();
  ok('no WebGL2: the canvas is taken away, the photograph stays, the mechanics button is off', w.made[0].removed === true && !w.byId.heroHeart.cls.has('heart-3d-active') && w.byId.heroMechanics.disabled === true);
  ok('and nothing is kept or loaded', w.heart() === null && w.canvas() === null && w.did('scan').length === 0);
  const m = world({ noHeart3D: true }); m.byId.heroHeart.cls.add('heart-3d-active'); m.mount();
  ok('no Heart3D: the photograph, and no canvas made', !m.byId.heroHeart.cls.has('heart-3d-active') && m.made.length === 0);
}

head('the split build: the first draw waits for the module');
{
  /* build-pwa lifts heart3d.js into vendor/ (HEART3D_SRC); the page's loadHeart3d fetches it the first time. */
  const load = { pending: [] };
  const w = world({ noHeart3D: true, load }); w.mount();
  ok('without Heart3D, nothing is built yet, the photograph stays, and the module is asked for once',
     w.did('create').length === 0 && w.made.length === 0 && !w.byId.heroHeart.cls.has('heart-3d-active') && w.did('load').length === 1 && load.pending.length === 1,
     JSON.stringify(w.calls.map(c => c[0])));
  ok('and the heart is not mounted again before it is in', w.did('remount').length === 0);
  (load.pending[0] || (() => {}))(true);
  ok('once it is in, the heart is mounted again through the page', w.did('remount').length === 1);
  const f = { pending: [] }, n = world({ noHeart3D: true, load: f }); n.mount(); (f.pending[0] || (() => {}))(false);
  ok('a module that cannot be had leaves the photograph, and nothing is mounted again', n.did('remount').length === 0 && n.made.length === 0 && !n.byId.heroHeart.cls.has('heart-3d-active'));
  const b = { pending: [] }, h = world({ load: b }); h.mount();
  ok('with Heart3D in the page already, as in the single file, nothing is loaded', h.did('load').length === 0 && h.did('create').length === 1);
}

head('a lost context, and a restored one');
{
  const w = built(), cv = w.canvas(), o = w.did('create')[0][2];
  o.onLost();
  ok('lost: the canvas is dropped, and the page forgets the heart and the canvas', cv.removed === true && w.heart() === null && w.canvas() === null);
  ok('the photograph comes back, the mechanics button is off, the credit repainted', !w.byId.heroHeart.cls.has('heart-3d-active') && w.byId.heroMechanics.disabled === true && w.did('credit').length === 1);
  w.mount();
  ok('so the next mount builds a heart again', w.did('create').length === 2);
  o.onRestored();
  w.S.screen = 'quiz'; o.onRestored();
  ok('restored: it is mounted again, but only on Home', w.did('remount').length === 1);
}

head('Home starts only the selected renderer');
{
  const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  /* syncHomeMotion is src/app/home.js's since E1 part 4d: the page's HOME_MOTION_ENV and its one line, run over the module. */
  const LINE = 'function syncHomeMotion(){ return HomeScreen.syncMotion(HOME_MOTION_ENV); }';
  const start = app.indexOf('const HOME_MOTION_ENV={'), end = app.indexOf(LINE, start) + LINE.length;
  const panel = {}, slot = { dataset: {} };
  let mechanical = true, failedModel = false, mounts = 0, starts = 0, stops = 0, waiting;
  const ctx = {
    S: { screen: 'home' }, homePage: 0, figPs: null, atlasPaused: false, atlas3D: true, atlasReading: false,
    heroMon: null, heroHeart3d: null, pearlTrace: null, heroRotateTimer: null,
    document: { visibilityState: 'visible', getElementById: id => ({ heroMedicalHeart: panel, heroHeart3dSlot: slot })[id] },
    window: { HERO_MEDICAL_ASSET: {}, prepareHeroMesh: callback => { waiting = callback; } },
    Lazy: { medicalHeart: () => ({ sync() {}, failed: target => target === panel && failedModel }) },
    Wallpaper: { sync() {} }, homeWallpaper: () => 'none', themeIsDark: () => false,
    matchMedia: () => ({ matches: false }), apexIsFull: () => false, prefersSteampunk: () => mechanical,
    HomeScreen: require('../src/app/home.js').HomeScreen, clearInterval,
    mountHeroHeart3d() {
      mounts++;
      ctx.heroHeart3d = { start() { starts++; }, stop() { stops++; } };
      ctx.syncHomeMotion(); // the real anatomical mount resyncs after creation
    },
  };
  vm.runInNewContext(start < 0 || end < LINE.length ? '' : app.slice(start, end), ctx);
  ctx.syncHomeMotion();
  const defaultDeferred = !waiting && mounts === 0;
  failedModel = true;
  ctx.syncHomeMotion();                    // the GLB failed, the bake is loading
  ctx.homePage = 1;                        // leave Home before its bake arrives
  ctx.window.prepareHeroMesh = null;
  if (waiting) waiting();
  const away = mounts === 0;
  ctx.homePage = 0;
  ctx.syncHomeMotion();
  ctx.syncHomeMotion();
  const fallback = mounts === 1 && starts > 0;
  const before = starts;
  failedModel = false;
  ctx.syncHomeMotion();                    // a working mechanical view replaces anatomy
  const stopped = starts === before && stops > 0;
  mechanical = false;
  ctx.syncHomeMotion();
  ok('the mechanical choice skips anatomy, falls back on failure only while on Home, and reuses it when selected',
     defaultDeferred && away && fallback && stopped && mounts === 1 && starts > before);
}

head('the page keeps the name, and hands the module every part it asks for');
{
  const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const line = 'function mountHeroHeart3d(){ return HeroHeart.mount(HERO_HEART_ENV); }';
  ok('mountHeroHeart3d is one line into the module, and the page keeps the heart and its canvas',
     app.split(line).length === 2 && /\nlet heroMon=null, heroHeart3d=null, heroHeart3dCanvas=null,/.test(app));
  const slot = app.indexOf('@@SLOT[src:src/ui/heroheart.js]@@'), env = app.indexOf('const HERO_HEART_ENV={');
  ok('the module is slotted once, before the env and the name', app.split('@@SLOT[src:src/ui/heroheart.js]@@').length === 2 && slot >= 0 && slot < env && env < app.indexOf(line));
  /* The mount's part of the module, up to where part 7t's begins: HERO_ENV hands the rest, checked below. */
  const MOUNT = MOD.slice(0, MOD.indexOf(PART_7T) < 0 ? MOD.length : MOD.indexOf(PART_7T));
  const asked = [...new Set([...MOUNT.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...app.slice(env, app.indexOf(line)).matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]);
  const missing = asked.filter(k => !given.includes(k));
  ok('every part the module asks of env, the page\'s env gives', asked.length >= 13 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
}

/* Part 7t: the page's setHeroLesion() … paintHeroLabel() are the module's, over HERO_ENV. Each run here is a fresh copy
   of the module (whether the credit is open is its own), a stub document, and an env that records what it is asked. */
function hero(over = {}) {
  const log = [], byId = {}, stored = {}, timers = [], fetched = [];
  const node = id => { const n = { id, attrs: {}, cls: new Set(), style: {}, hidden: undefined, textContent: '', innerHTML: '', kids: null,
    setAttribute(k, v) { n.attrs[k] = String(v); }, getAttribute: k => n.attrs[k],
    classList: { add: c => { n.cls.add(c); log.push(id + '.add ' + c); }, remove: c => { n.cls.delete(c); log.push(id + '.remove ' + c); },
      toggle: (c, on) => { if (on) n.cls.add(c); else n.cls.delete(c); } },
    get offsetWidth() { log.push(id + '.reflow'); return 1; },
    replaceChildren: (...k) => { n.kids = k; } }; byId[id] = n; return n; };
  (over.ids || []).forEach(node);
  const ctx = {
    document: { getElementById: id => byId[id] || null, documentElement: {},
      querySelector: q => q === '#heroHeart .h-beat' ? (byId.beat || null) : null,
      createElement: tag => ({ tag, className: '', textContent: '' }) },
    getComputedStyle: () => ({ getPropertyValue: k => k === '--hero-trace' ? ' #abcdef ' : '' }),
    localStorage: { setItem: (k, v) => { if (over.noStorage) throw new Error('quota'); stored[k] = v; } },
    window: { HEART_SCAN_BASE: over.base },
    setInterval: (f, ms) => { timers.push([f, ms]); return 'T' + timers.length; },
    clearInterval: t => log.push('clearInterval ' + t),
    console: { warn: (...a) => log.push('warn ' + a.join(' ')) },
    fetch: url => { fetched.push(url); return over.fetch ? over.fetch(url) : new Promise(() => {}); },
  };
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  const rec = k => (...a) => { log.push(k + (a.length ? ' ' + J(a) : '')); return over[k + 'Returns']; };
  const env = {
    S: { screen: 'home' }, duoView: 'q', PHYSIO_LESIONS: [['normal', 'Normal'], ['as', 'AS']],
    RHYTHMS: { sinus: { name: 'Sinus', hr: 68 }, afib: { name: 'AF', hr: 0 } },
    ECGMonitor: function (cv, o) { log.push('new ECGMonitor ' + J([cv.id, o.kind, o.speed, o.amp, o.lineWidth, o.color, o.onSample === 'SAMPLE', o.onFrame === 'DRAW'])); this.made = o; },
    HeroRhythm: { nextInPlaylist: k => k + '+', beatDurationMs: hr => hr * 10 },
    MedicalHeart: { sample: 'SAMPLE', draw: 'DRAW' }, Circulation: over.Circulation,
    heroLesion: over.lesion || 'normal', heroCutaway: !!over.cutaway, heroMon: over.mon || null, heroHeart3d: over.heart || null,
    heroRotateTimer: over.timer || null, heroCurrentKind: over.kind || null,
    applyHeroLesion: rec('applyHeroLesion'), loadCirculation: rec('loadCirculation'), mountPearlCurrent: rec('mountPearlCurrent'),
    pearlWatch: rec('pearlWatch'), mountBullseye: rec('mountBullseye'), duoShow: rec('duoShow'), syncHomeMotion: rec('syncHomeMotion'),
    heroRhythm: () => { log.push('heroRhythm'); return 'sinus'; }, paintHeroLabel: rec('paintHeroLabel'), setHeroBeatRate: rec('setHeroBeatRate'),
    paintHeroScanCredit: rec('paintHeroScanCredit'), e: x => '«' + x + '»',
  };
  return { ctx, H: ctx.window.HeroHeart, env, log, byId, stored, timers, fetched, run: f => { try { return f(); } catch (err) { log.push('THREW ' + err.message); } } };
}
const heartStub = (log, over = {}) => ({ setLesion: v => log.push('setLesion ' + J(v)), setMode: m => log.push('setMode ' + m),
  setRhythm: k => log.push('heart.setRhythm ' + k), setModel: m => log.push('setModel ' + m), hasScan: () => !!over.hasScan,
  loadScan: o => { log.push('loadScan ' + J(o)); return over.credit; }, model: () => over.model || 'procedural', scanCredit: () => over.scanCredit });

head('the heart\'s lesion (part 7t)');
{
  const w = hero(); w.run(() => w.H.setLesion('as', w.env));
  ok('a lesion offered is kept, remembered and applied', w.env.heroLesion === 'as' && w.stored['accsap12.herolesion'] === 'as' && J(w.log) === J(['applyHeroLesion']), J(w.log));
  const u = hero({ lesion: 'as' }); u.run(() => u.H.setLesion('nope', u.env));
  ok('one not offered is the normal heart', u.env.heroLesion === 'normal' && u.stored['accsap12.herolesion'] === 'normal');
  const q = hero({ noStorage: true }); q.run(() => q.H.setLesion('as', q.env));
  ok('storage that refuses is passed over, and the lesion still applied', q.env.heroLesion === 'as' && J(q.log) === J(['applyHeroLesion']), J(q.log));
  const n = hero({ lesion: 'as' }); n.run(() => n.H.applyLesion(n.env));
  ok('with no heart, nothing is applied or loaded', n.log.length === 0, J(n.log));
  const h0 = hero(); h0.env.heroHeart3d = heartStub(h0.log); h0.run(() => h0.H.applyLesion(h0.env));
  ok('the normal heart has no lesion, and loads nothing', J(h0.log) === J(['setLesion null']), J(h0.log));
  let settle; const l = hero({ lesion: 'as', loadCirculationReturns: { then: f => { settle = f; } } });
  l.env.heroHeart3d = heartStub(l.log); l.run(() => l.H.applyLesion(l.env));
  ok('a lesion before the engine is in: none shown yet, and the engine asked for', J(l.log) === J(['setLesion null', 'loadCirculation']), J(l.log));
  l.env.Circulation = { heartSpec: id => 'SPEC ' + id }; (settle || (() => {}))();
  ok('and applied again once it is', J(l.log.slice(2)) === J(['applyHeroLesion']), J(l.log));
  const c = hero({ lesion: 'as', Circulation: { heartSpec: id => 'SPEC ' + id } }); c.env.heroHeart3d = heartStub(c.log); c.run(() => c.H.applyLesion(c.env));
  ok('with the engine in, the heart takes the lesion\'s spec', J(c.log) === J(['setLesion "SPEC as"']), J(c.log));
  const t = hero({ lesion: 'as', Circulation: { heartSpec: () => { throw new Error('x'); } } }); t.env.heroHeart3d = heartStub(t.log); t.run(() => t.H.applyLesion(t.env));
  ok('a spec that throws leaves the normal heart', J(t.log) === J(['setLesion null']), J(t.log));
}

head('chambers and flow (part 7t)');
{
  const n = hero({ ids: ['heroMechanics'] }); n.run(() => n.H.toggleMechanics(n.env));
  ok('with no heart, the cutaway is not changed', n.env.heroCutaway === false && n.byId.heroMechanics.attrs['aria-pressed'] === undefined);
  const w = hero({ ids: ['heroMechanics'] }); w.env.heroHeart3d = heartStub(w.log); w.run(() => w.H.toggleMechanics(w.env));
  ok('on: the page\'s cutaway set, the heart cut away, the button pressed', w.env.heroCutaway === true && w.log.includes('setMode cutaway') && w.byId.heroMechanics.attrs['aria-pressed'] === 'true' && w.byId.heroMechanics.cls.has('is-active'));
  w.run(() => w.H.toggleMechanics(w.env));
  ok('and off again', w.env.heroCutaway === false && w.log.includes('setMode whole') && w.byId.heroMechanics.attrs['aria-pressed'] === 'false' && !w.byId.heroMechanics.cls.has('is-active'));
}

head('Home\'s hero mounted, and its strip turning (part 7t)');
{
  const n = hero({ mon: { destroy() {} }, timer: 'OLD' }); n.env.heroMon.destroy = () => n.log.push('destroy'); n.run(() => n.H.mountHero(n.env));
  ok('the pearl, the bullseye and the duo first; the last strip destroyed and its timer cleared; with no strip, motion synced and no more',
     J(n.log) === J(['mountPearlCurrent', 'pearlWatch', 'mountBullseye', 'duoShow ["q"]', 'destroy', 'clearInterval OLD', 'syncHomeMotion']) && n.env.heroMon === null && n.env.heroRotateTimer === null, J(n.log));
  const w = hero({ ids: ['heroECG'] }); w.run(() => w.H.mountHero(w.env));
  ok('with a strip: today\'s rhythm, a monitor in the page\'s accent beating with the medical heart, its label, then motion',
     J(w.log.slice(4)) === J(['heroRhythm', 'new ECGMonitor ["heroECG","sinus",0.12,34,2,"#abcdef",true,true]', 'paintHeroLabel ["sinus"]', 'syncHomeMotion']) && w.env.heroCurrentKind === 'sinus' && w.env.heroMon && w.env.heroMon.made, J(w.log));
  const r = hero({ kind: 'sinus', mon: { setRhythm: k => r.log.push('mon.setRhythm ' + k) } });
  const handle = r.run(() => r.H.startRotation(r.env));
  ok('the rotation is an interval of eleven seconds, handed back', handle === 'T1' && r.timers.length === 1 && r.timers[0][1] === 11000);
  r.env.heroHeart3d = heartStub(r.log); r.timers[0][0]();
  ok('each turn: the next rhythm, to the strip, the heart, the beat and the label', r.env.heroCurrentKind === 'sinus+'
     && J(r.log) === J(['mon.setRhythm sinus+', 'heart.setRhythm sinus+', 'setHeroBeatRate ["sinus+"]', 'paintHeroLabel ["sinus+"]']), J(r.log));
}

head('the rhythm\'s label and the fallback\'s beat (part 7t)');
{
  const w = hero({ ids: ['heroRhythmLabel'] }); w.run(() => w.H.paintLabel('sinus', w.env));
  const k = w.byId.heroRhythmLabel.kids || [];
  ok('the name, then the rate and its unit as one span, the entrance replayed, and the beat set',
     k[0] === 'Sinus' && k[1] === ' · ' && k[2] && k[2].className === 'nb' && k[2].textContent === '68 bpm' && w.byId.heroRhythmLabel.cls.has('anim-in')
     && J(w.log) === J(['heroRhythmLabel.remove anim-in', 'heroRhythmLabel.reflow', 'heroRhythmLabel.add anim-in', 'setHeroBeatRate ["sinus"]']), J(w.log));
  const z = hero({ ids: ['heroRhythmLabel'] }); z.run(() => z.H.paintLabel('afib', z.env));
  ok('a rhythm with no rate is its name alone', J(z.byId.heroRhythmLabel.kids) === J(['AF']));
  const u = hero({ ids: ['heroRhythmLabel'] }); u.run(() => u.H.paintLabel('nope', u.env));
  ok('a rhythm not known, or no label, paints nothing', u.log.length === 0 && (() => { const v = hero(); v.run(() => v.H.paintLabel('sinus', v.env)); return v.log.length === 0; })(), J(u.log));
  const b = hero({ ids: ['beat'] }); b.run(() => b.H.setBeatRate('sinus', b.env));
  ok('the fallback beats at the rhythm\'s rate', b.byId.beat.style.animationDuration === '680ms', b.byId.beat.style.animationDuration);
}

head('the scanned heart and its credit (part 7t)');
{
  const none = hero(); none.run(() => none.H.loadScan(heartStub(none.log), none.env));
  ok('the single file has no scan to fetch', none.fetched.length === 0);
  const has = hero({ base: 'b/' }); has.run(() => has.H.loadScan(heartStub(has.log, { hasScan: true }), has.env));
  ok('a heart that has its scan fetches nothing', has.fetched.length === 0);
  const go = async (replace) => {
    const man = { textures: { base: 'c.jpg', normal: 'n.jpg', mr: 'm.jpg' } };
    const w = hero({ base: 'b/', fetch: () => Promise.resolve({ ok: true, json: () => man }) });
    const h = heartStub(w.log, { credit: 'CREDIT' }); w.env.heroHeart3d = replace ? {} : h;
    w.run(() => w.H.loadScan(h, w.env));
    for (let i = 0; i < 5; i++) await null;
    return w;
  };
  const failing = hero({ base: 'b/', fetch: () => Promise.resolve({ ok: false, status: 404 }) });
  failing.run(() => failing.H.loadScan(heartStub(failing.log), failing.env));
  pending.push((async () => {
    const w = await go(false), r = await go(true);
    for (let i = 0; i < 5; i++) await null;
    ok('the manifest, then the scan from beside it; on this heart, the scan drawn and its credit painted',
       J(w.fetched) === J(['b/heart-scan.json']) && J(w.log) === J(['loadScan {"manifest":{"textures":{"base":"c.jpg","normal":"n.jpg","mr":"m.jpg"}},"bin":"b/heart-scan.bin","base":"b/c.jpg","normal":"b/n.jpg","mr":"b/m.jpg"}', 'setModel scan', 'paintHeroScanCredit']), J(w.log));
    ok('a heart replaced while the scan loaded is not given it', r.log.length === 1 && r.log[0].startsWith('loadScan'), J(r.log));
    ok('a scan that cannot be had is a warning, and the procedural heart stays', J(failing.log) === J(['warn heart scan not loaded; keeping the procedural heart: heart-scan.json 404']), J(failing.log));
  })());
  const p = hero({ ids: ['heroScanCredit', 'heroCreditBtn'] }); p.run(() => p.H.paintCredit(p.env));
  ok('with no scan drawn, the credit and its button are hidden', p.byId.heroScanCredit.hidden === true && p.byId.heroCreditBtn.hidden === true && p.byId.heroCreditBtn.attrs['aria-expanded'] === 'false');
  const c = hero({ ids: ['heroScanCredit', 'heroCreditBtn', 'heroMenu'] });
  c.env.heroHeart3d = heartStub(c.log, { model: 'scan', scanCredit: { title: 'Heart', author: 'A (x)', source: 'S', license: 'CC-BY-4.0 (y)' } });
  c.run(() => c.H.paintCredit(c.env));
  ok('with the scan drawn: the work, its author and licence, escaped; the button shown, closed',
     c.byId.heroScanCredit.innerHTML === '3D heart adapted from <a href="«S»" target="_blank" rel="noopener">“«Heart»”</a> by «A», <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">«CC BY 4.0»</a>'
     && c.byId.heroCreditBtn.hidden === false && c.byId.heroCreditBtn.attrs['aria-expanded'] === 'false' && c.byId.heroScanCredit.hidden === true, c.byId.heroScanCredit.innerHTML);
  c.env.paintHeroScanCredit = () => { c.log.push('paintHeroScanCredit'); c.H.paintCredit(c.env); };
  Object.assign(c.byId.heroMenu, { scrollTop: 0, clientHeight: 100 }); Object.assign(c.byId.heroScanCredit, { offsetTop: 150, offsetHeight: 20 });
  c.run(() => c.H.toggleCredit(c.env));
  ok('tapped: the credit open through the page\'s paint, and the menu scrolled to show it', c.byId.heroScanCredit.hidden === false && c.byId.heroCreditBtn.attrs['aria-expanded'] === 'true' && c.log.includes('paintHeroScanCredit') && c.byId.heroMenu.scrollTop === 74, String(c.byId.heroMenu.scrollTop));
  c.run(() => c.H.toggleCredit(c.env));
  ok('and tapped again, shut', c.byId.heroScanCredit.hidden === true && c.byId.heroCreditBtn.attrs['aria-expanded'] === 'false');
}

head('the page keeps each name as one line over HERO_ENV (part 7t)');
{
  const raw = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'), page = blankComments(raw), n = t => page.split(t).length - 1;
  const LINES = { setHeroLesion: ['id', 'setLesion(id,'], applyHeroLesion: ['', 'applyLesion('], toggleHeroMechanics: ['', 'toggleMechanics('], mountHero: ['', 'mountHero('],
    startHeroRotation: ['', 'startRotation('], heroLoadScan: ['h', 'loadScan(h,'], paintHeroScanCredit: ['', 'paintCredit('], toggleHeroCredit: ['', 'toggleCredit('],
    setHeroBeatRate: ['kind', 'setBeatRate(kind,'], paintHeroLabel: ['kind', 'paintLabel(kind,'] };
  const bad = Object.entries(LINES).filter(([k, [a, call]]) => n(`function ${k}(${a}){ return HeroHeart.${call}HERO_ENV); }`) !== 1 || n(`function ${k}(`) !== 1).map(([k]) => k);
  ok('each of the ten is one line into HeroHeart, declared once', bad.length === 0, bad.join(' '));
  ok('and its body is no longer the page\'s', n('heroCreditOpen') === 0 && n("heroCurrentKind=HeroRhythm.nextInPlaylist(heroCurrentKind)") === 0 && n("localStorage.setItem('accsap12.herolesion',heroLesion)") === 0);
  const env = page.indexOf('const HERO_ENV={'), envEnd = env < 0 ? -1 : page.indexOf('};\n', env) + 2, first = page.indexOf('function setHeroLesion(');
  ok('HERO_ENV once, below both slots and above the boot\'s first draw', n('const HERO_ENV={') === 1 && env > page.indexOf('@@SLOT[src:src/ui/heroheart.js]@@') && env > page.indexOf('@@SLOT[src:src/ui/bullseye.js]@@') && envEnd < page.lastIndexOf('\nrender();'), J([env, envEnd]));
  ok('and the page keeps the lets the browser suites read and set', /\nlet heroMon=null, heroHeart3d=null, heroHeart3dCanvas=null, heroRotateTimer=null, heroCurrentKind=null, heroCutaway=false;/.test(page) && /\nlet heroLesion=/.test(page) && first > 0);
  /* HERO_ENV, read from the page and run over page names declared here. */
  const c = { calls: [] };
  c.Lazy = { medicalHeart: () => c.MedicalHeart };
  vm.createContext(c);
  const names = ['S', 'duoView', 'RHYTHMS', 'PHYSIO_LESIONS', 'CHAPTERS', 'POOL', 'CH_COLORS', 'ECGMonitor', 'HeroRhythm', 'MedicalHeart', 'heroLesion', 'heroCutaway', 'heroMon', 'heroHeart3d', 'heroRotateTimer', 'heroCurrentKind'];
  const fns = ['applyHeroLesion', 'loadCirculation', 'mountPearlCurrent', 'pearlWatch', 'mountBullseye', 'duoShow', 'syncHomeMotion', 'heroRhythm', 'paintHeroLabel', 'setHeroBeatRate', 'paintHeroScanCredit', 'masteryFor', 'cssColor', 'themeIsDark', 'e'];
  const src = names.map(k => `var ${k}='page ${k}';`).join('\n') + '\n' + fns.map(k => `function ${k}(...a){ calls.push(['${k}',...a]); return '${k} back'; }`).join('\n')
    + '\n' + (envEnd > 0 ? page.slice(env, envEnd).replace(/^const /, 'var ') : '');
  const ran = (() => { try { vm.runInContext(src, c); return 'ran'; } catch (err) { return 'THREW ' + err.message; } })();
  const E = c.HERO_ENV || {};
  const MOD7 = blankComments(MOD.slice(Math.max(0, MOD.indexOf(PART_7T))));
  const BULL = blankComments(fs.readFileSync(path.join(ROOT, 'src', 'ui', 'bullseye.js'), 'utf8'));
  const asked = [...new Set([...MOD7.matchAll(/\benv\.(\w+)/g), ...BULL.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].filter(k => k !== 'root' && k !== 'data' && k !== 'reduced' && k !== 'dark').sort();
  const missing = asked.filter(k => !(k in E));
  ok('every part HeroHeart\'s and the bullseye\'s part 7t asks of env, HERO_ENV gives', ran === 'ran' && asked.length >= 30 && missing.length === 0, ran !== 'ran' ? ran : missing.join(', ') || asked.length + ' parts');
  const reads = names.filter(k => E[k] !== 'page ' + k);
  ok('each name read is the page\'s, asked for when read', reads.length === 0 && (() => { vm.runInContext("S='later'", c); return E.S === 'later'; })(), reads.join(' '));
  const rebound = [...new Set([...MOD7.matchAll(/\benv\.(\w+)=(?!=)/g)].map(m => m[1]))].sort();
  const unset = rebound.filter(k => { try { E[k] = 'SET ' + k; return vm.runInContext(k, c) !== 'SET ' + k; } catch (_) { return true; } });
  ok('each name the module rebinds is the page\'s let, set through HERO_ENV', J(rebound) === J(['heroCurrentKind', 'heroCutaway', 'heroLesion', 'heroMon', 'heroRotateTimer']) && unset.length === 0, J(rebound) + ' unset ' + unset.join(' '));
  const arrows = fns.filter(k => k !== 'e' && k !== 'themeIsDark').filter(k => { c.calls.length = 0; const r = E[k]('A1'); return r !== k + ' back' || J(c.calls) !== J([[k, ...(E[k].length ? ['A1'] : [])]]); });
  ok('each function called is an arrow into the page\'s name, so a replacement made in the page is the one reached', arrows.length === 0 && E.e === c.e && (() => { c.calls.length = 0; return E.themeIsDark() === 'themeIsDark back' && c.calls.length === 1; })(), arrows.join(' '));
  ok('and Circulation is the page\'s once loaded, undefined before', E.Circulation === undefined && (() => { vm.runInContext("var Circulation='engine'", c); return E.Circulation === 'engine'; })());
}

head('the split build packages a small local mechanical model');
{
  const { loadMedicalAsset } = require('../scripts/medical-asset');
  const bytes = loadMedicalAsset().hero;
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const primitives = doc.meshes.flatMap(mesh => mesh.primitives);
  const triangles = primitives.reduce((n, p) => n + doc.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
  ok('the home model stays within the mobile mesh and transfer budgets, in four draws at most',
     primitives.length >= 1 && primitives.length <= 4 && triangles > 0 && triangles <= 90000 && bytes.length <= 3 * 1024 * 1024,
     `${primitives.length} primitives, ${triangles} triangles, ${bytes.length} bytes`);
  /* H3 (docs/DESIGN-PLAN.md; tools/heart-parts.py): the gear and the needle are parts of their own, each a pivot holding no
     mesh with one child that does, and every part draws from the scan's one material, so the texture stays one. */
  const named = n => doc.nodes.find(node => node.name === n);
  const pivot = n => { const p = named(n); return !!p && p.mesh === undefined && (p.children || []).length === 1 && doc.nodes[p.children[0]].mesh !== undefined; };
  ok('the gear and the needle are named pivots, each turning one mesh of its own, beside the body',
     pivot('Gear') && pivot('Needle') && named('Body')?.mesh !== undefined
     && new Set(['Body', 'GearMesh', 'NeedleMesh'].map(n => named(n)?.mesh)).size === 3,
     doc.nodes.map(n => n.name).join(' '));
  ok('every part draws from the one material, its one colour and that colour\'s finish',
     doc.materials.length === 1 && doc.textures.length <= 2 && primitives.every(p => p.material === 0), `${doc.materials.length} materials, ${doc.textures.length} textures`);

  ok('the GLB embeds the credited artist’s texture and has no external decoder requirement',
     doc.images.length === 2 && doc.images[0].mimeType === 'image/jpeg' && Number.isInteger(doc.images[0].bufferView)
     && doc.asset.extras.author.includes('Brian Trepanier') && doc.asset.extras.license.includes('CC-BY-4.0')
     && (doc.extensionsRequired || []).every(ext => ext === 'KHR_mesh_quantization'));
  ok('the anatomical-only split build omits the mechanical asset', loadMedicalAsset('') === null);
}

head('the single file carries the mechanical heart, and the split build strips it');
{
  const { loadMedicalAsset, inlineMedicalHeart, stripInlineMedicalHeart } = require('../scripts/medical-asset');
  const glb = loadMedicalAsset();
  const page = "<script>\nwindow.HEART3D_MESH_B64='QUJD';\nconst after=1;\n</script>";
  const filled = inlineMedicalHeart(page, glb);
  const m = filled.match(/\nwindow\.HERO_MEDICAL_INLINE=(\{[^\n]*\});\n/);
  const inline = m && JSON.parse(m[1]);
  const viewer = inline && Buffer.from(inline.viewer, 'base64').toString('utf8');
  const MED = fs.readFileSync(path.join(__dirname, '..', 'src/ui/medicalheart.js'), 'utf8');
  ok('the model, the viewer and its library go in on their own line after the anatomical mesh, byte for byte',
     !!inline && filled.indexOf(m[0]) === filled.indexOf("'QUJD';") + 7 && Buffer.from(inline.glb, 'base64').equals(glb.hero)
     && Buffer.from(inline.inspect, 'base64').equals(glb.inspect)
     && viewer === fs.readFileSync(path.join(__dirname, '..', 'src/ui/medical-viewer.mjs'), 'utf8')
     && Buffer.from(inline.three, 'base64').equals(fs.readFileSync(path.join(__dirname, '..', 'docs/vendor/three/three-gltf.js'))));
  ok('the viewer still names its library as the page rewrites it', viewer.includes("from './three-gltf.js'")
     && MED.includes(`.replace("'./three-gltf.js'"`));
  ok('the split build takes the line out again, leaving the page as it was', stripInlineMedicalHeart(filled) === page);
  let twice = false;
  try { inlineMedicalHeart(filled, glb); } catch (_) { twice = true; }
  ok('a page already carrying the heart is refused rather than given two', twice);
  ok('the anatomical-only single file is the page unchanged', inlineMedicalHeart(page, null) === page);
}

head('the single file\'s heart: modules by URL, the model by its bytes');
{
  /* WebKit refuses a fetch of a blob: URL from the file:// page "due to access control checks" when a reload catches it
     in flight (CI, verify-resume in WebKit): the model must reach the viewer with no URL to fetch. Run in a sandbox,
     with every blob: URL made recorded. */
  const { loadMedicalAsset } = require('../scripts/medical-asset');
  const glb = loadMedicalAsset();
  const made = [];
  const sandbox = { atob: b => Buffer.from(b, 'base64').toString('latin1'), TextDecoder, Uint8Array,
    Blob: class { constructor(parts, opts) { this.parts = parts; this.type = opts && opts.type; } },
    URL: { createObjectURL: b => { made.push(b.type); return 'blob:null/' + made.length; } } };
  sandbox.window = sandbox;
  sandbox.HERO_MEDICAL_INLINE = { glb: glb.hero.toString('base64'), inspect: glb.inspect.toString('base64'), viewer: Buffer.from("import { X } from './three-gltf.js';").toString('base64'), three: Buffer.from('export const X = 1;').toString('base64') };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src/ui/medicalheart.js'), 'utf8'), sandbox);
  const cfg = sandbox.HERO_MEDICAL_ASSET, got = cfg && sandbox.MedicalHeart.urls(cfg);
  ok('the model is handed over as its bytes, byte for byte, with no blob: URL made for it',
     !!got && got.model instanceof sandbox.Uint8Array && Buffer.from(got.model).equals(glb.hero) && !made.includes('model/gltf-binary'),
     JSON.stringify({ made, model: got && Object.prototype.toString.call(got.model) }));
  ok('and only the two modules get blob: URLs, made once however often the heart is drawn',
     JSON.stringify(made) === JSON.stringify(['text/javascript', 'text/javascript']) && sandbox.MedicalHeart.urls(cfg) === got && made.length === 2,
     JSON.stringify(made));
}

head('the mechanical heart beats on the cardiac cycle: the pump is the ventricle\'s ejection (docs/DESIGN-PLAN.md, B1, B2)');
{
  /* MedicalHeart.cycle(sinceR, rr, Physio) puts the heart on Physio's cycle from the hero's R waves. Run against the real
     src/core/physio.js: the pump is the share of the stroke ejected, so it must hold still while both valves are shut,
     rise while the aortic valve is open, hold at its peak through relaxation, and be back by the next R wave. */
  const box = { window: null }; box.window = box;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src/core/physio.js'), 'utf8'), box);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src/ui/medicalheart.js'), 'utf8'), box);
  const P = box.Physio, cycle = box.MedicalHeart && box.MedicalHeart.cycle;
  ok('the cycle and the physiology are both there to measure (precondition)', typeof cycle === 'function' && !!P && typeof P.lvVolume === 'function' && P.EDV > P.ESV);
  if (typeof cycle === 'function' && P) {
    const rr = 60000 / 68, walk = (r, n) => Array.from({ length: n + 1 }, (_, i) => cycle(r * i / n, r, P));
    const beat = walk(rr, 400), at = t0 => beat.filter(c => c.t >= t0[0] && c.t <= t0[1]);
    const ivc = at([0.1, 0.155]), ej = at([0.156, 0.42]), ivr = at([0.425, 0.485]);
    ok('at the R wave and through isovolumetric contraction the heart holds still', beat[0].pump < 0.01 && ivc.length > 3 && ivc.every(c => c.pump < 0.02),
       JSON.stringify({ atR: +beat[0].pump.toFixed(3), ivcMax: +Math.max(...ivc.map(c => c.pump)).toFixed(3), n: ivc.length }));
    const rising = ej.every((c, i) => i === 0 || c.pump >= ej[i - 1].pump - 1e-6);
    ok('it contracts while the aortic valve is open, to the whole stroke at its close', ej.length > 10 && rising && ej[ej.length - 1].pump > 0.97,
       JSON.stringify({ end: +ej[ej.length - 1].pump.toFixed(3), rising }));
    ok('and holds there through isovolumetric relaxation', ivr.length > 3 && ivr.every(c => c.pump > 0.97), JSON.stringify(ivr.map(c => +c.pump.toFixed(2)).slice(0, 4)));
    ok('it is back at rest by the next R wave', beat[beat.length - 1].pump < 0.05, String(+beat[beat.length - 1].pump.toFixed(3)));
    const out = cs => cs.reduce((a, c, i) => a + (i ? Math.max(0, cs[i - 1].volume - c.volume) : 0), 0);
    const sv = out(beat), fast = walk(60000 / 180, 400), svFast = out(fast);
    ok('a sinus beat ejects Physio\'s stroke volume, which is what the steam is drawn from', Math.abs(sv - (P.EDV - P.ESV)) < 1.5, `${sv.toFixed(1)} mL of ${P.EDV - P.ESV}`);
    ok('at 180 a minute the short filling makes a weaker beat, but still a beat', svFast < 0.75 * sv && svFast >= 0.29 * (P.EDV - P.ESV) && Math.max(...fast.map(c => c.pump)) < 0.75,
       `${svFast.toFixed(1)} mL`);
    /* B3: the gauge reads the ventricle's pressure, and its needle sweeps 240 degrees over 0 to 150 mmHg. */
    const needle = box.MedicalHeart.needle, d = P.derived();
    ok('the needle\'s scale: 0 mmHg at -120 degrees, 75 straight up, 150 at +120, held to the dial\'s ends',
       typeof needle === 'function' && needle(0) === -120 && needle(75) === 0 && needle(150) === 120 && needle(300) === 120 && needle(-5) === -120,
       typeof needle === 'function' ? [0, 75, 150, 300, -5].map(needle).join(', ') : 'no needle()');
    /* H4: the live heart's throttle. Over ten seconds of animation frames at 60 and at 120 Hz, a frame drawn whenever one
       is due: the mean time between drawn frames is a thirtieth of a second at least (30 a second at most), and not much
       more (every second frame at 60 Hz, every fourth at 120). The browser suite cannot see this where software GL runs
       the page under 30 frames a second, so it is held here. */
    const due = box.MedicalHeart.liveDue, gap = hz => { const at = []; let last = -Infinity;
      for (let i = 0; i < 10 * hz; i++) { const t = i * 1000 / hz; if (due(last, t)) { last = t; at.push(t); } }
      return (at[at.length - 1] - at[0]) / (at.length - 1); };
    const g60 = typeof due === 'function' ? gap(60) : 0, g120 = typeof due === 'function' ? gap(120) : 0;
    ok('the live heart draws at most 30 frames a second, at 60 Hz and at 120 Hz',
       [g60, g120].every(g => g >= 1000 / 30 - 1e-6 && g <= 1000 / 28), `a frame every ${g60.toFixed(2)} ms at 60 Hz, ${g120.toFixed(2)} ms at 120 Hz`);
    const peak = Math.max(...beat.map(c => c.pressure)), fastPeak = Math.max(...fast.map(c => c.pressure));
    ok('the gauge peaks at the ventricle\'s systolic pressure and starts each beat near its end-diastolic one',
       Math.abs(peak - d.lvSys) < 2 && Math.abs(beat[0].pressure - d.lvEdp) < 3, `peak ${peak.toFixed(1)} of ${d.lvSys}; at R ${beat[0].pressure.toFixed(1)} of ${d.lvEdp}`);
    ok('and a weak beat at 180 a minute peaks lower', fastPeak < 0.9 * peak, `${fastPeak.toFixed(1)} mmHg`);
  }
}

head('which rhythms the mechanical heart pumps on (docs/DESIGN-PLAN.md, B4)');
{
  const box = { window: null }; box.window = box;
  for (const f of ['src/core/rhythms.js', 'src/core/rhythms-extra.js', 'src/ui/medicalheart.js'])
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), box);
  const kinds = [...Object.keys(box.Rhythms.BASE), ...Object.keys(box.RhythmsExtra.EXTRA)], ejects = box.MedicalHeart.ejects;
  ok('every rhythm is read, PEA among them (precondition)', kinds.length > 20 && kinds.includes('pea') && typeof ejects === 'function', kinds.length + ' rhythms');
  if (typeof ejects === 'function') {
    const none = kinds.filter(k => !ejects(k)).sort();
    ok('VF, asystole and PEA eject nothing, and every other rhythm ejects', JSON.stringify(none) === JSON.stringify(['asystole', 'pea', 'vfib']), none.join(', '));
    ok('and a rhythm the table does not know is a beat, not a stopped heart', ejects('constructor') && ejects('__proto__') && ejects('not-a-rhythm'));
  }
}

head('the live wallpaper keeps its pace: 30 frames a second at most, none while still or hidden');
{
  /* In a browser the real page costs more than a 30th of a second a frame, so a cap taken away was not seen there
     (verify-homepager runs no faster than 30 either way). Here src/ui/wallpaper.js runs against a clock of its own that
     ticks at 60 a second, on a canvas that draws nothing, so the cap is all that holds the count down. */
  let now = 0, queue = [];
  const noop = () => {}, grad = { addColorStop: noop };
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (/^create/.test(k) ? () => grad : noop)), set: (o, k, v) => { o[k] = v; return true; } });
  const el = () => ({ className: '', dataset: {}, isConnected: true, setAttribute: noop, remove() { this.isConnected = false; }, getContext: () => ctx, width: 0, height: 0 });
  const host = { classList: { add: noop, remove: noop, contains: () => true }, dataset: {}, firstChild: null, insertBefore: noop,
    getBoundingClientRect: () => ({ width: 1180, height: 820 }) };
  const doc = { hidden: false, createElement: el };
  const sb = { document: doc, performance: { now: () => now }, Date, Math, Array, Object, String, Number, parseInt,
    requestAnimationFrame: f => { queue.push(f); return queue.length; }, cancelAnimationFrame: noop };
  sb.window = sb;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src/ui/wallpaper.js'), 'utf8'), sb);
  const W = sb.Wallpaper, tick = ms => { for (const end = now + ms; now < end;) { now += 1000 / 60; const q = queue; queue = []; q.forEach(f => f(now)); } };
  const counts = {};
  for (const kind of ['dusk', 'aurora', 'fireflies']) {
    W.sync(host, { kind, active: true, still: false, dark: true }); tick(200);
    const f0 = W.state().frames; tick(1000); counts[kind] = W.state().frames - f0;
  }
  ok('each scene draws at 30 frames a second, not the clock\'s 60', Object.values(counts).every(n => n >= 28 && n <= 31), JSON.stringify(counts));
  W.sync(host, { kind: 'aurora', active: true, still: true, dark: true }); const s0 = W.state().frames; tick(1000);
  ok('still, it draws nothing more and does not run', W.state().frames === s0 && !W.state().running, JSON.stringify(W.state()));
  W.sync(host, { kind: 'aurora', active: true, still: false, dark: true }); doc.hidden = true; const h0 = W.state().frames; tick(1000); doc.hidden = false;
  ok('with the page hidden, it draws nothing', W.state().frames === h0, String(W.state().frames - h0));
  W.sync(host, { kind: 'aurora', active: false, still: false, dark: true }); const a0 = W.state().frames; tick(1000);
  ok('with Home not on screen, it does not run', !W.state().running && W.state().frames === a0, JSON.stringify(W.state()));
  W.sync(host, { kind: 'none' });
  ok('and None leaves nothing drawn and nothing running', W.state().kind === 'none' && !W.state().running);
}

head('the live wallpaper does its costly drawing once, not every frame');
{
  /* At four times slower a CPU, Aurora night took Home from 28 frames a second to 18 and Fireflies to 15, with 19 and
     23 frames over 50 ms in two seconds: Aurora made a gradient for every slice of its curtains each frame, Fireflies one
     for each lit firefly and stroked every blade of grass again (December 2026). Each now draws those once per size and
     stamps them. Counted here on a canvas that records what it is asked, a frame at a time, after the first. */
  let now = 0, queue = [];
  const counts = { gradients: 0, strokes: 0, stamps: 0 }, noop = () => {}, grad = { addColorStop: noop };
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : /^create.*Gradient$/.test(k) ? () => { counts.gradients++; return grad; }
    : k === 'stroke' ? () => { counts.strokes++; } : k === 'drawImage' ? () => { counts.stamps++; } : /^create/.test(k) ? () => grad : noop),
    set: (o, k, v) => { o[k] = v; return true; } });
  const el = () => ({ className: '', dataset: {}, isConnected: true, setAttribute: noop, remove() { this.isConnected = false; }, getContext: () => ctx, width: 0, height: 0 });
  const host = { classList: { add: noop, remove: noop, contains: () => true }, dataset: {}, firstChild: null, insertBefore: noop, getBoundingClientRect: () => ({ width: 1180, height: 820 }) };
  const sb = { document: { hidden: false, createElement: el }, performance: { now: () => now }, Date, Math, Array, Object, String, Number, parseInt,
    requestAnimationFrame: f => { queue.push(f); return queue.length; }, cancelAnimationFrame: noop };
  sb.window = sb;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src/ui/wallpaper.js'), 'utf8'), sb);
  const W = sb.Wallpaper, tick = ms => { for (const end = now + ms; now < end;) { now += 1000 / 60; const q = queue; queue = []; q.forEach(f => f(now)); } };
  const per = {};
  for (const kind of ['dusk', 'aurora', 'fireflies']) {
    W.sync(host, { kind, active: true, still: false, dark: true }); tick(300);
    counts.gradients = counts.strokes = counts.stamps = 0; const f0 = W.state().frames; tick(1000); const n = W.state().frames - f0;
    per[kind] = { frames: n, gradients: +(counts.gradients / n).toFixed(1), strokes: +(counts.strokes / n).toFixed(1) };
  }
  W.sync(host, { kind: 'none' });
  ok('Aurora night makes no gradient a frame: its sky, mountains and curtain colour are drawn once and stamped', per.aurora.frames > 0 && per.aurora.gradients === 0, JSON.stringify(per.aurora));
  ok('Fireflies makes no gradient a frame and strokes no grass: its meadow and its glow are drawn once and stamped', per.fireflies.frames > 0 && per.fireflies.gradients === 0 && per.fireflies.strokes === 0, JSON.stringify(per.fireflies));
  ok('Dusk landscape makes no more than three a frame, its sky and two banks of mist, which follow the clock and the drift', per.dusk.frames > 0 && per.dusk.gradients <= 3, JSON.stringify(per.dusk));
}

Promise.all(pending).then(() => {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}, err => { console.log('  FAIL  a waited check threw  → ' + (err && err.stack)); process.exit(1); });
