#!/usr/bin/env node
/*
 * What a saved progress record may hold, read before it is taken — src/core/progressdata.js.
 *
 *   node tests/verify-progressdata-pure.js
 *
 * Pure Node, over invented records. The module is loaded beside FSRS, MockExam and FlagSet, as the page loads it,
 * and every record and every expected answer is written out here, never read back from the module.
 *
 * What is measured, rather than assumed:
 *   - a well-formed record restores to the state the app keeps, with each default where a field is absent;
 *   - a restore refuses, with an Error and before anything is returned, a record holding: a day that is not on the
 *     calendar, more correct than answered (per day, per chapter, per practice), a negative or non-numeric count, a
 *     card whose due day is missing or is not a day, or whose last day is present and is not a day, a resume index past its deck, a map that is a list, a string field that is
 *     not a string, a missed list with a non-string, an exam entry the app never wrote, and a flag list that is not
 *     a list of question ids;
 *   - an absent flag list leaves the flags alone, and a list, even an empty one, replaces them;
 *   - an export keeps the good entries of each map and leaves the bad ones out, and cleans the exams and flags;
 *   - an exam date is a real day: 29 February only in a leap year;
 *   - nothing handed in is changed;
 *   - the page's names are the calls into this, and the module is written into the page above them, after the
 *     three modules it asks.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = {}; vm.createContext(ctx);
for (const m of ['fsrs', 'mockexam', 'flagset', 'heldback', 'progressdata']) vm.runInContext(read('src/core/' + m + '.js'), ctx);
const P = ctx.ProgressData;
/* The module's sets are made in its own context, so they are of that context's Set, not this file's. */
const CSet = vm.runInContext('Set', ctx);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const show = v => JSON.stringify(v, (k, x) => x instanceof CSet || x instanceof Set ? ['Set', ...x] : x);
/* What a restore of r does: the state, or the message it refused with. */
const restore = r => { try { return { state: P.fromBackup(r) }; } catch (e) { return { refused: e.message }; } };
const copy = x => JSON.parse(JSON.stringify(x));

/* A record as the app writes one: every map with one good entry. */
const GOOD = {
  schemaVersion: 1, theme: 'nocturne', homeLayout: 'signal', sessionCorrect: 3, sessionTotal: 5,
  chStats: { Valvular: { correct: 3, total: 5 } }, missed: ['q2'], missedRight: { q2: '2026-03-07' },
  srs: { q1: { reps: 2, lapses: 0, ivl: 3, stability: 3.1, difficulty: 5, due: '2026-03-10', last: '2026-03-07' } },
  reviewStreak: 4, lastReviewDay: '2026-03-07', daily: { '2026-03-07': { a: 5, c: 3, r: 2, sessions: 1 } },
  practice: { Valvular: { n: 4, c: 2, t: 90 } }, sinceBackup: 6, lastBackup: 1772800000000,
  resume: { review: { ids: ['q1', 'q2'], i: 1, correct: 1, total: 1, ts: 1772800000000, answers: { q1: 0 } } },
  focusMode: true, examDate: '2026-06-15',
  exams: [{ ts: 1772800000000, n: 2, answered: 2, correct: 1, ms: 120000, limit: null, ch: null, by: { Valvular: [1, 2] } }],
  flagged: ['q1'],
};

head('a record the app wrote restores to the state the app keeps');
{
  const r = restore(copy(GOOD)), s = r.state || {};
  ok('it is taken', !r.refused, r.refused || '');
  ok('each map and count as it was written', show(s.chStats) === show(GOOD.chStats) && show(s.srs) === show(GOOD.srs) && show(s.daily) === show(GOOD.daily)
     && show(s.practice) === show(GOOD.practice) && s.sessionCorrect === 3 && s.sessionTotal === 5 && s.reviewStreak === 4 && s.sinceBackup === 6);
  ok('missed and flagged as sets, the exam date kept, focus mode a boolean, and not yet resumed', s.missed instanceof CSet && [...s.missed].join() === 'q2'
     && s.flagged instanceof CSet && [...s.flagged].join() === 'q1' && s.examDate === '2026-06-15' && s.focusMode === true && s.resumed === false, show(s));
  ok('the day each missed question was first right kept (src/core/weaklist.js)', show(s.missedRight) === show({ q2: '2026-03-07' }), show(s.missedRight));
  const kept = { ids: ['q7', 'q8'], on: '2026-03-01', opened: null };
  ok('questions kept for the end are restored, and a backup that says nothing of them leaves this device\'s', show((restore(Object.assign(copy(GOOD), { held: kept })).state || {}).held) === show(kept) && !('held' in (restore(copy(GOOD)).state || {})) && (restore(Object.assign(copy(GOOD), { held: null })).state || {}).held === null);
  const stale = restore(Object.assign(copy(GOOD), { missedRight: { q2: '2026-03-07', q9: '2026-03-01' } })).state || {};
  ok('and a day for a question no longer missed left out, not refused: an older copy of the app carries the map unread', show(stale.missedRight) === show({ q2: '2026-03-07' }), show(stale.missedRight));
  ok('the exam history kept', Array.isArray(s.mocks) && s.mocks.length === 1 && s.mocks[0].correct === 1, show(s.mocks));
  const bare = restore({}).state || {};
  ok('a day the calendar does not have is not a day', ctx.FSRS.isoToLocalDate('2026-02-31') === null && ctx.FSRS.isoToLocalDate('2026-02-28') !== null);
  ok('an empty record restores to the defaults', show(bare.chStats) === '{}' && bare.sessionCorrect === 0 && bare.theme === 'auto' && bare.homeLayout === 'signal'
     && bare.lastReviewDay === null && bare.examDate === null && bare.focusMode === false && bare.missed instanceof CSet && bare.missed.size === 0 && show(bare.missedRight) === '{}', show(bare));
}

{
  const card = { reps: 0, lapses: 1, ivl: 1, stability: 0.4, difficulty: 7, due: '2026-03-08', last: '2026-03-07', v: 2 }, had = restore(Object.assign(copy(GOOD), { hearts: { as: card } })).state || {};
  ok('Echo Studio\'s hearts are restored, and a backup made before there were any says nothing of them, so those made since are kept', show(had.hearts) === show({ as: card }) && !('hearts' in (restore(copy(GOOD)).state || { hearts: 1 })), show(had.hearts));
}

head('a record the app never wrote is refused, whole, before anything is taken');
{
  const bad = (label, change) => { const r = copy(GOOD); change(r); return [label, restore(r)]; };
  const cases = [
    bad('a daily key that is not on the calendar', r => { r.daily['2026-02-30'] = { a: 1, c: 1 }; }),
    bad('a day with more correct than answered', r => { r.daily['2026-03-07'].c = 9; }),
    bad('a chapter with more correct than answered', r => { r.chStats.Valvular.correct = 6; }),
    bad('practice with more correct than tried', r => { r.practice.Valvular.c = 5; }),
    bad('a chapter missing its total', r => { delete r.chStats.Valvular.total; }),
    bad('a negative count', r => { r.srs.q1.reps = -1; }),
    bad('a count that is a word', r => { r.daily['2026-03-07'].r = 'two'; }),
    bad('a fractional daily session count', r => { r.daily['2026-03-07'].sessions = 0.5; }),
    bad('a due snapshot with more completions than due', r => {
      r.daily['2026-03-07'].reviewQueues = { test: { due: 2, done: 3 } };
    }),
    bad('a due snapshot with duplicate pending cards', r => {
      r.daily['2026-03-07'].reviewQueues = { test: { due: 2, done: 0, pending: ['q1', 'q1'] } };
    }),
    bad('a card due on a day that is not a day', r => { r.srs.q1.due = '2026-13-01'; }),
    bad('a card with no due day', r => { r.srs.q1.due = null; }),
    bad('a card whose last review day is not a day', r => { r.srs.q1.last = '2026-02-30'; }),
    bad('a heart due on a day that is not a day', r => { r.hearts = { as: { reps: 0, lapses: 1, due: '2026-02-30', v: 1 } }; }),
    bad('a heart whose stability is no number', r => { r.hearts = { as: { stability: 'x', due: '2026-03-08' } }; }),
    bad('a resume index past its deck', r => { r.resume.review.i = 2; }),
    bad('a resume deck holding a number', r => { r.resume.review.ids = ['q1', 7]; }),
    bad('a map that is a list', r => { r.srs = [r.srs.q1]; }),
    bad('a session count that is negative', r => { r.sessionTotal = -3; }),
    bad('a theme that is not a string', r => { r.theme = 3; }),
    bad('a missed list holding a number', r => { r.missed = ['q2', 4]; }),
    bad('a missed question\'s right day that is no day on the calendar', r => { r.missedRight = { q2: '2026-02-30' }; }),
    bad('questions kept for the end since a day that is none', r => { r.held = { ids: ['q7'], on: '2026-02-30', opened: null }; }),
    bad('or kept twice', r => { r.held = { ids: ['q7', 'q7'], on: '2026-03-01', opened: null }; }),
    bad('right days that are a list, not a map', r => { r.missedRight = ['2026-03-07']; }),
    bad('an exam entry with more correct than answered', r => { r.exams[0].correct = 3; }),
    bad('a flag list that is not a list', r => { r.flagged = 'q1'; }),
  ];
  const let_in = cases.filter(([, r]) => !r.refused);
  ok('each of ' + cases.length + ' bad records is refused with an Error', let_in.length === 0, let_in.map(([l]) => l).join('; ') || 'all refused');
  ok('and says which kind of thing was wrong', cases.every(([, r]) => /^Invalid (statistics|missed list|held list|exam history|flagged list)\.$/.test(r.refused || '')),
     [...new Set(cases.map(([, r]) => r.refused))].join(' | '));
  const noLast = copy(GOOD); delete noLast.srs.q1.last;
  const kept = restore(noLast);
  ok('a card with a due day and no last review day is kept', !kept.refused && kept.state && kept.state.srs.q1 && kept.state.srs.q1.due === '2026-03-10' && kept.state.srs.q1.last == null, kept.refused || show(kept.state && kept.state.srs.q1));
}

head('the flags: absent says nothing; a list replaces them');
{
  const r = copy(GOOD); delete r.flagged;
  const absent = restore(r).state || {};
  ok('a backup made before flags carries no flagged field, so it cannot empty the flags made since', absent && !('flagged' in absent), show(absent && Object.keys(absent)));
  const r2 = copy(GOOD); r2.flagged = [];
  const empty = restore(r2).state || {};
  ok('an empty list is a list, and replaces them', empty.flagged instanceof CSet && empty.flagged.size === 0);
}

head('an export keeps what is good and leaves out what is not');
{
  const raw = copy(GOOD);
  raw.daily['2026-02-30'] = { a: 1, c: 1 };
  raw.chStats.Broken = { correct: 9, total: 2 };
  raw.srs.q9 = { reps: -1 };
  raw.exams.push({ ts: 0 });
  raw.flagged = ['q1', 'q1', 42];
  const before = show(raw);
  const out = P.usable(raw);
  ok('the bad entry of each map is left out, the good ones kept', Object.keys(out.daily).join() === '2026-03-07' && Object.keys(out.chStats).join() === 'Valvular'
     && Object.keys(out.srs).join() === 'q1', show([Object.keys(out.daily), Object.keys(out.chStats), Object.keys(out.srs)]));
  ok('the exam history keeps its valid entries only', out.exams.length === 1 && out.exams[0].ts === GOOD.exams[0].ts);
  ok('the flags are cleaned: no duplicate, no id that is not a question id', show(out.flagged) === show(['q1']), show(out.flagged));
  ok('and every other field is as it was', out.theme === 'nocturne' && out.sessionTotal === 5 && out.examDate === '2026-06-15');
  ok('what came in is as it was', show(raw) === before);
  const M = v => show(P.usable({ missed: v }).missed);
  ok('a missed list that is no list is an empty one, and holds only ids: anything else stopped the launch', [5, 'abc', { a: 1 }, null].every(v => M(v) === '[]') && M(['q1', 4, null, 'q2']) === show(['q1', 'q2']) && !('missed' in P.usable({})), M(5));
  ok('a record that is not an object comes back as it was', P.usable(null) === null && P.usable('x') === 'x');
}

head('the daily due queue is measured once per local day and bank');
{
  const daily = copy(GOOD.daily);
  const first = P.captureReviewQueue(daily, '2026-03-07', 'test', () => [{ id: 'q1' }, { id: 'q2' }]);
  P.creditDueReview(first.queue, 'fresh');
  P.creditDueReview(first.queue, 'q1');
  P.creditDueReview(first.queue, 'q1');
  const again = P.captureReviewQueue(daily, '2026-03-07', 'test', () => []);
  const other = P.captureReviewQueue(daily, '2026-03-07', 'other', () => []);
  ok('the starting cards stay fixed and only a matching rating earns credit once',
    first.created && !again.created && again.queue === first.queue &&
      show(first.queue) === show({ due: 2, done: 1, pending: ['q2'] }), show(first.queue));
  ok('another bank of the same day can have an observed empty queue',
    other.created && show(other.queue) === show({ due: 0, done: 0, pending: [] }));
  P.captureReviewQueue(daily, '2026-03-08', 'test', () => []);
  const restored = restore({ daily: P.usable({ daily }).daily }).state;
  ok('the next day compacts old IDs and the totals survive export and restore',
    !!restored && show(restored.daily['2026-03-07'].reviewQueues.test) === show({ due: 2, done: 1 }) &&
      restored.daily['2026-03-07'].sessions === 1, show(restored?.daily));
}

head('the local activity report counts recorded completions and queue snapshots');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'systole-activity-'));
  try {
    const file = path.join(dir, 'backup.json');
    const run = daily => {
      fs.writeFileSync(file, JSON.stringify({ v: 1, stats: { daily } }));
      return JSON.parse(execFileSync(process.execPath, [path.join(__dirname, '../scripts/study-activity.js'), file, '2026-03-16'], { encoding: 'utf8' })).weeks;
    };
    const row = { a: 3, c: 2, r: 1 };
    const weeks = run({
      '2026-03-02': { ...row, sessions: 1, reviewQueues: { test: { due: 0, done: 0 } } },
      '2026-03-08': { ...row, sessions: 2, reviewQueues: { test: { due: 4, done: 1 }, other: { due: 3, done: 2 } } },
      '2026-03-09': row, '2026-03-10': { ...row, sessions: 0.5 },
      '2026-03-16': { ...row, sessions: 9 },
    });
    ok('the completed week counts only the sessions it recorded; a legacy week is unknown',
      show(weeks.map(({ sessions }) => sessions)) === '[3,null]', show(weeks));
    ok('the report adds only observed queues across banks and preserves missing weeks',
      show(weeks.map(({ reviewsDue, dueReviewsDone, daysWithDueSnapshots }) =>
        [reviewsDue, dueReviewsDone, daysWithDueSnapshots])) === '[[7,3,2],[null,null,0]]', show(weeks));
    ok('completion rate uses the matching due reviews and the summed due queue',
      weeks[0].dueReviewCompletionRate === 3 / 7 && weeks[1].dueReviewCompletionRate === null, show(weeks));
    const zero = run({
      '2026-03-02': { ...row, reviewQueues: { test: { due: 3, done: 0 } } },
      '2026-03-09': { ...row, reviewQueues: { test: { due: 0, done: 0 } } },
    });
    ok('zero completed reviews is measured and an empty queue has no completion rate',
      zero[0].dueReviewCompletionRate === 0 && zero[1].dueReviewCompletionRate === null, show(zero));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

head('an exam date is a real day');
{
  ok('a real day', P.examDay('2026-06-15') === true);
  ok('29 February in a leap year, and not in another', P.examDay('2028-02-29') === true && P.examDay('2027-02-29') === false);
  ok('not 31 April, not a month 13, not an unpadded day, not a number', P.examDay('2026-04-31') === false && P.examDay('2026-13-01') === false
     && P.examDay('2026-6-15') === false && P.examDay(20260615) === false);
  ok('and a restore drops an exam date that is not a day, keeping the rest', (restore(Object.assign(copy(GOOD), { examDate: '2026-02-30' })).state || {}).examDate === null);
}

head('the page\'s names are the calls into this');
{
  /* Read with its comments blanked: the shell explains itself, and quotes what is looked for. */
  const page = blankComments(read('app/systole.html'));
  const once = text => page.split(text).length - 1 === 1;
  const lines = [
    'const statRecord=v=>ProgressData.record(v);',
    'function statEntryOk(k,v,key){ return ProgressData.entryOk(k,v,key); }',
    'function usableStats(raw){ return ProgressData.usable(raw); }',
    'function progressFromBackup(raw){ return ProgressData.fromBackup(raw); }',
    'function validExamDate(v){ return ProgressData.examDay(v); }',
  ];
  const missing = lines.filter(l => !once(l));
  ok('each old name is one line handing over what it was given', missing.length === 0, missing.join(' | ') || 'all five');
  ok('and the table and its day are no longer the page\'s own', !/const STAT_ENTRY\s*=|const statDay\s*=/.test(page));
  const at = m => page.indexOf('@@SLOT[src:src/core/' + m + '.js]@@');
  const slot = at('progressdata');
  ok('the module is written into the page once, after FSRS, MockExam and FlagSet and above every name that calls it', slot >= 0
     && page.indexOf('@@SLOT[src:src/core/progressdata.js]@@', slot + 1) < 0 && ['fsrs', 'mockexam', 'flagset', 'heldback'].every(m => at(m) >= 0 && at(m) < slot)
     && ['const statRecord=', 'function statEntryOk(', 'function usableStats(', 'function progressFromBackup(', 'function validExamDate('].every(t => page.indexOf(t) > slot),
     slot < 0 ? 'no slot' : 'slot at ' + slot);
}

head('moved from the page in E1, part 7l: the streak, and the day\'s answers, ratings and sessions');
{
  /* Run in a context of their own, with a clock held still: the backup reminder is a timer. */
  const world = (S, today = '2026-03-08') => {
    const log = [], c = { setTimeout: (f, ms) => { log.push('timer ' + ms); f(); } };
    vm.createContext(c); vm.runInContext(read('src/core/progressdata.js'), c);
    const env = { S: () => S, todayISO: () => today, addDays: (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); },
      toast: m => log.push('toast ' + m) };
    return { P: c.ProgressData || {}, env, S, log, c };
  };
  const safe = f => { try { f(); return ''; } catch (e) { return 'THREW ' + e.message; } };
  { const a = world({ lastReviewDay: '2026-03-07', reviewStreak: 4 }); const e1 = safe(() => a.P.bumpStreak(a.env));
    const b = world({ lastReviewDay: '2026-03-05', reviewStreak: 4 }); const e2 = safe(() => b.P.bumpStreak(b.env));
    const c = world({ lastReviewDay: '2026-03-08', reviewStreak: 4 }); const e3 = safe(() => c.P.bumpStreak(c.env));
    ok('a review the day after the last adds a day to the streak; after a gap it starts again at one; twice in a day changes nothing',
       !e1 && !e2 && !e3 && a.S.reviewStreak === 5 && a.S.lastReviewDay === '2026-03-08' && b.S.reviewStreak === 1 && b.S.lastReviewDay === '2026-03-08' && c.S.reviewStreak === 4,
       e1 + e2 + e3 + show([a.S, b.S, c.S])); }
  { const w = world({ daily: {}, sinceBackup: 0 }); const e = safe(() => { w.P.logAnswer(true, w.env); w.P.logAnswer(false, w.env); });
    ok('an answer counts on the day, a right one twice over, and since the last backup', !e && show(w.S.daily) === show({ '2026-03-08': { a: 2, c: 1, r: 0 } }) && w.S.sinceBackup === 2 && w.log.length === 0, e + show(w.S) + show(w.log));
    const r = world({ daily: {}, sinceBackup: 149 }); const e2 = safe(() => r.P.logAnswer(true, r.env));
    ok('and the hundred-and-fiftieth since the last backup is told to back up, after a moment', !e2 && r.S.sinceBackup === 150 && r.log[0] === 'timer 900' && /^toast 150 answers since your last backup/.test(r.log[1] || ''), e2 + show(r.log)); }
  { /* and by the calendar: 150 answers can take a slow month */
    const at = iso => new Date(iso + 'T09:00:00').getTime(), old = { '2026-02-20': { a: 5, c: 3, r: 0 } };
    const told = (S, n = 1) => { const w = world(Object.assign({ sinceBackup: 3 }, S)); w.c.FSRS = ctx.FSRS; const e = safe(() => { for (let i = 0; i < n; i++) w.P.logAnswer(true, w.env); }); return e || w.log.filter(x => /^toast/.test(x)).join(' | '); };
    const stale = told({ daily: {}, lastBackup: at('2026-02-20') }), twice = told({ daily: {}, lastBackup: at('2026-02-20') }, 5), fresh = told({ daily: {}, lastBackup: at('2026-02-23') }),
      never = told({ daily: Object.assign({}, old) }), first = told({ daily: {} });
    ok('a backup over a fortnight old is named, with its age, at the first answer of a day and only then', /^toast Your last backup was 16 days ago/.test(stale) && twice === stale && fresh === '', show([stale, twice, fresh]));
    ok('and so is never having made one, counted from the first day of study', /^toast 16 days of study and no backup yet/.test(never) && first === '', show([never, first])); }
  { const w = world({ daily: { '2026-03-08': { a: 3, c: 2 } } }); const n = world({ daily: {} });
    const e = safe(() => { w.P.logRated(w.env); w.P.logRated(w.env); n.P.logRated(n.env); });
    ok('a rating counts on the day, from none on an older record, and makes a day that had none', !e && w.S.daily['2026-03-08'].r === 2 && w.S.daily['2026-03-08'].a === 3 && show(n.S.daily) === show({ '2026-03-08': { a: 0, c: 0, r: 1 } }), e + show([w.S.daily, n.S.daily])); }
  { const w = world({ daily: { '2026-03-08': { a: 3, c: 2, r: 1, sessions: 1 } } }); const n = world({ daily: {} });
    const e = safe(() => { w.P.logStudyCompletion(w.env); n.P.logStudyCompletion(n.env); });
    ok('a session finished counts on the day, and makes a day that had none', !e && w.S.daily['2026-03-08'].sessions === 2 && show(n.S.daily) === show({ '2026-03-08': { a: 0, c: 0, sessions: 1 } }), e + show([w.S.daily, n.S.daily])); }
  const page = blankComments(read('app/systole.html'));
  const LINES = ['function bumpStreak(){ ProgressData.bumpStreak(PROGRESS_LOG_ENV); }', 'function logAnswer(ok){ ProgressData.logAnswer(ok,PROGRESS_LOG_ENV); }',
    'function logRated(){ ProgressData.logRated(PROGRESS_LOG_ENV); }', 'function logStudyCompletion(){ ProgressData.logStudyCompletion(PROGRESS_LOG_ENV); }'];
  ok('the page keeps the four as one line each into ProgressData, over PROGRESS_LOG_ENV', LINES.every(l => page.split(l).length === 2), LINES.filter(l => page.split(l).length !== 2).join(' | '));
  const ENV = 'const PROGRESS_LOG_ENV={S:()=>S,todayISO:()=>todayISO(),addDays:(d,n)=>addDays(d,n),toast:m=>toast(m)};';
  const MOD = blankComments(read('src/core/progressdata.js'));
  const asked = [...new Set([...MOD.slice(MOD.indexOf('function bumpStreak(env)')).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  ok('PROGRESS_LOG_ENV lends the page\'s own names, and they are what the four ask of env', page.split(ENV).length === 2 && show(asked) === show(['S', 'addDays', 'toast', 'todayISO']), show(asked));
  ok('and the bodies are no longer the page\'s', !page.includes("setTimeout(()=>toast('150 answers") && !page.includes('S.reviewStreak = (S.lastReviewDay===addDays(t,-1))'));
}

head('two local study weeks, including the spring and autumn clock changes');
async function outcomes() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'systole-weeks-'));
  const originalTZ = process.env.TZ;
  try {
    const { report } = require('../scripts/study-activity.js');
    const plain = path.join(dir, 'plain.json'), sealed = path.join(dir, 'sealed.json');
    const phrase = 'invented test phrase';
    const decode = async () => phrase;
    for (const tz of ['UTC', 'America/New_York']) {
      process.env.TZ = tz;
      for (const [first, second, asOf] of [['2026-03-02', '2026-03-09', '2026-03-16'],
                                          ['2026-10-26', '2026-11-02', '2026-11-09']]) {
        const label = tz + ' ' + first;
        const local = day => new Date(day + 'T00:00:00').getTime();
        const daily = {}, log = [];
        const sample = { v: 6, stats: { daily }, log };
        const answer = (t, ok) => ({ t, ok, cf: 3, m: 'review-answer', id: 'secret-fixture' });
        for (let i = 0; i < 14; i++) {
          const date = new Date(first + 'T12:00:00');
          date.setDate(date.getDate() + i);
          const key = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
          daily[key] = { sessions: i < 7 ? 1 : 2, r: 5, reviewQueues: { bank: { due: 4, done: i < 7 ? 4 : 2 } } };
        }
        for (const start of [first, second]) {
          for (let i = 0; i < 11; i++) log.push(answer(local(start) + i * 60000, i >= (start === first ? 2 : 5)));
        }
        log.push(answer(local(second) - 1, 0), answer(local(asOf) - 1, 0),
          answer(local(first) - 1, 1), answer(local(asOf), 0), { ...answer(local(first), 0), m: 'exam' });
        const measure = async () => {
          fs.writeFileSync(plain, JSON.stringify(sample));
          return report(plain, asOf, () => { throw new Error('unexpected prompt'); });
        };
        const result = await measure();
        fs.writeFileSync(sealed, JSON.stringify(await globalThis.BackupCrypto.encrypt(JSON.stringify(sample), phrase)));
        const opened = await report(sealed, asOf, decode);
        ok(label + ' encrypted and plain reports agree and omit identities', show(opened) === show(result) &&
          !show(result).includes('secret-fixture') && !show(result).includes(phrase));
        const [a,b] = result.weeks;
        ok(label + ' counts full calendar weeks and separates ratings from due completions',
          result.timeZone === tz && a.start === first && b.start === second && a.sessions === 7 && b.sessions === 14 &&
          a.reviewsDone === 35 && b.reviewsDone === 35 && a.daysWithDueSnapshots === 7 && b.daysWithDueSnapshots === 7 &&
          a.dueReviewCompletionRate === 1 && b.dueReviewCompletionRate === 0.5);
        ok(label + ' Certain answers respect week edges and exclude mocks', a.certainAnswers === 12 &&
          b.certainAnswers === 12 && a.certainAndWrongRate === 0.25 && b.certainAndWrongRate === 0.5);
        ok(label + ' when both measures worsen, select just due reviews', result.nextFocus === 'review-completion');
        for (const row of Object.values(daily)) row.reviewQueues.bank.done = 4;
        ok(label + ' steady completion isolates a calibration decline', (await measure()).nextFocus === 'confidence-calibration');
        log.splice(11, 1);
        const sparse = await measure();
        ok(label + ' 11 Certain answers are insufficient for a decision',
          sparse.weeks[1].certainAnswers === 11 && sparse.weeks[1].certainAndWrongRate === null && sparse.nextFocus === null);
        log.splice(11, 0, answer(local(second), 0));
        delete daily[second].reviewQueues;
        const gap = await measure();
        ok(label + ' a missing snapshot leaves only the observed total and defers the decision',
          gap.weeks[1].reviewsDue === 24 && gap.weeks[1].daysWithDueSnapshots === 6 && gap.nextFocus === null);
        for (const row of Object.values(daily)) row.reviewQueues = { bank: { due: 0, done: 0 } };
        const zero = await measure();
        ok(label + ' an empty queue is observed but has no rate or decision',
          zero.weeks[0].reviewsDue === 0 && zero.weeks[0].dueReviewCompletionRate === null && zero.nextFocus === null);
      }
    }
  } finally {
    if (originalTZ === undefined) delete process.env.TZ; else process.env.TZ = originalTZ;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

outcomes().catch(() => { ok('two-week local report completed', false); }).finally(() => {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
});
