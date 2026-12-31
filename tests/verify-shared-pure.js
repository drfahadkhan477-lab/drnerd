#!/usr/bin/env node
/*
 * One record, several windows — src/app/shared.js (roadmap E1, part 7f): what this window takes when another writes the
 * progress record or the notes, and what it draws then.
 *
 *   node tests/verify-shared-pure.js
 *
 * Pure Node: the module runs in a context with a document and a localStorage written here; env is a set of stand-ins that
 * record each call, so what was taken, marked seen and drawn shows in the record. tests/verify-windows.js holds the same
 * behaviour with two real windows.
 *
 * What is measured, rather than assumed:
 *   - refDrafted(): true only when one of #refT, #refG, #refB holds more than blanks;
 *   - fieldFocused(): true only for an INPUT, TEXTAREA or SELECT inside #app;
 *   - draw(env): the stale marks cleared; on the question screen the flag painted from the record, nothing drawn; the
 *     screens that show the record drawn when it was taken, the library and Home when the notes were, the library not
 *     while a note is being edited or drafted; nothing drawn while a field has the focus;
 *   - show(what,env): the mark set; drawn at once unless the window is hidden, where the mark waits;
 *   - take(k,text,env): only a string not already seen; the progress record through adoptProgress, marked seen and shown
 *     only once taken; any other key left alone;
 *   - onStorage(e,env): only this window's localStorage; what is stored now under the record's key is taken, not the event's
 *     value; an event that concerns the notes goes to their store; a read that throws takes nothing;
 *   - catchUp(env): the notes' store asked to look again, the record read again and taken; a read that throws stops it;
 *   - newDay(env): the record marked stale when the screen was drawn on another day, and only then;
 *   - the page: seven one-line names; the slot once, then SHARED_ENV, both above the three listeners; SHARED_ENV, read from
 *     the page and run, reaches the page's state and functions, and gives exactly what the module asks; sharedStale stays
 *     the page's, and none of the old bodies is left.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const MODULE = read('src/app/shared.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const J = x => JSON.stringify(x);
/* A part that throws is a FAIL of its own, counted, and the parts after it still run. */
const section = (t, fn) => { console.log('\n' + t); try { fn(); } catch (err) { ok('the part ran to its end', false, String(err && err.message)); } };

function world({ fields = {}, active = null, hidden = false, store = {}, throwing = false, day } = {}) {
  const els = {};
  for (const [id, v] of Object.entries(fields)) els[id] = { id, value: v };
  const app = { contains: el => !!el && el.inApp === true, dataset: day === undefined ? {} : { day } };
  els.app = app;
  const reads = [];
  const localStorage = { getItem: k => { reads.push(k); if (throwing) throw new Error('denied'); return k in store ? store[k] : null; } };
  const c = { document: { getElementById: id => els[id] || null, activeElement: active, visibilityState: hidden ? 'hidden' : 'visible' }, localStorage, reads };
  c.window = c;
  vm.createContext(c);
  vm.runInContext(MODULE, c);
  c.M = c.Shared;
  return c;
}
/* An env of stand-ins: what each was asked is in log. */
function envOf(o = {}) {
  const log = [];
  const env = {
    S: o.S || { screen: 'home', questions: [], qIdx: 0, flagged: new Set() },
    sharedStale: o.stale || { progress: false, refs: false },
    SEEN: o.SEEN || { k: null }, KEY: 'k', refEditing: o.refEditing || null,
    RefStore: { concerns: k => k === 'r', onStorage: e => log.push('notes ' + e.key), catchUp: () => log.push('notes catchUp') },
    adoptProgress: t => { log.push('adoptProgress ' + t); return o.adopt !== false; },
    render: () => log.push('render'), paintFlag: on => log.push('paintFlag ' + on),
    refDrafted: () => { log.push('refDrafted'); return !!o.drafted; }, fieldFocused: () => !!o.focused, todayISO: () => '2026-12-23',
    drawShared: () => log.push('drawShared'), showShared: w => log.push('showShared ' + w), takeShared: (k, t) => log.push('take ' + k + ' ' + t),
  };
  return { env, log };
}

section('refDrafted() and fieldFocused()', () => {
  const M = world().M;
  ok('refDrafted(): false with no fields', M.refDrafted() === false);
  ok('false when the fields hold only blanks', world({ fields: { refT: '  ', refG: '', refB: '\n' } }).M.refDrafted() === false);
  ok('true when any of #refT, #refG, #refB holds text', ['refT', 'refG', 'refB'].every(id => world({ fields: { [id]: ' x ' } }).M.refDrafted() === true)
     && world({ fields: { other: 'x' } }).M.refDrafted() === false);
  const f = (tag, inApp) => world({ active: { tagName: tag, inApp } }).M.fieldFocused();
  ok('fieldFocused(): true for an INPUT, TEXTAREA or SELECT inside #app', f('INPUT', true) && f('TEXTAREA', true) && f('SELECT', true));
  ok('false for one outside #app, for a button, and with nothing focused', !f('INPUT', false) && !f('BUTTON', true) && world().M.fieldFocused() === false);
});

section('draw(env): what was taken, drawn where it shows', () => {
  const M = world().M;
  const run = o => { const { env, log } = envOf(o); M.draw(env); return { log, stale: J(env.sharedStale) }; };
  const quiz = { screen: 'quiz', questions: [{ id: 'a' }, { id: 'b' }], qIdx: 1, flagged: new Set(['b']) };
  const q = run({ S: quiz, stale: { progress: true, refs: false } });
  const q0 = run({ S: Object.assign({}, quiz, { qIdx: 0 }), stale: { progress: true, refs: false } });
  ok('on the question screen the record\'s flag for the question shown is painted in place, and nothing is drawn', J(q.log) === J(['paintFlag true']) && J(q0.log) === J(['paintFlag false']), J([q.log, q0.log]));
  ok('the stale marks are cleared', q.stale === J({ progress: false, refs: false }) && run({ stale: { progress: true, refs: true } }).stale === J({ progress: false, refs: false }));
  const drawn = ['home', 'guest', 'stats', 'study', 'search', 'annotations'].map(s => run({ S: { screen: s }, stale: { progress: true, refs: false } }).log.includes('render'));
  ok('a record taken is drawn on Home, a guest\'s own screen, Stats, Study, Search and Annotations', drawn.every(Boolean), J(drawn));
  ok('and not on the library or the Lab', !run({ S: { screen: 'refs' }, stale: { progress: true, refs: false } }).log.includes('render') && !run({ S: { screen: 'lab' }, stale: { progress: true, refs: false } }).log.includes('render'));
  ok('notes taken are drawn on Home and the library', run({ S: { screen: 'home' }, stale: { progress: false, refs: true } }).log.includes('render') && run({ S: { screen: 'refs' }, stale: { progress: false, refs: true } }).log.includes('render'));
  ok('not on the library while a note is edited or drafted, nor on Stats',
     !run({ S: { screen: 'refs' }, stale: { progress: false, refs: true }, refEditing: 'n1' }).log.includes('render')
     && !run({ S: { screen: 'refs' }, stale: { progress: false, refs: true }, drafted: true }).log.includes('render')
     && !run({ S: { screen: 'stats' }, stale: { progress: false, refs: true } }).log.includes('render'));
  ok('nothing is drawn while a field has the focus, but the flag is still painted',
     !run({ S: { screen: 'home' }, stale: { progress: true, refs: true }, focused: true }).log.includes('render') && J(run({ S: quiz, stale: { progress: true, refs: false }, focused: true }).log) === J(['paintFlag true']));
  ok('nothing stale, nothing drawn', J(run({ S: { screen: 'home' } }).log) === '[]');
});

section('show(what,env): marked, drawn now unless hidden', () => {
  const seen = world().M, hid = world({ hidden: true }).M;
  const a = envOf(); seen.show('refs', a.env);
  ok('the mark is set and the window, visible, draws at once', a.env.sharedStale.refs === true && J(a.log) === J(['drawShared']), J(a.log));
  const b = envOf(); hid.show('progress', b.env);
  ok('a hidden window keeps the mark and draws nothing', b.env.sharedStale.progress === true && J(b.log) === '[]', J(b.log));
});

section('take(k,text,env): taken through the page, seen only once taken', () => {
  const M = world().M;
  const t = (k, text, o) => { const r = envOf(o); M.take(k, text, r.env); return { log: r.log, seen: J(r.env.SEEN) }; };
  const p = t('k', 'P1');
  ok('the progress record through adoptProgress, marked seen, then shown', J(p.log) === J(['adoptProgress P1', 'showShared progress']) && p.seen === J({ k: 'P1' }), J(p));
  const no = t('k', 'P2', { adopt: false });
  ok('a record refused is not marked seen, nor shown', J(no.log) === J(['adoptProgress P2']) && no.seen === J({ k: null }), J(no));
  ok('text already seen, or not a string, is not taken', J(t('k', 'P1', { SEEN: { k: 'P1' } }).log) === '[]' && J(t('k', null).log) === '[]' && J(t('k', undefined).log) === '[]');
  ok('another key is left alone', J(t('x', 'X').log) === '[]' && J(t('r', 'R').log) === '[]');
});

section('onStorage(e,env) and catchUp(env): what is stored now', () => {
  const w = world({ store: { k: 'now', r: 'notes' } });
  const a = envOf();
  w.M.onStorage({ storageArea: w.localStorage, key: 'k', newValue: 'old' }, a.env);
  ok('a storage event for a key takes what is stored now, not the event\'s value', J(a.log) === J(['take k now']), J(a.log));
  const b = envOf();
  w.M.onStorage({ storageArea: {}, key: 'k' }, b.env); w.M.onStorage({ storageArea: w.localStorage, key: 'other' }, b.env);
  ok('another storage area, or another key, is left alone', J(b.log) === '[]', J(b.log));
  const n = envOf(), nw = world({ store: { r: 'x' } }); nw.M.onStorage({ storageArea: nw.localStorage, key: 'r' }, n.env); nw.M.onStorage({ storageArea: {}, key: 'r' }, n.env);
  ok('one that concerns the notes goes to their store, once, and nothing is read here', J(n.log) === J(['notes r']) && nw.reads.length === 0, J(n.log));
  const tw = world({ throwing: true }), c = envOf();
  tw.M.onStorage({ storageArea: tw.localStorage, key: 'k' }, c.env);
  ok('a read that throws takes nothing', J(c.log) === '[]' && J(tw.reads) === J(['k']));
  const d = envOf(); const w2 = world({ store: { k: 'P', r: 'R' } });
  w2.M.catchUp(d.env);
  ok('catchUp has the notes\' store look again, and reads the record again and takes it', J(d.log) === J(['notes catchUp', 'take k P']) && J(w2.reads) === J(['k']), J(d.log));
  const e2 = envOf(); const tw2 = world({ throwing: true });
  tw2.M.catchUp(e2.env);
  ok('a read that throws stops it, the notes looked at all the same', J(e2.log) === J(['notes catchUp']) && J(tw2.reads) === J(['k']), J(tw2.reads));
});

section('newDay(env): a screen drawn on another day is stale', () => {
  const run = day => { const { env, log } = envOf(); world({ day }).M.newDay(env); return J([env.sharedStale, log]); };
  ok('drawn yesterday, or on any other day, the record is marked stale, and nothing is drawn here',
     run('2026-12-22') === J([{ progress: true, refs: false }, []]) && run('2026-12-24') === J([{ progress: true, refs: false }, []]), run('2026-12-22'));
  ok('drawn today, or never drawn, nothing is', run('2026-12-23') === J([{ progress: false, refs: false }, []]) && run(undefined) === J([{ progress: false, refs: false }, []]), run('2026-12-23'));
});

section('the page: seven one-line names, the slot above the listeners, SHARED_ENV', () => {
  const page = blankComments(read('app/systole.html'));
  const count = t => page.split(t).length - 1;
  const LINES = ['function refDrafted(){ return Shared.refDrafted(); }', 'function fieldFocused(){ return Shared.fieldFocused(); }',
    'function drawShared(){ return Shared.draw(SHARED_ENV); }', 'function showShared(what){ return Shared.show(what,SHARED_ENV); }',
    'function takeShared(k,text){ return Shared.take(k,text,SHARED_ENV); }', 'function onProgressStorage(e){ return Shared.onStorage(e,SHARED_ENV); }',
    'function catchUpShared(){ return Shared.catchUp(SHARED_ENV); }'];
  ok('each name is one line into the module, declared once', LINES.every(l => count(l) === 1) && LINES.every(l => count(l.slice(0, l.indexOf('(') + 1)) === 1), LINES.map(count).join(' '));
  const SLOT = '@@SLOT[src:src/app/shared.js]@@', ENV = 'const SHARED_ENV=';
  const at = t => page.indexOf(t);
  const listeners = ["window.addEventListener('storage',onProgressStorage);", "window.addEventListener('pageshow',catchUpShared);", "document.addEventListener('visibilitychange',()=>{\n  if(document.visibilityState!=='visible') return;\n  catchUpShared();\n  Shared.newDay(SHARED_ENV);\n  if(sharedStale.progress||sharedStale.refs) drawShared();"];
  ok('the slot once, then SHARED_ENV, both above the three listeners, which the page keeps',
     count(SLOT) === 1 && count(ENV) === 1 && at(SLOT) < at(ENV) && listeners.every(l => count(l) === 1 && at(l) > at(ENV)), J([at(SLOT), at(ENV)].concat(listeners.map(at))));
  const envText = (page.match(/const SHARED_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const c = { log: [] };
  vm.createContext(c);
  const ran = (() => { try {
    vm.runInContext(`var S={screen:'s'}, sharedStale={progress:true}, SEEN={k:'seen'}, KEY='k', RefStore='rs', refEditing='n';
      ${['adoptProgress', 'render', 'paintFlag', 'todayISO', 'refDrafted', 'fieldFocused', 'drawShared', 'showShared', 'takeShared']
        .map(n => `function ${n}(...a){ log.push(['${n}'].concat(a)); return '${n}'; }`).join('\n')}
      ${envText.replace(/^const /, 'var ')}
      var got=[SHARED_ENV.S.screen, SHARED_ENV.sharedStale.progress, SHARED_ENV.SEEN.k, SHARED_ENV.KEY, SHARED_ENV.RefStore, SHARED_ENV.refEditing];
      refEditing='m'; got.push(SHARED_ENV.refEditing);
      ['adoptProgress','render','paintFlag','todayISO','refDrafted','fieldFocused','drawShared','showShared','takeShared'].forEach(n=>got.push(SHARED_ENV[n](1,2)));`, c);
    return J([vm.runInContext('got', c), c.log]); } catch (err) { return 'THREW ' + err.message; } })();
  const want = J([['s', true, 'seen', 'k', 'rs', 'n', 'm', 'adoptProgress', 'render', 'paintFlag', 'todayISO', 'refDrafted', 'fieldFocused', 'drawShared', 'showShared', 'takeShared'],
    [['adoptProgress', 1], ['render'], ['paintFlag', 1], ['todayISO'], ['refDrafted'], ['fieldFocused'], ['drawShared'], ['showShared', 1], ['takeShared', 1, 2]]]);
  ok('SHARED_ENV, read from the page and run, reads the page\'s state as it is now and reaches each of its functions by name', ran === want, ran);
  const mod = blankComments(MODULE);
  const asked = [...new Set([...mod.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...new Set([...envText.matchAll(/[{,]\s*(?:get |set )?(\w+)\s*(?=[:(,}])/g)].map(m => m[1]))].sort();
  ok('every part the module asks of env, the page\'s env gives, and it gives nothing more', asked.length > 0 && J(asked) === J(given), J([asked, given]));
  ok('sharedStale stays the page\'s, which its visibilitychange listener reads', count('const sharedStale={progress:false,refs:false};') === 1 && at('const sharedStale=') < at(ENV));
  const GONE = ['sharedStale[what]=true', "['refT','refG','refB']", 'e.storageArea!==localStorage', 'if(typeof text!==\'string\'||text===SEEN[k]) return;'];
  ok('none of the old bodies is left in the page', GONE.every(t => count(t) === 0), GONE.filter(count).join(' | '));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
