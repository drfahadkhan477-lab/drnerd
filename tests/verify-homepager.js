#!/usr/bin/env node
/*
 * The home screen as three pages: Home, Brain and Labs, side by side; one page to the reader, its doors the way between.
 *
 *   node tests/verify-homepager.js build/synthetic/systole.html
 *
 * The claims: Home holds the hero and the pearl, and ends with a door to Brain and one to Labs (the owner's choice,
 * November 2026: no tab bar, no sideways swipe); Brain holds the gauge, a row per chapter and the brain, which is live
 * while it shows, turns, and runs at Systole's own rates; Labs holds the Rhythm Lab, Echo and the Practice Lab, and under
 * them the study doors; each of the two begins with the way Home. A sideways swipe leaves Home where it is; a door glides
 * to its page, lands on it and takes the keyboard to the way Home, which goes back to the door it came by; the pages that
 * are off the screen are inert, so Tab never walks into them; the page that was showing is the one that shows on the way back
 * from a lab; the screen is one screen tall, in landscape and in portrait; the chapter bars fill when Brain is first
 * seen; turning the iPad keeps the page; and Home has no session strip, what is due being reviewed from Brain.
 */
'use strict';
const path = require('path');
const { launch, isEngineNoise } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted, quiet, settled, watchTransitions, onScreen } = require('./_render.js');
const { isolated } = require('./_isolate.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-homepager.js <build.html>'); process.exit(1); }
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
  onDeath(() => ({ section, checks: passed + failed, errors, events: events.length ? events.join(', ') : 'none' }));
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' });
  const page = watch(await ctx.newPage(), events, '1180px');
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !isEngineNoise(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.dismiss());
  await watchTransitions(page);
  const {watchLevels, checkLevels} = require('./_medical-heart');
  const levels = await watchLevels(page);
  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  await booted(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  /* A precondition, never the claim: the screen change has finished, and the pager is still (no glide, no scroll). */
  const still = async (label) => {
    // Long renderer probes can cross the idle threshold; wake through real input before navigating.
    await page.keyboard.press('Shift');
    await settled(page, () => !window.__vtLive && !!document.getElementById('homePager'), { label: label + ': the home screen' });
    try{
      await settled(page, () => { const p = document.getElementById('homePager'); const w = p.clientWidth;
        return !homeTween && Math.abs(p.scrollLeft / w - Math.round(p.scrollLeft / w)) < 0.01; }, { timeout: 8000, label: label + ': the pager to come to rest on a page' });
    }catch(err){
      const geometry=await page.evaluate(()=>{const p=document.getElementById('homePager');return {page:homePage,tween:homeTween,width:p.clientWidth,left:p.scrollLeft,scrollWidth:p.scrollWidth,snap:getComputedStyle(p).scrollSnapType,focus:document.activeElement?.id,panels:[...p.children].map(e=>({width:e.getBoundingClientRect().width,scroll:e.scrollWidth}))};});
      throw new Error(err.message+'; pager geometry '+JSON.stringify(geometry));
    }
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  };
  const state = () => page.evaluate(() => {
    const p = document.getElementById('homePager'), w = p.clientWidth;
    /* No tab is selected any more (no tab bar): the page in use is the one that is not inert. */
    const sel = [0, 1, 2].filter(i => !document.getElementById('homePage' + i).inert);
    return { f: p.scrollLeft / w, sel, homePage, inert: [0, 1, 2].map(i => !!document.getElementById('homePage' + i).inert),
      hidden: [0, 1, 2].map(i => document.getElementById('homePage' + i).getAttribute('aria-hidden') === 'true') };
  });
  await page.evaluate(() => { homePage = 0; S.screen = 'home'; render(); });
  await still('first render');
  head('Home opens on the pearl and live heart');
  if (await page.evaluate(() => !!window.HERO_MEDICAL_ASSET)) {
    const panel = page.locator('#heroMedicalHeart.is-ready');
    const loaded = await panel.waitFor({ timeout: 60000 }).then(() => true, () => false);
    const motion = loaded && await page.waitForFunction(() => {
      const model = document.querySelector('.hero-medical-model');
      const canvas = document.querySelector('.hero-medical-view canvas[aria-hidden="true"]');
      return +model.style.getPropertyValue('--heart-pump') > .3 &&
        canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
          .some((value, index) => index % 4 === 3 && value > 10);
    }, null, { timeout: 6000 }).then(() => true, () => false);
    ok('the packaged mechanical heart loads and pumps with visible steam', loaded && motion);
    if (loaded) {
      /* docs/DESIGN-PLAN.md, A1: on a phone the heart sat over "Good morning" (2,184 px² of its box at 390 wide). Measured
         against the heart as drawn (the model's projected box, MedicalHeart.silhouette()), not its canvas, which is wider. */
      /* Each of the day's greetings, drawn by the page with its clock set to that hour (as the sweep for the narrow hero
         does, below), since the longest, before 5 a.m., is the one that reaches furthest. */
      const crossing = () => page.evaluate(async () => {
        const over = [], was = HOME_ENV.hour; let heart = null, hours = 0;
        try {
          for (const hour of [0, 5, 12, 17, 22]) {
            HOME_ENV.hour = () => hour; renderNow(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            const s = MedicalHeart.silhouette(); if (!s) return null;
            heart = [s.left, s.top, s.right, s.bottom].map(Math.round); hours++;
            for (const el of document.querySelectorAll('#homePage0 .hero-live .hero-greet, #homePage0 .hero-live .hero-h1, #homePage0 .hero-live .hero-line, #homePage0 .hero-live .hero-rhythm-label')) {
              const range = document.createRange(); range.selectNodeContents(el);
              for (const r of range.getClientRects()) {
                const w = Math.min(r.right, s.right) - Math.max(r.left, s.left), h = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top);
                if (w > 0.5 && h > 0.5) over.push(hour + 'h ' + el.className.split(' ')[0] + ' ' + Math.round(w * h) + 'px²');
              }
            }
          }
        } finally { HOME_ENV.hour = was; renderNow(); }
        return { over, heart, hours };
      });
      for (const width of [360, 390, 430]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(() => homeGo(0, false)); await still('Home on a phone');
        /* A precondition: the viewer has drawn at this size, so the box is this size's. */
        await settled(page, w => { const s = MedicalHeart.silhouette(); return !!s && s.right <= w + 1 && s.right - s.left > 40; }, { arg: width, label: 'the heart to be drawn at ' + width + 'px' });
        const c = await crossing();
        ok(`${width}px: no word of any of the day's greetings sits under the heart`, !!c && c.hours === 5 && c.over.length === 0, JSON.stringify(c));
      }
      /* C3 (docs/DESIGN-PLAN.md): on an iPad on its side the heart was capped by a narrow column, 17% of the hero card. It
         now fills at least a quarter of the card's area, as drawn, inside the card and clear of every greeting. */
      for (const [width, height] of [[1024, 768], [1180, 820], [1366, 1024]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => homeGo(0, false)); await still('Home on its side');
        await settled(page, () => { const s = MedicalHeart.silhouette(), h = document.querySelector('#homePage0 .hero-live').getBoundingClientRect();
          return !!s && s.right <= h.right + 1 && s.right - s.left > 40; }, { label: 'the heart to be drawn at ' + width + 'px' });
        const c = await crossing();
        const fit = await page.evaluate(() => { const s = MedicalHeart.silhouette(), h = document.querySelector('#homePage0 .hero-live').getBoundingClientRect();
          return { share: +(((s.right - s.left) * (s.bottom - s.top)) / (h.width * h.height)).toFixed(3),
            inside: s.left >= h.left - 1 && s.right <= h.right + 1 && s.top >= h.top - 1 && s.bottom <= h.bottom + 1 }; });
        ok(`${width}×${height}: the heart fills a quarter of the hero or more, inside it, under no word of any greeting`,
           !!c && c.hours === 5 && c.over.length === 0 && fit.share >= 0.25 && fit.inside, JSON.stringify({ ...fit, over: c && c.over }));
      }
      await page.setViewportSize({ width: 1180, height: 820 });
      await page.evaluate(() => homeGo(0, false)); await still('Home after the phones');

      /* A2: the pearl's chapter label lost the left edge of its first letter on every line, under the overflow:hidden it kept
         from its one-line form. Drawn with and without that clip, a whole label is the same pixels. */
      const cap = page.locator('#homePage0 .pearl-cap');
      if (await cap.count()) {
        const b = await cap.boundingBox();
        const clip = { x: Math.max(0, b.x - 4), y: b.y - 2, width: b.width + 8, height: b.height + 4 };
        const asIs = await page.screenshot({ clip, animations: 'disabled' });
        const freed = await page.evaluate(() => { const s = document.createElement('style'); s.id = 'capFree';
          s.textContent = '#homePage0 .pearl-cap{overflow:visible!important}'; document.head.appendChild(s); return getComputedStyle(document.querySelector('#homePage0 .pearl-cap')).whiteSpace; });
        const whole = await page.screenshot({ clip, animations: 'disabled' });
        await page.evaluate(() => document.getElementById('capFree').remove());
        ok('the pearl\'s chapter label draws whole: the same pixels with and without its clip', freed === 'normal' && asIs.equals(whole), 'white-space ' + freed);
      }

      /* A3: the hero's tint was painted from the card's top-right corner, where on an iPad on its side there is no heart: on a
         light card a dark accent read as a smudge. On a light theme the corner is the card's own colour; on a dark one the
         tint is centred on the heart. */
      const mean = async clip => page.evaluate(async png => {
        const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data; let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
        return [r / n, g / n, b / n].map(Math.round);
      }, (await page.screenshot({ clip, animations: 'disabled' })).toString('base64'));
      const glow = async theme => {
        await page.evaluate(t => setTheme(t), theme);
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const h = await page.locator('#homePage0 .hero-live').boundingBox();
        /* The corner as drawn, and the same corner with the tint layer taken away: no tint there is the same pixels. */
        const clip = { x: h.x + h.width - 30, y: h.y + 34, width: 14, height: 14 };
        const corner = await mean(clip);
        await page.evaluate(() => { const s = document.createElement('style'); s.id = 'tintOff';
          s.textContent = '#homePage0 .hero-live::before{display:none!important}'; document.head.appendChild(s); });
        const bare = await mean(clip);
        await page.evaluate(() => document.getElementById('tintOff').remove());
        const centred = await page.evaluate(() => {
          const hero = document.querySelector('#homePage0 .hero-live'), hr = hero.getBoundingClientRect(), s = MedicalHeart.silhouette();
          const cx = parseFloat(hero.style.getPropertyValue('--heart-cx')), cy = parseFloat(hero.style.getPropertyValue('--heart-cy'));
          const gx = hr.left + hr.width * cx / 100, gy = hr.top + hr.height * cy / 100;
          return !!s && gx >= s.left && gx <= s.right && gy >= s.top && gy <= s.bottom;
        });
        return { corner, bare, diff: Math.max(...corner.map((v, i) => Math.abs(v - bare[i]))), centred };
      };
      const was = await page.evaluate(() => themeDef().id);
      const day = await glow('daylight');
      ok('Daylight: no tint in the hero\'s top-right corner: the same pixels with and without the tint layer', day.diff <= 2, JSON.stringify(day));
      const night = await glow('midnight');
      ok('Midnight: the hero\'s tint is centred on the heart, and none of it reaches the top-right corner', night.centred && night.diff <= 2, JSON.stringify(night));
      await page.evaluate(t => setTheme(t), was);

      /* C2 (docs/DESIGN-PLAN.md): the theme lights the heart. Its viewer draws once per size; a theme with another light
         draws it once more, and nothing else does. Counted at the model's own context. */
      const draws = async change => page.evaluate(async t => {
        const gl = document.querySelector('.hero-medical-model').getContext('webgl2');
        const de = gl.drawElements, da = gl.drawArrays; let n = 0;
        gl.drawElements = function (...a) { n++; return de.apply(this, a); }; gl.drawArrays = function (...a) { n++; return da.apply(this, a); };
        try {
          if (t) setTheme(t);
          for (let i = 0; i < 30; i++) await new Promise(r => requestAnimationFrame(r));
          return n;
        } finally { delete gl.drawElements; delete gl.drawArrays; }
      }, change);
      await page.evaluate(() => setTheme('midnight'));
      /* One draw is one frame of the model: a call for each of its parts (H3: the body, the gear and the needle), as the
         viewer counted its own last frame. */
      const frame = await page.evaluate(() => MedicalHeart.model()?.calls);
      const idle = await draws(null), relit = await draws('nocturne'), same = await draws(null);
      ok('a theme change lights the heart again with one draw, and thirty frames without one draw nothing',
         frame >= 1 && frame <= 4 && idle === 0 && relit === frame && same === 0, JSON.stringify({ frame, idle, relit, same }));
      /* And the light is the theme's: with the page's own grounds blacked out and motion still, the heart drawn in
         Nocturne is not the heart drawn in Midnight, and Midnight again is the same pixels as before. */
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(() => { const s = document.createElement('style'); s.id = 'stageOff';
        s.textContent = '#homePage0 .hero-live{background:#000!important;box-shadow:none!important}#homePage0 .hero-live::before,#homePage0 .hero-live::after,.hero-medical-view::before{display:none!important}';
        document.head.appendChild(s); });
      const heartShot = async t => { await page.evaluate(t => setTheme(t), t);
        for (let i = 0; i < 3; i++) await page.evaluate(() => new Promise(r => requestAnimationFrame(r)));
        const b = await page.locator('.hero-medical-model').boundingBox(); return page.screenshot({ clip: b, animations: 'disabled' }); };
      const m1 = await heartShot('midnight'), noc = await heartShot('nocturne'), m2 = await heartShot('midnight');
      await page.evaluate(() => document.getElementById('stageOff').remove());
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      ok('the heart is lit in the theme\'s own light: Nocturne draws it otherwise than Midnight, and Midnight again as before',
         !noc.equals(m1) && m2.equals(m1), JSON.stringify({ nocturneDiffers: !noc.equals(m1), midnightAgain: m2.equals(m1) }));
      /* The steam's ink: grey on Daylight's card, where white steam vanished, pale on Midnight's. Read from the steam's own
         canvas while it puffs, weighted by how opaque each pixel is. */
      const steam = async t => { await page.evaluate(t => { setTheme(t); heroMon.setRhythm('sinus'); }, t);
        return page.waitForFunction(() => {
          const c = document.querySelector('.hero-medical-view canvas[aria-hidden="true"]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let w = 0, l = 0;
          for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 20) { w += d[i + 3]; l += d[i + 3] * (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]); }
          return w > 2000 ? Math.round(l / w) : false;
        }, null, { timeout: 8000 }).then(h => h.jsonValue(), () => null); };
      const greyDay = await steam('daylight'), paleNight = await steam('midnight');
      ok('the steam is a grey ink on a light card and a pale one on a dark card', greyDay !== null && paleNight !== null && greyDay < 160 && paleNight > 200, JSON.stringify({ daylight: greyDay, midnight: paleNight }));
      /* B3 (docs/DESIGN-PLAN.md): the gauge's needle, drawn on a canvas of its own over the painted dial, turns with the
         ventricle's pressure. At the hero's size the needle is a few pixels, too few to read an angle from, so the two
         halves are read apart: pixels of the needle's colour (--gauge-needle) are on the gauge's canvas in most frames,
         and the angle the drawing used, which MedicalHeart.gauge() reports, swings more than 60 degrees over a second of
         sinus beats (a needle that does not turn reports one angle). */
      await page.evaluate(() => heroMon.setRhythm('sinus'));
      const gauge = await page.evaluate(async () => {
        const c = document.querySelector('.hero-medical-gauge'), g = c.getContext('2d'), st = getComputedStyle(document.querySelector('.hero-medical-model'));
        const t = document.createElement('canvas').getContext('2d'); t.fillStyle = st.getPropertyValue('--gauge-needle').trim(); t.fillRect(0, 0, 1, 1);
        const [nr, ng, nb] = t.getImageData(0, 0, 1, 1).data, degs = []; let inked = 0;
        // A precondition: the beats are under way, so the needle has left its rest before the first R wave.
        await new Promise(r => setTimeout(r, 1500));
        for (let f = 0; f < 40; f++) {
          await new Promise(r => requestAnimationFrame(r));
          const d = g.getImageData(0, 0, c.width, c.height).data;
          for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.abs(d[i] - nr) < 24 && Math.abs(d[i + 1] - ng) < 24 && Math.abs(d[i + 2] - nb) < 24) { inked++; break; }
          const s = MedicalHeart.gauge(); if (s && s.drawn && Number.isFinite(s.deg)) degs.push(s.deg);
        }
        return { inked, frames: degs.length, swing: degs.length ? +(Math.max(...degs) - Math.min(...degs)).toFixed(1) : 0 };
      });
      ok('the gauge\'s needle is drawn on the dial and turns with the pressure', gauge.inked >= 30 && gauge.frames >= 30 && gauge.swing > 60, JSON.stringify(gauge));
      /* B2 (docs/DESIGN-PLAN.md): the steam is the stroke volume, so a rhythm that ejects nothing makes none. In VF, after
         the last sinus puff has risen away, the heart is still and the steam canvas empty for two seconds. */
      /* A precondition: Home's rhythm rotation is held for the check, or it moves on to a beating rhythm mid-window (it did,
         in WebKit, at 1.8 s), and every frame counted is a frame of the rhythm under test. B4: PEA, whose R waves still come,
         ejects nothing either, nor does asystole: in each the heart is still and no steam leaves. */
      await page.evaluate(() => { clearInterval(heroRotateTimer); heroRotateTimer = -1; });
      for (const kind of ['vfib', 'asystole', 'pea']) {
        await page.evaluate(k => heroMon.setRhythm(k), kind);
        const out = await page.evaluate(async k => {
          const c = document.querySelector('.hero-medical-view canvas[aria-hidden="true"]'), m = document.querySelector('.hero-medical-model');
          await new Promise(r => setTimeout(r, 1200));
          let ink = 0, pump = 0, frames = 0, other = 0;
          /* Two seconds and twenty frames, whichever ends later: software WebKit on a loaded machine drew ten frames in
             two seconds, and a window counted by the clock alone is as long as the machine is fast. */
          const end = performance.now() + 2000;
          while (performance.now() < end || frames < 20) {
            await new Promise(r => requestAnimationFrame(r)); frames++;
            if ((typeof heroMon.o.kind === 'function' ? heroMon.o.kind() : heroMon.o.kind) !== k) other++;
            const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            for (let i = 3; i < d.length; i += 4) if (d[i] > 10) ink++;
            pump = Math.max(pump, +m.style.getPropertyValue('--heart-pump') || 0);
          }
          return { ink, pump, frames, other };
        }, kind);
        ok(`in ${kind === 'vfib' ? 'VF' : kind === 'pea' ? 'PEA' : 'asystole'} the heart ejects nothing: no beat and no steam for two seconds`,
           out.frames >= 20 && out.other === 0 && out.ink === 0 && out.pump === 0, JSON.stringify(out));
      }
      await page.evaluate(() => { heroRotateTimer = null; heroMon.setRhythm('sinus'); syncHomeMotion(); });
      await page.evaluate(t => setTheme(t), was);
    }
    /* Inspect the engine (docs/DESIGN-PLAN.md, B5), opened from Settings' Home heart: the heart's tap pauses it, so its
       menu is not reachable over the mechanical heart. The inspector reports its draws, where each part stands and
       which card is open (MedicalHeart.inspected); every claim below is read from the page as well where it can be. */
    /* H4 (docs/DESIGN-PLAN.md): Settings' "Beating, live 3D" draws the model while it moves, at most 30 times a second,
       with the needle (a part of the model since H3) at the pressure and the gear a tooth on with each R wave; the 2D
       gauge steps aside. Frames are the viewer's own count (MedicalHeart.model().frames): a frame not drawn is not counted.
       Where software GL draws the page under 30 frames a second, the bound below cannot fail: the throttle itself is held
       in verify-heroheart-pure (liveDue, at 60 and 120 Hz).
       Two seconds and twenty animation frames, whichever ends later, as above. */
    if (loaded) {
      head('the live heart (H4)');
      // A precondition, as for B4 above: Home's rhythm rotation is held, so each window is the rhythm under test.
      await page.evaluate(() => { clearInterval(heroRotateTimer); heroRotateTimer = -1; });
      const liveWindow = rhythm => page.evaluate(async k => {
        if (k) heroMon.setRhythm(k);
        await new Promise(r => setTimeout(r, 1500));
        const m0 = MedicalHeart.model(), t0 = performance.now(), degs = [], gears = new Set(); let frames = 0, inked = 0;
        const end = t0 + 2000;
        while (performance.now() < end || frames < 20) {
          await new Promise(r => requestAnimationFrame(r)); frames++;
          const m = MedicalHeart.model(); degs.push(m.needle); gears.add(m.gear.toFixed(3));
          if (MedicalHeart.gauge().drawn) inked++;
        }
        const m1 = MedicalHeart.model(), secs = (performance.now() - t0) / 1000;
        return { drawn: m1.frames - m0.frames, perSecond: +((m1.frames - m0.frames) / secs).toFixed(1), swing: +(Math.max(...degs) - Math.min(...degs)).toFixed(1),
          gears: gears.size, inked, needle: m1.needle };
      }, rhythm);
      const before = await page.evaluate(() => ({ live: MedicalHeart.live(), frames: MedicalHeart.model().frames }));
      await page.evaluate(() => setHeartMotion('live'));
      const sinus = await liveWindow('sinus');
      ok('live 3D: the model is drawn while it beats, at most 30 times a second, and the 2D gauge steps aside',
         before.live === false && sinus.drawn >= 5 && sinus.perSecond <= 30.5 && sinus.inked === 0, JSON.stringify({ before, sinus }));
      ok('live 3D: the model\'s own needle turns with the pressure, and its gear turns with the beats',
         sinus.swing > 60 && sinus.gears > 5, JSON.stringify(sinus));
      const pea = await liveWindow('pea'), asys = await liveWindow('asystole');
      ok('live 3D: in PEA the gear still turns and the needle rests; in asystole nothing moves, so nothing is drawn',
         pea.gears > 5 && pea.swing < 1 && asys.drawn === 0 && asys.gears === 1, JSON.stringify({ pea, asys }));
      await page.evaluate(() => setHeartMotion('on'));
      const after = await liveWindow('sinus');
      ok('Beating again: the model is not drawn per frame, its needle rests at 0 mmHg, and the 2D gauge draws',
         after.drawn === 0 && after.needle === -120 && after.inked >= 20 && (await page.evaluate(() => MedicalHeart.live())) === false, JSON.stringify(after));
      await page.evaluate(() => { heroRotateTimer = null; heroMon.setRhythm('sinus'); syncHomeMotion(); });
    }
    if (loaded) {
      head('Inspect the engine');
      const insp = () => page.evaluate(() => MedicalHeart.inspected());
      await page.evaluate(() => openSettings());
      const beforeInspect = await levels();
      await page.locator('#generalSettings [data-action="inspectEngine"]').click();
      await page.waitForFunction(() => { const s = MedicalHeart.inspected(); return s && (s.ready || s.failed); }, null, { timeout: 60000 }).catch(() => {});
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      checkLevels(ok, beforeInspect, await levels());
      const opened = await page.evaluate(() => {
        const box = document.getElementById('inspectEngine'), s = MedicalHeart.inspected(), c = box && box.querySelector('.inspect-model').getBoundingClientRect();
        const spots = box ? [...box.querySelectorAll('.inspect-spot')].map(b => { const r = b.getBoundingClientRect(), p = s.parts && s.parts[b.dataset.spot];
          return { k: b.dataset.spot, shown: !b.hidden && r.width >= 44 && r.height >= 44, off: p ? Math.hypot(r.left + r.width / 2 - (c.left + p.x * c.width), r.top + r.height / 2 - (c.top + p.y * c.height)) : 99 }; }) : [];
        return { box: !!box, settings: !!document.getElementById('generalSettings'), full: !!c && c.width === innerWidth && c.height === innerHeight,
          ready: s && s.ready, draws: s && s.draws, spots, focus: document.activeElement && document.activeElement.className };
      });
      ok('Settings\' Inspect the engine opens the heart on the whole screen, Settings closed, drawn once',
         opened.box && !opened.settings && opened.full && opened.ready === true && opened.draws === 1, JSON.stringify(opened));
      ok('the gauge, the exhaust, the gears and the pipes each have a hotspot a finger can take, on its part',
         opened.spots.length === 4 && opened.spots.every(p => p.shown && p.off <= 1.5), JSON.stringify(opened.spots));
      // H3: the GLB's gear and needle are pivots the viewer found, and the frame drew the model in four calls at most.
      const model = (await insp()).model;
      ok('the model carries its gear and needle as parts, and its frame took four draw calls at most',
         !!model && JSON.stringify(model.names) === '["Gear","Needle"]' && model.calls >= 1 && model.calls <= 4, JSON.stringify(model));
      await page.waitForTimeout(1200);
      const idle = await insp();
      ok('left alone it draws nothing more: no frame loop', idle && idle.draws === opened.draws, `${opened.draws} → ${idle && idle.draws}`);
      const c = await page.locator('.inspect-model').boundingBox();
      await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(c.x + c.width / 2 + i * 16, c.y + c.height / 2);
      await page.mouse.up();
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const dragged = await insp();
      await page.waitForTimeout(1200);
      const still2 = await insp();
      ok('a drag turns it, a draw for each frame the finger moved in and none after',
         dragged.at.yaw > 1.5 && dragged.draws > idle.draws && dragged.draws <= idle.draws + 12 && still2.draws === dragged.draws,
         JSON.stringify({ yaw: dragged.at.yaw, draws: [idle.draws, dragged.draws, still2.draws] }));
      /* Half a turn from the start the gauge faces away and its hotspot goes: the drag turned it 1.92 radians, and five
         presses of the right arrow, a quarter radian each, bring it to 3.17. */
      await page.locator('#inspectEngine .inspect-x').focus();
      for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const away = await page.evaluate(() => ({ s: MedicalHeart.inspected(), shown: !document.querySelector('#inspectEngine [data-spot="gauge"]').hidden }));
      ok('turned half round, the gauge faces away and its hotspot is gone',
         Math.abs(away.s.at.yaw - Math.PI) < .1 && away.s.parts.gauge.front === false && away.shown === false, JSON.stringify({ yaw: away.s.at.yaw, gauge: away.s.parts.gauge, shown: away.shown }));
      const z0 = away.s.at.zoom;
      await page.keyboard.press('+'); await page.keyboard.press('+');
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const zoomed = await insp();
      ok('+ draws it nearer, no nearer than two and a half', zoomed.at.zoom > z0 && zoomed.at.zoom <= 2.5 && zoomed.draws > away.s.draws, JSON.stringify({ from: z0, to: zoomed.at.zoom }));
      /* The exhaust's card, and its Lab: the Rhythm Lab on the pressure–volume loop, the inspector gone with its context. */
      const view0 = await page.evaluate(() => physioView);
      for (let i = 0; i < 13; i++) await page.keyboard.press('ArrowLeft');
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.locator('#inspectEngine [data-spot="exhaust"]').click();
      const card = await page.evaluate(() => ({ open: MedicalHeart.inspected().open, h: document.querySelector('#inspectCard .inspect-h').textContent,
        shown: !document.getElementById('inspectCard').hidden, exp: document.querySelector('[data-spot="exhaust"]').getAttribute('aria-expanded') }));
      ok('the exhaust\'s hotspot opens its card, stroke volume, and says it is open', card.open === 'exhaust' && card.shown && /exhaust/i.test(card.h) && card.exp === 'true', JSON.stringify(card));
      await page.locator('#inspectCard .inspect-go').click();
      await settled(page, () => !window.__vtLive && S.screen === 'lab', { label: 'the Rhythm Lab from the exhaust' }).catch(() => {});
      const went = await page.evaluate(() => ({ screen: S.screen, view: physioView, gone: !document.getElementById('inspectEngine') && MedicalHeart.inspected() === null }));
      ok('its Lab is the Rhythm Lab on the pressure–volume loop, and the inspector is gone', went.screen === 'lab' && went.view === 'pv' && went.gone, JSON.stringify(went));
      await page.evaluate(v => { LAB.view = v; homePage = 0; S.screen = 'home'; render(); }, view0);
      await still('Home after the Rhythm Lab');
      /* Escape closes it, and gives the keyboard back to the heart's pause button it was opened over. */
      await page.evaluate(() => { openSettings(); });
      await page.locator('#generalSettings [data-action="inspectEngine"]').click();
      await page.waitForFunction(() => { const s = MedicalHeart.inspected(); return s && (s.ready || s.failed); }, null, { timeout: 60000 }).catch(() => {});
      await page.keyboard.press('Escape');
      const shut = await page.evaluate(() => ({ gone: !document.getElementById('inspectEngine') && MedicalHeart.inspected() === null, focus: document.activeElement && document.activeElement.id }));
      ok('Escape closes it and gives the keyboard back to the heart', shut.gone && shut.focus === 'medicalPause', JSON.stringify(shut));
    }
    // The model is chosen in Settings now (Home heart); the anatomical heart is what the rest of this suite measures.
    if (loaded) await page.evaluate(() => setHeartModel('anatomical'));
  }


  await require('./_atlas-landing')(page,ok,settled);
  await still('after Home study actions');

  head('three pages, each with its own things');
  const parts = await page.evaluate(() => {
    const p = i => document.getElementById('homePage' + i);
    return {
      pages: document.querySelectorAll('#homePager > .home-page').length,
      tabs: document.querySelectorAll('.home-tabs, [role="tab"]').length,
      homeDoors: [...p(0).querySelectorAll('.home-door b')].map(b => b.textContent), backs: [1, 2].map(i => !!p(i).querySelector('.home-back')),
      home: { hero: !!p(0).querySelector('.hero-live'), pearl: !!p(0).querySelector('#pearlCard'), prog: !!document.getElementById('homeProgress'),
        doors: p(0).querySelectorAll('.door').length },
      brain: { gauge: !!p(1).querySelector('.brain-gauge'), rows: p(1).querySelectorAll('.brain-ch').length, chapters: CHAPTERS.length,
        doors: p(1).querySelectorAll('.door').length, progress: !!p(1).querySelector('#brainProgress .data-row') },
      labs: [...p(2).querySelectorAll('.lab-card')].map(c => c.getAttribute('data-action')),
      labDoors: [...p(2).querySelectorAll('.door b')].map(b => b.textContent),
      after: (() => { const c = p(2).querySelectorAll('.lab-card'), d = p(2).querySelector('.door'); return !!(c.length && d && (c[c.length - 1].compareDocumentPosition(d) & 4)); })(),
    };
  });
  ok('there are three pages and no tab strip over the pager (the header\'s capsule has no tabs): Home ends with Brain, Labs and Apex shortcuts, and Brain and Labs have a way Home',
     parts.pages === 3 && parts.tabs === 0 && parts.homeDoors.join('|') === 'Brain|Labs|Apex' && parts.backs.join() === 'true,true', JSON.stringify({ pages: parts.pages, tabs: parts.tabs, doors: parts.homeDoors, backs: parts.backs }));
  ok('Home holds the hero and the pearl, no progress bar and none of the study doors', parts.home.hero && parts.home.pearl && !parts.home.prog && parts.home.doors === 0, JSON.stringify(parts.home));
  ok('Brain holds the gauge, a row for every chapter, and Progress', parts.brain.gauge && parts.brain.rows === parts.brain.chapters && parts.brain.rows > 0 && parts.brain.doors === 0 && parts.brain.progress,
     JSON.stringify(parts.brain));
  ok('Labs holds the Rhythm Lab, Echo, the Practice Lab and Sessions', parts.labs.join('|') === 'goLab|goEcho|goPractice|goSessions', parts.labs.join(' · '));
  /* Every card is paper with a dark monitor on it, drawing its own signal in its own hue (design review, December 2026). */
  const bare = await page.evaluate(() => { const clear = c => c === 'rgba(0, 0, 0, 0)' || c === 'transparent', hues = new Set();
    const out = [...document.querySelectorAll('.lab-card')].filter(c => { const a = c.querySelector('.lab-art'), s = a && getComputedStyle(a); if (!a || clear(getComputedStyle(c).backgroundColor) || clear(s.backgroundColor) || s.backgroundColor === getComputedStyle(c).backgroundColor || a.getBoundingClientRect().height < 60 || clear(s.stroke)) return true; hues.add(s.stroke); return false; }).map(c => c.className);
    return hues.size === 4 ? out : out.concat('hues ' + hues.size); });
  ok('every Labs card has a monitor of its own on it, with a trace in a hue of its own', bare.length === 0 && parts.labs.length === 4, bare.join(' · '));
  /* docs/UI-REVAMP.md, D: High contrast draws each card as its plain card with a strong edge, not the four literal gradients. */
  const hc = await page.evaluate(async () => { const was = themeDef().id; setTheme('contrast');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const cards = [...document.querySelectorAll('.lab-card')].map(c => { const s = getComputedStyle(c); return { img: s.backgroundImage.slice(0, 20), edge: parseFloat(s.borderTopWidth) }; });
    setTheme(was); return cards; });
  ok('in High contrast every Labs card is the palette\'s plain card, with an edge of 2px or more', hc.length === 4 && hc.every(c => c.img === 'none' && c.edge >= 2), JSON.stringify(hc));
  /* D5 (docs/DESIGN-PLAN.md): in the night palettes (Ink, Amber) no sheen sweeps across the Labs cards, the
     doors or the hero, and the cards' art throws no glow. Read from the elements' computed styles in each palette, after
     Midnight shows the sheen and the glow are there to take away. */
  const night = await page.evaluate(async () => {
    const was = themeDef().id, out = {};
    const read = () => {
      const cards = [...document.querySelectorAll('.lab-card')], doors = [...document.querySelectorAll('#homePage0 .home-door-labs, #homePage0 .home-door-apex')];
      const hero = document.querySelector('#homePage0 .hero-live');
      const sheens = [...cards, ...doors, hero].filter(Boolean).filter(el => getComputedStyle(el, '::after').display !== 'none').length;
      const glows = [...document.querySelectorAll('.lab-art path, #homePage0 .hd-art path')].filter(el => getComputedStyle(el).filter !== 'none').length;
      return { sheens, glows };
    };
    for (const t of ['midnight', 'ink', 'amber']) {
      setTheme(t); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); out[t] = read();
    }
    setTheme(was); return out;
  });
  /* The Labs cards' own sheen is already off at this size (home.css), so Midnight's are the two doors' and the hero's. */
  ok('Midnight shows the sheens and the glows the night palettes take away (precondition)', night.midnight.sheens === 3 && night.midnight.glows >= 1, JSON.stringify(night.midnight));
  ok('in Ink and Amber no sheen sweeps across the cards, doors or hero, and the art throws no glow',
     ['ink', 'amber'].every(t => night[t].sheens === 0 && night[t].glows === 0), JSON.stringify(night));
  /* Chapters left Labs for Brain (the owner's choice, December 2026). */
  ok('and under them the study tools, Search first, and no Chapters', parts.after && parts.labDoors.join('|') === 'Search|Notes|Memory|Annotations',
     parts.labDoors.join(' · ') + (parts.after ? '' : ' (not under the labs)'));

  head('one screen tall');
  /* The individual pages own scrolling. Home places Apex beside its other shortcuts. */
  const fits = async (label) => {
    const g = await page.evaluate(() => { const r = e => e.getBoundingClientRect(), fab = r(document.getElementById('aiFab'));
      const doors = [...document.querySelectorAll('#homePage0 .home-door')].map(r);
      return { doc: document.documentElement.scrollHeight, vh: innerHeight, bar: document.querySelectorAll('.home-tabs').length,
        page: homePage, fabHidden: fab.width === 0 && fab.height === 0,
        shortcutsClear: doors.length === 3 && doors.every((a, i) => doors.slice(i + 1).every(b =>
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)) };
    });
    ok(`${label}: the screen does not scroll, the pages do`,g.doc<=g.vh+1,JSON.stringify(g));
    ok(`${label}: no tab strip over the pager, and floating Apex is hidden only on the dashboard`,g.bar===0&&g.fabHidden===(g.page===0),JSON.stringify(g));
    ok(`${label}: and the three dashboard shortcuts don't overlap`,g.shortcutsClear,JSON.stringify(g));
  };
  await fits('landscape');
  for (const w of [699, 701]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.evaluate(()=>homeGo(0,false)); await still('Home at the old breakpoint');
    await fits(`${w}px, either side of where the rail began`);
  }
  await page.setViewportSize({width:1180,height:820});
  await page.evaluate(()=>homeGo(0,false)); await still('Home after the breakpoint pair');

  for (const size of [{width:1180,height:820},{width:834,height:1194},{width:1024,height:768}]) {
    await page.setViewportSize(size);
    for(let i=0;i<3;i++) {
      await page.evaluate(i=>homeGo(i,false),i); await still('tablet landing page');
      const g=await page.evaluate(i=>{
        const e=document.getElementById('homePage'+i), progress=e.querySelector('#brainProgress');
        const last=e.querySelector('.brain-ch:last-child');
        return {height:e.clientHeight,content:e.scrollHeight,width:e.clientWidth,contentWidth:e.scrollWidth,
          overview: last ? last.getBoundingClientRect().bottom-e.getBoundingClientRect().top+e.scrollTop : null,
          progressScrolls: !!progress && /^(auto|scroll)$/.test(getComputedStyle(e).overflowY) && e.scrollHeight>e.clientHeight};
      },i);
      const fitsVertically=i===1?g.overview!==null&&g.overview<=g.height+1&&g.progressScrolls:g.content<=g.height+1;
      ok(`${size.width}×${size.height}: landing page ${i} fits, with Progress scrollable in Brain`,g.height>0&&fitsVertically&&g.contentWidth<=g.width+1,JSON.stringify(g));
      const headings=await page.evaluate(()=>[...document.querySelectorAll('.home-page:not([inert]) h1')].filter(h=>h.getClientRects().length).length);

      ok(`${size.width}×${size.height}: active landing page ${i} has one H1`,headings===1,String(headings));
    }
  }

  head('the study tools: a bento with no empty cell, solid tiles, and the keyboard going the way the eye does');
  /* Four utilities: one row on an iPad, two across on a phone (Chapters went to Brain, December 2026). Measured on
     the tiles themselves: a row is full when its tiles reach both edges of the grid with no gap wider than the grid's own. */
  for (const size of [{width:1180,height:820},{width:834,height:1194},{width:1024,height:768},{width:390,height:844}]) {
    await page.setViewportSize(size);
    await page.evaluate(()=>homeGo(2,false)); await still('the Labs page');
    const t = await page.evaluate(() => {
      const grid = document.querySelector('#homePage2 .lab-doors'), g = grid.getBoundingClientRect(), gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
      const tiles = [...grid.querySelectorAll('.door')].map(d => { const r = d.getBoundingClientRect(), s = getComputedStyle(d);
        return { name: d.querySelector('.door-txt b').textContent.trim(), top: Math.round(r.top), left: r.left, right: r.right, w: r.width, h: r.height,
          blur: (s.backdropFilter && s.backdropFilter !== 'none') || (s.webkitBackdropFilter && s.webkitBackdropFilter !== 'none') }; });
      const rows = [...new Set(tiles.map(x => x.top))].sort((a, b) => a - b).map(top => tiles.filter(x => x.top === top).sort((a, b) => a.left - b.left));
      const full = rows.map(r => Math.abs(r[0].left - g.left) <= 1 && Math.abs(r[r.length - 1].right - g.right) <= 1 && r.every((x, i) => i === 0 || x.left - r[i - 1].right <= gap + 1));
      const visual = rows.flat().map(x => x.name);
      return { n: tiles.length, rows: rows.map(r => r.map(x => x.name).join('+')), full, visual, dom: tiles.map(x => x.name),
        small: tiles.filter(x => x.h < 88 || x.w < 44).map(x => `${x.name} ${Math.round(x.w)}x${Math.round(x.h)}`), blurred: tiles.filter(x => x.blur).map(x => x.name) };
    });
    const at = `${size.width}×${size.height}`;
    ok(`${at}: four study tools in ${size.width < 700 ? 'two rows' : 'one row'}, Search first`, t.n === 4 && t.rows.length === (size.width < 700 ? 2 : 1) && t.rows[0].startsWith('Search+'), JSON.stringify(t.rows));
    ok(`${at}: and every row is full, so no cell is left empty`, t.full.length > 0 && t.full.every(Boolean), JSON.stringify({ rows: t.rows, full: t.full }));
    ok(`${at}: each tile at least 88px tall, a target well past 44px`, t.small.length === 0, t.small.join(', '));
    ok(`${at}: no tile is blurred: they are content, not navigation`, t.blurred.length === 0, t.blurred.join(', '));
    ok(`${at}: and the keyboard meets them in the order the eye does`, JSON.stringify(t.dom) === JSON.stringify(t.visual), JSON.stringify({ dom: t.dom, visual: t.visual }));
  }

  head('what was last done in the Labs');
  /* In a page of its own, with a record the Practice Lab, a mock block and Echo Studio each keep, written by what keeps them. */
  for (const [name, width, height] of [['a phone', 390, 844], ['an iPad on its side', 1180, 820], ['an iPad mini on its side', 1133, 744]]) {
    await isolated(browser, { viewport: { width, height }, reducedMotion: 'reduce' }, async context => {
      const p = await context.newPage(); p.on('pageerror', e => errors.push(e.message));
      await p.goto(URL, { waitUntil: 'load', timeout: 200000 }); await booted(p);
      const read = () => p.evaluate(() => ({ head: /Recent activity/.test(document.getElementById('homePage2').textContent), rows: [...document.querySelectorAll('.lab-recent button')].map(b => [b.querySelector('b').textContent, b.querySelector('span').textContent, b.querySelector('i').textContent].join(' | ')) }));
      await p.evaluate(() => { homePage = 2; goHome(); }); await onScreen(p, 'home', { marker: '#homePage2 .lab-card' });
      const bare = await read();
      await p.evaluate(() => { let l = LabProgress.empty(); [true, false].forEach((correct, i) => { l = LabProgress.record(l, { id: 'x' + i, correct, today: todayISO() }); }); LabProgress.save(localStorage, l);
        S.mocks = MockExam.pushHistory([], MockExam.summary({ n: 10, answered: 10, correct: 7, usedMs: 1000, limitMs: null, byCh: [{ ch: CHAPTERS[0], n: 10, correct: 7 }] }, { chapter: CHAPTERS[0] }, Date.now() - 3 * 864e5)); goHome(); });
      await settled(p, () => document.querySelectorAll('.lab-recent button').length === 2, { label: 'the two lines' }).catch(() => {});
      const two = await read(), ch = await p.evaluate(() => CHAPTERS[0]);
      ok(name + ': nothing before anything is done, then what each lab keeps, the latest first', !bare.head && !bare.rows.length && JSON.stringify(two.rows) === JSON.stringify(['Practice Lab | 1 of 2 right | today', 'Mock block | 7 of 10 right · ' + ch + ' | 3 days ago']), JSON.stringify([bare, two]));
      /* At the end of the page, where the Apex button is brought back by the keyboard, no line's words are under it. */
      const clear = await p.evaluate(async () => { const g = document.getElementById('homePage2'); g.scrollTop = g.scrollHeight; document.getElementById('aiFab').focus({ preventScroll: true }); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const f = document.getElementById('aiFab').getBoundingClientRect(); return [...document.querySelectorAll('.lab-recent button')].map(b => { const w = [...b.children].map(c => { const r = document.createRange(); r.selectNodeContents(c); return r.getBoundingClientRect(); });
          return { h: Math.round(b.getBoundingClientRect().height), fits: b.scrollWidth <= b.clientWidth, under: w.some(r => r.right > f.left && r.left < f.right && r.bottom > f.top && r.top < f.bottom) }; }); });
      ok(name + ': each a 44 px line that holds its words, none under the Apex button at the end of the page', clear.length === 2 && clear.every(x => x.h >= 44 && x.fits && !x.under), JSON.stringify(clear));
      await p.locator('.lab-recent button').nth(1).click(); ok(name + ': and a tap goes there', await settled(p, () => S.screen === 'sessions', { label: 'Sessions' }).then(() => true, () => false));
    });
  }

  head('T4.3: the study tools arrive one after another, and the capsule gives under the finger');
  /* docs/UI-REVAMP.md, T4.3 (tools.css, gnav.css). Arriving on Labs, each tool's icon rises in, in reading order; not under
     reduced motion, nor under the heart's Pause, which stops what moves by itself. The icon moves, never the tile: the bento
     checks above measure the tiles just after a landing, so they hold that. Read two frames after the page turns, while the
     first delay has not run out, so an animation that is there is still there to be read. */
  await page.setViewportSize({width:1180,height:820});
  await page.evaluate(() => { if (atlasPaused) toggleAtlasMotion(); });
  const arrive = async label => {
    await page.evaluate(() => homeGo(0, false)); await still(label + ', from Home');
    return page.evaluate(() => new Promise(res => { homeGo(2, false); requestAnimationFrame(() => requestAnimationFrame(() => res(
      [...document.querySelectorAll('#homePage2 .lab-doors .door-ic')].map(el => el.getAnimations().filter(a => a.animationName === 'toolsEnter')
        .map(a => Math.round(a.effect.getTiming().delay)).join(','))))); }));
  };
  const played = await arrive('Labs with motion');
  ok('1180×820: arriving on Labs, the four tools\' icons rise in one after another, in reading order', JSON.stringify(played) === JSON.stringify(['120', '180', '240', '300']), JSON.stringify(played));
  let stilled;
  try { await page.evaluate(() => toggleAtlasMotion()); stilled = await arrive('Labs paused'); } finally { await page.evaluate(() => { if (atlasPaused) toggleAtlasMotion(); }); }
  ok('1180×820: with the heart\'s motion paused, they arrive still', stilled.length === 4 && stilled.every(x => x === ''), JSON.stringify(stilled));
  let calm;
  /* Reduced motion has two guards here, either of which keeps the icons still: tools.css plays the entrance only under
     no-preference, and figures.css cuts every animation to .001ms, so it is over before it is read. The check holds what
     they give together; with both removed it fails. Back to 'no-preference', in a finally, as the slide check below does
     and for its reason. */
  try { await page.emulateMedia({ reducedMotion: 'reduce' }); calm = await arrive('Labs under reduced motion'); } finally { await page.emulateMedia({ reducedMotion: 'no-preference' }); }
  ok('1180×820: and under reduced motion', calm.length === 4 && calm.every(x => x === ''), JSON.stringify(calm));
  /* The press: held down on Brain's item, it gives (scale .94) once its transition has run; under reduced motion it does not.
     The wait is for :active and no running transition, the state the reading is about; the press itself is what is read. */
  const press = async label => {
    await page.evaluate(() => homeGo(2, false)); await still(label);
    const at = await page.evaluate(() => { const r = document.querySelector('#gnav [data-go="brain"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(at.x, at.y); await page.mouse.down();
    try {
      await settled(page, () => { const b = document.querySelector('#gnav [data-go="brain"]'); return b.matches(':active') && b.getAnimations().length === 0; }, { label: label + ': the item held down, its transition run' });
      return await page.evaluate(() => { const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(document.querySelector('#gnav [data-go="brain"]')).transform); return m ? +(+m[1].split(',')[0]).toFixed(3) : 1; });
    } finally { await page.mouse.up(); }
  };
  const gave = await press('Labs, before a press on Brain');
  ok('1180×820: a capsule item held down gives under the finger', gave === 0.94, String(gave));
  let firm;
  try { await page.emulateMedia({ reducedMotion: 'reduce' }); firm = await press('Labs, before a press under reduced motion'); } finally { await page.emulateMedia({ reducedMotion: 'no-preference' }); }
  ok('1180×820: and under reduced motion it stays as it is', firm === 1, String(firm));

  head('the header\'s capsule: Home, Brain, Labs, Chapters, in the bar and nowhere it would cover');
  /* docs/UI-REVAMP.md, C (src/app/gnav.js holds where it shows and what it lights; this holds the page): drawn in the header band,
     so it costs no height; never overlapping the brand or the header's buttons; its buttons 44px tall; gone on Home's first page,
     where a question is read, and below 700px; and Home's search keeps its width where there is no capsule. */
  /* goHome() redraws inside a view transition, so the pager a homeGo() moves is the new one only once it is there. */
  const homeAt = async (p, label) => { await page.evaluate(() => goHome()); await settled(page, () => !window.__vtLive && S.screen === 'home' && !!document.getElementById('homePager'), { label: label + ': the home screen' });
    await page.evaluate(p => homeGo(p, false), p); await still(label); };
  const capsule = () => page.evaluate(() => {
    const g = document.getElementById('gnav'), r = e => e && e.getBoundingClientRect();
    const shown = !!g && !g.hidden && g.getClientRects().length > 0, gr = r(g), br = r(document.querySelector('#navbar .nav-brand')), rr = r(document.querySelector('#navbar .nav-right')),
      bar = r(document.getElementById('navbar')), search = r(document.querySelector('#navbar [data-action="openSearch"]'));
    return { shown, lit: shown ? ((g.querySelector('[aria-current="page"]') || {}).dataset || {}).go || null : null, has: document.body.classList.contains('has-gnav'),
      clear: shown ? gr.left >= br.right && gr.right <= rr.left : null, inBar: shown ? gr.top >= bar.top && gr.bottom <= bar.bottom : null,
      short: shown ? [...g.querySelectorAll('.gnav-it')].filter(b => b.getBoundingClientRect().height < 44).length : null, search: search ? Math.round(search.width) : 0,
      screen: S.screen, page: homePage,
      /* T3.4's hit-test: the element at the centre of each item is that item (or inside it), so nothing drawn over the capsule, the
         docked Apex panel included, takes its taps; and the Apex button does not overlap it. A button that is not drawn reads
         'absent', not false, so a missing button cannot pass as one that keeps clear. */
      missed: shown ? [...g.querySelectorAll('.gnav-it')].filter(b => { const q = b.getBoundingClientRect(), e = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
        return !e || !b.contains(e); }).map(b => b.dataset.go) : null,
      fab: shown ? (f => !f || !f.getClientRects().length ? 'absent' : (q => !(q.right <= gr.left || q.left >= gr.right || q.bottom <= gr.top || q.top >= gr.bottom))(f.getBoundingClientRect()))(document.getElementById('aiFab')) : null,
      /* The screen's own way back (Brain's or Labs' Home, Chapters' Back): only Brain and Labs hide theirs while the capsule is up (gnav.css, T3.6). */
      back: (b => b ? b.getClientRects().length > 0 : null)(S.screen === 'study' ? document.querySelector('.study-back')
        : S.screen === 'home' && homePage > 0 ? document.querySelector('#homePage' + homePage + ' .home-back') : null) };
  });
  for (const size of [{width:1180,height:820},{width:834,height:1194},{width:744,height:1133}]) {
    await page.setViewportSize(size); const at = `${size.width}×${size.height}`;
    await homeAt(0, 'Home');
    const h0 = await capsule();
    ok(`${at}: not on Home's first page, whose search keeps its width`, !h0.shown && !h0.has && h0.search >= 200, JSON.stringify(h0));
    for (const [p, lit] of [[1, 'brain'], [2, 'labs']]) {
      await page.evaluate(p=>homeGo(p,false), p); await still('a landing page');
      const c = await capsule();
      ok(`${at}: on ${lit === 'brain' ? 'Brain' : 'Labs'}, in the bar, lit on ${lit}, clear of the brand and the buttons, every button 44px tall, the page's own Home set aside`, c.shown && c.lit === lit && c.inBar && c.clear && c.short === 0 && c.back === false, JSON.stringify(c));
      ok(`${at}: on ${lit === 'brain' ? 'Brain' : 'Labs'}, a tap at the centre of each item reaches that item, and the Apex button keeps off the capsule`,
         c.shown && Array.isArray(c.missed) && c.missed.length === 0 && c.fab === false, JSON.stringify({ missed: c.missed, fab: c.fab }));
    }
    await page.evaluate(()=>goStudy()); await settled(page, () => !window.__vtLive && S.screen === 'study', { label: 'Chapters' }); await quiet(page);
    const st = await capsule();
    ok(`${at}: on Chapters, the four-section capsule fits, lit on Chapters, and Chapters keeps its Back button`, st.shown && st.lit === 'chapters' && st.inBar && st.clear && st.short === 0 && st.back === true, JSON.stringify(st));
    ok(`${at}: on Chapters, a tap at the centre of each item reaches that item, and the Apex button keeps off the capsule`,
       st.shown && Array.isArray(st.missed) && st.missed.length === 0 && st.fab === false, JSON.stringify({ missed: st.missed, fab: st.fab }));
    await page.evaluate(()=>startAdhocQuiz([POOL.find(x => !x.bad)], null)); await settled(page, () => !window.__vtLive && S.screen === 'quiz', { label: 'a question' }); await quiet(page);
    const qz = await capsule();
    ok(`${at}: and not where a question is read`, !qz.shown && !qz.has, JSON.stringify(qz));
  }
  /* T3.4 (docs/UI-REVAMP.md): the lit capsule slides where motion is allowed and jumps where it is reduced; the capsule stays
     usable with the Apex panel docked open, and stays put at the largest text size. That setting (data-read) scales only the
     question and explanation text (ipad.css), which the bar is not, so the check guards against a rule carrying it to the
     bar; it is not the system text size, which this suite does not set. Reduced motion has three guards, any one of which
     keeps the capsule still: gnavSync slides it only when homeMotionOK(), gnav.css drops its transition, and figures.css
     cuts every transition to .001ms. The check holds what they give together; with all three removed, it fails. */
  await page.setViewportSize({width:1180,height:820});
  const slide = async () => {
    await homeAt(2, 'Labs, before Brain is tapped');
    return page.evaluate(() => new Promise(res => {
      document.querySelector('#gnav [data-go="brain"]').click();
      requestAnimationFrame(() => { const ind = document.querySelector('#gnav .gnav-ind'), btn = document.querySelector('#gnav [data-go="brain"]');
        /* Where the slide starts, not where it has got to: on a busy runner this frame came late, and it had arrived. */
        const slides = ind.getAnimations(), moving = slides.map(a => a.transitionProperty || a.animationName || 'animation'), at = slides.find(a => a.transitionProperty === 'transform');
        if (at) { at.pause(); at.currentTime = 0; }
        const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(ind).transform), x = m ? +m[1].split(',')[4] : null;
        if (at) at.finish();
        res({ moving, x: x === null ? null : Math.round(x), to: btn.offsetLeft }); });
    }));
  };
  const moved = await slide();
  ok('1180×820: where motion is allowed, the lit capsule slides from Labs to Brain', moved.moving.includes('transform') && moved.x !== moved.to, JSON.stringify(moved));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let jumped;
  /* Back to 'no-preference', as the suite set at its start, not null: null drops the override, and WebKit on CI then reports
     reduced motion, which stopped every glide and the live brain after this block. In a finally, so a slide that throws
     does not leave the rest of the suite under reduced motion. */
  try { jumped = await slide(); } finally { await page.emulateMedia({ reducedMotion: 'no-preference' }); }
  ok('1180×820: under reduced motion it jumps: nothing animates, and it is at Brain on the next frame', jumped.moving.length === 0 && jumped.x === jumped.to, JSON.stringify(jumped));
  await homeAt(2, 'Labs, before Apex is docked');
  await page.evaluate(() => { if (!document.getElementById('shell').classList.contains('ai-open')) toggleAI(); });
  await quiet(page);
  const docked = () => page.evaluate(() => { const a = document.getElementById('ai'); return document.getElementById('shell').classList.contains('ai-open') && !!a && a.getBoundingClientRect().width > 0; });
  const dockLabs = Object.assign(await capsule(), { docked: await docked() });
  await page.evaluate(() => goStudy()); await settled(page, () => !window.__vtLive && S.screen === 'study', { label: 'Chapters with Apex docked' }); await quiet(page);
  const dockStudy = Object.assign(await capsule(), { docked: await docked() });
  await page.evaluate(() => { if (document.getElementById('shell').classList.contains('ai-open')) toggleAI(); });
  await quiet(page);
  for (const [where, d] of [['Labs', dockLabs], ['Chapters', dockStudy]])
    ok(`1180×820: with the Apex panel docked open, on ${where}, the capsule is in the bar, clear, and a tap at each item reaches it`,
       d.docked === true && d.shown && d.inBar && d.clear && Array.isArray(d.missed) && d.missed.length === 0, JSON.stringify(d));
  const readWas = await page.evaluate(() => readSize());
  await page.evaluate(() => setReadSize(READ_SIZES.length - 1)); await quiet(page);
  const big = Object.assign(await capsule(), { read: await page.evaluate(() => document.documentElement.getAttribute('data-read')), largest: await page.evaluate(() => String(READ_SIZES.length - 1)) });
  await page.evaluate(n => setReadSize(n), readWas); await quiet(page);
  ok('1180×820: at the largest reading size (question text only), on Chapters, the capsule stays in the bar, clear, 44px tall, and a tap at each item reaches it',
     big.read === big.largest && big.shown && big.inBar && big.clear && big.short === 0 && Array.isArray(big.missed) && big.missed.length === 0, JSON.stringify(big));
  await page.setViewportSize({width:600,height:900});
  await homeAt(2, 'Labs on a phone');
  const ph = await capsule();
  ok('600×900: no capsule below 700px, where the bar has no room for it, so Labs keeps its own Home button', !ph.shown && !ph.has && ph.back === true, JSON.stringify(ph));
  await page.evaluate(()=>goStudy()); await settled(page, () => !window.__vtLive && S.screen === 'study', { label: 'Chapters on a phone' }); await quiet(page);
  const phs = await capsule();
  ok('600×900: and Chapters keeps its own Back', !phs.shown && phs.back === true, JSON.stringify(phs));
  /* Where there is no capsule its back buttons are the only way back, so each is tapped here, where it is drawn, and must reach
     its own destination by its own action: the capsule's taps elsewhere take their own paths and would not see one broken.
     Sessions' is tapped with the pager set to Home's page, so only goLabs() lands on the Labs page. */
  const BACKS = [
    ['Brain\'s Home', 'homePage=1;goHome();homeGo(1,false)', '#homePage1 .home-back', 'S.screen==="home"&&homePage===0'],
    ['Labs\' Home', 'homePage=2;goHome();homeGo(2,false)', '#homePage2 .home-back', 'S.screen==="home"&&homePage===0'],
    ['Chapters\' Back', 'goStudy()', '.study-back', 'S.screen==="home"'],
    ['the Rhythm Lab\'s Labs', 'goLab()', '.sb-back[data-action="goLabs"]', 'S.screen==="home"&&homePage===2', 'homePage=0'],
    ['Echo\'s Labs', 'goEcho()', '.echo-studio .sb-back', 'S.screen==="home"&&homePage===2', 'homePage=0'],
    ['Search\'s, to the page of Home that was left', 'homePage=1;openSearch()', '.sb-back[data-action="goHome"]', 'S.screen==="home"&&homePage===1'],
    ['the notes search\'s, to the page of Home that was left', 'homePage=1;goNoteSearch()', '.ns-screen .sb-back', 'S.screen==="home"&&homePage===1'],
    ['Progress\'s, to the page of Home that was left', 'homePage=1;goStats()', '.sb-back[data-action="goHome"]', 'S.screen==="home"&&homePage===1'],
    ['Sessions\' Labs', 'goSessions()', '#sessionsPage .sb-back', 'S.screen==="home"&&homePage===2', 'homePage=0'],
    ['Annotations\' Labs, opened from there', 'goAnnotations()', '.anno-wrap .sb-back', 'S.screen==="home"&&homePage===2', 'homePage=0'],
    ['Annotations\' Chapters, opened from there', 'goStudy();goAnnotations()', '.anno-wrap .sb-back', 'S.screen==="study"'],
    ['the Practice lab\'s Labs', 'goPractice()', '.plab-back[data-act="leave"]', 'S.screen==="home"&&homePage===2', 'homePage=0'],
    ['Notes\' Labs', 'goRefs()', '.sb-back[data-action="goLabs"]', 'S.screen==="home"&&homePage===2', 'homePage=0'],
    ['Memory\'s Labs', 'goMemory()', '.sb-back[data-action="goLabs"]', 'S.screen==="home"&&homePage===2', 'homePage=0'],
  ];
  for (const [what, open, sel, there, before] of BACKS) {
    await page.evaluate(open); await settled(page, () => !window.__vtLive, { label: what + ': its screen' }); await quiet(page);
    const drawn = await page.evaluate(sel => { const b = document.querySelector(sel); return !!b && b.getClientRects().length > 0 && !document.body.classList.contains('has-gnav'); }, sel);
    if (before) await page.evaluate(before);
    const tapped = drawn && await page.locator(sel).first().click({ timeout: 5000 }).then(() => true, () => false);
    const went = tapped && await page.waitForFunction(there, null, { timeout: 8000, polling: 40 }).then(() => true, () => false);
    if (went) { await settled(page, () => !window.__vtLive, { label: what + ': where it went' }); await quiet(page); }
    ok(`600×900: ${what}, drawn with no capsule, tapped, goes where it says`, went,
       !drawn ? 'not drawn, or the capsule is up' : !tapped ? 'could not be tapped' : await page.evaluate(() => JSON.stringify({ screen: S.screen, page: homePage })));
  }

  /* On an iPad, with the capsule up, the same screens keep that button too (the owner's choice, December 2026: under T3.6 it
     was set aside, and missed). It is one button: the same words for the same place, in the same spot over each heading, tall
     enough to press. Opened from the Labs page, so each goes back there; its tap is the one held above. */
  const OPENS = { 'the Rhythm Lab': 'goLab()', Echo: 'goEcho()', 'the Practice lab': 'goPractice()', Sessions: 'goSessions()', Notes: 'goRefs()', Memory: 'goMemory()', Annotations: 'goAnnotations()', Search: 'openSearch()', 'the notes search': 'goNoteSearch()', Progress: 'goStats()', Chapters: 'goStudy()' };
  for (const [w, h] of [[834, 1194], [1194, 834]]) {
    await page.setViewportSize({ width: w, height: h });
    const seen = [];
    for (const [what, open] of Object.entries(OPENS)) {
      await page.evaluate(() => { homePage = 2; goHome(); }); await settled(page, () => !window.__vtLive && S.screen === 'home', { label: 'Labs before ' + what });
      await page.evaluate(open); await settled(page, () => !window.__vtLive && S.screen !== 'home', { label: what }); await quiet(page);
      /* Chapters' button rises into its place, and where a screen changes with no transition (WebKit) it was measured a pixel
         short of it. Its place is where it comes to rest: nothing it is in, nor itself, still on the way. */
      await settled(page, () => { for (let e = document.querySelector('#app .sb-back,#app .plab-back,#app .study-back'); e; e = e.parentElement) if (e.getAnimations().some(m => m.playState === 'running' && m.effect.getComputedTiming().iterations !== Infinity)) return false; return true; }, { label: what + ': its way back at rest' });
      seen.push(Object.assign({ what }, await page.evaluate(() => { const app = document.getElementById('app'), b = app.querySelector('.sb-back,.plab-back,.study-back'), t = app.querySelector('h1'), r = b && b.getBoundingClientRect(), h1 = t && t.getBoundingClientRect(); return b ? { says: b.textContent.trim(), icon: !!b.querySelector('use[href="#i-arrow-left"]'), x: Math.round(r.left), y: Math.round(r.top), h: Math.round(r.height), over: !!h1 && r.bottom <= h1.top, up: document.body.classList.contains('has-gnav') } : {}; })));
    }
    const one = seen[0], odd = seen.filter(s => !(s.up && s.says === 'Labs' && s.icon && s.h >= 44 && s.over && s.x === one.x && s.y === one.y));
    ok(`${w}×${h}: with the capsule up, each of the eleven screens has the same way back in the same place, over its heading, an arrow and "Labs"`, seen.length === 11 && odd.length === 0, odd.map(s => JSON.stringify(s)).join(' ') || `${one.x}, ${one.y}, ${one.h} px tall`);
  }

  /* Tapped: the pages glide and the capsule keeps the focus; Brain's Browse all chapters opens Study (Chapters left
     Labs for Brain, December 2026); Brain from there goes back to Brain. */
  await page.setViewportSize({width:1180,height:820});
  await homeAt(2, 'Labs');
  await page.locator('#gnav [data-go="brain"]').click();
  await settled(page, () => homePage === 1 && !homeTween, { label: 'the pager at Brain' }); await quiet(page);
  const tb = await page.evaluate(() => ({ page: homePage, lit: (document.querySelector('#gnav [aria-current="page"]') || {}).dataset?.go, focus: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.go : null }));
  ok('tapped, Brain glides the pager to Brain, lights Brain and keeps the focus on the capsule', tb.page === 1 && tb.lit === 'brain' && tb.focus === 'brain', JSON.stringify(tb));
  await page.locator('#homePage1 .brain-all[data-action="goStudy"]').click();
  await settled(page, () => !window.__vtLive && S.screen === 'study', { label: 'Chapters' }); await quiet(page);
  await page.locator('#gnav [data-go="brain"]').click();
  await settled(page, () => !window.__vtLive && S.screen === 'home', { label: 'Brain from Chapters' }); await quiet(page);
  const tl = await capsule();
  ok('Browse all chapters, in Brain, opens Chapters, and Brain from there opens Home on the Brain page, lit on Brain', tl.screen === 'home' && tl.page === 1 && tl.lit === 'brain', JSON.stringify(tl));
  await page.setViewportSize({width:1180,height:820});
  await page.evaluate(()=>homeGo(0,false)); await still('Home after tablet sizes');
  // The pearl and live heart are already visible.



  head('no swipe: the doors');
  const s0 = await state();
  ok('it opens on Home, the other pages inert and hidden', s0.sel.join() === '0' && s0.inert.join() === 'false,true,true' && s0.hidden.join() === 'false,true,true', JSON.stringify(s0));
  /* A horizontal wheel on the pager is the trackpad's swipe. Home is one page now: it stays where it is. */
  const box = await page.locator('#homePager').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  await page.mouse.wheel(Math.round(box.width * 0.6), 0);
  await still('after a swipe');
  const s1 = await state();
  ok('a sideways swipe leaves Home where it is', Math.abs(s1.f) < 0.01 && s1.homePage === 0 && s1.sel.join() === '0', JSON.stringify(s1));

  await page.locator('#homePage0 .home-door[data-page="2"]').click();
  /* Read from what homeGo chose, not from whether the glide is still running: a 420ms glide can be over by the time a
     loaded runner reads it. */
  const glide = await page.evaluate(() => ({ moving: !!(homeLastGo && homeLastGo.to === 2 && homeLastGo.glide) }));
  await still('after the Labs door');
  const hiddenHero = await page.evaluate(async () => {
    const cv=document.getElementById('pearlCurrent'), ctx=cv.getContext('2d'), clear=ctx.clearRect;
    let paints=0; ctx.clearRect=function(...a){paints++;return clear.apply(this,a);};
    const before=heroMon.t;
    await new Promise(resolve=>{let n=0;const tick=()=>++n<20?requestAnimationFrame(tick):resolve();requestAnimationFrame(tick);});
    ctx.clearRect=clear;
    return {paints,advance:heroMon.t-before};
  });
  ok('offscreen Home does not repaint its pearl or advance its ECG', hiddenHero.paints===0 && hiddenHero.advance===0, JSON.stringify(hiddenHero));
  const s2 = await state();
  ok('the Labs door glides there rather than jumping', glide.moving, JSON.stringify(glide));
  /* At 1180px the header's capsule is up, so Labs' own Home button is set aside (gnav.css) and the way Home is the capsule's. */
  const wayHome = await page.evaluate(() => { const b = document.querySelector('#homePage2 .home-back'), a = document.activeElement;
    return { back: !!b && b.getClientRects().length > 0, on: a && (a.closest('#gnav') ? 'gnav:' + a.dataset.go : a.className) }; });
  ok('and lands on Labs, the only page in use, with the keyboard on its way Home: the capsule\'s Home, Labs\' own button set aside',
     Math.abs(s2.f - 2) < 0.01 && s2.sel.join() === '2' && !wayHome.back && wayHome.on === 'gnav:home', JSON.stringify(Object.assign({}, s2, wayHome)));
  await page.keyboard.press('Enter');
  await still('after Home from Labs');
  const homeAgain = await page.evaluate(() => ({ f: document.getElementById('homePager').scrollLeft / document.getElementById('homePager').clientWidth,
    focus: document.activeElement && (document.activeElement.classList.contains('home-door') ? 'home-door' : document.activeElement.className) + ' ' + (document.activeElement.dataset.page || '') }));
  /* The capsule is not drawn on Home's first page, so a focus left on its Home item would be on nothing. */
  ok('Enter on the way Home goes Home and puts the keyboard back on the door it came by, not on the capsule it hid', Math.abs(homeAgain.f) < 0.01 && homeAgain.focus === 'home-door 2', JSON.stringify(homeAgain));
  // The trace clock wraps at the canvas edge; actual paints cannot look like backwards progress when a sample crosses that wrap.
  const ecg = await require('./_home-ecg')(page);
  ok('back on Home the trace is shown across the hero and drawn', ecg.shown !== 'hidden' && ecg.width > 200 && ecg.live > 0, JSON.stringify(ecg));

  head('Brain fills when it is seen');
  /* Some cards reviewed today, so the chapter they are in has a mastery to show. */
  await page.evaluate(() => {
    const t = todayISO(), ch = CHAPTERS[0];
    POOL.filter(q => q.ch === ch).slice(0, 6).forEach(q => { S.srs[q.id] = { stability: 20, difficulty: 5, reps: 2, last: t, due: addDays(t, 10) }; });
    homePage = 0; S.screen = 'home'; render();
  });
  await still('home with a reviewed chapter');
  const before = await page.evaluate(() => { const b = document.querySelector('#homePage1 .brain-bar i'); return { w: b.style.width, data: +b.dataset.w }; });
  await page.evaluate(() => homeGo(1));
  await still('Brain after the reviews');
  await settled(page, () => { const b = document.querySelector('#homePage1 .brain-bar i'); return !!b.style.width; }, { timeout: 3000, label: 'the first bar to be given its width' }).catch(() => {});
  const after = await page.evaluate(() => { const b = document.querySelector('#homePage1 .brain-bar i'); const m = document.querySelector('#homePage1 .bg-mast');
    return { w: b.style.width, data: +b.dataset.w, ring: m.style.strokeDasharray, on: m.classList.contains('is-on'), frac: m.dataset.frac }; });
  ok('a chapter bar is empty while Brain is off to the side', !before.w && before.data > 0, JSON.stringify(before));
  ok('and filled to the chapter\'s mastery once Brain is seen', after.w === after.data + '%', JSON.stringify(after));
  ok('the gauge is drawn to the bank\'s mastery', after.on === (+after.frac > 0) && parseFloat(after.ring) === +(+after.frac).toFixed(1), JSON.stringify(after));

  head('the brain, drawn from the bank, and live');
  /* Memorizer's brain (src/core/brain.js): a lobe per chapter, a neuron per slice of its questions, each lit by what FSRS
     predicts of that slice today. Impulses run while Brain is the page showing, and stop when it is not. */
  const br = await page.evaluate(() => {
    const L = brainArtL && brainArtL.L, art = document.getElementById('brainArt');
    const want = CHAPTERS.reduce((n, ch) => { const k = POOL.filter(q => q.ch === ch).length; return n + Math.ceil(k / Math.max(1, Math.ceil(k / BRAIN_PER))); }, 0);
    /* every neuron's state against its own slice, worked out here again from the cards */
    const ch0 = CHAPTERS[0], qs = POOL.filter(q => q.ch === ch0), per = Math.max(1, Math.ceil(qs.length / BRAIN_PER));
    const first = qs.slice(0, per).map(qRecall).filter(v => v != null), avg = first.length ? first.reduce((a, b) => a + b, 0) / first.length : null;
    const wantState = avg == null ? 'new' : avg >= 0.85 ? 'solid' : avg >= 0.6 ? 'fading' : 'weak';
    const g = art && art.querySelector('.neuron[data-i="' + L.nodes.findIndex(x => x.docId === ch0 && x.ci === 0) + '"]');
    return { drawn: art ? art.querySelectorAll('.neuron').length : 0, want, lobes: L ? L.units.length : 0, chapters: CHAPTERS.length,
      wantState, shown: g && g.dataset.state, label: g && g.getAttribute('aria-label') };
  });
  ok('the brain has a lobe for every chapter and a neuron for every slice of its questions', br.drawn === br.want && br.lobes === br.chapters && br.drawn > 0,
     `${br.drawn} neurons (want ${br.want}), ${br.lobes} lobes for ${br.chapters} chapters`);
  ok('a neuron is lit by what is remembered of its slice', br.shown === br.wantState && br.wantState !== 'new' && /recall \d+% today/.test(br.label || ''), JSON.stringify(br));
  const f0 = await page.evaluate(() => brainLiveRun ? brainLiveRun.frames : -1);
  /* The claim is that the loop runs, not how fast: headless WebKit draws a few frames a second (3 to 13 in five seconds,
     measured), where a device draws thirty. */
  await settled(page, (f) => brainLiveRun && brainLiveRun.frames > f + 2 && brainLiveRun.st.fired > 0, { arg: f0, timeout: 5000, label: 'the brain to draw a few frames' }).catch(() => {});
  const f1 = await page.evaluate(() => ({ frames: brainLiveRun ? brainLiveRun.frames : -1, fired: brainLiveRun ? brainLiveRun.st.fired : 0 }));
  ok('while Brain is showing, the brain is live: impulses fire and it is redrawn', f1.frames > f0 + 2 && f1.fired > 0, `${f0} → ${f1.frames} frames, ${f1.fired} fired`);
  /* The turn: the brain sways on its axes, the light on the cortex moves as it turns, and the wiring slides against the
     tissue. Read twice, some frames apart: one reading cannot tell a turning brain from one set at an angle once. */
  const turnAt = () => page.evaluate(() => ({ frames: brainLiveRun ? brainLiveRun.frames : -1,
    tilt: (document.getElementById('brainTilt') || {}).style ? document.getElementById('brainTilt').style.transform : '',
    net: (document.getElementById('brainNet') || { getAttribute: () => '' }).getAttribute('transform') || '',
    light: (document.querySelector('#brainArt #sbTissue') || { getAttribute: () => '' }).getAttribute('cx') }));
  const t0 = await turnAt();
  /* Some frames on, and turned by at least 0.6 degrees: at the end of the sway the turn is slow, and two readings a few
     frames apart (5.18 to 5.23 degrees, once in CI) left the wiring's one-decimal transform the same. A wait, not the
     proposition: if the brain never turns, the readings below still fail. */
  const y0 = (/rotateY\((-?[\d.]+)deg\)/.exec(t0.tilt) || [])[1];
  await settled(page, ({ f, y }) => { const el = document.getElementById('brainTilt'), m = el && /rotateY\((-?[\d.]+)deg\)/.exec(el.style.transform);
    return brainLiveRun && brainLiveRun.frames > f + 3 && !!m && y !== undefined && Math.abs(+m[1] - +y) >= 0.6; },
    { arg: { f: t0.frames, y: y0 }, timeout: 8000, label: 'the brain to turn by 0.6 degrees' }).catch(() => {});
  const t1 = await turnAt();
  const ang = t => { const m = /rotateY\((-?[\d.]+)deg\)/.exec(t.tilt); return m ? +m[1] : NaN; };
  ok('it turns: the brain is drawn at an angle that changes from frame to frame', Number.isFinite(ang(t0)) && Number.isFinite(ang(t1)) && t0.tilt !== t1.tilt,
     `${t0.tilt || 'none'} → ${t1.tilt || 'none'} (${t0.frames} → ${t1.frames} frames)`);
  ok('and the light and the wiring move with it', t0.light !== t1.light && /^translate\(/.test(t1.net) && t0.net !== t1.net, `light ${t0.light} → ${t1.light}, wiring ${t0.net} → ${t1.net}`);
  const tune = await page.evaluate(() => ({ run: brainLiveRun && brainLiveRun.st.live ? brainLiveRun.st.live.PASS['new'] : null, want: BRAIN_TUNE.PASS['new'], base: BrainMap.LIVE.PASS['new'] }));
  ok('and it runs at Systole\'s own rates, where an unseen neuron passes impulses on more often than in Memorizer', tune.run === tune.want && tune.want > tune.base,
     `passes on ${tune.run} (Systole ${tune.want}, Memorizer ${tune.base})`);
  /* Under a pointer it holds still: a neuron is a target, and one that never stops moving is a hard one to hit. The
     pointer is over the stage before it taps, as a real one is; the angle is read twice, frames apart. */
  await page.hover('#brain3d', { position: { x: 40, y: 40 } });
  const h0f = await page.evaluate(() => brainLiveRun.frames);
  /* Precondition: frames enough for the lean towards the pointer to land (a fifth of the way a frame, then exact within
     0.3 degrees: about twenty frames from the widest sway). */
  await settled(page, (f) => brainLiveRun && brainLiveRun.frames > f + 40, { arg: h0f, timeout: 20000, label: 'the brain to lean to the pointer' }).catch(() => {});
  const hA = await turnAt();
  await settled(page, (f) => brainLiveRun && brainLiveRun.frames > f + 4, { arg: hA.frames, timeout: 5000, label: 'frames under the pointer' }).catch(() => {});
  const hB = await turnAt();
  ok('under a pointer the brain holds still, so a neuron can be tapped', hB.frames > hA.frames && hA.tilt === hB.tilt && hA.net === hB.net && !!hA.tilt,
     `${hA.tilt} → ${hB.tilt} over ${hB.frames - hA.frames} frames`);
  await page.locator('#brainArt .neuron').nth(3).click();
  const tap = await page.evaluate(() => ({ sel: brainSel, info: document.getElementById('brainInfo').textContent.replace(/\s+/g, ' ').trim(),
    tapped: brainLiveRun && brainLiveRun.st.lastTap ? brainLiveRun.st.lastTap.i : null, pressed: document.querySelector('#brainArt .neuron[data-i="3"]').getAttribute('aria-pressed') }));
  ok('a tap fires the neuron and says what it holds', tap.sel === 3 && tap.tapped === 3 && tap.pressed === 'true' && /This neuron .+ questions \d+–\d+/.test(tap.info), JSON.stringify(tap));
  head('Brain rests under overlays and a changed motion preference');
  const brainWork = () => page.evaluate(async () => {
    const before=brainLiveRun.frames;
    await new Promise(resolve=>{let n=0;const tick=()=>++n<20?requestAnimationFrame(tick):resolve();requestAnimationFrame(tick);});
    return brainLiveRun.frames-before;
  });
  await page.evaluate(() => openFigure('data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="gray"/></svg>'),'Brain overlay fixture','Test'));
  const brainFigure = await brainWork();
  ok('Brain does not redraw behind a full-screen figure', brainFigure===0, `${brainFigure} draws in 20 animation frames`);
  await page.evaluate(() => closePeek());
  const brainAfterFigure = await brainWork();
  ok('Brain resumes drawing when the figure closes', brainAfterFigure>2, `${brainAfterFigure} draws`);
  await page.evaluate(() => toggleApexFull());
  const brainApex = await brainWork();
  ok('Brain does not redraw behind full-screen Apex', brainApex===0, `${brainApex} draws in 20 animation frames`);
  await page.evaluate(() => toggleAI());
  const brainAfterApex = await brainWork();
  ok('Brain resumes drawing when full-screen Apex closes', brainAfterApex>2, `${brainAfterApex} draws`);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const brainReduced = await brainWork();
  ok('enabling reduced motion stops an already-mounted Brain without a reload', brainReduced===0, `${brainReduced} draws in 20 animation frames`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const brainAfterMotion = await brainWork();
  ok('restoring motion resumes the already-mounted Brain', brainAfterMotion>2, `${brainAfterMotion} draws`);
  await page.evaluate(() => homeGo(0));
  await still('Home, leaving Brain');
  const stableTrace = await page.evaluate(async () => {
    const cv=document.getElementById('pearlCurrent'), ctx=cv.getContext('2d'), clear=ctx.clearRect;
    const wave=rhythmMV; let calls=0, paints=0;
    heroMon.stop();
    rhythmMV=(...a)=>{calls++;return wave(...a);};
    ctx.clearRect=function(...a){paints++;return clear.apply(this,a);};
    await new Promise(resolve=>{let n=0;const tick=()=>++n<20?requestAnimationFrame(tick):resolve();requestAnimationFrame(tick);});
    rhythmMV=wave;ctx.clearRect=clear;heroMon.start();
    return {calls,paints};
  });
  ok('the visible pearl keeps animating without recalculating its unchanged waveform', stableTrace.paints>2 && stableTrace.calls===0, JSON.stringify(stableTrace));
  head('full-screen overlays leave Home at rest');
  await page.evaluate(() => {
    window.__homeWork = async () => {
      const counts={pearl:0,ecg:0,heart:0}, undo=[];
      const pearl=document.getElementById('pearlCurrent')?.getContext('2d');
      const ecg=document.getElementById('heroECG')?.getContext('2d');
      const heart=document.getElementById('heroHeart3d')?.getContext('webgl2');
      const countPaint=(ctx,method,key)=>{ if(!ctx) return; const fn=ctx[method];
        ctx[method]=function(...args){counts[key]++;return fn.apply(this,args);}; undo.push(()=>{ctx[method]=fn;}); };
      countPaint(pearl,'clearRect','pearl'); countPaint(ecg,'stroke','ecg'); countPaint(heart,'clear','heart');
      try { await new Promise(r=>{let n=0;const f=()=>++n<20?requestAnimationFrame(f):r();requestAnimationFrame(f);}); }
      finally { undo.forEach(f=>f()); }
      return {...counts,hasPearl:!!pearl,hasECG:!!ecg,hasHeart:!!heart};
    };
  });
  const covered = v => v.hasPearl && v.hasECG && v.pearl===0 && v.ecg===0 && (!v.hasHeart || v.heart===0);
  const visible = v => v.hasPearl && v.hasECG && v.pearl>2 && v.ecg>2 && (!v.hasHeart || v.heart>2);
  const paused = await page.evaluate(async () => {
    document.getElementById('atlasPause')?.click();
    return {...await __homeWork(),label:document.getElementById('atlasPause')?.textContent.trim(),
      fallback:getComputedStyle(document.querySelector('.h-beat')).animationPlayState};
  });
  ok('Pause stops Home canvases and the CSS heart with a Play name',covered(paused)&&paused.label==='Play motion'&&paused.fallback==='paused',JSON.stringify(paused));
  await page.evaluate(()=>render());
  await still('paused Home remounted');
  await settled(page,()=>!document.getAnimations().some(a=>a.playState==='running'&&a.effect&&Number.isFinite(a.effect.getTiming().iterations)),{label:'Home entrance effects finished'});
  const pausedRemount=await page.evaluate(async()=>({...await __homeWork(),opacity:getComputedStyle(document.querySelector('#pearlConcept')).opacity,
    label:document.getElementById('atlasPause')?.textContent.trim()}));
  ok('paused Home keeps its heading visible after remount',covered(pausedRemount)&&pausedRemount.opacity==='1'&&pausedRemount.label==='Play motion',JSON.stringify(pausedRemount));

  const resumed = await page.evaluate(async () => {
    document.getElementById('atlasPause')?.click();
    return {...await __homeWork(),label:document.getElementById('atlasPause')?.textContent.trim(),
      fallback:getComputedStyle(document.querySelector('.h-beat')).animationPlayState};
  });
  ok('Play resumes Home canvases and the CSS heart with a Pause name',visible(resumed)&&resumed.label==='Pause motion'&&resumed.fallback==='running',JSON.stringify(resumed));
  const figureWork = await page.evaluate(async () => {
    await openFigure('data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="gray"/></svg>'),'Overlay fixture','Test');
    return {viewer:!!document.querySelector('.pswp'),...await __homeWork()};
  });
  ok('Home renderers stop behind the full-screen figure', figureWork.viewer && covered(figureWork), JSON.stringify(figureWork));
  const afterFigure = await page.evaluate(async () => { closePeek(); return __homeWork(); });
  ok('Home renderers resume after the figure is gone', visible(afterFigure), JSON.stringify(afterFigure));
  const apexWork = await page.evaluate(async () => { toggleApexFull(); return {full:apexIsFull(),...await __homeWork()}; });
  ok('Home renderers stop behind full-screen Apex', apexWork.full && covered(apexWork), JSON.stringify(apexWork));
  const afterApex = await page.evaluate(async () => { toggleAI(); return __homeWork(); });
  ok('Home renderers resume after full-screen Apex closes', visible(afterApex), JSON.stringify(afterApex));
  const h0 = await page.evaluate(() => brainLiveRun.frames);
  await page.evaluate(() => new Promise(r => { let n = 0; const f = () => (++n < 20 ? requestAnimationFrame(f) : r()); requestAnimationFrame(f); }));
  const h1 = await page.evaluate(() => brainLiveRun.frames);
  ok('and it rests while another page is showing', h1 === h0, `${h0} → ${h1} frames over 20 animation frames on Home`);

  head('the page is kept');
  await page.evaluate(() => homeGo(2));
  await still('Labs before a lab');
  await page.locator('#homePage2 .lab-rhythm').click();
  await settled(page, () => S.screen === 'lab' && !window.__vtLive, { label: 'the Rhythm Lab' });
  const inLab = await page.evaluate(() => S.screen);
  await page.evaluate(() => goHome());
  await still('home again');
  const back = await state();
  ok('the Rhythm Lab card opens the Rhythm Lab', inLab === 'lab', inLab);
  ok('and on the way back, Labs is the page showing', Math.abs(back.f - 2) < 0.01 && back.sel.join() === '2', JSON.stringify(back));
  for (const [cls, want] of [['lab-echo', 'echo'], ['lab-practice', 'practice']]) {
    await page.locator('#homePage2 .' + cls).click();
    await settled(page, (w) => S.screen === w && !window.__vtLive, { arg: want, label: want });
    const on = await page.evaluate(() => S.screen);
    ok(`the ${cls.slice(4)} card opens ${want}`, on === want, on);
    await page.evaluate(() => goHome()); await still('home after ' + want);
  }
  await page.evaluate(() => homeGo(1)); await still('Brain for a chapter');
  const chq = await page.evaluate(() => { const b = document.querySelector('#homePage1 .brain-ch'); const name = b.querySelector('b').textContent; b.click();
    return { name, screen: S.screen, chs: [...new Set((S.questions || []).map(q => q.ch))] }; });
  ok('a chapter row starts that chapter\'s questions', chq.screen === 'quiz' && chq.chs.length === 1 && chq.chs[0] === chq.name, JSON.stringify(chq));
  await settled(page, () => !window.__vtLive, { label: 'the quiz' });
  await page.evaluate(() => goHome()); await still('home after a chapter');

  head('turning the iPad');
  await page.evaluate(() => homeGo(0)); await still('Home before changing pager width');
  // Change the laid-out width in the same task as homeGo, so it changes before the glide can finish.
  const resizing = await page.evaluate(() => {
    const pager = document.getElementById('homePager'), width = pager.clientWidth;
    homeGo(1);
    pager.style.width = Math.round(width * 0.75) + 'px';
    window.dispatchEvent(new Event('resize'));
    return { width, resized: pager.clientWidth, gliding: !!homeTween };
  });
  await settled(page, () => !homeTween, { label: 'the glide to finish at the changed width' });
  const afterResize = await state();
  ok('when the pager changes width during a glide, it lands on Brain at the new width',
    resizing.gliding && resizing.resized < resizing.width && Math.abs(afterResize.f - 1) < 0.01 &&
      afterResize.homePage === 1 && afterResize.sel.join() === '1', JSON.stringify({ ...resizing, ...afterResize }));
  await page.evaluate(() => {
    document.getElementById('homePager').style.removeProperty('width');
    window.dispatchEvent(new Event('resize'));
  });
  await page.evaluate(() => homeGo(1)); await still('Brain before turning');
  await page.setViewportSize({ width: 820, height: 1180 });
  await settled(page, () => document.getElementById('homePager').clientWidth === innerWidth && innerWidth === 820, { label: 'the pager to take the portrait width' });
  await still('after turning');
  const turned = await state();
  ok('turned to portrait, Brain is still the page', Math.abs(turned.f - 1) < 0.01 && turned.sel.join() === '1', JSON.stringify(turned));
  await fits('portrait');
  await page.setViewportSize({ width: 390, height: 844 });
  await settled(page, () => document.getElementById('homePager').clientWidth === 390, { label: 'the pager to take a phone\'s width' });
  await still('on a phone');
  await fits('a phone');
  await page.setViewportSize({ width: 820, height: 1180 });
  await settled(page, () => document.getElementById('homePager').clientWidth === 820, { label: 'the pager back at the portrait width' });
  await still('back in portrait');

  head('reduced motion');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const jump = await page.evaluate(() => { homeGo(0); const p = document.getElementById('homePager'); return { f: p.scrollLeft / p.clientWidth, tween: !!homeTween || !!(homeLastGo && homeLastGo.glide) }; });
  ok('with reduced motion a tab jumps to its page, no glide', Math.abs(jump.f) < 0.01 && !jump.tween, JSON.stringify(jump));
  /* Brain is a whole page away (--hp-d 1), where the scale would be .94 without the reduced-motion rule. */
  const still2 = await page.evaluate(() => { const pg = document.getElementById('homePage1'); return pg.style.getPropertyValue('--hp-d') === '1.0000' ? getComputedStyle(pg.querySelector('.home-page-in')).transform : 'UNMEASURED: Brain is not a page away (--hp-d ' + pg.style.getPropertyValue('--hp-d') + ')'; });
  /* WebKit reports an unscaled element as the identity matrix rather than 'none'. */
  ok('and the pages are not scaled as they leave', still2 === 'none' || still2 === 'matrix(1, 0, 0, 1, 0, 0)', still2);
  await page.evaluate(() => { homePage = 1; S.screen = 'home'; render(); });
  await still('Brain with reduced motion');
  const rm = await page.evaluate(() => ({ run: brainLiveRun, art: !!document.getElementById('brainArt') }));
  ok('and the brain is drawn but not run', rm.art && rm.run === null, JSON.stringify({ art: rm.art, run: rm.run && rm.run.running }));

  /* Its figure, caption and keys went with the pearl's picture (December 2026): the note pearl on Home is words alone,
     even when its note has a figure. */
  head('a pearl whose note has a figure is words alone on Home');
  const hasFigured=await page.evaluate(()=>{const p=pearlAll().find(p=>p.figKey&&refImgSrc(p.figKey));if(!p) return false;
    homePage=0;S.screen='home';pearlCurrent=p;window.__figured=p;render();return true;});
  await still('figured pearl');
  const figured=await page.evaluate(fixture=>{const card=document.getElementById('pearlCard');
    return {fixture,shown:pearlCurrent===window.__figured&&!!card,fig:!!document.getElementById('pearlFig'),img:card?card.querySelectorAll('img,figure').length:-1};},hasFigured);
  ok('a pearl whose note has a figure shows no figure on Home',figured.fixture&&figured.shown&&!figured.fig&&figured.img===0,JSON.stringify(figured));

  head('the hero: the bank in one line, the rhythm under it, and the heart is the control');
  /* The hero's words (the owner's screenshot of December 2026): the welcome, its heading the greeting for the hour, and
     the rhythm under it, inside the hero; no 3D switch beside the heart, whose tap opens its menu. The bank's line, and the
     two checks of its dots when it wrapped, went with the line. */
  await page.evaluate(()=>{S.srs={};homePage=0;S.screen='home';render();});
  await still('hero, nothing due');
  const hero=await page.evaluate(()=>{
    const r=s=>{const e=document.querySelector(s);return e?e.getBoundingClientRect():null;};
    const rhythm=r('#homePage0 .hero-rhythm-label'), title=r('#homePage0 .hero-h1'), greet=r('#homePage0 .hero-greet'), live=r('#homePage0 .hero-live');
    const loose=[...document.querySelectorAll('#homePage0 .hero-tool')].filter(b=>!b.closest('#heroMenu')&&b.offsetWidth>0).length;
    return {entry:!!document.getElementById('atlasExplore'),
      order:!!(rhythm&&title&&greet)&&greet.bottom<=title.top+1&&rhythm.top>=title.bottom-1,
      inside:!!(title&&live&&rhythm&&greet)&&rhythm.bottom<=live.bottom+1&&greet.top>=live.top,
      line:!!document.querySelector('#homePage0 .hero-line'),
      loose, menuHidden:document.getElementById('heroMenu')?.hidden};
  });
  ok('the welcome, the greeting under it, then the rhythm, all inside the hero, and no line of counts or 3D switch',hero.order&&hero.inside&&!hero.line&&!hero.entry,JSON.stringify(hero));
  ok('no round tool stands beside the heart; they are in its menu, closed',hero.loose===0&&hero.menuHidden===true,JSON.stringify(hero));
  await page.setViewportSize({width:1180,height:820}); await page.evaluate(()=>homeGo(0,false)); await still('the hero back at 1180x820');
  await page.locator('#heroHeartBtn').click();
  const opened=await page.evaluate(()=>{const m=document.getElementById('heroMenu'),b=document.getElementById('heroHeartBtn');
    const items=[...m.querySelectorAll('button')].filter(x=>!x.hidden).map(x=>({t:x.textContent.trim(),h:Math.round(x.getBoundingClientRect().height)}));
    return {open:!m.hidden&&m.offsetHeight>0,expanded:b.getAttribute('aria-expanded'),items};});
  ok('a tap on the heart opens its menu: motion and the chambers, each 44px tall',opened.open&&opened.expanded==='true'&&
     opened.items.some(i=>/motion/i.test(i.t))&&opened.items.some(i=>/chambers/i.test(i.t))&&opened.items.every(i=>i.h>=44),JSON.stringify(opened));
  await page.keyboard.press('Escape');
  const esc=await page.evaluate(()=>({hidden:document.getElementById('heroMenu').hidden,focus:document.activeElement&&document.activeElement.id}));
  ok('Escape closes it and gives focus back to the heart',esc.hidden===true&&esc.focus==='heroHeartBtn',JSON.stringify(esc));
  await page.locator('#heroHeartBtn').click();
  await page.mouse.click(5,5);
  ok('and a tap anywhere else closes it',await page.evaluate(()=>document.getElementById('heroMenu').hidden===true));

  head('Home on an iPad: a heart the hero\'s height, the doors beside Apex, nothing moving under the glass');
  /* The owner's iPad (November 2026): the heart was a thumbnail in the hero's corner, the pearl's figure a band that cut its
     caption at the card's edge, an empty band was kept under the doors for Apex, the pearl's heading stood at 48px, and
     the aurora drifting under every glass surface had them blurred again each frame. Each is measured here, at an iPad
     upright and on its side, with a pearl that has a figure and a caption as long as the owner's. */
  const ipad=async(w,h)=>{
    await page.setViewportSize({width:w,height:h});
    /* The everyday Home: the first-day welcome card takes a row of its own until it is dismissed (verify-pearl does the same). */
    /* Motion playing: paused, Home stops everything that moves (.atlas-paused), so an aurora drifting under the glass would
       read as still. Played here, and said with the measurement. */
    await page.evaluate(()=>{ if(atlasPaused) toggleAtlasMotion(); try{ dismissHello(); }catch(_){} const f=pearlAll().find(p=>p.figKey); if(f){ pearlCurrent=f; pearlPicked=null; } homePage=0; S.screen='home'; render(); });
    await still(`Home at ${w}x${h}`);
    await page.evaluate(()=>pearlFit());
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    return page.evaluate(()=>{
      const R=s=>{const e=document.querySelector(s); if(!e) return null; const b=e.getBoundingClientRect(); return {top:b.top,bottom:b.bottom,left:b.left,right:b.right,width:b.width,height:b.height};};
      const hero=R('#homePage0 .hero-live'), heart=R('#homePage0 .hero-heart-3d');
      const apex=R('#homePage0 .home-door-apex'), labs=R('#homePage0 .home-door-labs'), brain=R('#homePage0 .home-door-mastery');
      const pager=document.getElementById('homePages'), aur=getComputedStyle(pager,'::before');
      const under=document.getAnimations().filter(a=>a.playState==='running'&&a.effect&&a.effect.target===pager).map(a=>a.animationName||'?');
      return {hero:hero&&Math.round(hero.height), heart:heart&&Math.round(heart.height),
        doorsRow:!!apex&&!!labs&&!!brain&&apex.top<labs.bottom&&apex.bottom>labs.top&&apex.top<brain.bottom&&apex.bottom>brain.top,
        doorsClear:!!apex&&!!labs&&!!brain&&brain.right<=labs.left&&labs.right<=apex.left,
        aurora:aur.animationName, under, moving:!atlasPaused&&!matchMedia('(prefers-reduced-motion: reduce)').matches, heading:parseFloat(getComputedStyle(document.getElementById('pearlConcept')).fontSize)};
    });
  };
  /* The reduced-motion section above leaves it on for the rest of the suite; motion is measured here without it, and it is
     put back after. */
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const [w,h,upright] of [[820,1180,true],[1180,820,false]]) {
    const m=await ipad(w,h), at=`${w}x${h}`;
    if (upright) ok(`${at}: the heart stands the hero's height, not a thumbnail in its corner`,m.heart>=0.8*m.hero,JSON.stringify({hero:m.hero,heart:m.heart}));
    /* The figure strip's two checks went with the pearl's figure (December 2026). */
    ok(`${at}: Brain, Labs and Apex share a row and keep separate hit areas`,m.doorsRow&&m.doorsClear,JSON.stringify({row:m.doorsRow,clear:m.doorsClear}));
    ok(`${at}: with Home's motion playing (precondition)`,m.moving,JSON.stringify({moving:m.moving}));
    ok(`${at}: nothing animates under the glass: the aurora stands still`,m.moving&&m.aurora==='none'&&m.under.length===0,JSON.stringify({aurora:m.aurora,under:m.under}));
    ok(`${at}: the pearl's heading is a card's heading, 32px at most`,m.heading>0&&m.heading<=32,String(m.heading));
  }
  /* A short iPad on its side (December 2026): the question of the day's five options were 12px taller than its card at
     1024x768, and the last scrolled under the actions. Measured on the everyday Home, the first-day welcome dismissed, as
     above; with the welcome still taking its row the card is shorter and its options scroll (said in the PR). */
  await page.setViewportSize({width:1024,height:768}); await page.evaluate(()=>{ try{ dismissHello(); }catch(_){} homePage=0; S.screen='home'; render(); });
  await still('Home at 1024x768');
  const dq=await page.evaluate(()=>{ const b=document.querySelector('#dailyQ .dq-body'), o=[...document.querySelectorAll('#dailyQ .dq-opt')];
    return b?{room:b.clientHeight,needs:b.scrollHeight,opts:o.length,tall:o.map(x=>Math.round(x.getBoundingClientRect().height))}:null; });
  ok('1024x768: the question of the day shows every option without scrolling its card, each a finger tall',
     !!dq&&dq.opts>=2&&dq.needs<=dq.room+1&&dq.tall.every(h=>h>=44),JSON.stringify(dq));
  /* The check above measures the question the day picks (DailyQ.pick hashes the date), so it passed on most days and failed
     on the days that picked one of the bank's longest stems (December 2026: 10 of the synthetic bank's 115, 18px over).
     Every question the day can pick is measured here, each painted in turn and the day's own put back unsaved. */
  const every=await page.evaluate(async()=>{ const was=dailyRec, out=[];
    for (const q of dailyList()) { dailyRec=Object.assign({},was,{day:todayISO(),id:q.id,picked:null}); dailyPaint();
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      const b=document.querySelector('#dailyQ .dq-body'), o=[...document.querySelectorAll('#dailyQ .dq-opt')];
      out.push({id:q.id,shown:!!b&&document.querySelector('#dailyQ .dq-stem')!=null,room:b?b.clientHeight:0,needs:b?b.scrollHeight:0,
        short:o.filter(x=>x.getBoundingClientRect().height<44).length,opts:o.length}); }
    dailyRec=was; dailyPaint(); return out; });
  const misfit=every.filter(x=>!x.shown||x.opts<2||x.needs>x.room+1||x.short);
  ok('1024x768: every question the day can pick shows all its options without scrolling its card, each a finger tall',
     every.length>=20&&misfit.length===0,JSON.stringify({questions:every.length,misfit:misfit.length,worst:misfit.slice(0,3)}));
  // Exercise the stem and option limits together even on banks with only short choices.
  const longCard = await page.evaluate(() => {
    const sample = { id: 'layout-probe', ci: 0, s: 'clinical observation '.repeat(11).trim(),
      o: [...'ABCDE'].map(l => ({ l, t: 'example option '.repeat(4) + 'example' })) };
    const [item] = DailyQ.eligible([sample]);
    if (!item) return null;
    const card = document.getElementById('dailyQ');
    card.outerHTML = DailyQ.html(item, {}, todayISO(), { e, icon, hasPeers });
    const body = document.querySelector('#dailyQ .dq-body');
    const heights = [...body.querySelectorAll('.dq-opt')].map(el => el.getBoundingClientRect().height);
    const result = { room: body.clientHeight, needs: body.scrollHeight, heights };
    dailyPaint();
    return result;
  });
  ok('1024x768: a long eligible stem and five wrapped options fit together',
     longCard && longCard.room > 0 && longCard.needs <= longCard.room + 1 &&
     longCard.heights.length === 5 && longCard.heights.every(h => h >= 44), JSON.stringify(longCard));
  /* The first day (the owner's choice, December 2026): the welcome took its row from the pearl and the question, and the
     question's options scrolled in a card 109px short at 1024x768. Beside a pearl the welcome now takes the question's
     place, and Got it brings the question in, the keyboard on its first option. Nothing is squeezed and nothing scrolls. */
  for (const [w,h] of [[1024,768],[1180,820],[820,1180]]) {
    await page.setViewportSize({width:w,height:h});
    await page.evaluate(()=>{ try{ localStorage.removeItem('accsap12.welcomed'); }catch(_){} homePage=0; S.screen='home'; render(); });
    await still(`the first day's Home at ${w}x${h}`);
    const first=await page.evaluate(()=>{ const hi=document.querySelector('#homeDuo > #homeHello'), pg=document.getElementById('homePage0');
      return {paired:!!hi&&hi.getBoundingClientRect().height>0,question:!!document.getElementById('dailyQ'),row:!!document.querySelector('#homePage0 .home-wrap > #homeHello'),
        scrolls:pg.scrollHeight-pg.clientHeight}; });
    ok(`${w}x${h}, the first day: the welcome stands in the question of the day's place beside the pearl, and the page does not scroll`,
       first.paired&&!first.question&&!first.row&&first.scrolls<=1,JSON.stringify(first));
    await page.locator('#homeHello .hello-x').focus(); await page.keyboard.press('Enter');
    await page.waitForFunction(()=>!document.getElementById('homeHello')&&!!document.getElementById('dailyQ'),null,{timeout:3000}).catch(()=>{});
    await still(`the welcome dismissed at ${w}x${h}`);
    const after=await page.evaluate(()=>{ const b=document.querySelector('#dailyQ .dq-body'), pg=document.getElementById('homePage0'), a=document.activeElement;
      return {gone:!document.getElementById('homeHello'),question:!!b,room:b&&b.clientHeight,needs:b&&b.scrollHeight,scrolls:pg.scrollHeight-pg.clientHeight,
        focus:!!a&&a.classList.contains('dq-opt')&&a.dataset.opt==='0'}; });
    ok(`${w}x${h}: Got it brings the question in, every option on screen, and the page still does not scroll`,
       after.gone&&after.question&&after.needs<=after.room+1&&after.scrolls<=1,JSON.stringify(after));
    ok(`${w}x${h}: and the keyboard is on the question's first option, not lost to the page`,after.focus,JSON.stringify(after));
  }
  /* The iPad mini upright (the owner's choice, December 2026): side by side the question needed about 300px and the pearl's
     longer notes about 414px of the row's 696, so the two share one card there and a switch chooses which is shown. */
  await page.setViewportSize({width:744,height:1000});
  await page.evaluate(()=>{ try{ dismissHello(); }catch(_){} duoShow('p'); homePage=0; S.screen='home'; render(); });
  await still('Home on an iPad mini upright');
  const duoState=()=>page.evaluate(()=>{ const d=document.getElementById('homeDuo'), t=d&&d.querySelector('.duo-tabs'), pc=document.getElementById('pearlCard'),
      q=document.getElementById('dailyQ'), b=q&&q.querySelector('.dq-body'), a=q&&q.querySelector('.dq-actions'), pg=document.getElementById('homePage0');
    return {tabs:!!t&&t.offsetHeight>0,pressed:t?[...t.querySelectorAll('.duo-tab')].map(x=>x.getAttribute('aria-pressed')):null,
      pearl:pc?Math.round(pc.getBoundingClientRect().width):0,duo:d?Math.round(d.getBoundingClientRect().width):0,
      question:!!q&&q.offsetHeight>0,fits:!!b&&b.scrollHeight<=b.clientHeight+1,oneRow:!!a&&a.offsetHeight<=50,scrolls:pg.scrollHeight-pg.clientHeight}; });
  const mp=await duoState();
  ok('744x1000: the pearl and the question share one card, the switch on the pearl, the pearl the card\'s whole width, the page not scrolling',
     mp.tabs&&mp.pressed&&mp.pressed.join()==='true,false'&&mp.pearl>=mp.duo-2&&!mp.question&&mp.scrolls<=1,JSON.stringify(mp));
  await page.locator('.duo-tab[data-view="q"]').click(); await still('the question on an iPad mini');
  const mq=await duoState();
  ok('744x1000: the switch brings the question in: every option on screen, its ways on in one row, the pearl put away, the page not scrolling',
     mq.question&&mq.fits&&mq.oneRow&&mq.pearl===0&&mq.pressed&&mq.pressed.join()==='false,true'&&mq.scrolls<=1,JSON.stringify(mq));
  await page.evaluate(()=>duoShow('p'));
  for (const [w,h] of [[820,1180],[1024,768]]) {
    await page.setViewportSize({width:w,height:h}); await page.evaluate(()=>{ homePage=0; S.screen='home'; render(); }); await still(`Home at ${w}x${h}, the switch`);
    const o=await duoState();
    ok(`${w}x${h}: no switch, the pearl and the question side by side`,!o.tabs&&o.question&&o.pearl>0&&o.pearl<o.duo-100,JSON.stringify(o));
  }
  /* The narrow hero on its side (December 2026): the title, wider than the hero's text column, ran 22 to 60px under the
     heart's top from 1024 to 1280px wide. The heart now starts under it. The greeting above the title changes with the
     hour, and the longest, before 5 a.m., wrapped and put the title under the heart's top, so a run of this before 5
     failed and one after passed: each of the day's greetings is put in its place and measured, whatever the clock says,
     and the greeting itself must end inside the hero, above the heart. Since December 2026 the greeting is the heading
     itself, large, under the welcome: each greeting is put in the heading and measured with the welcome above it. */
  /* Home with no pearl (docs/PUBLIC-APP.md): a bank with no notes, as every bank imported in the public app is. On an iPad
     on its side the question and the introduction ran under the hero, and upright they stood in the left half of the
     page. The page's pearlNow() says there is none, as it does with no notes, and is put back after. */
  await page.evaluate(()=>{ window.__realPearlNow=pearlNow; pearlNow=()=>null; try{ dismissHello(); }catch(_){} });
  for (const [w,h] of [[1180,820],[1366,1024],[1024,768],[820,1180]]) {
    await page.setViewportSize({width:w,height:h}); await page.evaluate(()=>{ homePage=0; S.screen='home'; render(); });
    await still(`Home with no pearl at ${w}x${h}`);
    const np=await page.evaluate(()=>{ const box=el=>{ const r=el&&el.getBoundingClientRect(); return r&&r.width>0?{l:r.left,r:r.right,t:r.top,b:r.bottom}:null; };
      const a=box(document.querySelector('#homePage0 .home-without-pearl')), hero=box(document.querySelector('#homePage0 .hero-live')),
        wrap=box(document.querySelector('#homePage0 .home-wrap'));
      if(!a||!hero||!wrap) return {missing:{block:!!a,hero:!!hero,wrap:!!wrap}};
      const over=Math.max(0,Math.min(a.r,hero.r)-Math.max(a.l,hero.l))*Math.max(0,Math.min(a.b,hero.b)-Math.max(a.t,hero.t));
      return {over:Math.round(over),width:Math.round(a.r-a.l),wrap:Math.round(wrap.r-wrap.l)}; });
    ok(`${w}x${h}, no pearl: the question and the introduction do not run under the hero`,np.over===0,JSON.stringify(np));
    if (h>w) ok(`${w}x${h}, no pearl: and they take the page's whole width, not its left half`,np.width>=np.wrap-2,JSON.stringify(np));
  }
  await page.evaluate(()=>{ pearlNow=window.__realPearlNow; homePage=0; S.screen='home'; render(); });

  for (const [w,h] of [[1024,768],[1180,820],[1280,800]]) {
    await page.setViewportSize({width:w,height:h}); await page.evaluate(()=>{ homePage=0; S.screen='home'; render(); });
    await still(`the hero's title at ${w}x${h}`);
    /* Each hour is drawn by the page itself, its clock set to that hour, so the heading is the one it would draw then, the
       long greeting's smaller size with it; the clock is put back after. */
    const t=await page.evaluate(async()=>{ const out=[], was=HOME_ENV.hour;
      const rects=el=>{ const g=document.createRange(); g.selectNodeContents(el); return [...g.getClientRects()].filter(q=>q.width>0); };
      try {
        for(const hour of [0,5,12,17,22]){
          HOME_ENV.hour=()=>hour; renderNow(); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          const h=document.querySelector('#homePage0 .hero-h1'), s=document.getElementById('heroHeart3dSlot'),
            gr=document.querySelector('#homePage0 .hero-greet'), live=document.querySelector('#homePage0 .hero-live');
          if(!h||!s||!gr||!live) return null;
          const r=s.getBoundingClientRect(), L=live.getBoundingClientRect(), pad=parseFloat(getComputedStyle(live).paddingRight)||0;
          const rs=rects(h), gs=rects(gr);
          out.push({hour,text:h.textContent,lines:rs.length,greetLines:gs.length,
            over:Math.round(Math.max(0,...rs.concat(gs).map(q=>Math.min(q.right,r.right)-Math.max(q.left,r.left)>0?Math.min(q.bottom,r.bottom)-Math.max(q.top,r.top):0))),
            outside:Math.round(Math.max(0,...rs.concat(gs).map(q=>q.right-(L.right-pad))))});
        }
      } finally { HOME_ENV.hour=was; renderNow(); }
      return out; });
    const worst=t&&(t.find(x=>!(x.lines>0&&x.over<=0&&x.outside<=0))||(new Set(t.map(x=>x.text)).size<4&&{texts:t.map(x=>x.text)}));
    ok(`${w}x${h}: each of the day's greetings, as the hero's heading under the welcome, stands clear of the heart, inside the hero`,!!t&&t.length===5&&!worst,JSON.stringify(worst||t&&t[0]));
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({width:1180,height:820}); await page.evaluate(()=>homeGo(0)); await still('Home back at 1180x820');

  head('the live wallpaper behind Home');
  /* Chosen in Settings (Home heart; the owner's choice, December 2026): a scene drawn behind Home's cards. What is measured:
     it draws and moves on Home's own page (its pace is verify-heroheart-pure's); it stops, with one frame left standing,
     while motion is paused or Reduce Motion is on, and stops on Brain; with one on, every word on Home sits on a solid
     ground and nothing on Home blurs what is behind it, so no glass is blurred again each frame (the aurora above); and
     None takes it all away. Each scene in a light and a dark theme, since two draw differently in each. */
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const wallAt = (kind, theme) => page.evaluate(async ([kind, theme]) => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    if (atlasPaused) toggleAtlasMotion();
    setTheme(theme); setHomeWallpaper(kind); homePage = 0; S.screen = 'home'; render();
    await wait(700);
    const host = document.getElementById('homePages'), cv = host && host.querySelector('canvas.home-wall');
    const inked = () => { if (!cv) return 0; const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n / (d.length / 4); };
    const pixels = () => cv ? Array.from(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data.filter((_, i) => i % 97 === 0)).join() : '';
    /* The frames the browser gives the page in the same second, counted alongside: the scene is held to those, up to its
       cap, rather than to a fixed rate, which measured the machine (CI's WebKit gave the whole page 6 or 7 a second, its
       hearts drawn in software, and a floor of 10 failed a scene that drew at every one of them). */
    let ticks = 0, counting = true; const tick = () => { if (!counting) return; ticks++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    const f0 = Wallpaper.state().frames, t0 = performance.now(); const p0 = pixels(); await wait(1000); counting = false;
    const moving = { frames: Wallpaper.state().frames - f0, ticks, ms: Math.round(performance.now() - t0), changed: pixels() !== p0, running: Wallpaper.state().running };
    const alpha = el => { const m = /rgba?\(([^)]+)\)/.exec(getComputedStyle(el).backgroundColor); if (!m) return 0; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return p.length > 3 ? p[3] : 1; };
    const pg = document.getElementById('homePage0'), loose = [];
    for (const el of pg.querySelectorAll('*')) {
      if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
      let n = el, solid = false; while (n && n !== host) { if (alpha(n) >= 1) { solid = true; break; } n = n.parentElement; }
      if (!solid) loose.push((el.className || el.tagName) + ': ' + el.textContent.trim().slice(0, 24));
    }
    const blur = [...pg.querySelectorAll('*')].filter(e => { const c = getComputedStyle(e); return (c.backdropFilter && c.backdropFilter !== 'none') || (c.webkitBackdropFilter && c.webkitBackdropFilter !== 'none'); }).map(e => e.className).slice(0, 4);
    const under = cv && getComputedStyle(cv).zIndex === '0' && getComputedStyle(document.getElementById('homePager')).zIndex === '1' && host.firstElementChild === cv;
    toggleAtlasMotion(); await wait(150); const pf = Wallpaper.state().frames, pp = pixels(); await wait(500);
    const paused = { running: Wallpaper.state().running, frames: Wallpaper.state().frames - pf, same: pixels() === pp, inked: inked() };
    toggleAtlasMotion();
    homeGo(1, false); await wait(900); const onBrain = { running: Wallpaper.state().running, shown: cv && getComputedStyle(cv).visibility }; homeGo(0, false); await wait(600);
    return { kind: Wallpaper.state().kind, dark: Wallpaper.state().dark, has: !!cv && host.classList.contains('has-wall'), inked: inked(), under, moving, loose, blur, paused, onBrain };
  }, [kind, theme]);
  for (const [kind, theme] of [['dusk', 'daylight'], ['aurora', 'midnight'], ['aurora', 'flexoki'], ['fireflies', 'mocha'], ['fireflies', 'amber']]) {
    const w = await wallAt(kind, theme), at = `${kind} in ${theme}`;
    ok(`${at}: drawn on a canvas under the pager, the whole of it painted`, w.kind === kind && w.has && w.under && w.inked > .99, JSON.stringify({ kind: w.kind, has: w.has, under: w.under, inked: w.inked }));
    ok(`${at}: in the theme's own light`, w.dark === ['midnight', 'mocha'].includes(theme), String(w.dark));
    /* Its cap is held in verify-heroheart-pure: here the page costs more than a 30th of a second a frame, so a cap taken
       away was not seen (December 2026). What is held here is that it keeps up with the browser's own frames. */
    ok(`${at}: it moves on Home, drawing at the frames the page is given, up to 30 a second`,
       w.moving.running && w.moving.changed && w.moving.frames >= 2 && w.moving.frames >= Math.min(w.moving.ticks, 30) - 2, JSON.stringify(w.moving));
    ok(`${at}: every word on Home sits on a solid ground, none on the scene`, w.loose.length === 0, w.loose.slice(0, 3).join(' | '));
    ok(`${at}: nothing on Home blurs what is behind it, so no glass is blurred again each frame`, w.blur.length === 0, w.blur.join(' | '));
    ok(`${at}: paused, it stops, and its last frame stays`, !w.paused.running && w.paused.frames === 0 && w.paused.same && w.paused.inked > .99, JSON.stringify(w.paused));
    ok(`${at}: on Brain it stops and is not shown`, !w.onBrain.running && w.onBrain.shown === 'hidden', JSON.stringify(w.onBrain));
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reducedWall = await page.evaluate(async () => { setHomeWallpaper('aurora'); homePage = 0; S.screen = 'home'; render(); await new Promise(r => setTimeout(r, 600));
    const f = Wallpaper.state().frames; await new Promise(r => setTimeout(r, 600)); return { running: Wallpaper.state().running, frames: Wallpaper.state().frames, more: Wallpaper.state().frames - f }; });
  ok('with Reduce Motion on, the scene is a still frame: drawn once, then nothing moves', !reducedWall.running && reducedWall.frames >= 1 && reducedWall.more === 0, JSON.stringify(reducedWall));
  const noWall = await page.evaluate(async () => { setHomeWallpaper('none'); setTheme('daylight'); render(); await new Promise(r => setTimeout(r, 400));
    const host = document.getElementById('homePages'); return { canvas: !!host.querySelector('canvas.home-wall'), cls: host.classList.contains('has-wall'), state: Wallpaper.state().kind, saved: localStorage.getItem('systole.wallpaper') }; });
  ok('None takes the scene away, and Home is as it was', !noWall.canvas && !noWall.cls && noWall.state === 'none' && noWall.saved === 'none', JSON.stringify(noWall));
  await still('Home without a wallpaper');

  head('the capsule and the lab tiles: the review of the revamp\'s phases 0 to 4 (T5.6)');
  /* What the December review of the revamp's first phases found (docs/UI-REVAMP.md, T5.6), one check each. A precondition
     wait, never the claim: the screen at rest. */
  /* The live-wallpaper section leaves reduced motion on. Under it the indicator has no transition and a screen change no
     view transition, so the first and fourth defects cannot show: this block runs with motion allowed, and puts back what
     it found. */
  const reducedWas = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  try {
    await page.setViewportSize({ width: 1180, height: 820 });
    const rest = async l => { await settled(page, () => !window.__vtLive && !homeTween, { label: l }); await quiet(page); };
    await page.evaluate(() => goMemory()); await rest('Memory');
    /* buildNav draws a fresh indicator on every render: placed with its transition on, it grew from the capsule's left edge
       each time, the lit item unmoved. */
    const redraw = await page.evaluate(() => new Promise(res => { renderNow(); requestAnimationFrame(() => {
      const i = document.querySelector('#gnav .gnav-ind'); res({ lit: !!document.querySelector('#gnav [aria-current="page"]'), moving: i ? i.getAnimations().map(a => a.transitionProperty) : null, w: i ? Math.round(i.getBoundingClientRect().width) : 0 }); }); }));
    ok('Memory redrawn: the lit capsule stays where it is, nothing animates, and it is drawn at its width', redraw.lit && Array.isArray(redraw.moving) && redraw.moving.length === 0 && redraw.w > 0, JSON.stringify(redraw));
    /* A glide passes pages that are not the target: they lit the capsule, folded the search and hid the back buttons on the way. */
    let glide;
    {
    await page.evaluate(() => goHome()); await rest('Home'); await page.evaluate(() => homeGo(2, false)); await rest('Labs');
    glide = await page.evaluate(() => new Promise(res => { const seq = [], gnav = [];
      document.querySelector('#gnav [data-go="brain"]').click();
      const t = () => { const g = document.getElementById('gnav'), v = g && !g.hidden ? ((g.querySelector('[aria-current="page"]') || {}).dataset || {}).go || 'none' : 'hidden';
        if (seq[seq.length - 1] !== v) seq.push(v); const h = document.body.classList.contains('has-gnav'); if (gnav[gnav.length - 1] !== h) gnav.push(h);
        if (homeTween) requestAnimationFrame(t); else res({ seq, gnav, glided: !!(homeLastGo && homeLastGo.glide) }); };
      requestAnimationFrame(t); }));
    await rest('Brain');
    }
    ok('Labs to Brain by the capsule: it lights Brain alone through the whole glide, and stays shown', glide.glided && glide.seq.join() === 'brain' && glide.gnav.join() === 'true', JSON.stringify(glide));
    /* Home's bar was still styled for Home when the capsule measured its room on the way out, so a screen reached from Home
       could keep a capsule too wide for it. 748 and 760 were where the verdicts differed, the session score showing. */
    await page.evaluate(() => { S.sessionTotal = 10; S.sessionCorrect = 7; });
    try {
      for (const w of [748, 760]) {
        await page.setViewportSize({ width: w, height: 900 });
        const fit = () => page.evaluate(() => { const g = document.getElementById('gnav'); return g ? (g.hidden ? 'hidden' : g.classList.contains('compact') ? 'compact' : 'labels') : 'none'; });
        await page.evaluate(() => { homePage = 2; goHome(); }); await rest(w + ': Labs');
        await page.evaluate(() => goMemory()); await rest(w + ': Memory from Labs'); const fromHome = await fit();
        await page.evaluate(() => goStudy()); await rest(w + ': Chapters'); await page.evaluate(() => goMemory()); await rest(w + ': Memory from Chapters'); const fromChapters = await fit();
        ok(`${w}px, the session score showing: Memory reached from Home has the capsule it has reached from Chapters`, fromHome !== 'none' && fromHome === fromChapters, JSON.stringify({ fromHome, fromChapters }));
      }
    } finally { await page.evaluate(() => { S.sessionTotal = 0; S.sessionCorrect = 0; }); await page.setViewportSize({ width: 1180, height: 820 }); }
    /* From another screen, the new header's item takes focus, not the old one the redraw removes. */
    await page.evaluate(() => goStudy()); await rest('Chapters');
    await page.focus('#gnav [data-go="labs"]'); await page.keyboard.press('Enter'); await rest('Labs from Chapters');
    const focus = await settled(page, () => { const a = document.activeElement; return a && a.closest && a.closest('#gnav') && a.dataset.go === 'labs' ? { ok: true } : null; }, { timeout: 4000, label: 'focus on the capsule' }).then(() => ({ ok: true }), () => page.evaluate(() => { const a = document.activeElement; return { ok: false, screen: S.screen, page: homePage, active: a === document.body ? 'body' : a.tagName + '.' + a.className }; }));
    ok('Chapters, the capsule\'s Labs pressed by keyboard: Home opens on Labs and focus is on the new capsule\'s Labs', focus.ok && await page.evaluate(() => S.screen === 'home' && homePage === 2), JSON.stringify(focus));
    /* Contrast on what is drawn, a focus ring (3:1, WCAG 1.4.11) and each tool's icon (3:1, a graphic) on the wash it sits on. */
    const themeWas = await page.evaluate(() => S.theme);
    try {
      for (const theme of ['daylight', 'midnight', 'contrast']) {
        await page.evaluate(t => setTheme(t), theme); await page.evaluate(() => { homePage = 2; goHome(); }); await rest(theme + ': Labs');
        await page.keyboard.press('Shift');
        const c = await page.evaluate(() => {
          const rgba = c => { const m = c.match(/[\d.]+/g).map(Number), col = /^color\(/.test(c); return [...m.slice(0, 3).map(x => col ? x * 255 : x), m.length > 3 ? m[3] : 1]; };
          const L = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
          const ratio = (a, b) => { const x = L(a), y = L(b); return +((Math.max(x, y) + .05) / (Math.min(x, y) + .05)).toFixed(2); };
          const opaque = el => { while (el) { const v = rgba(getComputedStyle(el).backgroundColor); if (v[3] === 1) return v; el = el.parentElement; } return [255, 255, 255, 1]; };
          const card = document.querySelector('#homePage2 .lab-card'); card.focus({ preventScroll: true });
          const ring = card.matches(':focus-visible') ? ratio(rgba(getComputedStyle(card).outlineColor), opaque(card.parentElement)) : null;
          const icons = {};
          for (const d of document.querySelectorAll('#homePage2 .lab-doors .door')) { const ic = d.querySelector('.door-ic'); if (!ic) continue;
            const w = rgba(getComputedStyle(ic).backgroundColor), base = opaque(d);
            icons[d.dataset.action] = ratio(rgba(getComputedStyle(ic).color), base.slice(0, 3).map((v, i) => v * (1 - w[3]) + w[i] * w[3])); }
          card.blur(); return { theme: themeDef().id, ring, icons };
        });
        const low = Object.entries(c.icons).filter(([, r]) => r < 3);
        ok(`${theme}: a lab card's keyboard ring is 3:1 on the page, and every tool's icon 3:1 on its tile`, c.theme === theme && c.ring !== null && c.ring >= 3 && Object.keys(c.icons).length >= 4 && low.length === 0, JSON.stringify(c));
      }
    } finally { await page.evaluate(t => setTheme(t), themeWas); }
  } finally { await page.emulateMedia({ reducedMotion: reducedWas ? 'reduce' : 'no-preference' }); }

  head('the review on Brain');

  /* Home's session strip, with its Start, Continue and Review, is gone (the owner's choice, November 2026); what is due is
     reviewed from the Brain page, by its Review, which is the review session Chapters starts too: every card due, then
     new questions, twenty in all, dealt by reviewDeck (docs/ROADMAP.md, S6). */
  const wanted=await page.evaluate(()=>{S.srs={};for(const q of POOL.slice(0,2)) S.srs[q.id]={due:todayISO(),stability:1,reps:1,last:todayISO()};
    homePage=0;S.screen='home';render();return {due:dueQuestions().map(q=>q.id),queue:reviewQueue(20).map(q=>q.id)};});
  await still('two due cards');
  ok('Home has no session strip',await page.evaluate(()=>!document.querySelector('.atlas-session')));
  await page.evaluate(()=>homeGo(1,false)); await still('Brain with two due cards');
  await page.locator('#homePage1 [data-action="startDue"]').click();

  await settled(page,()=>!window.__vtLive&&S.screen!=='home',{label:'due action'});
  const actual=await page.evaluate(()=>({screen:S.screen,ids:S.questions.map(q=>q.id),mode:S.mode}));
  const sorted=a=>JSON.stringify([...a].sort());
  ok('Brain\'s Review opens the review session: both cards due, and new questions to twenty, each once',wanted.due.length===2&&actual.screen==='quiz'&&actual.mode==='due'&&actual.ids.length===20&&new Set(actual.ids).size===20
     &&wanted.due.every(id=>actual.ids.includes(id))&&sorted(actual.ids)===sorted(wanted.queue),JSON.stringify({count:actual.ids.length,due:wanted.due.filter(id=>actual.ids.includes(id)).length}));

  head('hygiene');
  ok('the page threw nothing', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
