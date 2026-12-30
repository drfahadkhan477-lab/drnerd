#!/usr/bin/env node
/*
 * Checks for the move off the localStorage cliff.
 *
 *   NODE_PATH=$(npm root -g) node tests/verify-store.js <patched.html|url>
 *
 * Four stores with no ceiling — the Pencil ink, the chat threads, the review
 * log and the sticky notes — shared a ~5 MB budget with everything else, and
 * the failure mode was silent: setItem throws, one toast, and every write after
 * that quietly does nothing.
 *
 * The claims worth defending are not "IndexedDB is used". They are:
 *
 *   · nothing is ever in neither place. The migration copies, reads back what
 *     it wrote, and only then removes the original — so an interrupted run
 *     leaves the data exactly where it was and simply tries again.
 *   · a write that lands before the database has answered is merged, not
 *     overwritten. A stroke drawn in that window is a real stroke.
 *   · with no database at all — private mode, a locked-down profile — the app
 *     behaves precisely as it did before, on localStorage.
 *
 * The database is manipulated directly where a test needs a specific starting
 * state, because a migration can only be checked from the state it starts in.
 */
'use strict';
const path = require('path');
const { launch, isEngineNoise } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { isolated } = require('./_isolate.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-store.js <patched.html|url>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

const boot = async page => {
  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  await page.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
  await page.evaluate(() => Store.ready());
  await page.waitForTimeout(250);
};

/* Read a key straight out of the database, so a test never has to trust the
   module it is testing to tell it what the module stored. */
const RAW = `key => new Promise(resolve => {
  const req = indexedDB.open('accsap12.store');
  req.onsuccess = () => {
    const d = req.result;
    const tx = d.transaction('kv', 'readonly');
    const r = tx.objectStore('kv').get(key);
    r.onsuccess = () => resolve(r.result === undefined ? null : r.result);
    r.onerror = () => resolve(null);
  };
  req.onerror = () => resolve(null);
})`;

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext();
  const errors = [], events = [];
  onDeath(() => ({ section, checks: passed + failed, errors,
                   events: events.length ? events.join(', ') : 'none' }));
  const page = watch(await ctx.newPage(), events, 'main');
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !isEngineNoise(m.text())) errors.push(m.text());
  });

  await boot(page);

  head('the database is there and in use');
  {
    const info = await page.evaluate(() => ({
      available: Store.available(), hydrated: Store.isHydrated(), managed: Store.MANAGED.slice(),
    }));
    ok('IndexedDB opened', info.available === true);
    ok('and the app is hydrated from it', info.hydrated === true);
    ok('the four large stores are the ones it manages',
       info.managed.join(',') === 'accsap12.ink,accsap12.notes,accsap12.chat,accsap12.log',
       info.managed.join(','));
    const bounded = await page.evaluate(() => Store.MANAGED.indexOf('accsap12.v2') < 0);
    ok('the scheduler is deliberately NOT one of them — it is bounded and read at boot', bounded);
  }

  head('what is written survives a launch');
  {
    await page.evaluate(() => {
      INK = { 'ARR_1:0': [{ p: [1, 2, 3], c: '#EF4444' }] };
      NOTES = { ARR_1: [{ id: 'n1', x: 10, y: 20, text: 'septal bounce' }] };
      LOG = [{ t: 1, q: 'ARR_1', g: 3, ok: 1 }];
      saveJSON(INK_KEY, INK); saveJSON(NOTE_KEY, NOTES); saveJSON(LOG_KEY, LOG);
      CHATS = { ARR_1: [{ role: 'user', content: 'why reverse use dependence?' }] };
      saveJSON(AI_CHAT, CHATS);
    });
    await page.waitForTimeout(400);
    const inDb = await page.evaluate(async raw => {
      const get = eval(raw);
      return {
        ink: await get('accsap12.ink'), notes: await get('accsap12.notes'),
        chat: await get('accsap12.chat'), log: await get('accsap12.log'),
        lsInk: localStorage.getItem('accsap12.ink'),
      };
    }, RAW);
    ok('the ink really is in the database', !!(inDb.ink && inDb.ink['ARR_1:0']));
    ok('and the notes', !!(inDb.notes && inDb.notes.ARR_1));
    ok('and the chat thread', !!(inDb.chat && inDb.chat.ARR_1));
    ok('and the review log', Array.isArray(inDb.log) && inDb.log.length === 1);
    ok('and none of it is duplicated back into localStorage', inDb.lsInk === null, String(inDb.lsInk));

    await boot(page);
    const back = await page.evaluate(() => ({
      ink: Object.keys(INK).length, notes: Object.keys(NOTES).length,
      chat: Object.keys(CHATS).length, log: LOG.length,
      note: (NOTES.ARR_1 || [])[0] && NOTES.ARR_1[0].text,
    }));
    ok('a relaunch finds the ink', back.ink === 1, String(back.ink));
    ok('and the notes, with their text', back.note === 'septal bounce', String(back.note));
    ok('and the chats', back.chat === 1, String(back.chat));
    ok('and the log', back.log === 1, String(back.log));
  }

  head('migrating what was already on the device');
  {
    /* Start from the world as it was: everything in localStorage, nothing in
       the database. */
    await page.evaluate(async raw => {
      const del = k => new Promise(res => {
        const req = indexedDB.open('accsap12.store');
        req.onsuccess = () => {
          const tx = req.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').delete(k);
          tx.oncomplete = () => res(); tx.onerror = () => res();
        };
        req.onerror = () => res();
      });
      for (const k of Store.MANAGED) await del(k);
      localStorage.setItem('accsap12.ink', JSON.stringify({ 'OLD_1:0': [{ p: [9] }] }));
      localStorage.setItem('accsap12.log', JSON.stringify([{ t: 7, q: 'OLD_1' }]));
    }, RAW);

    await boot(page);
    const after = await page.evaluate(async raw => {
      const get = eval(raw);
      return {
        dbInk: await get('accsap12.ink'), dbLog: await get('accsap12.log'),
        lsInk: localStorage.getItem('accsap12.ink'), lsLog: localStorage.getItem('accsap12.log'),
        liveInk: Object.keys(INK), liveLog: LOG.length,
      };
    }, RAW);
    ok('the old ink moved into the database', !!(after.dbInk && after.dbInk['OLD_1:0']));
    ok('the old log moved too', Array.isArray(after.dbLog) && after.dbLog.length === 1);
    ok('and only then was the localStorage copy removed',
       after.lsInk === null && after.lsLog === null);
    ok('the running app sees the migrated data, without a second reload',
       after.liveInk.indexOf('OLD_1:0') > -1 && after.liveLog === 1,
       after.liveInk.join(','));
  }

  head('a migration that was interrupted last time');
  {
    /* Both copies present: the database was written and the tab closed before
       localStorage was cleared. The database is the newer of the two by
       definition, and nothing may be lost. */
    await page.evaluate(() => {
      localStorage.setItem('accsap12.ink', JSON.stringify({ 'STALE:0': [{ p: [1] }] }));
    });
    await boot(page);
    const resolved = await page.evaluate(async raw => {
      const get = eval(raw);
      return { db: await get('accsap12.ink'), ls: localStorage.getItem('accsap12.ink'),
               live: Object.keys(INK) };
    }, RAW);
    ok('the database copy wins', !!(resolved.db && resolved.db['OLD_1:0']));
    ok('the stale localStorage copy does not overwrite it',
       !(resolved.db && resolved.db['STALE:0']));
    ok('and the leftover is finally cleared', resolved.ls === null);
    ok('the app is left holding the database copy',
       resolved.live.indexOf('OLD_1:0') > -1, resolved.live.join(','));
  }

  head('a write that beats the database');
  {
    /* The merge rule, exercised directly: a stroke made in the ~100 ms before
       hydration is real, and hydration must fold the stored value in
       underneath it rather than replacing it. */
    const merged = await page.evaluate(() => ({
      maps: Store.merge('accsap12.ink', { a: 1, b: 2 }, { b: 99, c: 3 }),
      arrays: Store.merge('accsap12.log', [1, 2], [3]),
      /* THE SHAPE THE APP ACTUALLY WRITES. saveJSON persists the WHOLE array —
         `LOG.push(row); saveJSON(LOG_KEY, LOG)` — so an early write arrives
         already containing every row that is in the store. The fixture above
         hands merge a delta, which the app never produces; against a plain
         concat the two agreed with each other and disagreed with the app,
         and every existing row came back twice. See docs/BUILD.md, "A
         fixture is not evidence until it has been checked against reality",
         for the rule this incident (and two others) is what led to. */
      whole: Store.merge('accsap12.log', [1, 2, 3], [1, 2, 3, 4]),
      /* A row the early write had no way of knowing about is still not lost. */
      divergent: Store.merge('accsap12.log', [1, 2, 9], [1, 2, 3]),
      /* A genuinely repeated row inside the write survives: `written` is never
         the side that gets filtered. */
      repeats: Store.merge('accsap12.log', [1], [1, 1]),
      empty: Store.merge('accsap12.ink', { a: 1 }, {}),
    }));
    ok('two maps are folded together, not replaced',
       merged.maps.a === 1 && merged.maps.c === 3, JSON.stringify(merged.maps));
    ok('and what was just made wins the collision', merged.maps.b === 99, String(merged.maps.b));
    ok('the log is appended to, never truncated',
       merged.arrays.join(',') === '1,2,3', merged.arrays.join(','));
    ok('a whole-array write is not duplicated back onto itself',
       merged.whole.join(',') === '1,2,3,4', merged.whole.join(','));
    ok('a row only the store knew about still survives the fold',
       merged.divergent.join(',') === '9,1,2,3', merged.divergent.join(','));
    ok('a legitimately repeated row in the write is kept',
       merged.repeats.join(',') === '1,1', merged.repeats.join(','));
    ok('an empty early write does not erase what was stored',
       merged.empty.a === 1, JSON.stringify(merged.empty));
  }

  head('an answer given while the database opens');
  {
    /* THE APP, NOT THE MERGE RULE. A row is saved 1.5 s after it is written, and when the database answers the page takes
       the log up from the store. A row answered just before that, still waiting on the timer, was in no store: the page
       took the store's log in place of its own and the timer then saved the log without the row. CI caught it as
       verify-quiznav reading LOG.length 0 (master, 98be686). Here the database is held open on purpose and let go 200 ms
       after the answer, inside the 1.5 s. */
    const race = async () => {
      const c = await browser.newContext();
      const p = watch(await c.newPage(), events, 'race-before');
      const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.addInitScript(() => {
        const real = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (name) {
          const req = real.apply(this, arguments);
          /* The app's first open only: the test's own read of the database (RAW) must go straight through. */
          if (name !== 'accsap12.store' || window.__held) return req;
          window.__held = true;
          let h = null;
          Object.defineProperty(req, 'onsuccess', { configurable: true, get: () => h, set: fn => { h = fn; } });
          req.addEventListener('success', ev => { window.__release = () => h && h.call(req, ev); });
          return req;
        };
      });
      await p.goto(URL, { waitUntil: 'load', timeout: 200000 });
      await p.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined' && !!window.__release,
        null, { timeout: 120000 });
      const r = await p.evaluate(async () => {
        const held = !Store.isHydrated();
        const q = ALL_Q.find(x => !x.bad);
        logReview(q, 1, false, 'opening-race');
        const logged = LOG.filter(x => x.m === 'opening-race').length;
        await new Promise(res => setTimeout(res, 200));
        window.__release();
        await Store.ready();
        await new Promise(res => setTimeout(res, 2500));        // past the 1.5 s save
        return { held, logged, kept: LOG.filter(x => x.m === 'opening-race').length };
      });
      const raw = await p.evaluate(`(${RAW})('accsap12.log')`);
      r.stored = (raw || []).filter(x => x && x.m === 'opening-race').length;
      r.errs = errs;
      await c.close();
      return r;
    };
    const before = await race();
    ok('before hydration: the database was held open while the answer was logged',
       before.held && before.logged === 1, JSON.stringify(before));
    ok('the row is still in the log once the store is taken up', before.kept === 1, JSON.stringify(before));
    ok('and it is in the database', before.stored === 1, JSON.stringify(before));
    ok('no page error', !before.errs.length, before.errs.slice(0, 2).join(' | '));
  }

  head('saving between the stores hydrating and ready() settling');
  {
    /* Store.ready() hydrates the stores and then finishes the writes made while it opened. The page took its stores up
       only when it settled, so a note, a stroke or an answer saved in between was the page's partial copy written over
       everything stored: one note there replaced all of them. The page now takes them up in the turn they hydrate
       (Store.onHydrate). Here a first launch stores one of each; the second launch's database writes are held, so the gap
       stays open past every save timer, and one more of each is saved in it. */
    const c = await browser.newContext();
    const errs = [];
    const ready = p => p.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
    const one = watch(await c.newPage(), events, 'gap-seed');
    one.on('pageerror', e => errs.push(e.message));
    await one.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await ready(one);
    await one.evaluate(async () => {
      await Store.ready();
      INK = { 'old:0': [{ p: [1] }] }; saveJSON(INK_KEY, INK);
      NOTES = { old: [{ id: 1, text: 'old' }] }; saveJSON(NOTE_KEY, NOTES);
      logReview(ALL_Q.find(x => !x.bad), 3, true, 'gap-old'); flushLog();
      await Store.flush();
    });
    await one.close();
    const two = watch(await c.newPage(), events, 'gap');
    two.on('pageerror', e => errs.push(e.message));
    await two.addInitScript(() => {
      const open = IDBFactory.prototype.open, begin = IDBDatabase.prototype.transaction;
      window.__writes = [];
      IDBFactory.prototype.open = function (name) {
        const req = open.apply(this, arguments);
        if (name !== 'accsap12.store' || window.__held) return req;
        window.__held = true;
        let h = null;
        Object.defineProperty(req, 'onsuccess', { configurable: true, get: () => h, set: fn => { h = fn; } });
        req.addEventListener('success', ev => { window.__release = () => h && h.call(req, ev); });
        return req;
      };
      /* A write that is done after the stores hydrated: the store is not told so until __writes lets it go. Before that they
         pass, since open() tries one of its own. */
      IDBDatabase.prototype.transaction = function (names, mode) {
        const tx = begin.apply(this, arguments);
        if (mode !== 'readwrite' || !names.includes('kv')) return tx;
        let h = null;
        Object.defineProperty(tx, 'oncomplete', { configurable: true, get: () => h, set: fn => { h = fn; } });
        tx.addEventListener('complete', ev => { const go = () => h && h.call(tx, ev); if (window.__writes && Store.isHydrated()) window.__writes.push(go); else go(); });
        return tx;
      };
    });
    await two.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await ready(two);
    await two.waitForFunction(() => !!window.__release, null, { timeout: 60000 });
    const gap = await two.evaluate(async () => {
      let settled = false;
      Store.ready().then(() => { settled = true; });
      const chats = Object.assign({}, CHATS); saveJSON(AI_CHAT, chats);      // an early write, for ready() to finish
      window.__release();
      for (let i = 0; i < 200 && !Store.isHydrated(); i++) await new Promise(r => setTimeout(r, 20));
      const inGap = Store.isHydrated() && !settled;
      NOTES.gap = [{ id: 2, text: 'gap' }]; saveJSON(NOTE_KEY, NOTES);
      INK['gap:0'] = [{ p: [2] }]; saveInkSoon();
      logReview(ALL_Q.find(x => !x.bad), 1, false, 'gap-new');
      await new Promise(r => setTimeout(r, 2500));                           // past both save timers
      const stillInGap = !settled;
      const go = window.__writes; window.__writes = null; go.forEach(f => f());
      await Store.ready(); await Store.flush();
      return { inGap, stillInGap, page: { ink: Object.keys(INK), notes: Object.keys(NOTES), log: LOG.map(x => x.m) } };
    });
    const raw = {};
    for (const k of ['ink', 'notes', 'log']) raw[k] = await two.evaluate(`(${RAW})('accsap12.${k}')`);
    const inDb = { ink: Object.keys(raw.ink || {}), notes: Object.keys(raw.notes || {}), log: (raw.log || []).map(x => x.m) };
    await c.close();
    const both = v => v.ink.join() === 'old:0,gap:0' && v.notes.join() === 'old,gap' && v.log.join() === 'gap-old,gap-new';
    ok('the three were saved after the stores hydrated and before ready() settled', gap.inGap && gap.stillInGap, JSON.stringify(gap));
    ok('the page has what was stored and what was saved in the gap: strokes, notes and the log', both(gap.page), JSON.stringify(gap.page));
    ok('and so has the database', both(inDb), JSON.stringify(inDb));
    ok('no page error in the gap', !errs.length, errs.slice(0, 2).join(' | '));
  }

  head('a second window answering while its database opens');
  {
    /* An append made before hydration is flushed when the store hydrates. That flush has to stay an append: written as a
       whole-log replacement it bumps the log's generation, and every other open window's next save then sees a generation
       it did not load, aborts, and blocks the log for the rest of its session ("Review log not saved"). Window A is open
       and hydrated; window B, in the same profile, writes while its database is held open, then lets it go; then A
       answers. A replacement written there (a restore, an undo) must still bump it: A's history is no longer the log. */
    const twoWindows = async replace => {
      const c = await browser.newContext();
      const a = watch(await c.newPage(), events, 'window-a');
      const errs = [];
      a.on('pageerror', e => errs.push(e.message));
      await a.goto(URL, { waitUntil: 'load', timeout: 200000 });
      await a.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
      await a.evaluate(() => Store.ready());
      const b = watch(await c.newPage(), events, 'window-b');
      b.on('pageerror', e => errs.push(e.message));
      await b.addInitScript(() => {
        const real = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (name) {
          const req = real.apply(this, arguments);
          if (name !== 'accsap12.store' || window.__held) return req;
          window.__held = true;
          let h = null;
          Object.defineProperty(req, 'onsuccess', { configurable: true, get: () => h, set: fn => { h = fn; } });
          req.addEventListener('success', ev => { window.__release = () => h && h.call(req, ev); });
          return req;
        };
      });
      await b.goto(URL, { waitUntil: 'load', timeout: 200000 });
      await b.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined' && !!window.__release,
        null, { timeout: 120000 });
      const fromB = await b.evaluate(async replace => {
        const held = !Store.isHydrated();
        if (replace) saveJSON(LOG_KEY, [{ t: 1, q: 'restored', m: 'window-b-restore' }]);   // as a restore writes it
        else logReview(ALL_Q.find(x => !x.bad), 1, false, 'window-b-early');
        window.__release();
        await Store.ready();
        await Store.flush();
        return { held, blocked: Store.logConflict() };
      }, replace);
      const fromA = await a.evaluate(async () => {
        logReview(ALL_Q.find(x => !x.bad), 3, true, 'window-a-after');
        flushLog();
        await Store.flush();
        return { blocked: Store.logConflict() };
      });
      const raw = (await a.evaluate(`(${RAW})('accsap12.log')`)) || [];
      const has = m => raw.filter(x => x && x.m === m).length;
      await c.close();
      return { fromB, fromA, b: has(replace ? 'window-b-restore' : 'window-b-early'), a: has('window-a-after'), errs };
    };
    const app = await twoWindows(false);
    ok('window B answered while its database was held open', app.fromB.held && !app.fromB.blocked, JSON.stringify(app.fromB));
    ok('window A, already open, can still save the log afterwards', !app.fromA.blocked, JSON.stringify(app.fromA));
    ok('and the database holds both answers', app.b === 1 && app.a === 1, JSON.stringify({ b: app.b, a: app.a }));
    const rep = await twoWindows(true);
    ok('a replacement written there instead (a restore) still stops window A appending to the old history',
       rep.fromB.held && rep.fromA.blocked && rep.b === 1 && rep.a === 0, JSON.stringify({ B: rep.fromB, A: rep.fromA, b: rep.b, a: rep.a }));
    ok('no page error in either window, in either case', !app.errs.length && !rep.errs.length,
       app.errs.concat(rep.errs).slice(0, 2).join(' | '));
  }

  head('two windows, each adding a note, a stroke and a message');
  {
    /* The database rolls a stale write back and the window puts the two together (src/core/store.js, putMap): here with
       the real one, through the page's own saves. A deletes what was there; B loaded before that, and saves last. */
    const c = await browser.newContext();
    const errs = [];
    const openWindow = async name => {
      const p = watch(await c.newPage(), events, name);
      p.on('pageerror', e => errs.push(e.message));
      await p.goto(URL, { waitUntil: 'load', timeout: 200000 });
      await p.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
      await p.evaluate(() => Store.ready());
      return p;
    };
    const write = (p, who) => p.evaluate(async who => {
      (NOTES.q || (NOTES.q = [])).push({ id: who, text: who }); saveJSON(NOTE_KEY, NOTES);
      (INK['q:0'] || (INK['q:0'] = [])).push({ t: 'pen', p: [[who.length, 0]], by: who }); saveInkNow();
      (CHATS.q || (CHATS.q = [])).push({ role: 'user', content: who }); saveJSON(AI_CHAT, CHATS);
      await Store.flush();
    }, who);
    const a = await openWindow('map-a');
    await write(a, 'start');
    const b = await openWindow('map-b');
    await a.evaluate(() => { NOTES.q.length = 0; });
    await write(a, 'from-a');
    await write(b, 'from-b');
    const raw = {};
    for (const k of ['notes', 'ink', 'chat']) raw[k] = await a.evaluate(`(${RAW})('accsap12.${k}')`);
    const got = { notes: raw.notes.q.map(x => x.id).join(), ink: raw.ink['q:0'].map(x => x.by).join(), chat: raw.chat.q.map(x => x.content).join() };
    ok('the database holds what both windows added, and not the note one of them deleted',
       got.notes === 'from-a,from-b' && got.ink === 'start,from-a,from-b' && got.chat === 'start,from-a,from-b', JSON.stringify(got));
    const seen = await b.evaluate(() => [NOTES.q.map(x => x.id).join(), INK['q:0'].map(x => x.by).join(), CHATS.q.map(x => x.content).join()]);
    ok('and the window that saved last shows the same', seen.join('|') === [got.notes, got.ink, got.chat].join('|'), JSON.stringify(seen));
    /* A has not seen B's save, and makes two of its own before either is answered. */
    await a.evaluate(async () => {
      for (const id of ['a-again', 'a-more']) { NOTES.q.push({ id, text: id }); saveJSON(NOTE_KEY, NOTES); }
      await Store.flush();
    });
    const last = (await a.evaluate(`(${RAW})('accsap12.notes')`)).q.map(x => x.id).join();
    ok('two saves queued together keep what the other window had saved before them', last === 'from-a,from-b,a-again,a-more', last);
    ok('no page error in either window', !errs.length, errs.slice(0, 2).join(' | '));
    await c.close();
  }

  head('a review answered while the database refuses writes');
  {
    /* The other stores fall back to localStorage, stamped, when the database will not take a write; the review log kept
       its rows in memory only, and a reload lost them. Now it falls back too, with the snapshot it grew from (LOG_BASE),
       and the next launch folds the new rows back without asking when the database still holds that snapshot. When it
       does not (here a restore in another window replaced the history), the copy is kept and the page asks, as before. */
    const refuseWrites = () => {
      const real = IDBDatabase.prototype.transaction;
      window.__refuse = true;
      IDBDatabase.prototype.transaction = function (names, mode) {
        if (window.__refuse && mode === 'readwrite') throw new Error('refused, as a failing database refuses');
        return real.apply(this, arguments);
      };
    };
    const askLog = () => { window.__asked = []; window.confirm = m => { window.__asked.push(m); return true; }; };
    const offline = async restoredMeanwhile => {
      const c = await browser.newContext();
      const errs = [];
      const p = watch(await c.newPage(), events, 'refusing');
      p.on('pageerror', e => errs.push(e.message));
      await p.addInitScript(askLog);
      await p.goto(URL, { waitUntil: 'load', timeout: 200000 });
      await p.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
      await p.evaluate(async () => {
        await Store.ready();
        logReview(ALL_Q.find(x => !x.bad), 3, true, 'committed-first');     // a snapshot the database holds
        flushLog(); await Store.flush();
      });
      /* The restoring window is open already, as a second tab is: it read the database before anything fell back. */
      let o = null;
      if (restoredMeanwhile) {
        o = watch(await c.newPage(), events, 'restoring');
        o.on('pageerror', e => errs.push(e.message));
        await o.addInitScript(askLog);
        await o.goto(URL, { waitUntil: 'load', timeout: 200000 });
        await o.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
        await o.evaluate(() => Store.ready());
      }
      await p.evaluate(`(${refuseWrites})()`);
      const during = await p.evaluate(async () => {
        logReview(ALL_Q.find(x => !x.bad), 1, false, 'while-refused');
        flushLog(); await Store.flush();
        const ls = JSON.parse(localStorage.getItem('accsap12.log') || '[]');
        return { blocked: Store.logConflict(), inLocal: ls.filter(x => x && x.m === 'while-refused').length };
      });
      await p.close();
      if (o) {
        /* The same rows, as a restore or an undo can write them: still a replacement, so the generation moves, and the
           rows match the copy's snapshot. Only the generation can tell the copy no longer grew from this history. */
        await o.evaluate(async () => { saveJSON(LOG_KEY, LOG.slice()); await Store.flush(); });
        await o.close();
      }
      const n = watch(await c.newPage(), events, 'relaunched');
      n.on('pageerror', e => errs.push(e.message));
      await n.addInitScript(askLog);
      await n.goto(URL, { waitUntil: 'load', timeout: 200000 });
      await n.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
      const after = await n.evaluate(async () => {
        await Store.ready();
        await new Promise(r => setTimeout(r, 300));
        return { asked: (window.__asked || []).length, inLog: LOG.filter(x => x && x.m === 'while-refused').length,
                 first: LOG.filter(x => x && x.m === 'committed-first').length,
                 localLeft: localStorage.getItem('accsap12.log') !== null };
      });
      const raw = (await n.evaluate(`(${RAW})('accsap12.log')`)) || [];
      after.inDb = raw.filter(x => x && x.m === 'while-refused').length;
      after.firstInDb = raw.filter(x => x && x.m === 'committed-first').length;
      await c.close();
      return { during, after, errs };
    };
    const kept = await offline(false);
    ok('a review answered while the database refuses writes is kept in localStorage, and the log is not blocked',
       kept.during.inLocal === 1 && !kept.during.blocked, JSON.stringify(kept.during));
    ok('the next launch folds it back into the database without asking', kept.after.asked === 0 && kept.after.inDb === 1 &&
       kept.after.inLog === 1, JSON.stringify(kept.after));
    ok('once, beside the rows the database already had, and the offline copy is gone',
       kept.after.firstInDb === 1 && !kept.after.localLeft, JSON.stringify(kept.after));
    const replaced = await offline(true);
    ok('when another window replaced the history meanwhile, the offline copy is kept and the page asks',
       replaced.after.asked === 1 && replaced.after.localLeft && replaced.after.inDb === 0, JSON.stringify(replaced.after));
    ok('no page error in any window', !kept.errs.length && !replaced.errs.length, kept.errs.concat(replaced.errs).slice(0, 2).join(' | '));
  }

  head('a note that has no text, while the database refuses writes');
  {
    /* On the browser's own IndexedDB and localStorage. The database is made to refuse; the note with a cycle is made here, as
       no screen is known to make one. The fallback wrote "[object Object]" over the note kept there and said it was saved. */
    const errs = [], KEY = 'accsap12.notes';
    const opened = async (c, name) => {
      const p = watch(await c.newPage(), events, name);
      p.on('pageerror', e => errs.push(e.message));
      await p.goto(URL, { waitUntil: 'load', timeout: 200000 });
      await p.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
      const ready = await p.evaluate(() => Store.ready());
      await p.evaluate(() => {
        const real = IDBDatabase.prototype.transaction;
        window.__refuse = false; window.__told = []; Store.onFailure(k => window.__told.push(k));
        IDBDatabase.prototype.transaction = function (names, mode) {
          if (window.__refuse && mode === 'readwrite') throw new Error('refused, as a failing database refuses');
          return real.apply(this, arguments);
        };
        /* One save, and what became of it: a rejected flush() is an answer, not the end of the suite. */
        window.__save = async change => {
          const m = Store.get('accsap12.notes', {}); m.q = m.q || []; change(m.q); window.__told.length = 0;
          Store.set('accsap12.notes', m);
          const flushed = await Store.flush().catch(e => 'rejected: ' + e.message);
          return { flushed, told: window.__told.join(), copy: localStorage.getItem('accsap12.notes'),
                   marks: ['', '.whole', '.base'].map(x => localStorage.getItem('accsap12.store.fellback' + x)).join(' ') };
        };
      });
      return { p, usable: ready.available };
    };
    const idsIn = p => p.evaluate(() => (Store.get('accsap12.notes', {}).q || []).map(x => x.id).join());
    const refused = await isolated(browser, {}, async c => {
      const { p, usable } = await opened(c, 'no text');
      const first = await p.evaluate(() => window.__save(q => q.push({ id: 'old', text: 'old' })));
      await p.evaluate(() => { window.__refuse = true; });
      const good = await p.evaluate(() => window.__save(q => q.push({ id: 'saved', text: 'saved' })));
      const bad = await p.evaluate(() => window.__save(q => { const n = { id: 'bad' }; n.self = n; q.push(n); }));
      await p.close();
      const n = await opened(c, 'no text, relaunched');
      return { usable, first, good, bad, after: await idsIn(n.p) };
    });
    ok('(the database is in use, and takes the first note)', refused.usable === true && refused.first.flushed === true && refused.first.copy === null, JSON.stringify(refused.first));
    ok('(a valid note it refuses falls back, and is said to be saved)', refused.good.flushed === true && refused.good.told === '' && /"saved"/.test(refused.good.copy || ''), JSON.stringify(refused.good));
    ok('one with a cycle is not said to be saved: flush() is false and the page is told', refused.bad.flushed === false && refused.bad.told === KEY, `${refused.bad.flushed}, told ${refused.bad.told || 'nobody'}`);
    ok('the copy and its stamps are byte for byte as they were', refused.bad.copy === refused.good.copy && refused.bad.marks === refused.good.marks, String(refused.bad.copy).slice(0, 80));
    ok('and the next launch has the note saved before it', refused.after === 'old,saved', refused.after);
    const taken = await isolated(browser, {}, async c => {
      const { p } = await opened(c, 'a cycle taken');
      const cycle = await p.evaluate(() => window.__save(q => { q.push({ id: 'old', text: 'old' }); const n = { id: 'bad' }; n.self = n; q.push(n); }));
      await p.evaluate(() => { window.__refuse = true; });
      const valid = await p.evaluate(() => window.__save(q => { q.pop(); q.push({ id: 'valid', text: 'valid' }); }));
      await p.close();
      const n = await opened(c, 'a cycle taken, relaunched');
      return { cycle: cycle.flushed, valid, after: await idsIn(n.p) };
    });
    ok('(IndexedDB itself takes a cycle)', taken.cycle === true, String(taken.cycle));
    ok('a valid note it refuses after that still falls back', taken.valid.flushed === true && /"valid"/.test(taken.valid.copy || ''), `${taken.valid.flushed}, ${String(taken.valid.copy).slice(0, 80)}`);
    ok('and the next launch has it, with the one before', /\bold\b/.test(taken.after) && /\bvalid\b/.test(taken.after), taken.after);
    ok('no page error in any window', !errs.length, errs.slice(0, 2).join(' | '));
  }

  head('the review log describes an FSRS card');
  {
    const row = await page.evaluate(() => {
      LOG.length = 0;
      const q = ALL_Q.find(x => !x.bad);
      S.srs[q.id] = FSRS.update(null, 3);
      logReview(q, 3, true, 'test');
      flushLog();
      return LOG[LOG.length - 1];
    });
    ok('a review was logged', !!row);
    ok('it records difficulty', row && typeof row.d === 'number' && isFinite(row.d), String(row && row.d));
    ok('and stability', row && typeof row.s === 'number' && isFinite(row.s), String(row && row.s));
    ok('and no longer pretends to have an SM-2 ease factor', row && row.ef === undefined,
       String(row && row.ef));
  }

  head('with no database at all');
  {
    const p2 = watch(await ctx.newPage(), events, 'no-indexeddb');
    const errs2 = [];
    p2.on('pageerror', e => errs2.push(e.message));
    /* Private mode, a locked-down profile, some file:// builds: the app has to
       behave exactly as it did before, on localStorage. */
    await p2.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { get() { throw new Error('IndexedDB is blocked'); } });
    });
    await p2.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await p2.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
    await p2.evaluate(() => Store.ready());
    await p2.waitForTimeout(300);
    const fallback = await p2.evaluate(() => {
      INK = { 'NODB:0': [{ p: [4] }] };
      saveJSON(INK_KEY, INK);
      return { available: Store.available(), hydrated: Store.isHydrated(),
               ls: localStorage.getItem('accsap12.ink'), read: loadJSON('accsap12.ink', null) };
    });
    ok('the app still boots', fallback.hydrated === true);
    ok('and knows it has no database', fallback.available === false);
    ok('writes land in localStorage, as they always did', !!fallback.ls && /NODB/.test(fallback.ls));
    ok('and read back', !!(fallback.read && fallback.read['NODB:0']));
    ok('nothing threw', errs2.length === 0, errs2.slice(0, 2).join(' | '));
    await p2.close();
  }

  head('the store that used to fail without a word');
  {
    const warned = await page.evaluate(() => {
      /* accsap12.v2 is not managed by Store — it is written by save() straight
         to localStorage, and that catch used to be empty. */
      let toasted = '';
      const realToast = window.toast;
      window.toast = m => { toasted = m; };
      const realSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k) {
        if (k === 'accsap12.v2') throw new Error('QuotaExceededError');
        return realSet.apply(this, arguments);
      };
      storageWarned = false;
      save();
      Storage.prototype.setItem = realSet;
      window.toast = realToast;
      return toasted;
    });
    ok('a scheduling write that cannot land now says so',
       /storage is full|storage/i.test(warned), warned || '(silent)');
  }

  head('two review writers and a restored log');
  for(const minimal of [false,true]){
    const label=minimal?'without optional coordination':'with browser defaults';
    const pair=await browser.newContext();
    if(minimal)await pair.addInitScript(()=>{
      Object.defineProperty(window,'BroadcastChannel',{value:undefined});
      Object.defineProperty(navigator,'locks',{value:undefined});
    });
    const a=await pair.newPage(),b=await pair.newPage();
    await boot(a);
    await boot(b);
    const append=async (p,id)=>p.evaluate(async q=>{
      LOG.push({q,t:100,ok:1});saveLogSoon();flushLog();
      return Store.flush();
    },id);
    const read=()=>a.evaluate(async raw=>((await eval(raw)('accsap12.log'))||[]).map(r=>r.q),RAW);
    await Promise.all([append(a,'first'),append(b,'second')]);
    const both=await read();
    ok('simultaneous writes keep both events once '+label,both.slice().sort().join()==='first,second');
    await append(b,'next');
    const next=await read();
    ok('a later save cannot drop or repeat the other window’s rows '+label,
       next.slice().sort().join()==='first,next,second');
    // Use the same whole-log replacement that restoreRecords writes. Even
    // restoring the identical bytes starts a new generation.
    await boot(a);
    await a.evaluate(async()=>{
      LOG=LOG.slice(); saveJSON(LOG_KEY,LOG);
      await Store.flush();
    });
    const suspended=await append(b,'suspended');
    const after=await read();
    const warning=await b.evaluate(()=>({
      kept:LOG.some(r=>r.q==='suspended'),warned:/review log/i.test(document.body.innerText),
      fallback:localStorage.getItem('accsap12.log')
    }));
    ok('a suspended writer cannot overwrite the restored generation '+label,
      !suspended&&after.join()===next.join()&&warning.fallback===null);
    ok('the losing window keeps its row and warns the reader '+label,warning.kept&&warning.warned);
    await pair.close();
  }

  ok('no console or page errors across the run', errors.length === 0, errors.slice(0, 2).join(' | '));

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
