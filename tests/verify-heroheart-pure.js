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

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'heroheart.js'), 'utf8');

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
    MedicalHeart: { sync() {}, failed: target => target === panel && failedModel },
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
  const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...app.slice(env, app.indexOf(line)).matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]);
  const missing = asked.filter(k => !given.includes(k));
  ok('every part the module asks of env, the page\'s env gives', asked.length >= 13 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
}

head('the split build packages a small local mechanical model');
{
  const { loadMedicalAsset } = require('../scripts/medical-asset');
  const bytes = loadMedicalAsset();
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const primitives = doc.meshes.flatMap(mesh => mesh.primitives);
  const triangles = primitives.reduce((n, p) => n + doc.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
  ok('the home model needs one draw primitive and stays within the mobile mesh and transfer budgets',
     primitives.length === 1 && triangles > 0 && triangles <= 90000 && bytes.length <= 3 * 1024 * 1024,
     `${triangles} triangles, ${bytes.length} bytes`);
  ok('the GLB embeds the credited artist’s texture and has no external decoder requirement',
     doc.images.length === 1 && doc.images[0].mimeType === 'image/jpeg' && Number.isInteger(doc.images[0].bufferView)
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
     !!inline && filled.indexOf(m[0]) === filled.indexOf("'QUJD';") + 7 && Buffer.from(inline.glb, 'base64').equals(glb)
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
  sandbox.HERO_MEDICAL_INLINE = { glb: glb.toString('base64'), viewer: Buffer.from("import { X } from './three-gltf.js';").toString('base64'), three: Buffer.from('export const X = 1;').toString('base64') };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src/ui/medicalheart.js'), 'utf8'), sandbox);
  const cfg = sandbox.HERO_MEDICAL_ASSET, got = cfg && sandbox.MedicalHeart.urls(cfg);
  ok('the model is handed over as its bytes, byte for byte, with no blob: URL made for it',
     !!got && got.model instanceof sandbox.Uint8Array && Buffer.from(got.model).equals(glb) && !made.includes('model/gltf-binary'),
     JSON.stringify({ made, model: got && Object.prototype.toString.call(got.model) }));
  ok('and only the two modules get blob: URLs, made once however often the heart is drawn',
     JSON.stringify(made) === JSON.stringify(['text/javascript', 'text/javascript']) && sandbox.MedicalHeart.urls(cfg) === got && made.length === 2,
     JSON.stringify(made));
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
