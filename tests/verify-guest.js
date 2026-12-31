#!/usr/bin/env node
/*
 * A guest's app, by tapping it: the questions, their answers, a pearl a day, Apex on an answered question, and no more.
 *
 *   node tests/verify-guest.js build/synthetic/systole.html
 *
 * The app is served from this machine, because a cookie needs an origin, and the cookie is the one the Worker sets
 * (src/worker/apex.js, held by tests/verify-worker.js). It measures:
 *   - a guest opens on their own screen, whose every button works for a guest, and which has no way to anywhere else;
 *   - a chapter opens, an option answers, and the explanation comes with no way to Echo Studio and no rating;
 *   - Apex is not offered before the answer and is after it, asks with no study tool, and is put away at the next question;
 *   - a deck finishes on its results, which offer nothing a guest does not have;
 *   - every other screen, opened from the page's own functions, comes to the guest's; the pearl arrives and is drawn;
 *   - it fits an iPad and a phone without scrolling sideways, and nothing throws;
 *   - with the owner's cookie, and with none, the whole app is there.
 * What the split build fetches for a guest is read in tests/verify-guest-pure.js.
 */
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const { launch } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted, settled } = require('./_render.js');
const { isolated } = require('./_isolate.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-guest.js <build.html>'); process.exit(1); }

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

(async () => {
  const html = fs.readFileSync(path.resolve(target));
  const server = http.createServer((q, r) => {
    if (q.url === '/pearls') { r.writeHead(200, { 'Content-Type': 'application/json' }); return r.end(JSON.stringify([{ concept: 'Invented topic', text: 'An invented passage for a guest.' }])); }
    if (q.url !== '/') { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(html);
  });
  await new Promise(go => server.listen(0, '127.0.0.1', go));
  const URL = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await launch();
  const errors = [], events = [];
  onDeath(() => ({ section, checks: passed + failed, errors, events: events.length ? events.join(', ') : 'none' }));

  const start = async (context, name, role) => {
    if (role) await context.addCookies([{ name: 'systole_role', value: role, url: URL }]);
    const page = watch(await context.newPage(), events, name);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
    /* booted() waits for Home's heading, which a guest's page never draws. */
    if (role !== 'guest') await booted(page);
    else await settled(page, () => typeof S !== 'undefined' && !!document.querySelector('.guest-home') && storesDrawn && RefStore.isHydrated(), { timeout: 200000, label: 'the guest\'s first screen' });
    return page;
  };
  /* What can be pressed now, by the action each names, wherever on the page it is. */
  const offered = page => page.evaluate(() => [...new Set([...document.querySelectorAll('[data-action]')]
    .filter(b => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').map(b => b.dataset.action))].sort());
  const strangers = async page => (await offered(page)).filter(a => !GUEST.includes(a));
  const wide = page => page.evaluate(() => Math.max(...[...document.querySelectorAll('#app *, #navbar *')].map(x => x.getBoundingClientRect().right)) - document.documentElement.clientWidth);
  const drawn = (page, screen) => settled(page, s => document.getElementById('app').dataset.screen === s, { arg: screen, label: 'the ' + screen + ' screen' });
  const fab = page => page.evaluate(() => { const b = document.getElementById('aiFab'); return !!b.getClientRects().length; });
  let GUEST = [];

  await isolated(browser, { viewport: { width: 1210, height: 834 } }, async context => {
    const page = await start(context, 'ipad', 'guest');
    GUEST = await page.evaluate(() => Guest.ALLOWED);
    head('where a guest starts');
    await drawn(page, 'guest');
    ok('on the questions, by chapter', await page.innerText('#app h1') === 'Questions' && (await page.$$('#app [data-action="startChapter"]')).length === await page.evaluate(() => CHAPTERS.length));
    ok('with buttons on it (precondition), none that a guest does not have', (await offered(page)).length >= 3 && (await strangers(page)).length === 0, (await strangers(page)).join(' '));
    ok('no capsule to the other sections, and no Apex', await page.$('#gnav') === null && !(await fab(page)));
    ok('and it does not scroll sideways', await wide(page) <= 1);
    await page.evaluate(() => Guest.loadPearls('pearls', () => render()));
    await settled(page, () => !!document.querySelector('.guest-pearl'), { label: 'the pearl, drawn' });
    ok('its pearl is the day\'s, read whole', /Invented topic[\s\S]*An invented passage for a guest\./.test(await page.innerText('.guest-pearl')));

    head('a question');
    await page.click('#app [data-action="startChapter"]');
    await drawn(page, 'quiz');
    ok('before the answer: nothing a guest does not have, and Apex not offered', (await strangers(page)).length === 0 && !(await fab(page)), (await strangers(page)).join(' '));
    await page.evaluate(() => toggleAI());
    ok('nor opened by the page itself', !(await page.evaluate(() => document.getElementById('shell').classList.contains('ai-open'))));
    await page.click('#app .opt[data-idx="0"]');
    await settled(page, () => !!document.querySelector('.reveal-card'), { label: 'the answer' });
    ok('answered: the explanation is there, with no way to Echo Studio, and no rating', (await page.innerText('.exp-text')).length > 20 && await page.$('[data-action="openHeart"]') === null && await page.$('[data-action="rateReview"]') === null);
    ok('and still nothing a guest does not have', (await strangers(page)).length === 0, (await strangers(page)).join(' '));
    ok('Apex is offered now', await fab(page));

    head('Apex on it');
    await page.click('#aiFab');
    await settled(page, () => document.getElementById('shell').classList.contains('ai-open') && !!document.querySelector('#ai .ai-head'), { label: 'the panel, open' });
    ok('the panel has nothing a guest does not have, and no session at its head', (await strangers(page)).length === 0 && await page.$('#aiSession') === null, (await strangers(page)).join(' '));
    /* Followed to where a request would leave, the sharing question answered yes, so that the guest's own check is what runs. */
    const asked = await page.evaluate(() => {
      const was = { stream: streamReply, request: APEX_SHARING.request, answered: S.answered }, got = [];
      streamReply = (q, hist, context, explainOnly) => got.push(explainOnly); APEX_SHARING.request = send => { send(); return true; };
      try { fire('why?'); aiBusy = false; S.answered = false; fire('why?'); }
      finally { aiBusy = false; S.answered = was.answered; streamReply = was.stream; APEX_SHARING.request = was.request; }
      return got;
    });
    ok('what is asked goes without the study tools, and nothing goes for a question not answered', JSON.stringify(asked) === '[true]', JSON.stringify(asked));
    await page.click('#app [data-action="nextQ"]');
    await settled(page, () => S.screen === 'quiz' && !S.answered && !document.querySelector('.reveal-card'), { label: 'the next question' });
    ok('at the next question it is put away', !(await page.evaluate(() => document.getElementById('shell').classList.contains('ai-open'))) && !(await fab(page)));

    head('the end of a deck');
    await page.evaluate(() => { S.questions = S.questions.slice(0, S.qIdx + 1); });
    await page.click('#app .opt[data-idx="1"]');
    await settled(page, () => !!document.querySelector('.reveal-card'), { label: 'the answer' });
    await page.click('#app [data-action="nextQ"]');
    await drawn(page, 'results');
    ok('it ends on the results, which offer nothing a guest does not have', (await offered(page)).includes('goHome') && (await strangers(page)).length === 0, (await strangers(page)).join(' '));
    await page.click('#app [data-action="goHome"]');
    await drawn(page, 'guest');
    ok('and Home is the guest\'s own, with what was answered counted', /2 answered/.test(await page.innerText('.page-sub')), await page.innerText('.page-sub'));

    head('no other way in');
    const ways = ['goEcho', 'goLab', 'goPractice', 'goSessions', 'goStudy', 'goRefs', 'goNoteSearch', 'goMemory', 'goStats', 'goAnnotations', 'openSearch'];
    const land = {};
    for (const w of ways) {
      /* Marked first, so a function that draws nothing is told from one that draws the guest's screen again. */
      land[w] = await page.evaluate(name => { const app = document.getElementById('app'); app.dataset.screen = 'marked'; window[name](); return S.screen + '/' + app.dataset.screen; }, w);
    }
    ok('every other screen the page can open comes to the guest\'s', ways.every(w => land[w] === 'guest/guest'), JSON.stringify(land));
    await page.evaluate(() => { const b = document.createElement('button'); b.id = 'planted'; b.dataset.action = 'openSettings'; b.textContent = 'x'; b.style.cssText = 'position:fixed;top:0;left:0;z-index:9999;width:60px;height:60px'; document.body.appendChild(b); });
    await page.click('#planted');
    ok('and a button planted for one that is not a guest\'s does nothing', await page.evaluate(() => !document.getElementById('generalSettings')));
  });

  await isolated(browser, { viewport: { width: 390, height: 844 } }, async context => {
    head('on a phone');
    const page = await start(context, 'phone', 'guest');
    await drawn(page, 'guest');
    ok('the guest\'s screen fits', await wide(page) <= 1, String(await wide(page)));
    await page.click('#app [data-action="startAll"]');
    await drawn(page, 'quiz');
    ok('and so does a question', await wide(page) <= 1, String(await wide(page)));
  });

  head('nobody else is a guest');
  for (const role of ['owner', '']) await isolated(browser, { viewport: { width: 1210, height: 834 } }, async context => {
    const page = await start(context, role || 'none', role);
    await drawn(page, 'home');
    const has = await offered(page);
    ok(`with ${role ? 'the owner\'s cookie' : 'no cookie'} the whole app is there`, has.includes('openSettings') && has.includes('openSearch') && await page.evaluate(() => { goEcho(); return S.screen; }) === 'echo', has.length + ' actions offered');
  });

  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
