#!/usr/bin/env node
/*
 * The Living Diagram's ambient mode, in a browser: does the ambient block in
 * app/systole.html keep the promises livingDiagram.js makes?
 *
 *   NODE_PATH=$(npm root -g) node tests/verify-ambient.js
 *
 * Takes no build: a scaffold gets the ambient block cut out of the page that
 * ships, and the views are this repository's own modules — Heart3D, ECG12 and
 * Leads12, Wiggers and Physio, LivingDiagram — loaded as the page embeds them.
 * Nothing under test is a copy.
 *
 * WHAT IS HELD, each a promise from livingDiagram.js's header or from the
 * step's own:
 *
 *   it waits for IDLE_MS of no interaction, and not a moment less
 *   the home screen only: not the quiz, not with the Apex panel open, not in
 *     Focus Mode, never under prefers-reduced-motion
 *   it cycles views without showing the same one twice running
 *   a tap closes it WITHOUT pressing what was beneath the finger
 *   a key closes it; hiding the tab closes it
 *   the WebGL heart costs one context however often it is shown: it is built
 *     once and woken on later visits. Counted at getContext, because WebKit
 *     keeps a released context's slot and Chromium returns it, so the
 *     "too many active WebGL contexts" warning, also held, fires only in WebKit
 *
 * Time is driven through AMBIENT.tick(now) rather than waited for: a two
 * minute idle threshold is a number to pass, not a duration to sit through.
 *
 * WHAT THIS CANNOT SAY: how it looks over the real home screen, or on an
 * iPad's GPU. Those need the build and the device.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, isEngineNoise } = require('./_engine');
const { onDeath } = require('./_deathnote.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

const ROOT = path.join(__dirname, '..');
const src = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ambient-'));
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {} });

/* The environment the earlier steps would supply: the modules, an S with a
   screen, a #shell the Apex panel toggles `ai-open` on, and one door under
   the middle of the screen, to find out whether a tap on the overlay presses
   it. The anchor is spelled as ambient-patch.js spelled it. */
const MODULES = ['src/core/physio.js', 'src/core/leads12.js', 'src/ui/ecg12.js',
                 'src/ui/wiggers.js', 'src/core/heart3d.js', 'src/ui/livingDiagram.js'];
const SCAFFOLD = `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;height:100vh} #door{position:fixed;left:50%;top:50%;width:240px;height:120px;
  transform:translate(-50%,-50%)}</style></head><body>
<div id="shell"><button id="door" onclick="window.doorPresses=(window.doorPresses||0)+1">a door</button></div>
${MODULES.map(m => '<script>' + src(m) + '</script>').join('\n')}
<script>
var S = { screen: 'home', focusMode: false };
/* ══════════════ Durable memory — see src/core/memory.js ══════════════ */
</script>
</body></html>`;

/* The ambient block as the page ships it, cut out of app/systole.html between
   its banner and its closing line, each required once. Until the patch chain
   was retired this ran ambient-patch.js over the scaffold; the code now lives
   in the page, and a suite that ran the patch would go on passing after the
   page changed. */
const PAGE = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
const FROM = '/* ═════════ Living Diagram — ambient mode, see src/ui/livingDiagram.js ═════════ */';
const TO = '           live: function(){ return !!live; } };\n})();';
const counts = [FROM, TO].map(a => PAGE.split(a).length - 1);
const AMBIENT_SRC = counts[0] === 1 && counts[1] === 1
  ? PAGE.slice(PAGE.indexOf(FROM), PAGE.indexOf(TO, PAGE.indexOf(FROM)) + TO.length) : '';

const OUT = path.join(TMP, 'out.html');
const ANCHOR = '/* ══════════════ Durable memory — see src/core/memory.js ══════════════ */';
fs.writeFileSync(OUT, SCAFFOLD.replace(ANCHOR, AMBIENT_SRC + '\n' + ANCHOR), 'utf8');

head('the ambient block is read from the page that ships');
ok('its banner and its closing line each occur once in app/systole.html', counts[0] === 1 && counts[1] === 1,
   `banner ${counts[0]}, close ${counts[1]}`);
ok('and the cut is the whole module, not a fragment', /var AMBIENT = \(function\(\)\{/.test(AMBIENT_SRC) && AMBIENT_SRC.length > 4000,
   `${AMBIENT_SRC.length} characters`);
if (!AMBIENT_SRC) { console.log(`\n${passed} passed, ${failed} failed`); process.exit(1); }

(async () => {
  const browser = await launch();
  /* hasTouch, because the device this is for is an iPad: the tap below is a
     real touchscreen tap, not a mouse click standing in for one. */
  const ctx = await browser.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [], contextWarnings = [];
  onDeath(() => ({ section, checks: passed + failed, errors }));
  page.on('pageerror', e => errors.push(String(e.message).slice(0, 120)));
  page.on('console', m => {
    const t = m.text();
    if (/too many active webgl contexts/i.test(t)) contextWarnings.push(t.slice(0, 100));
    else if (m.type() === 'error' && !isEngineNoise(t)) errors.push(t.slice(0, 120));
  });
  /* WebGL contexts counted at the source, before any code runs, as verify-heartreuse counts them:
     the warning below only fires in an engine that keeps a released context's slot, so on
     Chromium it cannot see a heart rebuilt on every visit. A marked canvas is counted once. */
  await page.addInitScript(() => {
    window.__ctx = 0;
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const g = orig.call(this, type, ...rest);
      if (/webgl/i.test(type) && g && !this.__counted) { this.__counted = true; window.__ctx++; }
      return g;
    };
  });
  await page.goto('file://' + OUT);

  const state = () => page.evaluate(() => ({
    active: AMBIENT.active(), view: AMBIENT.view(),
    overlays: document.querySelectorAll('.ambient').length,
  }));
  const IDLE = await page.evaluate(() => LivingDiagram.IDLE_MS);
  const later = ms => page.evaluate(ms => { AMBIENT.tick(Date.now() + ms); }, ms);

  head('it waits, and only where it may');
  ok('the patched page defines AMBIENT and is not showing it yet',
     await page.evaluate(() => typeof AMBIENT === 'object' && !AMBIENT.active()));
  await later(IDLE - 5000);
  ok('five seconds short of the idle threshold, it stays away', !(await state()).active);
  await later(IDLE + 1000);
  const on = await state();
  ok('past the threshold on the home screen, it comes up', on.active && on.overlays === 1,
     `active ${on.active}, ${on.overlays} overlay(s), view ${on.view}`);
  ok('showing a view that actually drew', await page.evaluate(() => AMBIENT.live()), String(on.view));
  await page.evaluate(() => AMBIENT.exit());

  for (const [name, set, unset] of [
    ['not on the quiz', () => { S.screen = 'quiz'; }, () => { S.screen = 'home'; }],
    ['not with the Apex panel open', () => document.getElementById('shell').classList.add('ai-open'),
                                     () => document.getElementById('shell').classList.remove('ai-open')],
    ['not in Focus Mode', () => { S.focusMode = true; }, () => { S.focusMode = false; }],
  ]) {
    await page.evaluate(set);
    await later(IDLE * 3);
    const st = await state();
    ok(name, !st.active && st.overlays === 0, `active ${st.active}`);
    await page.evaluate(unset);
    await page.evaluate(() => AMBIENT.tick());   /* registers the screen, now */
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await later(IDLE * 3);
  ok('never under prefers-reduced-motion', !(await state()).active);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  /* Eligibility is checked while it runs, too, not only on the way in. */
  await later(IDLE + 1000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await later(IDLE + 2000);
  ok('and it leaves if reduced motion is switched on while it is showing', !(await state()).active);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  /* Coming back to the home screen is not idleness on it. THE IDLE CLOCK MUST
     BE GENUINELY OLD FIRST: a first draft ran this straight after an exit(),
     which resets the clock, so "not raised at once" held whatever screen
     changes did — it passed with the reset removed. Now three idle
     thresholds pass on another screen before the return home. */
  const back = await page.evaluate(({ idle }) => {
    const t0 = Date.now();
    S.screen = 'lab';  AMBIENT.tick(t0 + idle * 3);
    S.screen = 'home'; AMBIENT.tick(t0 + idle * 3 + 1000);
    const atOnce = AMBIENT.active();
    AMBIENT.tick(t0 + idle * 4 + 2000);
    const after = AMBIENT.active();
    AMBIENT.exit();
    return { atOnce, after };
  }, { idle: IDLE });
  ok('returning to the home screen after long idleness elsewhere does not raise it at once',
     back.atOnce === false, `active on return: ${back.atOnce}`);
  ok('but idling there for the full threshold still does', back.after === true);

  head('it cycles');
  await later(IDLE + 1000);
  /* The next view is picked at random, so thirteen of them could miss one by chance, about once in ten thousand runs: Chromium
     CI on master drew heart and ecg alone on 2 December 2026, with no page error. The picks are made from a seeded sequence
     here, the same every run; a view that cannot be drawn is still missing whatever the seed. */
  const seq = await page.evaluate(() => {
    const random = Math.random;
    let seed = 0x2f6b9d1;
    Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    try {
      const out = [AMBIENT.view()];
      for (let i = 0; i < 12; i++) { AMBIENT.next(); out.push(AMBIENT.view()); }
      return { seq: out, live: AMBIENT.live() };
    } finally { Math.random = random; }
  });
  const repeats = seq.seq.filter((v, i) => i > 0 && v === seq.seq[i - 1]).length;
  ok('thirteen views, never the same one twice running', repeats === 0 && seq.seq.length === 13, seq.seq.join(' '));
  ok('and all three views appear', ['heart', 'ecg', 'pvloop'].every(v => seq.seq.includes(v)),
     [...new Set(seq.seq)].join(', '));

  head('closing it');
  /* The door sits under the middle of the screen. Waking the screen must not
     press it — by touch or by mouse. */
  const presses = () => page.evaluate(() => window.doorPresses || 0);
  await page.touchscreen.tap(597, 417);
  const afterTap = await state();
  ok('a tap closes it', !afterTap.active && afterTap.overlays === 0, `active ${afterTap.active}`);
  ok('without pressing what was beneath the finger', (await presses()) === 0, `${await presses()} door press(es)`);
  await page.touchscreen.tap(597, 417);
  ok('and the next tap, with it gone, reaches the door as normal', (await presses()) === 1, `${await presses()}`);

  /* A hand already on the mouse, clicking to wake the screen: the cursor is
     over the door before ambient mode comes up, and the click moves nothing. */
  await page.mouse.move(597, 417);
  await later(IDLE + 1000);
  await page.mouse.move(599, 418, { steps: 3 });
  ok('a jitter of the mouse does not close it', (await state()).active);
  await page.mouse.down(); await page.mouse.up();
  const afterClick = await state();
  ok('a mouse click closes it, and does not press the door either',
     !afterClick.active && (await presses()) === 1, `active ${afterClick.active}, ${await presses()} press(es)`);
  await later(IDLE + 1000);
  await page.mouse.move(897, 417, { steps: 12 });
  ok('a deliberate mouse movement closes it', !(await state()).active);

  await later(IDLE + 1000);
  await page.keyboard.press('Shift');
  ok('a key closes it', !(await state()).active);

  await later(IDLE + 1000);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  });
  ok('hiding the tab closes it', !(await state()).active);

  head('the WebGL heart is built once, however many visits it has');
  /* Twenty times onto the heart view and off again. PRECONDITION FIRST: if
     Heart3D could not draw here, no context was ever made and "no warning"
     would be the absence of a test. So the heart must have been live on
     every one of those visits. */
  /* DETERMINISTIC, NOT LIKELY. The first version stepped to the heart at
     random with six tries per visit — a miss one visit in sixty, so about one
     run in four came back "19 of 20" for no reason in the code. With the
     random source held at 0, nextView lands on VIEWS[0], the heart, every
     time it is not already showing. Restored after. */
  const visits = await page.evaluate(async () => {
    let live = 0;
    const rnd = Math.random;
    Math.random = () => 0;
    for (let i = 0; i < 20; i++) {
      AMBIENT.enter();
      if (AMBIENT.view() === 'heart' && AMBIENT.live()) live++;
      await new Promise(r => setTimeout(r, 30));
      AMBIENT.exit();
    }
    Math.random = rnd;
    return { live, overlays: document.querySelectorAll('.ambient').length, contexts: window.__ctx };
  });
  await page.waitForTimeout(300);
  ok('the heart view drew on all twenty visits (the precondition)', visits.live === 20, `${visits.live} of 20`);
  /* Exactly one: the heart is built once and woken on every later visit. Zero would mean it
     never drew, which the precondition above already refuses. */
  ok('one WebGL context in the whole run, however many visits the heart had', visits.contexts === 1,
     `${visits.contexts} context(s)`);
  ok('and no context was discarded for want of room', contextWarnings.length === 0,
     contextWarnings.length ? `${contextWarnings.length} warning(s): ${contextWarnings[0]}` : 'none');
  ok('and no overlay was left behind', visits.overlays === 0, `${visits.overlays} left`);

  head('a lost context that comes back is rebuilt, not reused');
  /* Heart3D clears its lost flag on webglcontextrestored but does not rebuild its buffers,
     programs or VAOs (heart3d.js says why), so a restored instance has a context and nothing
     to draw with. Ambient keeps one heart across visits; after a loss the next visit must build
     a new one, on a new canvas, for exactly one more context, as the hero does. This is what an
     iPadOS memory reclaim looks like, driven here with WEBGL_lose_context. */
  const lostRun = await page.evaluate(async () => {
    const rnd = Math.random;
    Math.random = () => 0;
    try {
      AMBIENT.enter();
      const cv1 = document.querySelector('.ambient-canvas');
      const gl = cv1 && cv1.getContext('webgl2');
      const ext = gl && gl.getExtension('WEBGL_lose_context');
      if (!ext || AMBIENT.view() !== 'heart') { AMBIENT.exit(); return { skipped: true }; }
      const before = window.__ctx;
      ext.loseContext();
      await new Promise(r => setTimeout(r, 150));
      ext.restoreContext();
      await new Promise(r => setTimeout(r, 300));
      AMBIENT.exit();
      AMBIENT.enter();
      const cv2 = document.querySelector('.ambient-canvas');
      const out = { skipped: false, before, after: window.__ctx, fresh: !!cv2 && cv2 !== cv1,
                    live: AMBIENT.view() === 'heart' && AMBIENT.live() };
      AMBIENT.exit();
      return out;
    } finally { Math.random = rnd; }
  });
  if (lostRun.skipped) {
    ok('WEBGL_lose_context was available to drive this', false, 'extension unavailable, or the heart was not showing');
  } else {
    ok('the next visit builds the heart on a new canvas', lostRun.fresh);
    ok('for exactly one more context', lostRun.after === lostRun.before + 1, `${lostRun.before} → ${lostRun.after}`);
    /* Narrow on purpose: AMBIENT.live() says a view object is mounted, not that it drew. It
       guards a fix that drops the heart and never builds another. */
    ok('and ambient mode reports the heart view as live', lostRun.live);
  }

  head('and nothing broke');
  ok('no page or console error', errors.length === 0, errors.slice(0, 2).join(' | ') || 'clean');

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
