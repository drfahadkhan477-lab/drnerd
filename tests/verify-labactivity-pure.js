#!/usr/bin/env node
/*
 * What was last done in the Labs — src/core/labactivity.js, at the foot of the Labs page.
 *
 *   node tests/verify-labactivity-pure.js
 *
 * Pure Node. The Practice Lab's record, the mock block's entry and the heart's card are each written here by the module that
 * writes them in the app, so a field renamed there fails here.
 */
'use strict';
const { LabActivity } = require('../src/core/labactivity.js');
const { LabProgress } = require('../src/lab/progress.js');
const { MockExam } = require('../src/core/mockexam.js');
const { FSRS } = require('../src/core/fsrs.js');
let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => { cond ? passed++ : failed++; console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : '')); };
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify, T = '2027-03-16', day = n => FSRS.addDays(T, -n);
const at = (iso, h) => { const d = FSRS.isoToLocalDate(iso); d.setHours(h || 12); return d.getTime(); };
const list = o => { try { return LabActivity.list(Object.assign({ lab: null, mocks: [], hearts: {}, today: T, n: 3 }, o)); } catch (err) { return [{ go: 'THREW ' + err.message }]; } };
const says = rows => rows.map(r => [r.go, r.what, r.did, r.when].join(' | '));

/* The three records, as the app writes them. */
let lab = LabProgress.empty();
[true, true, false].forEach((correct, i) => { lab = LabProgress.record(lab, { id: 'x' + i, correct, today: day(0) }); });
lab = LabProgress.record(lab, { id: 'y', correct: true, today: day(9) });
const kept = {}; LabProgress.save({ setItem: (k, v) => { kept[k] = v; } }, lab);
const block = (d, correct, n, chapter) => MockExam.summary({ n, answered: n, correct, usedMs: 60000, limitMs: null, byCh: [{ ch: 'Valves', n, correct }] }, { chapter }, at(d, 9));
const heart = last => ({ last });

head('a line for each thing done');
{
  const all = list({ lab: kept[LabProgress.KEY], mocks: [block(day(3), 7, 10, 'Valves')], hearts: { a: heart(day(1)), b: heart(day(1)), c: heart(day(6)) }, n: 9 });
  ok('the Practice Lab by the day, a mock block with its chapter, and the hearts last reviewed, newest day first',
     J(says(all)) === J(['goPractice | Practice Lab | 2 of 3 right | today', 'goEcho | Echo Studio | 2 hearts reviewed | yesterday', 'goSessions | Mock block | 7 of 10 right · Valves | 3 days ago', 'goPractice | Practice Lab | 1 of 1 right | 7 March']), J(says(all)));
  const S = { mocks: [block(day(2), 7, 10), block(day(2), 6, 10), block(day(1), 5, 10)], hearts: { a: heart(day(5)) } }, before = J(S);
  const got = LabActivity.recent(S, T, () => ({ getItem: k => (k in kept ? kept[k] : null) })), shut = LabActivity.recent(S, T, () => { throw new Error('refused'); });
  ok('for the page: the three latest, the Practice Lab\'s from the name it keeps its record under, and the state left as it was', J(got.map(r => r.did)) === J(['2 of 3 right', '5 of 10 right', '6 of 10 right']) && J(S) === before, J(got.map(r => r.did)));
  ok('and with storage refused, the rest still', J(shut.map(r => r.did)) === J(['5 of 10 right', '6 of 10 right', '7 of 10 right']), J(shut.map(r => r.did)));
  ok('a block of every chapter names none, and one heart is one', J(says(list({ mocks: [block(day(0), 1, 2, null)], hearts: { a: heart(day(0)) } }))) === J(['goSessions | Mock block | 1 of 2 right | today', 'goEcho | Echo Studio | 1 heart reviewed | today']), J(says(list({ mocks: [block(day(0), 1, 2, null)], hearts: { a: heart(day(0)) } }))));
  const four = [4, 3, 2, 1].map(n => block(day(n), n, 10, null));
  ok('no more than asked for, the latest kept, and two blocks of one day the later first', J(list({ mocks: four }).map(r => r.did)) === J(['1 of 10 right', '2 of 10 right', '3 of 10 right']) && J(list({ mocks: [block(day(1), 5, 10), block(day(1), 6, 10)] }).map(r => r.did)) === J(['6 of 10 right', '5 of 10 right']), J(list({ mocks: four }).map(r => r.did)));
}

head('when it was, by the calendar');
{
  const w = d => (list({ hearts: { a: heart(d) } })[0] || {}).when;
  ok('today, yesterday, days up to six, then the date, with its year when it is another', J([day(0), day(1), day(6), day(7), '2026-12-30'].map(w)) === J(['today', 'yesterday', '6 days ago', '9 March', '30 December 2026']), J([day(0), day(1), day(6), day(7), '2026-12-30'].map(w)));
  /* 14 March 2027 is the day the clocks go forward in New York; CI runs this there too. */
  const late = MockExam.summary({ n: 2, answered: 2, correct: 1, usedMs: 1, limitMs: null, byCh: [] }, {}, at('2027-03-15', 23));
  ok('a block handed in late last evening is yesterday\'s, wherever the clock is', list({ mocks: [late] })[0].when === 'yesterday', list({ mocks: [late] })[0].when);
}

head('what it leaves out');
{
  ok('with nothing done there is nothing', list({}).length === 0 && list({ lab: '', mocks: undefined, hearts: undefined }).length === 0);
  ok('a record that is not ours or was cut short says nothing, and throws nothing', ['{"days":', 'null', '[]', '7', '{"days":{"2027-03-16":{"n":2,"c":5},"nonsense":{"n":1,"c":1}}}'].every(t => list({ lab: t }).length === 0), J(['{"days":', 'null', '[]', '7'].map(t => list({ lab: t }))));
  const ahead = [block(day(2), 4, 10), ...[1, 2, 3].map(n => block(FSRS.addDays(T, n), n, 10))];
  ok('and blocks dated ahead by a wrong clock do not push out the ones before them', J(list({ mocks: ahead }).map(r => r.did)) === J(['4 of 10 right']), J(list({ mocks: ahead }).map(r => r.did)));
  ok('nor does a day that has not come, nor a heart never asked', list({ hearts: { a: heart(FSRS.addDays(T, 2)), b: {}, c: null }, mocks: [block(FSRS.addDays(T, 3), 1, 2)], lab: J({ days: { [FSRS.addDays(T, 1)]: { n: 1, c: 1 } } }) }).length === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
