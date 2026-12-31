#!/usr/bin/env node
/*
 * Echo Studio's Simulator, in the app: src/ui/echosim.js and src/ui/echobody3d.js, on the screen src/ui/echo.js writes.
 *
 *   node tests/verify-echosim.js build/synthetic/systole.html
 *
 * That the slice is right, wherever the probe is, is held without a browser (verify-echovolume-pure). This is what needs one:
 * that the patient and the machine are drawn, that the probe goes where a finger, a key or a slider puts it, and that nothing
 * is drawn when nobody can see it.
 *
 * What is measured, rather than assumed:
 *   - the machine's canvas and the patient's are in their places, both with something on them, and the heart beats;
 *   - a drag on the body slides the probe, one beside it looks round the patient and leaves the probe; arrow keys slide it by
 *     the reader's own left and right; a slider turns it and says so; each of these changes the picture;
 *   - Show me glides the probe from one window to another; and, with Reduce Motion on, is at once at every view there is to
 *     find, says it is held and what to look for;
 *   - Freeze stops the frames and the pixels; Doppler reads a stenosis from the apex; M-mode has its strip;
 *   - another diagnosis, and another tab and back, keep the probe where it was; the tab it left asks for no frame;
 *   - See inside changes the patient; with no WebGL it says so, and the sliders still move the probe;
 *   - a patient that cannot be loaded says so, and Try again brings them;
 *   - with Reduce Motion on it starts frozen and Show me is there at once;
 *   - on a phone and an iPad either way up it fits across, every control is at least 44 px, and Apex covers none of them.
 */
'use strict';
const path = require('path');
const { launch, isEngineNoise } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted, onScreen, quiet, resized } = require('./_render.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-echosim.js <build.html>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };
const J = JSON.stringify;

const HELPERS = () => {
  window.__sim = {
    st() { const v = EchoSimUI.view(); return v ? v.state() : null; },
    /* A coarse grid of one of the two canvases. The patient's is drawn again first: a WebGL canvas may be empty between frames. */
    grid(which = 'machine', n = 64) { const v = EchoSimUI.view(), c = which === 'machine' ? v.canvas : v.body.canvas; if (which !== 'machine') v.body.draw(); const o = document.createElement('canvas'); o.width = o.height = n; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, a = []; for (let i = 0; i < d.length; i += 4) a.push((d[i] + d[i + 1] + d[i + 2]) / 3); return a; },
    differs(a, b) { let n = 0; a.forEach((v, i) => { if (Math.abs(v - b[i]) > 6) n++; }); return n / a.length; },
    spread(a) { return Math.max(...a) - Math.min(...a); },
    wait(ms) { return new Promise(r => setTimeout(r, ms)); },
    /* Come to rest: no glide under way, and a frame drawn since. */
    async rest() { for (let i = 0; i < 400; i++) { if (!this.st().moving) { const f = this.st().frames; for (let j = 0; j < 50 && this.st().running && this.st().frames === f; j++) await this.wait(20); return true; } await this.wait(25); } return false; },
    press(what, value) { const b = [...document.querySelectorAll('.sim [data-sim="' + what + '"]')].find(x => value === undefined || x.getAttribute('data-value') === value); b.click(); return b; },
    dial(k, v) { const i = document.querySelector('[data-dial="' + k + '"]'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); },
  };
};

(async () => {
  const browser = await launch();
  const errors = [], events = [];
  onDeath(() => ({ section, checks: passed + failed, errors: errors.concat(events), fixture: URL }));
  const open = async (opts, before) => {
    const context = await browser.newContext(Object.assign({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' }, opts));
    const page = watch(await context.newPage(), events);
    page.on('pageerror', e => errors.push(String(e.message).slice(0, 160)));
    page.on('console', m => { if (m.type() === 'error' && !isEngineNoise(m.text())) errors.push('console: ' + m.text().slice(0, 160)); });
    if (before) await page.addInitScript(before);
    await page.goto(URL, { waitUntil: 'domcontentloaded' }); await booted(page); await page.evaluate(HELPERS);
    return { context, page };
  };
  const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 20000 }).then(() => true, () => false);
  const tab = async (page, id) => { await page.evaluate(t => document.querySelector('[data-echo-tab="' + t + '"]').click(), id); await quiet(page); };
  const drawn = page => until(page, () => { const s = __sim.st(); return s && s.frames > 1 && !!document.querySelector('.sim-room canvas'); });
  const sim = async page => { await page.evaluate(() => goEcho()); await onScreen(page, 'echo', { marker: '.echo-studio' }); await quiet(page); await tab(page, 'sim'); return drawn(page); };

  const { context, page } = await open({ deviceScaleFactor: 2, hasTouch: true });

  head('a patient, a probe and a machine');
  {
    const came = await sim(page);
    const at = await page.evaluate(() => { const v = EchoSimUI.view(), r = v.canvas.getBoundingClientRect(), b = v.body.canvas.getBoundingClientRect(); return { n: document.querySelectorAll('.sim canvas').length, sharp: v.canvas.width / r.width, w: r.width, bw: b.width, bh: b.height, lit: __sim.spread(__sim.grid()), body: __sim.spread(__sim.grid('body')), solid: v.state().solid3d }; });
    ok('the machine and the patient are both drawn, the machine as sharp as the screen', came && at.n === 2 && Math.abs(at.sharp - 2) < 0.02 && at.w > 380 && at.bw > 300 && at.bh > 300 && at.lit > 80 && at.solid && at.body > 60, J(at));
    const beat = await page.evaluate(async () => { const a = __sim.grid(), s = __sim.st(), t0 = performance.now(); let most = 0; for (let i = 0; i < 7; i++) { await __sim.wait(100); most = Math.max(most, __sim.differs(a, __sim.grid())); } /* a whole beat later it is the same picture */ const e = __sim.st(); return { moved: most, frames: e.frames - s.frames, t: e.t - s.t, sec: (performance.now() - t0) / 1000 }; });
    ok('and the heart beats on it, at thirty frames a second or fewer', beat.moved > 0.02 && beat.frames > 1 && beat.frames <= beat.sec * 30 * 1.15 + 1 && beat.t > 0.3, J(beat));
    const names = await page.evaluate(() => { const v = EchoSimUI.view(); return [v.canvas, v.body.canvas].map(c => c.getAttribute('role') + ' ' + c.getAttribute('aria-label')); });
    ok('each says what it is', /^img Simulated ultrasound/.test(names[0]) && /^application Patient\. Arrow keys/.test(names[1]), J(names));
  }

  head('expanding the machine');
  {
    const before = await page.evaluate(() => __sim.st().pose);
    await page.locator('.sim-machine .echo-expand').click();
    await page.getByRole('button', { name: 'Hide controls' }).click();
    const wide = await until(page, () => {
      const v = EchoSimUI.view();
      return v.canvas.width === innerWidth * devicePixelRatio && v.film.width > 480;
    });
    await page.keyboard.press('Escape');
    const same = await page.evaluate(old => {
      const pose = __sim.st().pose;
      return ['x', 'y', 'rotate', 'tilt', 'rock'].every(k => old[k] === pose[k]) && document.activeElement.matches('.echo-expand');
    }, before);
    ok('the full screen scan uses a larger film and returns to the same probe position', wide && same);
  }

  head('the probe goes where it is put');
  {
    await page.evaluate(() => __sim.press('freeze'));
    const pose = () => page.evaluate(async () => { await __sim.rest(); const s = __sim.st().pose; return { x: s.x, y: s.y, rotate: s.rotate, tilt: s.tilt }; });
    /* Where the probe is on the glass: the place whose point on the chest is nearest the pose. */
    const spot = await page.evaluate(() => { const v = EchoSimUI.view(), r = v.body.canvas.getBoundingClientRect(), s = v.state().pose; let best = null, off = null; for (let x = 10; x < r.width - 10; x += 8) for (let y = 10; y < r.height - 10; y += 8) { const q = v.body.pick(x, y); if (!q) { if (!off && y > 100) off = { x: r.left + x, y: r.top + y }; continue; } const d = Math.hypot(q[0] - s.x, q[1] - s.y); if (!best || d < best.d) best = { d, x: r.left + x, y: r.top + y }; } return { best, off }; });
    const a = await pose(), seen = await page.evaluate(() => { window.__was = __sim.grid(); return true; });
    await page.mouse.move(spot.best.x, spot.best.y); await page.mouse.down(); const held = await pose(); await page.mouse.move(spot.best.x + 40, spot.best.y + 60, { steps: 6 }); await page.mouse.up(); const b = await pose();
    ok('taking hold of the probe does not move it', seen && spot.best.d < 1.2 && Math.hypot(held.x - a.x, held.y - a.y) < 0.4, J([a, held]));
    ok('a drag on the body slides it the way the finger went, toward the feet, and the picture is another', b.y < a.y - 1.5 && b.x > a.x + 0.8 && await page.evaluate(() => __sim.differs(__was, __sim.grid())) > 0.05, J([a, b]));
    const body = await page.evaluate(() => { window.__was = __sim.grid('body'); return true; });
    await page.mouse.move(spot.off.x, spot.off.y); await page.mouse.down(); await page.mouse.move(spot.off.x + 70, spot.off.y, { steps: 5 }); await page.mouse.up(); const c = await pose();
    ok('a drag beside the body looks round the patient and leaves the probe where it is', body && J(c) === J(b) && await page.evaluate(() => __sim.differs(__was, __sim.grid('body'))) > 0.03, J([b, c]));
    await page.evaluate(() => { __sim.press('look', 'front'); EchoSimUI.view().body.canvas.focus(); });
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowUp'); const d = await pose();
    ok('arrow keys slide it, a little or, with Shift, more', Math.abs(d.x - c.x - 0.3) < 0.01 && Math.abs(d.y - c.y - 1) < 0.01, J([c, d]));
    await page.evaluate(() => { window.__was = __sim.grid(); __sim.dial('rotate', 60); }); const e = await pose();
    const said = await page.evaluate(() => { const i = document.querySelector('[data-dial="rotate"]'); return [i.getAttribute('aria-valuetext'), i.parentNode.querySelector('output').textContent]; });
    ok('a slider turns it, says how far, and the picture is another', e.rotate === 60 && said.every(x => x === '60°') && await page.evaluate(() => __sim.differs(__was, __sim.grid())) > 0.05, J([e, said]));
    const flat = await page.evaluate(async () => { const f = __sim.st().frames, g = __sim.grid(); await __sim.wait(400); return { frames: __sim.st().frames - f, same: __sim.differs(g, __sim.grid()) === 0, running: __sim.st().running, word: document.querySelector('[data-sim="freeze"]').textContent.trim() }; });
    ok('frozen, and with the probe at rest, no frame is drawn and no pixel changes', flat.frames === 0 && flat.same && !flat.running && flat.word === 'Unfreeze', J(flat));
    const mark = () => page.evaluate(() => { const u = document.querySelector('[data-sim="freeze"] svg.icon use'); return u && u.getAttribute('href'); }), still = await mark();
    await page.evaluate(() => __sim.press('freeze'));
    ok('and Unfreeze starts it again', await until(page, () => __sim.st().running && !__sim.st().frozen));
    ok('the key wears the mark of what it does next: play while frozen, pause while it runs', still === '#i-play' && await mark() === '#i-pause', J([still, await mark()]));
  }

  head('finding a view');
  {
    /* The glide itself, once and between two windows: the whole of it is drawn, which on a runner with no graphics card is seconds
       a view. That Show me comes to every view is asked below with Reduce Motion on, where the probe is there at once. */
    const glide = await page.evaluate(async () => { __sim.press('goal', 'plax'); __sim.press('show'); await __sim.rest(); const a = __sim.st().pose; __sim.press('goal', 'a4c'); __sim.press('show'); const mid = []; for (let i = 0; i < 400 && __sim.st().moving; i++) { const s = __sim.st().pose; mid.push(Math.hypot(s.x - a.x, s.y - a.y)); await __sim.wait(25); } await __sim.rest(); const b = __sim.st(), way = Math.hypot(b.pose.x - a.x, b.pose.y - a.y); return { way, between: new Set(mid.filter(d => d > way * 0.02 && d < way * 0.98)).size, score: b.found.score, cue: document.querySelector('.sim-cue').textContent, held: document.querySelector('.sim-find').classList.contains('sim-held') }; });
    ok('Show me glides the probe from one window to another, by places between them, and comes to the view', glide.way > 3 && glide.between >= 2 && glide.score >= 95 && glide.held && /^That is the view\. Look for ./.test(glide.cue), J(glide));
    const lost = await page.evaluate(async () => { __sim.press('goal', 'a4c'); __sim.press('site', 'parasternal'); await __sim.rest(); const far = [document.querySelector('.sim-score').textContent, document.querySelector('.sim-cue').textContent]; __sim.press('site', 'apical'); await __sim.rest(); return { far, near: document.querySelector('.sim-cue').textContent, score: __sim.st().found.score }; });
    ok('from another window it says to slide to the ring; at the ring, what to turn or tilt', /Slide the probe to the ring/.test(lost.far[1]) && parseInt(lost.far[0], 10) < 40 && /^(Turn|Tilt|Rock) /.test(lost.near), J(lost));
    ok('the nudge next to the matching dial follows the coach', await page.evaluate(() => {
      const hint = document.querySelectorAll('.sim-suggested'), cue = __sim.st().found;
      if (hint.length !== 1) return false;
      const [dial, step] = hint[0].dataset.value.split(':');
      return dial === cue.dial && +step * cue.direction > 0;
    }));
    /* From a view that is held, turned away from it, and brought back by the slider. */
    const run = await page.evaluate(async () => {
      const text = q => document.querySelector(q).textContent, best = () => { const b = document.querySelector('.sim-find [data-sim="goal"][data-value="a4c"] .sim-best'); return b && b.textContent; }, over = async () => { for (let i = 0; i < 100 && !(__sim.st().pose.run || {}).done; i++) await __sim.wait(30); return (__sim.st().pose.run || {}).done; };
      /* Two pictures drawn since: the attempt is read as the machine draws, however slowly it does. */
      const seen = async () => { const f = __sim.st().frames; for (let i = 0; i < 200 && __sim.st().frames < f + 2; i++) await __sim.wait(20); };
      __sim.press('goal', 'a4c'); await over(); __sim.press('goal', 'plax'); __sim.press('goal', 'a4c'); __sim.dial('rotate', Math.round(__sim.st().pose.rotate) + 50); await seen(); __sim.press('show'); await __sim.rest(); const carried = await over(), told = text('.sim-result'), none = best();
      const home = Math.round(__sim.st().pose.rotate); __sim.press('goal', ''); __sim.dial('rotate', home + 60); await seen(); __sim.press('goal', 'a4c'); await seen(); const still = __sim.st().pose.run.t0, words = document.querySelector('.sim-find [data-sim="goal"][data-value="a4c"]').firstChild;
      for (const d of [45, 30, 15, 0]) { __sim.dial('rotate', home + d); await seen(); } const done = await over(), said = text('.sim-result'), shown = best(); __sim.press('next'); await seen(); return { kept: words.isConnected && words.data.trim() === 'Four chamber', carried, told, none, still, done, said, shown, next: __sim.st().pose.goal };
    });
    ok('a view shown to the reader is not scored', run.carried && run.carried.helped === true && /not scored/.test(run.told) && run.none === null, J([run.carried, run.told, run.none]));
    ok('a view brought back by hand is timed from the first movement and scored, with the seconds and the way it came, and the score stands on its button', run.still === 0 && run.done && run.done.score >= 90 && run.done.times < 1.05 && run.done.ms > 100 && run.done.ms < 12000 && /^Reached in \d+ s, by the shortest way: \d+ of 100\.$/.test(run.said) && run.shown === String(run.done.score) && run.kept, J([run.done, run.said, run.shown, run.kept]));
    ok('and Next view goes on to one not yet reached', run.next === 'a5c', run.next);
    const hand = await page.evaluate(async () => {
      const on = w => [...document.querySelectorAll('.sim [data-sim="' + w + '"][aria-pressed="true"]')].map(b => b.textContent), cursor = () => [...document.querySelector('[data-dial="cursor"]').parentNode.querySelectorAll('input,button')].map(b => b.disabled);
      __sim.press('site', 'apical'); __sim.press('mode', '2d'); await __sim.rest(); __sim.dial('tilt', 10); await __sim.rest(); __sim.press('nudge', 'tilt:2'); __sim.press('nudge', 'tilt:2'); __sim.press('nudge', 'tilt:-2'); await __sim.rest(); await __sim.wait(60);
      const tilt = __sim.st().pose.tilt, said = document.querySelector('[data-dial="tilt"]').parentNode.querySelector('output').textContent, near = on('site'), idle = cursor(); __sim.press('mode', 'doppler'); const cuts = cursor(); __sim.press('mode', '2d'); return { tilt, said, near, idle, cuts };
    });
    ok('the − and + beside a slider move it a step, and it says so', hand.tilt === 12 && hand.said === '12°', J(hand));
    ok('the window the probe is at is the one lit', J(hand.near) === '["Apical"]', J(hand.near));
    ok('the cursor is offered only where a mode reads along it', hand.idle.length === 3 && hand.idle.every(Boolean) && !hand.cuts.some(Boolean), J([hand.idle, hand.cuts]));
    const free = await page.evaluate(async () => { __sim.press('goal', ''); await __sim.rest(); return [document.querySelector('.sim-score').textContent, document.querySelector('.sim-cue').textContent]; });
    ok('Scan freely sets no view and gives no score', free[0] === '' && /^No view is set/.test(free[1]), J(free));
  }

  head('what the machine can do');
  {
    const cw = await page.evaluate(async () => { document.querySelector('[data-echo-disease="as"]').click(); await __sim.wait(50); __sim.press('goal', 'a5c'); __sim.press('show'); __sim.press('mode', 'doppler'); await __sim.rest(); __sim.dial('cursor', 0);
      let best = 0; for (const c of [-12, -8, -4, 0, 4]) { __sim.dial('cursor', c); await __sim.wait(120); await __sim.rest(); best = Math.max(best, __sim.st().strip.away); } let given = 0; for (let i = 0; i < 48; i++) given = Math.max(given, EchoHeart.state('as', i / 48).uav); return { best, given, mode: __sim.st().strip.mode }; });
    ok('continuous wave from the apex reads the stenosis it is pointed at, within a tenth', cw.mode === 'doppler' && cw.best > cw.given * 0.9 && cw.best <= cw.given * 1.001, J(cw));
    const mm = await page.evaluate(async () => { __sim.press('mode', 'motion'); await __sim.wait(200); await __sim.rest(); const s = __sim.st().strip, on = [...document.querySelectorAll('.sim [data-sim="mode"][aria-pressed="true"]')].map(b => b.textContent); return { mode: s.mode, w: s.c.width, on }; });
    ok('M-mode draws its strip, and is the one mode lit', mm.mode === 'motion' && mm.w > 40 && J(mm.on) === '["M-mode"]', J(mm));
    const colour = await page.evaluate(async () => { const v = EchoSimUI.view(); const hues = () => { const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(v.film, 0, 0, 96, 96); const d = g.getImageData(0, 0, 96, 96).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) n++; return n; }; __sim.press('mode', '2d'); await __sim.wait(150); let grey = 0, most = 0; for (let i = 0; i < 8; i++) { await __sim.wait(60); grey = Math.max(grey, hues()); } __sim.press('mode', 'colour'); for (let i = 0; i < 16; i++) { await __sim.wait(80); most = Math.max(most, hues()); } return { grey, most }; });
    ok('Colour paints the blood, and 2D has no colour in it', colour.grey === 0 && colour.most > 60, J(colour));
    const inside = await page.evaluate(async () => { const a = __sim.grid('body'), b = __sim.press('inside'); await __sim.wait(250); const d = __sim.differs(a, __sim.grid('body')), on = b.getAttribute('aria-pressed'); __sim.press('inside'); return { d, on }; });
    ok('See inside shows the ribs and the heart through the skin', inside.d > 0.05 && inside.on === 'true', J(inside));
  }

  head('an unknown heart, scanned here');
  {
    const r = await page.evaluate(async () => {
      const $ = q => document.querySelector('.echo-studio ' + q), rnd = Math.random; Math.random = () => 0.68;   // tamponade: its findings are away from the long axis
      const box = () => { const c = __sim.st() && EchoSimUI.view().canvas.getBoundingClientRect(); return c ? c.top >= 0 && c.bottom <= innerHeight + 2 : false; };
      const drawnAgain = async () => { for (let i = 0; i < 100 && !$('.sim-ask'); i++) await __sim.wait(20); await __sim.rest(); };
      /* From a probe that holds no view, in 2D, so that what is noted is only what the scan below does. */
      __sim.press('mode', '2d'); __sim.press('goal', ''); await __sim.rest();
      $('.echo-unknown').click(); await drawnAgain(); Math.random = rnd; const first = ECHO.blind.seen.slice();
      await __sim.wait(400); await __sim.rest();                          // the page draws again a moment after the tap, and scrolls then if it is going to
      const id = ECHO.blind.id, name = Echo.DISEASES.find(d => d.id === id).name, text = q => ($(q) || {}).textContent, out = { id, tab: ECHO.tab, bar: text('.sim-bar b'), inView: box(), names: document.querySelectorAll('.sim-ask [data-echo-do="name"]').length };
      out.told = [$('.sim-rig'), $('.sim-find')].some(n => !n || n.textContent.includes(name));
      if (out.tab !== 'sim') return out;                                  // asked elsewhere: what follows is the Simulator's, and there is none
      /* Frozen, the picture of the unknown heart is that heart's: named, the same heart is drawn at the same moment. */
      if (!__sim.st().frozen) __sim.press('freeze');
      __sim.press('goal', 'a4c'); __sim.press('show'); await __sim.rest(); out.held = !!(__sim.st().found || {}).done; out.first = first; out.seen = ECHO.blind.seen.slice();
      __sim.press('goal', 'plax'); __sim.dial('rotate', 120); await __sim.rest(); out.unheld = ECHO.blind.seen.slice();
      __sim.press('goal', 'a4c'); __sim.press('show'); await __sim.rest(); await __sim.wait(100); const asked = __sim.grid();
      [...document.querySelectorAll('.sim-ask [data-echo-do="name"]')].find(b => b.getAttribute('data-value') === id).click(); await __sim.wait(60); await drawnAgain(); await __sim.wait(200); await __sim.rest(); out.same = __sim.differs(asked, __sim.grid());
      const v = $('.sim-ask .echo-verdict'); out.verdict = v && v.getAttribute('data-right'); out.rows = [...document.querySelectorAll('.sim-ask .echo-scan li')].map(li => [li.querySelector('b').textContent, li.getAttribute('data-seen')]);
      const show = $('.sim-ask .echo-scan [data-echo-do="sign"]'), n = show && +show.getAttribute('data-value'); if (show) { show.click(); await __sim.wait(300); }
      out.after = { tab: ECHO.tab, sign: ECHO.sign, n }; return out;
    });
    ok('from the Simulator it is asked there: the machine stays in sight, says Unknown heart, and its name is nowhere on the machine', r.tab === 'sim' && r.bar === 'Unknown heart' && r.inView && r.names === 5 && !r.told, J(r).slice(0, 200));
    ok('the machine scans the unknown heart itself: named, the frozen picture is the same', r.same === 0, String(r.same));
    ok('a view held is noted as seen, and a view not reached is not', r.held === true && J(r.first) === '[]' && J(r.seen) === J(['a4c|2d|']) && J(r.unheld) === J(r.seen), J([r.seen, r.unheld]));
    ok('named, its verdict is under the machine, with the held view Seen and the rest to show', r.verdict === 'true' && r.rows.some(x => /^Apical four chamber, 2D/.test(x[0]) && x[1] === 'true') && r.rows.some(x => x[1] === 'false'), J(r.rows));
    ok('and Show me opens that finding on Reference, where it is drawn', r.after.tab === 'reference' && r.after.sign === r.after.n && r.after.n !== null, J(r.after));
    await tab(page, 'sim'); await drawn(page);
    await page.evaluate(async () => { if (__sim.st().frozen) __sim.press('freeze'); await __sim.rest(); });   // as it was found: running
  }

  head('it is still there, and not in the way');
  {
    const kept = await page.evaluate(async () => { __sim.press('mode', '2d'); __sim.dial('tilt', 17); await __sim.rest(); const a = __sim.st().pose; document.querySelector('[data-echo-disease="mr"]').click(); await __sim.wait(120); await __sim.rest(); const b = __sim.st().pose; return { a: [a.x, a.y, a.rotate, a.tilt], b: [b.x, b.y, b.rotate, b.tilt], name: document.querySelector('.sim-bar b').textContent, n: document.querySelectorAll('.sim canvas').length }; });
    ok('another diagnosis is another heart under the same probe, on the same two canvases', J(kept.a) === J(kept.b) && kept.a[3] === 17 && /regurgitation/i.test(kept.name) && kept.n === 2, J(kept));
    const film = () => page.evaluate(() => EchoSimUI.view().film.width), sharp = await film();
    await tab(page, 'calculator');
    const gone = await page.evaluate(async () => { const f = __sim.st().frames; await __sim.wait(400); return { frames: __sim.st().frames - f, running: __sim.st().running }; });
    ok('on another tab it asks for no frame', gone.frames === 0 && !gone.running, J(gone));
    await tab(page, 'sim'); const back = await page.evaluate(async () => { await __sim.rest(); const s = __sim.st(); return { tilt: s.pose.tilt, running: s.running, n: document.querySelectorAll('.sim canvas').length }; });
    ok('and come back to, the probe is where it was left', back.tilt === 17 && back.running && back.n === 2, J(back));
    const again = await film();
    ok('and the scan is as fine as it was left, at the same size of screen', sharp > 480 && again === sharp, J([sharp, again]));
    const hid = await page.evaluate(async () => { const set = v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }; set(true); const f = __sim.st().frames; await __sim.wait(300); const n = __sim.st().frames - f; set(false); await __sim.wait(300); return { hidden: n, after: __sim.st().frames - f }; });
    ok('a hidden page draws nothing, and draws again when it is seen', hid.hidden === 0 && hid.after > 0, J(hid));
  }

  head('on a Full HD screen, an iPad and a phone');
  for (const [name, w, h] of [['Full HD', 1920, 1080], ['iPad, landscape', 1194, 834], ['iPad, portrait', 834, 1194], ['phone', 375, 812]]) {
    await resized(page, w, h, { quiet: true });
    const at = await page.evaluate(async () => {
      const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))), app = document.getElementById('app'); app.style.scrollBehavior = document.documentElement.style.scrollBehavior = 'auto';
      const to = by => { app.scrollTop += by; scrollBy(0, by); };      // the column scrolls on an iPad, and the window on a phone
      to(-1e6); await frame();
      const all = [...document.querySelectorAll('.sim button, .sim input')].filter(e => e.getBoundingClientRect().width), box = e => e.getBoundingClientRect(), say = e => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 24);
      const small = all.filter(e => box(e).height < 43.5 || box(e).width < 43.5).map(e => say(e) + ' ' + Math.round(box(e).width) + '×' + Math.round(box(e).height));
      const fab = document.getElementById('aiFab'), over = new Set();
      const look = () => { const f = box(fab); all.forEach(e => { const r = box(e); if (r.bottom > 0 && r.top < innerHeight && !(r.right <= f.left || r.left >= f.right || r.bottom <= f.top || r.top >= f.bottom)) over.add(say(e)); }); };
      look(); const top = [...over], deskBottom = box(document.querySelector('.sim-desk')).bottom; to(1e6); await frame(); look();
      const m = document.querySelector('.sim-screen'), p = document.querySelector('.sim-room'); to(-1e6); await frame(); const bar = 72; to(box(m).top - bar); await frame();
      const top0 = box(m).top, bed = Math.min(innerHeight, box(p).bottom) - Math.max(0, box(p).top);
      const c = box(document.querySelector('.sim-coach')), d = box(document.querySelector('.sim-desk')), rig = box(document.querySelector('.sim-rig')), shape = { tops: Math.abs(box(m).top - box(p).top), feet: Math.abs(box(m).bottom - box(p).bottom), next: Math.round(c.top - rig.bottom), foot: Math.round(d.bottom) };
      return { shape, deskBottom, wide: Math.max(document.documentElement.scrollWidth - innerWidth, app.scrollWidth - app.clientWidth), small, fab: !!fab, top, end: [...over], machine: box(m).width, both: [Math.round(top0), Math.round(box(m).bottom), Math.round(bed), innerHeight] };
    });
    ok(`${name}: it fits across, and the machine has room`, at.wide <= 0 && at.machine > Math.min(w * 0.4, 340), J([at.wide, Math.round(at.machine)]));
    if (w === 1920) ok('all six sliders fit without scrolling on Full HD', at.deskBottom <= h, at.deskBottom);
    if (w > 700) ok(`${name}: the two pictures are level at the top and the foot, and the hint and every slider are on the screen with them`, at.shape.tops <= 1 && at.shape.feet <= 1 && at.shape.next >= 0 && at.shape.next < 24 && at.shape.foot <= h, J(at.shape));
    ok(`${name}: every control is at least 44 px`, at.small.length === 0, at.small.join(', '));
    ok(`${name}: the Apex button covers none of them, at the top or the end`, at.fab && at.end.length === 0, J(at.end));
    ok(`${name}: scrolled to the machine, its whole picture and the patient are on the screen together`, at.both[0] >= 60 && at.both[1] <= h && at.both[2] >= 300, J(at.both));
  }
  {
    await resized(page, 834, 1194, { quiet: true });
    const long = await page.evaluate(async () => { const out = []; for (const id of [...document.querySelectorAll('[data-echo-disease]')].map(b => b.getAttribute('data-echo-disease'))) { document.querySelector('[data-echo-disease="' + id + '"]').click(); await __sim.wait(30); const m = document.querySelector('.sim-screen').getBoundingClientRect(), p = document.querySelector('.sim-room').getBoundingClientRect(); out.push([document.querySelector('.sim-bar b').textContent, Math.round(Math.abs(m.top - p.top))]); } return out; });
    ok('every diagnosis has its name in the heading and leaves the two pictures level', long.length > 15 && long.every(x => x[1] <= 1), J([long.length, long.filter(x => x[1] > 1)]));
  }
  await context.close();

  head('with Reduce Motion on, with no WebGL, and with no patient');
  {
    const calm = await open({ reducedMotion: 'reduce' }); await sim(calm.page);
    const s = await calm.page.evaluate(async () => { await __sim.wait(200); const s = __sim.st(), lit = __sim.spread(__sim.grid()); __sim.press('show'); const mid = __sim.st().moving; await __sim.rest(); await __sim.wait(60); return { frozen: s.frozen, running: s.running, lit, mid, score: __sim.st().found.score, word: document.querySelector('[data-sim="freeze"]').textContent }; });
    ok('it starts frozen, with a picture, and Show me is there at once', s.frozen && !s.running && s.lit > 80 && !s.mid && s.score >= 95 && s.word === 'Unfreeze', J(s));
    /* The machine's name is written as a picture is drawn, with the view that is held in it: so what is read is this view's, and
       not the last one's still standing. */
    const views = await calm.page.evaluate(async () => { const out = []; for (const id of Object.keys(EchoSimUI.NAMES)) { const f = __sim.st().frames; __sim.press('goal', id); __sim.press('show'); const glides = __sim.st().moving; for (let i = 0; i < 400 && __sim.st().frames === f; i++) await __sim.wait(20); out.push([id, __sim.st().found.score, document.querySelector('.sim-cue').textContent, document.querySelector('.sim-find').classList.contains('sim-held'), EchoSimUI.view().canvas.getAttribute('aria-label').includes(', ' + EchoSimUI.NAMES[id] + ','), glides]); } return out; });
    ok('Show me brings the probe to every view, and it is said to be held, with what to look for', views.length === 10 && views.every(v => v[1] >= 95 && /^That is the view\. Look for ./.test(v[2]) && v[3] && v[4] && !v[5]), J(views.map(v => [v[0], v[1], v[4]])));
    await calm.context.close();
    const none = await open({}, () => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind) { return /webgl/.test(kind) ? null : real.apply(this, arguments); }; }); await sim(none.page);
    const n = await none.page.evaluate(async () => { __sim.press('freeze'); const a = __sim.grid(); __sim.dial('tilt', 30); await __sim.wait(150); await __sim.rest(); return { said: (document.querySelector('.sim-room .sim-wait') || {}).textContent, moved: __sim.differs(a, __sim.grid()), solid: __sim.st().solid3d }; });
    ok('with no WebGL it says the patient cannot be drawn, and the sliders still move the picture', !n.solid && /cannot draw the patient/.test(n.said || '') && n.moved > 0.05, J(n));
    await none.context.close();
    const lost = await open({}); await lost.page.evaluate(() => { window.__torso = ECHO_MEDIA.torso; ECHO_MEDIA.torso = 'data:application/octet-stream;base64,AAAA'; goEcho(); }); await onScreen(lost.page, 'echo', { marker: '.echo-studio' }); await quiet(lost.page); await tab(lost.page, 'sim');
    const said = await until(lost.page, () => /could not be loaded/.test((document.querySelector('.sim-wait') || {}).textContent || ''));
    await lost.page.evaluate(() => { ECHO_MEDIA.torso = window.__torso; const b = document.querySelector('[data-sim="again"]'); if (b) b.click(); });
    ok('a patient that does not load is said not to have, and Try again brings them', said && await drawn(lost.page));
    await lost.context.close();
  }

  ok('nothing threw and nothing was logged as an error', errors.length === 0, errors.slice(0, 3).join(' | ') || 'clean');
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
