#!/usr/bin/env node
/*
 * Touch targets on the way through a question and on the bar every screen carries.
 *
 *   node tests/verify-taps.js build/synthetic/systole.html
 *
 * A thumb is about 44 px: Apple's minimum, and the size the newer controls here are held to by their own suites. Four
 * kinds of control on the oldest screens were 24 to 36:
 *   · the "How sure?" chips before an answer and the "Why did you miss it?" chips after one, which every question passes
 *     through, were 24 px tall, and are 44 now (they wrap, and have nothing to overflow);
 *   · the Back button on the Study screen (35 px) and the welcome card's "Got it" (33 px), 44 now;
 *   · the navigation's icon buttons (36 px) and its brand (42 px), which keep the size they are drawn at and take a press
 *     a few pixels outside it. They are 8 px apart, so the two slops meet in the gap and do not cross: a press near the
 *     edge of one is that one's and never its neighbour's.
 * The slop cannot be seen in a rectangle, so it is read the way a finger reads it: what the browser says is under a point.
 * Apex's panel is read the same way: its two buttons, the actions on this device, the prompts in the tray, and the fields of
 * its settings, on a phone and beside a question. Its head was too full for a phone and for a small iPad on its side, where
 * the mark was crushed to a sliver and the buttons fell to a second row, so its fit is read here too.
 * Every chip and every way back is held to it on the Rhythm Lab, Progress and the notes, and the same walk reads
 * what stands beside them: no Study Tool's line is cut short, a section's title is one size in both labs, and Sessions has
 * one filled button, the mock exam's.
 * And none of it may push a control off the phone it is on: at 375 and 320 px the chips and the two buttons lie inside the
 * screen and inside the card that holds them. A card clips what runs past it, so a row of chips made too wide is cut off and
 * the page does not scroll sideways; the chip is the witness, and the page's own width is read beside it.
 *
 * A tap also leaves something behind. On a touch screen the element that was tapped goes on matching :hover until something
 * else is tapped, so a hover style that applies where nothing can hover is left on the screen: the Flag button, tapped on and
 * then off, stayed amber with no flag set. The last section holds every :hover rule to the media query that asks for hover, as
 * the stylesheets stand, and holds the Flag button to looking as it did.
 */
'use strict';
const path = require('path');
const { launch } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted, settled, onScreen, quiet, resized, transitionDone, watchTransitions } = require('./_render.js');
const { impliesHover } = require('./_hover.js');
const { isolated } = require('./_isolate.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-taps.js <build.html>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

/* In the page: for each control a selector names, whether the browser says that control is what is under each of nine points
   across the square round its centre that reaches dx and dy from it (the corners, the edges and the middle). The slop is made
   44 px square by the stylesheet; a press is read to the half pixel, and where two buttons meet the edge of one is the edge of
   the other at that half pixel, so the points are a pixel inside the 22 the stylesheet gives each side. */
const UNDER = `(sel, dx, dy) => [...document.querySelectorAll(sel)].map(el => {
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const pts = [[0, 0], [-dx, -dy], [dx, -dy], [-dx, dy], [dx, dy], [0, -dy], [0, dy], [-dx, 0], [dx, 0]];
  const wrong = pts.filter(([x, y]) => { const u = document.elementFromPoint(cx + x, cy + y); return !(u && u.closest(sel) === el); }).length;
  return { id: el.id || el.className.split(' ')[0], w: Math.round(r.width), h: Math.round(r.height), wrong };
})`;

/* In the page: for each control a selector names, whether it lies inside the phone and inside the card that holds it (the card
   that would clip it, or the page where no card does). Half a pixel is the browser's own rounding. */
const FITS = `(sel) => [...document.querySelectorAll(sel)].map(el => {
  const r = el.getBoundingClientRect(), box = (el.closest('.reveal-card, .q-card') || document.getElementById('app')).getBoundingClientRect();
  return { chip: el.textContent.trim().slice(0, 16), left: Math.round(r.left), right: Math.round(r.right), phone: window.innerWidth,
    out: r.left < Math.max(0, box.left) - 0.5 || r.right > Math.min(window.innerWidth, box.right) + 0.5 };
})`;

(async () => {
  const browser = await launch();
  const errors = [], events = [];
  onDeath(() => ({ section, checks: passed + failed, errors, events: events.length ? events.join(', ') : 'none' }));
  const page = watch(await browser.newPage({ viewport: { width: 834, height: 1194 } }), events, 'main');
  page.on('pageerror', e => errors.push(e.message));
  await watchTransitions(page);   /* before goto: see _render.js */
  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  await booted(page);
  const under = (sel, dx, dy) => page.evaluate(`(${UNDER})(${JSON.stringify(sel)}, ${dx}, ${dy})`);
  const tall = sel => page.evaluate(sel => [...document.querySelectorAll(sel)].map(e => e.offsetHeight), sel);
  const wide = () => page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  const fits = sel => page.evaluate(`(${FITS})(${JSON.stringify(sel)})`);

  head('the bar every screen carries');
  {
    /* Measured on Study, where the bar carries search, notes and the Display panel: Echo is on the Labs page, never in the bar,
       and Apex floats in its corner, measured on Home below. */
    await page.evaluate(() => { goStudy(); render(); });
    await onScreen(page, 'study', { marker: '.ch-tile' });
    await settled(page, () => !window.__vtLive, { label: 'the view transition to Study to finish' });
    await quiet(page);
    const btns = await under('.nav .icon-btn', 21, 21), brand = await under('.nav-brand', 21, 21);
    ok('the bar has icon buttons, and a brand, to measure', btns.length === 3 && brand.length === 1, `${btns.length} buttons`);
    ok('every icon button takes a press anywhere within 21 px of its centre: corners, edges and middle', btns.every(b => b.wrong === 0), JSON.stringify(btns.filter(b => b.wrong)));
    ok('and the brand takes one anywhere within 21 px of its centre', brand.every(b => b.wrong === 0), JSON.stringify(brand));
    ok('Study retains three compact controls and the brand hit area', btns.every(b => b.w === 36 && b.h === 36) && brand[0].h === 42, JSON.stringify([btns.map(b => b.w + 'x' + b.h), brand[0].h]));
    const gap = await page.evaluate(() => { const b = [...document.querySelectorAll('.nav .icon-btn')].map(e => e.getBoundingClientRect()).sort((a, c) => a.left - c.left); return b.slice(1).map((r, i) => Math.round(r.left - b[i].right)); });
    ok('and the buttons are far enough apart that the slops meet and do not cross', gap.every(g => g >= 8), JSON.stringify(gap));
  }
  {
    await page.evaluate(() => { goHome(); render(); });
    await onScreen(page, 'home', { marker: '.hero-h1' });
    await settled(page, () => !window.__vtLive, { label: 'the view transition to Home to finish' });
    await quiet(page);
    const homeButtons=await under('.nav .icon-btn',21,21);
    ok('Home search and theme controls retain full touch targets',homeButtons.length===3&&homeButtons[0].w>=200&&homeButtons.every(b=>b.h===36&&b.wrong===0)&&homeButtons.slice(1).every(b=>b.w===36),JSON.stringify(homeButtons));
    const dashboard = await page.evaluate(() => ({
      floating: document.getElementById('aiFab').getClientRects().length,
      rail: !!document.querySelector('.home-tabs,.home-tab'),
      apex: document.querySelectorAll('#homePage0 .home-doors [data-action="openHomeApex"]').length
    }));
    ok('on Home, the shortcuts include one Apex and there is no floating duplicate or tab bar',
       dashboard.apex === 1 && !dashboard.floating && !dashboard.rail, JSON.stringify(dashboard));
    await page.evaluate(() => document.querySelector('#homePage0 .home-doors').scrollIntoView({ block: 'center' }));
    await quiet(page);
    const doors = await under('.home-door', 21, 21);
    ok('Brain, Labs and Apex each take a press anywhere within 21 px of their centre',
       doors.length === 3 && doors.every(d => d.w >= 44 && d.h >= 44 && d.wrong === 0), JSON.stringify(doors));
    const home = await page.evaluate(() => ({ bar: [...document.querySelectorAll('.nav .icon-btn')].map(b => b.getAttribute('data-action') || b.getAttribute('onclick') || b.id),
      rail: !!document.getElementById('homeEchoLink'), labs: !!document.querySelector('#homePage2 [data-action="goEcho"]') }));
    ok('and Echo is not in the bar there, only on the Labs page', !home.rail && !home.bar.some(c => /goEcho/.test(c)) && home.labs, JSON.stringify(home));
  }

  /* The welcome card is for someone who has answered nothing: the first question answered takes it away for good. Its fit on a
     phone is read before any question is. */
  head('the welcome card and the Back button, on a phone');
  for (const w of [375, 320]) {
    await resized(page, w, 800);
    await page.evaluate(() => { goHome(); render(); });
    await onScreen(page, 'home', { marker: '.hero-h1' });
    await quiet(page);
    const hello = await fits('.hello-x'), home = await wide();
    const layout = await page.evaluate(() => {
      const card = document.querySelector('#homeHello [data-action="goStudy"]')?.getBoundingClientRect();
      const art = document.querySelector('.home-door-labs .hd-art')?.getBoundingClientRect();
      const title = document.querySelector('.home-door-labs b')?.getBoundingClientRect();
      return { visible: !!card && card.top >= 0 && card.bottom <= innerHeight && card.height >= 44,
        clear: !!art && !!title && (!art.width || art.bottom <= title.top) };
    });
    ok('at ' + w + ' px the chapter action is visible and Labs clears the trace', layout.visible && layout.clear, JSON.stringify(layout));
    const brain = await page.evaluate(() => {
      const door = document.querySelector('.home-door-mastery'), text = door.querySelector('.hm-text');
      const r = door.getBoundingClientRect(), s = text.getBoundingClientRect();
      return { door: r.width, text: s.width, overflow: door.scrollWidth > door.clientWidth + 1 || text.scrollWidth > text.clientWidth + 1 };
    });
    await page.evaluate(() => { goStudy(); render(); });
    await onScreen(page, 'study', { marker: '#planCard' });
    await quiet(page);
    const back = await fits('.study-back'), backTall = await tall('.study-back'), study = await wide();
    ok(`at ${w} px the "Got it" button on home and the Back button on Study are inside the phone and the card that holds them`, hello.length === 1 && back.length >= 1 && ![...hello, ...back].some(c => c.out), JSON.stringify([hello.length, back.length, ...hello.filter(c => c.out), ...back.filter(c => c.out)]));
    /* A phone has no header capsule, so Study's own Back button is the way back here, and is measured here. */
    ok(`at ${w} px the Back button on Study is drawn and at least 44 px tall`, backTall.length >= 1 && backTall.every(h => h >= 44), JSON.stringify(backTall));
    ok(`at ${w} px, neither Home nor Study scrolls sideways and Brain shortcut text fits its button`,
       home.scroll <= home.inner && study.scroll <= study.inner && brain.text > 0 && !brain.overflow, JSON.stringify({ home, study, brain }));
  }
  await resized(page, 834, 1194);
  await page.evaluate(() => { goHome(); render(); });
  await onScreen(page, 'home', { marker: '.hero-h1' });
  await quiet(page);

  head('the welcome card, the Back button and the chips are 44 px');
  {
    const hello = await tall('.hello-x');
    ok('the welcome card\'s "Got it" is at least 44 px tall', hello.length === 1 && hello[0] >= 44, JSON.stringify(hello));
    await page.evaluate(() => goStudy());
    await onScreen(page, 'study', { marker: '#planCard' });
    /* Chapters has its own Back at this width because it has no capsule item. */
    const back = await tall('.study-back'), items = await tall('#gnav .gnav-it');
    ok('on a tablet Chapters keeps a 44 px Back beside the four 44 px capsule items',
       back.length >= 1 && back.every(h => h >= 44) && items.length === 4 && items.every(h => h >= 44), JSON.stringify({ back, items }));

    await page.evaluate(() => { startAdhocQuiz(POOL.filter(q => q.o.length >= 4 && !q.imgopt).slice(0, 3), null); });
    await onScreen(page, 'quiz', { marker: '.opt' });
    await quiet(page);
    const cf = await tall('.cf-chip');
    ok('the "How sure?" chips before an answer are at least 44 px tall', cf.length >= 3 && cf.every(h => h >= 44), JSON.stringify(cf));
    await page.evaluate(() => { const q = S.questions[S.qIdx]; selectOpt((q.ci + 1) % q.o.length); });
    await page.waitForFunction(() => document.querySelectorAll('.miss-chip').length > 0, null, { timeout: 5000 }).then(() => true, () => false);
    const miss = await tall('.miss-chip');
    ok('the "Why did you miss it?" chips after a wrong answer are at least 44 px tall', miss.length >= 3 && miss.every(h => h >= 44), JSON.stringify(miss));
  }

  head('the chips, on a phone');
  for (const w of [375, 320]) {
    await resized(page, w, 800);
    await page.evaluate(() => { startAdhocQuiz(POOL.filter(q => q.o.length >= 4 && !q.imgopt).slice(0, 3), null); });
    await onScreen(page, 'quiz', { marker: '.cf-chip' });
    await quiet(page);
    await transitionDone(page);
    const cf = await fits('.cf-chip');
    /* It was a pill 173 px wide, over the options and these chips. The place it says stays, whole and on the
       screen. Its size is the layout's, which its entrance does not scale. */
    const apex = await page.evaluate(() => {
      const fab = document.getElementById('aiFab'), n = document.getElementById('fabCount'), c = n.getBoundingClientRect();
      return { w: fab.offsetWidth, h: fab.offsetHeight, place: n.textContent, size: getComputedStyle(n).fontSize, on: c.width > 0 && c.left >= 0 && c.right <= innerWidth && c.bottom <= innerHeight, name: fab.getAttribute('aria-label') };
    });
    ok('at ' + w + ' px the Apex button on a question is a 50 px circle that still says the place',
       apex.w === 50 && apex.h === 50 && /^1 of \d+$/.test(apex.place) && apex.size === '11px' && apex.on && /^Apex 1 of /.test(apex.name), JSON.stringify(apex));
    await page.evaluate(() => { const q = S.questions[S.qIdx]; selectOpt((q.ci + 1) % q.o.length); });
    await page.waitForFunction(() => document.querySelectorAll('.miss-chip').length > 0, null, { timeout: 5000 }).then(() => true, () => false);
    await quiet(page);
    const actions = await page.evaluate(() => {
      const nav = document.querySelector('#navbar .nav'), frame = nav.getBoundingClientRect();
      const buttons = [...nav.querySelectorAll('.nav-right button')];
      const visible = buttons.filter(b => {
        const r = b.getBoundingClientRect();
        return r.left >= frame.left && r.right <= Math.min(frame.right, innerWidth) &&
          b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
      return { visible: visible.length, score: nav.querySelector('.score-pill')?.getAttribute('aria-label') };
    });
    ok('at ' + w + ' px all four quiz actions remain tappable beside the score',
       actions.visible === 4 && !!actions.score, JSON.stringify(actions));
    const miss = await fits('.miss-chip');
    /* The score's pill stays in the bar on every screen after an answer, and pushed Settings off its end on all but the quiz. */
    const bars = {};
    for (const [name, marker, go] of [['results', '.results-wrap', () => { S.qIdx = S.questions.length - 1; S.answered = true; nextQ(); }], ['stats', '.data-row', () => goStats()], ['study', '#planCard', () => goStudy()], ['refs', '.ref-card', () => goRefs()], ['sessions', '#sessionsPage', () => goSessions()], ['home', '.hero-h1', () => goHome()]]) {
      await page.evaluate(go);
      await onScreen(page, name, { marker });
      await transitionDone(page);   // its overlay covers the page, here and for the next width's first measure
      await quiet(page);
      bars[name] = await page.evaluate(() => {
        const nav = document.querySelector('#navbar .nav'), f = nav.getBoundingClientRect(), logo = nav.querySelector('.nav-logo').getBoundingClientRect();
        const b = [...nav.querySelectorAll('.nav-right button')].map(x => x.getBoundingClientRect());
        return { buttons: b.length, out: b.filter(r => r.left < f.left || r.right > Math.min(f.right, innerWidth)).length,
          logo: Math.round(logo.width) + 'x' + Math.round(logo.height), score: !!nav.querySelector('.score-pill') };
      });
    }
    const bar = Object.values(bars);
    ok('at ' + w + ' px every header button is inside the bar on the other screens too, beside the score',
       bar.length === 6 && bar.every(x => x.buttons >= 3 && x.score && x.out === 0), JSON.stringify(bars));
    ok('at ' + w + ' px the header\'s mark keeps its square', bar.every(x => x.logo === '38x38'), bar.map(x => x.logo).join(' '));
    ok(`at ${w} px the "How sure?" chips are inside the phone and the card that holds them`, cf.length >= 3 && !cf.some(c => c.out), cf.length < 3 ? `${cf.length} chips` : JSON.stringify(cf.filter(c => c.out)));
    ok(`and so are the "Why did you miss it?" chips after a wrong answer`, miss.length >= 3 && !miss.some(c => c.out), miss.length < 3 ? `${miss.length} chips` : JSON.stringify(miss.filter(c => c.out)));
  }

  head('Apex, on a phone and beside a question');
  for (const [w, h] of [[390, 844], [320, 700], [820, 1180], [1024, 768], [1180, 820]]) {
    await isolated(browser, { viewport: { width: w, height: h }, reducedMotion: 'reduce' }, async context => {
      const p = watch(await context.newPage(), events, 'apex ' + w);
      p.on('pageerror', e => errors.push(e.message));
      await watchTransitions(p);
      await p.goto(URL, { waitUntil: 'load', timeout: 200000 });
      await booted(p);
      await p.evaluate(() => { startAdhocQuiz(POOL.filter(q => !q.bad && q.img && !q.imgopt).slice(0, 20), null); });
      await onScreen(p, 'quiz', { marker: '.opt' });
      await p.evaluate(() => { AI.provider = 'gemini'; AI.gemini = Object.assign({}, AI.gemini, { key: '' }); toggleAI(); });
      await settled(p, () => !!document.querySelector('#ai .key-remember') && !!document.querySelector('#aiSession'), { label: 'Apex to open, with no key, on its setup' });
      await quiet(p);
      const at = w + ' px: ', on = (sel, dx, dy) => p.evaluate(`(${UNDER})(${JSON.stringify(sel)}, ${dx}, ${dy})`);
      const fit = await p.evaluate(() => {
        const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
        return { panel: r('#ai'), mark: r('.ai-avatar'), size: r('.ai-size'), close: r('.ai-close'), pill: r('#aiSession'), says: document.querySelector('#aiSession .sb-where').textContent,
          box: r('#aiRemember'), label: r('.key-remember'), field: r('#aiKey'), paste: r('#aiPaste'), model: r('#aiModel'),
          fonts: [...document.querySelectorAll('#ai button.src-pill')].map(b => getComputedStyle(b).fontFamily.split(',')[0]) };
      });
      const inside = x => x.l >= fit.panel.l && x.r <= fit.panel.r && x.w > 0;
      ok(at + 'Apex\'s mark keeps its square, and its two buttons are on its row, inside the panel', fit.mark.w === 30 && fit.mark.h === 30
         && [fit.size, fit.close].every(b => inside(b) && b.t < fit.mark.b && b.b > fit.mark.t), JSON.stringify({ mark: fit.mark, size: fit.size, close: fit.close }));
      ok(at + 'the session is inside the panel too, and is still named as a question', inside(fit.pill) && /^Question 1 of \d+$/.test(fit.says), JSON.stringify([fit.pill, fit.says]));
      const ctl = await on('.ai-ctl-btn', 21, 21), local = await on('#ai [data-apex-local-actions] .src-pill', 21, 21);
      ok(at + 'full screen, close and the actions on this device each take a press anywhere within 21 px of their centre', ctl.length === 2 && local.length === 4 && [...ctl, ...local].every(b => b.wrong === 0),
         JSON.stringify([...ctl, ...local]));
      ok(at + 'and those actions are in the app\'s sans, not the face of measured values', fit.fonts.length === 4 && fit.fonts.every(f => /DM Sans/.test(f)), fit.fonts.join(' '));
      ok(at + 'the box that remembers a key stands beside its words, and it, the fields and Paste are 44 px', fit.box.t >= fit.label.t && fit.box.b <= fit.label.b && fit.box.w <= 24 && fit.label.h >= 44 && fit.label.h < 60
         && [fit.field, fit.paste].every(x => x.h >= 44) && fit.model.h === 0 && fit.paste.w >= 44, JSON.stringify({ box: fit.box, label: fit.label, field: fit.field.h, paste: [fit.paste.w, fit.paste.h], model: fit.model.h }));
      /* The model is chosen once there is a key; before, its picker is not drawn (design review, December 2026). */
      const picker = await p.evaluate(() => { AI.gemini = Object.assign({}, AI.gemini, { key: 'test-key' }); aiSettings(); const m = document.querySelector('#generalSettings #aiModel'); const h = m ? Math.round(m.getBoundingClientRect().height) : -1; closeSettings(); AI.gemini = Object.assign({}, AI.gemini, { key: '' }); buildAI(); return h; });
      ok(at + 'with a key, Settings shows the model picker, 44 px', picker >= 44, String(picker));
      /* The tray, with a key so the conversation is drawn; nothing is sent. */
      await p.evaluate(() => { AI.gemini = Object.assign({}, AI.gemini, { key: 'test-key' }); apexChipsOpen = true; buildAI(); });
      await settled(p, () => !!document.querySelector('#aiChips.open') && !!document.getElementById('aiSend'), { label: 'the tray to open under the conversation' });
      await quiet(p);
      const tray = await p.evaluate(() => ({ tall: [...document.querySelectorAll('#aiChips button')].map(b => b.offsetHeight), send: Math.round(document.getElementById('aiSend').getBoundingClientRect().bottom),
        foot: Math.round(document.getElementById('ai').getBoundingClientRect().bottom), screen: innerHeight }));
      ok(at + 'every action and prompt in the open tray is at least 44 px tall', tray.tall.length >= 12 && tray.tall.every(x => x >= 44), JSON.stringify(tray.tall));
      ok(at + 'and the tray leaves Send on the screen, inside the panel', tray.send > 0 && tray.send <= Math.min(tray.foot, tray.screen), JSON.stringify({ send: tray.send, foot: tray.foot, screen: tray.screen }));
    });
  }

  head('chips, titles and the one filled button, across the Labs, Progress and the notes');
  for (const [w, h] of [[390, 844], [820, 1180]]) {
    await isolated(browser, { viewport: { width: w, height: h }, reducedMotion: 'reduce' }, async context => {
      const p = watch(await context.newPage(), events, 'labs ' + w), at = w + ' px: ';
      p.on('pageerror', e => errors.push(e.message));
      await watchTransitions(p);
      await p.goto(URL, { waitUntil: 'load', timeout: 200000 });
      await booted(p);
      /* A chip in its screen: its height and width as laid out, wherever the page has scrolled. */
      const chips = sel => p.evaluate(sel => [...document.querySelectorAll(sel)].filter(b => b.getClientRects().length).map(b => [b.textContent.trim().slice(0, 18), b.offsetWidth, b.offsetHeight]), sel);
      const short = list => list.filter(([, bw, bh]) => bw < 44 || bh < 44);
      await p.evaluate(() => goLab());
      await onScreen(p, 'lab', { marker: '.lab-chips .chip' });
      await quiet(p);
      const lab = await chips('.lab-chips .chip, .physio-chips .chip'), labTitle = await p.evaluate(() => [...document.querySelectorAll('.lab-section-heading')].map(e => getComputedStyle(e).fontSize + '/' + getComputedStyle(e).fontWeight));
      ok(at + 'every rhythm, view, speed and lesion in the Rhythm Lab is at least 44 px each way', lab.length >= 40 && short(lab).length === 0, `${lab.length} chips; ` + JSON.stringify(short(lab).slice(0, 4)));
      await p.evaluate(() => goPractice());
      await settled(p, () => !!document.querySelector('.plab-tile h2'), { label: 'the Practice Lab to draw its tiles' });
      const tiles = await p.evaluate(() => [...document.querySelectorAll('.plab-tile h2')].map(e => getComputedStyle(e).fontSize + '/' + getComputedStyle(e).fontWeight));
      ok(at + 'a section\'s title is the same size and weight in the Rhythm Lab and the Practice Lab', labTitle.length === 2 && tiles.length === 4 && new Set([...labTitle, ...tiles]).size === 1, [...new Set([...labTitle, ...tiles])].join(' '));
      await p.evaluate(() => document.querySelector('[data-act="open"][data-kind="sounds"]').click());
      await settled(p, () => !!document.querySelector('[data-act="play"]'), { label: 'a heart sound to be asked' });
      const play = await p.evaluate(() => { const b = document.querySelector('[data-act="play"]'); return [b.textContent, (b.querySelector('svg use') || { getAttribute() {} }).getAttribute('href')]; });
      ok(at + 'the sound\'s button says Play and wears the page\'s mark for it', play[0] === 'Play' && play[1] === '#i-play', JSON.stringify(play));
      await p.evaluate(() => goStats());
      await onScreen(p, 'stats', { marker: '.data-row' });
      await quiet(p);
      const data = await chips('.data-row button');
      ok(at + 'the buttons over your data are at least 44 px tall', data.length >= 4 && short(data).length === 0, JSON.stringify(data));
      await p.evaluate(() => goRefs());
      await onScreen(p, 'refs', { marker: '.ref-acts .chip' });
      await quiet(p);
      const refs = await chips('#app .chip');
      ok(at + 'and so is every chip on the notes', refs.length >= 4 && short(refs).length === 0, `${refs.length} chips; ` + JSON.stringify(short(refs).slice(0, 4)));
      await p.evaluate(() => goSessions());
      await onScreen(p, 'sessions', { marker: '#mockStart' });
      await quiet(p);
      const filled = await p.evaluate(() => [...document.querySelectorAll('#app button')].filter(b => { const c = getComputedStyle(b), q = document.createElement('i'); q.style.color = 'var(--primary)'; document.body.appendChild(q); const primary = getComputedStyle(q).color; q.remove();
        return c.backgroundColor === primary || (/gradient/.test(c.backgroundImage) && b.offsetWidth > 200); })   /* the action colour, or a wide gradient of its own */
        .map(b => b.id));
      ok(at + 'Sessions has one filled button, and it starts the mock exam', filled.join() === 'mockStart',
         (filled.join(' ') || 'none') + (await p.evaluate(() => !!document.getElementById('voiceStart')) ? ', beside the voice session\'s' : '; no voice session is offered, for this browser recognises no speech'));
      await p.evaluate(() => { goHome(); });
      await onScreen(p, 'home', { marker: '#homePage2 .lab-doors .door' });
      await p.evaluate(() => homeGo(2, false));
      await quiet(p);
      const tools = await p.evaluate(() => [...document.querySelectorAll('#homePage2 .lab-doors .door-txt i')].map(e => [e.textContent, e.scrollWidth - e.clientWidth, Math.round(e.closest('.door').getBoundingClientRect().height)]));
      ok(at + 'no Study Tool\'s second line is cut short, and no tile grew for it', tools.length === 4 && tools.every(([, over, tall]) => over <= 0 && tall <= 90), JSON.stringify(tools));
    });
  }

  head('no hover style applies where there is no hover');
  {
    /* A finger leaves :hover behind. On a touch screen the element that was tapped goes on matching :hover until something else
       is tapped, so a hover style that is not asked for only where a pointer can hover stays on the screen after the tap: the
       Flag button, tapped on and then off, stayed amber with no flag set. The stylesheets are walked as the browser holds them,
       and a :hover rule counts as asked-for only if a media query on the way down applies only where a device can hover, which
       tests/_hover.js decides (a query that merely mentions the words does not: a negation, an "or", a list with a query that
       every device satisfies). The same function reads the stylesheets as text in tests/verify-hover-pure.js. CSS reads :HOVER as
       :hover, and the engine hands the walk the selector in lower case whichever the sheet wrote (measured on Chromium and WebKit),
       so the test below is on lower case; the sheet it is tried on holds a rule written :HOVER, so that an engine that stopped
       doing so would fail that check and not let a capitalised rule through. */
    const WALK = `(() => {
      const impliesHover = ${impliesHover.toString()};
      const guarded = [], bare = []; let sheets = 0, rules = 0;
      const visit = (list, safe) => {
        for (const r of list) {
          rules++;
          if (r.selectorText && /:hover/.test(r.selectorText)) (safe ? guarded : bare).push(r.selectorText);
          if (r.cssRules && r.cssRules.length) visit(r.cssRules, safe || !!(r.media && impliesHover(r.media.mediaText)));
        }
      };
      for (const s of document.styleSheets) { let list; try { list = s.cssRules; } catch (_) { continue; } sheets++; visit(list, false); }
      return { sheets, rules, guarded, bare };
    })()`;
    /* The walk is tried on a sheet of its own first: one :hover rule that nothing guards and one that a media query does. A walk
       that finds neither, or both on the same side, measures nothing. */
    await page.evaluate(() => {
      const s = document.createElement('style'); s.id = 'hoverProbe';
      s.textContent = '.zz-bare:hover{color:red}@media (hover:hover){.zz-guarded:hover{color:red}}' +
                      '@media not (hover:hover){.zz-not:hover{color:red}}@media (hover:hover), (min-width:1px){.zz-list:hover{color:red}}' +
                      '@media (any-hover:hover){.zz-any:hover{color:red}}.zz-upper:HOVER{color:red}';
      document.head.appendChild(s);
    });
    const probe = await page.evaluate(WALK);
    await page.evaluate(() => document.getElementById('hoverProbe').remove());
    ok('the walk tells a :hover rule nothing guards from one a media query does, finds one written :HOVER, and takes none of the negation of the query, a list holding a query every device satisfies, or (any-hover: hover), which a mouse beside a touch screen satisfies, for a guard',
       ['.zz-bare:hover', '.zz-not:hover', '.zz-list:hover', '.zz-any:hover', '.zz-upper:hover'].every(s => probe.bare.includes(s)) && probe.guarded.includes('.zz-guarded:hover') && !probe.bare.includes('.zz-guarded:hover'),
       `bare ${probe.bare.length}, guarded ${probe.guarded.length}`);
    const walk = await page.evaluate(WALK);
    ok('and it reads the app\'s own stylesheets, which hold :hover rules that are guarded', walk.sheets >= 1 && walk.guarded.length > 0, `${walk.sheets} sheets, ${walk.rules} rules, ${walk.guarded.length} guarded`);
    ok('no :hover rule applies on a device that cannot hover', walk.bare.length === 0, `${walk.bare.length} bare: ${walk.bare.slice(0, 4).join(' | ')}`);

    /* And the thing it is for, on a touch screen: the Flag button tapped on and off looks as it did before the first tap. */
    const touch = await browser.newContext({ viewport: { width: 834, height: 1194 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const tp = watch(await touch.newPage(), events, 'touch');
    tp.on('pageerror', e => errors.push(e.message));
    await watchTransitions(tp);
    await tp.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await booted(tp);
    await tp.evaluate(() => { startAdhocQuiz(POOL.filter(q => q.o.length >= 4 && !q.imgopt).slice(0, 3), null); });
    await onScreen(tp, 'quiz', { marker: '.btn-flag' });
    await quiet(tp);
    const still = () => settled(tp, () => { const b = document.querySelector('.btn-flag'); return !!b && b.getAnimations().length === 0; }, { label: 'the Flag button to have no transition running' });
    const looks = () => tp.evaluate(() => { const b = document.querySelector('.btn-flag'), c = getComputedStyle(b); return { look: [c.color, c.borderTopColor, c.backgroundColor].join(' | '), on: b.classList.contains('on'), hover: b.matches(':hover') }; });
    ok('the page is one that cannot hover, as a thumb on an iPad is', await tp.evaluate(() => !matchMedia('(hover: hover)').matches && matchMedia('(pointer: coarse)').matches));
    /* The page drops a second tap that comes within 350 ms of the first on a control (its guard against a double-tap zoom, so
       that a stray second tap does not misfire), and a tap dropped is a toggle that does not toggle. The window is waited out
       before each tap: it is a precondition of tapping, not what is being measured. */
    const tappable = () => settled(tp, () => Date.now() - lastTap > 400, { label: 'the page\'s double-tap guard (350 ms) to have run out' });
    await still();
    const rest = await looks();
    await tappable();
    await tp.tap('.btn-flag');
    await settled(tp, () => document.querySelector('.btn-flag').classList.contains('on'), { label: 'the Flag button to be on' });
    await tappable();
    await tp.tap('.btn-flag');
    await settled(tp, () => !document.querySelector('.btn-flag').classList.contains('on'), { label: 'the Flag button to be off again' });
    await still();
    const after = await looks();
    ok('the Flag button was on, and is off again, and the finger that tapped it left it under :hover (so this measures what a tap leaves)', rest.on === false && after.on === false && after.hover === true, JSON.stringify({ rest: rest.on, after: after.on, hover: after.hover }));
    ok('and it looks as it did before the first tap', after.look === rest.look, `${rest.look}  →  ${after.look}`);
    await touch.close();
  }

  head('the Apex button does not stand on a list\'s numbers');
  /* It hid percentages and labels on Results, Progress and the reports (design review, December 2026). Asked of what lies on
     top at its middle, on a phone and an iPad each way up. */
  for (const [name, width, height] of [['a phone', 390, 844], ['an iPad upright', 834, 1194], ['an iPad on its side', 1180, 820]]) {
    await isolated(browser, { viewport: { width, height } }, async context => {
      const p = watch(await context.newPage(), events, name); p.on('pageerror', e => errors.push(e.message));
      await watchTransitions(p);
      await p.goto(URL, { waitUntil: 'load', timeout: 200000 }); await booted(p);
      await p.evaluate(() => { S.srs = {}; POOL.slice(0, 40).forEach((q, i) => { S.srs[q.id] = FSRS.update(null, 3, addDays(todayISO(), -1 - i % 9)); }); goHome(); toggleAI(); });
      /* Apex opened and closed first: the button comes back by an animation, whose end, once kept, held it over a plain opacity. */
      await settled(p, () => document.getElementById('shell').classList.contains('ai-open'), { label: 'Apex to open' });
      if (width >= 1024) { await p.evaluate(() => { homePage = 2; render(); }); await onScreen(p, 'home', { marker: '#homePage2 .lab-card' }); await transitionDone(p); await quiet(p);
        const tight = await p.evaluate(() => [...document.querySelectorAll('#homePage2 .lab-card, #homePage2 .lab-doors .door')].filter(el => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().width < 160).length);
        ok(name + ': with Apex beside it, no lab or tool on Labs is squeezed past its words', tight === 0, String(tight)); }
      await p.evaluate(() => { toggleAI(); goStats(); });
      await onScreen(p, 'stats', { marker: '.retention-num' }); await quiet(p); await transitionDone(p);
      const at = () => p.evaluate(() => { const f = document.getElementById('aiFab'), r = f.getBoundingClientRect(), u = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { drawn: r.width > 0 && +getComputedStyle(f).opacity > 0.05, top: !!u && f.contains(u) }; });
      /* The scroll event itself is waited for: WebKit sends it later than a short sleep allowed, and each reading was the step before. */
      const roll = by => p.evaluate(by => new Promise(res => { const a = document.getElementById('app'), t = /auto|scroll/.test(getComputedStyle(a).overflowY) ? a : document.scrollingElement;
        const done = () => { document.removeEventListener('scroll', done, true); requestAnimationFrame(() => res(true)); };
        document.addEventListener('scroll', done, true); setTimeout(() => res(false), 3000); t.scrollBy({ top: by, behavior: 'instant' }); }), by);
      await settled(p, () => document.getElementById('aiFab').getAnimations().every(a => a.playState === 'finished'), { label: 'the Apex button to have come back' });
      const first = await at(); await roll(300); const down = await at(); await roll(-60); const up = await at();
      ok(name + ': on Progress it is there at the top, aside once scrolled down, and back on a scroll up', first.top && first.drawn && !down.top && !down.drawn && up.top && up.drawn, JSON.stringify([first, down, up]));
      await roll(200); await p.evaluate(() => document.getElementById('aiFab').focus());
      ok(name + ': and there for the keyboard, wherever the list is', (await at()).top);
      // A miss can append a retry, so the third card need not be the last.
      // Reach Results from the actual end of the deck on either bank.
      await p.evaluate(() => {
        startAdhocQuiz(POOL.slice(0, 3), null);
        selectOpt(0);
        S.qIdx = S.questions.length - 1;
        restoreQuizState();
        nextQ();
      });
      await onScreen(p, 'results', { marker: '.results-btns' }); await quiet(p); await transitionDone(p);
      ok(name + ': on Results it is not drawn, and Apex is a button of the screen\'s own', !(await at()).drawn);
    });
  }

  head('nothing throws');
  ok('no page errors across the run', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
