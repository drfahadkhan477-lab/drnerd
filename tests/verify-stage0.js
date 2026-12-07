#!/usr/bin/env node
/*
 * Behavioural checks for a Stage 0 patched build.
 *
 *   node tests/verify-stage0.js /path/to/ACCSAP_12_v13.html
 *
 * Runs the app in a real browser with the network cut off and asserts the
 * things Stage 0 claims: no requests on launch, embedded fonts actually
 * resolving, observers released, ink simplified, practice separated from
 * review, and the log recording prior card state.
 *
 * Requires Playwright:  NODE_PATH=$(npm root -g) node tests/verify-stage0.js …
 */
'use strict';
const path = require('path');
const { launch } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted, onScreen, settled } = require('./_render.js');

const target = process.argv[2];
if (!target) {
  console.error('usage: node tests/verify-stage0.js <patched.html>');
  process.exit(1);
}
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
  const events = [];
  const errors = [], external = [];
  onDeath(() => ({ section, checks: passed + failed, errors,
                   events: events.length ? events.join(', ') : 'none' }));
  const page = watch(await browser.newPage({ viewport: { width: 430, height: 900 } }), events);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  /* The guarantee is that the app has no THIRD-PARTY network dependency — no
     Google Fonts, no CDN — so a hospital portal or a plane cannot stall it.
     For the single-file build that means nothing but file:// and data: may
     resolve. For the Stage 1 build the app legitimately fetches its own
     content, so the same guarantee is "nothing off-origin". */
  const ownOrigin = /^https?:\/\//.test(target) ? new global.URL(target).origin : null;
  /* A blob: URL is bytes the page made itself (the single file's mechanical heart, src/ui/medicalheart.js): it never
     reaches a network, so it is the page's own, as file: and data: are. WebKit reports its loads as requests. */
  const isOwn = u => u.startsWith('file://') || u.startsWith('data:') || u.startsWith('blob:') ||
                     (ownOrigin && u.startsWith(ownOrigin));
  page.on('request', r => { if (!isOwn(r.url())) external.push(r.url()); });

  await page.route('**', route => {
    isOwn(route.request().url()) ? route.continue() : route.abort();
  });

  // Instrument observers before any page script runs.
  await page.addInitScript(() => {
    window.__made = 0; window.__gone = 0;
    const R = window.ResizeObserver;
    window.ResizeObserver = class extends R {
      constructor(f) { super(f); window.__made++; }
      disconnect() { window.__gone++; return super.disconnect(); }
    };
    /* Stamp the moment the hero exists, on the page's own clock, so it can be
       compared against the navigation timings rather than against a stopwatch
       in node. Observes `document` and not documentElement, which is null this
       early; the interval is a second route in case an observer is not. */
    window.__heroAt = null;
    window.__heroState = null;
    const stamp = () => {
      if (window.__heroAt === null && document.querySelector('.hero-h1')) {
        window.__heroAt = performance.now();
        window.__heroState = document.readyState;
        return true;
      }
      return false;
    };
    try { new MutationObserver(stamp).observe(document, { childList: true, subtree: true }); }
    catch (_) { /* the interval is the fallback */ }
    const tick = setInterval(() => { if (stamp()) clearInterval(tick); }, 30);
  });

  head('launch, with the network cut off');
  const t0 = Date.now();
  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  /* The Stage 1 build injects app.js only after its content fetch resolves,
     so 'load' no longer implies the app has booted. Wait for it explicitly —
     a no-op on the single-file build, where this is already true. */
  await booted(page);
  await page.waitForFunction(() => document.querySelector('.hero-h1'), null, { timeout: 60000 });
  const launchMs = Date.now() - t0;
  await page.waitForTimeout(1200);
  ok('boots with no JS errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  ok('makes zero third-party network requests', external.length === 0, external.slice(0, 2).join(' | '));
  /* ── WHAT "WITHOUT STALLING" CAN HONESTLY MEAN HERE ──────────────────────
     This asserted launchMs < 5000, where launchMs spans page.goto() to the
     hero being on screen. On the owner's laptop that is 5.6-6.1s and on the
     machine the 5000 was calibrated on it passes, and neither number is about
     the app. tools/boot-probe.js measured where it goes, on the single file:

         read off disk      1.58s
         hero on screen     4.96s
         document parsed    5.52s
         wall clock         6.10s

     The hero lands half a second BEFORE the document finishes parsing. The app
     is inline in the document, so its script runs, paints, and the browser
     carries on through the remaining megabytes — the app's own boot cost is
     effectively nil and the whole number is the browser getting through 42 MB.
     A threshold over that measures a disk, and raising it to fit a slower disk
     would measure a slower disk.

     THE TWO BUILDS ARE NOT THE SAME MEASUREMENT, which is why one budget could
     never fit both. The single file is 42 MB with the app inline; the split
     build is a 756 KB shell that fetches app.js. So each is asserted on the
     property that is actually about the app in that shape:

       single file  the hero must appear BEFORE the document finishes parsing.
                    A ratio inside one run, so it holds on any machine.

                    WHAT IT CATCHES AND WHAT IT DOES NOT, measured rather than
                    claimed — the first version of this paragraph asserted it
                    would catch "a real stall in the app's init", and a fixture
                    written to prove that showed otherwise. Three 12.8 MB
                    documents through Chromium:

                      paints inline, healthy        hero 0.01s  parsed 1.91s  ok
                      1.5s busy loop during parse   hero 3.29s  parsed 3.44s  ok
                      paint moved to DOMContentLoaded  hero 1.88s  parsed 1.88s  FAILS

                    A script that runs during the parse blocks the parser, so a
                    slowdown inside it delays domInteractive by the same amount
                    and the ratio cannot see it. What this does catch is the app
                    ceasing to paint DURING the parse at all — deferring to
                    DOMContentLoaded, to a timeout, to an await — which is the
                    change that would cost an iPad its first paint on a 42 MB
                    file. That is a narrower proposition than "without
                    stalling", and the label says the narrower thing.

                    Catching a synchronous slowdown needs a performance.mark
                    where the app's own script begins, so the measurement can
                    start there instead of at navigationStart. That is a chain
                    change and is not in this one.

       split build  the wall clock, as before. There is almost nothing to parse,
                    so the number really is fetch plus boot.

     Both keep a generous absolute cap, which is the hang detector the original
     number was doing double duty as. */
  const timing = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] || {};
    return { domInteractive: nav.domInteractive || 0, heroAt: window.__heroAt, heroState: window.__heroState };
  });
  /* NO SEPARATE WALL-CLOCK CAP, and the first version of this had one. It read
     `launchMs < 60000` as a hang detector, and 60000 came from Chromium numbers
     where the whole launch is 6s — on WebKit the 42 MB parse alone is around
     100s, so the check could not pass on the engine the app actually ships to.
     A third number, invented, wrong on one of the two engines that matter.

     There is nothing for it to add. A hang is already bounded twice above: the
     goto carries timeout 200000 and the hero wait 60000, and either expiring
     throws and fails the suite. A cap below the goto's own timeout can only
     fire spuriously, because a launch slower than that never reaches this line. */
  const SPLIT = /^https?:\/\//.test(target);
  if (SPLIT) {
    ok('launches without stalling', launchMs < 5000, (launchMs / 1000).toFixed(1) + 's');
  } else if (timing.heroAt === null) {
    ok('the hero was stamped so the paint can be placed in the parse', false,
       'no stamp — the init script did not run');
  } else {
    /* ASKED OF THE DOCUMENT, NOT OF TWO CLOCK READINGS. This compared heroAt
       with domInteractive. The app is one script that renders near its end,
       so on the synthetic build the hero lands well under a millisecond
       before parsing ends; Chromium's clock resolves that, and WebKit's,
       clamped to whole milliseconds as Safari's is, gave the same reading for
       both (hero 1.23s, parsed 1.23s) and failed a strict "<" on a tie. The
       proposition is "during the parse", and readyState answers it exactly:
       'loading' until the parser is done, whatever the clock's resolution. A
       paint moved to DOMContentLoaded, a timeout or an await stamps
       'interactive' or 'complete', and fails, on either engine. */
    ok('paints before the document has finished parsing',
       timing.heroState === 'loading',
       `stamped while the document was "${timing.heroState}"; hero ${timing.heroAt.toFixed(1)}ms, parsed ${timing.domInteractive.toFixed(1)}ms`);
  }

  head('embedded typefaces');
  const fonts = await page.evaluate(async () => {
    const out = {};
    for (const fam of ['DM Sans', 'DM Serif Display', 'JetBrains Mono']) {
      const loaded = await document.fonts.load('16px "' + fam + '"');
      out[fam] = loaded.length;
    }
    const mk = ff => {
      const s = document.createElement('span');
      s.style.cssText = 'position:absolute;font:400 40px ' + ff;
      s.textContent = 'Cardiology 123';
      document.body.appendChild(s);
      const w = Math.round(s.getBoundingClientRect().width);
      s.remove();
      return w;
    };
    out.widths = { sans: mk('"DM Sans"'), serif: mk('"DM Serif Display"'), mono: mk('"JetBrains Mono"') };
    return out;
  });
  ok('all three faces resolve offline',
    fonts['DM Sans'] > 0 && fonts['DM Serif Display'] > 0 && fonts['JetBrains Mono'] > 0);
  ok('faces render with distinct metrics (no silent fallback)',
    new Set(Object.values(fonts.widths)).size === 3, JSON.stringify(fonts.widths));

  head('ink is rounded and simplified');
  const ink = await page.evaluate(() => {
    const raw = [];
    for (let i = 0; i < 200; i++) raw.push([0.1 + i * 0.003, 0.5 + Math.sin(i / 9) * 0.02, 0.5123456]);
    const rounded = raw.map(roundPt);
    const s = simplifyStroke({ t: 'pen', c: '#000', p: rounded.slice() });
    return { pts: raw.length, kept: s.p.length, sample: s.p[1],
             rawLen: JSON.stringify(raw).length, after: JSON.stringify(s.p).length };
  });
  ok('coordinates rounded to 4dp', String(ink.sample[0]).length <= 7, JSON.stringify(ink.sample));
  ok('redundant points dropped', ink.kept < ink.pts, ink.pts + ' → ' + ink.kept + ' points');
  ok('stored ink shrinks materially', ink.after < ink.rawLen / 3,
    (ink.rawLen / ink.after).toFixed(1) + '× smaller');

  head('observers are released');
  const leak = await page.evaluate(async () => {
    (S.resume = {}, startQuiz)('Arrhythmias');
    await new Promise(r => setTimeout(r, 200));
    const m0 = window.__made, g0 = window.__gone;
    for (let i = 0; i < 40; i++) render();
    await new Promise(r => setTimeout(r, 400));
    render();
    await new Promise(r => setTimeout(r, 200));
    return { made: window.__made - m0, gone: window.__gone - g0, live: INK_HOSTS.size };
  });
  ok('every observer created is disconnected again', leak.made - leak.gone <= 4,
    leak.made + ' created, ' + leak.gone + ' disconnected, ' + leak.live + ' live hosts');

  head('practice records, review schedules');
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  /* The Stage 1 build injects app.js only after its content fetch resolves,
     so 'load' no longer implies the app has booted. Wait for it explicitly —
     a no-op on the single-file build, where this is already true. */
  await booted(page);
  await page.waitForTimeout(1200);
  const practice = await page.evaluate(() => {
    (S.resume = {}, startQuiz)('Pericardial Disease');
    const q = S.questions[0];
    selectOpt(q.ci);
    return { srs: Object.keys(S.srs).length, card: !!S.srs[q.id], practiced: Object.keys(S.practice).length,
             logged: LOG.length, entry: LOG[LOG.length - 1],
             mastery: masteryFor('Pericardial Disease'), started: startedCount() };
  });
  /* A practice answer to a question with no card makes its card (the first answer only; verify-stage2 holds the
     rest of that rule). Practice still never moves a card that exists. */
  ok('a practice answer to a question with no card makes exactly that card', practice.srs === 1 && practice.card === true, JSON.stringify(practice.srs));
  ok('practice attempt recorded', practice.practiced === 1);
  ok('answer written to the review log',
    practice.logged === 1 && practice.entry.m === 'practice' && practice.entry.g === null);
  ok('mastery still moves on practice', practice.mastery > 0, practice.mastery.toFixed(3));
  ok('started count includes practice', practice.started === 1);

  const review = await page.evaluate(() => {
    const day = todayISO(), { a, c } = S.daily[day];
    S.daily = progressFromBackup({ daily: { [day]: { a, c } } }).daily;
    (S.resume = {}, startQuiz)(null, 'due');
    const q = S.questions[0];
    selectOpt(q.ci);
    const before = LOG.length;
    rateReview(4);
    return { card: S.srs[q.id], entry: LOG[before], day: S.daily[day],
             persisted: JSON.parse(localStorage.getItem(KEY)).daily[day], answers: a + 1, correct: c + 1 };
  });
  ok('rating schedules the card', !!review.card && review.card.reps === 1);
  ok('card records its last-review date', !!(review.card && review.card.last), review.card.last);
  ok('log captures grade and prior state',
    review.entry.g === 4 && review.entry.m === 'review' && review.entry.reps === 0);
  ok('rating a review after restoring a day with no rated count persists the first rating and keeps its answer counts',
    review.day.r === 1 && review.persisted.r === 1 &&
      review.persisted.a === review.answers && review.persisted.c === review.correct,
    JSON.stringify(review.persisted));

  head('durable storage and backup state');
  await page.evaluate(() => {
    const saved = new Date();
    saved.setDate(saved.getDate() - 3);
    S.lastBackup = saved.getTime();
    goStats();
  });
  await onScreen(page, 'stats', { marker: '#app[data-screen="stats"] .data-row' });
  const storage = await page.evaluate(() => {
    const status = document.querySelector('#app[data-screen="stats"] .data-row')?.closest('.panel')?.querySelector('.ref-hint');
    return { persisted: PERSISTED, reviews: LOG.length, hint: status ? status.innerText.split('\n')[0] : '' };
  });
  ok('persistence requested at boot', storage.persisted !== undefined, 'granted=' + storage.persisted);
  ok('progress screen shows log size and backup age',
    storage.reviews > 0 && storage.hint.startsWith(`${storage.reviews} reviews logged · `) &&
      storage.hint.endsWith(' · last backup 3d ago'), storage.hint);

  head('export carries the log');
  const exported = await page.evaluate(async () => {
    S.sinceBackup=150;
    let blob = null;
    const create = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = b => { blob = b; return 'blob:stub'; };
    HTMLAnchorElement.prototype.click = function () {};
    await exportMarkup();
    URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click;
    return blob ? blob.text().then(t => {
      const d = JSON.parse(t);
      return { v: d.v, hasLog: Array.isArray(d.log), n: d.log.length, since: S.sinceBackup };
    }) : null;
  });
  ok('export includes the review log', exported && exported.hasLog && exported.n > 0,
    'v' + (exported && exported.v) + ', ' + (exported && exported.n) + ' entries');
  ok('requesting an export retains the reminder until the file is confirmed saved', exported && exported.since === 150);

  head('regression: the rest of the app still works');
  await page.evaluate(() => { openSearch(); runSearch('amyloidosis'); render(); });
  await page.waitForTimeout(400);
  ok('search returns hits', (await page.locator('.hit').count()) > 0);
  await page.evaluate(() => { goLab(); render(); });
  await page.waitForTimeout(400);
  ok('rhythm lab mounts', (await page.locator('#labCanvas').count()) === 1);
  await page.evaluate(() => { const q = ALL_Q.find(x => x.img > 0); jumpTo(q.id); });
  /* PRECONDITIONS, NOT THE PROPOSITION. This slept 900 ms, which WebKit
     sometimes outran: one synthetic-webkit run counted "0 figure(s)" and the
     next, on the same commit, passed. jumpTo() renders through the view
     transition, so wait for the quiz screen's question card (the Lab screen
     before it has none), then for every figure image to have FINISHED
     loading, decoded or broken. Whether there are figures, and whether they
     decoded, is still the check below, and can still fail. */
  await onScreen(page, 'quiz', { marker: '.q-card' });
  await settled(page, () => [...document.querySelectorAll('.fig-img')].every(i => i.complete),
                { label: 'every figure image on the question to finish loading' });
  const figs = await page.evaluate(() => ({
    n: document.querySelectorAll('.fig-card').length,
    decoded: [...document.querySelectorAll('.fig-img')].every(i => i.complete && i.naturalWidth > 0),
  }));
  ok('figures render and decode', figs.n > 0 && figs.decoded, figs.n + ' figure(s)');
  /* A figure card zooms from the keyboard: Enter zooms it, Space puts it back. It had two key handlers, its own and the
     page's role="button" one through click, and so zoomed it and unzoomed it inside the same key press. */
  const zoomOf = () => page.evaluate(() => document.querySelector('.fig-card[data-fig]').classList.contains('zoomed'));
  const focusedCard = await page.evaluate(() => { const c = document.querySelector('.fig-card[data-fig]'); c.focus(); return document.activeElement === c; });
  const zoom0 = await zoomOf();
  await page.keyboard.press('Enter');
  const zoom1 = await zoomOf();
  await page.keyboard.press('Space');
  const zoom2 = await zoomOf();
  ok('Enter on a figure card zooms it, once', focusedCard && zoom0 === false && zoom1 === true, JSON.stringify([focusedCard, zoom0, zoom1]));
  ok('and Space puts it back', zoom1 === true && zoom2 === false, JSON.stringify([zoom1, zoom2]));
  const inkPersist = await page.evaluate(async () => {
    const q = currentQ();
    INK[q.id + ':q'] = [{ t: 'pen', c: '#EF4444', p: [[0.1, 0.1, 0.5], [0.5, 0.5, 0.5]] }];
    saveJSON(INK_KEY, INK);
    render(); await new Promise(r => setTimeout(r, 400));
    return { canvas: !!document.querySelector('.q-card .ink-canvas'), marked: hasMarkup(q.id) };
  });
  ok('ink re-attaches after a render', inkPersist.canvas && inkPersist.marked);
  ok('no errors across the whole run', errors.length === 0, errors.slice(0, 2).join(' | '));

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
