#!/usr/bin/env node
/*
 * The numbers the Progress, Study and Brain screens lead with — src/core/progressstats.js.
 *
 *   node tests/verify-progressstats-pure.js
 *
 * Pure Node, over an invented bank, loaded beside the real FSRS as the page loads it. Every expected value is worked
 * out here: FSRS's recall for a card reviewed today is 1, for one never reviewed since the scheduler is its reviews
 * over three, and so on, so the module's arithmetic is checked against this file's, never against itself.
 *
 * What is measured, rather than assumed:
 *   - a chapter's mastery: a card FSRS scheduled counts its chance of recall today, a card from before FSRS its
 *     reviews over three (at most 1), a question only practised 0.22 for each right answer (at most 0.45), an
 *     untouched one 0, a chapter with no questions 0;
 *   - one question's recall is the same share, and null for an untouched one, which is not a zero;
 *   - the Brain page's neurons: a chapter's questions in order, in at most `per` sections of equal size, each the
 *     mean recall of its touched questions as a whole percent, solid from 85, fading from 60, weak below, new when
 *     none is touched, and a chapter with no questions none;
 *   - retention is the mean recall of the scheduled cards last seen before today as a whole percent, null with none, and
 *     says how many were seen today and are left out;
 *   - the forecast is seven days from today, each with the cards due that day, across a month's end and the day the
 *     clocks change;
 *   - started counts this bank's questions with a card or a practice record, and not another bank's, nor a name an
 *     object inherits;
 *   - recent is the week's answers over seven, today included, by the calendar across the day the clocks change;
 *   - last30 is the thirty days ending today, oldest first, a day with nothing at 0;
 *   - nothing given is changed;
 *   - the page's helpers call into this, and the module is written into the page after FSRS and above
 *     them.
 *
 * Run it in a zone whose clocks change (CI's logic job runs it again under TZ=America/New_York): the forecast and a
 * thirty days below cross 8 March 2026, when New York's do.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = {}; vm.createContext(ctx);
for (const m of ['fsrs', 'progressstats']) vm.runInContext(read('src/core/' + m + '.js'), ctx);
const P = ctx.ProgressStats, F = ctx.FSRS;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const near = (a, b) => Math.abs(a - b) < 1e-9;
const safely = fn => { try { return fn(); } catch (e) { return 'THREW ' + e.message; } };

const TODAY = '2026-03-05';
const POOL = [{ id: 'a1', ch: 'Valves' }, { id: 'a2', ch: 'Valves' }, { id: 'a3', ch: 'Valves' }, { id: 'a4', ch: 'Valves' }, { id: 'b1', ch: 'Rhythm' }];
const SRS = {
  a1: { stability: 1e9, difficulty: 5, last: TODAY, due: '2026-03-09', reps: 3 },     // reviewed today: recall 1
  a2: { reps: 1, due: '2026-03-05' },                                                 // from before FSRS: 1/3
  b1: { stability: 1e9, difficulty: 5, last: TODAY, due: '2026-03-06', reps: 2 },
  zz: { stability: 1e9, difficulty: 5, last: TODAY, due: '2026-03-09', reps: 1 },     // another bank's question
};
const PRACTICE = { a3: { c: 1, n: 2 }, a4: { c: 5, n: 5 } };                          // 0.22, and 1.1 capped at 0.45
/* Taken before anything is asked, so a change made by any call below is seen. */
const BEFORE = JSON.stringify([POOL, SRS, PRACTICE]);

head('a chapter\'s mastery');
{
  /* Valves: a1 1, a2 1/3, a3 0.22, a4 0.45, over four. */
  const want = (1 + 1 / 3 + 0.22 + 0.45) / 4;
  const m = safely(() => P.mastery(POOL, SRS, PRACTICE, 'Valves', TODAY));
  ok('the mean of each question\'s share: FSRS\'s recall, a third per old review, 0.22 per right answer capped at 0.45', near(m, want), m + ' against ' + want);
  ok('a card FSRS has scheduled counts its chance of recall, which falls as days pass', near(F.retrievability(1e9, 0), 1)
     && safely(() => P.mastery([{ id: 'x', ch: 'C' }], { x: { stability: 2, difficulty: 5, last: '2026-02-01', reps: 1 } }, {}, 'C', TODAY)) < 0.5);
  ok('an old card with many reviews counts at most 1', safely(() => P.mastery([{ id: 'x', ch: 'C' }], { x: { reps: 9 } }, {}, 'C', TODAY)) === 1);
  ok('a chapter with no questions is 0', safely(() => P.mastery(POOL, SRS, PRACTICE, 'Nothing', TODAY)) === 0);
  ok('a chapter none of whose questions is touched is 0', safely(() => P.mastery([{ id: 'u', ch: 'C' }], {}, {}, 'C', TODAY)) === 0);
}

head('one question\'s recall');
{
  ok('a card FSRS scheduled today is 1, an old card its reviews over three, a practised question 0.22 a right answer to 0.45',
     near(safely(() => P.recall(SRS.a1, undefined, TODAY)), 1) && near(safely(() => P.recall(SRS.a2, undefined, TODAY)), 1 / 3)
     && near(safely(() => P.recall(undefined, PRACTICE.a3, TODAY)), 0.22) && near(safely(() => P.recall(undefined, PRACTICE.a4, TODAY)), 0.45));
  ok('a card wins over a practice record of the same question', near(safely(() => P.recall(SRS.a2, PRACTICE.a4, TODAY)), 1 / 3));
  ok('an untouched question is null, not 0', safely(() => P.recall(undefined, undefined, TODAY)) === null, String(safely(() => P.recall(undefined, undefined, TODAY))));
}

head('the Brain page\'s neurons');
{
  /* Ten questions in one chapter, four sections at most: sections of three (ceil 10/4), so 3 + 3 + 3 + 1. */
  const ten = Array.from({ length: 10 }, (_, i) => ({ id: 'q' + i, ch: 'Big' }));
  const reviewed = { stability: 1e9, difficulty: 5, last: TODAY, reps: 1 };
  const srs = { q0: reviewed, q1: reviewed, q2: reviewed, q3: { reps: 2 }, q4: { reps: 2 }, q5: { reps: 2 }, q6: { reps: 1 } };
  const u = safely(() => P.brain(ten.concat([{ id: 'x', ch: 'Other' }]), ['Big', 'Empty'], srs, { q9: { c: 9 } }, TODAY, 4));
  const big = u && u[0], s = (big && big.sections) || [];
  ok('one unit a chapter, named for it, in the chapters\' order', Array.isArray(u) && u.length === 2 && big.docId === 'Big' && big.name === 'Big' && u[1].name === 'Empty', J(u && u.map && u.map(x => x.name)));
  ok('at most per sections of equal size, in order, the last holding what is left', J(s.map(x => [x.ci, x.from, x.n])) === J([[0, 0, 3], [1, 3, 3], [2, 6, 3], [3, 9, 1]]), J(s.map(x => [x.ci, x.from, x.n])));
  ok('each titled with its chapter and its questions, counted from one', s[0] && s[0].title === 'Big · questions 1–3' && s[3].title === 'Big · questions 10–10', s[0] && s[0].title);
  /* Section 2 is q6 at 1/3 with q7 and q8 untouched: the mean of the touched, 33, not 11. */
  ok('the mean recall of the touched questions only, as a whole percent', J(s.map(x => x.recall)) === J([100, 67, 33, 45]), J(s.map(x => x.recall)));
  ok('solid from 85, fading from 60, weak below', J(s.map(x => x.state)) === J(['solid', 'fading', 'weak', 'weak']), J(s.map(x => x.state)));
  const edge = r => safely(() => P.brain([{ id: 'e', ch: 'E' }], ['E'], { e: { reps: 3 * r } }, {}, TODAY, 16)[0].sections[0].state);
  ok('85% is solid and 60% fading, each at its line, and just under each is the step below', edge(0.85) === 'solid' && edge(0.84) === 'fading' && edge(0.6) === 'fading' && edge(0.59) === 'weak',
     [edge(0.85), edge(0.84), edge(0.6), edge(0.59)].join(' '));
  const fresh = safely(() => P.brain(ten, ['Big'], {}, {}, TODAY, 4)[0].sections[0]);
  ok('a section none of whose questions is touched is new, with no recall', fresh && fresh.state === 'new' && fresh.recall === null, J(fresh));
  ok('a chapter with no questions has no neurons', u && u[1] && Array.isArray(u[1].sections) && u[1].sections.length === 0);
  ok('a chapter smaller than per is a neuron a question', safely(() => P.brain(ten.slice(0, 3), ['Big'], {}, {}, TODAY, 16)[0].sections.length) === 3);
}

head('retention over the scheduled cards');
{
  ok('the current bank’s scheduled cards supply both the mean recall and sample count', J(safely(() => P.retention(POOL, { ...SRS, a1: { ...SRS.a1, last: '2026-02-20' }, b1: { ...SRS.b1, last: '2026-02-20' }, zz: { stability: 1, last: '2026-01-01' } }, TODAY))) === J({percent: 100, count: 2, today: 0}));
  const mixed = { p: { stability: 1e9, last: '2026-02-01' }, q: { stability: 2, last: '2026-02-01' } };
  const want = Math.round((1 + F.retrievability(2, F.daysBetween('2026-02-01', TODAY))) / 2 * 100);
  ok('rounded to a whole number', safely(() => P.retention([{ id: 'p' }, { id: 'q' }], mixed, TODAY)).percent === want, safely(() => P.retention([{ id: 'p' }, { id: 'q' }], mixed, TODAY)).percent + ' against ' + want);
  ok('null where no card has been scheduled, an old card not counting', J(P.retention(POOL, { a2: { reps: 1 }, zz: SRS.zz }, TODAY)) === J({percent: null, count: 0, today: 0}));
  /* The day a card is seen the model gives it 100%, right or wrong: a first day of misses read 0% accuracy, 100% retention. */
  const two = [{ id: 'p' }, { id: 'q' }], missed = F.update(null, 1, TODAY);
  ok('a card missed today would be given 100% (precondition)', F.retrievability(missed.stability, 0) === 1);
  ok('cards all seen today are no estimate, and are counted', J(P.retention(two, { p: missed, q: missed }, TODAY)) === J({ percent: null, count: 0, today: 2 }), J(P.retention(two, { p: missed, q: missed }, TODAY)));
  /* A restored card may have no date (progressdata.js takes last: null): not known is not today (review of #882). */
  const undated = safely(() => P.retention([{ id: 'p' }, { id: 'q' }, { id: 'r' }], { p: { stability: 5, last: null }, q: { stability: 5 }, r: { stability: 5, last: 'soon' } }, TODAY));
  ok('a card with no date it was seen is neither estimated nor said to have been seen today', J(undated) === J({ percent: null, count: 0, today: 0 }), J(undated));
  const faded = Math.round(F.retrievability(2, F.daysBetween('2026-02-01', TODAY)) * 100);
  ok('one seen today does not lift the estimate of one seen before', J(P.retention(two, { p: missed, q: mixed.q }, TODAY)) === J({ percent: faded, count: 1, today: 1 }) && faded < 90, J(P.retention(two, { p: missed, q: mixed.q }, TODAY)));
}

head('seven days of cards coming due');
{
  const scheduled = { ...SRS, a3: { due: '2026-03-02' } };
  const fc = safely(() => P.forecast(POOL, scheduled, TODAY));
  ok('seven days for the current bank; Today includes its overdue cards and no other bank', J(fc) === J([
    { d: '2026-03-05', n: 2 }, { d: '2026-03-06', n: 1 }, { d: '2026-03-07', n: 0 }, { d: '2026-03-08', n: 0 }, { d: '2026-03-09', n: 1 }, { d: '2026-03-10', n: 0 }, { d: '2026-03-11', n: 0 }]), J(fc));
  ok('across a month\'s end, by the calendar', J(safely(() => P.forecast([], {}, '2026-02-26')).map(x => x.d)) === J(['2026-02-26', '2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04']));
}

head('questions started in this bank');
{
  ok('a card or a practice record makes a question started; another bank\'s is not counted', safely(() => P.started(POOL, SRS, PRACTICE)) === 5);
  ok('nor is a name every object inherits', safely(() => P.started([{ id: 'constructor', ch: 'C' }, { id: 'toString', ch: 'C' }], {}, {})) === 0);
  ok('none started is 0', safely(() => P.started(POOL, {}, {})) === 0);
}

head('the last thirty days');
{
  const days = safely(() => P.last30({ '2026-03-05': { a: 4, c: 3 }, '2026-02-04': { a: 9, c: 9 }, '2026-02-03': { a: 1, c: 1 } }, TODAY));
  ok('thirty days ending today, oldest first', Array.isArray(days) && days.length === 30 && days[0].d === '2026-02-04' && days[29].d === '2026-03-05', Array.isArray(days) ? days[0].d + ' … ' + days[29].d : String(days));
  ok('each day\'s answered and right, 0 for a day with nothing, a day before the thirty left out', days[29].a === 4 && days[29].c === 3 && days[0].a === 9 && days[1].a === 0 && days[1].c === 0
     && !days.some(x => x.d === '2026-02-03'));
  /* Thirty days ending 20 March step back across 8 March, the day New York's clocks go forward: counted in
     milliseconds from a local midnight, one day comes out twice and one is lost. */
  const across = safely(() => P.last30({}, '2026-03-20')).map(x => x.d);
  const steps = across.slice(1).every((d, i) => F.daysBetween(across[i], d) === 1);
  ok('thirty different days, each the day after the one before, across the day the clocks change', across.length === 30 && new Set(across).size === 30 && steps && across[0] === '2026-02-19' && across[29] === '2026-03-20',
     across.slice(15, 19).join(' '));
}

head('questions a day this week');
{
  /* 12 today, 9 six days ago (the seventh day of the week back), 50 seven days ago (outside it), and a day with an
     entry of 0 answered: (12 + 9) / 7 = 3. */
  const daily = { '2026-03-05': { a: 12, c: 9 }, '2026-02-27': { a: 9, c: 1 }, '2026-02-26': { a: 50, c: 50 }, '2026-03-02': { a: 0, c: 0 } };
  ok('the answers of the last seven days, today included, over seven', safely(() => P.recent(daily, TODAY)) === 3, String(safely(() => P.recent(daily, TODAY))));
  ok('a week with nothing is 0', safely(() => P.recent({}, TODAY)) === 0);
  /* The seven days ending 10 March take in 8 March, the day New York's clocks go forward: counted in milliseconds
     from a local midnight, one day is skipped and the day before the week is taken instead. Each day answers its own
     day of the month, so a day skipped, doubled or added shows: 4 + 5 + … + 10 = 49, over seven. */
  const week = {}; for (let d = 3; d <= 10; d++) week['2026-03-' + String(d).padStart(2, '0')] = { a: d, c: 0 };
  ok('seven calendar days, across the day the clocks change', safely(() => P.recent(week, '2026-03-10')) === 7, String(safely(() => P.recent(week, '2026-03-10'))));
}

head('nothing given is changed');
{
  P.mastery(POOL, SRS, PRACTICE, 'Valves', TODAY); P.brain(POOL, ['Valves', 'Rhythm'], SRS, PRACTICE, TODAY, 2); P.recall(SRS.a1, PRACTICE.a3, TODAY); P.retention(POOL, SRS, TODAY); P.forecast(POOL, SRS, TODAY); P.started(POOL, SRS, PRACTICE); P.last30({}, TODAY);
  ok('the bank, the cards and the practice record are as they were before anything here was asked', J([POOL, SRS, PRACTICE]) === BEFORE);
}

head('the page\'s calls into this');
{
  /* Read with its comments blanked: the shell explains itself, and quotes what is looked for. */
  const page = blankComments(read('app/systole.html'));
  const once = text => page.split(text).length - 1 === 1;
  const lines = [
    'function masteryFor(ch){ return ProgressStats.mastery(POOL,S.srs,S.practice,ch,todayISO()); }',
    'function retentionSummary(){ return ProgressStats.retention(POOL,S.srs,todayISO()); }',
    'function startedCount(){ return ProgressStats.started(POOL,S.srs,S.practice); }',
    'function recentPerDay(){ return ProgressStats.recent(S.daily,todayISO()); }',
    'function qRecall(q){ return ProgressStats.recall(S.srs[q.id],S.practice[q.id],todayISO()); }',
  ];
  const missing = lines.filter(l => !once(l));
  ok('each old name is one line handing over the bank, the record and today', missing.length === 0, missing.join(' | ') || 'all five');
  /* forecast7() and last30() are the Progress screen's own (docs/ROADMAP.md, E1 part 5c): one line each into StatsScreen,
     which hands this module the same bank, record and today through STATS_ENV (verify-statsscreen-pure holds that). */
  const viaStats = ['function forecast7(){ return StatsScreen.forecast(STATS_ENV); }', 'function last30(){ return StatsScreen.last30(STATS_ENV); }'];
  const envText = name => { const a = page.indexOf('const ' + name + '={'); return a < 0 ? '' : page.slice(a, page.indexOf('};', a)); };
  ok('forecast7() and last30() are one line each into the Progress screen\'s module, and STATS_ENV lends it this module',
     viaStats.every(once) && envText('STATS_ENV').split('progressStats:()=>ProgressStats').length === 2, viaStats.filter(l => !once(l)).join(' | ') || 'both');
  /* brainUnits() is the Brain page's own since E1 part 5e: one line into HomeScreen, whose BRAIN_ENV lends it this module
     (verify-homescreen-pure holds the bank, the record, today and BRAIN_PER handed on). */
  /* avgRetention() is the Home screen's own since E1 part 5f: one line into HomeScreen, whose HOME_ENV lends it the
     page's retentionSummary(), the line above (verify-homescreen-pure holds the percent read from it). */
  ok('avgRetention() is one line into the Home screen\'s module, and HOME_ENV lends it the page\'s retentionSummary()',
     once('function avgRetention(){ return HomeScreen.avgRetention(HOME_ENV); }') && envText('HOME_ENV').split('retention:()=>retentionSummary(),').length === 2, envText('HOME_ENV').slice(0, 60));
  ok('brainUnits() is one line into the Home screen\'s module, and BRAIN_ENV lends it this module',
     once('function brainUnits(){ return HomeScreen.brainUnits(BRAIN_ENV); }') && envText('BRAIN_ENV').split('progressStats:()=>ProgressStats').length === 2, envText('BRAIN_ENV').slice(0, 60));
  const slot = page.indexOf('@@SLOT[src:src/core/progressstats.js]@@'), fsrs = page.indexOf('@@SLOT[src:src/core/fsrs.js]@@');
  ok('the module is written into the page once, after FSRS and above its callers', slot >= 0 && page.indexOf('@@SLOT[src:src/core/progressstats.js]@@', slot + 1) < 0 && fsrs >= 0 && fsrs < slot
     && ['function masteryFor(', 'function avgRetention(', 'function forecast7(', 'function startedCount(', 'function recentPerDay(', 'function last30(', 'function qRecall(', 'function brainUnits('].every(t => page.indexOf(t) > slot), slot < 0 ? 'no slot' : 'slot at ' + slot);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
