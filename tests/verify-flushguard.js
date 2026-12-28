#!/usr/bin/env node
/*
 * The last chunk is painted however the stream ends.
 *
 *   NODE_PATH=$(npm root -g) node tests/verify-flushguard.js <patched.html|url>
 *
 * makeStreamPainter exists for one stated reason, in its own comment: so that
 * "the very last chunk is never left unpainted waiting on a frame that may not
 * come". It coalesces paints onto animation frames, and flush() is the
 * correctness guarantee — it cancels any pending frame and paints the current
 * text synchronously, once, after the stream ends.
 *
 * It was called after the read loop's closing brace, which honours that on the
 * one path where the loop ends normally and on no other. A provider error
 * mid-stream throws out of the loop; tapping stop rejects the in-flight read.
 * Either way control leaves the function past the flush, and the scheduled
 * frame that would have painted the tail fires — if it fires at all — after
 * streamReply's finally has already called buildAI() and replaced the node it
 * would have painted into.
 *
 * WHY THE ASSERTION IS "FLUSH RAN", NOT "THE SCREEN LOOKS RIGHT". Because
 * today the screen looks the same either way, and saying otherwise would be
 * inventing a symptom. On abort, streamReply pushes no partial turn; on error
 * it pushes only err.message; and in both cases buildAI() rebuilds the panel
 * immediately afterwards. The gap is against the module's own documented
 * invariant, and it stops being invisible the day the error path starts
 * showing what arrived before the failure. So what is checked is the invariant
 * itself — flush ran, and when it ran the live node held every chunk that had
 * arrived — which is the thing that has to be true for that change to be safe
 * to make.
 *
 * THE SPY, AND WHAT IT DOES NOT MOVE. makeStreamPainter is wrapped so the test
 * can see a call it cannot otherwise observe. The wrapper delegates to the real
 * painter — the real flush still runs, and the tidy path below is the control
 * that proves the wrapper did not change the behaviour it is measuring.
 *
 * TWO MECHANISMS, AND ONLY ONE OF THEM IS A DOUBLE. The provider-error case
 * uses the app's own `if(j.error) throw` on an ordinary fulfilled response: no
 * emulation at all, the real code throws out of its real loop. The abort case
 * needs a response that is still open when stop is tapped, which a fulfilled
 * body cannot be, so it is served by an in-page fetch double whose stream
 * errors on the signal exactly as the platform's does. The stop itself is the
 * app's own control, not a synthetic call.
 */
'use strict';
const path = require('path');
const { launch, isEngineNoise, routablePage } = require('./_engine');
const { booted } = require('./_render.js');
const { onDeath } = require('./_deathnote.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-flushguard.js <patched.html|url>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

const TAIL = 'and the tail of the answer arrived last.';
const part = p => 'data: ' + JSON.stringify({ candidates: [{ content: { role: 'model', parts: [p] } }] }) + '\n\n';
/* A text part, then the provider's own error frame — one response body, two
   frames, so the throw happens in the same task that scheduled the paint and
   no animation frame can have run in between. */
const ERR_SSE = part({ text: 'The gradient is severe. ' }) + part({ text: TAIL })
  + 'data: ' + JSON.stringify({ error: { message: 'the stream failed mid-answer' } }) + '\n\n';
const STOP = 'data: {"candidates":[{"finishReason":"STOP"}]}\n\ndata: [DONE]\n\n';
const OK_SSE = part({ text: 'The gradient is severe. ' }) + part({ text: TAIL }) + STOP;
const CALL_SSE = part({ functionCall: { name: 'get_performance', args: {} } }) + STOP;

(async () => {
  const browser = await launch();
  const page = await routablePage(browser, { viewport: { width: 1280, height: 950 } });
  /* Hoisted so the death note can read them — this suite dies on WebKit
     against the served build, and the check that reports console errors is
     the one check a death never reaches. See tests/_deathnote.js. */
  const errors = [];
  const events = [];
  page.on('crash', () => events.push('the browser CRASHED the page'));
  page.on('close', () => events.push('the page closed'));
  page.on('requestfailed', r => {
    const why = (r.failure() || {}).errorText || '';
    if (why) events.push(`request failed: ${String(r.url()).slice(-50)} — ${why}`);
  });
  /* Installed once the arrays exist. A crash and a close are different
     diagnoses and Playwright reports both as "Target page, context or
     browser has been closed" on the next call; only the event says which. */
  onDeath(() => ({ section, checks: passed + failed, errors,
                   events: events.length ? events.join(', ') : 'none' }));
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !isEngineNoise(m.text())) errors.push(m.text()); });

  const queued = [];
  await page.route('**/generativelanguage.googleapis.com/**', route => {
    route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' },
                    body: queued.shift() || OK_SSE });
  });

  await require('./_apex-sharing').approveMockSharing(page);
  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  await booted(page);
  /* Driver-side. An evaluate whose whole body is a timer holds an execution
     context open in the page for the pause, and a page that goes away in that
     window reports the failure as a failure of the wait — which is how this
     suite's crash arrived looking like a broken sleep. */
  await page.waitForTimeout(800);

  /* The spy. innerHTML is read straight after the real flush returns, because
     streamReply's finally calls buildAI() a tick later and the node the tail
     was painted into stops being the node on screen. */
  const spy = await page.evaluate(() => {
    if (typeof makeStreamPainter !== 'function') return false;
    const real = makeStreamPainter;
    window.__fg = { built: 0, flushes: 0, painted: [] };
    makeStreamPainter = function (live, body, getText) {
      window.__fg.built++;
      const p = real(live, body, getText);
      return {
        schedule() { p.schedule(); },
        flush() { p.flush(); window.__fg.flushes++; window.__fg.painted.push(live ? live.innerHTML : ''); },
      };
    };
    return true;
  });
  ok('the streaming painter is reachable to be watched', spy);

  const open = () => page.evaluate(() => {
    AI.provider = 'gemini';
    AI.gemini = { key: 'test-gemini-key', model: 'gemini-2.5-flash' };
    const q = ALL_Q.find(x => !x.bad);
    jumpTo(q.id);
    const sh = document.getElementById('shell');
    if (!sh.classList.contains('ai-open')) toggleAI();
    buildAI();
    return q.id;
  });
  const qid = await open();
  const reset = () => page.evaluate(id => { delete CHATS[id]; window.__fg = { built: 0, flushes: 0, painted: [] }; }, qid);
/* Resolves to false rather than throwing, because a turn that never ends is
     a result this suite has to be able to report. The pre-fix build cannot
     stop a stream at all, so without this the run dies on an uncaught timeout
     in the middle and the checks after it are never reached. */
  const settled = () => page.waitForFunction(
    () => typeof aiBusy !== 'undefined' && !aiBusy, null, { timeout: 20000 }).then(() => true, () => false);
  const settledOk = async (label, why) => {
    const done = await settled();
    ok(label, done, done ? '' : (why || 'aiBusy never cleared'));
    return done;
  };

  head('the tidy path — the control');
  {
    await reset();
    queued.length = 0; queued.push(OK_SSE);
    await page.evaluate(() => fire('how bad is this gradient?'));
    await settledOk('the turn ends');
    const r = await page.evaluate(id => ({ fg: window.__fg, last: (CHATS[id] || []).slice(-1)[0] || null }), qid);
    ok('one painter is built for the turn', r.fg.built === 1, String(r.fg.built));
    ok('and it is flushed exactly once — not twice', r.fg.flushes === 1, String(r.fg.flushes));
    ok('the flush painted the whole answer, tail included',
       (r.fg.painted[0] || '').includes(TAIL));
    ok('and the reply that was kept is complete',
       !!r.last && r.last.role === 'assistant' && String(r.last.content).includes(TAIL));
  }

  head('the provider fails mid-answer');
  {
    await reset();
    queued.length = 0; queued.push(ERR_SSE);
    await page.evaluate(() => fire('how bad is this gradient?'));
    await settledOk('the failed turn ends rather than hanging');
    const r = await page.evaluate(id => ({ fg: window.__fg, last: (CHATS[id] || []).slice(-1)[0] || null }), qid);
    /* The check the fix exists for. Pre-fix this is 0: the throw carries
       control past the flush that sits after the loop. */
    ok('the stream that threw was still flushed', r.fg.flushes === 1, `${r.fg.flushes} flush(es)`);
    ok('and what it painted was everything that had arrived',
       (r.fg.painted[0] || '').includes(TAIL),
       r.fg.flushes ? '' : 'nothing was painted because nothing flushed');
    /* The failure still has to reach the fellow — a finally that swallowed the
       error would pass the two checks above and break the app. */
    ok('the failure is still reported as a failure',
       !!r.last && r.last.err === true && String(r.last.content).includes('mid-answer'),
       r.last ? String(r.last.content).slice(0, 60) : 'nothing was pushed');
  }

  head('the fellow taps stop');
  {
    await reset();
    /* An open stream, served in-page, because a fulfilled body is closed by
       the time the app could stop it. It errors on the signal exactly as a
       real one does. */
    await page.evaluate(tail => {
      const realFetch = window.fetch.bind(window);
      window.__restoreFetch = () => { window.fetch = realFetch; };
      window.fetch = function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (!/generativelanguage/.test(url)) return realFetch(input, init);
        const sig = init && init.signal;
        const enc = new TextEncoder();
        const frame = t => enc.encode('data: ' + JSON.stringify(
          { candidates: [{ content: { role: 'model', parts: [{ text: t }] } }] }) + '\n\n');
        const stream = new ReadableStream({
          start(c) {
            c.enqueue(frame('The gradient is severe. '));
            c.enqueue(frame(tail));
            window.__streaming = true;
            if (sig) sig.addEventListener('abort', () => {
              try { c.error(new DOMException('The user aborted a request.', 'AbortError')); } catch (_) {}
            });
          },
        });
        return Promise.resolve(new Response(stream, {
          status: 200, headers: { 'content-type': 'text/event-stream' } }));
      };
      window.__streaming = false;
    }, TAIL);

    await page.evaluate(() => fire('how bad is this gradient?'));
    await page.waitForFunction(() => window.__streaming === true && typeof aiBusy !== 'undefined' && aiBusy, null, { timeout: 20000 });
    /* Wait for both chunks to have been read and accumulated, so there is a
       tail to lose. */
    await page.waitForFunction(() => (window.__fg.built === 1), null, { timeout: 20000 });
    await page.waitForTimeout(250);
    /* The app's own stop: the send button is the stop button while busy. It
       used to be rendered `disabled` in exactly that state, so this is the
       check that the control is a control — clicking a disabled button does
       nothing at all, silently, and every assertion after it would have been
       measuring the stop that never happened. */
    const btn = await page.evaluate(() => {
      const b = document.getElementById('aiSend');
      if (!b) return null;
      const st = { disabled: !!b.disabled, label: b.getAttribute('aria-label') || '',
                   title: b.getAttribute('title') || '', glyph: ((b.querySelector('svg.icon use') || { getAttribute() { return b.textContent.trim(); } }).getAttribute('href')) };
      b.click();
      return st;
    });
    ok('the composer has a send button to become the stop button', !!btn);
    ok('it shows the stop icon while a reply is streaming', !!btn && btn.glyph === '#i-stop',
       btn ? JSON.stringify(btn.glyph) : '');
    ok('and it is not disabled while it is the only way to stop',
       !!btn && btn.disabled === false, btn && btn.disabled ? 'disabled' : '');
    ok('and it says so, for anyone not looking at a square',
       !!btn && /stop/i.test(btn.label) && /stop/i.test(btn.title),
       btn ? `${JSON.stringify(btn.label)} / ${JSON.stringify(btn.title)}` : '');
    await settledOk('the stopped turn ends', 'aiBusy never cleared — the stop did not take');
    const r = await page.evaluate(id => ({ fg: window.__fg, len: (CHATS[id] || []).length }), qid);
    ok('the stream that was aborted was still flushed', r.fg.flushes === 1, `${r.fg.flushes} flush(es)`);
    ok('and the flush painted what had arrived before the stop',
       (r.fg.painted[0] || '').includes(TAIL),
       r.fg.flushes ? '' : 'nothing was painted because nothing flushed');
    /* Unchanged by the fix, and asserted so it stays that way: a stop is not
       an error, and half an answer is not a turn worth keeping. */
    ok('stopping still leaves no assistant turn behind', r.len === 1, `${r.len} message(s) in the thread`);
    /* Unconditionally, so the sections after this one still talk to the route
       mock rather than to an open stream nobody can close. */
    await page.evaluate(() => { window.__restoreFetch(); if (typeof aiAbort !== 'undefined' && aiAbort) aiAbort.abort(); });
  }

  head('and it is a send button again when there is nothing to stop');
  {
    const idle = await page.evaluate(() => {
      const b = document.getElementById('aiSend');
      return b ? { disabled: !!b.disabled, label: b.getAttribute('aria-label') || '',
                   stopping: b.classList.contains('stopping'), glyph: b.textContent.trim() } : null;
    });
    ok('at rest it is labelled Send', !!idle && /send/i.test(idle.label), idle ? idle.label : '');
    ok('and carries no stop styling', !!idle && idle.stopping === false);
    ok('and is still enabled, as it always was', !!idle && idle.disabled === false);
  }

  head('a tool round still returns through the guard');
  {
    await reset();
    queued.length = 0; queued.push(CALL_SSE, OK_SSE);
    await page.evaluate(() => fire('how am I doing?'));
    await settledOk('the exchange ends');
    const r = await page.evaluate(id => ({ fg: window.__fg, last: (CHATS[id] || []).slice(-1)[0] || null }), qid);
    /* Two turns, two painters, two flushes — the finally is per loop, not per
       exchange, and wrapping the loop must not have swallowed the parts the
       first turn returns. */
    ok('both turns of the exchange built a painter', r.fg.built === 2, String(r.fg.built));
    ok('and both flushed', r.fg.flushes === 2, String(r.fg.flushes));
    ok('the tool call still came back out of the guarded loop',
       !!r.last && String(r.last.content).includes(TAIL),
       r.last ? String(r.last.content).slice(0, 60) : 'no reply');
  }

  head('Claude uses the same guard on a provider error');
  {
    await reset();
    // Standalone fixtures have no hosted endpoint. Feed Claude's real reader
    // the provider frames while leaving dispatch and the painter intact.
    await page.evaluate(tail => {
      const fetchBefore = window.fetch, hostedBefore = apexHosted, providerBefore = AI.provider, claudeBefore = AI.claude;
      window.__restoreClaude = () => {
        window.fetch = fetchBefore; apexHosted = hostedBefore; AI.provider = providerBefore; AI.claude = claudeBefore;
      };
      AI.provider = 'claude';
      AI.claude = {models: {small: 'claude-fixture', tutor: 'claude-fixture', deep: 'claude-fixture'}};
      apexHosted = () => true;
      window.fetch = (input, init) => {
        if (!String(input).startsWith('/api/apex/claude/stream?')) return fetchBefore(input, init);
        const frames = [
          {type: 'content_block_start', index: 0, content_block: {type: 'text', text: ''}},
          {type: 'content_block_delta', index: 0, delta: {type: 'text_delta', text: tail}},
          {type: 'error', error: {type: 'overloaded_error'}}
        ];
        return Promise.resolve(new Response(frames.map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join(''),
          {headers: {'content-type': 'text/event-stream'}}));
      };
    }, TAIL);
    try {
      await page.evaluate(() => fire('how bad is this gradient?'));
      const done = await settled();
      const r = await page.evaluate(id => ({fg: window.__fg, last: (CHATS[id] || []).at(-1)}), qid);
      ok('Claude flushes its last text once and still reports the interrupted stream',
         done && r.fg.built === 1 && r.fg.flushes === 1 && r.fg.painted[0]?.includes(TAIL) &&
         r.last?.err === true && r.last.content.includes('Claude interrupted this reply'),
         JSON.stringify(r));
    } finally {
      await page.evaluate(() => { if (aiAbort) aiAbort.abort(); window.__restoreClaude(); });
    }
  }

  head('pre-hydration chat saves merge with stored turns for the same question instead of wiping them');
  {
    const ctxChat = await browser.newContext();
    const seedChat = await ctxChat.newPage();
    await seedChat.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await booted(seedChat);
    await seedChat.evaluate(async id => {
      await Store.ready();
      CHATS = { [id]: [{ role: 'user', content: 'earlier question' }, { role: 'assistant', content: 'earlier answer' }] };
      saveJSON(AI_CHAT, CHATS);
      await Store.flush();
      localStorage.removeItem('accsap12.chat');
    }, qid);
    await seedChat.close();

    const earlyChat = await ctxChat.newPage();
    await earlyChat.addInitScript(() => {
      const realOpen = IDBFactory.prototype.open;
      window.__releaseStoreOpen = null;
      IDBFactory.prototype.open = function (name) {
        const req = realOpen.apply(this, arguments);
        if (name !== 'accsap12.store') return req;
        let handler = null, savedEv = null, released = false;
        Object.defineProperty(req, 'onsuccess', {
          configurable: true, get() { return handler; }, set(fn) { handler = fn; if (released && savedEv && handler) handler.call(req, savedEv); },
        });
        req.addEventListener('success', ev => {
          savedEv = ev;
          if (released && handler) handler.call(req, ev);
        });
        window.__releaseStoreOpen = () => {
          released = true;
          if (savedEv && handler) handler.call(req, savedEv);
        };
        return req;
      };
    });
    await earlyChat.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await earlyChat.waitForFunction(() => typeof Store !== 'undefined' && typeof saveJSON === 'function', null, { timeout: 120000 });
    const chatMerged = await earlyChat.evaluate(async ({ id, tail }) => {
      const unhydrated = !Store.isHydrated();
      CHATS = { [id]: [{ role: 'user', content: 'new question' }, { role: 'assistant', content: tail }] };
      saveJSON(AI_CHAT, CHATS);
      if (window.__releaseStoreOpen) window.__releaseStoreOpen();
      await Store.ready();
      await Store.flush();
      const turns = Store.get('accsap12.chat', {})[id] || [];
      return { unhydrated, len: turns.length, first: turns[0] && turns[0].content, last: turns[turns.length - 1] && turns[turns.length - 1].content };
    }, { id: qid, tail: TAIL });
    ok('an early chat write merges onto stored turns for the same question id',
       chatMerged.unhydrated && chatMerged.len === 4 && chatMerged.first === 'earlier question' && chatMerged.last === TAIL,
       JSON.stringify(chatMerged));
    await ctxChat.close();
  }

  head('pagehide flush guard during pre-reload progress restore');
  {
    const ctxGuard = await browser.newContext();
    const seedP = await ctxGuard.newPage();
    await seedP.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await booted(seedP);
    await seedP.evaluate(async () => {
      await Store.ready();
      localStorage.setItem('accsap12.v2', JSON.stringify({ schemaVersion: 1, sessionCorrect: 15, sessionTotal: 20, reviewStreak: 27 }));
      Store.mirror('accsap12.v2');
      await new Promise(r => setTimeout(r, 150));
      localStorage.clear();
    });
    await seedP.close();

    const guardP = await ctxGuard.newPage();
    await guardP.addInitScript(() => {
      const realSetTimeout = window.setTimeout;
      window.setTimeout = function (fn, ms, ...args) {
        if (ms === 1400 && /location\.reload/.test(String(fn))) return 0;
        return realSetTimeout.call(this, fn, ms, ...args);
      };
    });
    await guardP.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await guardP.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
    const guardRes = await guardP.evaluate(async () => {
      const r = await Store.ready();
      save();
      window.dispatchEvent(new Event('pagehide'));
      await new Promise(res => setTimeout(res, 150));
      const ls = JSON.parse(localStorage.getItem('accsap12.v2') || '{}');
      const idb = await new Promise(res => {
        const req = indexedDB.open(Store.DB_NAME, 1);
        req.onsuccess = () => {
          const d = req.result;
          const g = d.transaction(Store.STORE, 'readonly').objectStore(Store.STORE).get(Store.MIRROR_PREFIX + 'accsap12.v2');
          g.onsuccess = () => { d.close(); res(g.result || null); };
          g.onerror = () => { d.close(); res(null); };
        };
        req.onerror = () => res(null);
      });
      return { restored: r.restored, lsStreak: ls.reviewStreak, idbStreak: idb && idb.reviewStreak };
    });
    ok('pagehide and save() during the pre-reload restore window leave restored progress and its IDB backup intact',
       guardRes.restored.includes('accsap12.v2') && guardRes.lsStreak === 27 && guardRes.idbStreak === 27,
       JSON.stringify(guardRes));
    await ctxGuard.close();
  }

  ok('no console or page errors across the run', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
