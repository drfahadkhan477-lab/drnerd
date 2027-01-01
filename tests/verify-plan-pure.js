#!/usr/bin/env node
/*
 * "I have 20 minutes", and "am I on track?" — src/core/studyplan.js.
 *
 *   node tests/verify-plan-pure.js
 *
 * Pure Node. The fixtures are real spaced-repetition cards made by the app's own
 * scheduler (FSRS.update), over an invented bank of invented chapters and ids, so
 * the planner is held to the shapes the app really stores, not look-alikes.
 *
 * What is measured, rather than assumed:
 *   - the plan fits the time, repeats nothing, and draws only from the pool;
 *   - due cards come first and the MOST FORGOTTEN first (not the oldest due date);
 *   - the weak-chapter share goes to chapters below the fellow's own average, and
 *     to what was missed or never seen there;
 *   - a fresh start spreads across chapters;
 *   - damaged data (a backup with fields missing) gives a plan or an honest
 *     "nothing to plan", never a throw and never NaN;
 *   - the readiness verdict follows the numbers it is given;
 *   - a chapter's 80% interval holds an invented learner's true chance on a new question about eight times in ten,
 *     because it is given first tries, and does not when it is given every answer.
 */
'use strict';
const FSRS = require('../src/core/fsrs.js').FSRS;
const SP = require('../src/core/studyplan.js').StudyPlan;
const PStats = (root => { root.FSRS = FSRS; new Function('window', require('fs').readFileSync(require('path').join(__dirname, '..', 'src/core/progressstats.js'), 'utf8'))(root); return root.ProgressStats; })({});

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const TODAY = '2026-10-10';
/* Calendar days, not 24-hour steps: where the clocks change, a day is 23 or 25 hours, and TODAY plus n times 86400000 ms lands on the
   day before once a change has been crossed (2026-10-10 plus 60 is 2026-12-08 in New York). setDate() steps the calendar. */
const day = n => { const d = FSRS.isoToLocalDate(TODAY); d.setDate(d.getDate() + n); return FSRS.localDateToISO(d); };
const CH = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'];
const pool = [];
for (const ch of CH) for (let i = 1; i <= 24; i++) pool.push({ id: `${ch.slice(0, 3).toUpperCase()}_${i}`, ch });
const byCh = ch => pool.filter(q => q.ch === ch);

/* A card reviewed `ago` days back with a given rating, as the app would have stored it. */
const card = (ago, rating) => FSRS.update(FSRS.update(null, rating || 3, day(-ago - 20)), rating || 3, day(-ago));
const ids = p => p.items.map(i => i.id);

head('the plan fits the time and repeats nothing');
{
  const srs = {};
  byCh('Alpha').slice(0, 20).forEach((q, i) => { srs[q.id] = card(30 + i, 3); });   // long overdue
  const p20 = SP.plan({ minutes: 20, pool, srs, firsts: {}, today: TODAY });
  const p45 = SP.plan({ minutes: 45, pool, srs, firsts: {}, today: TODAY });
  ok('20 minutes at 75 s a question is 16 questions', p20.budget === 16 && p20.items.length === 16, `${p20.items.length} of ${p20.budget}`);
  ok('45 minutes is a longer plan', p45.items.length === 36 && p45.items.length > p20.items.length, String(p45.items.length));
  ok('no question appears twice', new Set(ids(p45)).size === ids(p45).length);
  ok('every question is in the pool', ids(p45).every(id => pool.some(q => q.id === id)));
  const fast = SP.plan({ minutes: 20, secPerQuestion: 40, pool, srs, firsts: {}, today: TODAY });
  ok('a faster reader gets more questions in the same time', fast.items.length === 30, String(fast.items.length));
  ok('the same input gives the same plan', JSON.stringify(SP.plan({ minutes: 20, pool, srs, firsts: {}, today: TODAY })) === JSON.stringify(p20));
}

head('due cards come first, most forgotten first');
{
  const srs = {};
  const [a, b, c] = byCh('Beta');
  srs[a.id] = card(2, 3);                 // reviewed 2 days ago, due, but fresh in memory
  srs[b.id] = FSRS.update(null, 1, day(-40));   // a card the fellow lapsed on, long ago: nearly forgotten
  srs[b.id].due = day(-1);
  srs[a.id].due = day(-30);               // due much longer ago, but remembered better
  srs[c.id] = card(5, 3); srs[c.id].due = day(2);   // not due yet
  const p = SP.plan({ minutes: 20, pool, srs, firsts: {}, today: TODAY });
  const dueIds = p.items.filter(i => i.reason === 'due').map(i => i.id);
  ok('the least-remembered card is first, though it was due more recently', dueIds[0] === b.id && dueIds.includes(a.id), dueIds.join(', '));
  ok('a card that is not due yet is not in the due part', !dueIds.includes(c.id));
  const r = id => SP.retrievability(srs[id], TODAY);
  ok('and that is because it is the less remembered of the two', r(b.id) < r(a.id), `${r(b.id).toFixed(2)} vs ${r(a.id).toFixed(2)}`);
}

head('the weak-chapter share goes to chapters below your own average');
{
  const firsts = { Alpha: { correct: 28, total: 30 }, Beta: { correct: 8, total: 30 }, Gamma: { correct: 24, total: 30 }, Delta: { correct: 25, total: 30 }, Epsilon: { correct: 26, total: 30 } };
  const missed = new Set(byCh('Beta').slice(0, 4).map(q => q.id));
  const srs = {}; byCh('Beta').slice(0, 6).forEach(q => { srs[q.id] = card(1, 3); srs[q.id].due = day(3); });   // seen, not due
  const p = SP.plan({ minutes: 20, pool, srs, firsts, missed, today: TODAY });
  const weak = p.items.filter(i => i.reason === 'weak');
  ok('the weakest chapter is named', p.weakChapters[0] && p.weakChapters[0].ch === 'Beta' && p.weakChapters[0].pct === 27, JSON.stringify(p.weakChapters[0]));
  ok('weak questions come only from chapters below the average', weak.length > 0 && weak.every(i => i.ch === 'Beta'), `${weak.length} from ${[...new Set(weak.map(i => i.ch))]}`);
  ok('and missed questions come before ones never seen', weak.slice(0, 4).every(i => missed.has(i.id)), weak.slice(0, 4).map(i => i.id).join(', '));
  ok('questions seen and answered well are not drawn as "weak"', weak.every(i => missed.has(i.id) || !srs[i.id]));
  ok('the explanation names the chapter and how it went at first try', /weaker chapters \(at first try: Beta 27%\)/.test(p.text), p.text);
  /* The weak part and the new part can both want the same never-seen question in a weak
     chapter; a repeat there is the one place the no-repeat rule is really under test. So
     first check the overlap exists: the weak part took a never-seen question, which is also
     the first thing the new part would take from that chapter. */
  const firstUnseenBeta = byCh('Beta').find(q => !srs[q.id]);
  ok('the weak part takes a never-seen question the new part would also want', weak.some(i => i.id === firstUnseenBeta.id), firstUnseenBeta.id);
  ok('and still no question is chosen twice', new Set(ids(p)).size === ids(p).length, `${ids(p).length - new Set(ids(p)).size} repeated`);
  /* Beta is the only chapter below average above, so the order of weak chapters was never
     exercised. Here two are below it. */
  const two2 = SP.weakChapters({ Alpha: { correct: 28, total: 30 }, Beta: { correct: 8, total: 30 }, Gamma: { correct: 15, total: 30 }, Delta: { correct: 27, total: 30 }, Epsilon: { correct: 26, total: 30 } }, 3);
  ok('with two chapters below average the weakest is first', two2.length === 2 && two2[0].ch === 'Beta' && two2[1].ch === 'Gamma', JSON.stringify(two2.map(w => w.ch + w.pct)));
  const two = SP.plan({ minutes: 20, pool, srs: {}, firsts: { Alpha: { correct: 28, total: 30 }, Beta: { correct: 4, total: 30 } }, today: TODAY });
  ok('with two chapters attempted only the one below average is weak', two.weakChapters.length === 1 && two.weakChapters[0].ch === 'Beta', JSON.stringify(two.weakChapters.map(w => w.ch)));
  const even = SP.plan({ minutes: 20, pool, srs: {}, firsts: { Alpha: { correct: 20, total: 30 }, Beta: { correct: 20, total: 30 } }, today: TODAY });
  ok('and when every chapter is equal none is called weak', even.weakChapters.length === 0 && even.counts.weak === 0);
}

head('chapter ranking uses accuracy before display rounding');
{
  const tied = { Alpha: { correct: 10, total: 30 }, Beta: { correct: 10, total: 30 } };
  ok('equal one-third accuracy does not make either chapter weak', SP.weakChapters(tied).length === 0);
  ok('a single chapter cannot be weaker than itself', SP.weakChapters({ Alpha: tied.Alpha }).length === 0);
  const close = SP.weakChapters({ Alpha: { correct: 506, total: 1000 }, Beta: { correct: 505, total: 1000 } });
  ok('a weaker chapter is found even when rounded percentages hide the difference', close.length === 1 && close[0].ch === 'Beta');
  const ranked = SP.weakChapters({ Alpha: { correct: 504, total: 1000 }, Beta: { correct: 501, total: 1000 }, Strong: { correct: 900, total: 1000 } });
  ok('weak chapters with the same display percentage are ordered by measured accuracy', ranked.length === 2 && ranked[0].ch === 'Beta');
}

head('chapter names are data, including inherited object names');
{
  const special = ['constructor', '__proto__', 'toString'];
  const sample = special.map((ch, i) => ({ id: 'special-' + i, ch }));
  let fresh, weak, freshError, weakError;
  try { fresh = SP.plan({ pool: sample, today: TODAY }); } catch (e) { freshError = e.message; }
  const firsts = Object.fromEntries(special.map(ch => [ch, { correct: 1, total: 10 }]));
  firsts.Strong = { correct: 90, total: 100 };
  try { weak = SP.plan({ pool: sample, firsts, today: TODAY }); } catch (e) { weakError = e.message; }
  ok('new-question planning accepts chapter names that exist on Object.prototype', !freshError && fresh.items.length === 3 && new Set(ids(fresh)).size === 3, freshError || '');
  ok('weak-chapter planning accepts those chapter names too', !weakError && weak.items.some(i => i.reason === 'weak'), weakError || '');
}

head('a fresh start spreads across chapters');
{
  const p = SP.plan({ minutes: 20, pool, srs: {}, firsts: {}, today: TODAY });
  const chs = new Set(p.items.map(i => i.ch));
  ok('a first plan is all new questions', p.items.length === 16 && p.items.every(i => i.reason === 'new'));
  ok('drawn from every chapter, not the first one alphabetically', chs.size === CH.length, [...chs].join(', '));
  const biggest = Math.max(...CH.map(ch => p.items.filter(i => i.ch === ch).length));
  ok('and no chapter has more than a fair share', biggest <= Math.ceil(16 / CH.length), String(biggest));
}

head('a heavy review load fills the time');
{
  const srs = {};
  pool.forEach((q, i) => { srs[q.id] = card(10 + (i % 5), 3); srs[q.id].due = day(-1); });
  const p = SP.plan({ minutes: 20, pool, srs, firsts: {}, today: TODAY });
  ok('with more due than time, the plan is all due and nothing is new', p.counts.due === 16 && p.counts.new === 0, JSON.stringify(p.counts));
}

head('damaged data never throws and never reports NaN');
{
  const bad = [undefined, null, 5, 'x', [], {}, { pool: 7 }, { pool: [null, 3, { id: 9 }, { id: 'A', ch: 'Z' }], srs: { A: { stability: NaN, due: 5 } }, firsts: { Z: { correct: 'x', total: 3 } }, missed: 3 }];
  let threw = null, nan = false;
  for (const b of bad) {
    try {
      const p = SP.plan(b), r = SP.readiness(b);
      if (/NaN|undefined/.test(p.text + r.text)) nan = true;
    } catch (e) { threw = e.message; }
  }
  ok('plan() and readiness() accept anything', threw === null, threw || `${bad.length} inputs`);
  ok('and say nothing like NaN or undefined', !nan);
  const empty = SP.plan({ pool: [], today: TODAY });
  ok('an empty bank is an honest empty plan', empty.items.length === 0 && /Nothing to plan/.test(empty.text), empty.text);
  const odd = SP.plan({ minutes: -5, pool, today: TODAY }), odd2 = SP.plan({ minutes: 'soon', pool, today: TODAY });
  ok('a nonsense number of minutes falls back to 20', odd.minutes === 20 && odd2.minutes === 20 && odd.items.length === 16);
  ok('a card with no last-review date counts as forgotten, not remembered', SP.retrievability({ stability: 50, due: day(-1) }, TODAY) === 0);
}

head('readiness follows the numbers');
{
  const srs = {};
  pool.slice(0, 60).forEach(q => { srs[q.id] = card(3, 3); srs[q.id].due = day(4); });
  const firsts = { Alpha: { correct: 28, total: 30 }, Beta: { correct: 10, total: 30 }, Gamma: { correct: 24, total: 30 } };
  const base = { pool, srs, firsts, today: TODAY };
  const r0 = SP.readiness(Object.assign({}, base, { examDate: day(60), recentPerDay: 30 }));
  ok('coverage counts what has been seen', r0.seen === 60 && r0.unseen === 60 && Math.abs(r0.coverage - 0.5) < 1e-9, `${r0.seen} of ${r0.total}`);
  const fresh = {}; pool.slice(0, 60).forEach(q => { fresh[q.id] = Object.assign({}, srs[q.id], { last: TODAY }); });
  const rf = SP.readiness(Object.assign({}, base, { srs: fresh }));
  ok('cards all seen today give no retention, and the forecast does not claim one', rf.retention === null && rf.seen === 60 && /You have seen 60 of 120 questions \(50%\)\./.test(rf.text) && !/remember|null/.test(rf.text), rf.text.slice(0, 90));
  const half = {}; pool.slice(0, 60).forEach((q, i) => { half[q.id] = i < 30 ? fresh[q.id] : srs[q.id]; });
  ok('and those seen today do not lift that of the rest', Math.abs(SP.readiness(Object.assign({}, base, { srs: half })).retention - r0.retention) < 1e-9 && r0.retention < 0.999, String(r0.retention));
  /* A restored card can lack its date (ProgressData accepts it), and an old one its stability. Progress leaves both out;
     Chapters counted them forgotten, so the two screens gave the same cards 100% and 50%. */
  const odd = Object.assign({}, half, { [pool[60].id]: { stability: 50, due: day(2), last: null, reps: 1 }, [pool[61].id]: { stability: 50, due: day(2), last: 'not a day', reps: 1 }, [pool[62].id]: { due: day(2), last: day(-3), reps: 1 } });
  const both = o => [SP.readiness(Object.assign({}, base, { srs: o })).retention, PStats.retention(pool, o, TODAY).percent];
  const [oddR, oddP] = both(odd), [halfR] = both(half);
  ok('a card with no date it was seen, or no stability, is left out of retention, and still counted as seen', oddR === halfR && SP.readiness(Object.assign({}, base, { srs: odd })).seen === 63, `${oddR} and ${halfR}`);
  ok('Chapters and Progress say the same of the same cards', [srs, fresh, half, odd].every(o => { const [a, b] = both(o); return a === null ? b === null : Math.round(a * 100) === b; }), JSON.stringify([srs, fresh, half, odd].map(both)));
  ok('retention is a probability', r0.retention > 0 && r0.retention <= 1, r0.retention.toFixed(2));
  ok('the weakest chapter is the one furthest below the average', r0.weakChapters[0].ch === 'Beta', JSON.stringify(r0.weakChapters.map(w => w.ch)));
  ok('plenty of days and a good pace is ahead', r0.status === 'ahead' && r0.daysLeft === 60, `${r0.status}, ${r0.daysToFinish} days to finish of ${r0.daysLeft}`);
  /* What a pace is, is asked of the forecast itself: the one it names must do it, and one a day fewer must not. */
  const tight = SP.readiness(Object.assign({}, base, { examDate: day(10), recentPerDay: 4 }));
  const daysAt = pace => SP.daysToSeeAll({ pool, srs, firsts, today: TODAY, pace });
  ok('too few days for the pace is behind, and says the fewest a day that would do', tight.status === 'behind' && daysAt(4) > 10 && daysAt(tight.needPerDay) <= 10 && daysAt(tight.needPerDay - 1) > 10
     && new RegExp(`about ${tight.needPerDay} a day would do it in time`).test(tight.text), `${daysAt(4)} days at 4 · ${tight.text}`);
  /* Nine tenths of the days left: over three quarters of them, so not "ahead". */
  const left = Math.ceil(daysAt(12) / 0.9), edge = SP.readiness(Object.assign({}, base, { examDate: day(left), recentPerDay: 12 }));
  ok('finishing with little to spare is on track, not ahead', edge.status === 'on-track' && /with little to spare/.test(edge.text), `${edge.status}: ${edge.daysToFinish} of ${edge.daysLeft}`);
  const all = {}; pool.forEach(q => { all[q.id] = srs[pool[0].id]; });
  const done = SP.readiness(Object.assign({}, base, { srs: all, examDate: day(40), recentPerDay: 10 }));
  ok('with every question seen it says so, and promises no day', done.daysToFinish === 0 && /every question has been seen once/.test(done.text) && !/about 0/.test(done.text), done.text);
  ok('no pace given gives the pace needed', SP.readiness(Object.assign({}, base, { examDate: day(30) })).status === 'pace-unknown');
  ok('no exam date gives no countdown', SP.readiness(base).status === 'no-exam-date');
  const invalidDates = ['next week', '2099-02-30', '2099-13-01', '2100-02-29'];
  ok('invalid calendar dates give no forecast countdown', invalidDates.every(examDate => {
    const r = SP.readiness(Object.assign({}, base, { examDate }));
    return r.status === 'no-exam-date' && r.daysLeft === null;
  }));
  ok('a valid leap day remains usable', SP.readiness(Object.assign({}, base, { examDate: '2028-02-29' })).daysLeft > 0);

  ok('too little data gives no forecast at all', SP.readiness({ pool, srs: {}, firsts: {}, today: TODAY }).status === 'no-data');
  ok('an exam date in the past says so', SP.readiness(Object.assign({}, base, { examDate: day(-2) })).status === 'exam-day');
  ok('the verdict reads as a sentence with the real numbers', /60 of 120/.test(r0.text) && /60 days left/.test(r0.text), r0.text);
}

/* The defect it was written for: the questions left over the answers a day, which leaves out every review a new question
   brings. An invented learner studies the planner's own plan each day, right on a new question as often as its chapter
   says and on a review as often as FSRS expects, until the bank is seen. What readiness() said partway is held to what
   it then took. The bank is the size of a real one, because the error grows with the queue. */
head('the forecast counts the reviews: held to learners who then study the plan');
{
  const WL = (root => { new Function('window', require('fs').readFileSync(require('path').join(__dirname, '..', 'src/core/weaklist.js'), 'utf8'))(root); return root.WeakList; })({});
  const bank = []; for (let i = 0; i < 600; i++) bank.push({ id: 'Q' + i, ch: 'Ch' + (i % 10) });
  const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const learn = (minutes, at, seed) => {
    const rand = rng(seed), srs = {}, firsts = {}, missed = new Set(), right = {};
    let answers = 0, said = null, flat = null;
    for (let d = 0; d < 700; d++) {
      const on = day(d), seen = Object.keys(srs).length;
      if (seen === bank.length) return { said, flat, took: d - at };
      if (d === at) {
        const r = SP.readiness({ pool: bank, srs, firsts, missed, today: on, examDate: day(d + 400), recentPerDay: answers / at });
        said = r.daysToFinish; flat = Math.ceil((r.unseen + r.dueNow) / (answers / at));
      }
      for (const it of SP.plan({ minutes, pool: bank, srs, firsts, missed, today: on }).items) {
        answers++;
        const c = srs[it.id];
        const good = rand() < (c ? SP.retrievability(c, on) : 0.45 + 0.04 * Number(it.ch.slice(2)));
        WL.credit(missed, right, it.id, good, on);
        if (!c) {
          const f = firsts[it.ch] || (firsts[it.ch] = { correct: 0, total: 0 });
          f.total++; if (good) f.correct++;
          srs[it.id] = FSRS.update(null, FSRS.firstRating(good), on, it.id);
        } else if (FSRS.isDue(c, on, null)) srs[it.id] = FSRS.update(c, good ? 3 : 1, on, it.id);
      }
    }
    return { said, flat, took: Infinity };
  };
  for (const [minutes, at] of [[20, 21], [40, 14]]) {
    const runs = [11, 12, 13, 14, 15].map(seed => learn(minutes, at, seed));
    const sum = k => runs.reduce((t, x) => t + x[k], 0), detail = runs.map(x => `${x.said} said, ${x.took} took`).join('; ');
    ok(`${minutes} minutes a day: over five learners it is within a quarter of the days it took`, Math.abs(sum('said') / sum('took') - 1) < 0.25, detail);
    ok(`${minutes} minutes a day: and for no one of them short by more than a third`, runs.every(x => x.said > x.took * 2 / 3), detail);
    ok(`${minutes} minutes a day: where the questions left over the answers a day is short by more than half`, sum('flat') < sum('took') / 2, `${runs.map(x => x.flat).join(', ')} days`);
  }
}

head('one figure over every chapter: the first tries, with their range');
{
  const f = { Alpha: { correct: 10, total: 30 }, Beta: { correct: 40, total: 50 } }, o = SP.overall(f);
  ok('50 of 80 is 63%, every chapter\'s tries counted once, inside its range', o.percent === 63 && o.total === 80 && o.lo < 63 && o.hi > 63 && o.hi - o.lo < 20, JSON.stringify(o));
  const ten = SP.overall({ Alpha: { correct: 500, total: 800 } });
  ok('ten times the tries give a range about a third as wide', (ten.hi - ten.lo) * 2.2 < o.hi - o.lo + 1, `${ten.lo} to ${ten.hi}`);
  ok('under twenty there is no percent, and it says how many there are and are needed', [undefined, {}, { Alpha: { correct: 9, total: 19 } }].every(x => { const r = SP.overall(x); return r.percent === null && r.need === 20; }) && SP.overall({ Alpha: { correct: 9, total: 19 } }).total === 19 && SP.overall({ Alpha: { correct: 9, total: 20 } }).percent === 45);
}

head('the last fortnight gives due reviews the time available');
{
  const pool = [{id:'cold',ch:'Alpha'},{id:'warm',ch:'Beta'},{id:'new',ch:'Alpha'}];
  const srs = {
    cold:{stability:1,last:day(-10),due:day(-1)},
    warm:{stability:4,last:day(-10),due:TODAY}
  };
  const order = (days, blueprint) => SP.plan({pool,srs,today:TODAY,minutes:3,secPerQuestion:60,
    examDate:day(days),blueprint}).items.map(it=>it.id).join(',');
  ok('a matching blueprint can put a higher-share chapter first; both due precede new',
    order(14,{Alpha:1,Beta:5}) === 'warm,cold,new');
  ok('without usable weights the lowest recall leads, including on the eve',
    [null,{}, {Absent:10,Beta:5}].every(w => order(1,w) === 'cold,warm,new'));
  ok('at fifteen days ordinary planning still interleaves new and due cards',
    order(15,{Alpha:1,Beta:5}) === 'cold,new,warm');
}

head('S7: each chapter, and the exam, as an interval');
{
  const near = (x, y, tol) => Math.abs(x - y) < (tol || 1e-9);
  /* The beta distribution itself, against values known in closed form. */
  ok('the Beta cdf: Beta(2,3) at 0.5 is 11/16, Beta(1,1) is the identity, Beta(5,5) is even at 0.5',
     near(SP.betaCdf(0.5, 2, 3), 11 / 16) && [0.1, 0.37, 0.9].every(x => near(SP.betaCdf(x, 1, 1), x)) && near(SP.betaCdf(0.5, 5, 5), 0.5)
     && SP.betaCdf(0, 2, 3) === 0 && SP.betaCdf(1, 2, 3) === 1, [SP.betaCdf(0.5, 2, 3), SP.betaCdf(0.5, 5, 5)].join(' '));
  ok('and its quantile undoes it, at both tails and in the middle', [[0.1, 2, 8], [0.5, 30, 12], [0.9, 2, 8], [0.95, 0.7, 0.9]].every(([p, a, b]) => near(SP.betaCdf(SP.betaQuantile(p, a, b), a, b), p, 1e-9)),
     [[0.1, 2, 8], [0.9, 2, 8]].map(([p, a, b]) => SP.betaQuantile(p, a, b).toFixed(6)).join(' '));
  ok('Beta(2,8)\'s 90th percentile is 0.36836, as tabulated', near(SP.betaQuantile(0.9, 2, 8), 0.368362, 1e-5), SP.betaQuantile(0.9, 2, 8).toFixed(6));

  const stats = { Alpha: { correct: 28, total: 30 }, Beta: { correct: 10, total: 30 }, Gamma: { correct: 24, total: 30 }, Delta: { correct: 3, total: 5 } };
  const srs = {};
  pool.slice(0, 60).forEach(q => { srs[q.id] = card(3, 3); srs[q.id].due = day(4); });
  const base = { pool, srs, firsts: stats, today: TODAY, examDate: day(60), recentPerDay: 30 };
  const r = SP.readiness(Object.assign({}, base, { blueprint: null }));
  const row = ch => r.chapters.find(x => x.ch === ch);
  ok('every chapter row has an interval around what was measured', r.chapters.length === 4 && r.chapters.every(x => x.lo <= x.pct && x.pct <= x.hi && x.lo < x.hi),
     r.chapters.map(x => `${x.ch} ${x.lo}-${x.pct}-${x.hi}`).join(', '));
  ok('five answers give a wider interval than thirty', row('Delta').hi - row('Delta').lo > row('Gamma').hi - row('Gamma').lo, `Delta ${row('Delta').hi - row('Delta').lo}, Gamma ${row('Gamma').hi - row('Gamma').lo}`);
  /* What a flat Beta(1,1) prior would centre one right of five on: the middle of Beta(2,5)'s interval. */
  const flat = 50 * (SP.betaQuantile(0.1, 2, 5) + SP.betaQuantile(0.9, 2, 5));
  const thin = SP.weakChapters({ Alpha: { correct: 90, total: 100 }, Beta: { correct: 1, total: 5 } }, 3)[0];
  ok('a chapter with few answers leans toward the fellow\'s own accuracy, not toward 50%: one of five, among ninety of a hundred, has the middle of its interval above where a flat prior puts it, and still below a half',
     thin.ch === 'Beta' && thin.pct === 20 && (thin.lo + thin.hi) / 2 > flat && (thin.lo + thin.hi) / 2 < 50, JSON.stringify(thin) + ' · with a flat prior the middle is ' + flat.toFixed(1));
  ok('the weakest chapters carry their interval', r.weakChapters.length && r.weakChapters.every(w => Number.isInteger(w.lo) && Number.isInteger(w.hi) && w.lo <= w.pct && w.pct <= w.hi), JSON.stringify(r.weakChapters));
  ok('and the sentence says them as intervals, not one number', /Weakest at first try: Beta \(likely \d+ to \d+%\)/.test(r.text) && !/Beta \(\d+%\)/.test(r.text), r.text);

  ok('with no blueprint there is no exam score, and the sentence says it waits for one', r.score.state === 'none' && /A likely exam score waits for the exam blueprint\./.test(r.text) && !/Across the exam/.test(r.text), r.text);
  const bad = SP.readiness(Object.assign({}, base, { blueprint: { Alpha: 30, Omega: 20, Zeta: 5 } }));
  ok('a blueprint naming chapters the bank does not have is refused, by name, not scaled over the rest', bad.score.state === 'refused' && JSON.stringify(bad.score.unknown) === '["Omega","Zeta"]' && /does not have \(Omega, Zeta\)/.test(bad.text) && !/Across the exam/.test(bad.text), bad.text);

  const W = { Alpha: 30, Beta: 30, Gamma: 20, Delta: 10, Epsilon: 10 };
  const sc = SP.readiness(Object.assign({}, base, { blueprint: W })).score;
  ok('a blueprint gives an exam score: its interval is around its mean', sc.state === 'ok' && sc.lo < sc.mean && sc.mean < sc.hi && sc.level === 0.8 && sc.chapters === 5, JSON.stringify(sc));
  const asShares = SP.examScore(pool, stats, { Alpha: 0.3, Beta: 0.3, Gamma: 0.2, Delta: 0.1, Epsilon: 0.1 });
  ok('weights in percent or as shares are the same blueprint', near(asShares.mean, sc.mean) && near(asShares.lo, sc.lo) && near(asShares.hi, sc.hi));
  const pr = { a: 1 + (SP.PRIOR_N - 2) * (65 / 95), b: 1 + (SP.PRIOR_N - 2) * (30 / 95) };      // pooled: 65 right of 95
  const mean = ch => { const s = stats[ch] || { correct: 0, total: 0 }; return (pr.a + s.correct) / (pr.a + pr.b + s.total); };
  ok('its mean is each chapter\'s posterior mean, weighted by the blueprint (Epsilon, never answered, at the prior)',
     near(sc.mean, 0.3 * mean('Alpha') + 0.3 * mean('Beta') + 0.2 * mean('Gamma') + 0.1 * mean('Delta') + 0.1 * mean('Epsilon')), `${sc.mean} vs ${0.3 * mean('Alpha') + 0.3 * mean('Beta') + 0.2 * mean('Gamma') + 0.1 * mean('Delta') + 0.1 * mean('Epsilon')}`);
  const only = SP.examScore(pool, stats, { Gamma: 1 });
  const g = SP.readiness(Object.assign({}, base, { blueprint: null })).chapters.find(x => x.ch === 'Gamma');
  ok('a blueprint of one chapter is exactly that chapter\'s interval', Math.round(only.lo * 100) === g.lo && Math.round(only.hi * 100) === g.hi, `${only.lo} ${only.hi} vs ${g.lo} ${g.hi}`);
  const left = SP.examScore(pool, stats, { Alpha: 50, Gamma: 50 }), zero = SP.examScore(pool, stats, { Alpha: 50, Gamma: 50, Beta: 0 });
  ok('a chapter left out, or weighted zero, counts for nothing', near(left.mean, zero.mean) && near(left.lo, zero.lo));

  /* The interval of the weighted sum, against the thing it approximates: chapters drawn independently from their
     posteriors, many times, with a seeded generator, and the middle 80% of the weighted sums read off. */
  let seed = 12345;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const gamma = k => { if (k < 1) return gamma(k + 1) * Math.pow(rnd(), 1 / k); const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) { let x, v; do { x = normal(); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = rnd(); if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; } };
  const draws = [];
  for (let i = 0; i < 40000; i++) {
    let t = 0;
    for (const ch of Object.keys(W)) { const s = stats[ch] || { correct: 0, total: 0 }; const x = gamma(pr.a + s.correct), y = gamma(pr.b + s.total - s.correct); t += W[ch] / 100 * x / (x + y); }
    draws.push(t);
  }
  draws.sort((x, y) => x - y);
  const q10 = draws[Math.floor(0.1 * draws.length)], q90 = draws[Math.floor(0.9 * draws.length)];
  ok('the exam interval is within a point of the one forty thousand independent draws give', Math.abs(q10 - sc.lo) < 0.01 && Math.abs(q90 - sc.hi) < 0.01,
     `drawn ${q10.toFixed(4)} to ${q90.toFixed(4)}, said ${sc.lo.toFixed(4)} to ${sc.hi.toFixed(4)}`);

  const rr = SP.readiness(Object.assign({}, base, { blueprint: W }));
  ok('and the sentence gives it as an interval, with its level', new RegExp(`Across the exam's blueprint, a score of ${Math.round(sc.lo * 100)} to ${Math.round(sc.hi * 100)}% is likely \\(80% interval\\)\\.`).test(rr.text), rr.text);
  const more = {}; Object.keys(stats).forEach(ch => { more[ch] = { correct: stats[ch].correct * 4, total: stats[ch].total * 4 }; });
  const sc4 = SP.examScore(pool, more, W);
  ok('four times the answers at the same rates narrow it', sc4.hi - sc4.lo < sc.hi - sc.lo, `${(sc4.hi - sc4.lo).toFixed(3)} < ${(sc.hi - sc.lo).toFixed(3)}`);
  const none = SP.examScore(pool, {}, W);
  ok('with nothing answered at all, the interval is wide and centred at a half', near(none.mean, 0.5) && none.hi - none.lo > 0.2, JSON.stringify(none));
}

head('S12: the interval holds the truth as often as it says, because it counts first tries');
{
  /* Twenty invented learners whose chance on a question they have never seen is known, chapter by chapter, and does not
     change. Each studies this bank for forty-five days as the app has it: what is due, most forgotten first, then new questions,
     each answer written by the page's own recordAnswer() and seedFirstCard(). The interval is then asked for from the first tries,
     and from every answer, which is what it was given until December 2026. */
  const { ReviewLog } = require('../src/core/reviewlog.js'), { Calib } = require('../src/core/calib.js'), { WeakList } = require('../src/core/weaklist.js'), { QuizScreen } = require('../src/app/quiz.js');
  const CH = Array.from({ length: 11 }, (_, i) => 'C' + i), bank = Array.from({ length: 638 }, (_, i) => ({ id: 'q' + i, ch: CH[i % 11] }));
  const held = { firsts: 0, every: 0 }, off = { firsts: 0, every: 0 }; let asked = 0;
  for (let seed = 1; seed <= 20; seed++) {
    let x = seed * 6151; const rnd = () => ((x = Math.imul(x ^ (x >>> 15), 2246822507) ^ (x + 0x6D2B79F5)) >>> 0) / 4294967296;
    const knows = Object.fromEntries(CH.map(c => [c, 0.45 + 0.35 * rnd()])), fresh = bank.slice(), log = [];
    for (let i = fresh.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [fresh[i], fresh[j]] = [fresh[j], fresh[i]]; }
    const S = { chStats: {}, sessionTotal: 0, sessionCorrect: 0, missed: new Set(), missedRight: {}, practice: {}, srs: {} };
    let on = '2026-06-01', now = 1;
    const write = (q, g, right, m) => ReviewLog.append(log, ReviewLog.row(q, g, right, m, {}, { card: S.srs[q.id], now: now++, today: on, ms: null, cf: null }), 20000);
    const env = { S: () => S, WeakList: () => WeakList, todayISO: () => on, logReview: write, logAnswer: () => {}, FSRS: () => FSRS, fsrsPreview: (c, g, id) => FSRS.update(c, g, on, id) };
    for (let d = 0; d < 45; d++, on = FSRS.addDays(on, 1)) {
      let left = 24;
      for (const q of bank) { if (!left) break; const c = S.srs[q.id]; if (!c || !FSRS.isDue(c, on, null)) continue; left--;
        const right = rnd() < SP.retrievability(c, on), g = right ? 3 : 1; QuizScreen.recordAnswer(q, right, 'due', {}, env); write(q, g, right, 'review'); S.srs[q.id] = FSRS.update(c, g, on, q.id); }
      for (let n = 0; n < 8 && left > 0 && fresh.length; n++, left--) { const q = fresh.pop(), right = rnd() < knows[q.ch]; QuizScreen.recordAnswer(q, right, 'all', {}, env); QuizScreen.seedFirstCard(q, right, null, 'all', env); }
    }
    const say = firsts => Object.fromEntries(SP.readiness({ pool: bank, srs: S.srs, firsts, today: on }).chapters.map(c => [c.ch, c]));
    const by = { firsts: say(Calib.firstTries(log, bank, S.srs, S.practice)), every: say(S.chStats) };
    CH.forEach(c => { asked++; const p = knows[c] * 100; for (const k in by) { const r = by[k][c]; if (r.lo <= p && p <= r.hi) held[k]++; off[k] += (r.lo + r.hi) / 2 - p; } });
  }
  const pc = k => Math.round(held[k] / asked * 100);
  ok('an 80% interval over first tries holds the learner\'s true chance on a new question about eight times in ten, and is centred on it',
     asked === 220 && Math.abs(pc('firsts') - SP.LEVEL * 100) <= 8 && Math.abs(off.firsts / asked) < 2, `${pc('firsts')}% of ${asked}, off by ${(off.firsts / asked).toFixed(1)} points`);
  ok('and the same interval over every answer does not: repeats read high, and it is surer of them (what this suite would say if it were given them again)',
     pc('every') < 40 && off.every / asked > 8, `${pc('every')}% of ${asked}, off by ${(off.every / asked).toFixed(1)} points`);
  const page = require('./_source.js').blankComments(require('fs').readFileSync(require('path').join(__dirname, '..', 'app', 'systole.html'), 'utf8')), once = t => page.split(t).length === 2;
  ok('the page counts first tries in one line, over its log, its bank, the cards and the practice counts, and its plan is made of them',
     once('function firstTries(){ return Calib.firstTries(LOG,POOL,S.srs,S.practice); }') && once('return StudyPlan.plan({minutes,pool:POOL,srs:S.srs,firsts:firstTries(),missed:S.missed,examDate:S.examDate});'));
}

head('S7: the page\'s blueprint is the owner\'s, and empty until filled in');
{
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(read('src/core/blueprint.js'), ctx);
  ok('src/core/blueprint.js holds no weights and no source: none are estimated', ctx.Blueprint && ctx.Blueprint.weights === null && ctx.Blueprint.source === null, JSON.stringify(ctx.Blueprint));
  vm.runInContext(read('src/core/fsrs.js') + read('src/core/studyplan.js'), ctx);
  ctx.Blueprint.weights = { Alpha: 1 };
  const said = vm.runInContext('StudyPlan.readiness(' + JSON.stringify({ pool, srs: {}, firsts: { Alpha: { correct: 15, total: 20 } }, today: TODAY }) + ')', ctx);
  ok('readiness() asked with no blueprint reads the page\'s', said.score.state === 'ok', JSON.stringify(said.score));
  const page = require('./_source.js').blankComments(read('app/systole.html'));   // not a comment's copy of the slot (finding 15)
  const at = s2 => page.indexOf(s2);
  ok('the page writes it in once, before studyplan.js', page.split('@@SLOT[src:src/core/blueprint.js]@@').length === 2 && at('@@SLOT[src:src/core/blueprint.js]@@') < at('@@SLOT[src:src/core/studyplan.js]@@'));
}

head('the days left to the exam, moved from the page (roadmap E1, the readers)');
{
  /* Days are stepped on the calendar and read back as the local day (AGENTS.md). 2026-03-08 and 2026-11-01 are the days New
     York's clocks change; CI runs this file again under TZ=America/New_York, where a day counted in milliseconds is a day out. */
  const step = (iso, n) => { const d = FSRS.isoToLocalDate(iso); d.setDate(d.getDate() + n); return FSRS.localDateToISO(d); };
  const val = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  const cases = [['2026-03-07', 2], ['2026-03-08', 0], ['2026-10-31', 2], ['2026-11-01', 29], ['2026-12-06', -5], ['2026-12-31', 1]];
  const got = cases.map(([today, n]) => val(() => SP.daysLeft(step(today, n), today)));
  ok('the exam n calendar days on is n days away, across both nights the clocks change, and a day passed is negative',
     JSON.stringify(got) === JSON.stringify(cases.map(c => c[1])), JSON.stringify(got));
  ok('the exam the day after the clocks spring forward, asked on that 23-hour day itself, is one day away', val(() => SP.daysLeft('2026-03-09', '2026-03-08')) === 1,
     String(val(() => SP.daysLeft('2026-03-09', '2026-03-08'))));
  const none = [null, undefined, ''].map(x => JSON.stringify(val(() => SP.daysLeft(x, '2026-12-06')))).join(' ');
  ok('no exam date is no count', none === 'null null null', none);
  /* Through _source.js: a copy of the line inside a comment is not the page keeping it (REVIEW-2026-12-14 finding 15). */
  const page = require('./_source.js').blankComments(require('fs').readFileSync(require('path').join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const LINE = 'function examDaysLeft(){ return StudyPlan.daysLeft(S.examDate,todayISO()); }';
  ok('the page keeps examDaysLeft() as one line handing over S.examDate and today, defined once, and no copy of the count',
     page.split(LINE).length === 2 && page.split('function examDaysLeft(').length === 2 && !page.includes('FSRS.daysBetween(todayISO(),S.examDate)'), String(page.split(LINE).length - 1));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
