#!/usr/bin/env node
/*
 * The two copies problem: which one is newer, and what happens when the
 * database refuses a write.
 *
 *   node tests/verify-store-pure.js
 *
 * Pure Node against tests/_fakeweb.js. store.js holds annotations, notes, chat
 * and the review log, and until this file existed the only thing exercising it
 * needed a build, a browser and the licensed export — so the module that can
 * lose a fellow's work had no check that ran on a push.
 *
 * THE BUG THIS WAS WRITTEN FOR. migrate() found a value in localStorage and a
 * value in IndexedDB for the same key, and resolved it with:
 *
 *     "The database is the newer of the two by definition"
 *
 * It is not. That holds for one of the two ways both copies can exist — an
 * interrupted migration — and set() reaches the other one by itself: when the
 * database will not open, set() writes to localStorage instead. Next launch,
 * the database opens, migration finds both, keeps the OLD database copy and
 * deletes the newer local one. Everything the fellow did while the database
 * was unavailable is gone, and nothing anywhere says so.
 *
 * Both halves are tested here because they are one bug: the write that lands
 * somewhere else, and the migration that then picks wrong.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeWeb, loadModule, settle, pace } = require('./_fakeweb.js');
const { makeIDB } = require('./_fakeidb.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const KEY = 'accsap12.notes';          // a MANAGED key
const LOG = 'accsap12.log';            // the array-shaped one
const loadStore = web => loadModule(fs, path, 'src/core/store.js', web).Store;

/* A reload: everything localStorage held survives, the database survives, the
   module's closure state does not. */
function reload(prev, opts) {
  const web = makeWeb(Object.assign({ seed: Object.fromEntries(prev.db) }, opts || {}));
  for (const [k, v] of prev.ls) web.ls.set(k, v);
  return web;
}

(async () => {

  head('the harness drives the real module, not a stand-in');
  {
    const web = makeWeb({});
    const S = loadStore(web);
    ok('store.js loaded and exports set/get', typeof S.set === 'function' && typeof S.get === 'function');
    ok('and the managed keys are the four that move',
       S.MANAGED.length === 4 && S.MANAGED.indexOf(KEY) > -1, S.MANAGED.join(', '));
    await S.ready();
    S.set(KEY, { a: 1 });
    await settle();
    ok('a normal write reaches the database', JSON.stringify(web.db.get(KEY)) === '{"a":1}',
       JSON.stringify(web.db.get(KEY)));
    ok('and does NOT stay in localStorage', web.ls.get(KEY) === undefined);
  }

  head('the checks below wait for the stand-in, however slow the machine');
  {
    pace(40);
    try {
      const web = makeWeb({ seed: { [KEY]: { a: 1 } }, putFails: true }), S = loadStore(web);
      await S.ready();
      S.set(KEY, { a: 1, b: 2 });
      await settle();
      ok('a write refused after longer than settle()\'s least wait has fallen back when it returns', web.ls.get(KEY) === '{"a":1,"b":2}', String(web.ls.get(KEY)));
    } finally { pace(0); }
  }

  head('a write the database refuses is not lost');
  {
    /* The failure that used to be discarded: idbPut resolves false on an
       aborted transaction and the result went nowhere. */
    const web = makeWeb({ putFails: true });
    const S = loadStore(web);
    await S.ready();
    S.set(KEY, { work: 'an hour of it' });
    await settle();
    ok('the value is somewhere durable', web.ls.get(KEY) !== undefined,
       web.ls.get(KEY) === undefined ? 'LOST — neither store has it' : 'localStorage');
    ok('and it is the value that was written',
       String(web.ls.get(KEY)).indexOf('an hour of it') > -1);
    ok('the key is stamped as having fallen back',
       JSON.parse(web.ls.get('accsap12.store.fellback') || '[]').indexOf(KEY) > -1);
    ok('and health() says so rather than looking well', S.health().fellBack.indexOf(KEY) > -1,
       JSON.stringify(S.health()));
  }

  head('a database that will not open at all');
  {
    const web = makeWeb({ openFails: true });
    const S = loadStore(web);
    await S.ready();
    S.set(KEY, { offline: true });
    await settle();
    ok('the write still lands in localStorage', web.ls.get(KEY) !== undefined);
    ok('and is stamped', JSON.parse(web.ls.get('accsap12.store.fellback') || '[]').indexOf(KEY) > -1);
    ok('get() reads it back within the session', JSON.stringify(S.get(KEY)) === '{"offline":true}',
       JSON.stringify(S.get(KEY)));
  }

  head('THE BUG: the newer copy is the local one, and it survives');
  {
    /* Session A: no database. The work goes to localStorage. */
    const a = makeWeb({ openFails: true, seed: { [KEY]: { note: 'OLD' } } });
    const A = loadStore(a);
    await A.ready();
    A.set(KEY, { note: 'NEW' });
    await settle();

    /* Session B: the database is back, still holding the old value. */
    const b = reload(a, {});
    b.db.set(KEY, { note: 'OLD' });      // the database never saw session A
    const B = loadStore(b);
    await B.ready();
    await settle();

    ok('the newer value is what the app reads', JSON.stringify(B.get(KEY)).indexOf('NEW') > -1,
       JSON.stringify(B.get(KEY)));
    ok('and it is what the database now holds', JSON.stringify(b.db.get(KEY)).indexOf('NEW') > -1,
       JSON.stringify(b.db.get(KEY)));
    ok('the local copy is cleared once it is safely across', b.ls.get(KEY) === undefined);
    ok('and the stamp is cleared with it',
       JSON.parse(b.ls.get('accsap12.store.fellback') || '[]').indexOf(KEY) < 0);
  }

  head('fallback snapshots preserve deletions, including an empty map');
  for (const key of ['accsap12.notes', 'accsap12.ink', 'accsap12.chat']) {
    for (const value of [{ keep: [{ text: 'kept' }] }, {}]) {
      const a = makeWeb({ putFails: true, seed: { [key]: { keep: [{ text: 'kept' }], deleted: [{ text: 'removed' }] } } });
      const A = loadStore(a); await A.ready(); A.set(key, value); await settle();
      const b = reload(a), B = loadStore(b); await B.ready(); await settle();
      ok(key + ' restores the exact newer snapshot', JSON.stringify(B.get(key)) === JSON.stringify(value));
      ok('the deleted entry is absent from durable storage', !('deleted' in b.db.get(key)));
    }
  }

  head('an interrupted migration still lets the database win');
  {
    /* The other way both copies exist, and the one the old comment described.
       Nothing stamped it, so the local copy is litter from a migration that
       did not get to its last line — the database is authoritative and this
       must not regress into preferring localStorage. */
    const web = makeWeb({ seed: { [KEY]: { note: 'copied across' } } });
    web.ls.set(KEY, JSON.stringify({ note: 'copied across' }));
    const S = loadStore(web);
    await S.ready();
    await settle();
    ok('the database copy is kept', JSON.stringify(S.get(KEY)).indexOf('copied across') > -1);
    ok('and the leftover local copy is cleared', web.ls.get(KEY) === undefined);
  }

  head('review log fallback after an offline session');
  {
    const web=makeWeb({openFails:true});
    const first=loadStore(web), stale=loadStore(web);
    await Promise.all([first.ready(),stale.ready()]);
    first.set(LOG,[{q:'first'}]);
    const accepted=stale.set(LOG,[{q:'stale'}]);
    ok('a stale fallback writer defers instead of replacing another tab',
       !accepted&&stale.logConflict()&&JSON.parse(web.ls.get(LOG))[0].q==='first');
    const back=reload(web,{});
    back.db.set(LOG,[{q:'restored'}]);
    back.db.set('reviewClock',{revision:2,generation:1,length:1});
    const host=loadModule(fs,path,'src/core/store.js',back);
    let asked=false;
    host.confirm=()=>{asked=true;return true;};
    await host.Store.ready();
    ok('the saved generation can reopen while the offline copy stays recoverable',
      asked&&!host.Store.logConflict()&&host.Store.get(LOG)[0].q==='restored'&&
      JSON.parse(back.ls.get(LOG))[0].q==='first');
  }

  head('an offline review log folded back, and what must not be');
  {
    /* The fallback copy carries the snapshot it grew from (accsap12.log.base); a launch folds its later rows back only
       when the database still holds that snapshot. Four ways that can go wrong, each seen in review (#760). */
    const FELL = 'accsap12.store.fellback', BASE = 'accsap12.log.base';
    const offline = (db, clock, local, base) => {
      const opts = { seed: { [LOG]: db, reviewClock: clock } };
      const web = makeWeb(opts);
      web.ls.set(LOG, JSON.stringify(local));
      web.ls.set(FELL, JSON.stringify([LOG]));
      web.ls.set(BASE, JSON.stringify(base));
      return { web, opts };
    };
    const openStore = web => { const host = loadModule(fs, path, 'src/core/store.js', web); host.__asked = 0;
      host.confirm = () => { host.__asked++; return true; }; return host; };

    // 1. A fold interrupted after the database took it, before the copy left localStorage, is not applied twice.
    const one = offline([{ q: 'a' }], { revision: 1, generation: 1, length: 1 }, [{ q: 'a' }, { q: 'b' }],
      { generation: 1, revision: 1, length: 1, cap: 100, id: 'fold-1' });
    await openStore(one.web).Store.ready(); await settle();
    const folded = JSON.stringify(one.web.db.get(LOG));
    const again = reload(one.web, {});
    again.ls.set(LOG, JSON.stringify([{ q: 'a' }, { q: 'b' }]));          // as if the page closed before removing it
    again.ls.set(FELL, JSON.stringify([LOG]));
    again.ls.set(BASE, JSON.stringify({ generation: 1, revision: 1, length: 1, cap: 100, id: 'fold-1' }));
    const second = openStore(again);
    await second.Store.ready(); await settle();
    ok('a fold interrupted before the copy was removed is not applied a second time',
       folded === '[{"q":"a"},{"q":"b"}]' && JSON.stringify(again.db.get(LOG)) === folded && !again.ls.has(LOG),
       folded + ' then ' + JSON.stringify(again.db.get(LOG)));

    // 2. After a fold, a later write the database refuses still falls back, rather than reading as another tab's.
    const two = offline([{ q: 'a' }], { revision: 1, generation: 1, length: 1 }, [{ q: 'a' }, { q: 'b' }],
      { generation: 1, revision: 1, length: 1, cap: 100, id: 'fold-2' });
    const h2 = openStore(two.web);
    await h2.Store.ready(); await settle();
    two.opts.putFails = true;
    h2.Store.set(LOG, [{ q: 'a' }, { q: 'b' }, { q: 'c' }]);
    await settle(); await h2.Store.flush();
    ok('after a fold, a write the database refuses falls back to localStorage and does not block the log',
       !h2.Store.logConflict() && JSON.parse(two.web.ls.get(LOG) || '[]').length === 3,
       JSON.stringify({ blocked: h2.Store.logConflict(), ls: two.web.ls.get(LOG) }));

    // 3. A copy a failed replacement wrote (no cap) is not folded into other windows' history.
    const three = offline([{ q: 'a' }, { q: 'other-window' }], { revision: 2, generation: 1, length: 2 },
      [{ q: 'a' }, { q: 'restored' }], { generation: 1, revision: 1, length: 1, cap: 0, id: 'fold-3' });
    const h3 = openStore(three.web);
    await h3.Store.ready(); await settle();
    ok('a copy written by a replacement is kept and asked about, not folded in as appends',
       h3.__asked === 1 && JSON.stringify(three.web.db.get(LOG)) === '[{"q":"a"},{"q":"other-window"}]' && three.web.ls.has(LOG),
       JSON.stringify({ asked: h3.__asked, db: three.web.db.get(LOG) }));

    // 4. A copy kept for export (another generation, the page's OK) is not overwritten by a later failed write.
    const four = offline([{ q: 'restored' }], { revision: 3, generation: 2, length: 1 }, [{ q: 'offline-only' }],
      { generation: 1, revision: 1, length: 0, cap: 100, id: 'fold-4' });
    const h4 = openStore(four.web);
    await h4.Store.ready(); await settle();
    four.opts.putFails = true;
    h4.Store.set(LOG, [{ q: 'restored' }, { q: 'new' }]);
    await settle(); await h4.Store.flush();
    ok('a copy kept for export survives a later failed write, which blocks the log instead',
       h4.__asked === 1 && JSON.parse(four.web.ls.get(LOG) || '[]')[0].q === 'offline-only' && h4.Store.logConflict(),
       JSON.stringify({ asked: h4.__asked, ls: four.web.ls.get(LOG), blocked: h4.Store.logConflict() }));
  }

  head('a write made while the stores are being read, or as they hydrate');
  {
    /* Keys were read and merged one at a time: a write to a key already merged, made while a later one was being read,
       put the page's partial copy in its place, and the flush wrote that over the database. */
    const seed = () => ({ 'accsap12.ink': { old: [1] }, [KEY]: { old: [{ id: 1 }] }, 'accsap12.chat': { old: [{ role: 'user', content: 'x' }] },
      [LOG]: [{ q: 'old' }], reviewClock: { revision: 1, generation: 1, length: 1 } });
    for (const key of ['accsap12.ink', KEY, 'accsap12.chat']) {
      const web = makeWeb({ seed: seed() }), S = loadStore(web), read = web.db.get.bind(web.db);
      let wrote = false;
      web.db.get = k => { if (k === LOG && !wrote) { wrote = true; S.set(key, { fresh: [{ id: 2 }] }); } return read(k); };
      await S.ready(); await settle(); await S.flush();
      ok(key + ': a write made while the last key is read is put with what was stored', wrote &&
         Object.keys(read(key)).join() === 'old,fresh' && Object.keys(S.get(key)).join() === 'old,fresh', JSON.stringify(read(key)));
    }
    const web = makeWeb({ seed: seed() }), S = loadStore(web);
    let seen = null;
    S.onHydrate(() => { seen = { hydrated: S.isHydrated(), notes: Object.keys(S.get(KEY)).join() }; });
    S.set('accsap12.ink', { early: [2] });                 // a write for ready() to finish, so that it settles later
    let settledYet = false;
    const done = S.ready().then(() => { settledYet = true; });
    while (!S.isHydrated()) await new Promise(r => setImmediate(r));
    ok('the page takes its stores up as they hydrate, while ready() still has writes to finish',
       !settledYet && !!seen && seen.hydrated && seen.notes === 'old', JSON.stringify({ settledYet, seen }));
    await done;
    let late = 0; S.onHydrate(() => { late++; });
    ok('and one that asks after they have is answered at once', late === 1, String(late));
    const none = loadStore(makeWeb({ openFails: true })); let up = 0;
    none.onHydrate(() => { up++; }); await none.ready();
    ok('with no database the page is still told, once', up === 1, String(up));
  }

  head('opening the saved log beside an offline copy that is kept');
  {
    /* Before hydration the page's log IS the offline copy, so what it saves then holds the copy's rows. OK opens the
       database's log and keeps the copy apart; merging the save put the copy's rows into the database as well. */
    const web = makeWeb({ seed: { [LOG]: [{ q: 'db' }], reviewClock: { revision: 3, generation: 2, length: 1 } } });
    web.ls.set(LOG, JSON.stringify([{ q: 'offline-1' }, { q: 'offline-2' }]));
    web.ls.set('accsap12.store.fellback', JSON.stringify([LOG]));
    const host = loadModule(fs, path, 'src/core/store.js', web);
    host.ReviewLog = loadModule(fs, path, 'src/core/reviewlog.js', web).ReviewLog;
    let asked = 0; host.confirm = () => { asked++; return true; };
    const page = host.Store.get(LOG);
    host.ReviewLog.append(page, { q: 'session' }, 100);
    host.ReviewLog.saveSoon({ saveJSON: (k, v) => host.Store.set(k, v), key: () => LOG, log: () => page, cap: () => 100, store: () => host.Store });
    await host.Store.ready(); await settle(); await host.Store.flush();
    ok('only this session\'s answer joins the database\'s log, not the kept copy\'s',
       asked === 1 && JSON.stringify(web.db.get(LOG)) === '[{"q":"db"},{"q":"session"}]', JSON.stringify({ asked, db: web.db.get(LOG) }));
    ok('the copy is kept as it was, and the log is not blocked or its generation moved',
       JSON.parse(web.ls.get(LOG)).length === 2 && !host.Store.logConflict() && web.db.get('reviewClock').generation === 2,
       JSON.stringify({ ls: web.ls.get(LOG), clock: web.db.get('reviewClock') }));
  }

  head('two windows saving the notes, the ink and the chats');
  {
    /* Each map is written whole, so the window that saved last used to decide it: what the other had added was gone. */
    const INK = 'accsap12.ink', CHAT = 'accsap12.chat';
    const copy = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
    const pair = async seed => {
      const web = makeWeb({ seed });
      const get = web.db.get.bind(web.db), set = web.db.set.bind(web.db);
      web.db.get = k => copy(get(k)); web.db.set = (k, v) => set(k, copy(v));       // a structured clone, as IndexedDB makes
      const A = loadStore(web), B = loadStore(web);
      await A.ready(); await B.ready();
      return { web, A, B, held: k => get(k) };
    };
    const save = async (S, k, m) => { S.set(k, m); await settle(); await S.flush(); };
    const ids = m => JSON.stringify(Object.fromEntries(Object.entries(m).sort().map(([k, v]) => [k, v.map(x => x.id || x.content || x.p[0])])));

    const add = await pair({ [KEY]: { q: [{ id: 1, text: 'old' }] }, [INK]: { 'q:0': [{ p: [1] }] }, [CHAT]: { q: [{ role: 'user', content: 'old' }] } });
    const made = { [KEY]: n => ({ id: n, text: 'n' + n }), [INK]: n => ({ p: [n] }), [CHAT]: n => ({ role: 'user', content: 'c' + n }) };
    for (const k of [KEY, INK, CHAT]) {
      const first = k === INK ? 'q:0' : 'q', a = add.A.get(k), b = add.B.get(k), listB = b[first];
      a[first].push(made[k](2)); a.onlyA = [made[k](3)]; await save(add.A, k, a);
      b[first].push(made[k](4)); b.onlyB = [made[k](5)]; await save(add.B, k, b);
      const db = add.held(k);
      ok(k + ': what each window added is kept, in one list and in lists of their own',
         db[first].length === 3 && !!db.onlyA && !!db.onlyB && ids(db) === ids(b), ids(db));
      ok(k + ': and the page keeps the very list it had open', b[first] === listB && listB.length === 3, String(b[first] === listB));
    }

    const ed = await pair({ [KEY]: { q: [{ id: 1, text: 'one' }, { id: 2, text: 'two' }, { id: 3, text: 'three' }], gone: [{ id: 9, text: 'x' }] } });
    const a = ed.A.get(KEY), b = ed.B.get(KEY), open = b.q[2];
    a.q.splice(0, 1); a.q[0].text = 'two, by A'; delete a.gone; await save(ed.A, KEY, a);
    open.text = 'three, by B'; await save(ed.B, KEY, b);
    const q = ed.held(KEY).q;
    ok('a note deleted in one window stays deleted, and an edit made in each is kept',
       JSON.stringify(q) === '[{"id":2,"text":"two, by A"},{"id":3,"text":"three, by B"}]' && !('gone' in ed.held(KEY)), JSON.stringify(ed.held(KEY)));
    ok('the note being typed in is still the page\'s own object', b.q[1] === open);
    b.q.splice(0, 1); await save(ed.B, KEY, b);
    ok('and what the merge brought in can be deleted here afterwards', ed.held(KEY).q.length === 1, JSON.stringify(ed.held(KEY)));

    /* A save made as the page hides may never hear back: the write is queued with the question, not after its answer. */
    const last = await pair({ [KEY]: { q: [] } });
    const order = [], openTx = last.web.db.set;
    last.web.db.set = (k, v) => { order.push(k); return openTx(k, v); };
    const n = last.A.get(KEY); n.q.push({ id: 1, text: 'last' });
    last.A.set(KEY, n);
    await null; await null; await null; await null;
    ok('an ordinary save puts the map without waiting for the database to answer', order.includes(KEY), JSON.stringify(order));
    await settle(); await last.A.flush();

    const twice = await pair({ [KEY]: { q: [] } });
    const t = twice.A.get(KEY);
    let puts = 0; const put = twice.web.db.set;
    twice.web.db.set = (k, v) => { if (k === KEY) puts++; return put(k, v); };
    t.q.push({ id: 1, text: 'a' }); twice.A.set(KEY, t); t.q.push({ id: 2, text: 'b' }); twice.A.set(KEY, t);
    await settle(); await twice.A.flush();
    ok('two saves in a row from one window are not taken for two windows', twice.held(KEY).q.length === 2 && puts === 2,
       JSON.stringify([twice.held(KEY), puts + ' puts']));

    /* Two saves queued before either is answered, behind another window's. Each expected the count its own last write had
       left, so the first was undone and the second matched the other window's count by accident and wrote over it. */
    const open2 = async (seed, n = 2) => {
      const web = makeWeb({ seed, serial: true }), S = Array.from({ length: n }, () => loadStore(web));
      for (const s of S) await s.ready();
      return { web, S, m: S.map(s => s.get(KEY, {})), done: async () => { for (const s of S) await s.flush(); for (const s of S) await s.flush(); } };
    };
    const q2 = await open2({ [KEY]: { q: [] } });
    q2.m[1].q.push({ id: 'b', text: 'theirs' }); q2.S[1].set(KEY, q2.m[1]); await q2.done();
    for (const id of ['a1', 'a2', 'a3']) { q2.m[0].q.push({ id, text: 'mine' }); q2.S[0].set(KEY, q2.m[0]); }
    await q2.done();
    ok('saves queued together keep what another window had saved before them', q2.web.db.get(KEY).q.map(x => x.id).sort().join() === 'a1,a2,a3,b',
       JSON.stringify(q2.web.db.get(KEY)));

    /* The same, in every order a fixed generator finds: three windows adding, and deleting only what they wrote. */
    let seed = 20261221, worst = '', saves = 0;
    const rnd = n => (seed = (seed * 1664525 + 1013904223) >>> 0) % n;
    for (let run = 0; run < 40 && !worst; run++) {
      const w = await open2({ [KEY]: { q: [{ id: 'old' }] } }, 3), live = new Set(['old']);
      for (let step = 0; step < 14; step++) {
        const i = rnd(3), map = w.m[i], own = (map.q || []).filter(x => x.by === i);
        if (own.length && !rnd(4)) { const x = own[rnd(own.length)]; map.q.splice(map.q.indexOf(x), 1); live.delete(x.id); }
        else { const id = run + '.' + step; (map.q = map.q || []).push({ id, by: i }); live.add(id); }
        w.S[i].set(KEY, map); saves++;
        for (let t = rnd(5); t > 0; t--) await new Promise(r => setTimeout(r, 0));
      }
      await w.done();
      const got = (w.web.db.get(KEY).q || []).map(x => x.id).sort().join(), want = [...live].sort().join();
      if (got !== want) worst = `run ${run}: ${got} for ${want}`;
    }
    ok('three windows saving in every order lose no note and bring none back', !worst && saves === 560, worst || saves + ' saves');

    /* A restore replaces a section, an empty one clears it, whatever another window has saved since this one loaded. */
    const back = async (value, before) => {
      const w = await open2({ [KEY]: { q: [{ id: 'old' }] } });
      w.m[1].q.push({ id: 'theirs' }); w.S[1].set(KEY, w.m[1]); await w.done();
      if (before) { w.m[0].q.push({ id: 'mine' }); w.S[0].set(KEY, w.m[0]); for (let i = 0; i < 8; i++) await null; }      // on its way, not answered
      w.S[0].set(KEY, w.S[0].replacing(value)); await w.done();
      return w;
    };
    const emptied = await back({}), filled = await back({ r: [{ id: 'restored' }] }, true);
    ok('a restore of an empty section clears it, though another window had saved', JSON.stringify(emptied.web.db.get(KEY)) === '{}' && JSON.stringify(emptied.S[0].get(KEY)) === '{}', JSON.stringify(emptied.web.db.get(KEY)));
    ok('a save still queued when the restore is made brings nothing back into it', JSON.stringify(filled.web.db.get(KEY)) === '{"r":[{"id":"restored"}]}', JSON.stringify(filled.web.db.get(KEY)));
    const restored = filled.S[0].get(KEY);
    restored.r.push({ id: 'after' }); filled.S[0].set(KEY, restored); await filled.done();
    filled.m[1].q.push({ id: 'theirs-2' }); filled.S[1].set(KEY, filled.m[1]); await filled.done();
    ok('saves after it are ordinary: the other window adds its new note and not its old ones', JSON.stringify(filled.web.db.get(KEY)) === '{"r":[{"id":"restored"},{"id":"after"}],"q":[{"id":"theirs-2"}]}',
       JSON.stringify(filled.web.db.get(KEY)));
    /* The undo of a restore, an ordinary save of what was there: over one that landed, and beside one that did not. */
    const undone = await back({});
    undone.S[0].set(KEY, undone.m[0]); await undone.done();
    ok('undoing a restore that landed puts back what this window had', JSON.stringify(undone.web.db.get(KEY)) === '{"q":[{"id":"old"}]}', JSON.stringify(undone.web.db.get(KEY)));
    const sick = { seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true }, sickWeb = makeWeb(sick), sa1 = loadStore(sickWeb), sb1 = loadStore(sickWeb);
    await sa1.ready(); await sb1.ready();
    const mineMap = sa1.get(KEY), theirMap = sb1.get(KEY);
    theirMap.q.push({ id: 'theirs' }); sb1.set(KEY, theirMap); await sb1.flush();
    sick.putFails = true; sa1.set(KEY, sa1.replacing({})); await sa1.flush(); sick.putFails = false;
    sa1.set(KEY, mineMap); await sa1.flush();
    ok('undoing one that never landed keeps what the other window had saved', JSON.stringify(sickWeb.db.get(KEY)) === '{"q":[{"id":"old"},{"id":"theirs"}]}', JSON.stringify(sickWeb.db.get(KEY)));

    /* The same question asked in both windows is two exchanges, and each keeps its reply. */
    const CH = CHAT, U = c => ({ role: 'user', content: c }), R = c => ({ role: 'assistant', content: c });
    const say = db => (db.q || []).map(x => (x.role === 'user' ? 'Q' : 'A') + ':' + x.content).join(' ');
    for (const [name, had] of [['an empty thread', []], ['a thread that asked it before', [U('again'), R('first')]]]) {
      const c = await pair({ [CH]: { q: had } }), ca = c.A.get(CH), cb = c.B.get(CH), was = had.map(x => (x.role === 'user' ? 'Q' : 'A') + ':' + x.content + ' ').join('');
      ca.q.push(U('again'), R('to A')); await save(c.A, CH, ca);
      cb.q.push(U('again'), R('to B')); await save(c.B, CH, cb);
      ok('one question asked in two windows on ' + name + ' keeps both, each before its own reply',
         say(c.held(CH)) === was + 'Q:again A:to A Q:again A:to B' && say(cb) === say(c.held(CH)), say(c.held(CH)));
      ok('and no message is one object twice in the page\'s thread (' + name + ')', new Set(cb.q).size === cb.q.length);
    }
    /* A turn that looks something up saves its first words, and that save brings B's exchange in: the real turn, and two
       real stores. Its last words were put at the end, under B's question. */
    const { ApexTurn } = require('../src/core/apexturn.js');
    const live = await pair({ [CH]: { q: [] } }), la = live.A.get(CH), lb = live.B.get(CH), st = ApexTurn.state();
    la.q.push(U('mine')); await save(live.A, CH, la);
    let step = 0;
    await ApexTurn.run(st, { AbortController, groundedBudget: 1, wire: h => h, exchange() {}, grounded: () => false, away: () => false, render() {}, setState() {}, flush() {},
      save: () => live.A.set(CH, la), runTool: () => ({ result: 'found' }),
      oneTurn: async () => {
        await settle(); await live.A.flush();
        if (step++) return { text: 'last words', raw: [], calls: [], outcome: 'answer' };
        lb.q.push(U('theirs'), R('to theirs')); await save(live.B, CH, lb);
        return { text: 'first words', raw: [], calls: [{ id: 'c', name: 'look', input: {} }], outcome: 'tool_calls' };
      } }, null, la.q, '');
    await settle(); await live.A.flush();
    ok('a turn still running keeps its replies together when another window\'s exchange is merged in',
       /Q:mine A:first words A:last words/.test(say(live.held(CH))) && /Q:theirs A:to theirs/.test(say(live.held(CH))) && live.held(CH).q.length === 5, say(live.held(CH)));
    /* Saved when it is asked, and again when it is answered. */
    const s = await pair({ [CH]: { q: [] } }), sa = s.A.get(CH), sb = s.B.get(CH);
    sa.q.push(U('again')); await save(s.A, CH, sa); sb.q.push(U('again')); await save(s.B, CH, sb);
    sb.q.push(R('to B')); await save(s.B, CH, sb); sa.q.push(R('to A')); await save(s.A, CH, sa);
    ok('and a reply that comes after the merge goes under its own question', say(s.held(CH)) === 'Q:again A:to A Q:again A:to B' || say(s.held(CH)) === 'Q:again A:to B Q:again A:to A', say(s.held(CH)));
  }

  head('two windows saving a review log at its cap');
  {
    /* At the cap append() takes a row off the front for each row it adds, in each window on its own, so the two windows'
       logs no longer share their first rows by position. #753 merged by position and refused this every time: the second
       window to save blocked its log for the session. Two windows here, each with the real ReviewLog, both read a full
       log of five with a cap of five, add one review each and save, A first. */
    const CAP = 5;
    const r = [1, 2, 3, 4, 5].map(n => ({ q: 'r' + n, t: n }));
    const web = makeWeb({ seed: { [LOG]: r, reviewClock: { revision: 1, generation: 1, length: 5 } } });
    /* IndexedDB hands every reader its own copy (a structured clone); the fake hands out the stored object itself, which
       would give the two windows one shared log. Copy on the way in and out, as the database does. */
    const copy = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
    const dbGet = web.db.get.bind(web.db), dbSet = web.db.set.bind(web.db);
    web.db.get = k => copy(dbGet(k));
    web.db.set = (k, v) => dbSet(k, copy(v));
    const win = () => {
      const host = loadModule(fs, path, 'src/core/store.js', web);
      host.ReviewLog = loadModule(fs, path, 'src/core/reviewlog.js', web).ReviewLog;
      return host;
    };
    const A = win(), B = win();
    await Promise.all([A.Store.ready(), B.Store.ready()]);
    const save = (w, review) => {
      const rows = w.Store.get(LOG);
      w.ReviewLog.append(rows, review, CAP);
      /* saveSoon() writes at once when the store says it has not hydrated: the same persist() a save always goes
         through, with the log's cap, without waiting on its timer. */
      w.ReviewLog.saveSoon({ saveJSON: (k, v) => w.Store.set(k, v), key: () => LOG, log: () => rows, cap: () => CAP,
                             store: () => ({ isHydrated: () => false }) });
      return rows;
    };
    save(A, { q: 'a1', t: 6 });
    await settle(); await A.Store.flush();
    const rowsB = save(B, { q: 'b1', t: 7 });
    await settle(); await B.Store.flush();
    const want = JSON.stringify([r[2], r[3], r[4], { q: 'a1', t: 6 }, { q: 'b1', t: 7 }]);
    ok('the second window to save at the cap is not blocked', !A.Store.logConflict() && !B.Store.logConflict(),
       JSON.stringify({ A: A.Store.logConflict(), B: B.Store.logConflict() }));
    ok('and the database holds both reviews, trimmed to the cap from the front', JSON.stringify(web.db.get(LOG)) === want,
       JSON.stringify(web.db.get(LOG)));
    ok('and the second window\'s own log is what was committed', JSON.stringify(rowsB) === want, JSON.stringify(rowsB));

    /* A review answered while that merged write is in flight: it is kept, after the merge, and the log is still trimmed to
       its cap, so the next save, with no new row, cannot commit a longer one. The row is added at the moment the merged
       log is put, before the transaction completes. */
    const rowsA = A.Store.get(LOG);
    A.ReviewLog.append(rowsA, { q: 'a2', t: 9 }, CAP);
    B.ReviewLog.append(B.Store.get(LOG), { q: 'b2', t: 8 }, CAP);
    B.ReviewLog.saveSoon({ saveJSON: (k, v) => B.Store.set(k, v), key: () => LOG, log: () => B.Store.get(LOG), cap: () => CAP,
                           store: () => ({ isHydrated: () => false }) });
    await settle(); await B.Store.flush();
    /* Now A's save meets B's and is merged; the hook adds A's next review while that merged write is being put. */
    const putB = web.db.set;
    let added = false;
    web.db.set = (k, v) => {
      const out = putB(k, v);
      if (k === LOG && !added) { added = true; A.ReviewLog.append(rowsA, { q: 'a3', t: 10 }, CAP); }
      return out;
    };
    A.ReviewLog.saveSoon({ saveJSON: (k, v) => A.Store.set(k, v), key: () => LOG, log: () => rowsA, cap: () => CAP,
                           store: () => ({ isHydrated: () => false }) });
    await settle(); await A.Store.flush();
    web.db.set = putB;
    const inFlight = JSON.stringify(rowsA.map(x => x.q));
    ok('a review added while a merged write is in flight is kept, and the log stays at its cap',
       added && rowsA.length === CAP && rowsA[CAP - 1].q === 'a3' && !A.Store.logConflict(), inFlight);
    A.ReviewLog.saveSoon({ saveJSON: (k, v) => A.Store.set(k, v), key: () => LOG, log: () => rowsA, cap: () => CAP,
                           store: () => ({ isHydrated: () => false }) });
    await settle(); await A.Store.flush();
    ok('and the next save, with no new row, commits no more than the cap',
       (web.db.get(LOG) || []).length === CAP, JSON.stringify((web.db.get(LOG) || []).map(x => x.q)));
  }

  head('the review log is folded, not chosen');
  {
    /* The array-shaped key. Choosing either side would drop reviews; merge()
       unions them, and it is the same merge() hydration already uses. */
    const a = makeWeb({ openFails: true });
    const A = loadStore(a);
    await A.ready();
    A.set(LOG, [{ q: 1 }, { q: 2 }, { q: 3 }]);
    await settle();

    const b = reload(a, {});
    b.db.set(LOG, [{ q: 1 }, { q: 9 }]);     // a row the local copy never had
    const B = loadStore(b);
    await B.ready();
    await settle();

    const rows = B.get(LOG) || [];
    const ids = rows.map(r => r.q).sort((x, y) => x - y);
    ok('every row from both sides survives', ids.join(',') === '1,2,3,9', ids.join(','));
    ok('and none is duplicated', rows.length === 4, String(rows.length));
  }

  head('a stamped key whose re-write also fails keeps its local copy');
  {
    /* Fail-safe on the recovery path itself: if migration cannot write the
       folded value, it must not delete the only copy that has it. */
    const a = makeWeb({ openFails: true });
    const A = loadStore(a);
    await A.ready();
    A.set(KEY, { note: 'NEW' });
    await settle();

    const b = reload(a, { putFails: true });
    b.db.set(KEY, { note: 'OLD' });
    const B = loadStore(b);
    await B.ready();
    await settle();

    ok('the local copy is still there', b.ls.get(KEY) !== undefined,
       b.ls.get(KEY) === undefined ? 'DELETED — the only newer copy is gone' : 'kept');
    ok('and it still carries its stamp, so the next launch retries',
       JSON.parse(b.ls.get('accsap12.store.fellback') || '[]').indexOf(KEY) > -1);
  }

  /* A deletion made while the database refused writes. The session that made
     it was hydrated from the database, so its fallback copy is whole: a key
     missing from it was deleted, and recovery must not fold it back in. */
  const CHAT = 'accsap12.chat';
  const deletedAcross = async (key, before, after) => {
    const a = makeWeb({ seed: { [key]: before }, putFails: true });
    const A = loadStore(a);
    await A.ready();
    ok('(the session was hydrated from the database)', JSON.stringify(A.get(key)) === JSON.stringify(before),
       JSON.stringify(A.get(key)));
    A.set(key, after);
    await settle();
    const b = reload(a, {});
    const B = loadStore(b);
    await B.ready();
    await settle();
    return { app: B.get(key), db: b.db.get(key), ls: b.ls.get(key),
             stamps: [b.ls.get('accsap12.store.fellback'), b.ls.get('accsap12.store.fellback.whole')] };
  };

  head('a deletion made while the database refused writes stays deleted');
  {
    const r = await deletedAcross(KEY, { keep: { t: 'kept' }, gone: { t: 'deleted' } }, { keep: { t: 'kept' } });
    ok('the deleted note does not come back to the app', JSON.stringify(r.app) === '{"keep":{"t":"kept"}}', JSON.stringify(r.app));
    ok('nor to the database', JSON.stringify(r.db) === '{"keep":{"t":"kept"}}', JSON.stringify(r.db));
    ok('the local copy is cleared once across', r.ls === undefined);
    ok('and both stamps with it', r.stamps[0] === undefined && r.stamps[1] === undefined, JSON.stringify(r.stamps));
  }

  head('deleting the last note leaves no notes');
  {
    const r = await deletedAcross(KEY, { only: { t: 'the last one' } }, {});
    ok('the app reads an empty map', JSON.stringify(r.app) === '{}', JSON.stringify(r.app));
    ok('and the database holds one', JSON.stringify(r.db) === '{}', JSON.stringify(r.db));
  }

  head('a conversation cleared while the database refused writes stays cleared');
  {
    const r = await deletedAcross(CHAT, { Q1: [{ content: 'cleared' }], Q2: [{ content: 'kept' }] },
                                  { Q2: [{ content: 'kept' }] });
    ok('the cleared conversation does not come back', JSON.stringify(r.app) === '{"Q2":[{"content":"kept"}]}', JSON.stringify(r.app));
    ok('nor to the database', JSON.stringify(r.db) === '{"Q2":[{"content":"kept"}]}', JSON.stringify(r.db));
  }

  head('a later session without the database, started from a whole copy, deletes too');
  {
    /* A: hydrated, writes refused, leaves a whole copy. C: no database at all,
       boots on that copy and deletes from it. B: the database is back. */
    const a = makeWeb({ seed: { [KEY]: { keep: 1, gone: 1 } }, putFails: true });
    const A = loadStore(a);
    await A.ready();
    A.set(KEY, { keep: 1, gone: 1, added: 1 });
    await settle();
    const c = reload(a, { openFails: true });
    const C = loadStore(c);
    await C.ready();
    ok('(C booted on the local copy)', JSON.stringify(C.get(KEY)) === '{"keep":1,"gone":1,"added":1}', JSON.stringify(C.get(KEY)));
    C.set(KEY, { keep: 1, added: 1 });
    await settle();
    const b = reload(c, {});
    const B = loadStore(b);
    await B.ready();
    await settle();
    ok('the note deleted in C stays deleted', JSON.stringify(B.get(KEY)) === '{"keep":1,"added":1}', JSON.stringify(B.get(KEY)));
  }

  head('a whole copy does not erase what another window saved beside it');
  {
    /* A's writes are refused while B's land. A's copy is whole as A knew it, so the next launch took it over the
       database, and what B had saved was gone. */
    const both = async (key, one, bFirst, refusedAtNextLaunch) => {
      const opts = { seed: { [key]: { q: [one('old')] } }, serial: true }, web = makeWeb(opts), A = loadStore(web), B = loadStore(web);
      await A.ready(); await B.ready();
      const refused = async () => { opts.putFails = true; const m = A.get(key); m.q.push(one('mine')); A.set(key, m); await A.flush(); opts.putFails = false; };
      const lands = async () => { const m = B.get(key); m.q.push(one('theirs')); B.set(key, m); await B.flush(); };
      if (bFirst) { await lands(); await refused(); } else { await refused(); await lands(); }
      const has = (m, w) => JSON.stringify(m || {}).includes(w);
      const set = has(web.db.get(key), 'theirs') && !has(web.db.get(key), 'mine') && has(web.ls.get(key), 'mine');
      const next = reload(web, { putFails: refusedAtNextLaunch }), N = loadStore(next);
      await N.ready(); await settle();
      return { set, all: ['old', 'mine', 'theirs'].every(w => has(N.get(key), w)), app: JSON.stringify(N.get(key)), next };
    };
    const kinds = [[KEY, id => ({ id, text: id })], [CHAT, content => ({ role: 'user', content })], ['accsap12.ink', p => ({ p: [p] })]];
    for (const [key, one] of kinds) for (const bFirst of [false, true]) {
      const r = await both(key, one, bFirst, false);
      ok(`(${key}: one window's save landed and the other's fell back)`, r.set);
      ok(`${key}: the next launch has both windows' entries, ${bFirst ? 'the saved one first' : 'the refused one first'}`, r.all, r.app);
      ok(`${key}: and the copy and every stamp are cleared`, ![...r.next.ls.keys()].some(k => k === key || /fellback/.test(k)), [...r.next.ls.keys()].join());
    }
    /* Two windows, a save refused or not at random, and a relaunch after each few, sometimes with no database: nothing
       added is missing or there twice. Seeded, so a failure is the same one again. */
    let seed = 7, wrong = '', added = 0, fell = 0;
    const rnd = n => (seed = (seed * 48271) % 2147483647) % n, nameOf = x => x.id || x.content || x.p[0];
    for (let run = 0; run < 15 && !wrong; run++) for (const [key, one] of kinds) {
      let opts = { seed: { [key]: { q: [one('old')] } }, serial: true }, web = makeWeb(opts);
      const want = ['old'];
      for (let life = 0; life < 3; life++) {
        const S = [loadStore(web), loadStore(web)];
        await S[0].ready(); await S[1].ready();
        for (let i = 0; i < 5; i++) {
          const w = S[rnd(2)], m = w.get(key, {}), id = `${run}-${life}-${i}`;
          (m.q = m.q || []).push(one(id)); want.push(id); added++;
          opts.putFails = rnd(2) === 0; w.set(key, m); await w.flush(); opts.putFails = false;
          if (web.ls.has(key)) fell++;
        }
        opts = { serial: true, openFails: life < 2 && rnd(4) === 0 }; web = reload(web, opts);
      }
      const N = loadStore(web); await N.ready(); await settle();
      const have = N.get(key).q.map(nameOf), gone = want.filter(id => !have.includes(id)), twice = have.filter((id, i) => have.indexOf(id) !== i);
      if (gone.length || twice.length) wrong = wrong || `${key}, run ${run}: missing ${gone.join() || 'none'}, twice ${twice.join() || 'none'}`;
    }
    ok('two windows, refused at random over three launches, lose nothing and repeat nothing', !wrong && fell > 100, wrong || `${added} entries, ${fell} saves beside a copy`);
    /* A's save lands after B has put its own in the copy: A may not remove it. */
    {
      const opts = { seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true }, web = makeWeb(opts), A = loadStore(web), B = loadStore(web);
      await A.ready(); await B.ready();
      const put = async (W, id, refused) => { opts.putFails = refused; const m = W.get(KEY); m.q.push({ id }); W.set(KEY, m); await W.flush(); opts.putFails = false; };
      await put(A, 'a1', true); await put(B, 'b1', true); await put(A, 'a2', false);
      ok('a window whose save lands leaves the other window\'s copy, stamped, for the next launch', /b1/.test(web.ls.get(KEY) || '') && /notes/.test(web.ls.get('accsap12.store.fellback') || ''), String(web.ls.get(KEY)));
    }
    /* A restore stands in for everything, the other window's copy with it, and whatever the database has gained since. */
    {
      const opts = { seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true }, web = makeWeb(opts), A = loadStore(web), B = loadStore(web);
      await A.ready(); await B.ready();
      const m = B.get(KEY); m.q.push({ id: 'landed' }); B.set(KEY, m); await B.flush();
      opts.putFails = true; m.q.push({ id: 'theirs' }); B.set(KEY, m); await B.flush();
      A.set(KEY, A.replacing({ r: [{ id: 'restored' }] })); await A.flush();
      const next = reload(web, {}), N = loadStore(next); await N.ready(); await settle();
      ok('a restore the database refused is still the whole of it at the next launch', JSON.stringify(N.get(KEY)) === '{"r":[{"id":"restored"}]}', JSON.stringify(N.get(KEY)));
    }
    /* The stamp refused: the older copy keeps the revision it was made at. */
    const full = { seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true, putFails: true }, fw = makeWeb(full), F = loadStore(fw);
    await F.ready();
    fw.ls.set('accsap12.store.fellback.base', JSON.stringify({ [KEY]: 'earlier' }));
    const put = fw.localStorage.setItem;
    fw.localStorage.setItem = (k, v) => { if (k === 'accsap12.store.fellback') throw new Error('full'); return put.call(fw.localStorage, k, v); };
    F.set(KEY, { q: [] }); await F.flush();
    ok('a fallback that could not be stamped leaves the recorded revision as it was', JSON.parse(fw.ls.get('accsap12.store.fellback.base') || '{}')[KEY] === 'earlier', String(fw.ls.get('accsap12.store.fellback.base')));
    const still = await both(...kinds[0], false, true);
    ok('a launch that cannot write either still loads both, and keeps the copy', still.all && still.next.ls.get(KEY) !== undefined, still.app);
  }

  head('a restore is the whole of it, whatever copy stood beside it');
  {
    /* Codex's review of #880: a restore that landed and was flushed left another window's earlier copy, and the next launch
       folded the old records back in; and one made with no database was put together with the map it never saw. */
    const kinds = [[KEY, id => ({ id, text: id })], [CHAT, content => ({ role: 'user', content })], ['accsap12.ink', p => ({ p: [p] })]];
    const run = async (key, one, mode) => {
      const opts = { seed: { [key]: { q: [one('old')] } }, serial: true, openFails: mode === 'no database' }, web = makeWeb(opts), A = loadStore(web), B = loadStore(web);
      await A.ready(); await B.ready();
      const theirs = async id => { opts.putFails = true; const m = B.get(key); m.q.push(one(id)); B.set(key, m); await B.flush(); opts.putFails = false; };
      if (mode !== 'no database') await theirs('before');
      const value = { r: [one('restored')] };
      if (mode === 'written meanwhile') { A.set(key, A.replacing(value)); const f = A.flush(); await theirs('after'); await f; }
      else { A.set(key, A.replacing(value)); await A.flush(); }
      if (mode === 'written later') await theirs('after');
      left[mode] = [...web.ls.keys()].filter(k => k === key || /fellback/.test(k)).join();
      const next = reload(web, {}), N = loadStore(next); await N.ready(); await settle();
      return JSON.stringify(N.get(key));
    };
    const left = {};
    for (const [key, one] of kinds) {
      const only = JSON.stringify({ r: [one('restored')] });
      for (const mode of ['a copy from before', 'no database']) { const got = await run(key, one, mode); ok(`${key}, ${mode}: the next launch has the restore and nothing else`, got === only, got); }
      ok(`${key}: once the restore has landed the copy it stood in for is gone, with its stamps`, left['a copy from before'] === '', left['a copy from before']);
      for (const mode of ['written meanwhile', 'written later']) {
        const got = await run(key, one, mode);
        ok(`${key}, a copy ${mode}: what was added after the restore is kept, and what was replaced stays replaced`, /restored/.test(got) && /after/.test(got) && !/"old"/.test(got), got);
      }
    }
    /* localStorage nearly full: the restored map is smaller than the copy it replaces and fits, and its record does not. */
    const near = async restore => {
      const o = { seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true, putFails: true }, w = makeWeb(o), T = loadStore(w), put = w.localStorage.setItem;
      await T.ready();
      w.localStorage.setItem = (k, v) => { if (k === 'accsap12.store.fellback.base') throw new Error('QuotaExceededError'); return put.call(w.localStorage, k, v); };
      T.set(KEY, restore ? T.replacing({ r: [{ id: 'restored' }] }) : { q: [] }); await T.flush();
      const n = loadStore(reload(w, {})); await n.ready();
      return JSON.stringify(n.get(KEY));
    };
    const whole = await near(true), folded = await near(false);
    ok('a restore whose record would not fit is still the whole of it', whole === '{"r":[{"id":"restored"}]}', whole);
    ok('and an ordinary save whose record would not fit is folded, so nothing it may not have seen is lost', /"old"/.test(folded), folded);
    /* An ordinary save with no database is not a restore: it may not erase what it never saw. */
    const opts = { seed: { [KEY]: { q: [{ id: 'unseen' }] } }, openFails: true }, web = makeWeb(opts), A = loadStore(web);
    await A.ready(); A.set(KEY, { q: [{ id: 'mine' }] }); await A.flush();
    const N = loadStore(reload(web, {})); await N.ready();
    ok('an ordinary save with no database keeps the records it could not see', /unseen/.test(JSON.stringify(N.get(KEY))) && /mine/.test(JSON.stringify(N.get(KEY))), JSON.stringify(N.get(KEY)));
  }

  head('a window that saves while another is being launched loses nothing');
  {
    /* The launch read the database, waited, and wrote what it had read; and it read the stamps once, before the first key. So
       the save or the copy another window made in between was written over, or thrown away as litter. Every moment is tried. */
    const INK = 'accsap12.ink', bad = [];
    let tried = 0;
    for (let wait = 0; wait <= 12; wait++) for (const how of ['save', 'fall back', 'fall back on the same']) {
      const opts = { seed: { [KEY]: { q: [{ id: 'old' }] }, [INK]: { q: [{ p: ['old'] }] } }, serial: true }, web = makeWeb(opts), A = loadStore(web), B = loadStore(web);
      await A.ready(); await B.ready();
      const key = how === 'fall back' ? INK : KEY, m = A.get(key), falls = how !== 'save', had = () => web.ls.get(KEY);
      opts.putFails = true; m.q.push(key === KEY ? { id: 'copied' } : { p: ['copied'] }); A.set(key, m); await A.flush(); opts.putFails = false;
      const L = loadStore(web), up = L.ready();
      for (let i = 0; i < wait; i++) await new Promise(r => setTimeout(r, 0));
      const b = B.get(KEY); b.q.push({ id: 'meanwhile' });
      const then = had();
      if (falls) opts.putFails = true;
      B.set(KEY, b);
      if (falls) { for (let i = 0; i < 8 && (!had() || had() === then); i++) await new Promise(r => setTimeout(r, 0)); opts.putFails = false; }
      await B.flush(); await up; await settle();
      const N = loadStore(reload(web, { serial: true })); await N.ready(); await settle(); tried++;
      const got = JSON.stringify([N.get(KEY), N.get(INK)]);
      if (!/meanwhile/.test(got) || !/copied/.test(got)) bad.push(`${how} at ${wait}: ${got}`);
    }
    ok('an entry another window saves, or falls back with, at any moment of a launch is there after it', !bad.length && tried === 39, bad.slice(0, 2).join(' ; ') || tried + ' moments');
    /* Another window's copy written between this one's read of localStorage and its write. */
    const opts = { seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true }, web = makeWeb(opts), A = loadStore(web);
    await A.ready(); opts.putFails = true;
    const put = web.localStorage.setItem; let once = true;
    web.localStorage.setItem = (k, v) => { if (once && k === 'accsap12.store.fellback') { once = false; put.call(web.localStorage, k, v); web.ls.set(KEY, JSON.stringify({ q: [{ id: 'old' }, { id: 'slipped in' }] })); return; } put.call(web.localStorage, k, v); };
    const m = A.get(KEY); m.q.push({ id: 'mine' }); A.set(KEY, m); await A.flush();
    ok('a copy that appears while this window prepares its own is joined, not written over', !once && /slipped in/.test(web.ls.get(KEY)) && /mine/.test(web.ls.get(KEY)), String(web.ls.get(KEY)));
  }

  head('a copy that will not stand still is never written over');
  {
    /* Another window writes the copy each time this one has prepared its own, `times` times over. */
    const busy = async times => {
      const o = { seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true, putFails: true }, w = makeWeb(o), A = loadStore(w), put = w.localStorage.setItem, told = [];
      await A.ready(); A.onFailure(k => told.push(k));
      let n = 0, inside = false;
      const get = w.localStorage.getItem;
      w.localStorage.getItem = k => {
        const was = get.call(w.localStorage, k);
        if (k !== KEY) return was;
        if (!inside && n < times) { inside = true; n++; const m = JSON.parse(was || '{"q":[{"id":"old"}]}'); m.q.push({ id: 'other-' + n }); w.ls.set(KEY, JSON.stringify(m)); w.ls.set('accsap12.store.fellback', JSON.stringify([KEY])); inside = false; }
        return get.call(w.localStorage, k);                    // it is read as they left it: what they write after the last look cannot be seen
      };
      const m = A.get(KEY); m.q.push({ id: 'mine' }); A.set(KEY, m); await A.flush();
      const ids = (JSON.parse(w.ls.get(KEY) || '{}').q || []).map(x => x.id);
      return { ids, n, told, stamped: /notes/.test(w.ls.get('accsap12.store.fellback') || '') };
    };
    const some = await busy(12), want = Array.from({ length: some.n }, (_, i) => 'other-' + (i + 1));
    ok('one that changes many times is joined once it stops', some.n >= 8 && want.every(x => some.ids.includes(x)) && some.ids.includes('mine'), some.ids.join());
    const never = await busy(1e6), all = Array.from({ length: never.n }, (_, i) => 'other-' + (i + 1));
    ok('one that never stops is left as it is, still stamped, and the page is told its save failed',
       all.every(x => never.ids.includes(x)) && never.stamped && never.told.includes(KEY), `${never.ids.length} of ${never.n + 1}, stamped ${never.stamped}, told ${never.told}`);
    /* The other window had not seen everything this one had. What its copy lacks, it did not delete. */
    {
      const o = { seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true }, w = makeWeb(o), A = loadStore(w), get = w.localStorage.getItem;
      await A.ready();
      const m = A.get(KEY); m.q.push({ id: 'landed' }); A.set(KEY, m); await A.flush();
      for (const stops of [true, false]) {
        o.putFails = true;
        let n = 0;
        w.localStorage.getItem = k => {
          if (k === KEY && (!stops || n < 3)) { n++; w.ls.set(KEY, JSON.stringify({ q: [{ id: 'old' }, { id: 'theirs-' + n }] })); w.ls.set('accsap12.store.fellback', JSON.stringify([KEY])); }
          return get.call(w.localStorage, k);
        };
        m.q.push({ id: 'mine' }); A.set(KEY, m); await A.flush();
        w.localStorage.getItem = get;
        const N = loadStore(reload(w, {})); await N.ready(); await settle();
        const got = JSON.stringify(N.get(KEY));
        ok(`what the other window had never seen is not taken for deleted, whether its copy ${stops ? 'stops changing' : 'goes on'}`, /landed/.test(got) && /theirs/.test(got), got);
      }
    }
    /* A save that does not fit is undone for its own key, and for no other: a second window stamped its chats meanwhile. */
    const o = { seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true, putFails: true }, w = makeWeb(o), A = loadStore(w), put = w.localStorage.setItem;
    await A.ready();
    w.localStorage.setItem = (k, v) => {
      if (k === KEY) { w.ls.set(CHAT, '{"q":[]}'); w.ls.set('accsap12.store.fellback', JSON.stringify([...JSON.parse(w.ls.get('accsap12.store.fellback') || '[]'), CHAT])); throw new Error('QuotaExceededError'); }
      return put.call(w.localStorage, k, v);
    };
    A.set(KEY, { q: [] }); await A.flush();
    const left = JSON.parse(w.ls.get('accsap12.store.fellback') || '[]');
    ok('undoing a save that did not fit takes back its own stamp and leaves another window\'s', left.join() === CHAT, left.join() || 'none');
  }

  head('a map that cannot be written as text does not replace the copy that was');
  {
    /* The fallback's text came from json(), which answers "[object Object]" for what JSON refuses: that was written over a good
       copy, flush() said it was saved, and the next launch had lost the notes in it. No screen is known to make such a map. */
    const cyclic = () => { const n = { id: 'bad' }; n.self = n; return n; };
    /* The defect also left a promise of the store's own rejected, which ends a Node process: heard here, so that each check is reached. */
    const hear = () => {}; process.on('unhandledRejection', hear);
    const NAMES = [KEY, 'accsap12.store.fellback', 'accsap12.store.fellback.whole', 'accsap12.store.fellback.base'], bytes = w => J(NAMES.map(k => w.ls.get(k)));
    const J = JSON.stringify, start = async over => {
      const opts = Object.assign({ seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true, putFails: true }, over), web = makeWeb(opts), S = loadStore(web), told = [];
      await S.ready(); S.onFailure(k => told.push(k));
      return { opts, web, S, told };
    };
    const landed = S => S.flush().catch(e => 'rejected: ' + e.message);        // a rejection is an answer here, not the end of the suite
    const next = async web => { try { const N = loadStore(reload(web, { serial: true })); await N.ready(); await settle(); return J(N.get(KEY)); } catch (e) { return 'the launch threw: ' + e.message; } };
    for (const [what, spoil] of [
      ['a cycle', m => { m.q.push(cyclic()); return m; }],
      ['an entry whose toJSON throws', m => { m.q.push({ id: 'bad', toJSON() { throw new Error('no'); } }); return m; }],
      ['a map JSON has no text for', m => { m.toJSON = () => undefined; return m; }],
    ]) {
      const { web, S, told } = await start(), m = S.get(KEY);
      m.q.push({ id: 'saved' }); S.set(KEY, m);
      const good = await landed(S), before = bytes(web);
      ok(`(${what}: a valid save falls back first, and is said to be saved)`, good === true && !told.length && web.ls.get(KEY) === '{"q":[{"id":"old"},{"id":"saved"}]}', web.ls.get(KEY));
      const bad = spoil(m); S.set(KEY, bad);
      const flushed = await landed(S);
      ok(`${what}: flush() is false and the page is told`, flushed === false && told.join() === KEY, `${flushed}, told ${told.join() || 'nobody'}`);
      ok(`${what}: the copy, its stamps and its record are byte for byte as they were`, bytes(web) === before, web.ls.get(KEY));
      const after = await next(web);
      ok(`${what}: the next launch has the note saved before it`, after === '{"q":[{"id":"old"},{"id":"saved"}]}', after);
      /* The map mended, the same window saves again. */
      delete m.toJSON; m.q = m.q.filter(x => x.id !== 'bad'); m.q.push({ id: 'later' }); S.set(KEY, m);
      ok(`${what}: and once it is mended the next save is taken`, await landed(S) === true && await next(web) === '{"q":[{"id":"old"},{"id":"saved"},{"id":"later"}]}', web.ls.get(KEY));
    }
    {
      const { web, S, told } = await start(), before = bytes(web);
      S.set(KEY, { q: [cyclic()] });
      ok('with no copy yet, none is made and no stamp is left', await landed(S) === false && told.join() === KEY && bytes(web) === before && await next(web) === '{"q":[{"id":"old"}]}', bytes(web));
    }
    {
      const { web, S, told } = await start(), m = S.get(KEY);
      m.q.push({ id: 'saved' }); S.set(KEY, m); await landed(S);
      const before = bytes(web);
      S.set(KEY, S.replacing({ r: [cyclic()] }));
      ok('nor does a restore replace it', await landed(S) === false && told.join() === KEY && bytes(web) === before, web.ls.get(KEY));
    }
    {
      const opts = { seed: { [KEY]: { q: [{ id: 'old' }] } }, serial: true, putFails: true }, web = makeWeb(opts), A = loadStore(web), B = loadStore(web);
      await A.ready(); await B.ready();
      const b = B.get(KEY); b.q.push({ id: 'theirs' }); B.set(KEY, b); await B.flush();
      const before = bytes(web), a = A.get(KEY); a.q.push(cyclic()); A.set(KEY, a);
      ok('nor is another window\'s copy joined to it', await landed(A) === false && bytes(web) === before && /theirs/.test(await next(web)), web.ls.get(KEY));
    }
    {
      const { S } = await start({ openFails: true });
      const said = q => { try { return S.set(KEY, { q }); } catch (e) { return 'threw ' + e.message; } }, bad = said([cyclic()]), fine = said([{ id: 'fine' }]);
      ok('with no database set() itself answers false, and true for the next that can be written', bad === false && fine === true, `${bad}, ${fine}`);
    }
    {
      /* IndexedDB keeps a cycle, so the database can take a map that has no text. The store's own snapshot of it was
         "[object Object]", and the next save the database refused, a valid one, failed on reading that: flush() rejected, nobody was
         told, and nothing was written. */
      const { opts, web, S, told } = await start({ putFails: false }), m = S.get(KEY);
      m.q.push(cyclic()); S.set(KEY, m);
      ok('(the database takes the cycle)', await landed(S) === true);
      m.q.pop(); m.q.push({ id: 'valid' }); opts.putFails = true; S.set(KEY, m);
      const flushed = await landed(S);
      ok('a valid save refused after it still falls back', flushed === true && !told.length && /"valid"/.test(web.ls.get(KEY) || ''), `${flushed}, ${web.ls.get(KEY)}`);
      const web2 = makeWeb({ serial: true, seed: Object.fromEntries(web.db) }); for (const [k, v] of web.ls) web2.ls.set(k, v);
      const N = loadStore(web2); await N.ready(); await settle();
      const ids = N.get(KEY).q.map(x => x.id);
      ok('and the next launch has it, with what was there before', ids.includes('old') && ids.includes('valid'), ids.join());
    }
    process.off('unhandledRejection', hear);
  }

  head('the same question asked in two windows is two questions');
  {
    const ask = async (refused, split) => {
      const opts = { seed: { [CHAT]: { q: [] } }, serial: true, putFails: refused }, web = makeWeb(opts), S = [loadStore(web), loadStore(web)], maps = [];
      for (const s of S) { await s.ready(); maps.push(s.get(CHAT)); }
      const turns = maps.map((m, i) => [{ role: 'user', content: 'same' }, { role: 'assistant', content: 'reply ' + i }]);
      const save = async (i, x) => { const l = maps[i].q, at = l.indexOf(turns[i][0]); if (at < 0) l.push(x); else l.splice(at + 1, 0, x); S[i].set(CHAT, maps[i]); await S[i].flush(); };
      if (split) for (const n of [0, 1]) for (const i of [0, 1]) await save(i, turns[i][n]);
      else for (const i of [0, 1]) { maps[i].q.push(...turns[i]); S[i].set(CHAT, maps[i]); await S[i].flush(); }
      const N = loadStore(reload(web, {})); await N.ready();
      return N.get(CHAT).q.map(x => (x.role === 'user' ? 'Q' : x.content)).join(' ');
    };
    for (const refused of [false, true]) for (const split of [false, true]) {
      const got = await ask(refused, split);
      ok(`${refused ? 'both refused' : 'both saved'}, ${split ? 'question and reply apart' : 'together'}: each reply has its own question`, got === 'Q reply 0 Q reply 1' || got === 'Q reply 1 Q reply 0', got);
    }
    /* And at random: no question or reply is lost and no reply said twice. Where one reply stands among several questions
       that read alike is not claimed: with half the saves refused it is sometimes under its neighbour. */
    let seed = 3, bad = '', asked = 0;
    const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
    for (const odds of [0, 50]) for (let run = 0; run < 20 && !bad; run++) {
      let opts = { seed: { [CHAT]: { q: [] } }, serial: true }, web = makeWeb(opts), n = 0;
      for (let life = 0; life < 2; life++) {
        const S = [loadStore(web), loadStore(web)]; await S[0].ready(); await S[1].ready();
        for (let i = 0; i < 3; i++) {
          const w = S[rnd(2)], m = w.get(CHAT, {}), list = m.q = m.q || [], a = { role: 'user', content: 'same' };
          const put = async () => { opts.putFails = rnd(100) < odds; w.set(CHAT, m); await w.flush(); opts.putFails = false; };
          list.push(a); if (rnd(2)) await put();
          m.q.splice(m.q.indexOf(a) + 1, 0, { role: 'assistant', content: 'r' + n++ }); await put();
        }
        opts = { serial: true }; web = reload(web, opts);
      }
      const N = loadStore(web); await N.ready(); asked += n;
      const got = N.get(CHAT).q, said = got.filter(x => x.role !== 'user').map(x => x.content), Q = got.length - said.length;
      if (Q < n || new Set(said).size !== n || said.length !== n) bad = `run ${run}, ${odds}% refused: ${n} asked, ${Q} questions, ${said.length} replies, ${new Set(said).size} different`;
    }
    ok('asked at random in two windows, no question or reply is lost and none is said twice', !bad && asked === 240, bad || asked + ' questions');
  }

  head('one bank\'s offline copy is not read by another bank\'s snapshot');
  {
    /* A fallback writes three names beside a log or a map. Each must be the open bank's own: another bank's snapshot, read
       as this one's, says fewer of the copy's rows are in the database than are, and they are added a second time. */
    const box = { localStorage: { m: new Map(), getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }, setItem(k, v) { this.m.set(k, String(v)); }, removeItem(k) { this.m.delete(k); } }, confirm: () => true, crypto: globalThis.crypto };
    new Function('window', fs.readFileSync(path.join(__dirname, '..', 'src/core/bankseal.js'), 'utf8'))(box);
    const bankOf = s => box.BankSeal.start({ id: s }, [1, 2, 3].map(n => ({ id: s + n, s: s + n, o: ['x', 'y'], ci: 0 })));
    const first = bankOf('first'), second = bankOf('second');
    const shared = [LOG, LOG + '.base', KEY, 'accsap12.store.fellback', 'accsap12.store.fellback.whole', 'accsap12.store.fellback.base'].filter(k => first.key(k) === second.key(k));
    ok('(the two banks keep their records apart)', first.profile.scope !== second.profile.scope && first.key(LOG) !== second.key(LOG));
    ok('every name a fallback writes is the bank\'s own', !shared.length, shared.join(', '));
  }

  head('a session that never saw the database still folds, and loses nothing');
  {
    /* The other side of the same line. The database will not open and
       localStorage has nothing (the key migrated long ago), so the app starts
       from an empty map: a note it writes is new, and the database's notes
       are ones it never saw, not ones it deleted. Taking its copy whole would
       throw all of them away. */
    const a = makeWeb({ openFails: true });
    const A = loadStore(a);
    await A.ready();
    A.set(KEY, { fresh: 1 });
    await settle();
    ok('(its copy is not marked whole)', a.ls.get('accsap12.store.fellback.whole') === undefined,
       String(a.ls.get('accsap12.store.fellback.whole')));
    const b = reload(a, {});
    b.db.set(KEY, { older: 1 });
    const B = loadStore(b);
    await B.ready();
    await settle();
    ok('the notes it never saw are kept, and its own is added', JSON.stringify(B.get(KEY)) === '{"older":1,"fresh":1}', JSON.stringify(B.get(KEY)));
  }

  head('a write that lands after a fallback retires the local copy');
  {
    /* One refused write leaves a whole local copy; the next write reaches the
       database. That copy is now OLDER than the database, and taken whole on
       the next launch it would throw away everything written after it. */
    const opts = { seed: { [KEY]: { a: 1 } }, putFails: true };
    const a = makeWeb(opts);
    const A = loadStore(a);
    await A.ready();
    A.set(KEY, { a: 1, b: 1 });
    await settle();
    ok('(the refused write fell back)', a.ls.get(KEY) !== undefined);
    opts.putFails = false;
    A.set(KEY, { a: 1, b: 1, c: 1 });
    await settle();
    ok('the stale local copy is removed once the database has the newer value', a.ls.get(KEY) === undefined,
       String(a.ls.get(KEY)));
    ok('and so are its stamps', a.ls.get('accsap12.store.fellback') === undefined &&
       a.ls.get('accsap12.store.fellback.whole') === undefined);
    const b = reload(a, {});
    const B = loadStore(b);
    await B.ready();
    await settle();
    ok('the next launch keeps what was written after the fallback', JSON.stringify(B.get(KEY)) === '{"a":1,"b":1,"c":1}',
       JSON.stringify(B.get(KEY)));
  }

  head('a local copy migration could not move is loaded, and survives the session');
  {
    /* X leaves a whole local copy. Y's migration cannot write it (the database
       still refuses), so it stays in localStorage — but Y must still load it,
       or Y works from the older database value, and whatever Y then writes is
       either missing the copy's entries or is overwritten by the copy later. */
    const x = makeWeb({ seed: { [KEY]: { a: 1 } }, putFails: true });
    const X = loadStore(x);
    await X.ready();
    X.set(KEY, { a: 1, b: 1 });
    await settle();
    /* Built by hand, not with reload(): reload() copies its options, so
       turning putFails off afterwards would never reach the fake. */
    const opts = { seed: Object.fromEntries(x.db), putFails: true };
    const y = makeWeb(opts);
    for (const [k, v] of x.ls) y.ls.set(k, v);
    const Y = loadStore(y);
    await Y.ready();
    await settle();
    ok('the session loads the entry only the local copy has', JSON.stringify(Y.get(KEY)) === '{"a":1,"b":1}',
       JSON.stringify(Y.get(KEY)));
    opts.putFails = false;
    Y.set(KEY, Object.assign({}, Y.get(KEY), { c: 1 }));
    await settle();
    ok('(the session\'s write reached the database)', JSON.stringify(y.db.get(KEY)) === '{"a":1,"b":1,"c":1}',
       JSON.stringify(y.db.get(KEY)));
    ok('and the copy it loaded is retired', y.ls.get(KEY) === undefined, String(y.ls.get(KEY)));
    const z = reload(y, {});
    const Z = loadStore(z);
    await Z.ready();
    await settle();
    ok('the next launch has both the copy\'s entry and the session\'s write', JSON.stringify(Z.get(KEY)) === '{"a":1,"b":1,"c":1}',
       JSON.stringify(Z.get(KEY)));
  }

  head('a write made before hydration that the database refuses is kept');
  {
    /* set() before ready() is flushed by ready() against the merged value. The
       flush's result was thrown away, so a refused flush left no copy at all. */
    const a = makeWeb({ seed: { [KEY]: { a: 1, gone: 1 } }, putFails: true });
    const A = loadStore(a);
    A.set(KEY, { a: 1, early: 1 });
    await A.ready();
    await settle();
    ok('the refused flush fell back to localStorage', a.ls.get(KEY) !== undefined,
       a.ls.get(KEY) === undefined ? 'LOST — neither store has it' : String(a.ls.get(KEY)));
    const b = reload(a, {});
    const B = loadStore(b);
    await B.ready();
    await settle();
    ok('and the next launch has the early write', JSON.stringify(B.get(KEY)).indexOf('early') > -1, JSON.stringify(B.get(KEY)));
  }

  /* ── the mirror ─────────────────────────────────────────────────────────
     accsap12.v2 — the FSRS cards, the chapter statistics, the streak — stays
     in localStorage because load() reads it synchronously at boot. That makes
     it the one irreplaceable key with no protection against iOS evicting a
     site's localStorage after seven days. The mirror keeps a copy in the
     database without touching the synchronous path.

     An eviction is modelled as what it actually is: the database survives and
     localStorage does not. reload() copies both, so these build the second
     session by hand. */
  const V2 = 'accsap12.v2';
  const PROGRESS = { schemaVersion: 1, srs: { COR_1: { d: 4.2, s: 91 } }, reviewStreak: 63 };
  const EMPTY = { schemaVersion: 1, srs: {}, reviewStreak: 0 };
  /* What a session that has been through ready() leaves in the database. */
  const afterASession = async (value) => {
    const web = makeWeb({});
    web.ls.set(V2, JSON.stringify(value));
    const S = loadStore(web);
    await S.ready();
    await settle();
    S.mirror(V2);
    await settle();
    return web;
  };
  /* An eviction: the database as it was, localStorage wiped. */
  const evict = prev => makeWeb({ seed: Object.fromEntries(prev.db) });

  head('the mirrored key is not a managed key');
  {
    const S = loadStore(makeWeb({}));
    ok('accsap12.v2 is mirrored', S.MIRRORED.indexOf(V2) > -1, S.MIRRORED.join(', '));
    ok('and is NOT managed — the synchronous boot read is untouched',
       S.MANAGED.indexOf(V2) < 0);
    ok('the copy is namespaced away from the managed keys',
       S.MIRROR_PREFIX.length > 0 && S.MANAGED.every(k => k !== S.MIRROR_PREFIX + V2));
  }

  head('a copy is kept, and localStorage is never taken over');
  {
    const web = await afterASession(PROGRESS);
    ok('the database holds a copy', JSON.stringify(web.db.get('mirror:' + V2)) === JSON.stringify(PROGRESS),
       JSON.stringify(web.db.get('mirror:' + V2)));
    ok('and localStorage still holds the original, untouched',
       web.ls.get(V2) === JSON.stringify(PROGRESS));
    ok('the key did not move into the managed store',
       web.db.get(V2) === undefined);
  }

  head('an eviction is survived — the whole point');
  {
    const first = await afterASession(PROGRESS);
    const web = evict(first);
    ok('localStorage really is empty at the start of the session',
       web.ls.get(V2) === undefined);
    const S = loadStore(web);
    const r = await S.ready();
    await settle();
    ok('ready() reports what it put back', !!r && (r.restored || []).indexOf(V2) > -1,
       JSON.stringify(r && r.restored));
    ok('and the streak is back in localStorage, where load() will find it',
       JSON.parse(web.ls.get(V2) || '{}').reviewStreak === 63,
       String(JSON.parse(web.ls.get(V2) || '{}').reviewStreak));
    ok('with the cards intact, which is the part nobody can rebuild',
       JSON.stringify(JSON.parse(web.ls.get(V2)).srs) === JSON.stringify(PROGRESS.srs));
  }

  head('a save during the evicted boot does not destroy the copy');
  {
    /* THE FAILURE THIS WHOLE DESIGN IS SHAPED AROUND. The app boots on an
       empty store and calls save() long before the database answers. If the
       mirror were live at that moment it would copy a blob of empty defaults
       over the only surviving progress — destroyed by the boot that was about
       to rescue it, and looking exactly like success. */
    const first = await afterASession(PROGRESS);
    const web = evict(first);
    const S = loadStore(web);
    const booting = S.ready();
    /* The app, mid-boot: empty S, and a save. */
    web.ls.set(V2, JSON.stringify(EMPTY));
    ok('the mirror refuses to write before the restore pass has run',
       S.mirror(V2) === false);
    ok('and says so in health(), rather than looking protected',
       S.health().mirroring === false);
    await booting;
    await settle();
    ok('the copy in the database is still the real progress',
       JSON.parse(JSON.stringify(web.db.get('mirror:' + V2))).reviewStreak === 63,
       JSON.stringify(web.db.get('mirror:' + V2)));
    ok('and the empty blob the boot wrote has been replaced by it',
       JSON.parse(web.ls.get(V2)).reviewStreak === 63,
       String(JSON.parse(web.ls.get(V2)).reviewStreak));
    const reloaded = loadStore(reload(web, {}));
    await reloaded.ready();
    await settle();
    ok('the mirror stays unarmed until the reloaded boot reads the restored state, and arms then',
       S.health().mirroring === false && reloaded.health().mirroring === true);
  }

  head('a live localStorage is always the authority');
  {
    /* The reverse direction, which must never happen: a stale copy must not
       come back over a store that has something in it. */
    const first = await afterASession(PROGRESS);
    const web = makeWeb({ seed: Object.fromEntries(first.db) });
    const NEWER = { schemaVersion: 1, srs: { COR_1: { d: 9.9, s: 400 } }, reviewStreak: 64 };
    web.ls.set(V2, JSON.stringify(NEWER));
    const S = loadStore(web);
    const r = await S.ready();
    await settle();
    ok('nothing is restored over a store that has a value',
       (r.restored || []).length === 0, JSON.stringify(r.restored));
    ok('localStorage still holds the newer value',
       JSON.parse(web.ls.get(V2)).reviewStreak === 64);
    ok('and the copy was refreshed from it, not the other way round',
       JSON.parse(JSON.stringify(web.db.get('mirror:' + V2))).reviewStreak === 64,
       JSON.stringify(web.db.get('mirror:' + V2)));
  }

  head('a first run is not mistaken for an eviction');
  {
    const web = makeWeb({});
    const S = loadStore(web);
    const r = await S.ready();
    await settle();
    ok('nothing is restored when there was never anything',
       (r.restored || []).length === 0, JSON.stringify(r.restored));
    ok('and localStorage is left empty rather than stamped with a default',
       web.ls.get(V2) === undefined);
  }

  head('no database means no false sense of safety');
  {
    const web = makeWeb({ openFails: true });
    web.ls.set(V2, JSON.stringify(PROGRESS));
    const S = loadStore(web);
    await S.ready();
    await settle();
    ok('health() says the mirror is not running', S.health().mirroring === false);
    ok('mirror() is a no-op rather than a thrown error', S.mirror(V2) === false);
    ok('and the data is exactly where the app left it',
       web.ls.get(V2) === JSON.stringify(PROGRESS));
  }

  head('a database that will not accept the copy loses nothing');
  {
    const web = makeWeb({ putFails: true });
    web.ls.set(V2, JSON.stringify(PROGRESS));
    const S = loadStore(web);
    await S.ready();
    await settle();
    S.mirror(V2);
    await settle();
    ok('localStorage is untouched by a refused copy',
       web.ls.get(V2) === JSON.stringify(PROGRESS));
    ok('and no copy was recorded', web.db.get('mirror:' + V2) === undefined);
  }

  head('mirroring is cheap enough to call on a timer');
  {
    /* The caller is a visibility handler and an interval, not save() — save()'s
       last line was the anchor scripts/resume-patch.js matched on. So mirror()
       has to be free when nothing changed. */
    const web = makeWeb({});
    web.ls.set(V2, JSON.stringify(PROGRESS));
    const S = loadStore(web);
    await S.ready();
    await settle();
    let writes = 0;
    const put = web.db.set.bind(web.db);
    web.db.set = (k, v) => { if (String(k).indexOf('mirror:') === 0) writes++; return put(k, v); };

    ok('the first call after a change copies', S.mirror(V2) === true);
    await settle();
    /* Counted as a DELTA around each phase. The first version of this asserted
       an absolute total and was simply wrong about when counting began — the
       code was right and the check was not. */
    const before = writes;
    ok('an unchanged blob is skipped', S.mirror(V2) === false);
    await settle();
    ok('and cost no transaction', writes - before === 0, `${writes - before} write(s)`);

    web.ls.set(V2, JSON.stringify({ ...PROGRESS, reviewStreak: 64 }));
    const beforeChange = writes;
    ok('a changed blob is copied again', S.mirror(V2) === true);
    await settle();
    ok('which did write exactly once', writes - beforeChange === 1, `${writes - beforeChange} write(s)`);
    ok('and the copy is the new value',
       JSON.parse(JSON.stringify(web.db.get('mirror:' + V2))).reviewStreak === 64);
  }

  head('a refused copy is retried rather than remembered as done');
  {
    /* The skip above must not make a failure permanent: if the write was
       refused, the next call has to try again. */
    const web = makeWeb({ putFails: true });
    web.ls.set(V2, JSON.stringify(PROGRESS));
    const S = loadStore(web);
    await S.ready();
    await settle();
    S.mirror(V2);
    await settle();
    ok('nothing was stored', web.db.get('mirror:' + V2) === undefined);
    ok('and the same unchanged blob is attempted again, not skipped',
       S.mirror(V2) === true);
  }

  head('an unmirrored key is refused by name');
  {
    const web = makeWeb({});
    web.ls.set(KEY, JSON.stringify({ a: 1 }));
    const S = loadStore(web);
    await S.ready();
    await settle();
    ok('mirror() only takes the keys it was told about', S.mirror(KEY) === false);
    ok('and wrote no copy of one it was not', web.db.get('mirror:' + KEY) === undefined);
  }

  head('a database whose open never answers');
  {
    /* indexedDB.open() firing none of success, error or blocked used to leave
       usable at null for the whole session: set() never took the fallback, so
       every write waited on a promise that never settled, and ready() — which
       Export and Import await — never resolved. The module's own setTimeout is
       swapped for one that runs its delay in a few milliseconds, and records
       the delay it was asked for, so the wait is checked without being spent.
       The fake web keeps the real timers. */
    const asked = [];
    const quick = (fn, ms) => { asked.push(ms); return setTimeout(fn, Math.min(ms, 30)); };
    const HUNG = 'still waiting after 2 s';
    const web = makeWeb({ openHangs: true });
    const S = loadModule(fs, path, 'src/core/store.js', web, { setTimeout: quick }).Store;
    const r = await Promise.race([S.ready(), new Promise(res => setTimeout(() => res(HUNG), 2000))]);
    ok('ready() settles instead of waiting for ever', r !== HUNG && !!r && r.available === false,
       JSON.stringify(r));
    ok('after giving the database a few seconds (1-10 s), not none',
       asked.some(ms => ms >= 1000 && ms <= 10000), asked.join(', ') || 'no timer was set');
    S.set(KEY, { kept: 'written while the database hung' });
    await settle();
    ok('a write then lands in localStorage', String(web.ls.get(KEY) || '').indexOf('hung') > -1,
       web.ls.get(KEY) === undefined ? 'LOST — neither store has it' : web.ls.get(KEY));
    ok('and is stamped as having fallen back',
       JSON.parse(web.ls.get('accsap12.store.fellback') || '[]').indexOf(KEY) > -1);
    /* No health().usable check here: it reads `usable === true`, so it is
       false for a session still waiting on the open too, and it stayed green
       with the timeout removed. */
  }

  head('a database that answers only after the session gave up on it');
  {
    /* The late connection is closed, not adopted: the session has already
       fallen back, and half of it on each store is the state migrate() exists
       to untangle, not one to create. */
    const quick = (fn, ms) => setTimeout(fn, Math.min(ms, 30));
    const web = makeWeb({ openAfter: 150 });
    const S = loadModule(fs, path, 'src/core/store.js', web, { setTimeout: quick }).Store;
    const r = await S.ready();
    ok('the session fell back first', r.available === false, JSON.stringify(r));
    await new Promise(res => setTimeout(res, 250));
    ok('the connection that arrived later was closed', web.closed === 1, `${web.closed} closed`);
    S.set(KEY, { after: 'late' });
    await settle();
    ok('and writes still go to localStorage, not the late database',
       String(web.ls.get(KEY) || '').indexOf('late') > -1 && web.db.get(KEY) === undefined,
       `ls=${web.ls.get(KEY)} db=${JSON.stringify(web.db.get(KEY))}`);
  }

  /* ── ONE TRANSACTION AT A TIME (tests/_fakeidb.js) ───────────────────────────
     _fakeweb.js refuses every write or none. These fail, hold or hang one chosen
     transaction or request, and a write lands only when its transaction completes,
     as in a browser. The module's timers run their delays in a few milliseconds
     (quick), so a bound is checked without being spent. */
  const quick = (fn, ms) => setTimeout(fn, Math.min(ms, 30));
  const idbWeb = o => { const idb = makeIDB(o), web = makeWeb({});
    return { idb, ls: web.ls, web: { localStorage: web.localStorage, indexedDB: idb.indexedDB } }; };
  const loadQuick = w => loadModule(fs, path, 'src/core/store.js', w.web, { setTimeout: quick }).Store;
  const within = (p, ms, tag) => Promise.race([p, new Promise(res => setTimeout(() => res(tag), ms))]);
  const HUNG = 'still waiting after 2 s';

  head('the stand-in: an aborted transaction lands nothing');
  {
    /* Of the stand-in itself: two writes in one transaction, the second refused. A
       browser lands neither; a stand-in that landed the first would let a check
       below pass on data no browser would keep. */
    const idb = makeIDB({ seed: { x: 0 }, onRequest: r => (r.key === 'b' ? new Error('ConstraintError') : null) });
    const d = await new Promise(res => { const q = idb.indexedDB.open('t', 1); q.onsuccess = () => res(q.result); });
    const t = d.transaction('kv', 'readwrite');
    t.objectStore('kv').put(1, 'a'); t.objectStore('kv').put(2, 'b');
    const how = await new Promise(res => { t.oncomplete = () => res('complete'); t.onabort = () => res('abort'); });
    ok('it aborts, and the write before the refused one did not land', how === 'abort' && !idb.data.has('a'),
       `${how}, a=${idb.data.get('a')}`);
  }
  head('a write whose request fails does not land, and falls back');
  {
    const w = idbWeb({ onRequest: r => (r.kind === 'put' ? new Error('QuotaExceededError') : null) });
    const S = loadQuick(w);
    await S.ready();
    S.set(KEY, { work: 'refused by its own request' });
    const flushed = await within(S.flush(), 2000, HUNG);
    ok('the write that failed did not land in the database', !w.idb.data.has(KEY), JSON.stringify(w.idb.data.get(KEY)));
    ok('flush() reports it as not durable in the database, and it fell back to localStorage',
       flushed !== HUNG && String(w.ls.get(KEY) || '').indexOf('refused') > -1, `flush=${flushed} ls=${w.ls.get(KEY)}`);
  }

  head('migration deletes nothing it could not read back');
  {
    /* migrate() is copy → verify → delete. Here the copy lands and the read that
       verifies it fails: the original in localStorage must stay. */
    let reads = 0;
    const w = idbWeb({ onRequest: r => (r.kind === 'get' && r.key === KEY && ++reads === 2 ? new Error('UnknownError') : null) });
    w.ls.set(KEY, JSON.stringify({ a: 'only copy before the move' }));
    const S = loadQuick(w);
    const r = await S.ready();
    ok('(the copy was written)', w.idb.data.has(KEY), JSON.stringify(w.idb.data.get(KEY)));
    ok('the key is not reported as moved', r.migrated.indexOf(KEY) < 0, JSON.stringify(r.migrated));
    ok('and localStorage still holds the original', String(w.ls.get(KEY) || '').indexOf('only copy') > -1, String(w.ls.get(KEY)));
  }

  head('migration does not write over a key it could not read');
  {
    /* A stamped local copy that is not whole is folded into the database's (merge),
       never put over it. If the read of the database's copy fails, migrate() took it
       as empty and put the local copy over it, dropping every entry only the database had. */
    const seed = { [KEY]: { older: 1 } };
    let failOnce = true;
    const w = idbWeb({ seed, onRequest: r => (r.kind === 'get' && r.key === KEY && failOnce ? (failOnce = false, new Error('UnknownError')) : null) });
    w.ls.set(KEY, JSON.stringify({ fresh: 1 }));
    w.ls.set('accsap12.store.fellback', JSON.stringify([KEY]));
    const S = loadQuick(w);
    await S.ready();
    ok('the database still has the entry only it held', !!(w.idb.data.get(KEY) || {}).older, JSON.stringify(w.idb.data.get(KEY)));
    ok('and the local copy is kept, stamped, for the next launch', String(w.ls.get(KEY) || '').indexOf('fresh') > -1 &&
       JSON.parse(w.ls.get('accsap12.store.fellback') || '[]').indexOf(KEY) > -1, String(w.ls.get(KEY)));
  }

  head('a write held open: flush() waits for it to land');
  {
    let release; const held = new Promise(res => { release = res; });
    let holding = true;
    const w = idbWeb({ onTransaction: t => (holding && t.mode === 'readwrite' ? (holding = false, held) : undefined) });
    /* Real timers: a slow write is not a stopped one, and the bound below must not cut it off. */
    const S = loadModule(fs, path, 'src/core/store.js', w.web).Store;
    await S.ready();
    S.set(KEY, { slow: 'but it gets there' });
    const early = await within(S.flush(), 100, 'waiting');
    ok('while the write is held, flush() has not resolved', early === 'waiting', String(early));
    release();
    const late = await within(S.flush(), 2000, HUNG);
    ok('once it lands, flush() says it is durable', late === true, String(late));
    ok('and the database has it, with nothing left in localStorage',
       JSON.stringify(w.idb.data.get(KEY)) === '{"slow":"but it gets there"}' && w.ls.get(KEY) === undefined,
       `db=${JSON.stringify(w.idb.data.get(KEY))} ls=${w.ls.get(KEY)}`);
  }

  for (const plan of ['hang', 'wedge']) {
    head(`a write that never finishes (${plan === 'hang' ? 'no event until it is aborted' : 'no event at all, abort() included'})`);
    {
      /* WebKit has shipped transactions that fire none of complete, error or abort.
         flush(), which an import awaits before saying it is done, waited on one for ever. */
      let first = true;
      const asked = [];
      const w = idbWeb({ onTransaction: t => (first && t.mode === 'readwrite' ? (first = false, plan) : undefined) });
      const S = loadModule(fs, path, 'src/core/store.js', w.web, { setTimeout: (fn, ms) => { asked.push(ms); return quick(fn, ms); } }).Store;
      await S.ready();
      S.set(KEY, { kept: 'the write the database never answered' });
      const r = await within(S.flush(), 2000, HUNG);
      ok('flush() settles instead of waiting for ever', r !== HUNG, String(r));
      ok('and the value is kept in localStorage, stamped', String(w.ls.get(KEY) || '').indexOf('never answered') > -1 &&
         JSON.parse(w.ls.get('accsap12.store.fellback') || '[]').indexOf(KEY) > -1, String(w.ls.get(KEY)));
      ok('after a bound meant for a stopped backend (10-60 s), not a slow one', asked.some(ms => ms >= 10000 && ms <= 60000),
         asked.join(', '));
      ok('the stuck transaction was asked to abort', w.idb.transactions.some(t => t.mode === 'readwrite' && t.abortCalls > 0),
         JSON.stringify(w.idb.transactions.map(t => [t.mode, t.state, t.abortCalls])));
    }
  }

  head('a write that finishes after its timeout does not land in memory');
  {
    /* The timeout tells the caller the write failed. If the transaction then
       completes, landed() used to run anyway, after the caller had fallen back.
       A later save then treated the database as current and could drop what
       another window had written. */
    let release; const held = new Promise(res => { release = res; });
    let arm = false;
    const w = idbWeb({ seed: { [KEY]: { older: { t: 'kept' } }, ['rev:' + KEY]: 1 },
      onTransaction: t => (arm && t.mode === 'readwrite' ? (arm = false, { late: held }) : undefined) });
    const S = loadModule(fs, path, 'src/core/store.js', w.web, { setTimeout: quick }).Store;
    await S.ready();
    arm = true;
    S.set(KEY, { older: { t: 'kept' }, mine: { t: 'this window' } });
    const r = await within(S.flush(), 2000, HUNG);
    ok('the held write falls back instead of waiting for ever', r !== HUNG && String(w.ls.get(KEY) || '').indexOf('this window') > -1, String(r) + ' ' + w.ls.get(KEY));
    release();
    await settle();
    w.idb.data.set(KEY, { older: { t: 'kept' }, theirs: { t: 'the other window' } });
    w.idb.data.set('rev:' + KEY, 99);
    S.set(KEY, Object.assign({}, S.get(KEY, {}), { again: { t: 'saved after the other window' } }));
    await within(S.flush(), 2000, HUNG);
    const kept = S.get(KEY, {});
    ok('and the next save keeps both the timed-out note and the other window\'s', !!(kept.mine && kept.theirs), JSON.stringify(kept));
  }

  head('a stored key the session could not read is not overwritten by what it writes');
  {
    /* Hydration reads each key. If that read fails, the session sees the key as
       empty; the app then writes its whole value, built on nothing, and the
       database's entries were gone. Here the database holds a note, the read
       of it fails, and the session adds another. */
    const seed = { [KEY]: { older: { t: 'written last week' } } };
    const w = idbWeb({ seed, onRequest: r => (r.kind === 'get' && r.key === KEY ? new Error('UnknownError') : null) });
    const S = loadQuick(w);
    await S.ready();
    const seen = S.get(KEY, {});
    S.set(KEY, Object.assign({}, seen, { fresh: { t: 'added today' } }));
    await within(S.flush(), 2000, HUNG);
    const next = idbWeb({ seed: Object.fromEntries(w.idb.data) });
    for (const [k, v] of w.ls) next.ls.set(k, v);
    const B = loadQuick(next);
    await B.ready();
    const after = B.get(KEY, {});
    ok('the next launch still has the note it could not read', !!after.older, JSON.stringify(after));
    ok('and the one added in that session', !!after.fresh, JSON.stringify(after));
  }

  head('a connection the browser dropped is opened again, not written off');
  {
    /* What WebKit does to an open connection now and then (its bugs 277615 and 273827): it closes and says so, it is found
       closed by the next transaction, or its transactions fail naming it. */
    const losing = o => {
      const idb = makeIDB(Object.assign({ onRequest: r => (state.failing === state.opens && r.kind === 'put' ? Object.assign(new Error('UnknownError'), { name: 'UnknownError' }) : null) }, o));
      const web = makeWeb({}), state = { opens: 0, failing: 0, last: null }, open = idb.indexedDB.open;
      idb.indexedDB.open = (...a) => { const req = open(...a); let h = null;
        Object.defineProperty(req, 'onsuccess', { get: () => () => { state.opens++; const d = state.last = req.result, begin = d.transaction; d.transaction = (...b) => { if (d.gone) throw Object.assign(new Error('closing'), { name: 'InvalidStateError' }); return begin(...b); }; if (h) h(); }, set: f => { h = f; } });
        return req; };
      const w = { localStorage: web.localStorage, indexedDB: idb.indexedDB };
      return { idb, ls: web.ls, state, S: loadModule(fs, path, 'src/core/store.js', w, { setTimeout: quick }) };
    };
    const HURT = { 'closed, and said so': s => { s.last.gone = true; if (s.last.onclose) s.last.onclose(); }, 'closed, and not said': s => { s.last.gone = true; }, 'failing by name': s => { s.failing = s.opens; } };
    for (const [what, hurt] of Object.entries(HURT)) {
      const w = losing({ seed: { [KEY]: { q: [{ id: 'a', text: 'before' }] } } }), S = w.S.Store;
      await S.ready();
      const notes = S.get(KEY, {});
      hurt(w.state);
      notes.q.push({ id: 'b', text: 'after' }); S.set(KEY, notes);
      const kept = await within(S.flush(), 2000, HUNG); await settle();
      ok(`${what}: the next save opens another and lands there, and localStorage is left alone`, kept === true && w.state.opens === 2 && w.idb.data.get(KEY).q.length === 2 && w.ls.get(KEY) === undefined && S.health().fellBack.length === 0,
         `${w.state.opens} opened, ${JSON.stringify(w.idb.data.get(KEY))}, local ${w.ls.get(KEY)}`);
    }
    const w = losing({}), S = w.S.Store; await S.ready();
    const ink = { q: [{ p: [1] }] }; S.set('accsap12.ink', ink); await S.flush();
    w.idb.data.clear(); w.state.last.gone = true;
    ink.r = [{ p: [2] }]; S.set('accsap12.ink', ink); const kept = await S.flush(); await settle();
    ok('one opened again on a database that had been emptied is given everything the page has, not told that it was all deleted', kept === true && Object.keys(ink).join() === 'q,r' && Object.keys(w.idb.data.get('accsap12.ink') || {}).join() === 'q,r', JSON.stringify(w.idb.data.get('accsap12.ink')));
    const log = losing({}), L = log.S.Store; await L.ready();
    const row = n => ({ t: 1700000000000 + n, q: 'q' + n, r: 3 }), rows = [row(1), row(2)];
    L.set('accsap12.log', rows.slice()); await L.flush(); log.idb.data.clear();
    L.set('accsap12.log', rows.concat([row(3)])); const logKept = await L.flush(); await settle();
    ok('and so is the review log: what the page has is written, not refused as another window\'s history', logKept === true && (log.idb.data.get('accsap12.log') || []).length === 3, `${logKept}, ${JSON.stringify(log.idb.data.get('accsap12.log'))}`);
    const deaf = losing({ onTransaction: t => (t.mode === 'readwrite' ? 'hang' : undefined) }).S.Store; await deaf.ready();
    deaf.set(KEY, { q: [] }); await within(deaf.flush(), 2000, HUNG);
    ok('a database that is there and does not answer still falls back, as before', deaf.health().fellBack.includes(KEY), JSON.stringify(deaf.health()));
  }

  /* THE NAMES ARE THE SCHEMA. A key or a database renamed in the source leaves what a device holds under the old name, with
     nothing reading it, and every other check here still passes: each reads and writes the new name. tests/storage-keys.json
     is the list as shipped. What is read is each quoted name with the app's two prefixes, and each database's own constants;
     a name built from parts is seen only where its first part is quoted whole. */
  head('no name that a device keeps data under changes unseen');
  {
    const { blankComments } = require('./_source.js');
    const ROOT = path.join(__dirname, '..');
    const REG = JSON.parse(fs.readFileSync(path.join(__dirname, 'storage-keys.json'), 'utf8'));
    const walk = d => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : /\.m?js$/.test(e.name) ? [d + '/' + e.name] : []);
    const src = Object.fromEntries([...walk('src'), 'app/systole.html', 'scripts/build-pwa.js'].map(f => [f, blankComments(fs.readFileSync(path.join(ROOT, f), 'utf8'))]));
    const PREFIX = 'accsap12.', dbNames = REG.databases.map(d => d.name);
    const found = new Set(Object.values(src).flatMap(s => [...s.matchAll(/['"`]((?:accsap12|systole)\.[A-Za-z0-9_.]*)/g)].map(m => m[1])));
    const used = [...found].filter(k => k !== PREFIX && !dbNames.includes(k)).sort();
    const added = used.filter(k => !REG.keys.includes(k)), gone = REG.keys.filter(k => !used.includes(k));
    ok('every key in the source is on the list', !added.length, added.join(', ') || used.length + ' keys');
    ok('and every key on the list is still in the source: one that is not is data nothing reads', !gone.length, gone.join(', '));

    /* The one place that builds names from the prefix: what tells a device with records from a new one. */
    const parts = /\[([^\]]*)\]\s*\.some\(k=>root\.localStorage\.getItem\('accsap12\.'\+k\)/.exec(src['src/core/bankseal.js']);
    const legacy = parts ? [...parts[1].matchAll(/'([^']+)'/g)].map(m => PREFIX + m[1]) : [];
    ok('and what marks a device as holding records looks for keys that are on it', legacy.length > 0 && legacy.every(k => REG.keys.includes(k)), legacy.filter(k => !REG.keys.includes(k)).join(', ') || legacy.length + ' keys');

    const constant = (s, name) => /^\d+$/.test(name) ? +name : (m => m && (m[1] !== undefined ? m[1] : +m[2]))(new RegExp('\\b' + name + '\\s*=\\s*(?:[^,;\\n]*\\+)?(?:\'([^\']+)\'|(\\d+))').exec(s));
    const opens = Object.entries(src).flatMap(([file, s]) => [...s.matchAll(/indexedDB\)?\.open\((\w+),\s*(\w+)\)/g)].map(m => {
      const list = /for \(const s of \[([^\]]*)\]\) if \(!d\.objectStoreNames/.exec(s), one = /createObjectStore\((\w+)\)/.exec(s);
      return { file, name: constant(s, m[1]), version: constant(s, m[2]), stores: list ? [...list[1].matchAll(/'([^']+)'/g)].map(x => x[1]).sort() : [one && constant(s, one[1])] };
    })).sort((a, b) => (a.file < b.file ? -1 : 1));
    ok('each database opens under its own name, version and stores, and there is no other', JSON.stringify(opens) === JSON.stringify(REG.databases), JSON.stringify(opens));
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
