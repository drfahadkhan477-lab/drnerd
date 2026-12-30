#!/usr/bin/env node
/*
 * The reference notes in a database of their own, and none of them lost on the way there — src/core/refstore.js.
 *
 *   node tests/verify-refstore-pure.js
 *
 * They were one text in localStorage, which they all but filled, beside the progress record. What is held here is that
 * moving them out, and every save after it, keeps each note, edit, deletion and recall schedule:
 *   - on a device that holds the older app's copy, whole or with the move stopped at any step;
 *   - with a database that will not open, answers late, refuses a write, drops its connection or is emptied;
 *   - with no room in localStorage, in the database, or in either;
 *   - with two windows open, and one closed at any step of a save;
 *   - when the older app is opened after this one, and its window is still open beside this one's;
 * and that the largest library, with a full progress record beside it, leaves localStorage nearly empty.
 *
 * The page is src/core/store.js, refseed.js, refstore.js and src/app/refs.js as they are, in windows of one stand-in device
 * whose localStorage has Safari's size (two bytes a character, 5 MB) and tells the other windows of a write, and whose
 * database runs its transactions in order, in steps a check can stop. Every note here is invented.
 */
'use strict';
const fs = require('fs');
const path = require('path');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + String(detail).slice(0, 300) : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const SRC = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace("(typeof window !== 'undefined' ? window : this)", '(root)').replace("(typeof window!=='undefined'?window:this)", '(root)');
const CODE = ['src/core/store.js', 'src/core/refseed.js', 'src/core/refstore.js', 'src/app/refs.js'].map(SRC);

/* ── the device ── */
const LIMIT = 5242880;                       // bytes, two to a character (WebKit bug 245479)
function makeDevice() {
  const dev = { ls: new Map(), dbs: new Map(), windows: [], steps: 0, stopAt: Infinity, limit: LIMIT, lines: new Map() };
  dev.size = () => { let n = 0; dev.ls.forEach((v, k) => { n += (k.length + v.length) * 2; }); return n; };
  dev.notes = () => (dev.dbs.get('accsap12.refs') || new Map()).get('notes');
  dev.meta = () => (dev.dbs.get('accsap12.refs') || new Map()).get('meta');
  return dev;
}
const FULL = () => { const e = new Error('full'); e.name = 'QuotaExceededError'; return e; };
/* A window. o: open 'fails' | 'hangs' | a promise (answers when it settles; only: for that database alone); refuse(mode, writes) → a truthy name fails that transaction;
   misread(value) changes what a read-back gives. */
function openWindow(dev, o = {}) {
  const w = { dead: false, dev, o, warned: 0, changes: 0, conns: [] };
  const root = w.root = {};
  /* Each thing the browser does for a window is a step; a window closed at one gets nothing after it, and writes nothing. */
  const step = f => setImmediate(() => { if (w.dead) return; if (w.watched && ++dev.steps >= dev.stopAt) { close(w); return; } f(); });
  const tellOthers = key => { for (const x of dev.windows) if (x !== w && !x.dead) setImmediate(() => { if (!x.dead && x.hears !== false) x.root.RefStore.onStorage({ key }); }); };
  root.localStorage = {
    get length() { return dev.ls.size; }, key: i => { const k = Array.from(dev.ls.keys())[i]; return k === undefined ? null : k; },
    getItem: k => (dev.ls.has(k) ? dev.ls.get(k) : null),
    setItem: (k, v) => {
      if (w.dead) return;
      const was = dev.ls.get(k); v = String(v);
      if (dev.size() + (v.length - (was === undefined ? -k.length : was.length)) * 2 > dev.limit) throw FULL();
      dev.ls.set(k, v); if (was !== v) tellOthers(k);
    },
    removeItem: k => { if (w.dead) return; if (dev.ls.delete(k)) tellOthers(k); },
  };
  const copy = v => (v === undefined ? undefined : structuredClone(v));
  root.indexedDB = { open(name) {
    const req = {};
    if (o.open === 'hangs') return req;
    const answer = () => step(() => {
      if (o.open === 'fails') { if (req.onerror) req.onerror(); return; }
      if (!dev.dbs.has(name)) dev.dbs.set(name, new Map());
      const conn = { name, closed: false, objectStoreNames: { contains: () => true }, createObjectStore() {}, close() { conn.closed = true; },
        drop() { conn.closed = true; if (conn.onclose) conn.onclose(); }, transaction: (s, mode) => transaction(conn, mode) };
      w.conns.push(conn);
      req.result = conn; if (req.onupgradeneeded) req.onupgradeneeded(); if (req.onsuccess) req.onsuccess();
    });
    if (o.open && o.open.then && !(o.only && name !== o.only)) o.open.then(answer); else answer();
    return req;
  } };
  function transaction(conn, mode) {
    if (conn.closed) { const e = new Error('closed'); e.name = 'InvalidStateError'; throw e; }
    const tx = { error: null }, asked = [], held = () => dev.dbs.get(conn.name), work = new Map(), gone = [];
    let over = false;
    const end = (how, err) => { over = true; tx.error = err || null; if (how === 'complete') { if (tx.oncomplete) tx.oncomplete(); } else if (tx.onabort) tx.onabort(); };
    tx.abort = () => { if (over) throw new Error('over'); over = true; step(() => end('abort')); };
    tx.objectStore = () => ({
      get(k) { const r = {}; asked.push(() => { let v = work.has(k) ? copy(work.get(k)) : copy(held().get(k)); if (o.misread && mode === 'readonly') v = o.misread(k, v); r.result = v; if (r.onsuccess) r.onsuccess(); }); return r; },
      put(v, k) { const c = copy(v); asked.push(() => { work.set(k, c); }); return {}; },
      count() { const r = {}; asked.push(() => { r.result = held().size; if (r.onsuccess) r.onsuccess(); }); return r; },
    });
    const before = dev.lines.get(conn.name) || Promise.resolve();
    const run = () => new Promise(done => {
      const next = () => setImmediate(() => {
        if (w.dead || over) return done();
        if (w.watched && ++dev.steps >= dev.stopAt) { close(w); return done(); }
        if (conn.closed) { end('abort', Object.assign(new Error('gone'), { name: 'AbortError' })); return done(); }
        if (asked.length) { asked.shift()(); return next(); }
        const why = o.refuse && o.refuse(mode, work, conn);
        if (why) { end('abort', Object.assign(new Error(why), { name: why })); return done(); }
        /* It has landed, and the window has yet to hear so: it can be closed in between. */
        work.forEach((v, k) => held().set(k, v)); done();
        step(() => end('complete'));
      });
      next();
    });
    dev.lines.set(conn.name, before.then(run));
    return tx;
  }
  /* Waits of a second and more are a hundredth of themselves here. */
  const later = (f, ms) => setTimeout(() => { if (!w.dead) f(); }, ms >= 1000 ? ms / 100 : ms);
  root.confirm = () => true;
  for (const c of CODE) new Function('root', 'setTimeout', 'clearTimeout', 'localStorage', 'indexedDB', 'confirm', c)(root, later, clearTimeout, root.localStorage, root.indexedDB, root.confirm);
  /* The page's part: app/systole.html's lines about the notes. */
  const R = root.RefStore, KEY = 'accsap12.ref';
  w.seed = o.seed || [];
  const seedEnv = { store: () => R, invalidateIndex() {} };
  w.REF = root.RefSeed.sync(root.Store.get(KEY, []), w.seed, seedEnv);
  w.booted = w.REF.length;
  const FSRS = { isoToLocalDate: s => (/^\d{4}-\d\d-\d\d$/.test(s) ? s : null), localDateToISO: s => s, isDue: (c, t) => c.due <= t,
    update: (c, g, t) => ({ difficulty: 5, stability: (c ? c.stability : 1) + g, reps: (c ? c.reps : 0) + 1, lapses: 0, ivl: 1, last: t, due: t }) };
  const NoteReviews = { valid: s => s === undefined || (!!s && typeof s === 'object' && !Array.isArray(s)), rate: (s, k, g, t) => Object.assign({}, s, { [k]: FSRS.update((s || {})[k], g, t) }) };
  const env = { get REF() { return w.REF; }, set REF(v) { w.REF = v; }, REF_KEY: KEY, reloadingForRestore: false, Store: root.Store, RefStore: R,
    NoteRecall: { keys: b => (b.match(/\[k\w+\]/g) || []) }, NoteReviews, FSRS, RefAssets: { sweep: b => { w.swept = b; } },
    saveJSON: (k, v) => { const s = root.Store.set(k, v); if (!s) w.warned++; return s; }, invalidateIndex() {}, md: t => t, todayISO: () => w.today || '2026-12-30', showShared() {} };
  R.onFailure(() => { w.warned++; });
  R.onChange(first => { w.changes++; if (first) w.REF = root.RefSeed.sync(R.get(), root.RefSeed.last(), seedEnv); root.RefsScreen.adopt(env); });
  w.add = (t, b) => root.RefsScreen.addNote(t, b, 'tag', 'mine', env);
  w.edit = (id, patch) => root.RefsScreen.updateNote(id, patch, env);
  w.del = id => root.RefsScreen.deleteNote(id, env);
  w.rate = (id, k, g) => root.RefsScreen.rateRecall({ closest: () => ({ dataset: { noteId: id } }) }, k, g, env);
  w.restore = async list => { const before = w.REF; const took = root.Store.set(KEY, root.Store.replacing(list)) !== false; if (took && await root.Store.flush()) { w.REF = list; return true; } root.Store.set(KEY, before); await root.Store.flush(); return false; };
  w.R = R;
  dev.windows.push(w);
  w.ready = R.ready();
  return w;
}
function close(w) { w.dead = true; }
/* Until nothing more happens: the database idle, and nothing owed to a window. */
const settle = async (ms = 0) => { if (ms) await new Promise(r => setTimeout(r, ms)); for (let i = 0; i < 60; i++) await new Promise(r => setImmediate(r)); };
const idle = async dev => { let was; do { was = dev.lines.get('accsap12.refs'); await was; await settle(); } while (was !== dev.lines.get('accsap12.refs')); };
const boot = async (dev, o) => { const w = openWindow(dev, o); await w.ready; await idle(dev); return w; };
const relaunch = async (dev, o) => { for (const w of dev.windows) close(w); dev.windows.length = 0; dev.stopAt = Infinity; await idle(dev); return boot(dev, o); };

const S = require('../src/core/refseed.js').RefSeed;
const SEED = Array.from({ length: 6 }, (_, i) => ({ title: 'Invented chapter — part ' + i, body: 'Invented text ' + i + ' [k' + i + ']', tags: 't', source: 'Build' }));
const V = S.hash(J(SEED));
const card = (last, reps) => ({ difficulty: 5, stability: 3, reps, lapses: 0, ivl: 1, last, due: last });
/* What the older app left: the build's notes, one of them edited, one with a recall schedule, and three of the reader's own. */
const OLD = () => SEED.map((s, i) => Object.assign({ id: 'seed' + i + 'zq', title: s.title, body: s.body, tags: s.tags, source: s.source, ts: 1000 + i, seed: true, seedHash: S.hash(s.body) },
  i === 1 ? { body: 'Edited by the reader [k1]' } : {}, i === 2 ? { recallSchedule: { '[k2]': card('2026-12-01', 4) } } : {}))
  .concat([0, 1, 2].map(i => ({ id: 'own' + i, title: 'Own ' + i, body: 'My own note ' + i, tags: '', source: '', ts: 2000 + i })));
function oldDevice(list = OLD(), version = V) { const dev = makeDevice(); dev.ls.set('accsap12.ref', J(list)); if (version) dev.ls.set('accsap12.refseed', version); return dev; }
const byId = l => l.slice().sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
const sameNotes = (a, b) => J(byId(a).map(n => Object.keys(n).sort().map(k => [k, n[k]]))) === J(byId(b).map(n => Object.keys(n).sort().map(k => [k, n[k]])));
const left = dev => Array.from(dev.ls.keys()).filter(k => k.startsWith('accsap12.ref'));

(async () => {
  head('the older app\'s notes move to the database, whole');
  {
    const dev = oldDevice(), w = openWindow(dev, { seed: SEED });
    ok('the first launch shows them before the database has answered', w.booted === 9 && sameNotes(w.REF, OLD()), w.booted + ' notes');
    await w.ready; await idle(dev);
    ok('the database holds every note, edit and schedule as it was', sameNotes(dev.notes(), OLD()), dev.notes().length + ' notes');
    ok('with the version of the build\'s notes in the same transaction, so nothing is seeded again', dev.meta().seed === V && w.REF.length === 9, dev.meta().seed);
    ok('and only then is the older copy gone, its version with it', left(dev).length === 0, left(dev).join());
    const b = await relaunch(dev, { seed: SEED });
    ok('the next launch reads them from there', sameNotes(b.REF, OLD()) && b.booted === 0, b.REF.length + ' notes');
  }
  {
    const dev = oldDevice(), w = openWindow(dev, { seed: SEED });
    w.add('Early', 'Written before the database answered'); w.edit('own0', { body: 'Edited before the database answered' }); w.del('own1');
    await w.ready; await idle(dev);
    const want = OLD().filter(n => n.id !== 'own1').map(n => (n.id === 'own0' ? Object.assign(n, { body: 'Edited before the database answered' }) : n));
    ok('a note added, one edited and one deleted before the database answered are so afterwards', dev.notes().length === 9 && sameNotes(dev.notes().filter(n => n.title !== 'Early'), want) && sameNotes(w.REF, dev.notes()), dev.notes().map(n => n.id).join());
  }
  {
    const twice = [{ id: 'same', title: 'A', body: 'a' }, { id: 'same', title: 'B', body: 'b' }, { title: 'C', body: 'c' }, null, { id: 'n', title: 'D', body: null }];
    const dev = oldDevice(twice, null), w = await boot(dev);
    ok('notes that share an id, or have none, are all kept, each with its own', w.REF.map(n => n.title).join('') === 'ABCD' && new Set(w.REF.map(n => n.id)).size === 4 && dev.notes().length === 4, J(w.REF.map(n => n.id)));
    const bad = makeDevice(); bad.ls.set('accsap12.ref', '{cut off'); await boot(bad);
    ok('a copy that cannot be read is left where it is', bad.ls.get('accsap12.ref') === '{cut off');
  }

  head('a move stopped at any step loses nothing, and is finished by the next launch');
  {
    let worst = null, stops = 0, moved = 0;
    for (let k = 1; k < 400; k++) {
      const dev = oldDevice(); dev.stopAt = k;
      const w = openWindow(dev, { seed: SEED }); w.watched = true;
      const early = w.add('Early', 'Written at once');
      await idle(dev); await settle(5); await idle(dev);
      if (!w.dead) break;                                  // it finished before step k: every step has been tried
      stops++;
      if (!dev.ls.has('accsap12.ref')) moved++;
      const b = await relaunch(dev, { seed: SEED });
      if (!sameNotes(b.REF.filter(n => n.id !== early.id), OLD()) || b.REF.filter(n => n.id === early.id).length !== 1 || !sameNotes(dev.notes(), b.REF) || left(dev).length) worst = worst || `step ${k}: ${b.REF.length} notes, left ${left(dev)}`;
    }
    ok('every note once, the one just written among them, and nothing left behind, wherever the window was closed', !worst && stops > 8 && moved > 0 && moved < stops, worst || `${stops} steps tried, the older copy already gone at ${moved} of them`);
  }
  {
    const dev = oldDevice(), text = dev.ls.get('accsap12.ref');
    const w = await boot(dev, { seed: SEED, misread: (k, v) => (k === 'notes' && v ? v.slice(1) : v) });
    ok('a database that does not give back what was written is not trusted: the older copy stays, and the session runs on it', dev.ls.get('accsap12.ref') === text && w.REF.length === 9, w.REF.length + ' notes');
    w.add('Kept', 'Written in that session');
    const b = await relaunch(dev, { seed: SEED });
    ok('and the next launch moves them, with what that session wrote', b.REF.length === 10 && b.REF.some(n => n.title === 'Kept') && left(dev).length === 0, b.REF.length + ' notes');
  }

  head('a save is on the device when it returns, and closing the window at any step loses none');
  {
    const dev = oldDevice(), w = await boot(dev, { seed: SEED });
    const n = w.add('Now', 'Just written');
    ok('what changed is in localStorage before the database is asked, and nothing else is', left(dev).length === 1 && JSON.parse(dev.ls.get(left(dev)[0])).changes.length === 1 && dev.ls.get(left(dev)[0]).length < 400, dev.ls.get(left(dev)[0]));
    await idle(dev);
    ok('and it is gone once the database has the note', left(dev).length === 0 && dev.notes().some(x => x.id === n.id), left(dev).join());
    let worst = null, stops = 0;
    for (let k = 1; k < 200; k++) {
      const d = oldDevice(), a = await boot(d, { seed: SEED });
      d.steps = 0; d.stopAt = k; a.watched = true;
      const id = a.add('Closing', 'Body').id; a.edit('own0', { body: 'First edit' }); a.edit('own0', { body: 'Second edit' }); a.del('own1'); a.rate('seed2zq', '[k2]', 3);
      const reps = a.REF.find(x => x.id === 'seed2zq').recallSchedule['[k2]'].reps;
      await idle(d); await settle(5); await idle(d);
      if (!a.dead) break;
      stops++;
      const b = await relaunch(d, { seed: SEED }), g = i => b.REF.find(x => x.id === i);
      if (!g(id) || !g('own0') || g('own0').body !== 'Second edit' || g('own1') || g('seed2zq').recallSchedule['[k2]'].reps !== reps || reps !== 5 || b.REF.length !== 9 || left(d).length) worst = worst || `step ${k}: ${J(b.REF.map(x => x.id))} left ${left(d)}`;
    }
    ok('a note added, edited twice, deleted, and a recall rated all stand after a launch, once each', !worst && stops > 5, worst || stops + ' steps tried');
  }

  {
    /* The second edit made while the first is on its way, at each step of it, and the window closed at each step after that. */
    let worst = null, tried = 0;
    for (let first = 0; first < 12; first++) for (let k = 1; k < 40; k++) {
      const d = oldDevice(), a = await boot(d, { seed: SEED });
      a.edit('own0', { body: 'First edit' }); const id = a.add('Draft', 'First words').id; a.watched = true; d.steps = 0;
      const until = d.steps + first; for (let i = 0; i < 50 && d.steps < until; i++) await new Promise(r => setImmediate(r));
      a.edit('own0', { body: 'Second edit' }); a.del(id); a.edit('own1', { body: 'Another' }); d.stopAt = d.steps + k;
      await idle(d); await settle(); await idle(d);
      if (!a.dead) break;
      tried++;
      const b = await relaunch(d, { seed: SEED });
      if (b.REF.length !== 9 || b.REF.find(n => n.id === 'own0').body !== 'Second edit' || b.REF.find(n => n.id === 'own1').body !== 'Another' || left(d).length) worst = worst || `${first}, ${k}: ${J(b.REF.map(n => [n.title, n.body]).slice(6))}`;
    }
    ok('an edit made over one still on its way stands alone, whichever of them had landed', !worst && tried > 40, worst || tried + ' places tried');
    worst = null; tried = 0;
    for (let first = 0; first < 14; first++) {
      const d = oldDevice(), a = await boot(d, { seed: SEED }), before = a.REF; a.watched = true; d.steps = 0;
      a.root.Store.set('accsap12.ref', a.root.Store.replacing([{ id: 'x', title: 'Restored', body: 'x' }]));
      for (let i = 0; i < 60 && d.steps < first; i++) await new Promise(r => setImmediate(r));
      a.root.Store.set('accsap12.ref', before); close(a);
      const b = await relaunch(d, { seed: SEED }); tried++;
      if (!sameNotes(b.REF, OLD())) worst = worst || `${first}: ${b.REF.length} notes`;
    }
    ok('and a restore undone while it is on its way is undone, though the window closes at once', !worst, worst || tried + ' places tried');
  }

  head('no database');
  for (const [what, o] of [['will not open', { open: 'fails' }], ['never answers', { open: 'hangs' }]]) {
    const dev = oldDevice(), text = dev.ls.get('accsap12.ref');
    const w = await boot(dev, Object.assign({ seed: SEED }, o));
    ok(`${what}: the older copy is shown and left as it is`, sameNotes(w.REF, OLD()) && dev.ls.get('accsap12.ref') === text, w.REF.length + ' notes');
    w.add('Offline', 'Written with no database'); w.edit('own0', { body: 'Edited with none' }); w.del('own1'); w.del('seed3zq');
    ok(`${what}: a save is kept and said to be`, w.warned === 0 && left(dev).length === 3 && await w.root.Store.flush() === true, left(dev).join());
    const again = await relaunch(dev, Object.assign({ seed: SEED }, o));
    ok(`${what}: and the next launch without one has it all`, again.REF.some(n => n.title === 'Offline') && again.REF.find(n => n.id === 'own0').body === 'Edited with none' && !again.REF.some(n => n.id === 'own1' || n.id === 'seed3zq') && again.REF.length === 8, again.REF.map(n => n.id).join());
    again.edit('own0', { body: 'Edited again with none' }); again.add('Offline two', 'Second session');
    const b = await relaunch(dev, { seed: SEED });
    ok(`${what}: once it is back it takes both sessions, each note once`, b.REF.length === 9 && b.REF.find(n => n.id === 'own0').body === 'Edited again with none' && ['Offline', 'Offline two'].every(t => b.REF.filter(n => n.title === t).length === 1) && left(dev).length === 0 && sameNotes(dev.notes(), b.REF), b.REF.map(n => n.id + ':' + n.title).join());
  }
  {
    const dev = oldDevice(); await boot(dev, { seed: SEED });
    const w = await relaunch(dev, { seed: SEED, open: 'fails' });
    ok('a session without the database, after the move, has the build\'s notes, and writes none of them down', w.REF.length === 6 && left(dev).length === 0, `${w.REF.length} notes, ${left(dev)}`);
    ok('it knows that this is not all there is, so no picture is taken for unused', w.R.whole() === false && (w.add('X', 'x'), w.del(w.REF[0].id), w.swept === undefined));
    w.edit(w.REF.find(n => n.title === SEED[4].title).id, { body: 'A build\'s note edited with no database' });
    const b = await relaunch(dev, { seed: SEED });
    ok('and what it changed goes over the notes that were there: none lost, none twice, and the one deleted gone', b.REF.length === 9 && !b.REF.some(n => n.id === 'seed0zq') && b.REF.find(n => n.id === 'seed4zq').body === 'A build\'s note edited with no database' && ['own0', 'own1', 'own2'].every(i => b.REF.some(n => n.id === i)) && new Set(b.REF.map(n => n.title)).size === 9, b.REF.map(n => n.id).join());
    b.del('own2'); ok('with the database, deleting a note does look for pictures nothing cites', Array.isArray(b.swept) && b.swept.length === 8);
  }
  {
    let answer; const dev = oldDevice(); await boot(dev, { seed: SEED });
    for (const x of dev.windows) close(x); dev.windows.length = 0;
    const w = openWindow(dev, { seed: SEED, open: new Promise(r => { answer = r; }) });
    await w.ready; const before = w.REF.length;
    w.add('While waiting', 'Written before a late answer');
    answer(); await settle(20); await idle(dev);
    ok('a database that answers late is taken up when it does, with what was written meanwhile', before === 6 && w.REF.length === 10 && w.REF.some(n => n.id === 'own0') && dev.notes().length === 10 && left(dev).length === 0, `${before}, then ${w.REF.length}, stored ${dev.notes().length}`);
  }

  head('a database that refuses, drops its connection or is emptied');
  {
    const dev = oldDevice(), o = { seed: SEED }, w = await boot(dev, o);
    o.refuse = mode => mode === 'readwrite' && 'QuotaExceededError';
    w.add('Refused', 'The database had no room'); await idle(dev);
    ok('a refused save stays in localStorage, and is not said to have failed', left(dev).length === 1 && w.warned === 0 && await w.root.Store.flush());
    o.refuse = null; w.add('Taken', 'The next one lands'); await idle(dev);
    ok('the next save that lands takes both', left(dev).length === 0 && ['Refused', 'Taken'].every(t => dev.notes().some(n => n.title === t)), left(dev).join());
  }
  for (const [what, hurt] of [['said to be closed', (w) => w.conns[w.conns.length - 1].drop()],
    ['closed and not said', (w) => { w.conns[w.conns.length - 1].closed = true; }],
    ['failing with UnknownError', (w) => { const bad = w.conns[w.conns.length - 1]; w.o.refuse = (m, work, c) => c === bad && 'UnknownError'; }]]) {
    const dev = oldDevice(), w = await boot(dev, { seed: SEED }), had = w.conns.length;
    hurt(w); w.add('After the loss', 'Body'); await idle(dev); await idle(dev);
    ok(`a connection ${what}: another is opened, and the save lands there`, w.conns.length === had + 1 && dev.notes().some(n => n.title === 'After the loss') && left(dev).length === 0 && dev.notes().length === 10, `${w.conns.length - had} opened, left ${left(dev)}`);
  }
  {
    let worst = null;
    for (let k = 1; k < 6; k++) {
      const dev = oldDevice(), w = await boot(dev, { seed: SEED }), had = w.conns.length;
      w.add('While it is lost', 'Body');
      for (let i = 0; i < k; i++) await new Promise(r => setImmediate(r));
      w.conns[w.conns.length - 1].drop(); await idle(dev); await idle(dev);
      if (left(dev).length || dev.notes().filter(n => n.title === 'While it is lost').length !== 1) worst = worst || `${k}: ${w.conns.length - had} opened, left ${left(dev)}`;
    }
    ok('a connection lost with a save on its way: the save is asked again on another, and lands once', !worst, worst);
  }
  {
    const dev = oldDevice(), w = await boot(dev, { seed: SEED });
    dev.dbs.set('accsap12.refs', new Map());
    w.add('After it was emptied', 'Body'); await idle(dev);
    ok('a database emptied underneath is written whole, not taken for a library that was deleted', dev.notes().length === 10 && w.REF.length === 10, `${dev.notes() && dev.notes().length} stored, ${w.REF.length} shown`);
    dev.dbs.set('accsap12.refs', new Map());
    w.R.catchUp(); await idle(dev);
    ok('also when it is found so by looking', dev.notes() && dev.notes().length === 10 && w.REF.length === 10);
    dev.dbs.set('accsap12.refs', new Map()); dev.ls.set('accsap12.ref', J([{ id: 'late', title: 'From an older window', body: 'b' }]));
    w.R.onStorage({ key: 'accsap12.ref' }); await idle(dev);
    ok('and when an older window writes at that moment', dev.notes().length === 11 && w.REF.length === 11, w.REF.length + ' notes');
  }

  {
    /* A save the database refused, taken up by a window that has no database, and changed again there. */
    const dev = oldDevice(), a = await boot(dev, { seed: SEED });
    a.o.refuse = m => m === 'readwrite' && 'QuotaExceededError';
    a.edit('own0', { body: 'Refused' }); a.edit('own1', { body: 'Refused too' }); await idle(dev);
    const b = await relaunch(dev, { seed: SEED, open: 'fails' });
    ok('a launch with no database shows what the last could not store', b.REF.some(n => n.id === 'own0' && n.body === 'Refused'), J(b.REF.map(n => n.id)));
    b.edit('own0', { body: 'Changed again' }); b.del('own1'); await settle();
    const c = await relaunch(dev, { seed: SEED });
    ok('and once it is there again each stands once, as it was left', c.REF.length === 8 && c.REF.find(n => n.id === 'own0').body === 'Changed again' && !c.REF.some(n => /own1|other copy/.test(n.id + n.title)) && left(dev).length === 0, J(c.REF.map(n => [n.id, n.title])));
  }

  {
    /* The build's notes as an older app seeded them have ids of its own; a window with no database seeds them under others. */
    const dev = oldDevice(); await boot(dev, { seed: SEED });
    const w = await relaunch(dev, { seed: SEED, open: 'fails' }), n = w.REF.find(x => x.title === SEED[0].title), other = w.REF.find(x => x.title === SEED[1].title);
    w.del(n.id); w.del(other.id); await settle();
    const v = await relaunch(dev, { seed: SEED, open: 'fails' }), here = v.REF.map(x => x.title); v.add('A session later', 'x'); await settle();
    const u = await relaunch(dev, { seed: SEED, open: 'fails' }); u.add('And another', 'x'); await settle();
    ok('nor is it seeded again in the next session without one', !here.includes(SEED[0].title) && !here.includes(SEED[1].title) && !u.REF.some(x => x.title === SEED[0].title) && u.REF.some(x => x.title === SEED[2].title), J(here));
    const c = await relaunch(dev, { seed: SEED });
    ok('a note of the build\'s deleted with no database is gone once there is one, whatever its id there; one the reader had edited is kept', n.id !== 'seed0zq' && !c.REF.some(x => x.title === SEED[0].title) && c.REF.some(x => x.id === 'seed1zq') && c.REF.length === 10 && left(dev).length === 0, J(c.REF.map(x => x.id)));
  }

  {
    /* Several windows with the same note still to be saved: what each has written down is read as it stands. */
    const refuse = m => m === 'readwrite' && 'QuotaExceededError', said = d => left(d).map(k => JSON.parse(d.ls.get(k)).changes || []);
    const dev = oldDevice(); await boot(dev, { seed: SEED });
    const a = await relaunch(dev, { seed: SEED, refuse });
    a.edit('seed3zq', { body: 'Edited and refused' }); a.add('Refused', 'New and refused'); await settle();
    const b = openWindow(dev, { seed: SEED, open: 'fails' }); await b.ready; b.add('Beside', 'No database here'); await settle();
    ok('a window with no database takes what another has waiting, and calls nothing deleted that it has under another id', b.REF.some(n => n.title === SEED[3].title && n.body === 'Edited and refused') && said(dev).every(l => l.every(c => c.now)), J(said(dev).map(l => l.map(c => [c.id, !!c.now]))));
    a.add('One more', 'x'); await settle(); b.add('And here', 'x'); await settle(); a.add('And again', 'x'); await settle();
    const has = t => said(dev).some(l => l.some(c => c.now && c.now.body === t));
    ok('neither leaves it to the other: it is written down until a database holds it', has('Edited and refused') && has('New and refused'), J(said(dev).map(l => l.map(c => c.now && c.now.body))));
    const mine = b.REF.find(n => n.title === 'Refused'); b.edit(mine.id, { body: 'Taken further' }); await settle(); a.add('Then this', 'x'); await settle();
    ok('one made to this window\'s own takes its place in both, so that the older text comes back as no copy', !said(dev).some(l => l.some(c => c.now && c.now.body === 'New and refused')) && a.REF.find(n => n.title === 'Refused').body === 'Taken further');
    const c = await relaunch(dev, { seed: SEED });
    ok('and all of it is there once a database is, each note once', ['Beside', 'One more', 'And here', 'And again', 'Then this'].every(t => c.REF.filter(n => n.title === t).length === 1) && c.REF.filter(n => /^Refused/.test(n.title)).map(n => n.body).join() === 'Taken further' && c.REF.find(n => n.id === 'seed3zq').body === 'Edited and refused' && left(dev).length === 0, J(c.REF.map(n => [n.title, n.body.slice(0, 12)])));
  }
  {
    const refuse = m => m === 'readwrite' && 'QuotaExceededError', dev = oldDevice(); await boot(dev, { seed: SEED });
    const a = await relaunch(dev, { seed: SEED, refuse }); const x = a.add('Refused', 'New and refused'); await settle();
    const b = openWindow(dev, { seed: SEED, open: 'fails' }); await b.ready; b.del(x.id); await settle();
    ok('a note another window has waiting, deleted with no database, stays deleted', !a.REF.some(n => n.id === x.id) && !(await relaunch(dev, { seed: SEED })).REF.some(n => n.id === x.id));
    const y = await relaunch(dev, { seed: SEED, refuse }); y.edit('seed1zq', { body: SEED[1].body }); await settle();
    ok('and one of the build\'s put back to the build\'s own text is there in a session without one', (await relaunch(dev, { seed: SEED, open: 'fails' })).REF.filter(n => n.title === SEED[1].title).map(n => n.body).join() === SEED[1].body);
  }
  {
    const refuse = m => m === 'readwrite' && 'QuotaExceededError', drops = d => left(d).some(k => (JSON.parse(d.ls.get(k)).changes || []).some(c => !c.now));
    const dev = oldDevice(); await boot(dev, { seed: SEED });
    const a = await relaunch(dev, { seed: SEED, refuse }), c = openWindow(dev, { seed: SEED }); await c.ready;
    a.edit('own0', { body: 'A one' }); a.hears = false; await settle(); c.hears = false; c.edit('own0', { body: 'C one' }); await idle(dev);
    a.hears = c.hears = undefined; c.o.refuse = refuse; c.edit('own0', { body: 'C two' }); await settle(); a.add('More', 'x'); await settle();
    const gone = drops(dev), end = await relaunch(dev, { seed: SEED }), all = end.REF.map(n => n.body);
    ok('a note changed in two windows, one of them ahead: both texts are kept, and nothing is called deleted', !gone && all.includes('A one') && all.includes('C two'), J([gone, all]));
    /* Written down in the other order than they were made, by windows that had not heard each other yet. */
    const e = await relaunch(dev, { seed: SEED, refuse }), f = openWindow(dev, { seed: SEED, refuse }); await f.ready;
    const n = e.add('Twice waiting', 'First'); await settle(); e.hears = false; f.edit(n.id, { body: 'Second' }); await settle(5); e.add('Later', 'x'); await settle();
    for (const w of dev.windows) close(w); dev.windows.length = 0;
    const g = openWindow(dev, { seed: SEED, open: 'fails' }); await g.ready; g.add('Taken over', 'x'); await settle();
    const h = await relaunch(dev, { seed: SEED });
    ok('a new note taken over from two closed windows is still that note, with its last text', h.REF.some(x => x.id === n.id) && h.REF.some(x => x.body === 'Second'), J(h.REF.map(x => [x.id, x.body.slice(0, 10)])));
    /* An older app, opened since, seeds the build's notes again, under ids of its own. */
    const d = await relaunch(dev, { seed: SEED, refuse }); d.edit('seed3zq', { body: 'Edited and refused' }); await settle();
    for (const w of dev.windows) close(w); dev.windows.length = 0;
    dev.ls.set('accsap12.ref', J(OLD().filter(n => n.seed).map(n => Object.assign(n, { id: 'older-' + n.id, body: SEED.find(s => s.title === n.title).body }))));
    const b = openWindow(dev, { seed: SEED, open: 'fails' }); await b.ready; b.add('More still', 'x'); await settle();
    const dropped = drops(dev), last = await relaunch(dev, { seed: SEED });
    ok('nor one of the build\'s that an older app has seeded under another id', !dropped && last.REF.find(n => n.id === 'seed3zq').body === 'Edited and refused', J([dropped, last.REF.map(n => [n.id, n.body.slice(0, 10)])]));
  }

  head('no room');
  {
    const dev = oldDevice(); dev.limit = dev.size() + 40;
    const w = await boot(dev, { seed: SEED });
    ok('localStorage full to the brim: the notes move out all the same', dev.notes().length === 9 && left(dev).length === 0 && w.warned === 0);
    dev.ls.set('other', 'x'.repeat((dev.limit - dev.size()) / 2 - 10));
    w.add('No room to write it down', 'Body'); await idle(dev);
    ok('and a save goes to the database when it cannot be written down first', dev.notes().some(n => n.title === 'No room to write it down') && w.warned === 0, w.warned + ' warnings');
    w.o.refuse = mode => mode === 'readwrite' && 'QuotaExceededError';
    w.add('Nowhere', 'Body'); await idle(dev);
    ok('a save that neither takes is said to have failed, and flush() with it, however late it is asked', await w.root.Store.flush() === false && w.warned === 1 && w.REF.some(n => n.title === 'Nowhere'), w.warned + ' warnings');
    w.o.refuse = null; dev.ls.delete('other'); w.edit('own0', { body: 'Room again' }); await idle(dev);
    ok('and it is kept by the next that lands', await w.root.Store.flush() === true && dev.notes().some(n => n.title === 'Nowhere'));
  }
  {
    const dev = oldDevice(), w = await boot(dev, { seed: SEED, open: 'fails' });
    dev.ls.set('progress', 'x'.repeat(100000)); dev.limit = dev.size() + 1000000;
    ok('with no database, a change too long to leave room for the progress record is refused, and says so', (w.add('Huge', 'y'.repeat(450000)), w.warned === 1) && left(dev).length === 2 && dev.limit - dev.size() > 900000, left(dev).join());
    ok('a rating that could not be kept puts the schedule back', w.rate('seed2zq', '[k2]', 3) === null && w.REF.find(n => n.id === 'seed2zq').recallSchedule['[k2]'].reps === 4);
  }

  head('the build\'s notes');
  {
    const dev = makeDevice(); dev.ls.set('accsap12.refseed', V);
    const w = await boot(dev, { seed: SEED });
    ok('a device that recorded the version and could not keep the notes gets them now', w.REF.length === 6 && dev.notes().length === 6 && dev.meta().seed === V, w.REF.length + ' notes');
    w.del(w.REF[0].id); await idle(dev);
    const b = await relaunch(dev, { seed: SEED });
    ok('one deleted stays deleted while the build\'s notes are the same', b.REF.length === 5, b.REF.length + ' notes');
    const NEW = SEED.map((s, i) => (i === 2 ? Object.assign({}, s, { body: 'Corrected text [k2]' }) : s)).concat([{ title: 'A new part', body: 'New', tags: '', source: 'Build' }]);
    b.edit(b.REF.find(n => n.title === SEED[1].title).id, { body: 'Mine now' }); await idle(dev);
    const c = await relaunch(dev, { seed: NEW }), g = t => c.REF.find(n => n.title === t) || {};
    ok('new notes from the build arrive, an untouched one is corrected, an edited one is not', g('A new part').body === 'New' && g(SEED[2].title).body === 'Corrected text [k2]' && g(SEED[1].title).body === 'Mine now' && c.REF.length === 7 && dev.meta().seed === S.hash(J(NEW)), c.REF.length + ' notes');
  }
  {
    const dev = makeDevice(), o = { seed: SEED, refuse: (m, work) => m === 'readwrite' && work.has('notes') && 'QuotaExceededError' }, w = await boot(dev, o);
    ok('a database with no room for them is not said to have them', w.REF.length === 6 && !dev.meta(), J(dev.meta()));
    const b = await relaunch(dev, { seed: SEED });
    ok('so the next launch asks again', b.REF.length === 6 && dev.notes().length === 6);
  }
  {
    const NEW = SEED.map((s, i) => (i === 3 ? Object.assign({}, s, { body: 'Corrected text' }) : s)), one = makeDevice(), a = await boot(one, { seed: SEED }), d = openWindow(one, { seed: NEW });
    await d.ready; await settle(40); const settled = one.meta().rev; await settle(40);                // a wait with an end: two windows undoing each other are never idle
    const body = l => l.find(n => n.title === SEED[3].title).body;
    ok('a window left open on an older build takes the newer one\'s notes and does not put its own back', one.meta().rev === settled && one.meta().seed === S.hash(J(NEW)) && [a.REF, d.REF, one.notes()].every(l => body(l) === 'Corrected text' && l.length === 6), one.meta().rev + ' after ' + settled + ', ' + body(one.notes()));
    a.add('Written in the older window', 'b'); await settle(40);
    ok('nor when it saves a note', one.meta().seed === S.hash(J(NEW)) && body(one.notes()) === 'Corrected text' && one.notes().length === 7, one.notes().length + ' notes');
  }
  {
    const list = OLD().filter(n => !n.seed), dev = oldDevice(list), w = await boot(dev);
    ok('an older copy that recorded the build\'s notes and holds none of them is not taken at its word', w.R.seedVersion() === null && dev.meta().seed === null, J(dev.meta().seed));
    const b = await relaunch(dev, { seed: SEED });
    ok('so they arrive, beside the reader\'s own', b.REF.length === 9 && dev.notes().length === 9, b.REF.length + ' notes');
  }
  {
    const two = makeDevice(), a = openWindow(two, { seed: SEED }), c = openWindow(two, { seed: SEED });
    await a.ready; await c.ready; await idle(two);
    ok('two windows seeding a new device at once make one set', two.notes().length === 6 && a.REF.length === 6 && c.REF.length === 6, [two.notes().length, a.REF.length, c.REF.length].join());
  }

  head('two windows');
  {
    const dev = oldDevice(), a = await boot(dev, { seed: SEED }), b = await boot(dev, { seed: SEED });
    const na = a.add('From A', 'a'); await settle();
    ok('a note added in one is in the other', b.REF.some(n => n.id === na.id), b.REF.length + ' notes');
    a.edit('own0', { body: 'A edited this' }); b.edit('own1', { body: 'B edited this' }); a.del('own2'); await idle(dev); await idle(dev);
    const want = l => l.find(n => n.id === 'own0').body === 'A edited this' && l.find(n => n.id === 'own1').body === 'B edited this' && !l.some(n => n.id === 'own2') && l.length === 9;
    ok('edits and deletions made in both at one moment all stand, in both and in the database', want(a.REF) && want(b.REF) && want(dev.notes()), [a.REF.length, b.REF.length, dev.notes().length].join());
    ok('and neither goes on writing after that', (dev.steps = 0, true) && await (async () => { const r = dev.meta().rev; await idle(dev); await settle(20); return dev.meta().rev === r; })());
    a.hears = b.hears = false;
    a.edit('own0', { body: 'A again' }); await idle(dev); b.edit('own0', { body: 'B, who had not heard' }); await idle(dev);
    const both = dev.notes().filter(n => /^Own 0/.test(n.title));
    ok('one note edited in both, unheard, is kept in both its forms', both.length === 2 && both.map(n => n.body).sort().join() === 'A again,B, who had not heard' && both.some(n => n.title === 'Own 0 (other copy)'), J(both.map(n => [n.title, n.body])));
    a.R.catchUp(); await idle(dev); const id = 'own1';
    a.del(id); await idle(dev); b.edit(id, { body: 'B edited what A deleted' }); await idle(dev);
    ok('a note deleted in one and edited in the other is kept', dev.notes().some(n => n.id === id && n.body === 'B edited what A deleted'));
    a.R.catchUp(); await idle(dev); a.hears = b.hears = false;
    a.today = '2026-12-29'; a.edit('seed2zq', { body: SEED[2].body + ' [k9]' }); await idle(dev); b.R.catchUp(); await idle(dev);
    a.rate('seed2zq', '[k9]', 3); await idle(dev); b.rate('seed2zq', '[k2]', 3); await idle(dev);
    const s = dev.notes().find(n => n.id === 'seed2zq').recallSchedule;
    ok('two recalls of one note rated in two windows are both kept', s['[k9]'] && s['[k9]'].reps === 1 && s['[k2]'].reps === 5, J(Object.keys(s).map(k => [k, s[k].reps])));
  }
  {
    const dev = oldDevice(), a = await boot(dev, { seed: SEED }), b = await boot(dev, { seed: SEED });
    a.o.refuse = m => m === 'readwrite' && 'QuotaExceededError';
    const id = a.add('Draft', 'First words').id; await idle(dev);
    b.edit(id, { body: 'Better words' }); await idle(dev); close(a); dev.windows.shift();
    const c = await relaunch(dev, { seed: SEED });
    ok('what one window took from another\'s unfinished save, and wrote over, is not undone by that save at the next launch', c.REF.length === 10 && c.REF.find(n => n.id === id).body === 'Better words' && left(dev).length === 0, J(c.REF.filter(n => /Draft/.test(n.title)).map(n => [n.title, n.body])));
  }
  {
    /* What a window took from another's unfinished save, and that window then changed its mind about. */
    const dev = oldDevice(), a = await boot(dev, { seed: SEED }), b = await boot(dev, { seed: SEED });
    a.o.refuse = m => m === 'readwrite' && 'QuotaExceededError';
    const id = a.add('Draft', 'One').id; await idle(dev); a.edit(id, { body: 'Two' }); await idle(dev); a.edit(id, { body: 'Three' }); a.edit('own0', { body: 'For a moment' }); await idle(dev);
    ok('a note another window is still trying to save, changed there again, is one note here', b.REF.length === 10 && b.REF.find(n => n.id === id).body === 'Three', J(b.REF.slice(9).map(n => [n.title, n.body])));
    a.del(id); a.edit('own0', { body: 'My own note 0' }); await idle(dev); b.add('Unrelated', 'u'); await idle(dev);
    const right = l => l.length === 10 && !l.some(n => n.title === 'Draft') && l.find(n => n.id === 'own0').body === 'My own note 0';
    ok('and deleted there, or put back, it is not saved for good from here', right(b.REF) && right(dev.notes()), J(dev.notes().slice(6).map(n => [n.title, n.body])));
    const e = a.add('Second draft', 'One').id; await idle(dev); b.edit('own1', { body: 'Saved with the draft in it' }); await idle(dev); a.o.refuse = null; a.del(e); await idle(dev);
    ok('nor when it had been saved from here before it was deleted there', [a.REF, b.REF, dev.notes()].every(l => l.length === 10 && !l.some(n => n.id === e)) && left(dev).length === 0, J([a.REF.length, b.REF.length, dev.notes().length, left(dev)]));
  }
  {
    const dev = oldDevice(), a = await boot(dev, { seed: SEED, open: 'fails' }), b = await boot(dev, { seed: SEED, open: 'fails' });
    a.add('A offline', 'a'); await settle(); b.add('B offline', 'b'); await settle();
    ok('with no database they hear of each other all the same', a.REF.some(n => n.title === 'B offline') && b.REF.some(n => n.title === 'A offline'));
    const c = await relaunch(dev, { seed: SEED });
    ok('and both are kept once there is one', c.REF.length === 11 && left(dev).length === 0, c.REF.map(n => n.title).join());
  }

  head('an older version of the app');
  {
    /* What it does (build 895): reads its key, or an empty list; adds the build's notes unless it recorded this version; writes the whole list back. */
    const older = (dev, seed) => { const o = { list: JSON.parse(dev.ls.get('accsap12.ref') || '[]') };
      o.save = () => { dev.ls.set('accsap12.ref', J(o.list)); for (const x of dev.windows) if (!x.dead) x.R.onStorage({ key: 'accsap12.ref' }); };
      if (dev.ls.get('accsap12.refseed') !== V) { seed.forEach((s, i) => { if (!o.list.some(n => n.title === s.title)) o.list.push(Object.assign({ id: 'again' + i, ts: 9, seed: true, seedHash: S.hash(s.body) }, s)); }); dev.ls.set('accsap12.refseed', V); o.save(); }
      return o; };
    const dev = oldDevice(); await boot(dev, { seed: SEED }); for (const x of dev.windows) close(x); dev.windows.length = 0;
    const o = older(dev, SEED);
    ok('opened after this one it seeds the build\'s notes, and is not left empty', o.list.length === 6, o.list.length + ' notes');
    o.list.push({ id: 'theirs', title: 'Written in the older app', body: 'Body' }); o.list[0].body = 'Edited in the older app'; o.save();
    const w = await boot(dev, { seed: SEED });
    ok('and what was written there joins what was here: the reader\'s notes, one of each of the build\'s, its edit and its note', w.REF.length === 10 && w.REF.some(n => n.id === 'theirs') && w.REF.find(n => n.id === 'seed0zq').body === 'Edited in the older app' && w.REF.find(n => n.id === 'seed1zq').body === 'Edited by the reader [k1]' && w.REF.find(n => n.id === 'seed2zq').recallSchedule && left(dev).length === 0, w.REF.map(n => n.id).join());

    const d2 = oldDevice(), still = { list: JSON.parse(d2.ls.get('accsap12.ref')) }, n = await boot(d2, { seed: SEED });
    n.edit('own0', { body: 'Edited in the newer window' }); n.del('own1'); await idle(d2);
    const save = () => { d2.ls.set('accsap12.ref', J(still.list)); n.R.onStorage({ key: 'accsap12.ref' }); };
    still.list.push({ id: 'late1', title: 'From the older window', body: '1' }); save(); await idle(d2);
    ok('its window, open since before the move, writes its whole list: only what it changed is taken', n.REF.length === 9 && n.REF.some(x => x.id === 'late1') && n.REF.find(x => x.id === 'own0').body === 'Edited in the newer window' && !n.REF.some(x => x.id === 'own1') && left(d2).length === 0, n.REF.map(x => x.id).join());
    still.list.find(x => x.id === 'own2').body = 'Edited in the older window'; save(); await idle(d2);
    ok('and again at its next save', n.REF.length === 9 && n.REF.find(x => x.id === 'own2').body === 'Edited in the older window' && d2.notes().length === 9, n.REF.length + ' notes');
    still.list.push({ id: 'late2', title: 'Not heard of', body: '2' }); d2.ls.set('accsap12.ref', J(still.list)); n.R.catchUp(); await idle(d2);
    ok('one this window never heard of is taken when it comes to the front', n.REF.some(x => x.id === 'late2') && d2.notes().length === 10 && left(d2).length === 0, left(d2).join());
  }

  head('a restore');
  {
    let open; const late = oldDevice(), l = openWindow(late, { seed: SEED, only: 'accsap12.refs', open: new Promise(r => { open = r; }) });
    let heard = false; const p = l.root.Store.readyOrNull(500).then(() => { heard = true; });
    await settle(); const before = heard; open(); await p; await idle(late);
    ok('an export and a restore wait for the notes, as for the rest', !before && heard && l.R.isHydrated() && l.REF.length === 9, `${before}, ${heard}`);
  }
  {
    const dev = oldDevice(), w = await boot(dev, { seed: SEED }), other = await boot(dev, { seed: SEED });
    const BACKUP = [{ id: 'b1', title: 'From the backup', body: 'One' }, { id: 'own0', title: 'Own 0', body: 'As it was in the backup' }];
    ok('stands as it is', await w.restore(BACKUP.map(n => Object.assign({}, n))) === true && sameNotes(dev.notes(), BACKUP) && sameNotes(w.REF, BACKUP), J(dev.notes()));
    await idle(dev);
    ok('and the other window has it too', sameNotes(other.REF, BACKUP), J(other.REF.map(n => n.id)));
    ok('a backup made then holds every note', sameNotes(JSON.parse(J(w.REF)), dev.notes()));
    const b = await relaunch(dev, { seed: SEED });
    ok('and the next launch adds nothing to it', sameNotes(b.REF, BACKUP), b.REF.length + ' notes');
    b.o.refuse = m => m === 'readwrite' && 'QuotaExceededError'; dev.limit = dev.size() + 10;
    ok('one that can be kept nowhere is said to have failed, and the notes are as they were', await b.restore([{ id: 'x', title: 'X', body: 'x' }]) === false && sameNotes(b.REF, BACKUP) && sameNotes(dev.notes(), BACKUP));
    b.o.refuse = null; dev.limit = LIMIT; b.add('After', 'a'); await idle(dev);
    ok('and stay so', dev.notes().length === 3 && !dev.notes().some(n => n.id === 'x'), dev.notes().map(n => n.id).join());
  }
  {
    /* What another window saved a moment before, not heard of here yet, is not in the backup either. */
    const dev = oldDevice(), w = await boot(dev, { seed: SEED }), other = await boot(dev, { seed: SEED });
    w.hears = false; other.add('A moment before', 'Body'); await idle(dev);
    const BACKUP = [{ id: 'b1', title: 'From the backup', body: 'One' }];
    ok('it is put together with nothing', await w.restore(BACKUP.map(n => Object.assign({}, n))) === true && sameNotes(dev.notes(), BACKUP), dev.notes().length + ' notes');
  }

  {
    /* The database has the notes and cannot be opened: a restore then is written down as the whole of it. */
    const B = () => [{ id: 'b1', title: 'From the backup', body: 'One' }, { id: 'own0', title: 'Own 0', body: 'As it was in the backup' }], out = [];
    for (const [what, list, then] of [['alone', B(), null], ['empty', [], null], ['edited after', B(), w => w.edit('b1', { body: 'Edited' })], ['a second launch without', B(), 'again']]) {
      const dev = oldDevice(); await boot(dev, { seed: SEED }); let w = await relaunch(dev, { seed: SEED, open: 'fails' });
      const took = await w.restore(list.map(n => Object.assign({}, n))); let want = list;
      if (typeof then === 'function') { then(w); want = list.map(n => Object.assign({}, n, n.id === 'b1' ? { body: 'Edited' } : {})); }
      if (then === 'again') { w = await relaunch(dev, { seed: SEED, open: 'fails' }); const n = w.add('Later', 'l'); want = list.concat([n]); }
      await settle(); const c = await relaunch(dev, { seed: SEED });
      if (!took || !sameNotes(c.REF, want) || !sameNotes(dev.notes(), want) || left(dev).length) out.push(`${what}: ${took}, ${c.REF.map(n => n.title)}`);
    }
    ok('with no database it is still all there is once there is one, not put together with what it replaced', !out.length, out.join(' | '));
    const dev = oldDevice(); await boot(dev, { seed: SEED }); const w = await relaunch(dev, { seed: SEED, open: 'fails' }), before = w.REF, other = await boot(dev, { seed: SEED, open: 'fails' });
    w.root.Store.set('accsap12.ref', w.root.Store.replacing(B())); await settle();
    const heard = sameNotes(other.REF, B());
    w.root.Store.set('accsap12.ref', before); await settle();
    const c = await relaunch(dev, { seed: SEED });
    ok('another window hears of it whole, and one that is undone replaces nothing', heard && c.REF.length === 9 && c.REF.some(n => n.id === 'own2'), `${heard}, ${c.REF.map(n => n.id)}`);
  }
  {
    let open; const dev = oldDevice(); await boot(dev, { seed: SEED });
    const w = await relaunch(dev, { seed: SEED, open: new Promise(r => { open = r; }) }), BACKUP = [{ id: 'b1', title: 'From the backup', body: 'One' }];
    const took = await w.restore(BACKUP.map(n => Object.assign({}, n))); open(); await idle(dev); await idle(dev);
    ok('nor with a database that answers after it', took && sameNotes(dev.notes(), BACKUP) && sameNotes(w.REF, BACKUP) && left(dev).length === 0, `${took}, ${dev.notes().length} stored, left ${left(dev)}`);
  }
  {
    const dev = oldDevice(), w = await boot(dev, { seed: SEED }), other = await boot(dev, { seed: SEED });
    w.hears = false; other.add('A moment before', 'Body'); await idle(dev);
    w.o.refuse = m => m === 'readwrite' && 'QuotaExceededError'; dev.limit = dev.size() + 10;
    const took = await w.restore([{ id: 'x', title: 'X', body: 'x'.repeat(50) }]); w.o.refuse = null; dev.limit = LIMIT;
    w.add('After', 'a'); await idle(dev);
    ok('one that failed and was undone does not take another window\'s note with it', took === false && dev.notes().length === 11 && dev.notes().some(n => n.title === 'A moment before'), dev.notes().map(n => n.id).join());
  }

  {
    const dev = oldDevice(), w = await boot(dev, { seed: SEED }), other = await boot(dev, { seed: SEED }), BACKUP = [{ id: 'b1', title: 'From the backup', body: 'One' }];
    w.hears = false; other.add('A moment before', 'Body'); await idle(dev);
    w.o.refuse = m => m === 'readwrite' && 'QuotaExceededError';
    const took = await w.restore(BACKUP.map(n => Object.assign({}, n))); w.edit('b1', { body: 'Edited' }); close(w);
    const b = await relaunch(dev, { seed: SEED });
    ok('with a database that refuses it, it is all there is at the next launch, edited since or not', took && b.REF.length === 1 && b.REF[0].body === 'Edited' && dev.notes().length === 1, `${took}, ${b.REF.map(n => n.title)}`);
  }

  head('the largest library beside a full progress record');
  {
    /* As measured on the real one: 1,138 notes, 2.18 million characters; 639 cards and a year of days, about 123,000. */
    const text = 'Invented words for a note of ordinary length, about nothing in particular. ';
    const BIG = Array.from({ length: 1138 }, (_, i) => ({ title: 'Invented — ' + i, body: (i + ' ' + text.repeat(30)).slice(0, 1690), tags: 'a b c', source: 'Build' }));
    const list = BIG.map((s, i) => Object.assign({ id: 'seed' + i.toString(36) + 'abcd', ts: 1700000000000, seed: true, seedHash: S.hash(s.body) }, s));
    const progress = J({ srs: Object.fromEntries(Array.from({ length: 639 }, (_, i) => ['COR_' + i, { difficulty: 5.123, stability: 33.21, reps: 12, lapses: 1, ivl: 33, last: '2026-12-01', due: '2027-01-03', sv: 5 }])), daily: Object.fromEntries(Array.from({ length: 365 }, (_, i) => ['2026-' + i, { n: 40, c: 31, r: 12, t: 1200, x: 'y'.repeat(50) }])) });
    const dev = oldDevice(list, S.hash(J(BIG)));
    dev.ls.set('accsap12.v2', progress);
    const before = dev.size(), t0 = Date.now(), w = await boot(dev, { seed: BIG }), took = Date.now() - t0;
    ok('it began as the audit measured it, with four fifths of localStorage taken', before > LIMIT * 0.8 && before < LIMIT && progress.length > 100000, `${before} of ${LIMIT} bytes, ${progress.length} characters of progress`);
    ok('and leaves the progress record there alone', left(dev).length === 0 && dev.size() === (progress.length + 'accsap12.v2'.length) * 2 && dev.notes().length === 1138 && sameNotes(dev.notes(), list), `${dev.size()} bytes, ${took} ms`);
    const own = Array.from({ length: 900 }, (_, i) => w.add('Imported ' + i, text.repeat(30)));
    let most = dev.size(); const keep = progress.length * 2; dev.ls.set('accsap12.v2', progress + ' '); await idle(dev); most = Math.max(most, dev.size());
    ok('900 more imported at once take none of the room it needs, then or later', dev.notes().length === 2038 && own.length === 900 && left(dev).length === 0 && most < keep + 2 * 450000 && w.warned === 0, `${most} bytes at most, ${dev.size()} after`);
    const b = await relaunch(dev, { seed: BIG, open: 'fails' });
    ok('a day without the database does not fill it either', b.REF.length === 1138 && dev.size() < keep + 1000 && (b.add('That day', 'x'), b.warned === 0) && dev.size() < keep + 2000, dev.size() + ' bytes');
  }

  head('what the page is told');
  {
    const dev = oldDevice(); await boot(dev, { seed: SEED });
    const a = await relaunch(dev, { seed: SEED }), b = openWindow(dev, { seed: SEED }); await b.ready; await idle(dev);
    let was = b.changes; const n = a.add('From beside', 'x'); await idle(dev);
    const held = b.REF.find(x => x.id === n.id), one = b.changes - was;
    was = b.changes; a.edit(n.id, { body: 'y' }); await idle(dev); a.del(n.id); await idle(dev);
    ok('a save of another window\'s is told once, not again when the database has it, and the note stays the one the page holds', one === 1 && !!held && b.changes - was === 2 && !b.REF.some(x => x.id === n.id), `${one}, then ${b.changes - was}`);
    b.hears = false; was = b.changes; a.add('Unheard', 'x'); await idle(dev); b.R.catchUp(); await idle(dev);
    ok('and one that is first seen in the database is told', b.changes - was === 1 && b.REF.some(x => x.title === 'Unheard'), String(b.changes - was));
  }

  head('any order of saves, windows closed and databases refused');
  {
    /* What a reader did is kept beside what the device has: a note written and never deleted is there; the last text it was given is in some
       note, unless that note was itself edited or deleted since. The build's notes are followed by title, since a window without the database has them under ids of its own. */
    const nameOf = n => (n.seed ? n.title : n.id);
    /* The later ones have each lost a note or an edit once, within their first eight. */
    let seed = 0; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }, pick = a => a[Math.floor(rnd() * a.length)];
    let wrong = null, saves = 0, closed = 0;
    for (const [from, runs] of [[20261230, 60], [210, 8], [219, 8], [1010, 8], [1013, 8], [1062, 8]]) for (let run = 0; run < runs && !wrong; run++) {
      if (!run) seed = from;
      const dev = oldDevice(), texts = new Map(OLD().map(n => [nameOf(n), n.body])), deleted = new Set(), over = new Set();
      let wins = [await boot(dev, { seed: SEED })];
      for (let i = 0; i < 40; i++) {
        if (wins.length < 3 && rnd() < 0.15) { const w = openWindow(dev, { seed: SEED, open: rnd() < 0.25 ? 'fails' : undefined }); wins.push(w); if (rnd() < 0.7) await w.ready; }
        const w = pick(wins), had = w.R.isHydrated();
        if (rnd() < 0.2) w.o.refuse = w.o.refuse ? null : m => m === 'readwrite' && 'QuotaExceededError';
        const what = rnd(), n = w.REF.length ? pick(w.REF) : null;
        if (what < 0.35 || !n) { const x = w.add('Run ' + run + ' note ' + i, 'text ' + run + '.' + i); texts.set(x.id, x.body); saves++; }
        else if (what < 0.75) { const body = 'edit ' + run + '.' + i; over.add(n.body); w.edit(n.id, { body }); if (texts.has(nameOf(n))) texts.set(nameOf(n), body); saves++; }
        else if (what < 0.85 && had) { deleted.add(nameOf(n)); over.add(n.body); w.del(n.id); saves++; }
        if (rnd() < 0.5) await settle(); else if (rnd() < 0.3) await idle(dev);
        if (wins.length > 1 && rnd() < 0.15) { const x = pick(wins); close(x); dev.windows.splice(dev.windows.indexOf(x), 1); wins = wins.filter(y => y !== x); closed++; }
      }
      const end = await relaunch(dev, { seed: SEED }), all = end.REF.map(n => n.body);
      for (const [id, body] of texts) if (!deleted.has(id) && !over.has(body) && !(end.REF.some(n => nameOf(n) === id) && all.includes(body))) wrong = `${from}, run ${run}: ${id} "${body}" ${end.REF.some(n => nameOf(n) === id) ? 'has another text, and this one is nowhere' : 'is gone'}`;
      if (new Set(end.REF.map(n => n.id)).size !== end.REF.length || left(dev).length || !sameNotes(dev.notes(), end.REF)) wrong = wrong || `${from}, run ${run}: ids or leftovers ${left(dev)}`;
    }
    ok('no note and no last edit is lost', !wrong && saves > 1000 && closed > 100, wrong || `${saves} saves, ${closed} windows closed in the middle`);
  }

  head('the page');
  {
    /* Its own handler, run: the first time, the build's notes are in the list before anything is drawn from it. */
    const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), at = src.indexOf('RefStore.onChange(first=>{'), body = src.slice(at, src.indexOf('\n});', at) + 4);
    const run = (drawn, first) => { const log = [], list = [{ id: 'a' }]; let f = null, state = null;
      const RefStore = { get: () => list, onChange: g => { f = g; } };
      new Function('RefStore', 'RefSeed', 'refSeedApply', 'adopt', 'log', 'out', `let REF=[], storesChanged=false; const storesDrawn=${drawn}, notesAtLoad=0; const adoptRefs=()=>{ REF=RefStore.get(); log.push('draw '+REF.length); }, invalidateIndex=()=>{};\n${body}\nout(()=>[REF.length,storesChanged]);`)(RefStore, { last: () => 'seed' }, l => { l.push({ id: 's' }); log.push('seed'); return l; }, null, log, g => { state = g; });
      f(first); return J([log, state()]); };
    ok('heard late, the build\'s notes are in the list before it is drawn; heard in time, it says there is something to draw; and another window\'s save seeds nothing',
      run(true, true) === J([['seed', 'draw 2'], [2, false]]) && run(false, true) === J([['seed'], [2, true]]) && run(true, false) === J([['draw 1'], [1, false]]), run(true, true) + run(false, true) + run(true, false));
  }
  {
    const { blankComments } = require('./_source.js');
    const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8')), n = t => page.split(t).length - 1, at = t => page.indexOf(t);
    ok('the module is written into it once, above the line that first reads the notes', n('@@SLOT[src:src/core/refstore.js]@@') === 1 && at('@@SLOT[src:src/core/refstore.js]@@') < at('let REF = refSeedApply(loadJSON(REF_KEY, []), REF_SEED);') && at('let REF = refSeedApply(') > 0);
    ok('it takes the notes when their store says they changed, brings the build\'s up to date only when the database has just been heard, and says when they could be kept nowhere', n('RefStore.onChange(first=>{') === 1 && n('if(first) REF=refSeedApply(RefStore.get(),RefSeed.last());') === 1 && n('RefSeed.last()') === 1 && n('RefStore.onFailure(warnStorage);') === 1 && n('RefStore.ready()') === 1 && n('if(storesDrawn) adoptRefs(); else { REF=RefStore.get(); invalidateIndex(); }') === 1 && n('if(!storesDrawn&&REF.length!==notesAtLoad) storesChanged=true;') === 1 && at('const notesAtLoad=REF.length;') < at('RefStore.onChange(first=>{'));
    ok('and nothing in it reads or writes the older key', n("'accsap12.ref'") === 1 && n('localStorage.getItem(REF_KEY') + n('getItem(env.REF_KEY') === 0);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log('  FAIL  the suite threw  → ' + e.stack); process.exit(1); });
