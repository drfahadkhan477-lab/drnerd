#!/usr/bin/env node
/*
 * Echo Studio's live picture, in the app: src/ui/echoview.js and src/ui/echocontrols.js, on the screen src/ui/echo.js writes.
 *
 *   node tests/verify-echoview.js build/synthetic/systole.html
 *
 * That the heart is right, and that a tap asks for the right picture, are held without a browser (verify-echoheart-pure,
 * verify-echoui-pure). This is what needs one: that the picture is drawn where the screen is, keeps time, does what its
 * buttons say, and stops when nobody can see it.
 *
 * What is measured, rather than assumed:
 *   - the canvas is in its place, as sharp as the screen, with a heart on it and black round the fan;
 *   - it moves while it plays, thirty times a second at the most, and the slider goes with it; paused, it asks for no
 *     frame and its pixels do not change;
 *   - a tap on it stops and starts it, a drag across runs the beat, a drag up or down is the page's; the slider does the
 *     same for a finger or an arrow key; End-diastole and End-systole stop it at the R wave and at the smallest ventricle;
 *   - a new diagnosis changes the heart on the same canvas, a part at a time; a sign is found in its own view, marked, said
 *     in words, and lit in the list; its probe, its instructions and its line go with it, and nothing else is drawn again;
 *   - the Doppler strip is on the picture in Doppler, and not otherwise;
 *   - it asks for no frame off the screen, on the Calculator, in a hidden page, or on another screen, and is there again on coming back;
 *   - the visual guide opens in 2D even if the reference tab was in Doppler;
 *   - with Reduce Motion on it starts still, whole, and a new diagnosis is there at once; Play still plays it;
 *   - on an iPad either way up and on a phone it fits, stays in sight while its signs are read, every control is at
 *     least 44 px, and the Apex button covers no Echo control;
 *   - on an iPad on its side the picture takes its column, with Play and the slider on the first screen and every other key in
 *     reach under the held picture (the owner's choice, December 2026; it was held above all of them, 240 px wide); on one
 *     upright every key is on the first screen. Getting this view's values have room to read on both;
 *   - the picture is as wide as the column it stands in at every size, so nothing shows beside it while it is held, and the
 *     banner, the tabs and the diagnoses never touch; on a phone each key's name is on one line and Apex's button is a circle;
 *   - in a short landscape window the live picture keeps a usable width.
 * Pixels are read from the canvas itself, not from a photograph of the page, so nothing over it can stand in for it.
 */
'use strict';
const path = require('path');
const { launch, isEngineNoise } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted, onScreen, quiet, resolved, resized, atRest } = require('./_render.js');
const { isolated } = require('./_isolate.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-echoview.js <build.html>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };
const J = JSON.stringify;

/* In the page: the picture's state, its pixels, and the frames it asks for. A sample is a coarse grid over the canvas, so two
   are compared by how much of the picture differs. */
const HELPERS = () => {
  window.__echo = {
    st: () => { const v = EchoControls.view(); return v ? v.state() : null; },
    canvas: () => document.querySelector('.echo-screen canvas'),
    grid(n = 64) { const c = this.canvas(); if (!c) return []; const o = document.createElement('canvas'); o.width = n; o.height = n; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, out = []; for (let i = 0; i < d.length; i += 4) out.push((d[i] + d[i + 1] + d[i + 2]) / 3); return out; },
    /* The mean brightness of a part of the canvas, its corners as fractions of it. */
    lit(x0, y0, x1, y1) { const n = 64, a = this.grid(n); let s = 0, k = 0; for (let y = Math.floor(y0 * n); y < y1 * n; y++) for (let x = Math.floor(x0 * n); x < x1 * n; x++) { s += a[y * n + x]; k++; } return s / k; },
    differs(a, b) { let n = 0; a.forEach((v, i) => { if (Math.abs(v - b[i]) > 6) n++; }); return n / a.length; },
    /* How many different moments it showed in that time: it draws one picture a moment. */
    async frames(ms) { const seen = new Set(), t0 = performance.now(); while (performance.now() - t0 < ms) { seen.add(this.st().t); await new Promise(r => requestAnimationFrame(r)); } return { drawn: seen.size, ms: performance.now() - t0 }; },
    async wait(ms) { await new Promise(r => setTimeout(r, ms)); },
    /* For a picture that has been stopped, or that Reduce Motion holds. One that plays is never still: asked of it, this runs
       out, and says so to the check at the foot of this file, for most callers do not read what it returns. */
    async still() { for (let i = 0; i < 200; i++) { if (!this.st().drawing) return true; await this.wait(20); } const s = this.st(); console.info('echo-wait-ran-out ' + JSON.stringify([s.shown.id, s.shown.mode, s.playing ? 'playing' : 'stopped'])); return false; },
    /* The picture given time to come to what was asked of it, playing or not. What it came to is read after, by the check. */
    async comes(want) { for (let i = 0; i < 200; i++) { const s = this.st(); if (s && Object.keys(want).every(k => s.shown[k] === want[k])) return; await this.wait(20); } },
  };
};

(async () => {
  const browser = await launch();
  const errors = [], events = [], ranOut = [];
  onDeath(() => ({ section, checks: passed + failed, errors: errors.concat(events), fixture: URL }));
  const settings = opts => Object.assign({ viewport: { width: 834, height: 1194 }, serviceWorkers: 'block' }, opts);
  const open = async opts => pageIn(await browser.newContext(settings(opts)));
  /* A scenario of its own, in a context that is stopped and closed whatever it did (tests/_isolate.js). */
  const alone = (opts, scenario) => isolated(browser, settings(opts), async context => scenario((await pageIn(context)).page));
  const pageIn = async context => {
    const page = watch(await context.newPage(), events);
    page.on('pageerror', e => errors.push(String(e.message).slice(0, 160)));
    page.on('console', m => { if (/^echo-wait-ran-out /.test(m.text())) ranOut.push(section + ' ' + m.text().slice(18)); });
    page.on('console', m => { if (m.type() === 'error' && !isEngineNoise(m.text())) errors.push('console: ' + m.text().slice(0, 160)); });
    await page.goto(URL, { waitUntil: 'domcontentloaded' }); await booted(page); await page.evaluate(HELPERS);
    return { context, page };
  };
  const echo = async page => { await page.evaluate(() => goEcho()); await onScreen(page, 'echo', { marker: '.echo-screen canvas' }); await quiet(page); };
  const press = (page, what, value) => page.evaluate(([w, v]) => { const b = [...document.querySelectorAll('.echo-studio [data-echo-do="' + w + '"]')].find(x => v === null || x.getAttribute('data-value') === v); b.click(); }, [what, value === undefined ? null : String(value)]);
  const st = page => page.evaluate(() => __echo.st());
  const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 20000 }).then(() => true, () => false);

  const { context, page } = await open({ deviceScaleFactor: 2, hasTouch: true });

  head('the picture is on the screen');
  {
    await page.evaluate(() => homeGo(2, false));
    /* Looked at from the tap itself: the sweep is under half a second, and may be over before another call reaches the page. */
    const swept = await page.evaluate(async () => { document.querySelector('#homePage2 [data-action="goEcho"]').click(); let half = false, whole = false;
      for (let i = 0; i < 400 && !whole; i++) { const l = __echo.lit(0.2, 0.4, 0.4, 0.7), r = __echo.lit(0.6, 0.4, 0.8, 0.7); if (l > 25 && r < 12) half = true; if (l > 25 && r > 25) whole = true; await new Promise(next => requestAnimationFrame(next)); } return { half, whole }; });
    ok('opened from the Labs card, the first picture is swept in from its left', swept.half && swept.whole, J(swept));
    await onScreen(page, 'echo', { marker: '.echo-screen canvas' }); await quiet(page); await page.evaluate(() => __echo.wait(500));
    const box = await page.evaluate(() => { const c = __echo.canvas(), h = document.querySelector('.echo-screen'), r = h.getBoundingClientRect(); return { n: document.querySelectorAll('canvas.echo-canvas').length, w: c.width, h: c.height, cw: r.width, ch: r.height, dpr: Math.min(2, devicePixelRatio) }; });
    ok('one canvas fills its place, as sharp as the screen', box.n === 1 && Math.abs(box.w - box.cw * box.dpr) <= 2 && Math.abs(box.h - box.ch * box.dpr) <= 2 && box.cw > 700, J(box));
    const lit = await page.evaluate(() => ({ fan: __echo.lit(0.35, 0.3, 0.65, 0.8), corner: __echo.lit(0.02, 0.2, 0.12, 0.5) }));
    ok('with a scan inside the fan and black outside it', lit.fan > 25 && lit.corner < 8, J(lit));
    const s = await st(page);
    ok('it is the normal heart, playing, in the first of its views', s.shown.id === 'normal' && s.shown.view === 'plax' && s.playing && s.shown.mode === '2d', J([s.shown.id, s.shown.view, s.playing]));
    const name = await page.evaluate(() => { const c = __echo.canvas(); return c.getAttribute('role') + ' ' + c.getAttribute('aria-label'); });
    ok('and has a name that says what it is', /^img Simulated echocardiogram\. .*Parasternal long axis.*Normal heart/.test(name), name);
  }

  head('it keeps time, and stops when it is told');
  {
    const run = await page.evaluate(async () => { const a = __echo.grid(), t0 = __echo.st().t, c0 = +document.querySelector('.echo-cine').value; const f = await __echo.frames(1000); return { f, t: __echo.st().t - t0, moved: __echo.differs(a, __echo.grid()), slider: document.querySelector('.echo-cine').value - c0 }; });
    ok('playing, a second is a beat and a quarter and the picture changes with it', run.t > 0.6 && run.t < 1.6 && run.moved > 0.03, J({ beats: +run.t.toFixed(2), changed: +run.moved.toFixed(3) }));
    ok('in thirty frames or fewer', run.f.drawn > 4 && run.f.drawn <= 34, run.f.drawn + ' in ' + Math.round(run.f.ms) + ' ms');
    ok('and the slider goes with it', run.slider !== 0, String(run.slider));
    await press(page, 'play');
    const stopped = await page.evaluate(async () => { const s = await __echo.still(), a = __echo.grid(), t = __echo.st().t; await __echo.wait(350); return { s, same: __echo.differs(a, __echo.grid()) === 0 && __echo.st().t === t, drawing: __echo.st().drawing, word: document.querySelector('.echo-play').textContent.trim() }; });
    ok('Pause stops it: it asks for no frame, no pixel changes, and the button now says Play', stopped.s && stopped.same && !stopped.drawing && stopped.word === 'Play', J(stopped));
    /* Supply two slow frames and a stall while paused between the ordinary browser checks. */
    const clock = await page.evaluate(() => {
      const view = EchoControls.view(), request = window.requestAnimationFrame, start = performance.now();
      let tick;
      window.requestAnimationFrame = callback => { tick = callback; return 1; };
      try {
        view.play(true);
        tick(start);
        const a = view.state().t;
        tick(start + 200);
        const b = view.state().t;
        tick(start + 1200);
        return [b - a, view.state().t - b];
      } finally {
        window.requestAnimationFrame = request;
        view.play(false);
        tick(start + 1216);
      }
    });
    ok('a 200 ms frame advances a quarter beat, and a stall advances at most 250 ms', Math.abs(clock[0] - 0.25) < 0.001 && Math.abs(clock[1] - 0.3125) < 0.001, J(clock));
    const ends = await page.evaluate(async () => { const at = async w => { document.querySelector('[data-echo-do="stop"][data-value="' + w + '"]').click(); await __echo.still(); const s = __echo.st(); return { f: +(s.t % 1).toFixed(3), playing: s.playing, spoken: document.querySelector('.echo-cine').getAttribute('aria-valuetext') }; };
      const full = await at('full'), empty = await at('empty'), vol = f => EchoHeart.read(EchoHeart.beat('normal'), 'vlv', f); return { full: [full.f, vol(full.f)], empty: [empty.f, vol(empty.f)], least: EchoHeart.beat('normal').ch.vlv.lo, still: !full.playing && !empty.playing, spoken: empty.spoken }; });
    ok('End-diastole stops it at the R wave with the ventricle full, End-systole at its smallest', ends.still && Math.abs(ends.full[0] - 0.225) < 0.01 && ends.full[1] > ends.empty[1] * 2 && Math.abs(ends.empty[1] - ends.least) < 1.5, J(ends));
    ok('and the slider says in words where it is', /beat \d of \d/.test(ends.spoken || ''), String(ends.spoken));
    await press(page, 'play'); await press(page, 'speed', 0.25);
    const slow = await page.evaluate(async () => { const a = __echo.st().t, t0 = performance.now(); await __echo.wait(1200); const beats = (__echo.st().t - a) / ((performance.now() - t0) / 800); return { beats, on: [...document.querySelectorAll('[data-echo-do="speed"][aria-pressed="true"]')].map(b => b.getAttribute('data-value')) }; });
    ok('a quarter speed is a quarter of the beats, and the only speed lit', slow.beats > 0.12 && slow.beats < 0.32 && J(slow.on) === J(['0.25']), J(slow));
    await press(page, 'speed', 1);
  }

  head('a finger on it');
  {
    const place = await page.evaluate(() => { const r = __echo.canvas().getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
    await page.mouse.click(place.x, place.y); await until(page, () => !__echo.st().playing); const a = await st(page);
    await page.mouse.click(place.x, place.y); await until(page, () => __echo.st().playing); const b = await st(page);
    ok('a tap stops it and another starts it', !a.playing && b.playing, J([a.playing, b.playing]));
    await press(page, 'play'); await page.evaluate(() => __echo.still()); const from = await st(page);
    await page.mouse.move(place.x - 100, place.y); await page.mouse.down(); await page.mouse.move(place.x - 80, place.y, { steps: 2 }); await page.mouse.move(place.x - 80 + place.w / 3, place.y, { steps: 8 }); await page.mouse.up(); const to = await st(page);
    ok('a drag across runs the beat with the finger: a third of the way is a beat, and it stays stopped', Math.abs(to.t - from.t - 1) < 0.15 && !to.playing, (to.t - from.t).toFixed(2) + ' beats');
    await page.mouse.move(place.x, place.y - 60); await page.mouse.down(); await page.mouse.move(place.x + 6, place.y + 60, { steps: 6 }); await page.mouse.up(); const down = await st(page);
    ok('a drag down is the page\'s: the beat stays where it was, and it is not a tap', down.t === to.t && !down.playing, J([to.t, down.t]));
    ok('and the page may take it from the first touch', await page.evaluate(() => getComputedStyle(__echo.canvas()).touchAction) === 'pan-y');
    await press(page, 'play');
    const slid = await page.evaluate(async () => { const c = document.querySelector('.echo-cine'); c.value = 1.4; c.dispatchEvent(new Event('input', { bubbles: true })); await __echo.still(); return __echo.st(); });
    ok('the slider moves the beat, and stops it', Math.abs(slid.t - 1.4) < 1e-6 && !slid.playing, J([slid.t, slid.playing]));
    const end = await page.evaluate(async () => { const c = document.querySelector('.echo-cine'); c.value = 99; c.dispatchEvent(new Event('input', { bubbles: true })); await __echo.still(); const at = +c.value; c.value = 1.4; c.dispatchEvent(new Event('input', { bubbles: true })); await __echo.still(); return [at, +c.max]; });
    ok('taken to its end, it stays there', end[0] === end[1] && end[0] > 2.9, J(end));
    await page.focus('.echo-cine'); await page.keyboard.press('ArrowRight'); const key = await st(page);
    ok('an arrow key on it is one step of the beat', Math.abs(key.t - 1.42) < 1e-6, String(key.t));
  }

  head('another heart, and what to look for in it');
  {
    await press(page, 'play');
    const grew = await page.evaluate(async () => {
      __echo.canvas().dataset.mark = 'same'; document.querySelector('[data-echo-disease="hcm"]').click(); await __echo.wait(400);
      const s = __echo.st(); return { same: __echo.canvas().dataset.mark === 'same', id: s.shown.id, playing: s.playing, chosen: document.querySelector('.echo-pick.on').textContent, h2: document.querySelector('.echo-notes h2').textContent, focus: document.activeElement.getAttribute('data-echo-disease') }; });
    ok('a diagnosis tapped is the heart shown, on the same canvas, still playing, and focus stays on its name', grew.same && grew.id === 'hcm' && grew.playing && grew.chosen === 'Hypertrophic cardiomyopathy' && grew.h2 === grew.chosen && grew.focus === 'hcm', J(grew));
    /* Held still, so that what changes from frame to frame is the heart and not the beat. */
    await page.evaluate(async () => { EchoControls.view().play(false); EchoControls.view().stop('full'); await __echo.still(); });
    const steps = await page.evaluate(async () => { document.querySelector('[data-echo-disease=""]').click(); await __echo.wait(900); await __echo.still(); const a = __echo.grid(); document.querySelector('[data-echo-disease="hcm"]').click(); const mid = []; for (let i = 0; i < 60; i++) { mid.push(__echo.grid()); if (!__echo.st().drawing) break; await new Promise(r => requestAnimationFrame(r)); } await __echo.still(); const b = __echo.grid(), whole = __echo.differs(a, b);
      return { whole, between: mid.filter(m => { const x = __echo.differs(a, m), y = __echo.differs(m, b); return x > whole * 0.15 && y > whole * 0.15; }).length }; });
    ok('it grows out of the last one: pictures between the two are drawn on the way', steps.whole > 0.02 && steps.between >= 2, J(steps));
    await page.evaluate(() => { document.querySelector('.echo-notes h2').dataset.kept = '1'; });
    await press(page, 'sign', 2); await page.evaluate(() => __echo.still());
    const sign = await page.evaluate(() => { const s = __echo.st(), on = a => [...document.querySelectorAll('[data-echo-do="' + a + '"][aria-pressed="true"]')].map(b => b.getAttribute('data-value')).join(); const t = EchoSigns.SIGNS.hcm[2];
      return { want: [t.view, t.mode, t.at], got: [s.shown.view, s.shown.mode, s.t], lit: [on('sign'), on('view'), on('mode')], say: document.querySelector('.echo-say').textContent, card: document.querySelector('.echo-view b').textContent, view: Echo.VIEWS.find(v => v.id === t.view).name, probe: document.querySelector('.echo-probe').getAttribute('style'), kept: document.querySelector('.echo-notes h2').dataset.kept, label: __echo.canvas().getAttribute('aria-label') }; });
    ok('a sign is found: its own view, its Doppler and its moment on the picture, and its row, its view and its mode lit', J(sign.want) === J(sign.got) && J(sign.lit) === J(['2', sign.want[0], sign.want[1]]), J([sign.want, sign.got, sign.lit]));
    ok('the line under it reads the trace, and how the view is obtained has changed with it, card and probe', /m\/s, a gradient of \d+ mmHg/.test(sign.say) && sign.card === sign.view && /translate\(80px,78px\)/.test(sign.probe), J([sign.say, sign.card, sign.probe]));
    ok('while the rest of the screen was not drawn again', sign.kept === '1');
    ok('and the picture\'s name says it too', /LV outflow, Peak/.test(sign.label), sign.label);
    /* Two places. Beside the middle, half way down: inside the fan in 2D, and above the strip and beside the smaller fan in
       Doppler. And the foot of the strip, under its scale's highest speeds: lit by the trace, and black under the fan in 2D. */
    const strip = await page.evaluate(async () => { const at = () => [__echo.lit(0.18, 0.46, 0.26, 0.51), Math.max(...[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map(x => __echo.lit(x, 0.66, x + 0.03, 0.72)))]; const dop = at(); document.querySelector('[data-echo-do="mode"][data-value="2d"]').click(); await __echo.wait(500); await __echo.still(); return { dop, flat: at(), mode: __echo.st().shown.mode, sign: __echo.st().shown.sign }; });
    ok('in Doppler the picture has made room for the strip, and the trace is on it; in 2D the room is the scan\'s again, and the sign it showed is let go', strip.dop[0] < 9 && strip.dop[1] > 40 && strip.flat[0] > 20 && strip.mode === '2d' && strip.sign === null, J(strip));
    const ring = await page.evaluate(async () => { document.querySelector('[data-echo-do="sign"][data-value="0"]').click(); await __echo.wait(500); await __echo.still(); const a = __echo.grid(); document.querySelector('[data-echo-do="sign"][data-value="0"]').click(); await __echo.wait(200); await __echo.still(); return { marked: __echo.differs(a, __echo.grid()), lit: document.querySelectorAll('[data-echo-do="sign"][aria-pressed="true"]').length }; });
    ok('a sign in 2D is ringed and named on the picture, and tapped again the ring goes', ring.marked > 0.01 && ring.lit === 0, J(ring));
    const ghost = await page.evaluate(async () => { const a = __echo.grid(), b = document.querySelector('[data-echo-do="ghost"]'); b.click(); await __echo.wait(150); await __echo.still(); const on = [__echo.differs(a, __echo.grid()), b.getAttribute('aria-pressed')]; b.click(); await __echo.wait(150); await __echo.still(); return { on, off: [__echo.differs(a, __echo.grid()), b.getAttribute('aria-pressed')] }; });
    ok('the normal outline is laid over it and taken off again', ghost.on[0] > 0.004 && ghost.on[1] === 'true' && ghost.off[0] === 0 && ghost.off[1] === 'false', J(ghost));
    /* The place in the beat is the reader's once they have stopped it: a sign has a moment of its own, taken when the sign is, and
       the outline, the colour and the screen drawn again all leave the picture where it was stopped after that. */
    const hit = (what, value) => press(page, what, value).then(() => page.evaluate(async () => { await __echo.wait(60); await __echo.still(); const s = __echo.st(); return { t: +s.t.toFixed(3), phase: s.phase, spoken: document.querySelector('.echo-cine').getAttribute('aria-valuetext') }; }));
    await hit('stop', 'empty'); const own = await hit('sign', 0), end = await hit('stop', 'empty'), left = [await hit('ghost'), await hit('mode', 'colour')];
    await page.evaluate(() => render()); await quiet(page); left.push(await hit('speed', 1)); const other = await hit('sign', 1), sam = await page.evaluate(() => [EchoSigns.SIGNS.hcm[0].at, EchoSigns.SIGNS.hcm[1].at]);
    ok('a sign has its own moment, and the outline, the colour or the screen drawn again leaves a picture where it was stopped after it', own.t === sam[0] && other.t === sam[1] && end.t > 0.5 && left.every(x => x.t === end.t), J([own.t, end.t, left.map(x => x.t), other.t]));
    ok('and the slider says the moment a sign goes to, not the one it left', own.phase !== end.phase && own.spoken.startsWith(own.phase + ', beat ') && end.spoken.startsWith(end.phase + ', beat '), J([own.spoken, end.spoken]));
    await hit('ghost'); await hit('sign', 1); await hit('mode', '2d');
    /* From where the button is, down the page, so that "at the top" is somewhere it was taken. */
    const low = await page.evaluate(() => { const a = document.getElementById('app'); a.style.scrollBehavior = 'auto'; a.scrollTop = 500; const was = a.scrollTop; document.querySelector('[data-echo-do="measure"]').click(); return was; }); await quiet(page);
    const calc = await page.evaluate(() => ({ tab: document.querySelector('.echo-tab.on').getAttribute('data-echo-tab'), rows: document.querySelectorAll('.echo-res').length, ef: document.querySelector('[data-echo-field="edv"]').value, top: document.getElementById('app').scrollTop + scrollY, on: __echo.st().drawing, has: !!__echo.canvas() }));
    ok('"Measure this heart" fills the calculator from it, at the top of the screen, and the picture there is none of', low > 100 && calc.tab === 'calculator' && calc.rows > 0 && +calc.ef > 0 && calc.top === 0 && !calc.on && !calc.has, J([low, calc]));
  }

  head('end-systole in a heart that the breath changes');
  {
    /* Tamponade and constriction are five beats long, each beat its own: the moment is this beat's smallest, not the breath's. */
    await page.evaluate(() => document.querySelector('[data-echo-tab="reference"]').click()); await quiet(page);
    const ends = await page.evaluate(async () => { const out = []; for (const id of ['tamponade', 'constriction']) { document.querySelector('[data-echo-disease="' + id + '"]').click(); const b = EchoHeart.beat(id);
      for (const beat of [0, 2, 4, 7]) { EchoControls.view().seek(beat + 0.1); document.querySelector('[data-echo-do="stop"][data-value="empty"]').click(); await __echo.still(); const t = __echo.st().t, at = x => EchoHeart.read(b, 'vlv', x); let least = Infinity; for (let f = 0; f < 1; f += 1 / 128) least = Math.min(least, at(beat + f)); out.push([id, beat, +t.toFixed(3), +(at(t) - least).toFixed(2)]); } } return out; });
    ok('in tamponade and constriction it stops in the beat it is in, where the ventricle is smallest in that beat', ends.length === 8 && ends.every(([, beat, t, over]) => Math.floor(t) === beat && t - beat > 0.5 && t - beat < 0.7 && Math.abs(over) < 1), J(ends));
    await page.evaluate(() => document.querySelector('[data-echo-disease="hcm"]').click()); await quiet(page); await page.evaluate(() => document.querySelector('[data-echo-tab="calculator"]').click()); await quiet(page);
  }

  head('the clicks of a valve');
  {
    /* Read off the picture. The line at nought starts where the strip does, and just under it, on the side a stenosed mitral valve
       sends no blood, only the clicks are lit, and the line that says now, which is put at the end. Two beats lie between the first
       time the valve shuts and the third, which is the scale they are all read by. */
    await page.evaluate(() => document.querySelector('[data-echo-tab="reference"]').click()); await quiet(page);
    await page.evaluate(() => document.querySelector('[data-echo-disease="ms"]').click()); await quiet(page); await press(page, 'mode', 'doppler');
    const heard = await page.evaluate(async () => { EchoControls.view().play(false); EchoControls.view().seek(2.97); await __echo.wait(400); await __echo.still();
      const c = __echo.canvas(), k = c.width / c.getBoundingClientRect().width, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, at = (x, y) => d[(y * c.width + x) * 4 + 1];
      let line = { n: 0 }; for (let y = Math.round(c.height * 0.55); y < c.height * 0.86; y++) { let n = 0, from = -1; for (let x = 0; x < c.width; x++) if (at(x, y) > 45) { n++; if (from < 0) from = x; } if (n > line.n) line = { n, y, from }; }
      const all = []; for (let x = line.from; x < c.width - 40 * k; x++) { let s = 0; for (let i = 3; i < 13; i++) s += at(x, line.y + Math.round(i * k)); all.push(s / 10); }
      const top = Math.max(...all), lit = []; all.forEach((v, x) => { if (v < top * 0.4) return; const last = lit[lit.length - 1]; if (last && x - last[1] < 6 * k) last[1] = x; else lit.push([x, x]); });
      const mid = lit.map(q => (q[0] + q[1]) / 2), beat = (mid[4] - mid[0]) / 2;
      const b = EchoHeart.beat('ms'), open = t => EchoHeart.read(b, 'zmv', t) > 0.05, moves = []; for (let i = 0; i < 3 * 256; i++) if (open(i / 256) !== open((i + 1) / 256)) moves.push((i + 0.5) / 256);
      return { line: line.n / c.width, lit: mid.map(m => +(m / beat).toFixed(3)), moves: moves.map(m => +m.toFixed(3)) }; });
    ok('in mitral stenosis the trace has a click where the mitral valve shuts and one where it opens, each beat, and no other', heard.line > 0.8 && heard.moves.length === 6 && heard.lit.length === 7 && heard.moves.every((t, i) => Math.abs(t - heard.lit[i]) < 0.015) && heard.lit[6] > 2.9, J(heard));
    const beside = await page.evaluate(async () => { const c = __echo.canvas(), k = c.width / c.getBoundingClientRect().width, scale = async t => { EchoControls.view().seek(t); await __echo.wait(60); await __echo.still(); return c.getContext('2d').getImageData(Math.round(c.width - 46 * k), Math.round(c.height * 0.55), Math.round(46 * k), Math.round(c.height * 0.3)).data; };
      const a = await scale(1.5), b = await scale(2.995); let lit = 0, gone = 0; for (let i = 0; i < a.length; i += 4) { if (a[i + 1] > 60) lit++; if (a[i + 1] !== b[i + 1]) gone++; } return { lit, gone }; });
    ok('and the scale beside it is whole wherever the sweep is', beside.lit > 40 && beside.gone === 0, J(beside));
    const read = await page.evaluate(async () => { const real = EchoSigns.read, a = __echo.st().t; let n = 0; EchoSigns.read = (...x) => { n++; return real(...x); }; EchoControls.view().play(true); await __echo.wait(600); EchoControls.view().play(false); await __echo.still(); const played = n, beats = +(__echo.st().t - a).toFixed(2); document.querySelector('[data-echo-do="sign"][data-value="0"]').click(); document.querySelector('[data-echo-do="mode"][data-value="doppler"]').click(); EchoSigns.read = real; return { beats, played, chosen: n - played }; });
    ok('the trace is read when it is chosen, and not again at each frame it plays', read.beats > 0.3 && read.played === 0 && read.chosen > 0, J(read));
    await page.evaluate(() => document.querySelector('[data-echo-disease="hcm"]').click()); await quiet(page); await press(page, 'mode', '2d'); await page.evaluate(() => document.querySelector('[data-echo-tab="calculator"]').click()); await quiet(page);
  }

  head('the calculator\'s scale');
  {
    /* Judged by the pictures drawn, each read once it is on the screen. Asked in the instant the value is typed, before any is,
       WebKit answers with the scale's left end and then draws the pin where it was: a film of its screen had it nowhere else. Never
       behind the old place nor past the new one, so a pin that set out from nought each time is caught; and since the first picture
       may come late, the way back is held at its start, which has to be the place it was left. */
    const slid = await page.evaluate(async () => {
      const f = document.querySelector('[data-echo-field="avVmax"]'), set = v => { f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); }, pin = () => document.querySelector('[data-echo-res="avGrad"] .echo-pin'), x = () => pin().getBoundingClientRect().left;
      const drawn = () => new Promise(next => requestAnimationFrame(() => { const after = new MessageChannel(); after.port1.onmessage = next; after.port2.postMessage(0); }));
      set('2'); await __echo.wait(700); const from = x(), way = [];
      set('4.7'); for (const t0 = performance.now(); performance.now() - t0 < 1500;) { await drawn(); way.push(x()); }
      const to = x(), grade = document.querySelector('[data-echo-res="avGrad"] .echo-grade').textContent; let back = null;
      set('2'); await drawn(); const slide = pin().getAnimations()[0]; if (slide) { slide.pause(); slide.currentTime = 0; await drawn(); back = x(); slide.finish(); }
      return { from, least: Math.min(...way), between: way.filter(v => v > from + 5 && v < to - 5).length, most: Math.max(...way), to, back, grade }; });
    ok('a value typed over another slides its pin from the old place to the new one, and names the new grade', slid.to > slid.from + 50 && slid.least > slid.from - 3 && slid.between > 0 && slid.most < slid.to + 3 && slid.back !== null && Math.abs(slid.back - slid.to) < 3 && slid.grade === 'severe', J(slid));
  }

  head('nobody looking');
  {
    await page.evaluate(() => { document.querySelector('[data-echo-tab="reference"]').click(); }); await quiet(page); await page.evaluate(() => EchoControls.view().play(true));
    ok('back on Reference it is there and playing (precondition)', await until(page, () => __echo.canvas() && __echo.st().drawing));
    /* The picture is held in sight down to the end of its signs, so the foot of the screen still shows some of it: the page is
       made longer first, to have somewhere to scroll it away to. */
    await page.evaluate(() => { const d = document.createElement('div'); d.style.height = '2000px'; document.querySelector('.echo-studio').appendChild(d); const a = document.getElementById('app'); a.scrollTop = a.scrollHeight; });
    const away = await until(page, () => __echo.canvas().getBoundingClientRect().bottom < 0 && !__echo.st().drawing);
    const gone = await page.evaluate(() => ({ bottom: Math.round(__echo.canvas().getBoundingClientRect().bottom), drawing: __echo.st().drawing, playing: __echo.st().playing }));
    ok('scrolled out of sight it asks for no frame, though it has not been stopped', away && gone.bottom < 0 && !gone.drawing && gone.playing, J(gone));
    await page.evaluate(() => { document.getElementById('app').scrollTop = 0; });
    ok('and scrolled back it goes on', await until(page, () => __echo.st().drawing));
    /* One finger on the picture and another on a tab: the picture goes, and is never told that the first finger lifted. */
    await page.evaluate(() => { const c = __echo.canvas(), r = c.getBoundingClientRect(), send = (type, x) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, button: 0, clientX: r.left + x, clientY: r.top + 60 })); send('pointerdown', 100); send('pointermove', 130); send('pointermove', 160); });
    const under = await page.evaluate(async () => { const a = __echo.st().t; await __echo.wait(200); return __echo.st().t === a; });
    await page.evaluate(() => document.querySelector('[data-echo-tab="calculator"]').click()); await quiet(page); await page.evaluate(() => document.querySelector('[data-echo-tab="reference"]').click()); await quiet(page);
    const freed = await page.evaluate(async () => { const a = __echo.st().t; await __echo.wait(500); return { moved: +(__echo.st().t - a).toFixed(2), playing: __echo.st().playing }; });
    ok('a tab changed with a finger still on the picture lets it go: come back to, it is playing', under && freed.playing && freed.moved > 0.1, J([under, freed]));
    const film = () => page.evaluate(() => EchoControls.view().film.width), sharp = await film();
    await page.evaluate(() => goLabs()); await onScreen(page, 'home', { marker: '#homePage2' }); await quiet(page);
    const home = await page.evaluate(() => ({ drawing: __echo.st().drawing, canvas: document.querySelectorAll('canvas.echo-canvas').length }));
    ok('on another screen there is no canvas and no frame', !home.drawing && home.canvas === 0, J(home));
    await echo(page);
    const back = await st(page);
    ok('come back to, it is the heart that was left, and playing', back.shown.id === 'hcm' && back.playing && await until(page, () => __echo.st().drawing), back.shown.id);
    const again = await film();
    ok('and the scan is as fine as it was left, at the same size of screen', sharp > 480 && again === sharp, J([sharp, again]));
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    const hidden = await page.evaluate(async () => { await __echo.wait(250); return { drawing: __echo.st().drawing, playing: __echo.st().playing }; });
    ok('hidden, it asks for no frame, though it has not been stopped', !hidden.drawing && hidden.playing, J(hidden));
    await page.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
    ok('and shown again it goes on', await until(page, () => __echo.st().drawing));
    await page.evaluate(() => document.querySelector('[data-echo-do="mode"][data-value="doppler"]').click()); await quiet(page);
    await page.evaluate(() => document.querySelector('[data-echo-tab="visual"]').click()); await quiet(page);
    ok('the visual guide opens in 2D, even if the reference tab was in Doppler', (await st(page)).shown.mode === '2d', (await st(page)).shown.mode);
    await page.evaluate(() => document.querySelector('[data-echo-tab="reference"]').click()); await quiet(page);
  }

  head('an iPad either way up, and a phone');
  {
    /* Where things stand is measured here, so nothing may be on its way. The page glides to where it is sent, by this or by the
       focus a tap moves, and on a busy machine it had not begun to when two readings alike were taken for its end (WebKit in CI, 25
       December 2026): it goes at once instead. And what a tap draws rises into its place, which is waited for. */
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; });
    for (const [name, w, h] of [['an iPad on its side at 1180×820', 1180, 820], ['an iPad upright', 834, 1194]]) {
      await resized(page, w, h); await page.evaluate(() => { document.getElementById('app').scrollTop = 0; }); await quiet(page); await atRest(page, { grace: 0 });
      const fold = await page.evaluate(() => {
        const keys = [...document.querySelectorAll('[data-echo-do="mode"], [data-echo-do="speed"], [data-echo-do="stop"]')], clock = [...document.querySelectorAll('.echo-play, .echo-cine')];
        const out = els => els.filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.bottom > innerHeight + 0.5 || r.top < 0); }).map(el => (el.getAttribute('aria-label') || el.textContent).trim());
        const hidden = out(keys), clockHidden = out(clock);
        keys[keys.length - 1].scrollIntoView({ block: 'end' });
        const p = document.querySelector('.echo-screen').getBoundingClientRect();
        const r = { n: keys.length, hidden, clock: clock.length, clockHidden, then: out(keys), picture: [p.top, p.bottom, p.width].map(Math.round), bar: Math.round(document.querySelector('#navbar .nav').getBoundingClientRect().bottom), tall: innerHeight };
        document.getElementById('app').scrollTop = 0; scrollTo(0, 0); return r;
      });
      if (w > h) ok(`${name}: the picture is over 500 px wide, with Play and the slider on the first screen, and every other key comes on with the picture still whole`,
        fold.n >= 8 && fold.picture[2] > 500 && fold.clock === 2 && fold.clockHidden.length === 0 && fold.then.length === 0 && fold.picture[0] >= fold.bar && fold.picture[1] <= fold.tall, J(fold));
      else ok(`${name}: the mode, speed, End-diastole and End-systole keys are on the first screen`, fold.n >= 8 && fold.hidden.length === 0, J(fold));
      const got = await page.evaluate(() => { document.querySelector('.echo-get').scrollIntoView({ block: 'center' }); return [...document.querySelectorAll('.echo-view dd')].map(el => Math.round(el.getBoundingClientRect().width)); });
      ok(`${name}: Getting this view's values have room to read`, got.length >= 5 && Math.min.apply(null, got) >= 140, J(got));
    }
    /* verify-homepager holds the way back's place on an 11-inch iPad; the wider dashboard's own rules begin past that. */
    await resized(page, 1366, 1024); await page.evaluate(() => { document.getElementById('app').scrollTop = 0; }); await quiet(page); await atRest(page, { grace: 0 });
    const large = await page.evaluate(() => { const box = q => document.querySelector('.echo-studio ' + q).getBoundingClientRect(), b = box('.sb-back'), t = box('h1'); return { left: Math.round(b.left - t.left), under: Math.round(t.top - b.bottom), play: Math.round(box('.echo-play').bottom), picture: Math.round(box('.echo-screen').width) }; });
    ok('a 13-inch iPad on its side: the way back is over the heading, at its left, and Play is on the first screen', Math.abs(large.left) <= 4 && large.under >= 0 && large.play <= 1024 && large.picture > 600, J(large));
    await resized(page, 1180, 500); await page.evaluate(() => { document.getElementById('app').scrollTop = 0; }); await quiet(page); await atRest(page, { grace: 0 });
    const short = await page.evaluate(() => { const r = document.querySelector('.echo-screen').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
    ok('a short landscape window keeps a usable live picture', short.w >= 200 && short.h >= 140, J(short));
    for (const [name, w, h] of [['an iPad upright', 834, 1194], ['an iPad on its side', 1194, 834], ['a small iPad on its side', 1024, 768], ['a phone', 390, 844]]) {
      await resized(page, w, h); await page.evaluate(() => { document.querySelector('[data-echo-disease="as"]').click(); }); await quiet(page); await atRest(page, { grace: 0 });
      const set = await page.evaluate(() => {
        const box = s => document.querySelector(s).getBoundingClientRect(), stage = document.querySelector('.echo-stage'), col = getComputedStyle(stage).display === 'contents' ? stage.parentElement : stage, p = box('.echo-screen'), c = col.getBoundingClientRect();
        const rows = ['.echo-edu', '.echo-tabs', '.echo-list'].map(box), clear = (a, b) => b.top - a.bottom >= 7.5 || b.left - a.right >= 7.5;
        return { beside: [Math.round(p.left - c.left), Math.round(c.right - p.right)], clear: [clear(rows[0], rows[1]), clear(rows[0], rows[2]), clear(rows[1], rows[2])],
          keys: Math.max(...[...document.querySelectorAll('[data-echo-do="mode"]')].map(b => { const t = document.createRange(); t.selectNodeContents(b); return new Set([...t.getClientRects()].map(r => Math.round(r.top))).size; })),
          fab: [document.getElementById('aiFab').offsetWidth, document.getElementById('aiFab').offsetHeight] };
      });
      ok(`${name}: the picture is as wide as its column, and the banner, the tabs and the diagnoses stand clear of each other`, set.beside.every(x => Math.abs(x) <= 1) && set.clear.every(Boolean), J(set));
      if (w < 600) ok(`${name}: each picture key's name is on one line, and Apex's button is a circle`, set.keys === 1 && set.fab[0] === 50 && set.fab[1] === 50, J(set));
      const at = await page.evaluate(async () => {
        const port = document.getElementById('app'), last = [...document.querySelectorAll('.echo-sign')].pop(), sc = document.querySelector('.echo-screen');
        const drawn = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        last.scrollIntoView({ block: 'end' }); scrollBy(0, 40); port.scrollTop += 40; await drawn();
        const p = sc.getBoundingClientRect(), l = last.getBoundingClientRect(), bar = document.querySelector('#navbar .nav').getBoundingClientRect(), c = __echo.canvas();
        const small = [...document.querySelectorAll('.echo-studio button, .echo-studio input, .echo-studio summary')].map(b => [b, b.getBoundingClientRect()]).filter(([, r]) => r.width && r.height < 43.5).map(([b]) => (b.textContent || b.className).trim().slice(0, 24));
        return { wide: Math.max(document.documentElement.scrollWidth - innerWidth, port.scrollWidth - port.clientWidth), picture: [Math.round(p.top), Math.round(p.bottom)], bar: Math.round(bar.bottom), sign: [Math.round(l.top), Math.round(l.bottom)], sharp: Math.abs(c.width - p.width * Math.min(2, devicePixelRatio)) <= 2, small, beside: l.left >= p.right - 1, end: await (async () => { document.querySelector('.echo-notes').scrollIntoView({ block: 'end' }); await drawn(); const q = sc.getBoundingClientRect(); return [Math.round(q.top), Math.round(q.bottom)]; })() }; });
      ok(`${name}: it fits across, and is redrawn to its size`, at.wide <= 0 && at.sharp, J([at.wide, at.sharp]));
      const whole = p => p[0] >= at.bar && p[1] <= h;
      ok(`${name}: the picture is whole under the bar while the last sign is read, beside it or below, and to the end of what is beside it`, whole(at.picture) && whole(at.end) && at.sign[1] <= h && (at.beside ? w > h : at.sign[0] >= at.picture[1] - 1), J(at));
      ok(`${name}: every control is at least 44 px`, at.small.length === 0, at.small.join(', '));
      const fab = await page.evaluate(async () => {
        const drawn = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const box = el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
        const hit = (a, b) => !(a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3]);
        const covered = () => {
          const f = document.getElementById('aiFab'); if (!f) return ['no Apex button'];
          const fab = box(f);
          return [...document.querySelectorAll('.echo-studio button, .echo-studio input, .echo-studio summary, .sb-back')].filter(el => { const r = el.getBoundingClientRect(); return r.width && r.height && r.bottom > 0 && r.top < innerHeight && hit(fab, box(el)); }).map(el => (el.getAttribute('aria-label') || el.textContent || el.className).trim().slice(0, 28));
        };
        const port = document.getElementById('app'); port.scrollTop = 0; await drawn();
        const top = covered();
        const outlineBtn = [...document.querySelectorAll('.echo-studio button')].find(b => /Normal outline/.test(b.textContent));
        if (outlineBtn) outlineBtn.scrollIntoView({ block: 'end' }); await drawn();
        return { top, outline: covered(), fab: document.getElementById('aiFab') ? box(document.getElementById('aiFab')).map(Math.round) : null };
      });
      ok(`${name}: the Apex button covers no Echo control, at the top or with Normal outline at the foot`, fab.top.length === 0 && fab.outline.length === 0, J(fab));
    }
    ok('and on the phone, where only its mark is drawn, the play button still has its name', await page.getByRole('button', { name: /^(Play|Pause)$/ }).count() === 1 && await page.evaluate(() => document.querySelector('.echo-play span').getBoundingClientRect().width) <= 1);
    /* Every tab, the calculator with values on its scales, at the narrowest phone and at both of the iPad's. How far the page
       reaches past its edge, in the window or in the column that scrolls. */
    const tabs = [];
    for (const [w, h] of [[375, 812], [834, 1194], [1194, 834]]) { await resized(page, w, h, { quiet: true });
      for (const tab of ['calculator', 'visual', 'sim', 'reference']) { await page.evaluate(t => document.querySelector('[data-echo-tab="' + t + '"]').click(), tab); await quiet(page);
        tabs.push(await page.evaluate(([w, t]) => { const app = document.getElementById('app'), c = document.querySelector('.echo-cine'); return { w, tab: t, by: Math.max(document.documentElement.scrollWidth - innerWidth, app.scrollWidth - app.clientWidth), rows: new Set([...document.querySelectorAll('.echo-tab')].map(b => Math.round(b.getBoundingClientRect().top))).size, slider: c ? Math.round(c.getBoundingClientRect().width) : null, pins: document.querySelectorAll('.echo-pin').length }; }, [w, tab])); } }
    const over = tabs.filter(t => !(t.by <= 0 && t.rows === 1 && (t.tab === 'calculator' ? t.pins > 0 : t.tab === 'sim' || t.slider > 150)));
    ok('on a 375 px phone and an iPad either way up, each of the four tabs fits across, their names on one row, with room for the slider', tabs.length === 12 && over.length === 0, J(over.length ? over : tabs.map(t => t.slider)));
  }
  head('the studio facade');
  {
    await echo(page);
    const studio = await page.evaluate(async () => {
      await SystoleEchoStudio.selectDisease('normal');
      await SystoleEchoStudio.setMode('2d');
      await __echo.comes({ id: 'normal', mode: '2d' });
      const bad = await SystoleEchoStudio.selectDisease('not-a-heart');
      const before = __echo.st().shown.id;
      const chose = await SystoleEchoStudio.selectDisease('as');
      await __echo.comes({ id: 'as' });
      const after = __echo.st().shown;
      const heading = document.querySelector('.echo-studio h2') && document.querySelector('.echo-studio h2').textContent;
      const badView = await SystoleEchoStudio.selectView('ivc');
      const view = await SystoleEchoStudio.selectView('a5c');
      await __echo.comes({ view: 'a5c' });
      const mode = await SystoleEchoStudio.setMode('colour');
      await __echo.comes({ mode: 'colour' });
      const stopped = SystoleEchoStudio.play(false);
      await __echo.still();
      const shown = __echo.st();
      await SystoleEchoStudio.selectDisease('normal');
      await SystoleEchoStudio.setMode('2d');
      await SystoleEchoStudio.play(true);
      document.querySelector('[data-echo-tab="visual"]').click();
      await __echo.wait(200);
      const fromGuide = await SystoleEchoStudio.selectDisease('as');
      await __echo.comes({ id: 'as' });
      const guide = { ok: fromGuide.ok, tab: SystoleEchoStudio.getState().echo.tab, id: __echo.st().shown.id };
      document.querySelector('[data-echo-tab="visual"]').click();
      await __echo.wait(200);
      const fromParam = await SystoleEchoStudio.setParam('disease', 'mr');
      await __echo.comes({ id: 'mr' });
      const param = { ok: fromParam.ok, tab: SystoleEchoStudio.getState().echo.tab, id: __echo.st().shown.id };
      await SystoleEchoStudio.selectDisease('normal');
      return { bad: bad.ok, before, chose: chose.ok, id: after.id, heading, badView: badView.ok, view: view.ok, shownView: shown.shown.view, mode: mode.ok, shownMode: shown.shown.mode, stopped: stopped.ok && !shown.playing, guide, param };
    });
    ok('the studio facade chooses a drawn heart, refuses one it does not draw, leaves Visual guide so that heart is shown, and changes the view, the mode and play',
       studio.bad === false && studio.before === 'normal' && studio.chose && studio.id === 'as' && studio.heading === 'Aortic stenosis' && studio.badView === false && studio.view && studio.shownView === 'a5c' && studio.mode && studio.shownMode === 'colour' && studio.stopped && studio.guide.ok && studio.guide.tab === 'reference' && studio.guide.id === 'as' && studio.param.ok && studio.param.tab === 'reference' && studio.param.id === 'mr',
       J(studio));
  }

  await context.close();

  head('an unknown heart');
  {
    const phone = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }); await echo(phone.page);
    const r = await phone.page.evaluate(async () => {
      const $ = q => document.querySelector('.echo-studio ' + q), said = () => [__echo.canvas().getAttribute('aria-label'), $('.echo-say').textContent].join(' '), rnd = Math.random; Math.random = () => 0.68;   /* tamponade: its findings are away from the long axis the scan starts on */
      const drawn = async q => { for (let i = 0; i < 100 && !$(q); i++) await __echo.wait(20); await __echo.still(); };
      const clear = () => { const h = document.activeElement.getBoundingClientRect(), p = $('.echo-screen').getBoundingClientRect(); return document.activeElement.tagName === 'H2' && h.top >= p.bottom - 1 && h.bottom <= innerHeight; };
      $('.echo-unknown').click(); await drawn('.echo-blind'); Math.random = rnd;
      const id = ECHO.blind.id, name = Echo.DISEASES.find(d => d.id === id).name, asked = { shown: __echo.st().shown.id, clear: clear(), names: document.querySelectorAll('[data-echo-do="name"]').length, before: __echo.grid() };
      $('[data-echo-do="mode"][data-value="doppler"]').click(); await __echo.still(); const pick = $('[data-echo-trace]'), words = [said()], open = !$('.echo-sample').hidden && pick.value;
      for (const t of ['aortic', 'lvot']) { pick.value = t; pick.dispatchEvent(new Event('change', { bubbles: true })); await __echo.still(); words.push(said()); }
      const view = __echo.st().shown.view, told = words.some(w => w.includes(name) || /severe/.test(w));
      const other = [...document.querySelectorAll('[data-echo-do="name"]')].find(b => b.getAttribute('data-value') !== id); other.click(); await drawn('.echo-verdict');
      const out = { id, name, asked: { shown: asked.shown, clear: asked.clear, names: asked.names }, open, words, view, told, clear: clear(), verdict: $('.echo-verdict').textContent, right: $('.echo-verdict').getAttribute('data-right'), h2: $('.echo-notes>h2').textContent, title: __echo.st().shown.title };
      /* A place it shows that the scan did not reach: Show me opens it, on the picture, and lights its button. */
      const show = $('.echo-scan [data-echo-do="sign"]'), n = show ? +show.getAttribute('data-value') : -1, want = n >= 0 ? EchoSigns.SIGNS[id][n] : null;
      if (show) { show.click(); await __echo.wait(80); await __echo.still(); }
      /* Its place is read from the words of its own row, not from the button, so a button pointing elsewhere is caught. */
      const row = show ? show.closest('li').querySelector('b').textContent : '', named = Echo.VIEWS.find(v => row.indexOf(v.name + ',') === 0), kind = /Doppler\.$/.test(row) ? 'doppler' : /colour\.$/.test(row) ? 'colour' : '2d';
      const st = __echo.st().shown; out.shown = want ? { want: [named && named.id, kind], got: [st.view, st.mode], sign: !!st.sign, lit: show.getAttribute('aria-pressed'), seen: document.querySelectorAll('.echo-scan [data-seen]').length } : null;
      $('.echo-verdict [data-echo-do="blind"]').click(); await __echo.wait(60); await drawn('.echo-blind'); out.next = ECHO.blind.id; out.tally = $('.echo-blind .echo-note').textContent; return out;
    });
    ok('it is on the screen with five names to choose from, and its question is in sight on a phone, clear of the picture', r.asked.shown === r.id && r.asked.names === 5 && r.asked.clear, J(r.asked));
    ok('its Doppler opens on the mitral inflow and goes where it is sent, and neither the picture nor the line under it names or grades the heart', r.open === 'inflow' && r.view === 'a5c' && /Its integral is \d+ cm/.test(r.words[1]) && /integral through the valve/.test(r.words[2]) && !r.told, J(r.words));
    ok('named wrongly, the verdict comes into sight and says which it is, over that heart\'s own page', r.clear && r.right === 'false' && r.verdict.toLowerCase().includes('this is ' + r.name.toLowerCase()) && /would show:/.test(r.verdict) && r.h2 === r.name && r.title === r.name, J([r.verdict.slice(0, 60), r.h2]));
    ok('the verdict lists where this heart shows itself, and Show me opens a place the scan missed, on the picture', !!r.shown && r.shown.seen > 0 && J(r.shown.want) === J(r.shown.got) && r.shown.sign && r.shown.lit === 'true', J(r.shown));
    ok('and another is another, with the count kept', r.next !== r.id && /0 of 1/.test(r.tally), J([r.id, r.next, r.tally]));
    await phone.context.close();
  }

  head('an unknown heart, graded');
  {
    const ctx = await open({ viewport: { width: 1194, height: 834 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    try {
      await echo(ctx.page);
      const r = await ctx.page.evaluate(async () => {
        const $ = q => document.querySelector('.echo-studio ' + q), drawn = async q => { for (let i = 0; i < 100 && !$(q); i++) await __echo.wait(20); await __echo.wait(60); await __echo.still(); };
        const rnd = Math.random; Math.random = () => 0.1; $('.echo-unknown').click(); await drawn('.echo-blind'); Math.random = rnd;   // aortic stenosis
        const id = ECHO.blind.id; $('[data-echo-do="name"][data-value="' + id + '"]').click(); await drawn('.echo-grade-it');
        const out = { id, asked: !!$('.echo-grade-it [data-echo-do="grade"]') };
        $('.echo-grade-it [data-echo-do="trace"]').click(); await __echo.wait(80); await __echo.still();
        const st = __echo.st().shown, say = () => [$('.echo-say').textContent, __echo.canvas().getAttribute('aria-label')].join(' ');
        out.open = [st.mode, st.trace, st.view]; out.before = say(); out.blank = !/severe|mild|moderate/.test(out.before) && /\d\.\d m\/s/.test(out.before);
        $('.echo-grade-it [data-echo-do="grade"][data-value="severe"]').click(); await drawn('.echo-grade-it[data-right]');
        out.right = $('.echo-grade-it').getAttribute('data-right'); out.focus = document.activeElement.tagName + ' ' + document.activeElement.textContent;
        out.after = say(); out.scale = !!$('.echo-grade-it .echo-scale'); return out;
      });
      ok('named, aortic stenosis is graded: Open that Doppler goes to the aortic jet, which reads its speed and no grade', r.id === 'as' && r.asked && J(r.open) === J(['doppler', 'aortic', 'a5c']) && r.blank, J([r.open, r.before]));
      ok('graded, it says whether that was right, on its scale, with focus on it, and the line under the picture grades it again', r.right === 'true' && r.scale && /^H3 Graded right/.test(r.focus) && /severe by peak velocity/.test(r.after), J([r.right, r.focus, r.after]));
    } finally { await ctx.context.close(); }
  }

  head('a heart named wrongly comes back');
  {
    /* A page of its own, for the study record is written: from a wrong name to the review that brings it back, by the buttons. */
    await alone({ hasTouch: true }, async p => {
    const tapped = async (sel, value) => { const b = p.locator(value ? sel + '[data-value="' + value + '"]' : sel).first(); await b.scrollIntoViewIfNeeded(); await b.click(); };
    await p.evaluate(() => { ECHO.want = null; startHearts(); }); await onScreen(p, 'echo', { marker: '.echo-blind' }); await quiet(p);
    const asked = await p.evaluate(() => ({ id: ECHO.blind.id, version: ECHO.blind.version, wrong: ECHO.blind.options.find(x => x !== ECHO.blind.id), worn: EchoHeart.version(ECHO.blind.id), cards: Object.keys(S.hearts).length }));
    await tapped('[data-echo-do="name"]', asked.wrong); await p.waitForSelector('.echo-verdict'); await quiet(p);
    const named = await p.evaluate(id => ({ said: (document.querySelector('.echo-back') || {}).textContent, card: S.hearts[id], kept: (JSON.parse(localStorage.getItem('accsap12.v2')).hearts || {})[id], due: heartsDue() }), asked.id);
    ok('named wrongly, it says it is back tomorrow, and its card is in the study record on the device', asked.worn === asked.version && asked.cards === 0 && /^It comes back for review tomorrow/.test(named.said || '') && named.card && named.card.reps === 0 && J(named.card) === J(named.kept) && named.due === 0, J([asked, named]));
    /* A day later. */
    await p.evaluate(id => { S.hearts[id] = Object.assign({}, S.hearts[id], { due: todayISO(), last: addDays(todayISO(), -1) }); S.resume = {}; homeGo(0, false); goHome(); }, asked.id); await onScreen(p, 'home', { marker: '#homePage0' }); await quiet(p);
    const next = await p.evaluate(() => { const b = document.querySelector('.hero-next'), c = document.querySelector('.lab-echo i'); const real = S.srs; const say = () => { const n = nextStep(); return n && n.title; }; const alone = say(); const q = POOL[0].id; S.srs = Object.assign({}, real, { [q]: { due: todayISO(), last: addDays(todayISO(), -3), stability: 2, difficulty: 5, reps: 1, lapses: 0, ivl: 2 } }); const both = say(); S.srs = real; return { button: b && b.textContent, action: b && b.dataset.action, lab: c && c.textContent, alone, both }; });
    ok('due, Home offers it on its one button and the Labs card says so; a question that is due comes before it', /Name 1 heart due/.test(next.button || '') && next.action === 'startHearts' && next.lab === '1 heart due for review' && next.alone === 'Name 1 heart due' && /^Review 1 due/.test(next.both), J(next));
    await tapped('.hero-next'); await onScreen(p, 'echo', { marker: '.echo-blind' }); await quiet(p);
    const again = await p.evaluate(() => ({ id: ECHO.blind.id, version: ECHO.blind.version, said: document.querySelector('.echo-blind').textContent, count: (document.querySelector('.echo-due') || {}).textContent, one: document.querySelectorAll('.echo-blind').length }));
    ok('tapped, that heart is the one asked, in another version, and it says it is a review', again.id === asked.id && again.version !== asked.version && /Due for review/.test(again.said) && again.count === '1 due' && again.one === 1, J(again).slice(0, 220));
    await tapped('[data-echo-do="name"]', asked.id); await p.waitForSelector('.echo-verdict[data-right="true"]'); await quiet(p);
    const right = await p.evaluate(id => ({ said: (document.querySelector('.echo-back') || {}).textContent, reps: S.hearts[id].reps, off: S.hearts[id].due > todayISO(), due: heartsDue(), count: document.querySelectorAll('.echo-due').length }), asked.id);
    ok('named rightly, it is put further off and nothing is due', /^It comes back for review /.test(right.said || '') && right.reps === 1 && right.off && right.due === 0 && right.count === 0, J(right));

    head('from a question to its heart, and back');
    const q = await p.evaluate(() => { startQuiz(CHAPTERS.find(c => /Pericardial/.test(c)), 'all'); const q = S.questions[S.qIdx]; q.topics = ['Cardiac tamponade']; render(); return { id: q.id, early: !!document.querySelector('.exp-heart') }; }); await onScreen(p, 'quiz', { marker: '.q-card' }); await quiet(p);
    await p.evaluate(() => selectOpt(0)); await p.waitForSelector('.exp-heart'); await quiet(p);
    const link = (await p.locator('.exp-heart').textContent()).trim(), size = await p.locator('.exp-heart').boundingBox(); await tapped('.exp-heart'); await onScreen(p, 'echo', { marker: '.echo-screen canvas' }); await quiet(p);
    const there = await p.evaluate(() => ({ id: EchoControls.view().state().shown.id, back: document.querySelector('.echo-studio .sb-back').textContent.trim() }));
    ok('an answered question tagged tamponade offers that heart, not before it is answered, and opens it', !q.early && /See this heart in Echo Studio.*Cardiac tamponade/.test(link) && size.height >= 44 && there.id === 'tamponade' && there.back === 'Back to the question', J([q, link, there]));
    await tapped('.echo-studio .sb-back'); await onScreen(p, 'quiz', { marker: '.q-card' }); await quiet(p);
    const back = await p.evaluate(() => ({ id: S.questions[S.qIdx].id, answered: S.answered, shown: !!document.querySelector('.reveal-card') }));
    ok('and its first button goes back to that question, still answered', back.id === q.id && back.answered && back.shown, J(back));
    const chapter = await p.evaluate(() => { delete S.questions[S.qIdx].topics; render(); const said = document.querySelector('.exp-heart').textContent.trim(); document.querySelector('.exp-heart').click(); return said; }); await onScreen(p, 'echo', { marker: '.echo-screen canvas' }); await quiet(p);
    const listed = () => p.evaluate(() => [...document.querySelectorAll('.echo-list [data-echo-disease]')].map(b => b.dataset.echoDisease)), few = await listed(); await tapped('[data-echo-do="all"]'); await quiet(p); const all = await listed();
    ok('with no tag it offers the chapter\'s hearts, and lists those alone until all are asked for', /^This chapter.s hearts/.test(chapter) && J(few) === J(['tamponade', 'constriction']) && all.length > 20, J([chapter, few, all.length]));
    await p.evaluate(() => goEcho()); await quiet(p);
    ok('opened from anywhere else, Echo Studio goes back to Labs', (await p.locator('.echo-studio .sb-back').textContent()).trim() === 'Labs' && (await listed()).length === all.length);
    });
  }

  head('a heart that is named, and the controls');
  {
    /* Each graded heart, named, graded and then driven as fast as the control goes: the screen is still there and its answer the
       same. A 1.0 cm² mitral valve at 100 a minute used to take the whole screen down. */
    await alone({ hasTouch: true }, async p => {
    const seen = [];
    await echo(p);
    for (const id of ['ms', 'ar', 'as']) {
      await p.evaluate(id => { ECHO.review = { due: [id], was: {} }; const real = ECHO_ENV.hearts; ECHO_ENV.hearts = () => ({ due: [id], was: {} }); document.querySelector('[data-echo-do="blind"]').click(); ECHO_ENV.hearts = real; }, id);
      await p.waitForSelector('.echo-blind'); await quiet(p); await p.locator('[data-echo-do="name"][data-value="' + id + '"]').click(); await p.waitForSelector('.echo-grade-it'); await quiet(p);
      const before = await p.evaluate(() => ({ sliders: document.querySelectorAll('[data-echo-phys]').length, truth: EchoUI.readOf(ECHO.blind.id).grade.grade }));
      await p.locator('[data-echo-do="grade"][data-value="' + before.truth + '"]').click(); await p.waitForSelector('.echo-grade-it[data-right]'); await quiet(p);
      const said = await p.locator('.echo-grade-it').textContent();
      if (await p.locator('.echo-adjust:not([open])').count()) await p.locator('.echo-adjust summary').click();
      await p.locator('[data-echo-phys="hr"]').fill('110'); const live = await until(p, () => EchoControls.view().state().shown.hr === 110); await quiet(p);
      const after = await p.evaluate(() => ({ studio: !!document.querySelector('.echo-studio'), said: (document.querySelector('.echo-grade-it') || {}).textContent }));
      seen.push([id, before.sliders, live, after.studio, after.said === said]);
    }
    ok('the controls wait until a heart is graded, and at their fastest the screen stands and its answer is the one it was', J(seen) === J(['ms', 'ar', 'as'].map(id => [id, 0, true, true, true])), J(seen));
    });
  }

  head('full screen scan');
  await alone({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' }, async p => {
    await echo(p);
    const t = (await st(p)).t;
    ok('the dashboard shows ten distinct illustrated views beside the scan', await p.evaluate(() => {
      const icons = Array.from(document.querySelectorAll('.echo-windows .echo-window'));
      return new Set(icons.map(icon => icon.innerHTML)).size === 10 &&
        icons.every(icon => icon.getBoundingClientRect().left >= document.querySelector('.echo-screen').getBoundingClientRect().right);
    }));
    ok('at Full HD the monitor, view selector and notes share one row', await p.evaluate(() => {
      const rect = q => document.querySelector(q).getBoundingClientRect();
      const scan = rect('.echo-screen'), views = rect('.echo-windows'), notes = rect('.echo-notes');
      return scan.width >= 900 && scan.right <= views.left && views.right <= notes.left &&
        Math.abs(views.top - notes.top) < 2 && notes.right <= innerWidth;
    }));
    await p.getByRole('button', { name: 'More diagnoses' }).press('Enter');
    ok('the diagnosis row advances from the keyboard without changing the case', await until(p, () =>
      document.querySelector('.echo-list').scrollLeft > 0 && !document.querySelector('.echo-prev').disabled &&
      document.querySelector('.echo-pick.on').textContent.trim() === 'Normal heart'));
    await p.locator('.echo-expand').click();
    await p.locator('.echo-wide-head select').selectOption('a4c');
    await p.getByRole('button', { name: 'Hide controls' }).click();
    const hd = await until(p, () => __echo.canvas().width === 1920 && __echo.canvas().height === 1080);
    const state = await st(p);
    ok('the scan fills a full HD viewport and a change of view keeps the paused beat', hd && state.shown.view === 'a4c' && !state.playing && state.t === t);
    await p.getByRole('button', { name: 'Show controls' }).click();
    await p.keyboard.press('Escape');
    ok('the landmark guide follows view changes in full screen', await p.evaluate(() =>
      document.querySelector('.echo-landmarks').dataset.view === 'a4c' &&
      document.querySelector('.echo-watch').textContent.includes('atrioventricular')));
    ok('Escape returns focus to Full screen and keeps the chosen view', await p.evaluate(() =>
      !document.querySelector('.echo-wide') && document.activeElement.matches('.echo-expand') && __echo.st().shown.view === 'a4c'));
  });

  head('with Reduce Motion on');
  {
    const calm = await open({ reducedMotion: 'reduce', deviceScaleFactor: 1 }); await echo(calm.page);
    const first = await calm.page.evaluate(async () => { const s = await __echo.still(); return { s, playing: __echo.st().playing, whole: __echo.lit(0.6, 0.4, 0.8, 0.7), word: document.querySelector('.echo-play').textContent.trim() }; });
    ok('it starts still, whole and with Play offered', first.s && !first.playing && first.whole > 20 && first.word === 'Play', J(first));
    await calm.page.locator('.echo-training summary').click();
    await calm.page.waitForSelector('.echo-acquiring .echo-bed');
    await atRest(calm.page, { grace: 0 });
    const probe = await calm.page.evaluate(async () => {
      const panel = document.querySelector('.echo-training'), bed = panel.querySelector('.echo-bed');
      await bed.querySelector('img').decode();
      const r = bed.getBoundingClientRect();
      const send = (type, x, y) => bed.dispatchEvent(new PointerEvent(type, {
        pointerId: 4, clientX: r.left + x * r.width, clientY: r.top + y * r.height
      }));
      const set = async (name, n) => {
        const k = panel.querySelector('[data-scan="' + name + '"]');
        k.value = n; k.dispatchEvent(new Event('input', { bubbles: true }));
        await __echo.still();
      };
      const light = () => __echo.lit(0.35, 0.3, 0.65, 0.7);
      const start = __echo.st().t;
      send('pointerdown', 0.15, 0.35); await __echo.still();
      const off = __echo.grid(), blank = off.slice(64 * 12, 64 * 20).every(v => v === off[0]);
      send('pointermove', 0.71, 0.52); send('pointerup', 0.71, 0.52); await __echo.still();
      const view = __echo.st().shown.view, normal = light(), grid = __echo.grid();
      document.querySelector('[data-echo-do="view"][data-value="a4c"]').click();
      await __echo.still();
      const difference = __echo.differs(grid, __echo.grid());
      await set('gain', 15); const bright = light();
      await set('gain', 0); await set('depth', 5);
      const zoom = __echo.differs(grid, __echo.grid());
      panel.querySelector('.echo-reset').click(); await __echo.still();
      const restored = __echo.differs(grid, __echo.grid()), end = __echo.st().t;
      return { blank, view, difference, normal, bright, zoom, restored, start, end };
    });
    ok('dragging off the window loses the image and reaching the apex acquires four chambers',
       probe.blank === true && probe.difference === 0 && probe.view === 'a4c', J(probe));
    ok('gain brightens the image, depth rescales it and reset recovers the same paused frame',
       probe.bright > probe.normal + 10 && probe.zoom > 0.05 && !probe.restored && probe.start === probe.end, J(probe));
    const practice = await calm.page.evaluate(async () => {
      const find = s => document.querySelector('.echo-studio ' + s);
      const set = async (selector, n) => {
        const k = find(selector);
        k.value = n; k.dispatchEvent(new Event('input', { bubbles: true })); await __echo.still();
      };
      const plax = () => find('[data-echo-do="view"][data-value="plax"]').click();
      plax(); await __echo.still();
      find('.echo-drill').click();
      const next = find('.echo-coach button'), light = () => __echo.lit(0.35, 0.3, 0.65, 0.7);
      const base = light(), waiting = next.disabled;
      await set('[data-scan="rotation"]', 30);
      const low = light(), locked = find('.echo-store').disabled;
      await set('[data-scan="rotation"]', 90);
      const first = __echo.st().shown.view, pending = next.disabled;
      await set('[data-scan="tilt"]', 100);
      const second = __echo.st().shown.view, ready = !next.disabled;
      next.click();
      await set('[data-scan="tilt"]', 0);
      const third = __echo.st().shown.view, advanced = !next.disabled;
      find('.echo-reset').click(); plax(); await __echo.still();
      return { base, low, locked, waiting, first, pending, second, ready, third, advanced };
    });
    ok('turning away from a plane attenuates the sector and blocks saving a weak signal',
       practice.low < practice.base - 5 && practice.locked, J(practice));
    ok('the guide waits for rotation and tilt to reach the requested short-axis level before advancing',
       practice.waiting && practice.pending && practice.first === 'psax-mv' && practice.second === 'psax-av' &&
       practice.ready && practice.third === 'psax-mv' && practice.advanced, J(practice));
    await press(calm.page, 'mode', 'motion');
    const motion = await calm.page.evaluate(async () => {
      await __echo.still();
      const before = __echo.grid(), t = __echo.st().t, range = document.querySelector('.echo-steer input');
      range.value = 25; range.dispatchEvent(new Event('input', { bubbles: true })); await __echo.still();
      const after = __echo.grid(), strip = g => g.slice(34 * 64, 53 * 64), ecg = g => g.slice(58 * 64);
      return { mode: __echo.st().shown.mode, t, end: __echo.st().t,
        motion: __echo.differs(strip(before), strip(after)), ecg: __echo.differs(ecg(before), ecg(after)) };
    });
    ok('steering the M-mode beam changes the motion trace while the frozen ECG stays put',
       motion.mode === 'motion' && motion.motion > 0.08 && !motion.ecg && motion.t === motion.end, J(motion));
    /* A second preload change can keep the rate, the rhythm and the sample
       count. The strip has to be drawn again from the beat that replaced it. */
    const phys = await calm.page.evaluate(async () => {
      const set = async v => {
        const before = EchoHeart.beat('normal').rev;
        const el = document.querySelector('[data-echo-phys="preload"]');
        el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true }));
        for (let i = 0; i < 150; i++) {
          if (EchoHeart.beat('normal').rev !== before && document.querySelector('.echo-screen canvas')) break;
          await __echo.wait(40);
        }
        await __echo.still();
      };
      await set(1.25);
      const before = __echo.grid(), vol = EchoHeart.beat('normal').ch.vlv.a[8], rev = EchoHeart.beat('normal').rev;
      await set(0.85);
      const after = __echo.grid(), strip = g => g.slice(34 * 64, 53 * 64);
      return { mode: __echo.st().shown.mode, vol, next: EchoHeart.beat('normal').ch.vlv.a[8], rev, nextRev: EchoHeart.beat('normal').rev,
        motion: __echo.differs(strip(before), strip(after)) };
    });
    ok('a second preload change redraws the M-mode strip from the beat that replaced the last one',
       phys.mode === 'motion' && phys.vol !== phys.next && phys.rev !== phys.nextRev && phys.motion > 0.02, J(phys));
    await press(calm.page, 'mode', '2d');
    const cal = await calm.page.evaluate(async () => {
      await __echo.still();
      const find = s => document.querySelector('.echo-studio ' + s), c = __echo.canvas();
      const measure = async () => {
        find('.echo-ruler').click();
        const r = c.getBoundingClientRect();
        for (const y of [0.36, 0.54]) {
          for (const type of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(type, {
            pointerId: 8, clientX: r.left + r.width / 2, clientY: r.top + y * r.height
          }));
        }
        await __echo.still(); find('.echo-store').click();
        return parseFloat(__echo.st().distance);
      };
      const first = await measure(), depth = find('[data-scan="depth"]');
      depth.value = 4; depth.dispatchEvent(new Event('input', { bubbles: true })); await __echo.still();
      const cleared = !__echo.st().measuring, second = await measure();
      c.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }));
      const adjusted = parseFloat(__echo.st().distance);
      find('.echo-compare').click();
      const photos = Array.from(document.querySelectorAll('.echo-pair img'));
      await Promise.all(photos.map(p => p.decode()));
      const png = photos.map(p => p.src.startsWith('data:image/png') && p.naturalHeight > c.height &&
        p.closest('figure').querySelector('a[download]').href === p.src);
      const tags = photos.map(p => p.alt), distinct = new Set(photos.map(p => p.src)).size;
      find('.echo-gallery figure button').click();
      const left = document.querySelectorAll('.echo-pair img').length;
      if (left) find('.echo-gallery button').click();
      find('.echo-reset').click();
      return { first, cleared, second, adjusted, png, tags, distinct, left };
    });
    ok('calipers track depth, clear on rescale and move in physical units with the keyboard',
       cal.first > 0 && cal.cleared && Math.abs(cal.second / cal.first - 1.25) < 0.01 &&
       Math.abs(cal.adjusted - cal.second - 0.5) < 0.011, J(cal));
    ok('the two measured frames are distinct downloadable PNGs and can be removed independently',
       cal.distinct === 2 && cal.png.every(Boolean) && cal.tags[0].includes(cal.first.toFixed(2) + ' cm') &&
       cal.tags[1].includes(cal.second.toFixed(2) + ' cm') && cal.left === 1, J(cal));
    await atRest(calm.page, { grace: 0 });
    const once = await calm.page.evaluate(async () => { document.querySelector('[data-echo-disease="hcm"]').click(); await __echo.wait(60); await __echo.still(); const a = __echo.grid(); await __echo.wait(900); return { settled: __echo.differs(a, __echo.grid()) === 0, id: __echo.st().shown.id }; });
    ok('a new diagnosis is there at once, with nothing between', once.settled && once.id === 'hcm', J(once));
    await press(calm.page, 'play');
    ok('and Play still plays it, since it was asked to', await until(calm.page, () => __echo.st().playing && __echo.st().drawing));
    for (const tab of ['calculator', 'reference']) { await calm.page.evaluate(t => document.querySelector('[data-echo-tab="' + t + '"]').click(), tab); await quiet(calm.page); }
    const again = await calm.page.evaluate(async () => { const s = await __echo.still(); return { s, playing: __echo.st().playing, word: document.querySelector('.echo-play').textContent.trim() }; });
    ok('come back to, it is still, as it is for a reader who turned Reduce Motion on while they were away', again.s && !again.playing && again.word === 'Play', J(again));
    await calm.context.close();
  }

  head('one heart on every tab');
  await alone({}, async p => {
    await echo(p); const go = async t => { await p.evaluate(t => document.querySelector('[data-echo-tab="' + t + '"]').click(), t); await quiet(p); };
    await p.evaluate(() => SystoleEchoStudio.selectDisease('as')); await quiet(p); await p.evaluate(() => SystoleEchoStudio.setParam('hr', 95)); await quiet(p);
    await go('sim'); await p.evaluate(() => document.querySelector('[data-echo-disease="ms"]').click());
    ok('a rate set on Reference is the rate of the heart the Simulator scans, whichever is chosen there', await until(p, () => EchoLive.snapshot('ms').hr === 95 && !!EchoSimUI.view()), J(await p.evaluate(() => EchoLive.snapshot('ms'))));
    await go('reference'); await p.evaluate(() => SystoleEchoStudio.setParam('hr', 75)); await p.evaluate(() => SystoleEchoStudio.selectDisease('as')); await quiet(p);
    await p.evaluate(() => { document.querySelector('[data-echo-listen]').click(); }); const said = () => p.evaluate(() => ({ on: EchoSoundUI.playing(), word: document.querySelector('[data-echo-listen]').textContent }));
    const first = await said(); await go('calculator'); const stays = await said(); await go('reference');
    ok('a redraw that leaves the heart alone leaves its sound, and the button says it can be stopped', first.on && stays.on && stays.word === 'Stop sounds', J([first, stays]));
    await p.evaluate(() => { window.__solves = 0; const real = Circulation.simulate; Circulation.simulate = function () { window.__solves++; return real.apply(this, arguments); }; const i = document.querySelector('[data-echo-phys="preload"]'); i.value = '0.85'; i.dispatchEvent(new Event('change', { bubbles: true })); });
    await until(p, () => EchoLive.snapshot('as').baked === false); await quiet(p); const moved = await said();
    ok('one move of a control is one solve, and stops the sound of the beat before it', (await p.evaluate(() => __solves)) === 1 && !moved.on && moved.word === 'Listen', J([await p.evaluate(() => __solves), moved]));
    await go('calculator'); const none = await p.evaluate(async () => [SystoleEchoStudio.play(true), await SystoleEchoStudio.setMode('colour'), await SystoleEchoStudio.selectView('a4c')].map(r => r.ok));
    const chosen = await p.evaluate(() => SystoleEchoStudio.selectDisease('ms')); await quiet(p); const shown = await p.evaluate(() => ({ tab: ECHO.tab, canvas: !!document.querySelector('.echo-studio .echo-screen canvas') }));
    ok('with no picture on the screen the control interface plays and shows nothing and says so, and choosing a diagnosis brings one', none.every(x => x === false) && chosen.ok && shown.tab === 'reference' && shown.canvas, J([none, chosen, shown]));
    await p.evaluate(() => document.querySelector('[data-echo-do="blind"]').click()); await quiet(p); const id = await p.evaluate(() => ECHO.blind.id), seen = [];
    for (const t of ['teach', 'cath']) { await go(t); seen.push(await p.evaluate(() => document.querySelector('#echo-panel').innerText)); }
    const back = p.locator('.echo-unnamed [data-echo-tab="reference"]'); if (await back.count()) { await back.click(); await quiet(p); }
    ok('an unknown heart is neither named nor swapped for the normal one in Teach or the cath lab, and is still there to go back to', seen.every(t => /still waiting for its name/.test(t) && !/mmHg|Normal heart/.test(t)) && (await p.evaluate(() => ECHO.blind.id)) === id && await p.locator('.echo-blind').isVisible(), J(seen.map(t => t.slice(0, 60))));
  });

  head('the buttons under the cath lab');
  await alone({}, async p => {   /* an iPad upright: on its side the row has a margin of its own */
    await echo(p); await p.evaluate(() => document.querySelector('[data-echo-tab="cath"]').click());
    await until(p, () => !!document.querySelector('.echo-cath-out .echo-note'));
    const at = await p.evaluate(() => { const box = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : { height: 0, top: 0, bottom: 0 }; };
      const note = box('.echo-cath-out .echo-note'), row = box('.echo-more'); return { note: note.height, row: row.height, gap: row.top - note.bottom }; });
    ok('Cath lab, Teach and Listen stand clear of the last line of the note above them', at.note > 0 && at.row > 0 && at.gap >= 12, J(at));
  });

  ok('no wait for a still picture ran out: each was of a picture that stops', ranOut.length === 0, ranOut.slice(0, 4).join(' | ') || 'clean');
  ok('nothing threw and nothing was logged as an error', errors.length === 0, errors.slice(0, 3).join(' | ') || 'clean');
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
