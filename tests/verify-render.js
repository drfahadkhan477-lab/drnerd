#!/usr/bin/env node
/*
 * The shared render waits actually wait — and the trap they warn about is real.
 *
 *   node tests/verify-render.js
 *
 * No target argument and no Systole build: every page here is synthetic,
 * written by this file, and reproduces the mechanism rather than the app. That
 * is deliberate. The race being guarded against is a property of
 * document.startViewTransition, not of Systole, so a fixture that isolates it
 * proves more than one that buries it under 42 MB of question bank — and it
 * runs in three seconds on any machine instead of two minutes on one.
 *
 * WHAT MUST BE PROVEN, in this order:
 *
 *   1. The race exists in the fixture. If reading immediately after a
 *      transition-wrapped mutation saw the NEW markup, the fixture would not
 *      reproduce anything and every check below would be vacuous. This is the
 *      fail-first evidence, asserted rather than assumed.
 *   2. settled() sees through it.
 *   3. quiet() alone does NOT — the trap the header warns about, asserted so
 *      that a future refactor which "simplifies" settled() into quiet() fails
 *      here instead of silently reintroducing all four races.
 *   4. A wait that never comes true reports what it was waiting for.
 */
'use strict';
const { launch, engineName } = require('./_engine.js');
const { onDeath, watch } = require('./_deathnote.js');
const R = require('./_render.js');
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

/* Out here because the tail is `})().catch(…)`, which handles the rejection —
   nothing is ever unhandled, so a note installed inside the IIFE would never
   fire. The catch takes the emitter instead. See tests/_deathnote.js. */
const errors = [], events = [];
const died = onDeath(() => ({ section, checks: passed + failed, errors,
                              events: events.length ? events.join(', ') : 'none' }));

/* A page whose only job is to swap one screen for another the way the app
   does: state changes synchronously, markup changes in the transition's async
   callback. The fallback path matters — not every engine ships
   startViewTransition, and where it is missing a deferred callback reproduces
   the same ordering, which is the property under test. */
const FIXTURE = `<!doctype html><html><body>
<div id="app"><h1 class="hero-h1">home</h1></div>
<script>
  var S = { screen: 'home' };
  function render(){
    var swap = function(){
      document.getElementById('app').innerHTML =
        S.screen === 'home' ? '<h1 class="hero-h1">home</h1>'
                            : '<div class="q-counter">Q 1 / 10</div>';
    };
    if (document.startViewTransition) document.startViewTransition(swap);
    else setTimeout(swap, 30);
  }
  function go(screen){ S.screen = screen; render(); }
  /* The same swap, but landing later than a couple of animation frames. This
     is not an artificial delay invented to make a check pass: it is the model
     of the machine these races actually failed on. The owner's laptop renders
     slowly enough that the transition callback lands well after the point this
     container reaches it, which is exactly why all four races were green here
     and red there. A fixture that only ever swaps within two frames cannot
     reproduce the class of bug being guarded against. */
  function goSlow(screen){ S.screen = screen; setTimeout(function(){
    document.getElementById('app').innerHTML =
      screen === 'home' ? '<h1 class="hero-h1">home</h1>'
                        : '<div class="q-counter">Q 1 / 10</div>';
  }, 400); }
</script></body></html>`;

/* ── every wait in this repo waits as long as it says it does ───────────── */
/* THE BUG THIS CATCHES, which hid in plain sight across 69 call sites.
   Playwright's signature is waitForFunction(pageFunction, arg, options). Write
   it with two arguments — waitForFunction(pred, { timeout: 120000 }) — and the
   object binds to `arg`, is handed to the predicate, which ignores it, and the
   wait runs on the DEFAULT 30 second timeout. The number is not overridden or
   clamped; it is simply never read.

   Nothing fails loudly. The suite still passes on a fast machine, and on a
   slow one it reports "Timeout 30000ms exceeded" — which reads like the app
   failing to boot rather than like an option in the wrong position. The single
   file is ~42 MB of HTML and WebKit spends around 100 seconds parsing it
   before a line of app code runs, so on the owner's laptop a 30 second cap
   cannot be met no matter how healthy the app is. The 120000 was right; it was
   never in effect.

   Checked by walking parentheses rather than by regex, because the predicates
   here contain commas, braces, strings and nested calls, and a pattern that
   tried to skip them would be the same kind of guess this file exists to
   replace. */
function twoArgWaits() {
  const dir = __dirname;
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.js')) continue;
    const raw = fs.readFileSync(path.join(dir, name), 'utf8');
    const src = blankComments(raw);
    const rawLines = raw.split('\n');
    const re = /waitForFunction\(/g;
    let m;
    while ((m = re.exec(src))) {
      let i = m.index + m[0].length, depth = 1, inS = null, argStart = i;
      const args = [];
      for (; i < src.length && depth > 0; i++) {
        const c = src[i];
        if (inS) { if (c === '\\') { i++; continue; } if (c === inS) inS = null; continue; }
        if (c === "'" || c === '"' || c === '`') { inS = c; continue; }
        if ('([{'.includes(c)) depth++;
        else if (')]}'.includes(c)) depth--;
        if (depth === 0) break;
        if (c === ',' && depth === 1) { args.push(src.slice(argStart, i)); argStart = i + 1; }
      }
      args.push(src.slice(argStart, i));
      if (args.length === 2 && /\{\s*timeout\s*:/.test(args[1])) {
        const line = src.slice(0, m.index).split('\n').length;
        /* One deliberate instance has to exist: the behavioural check below
           proves the premise of this whole block by making the mistake on
           purpose and measuring that the timeout is ignored. It is marked
           rather than excluded, so the rest of THIS file stays covered and the
           exemption is one grep away from anyone who wonders. */
        const marked = [rawLines[line - 1], rawLines[line - 2]]
          .some(l => l && l.includes('lint-allow: two-arg'));
        if (!marked) out.push(`${name}:${line}`);
      }
    }
  }
  return out;
}

head('no wait passes its options where the argument goes');
{
  const bad = twoArgWaits();
  ok('every waitForFunction passes options as the third argument',
     bad.length === 0, bad.slice(0, 6).join(', ') || 'none');

  /* And the boot wait is not hand-rolled anywhere any more: one predicate, one
     timeout default, one place to change when the target artifact gets slower. */
  const handRolled = fs.readdirSync(__dirname)
    .filter(n => n.endsWith('.js') && n !== '_render.js' && n !== 'verify-render.js')
    .filter(n => fs.readFileSync(path.join(__dirname, n), 'utf8')
      .includes("typeof S !== 'undefined' && !!document.querySelector('.hero-h1')"));
  ok('and no suite still spells the boot wait out by hand',
     handRolled.length === 0, handRolled.join(', ') || 'none');
}

(async () => {
  const browser = await launch();
  const page = watch(await (await browser.newContext()).newPage(), events, 'fixture');
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent(FIXTURE);
  console.log(`  engine: ${engineName()}`);

  head('the fixture reproduces the race it is here to guard against');
  await R.booted(page, { timeout: 10000 });
  /* The postcondition, not `true`. This was `ok(..., true)` on the reasoning
     that a throw inside booted() means the line is never reached — which is
     exactly why it was worthless: booted() rejecting takes the whole suite
     down as an unhandled rejection, printing no FAIL and leaving the count
     wrong, so the one failure this was meant to describe is the one it could
     not report. Asserting what booted() PROMISES can fail, and says which half
     is missing when it does. */
  const afterBoot = await page.evaluate(() => ({
    state: typeof S !== 'undefined',
    firstRender: !!document.querySelector('.hero-h1'),
  }));
  ok('booted() returns only once state and the first render are both up',
     afterBoot.state && afterBoot.firstRender, JSON.stringify(afterBoot));

  /* Reading with no wait at all. If this sees the quiz counter, the fixture is
     not reproducing the deferred swap and nothing below means anything.
     IN THE SAME TASK AS go(). It was read in a second evaluate, one round trip
     later, and on master's WebKit run a frame passed in that gap: the view
     transition's swap had landed and the read saw counter:true hero:false. The
     claim is "the markup has not moved when go() returns", and only a read in
     the same task can ask that of every engine. */
  const immediate = await page.evaluate(() => {
    go('quiz');
    return {
      screen: S.screen,
      counter: !!document.querySelector('.q-counter'),
      heroStillThere: !!document.querySelector('.hero-h1'),
    };
  });
  ok('state changes synchronously', immediate.screen === 'quiz', immediate.screen);
  ok('but the markup has NOT — this is the race, reproduced',
     immediate.counter === false && immediate.heroStillThere === true,
     `counter:${immediate.counter} hero:${immediate.heroStillThere}`);

  head('settled() sees through it');
  await R.settled(page, () => !!document.querySelector('.q-counter'),
                  { label: 'the quiz counter' });
  const after = await page.evaluate(() => ({
    counter: !!document.querySelector('.q-counter'),
    hero: !!document.querySelector('.hero-h1'),
  }));
  ok('the new screen is in the document', after.counter === true);
  ok('and the old one is gone', after.hero === false);

  head('onScreen() waits for the markup, not just the flag');
  await page.evaluate(() => go('home'));
  await R.onScreen(page, 'home', { marker: '.hero-h1', timeout: 10000 });
  ok('onScreen with a marker lands on committed markup',
     await page.evaluate(() => !!document.querySelector('.hero-h1') && S.screen === 'home'));

  head('the trap: quiet() alone is NOT a render wait');
  /* The document is perfectly still between render() returning and the
     transition callback running, so quiescence is satisfied while the OLD
     screen is still up. Asserted so that "simplify settled() to quiet()"
     fails here rather than in four suites six months from now. */
  await page.evaluate(() => goSlow('quiz'));
  const wentQuiet = await R.quiet(page, { timeout: 2000 });
  const duringQuiet = await page.evaluate(() => !!document.querySelector('.q-counter'));
  ok('quiet() reports the document as settled', wentQuiet === true);
  ok('while the screen it settled on is still the OLD one',
     duringQuiet === false,
     duringQuiet ? 'the swap landed inside the quiet window — raise the fixture delay' : '');
  /* And the documented combination gets it right where quiet() alone did not. */
  await R.afterRender(page, () => !!document.querySelector('.q-counter'),
                      { label: 'the quiz counter', timeout: 10000 });
  ok('afterRender() lands on the new screen and lets it finish',
     await page.evaluate(() => !!document.querySelector('.q-counter')));

  head('the two-argument form really does ignore its timeout');
  /* The static check above is only worth having if its premise is true, so the
     premise is measured rather than asserted. Both calls ask for 500ms against
     a condition that never becomes true. The correct form must reject at about
     500ms; the two-argument form must still be waiting well past it, because
     it is running on the 30 second default. Raced against a 3 second timer so
     proving this costs 3 seconds instead of 30. */
  {
    const race = (promise, ms) => Promise.race([
      promise.then(() => 'resolved', () => 'rejected'),
      new Promise(r => setTimeout(() => r('still waiting'), ms)),
    ]);
    const blank = watch(await (await browser.newContext()).newPage(), events, 'blank/waitForFunction');
    await blank.setContent('<!doctype html><html><body>nothing</body></html>');

    const right = await race(
      blank.waitForFunction(() => window.__never === true, null, { timeout: 500 }), 3000);
    ok('options in the third position are honoured — it gives up at 500ms',
       right === 'rejected', right);

    const wrong = await race(
      /* lint-allow: two-arg — deliberately wrong, that is the measurement */
      blank.waitForFunction(() => window.__never === true, { timeout: 500 }), 3000);
    ok('options in the second position are not — it is still waiting at 3s',
       wrong === 'still waiting', wrong);
    await blank.close();
  }

  head('a wait that never comes true says what it was waiting for');
  let msg = '';
  try {
    await R.settled(page, () => !!document.querySelector('.never-exists'),
                    { label: 'a control that is not in this fixture', timeout: 700 });
  } catch (e) { msg = e.message; }
  ok('it throws rather than hanging to the harness timeout', msg !== '');
  ok('and names the condition, not just a millisecond count',
     /a control that is not in this fixture/.test(msg), msg.slice(0, 90));
  ok('and says which screen the app is on, from the app itself', /The app's S\.screen is 'quiz'/.test(msg), msg.slice(-120));
  {
    /* With no app on the page there is nothing to ask: it says which screen it was probably reading. */
    const bare = watch(await (await browser.newContext()).newPage(), events, 'blank/no app');
    await bare.setContent('<!doctype html><html><body><p>x</p></body></html>');
    let none = '';
    try { await R.settled(bare, () => !!document.querySelector('.never-exists'), { label: 'a control on a page with no app', timeout: 500 }); } catch (e) { none = e.message; }
    ok('and, on a page with no app, says which screen it was probably reading', /previous one/.test(none) && !/S\.screen/.test(none), none.slice(-120));
    await bare.close();
  }

  head('waitForFunction does not await a Promise; resolved() does');
  {
    const pp = watch(await (await browser.newContext()).newPage(), events, 'blank/resolved');
    await pp.setContent('<!doctype html><html><body><p>x</p></body></html>');
    /* The trap, asserted so it is not rediscovered: a predicate whose Promise
       resolves FALSE still ends the wait. If Playwright ever starts awaiting
       it, this goes red and the rule in verify-engine can be retired. */
    let trap = 'timed out';
    await pp.waitForFunction(() => new Promise(r => setTimeout(() => r(false), 50)), null, { timeout: 1500 }).then(() => { trap = 'returned'; }, () => {});
    ok('a waitForFunction predicate resolving false still ends the wait — the trap is real', trap === 'returned', trap);
    let msg = '';
    const t0 = Date.now();
    try { await R.resolved(pp, () => new Promise(r => setTimeout(() => r(false), 20)), null, { timeout: 600 }); } catch (e) { msg = e.message; }
    ok('resolved() does not end on a Promise of false: it times out, and says so', /still not true after 600 ms/.test(msg) && Date.now() - t0 >= 600, msg.slice(0, 60));
    await pp.evaluate(() => { window.__at = Date.now() + 300; });
    const got = await R.resolved(pp, () => new Promise(r => setTimeout(() => r(Date.now() >= window.__at ? 'ready' : false), 10)), null, { timeout: 3000 }).catch(e => e.message);
    const late = await pp.evaluate(() => Date.now() >= window.__at);
    ok('and returns the answer once the Promise resolves true, not before', got === 'ready' && late, String(got));
    let thrown = '';
    try { await R.resolved(pp, () => Promise.resolve(null).then(d => d.figures), null, { timeout: 300 }); } catch (e) { thrown = e.message; }
    ok('a predicate that throws counts as not yet, and its error is named at the end', /last error: .*figures/.test(thrown), thrown.slice(0, 90));
  }

  head('atRest(): a running transition is not at rest, and a finished one the engine keeps listing is, after its grace');
  {
    /* Windows WebKit listed 34 transitions, finished at 0 of 0 ms, for good after a theme change, and verify-contrast's
       wait for the list to empty never ended (tests/_render.js, atRest). Such a transition is made here: an object of
       CSSTransition's own prototype, finished, returned by getAnimations every time it is asked. */
    const rp = watch(await (await browser.newContext()).newPage(), events, 'blank/atRest');
    await rp.setContent('<!doctype html><html><body><div id="mover" style="opacity:1">x</div></body></html>');
    const listForGood = () => rp.evaluate(() => {
      const left = Object.create(CSSTransition.prototype, { playState: { value: 'finished' }, effect: { value: null },
        currentTime: { value: 0 }, transitionProperty: { value: '-webkit-text-fill-color' } });
      window.__realGetAnimations = window.__realGetAnimations || document.getAnimations.bind(document);
      document.getAnimations = () => [left];
    });
    const restore = () => rp.evaluate(() => { if (window.__realGetAnimations) document.getAnimations = window.__realGetAnimations; window.__restSeen = null; });
    const time = async opts => { const t0 = Date.now(); let err = ''; await R.atRest(rp, opts).catch(e => { err = e.message; }); return { ms: Date.now() - t0, err }; };

    ok('with nothing listed it is at rest at once', (await time({ timeout: 2000 })).err === '');
    await listForGood();
    const early = await time({ timeout: 400 });
    await restore(); await listForGood();
    const later = await time({ timeout: 4000 });
    await restore();
    ok('a transition that has only just finished still holds the wait, for the old colour WebKit keeps briefly',
       /render never settled/.test(early.err), early.err.slice(0, 80) || 'it settled inside the grace');
    ok('and one the engine keeps listing, finished, stops holding it once the grace has passed',
       later.err === '' && later.ms >= R.REST_GRACE, later.err ? later.err.slice(0, 120) : `${later.ms} ms`);

    /* The rerun on Windows WebKit, with a first version of this grace, listed 100 and still never ended. Each of the two
       ways that version could hold the wait is made here: forty finished at once, which it waited on one grace after
       another; and one listed as a new object at every look, whose clock it started again each time. */
    const listMany = (n, fresh) => rp.evaluate(([n, fresh]) => {
      const host = document.createElement('div'); host.id = 'many'; document.body.appendChild(host);
      const make = el => Object.create(CSSTransition.prototype, { playState: { value: 'finished' }, currentTime: { value: 0 },
        effect: { value: { target: el, pseudoElement: '::before', getComputedTiming: () => ({ endTime: 0 }) } },
        transitionProperty: { value: '-webkit-text-fill-color' } });
      const els = Array.from({ length: n }, () => host.appendChild(document.createElement('div')));
      const kept = els.map(make);
      window.__realGetAnimations = window.__realGetAnimations || document.getAnimations.bind(document);
      document.getAnimations = () => fresh ? els.map(make) : kept;
    }, [n, fresh]);
    const clearMany = () => rp.evaluate(() => { const h = document.getElementById('many'); if (h) h.remove(); });
    await listMany(40, false);
    const many = await time({ timeout: 4000 });
    await restore(); await clearMany();
    ok('forty finished together share one grace, rather than taking one each in turn',
       many.err === '' && many.ms >= R.REST_GRACE, many.err ? many.err.slice(0, 120) : `${many.ms} ms`);
    await listMany(1, true);
    const fresh = await time({ timeout: 4000 });
    await restore(); await clearMany();
    ok('and one the engine lists as a new object at every look stops holding it once the grace has passed, all the same',
       fresh.err === '' && fresh.ms >= R.REST_GRACE, fresh.err ? fresh.err.slice(0, 120) : `${fresh.ms} ms`);
    /* The clocks are the wait's own. Kept from the wait before, a place's clock has already run out when the theme
       changes, and the transition the change starts there is let go at once: on Linux WebKit, verify-a11y then read Echo's
       title in Daylight in Midnight's colour. Two waits on one finished place, with nothing cleared between them. */
    await listMany(1, true);
    const first = await time({ timeout: 4000 });
    const second = await time({ timeout: 400 });
    await restore(); await clearMany();
    ok('a second wait gives a finished transition its own grace, not what is left of the wait before\'s',
       first.err === '' && /render never settled/.test(second.err), first.err ? first.err.slice(0, 120) : second.err.slice(0, 80) || `the second settled in ${second.ms} ms`);
    await rp.evaluate(() => { const m = document.getElementById('mover'); m.style.transition = 'opacity 30s linear'; m.getBoundingClientRect(); m.style.opacity = '0'; });
    const running = await time({ timeout: 1200 });
    ok('a transition still running holds it to the timeout, and the timeout names it',
       /render never settled/.test(running.err) && /div#mover transition opacity running/.test(running.err), running.err.slice(-120));
    await rp.close();
  }

  head('booted() is a real wait, not an immediate true');
  const blank = watch(await (await browser.newContext()).newPage(), events, 'blank/booted');
  await blank.setContent('<!doctype html><html><body><p>nothing here</p></body></html>');
  let bootMsg = '';
  try { await R.booted(blank, { timeout: 700 }); } catch (e) { bootMsg = e.message; }
  ok('a page with no app never satisfies booted()', bootMsg !== '', bootMsg.slice(0, 60));

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(died);
