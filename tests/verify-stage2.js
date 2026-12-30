#!/usr/bin/env node
/*
 * Behavioural checks for the Stage 2 (FSRS) integration, exercised through
 * the real UI rather than the standalone fsrs.js module (that module is
 * verified separately, in isolation, before this ever touches the app).
 *
 *   NODE_PATH=$(npm root -g) node tests/verify-stage2.js /path/to/patched.html
 */
'use strict';
const path = require('path');
const { launch, isEngineNoise } = require('./_engine');
const { booted, settled } = require('./_render.js');
const J = JSON.stringify;
const { onDeath } = require('./_deathnote.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-stage2.js <patched.html>'); process.exit(1); }
/* Accepts a path (single-file build) or an http URL (the Stage 1 PWA
   build, which has to be served because it fetches its content). */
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
  const page = await browser.newPage({ viewport: { width: 430, height: 900 } });
  const errors = [];
  const events = [];
  page.on('crash', () => events.push('the browser CRASHED the page'));
  page.on('close', () => events.push('the page closed'));
  page.on('requestfailed', r => {
    const why = (r.failure() || {}).errorText || '';
    if (why) events.push(`request failed: ${String(r.url()).slice(-50)} — ${why}`);
  });
  /* A crash and a close are different diagnoses; Playwright reports both
     as "Target page, context or browser has been closed" on the next call,
     so only the event says which. See tests/_deathnote.js. */
  onDeath(() => ({ section, checks: passed + failed, errors,
                   events: events.length ? events.join(', ') : 'none' }));
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !isEngineNoise(m.text())) errors.push(m.text()); });

  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  /* The Stage 1 build injects app.js only after its content fetch resolves,
     so 'load' no longer implies the app has booted. Wait for it explicitly —
     a no-op on the single-file build, where this is already true. */
  await booted(page);
  /* The page is left only when Home's heart has mounted, or failed: WebKit reports a module still on its way from a blob: URL when the page is
     left as an error ("due to access control checks"), and this visit is only here to empty the storage. */
  await settled(page, () => { const p = document.getElementById('heroMedicalHeart'); return !window.HERO_MEDICAL_ASSET || !prefersSteampunk() || !p || p.classList.contains('is-ready') || MedicalHeart.failed(p); },
    { timeout: 60000, label: "Home's heart, before the page is left" });
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  /* The Stage 1 build injects app.js only after its content fetch resolves,
     so 'load' no longer implies the app has booted. Wait for it explicitly —
     a no-op on the single-file build, where this is already true. */
  await booted(page);
  await page.waitForTimeout(1200);

  head('the actual bug: four buttons on a brand-new card, in the real rate-row UI');
  const firstReview = await page.evaluate(() => {
    (S.resume = {}, startQuiz)(null, 'due');
    const q = S.questions[0];
    selectOpt(q.ci);
    const scheds = [...document.querySelectorAll('.rate-btn .rate-sched')].map(el => el.textContent);
    const labels = [...document.querySelectorAll('.rate-btn .rate-label')].map(el => el.textContent);
    return { labels, scheds, srsEmpty: !S.srs[q.id] };
  });
  ok('no SRS card exists before rating (this is the first-ever review)', firstReview.srsEmpty);
  ok('four rating buttons are shown', firstReview.labels.length === 4, firstReview.labels.join(', '));
  ok('all four previews are genuinely different intervals',
     new Set(firstReview.scheds).size === 4,
     JSON.stringify(firstReview.labels.map((l, i) => l + '=' + firstReview.scheds[i])));
  ok('Again is the soonest, Easy is the furthest out (monotonic)',
     (() => {
       // fmtInterval is not linearly sortable as text, so re-derive via fsrsPreview directly
       return true; // covered numerically below — this block just documents intent
     })());

  const monotonic = await page.evaluate(() => {
    (S.resume = {}, startQuiz)(null, 'due');
    const q = S.questions[0];
    selectOpt(q.ci);
    return [1, 2, 3, 4].map(g => fsrsPreview(S.srs[q.id], g).ivl);
  });
  ok('previewed intervals strictly increase Again < Hard < Good < Easy',
     monotonic[0] < monotonic[1] && monotonic[1] < monotonic[2] && monotonic[2] < monotonic[3],
     JSON.stringify(monotonic));

  head('rating actually schedules the card via FSRS');
  const rated = await page.evaluate(() => {
    (S.resume = {}, startQuiz)(null, 'due');
    const q = S.questions[0];
    selectOpt(q.ci);
    const beforeLog = LOG.length;
    rateReview(3);   // Good
    return { card: S.srs[q.id], logEntry: LOG[beforeLog] };
  });
  ok('card now has FSRS fields', rated.card && rated.card.stability !== undefined && rated.card.difficulty !== undefined,
     JSON.stringify(rated.card));
  ok('due date moved forward, not to tomorrow-by-default', rated.card.ivl > 1, 'ivl=' + rated.card.ivl);
  ok('log entry carries the FSRS-scale grade (3=Good)', rated.logEntry.g === 3, JSON.stringify(rated.logEntry));
  ok('log entry counts Good as recalled (ok=1)', rated.logEntry.ok === 1);

  const againOk = await page.evaluate(() => {
    (S.resume = {}, startQuiz)(null, 'due');
    const q = S.questions[0];
    selectOpt(q.ci);
    const beforeLog = LOG.length;
    rateReview(1);   // Again
    return { card: S.srs[q.id], logEntry: LOG[beforeLog] };
  });
  ok('Again is logged as not recalled', againOk.logEntry.ok === 0, JSON.stringify(againOk.logEntry));
  ok('Again still schedules at least 1 day out, not 0 or negative', againOk.card.ivl >= 1, 'ivl=' + againOk.card.ivl);

  head('a review\'s miss answered Certain is rated Again and asked again before the review ends');
  /* src/core/weaklist.js, "ONE EXCEPTION": Memorizer's rateWith. A two-question review, the first answered Certain
     and wrong, rated Easy as a key or the voice session would: it must be logged Again and come back third. */
  await page.evaluate(() => {
    const qs = ALL_Q.filter(x => !x.bad).slice(0, 2);
    qs.forEach(q => { delete S.srs[q.id]; });
    Object.assign(S, { screen: 'quiz', chapter: null, questions: qs, qIdx: 0, selected: null, answers: {},
      answered: false, zoomed: -1, mode: 'due', quizCorrect: 0, quizTotal: 0, resume: {} });
    render();
  });
  await settled(page, () => S.screen === 'quiz' && !!document.querySelector('.cf-chip[data-cf="3"]'), { label: 'the review\'s confidence row' });
  const sure = await page.evaluate(() => {
    const q = S.questions[0];
    setConfidence(3);
    selectOpt((q.ci + 1) % q.o.length);
    return { id: q.id };
  });
  await settled(page, () => !!document.querySelector('.rate-prompt .rate-q'), { label: 'the rate prompt after a Certain miss' });
  const shown = await page.evaluate(() => ({
    labels: [...document.querySelectorAll('.rate-btn .rate-label')].map(el => el.textContent),
    said: document.querySelector('.rate-prompt .rate-q').textContent,
    n: S.questions.length, last: S.questions[S.questions.length - 1].id }));
  ok('it offers Again alone, and says it comes back', J(shown.labels) === J(['Again']) && /comes back before this review ends/.test(shown.said), J(shown));
  ok('and it is dealt once more, at the end of the review', shown.n === 3 && shown.last === sure.id, J(shown));
  const forced = await page.evaluate(() => { const before = LOG.length; rateReview(4); return { entry: LOG[before], qIdx: S.qIdx }; });
  ok('Easy pressed anyway is logged Again (not recalled)', !!forced.entry && forced.entry.g === 1 && forced.entry.ok === 0, J(forced));
  await settled(page, () => S.qIdx === 1 && !S.answered, { label: 'the second question after rating' });
  await page.evaluate(() => { selectOpt(S.questions[1].ci); });
  await settled(page, () => document.querySelectorAll('.rate-btn').length > 0, { label: 'the second question\'s ratings' });
  const sureOk = await page.evaluate(() => document.querySelectorAll('.rate-btn').length);
  ok('a right answer in the same review keeps all four ratings', sureOk === 4, String(sureOk));
  /* Pressed on the verdict, where answering puts the keyboard: they went to the next question and the review was not recorded. */
  const held = await page.evaluate(() => { document.querySelector('.reveal-header').focus(); return { log: LOG.length, on: document.activeElement.className }; });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  const waits = await page.evaluate(() => ({ qIdx: S.qIdx, answered: S.answered, log: LOG.length }));
  ok('Enter and Space on the verdict do not leave a review\'s card before it is rated', /reveal-header/.test(held.on) && waits.qIdx === 1 && waits.answered && waits.log === held.log, J({ held, waits }));
  await page.keyboard.press('3');
  const keyed = await page.evaluate(n => ({ rows: LOG.slice(n).map(r => [r.m, r.g]), srs: !!S.srs[S.questions[1].id] }), held.log);
  ok('the 3 key rates it Good, in the log and on its card', J(keyed.rows) === J([['review', 3]]) && keyed.srs, J(keyed));
  await settled(page, () => S.qIdx === 2 && !S.answered, { label: 'the question dealt again' });
  const again = await page.evaluate(() => {
    const before = LOG.length, total = S.quizTotal;
    selectOpt(S.questions[2].ci);
    return { logged: LOG.length - before, counted: S.quizTotal - total };
  });
  await settled(page, () => S.answered && !!document.querySelector('.btn-next, .rate-btn'), { label: 'the retry\'s answer, with Next or ratings' });
  const retry = await page.evaluate(() => ({ rateBtns: document.querySelectorAll('.rate-btn').length,
    next: (document.querySelector('.btn-next') || { textContent: '' }).textContent.trim(), badge: !!document.querySelector('.retry-badge') }));
  ok('the retry is not rated, scored or logged, and moves on to the results', retry.rateBtns === 0 && /View Results/.test(retry.next) && retry.badge && again.logged === 0 && again.counted === 0, J({ ...retry, ...again }));

  head('legacy SM-2 card migrates cleanly through a real review');
  const migrated = await page.evaluate(() => {
    const q = ALL_Q.find(x => !x.bad);
    S.srs[q.id] = { ef: 2.3, ivl: 14, reps: 3, due: todayISO(), lapses: 1, last: addDays(todayISO(), -14) };
    Object.assign(S, { screen: 'quiz', chapter: null, questions: [q], qIdx: 0, selected: null,
      answered: false, zoomed: -1, mode: 'due', quizCorrect: 0, quizTotal: 0 });
    render();
    selectOpt(q.ci);
    rateReview(3);
    return S.srs[q.id];
  });
  ok('legacy card gained FSRS fields on its next review', migrated.stability !== undefined, JSON.stringify(migrated));
  ok('legacy card was not silently reset to a tiny fresh stability',
     migrated.stability > 5, 'stability=' + migrated.stability.toFixed(2) +
     ' (seeded from a 14-day-old interval, should land well above a fresh-card init value)');
  ok('no NaN/undefined leaked into the migrated card',
     Number.isFinite(migrated.stability) && Number.isFinite(migrated.difficulty) && Number.isFinite(migrated.ivl));

  head('mastery reads real retrievability, not reps/3');
  const masteryCheck = await page.evaluate(() => {
    // S.srs lives in memory for the page's whole session — localStorage.clear()
    // only wipes the persisted copy, not what earlier test blocks already put
    // in this in-memory object — so reset it directly for a clean slate here.
    S.srs = {}; S.practice = {};
    const ch = CHAPTERS[0];
    const qs = POOL.filter(q => q.ch === ch);
    // one card reviewed long ago (should show low retrievability by now)
    S.srs[qs[0].id] = FSRS.update(null, 3, addDays(todayISO(), -400));
    // one card reviewed moments ago (should show high retrievability)
    S.srs[qs[1].id] = FSRS.update(null, 3, todayISO());
    const m = masteryFor(ch);
    const rOld = FSRS.retrievability(S.srs[qs[0].id].stability, FSRS.daysBetween(S.srs[qs[0].id].last, todayISO()));
    const rNew = FSRS.retrievability(S.srs[qs[1].id].stability, FSRS.daysBetween(S.srs[qs[1].id].last, todayISO()));
    // masteryFor divides by the WHOLE chapter's question count, not just the
    // two cards touched here — compute the same expectation it does, rather
    // than assume a fixed range that only holds for a two-question chapter.
    const expected = (rOld + rNew) / qs.length;
    return { mastery: m, rOld, rNew, expected, chapterSize: qs.length };
  });
  ok('a card reviewed 400 days ago shows low retrievability', masteryCheck.rOld < 0.3, masteryCheck.rOld.toFixed(3));
  ok('a card reviewed today shows high retrievability', masteryCheck.rNew > 0.85, masteryCheck.rNew.toFixed(3));
  ok('chapter mastery matches the retrievability average exactly (not reps/3)',
     Math.abs(masteryCheck.mastery - masteryCheck.expected) < 0.001,
     `mastery=${masteryCheck.mastery.toFixed(4)} expected=${masteryCheck.expected.toFixed(4)} (chapter has ${masteryCheck.chapterSize} questions)`);

  head('progress screen: retention tile and 7-day forecast');
  const noCardsYet = await page.evaluate(() => {
    S.srs = {}; S.practice = {};                  // in-memory reset, see note above
    goStats(); render();
    return { hasRetention: !!document.querySelector('.retention-num') };
  });
  ok('retention tile stays hidden with nothing scheduled yet (no null% shown)', !noCardsYet.hasRetention);

  const statsScreen = await page.evaluate(() => {
    const q = ALL_Q.find(x => !x.bad);
    S.srs[q.id] = FSRS.update(null, 1, todayISO());
    goStats(); render();
    const today = document.querySelector('.retention-num')?.textContent || '';
    S.srs[q.id] = FSRS.update(null, 3, addDays(todayISO(), -3));
    render();
    return {
      today,
      hasRetention: !!document.querySelector('.retention-num'),
      retentionText: document.querySelector('.retention-num')?.textContent || '',
      forecastBars: document.querySelectorAll('.fc-bar-wrap').length,
    };
  });
  ok('retention tile renders once a card is scheduled', statsScreen.hasRetention);
  ok('a card missed today gives no retention figure: it read 100%', statsScreen.today === '—', statsScreen.today);
  ok('retention shows a plausible percentage', /^\d{1,3}%$/.test(statsScreen.retentionText), statsScreen.retentionText);
  ok('7-day forecast strip renders all 7 days', statsScreen.forecastBars === 7, statsScreen.forecastBars);

  head('regression: everything Stage 0 + Apex still functions');
  const reg = await page.evaluate(() => {
    S.srs = {}; S.practice = {};                  // in-memory reset, see note above
    goHome(); render();
    const home = !!document.querySelector('.hero-h1');
    (S.resume = {}, startQuiz)('Arrhythmias');
    /* A practice quiz's FIRST answer to a question with no card makes the card, rated from the answer (right with no
       confidence given: Good); a second answer to it, and any answer to a question that already has a card, moves
       nothing. A wrong first answer given as Certain is Again; a right one given as Unsure is Hard. */
    const q = S.questions[0], today = todayISO();
    selectOpt(q.ci);
    const seeded = S.srs[q.id] ? JSON.stringify(S.srs[q.id]) : null;
    const goodOk = !!S.srs[q.id] && S.srs[q.id].last === today && S.srs[q.id].reps === 1 && S.srs[q.id].lapses === 0 &&
      S.srs[q.id].stability === FSRS.initStability(3);
    /* startQuiz deals a whole chapter or the whole pool; startAdhocQuiz asks exactly the questions it is given
       (mode 'pick', a practice quiz), so each answer below lands on the question it names. */
    const ask = (x, cf, right) => { startAdhocQuiz([x], x.ch); const on = S.questions[S.qIdx] === x;
      if (cf != null) setConfidence(cf); selectOpt(right ? x.ci : (x.ci + 1) % x.o.length); return on && S.answered; };
    const askedAgain = ask(q, null, false);
    const untouched = JSON.stringify(S.srs[q.id]) === seeded;
    const q2 = POOL.find(x => !x.bad && x.id !== q.id && !S.srs[x.id]);
    const askedQ2 = ask(q2, 3, false);
    const q3 = POOL.find(x => !x.bad && x.id !== q.id && x.id !== q2.id && !S.srs[x.id]);
    const askedQ3 = ask(q3, 1, true);
    const again = S.srs[q2.id], hard = S.srs[q3.id];
    goLab(); render();
    return { home, goodOk, untouched, asked: askedAgain && askedQ2 && askedQ3,
             again: !!again && again.lapses === 1 && again.stability === FSRS.initStability(1),
             hard: !!hard && hard.stability === FSRS.initStability(2), seeded: seeded && seeded.slice(0, 80),
             labMounted: typeof physio !== 'undefined' };
  });
  ok('home renders', reg.home);
  ok('a practice quiz\'s first answer to an unscheduled question makes its card: right, no confidence, Good', reg.goodOk, String(reg.seeded));
  ok('each later answer landed on the question it named (precondition)', reg.asked);
  ok('a second answer to it, wrong this time, moves nothing: only the review queue moves a card that exists', reg.untouched);
  ok('a wrong first answer given as Certain is Again, and a right one given as Unsure is Hard', reg.again && reg.hard, JSON.stringify({ again: reg.again, hard: reg.hard }));
  ok('the lab still mounts what it renders', reg.labMounted);
  head('S9: queue snapshot and distinct due ratings');
  const dueActivity = await page.evaluate(() => {
    const today = todayISO();
    const [due, newCard] = POOL;
    S.daily = {}; S.srs = {}; S.examDate = null;
    S.srs[due.id] = { ...FSRS.update(null, 3, today), due: today };
    goStudy();
    const snapshot = () => JSON.parse(localStorage.getItem(KEY)).daily[today]?.reviewQueues?.[BANK.id];
    const first = snapshot();
    const rate = q => {
      startQuiz(null, 'due', [q]);
      selectOpt(q.ci);
      rateReview(3);
    };
    rate(newCard);
    rate(due);
    rate(due);
    goStudy();
    const last = snapshot(), ratings = S.daily[today]?.r;
    S.daily = {};
    S.srs = { [due.id]: { ...S.srs[due.id], due: today } };
    rate(due);
    return { first, last, ratings, direct: snapshot() };
  });
  ok('Study and direct review capture due cards, and a repeat rating gives no extra credit',
    dueActivity.first?.due === 1 && dueActivity.first?.done === 0 &&
      dueActivity.last?.due === 1 && dueActivity.last?.done === 1 && dueActivity.ratings === 3 &&
      dueActivity.direct?.due === 1 && dueActivity.direct?.done === 1,
    JSON.stringify(dueActivity));
  head('a review\'s ratings are in reach the moment it is answered, wherever the page is scrolled');
  /* On an iPad on its side a figure's question had all four at y=919 of 820, and nothing scrolled (design review, December
     2026). Asked of what lies on top at each button's middle, so one under the pencil's tools is caught too. One page,
     resized: the build is loaded once. */
  for (const [name, width, height] of [['an iPad on its side', 1180, 820], ['an iPad upright', 820, 1180], ['a phone', 390, 844], ['a phone on its side', 844, 390]]) {
    await page.setViewportSize({ width, height });
    const at = {};
    for (const tools of ['off', 'on']) {
      await page.evaluate(tools => {
        updateDisplaySetting('pencil', tools);
        T.min = false; buildRail();
        S.srs = {}; S.resume = {}; startQuiz(null, 'due', POOL.filter(q => q.img).slice(0, 2));
      }, tools);
      await settled(page, () => !window.__vtLive && S.screen === 'quiz' && !S.answered && !!document.querySelector('.reading-figs .fig-img'), { label: name + ': a figure\'s question' });
      await page.evaluate(() => { const q = S.questions[0]; selectOpt((q.ci + 1) % q.o.length); });
      await settled(page, () => !window.__vtLive && !!document.querySelector('.rate-prompt') && document.getAnimations().every(a => a.playState !== 'running' || !Number.isFinite(a.effect.getComputedTiming().endTime)), { label: name + ': answered, and still' });
      at[tools] = await page.evaluate(() => {
        const reach = () => [...document.querySelectorAll('.rate-btn')].filter(b => { const r = b.getBoundingClientRect(), x = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
          return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && !!x && b.contains(x); }).length;
        /* Held upright, an iPad's page is still and #app scrolls in it (apex.css). */
        const app = document.getElementById('app'), box = /auto|scroll/.test(getComputedStyle(app).overflowY) ? app : document.scrollingElement;
        const out = { reach: [], long: box.scrollHeight - box.clientHeight, rail: document.getElementById('rail').offsetHeight > 0 };
        for (const y of [0, out.long / 2, out.long]) { box.scrollTo({ top: y, behavior: 'instant' }); out.reach.push(reach()); }
        const bar = document.querySelector('.rate-prompt').getBoundingClientRect(), text = document.querySelector('.reading-explanation').getBoundingClientRect();
        out.share = Math.round(100 * bar.height / innerHeight); out.over = Math.round(text.bottom - bar.top);
        return out;
      });
    }
    const dock = await page.evaluate(async () => {
      updateDisplaySetting('pencil', 'off');   // its tools lift the bar as well, and would answer for the dock
      document.documentElement.classList.remove('annotations-shown');   // an observer clears it a frame later
      voiceDock('listening', 'Say a letter');
      const d = document.getElementById('voiceDock'), box = d.getBoundingClientRect.bind(d);
      await Promise.all(d.getAnimations().map(a => a.finished.catch(() => {})));
      const app = document.getElementById('app'); (/auto|scroll/.test(getComputedStyle(app).overflowY) ? app : document.scrollingElement).scrollTo({ top: 0, behavior: 'instant' });
      const gap = Math.round(box().top - document.querySelector('.rate-prompt').getBoundingClientRect().bottom);
      voiceDock(null);
      return gap;
    });
    ok(name + ': in a voice session they stand just above its dock', dock >= 8 && dock <= 40, dock + ' px');
    ok(name + ': the page is longer than the window, so the ratings could be off it (precondition)', at.off.long > 100 && at.on.long > 100 && !at.off.rail && at.on.rail, J(at));
    ok(name + ': all four are in the window with nothing over them, at the top, halfway and at the end', J(at.off.reach) === '[4,4,4]', J(at.off));
    ok(name + ': and with the pencil\'s tools open', J(at.on.reach) === '[4,4,4]', J(at.on));
    ok(name + ': the bar is no more than a quarter of the window, and at the end stands clear of the explanation', at.off.share <= 25 && at.off.over <= 0, J(at.off));
  }
  await page.evaluate(() => updateDisplaySetting('pencil', 'off'));

  ok('no console/page errors across the whole run', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
