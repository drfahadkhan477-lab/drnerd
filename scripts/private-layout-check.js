#!/usr/bin/env node
/*
 * Real-content layout check, numbers only.
 *
 *   node scripts/private-layout-check.js [build/systole.html] [--pearls 60] [--engine chromium]   (WebKit, unless told)
 *
 * Public CI draws the app around an invented bank (scripts/synthetic-export.js),
 * whose notes are shaped like the owner's but are not them. This is the check
 * that runs on the owner's own build, before a deploy, where the licensed notes
 * are: it walks the first N pearls at six iPad windows and says whether Home or
 * Labs scrolls, whether Brain's overview fits the window (its Progress is below
 * it, and that page scrolls to it: verify-homepager holds both), whether Another
 * pearl gives one that is cut, and how the pearl headings were found.
 *
 * It prints counts and pixels, never a word of a note or a question (AGENTS.md:
 * suite output can quote licensed text; this is written so it cannot). Exit 1
 * when any of that is wrong, naming the window, so a deploy script can stop on it.
 */
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');

const args = process.argv.slice(2);
const flag = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const file = path.resolve(positional[0] || 'build/systole.html');
const PEARLS = +flag('--pearls', 60);
const ENGINE = flag('--engine', 'webkit');
/* A walk over no pearls measures nothing, and nothing measured is not a pass (found by review, #313). */
if (!Number.isInteger(PEARLS) || PEARLS < 1) { console.error('--pearls must be a whole number, 1 or more'); process.exit(2); }
const SIZES = [[834, 1100], [1194, 770], [1024, 1260], [1366, 950], [744, 1000], [1133, 700]];

(async () => {
  const pw = require('playwright');
  const browser = await pw[ENGINE].launch();
  const wrong = [];
  for (const [w, h] of SIZES) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 300000 });
    await page.waitForFunction(() => typeof S !== 'undefined' && !!document.querySelector('.hero-h1'), null, { timeout: 300000 });
    await page.evaluate(() => { try { dismissHello(); } catch (_) {} });
    const r = await page.evaluate(async n => {
      const over = () => {
        const pg = document.getElementById('homePage0');
        return Math.max(pg ? pg.scrollHeight - pg.clientHeight : 0, document.scrollingElement.scrollHeight - innerHeight);
      };
      const all = pearlAll();
      /* Measured in the faces the page is drawn in: before they load, a pearl is set in the fallback font's metrics. */
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      let scrolled = 0, px = 0, tried = 0, cut = 0, thumbs = 0, figs = 0;
      for (const p of all.slice(0, n)) {
        pearlCurrent = p; render();
        await new Promise(res => setTimeout(res, 120));
        pearlFit();
        const o = over(); tried++;
        if (o > 0) scrolled++;
        px = Math.max(px, o);
        /* Inside the card: the steps past the card's room (round five: a pearl never scrolls inside its card either). */
        const wrap = document.getElementById('pearlBody'), card = document.getElementById('pearlCard');
        if (wrap && wrap.firstElementChild && wrap.firstElementChild.offsetHeight > wrap.clientHeight + 1) cut++;
        if (document.getElementById('pearlFig')) { figs++; if (card.classList.contains('pearl-figthumb')) thumbs++; }
      }
      /* The walk above forces each pearl, so it counts the ones too long for this window. This is what a reader is given,
         asking for another: one that does not fit is passed over (pearlNext in src/app/home.js), so a pearl cut here is one
         a reader is shown cut. */
      let shownCut = 0;
      const nap = () => new Promise(res => setTimeout(res, 120));
      for (let k = 0; k < 30; k++) {
        pearlNext(); await nap();
        const wrap = document.getElementById('pearlBody');
        if (wrap && wrap.firstElementChild && wrap.firstElementChild.offsetHeight > wrap.clientHeight + 1) shownCut++;
      }
      /* Each page as it is when it is the one shown. Brain's overview ends with its last chapter. */
      const page = async i => { homeGo(i, false); await nap(); await nap(); return document.getElementById('homePage' + i); };
      const b = await page(1), last = b.querySelector('.brain-ch:last-child');
      const brain = last ? Math.max(0, Math.round(last.getBoundingClientRect().bottom - b.getBoundingClientRect().top + b.scrollTop - b.clientHeight)) : -1;
      const l = await page(2);
      return { pearls: all.length, tried, scrolled, worstPx: px, brain, labs: l.scrollHeight - l.clientHeight, cut, figs, thumbs, shownCut };
    }, PEARLS);
    const at = `${w}x${h}`;
    if (r.tried === 0) wrong.push(`${at}: the build has no pearls, so Home was not measured`);
    if (r.worstPx > 0) wrong.push(`${at}: Home scrolls by ${r.worstPx}px`);
    if (r.brain !== 0) wrong.push(r.brain < 0 ? `${at}: Brain has no overview` : `${at}: Brain's overview is ${r.brain}px too tall`);
    if (r.labs > 0) wrong.push(`${at}: Labs scrolls by ${r.labs}px`);
    if (r.shownCut > 0) wrong.push(`${at}: Another pearl gave ${r.shownCut} of 30 cut`);
    console.log(`${at}  home: ${r.scrolled}/${r.tried} pearls scroll, worst ${r.worstPx}px  brain's overview: ${r.brain}px over  labs: ${r.labs}px` +
      `  too long for this window: ${r.cut}  shown cut: ${r.shownCut}/30  figures as thumbnails: ${r.thumbs}/${r.figs}`);
    await page.close();
  }

  const page = await browser.newPage();
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 300000 });
  await page.waitForFunction(() => typeof S !== 'undefined' && typeof Pearl !== 'undefined', null, { timeout: 300000 });
  const h = await page.evaluate(() => {
    const all = pearlAll(), out = { pearls: all.length, fallback: 0, fragment: 0, fromPassage: 0, citeLeft: 0, stepOpensWithOr: 0, labels: {} };
    for (const p of all) {
      const c = p.concept || '';
      if (c === 'From your notes') out.fallback++;
      const parts = c.split(/\s*[,;]\s*/);
      if (parts.length > 1 && parts.every(x => !/\s/.test(x))) out.fragment++;
      if (c && c === Pearl.subject(p.text)) out.fromPassage++;
      if (/[a-z)\]]\.\d{1,3}(?=\s|$)/.test(p.text)) out.citeLeft++;
      if (Pearl.lesson(p.text).some(s => /^or\b/i.test((s.lead ? s.lead + ' ' : '') + s.text))) out.stepOpensWithOr++;
      for (const s of Pearl.lesson(p.text)) out.labels[s.label] = (out.labels[s.label] || 0) + 1;
    }
    return out;
  });
  console.log('step names: ' + Object.entries(h.labels).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log(`headings: ${h.pearls} pearls, ${h.fromPassage} named from the passage, ${h.fallback} "From your notes", ${h.fragment} fragments, ${h.citeLeft} with a reference number left, ${h.stepOpensWithOr} with a step opening "or"`);
  await browser.close();
  if (h.fragment > 0) wrong.push(`${h.fragment} pearl headings are fragments`);
  console.log(wrong.length ? 'FAIL  ' + wrong.join('; ') : 'PASS  Home and Labs do not scroll at any window, Brain\'s overview fits, and no pearl a reader is given is cut');
  process.exit(wrong.length ? 1 : 0);
})().catch(e => { console.error(e.message.split('\n')[0]); process.exit(2); });
