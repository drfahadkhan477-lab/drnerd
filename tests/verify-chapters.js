#!/usr/bin/env node
/*
 * The Chapters screen: a stagger that actually staggers, and a bar that
 * actually fills instead of arriving pre-drawn; and the Study screen's rings,
 * tiles, review, missed, every-question and back buttons, tapped, start what
 * they say.
 *
 *   NODE_PATH=$(npm root -g) node tests/verify-chapters.js /path/to/build.html
 *
 * A METHODOLOGY NOTE, because it cost real time to work out and is worth
 * writing down rather than rediscovering later. goStudy()'s render() goes
 * through document.startViewTransition on a screen change, which mutates the
 * DOM synchronously inside its callback but leaves Chromium's headless
 * renderer in a state where a DOM reference CAPTURED IN THE SAME TICK as that
 * call returns empty strings from getComputedStyle for a few hundred
 * milliseconds — even though the node is real, attached, and correctly
 * styled. A FRESH querySelector a moment later, on what is provably the same
 * node, reads real geometry immediately. So: never hold a reference captured
 * before or during a screen-changing render(); always requery after a short
 * settle, and never conclude a fill animation is broken from a reading taken
 * in that window.
 */
'use strict';
const path = require('path');
const { CATEGORY } = require('./_olderbank.js');
const { launch } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted, settled, onScreen, quiet } = require('./_render.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-chapters.js <patched.html>'); process.exit(1); }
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
  onDeath(() => ({ section, checks: passed + failed, errors,
                   events: events.length ? events.join(', ') : 'none' }));
  const page = watch(await browser.newPage({ viewport: { width: 430, height: 1400 } }), events, 'main');
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  await booted(page);
  await page.waitForTimeout(1000);

  head('the page cascades top to bottom, like the home screen does');
  /* Every piece here already animated on its own — the rail's own popIn
     ladder, the tile grid's own 11-step ladder, the title's own riseIn. What
     was missing is that none of them were SEQUENCED: all fired at delay 0,
     so the title, the rail, the feed and the first tile all appeared on the
     same frame. studyflow gives each section a base delay instead of adding
     new animation, so the real claim is ordering, not novelty. The order is
     non-decreasing, so a heading that lost its entrance reads as delay 0, ties
     the back button's 0 and passes: what this holds is that nothing comes
     before what is above it, not that every piece animates. */
  {
    const r = await page.evaluate(() => {
      goStudy(); render();
      const delayOf = sel => { const el = document.querySelector(sel); return el ? parseFloat(getComputedStyle(el).animationDelay) : null; };
      return {
        back: delayOf('.study-back'),
        title: delayOf('.study-wrap .page-head'),
        rail: delayOf('.story-rail .story'),
        feed: delayOf('.feed .feed-card'),
        label: delayOf('.section-label'),
        tiles: delayOf('.ch-tiles>*'),
      };
    });
    const order = ['back', 'title', 'rail', 'feed', 'label', 'tiles'];
    const values = order.map(k => r[k]);
    ok('every section has a real, present delay', values.every(v => v !== null && Number.isFinite(v)), JSON.stringify(r));
    const ascending = values.every((v, i) => i === 0 || v >= values[i - 1]);
    ok('and the sections cascade in the order they appear on the page, not all at once',
       ascending, order.map(k => `${k}=${r[k]}s`).join(' < '));
    ok('the whole cascade spans a real amount of time, not a rounding difference',
       values[values.length - 1] - values[0] >= 0.3, `${values[0]}s → ${values[values.length - 1]}s`);
  }

  head('the eleven tiles stagger in, they do not all fire on the same frame');
  {
    const r = await page.evaluate(async (OLDER) => {
      goStudy(); render();
      await new Promise(res => setTimeout(res, 100));
      const tiles = [...document.querySelectorAll('.ch-tiles>*')];
      return { count: tiles.length, delays: tiles.map(t => getComputedStyle(t).animationDelay),
               older: typeof ALL_Q !== 'undefined' && ALL_Q.some(q => q && q.ch === OLDER) };
    }, CATEGORY);
    /* The export's eleven, plus one for the older ACC bank when a merge has put
       it in this build — decided from the bank itself, not assumed. Whether
       that bank is the staging, whole, is verify-pwa's check (_olderbank.js). */
    const want = 11 + (r.older ? 1 : 0);
    ok(r.older ? 'all eleven chapters are present, and the older ACC bank as a twelfth' : 'all eleven chapters are present', r.count === want, `${r.count} of ${want}`);
    const parsed = r.delays.map(d => parseFloat(d));
    const allZero = parsed.every(d => d === 0);
    const strictlyIncreasing = parsed.every((d, i) => i === 0 || d >= parsed[i - 1]);
    const spread = Math.max(...parsed) - Math.min(...parsed);
    ok('the delays are not all zero — the tiles actually stagger', !allZero, r.delays.join(', '));
    ok('and they climb in order rather than being assigned at random', strictlyIncreasing);
    ok('with a spread wide enough to see with the eye', spread >= 0.2, `${spread.toFixed(2)}s`);
  }

  head('a chapter bar starts empty and fills to its real value');
  {
    const r = await page.evaluate(async () => {
      for (let i = 0; i < 200; i++) {
        const q = POOL[i]; if (!q) break;
        S.srs[q.id] = { difficulty: 5, stability: 12 + (i % 40), ivl: 20, reps: 3, lapses: 0, last: '2026-08-20', due: '2026-09-20' };
      }
      /* FRAME ZERO IS THE MOMENT THE APP GIVES THE BAR ITS WIDTH, read there.
         It used to be a reading 80 ms after render(), which measured two
         different things depending on load. On a quick page the width had not
         been assigned yet (mountChapterBars waits two frames), so the reading
         was 0 px whatever the bar does. On the owner's laptop, deep into a
         full run, the timer fired late, the 1 s ease-out was already past
         90%, and the check failed with nothing broken. The observer below
         fires in the microtask after mountChapterBars sets the width, and the
         layout it forces resolves the transition at its start. A bar that
         arrives drawn either never has its width set (markup carried it, no
         record, null) or reads its final width here. */
      const first = new Promise(res => {
        const mo = new MutationObserver(recs => {
          const rec = recs.find(m => m.target.matches && m.target.matches('.ct-bar i[data-w]'));
          if (!rec) return;
          mo.disconnect();
          const bar = document.querySelector('.ct-bar i[data-w]');
          res(bar === rec.target ? bar.getBoundingClientRect().width : null);
        });
        mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style'] });
        setTimeout(() => { mo.disconnect(); res(null); }, 10000);
      });
      goStudy(); render();
      const atAssign = await first;
      const bar = document.querySelector('.ct-bar i[data-w]');
      return { targetPct: +bar.dataset.w, atAssign };
    });

    // Sampling starts from the reading at assignment, so the true beginning
    // of the fill is never skipped, however late this side gets to look.
    // null (never assigned) becomes NaN, which every comparison below fails.
    const frames = [typeof r.atAssign === 'number' ? r.atAssign : NaN];
    for (let t = 150; t <= 1000; t += 150) {
      await page.waitForTimeout(150);
      const w = await page.evaluate(() => {
        const bar = document.querySelector('.ct-bar i[data-w]');
        return bar ? bar.getBoundingClientRect().width : null;
      });
      frames.push(w);
    }
    const finalPx = frames[frames.length - 1];
    ok('the target width is a real, checkable percentage', r.targetPct > 0 && r.targetPct <= 100, String(r.targetPct));
    /* --glide (cubic-bezier(.22,1,.36,1)) is a deliberately steep ease-out, so
       an early reading is not near literal zero — it is already a real
       fraction of the way there. What the original bug actually looked like
       was the bar arriving PRE-DRAWN at its exact final width with no frame
       in between, so the meaningful claim is "the earliest reading is
       genuinely short of the target", not "close to zero". */
    ok('the bar has not already reached its final width the first time it is seen',
       frames[0] < finalPx * 0.9, `first reading ${frames[0].toFixed(1)}px of ${finalPx.toFixed(1)}px final`);
    const rises = frames.every((w, i) => i === 0 || w >= frames[i - 1] - 0.5);
    ok('and rises monotonically rather than jumping straight there', rises, frames.map(f => f.toFixed(1)).join(','));
    const grew = finalPx > frames[0] + 20;
    ok('ending materially wider than it started', grew, `${frames[0].toFixed(1)}px → ${finalPx.toFixed(1)}px`);
  }

  head('reduced motion still reaches the right width, just without the transition');
  {
    const page2 = watch(await browser.newPage({ viewport: { width: 430, height: 1400 } }), events, 'reduced-motion');
    await page2.emulateMedia({ reducedMotion: 'reduce' });
    await page2.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await booted(page2);
    await page2.waitForTimeout(900);
    await page2.evaluate(() => {
      /* Every question, not one: a chapter's bar is its mean recall over ALL its questions, so a single
         seeded card on a 244-question chapter is under 1% and rounds to a 0 px target. */
      for (const q of POOL) S.srs[q.id] = { difficulty: 5, stability: 20, ivl: 20, reps: 3, lapses: 0, last: '2026-08-20', due: '2026-09-20' };
      goStudy(); render();
    });
    /* A PRECONDITION, NOT A PAUSE. This was a fixed 200 ms, and on the owner's laptop, 50 minutes
       into a full run on the 92 MB build, the bar was read before mountChapterBars() had set it
       (the screen swaps inside an async view transition, then the width lands two frames later),
       so it measured 0 px. Wait for the app to have assigned the width; the measurement below is
       what the check is about. */
    await settled(page2, () => { const b = document.querySelector('.ct-bar i[data-w]'); return !!b && b.style.width === (b.dataset.w || '0') + '%'; },
      { label: 'the chapter bar to be given its width by mountChapterBars()' });
    /* Read two frames after the width is assigned, not in the same task. A transition of
       .001ms still starts on the next style update: Chromium had already resolved it here,
       WebKit had not, and read 0 px. Two frames is "effectively instant" for the eye; the
       transition this rule suppresses takes many more (the motion case above is at ~12% of
       its width on its first frame), so the read below still tells the two apart. */
    const r = await page2.evaluate(async () => {
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      const bar = document.querySelector('.ct-bar i[data-w]');
      const transitionDuration = getComputedStyle(bar).transitionDuration;
      const track = bar.parentElement.clientWidth;
      return { widthPx: bar.getBoundingClientRect().width, target: +bar.dataset.w, track, transitionDuration };
    });
    /* The app carries one universal rule for this —
       *,*::before,*::after{transition-duration:.001ms!important} — rather
       than each animated element repeating its own override, and .ct-bar i
       deliberately does not repeat it either (see chapters-patch.js). So the
       real, honest claim is "effectively instant", not literally "0s": a
       chosen near-zero epsilon rather than a hard zero is what lets
       transitionend still fire reliably, and this component inherits that
       choice rather than making its own. */
    ok('the universal reduced-motion rule reaches this bar too',
       parseFloat(r.transitionDuration) < 0.01, r.transitionDuration);
    const finalPx = r.track * r.target / 100;
    ok('and the bar is at its final width within two frames', r.widthPx > 0 && Math.abs(r.widthPx - finalPx) <= 1,
       `${r.widthPx.toFixed(1)}px of ${finalPx.toFixed(1)}px`);
    await page2.close();
  }

  head('the tile carries the larger sizing this page now uses');
  {
    const r = await page.evaluate(() => {
      goStudy(); render();
      const ico = document.querySelector('.ct-ico');
      const name = document.querySelector('.ct-name');
      const bar = document.querySelector('.ct-bar');
      return {
        icoWidth: ico ? parseFloat(getComputedStyle(ico).width) : 0,
        nameSize: name ? parseFloat(getComputedStyle(name).fontSize) : 0,
        barHeight: bar ? parseFloat(getComputedStyle(bar).height) : 0,
      };
    });
    ok('the icon badge is larger than the old 38px', r.icoWidth >= 44, `${r.icoWidth}px`);
    ok('the chapter name is larger than the old 13px', r.nameSize >= 14, `${r.nameSize}px`);
    ok('the bar is materially taller than the old 4px', r.barHeight >= 7, `${r.barHeight}px`);
  }

  head('nothing about this overflows a phone-width screen');
  {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    ok('no horizontal scroll at 430px wide', !overflow);
  }

  head('an untouched chapter looks deliberately empty, not broken');
  /* A chapter at 0% used to draw the same flat grey track this app's loading
     skeletons use, so "not started yet" and "failed to load" were pixel-for-
     pixel the same thing. The zero state now dashes the track instead —
     same colour and weight, different texture — and the two must stay
     distinguishable from each other, which is what this asserts: the zero
     tracks carry a repeating gradient and the started ones still do not. */
  {
    const r = await page.evaluate(async () => {
      S.srs = {};
      /* Give exactly one chapter progress and leave the rest untouched, so a
         single render contains both states and the comparison is between two
         tiles on one screen rather than between two runs. */
      const target = POOL[0].ch;
      let n = 0;
      for (const q of POOL) {
        if (q.ch === target && n < 25) {
          S.srs[q.id] = { difficulty: 5, stability: 20, ivl: 20, reps: 3, lapses: 0, last: '2026-08-20', due: '2026-09-20' };
          n++;
        }
      }
      goStudy(); render();
      await new Promise(res => setTimeout(res, 160));
      const read = b => {
        const i = b.querySelector('i[data-w]');
        return { w: i ? +i.dataset.w : null, bg: getComputedStyle(b).backgroundImage };
      };
      const all = [...document.querySelectorAll('.ct-bar')].map(read);
      return { zero: all.filter(x => x.w === 0), started: all.filter(x => x.w > 0) };
    });
    const dashed = s => typeof s === 'string' && s.includes('repeating-linear-gradient');
    ok('the fixture really does put both states on screen at once',
       r.zero.length > 0 && r.started.length > 0, `${r.zero.length} at zero, ${r.started.length} started`);
    ok('every untouched chapter draws a dashed track',
       r.zero.length > 0 && r.zero.every(x => dashed(x.bg)), r.zero.length ? r.zero[0].bg.slice(0, 70) : 'none found');
    ok('and a chapter with real progress keeps its solid one',
       r.started.length > 0 && r.started.every(x => !dashed(x.bg)), r.started.length ? r.started[0].bg.slice(0, 40) : 'none found');
  }

  head('the Study screen\'s buttons start what they say when tapped');
  /* docs/ROADMAP.md, E2: the screen's controls name actions, and only a tap through the page shows that one reaches
     its function. The plan chips, the topic runs, the exam date and the flagged and annotated cards are tapped in
     their own suites (planscreen, topicrunscreen, examdate, flags); the rest are tapped here. Each tap starts from the
     Study screen drawn and quiet, and is held to what it starts: a screen, a chapter and a mode, and the questions in
     it, read from the page after the tap. A tap that cannot be made, or that starts nothing, is a FAIL. */
  {
    const toStudy = async () => { await page.evaluate(() => goStudy()); await onScreen(page, 'study', { marker: '#planCard' }); await quiet(page); };
    /* Six questions due yesterday and three missed, so the review and missed cards have something to start. */
    await page.evaluate(() => {
      const d = new Date(); d.setDate(d.getDate() - 1); const due = FSRS.localDateToISO(d);
      S.srs = {}; POOL.slice(0, 6).forEach(q => { S.srs[q.id] = { difficulty: 5, stability: 3, ivl: 3, reps: 1, lapses: 0, last: due, due, sv: 1 }; });
      S.missed = new Set(POOL.slice(10, 13).map(q => q.id)); save();
    });
    /* What the quiz the tap started holds: its chapter and mode, and whether every question in it is one it should be. */
    const started = () => page.evaluate(() => ({ screen: S.screen, chapter: S.chapter, mode: S.mode, n: (S.questions || []).length,
      inChapter: (S.questions || []).every(q => q.ch === S.chapter), missed: (S.questions || []).every(q => S.missed.has(q.id)),
      due: (S.questions || []).filter(q => S.srs[q.id] && S.srs[q.id].due < FSRS.localDateToISO(new Date())).length, fresh: (S.questions || []).filter(q => !S.srs[q.id]).length }));
    const tap = async (sel, nth, until) => {
      await toStudy();
      const tapped = await page.locator(sel).nth(nth).click({ timeout: 5000 }).then(() => true, () => false);
      const went = tapped && await page.waitForFunction(until, null, { timeout: 8000, polling: 40 }).then(() => true, () => false);
      const r = tapped ? await started() : 'the button could not be tapped';
      if (went && r.screen === 'quiz') { await onScreen(page, 'quiz', { marker: '.q-card' }); await quiet(page); }
      if (went && r.screen === 'home') { await onScreen(page, 'home', { marker: '.hero-h1' }); await quiet(page); }
      return { went, r, detail: JSON.stringify(r) };
    };
    const want = await page.evaluate(() => ({ ring: CHAPTERS[1], tile: CHAPTERS[2] }));
    let t = await tap('.story-rail .story', 1, `S.screen === 'quiz' && S.chapter === ${JSON.stringify(want.ring)} && S.mode === 'all'`);
    ok('a chapter\'s ring starts that chapter, every question in it from the chapter', t.went && t.r.n > 0 && t.r.inChapter, t.detail);
    t = await tap('.ch-tiles .ch-tile', 2, `S.screen === 'quiz' && S.chapter === ${JSON.stringify(want.tile)} && S.mode === 'all'`);
    ok('a chapter\'s tile starts that chapter, every question in it from the chapter', t.went && t.r.n > 0 && t.r.inChapter, t.detail);
    t = await tap('.review-card', 0, `S.screen === 'quiz' && S.chapter === null && S.mode === 'due'`);
    ok('the review card starts the review queue: the six due, and new questions to make twenty', t.went && t.r.n === 20 && t.r.due === 6 && t.r.fresh === 14, t.detail);
    t = await tap('.miss-card', 0, `S.screen === 'quiz' && S.chapter === null && S.mode === 'missed'`);
    ok('the missed card starts the missed questions, and only them', t.went && t.r.n === 3 && t.r.missed, t.detail);
    t = await tap('.all-card', 0, `S.screen === 'quiz' && S.chapter === null && S.mode === 'all' && S.questions.length === POOL.length`);
    ok('the every-question card starts the whole bank', t.went, t.detail);
    t = await tap('.study-back', 0, `S.screen === 'home'`);
    ok('the way back goes home', t.went, t.detail);
  }

  ok('no console or page errors across the run', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
