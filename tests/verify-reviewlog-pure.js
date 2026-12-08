#!/usr/bin/env node
/*
 * One row of the review log — src/core/reviewlog.js.
 *
 *   node tests/verify-reviewlog-pure.js
 *
 * Pure Node, over an invented question and cards, loaded beside the real FSRS as the page loads it. Each expected row
 * is written out here from the rule it checks.
 *
 * What is measured, rather than assumed:
 *   - a row holds the time, the question and its chapter, the grade, ok as 1 or 0, and the mode as given;
 *   - ms and cf are the caller's when it gives them, even null, and otherwise the page's: the answer's time, and the
 *     confidence marked on screen, null where none is;
 *   - pick is the option chosen, a whole number from 0, and null for anything else (null is not option A);
 *   - d and s are the card's difficulty and stability to two places, null where the card has none or there is no card;
 *     ivl and reps are 0 with no card;
 *   - el counts calendar days from the card's last review to today, across a day the clocks change, and is null for a
 *     card never seen;
 *   - append adds the row and drops the oldest past the cap, in place;
 *   - log(), saveSoon() and flush(), moved from the page in E1 part 7e: the row written from the answer on screen and kept
 *     within the cap, a row that cannot be written throwing nothing, one save a moment after the last row, a flush that
 *     writes only what waits; the page's three names one line each over LOG_ENV, read from the page and run, and no row
 *     or save state of the page's own.
 *
 * Run it in a zone whose clocks change (CI's logic job runs it again under TZ=America/New_York): one card below was last
 * seen before 8 March 2026, when New York's clocks went forward.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = {}; vm.createContext(ctx);
for (const m of ['fsrs', 'reviewlog']) vm.runInContext(read('src/core/' + m + '.js'), ctx);
const L = ctx.ReviewLog;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const safely = fn => { try { return fn(); } catch (e) { return 'THREW ' + e.message; } };
process.on('exit', () => { if (passed + failed === 0) { console.log('no checks ran'); process.exitCode = 1; } });

const Q = { id: 'VAL_7', ch: 'Valves' };
const NOW = 1772000000000, TODAY = '2026-03-10';
const CARD = { difficulty: 5.4321, stability: 12.3456, ivl: 9, reps: 4, last: '2026-03-07' };
const at = over => Object.assign({ card: CARD, now: NOW, today: TODAY, ms: 4200, cf: 2 }, over || {});
const row = (extra, over, grade = 3, okv = true, mode = 'practice') => safely(() => L.row(Q, grade, okv, mode, extra, at(over)));

head('what a row holds');
{
  const r = row();
  ok('every field, in its order', J(Object.keys(r)) === J(['t', 'q', 'ch', 'g', 'ok', 'm', 'ms', 'cf', 'why', 'pick', 'd', 's', 'ivl', 'reps', 'el']), J(Object.keys(r)));
  ok('the time, the question and its chapter, the grade, the mode as given', r.t === NOW && r.q === 'VAL_7' && r.ch === 'Valves' && r.g === 3 && r.m === 'practice', J(r));
  ok('ok is 1 or 0, whatever it was given as', r.ok === 1 && row(undefined, undefined, 1, false).ok === 0 && row(undefined, undefined, 1, '').ok === 0 && row(undefined, undefined, 1, 'yes').ok === 1);
  ok('why starts null: a miss reason is added to the row later', r.why === null);
}

head('the answer\'s time and its confidence');
{
  ok('with no word from the caller, the page\'s: the answer\'s time and the confidence on screen', row().ms === 4200 && row().cf === 2);
  ok('the caller\'s when it gives them, even a null', row({ ms: 900, cf: 0 }).ms === 900 && row({ ms: 900, cf: 0 }).cf === 0 && row({ ms: null }).ms === null && row({ cf: null }).cf === null);
  ok('no confidence marked is null, not 0', row(undefined, { cf: undefined }).cf === null && row(undefined, { cf: null }).cf === null && row(undefined, { cf: 0 }).cf === 0);
}

head('the option chosen');
{
  ok('a whole number from 0 is the option', row({ pick: 0 }).pick === 0 && row({ pick: 3 }).pick === 3);
  ok('anything else is null, which is not option A', [undefined, null, -1, 1.5, '2', NaN].every(p => row({ pick: p }).pick === null) && row().pick === null,
     J([undefined, null, -1, 1.5, '2', NaN].map(p => row({ pick: p }).pick)));
}

head('the card');
{
  const r = row();
  ok('difficulty and stability to two places, and the interval and reviews as they are', r.d === 5.43 && r.s === 12.35 && r.ivl === 9 && r.reps === 4, J([r.d, r.s, r.ivl, r.reps]));
  const old = row(undefined, { card: { ivl: 3, reps: 2, last: '2026-03-09' } });
  ok('a card from before FSRS has no difficulty or stability: null, not 0', old.d === null && old.s === null && old.ivl === 3 && old.reps === 2, J([old.d, old.s]));
  const none = row(undefined, { card: undefined });
  ok('no card: d, s and el null, ivl and reps 0', none.d === null && none.s === null && none.el === null && none.ivl === 0 && none.reps === 0, J(none));
}

head('days since the card was last seen, on the calendar');
{
  /* Last seen the 7th, today the 10th: three days, though in New York only 71 hours pass, the clocks having gone forward on the 8th. */
  ok('from its last review to today, by the calendar, across the day the clocks change', row().el === 3, String(row().el));
  ok('seen today is 0, yesterday 1', row(undefined, { card: Object.assign({}, CARD, { last: TODAY }) }).el === 0 && row(undefined, { card: Object.assign({}, CARD, { last: '2026-03-09' }) }).el === 1);
  ok('a card never seen has none', row(undefined, { card: Object.assign({}, CARD, { last: undefined }) }).el === null);
}

head('appending, under a cap');
{
  const log = [{ n: 1 }, { n: 2 }, { n: 3 }];
  const back = safely(() => L.append(log, { n: 4 }, 3));
  ok('the row added and the oldest dropped past the cap, in the same array', back === log && J(log) === J([{ n: 2 }, { n: 3 }, { n: 4 }]), J(log));
  const roomy = [{ n: 1 }];
  L.append(roomy, { n: 2 }, 5);
  ok('under the cap, nothing is dropped', J(roomy) === J([{ n: 1 }, { n: 2 }]));
}

head('writing a row for an answer, and saving the log (moved from the page, E1 part 7e)');
{
  /* Timers held by hand; the clock as the row's own tests hold it. */
  const c = {}; vm.createContext(c);
  c.timers = []; c.setTimeout = (f, ms) => { c.timers.push({ f, ms, live: true }); return c.timers.length; }; c.clearTimeout = id => { if (c.timers[id - 1]) c.timers[id - 1].live = false; };
  for (const m of ['fsrs', 'reviewlog']) vm.runInContext(read('src/core/' + m + '.js'), c);
  const R = c.ReviewLog;
  const live = () => c.timers.filter(x => x.live);
  const run = x => { x.live = false; x.f(); };
  const saves = [], LOG = [], calls = [];
  const S = { answers: [{ cf: 2 }], qIdx: 0, srs: { q1: { reps: 1, last: '2026-11-10', difficulty: 5, stability: 3, due: '2026-11-15' } } };
  const env = { saveJSON: (k, v) => saves.push(k + ' ' + v.length), key: () => 'LK', log: () => LOG, cap: () => 2, S: () => S, today: () => '2026-11-16', answerMs: () => 4321,
    saveSoon: () => { calls.push('saveSoon'); R.saveSoon(env); } };
  R.log({ id: 'q1', ch: 'Rhythm' }, null, true, 'practice', undefined, env);
  const row = LOG[0] || {};
  ok('log() writes the row: the card, today, the answer\'s time and the confidence marked on screen, then asks for a save', LOG.length === 1 && row.q === 'q1' && row.ms === 4321 && row.cf === 2 && row.el === 6 && J(calls) === J(['saveSoon']),
     J({ q: row.q, ms: row.ms, cf: row.cf, el: row.el, calls }));
  R.log({ id: 'q2' }, null, false, 'practice', undefined, env); R.log({ id: 'q3' }, null, false, 'practice', undefined, env);
  ok('it keeps the log within the cap, dropping the oldest, in the same list', LOG.length === 2 && LOG[0].q === 'q2' && LOG[1].q === 'q3', J(LOG.map(x => x.q)));
  const bad = { ...env, S: () => { throw new Error('no state'); } };
  let thrown = null; try { R.log({ id: 'q4' }, null, true, 'practice', undefined, bad); } catch (err) { thrown = err.message; }
  ok('a row that cannot be written throws nothing at the answer', thrown === null, String(thrown));
  ok('the saves asked for are one timer, of a second and a half, and nothing written yet', live().length === 1 && live()[0].ms === 1500 && saves.length === 0, J(live().map(x => x.ms)));
  run(live()[0]);
  ok('when it runs the log is written once, under its key', J(saves) === J(['LK 2']) && live().length === 0, J(saves));
  saves.length = 0; R.flush(env);
  ok('a flush with nothing new writes nothing', saves.length === 0, J(saves));
  R.saveSoon(env); R.flush(env);
  ok('a flush with a save waiting clears the timer and writes at once', J(saves) === J(['LK 2']) && live().length === 0, J(saves) + ' ' + live().length);
  saves.length = 0; c.timers.length = 0; R.saveSoon(env); R.saveSoon(env);
  ok('a save asked while one waits sets no second timer, and the one writes once', c.timers.length === 1 && (run(c.timers[0]), J(saves) === J(['LK 2'])), c.timers.length + ' ' + J(saves));

  const page = blankComments(read('app/systole.html'));
  const LINES = ['function saveLogSoon(){ ReviewLog.saveSoon(LOG_ENV); }', 'function flushLog(){ ReviewLog.flush(LOG_ENV); }',
    'function logReview(q,grade,ok,mode,extra){ ReviewLog.log(q,grade,ok,mode,extra,LOG_ENV); }'];
  ok('the page keeps saveLogSoon(), flushLog() and logReview() as one line each, declared once', LINES.every(l => page.split(l).length === 2) && ['saveLogSoon', 'flushLog', 'logReview'].every(n => page.split('function ' + n + '(').length === 2), LINES.map(l => page.split(l).length - 1).join(' '));
  const OWN = /\bLOG\.push\(|\bLOG\[[^\]]*\]\.\w+\s*=|ReviewLog\.row\(|ReviewLog\.append\(|\blogDirty\b|\blogTimer\b/;
  ok('and writes no row itself, nor keeps whether a save waits', !OWN.test(page), (page.match(OWN) || [''])[0]);
  const envText = (page.match(/const LOG_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const pc = { calls: [] }; vm.createContext(pc);
  const ran = (() => { try { vm.runInContext("var LOG_KEY='LK', LOG=['l'], LOG_CAP=20000, S={s:1};\nfunction saveJSON(k,v){ calls.push('saveJSON '+k); return 'W'; }\nfunction todayISO(){ return 'T'; }\nfunction answerMs(){ return 7; }\nfunction saveLogSoon(){ calls.push('saveLogSoon'); }\n" + envText.replace(/^const /, 'var '), pc);
    const E = pc.LOG_ENV; return J([E.saveJSON('k', 1), E.key(), E.log(), E.cap(), E.S(), E.today(), E.answerMs(), E.saveSoon(), pc.calls]); } catch (err) { return 'THREW ' + err.message; } })();
  ok('LOG_ENV, read from the page and run, reaches the page\'s saveJSON, LOG_KEY, LOG, LOG_CAP, S, todayISO, answerMs and saveLogSoon', ran === J(['W', 'LK', ['l'], 20000, { s: 1 }, 'T', 7, null, ['saveJSON k', 'saveLogSoon']]), ran);
  const MOD = read('src/core/reviewlog.js');
  const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...envText.matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]).sort();
  ok('every part the module asks of env, LOG_ENV gives, and nothing more', asked.length > 0 && J(asked) === J(given), J(asked) + ' / ' + J(given));
  const slot = page.indexOf('@@SLOT[src:src/core/reviewlog.js]@@');
  ok('the module is written into the page once', slot >= 0 && page.indexOf('@@SLOT[src:src/core/reviewlog.js]@@', slot + 1) < 0, slot < 0 ? 'no slot' : 'slot at ' + slot);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
