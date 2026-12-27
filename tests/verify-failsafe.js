#!/usr/bin/env node
/*
 * render() throwing must never leave a blank screen.
 *
 *   NODE_PATH=$(npm root -g) node tests/verify-failsafe.js /path/to/build.html
 *
 * The failure this guards against never announces itself in a normal run —
 * render() only throws when something upstream is already wrong, which is
 * exactly when a fellow needs a real message instead of silence. So every
 * assertion here works by deliberately sabotaging a throwaway copy of the
 * build first — never mutating the target file itself — then checking the
 * crash screen appears where it must, and stays out of the way where it
 * mustn't. A check against the unmodified build alone would prove nothing:
 * it would pass whether or not the circuit breaker was ever wired in.
 *
 * A METHODOLOGY NOTE worth keeping. The first draft of this suite checked
 * `document.body.textContent.includes('Something went wrong')` and it
 * PASSED on a normal boot with no crash at all — because `.textContent`
 * recurses into `<script>` elements, and that string is also just a literal
 * inside showCrashScreen()'s own source, which sits in the page's inline
 * script the whole time regardless of whether the function ever runs. Any
 * text search against the page as a whole will find its own source code.
 * The fix is to assert on something only the CRASH SCREEN'S OWN DOM
 * produces — a `button#crashReload` inside `#app` — never
 * on rendered text that a `<script>` tag's source could also contain.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted } = require('./_render.js');
const { isolated } = require('./_isolate.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-failsafe.js <patched.html>'); process.exit(1); }
const SRC_PATH = path.resolve(target);
const URL = 'file://' + SRC_PATH;

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'failsafe-'));
const sabotaged = (label, transform) => {
  let html = fs.readFileSync(SRC_PATH, 'utf8');
  const before = html;
  html = transform(html);
  if (html === before) throw new Error(`[${label}] sabotage did not match — the code it targets may have moved`);
  const p = path.join(DIR, label.replace(/[^a-z0-9]+/gi, '-') + '.html');
  fs.writeFileSync(p, html);
  return 'file://' + p;
};
const crashButton = () => !!(document.getElementById('app') &&
  document.getElementById('app').querySelector('button#crashReload'));

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const un = require('./_unmeasured.js').unmeasured('failsafe', ok, { target });
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

(async () => {
  const browser = await launch();
  /* This suite deliberately breaks the build four times over, so its page
     errors are mostly INJECTED_ and belong in the note as evidence rather
     than as failures. Tagged with the section that caused them, because
     "INJECTED_VT_FAILURE" says nothing about which of the four blocks was
     running; watch()'s fourth argument does the tagging. The clean-boot block
     keeps its own array as well — that one is asserted on, and an assertion
     must not see the three sabotaged blocks that follow it. */
  const errors = [], events = [];
  onDeath(() => ({ section, checks: passed + failed, errors,
                   events: events.length ? events.join(', ') : 'none' }));

  /* Every load below takes the boot timeout the other suites use. They had
     60 s of their own, and late in a full run on the real build a sabotaged
     copy took longer than that to load, so the suite died in goto having
     measured nothing about the crash screen. */
  head('the real build boots clean — no false positives from the breaker itself');
  {
    await isolated(browser, {}, async context => {
    const page = watch(await context.newPage(), events, 'clean boot', errors);
    const boot = [];
    page.on('pageerror', e => boot.push(e.message));
    await page.goto(URL, { waitUntil: 'load', timeout: 250000 });
    await booted(page, { timeout: 150000 });
    const crash = await page.evaluate(crashButton);
    ok('no page errors on a normal boot', boot.length === 0, boot.slice(0, 3).join(' | '));
    ok('the crash screen never appears on a normal boot', !crash);
    });
  }

  head('renderNow() throwing on the plain path shows the crash screen, not a blank #app');
  {
    const url = sabotaged('rendernow-sync', h =>
      h.replace('function renderNow(){\n', 'function renderNow(){\n  throw new Error("INJECTED_TEST_FAILURE");\n'));
    await isolated(browser, {}, async context => {
    const page = watch(await context.newPage(), events, 'rendernow-sync', errors);
    await page.goto(url, { waitUntil: 'load', timeout: 250000 });
    await page.waitForTimeout(1200);
    const r = await page.evaluate(() => {
      const app = document.getElementById('app');
      return {
        crash: !!(app && app.querySelector('button#crashReload')),
        appHasContent: !!(app && app.firstElementChild),
      };
    });
    ok('the crash screen is shown', r.crash);
    ok('#app is not left empty', r.appHasContent);
    /* Its Reload has a listener of its own, added when the screen is drawn, and no inline handler (docs/ROADMAP.md, E2):
       tapped, the page loads again. A marker on window is gone only if the document was loaded anew. */
    const inline = await page.evaluate(() => [...document.querySelectorAll('#app *')].filter(el => [...el.attributes].some(a => /^on/i.test(a.name))).map(el => el.tagName));
    await page.evaluate(() => { window.__beforeReload = true; });
    const reloaded = page.waitForEvent('load', { timeout: 30000 }).then(() => true, () => false);
    await page.click('#app button#crashReload', { timeout: 5000 }).catch(() => {});
    const loadedAgain = await reloaded;
    const fresh = loadedAgain && await page.evaluate(() => window.__beforeReload !== true).catch(() => false);
    ok('and its Reload, tapped, loads the page again; the crash screen carries no inline handler', r.crash && inline.length === 0 && loadedAgain && fresh, `inline ${inline.join(' ') || 'none'}, load ${loadedAgain}, fresh ${fresh}`);
    });
  }

  head('renderNow() throwing on the view-transition path is caught too, not left as an unhandled rejection');
  {
    const url = sabotaged('rendernow-vt', h => {
      h = h.replace('let lastScreen=null;', 'let lastScreen="__not_a_real_screen__";');
      return h.replace('function renderNow(){\n', 'function renderNow(){\n  throw new Error("INJECTED_VT_FAILURE");\n');
    });
    await isolated(browser, {}, async context => {
    const page = watch(await context.newPage(), events, 'rendernow-vt', errors);
    await page.goto(url, { waitUntil: 'load', timeout: 250000 });
    await page.waitForTimeout(1200);
    /* With no startViewTransition on the page (Playwright's WebKit runs with it
       taken away: tests/_engine.js) the throw lands in the plain renderNow()
       path, which the section above already covers. Passing here would report
       a callback nobody exercised, so it is counted as not measurable. */
    const hasVT = await page.evaluate(() => typeof document.startViewTransition === 'function');
    if (!hasVT) {
      un.mark('the crash screen appears when the throw happens inside startViewTransition\'s own callback', 'this page has no startViewTransition');
    } else {
      const crash = await page.evaluate(crashButton);
      ok('the crash screen appears when the throw happens inside startViewTransition\'s own callback', crash);
    }
    });
  }

  head('an uncaught error unrelated to rendering, after a real screen is already up, does not take the screen over');
  {
    await isolated(browser, {}, async context => {
    const page = watch(await context.newPage(), events, 'recovered', errors);
    await page.goto(URL, { waitUntil: 'load', timeout: 250000 });
    await booted(page, { timeout: 150000 });
    await page.evaluate(() => {
      window.dispatchEvent(new ErrorEvent('error', { error: new Error('unrelated'), message: 'unrelated' }));
    });
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const app = document.getElementById('app');
      return {
        crash: !!(app && app.querySelector('button#crashReload')),
        heroStillThere: !!document.querySelector('.hero-h1'),
      };
    });
    ok('no crash takeover from an error the app already recovered from elsewhere', !r.crash);
    ok('the real screen already on-screen is untouched', r.heroStillThere);
    });
  }

  await browser.close();
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed` + un.tail());
  process.exit(failed ? 1 : 0);
})();
