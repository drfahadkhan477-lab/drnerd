'use strict';
/*
 * Which engine a suite runs in — a parameter, not a constant.
 *
 *   SYSTOLE_ENGINE=webkit node tests/verify-home.js build/systole.html
 *   node scripts/verify.js --engine webkit
 *
 * WHY THIS EXISTS. Every one of the browser suites opened with
 * `const { chromium } = require('playwright')` and `chromium.launch()`. That
 * is thirty-four independent decisions to test one engine, none of them
 * deliberate — each was copied from the suite written before it. The app's
 * actual target is an iPad, which is WebKit; Blink was never the engine that
 * mattered most, it was the engine that was easy. Routing the launch through
 * here makes the choice one line instead of thirty-four, so running the whole
 * suite on WebKit costs a flag rather than a refactor.
 *
 * THEY HAVE NOW BEEN RUN THERE, and finding out cost what it usually costs:
 * a WebGL context leak Chromium had been absorbing quietly, three suites that
 * could not start at all because they asked for a Chrome DevTools Protocol
 * session, and one heap budget that passed by measuring nothing. None of
 * those were WebKit being difficult. WebKit was the engine that said so.
 *
 * Chromium stays the default deliberately. Changing what `npm test` means as
 * a side effect of making the engine configurable would be exactly the kind
 * of silent behaviour change the patch chain's exact-match rule exists to
 * prevent.
 */

/* The three Playwright ships. Kept as an explicit list rather than trusting
   whatever property name is handed in: `require('playwright')[name]` with an
   unvalidated `name` is a typo away from `undefined.launch()`, and the
   resulting "cannot read properties of undefined" says nothing about what
   actually went wrong. */
const ENGINES = ['chromium', 'webkit', 'firefox'];

const DEFAULT_ENGINE = 'chromium';

/* The engine this run wants. Read from the environment rather than argv
   because every suite already treats argv[2] as the build under test, and
   teaching thirty-four of them a second positional shape is how you get a
   suite that silently tests the string "--engine". */
function engineName() {
  const raw = String(process.env.SYSTOLE_ENGINE || DEFAULT_ENGINE).trim().toLowerCase();
  if (!ENGINES.includes(raw)) {
    throw new Error(
      `SYSTOLE_ENGINE=${JSON.stringify(raw)} is not an engine. Use one of: ${ENGINES.join(', ')}.`
    );
  }
  return raw;
}

/* Flags that only Blink understands. Playwright hands `args` to the browser
   process verbatim, so passing a Chromium switch to WebKit is at best ignored
   and at worst a refusal to start — and a suite that cannot launch reports
   zero checks, which reads as a harness problem rather than the engine
   difference it is. Dropped rather than translated: there is no WebKit
   equivalent of --enable-precise-memory-info, and the one caller already
   guards on `performance.memory` being absent. */

/* FILE_ACCESS: FILE:// STORAGE ACROSS A RELOAD. Chromium in the off-the-record context browser.newPage() makes
   sometimes gives a file:// page that reads localStorage while it loads an empty store on a later load in the same
   context: every key the page wrote is gone, and every reload after it in that run finds it empty too. IndexedDB kept
   its values, and over HTTP the store was kept, so it is the browser's handling of file://, not the app's, which runs
   over HTTPS. Suites that read back a saved setting after a reload failed on it intermittently, on master as on
   every branch; verify-home carried the switch alone first.

   WHAT IT FIXES, AND WHAT IT DOES NOT. With --allow-file-access-from-files a reload, or a second goto() in the same
   page, kept the store in every run measured. A NEW PAGE in the same context still sometimes sees an empty store,
   with the switch as without it. verify-figreview's peer page did, so that suite now serves its own sheet over HTTP.
   A profile kept on disk did not help; serving the page over HTTP did. The app's suites cannot simply follow: over
   HTTP the app asks for files a file:// load never does (the sign-in probe's manifest, among them), a static server
   answers 404, and the suites that hold the console clean fail on it; and the result cache (scripts/trace-inputs.js)
   records only file:// loads, so it would stop seeing the build. Until that is designed, a suite that opens a
   second page of the app in one context on file:// can still find the store empty.

   WHAT ELSE IT DOES. It makes every file:// document and image same-origin with every other: a file:// page may
   fetch() another file, read a figure drawn to a canvas, reach into a Lab iframe. Every browser suite was run on the
   synthetic build with and without it, once each, and none differed in count or labels; the comparison is in the PR
   that moved it here. verify-pwa runs over HTTP, where the switch has nothing to act on.

   Merged, not replaced, so a suite's own flags (verify-pwa's --enable-precise-memory-info) still travel, and
   Chromium's only: WebKit and Firefox are handed no args. A probe page kept its store in WebKit; Firefox was not
   measured. */
const CHROMIUM_ARGS = ['--allow-file-access-from-files'];

/* Returned rather than applied so the stripping and the merge can be asserted
   without starting a browser — the whole point of a pure suite. */
function launchOptions(opts = {}, name = engineName()) {
  const o = { ...opts };
  if (name !== 'chromium') { delete o.args; return o; }
  o.args = [...new Set([...CHROMIUM_ARGS, ...(o.args || [])])];
  return o;
}

/* -- capabilities that are Chromium's, not the web's -------------------------
   Emulation.setCPUThrottlingRate and HeapProfiler.collectGarbage are Chrome
   DevTools Protocol calls. Playwright refuses newCDPSession outright on any
   other engine — "CDP session is only available in Chromium" — and three
   suites called it directly, so on WebKit they threw mid-run and printed no
   summary at all. The runner shows that as "did not report", which says
   nothing about the cause; it took a browser to find out.

   Both return whether they took effect rather than throwing or pretending,
   because the two honest failures here are opposite and equally bad: a check
   that dies on an engine it could mostly have run, and a check that passes
   because the thing it measures is unavailable and therefore reads as zero. */
async function cpuThrottle(page, rate) {
  if (engineName() !== 'chromium') return false;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  return true;
}

/* -- clipboard permissions, which each engine names differently -------------
   Chromium takes 'clipboard-read' and 'clipboard-write'. Playwright's WebKit
   knows only 'clipboard-read' (a write from a click needs no grant there),
   and refuses the whole context on a name it does not know: "Unknown
   permission: clipboard-write". verify-memorizer asked for both, and the
   first WebKit run in CI died 363 checks in on that one line. Firefox knows
   neither, so it gets none and its readText() check reports what it reads. */
function clipboardPermissions(name = engineName()) {
  if (name === 'chromium') return ['clipboard-read', 'clipboard-write'];
  if (name === 'webkit') return ['clipboard-read'];
  return [];
}

/* Resolves to a heap size in bytes, or null where the engine cannot say.
   NULL IS THE POINT. performance.memory is also Chromium-only, so a caller
   that read it directly on WebKit got `undefined`, coalesced it to 0, and
   compared 0 against a budget — a heap check that reports green precisely
   where it measured nothing. */
async function heapUsedBytes(page) {
  if (engineName() !== 'chromium') return null;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const n = await page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : null));
  return typeof n === 'number' ? n : null;
}

/* -- console noise that is the engine talking, not the app ------------------
   Twenty-five suites carried their own copy of
   /GroupMarker|GL Driver|swiftshader/ — the same copy-paste that had all of
   them calling chromium.launch(), one level up. It is here now so that adding
   an engine's quirk is one edit rather than twenty-five.

   WHY WEBKIT GETS ONE MORE. "There are too many active WebGL contexts on this
   page, the oldest context will be lost" is a resource notice from the
   browser's own bookkeeping. Measured on a BLANK PAGE with no application code
   at all, twenty contexts created and released one at a time:

                          WebKit      Chromium
     never released       4 warns     4 warns
     loseContext()        4 warns     0 warns
     loseContext() + 1x1  4 warns     0 warns

   Chromium returns the slot when a page releases a context; WebKit does not.
   So on WebKit no correct implementation can drive that message to zero, and a
   console-error check that fails on it is failing the app for a property of
   the browser — the same shape of error as a heap budget on an engine with no
   heap profiler.

   IT STAYS A HARD FAILURE ON CHROMIUM, deliberately. There it goes to zero
   when contexts are released properly, which makes it a real regression
   detector for the leak Heart3D.destroy() was fixed to stop. Suppressing it
   everywhere would trade a WebKit-only annoyance for the loss of the one
   signal that catches the bug coming back. */
function isEngineNoise(text, name = engineName()) {
  if (/GroupMarker|GL Driver|swiftshader/i.test(text)) return true;
  if (name !== 'chromium' && /too many active WebGL contexts/i.test(text)) return true;
  /* THE OTHER HALF OF THE SAME CAP, and it is the engine talking about a
     context the engine itself took away. WebKit allows a page sixteen WebGL
     contexts and does not return a slot when one is released; verify-heroart's
     destroy section deliberately builds TWENTY, to prove that destroy() hands
     its context back. Past the cap, WebKit evicts on its own, and a release of
     an evicted context logs "INVALID_OPERATION: loseContext: context already
     lost" — which is not an exception, so no try/catch can suppress it.

     Filtered rather than fixed because there is nothing left to fix: the app
     has exactly ONE loseContext() call site, in src/core/heart3d.js's
     destroy(), and it is guarded twice over — isContextLost() AND
     getParameter(VERSION) != null, because on WebKit the first still answers
     false for a context that has been evicted. Eight cycles produce zero of
     these; they appear only past sixteen, which is past what the engine
     supports and only a stress test ever reaches. Chromium returns released
     slots, never hits the cap, and so never emits this — which is why it stays
     a failure there. */
  if (name !== 'chromium' && /loseContext: context already lost/i.test(text)) return true;
  return false;
}

/* AND ONE PAGE ERROR, BY ITS STACK, NOT ITS WORDS. WebKit reports a Worker
   it would not start from a blob: URL — "Cannot load blob:… due to access
   control checks" — as an uncaught page error, even though pdf.js's
   PDFWorker._initialize wraps `new Worker` in try/catch and falls back to
   parsing on the main thread. Seen in verify-memorizer once per WebKit run,
   on the first PDF opened after a page.reload(); every PDF check in that
   suite still passes, because the fallback is real. Chromium never raises it.

   Matched on all three: the engine, that exact sentence as the stack's first
   line, and a PDFWorker frame. The same words from anywhere else, or on
   Chromium, are still an error. It is not dropped either: watch() files it
   as an event, so a run that saw it says so. */
function isEngineNoiseError(err, name = engineName()) {
  if (name === 'chromium' || !err) return false;
  const stack = String(err.stack || '');
  return /^Cannot load blob:\S+ due to access control checks\.$/.test(stack.split('\n')[0]) && /\bPDFWorker\b/.test(stack);
}

/* ── view transitions are off in Playwright's WebKit ───────────────────────────

   NOT THE APP, THE TEST BROWSER. Playwright 1.63's WebKit (26.6) crashes the
   page when a view transition starts while the outgoing screen holds animated
   layers: every first screen change on the owner's Windows machine, and on a
   Windows runner on the synthetic build (the rc branch reproduces it 3 of 3).
   Linux WebKit asserts on the same thing intermittently (#211). The iPad's
   Safari has not been seen to: the owner uses the app there daily, and it ran
   the self-test cleanly (#215). Making the app wait out the test browser's
   bug changed screen-change timing for every user and broke suites in turn,
   so the harness takes the transition away instead: every WebKit page loses
   startViewTransition before any script runs, and render() takes the instant
   swap it already has for browsers without the API.

   WHAT THIS COSTS, SAID OUT LOUD. A WebKit run does not exercise the fade.
   Chromium and Firefox still do. launch() prints that on every WebKit run, so
   a green one is never read as covering it, and SYSTOLE_WEBKIT_TRANSITIONS=1
   puts the API back for a run by hand. That the crash is still there is
   re-checked on every push to rc, by rc-windows.yml's control step
   (tools/rc-webkit-probe.js: raw Playwright, transitions left on, must crash),
   not through this switch. */
const NO_TRANSITIONS = () => { try { delete Document.prototype.startViewTransition; } catch (_) {} };
function webkitTransitionsOff(name = engineName()) {
  return name === 'webkit' && process.env.SYSTOLE_WEBKIT_TRANSITIONS !== '1';
}

/* ── what a page loads from disk, for the result cache ────────────────────────
   scripts/trace-inputs.js sees what NODE reads. A browser opens file:// URLs by
   itself, so a suite that loads a page from the repository depends on every
   file the page asks for, and node never sees one of them. Where a run is being
   traced (SYSTOLE_TRACE_FILE, set by scripts/suite-cache.js), each context
   writes the file:// URL of each request it makes. Chromium and WebKit report
   the document, stylesheets, scripts, images, frames and modules alike, which
   verify-suitecache holds in whichever engine runs it. Nothing else changes:
   a run that is not being traced does not touch the browser at all. */
function traceFileRequests(browser) {
  if (!process.env.SYSTOLE_TRACE_FILE) return;
  const { noteBrowserRequest } = require('../scripts/trace-inputs.js');
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o) => { const ctx = await newContext(o); ctx.on('request', r => noteBrowserRequest(r.url())); return ctx; };
}

async function launch(opts = {}) {
  const name = engineName();
  const playwright = require('playwright');
  const browser = await playwright[name].launch(launchOptions(opts, name));
  traceFileRequests(browser);
  if (!webkitTransitionsOff(name)) return browser;
  console.log('  note: view transitions are OFF in this WebKit run (Playwright WebKit 26.6 crashes on them); screens swap instantly. SYSTOLE_WEBKIT_TRANSITIONS=1 restores them.');
  /* browser.newPage() makes its own context through newContext(), so one
     wrapper covers both. */
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o) => { const ctx = await newContext(o); await ctx.addInitScript(NO_TRANSITIONS); return ctx; };
  return browser;
}

/* ── a page whose requests a test can actually intercept ──────────────────────

   MEASURED, NOT GUESSED. The first run of the suite against the SERVED split
   build failed every AI assertion in ten suites — no stub ever fired, and the
   app's fetch went to the real Google endpoint and came back 400. The cause is
   the service worker: a controlled page's fetches are re-issued by the worker,
   and page.route() does not see requests a service worker makes.

   Two contexts against a fixture that registers a passthrough worker and then
   fetches a routed URL:

       serviceWorkers: allow   controlled: true    route fired: 0   fetch threw
       serviceWorkers: block   controlled: false   route fired: 1   stub returned

   That is the whole of it. The suites have always passed on file://, where no
   service worker exists to swallow anything, and the moment the same build is
   served they stop being able to stub at all.

   So a suite that intercepts requests asks for a context with no service
   worker. It changes nothing on file:// — there was never one — and on http it
   is the difference between testing the app and testing Google's 400 page.

   NOT FOR SUITES THAT TEST THE WORKER ITSELF. verify-pwa and verify-
   cachebuckets are about caching and offline behaviour, and blocking the thing
   they exist to exercise would make them pass while proving nothing. Checked:
   none of the ten suites that stub AI requests mentions a service worker. */
async function routablePage(browser, opts = {}) {
  const context = await browser.newContext({ ...opts, serviceWorkers: 'block' });
  return context.newPage();
}

module.exports = { ENGINES, DEFAULT_ENGINE, engineName, launchOptions, launch, routablePage, webkitTransitionsOff,
                   cpuThrottle, heapUsedBytes, isEngineNoise, isEngineNoiseError, clipboardPermissions };
