'use strict';
/*
 * Waiting for render() to have actually happened.
 *
 * WHY THIS EXISTS. The app's render() swaps the DOM inside
 * document.startViewTransition, whose callback is asynchronous. The new markup
 * is therefore NOT in the document when render() returns, and a suite that
 * reads straight afterwards reads the previous screen. The same race was found
 * and fixed independently four times — verify-resume, verify-heartreuse,
 * verify-figsharp and verify-pwa — each time locally, each time by someone
 * (me) rediscovering the mechanism from the symptom. Four local fixes for one
 * bug is the signal that the fix belongs in one place.
 *
 * It is worth being precise about how it presents, because it does not look
 * like a race. It looks like a missing feature: a control the app definitely
 * renders is reported absent, a figure that definitely ships is reported
 * missing. In verify-figsharp it read as `captured:119 stillAttached:0` — every
 * node found, none of them still in the document, because the next render had
 * already replaced them. The instinct is to go looking for the control. The
 * control is fine; the read was early.
 *
 * WHAT MAKES A WAIT CORRECT. A fixed sleep is not a wait. waitForTimeout(900)
 * passes on a fast machine and lies on a slow one, which is exactly how these
 * survived: they were green in this container and red on the owner's laptop,
 * whose renderer is slower. A correct wait names a condition that is FALSE
 * before the render commits and TRUE after it, and polls for it.
 *
 * THE TRAP, stated once so it is not rediscovered a fifth time: DOM quiescence
 * is not a substitute for that condition. The document is perfectly quiet in
 * the window between render() returning and the transition callback running —
 * quiet() will happily return during it, still looking at the old screen. Use
 * settled() with a predicate that distinguishes the two screens. quiet() is
 * for afterwards, when the question is whether animation has finished.
 */

/* ── BEFORE MIGRATING A waitForTimeout TO settled(), READ THIS ────────────
 * Many of the fixed sleeps left in tests/ are immediately followed by an
 * evaluate() that reads the thing the next assertion checks. (No count: it
 * moves with every suite, and nothing here would hold it to the code.)
 * That makes the conversion look mechanical. It is not, and doing it the
 * obvious way is worse than leaving the sleep alone.
 *
 * The obvious way, on a real example from verify-apex.js:
 *
 *     await page.evaluate(() => { goLab(); render(); });
 *     await page.waitForTimeout(1200);
 *     const mounted = await page.evaluate(() => ({
 *       hasCanvas: !!document.getElementById('physioCanvas'), … }));
 *     ok('the cycle canvas is in the lab markup', mounted.hasCanvas);
 *
 * The predicate that suggests itself is "wait until physioCanvas exists" —
 * which is precisely what the next line asserts. Make that change and the
 * assertion can no longer fail: either the wait succeeds and the check is
 * tautological, or the wait times out and the suite CRASHES instead of
 * reporting a failure. A check that cannot come out false is the thing
 * verify-stats.js now fails the build over, and this is how one gets written
 * without anyone deciding to write one.
 *
 * THE RULE: a wait must be a PRECONDITION, never the proposition under test.
 * Wait for something that establishes the app got where it was going — the
 * screen flag, a container the assertion does not look at, a control the test
 * is not about — and let the assertion still be capable of failing. If no such
 * precondition exists, the sleep is doing real work and should stay, with a
 * comment saying what it is waiting for and why nothing observable marks it.
 *
 * This needs the app in front of you, one site at a time. It is not a sweep. */

/* Boot can be genuinely slow: the single-file build is ~42 MB of HTML and the
   laptop's WebKit spends ~100s parsing it before a line of app code runs. This
   is not padding for a race, it is the real cost of the target artifact. */
const BOOT_TIMEOUT   = 120000;
/* A render that has not committed in fifteen seconds is not slow, it is
   broken, and the suite should say so rather than hang to the harness timeout. */
const SETTLE_TIMEOUT = 15000;
/* Two consecutive animation frames with no mutations. One frame is not enough:
   a transition that mutates in a rAF callback leaves a single quiet frame
   between two busy ones. */
const QUIET_FRAMES   = 2;

/* The boot predicate, which was written out by hand in at least six suites and
   three times over inside some of them. S is the app's state object and
   .hero-h1 is the home screen's heading: together they mean the script has run
   AND the first render has landed, which neither alone does. What the databases
   hold comes a moment later and is drawn once more (storesDrawn), and the build's
   notes are among it: a suite that began before that read an empty library. */
async function booted(page, opts = {}) {
  await page.waitForFunction(
    () => typeof S !== 'undefined' && !!document.querySelector('.hero-h1') &&
      (typeof storesDrawn === 'undefined' || (storesDrawn && RefStore.isHydrated())),
    null, { timeout: opts.timeout || BOOT_TIMEOUT });
}

/* Wait for a condition that is false before a render commits and true after.
   The label is not decoration: a bare waitForFunction timeout reports
   "page.waitForFunction: Timeout 15000ms exceeded", which says nothing about
   what was being waited for, and these waits are the ones that fail on someone
   else's machine where the transcript is all anyone has to go on. */
async function settled(page, pred, opts = {}) {
  const timeout = opts.timeout || SETTLE_TIMEOUT;
  try {
    await page.waitForFunction(pred, opts.arg === undefined ? null : opts.arg, { timeout });
  } catch (e) {
    const what = opts.label || 'the expected markup';
    /* Only a timeout is "never settled". A page that crashed, a browser that closed, or a predicate
       that threw is a different failure, and reporting it as a slow render sends the reader of a
       laptop transcript after the wrong cause, so it keeps its own message. */
    if (!e || e.name !== 'TimeoutError') {
      throw new Error(`waiting for ${what} failed before it could settle: ${String(e && e.message || e).split('\n')[0]}`);
    }
    throw new Error(`render never settled: waited ${timeout}ms for ${what}, and it never became true. ` +
                    (await appNow(page) || 'The screen it was reading is most likely the previous one.'));
  }
}

/* What the app says of itself when a wait has run out: the screen in S.screen, whether a voice session is live, and the
   toast if one has words, with whether it is still shown. verify-voicescreen once waited 15 s in WebKit CI for the quiz
   after a tap on Start a voice session and could say only that it never came; this says where the app was instead.
   Empty when there is no app on the page, or the page cannot answer within two seconds (a crashed or closed page must
   not turn the real message into a second timeout). Never throws. */
async function appNow(page) {
  try {
    const got = await Promise.race([
      page.evaluate(() => {
        if (typeof S === 'undefined' || !S) return null;
        const t = document.getElementById('toast');
        return { screen: S.screen, voice: typeof _voice === 'undefined' ? null : _voice !== null,
          toast: t && t.textContent ? { text: t.textContent.slice(0, 120), shown: getComputedStyle(t).opacity !== '0' } : null };
      }),
      new Promise(r => setTimeout(() => r(null), 2000)),
    ]);
    if (!got) return '';
    return `The app's S.screen is '${got.screen}'` + (got.voice === null ? '' : got.voice ? '; a voice session is live' : '; no voice session is live')
      + (got.toast ? `; its toast ${got.toast.shown ? 'shows' : 'last said, now faded'}: "${got.toast.text}"` : '; no toast') + '.';
  } catch (_) { return ''; }
}

/* Screen change plus commit, which is the shape almost every caller wants:
   S.screen is set synchronously by the app, the markup arrives later, and
   asserting on the first without the second is precisely the bug. */
async function onScreen(page, name, opts = {}) {
  await settled(page, n => typeof S !== 'undefined' && S.screen === n, {
    ...opts, arg: name, label: `S.screen === '${name}'`,
  });
  if (opts.marker) {
    await settled(page, sel => !!document.querySelector(sel), {
      ...opts, arg: opts.marker, label: `'${opts.marker}' to be in the document on the ${name} screen`,
    });
  }
}

/* No mutations for QUIET_FRAMES consecutive animation frames. A MutationObserver
   rather than a DOM fingerprint, because two different renders can produce
   markup of identical length and a fingerprint would call that no change.
   Returns true if it went quiet, false if it ran out of time — deliberately not
   a throw, because "still animating after N ms" is sometimes the finding rather
   than a failure. READ THE TRAP IN THE HEADER before reaching for this. */
async function quiet(page, opts = {}) {
  const sel = opts.selector || 'body';
  const timeout = opts.timeout || SETTLE_TIMEOUT;
  return page.evaluate(({ sel, timeout, need }) => new Promise(resolve => {
    const root = document.querySelector(sel) || document.body;
    const deadline = Date.now() + timeout;
    let calm = 0, done = false;
    const obs = new MutationObserver(() => { calm = 0; });
    obs.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
    const stop = v => { if (done) return; done = true; obs.disconnect(); resolve(v); };
    const tick = () => {
      if (done) return;
      if (++calm >= need) return stop(true);
      if (Date.now() > deadline) return stop(false);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), { sel, timeout, need: QUIET_FRAMES });
}

/* The combination that actually fixed the four races: wait for the condition
   that proves the new screen is up, THEN let whatever it started finish. */
async function afterRender(page, pred, opts = {}) {
  await settled(page, pred, opts);
  await quiet(page, opts);
}

/* ── frames at a reader's pace, before a tap that waits on them ─────────────────

   After a load, headless WebKit on a busy machine draws a frame only every 0.7-1.6 s
   for a while: 30-60 s on CI's runners (tests/verify-lab.js, above reopenLab), and
   1.0-1.7 s apart for 12 s and more here with the processor loaded. Playwright's
   click waits on frames before it taps, and a page that pages by a tween needs them
   too, so a tap made in that stretch can run out of time without anything being
   wrong with the page. A suite whose proposition is the tap waits for this first:
   it is a precondition, like booted(), never the thing under test.

   Resolves, never throws: { steady, waited, gaps }. steady is true once `need`
   gaps in a row between animation frames are each shorter than `gap` ms; false if
   `timeout` ms went by first, or no frame came at all. waited is how long it took
   and gaps the last few gaps in ms, so a caller can say what it found. A caller
   that gets steady false says so and goes on: the tap is still the measurement. */
async function framesSteady(page, opts = {}) {
  const gap = opts.gap || 400, need = opts.need || 5, timeout = opts.timeout || 90000;
  return page.evaluate(({ gap, need, timeout }) => new Promise(resolve => {
    const t0 = performance.now(), recent = [];
    let last = null, run = 0, done = false;
    const stop = steady => { if (done) return; done = true; resolve({ steady, waited: Math.round(performance.now() - t0), gaps: recent.slice() }); };
    /* rAF may not run at all (a page in the background); the clock ends the wait then. */
    setTimeout(() => stop(false), timeout);
    const tick = t => {
      if (done) return;
      if (last !== null) {
        const g = t - last;
        recent.push(Math.round(g)); if (recent.length > need) recent.shift();
        run = g < gap ? run + 1 : 0;
      }
      last = t;
      if (run >= need) return stop(true);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), { gap, need, timeout });
}

/* ── resizing, which is not safe at any moment ───────────────────────────────

   WHAT HAPPENS IF YOU JUST CALL setViewportSize. On WebKit, shrinking the
   viewport while one of render()'s view transitions is still live kills the
   page outright — no exception, nothing logged, the process simply goes. It
   took twenty-three isolated cases to pin down and every one of them is in
   tools/resize-crash.js; the short version:

     survived  home to home, which starts no transition at all
     CRASHED   a screen change, then a shrink
     survived  a screen change, then awaiting the transition, then a shrink
     survived  a screen change, then a shrink UP instead
     CRASHED   a screen change, then skipTransition(), then a shrink
     CRASHED   300ms later          survived  2000ms later

   IT IS THE HARNESS, NOT THE APP. The owner checked the real device: open a
   question, go back, rotate the iPad immediately — it does not crash. So this
   is Playwright's WebKit, not iPadOS Safari, and the fix belongs here rather
   than in the app. Disabling the app's screen animation on the strength of a
   headless browser would have cost the target device a real feature for a bug
   it does not have. Worth saying plainly, because that was the change about to
   be made before anybody asked the device.

   A PRECONDITION, NOT A PROPOSITION — the rule at the top of this file. The
   suite is not asserting anything about transitions here; it is arranging for
   the page to be in a state where a resize means what the suite thinks it
   means. skipTransition() is deliberately not used: it skips the ANIMATION and
   the transition still settles afterwards, so the snapshot is still coming
   down when the resize lands. Measured, above.

   The watch is an init script so it survives the reloads several suites do. It
   wraps rather than replaces, so the page still goes through
   document.startViewTransition exactly as render() in app/systole.html
   calls it. */
async function watchTransitions(page) {
  await page.addInitScript(() => {
    const orig = Document.prototype.startViewTransition;
    if (!orig) return;
    Document.prototype.startViewTransition = function (cb) {
      const vt = orig.call(this, cb);
      try {
        window.__vtLive = vt;
        const clear = () => { if (window.__vtLive === vt) window.__vtLive = null; };
        if (vt && vt.finished) vt.finished.then(clear, clear);
      } catch (_) {}
      return vt;
    };
  });
}

/* The view transition render() started, if one is live, finished. With watchTransitions() installed it resolves when
   the transition does (true), or at once when none is live; without it, it says so (false) and waits for nothing. A
   live transition takes the page's hit-testing: a point on a button is the transition's, not the button's, until it
   ends, so a tap waits for this first. A precondition, never the proposition. */
async function transitionDone(page) {
  return page.evaluate(() => {
    if (typeof window.__vtLive === 'undefined') return false;
    return window.__vtLive && window.__vtLive.finished ? window.__vtLive.finished.then(() => true, () => true) : true;
  });
}

/* Resize, but never into a live transition. Falls back to a bounded settle
   when the watch is not installed, so a suite that forgets watchTransitions()
   is slower rather than broken — and says so, rather than crashing on WebKit
   with nothing in the log. */
async function resized(page, width, height, opts = {}) {
  const watched = await transitionDone(page);
  if (!watched && !opts.quiet) {
    await page.waitForTimeout(2000);   /* measured above: 300ms is not enough */
  }
  await page.setViewportSize({ width, height });
}

/* ── waiting on something only a Promise can answer ────────────────────────
   page.waitForFunction DOES NOT AWAIT WHAT ITS PREDICATE RETURNS. A Promise is
   an object, so it is truthy, and the wait ends on its first poll whatever
   the Promise later says. Measured with playwright 1.56 in Chromium: a
   predicate resolving false after 50 ms "waited" 73 ms and returned.

   Four waits in verify-memorizer had that shape — MemStore.get(…).then(…) —
   and so measured nothing. They held on file:// only because the work they
   "waited" for usually finished first; served over http, as WebKit runs it,
   one did not, and the next line read null and killed the suite 441 checks
   in. It is the same disguise AGENTS.md lists, a check that passes without
   measuring, arriving through a wait.

   resolved() polls page.evaluate, which does await, until the answer is
   truthy. A predicate that throws counts as not yet. On timeout it throws,
   naming the last error if there was one, as waitForFunction would. A
   precondition, like every wait here: what follows it still asserts. */
async function resolved(page, fn, arg, { timeout = 30000, interval = 100 } = {}) {
  const end = Date.now() + timeout;
  let last = '';
  for (;;) {
    try {
      const v = await page.evaluate(fn, arg);
      if (v) return v;
      last = '';
    } catch (e) {
      if (page.isClosed()) throw e;
      last = String(e && e.message || e).split('\n')[0];
    }
    if (Date.now() >= end) throw new Error(`resolved(): still not true after ${timeout} ms` + (last ? ` (last error: ${last})` : ''));
    await new Promise(r => setTimeout(r, interval));
  }
}

/* AT REST: no transition still going and no finite animation still running, the precondition verify-contrast and
   verify-a11y read a screen under. A transition is waited on until the engine stops listing it, OR until it has been
   finished for REST_GRACE. Both halves were learned on WebKit:
     · on Linux, a just-finished transition kept the old theme's colour on #app for about a fifth of a second
       (verify-a11y, 1.1:1 on the Echo title), so a finished transition is not at rest the moment it finishes;
     · on Windows, a theme change left 34 transitions of -webkit-text-fill-color, finished at 0 of 0 ms, listed for
       good (the private gate of 24 November 2026, build 446): a wait for the list to empty never ended, and
       verify-contrast stopped on its first screen having read nothing.
   Rerun there with a first version of this grace, the list had grown to 100 and the wait still never ended. That
   version had two ways to hold it, and which one did is not known, so both are closed:
     · it returned at the first transition still inside its grace, so the next one's clock had not started: the graces
       ran one after another, and 34 of them are 34 seconds, past the timeout. Every transition listed is timed in
       every look here, so transitions finished together share one grace;
     · it timed each transition object, so a transition the engine lists as a new object at each look, or makes again,
       started its clock again each time. The grace is timed per element, pseudo-element and property here.
   The clock for a place starts when a finished transition is first seen there, in a WeakMap on the page, so a later look
   does not start it again; a running or pending transition there holds the wait and clears the clock, so the next
   finish there has its full grace. The clocks are new at every wait: kept from the wait before, a place's clock had run
   out before the theme changed, and on Linux WebKit verify-a11y read Echo's title in Daylight in Midnight's colour
   (1.09:1), the very case the grace is for. */
const REST_GRACE = 1000;
async function atRest(page, opts = {}) {
  const grace = opts.grace === undefined ? REST_GRACE : opts.grace;
  try {
    await settled(page, ([grace, call]) => {
      if (window.__restCall !== call || !window.__restSeen) { window.__restCall = call; window.__restSeen = new WeakMap(); }
      const seen = window.__restSeen;
      const clock = a => {
        const t = a.effect && a.effect.target;
        if (!t) return { map: seen, key: a, own: true };
        if (!seen.has(t)) seen.set(t, new Map());
        return { map: seen.get(t), key: (a.effect.pseudoElement || '') + '|' + a.transitionProperty };
      };
      const now = performance.now();
      let still = true;
      for (const a of document.getAnimations()) {
        if (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition) {
          const c = clock(a);
          if (a.playState !== 'finished') { if (!c.own) c.map.delete(c.key); still = false; continue; }
          if (!c.map.has(c.key)) c.map.set(c.key, now);
          if (now - c.map.get(c.key) < grace) still = false;
        } else if (a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity) still = false;
      }
      return still;
    }, { arg: [grace, String(Math.random())], timeout: opts.timeout || SETTLE_TIMEOUT, label: opts.label || 'the screen\'s entrances and the theme\'s transitions to end' });
  } catch (e) {
    /* Says what never stopped, by element and property and never by text, so a run on another machine can be acted on. */
    throw new Error(`${e.message} ${await stillMoving(page)}`);
  }
}

/* What is still moving: the transitions, and the finite animations still running, that a wait for the screen to come to
   rest is waiting on, named by their element (tag, id, two classes, pseudo-element), what they animate and how far they
   are. Never any text: an element's classes and ids are the app's own words. For the message of a wait that timed out,
   so a run on another machine says what never stopped rather than only that something did (verify-contrast on Windows
   WebKit, 24 November 2026, stopped on the first screen with no more than that). */
async function stillMoving(page, limit = 6) {
  return page.evaluate(limit => {
    const moving = document.getAnimations().filter(a => (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition)
      || (a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity));
    const name = a => {
      const t = a.effect && a.effect.target;
      if (!t || !t.tagName) return '?';
      const cls = t.classList && t.classList.length ? '.' + [...t.classList].slice(0, 2).join('.') : '';
      return t.tagName.toLowerCase() + (t.id ? '#' + t.id : '') + cls + (a.effect.pseudoElement || '');
    };
    const what = a => typeof CSSTransition !== 'undefined' && a instanceof CSSTransition ? 'transition ' + a.transitionProperty
      : typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation ? 'animation ' + a.animationName : 'animation';
    const rows = moving.slice(0, limit).map(a => {
      const tm = a.effect ? a.effect.getComputedTiming() : {};
      return `${name(a)} ${what(a)} ${a.playState} at ${Math.round(a.currentTime || 0)} of ${Math.round(tm.endTime || 0)} ms`;
    });
    return moving.length ? `${moving.length} still moving: ${rows.join('; ')}` : 'nothing listed as moving now';
  }, limit).catch(e => 'could not list what was moving: ' + String(e && e.message || e).split('\n')[0]);
}

module.exports = { booted, settled, onScreen, quiet, afterRender, resolved, stillMoving, atRest, REST_GRACE,
                   watchTransitions, transitionDone, resized, framesSteady,
                   BOOT_TIMEOUT, SETTLE_TIMEOUT, QUIET_FRAMES };
