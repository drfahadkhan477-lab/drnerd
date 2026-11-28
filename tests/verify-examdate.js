#!/usr/bin/env node
/*
 * The exam date on the Study screen: set it once, see the countdown, keep it.
 *
 *   node tests/verify-examdate.js build/synthetic/systole.html
 *
 * src/core/studyplan.js turns a date into a forecast and is held by verify-plan-pure. This holds the
 * part that is the app's: the field on the plan card, what it stores, and what survives a reload.
 *   · with no date there is a field, no countdown, no Clear button, and the forecast offers to take one;
 *   · choosing a date through the field stores it in the saved blob and shows the days left, counted
 *     here from the calendar and not from the app's own helper;
 *   · the forecast sentence uses it, a reload keeps it, today / tomorrow / a past date are worded so;
 *   · Clear removes it from the screen and from storage;
 *   · a date that is not a real day is refused, and a saved blob holding junk loads as no date.
 */
'use strict';
const path = require('path');
const { launch } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted, onScreen, quiet, settled } = require('./_render.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-examdate.js <build.html>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

(async () => {
  const browser = await launch();
  const errors = [], events = [];
  onDeath(() => ({ section, checks: passed + failed, errors, events: events.length ? events.join(', ') : 'none' }));
  const page = watch(await browser.newPage({ viewport: { width: 430, height: 1000 } }), events, 'main');
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  await booted(page);

  /* A day n from today, written from the calendar: the page's own date helpers are what is under test. */
  const inDays = n => page.evaluate(n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }, n);
  const toStudy = async () => {
    await page.evaluate(() => goStudy());
    await onScreen(page, 'study', { marker: '#planCard' });
    await quiet(page);
  };
  const read = () => page.evaluate(() => ({
    has: !!document.getElementById('examDate'), val: (document.getElementById('examDate') || {}).value,
    clear: !!document.getElementById('examClear'), left: (document.getElementById('examLeft') || {}).textContent || '',
    ready: (document.getElementById('planReady') || {}).textContent || '',
    stored: (() => { try { return JSON.parse(localStorage.getItem(KEY)).examDate; } catch (_) { return 'unreadable'; } })(),
    mem: S.examDate,
    h: (document.getElementById('examDate') || {}).offsetHeight || 0,
  }));
  /* Enough seen questions that the forecast says something (it will not under twenty). */
  await page.evaluate(() => {
    S.srs = {}; S.chStats = {}; S.missed = new Set(); S.daily = {}; S.examDate = null;
    POOL.slice(0, 30).forEach(q => { S.srs[q.id] = { difficulty: 5, stability: 3, ivl: 3, reps: 1, lapses: 0, due: '2099-01-01', last: todayISO(), sv: 1 }; });
    save();
  });

  head('no date yet');
  await toStudy();
  let r = await read();
  ok('the plan card has an exam-date field, at least 44 px tall', r.has && r.h >= 44, r.h + ' px');
  ok('no countdown and no Clear button without a date', r.left === '' && r.clear === false, JSON.stringify({ left: r.left, clear: r.clear }));
  ok('the forecast offers to take one', /exam date/i.test(r.ready), r.ready);
  ok('nothing is stored', r.stored == null && r.mem === null, JSON.stringify({ s: r.stored, m: r.mem }));

  head('choosing a date');
  const d30 = await inDays(30);
  await page.fill('#examDate', d30);
  await page.dispatchEvent('#examDate', 'change');
  await settled(page, () => S.examDate !== null, { label: 'the chosen date to reach S.examDate' });
  await onScreen(page, 'study', { marker: '#examClear' });
  r = await read();
  ok('the date is stored in the saved blob', r.stored === d30 && r.mem === d30, JSON.stringify({ s: r.stored, m: r.mem, want: d30 }));
  ok('the countdown counts the days from the calendar', r.left === '30 days to your exam', r.left);
  ok('the forecast sentence uses the date', /30 days left/.test(r.ready), r.ready);
  ok('the field shows the date and Clear appears', r.val === d30 && r.clear === true);

  head('it survives a reload');
  await page.reload({ waitUntil: 'load', timeout: 200000 });   // the real build is ~90 MB: not Playwright's 30 s default
  await booted(page);
  await toStudy();
  r = await read();
  ok('after a reload the date is still there, on the field and in the countdown', r.val === d30 && r.left === '30 days to your exam', JSON.stringify({ v: r.val, l: r.left }));

  head('today, tomorrow, and a date gone by');
  for (const [n, want] of [[1, 'Your exam is tomorrow'], [0, 'Your exam is today'], [-3, 'Your exam date has passed']]) {
    const d = await inDays(n);
    await page.evaluate(d => setExamDate(d), d);
    await onScreen(page, 'study', { marker: '#examClear' });
    r = await read();
    ok(`${n === 1 ? 'tomorrow' : n === 0 ? 'today' : 'three days ago'} reads "${want}"`, r.left === want, r.left);
  }

  head('clearing it');
  await page.click('#examClear');
  await settled(page, () => S.examDate === null, { label: 'Clear to empty S.examDate' });
  await onScreen(page, 'study', { marker: '#planCard' });
  r = await read();
  ok('Clear removes the date from the screen and from storage', r.left === '' && r.clear === false && r.val === '' && r.stored == null, JSON.stringify(r));

  head('what is not a date');
  const keep = await inDays(10);
  await page.evaluate(d => setExamDate(d), keep);
  await page.evaluate(() => setExamDate('2099-02-30'));
  ok('a day that does not exist (30 February) is refused, and the date already set stays', (await read()).mem === keep);
  await page.evaluate(() => setExamDate('next week'));
  ok('free text is refused, and the date already set stays', (await read()).mem === keep);
  await page.evaluate(() => { const b = JSON.parse(localStorage.getItem(KEY)); b.examDate = 'banana'; localStorage.setItem(KEY, JSON.stringify(b)); });
  await page.reload({ waitUntil: 'load', timeout: 200000 });   // the real build is ~90 MB: not Playwright's 30 s default
  await booted(page);
  await toStudy();
  r = await read();
  ok('a saved blob holding junk loads as no date, and the screen is intact', r.mem === null && r.has === true && r.left === '', JSON.stringify({ m: r.mem, has: r.has }));

  head('saved dates must be real calendar days');
  for (const invalid of ['2099-02-30', '2099-13-01', '2100-02-29']) {
    await page.evaluate(v => { const b = JSON.parse(localStorage.getItem(KEY)); b.examDate = v; localStorage.setItem(KEY, JSON.stringify(b)); }, invalid);
    await page.reload({ waitUntil: 'load', timeout: 200000 });
    await booted(page);
    await toStudy();
    r = await read();
    ok('saved impossible date ' + invalid + ' loads without a misleading countdown', r.mem === null && r.has && r.left === '' && !r.clear);
  }
  const restored = await page.evaluate(() => ['2099-02-30', '2099-13-01', '2100-02-29'].map(examDate => progressFromBackup({ examDate }).examDate));
  ok('backup dates are checked against the calendar before restoration', restored.every(d => d === null));
  const leap = await page.evaluate(() => progressFromBackup({ examDate: '2028-02-29' }).examDate);
  ok('a real leap day survives backup restoration', leap === '2028-02-29');

  head('a stored deck when an exam is brought forward');
  const tomorrow = await inDays(1), yesterday = await inDays(-1), later = await inDays(90);
  const ids = await page.evaluate(({tomorrow,yesterday,later}) => {
    const a=POOL[0], b=POOL.find(q=>q.ch!==a.ch), c=POOL.find(q=>q!==a&&q!==b);
    S.srs={};
    S.srs[a.id]={due:later,last:yesterday,stability:1,difficulty:5,ivl:90};
    S.srs[b.id]={due:later,last:yesterday,stability:3,difficulty:5,ivl:90};
    /* Its recall holds past the exam, so the deadline leaves it where it is. */
    S.srs[c.id]={due:later,last:yesterday,stability:500,difficulty:5,ivl:90};
    Blueprint.weights={[a.ch]:1,[b.ch]:10};
    setExamDate(tomorrow);
    return [b.id,a.id];
  },{tomorrow,yesterday,later});
  const deck = await page.evaluate(() => ({
    due:dueQuestions().map(q=>q.id), plan:planNow(5).items.slice(0,2).map(q=>q.id),
    today:forecast7()[0].n, raw:Object.values(S.srs).map(c=>c.due)
  }));
  ok('old cards whose recall would fall short appear in the exam-eve queue, plan and forecast, and one whose recall holds does not, all keeping their saved dates',
    JSON.stringify(deck.due)===JSON.stringify(ids) && JSON.stringify(deck.plan)===JSON.stringify(ids) &&
    deck.today===2 && deck.raw.every(d=>d===later), JSON.stringify(deck));
  const workload = await page.evaluate(yesterday => {
    const overdue = POOL.find(q => !Object.prototype.hasOwnProperty.call(S.srs, q.id));
    S.srs[overdue.id] = { due: yesterday };
    S.srs['invented:other-bank-a'] = { due: todayISO() };
    S.srs['invented:other-bank-b'] = { due: todayISO() };
    try {
      return { today: forecast7()[0].n, queue: dueQuestions().length };
    } finally {
      delete S.srs[overdue.id];
      delete S.srs['invented:other-bank-a'];
      delete S.srs['invented:other-bank-b'];
    }
  }, yesterday);
  ok('Progress Today matches the exam-aware review queue with overdue cards and another bank’s saved schedules',
    workload.today === 3 && workload.queue === 3, JSON.stringify(workload));
  await page.evaluate(() => startQuiz(null,'due'));
  await onScreen(page,'quiz',{marker:'.q-card'});
  ok('starting the actual review preserves weighted risk order ahead of new cards',
    JSON.stringify(await page.evaluate(()=>S.questions.slice(0,2).map(q=>q.id)))===JSON.stringify(ids));
  /* The card as it stood, and what Easy gives it with the exam and without:
     the exam's 95% shortens the interval, and its recall holds to the exam,
     so the deadline does not pull it to exam day. */
  const easyFor = await page.evaluate(id => { const c = S.srs[id], t = todayISO();
    const exam = FSRS.update(c, 4, t, id, S.examDate), none = FSRS.update(c, 4, t, id, null);
    return { words: fmtInterval(exam.ivl), due: exam.due, ivl: exam.ivl, none: none.ivl }; }, ids[0]);
  await page.evaluate(()=>selectOpt(S.questions[S.qIdx].ci));
  const easy=page.locator('.rate-btn[data-grade="4"]');
  await easy.waitFor();
  ok('the Easy rating previews the interval at the exam\'s retention', easyFor.ivl < easyFor.none &&
    (await easy.locator('.rate-sched').innerText())===easyFor.words, JSON.stringify(easyFor));
  await easy.click();
  const stored = await page.evaluate(id => JSON.parse(localStorage.getItem(KEY)).srs[id], ids[0]);
  ok('tapping Easy saves the previewed day and the new scheduler version', stored.due===easyFor.due && stored.ivl===easyFor.ivl && stored.sv===4);
  const practice = await page.evaluate(() => {
    const q=POOL.find(q=>!S.srs[q.id]);
    S.flagged=new Set([q.id]);
    startQuiz(null,'flagged');
    selectOpt(q.ci);
    return S.srs[q.id];
  });
  const atExam = await page.evaluate(c => c ? [FSRS.ivl(c.stability, 0.95), FSRS.ivl(c.stability, 0.9)] : [], practice);
  ok('a first correct quiz answer also schedules by the exam\'s retention', !!practice && practice.ivl===atExam[0] && atExam[0]<atExam[1],
    JSON.stringify({ ivl: practice && practice.ivl, atExam }));
  await page.evaluate(()=>goPractice());
  await onScreen(page,'practice',{marker:'#plabRoot [data-kind="tracings"]'});
  await page.click('#plabRoot [data-kind="tracings"]');
  const labId = await page.evaluate(()=>window.__lab.state().item);
  await page.click(`.plab-option[data-id="${labId}"]`);
  const labCard = await page.evaluate(id=>JSON.parse(localStorage.getItem(LabProgress.KEY)).cards[id],labId);
  const labAtExam = await page.evaluate(c => c ? [FSRS.ivl(c.stability, 0.95), FSRS.ivl(c.stability, 0.9)] : [], labCard);
  ok('a correct Practice Lab answer saves its card at the exam\'s retention', !!labCard && labCard.ivl===labAtExam[0] && labAtExam[0]<labAtExam[1],
    JSON.stringify({ ivl: labCard && labCard.ivl, labAtExam }));
  await page.evaluate(()=>setExamDate(''));
  ok('clearing the exam restores the old due date for the card still to review',
    await page.evaluate(({id,later})=>S.srs[id].due===later && !dueQuestions().some(q=>q.id===id), {id:ids[1],later}));

  ok('nothing threw throughout', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
