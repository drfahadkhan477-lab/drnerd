#!/usr/bin/env node
/*
 * What the split build lifts out of the page, loaded the first time it is wanted — src/app/lazy.js (roadmap E1, part 7c).
 *
 *   node tests/verify-lazy-pure.js
 *
 * Pure Node: the module runs in a context with a stub window and document that record every script and stylesheet
 * added to the head, so each load shows in what the stubs were handed, and each one's onload and onerror can be fired.
 *
 * What is measured, rather than assumed:
 *   - ink(): the library itself when it is there, and nothing added; else null, one script for PF_SRC however many ask,
 *     env.repaintAll() once when it arrives, and a failed load removed and let go, so the next ask adds another; none
 *     without PF_SRC;
 *   - circulation(): null and nothing added without CIRC_SRC; else one load, kept in env.circLibP and handed to every
 *     ask; a failure removes the script and clears env.circLibP;
 *   - wiggers(), heart3d(), book(), settings(), medical(), voice(), selftest() and pages(): true at once when the library is there; false without its file; else one load, true when
 *     the library came with it, false when it failed, and a failed load asked again;
 *   - fig(): PhotoSwipe at once when it is there; a rejection without PSW_SRC; else its script and its stylesheet (the
 *     link marked data-psw, not added again when the page has one), one load for every ask, the viewer when both arrive,
 *     a rejection that says it could not be loaded, and a failed load asked again;
 *   - claude(): ApexClaude at once when it is there; else one script for CLAUDE_SRC, the adapter when it came, and a
 *     rejection that says to try again, with the script removed and the next ask loading afresh;
 *   - medicalHeart(): the module when it is there; else a stand-in that loads it once when Home wants the heart, calls Home's
 *     sync again when it has come or failed, passes the monitor's samples on, and tries a failed load again on a new Home;
 *   - the page: each of its six names is one line into the module, declared once; the module is written into the page
 *     once, above `var AMBIENT` (which asks for Wiggers and the 3D heart as the script loads); LAZY_ENV, read from the
 *     page and run, reaches the page's repaintAll and its circLibP; and the page keeps none of the loads' own state or
 *     the window names they read.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const MODULE = read('src/app/lazy.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n' + t);
const J = x => JSON.stringify(x);
const settle = () => new Promise(r => setImmediate(r));

/* A world: the module in a context whose window is the context itself, with a document whose head records what is
   added. Each element can be fired (load or error) and knows whether it was removed. */
function world(globals = {}) {
  const added = [];
  const el = tag => {
    const e = { tag, attrs: {}, removed: false, setAttribute(k, v) { this.attrs[k] = v; }, remove() { this.removed = true; } };
    return e;
  };
  const document = {
    createElement: tag => el(tag),
    head: { appendChild: e => { added.push(e); return e; } },
    querySelector: sel => (sel === 'link[data-psw]' ? added.concat(globals.__links || []).find(e => e.tag === 'link' && 'data-psw' in e.attrs && !e.removed) || null : null),
  };
  const ctx = Object.assign({ document, Promise, setImmediate }, globals);
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(MODULE, ctx);
  return { ctx, L: ctx.Lazy || {}, added, scripts: () => added.filter(e => e.tag === 'script'), links: () => added.filter(e => e.tag === 'link') };
}
const fire = (e, what) => { if (e && typeof e['on' + what] === 'function') e['on' + what](); };
/* A load that never settles is an outcome too, not a hang: Node would exit before the tally with status 0. */
const outcome = p => p && typeof p.then === 'function'
  ? Promise.race([p.then(v => ({ v }), err => ({ err: err && err.message })), new Promise(r => setTimeout(() => r({ unsettled: true }), 500))])
  : Promise.resolve({ notPromise: p });

(async () => {
  head('ink(): perfect-freehand');
  {
    const lib = { getStroke() {} };
    const w = world({ PerfectFreehand: lib, PF_SRC: 'vendor/pf.js' });
    ok('the library itself when it is there, and nothing added', w.L.ink({ repaintAll() {} }) === lib && w.added.length === 0, String(w.added.length));
    const repaints = [];
    const v = world({ PF_SRC: 'vendor/pf.js' });
    const env = { repaintAll: () => repaints.push('repaint') };
    const first = v.L.ink(env), second = v.L.ink(env);
    ok('else null, and one script for PF_SRC however many ask', first === null && second === null && v.scripts().length === 1 && v.scripts()[0].src === 'vendor/pf.js', J(v.scripts().map(s => s.src)));
    fire(v.scripts()[0], 'load'); await settle();
    ok('the strokes are drawn again once it arrives', J(repaints) === J(['repaint']), J(repaints));
    const f = world({ PF_SRC: 'vendor/pf.js' });
    f.L.ink(env); fire(f.scripts()[0], 'error'); await settle();
    f.L.ink(env);
    ok('a failed load is removed and let go: the next ask adds another', f.scripts().length === 2 && f.scripts()[0].removed && !f.scripts()[1].removed, J(f.scripts().map(s => s.removed)));
    const n = world({});
    ok('without PF_SRC, null and nothing added', n.L.ink(env) === null && n.added.length === 0);
  }

  head('circulation(): the circulation engine, kept in the page\'s circLibP');
  {
    const env = { circLibP: null };
    const n = world({});
    ok('null and nothing added without CIRC_SRC', n.L.circulation(env) === null && n.added.length === 0 && env.circLibP === null);
    const w = world({ CIRC_SRC: 'vendor/circ.js' });
    const first = w.L.circulation(env), second = w.L.circulation(env);
    ok('one load, kept in env.circLibP and handed to every ask', first && first === second && env.circLibP === first && w.scripts().length === 1 && w.scripts()[0].src === 'vendor/circ.js', String(w.scripts().length));
    fire(w.scripts()[0], 'load');
    const done = await outcome(first);
    ok('and it resolves when the script arrives', J(done) === J({}), J(done));
    const env2 = { circLibP: null };
    const f = world({ CIRC_SRC: 'vendor/circ.js' });
    const p = f.L.circulation(env2); fire(f.scripts()[0], 'error'); await outcome(p);
    ok('a failure removes the script and clears env.circLibP, so the next drawing asks again', f.scripts()[0].removed && env2.circLibP === null && f.L.circulation(env2) !== p && f.scripts().length === 2, J([f.scripts()[0].removed, env2.circLibP]));
  }

  for (const [name, lib, src] of [['wiggers', 'Wiggers', 'WIG_SRC'], ['heart3d', 'Heart3D', 'HEART3D_SRC'], ['book', 'BookScreen', 'BOOK_SRC'], ['settings', 'SettingsScreen', 'SETTINGS_SRC'],
    ['medical', 'MedicalHeart', 'MEDICAL_SRC'], ['voice', 'VoiceSession', 'VOICE_SRC'], ['selftest', 'SelfTest', 'SELFTEST_SRC'], ['pages', 'RefsView', 'PAGES_SRC']]) {
    head(`${name}(): ${lib}`);
    const there = world({ [lib]: {}, [src]: 'vendor/x.js' });
    ok('true at once when it is there, and nothing added', (await outcome(there.L[name]())).v === true && there.added.length === 0);
    const none = world({});
    ok('false without its file', (await outcome(none.L[name]())).v === false && none.added.length === 0);
    const w = world({ [src]: 'vendor/x.js' });
    const a = w.L[name](), b = w.L[name]();
    ok('else one load for every ask', a === b && w.scripts().length === 1 && w.scripts()[0].src === 'vendor/x.js', String(w.scripts().length));
    w.ctx[lib] = {}; fire(w.scripts()[0], 'load');
    ok('true when the library came with it', (await outcome(a)).v === true);
    const f = world({ [src]: 'vendor/x.js' });
    const c = f.L[name](); fire(f.scripts()[0], 'error');
    const got = await outcome(c);
    f.L[name]();
    ok('false when it failed, the script removed, and the next ask loads again', got.v === false && f.scripts()[0].removed && f.scripts().length === 2, J([got.v, f.scripts().length]));
  }

  head('fig(): PhotoSwipe and its stylesheet');
  {
    const PS = function PhotoSwipe() {};
    const there = world({ PhotoSwipe: PS, PSW_SRC: 'vendor/ps.js' });
    ok('the viewer at once when it is there', (await outcome(there.L.fig())).v === PS && there.added.length === 0);
    const none = world({});
    ok('a rejection without PSW_SRC', (await outcome(none.L.fig())).err === 'no figure viewer in this build', J(await outcome(none.L.fig())));
    const w = world({ PSW_SRC: 'vendor/ps.js', PSW_CSS: 'vendor/ps.css' });
    const a = w.L.fig(), b = w.L.fig();
    const link = w.links()[0];
    ok('its script and its stylesheet, the link marked data-psw, one load for every ask', a === b && w.scripts().length === 1 && w.scripts()[0].src === 'vendor/ps.js' && w.links().length === 1 && link.href === 'vendor/ps.css' && link.rel === 'stylesheet' && 'data-psw' in link.attrs,
       J({ scripts: w.scripts().length, links: w.links().length }));
    w.ctx.PhotoSwipe = PS; fire(w.scripts()[0], 'load'); fire(link, 'load');
    ok('the viewer when both arrive', (await outcome(a)).v === PS);
    const kept = { tag: 'link', attrs: { 'data-psw': '' }, removed: false };
    const has = world({ PSW_SRC: 'vendor/ps.js', PSW_CSS: 'vendor/ps.css', __links: [kept] });
    has.L.fig();
    ok('a page that has the stylesheet is not given it again', has.links().length === 0 && has.scripts().length === 1, String(has.links().length));
    const bare = world({ PSW_SRC: 'vendor/ps.js', PSW_CSS: 'vendor/ps.css' });
    const first = bare.L.fig(); bare.ctx.PhotoSwipe = PS; fire(bare.scripts()[0], 'load'); fire(bare.links()[0], 'error');
    const lost = await outcome(first), again = bare.L.fig();
    ok('a stylesheet that failed is asked for again on the next tap, though the script is there, and the script is not',
       !!lost.err && bare.links().length === 2 && bare.scripts().length === 1, J({ err: lost.err, links: bare.links().length, scripts: bare.scripts().length }));
    if (bare.links()[1]) fire(bare.links()[1], 'load');
    ok('and the viewer comes once it has', (await outcome(again)).v === PS);
    const f = world({ PSW_SRC: 'vendor/ps.js' });
    const c = f.L.fig(); fire(f.scripts()[0], 'error');
    const got = await outcome(c);
    f.L.fig();
    ok('a failed load says it could not be loaded, removes the script, and the next tap tries again', got.err === 'the figure viewer could not be loaded' && f.scripts()[0].removed && f.scripts().length === 2, J(got));
  }

  head('claude(): the Claude adapter');
  {
    const AC = { id: 'adapter' };
    const there = world({ ApexClaude: AC, CLAUDE_SRC: 'vendor/c.js' });
    ok('the adapter at once when it is there', (await outcome(there.L.claude())).v === AC && there.added.length === 0);
    const w = world({ CLAUDE_SRC: 'vendor/c.js' });
    const a = w.L.claude(), b = w.L.claude();
    ok('else one script for CLAUDE_SRC however many ask', a === b && w.scripts().length === 1 && w.scripts()[0].src === 'vendor/c.js');
    w.ctx.ApexClaude = AC; fire(w.scripts()[0], 'load');
    ok('the adapter when it came', (await outcome(a)).v === AC);
    const f = world({ CLAUDE_SRC: 'vendor/c.js' });
    const c = f.L.claude(); fire(f.scripts()[0], 'load');
    const got = await outcome(c);
    f.L.claude();
    ok('a script that loads no adapter is a rejection asking to try again; it is removed and the next ask loads afresh', got.err === 'Could not load the Claude adapter. Try again.' && f.scripts()[0].removed && f.scripts().length === 2, J(got));
  }

  head('medicalHeart(): what Home holds until the mechanical heart is here');
  {
    const real = { sample: (...a) => log.push('sample ' + a), draw: t => log.push('draw ' + t) }, log = [];
    ok('the module itself when it is there', world({ MedicalHeart: real }).L.medicalHeart() === real);
    const w = world({ MEDICAL_SRC: 'vendor/m.js' }), m = w.L.medicalHeart(), panel = {}, again = () => log.push('sync'), cfg = {};
    m.sample('nsr', 1, 2); m.draw(3);
    ok('before it is, a sample and a frame are let go, and nothing is loaded for them', log.length === 0 && w.added.length === 0);
    m.sync(null, cfg, true, false, again); m.sync(panel, cfg, false, false, again); const idle = [w.added.length, panel.hidden];
    m.sync(panel, undefined, true, false, again);
    ok('nothing is loaded with no panel, a heart not wanted, or no asset', J(idle) === J([0, true]) && w.added.length === 0, J(idle));
    m.sync(panel, cfg, true, false, again); m.sync(panel, cfg, true, false, again);
    ok('the first sync that wants the heart loads its file, once, and shows its place', w.scripts().length === 1 && w.scripts()[0].src === 'vendor/m.js' && panel.hidden === false && log.length === 0, J(w.scripts().map(s => s.src)));
    w.ctx.MedicalHeart = real; fire(w.scripts()[0], 'load'); await settle();
    ok('Home\'s own sync is called again, once, when it has come', J(log) === J(['sync']) && m.failed(panel) === false, J(log));
    log.length = 0; m.sample('nsr', 1, 2); m.draw(3);
    ok('and the monitor, still holding the stand-in\'s two, reaches the module', J(log) === J(['sample nsr,1,2', 'draw 3']) && w.L.medicalHeart() === real, J(log));
    const f = world({ MEDICAL_SRC: 'vendor/m.js' }), n = f.L.medicalHeart(), p1 = {}, p2 = {}; let calls = 0;
    const sync = () => { calls++; n.sync(p1, cfg, true, false, sync); };
    sync(); fire(f.scripts()[0], 'error'); await settle(); await settle();
    ok('a load that failed is said of that panel, and Home\'s next sync does not load it again', calls === 2 && f.scripts().length === 1 && n.failed(p1) === true && n.failed(p2) === false && n.failed(null) === false, J([calls, f.scripts().length]));
    n.sync(p2, cfg, true, false, () => {});
    ok('a Home drawn afresh asks for it again', f.scripts().length === 2);
  }

  head('inspectEngine() and the self-test, once their files are here');
  {
    const said = [], say = m => said.push(m), w = world({ MEDICAL_SRC: 'vendor/m.js', SELFTEST_SRC: 'vendor/s.js' }), log = [];
    const p = w.L.inspectEngine('IE', say); w.ctx.MedicalHeart = { inspect: env => log.push('inspect ' + env) }; fire(w.scripts()[0], 'load'); await outcome(p); w.L.inspectEngine('IE', say);
    ok('the engine is inspected when the heart has come, and at once after', J(log) === J(['inspect IE', 'inspect IE']) && w.scripts().length === 1, J(log));
    log.length = 0; w.L.closeSelfTest(); const o = w.L.openSelfTest('SE', say);
    w.ctx.SelfTest = { use: env => log.push('use ' + env), openSelfTest: () => log.push('open'), runSelfTest: () => 'ROWS', closeSelfTest: () => log.push('close') };
    fire(w.scripts()[1], 'load'); await outcome(o); const rows = await outcome(w.L.runSelfTest('SE')); w.L.closeSelfTest();
    ok('the self-test is handed its env before it opens or runs, its rows given back, and closed only where it is there', J(log) === J(['use SE', 'open', 'use SE', 'close']) && rows.v === 'ROWS' && said.length === 0, J([log, rows]));
    const f = world({ MEDICAL_SRC: 'vendor/m.js', SELFTEST_SRC: 'vendor/s.js' }), a = f.L.inspectEngine('IE', say), b = f.L.openSelfTest('SE', say); f.scripts().forEach(s => fire(s, 'error')); await outcome(a); await outcome(b);
    ok('or each says that it did not load', J(said) === J(['The heart did not load. Try again.', 'The self-test did not load. Try again.']), J(said));
  }

  head('openSettings()');
  {
    const log = [], sheet = { openSettings: (env, s) => { log.push('open ' + env + ' ' + s); } }, say = m => log.push(m), took = () => log.splice(0).join();
    world({ SettingsScreen: sheet }).L.openSettings('ENV', 'reading', say);
    ok('at once where the module is in the page', took() === 'open ENV reading');
    const w = world({ SETTINGS_SRC: 'vendor/x.js' }), p = w.L.openSettings('ENV', 'apex', say), early = took();
    w.ctx.SettingsScreen = sheet; fire(w.scripts()[0], 'load'); await outcome(p);
    ok('when it has loaded, where the split build has lifted it', early === '' && took() === 'open ENV apex');
    const f = world({ SETTINGS_SRC: 'vendor/x.js' }), q = f.L.openSettings('ENV', 'apex', say); fire(f.scripts()[0], 'error'); await outcome(q);
    ok('or says that it did not', took() === 'Settings did not load. Try again.');
  }
  head('the page: seven one-line names, the slot above the load\'s first ask, LAZY_ENV');
  {
    const raw = read('app/systole.html');
    const page = blankComments(raw);
    const count = t => page.split(t).length - 1;
    const LINES = ['function inkLib(){ return Lazy.ink(LAZY_ENV); }', 'function loadCirculation(){ return Lazy.circulation(LAZY_ENV); }',
      'function loadWiggers(){ return Lazy.wiggers(); }', 'function figLib(){ return Lazy.fig(); }', 'function loadClaude(){ return Lazy.claude(); }',
      'function loadHeart3d(){ return Lazy.heart3d(); }', 'function loadBook(){ return Lazy.book(); }'];
    ok('each name is one line into the module, declared once', LINES.every(l => count(l) === 1) && LINES.every(l => count(l.slice(0, l.indexOf('{') + 1)) === 1), LINES.map(l => count(l)).join(' '));
    const SLOT = '@@SLOT[src:src/app/lazy.js]@@', ENV = 'const LAZY_ENV=';
    ok('the module is written into the page once, with LAZY_ENV, above `var AMBIENT`, which asks for Wiggers and the heart as the script loads',
       count(SLOT) === 1 && count(ENV) === 1 && page.indexOf(SLOT) < page.indexOf(ENV) && page.indexOf(ENV) < page.indexOf('var AMBIENT') && page.indexOf('var AMBIENT') > 0,
       [page.indexOf(SLOT), page.indexOf(ENV), page.indexOf('var AMBIENT')].join(' '));
    const envLine = (page.match(/const LAZY_ENV=[^\n]*\n/) || [''])[0];
    const c = { calls: [] };
    vm.createContext(c);
    const ran = (() => { try {
      vm.runInContext('let circLibP="page";\nfunction repaintAll(){ calls.push("repaintAll"); }\n' + envLine.replace(/^const /, 'var ') + '\nLAZY_ENV.repaintAll(); var before=LAZY_ENV.circLibP; LAZY_ENV.circLibP="set"; [before, circLibP];', c);
      return J(vm.runInContext('[before, circLibP, calls]', c)); } catch (err) { return 'THREW ' + err.message; } })();
    ok('LAZY_ENV, read from the page and run, reaches the page\'s repaintAll and reads and writes its circLibP', ran === J(['page', 'set', ['repaintAll']]), ran);
    const KEYS = ['repaintAll', 'circLibP'], VOICE = ['VOICE_SR', 'toast'];   // VOICE: startVoice() and voiceAvailable() are handed VOICE_ENV
    const voiceEnv = (page.match(/const VOICE_ENV=\{[\s\S]*?\};\n/) || [''])[0];
    const asked = [...new Set([...MODULE.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
    ok('every part the module asks of env, the page\'s env gives, and it gives nothing more', J(asked) === J(KEYS.concat(VOICE).sort()) && KEYS.every(k => envLine.includes(k)) && VOICE.every(k => voiceEnv.includes(k + ':') && !envLine.includes(k)), J(asked));
    const GONE = ['inkLibP', 'wigLibP', 'figLibP', 'heart3dLibP', 'claudeLoading', 'window.PF_SRC', 'window.WIG_SRC', 'window.PSW_SRC', 'window.PSW_CSS', 'window.CLAUDE_SRC', 'window.HEART3D_SRC', 'bookLibP', 'window.BOOK_SRC', 'settingsLibP', 'window.SETTINGS_SRC', 'window.MEDICAL_SRC', 'window.VOICE_SRC', 'window.SELFTEST_SRC', 'window.PAGES_SRC'];
    ok('the page keeps none of the loads\' own state, nor the file names they read', GONE.every(t => count(t) === 0), GONE.filter(t => count(t)).join(' '));
    ok('and keeps circLibP, which verify-pwa reads from inside the page', count('let circLibP=null') === 1);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(err => { console.log('  FAIL  the suite threw  → ' + (err && err.stack)); console.log(`\n${passed} passed, ${failed + 1} failed`); process.exit(1); });
