#!/usr/bin/env node
'use strict';
/*
 * Contact sheets for design review (docs/DESIGN-PLAN.md, F4): screens × themes × sizes, one sheet per screen.
 *
 *   node tools/design-shots.js [build.html] [--screens home,brain,labs,stats,study,quiz]
 *        [--themes daylight,paper,midnight,ink] [--sizes 1180x820,820x1180,390x844] [--history [--days 42]] [--out dir]
 *   SYSTOLE_ENGINE=webkit node tools/design-shots.js --history
 *
 * Each shot is clipped below the header, so the owner's name in the brand line is never in a sheet. --history first
 * plays six weeks of study into the page through its own code (tests/_study-history.js), so Brain, Progress, the due
 * chips and the plan draw real shapes, and stops if the page did not take it. Motion is reduced, so a sheet is the same
 * picture twice. A review aid for design work and its PRs: it asserts nothing about the app and is never a gate.
 *
 * Writes <out>/<screen>.png (default build/design-shots/, which Git ignores) and prints each path.
 */
const fs = require('fs');
const path = require('path');
const { launch, engineName } = require('../tests/_engine');
const { booted } = require('../tests/_render');
const { seedHistory } = require('../tests/_study-history');

const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf('--' + name); return i < 0 ? dflt : argv[i + 1]; };
const list = (name, dflt) => String(flag(name, dflt)).split(',').map(x => x.trim()).filter(Boolean);
const VALUED = ['--screens', '--themes', '--sizes', '--out', '--days'];
const target = path.resolve(argv.find((a, i) => !a.startsWith('--') && !VALUED.includes(argv[i - 1])) || 'build/synthetic/systole.html');
const screens = list('screens', 'home,brain,labs,stats,study,quiz');
const themes = list('themes', 'daylight,paper,midnight,ink');
const sizes = list('sizes', '1180x820,820x1180,390x844').map(s => s.split('x').map(Number));
const history = argv.includes('--history'), days = Number(flag('days', 42));
const out = path.resolve(flag('out', 'build/design-shots'));

/* How to reach each screen, by the page's own functions. */
const GO = {
  home: 'homeGo(0,false)', brain: 'homeGo(1,false)', labs: 'homeGo(2,false)',
  stats: 'goStats()', study: 'goStudy()', quiz: 'startQuiz()', lab: 'goLab()', echo: 'goEcho()', sessions: 'goSessions()',
};

(async () => {
  if (!fs.existsSync(target)) throw new Error(`no build at ${target}: make the synthetic one first (docs/BUILD.md)`);
  const bad = screens.filter(s => !GO[s]);
  if (bad.length) throw new Error(`unknown screen ${bad.join(', ')}; known: ${Object.keys(GO).join(', ')}`);
  fs.mkdirSync(out, { recursive: true });
  const browser = await launch();
  const shots = {};                                   // screen → [{label, png}]
  try {
    for (const [w, h] of sizes) for (const theme of themes) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, serviceWorkers: 'block', reducedMotion: 'reduce' });
      await ctx.addInitScript(t => { try {
        const s = JSON.parse(localStorage.getItem('accsap12.v2') || '{}') || {};
        if (s.theme !== t) { s.theme = t; localStorage.setItem('accsap12.v2', JSON.stringify(s)); }
      } catch (_) {} }, theme);
      const page = await ctx.newPage();
      await page.goto('file://' + target, { waitUntil: 'load' });
      await booted(page, { timeout: 90000 });
      await page.waitForFunction(() => !document.getElementById('splash'), null, { timeout: 20000 }).catch(() => {});
      if (history) {
        const did = await page.evaluate(seedHistory, { days, perDay: 22, seed: 7 });
        if (!(did.cards > 0 && did.rows > 0)) throw new Error('the page took no history: ' + JSON.stringify(did));
        if (w === sizes[0][0] && theme === themes[0]) console.log('history: ' + JSON.stringify(did));
      }
      for (const screen of screens) {
        if (/^homeGo/.test(GO[screen])) {
          // Home's pages move only once Home is drawn: going home renders inside a view transition.
          await page.evaluate(() => { if (S.screen !== 'home') goHome(); });
          await page.waitForFunction(() => !window.__vtLive && S.screen === 'home' && !!document.getElementById('homePager'), null, { timeout: 15000 });
        }
        await page.evaluate(GO[screen]);
        await page.waitForFunction(() => !window.__vtLive, null, { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(900);
        const top = await page.evaluate(() => { const n = document.getElementById('navbar'); const r = n && n.getBoundingClientRect(); return r ? Math.ceil(r.bottom) : 0; });
        const png = await page.screenshot({ clip: { x: 0, y: top, width: w, height: h - top } });
        (shots[screen] = shots[screen] || []).push({ label: `${theme} · ${w}×${h}`, png });
      }
      await ctx.close();
    }
    /* One sheet per screen, laid out by the browser itself: a grid of the shots, each with its label. */
    const sheet = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    const page = await sheet.newPage();
    for (const [screen, list] of Object.entries(shots)) {
      const cells = list.map(s => `<figure><img src="data:image/png;base64,${s.png.toString('base64')}"><figcaption>${s.label}</figcaption></figure>`).join('');
      await page.setContent(`<!doctype html><style>body{margin:0;padding:16px;background:#777;font:14px system-ui;color:#fff}
        h1{margin:0 0 12px;font-size:20px}main{display:grid;grid-template-columns:repeat(${themes.length},minmax(0,1fr));gap:12px;align-items:start}
        figure{margin:0}img{display:block;width:100%;height:auto;border-radius:6px}figcaption{margin-top:4px}</style>
        <h1>${screen}${history ? ' · seeded history' : ''} · ${engineName()}</h1><main>${cells}</main>`);
      await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
      const file = path.join(out, `${screen}.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log(file);
    }
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e.message || e); process.exit(1); });
