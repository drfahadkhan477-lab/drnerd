/*
 * A localStorage and an IndexedDB, in bare Node, so the persistence layer can
 * be tested without a browser.
 *
 * WHY THIS IS WORTH HAVING. store.js and refassets.js are where this app's
 * durability lives, and both were reachable only through a Playwright suite —
 * which needs a build, which needs the licensed export, which CI does not
 * have. So the two modules that can lose a fellow's work were the two with no
 * check that runs on a push. Neither module touches the DOM; both only need
 * these two globals.
 *
 * DELIBERATELY SMALL, AND NOT A SPEC. This implements the parts store.js uses
 * — open, one object store, get/put/delete, oncomplete/onerror/onabort — and
 * nothing else. It is not an IndexedDB, it is a stand-in good enough to drive
 * the failure paths that matter: a database that will not open, and a
 * transaction that aborts. Anything it cannot fake belongs in the browser
 * suite, which still runs.
 *
 * Everything resolves through setTimeout rather than immediately, because the
 * bug this file was written for lives in the gap between "the write was
 * queued" and "the write landed". A synchronous fake closes that gap and would
 * have reported the bug fixed while it was not.
 */
'use strict';

/* EVERY STEP THE STAND-INS TAKE GOES THROUGH later(), here and in _fakeidb.js, so that settle() can wait for the last of them.
   pace(ms) makes each one slower, as a loaded machine does: a check that only passes on a quick one is found by it. */
let owed = 0, step = 0;
const later = fn => { owed++; setTimeout(() => { owed--; fn(); }, step); };
const pace = ms => { step = ms; };

/* opts: { openFails, putFails, seed, openHangs, openAfter, serial } — the failure
   modes plus the database's starting contents. openHangs: open() fires none of
   success, error or blocked, ever. openAfter: open() succeeds, but only after
   that many milliseconds; web.closed counts the connections closed. serial:
   readwrite transactions run one after another, as a browser's do on one
   store, and each hands out and keeps copies. */
function makeWeb(opts) {
  const o = opts || {};
  const ls = new Map();
  const db = new Map(Object.entries(o.seed || {}));
  const counters = { closed: 0 };
  let line = Promise.resolve();
  const copy = v => (v === undefined ? v : structuredClone(v));
  function serialTx() {
    const tx = {}, asked = [], undo = [];
    let over = false;
    const change = (k, f) => asked.push(() => { if (o.putFails) return tx.abort(); undo.push([k, db.has(k), db.get(k)]); f(); });
    tx.abort = () => {
      over = true;
      for (const [k, had, was] of undo.splice(0).reverse()) { if (had) db.set(k, was); else db.delete(k); }
    };
    tx.objectStore = () => ({
      get(k) { const r = {}; asked.push(() => { r.result = copy(db.get(k)); r.onsuccess && r.onsuccess(); }); return r; },
      put(v, k) { const c = copy(v); change(k, () => db.set(k, c)); return {}; },
      delete(k) { change(k, () => db.delete(k)); return {}; },
    });
    line = line.then(async () => {
      do { await new Promise(later); if (!over && asked.length) asked.shift()(); } while (!over && asked.length);
      if (over) tx.onabort && tx.onabort(); else { over = true; tx.oncomplete && tx.oncomplete(); }
    });
    return tx;
  }

  const localStorage = {
    getItem: k => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => { ls.set(k, String(v)); },
    removeItem: k => { ls.delete(k); },
  };

  const indexedDB = {
    open() {
      const req = {};
      if (o.openHangs) return req;
      (o.openAfter ? fn => setTimeout(fn, o.openAfter) : later)(() => {
        if (o.openFails) { req.onerror && req.onerror(); return; }
        req.result = {
          close() { counters.closed++; },
          objectStoreNames: { contains: () => true },
          createObjectStore: () => {},
          transaction(_name, mode) {
            const tx = {};
            const writing = mode === 'readwrite';
            if (writing && o.serial) return serialTx();
            // A get callback may queue a put or another get. Real IDB
            // cannot complete the transaction before those callbacks run.
            // An aborted transaction leaves nothing behind, so its writes are undone.
            let pending = 0, aborted = false;
            const undo = [];
            const note = k => undo.push([k, db.has(k), db.get(k)]);
            tx.abort = () => {
              aborted = true;
              for (const [k, had, was] of undo.splice(0).reverse()) { if (had) db.set(k, was); else db.delete(k); }
            };
            later(function finish() {
              if (pending) return later(finish);
              if (aborted || (writing && o.putFails)) { tx.onabort && tx.onabort(); return; }
              tx.oncomplete && tx.oncomplete();
            });
            tx.objectStore = () => ({
              get(k) {
                const r = {};
                pending++;
                const was = o.serial ? copy(db.get(k)) : db.get(k);           // requests are answered in order: not what a later put in this transaction left
                later(() => { pending--; r.result = was; r.onsuccess && r.onsuccess(); });
                return r;
              },
              put(v, k) { if (!o.putFails) { note(k); db.set(k, v); } return {}; },
              delete(k) { if (!o.putFails) { note(k); db.delete(k); } return {}; },
              openCursor() { const r = {}; later(() => { r.result = null; r.onsuccess && r.onsuccess(); }); return r; },
            });
            return tx;
          },
        };
        req.onsuccess && req.onsuccess();
      });
      return req;
    },
  };

  return { localStorage, indexedDB, ls, db, get closed() { return counters.closed; } };
}

/* Loads a module fresh against one fake web. Fresh matters: these modules hold
   their state in closure variables, so a second session has to be a second
   instantiation, the way a reload is. */
function loadModule(fs, path, relPath, web, extra) {
  const src = fs.readFileSync(path.join(__dirname, '..', relPath), 'utf8');
  const root = {};
  const rewritten = src.replace("(typeof window !== 'undefined' ? window : this)", '(root)');
  /* EXTRA GLOBALS, for modules that reach past the two this file fakes.
     src/ui/ecg12.js reads window.devicePixelRatio inside fit(); with `window`
     an unbound free variable that is a ReferenceError rather than a test
     result. Passed as named arguments rather than assigned onto root, because
     the module's own `root` is its export target and putting the host's
     globals there would let a typo in the module find them anyway. */
  const names = Object.keys(extra || {});
  new Function('root', 'localStorage', 'indexedDB', ...names, rewritten)(
    root, web.localStorage, web.indexedDB, ...names.map(k => extra[k]));
  return root;
}

/* UNTIL NOTHING IS OWED, not for a time. It was 25 ms and no more, and on a loaded machine the database had not answered by
   then: seven checks of verify-store-pure read a write that had not landed, and passed when run again. Three quiet turns,
   because an answer runs promises that may ask for more. A transaction a test holds, and an open it delays (openAfter),
   are not waited for. The 25 ms stay as the least, for what the module does on timers of its own. */
const SETTLE_MS = 20000;
const settle = async () => {
  await new Promise(r => setTimeout(r, 25));
  const until = Date.now() + SETTLE_MS;
  for (let quiet = 0; quiet < 3; quiet = owed ? 0 : quiet + 1) {
    if (Date.now() > until) throw new Error('settle(): the stand-in database still had ' + owed + ' step(s) to take after ' + SETTLE_MS / 1000 + ' s');
    await new Promise(r => setTimeout(r, 0));
  }
};

module.exports = { makeWeb, loadModule, settle, later, pace };
