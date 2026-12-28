#!/usr/bin/env node
/*
 * The progress record — src/core/progress.js (docs/ARCHITECTURE.md, "The state itself (E1 part 6)").
 *
 *   node tests/verify-progress-pure.js
 *
 * Pure Node, on a stub storage. The module is loaded beside FSRS, WeakList, MockExam, FlagSet and ProgressData, as
 * the page loads it, and every record and every expected answer is written out here, never read back from the module.
 *
 * What is measured, rather than assumed:
 *   - save() writes the whole record, every field the schema declares and no other, in one setItem made before it
 *     returns, and marks it seen only once it is written; a failed write is said, and not marked seen;
 *   - save() writes nothing while the page restores a backup, restores the mirror, or waits to reload into restored progress (#600), and the page's
 *     guard stops it for each half alone;
 *   - a newer copy's fields are carried through a save, under the greater version; without them, this build's own;
 *   - a record read at launch keeps its strangers and its version, says a newer one only after the splash, and a
 *     record that does not parse, or cannot be read, is read as nothing;
 *   - saveJSON's write is seen, and moves the version, only when it lands;
 *   - another window's record is taken only as a restore would take it, S untouched when it is refused, this
 *     window's resumed and focus mode kept, a newer one said once, the theme applied only when it changed;
 *   - S as a launch builds it from a missing record, a bad exam date, no flags list, and a day kept for a question
 *     no longer missed; and a record read, built and saved again is the record it was;
 *   - the page's side, read from its text with the comments blanked: the one-line names, the slot's place, every
 *     PROGRESS_ENV key a function or an accessor, S a const that nothing assigns, takeShared still calling the page's
 *     adoptProgress, and none of the old bodies left behind.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = {}; vm.createContext(ctx);
for (const m of ['fsrs', 'weaklist', 'mockexam', 'flagset', 'progressdata', 'progress']) vm.runInContext(read('src/core/' + m + '.js'), ctx);
const P = ctx.Progress;
const CSet = vm.runInContext('Set', ctx);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const show = v => JSON.stringify(v, (k, x) => x instanceof CSet || x instanceof Set ? ['Set', ...x] : x);
const copy = x => JSON.parse(JSON.stringify(x));
/* The same value whatever order its keys were written in. */
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x);

/* A record as the app writes one, every field it knows set. */
const GOOD = {
  schemaVersion: 1, chStats: { Valvular: { correct: 3, total: 5 } }, missed: ['q2'], theme: 'nocturne', homeLayout: 'signal',
  sessionCorrect: 3, sessionTotal: 5,
  srs: { q1: { reps: 2, lapses: 0, ivl: 3, stability: 3.1, difficulty: 5, due: '2026-03-10', last: '2026-03-07' } },
  reviewStreak: 4, lastReviewDay: '2026-03-07', daily: { '2026-03-07': { a: 5, c: 3, r: 2 } },
  practice: { Valvular: { n: 4, c: 2, t: 90 } }, sinceBackup: 6, lastBackup: 1772800000000,
  resume: { review: { ids: ['q1', 'q2'], i: 1, correct: 1, total: 1, ts: 1772800000000, answers: { q1: 0 } } },
  focusMode: true, examDate: '2026-06-15',
  exams: [{ ts: 1772800000000, n: 2, answered: 2, correct: 1, ms: 120000, limit: null, ch: null, by: { Valvular: [1, 2] } }],
  flagged: ['q1'], missedRight: { q2: '2026-03-07' },
  hearts: { as: { reps: 0, lapses: 1, ivl: 1, stability: 0.4, difficulty: 7, due: '2026-03-08', last: '2026-03-07', v: 2 } },
};

/* The page as the module sees it: a storage that records each call, and the bookkeeping the page lends. */
function page(stored, opts = {}) {
  const calls = [], toasts = [], timers = [], themes = [];
  let warned = 0;
  const data = Object.assign({}, stored);
  const storage = {
    getItem: k => { calls.push(['get', k]); if (opts.readThrows) throw new Error('denied'); return k in data ? data[k] : null; },
    setItem: (k, v) => { calls.push(['set', k]); if (opts.full) throw new Error('QuotaExceededError'); data[k] = String(v); },
  };
  const book = { foreign: opts.foreign || {}, version: opts.version || 1, noted: false, seen: Object.create(null), halted: !!opts.halted };
  const env = {
    storage: () => storage, store: () => ({ set: (k, v) => { calls.push(['store', k]); return opts.storeRefuses ? false : true; } }),
    seen: () => book.seen,
    get foreign() { return book.foreign; }, set foreign(v) { book.foreign = v; },
    get version() { return book.version; }, set version(v) { book.version = v; },
    get noted() { return book.noted; }, set noted(v) { book.noted = v; },
    halted: () => book.halted,
    toast: m => toasts.push(m), warn: () => { warned++; }, later: (f, ms) => timers.push({ f, ms }),
    applyTheme: () => themes.push('apply'), themeRenderers: () => themes.push('renderers'),
  };
  return { env, data, calls, toasts, timers, themes, book, warned: () => warned };
}

head('save() writes the whole record at once');
{
  const S = P.state(copy(GOOD));
  const pg = page();
  let during = null;
  /* What the storage holds the moment save() hands back: a write made later would not be there yet. */
  ok('a confirmed save returns true',P.save(S, pg.env)===true); during = pg.data['accsap12.v2'];
  const sets = pg.calls.filter(c => c[0] === 'set');
  ok('one setItem, under the record\'s key, made before save() returns', sets.length === 1 && sets[0][1] === 'accsap12.v2' && typeof during === 'string', show(pg.calls));
  const written = during ? JSON.parse(during) : {};
  const keys = Object.keys(written).sort(), want = P.SCHEMA_KEYS.slice().sort();
  ok('every field the schema declares is written, and no other', show(keys) === show(want),
     'missing ' + want.filter(k => !keys.includes(k)).join(',') + ' extra ' + keys.filter(k => !want.includes(k)).join(','));
  ok('and the record read, built into S and saved again is the record it was', canon(written) === canon(GOOD), canon(written));
  ok('and what was written is what this window has seen of it', pg.book.seen['accsap12.v2'] === during);
  ok('nothing said: the write landed', pg.warned() === 0);
}
{
  const S = P.state(copy(GOOD));
  const pg = page({}, { full: true });
  pg.book.seen['accsap12.v2'] = 'before';
  ok('a refused save returns false',P.save(S, pg.env)===false);
  ok('a write the storage refuses is said once, and not taken as seen', pg.warned() === 1 && pg.book.seen['accsap12.v2'] === 'before', 'warned ' + pg.warned());
}

head('save() writes nothing while the page restores a backup, restores the mirror, or waits to reload (#600)');
{
  const S = P.state(copy(GOOD));
  const pg = page({ 'accsap12.v2': '{"restored":true}' }, { halted: true });
  pg.book.seen['accsap12.v2'] = 'restored';
  P.save(S, pg.env);
  ok('halted: no setItem, the restored record left as it was, and nothing marked seen',
     pg.calls.every(c => c[0] !== 'set') && pg.data['accsap12.v2'] === '{"restored":true}' && pg.book.seen['accsap12.v2'] === 'restored', show(pg.calls));
}
{
  /* The guard is the page's: its halted, run as the page has it, with each half of #600's guard alone. */
  const code = blankComments(read('app/systole.html'));
  const m = code.match(/halted:(\(\)=>[^\n]*?),toast:/) || code.match(/halted:(\(\)=>.*?),\s*\n/);
  const src = m ? m[1] : null;
  const ask = (reloading, restoring, backup) => {
    if (!src) return null;
    const c = { reloadingForRestore: reloading, backupRestoring: !!backup, Store: { isRestoring: () => restoring } }; vm.createContext(c);
    return vm.runInContext('(' + src + ')()', c);
  };
  ok('the page\'s halted is true while it waits to reload into restored progress, with the store quiet', ask(true, false, false) === true, src || 'no halted in PROGRESS_ENV');
  ok('and while the store restores, with the page\'s flag not yet set', ask(false, true, false) === true);
  ok('and while a backup import is writing the restored record', ask(false, false, true) === true);
  ok('and false when none of those is so', ask(false, false, false) === false);
  ok('and save() asks it first, before the record is built', /^function save\(S,env\)\{if\(env\.halted\(\)\)return;/m.test(blankComments(read('src/core/progress.js'))));
}

head('a newer copy\'s fields come through a save');
{
  const S = P.state(copy(GOOD));
  const pg = page({}, { foreign: { futureDeck: { mode: 'adaptive' } }, version: 4 });
  P.save(S, pg.env);
  const w = JSON.parse(pg.data['accsap12.v2']);
  ok('a field this build does not know is written back as it was read', show(w.futureDeck) === show({ mode: 'adaptive' }), show(w.futureDeck));
  ok('under the newer copy\'s version, not this build\'s', w.schemaVersion === 4, String(w.schemaVersion));
}
{
  const S = P.state(copy(GOOD));
  const pg = page({}, { foreign: {}, version: 4 });
  P.save(S, pg.env);
  ok('with no strangers left, this build\'s own version', JSON.parse(pg.data['accsap12.v2']).schemaVersion === P.SCHEMA_VERSION);
}

head('load() at launch');
{
  const text = JSON.stringify(Object.assign(copy(GOOD), { schemaVersion: 3, futureMetric: [7, 8] }));
  const pg = page({ 'accsap12.v2': text });
  const raw = P.load(pg.env);
  ok('the record is read, and its text is what this window has seen', raw.sessionTotal === 5 && pg.book.seen['accsap12.v2'] === text);
  ok('the fields it does not know are kept, and only those', show(pg.book.foreign) === show({ futureMetric: [7, 8] }), show(pg.book.foreign));
  ok('the version read is kept', pg.book.version === 3, String(pg.book.version));
  ok('a newer record is not said at once: the splash is still up', pg.toasts.length === 0 && pg.timers.length === 1 && pg.timers[0].ms > 0, show(pg.timers.map(t => t.ms)));
  if (pg.timers[0]) pg.timers[0].f();
  ok('and is said once the splash has gone', pg.toasts.length === 1 && pg.toasts[0] === P.NEWER_NOTE);
}
{
  const pg = page({ 'accsap12.v2': JSON.stringify(GOOD) });
  P.load(pg.env);
  ok('a record of this build\'s own version is not said at all', pg.timers.length === 0 && pg.toasts.length === 0);
}
{
  const pg = page({ 'accsap12.v2': '{not json' }, { foreign: { stale: 1 }, version: 9 });
  const raw = P.load(pg.env);
  ok('a record that does not parse is read as nothing, and the strangers and version of before are dropped',
     show(raw) === '{}' && show(pg.book.foreign) === '{}' && pg.book.version === P.SCHEMA_VERSION, show({ raw, f: pg.book.foreign, v: pg.book.version }));
  const pg2 = page({}, { readThrows: true, foreign: { stale: 1 } });
  ok('and so is one the storage will not give', show(P.load(pg2.env)) === '{}' && show(pg2.book.foreign) === '{}');
  const pg3 = page({});
  ok('an empty store is read as nothing, seen as nothing', show(P.load(pg3.env)) === '{}' && pg3.book.seen['accsap12.v2'] === null);
}
{
  const raw = copy(GOOD); raw.srs.q9 = { reps: 1, due: null, last: null };
  const pg = page({ 'accsap12.v2': JSON.stringify(raw) });
  const boot = P.load(pg.env);
  ok('a card a restore would refuse is left out at launch, and the good card stays', boot.srs && boot.srs.q1 && !boot.srs.q9, show(boot.srs && Object.keys(boot.srs)));
}

head('saveJSON: a write is seen, and moves the version, only when it lands');
{
  const pg = page();
  pg.book.seen['accsap12.ref'] = 'old';
  const v = Object.assign(copy(GOOD), { schemaVersion: 6 });
  const r1 = P.write('accsap12.ref', [{ id: 'n1', body: 'b' }], pg.env);
  const r2 = P.write('accsap12.ink', { q1: [] }, pg.env);
  const r3 = P.write('accsap12.v2', v, pg.env);
  ok('a landed write of a record this window watches is what it has seen', r1 === true && pg.book.seen['accsap12.ref'] === JSON.stringify([{ id: 'n1', body: 'b' }]));
  ok('a store this window does not watch is not added to what it has seen', !('accsap12.ink' in pg.book.seen) && r2 === true);
  ok('the progress record written whole sets the version to what it holds', r3 === true && pg.book.version === 6, String(pg.book.version));
  const no = page({}, { storeRefuses: true, version: 2 });
  no.book.seen['accsap12.ref'] = 'old';
  const r4 = P.write('accsap12.ref', [], no.env);
  const r5 = P.write('accsap12.v2', v, no.env);
  ok('a refused write is said, and neither seen nor taken for the version', r4 === false && r5 === false && no.warned() === 2 && no.book.seen['accsap12.ref'] === 'old' && no.book.version === 2,
     show({ r4, r5, warned: no.warned(), v: no.book.version }));
}

head('another window\'s record');
{
  const S = P.state(copy(GOOD)); S.resumed = true; S.focusMode = false;
  const before = show(S);
  const pg = page({}, { foreign: { keep: 1 }, version: 2 });
  const refused = [
    ['{malformed', 'text that does not parse'], ['[1,2]', 'a list'], ['null', 'null'],
    [JSON.stringify(Object.assign(copy(GOOD), { daily: { '2026-02-30': { a: 1, c: 0 } } })), 'a day not on the calendar'],
    [JSON.stringify(Object.assign(copy(GOOD), { chStats: { V: { correct: 6, total: 5 } } })), 'more correct than answered'],
  ];
  for (const [text, what] of refused)
    ok('is refused when it is ' + what + ', and S, the strangers and the version are left as they were',
       P.adopt(S, text, pg.env) === false && show(S) === before && show(pg.book.foreign) === show({ keep: 1 }) && pg.book.version === 2);
}
{
  const S = P.state(copy(GOOD)); S.resumed = true; S.focusMode = false;
  const pg = page();
  const next = Object.assign(copy(GOOD), { sessionCorrect: 11, sessionTotal: 12, schemaVersion: 5, futureMetric: 1, focusMode: true });
  const took = P.adopt(S, JSON.stringify(next), pg.env);
  ok('a sound one is taken into S, the same object', took === true && S.sessionCorrect === 11 && S.sessionTotal === 12);
  ok('but this window\'s resumed deck and focus mode stay its own', S.resumed === true && S.focusMode === false);
  ok('its strangers and version are kept for the next save', show(pg.book.foreign) === show({ futureMetric: 1 }) && pg.book.version === 5);
  ok('a newer one is said', pg.toasts.length === 1 && pg.toasts[0] === P.NEWER_NOTE);
  P.adopt(S, JSON.stringify(Object.assign(next, { sessionTotal: 13 })), pg.env);
  ok('and said once, however many follow', pg.toasts.length === 1, String(pg.toasts.length));
  ok('the theme is not applied when it did not change', pg.themes.length === 0);
  P.adopt(S, JSON.stringify(Object.assign(copy(GOOD), { theme: 'midnight' })), pg.env);
  ok('and is applied, and the renderers told, when it did', S.theme === 'midnight' && show(pg.themes) === show(['apply', 'renderers']), show(pg.themes));
}

head('S as a launch builds it');
{
  const S = P.state({});
  ok('from no record: the defaults', S.screen === 'home' && S.theme === 'auto' && S.homeLayout === 'signal' && S.examDate === null
     && S.missed instanceof CSet && S.missed.size === 0 && S.flagged instanceof CSet && S.flagged.size === 0 && show(S.srs) === '{}' && show(S.mocks) === '[]'
     && S.qIdx === 0 && S.mode === 'all' && S.zoomed === -1 && S.resumed === false, show(S));
  ok('a bad exam date is dropped, a real one kept', P.state({ examDate: '2026-02-30' }).examDate === null && P.state({ examDate: '2028-02-29' }).examDate === '2028-02-29');
  ok('no flags list is no flags; a list is cleaned to question ids', P.state({ missed: [] }).flagged.size === 0
     && show(P.state({ flagged: ['q1', 7, 'q1', 'q3'] }).flagged) === show(new Set(['q1', 'q3'])), show(P.state({ flagged: ['q1', 7, 'q1', 'q3'] }).flagged));
  ok('a day kept for a question no longer missed is dropped, one still missed kept',
     show(P.state({ missed: ['q2'], missedRight: { q1: '2026-03-07', q2: '2026-03-08' } }).missedRight) === show({ q2: '2026-03-08' }));
  const a = P.state(copy(GOOD)), b = P.state(copy(GOOD));
  ok('each launch is a new object, never one shared', a !== b && a.missed !== b.missed);
}

head('the page\'s side');
{
  const raw = read('app/systole.html'), code = blankComments(raw);
  const once = t => code.split(t).length - 1 === 1;
  const lines = [
    'function saveJSON(k,v){ return Progress.write(k,v,PROGRESS_ENV); }',
    'function save(){ return Progress.save(S,PROGRESS_ENV); }',
    'function load(){ return Progress.load(PROGRESS_ENV); }',
    'function adoptProgress(text){ return Progress.adopt(S,text,PROGRESS_ENV); }',
    'const KEY=Progress.KEY, DATA_SCHEMA_VERSION=Progress.SCHEMA_VERSION, SCHEMA_KEYS=Progress.SCHEMA_KEYS, NEWER_DATA_NOTE=Progress.NEWER_NOTE;',
    'const boot=load();',
    'const S=Progress.state(boot);',
  ];
  const missing = lines.filter(l => !once(l));
  ok('each old name is one line into the module, written once', missing.length === 0, missing.join(' | ') || 'all');
  const at = t => code.indexOf(t);
  /* The load writes a store long before the boot reads the record (the AI settings' repair calls saveJSON()), and a hoisted
     function is no help when what it calls is a module and a const further down. So the slot, the names and PROGRESS_ENV stand
     above every statement at the top of the script that calls saveJSON, save or load as it runs (an arrow in an ENV runs later),
     and S is built only once ProgressData, which it asks, is in the page. */
  const rows = code.split('\n'); let p0 = 0; const loadCalls = [];
  for (const l of rows) {
    if (/^(?!function |async function |\s)/.test(l) && /(^|[^\w.$])(saveJSON|save|load)\(/.test(l) && !/=>[^;]*\b(saveJSON|save|load)\(/.test(l)) loadCalls.push([p0, l.slice(0, 60)]);
    p0 += l.length + 1;
  }
  const env = at('const PROGRESS_ENV='), slot = at('@@SLOT[src:src/core/progress.js]@@');
  const above = loadCalls.filter(([q]) => q < env);
  ok('the module, its names and PROGRESS_ENV stand above every statement that writes or reads the record as the script loads',
     code.split('@@SLOT[src:src/core/progress.js]@@').length === 2 && slot > at('@@SLOT[src:src/core/store.js]@@') && slot < at('const KEY=Progress.KEY')
     && at('const KEY=Progress.KEY') < env && loadCalls.length >= 2 && above.length === 0,
     above.length ? 'below them: ' + above.map(x => x[1]).join(' | ') : loadCalls.length + ' such statements, all below');
  const order = ['@@SLOT[src:src/core/progressdata.js]@@', 'const boot=load();', 'const S=Progress.state(boot);', 'S.mock=mockLoad();'];
  const pos = order.map(at);
  ok('S is built after ProgressData is in the page, and before the first statement that reads it as the script loads',
     pos.every((q, i) => q >= 0 && (i === 0 || q > pos[i - 1])), show(order.map((t, i) => t.slice(0, 20) + '@' + pos[i])));
  /* PROGRESS_ENV, its keys: each a function or an accessor, so the page's names are read when they are asked for. */
  const envText = (code.match(/const PROGRESS_ENV=\{([\s\S]*?)\};\n/) || [])[1] || '';
  const parts = []; { let depth = 0, cur = ''; for (const ch of envText) { if ('({['.includes(ch)) depth++; if (')}]'.includes(ch)) depth--; if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) parts.push(cur.trim()); }
  const bad = parts.filter(p => !/^(get|set) \w+\(\w*\)\{/.test(p) && !/^\w+:(\(\w*(,\w+)*\)|\w+)=>/.test(p));
  const names = [...new Set(parts.map(p => (p.match(/^(?:(?:get|set) )?(\w+)/) || [])[1]))].sort();
  ok('every PROGRESS_ENV key is a function or a getter and setter, never a value', parts.length > 0 && bad.length === 0, bad.join(' | ') || parts.length + ' keys');
  ok('and it names every key the module reads', show(names) === show(['applyTheme', 'foreign', 'halted', 'later', 'noted', 'seen', 'storage', 'store', 'themeRenderers', 'toast', 'version', 'warn', 'warned']), show(names));
  const mod = blankComments(read('src/core/progress.js'));
  const used = [...new Set([...mod.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  ok('and the module reads no key the page does not hand it', used.every(k => names.includes(k)), show(used));
  ok('the page\'s functions are reached by their page names, so a swap of one reaches the module',
     /toast:m=>toast\(m\)/.test(envText) && /warn:\(\)=>warnStorage\(\)/.test(envText) && /applyTheme:\(\)=>applyTheme\(\)/.test(envText) && /themeRenderers:\(\)=>notifyThemeRenderers\(\)/.test(envText));
  /* S is the page's const and nothing assigns it: two objects, one drawn and one saved, cannot happen quietly. */
  const assigns = [...code.matchAll(/(^|[^\w$.])S\s*=(?![=>])/g)].map(m => code.slice(Math.max(0, m.index - 20), m.index + 25).replace(/\n/g, ' '));
  ok('S is a const, and nothing else in the page assigns it', /\nconst S=Progress\.state\(boot\);/.test(code) && !/\blet S\b|\bvar S\b/.test(code) && assigns.length === 1, show(assigns));
  /* takeShared is src/app/shared.js's since E1 part 7f: it reaches adoptProgress through SHARED_ENV, an arrow into the page's name. */
  const shared = blankComments(read('src/app/shared.js'));
  ok('takeShared still takes a record through the page\'s adoptProgress', /function takeShared\(k,text\)\{ return Shared\.take\(k,text,SHARED_ENV\); \}/.test(code)
     && /adoptProgress:t=>adoptProgress\(t\)/.test(code) && /function take\(k,text,env\)\{[\s\S]*?if\(env\.adoptProgress\(text\)\)\{ env\.SEEN\[k\]=text;/.test(shared));
  ok('and the old bodies are not left in the page', !/localStorage\.setItem\(KEY,/.test(code) && !/function save\(\)\{if\(/.test(code)
     && !/const DATA_SCHEMA_VERSION=1/.test(code) && !/Store\.set\(k,v\)/.test(code) && !/let S=\{/.test(code));
}

head('a record another window may write, read at launch; and storage that failed, said once (moved from the page, E1 part 7e)');
{
  const seen = Object.create(null);
  const store = { 'a': '{"x":1}', 'b': 'not json', 'n': 'null' };
  const env = { storage: () => ({ getItem: k => (k in store ? store[k] : null) }), seen: () => seen };
  const rs = k => { try { return P.readSeen(k, 'D', env); } catch (err) { return 'THREW ' + err.message; } };
  const got = [rs('a'), rs('b'), rs('n'), rs('m')];
  ok('readSeen parses what was read, and hands back the default for nothing, null or text that does not parse', show(got) === show([{ x: 1 }, 'D', 'D', 'D']), show(got));
  ok('and keeps the very text read in seen, null where there was none', show([seen.a, seen.b, seen.n, seen.m]) === show(['{"x":1}', 'not json', 'null', null]), show([seen.a, seen.b, seen.m]));
  const throwing = { storage: () => ({ getItem: () => { throw new Error('blocked'); } }), seen: () => seen };
  ok('storage that throws reads as nothing: the default, and null seen', show(P.readSeen('t', 'D', throwing)) === show('D') && seen.t === null, String(seen.t));
  const toasts = []; const w = { warned: false, toast: m => toasts.push(m) };
  P.warn(w); P.warn(w);
  ok('warn says once that storage is full or unavailable, and marks it said', toasts.length === 1 && /Device storage is full or unavailable/.test(toasts[0]) && w.warned === true, show(toasts));
  w.warned = false; P.warn(w);
  ok('and says it again once the page has cleared the mark, as the suites do from inside it', toasts.length === 2, String(toasts.length));
  const code = blankComments(read('app/systole.html'));
  const LINES = ['function loadSeen(k,d){ return Progress.readSeen(k,d,PROGRESS_ENV); }', 'function warnStorage(){ Progress.warn(PROGRESS_ENV); }'];
  ok('the page keeps loadSeen() and warnStorage() as one line each, and storageWarned, which browser suites reset', LINES.every(l => code.split(l).length === 2) && /\nlet storageWarned=false;/.test(code), LINES.map(l => code.split(l).length - 1).join(' '));
  const envText = (code.match(/const PROGRESS_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const pc = {}; vm.createContext(pc);
  const ran = (() => { try { vm.runInContext("var storageWarned=false, SEEN={}, localStorage='LS', Store='ST';\n" + envText.replace(/^const /, 'var ') + "\nvar a=PROGRESS_ENV.warned; PROGRESS_ENV.warned=true; [a, storageWarned, PROGRESS_ENV.seen()===SEEN, PROGRESS_ENV.storage()];", pc);
    return show(vm.runInContext("[a, storageWarned, PROGRESS_ENV.seen()===SEEN, PROGRESS_ENV.storage()]", pc)); } catch (err) { return 'THREW ' + err.message; } })();
  ok('PROGRESS_ENV, read from the page and run, reads and writes the page\'s storageWarned, and hands its SEEN and localStorage', ran === show([false, true, true, 'LS']), ran);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
