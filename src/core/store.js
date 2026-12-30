/* ═══════════════════════════════════════════════════════════════════════════
   store.js — the four stores that outgrew localStorage.

   Everything this app keeps used to live in localStorage, which is a ~5 MB
   cliff shared by every key. Five of those keys have no ceiling at all:

     accsap12.ink    Pencil strokes, per question and per figure slot. The
                     biggest by far, and the one someone would actually mourn.
     accsap12.chat   every Apex exchange, across all 639 questions
     accsap12.log    the review log — 20 000 rows, ~2 MB at its cap
     accsap12.notes  sticky notes

   The cliff is not a theoretical one. When it arrives, setItem throws, the app
   toasts once, and from then on every write fails silently — annotations made
   after that point simply do not exist the next morning.

   THIS FOLLOWS refassets.js ON PURPOSE. That file already solved this exact
   problem for imported figures: IndexedDB for the bytes, a plain in-memory
   mirror for the reads, because the code that needs the data is synchronous
   and cannot await a database. Two different answers to one question in one
   codebase is how a codebase becomes hard to hold in your head, so this is the
   same answer, in the same shape, with the same failure behaviour.

   WHAT STAYS IN localStorage, and why. accsap12.v2 — statistics and the 639
   FSRS cards — is bounded and small, and it is read synchronously at boot to
   build S before anything renders. Moving the scheduler onto a store that can
   only answer asynchronously would mean either gating the whole app on a
   database opening, or a first paint that shows the wrong due count. Neither
   is worth it for a store that cannot grow. The handful of preference flags
   stay for the same reason.

   AND IT IS COPIED HERE ANYWAY. That paragraph settles the QUOTA question and
   says nothing about the other one: localStorage can be emptied while the
   database survives. So accsap12.v2 keeps its synchronous home and gets a copy
   in the database, restored if the original is ever found missing. See
   MIRRORED below; it is a backup, not a second store, and it changes nothing
   about boot. It is not a defence against Safari's seven-day cap, which takes
   both (see below).

   THE ORDER OF EVENTS AT BOOT, which is the only genuinely tricky part:

     1. The app evaluates `let INK = loadJSON(INK_KEY, {})`. Nothing is
        hydrated yet, so it gets whatever localStorage still holds — the real
        data before the first migration, and {} after it. The app renders.
     2. ready() opens the database, reads the four keys into the mirror, and
        the app re-reads them and re-renders. This lands inside the splash on
        every device I can measure, so nothing visibly changes.
     3. Writes from then on go to the mirror immediately and to the database
        shortly after.

   Boot is NOT gated on the database. A gate would mean that a browser with
   IndexedDB disabled — private mode, some MDM profiles, file:// on certain
   builds — shows a blank app instead of a working one. The cost of not gating
   is step 2, which is one re-render.

   A WRITE THAT ARRIVES BEFORE HYDRATION IS MERGED, NOT OVERWRITTEN. The window
   is about a hundred milliseconds and it is nearly always empty, but "nearly
   always" is not a thing to say about someone's ink. If a stroke is drawn in
   that window, hydration folds the stored value in underneath it rather than
   replacing what was just made.

   MIGRATION COPIES, VERIFIES, AND ONLY THEN DELETES. An interrupted migration
   — the tab closed, the database evicted mid-write — leaves the localStorage
   copy exactly where it was, so the next launch simply tries again. There is
   no point at which the data is in neither place.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';

const session=root.BankSession;
const DB_NAME = (session?session.profile.scope:'')+'accsap12.store';
function device(){ return session?session.storage:localStorage; }
const STORE = 'kv';
const VERSION = 1;

/* The four that move. Anything not named here keeps using localStorage
   exactly as before — this module is not a general storage layer and should
   not become one. */
const MANAGED = ['accsap12.ink', 'accsap12.notes', 'accsap12.chat', 'accsap12.log'];

/* The reference notes have a store of their own (src/core/refstore.js): they are the device's, whichever bank is open, and
   this database is one bank's. Its callers read and save them here by their old name, and flush() and readyOrNull() wait
   for them as for the rest. */
const REFS = 'accsap12.ref';
const refStore = () => root.RefStore;

/* ── the key that does NOT move, and gets a copy kept anyway ────────────────
   accsap12.v2 holds the FSRS cards, the chapter statistics and the review
   streak. The header above explains why it cannot join MANAGED, and that
   reasoning still stands: load() is `JSON.parse(localStorage.getItem(KEY))`,
   called synchronously at boot to build S before the first paint, and no
   database answers synchronously. Moving it would mean gating the app on a
   database or painting the wrong due count.

   BUT THAT ARGUMENT IS ABOUT SIZE, AND THE RISK HERE IS NOT SIZE. The header
   says the blob "cannot grow", which is true and settles the quota question
   completely. It does not touch the other one: what happens to it when
   localStorage alone is lost, and it is the only key a fellow cannot rebuild:
   notes can be rewritten and figures re-imported, a year of spaced repetition
   cannot.

   WHAT THE COPY DOES NOT COVER. This file once said the keys in the database
   were protected from the seven-day eviction and localStorage was not. WebKit
   says otherwise: after seven days of Safari use with no interaction on a site,
   it deletes ALL of that site's script-writable storage, localStorage and
   IndexedDB and the service worker's cache alike; the first party of a Home
   Screen web app is exempt (webkit.org/tracking-prevention), and persist() is
   not said to lift the cap. This app is opened in a Safari tab as well as from
   the Home Screen (docs/IPAD.md), so in a tab the defences are the Home Screen
   and a backup; the Progress screen's data panel says so (safariTabStorage()).

   So the key stays exactly where it is and a COPY is kept in the database.
   Nothing on the synchronous boot path changes — the app still reads and
   writes localStorage and still awaits nothing — and if localStorage is ever
   emptied underneath it, the copy is put back.

   ONE WAY ONLY. localStorage is authoritative whenever it holds anything at
   all, and the copy is read in exactly one circumstance: when there is nothing
   to be authoritative. That is what keeps this from reproducing the bug
   migrate() had, where two live copies meant guessing which was newer. Here
   there is never a second live copy to weigh. */
const MIRRORED = ['accsap12.v2'];

/* Namespaced, so a mirrored key and a MANAGED key can never collide in the one
   object store. They hold different kinds of thing — a MANAGED key IS the
   data, a mirrored key is a copy of something that lives elsewhere — and one
   name space for both would let a key added to both lists overwrite itself. */
const MIRROR_PREFIX = 'mirror:';

const KEYED_MAPS = ['accsap12.ink', 'accsap12.notes', 'accsap12.chat'];

function isPlainObj(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function dedupArray(a, b, byId) {
  const keyOf = x => {
    if (byId && x && typeof x === 'object' && (typeof x.id === 'string' || typeof x.id === 'number')) {
      return 'id:' + x.id;
    }
    try { return 'v:' + JSON.stringify(x); } catch (_) { return x; }
  };
  const seen = new Set(b.map(keyOf));
  const extras = a.filter(x => !seen.has(keyOf(x)));
  return extras.concat(b);
}

function mergeChatArray(a, b) {
  const str = x => { try { return JSON.stringify(x); } catch (_) { return String(x); } };
  const singleSeen = new Set(b.map(str));
  const pairSeen = new Set();
  for (let i = 0; i + 1 < b.length; i++) {
    if (b[i] && b[i].role === 'user' && b[i + 1] && b[i + 1].role === 'assistant') {
      pairSeen.add(str(b[i]) + '\n' + str(b[i + 1]));
    }
  }
  const extras = [];
  for (let i = 0; i < a.length; i++) {
    if (i + 1 < a.length && a[i] && a[i].role === 'user' && a[i + 1] && a[i + 1].role === 'assistant') {
      if (!pairSeen.has(str(a[i]) + '\n' + str(a[i + 1]))) {
        extras.push(a[i], a[i + 1]);
      }
      i++;
      continue;
    }
    if (!singleSeen.has(str(a[i]))) extras.push(a[i]);
  }
  return extras.concat(b);
}

function mergeEntry(key, sVal, wVal) {
  if (wVal === undefined) return sVal;
  if (sVal === undefined) return wVal;
  if (Array.isArray(sVal) && Array.isArray(wVal)) {
    if (key === 'accsap12.chat') return mergeChatArray(sVal, wVal);
    return dedupArray(sVal, wVal, key === 'accsap12.notes');
  }
  if (isPlainObj(sVal) && isPlainObj(wVal)) {
    return mergeKeyedMap(key, sVal, wVal);
  }
  return wVal;
}

function mergeKeyedMap(key, stored, written) {
  const out = Object.assign({}, stored);
  for (const k of Object.keys(written)) {
    out[k] = Object.prototype.hasOwnProperty.call(stored, k)
      ? mergeEntry(key, stored[k], written[k])
      : written[k];
  }
  return out;
}

/* How to fold an early write into the value that was already stored. The two
   shapes this app uses are a map keyed by question and an append-only array. */
function merge(key, stored, written) {
  if (Array.isArray(stored) || Array.isArray(written)) {
    const a = Array.isArray(stored) ? stored : [];
    const b = Array.isArray(written) ? written : [];
    /* NOT a.concat(b). saveJSON writes the WHOLE array, never a delta — the
       review log is saved as `saveJSON(LOG_KEY, LOG)` after LOG.push(row) — so
       `written` normally already contains every row of `stored`, and
       concatenating produced each of them twice. The visible symptom was the
       review count on the notes screen climbing by the size of the log.
       Keep only the rows of `stored` that `written` has not already got, and
       keep `written` whole: genuinely repeated rows inside `written` survive,
       because it is never the side that gets filtered. */
    return dedupArray(a, b, false);
  }
  if (isPlainObj(stored) && isPlainObj(written)) {
    if (KEYED_MAPS.indexOf(key) > -1) return mergeKeyedMap(key, stored, written);
    return Object.assign({}, stored, written);      // what was just made wins
  }
  return written === undefined ? stored : written;
}

/* WHICH KEYS WERE WRITTEN TO localStorage AFTER THE DATABASE STOPPED TAKING
   THEM. This exists to answer one question that migrate() cannot otherwise
   answer, and used to guess wrong.

   Once a key has migrated, localStorage no longer holds it — so finding a
   value there again means one of exactly two things, and they want opposite
   treatment:

     · an earlier migration wrote the database and was interrupted before it
       cleared localStorage. The two copies are identical; the database is
       authoritative and the local copy is litter.
     · set() could not reach the database and fell back to localStorage. The
       LOCAL copy is the newer one, and the database is holding whatever it
       had before that session.

   migrate() assumed the first, always, in a comment that said the database
   was newer "by definition". It is not: the second case is reachable straight
   from set()'s own fallback, and taking the database there silently reverts
   however long the fellow spent with the database unavailable. Annotations,
   notes, chat and the review log are the four keys this can lose.

   So the fallback stamps what it wrote, and migrate() reads the stamp instead
   of guessing. An absent stamp means the old behaviour, which is right for the
   first case and is also what every existing install looks like. */
const FALLBACK_KEY = 'accsap12.store.fellback';

/* WHICH OF THOSE LOCAL COPIES ARE WHOLE. A stamp says the local copy is newer;
   it does not say whether a key MISSING from it was deleted or never seen, and
   migrate() used to assume never seen: it folded the local copy into the
   database's, so a note deleted while the database refused writes came back
   on the next launch, now with no local copy left to say it had gone.

   Which one it is depends on what the session that wrote the copy was built
   on, so the fallback records that, per key:
     · a session hydrated from the database writes everything it had, and it
       had everything — a missing entry is a deletion, and the copy is taken
       whole;
     · a session that never reached the database was built on whatever
       localStorage held at load. If that was a whole copy, so is anything it
       writes. If it was nothing (the usual state once a key has migrated) or
       a copy that was itself partial, the session never saw the database's
       entries, and a missing one means nothing — the copy is folded, as
       before, so they are not thrown away.
   Absent from this list means folded, which is also what every stamp written
   before this list existed gets. */
const WHOLE_KEY = 'accsap12.store.fellback.whole';

/* WHAT A COPY'S WINDOW HAD SEEN. A copy holds what its window knew, and not what another window saved since; so taken over
   the database it erased that, and put together with the database it brought back what had been deleted, or what a restore
   had replaced. Which of the two an entry is, only what the window had seen can say. So beside the copy goes a record, per
   key: a print (prints(), below) of each entry of the database's map as its window last read or wrote it. An entry the
   record has and one side lacks was deleted there; one the record lacks was added. With no record (a copy made before
   December 2026, or by a session that never read the database) WHOLE_KEY decides, as it did.

   AND THERE IS ONE COPY, WHICH TWO WINDOWS MAY WRITE. The one that wrote last erased what the other kept there. So a window
   joins a copy it does not know to its own map before it writes, and removes only the copy it wrote or took up. mark is
   that copy's text, hashed; had, the prints of its entries; taken, the prints of those that came from another window. */
const BASE_KEY = 'accsap12.store.fellback.base';
const mark = Object.create(null), had = Object.create(null), taken = Object.create(null);
/* A restore that has not reached the database: the map it restored, and the database's as it then stood ({ map, was }), or
   was null where that could not be read. Its undo is another map, and is saved as any other. */
const restored = Object.create(null);
function copyRecords() {
  try { const o = JSON.parse(device().getItem(BASE_KEY)); return isPlainObj(o) ? o : {}; }
  catch (_) { return {}; }
}
function writeRecords(o) {
  try {
    const text = JSON.stringify(o);
    if (text !== '{}') { if (device().getItem(BASE_KEY) !== text) device().setItem(BASE_KEY, text); }
    else device().removeItem(BASE_KEY);
    return true;
  } catch (_) { return false; }
}
function writeRecord(key, record) {
  const o = copyRecords();
  if (record) o[key] = record; else if (own(o, key)) delete o[key]; else return true;
  return writeRecords(o);
}
const recordOf = (records, key) => (own(records, key) && isPlainObj(records[key]) ? records[key] : null);
/* What a stamped copy and the database make together; record and whole are the copy's own. */
function withCopy(key, stored, copy, record, whole) {
  if (stored === undefined) return copy;
  if (record && isPlainObj(stored) && isPlainObj(copy)) return mergeMaps(record, stored, copy);
  return whole ? copy : merge(key, stored, copy);
}

function readList(name) {
  try {
    const raw = device().getItem(name);
    const a = raw ? JSON.parse(raw) : [];
    return Array.isArray(a) ? a.filter(k => typeof k === 'string') : [];
  } catch (_) { return []; }
}
function fellBack() { return readList(FALLBACK_KEY); }
function wholeCopies() { return readList(WHOLE_KEY); }
function writeList(name, a) {
  try {
    if (a.length) device().setItem(name, JSON.stringify(a));
    else device().removeItem(name);
    return true;
  } catch (_) { return false; }
}
/* Called on every fallback write, which with no database is every write, so
   each list is written only when this key's entry in it changes. */
function markFellBack(key, whole) {
  const a = fellBack(), added = a.indexOf(key) < 0;
  if (added) {
    a.push(key);
    if (!writeList(FALLBACK_KEY, a)) return false;
  }
  const w = wholeCopies(), at = w.indexOf(key);
  if (whole && at < 0) {
    w.push(key);
    if (!writeList(WHOLE_KEY, w)) {
      if (added) writeList(FALLBACK_KEY, a.filter(k => k !== key));
      return false;
    }
  } else if (!whole && at > -1) {
    w.splice(at, 1);
    if (!writeList(WHOLE_KEY, w)) {
      if (added) writeList(FALLBACK_KEY, a.filter(k => k !== key));
      return false;
    }
  }
  return true;
}
function clearFellBack(key) {
  writeList(FALLBACK_KEY, fellBack().filter(k => k !== key));
  writeList(WHOLE_KEY, wholeCopies().filter(k => k !== key));
  writeRecord(key, null);
}

let mem = Object.create(null);      // key -> parsed value
let hydrated = false;
let dirty = Object.create(null);    // keys written before hydration finished
let dirtyLogCap;                     // the log's: undefined (unwritten), a cap (appends only) or 0 (a replacement)
let db = null;
let opened = null;
let usable = null;                  // null = unknown, false = fall back to localStorage

/* Whether this session started from a whole copy of each managed key while it
   has no database: localStorage held the key at load, and nothing marked that
   copy as partial. Read before any application code can write. See WHOLE_KEY. */
const wholeAtLoad = Object.create(null);
{
  const stamped = fellBack(), whole = wholeCopies();
  for (const key of MANAGED)
    wholeAtLoad[key] = lsGet(key) !== undefined && (stamped.indexOf(key) < 0 || whole.indexOf(key) > -1);
}

/* AN OPEN THAT NEVER ANSWERS is a third way to have no database, and it was
   the one with no exit. If indexedDB.open() fires none of success, error or
   blocked, usable stays null, so set() never takes the localStorage fallback
   and every write waits on a promise that never settles, while ready() — and
   Export and Import, which await it — waits for ever without a word. After
   OPEN_TIMEOUT_MS the session gives up and runs exactly as it does with no
   database: stamped localStorage writes, which the next launch's migration
   folds in. A connection that arrives late is closed rather than kept, so the
   session cannot end up half on each store. */
const OPEN_TIMEOUT_MS = 4000;

function open() {
  if (session && session.profile.temporary) return Promise.resolve(null);
  if (opened) return opened;
  opened = new Promise(resolve => {
    let req, done = false;
    const settle = d => { if (done) return false; done = true; resolve(d); return true; };
    try { req = indexedDB.open(DB_NAME, VERSION); }
    catch (_) { return settle(null); }             // private mode, file://, disabled
    setTimeout(() => settle(null), OPEN_TIMEOUT_MS);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.onversionchange = () => { try { d.close(); } catch (_) {} forget(d); };
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
    };
    req.onsuccess = () => {
      const d = req.result;
      if (!settle(d)) { try { d.close(); } catch (_) {} return; }
      d.onversionchange = () => { try { d.close(); } catch (_) {} forget(d); };
      d.onclose = () => forget(d);
    };
    req.onerror = () => settle(null);
    req.onblocked = () => settle(null);
  }).then(async d => {
    if (d && session && !(await identify(d))) { d.close(); d=null; }
    db = d; usable = !!d; return d;
  });
  return opened;
}

/* A CONNECTION THAT WAS LOST. WebKit drops one now and then with the page still open (its bugs 277615 and 273827): onclose
   says so, or the next transaction cannot be made, or it fails naming the connection. It was kept as if it were good, so
   every save for the rest of the session went to localStorage. It is forgotten now, and a write that failed for that and
   for nothing else is asked once more on a new one. A database that is there and refuses still falls back as before. */
const lostNow = new WeakSet();
function forget(d) { if (db === d) { db = null; opened = null; } }
/* ev: the event that said so. A request's error reaches the transaction before the transaction has one of its own. */
function failedOn(d, tx, ev) { const e = (tx.error || (ev && ev.target && ev.target.error) || {}).name; if (e === 'UnknownError' || e === 'InvalidStateError') lostNow.add(d); }
function isLost(d) {
  if (db !== d || lostNow.has(d)) return true;
  try { d.transaction(STORE, 'readonly'); return false; } catch (_) { return true; }
}
async function onLive(d, write) {
  const ok = await write(d);
  if (ok || !isLost(d)) return ok;
  try { d.close(); } catch (_) {}
  forget(d);
  const next = await open();
  return next ? write(next) : ok;
}

/* localStorage may have been evicted independently. Check the database's
   owner before migration, mirror recovery, or any managed write.

   THE CHECK IS BOUNDED, as a write is (WRITE_TIMEOUT_MS below). It runs inside
   open(), so every managed write waits on it: a transaction WebKit never
   finishes kept notes, ink and chats in memory alone, lost on reload. Past
   IDENTIFY_TIMEOUT_MS it is aborted and answers false, whether or not the abort
   is answered or even allowed, and open() then closes the connection and runs
   on the bank's localStorage scope, stamped, as with no database. It answers
   once: a read or a count that arrives after the decision prompts nobody and
   writes no profile, so a late answer can neither adopt a database nor open
   another bank's records. The bound waits on the database, not on the person:
   it starts again once the adoption prompt is answered. Tests:
   tests/verify-bankidentity-pure.js. */
const IDENTIFY_TIMEOUT_MS = OPEN_TIMEOUT_MS;
function identify(d) {
  return new Promise(resolve => {
    let tx = null, timer = null, decided = false, allowed = false;
    const done = ok => {
      if (decided) return;
      decided = true;
      if (timer !== null) { clearTimeout(timer); timer = null; }
      resolve(ok);
    };
    const quit = () => { try { if (tx) tx.abort(); } catch (_) {} done(false); };
    const arm = () => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; quit(); }, IDENTIFY_TIMEOUT_MS);
    };
    try {
      tx = d.transaction(STORE, 'readwrite');
      tx.onabort = tx.onerror = () => done(false);
      tx.oncomplete = () => done(allowed);
      arm();
      const kv = tx.objectStore(STORE), owner = kv.get('bankProfile');
      owner.onerror = () => done(false);
      owner.onsuccess = () => {
        if (decided) return;
        try {
          const p = session.profile;
          if (owner.result && root.BankSeal.compare(owner.result, p.seal) === 'match') { allowed = true; return; }
          const count = kv.count();
          count.onerror = () => done(false);
          count.onsuccess = () => {
            if (decided) return;
            try {
              let adopt = !count.result || !!p.adopted;
              if (!adopt) {
                adopt = root.confirm('The study database has a different or unknown bank identity. Adopt it only if it belongs to this bank. Cancel to leave it untouched.');
                if (decided) return;
                arm();
              }
              if (adopt) { kv.put(p.seal, 'bankProfile'); allowed = true; }
            } catch (_) { quit(); }
          };
        } catch (_) { quit(); }
      };
    } catch (_) { quit(); }
  });
}

/* Revision and generation are local to this bank's database. The revision
   changes on every save. A snapshot replacement (including a restore or its
   undo) also changes the generation, even if the bytes were identical. */
const LOG = 'accsap12.log', LOG_CLOCK = 'reviewClock';
const initialClock = {revision:0,generation:0,length:0};
let fallbackLog = lsRaw(LOG);
let logClock = initialClock, logBlocked = false, onConflict = null;
/* The last row of the snapshot logClock describes: the one this session read at hydration or last committed. Two windows'
   tails are put together on it (ReviewLog.mergeTails). anchorKnown false: no snapshot read yet. */
let logAnchor, anchorKnown = false;
const lastOf = a => (Array.isArray(a) && a.length ? a[a.length - 1] : undefined);
/* THE SNAPSHOT A FALLBACK COPY GREW FROM. Kept beside the log's own localStorage copy: the generation, revision and
   length of the database log this session last committed or read, and the log's cap. With it the next launch can tell
   whether the database still holds that snapshot, and then fold back only the rows the copy added (foldOffline()). Without
   it, or with another generation, the copy is kept and the page asks, as before. */
const LOG_BASE = 'accsap12.log.base';
/* THE FOLDS ALREADY APPLIED, in the database beside the log and written in the same transaction as the folded log: the
   ids of the last few offline copies folded back. A launch that folded a copy and was closed before it removed it from
   localStorage finds the copy's id here, and removes the copy instead of adding its rows a second time. */
const LOG_FOLDS = 'reviewFolds';
function deferLog() {
  logBlocked = true;
  if (onConflict) onConflict();
  return false;
}
function logConflict() { return logBlocked; }
function onLogConflict(fn) { onConflict = fn; }

/* No asynchronous gap between comparing the revision and queuing both
   writes. IndexedDB serializes overlapping readwrite transactions even
   where Web Locks and BroadcastChannel are unavailable. */
/* why, when given, is told why a write was refused: why.conflict when another window's history stands in the way (the
   generation moved, or the two tails could not be put together), and not when the database itself did not take the write
   (an error, an abort, the write timeout). A conflict blocks the log, as it always did; a failure is the database's, and
   the rows fall back to localStorage like every other store's (logFallback()). Per call, so two writes in flight cannot
   read each other's reason. */
function putLog(d, rows, cap, migrationClock, why, foldId) {
  return new Promise(resolve => {
    const tx = d.transaction(STORE, 'readwrite'), kv = tx.objectStore(STORE);
    let next, plan = null, committedLast;
    const abort = () => { try { tx.abort(); } catch (_) {} resolve(false); };
    const refuse = () => { if (why) why.conflict = true; abort(); };
    const timer = setTimeout(abort, WRITE_TIMEOUT_MS);
    tx.onerror = tx.onabort = ev => { clearTimeout(timer); failedOn(d, tx, ev); resolve(false); };
    tx.oncomplete = () => {
      clearTimeout(timer);
      if (!next) return resolve(false);
      logClock = next;
      logAnchor = committedLast; anchorKnown = true;
      if (plan) {
        /* The page's log becomes what was committed, and keeps any row it added while the write was in flight: those come
           after the last of its rows the commit holds. Pushed one at a time: a spread of twenty thousand arguments is past
           what some engines take. */
        let i = plan.upto === undefined ? -1 : rows.lastIndexOf(plan.upto);
        if (i < 0 && plan.upto !== undefined) {
          const u = JSON.stringify(plan.upto);
          for (let k = rows.length - 1; k >= 0; k--) if (JSON.stringify(rows[k]) === u) { i = k; break; }
        }
        const later = rows.slice(i + 1);
        rows.length = 0;
        for (const r of plan.value) rows.push(r);
        for (const r of later) rows.push(r);
        /* plan.value is at the cap already, so a row added in flight takes it over: trimmed from the front, as append()
           trims, or the next save without a new row would commit the longer log as it stands. */
        if (cap && rows.length > cap) rows.splice(0, rows.length - cap);
      }
      resolve(true);
    };
    const read = kv.get(LOG_CLOCK);
    read.onsuccess = () => {
      if (logBlocked) return refuse();
      const disk = read.result || initialClock, seen = migrationClock || logClock;
      /* No clock where this window knows of one: the database was emptied underneath. That is no other window's history. */
      const emptied = !read.result && !migrationClock && logClock.revision > 0;
      if (!emptied && disk.generation !== seen.generation) return refuse();
      function commit(value) {
        committedLast = lastOf(value);
        next = {revision:disk.revision+1,generation:disk.generation+(cap?0:1),length:value.length};
        try {
          kv.put(value, LOG); kv.put(next, LOG_CLOCK);
          if (foldId) {
            const f = kv.get(LOG_FOLDS);
            f.onsuccess = () => {
              try { kv.put((Array.isArray(f.result) ? f.result : []).concat(foldId).slice(-20), LOG_FOLDS); } catch (_) { abort(); }
            };
          }
        } catch (_) { abort(); }
      }
      if (emptied || disk.revision === seen.revision) return commit(rows);
      if (!cap || !root.ReviewLog) return refuse();
      const current = kv.get(LOG);
      current.onsuccess = () => {
        /* A migration's clock is not this session's snapshot, and its anchor is not known here. */
        plan = migrationClock ? null : root.ReviewLog.mergeTails(current.result, rows, logAnchor, anchorKnown, cap);
        if (!plan) return refuse();
        commit(plan.value);
      };
    };
  }).catch(() => false);
}

/* A READ THAT FAILED IS NOT AN EMPTY KEY. idbRead says which it was; idbGet,
   for the callers to whom the two mean the same (the mirror's copy), folds a
   failure into undefined. ready() and migrate() do not: to them an empty key is
   one they may write over, and a failed read of a full one used to be taken as
   empty, so the session's next write replaced every entry it could not read
   (verify-store-pure, "a stored key the session could not read"). */
function idbRead(d, key) {
  return new Promise(resolve => {
    let tx, r;
    try { tx = d.transaction(STORE, 'readonly'); r = tx.objectStore(STORE).get(key); }
    catch (_) { return resolve({ failed: true }); }
    if (key === LOG) {
      const stamp = tx.objectStore(STORE).get(LOG_CLOCK);
      stamp.onerror = () => resolve({failed:true});
      stamp.onsuccess = () => resolve({failed:false, value:r.result,
        clock:stamp.result || {...initialClock,length:Array.isArray(r.result)?r.result.length:0}});
    } else if (KEYED_MAPS.indexOf(key) > -1) {
      const rev = tx.objectStore(STORE).get(REV + key);
      rev.onerror = () => resolve({ failed: true });
      rev.onsuccess = () => resolve({ failed: false, value: r.result, rev: rev.result || 0 });
    } else r.onsuccess = () => resolve({ failed: false, value: r.result });
    r.onerror = () => resolve({ failed: true });
  });
}
function idbGet(d, key) {
  return idbRead(d, key).then(r => r.value);
}

/* A WRITE THAT NEVER FINISHES. WebKit has shipped transactions that fire none
   of complete, error or abort, and flush(), which an import awaits before it
   says it is done, waited on one for ever. A write now has WRITE_TIMEOUT_MS:
   past it the transaction is aborted and the write counts as refused, which
   set() already answers by falling back to localStorage. It resolves whether or
   not the abort is answered, since a backend that has stopped answering will
   not answer that either. The bound is for a stopped backend, not a slow one:
   Memorizer, whose writes are far larger, found a bound as short as the screen's
   wait aborted real saves, and settled on the same 30 s. Reads are not bounded. */
const WRITE_TIMEOUT_MS = 30000;
function idbPut(d, key, value) {
  return new Promise(resolve => {
    let tx, timer = null;
    const done = ok => { if (timer !== null) { clearTimeout(timer); timer = null; } resolve(ok); };
    try { tx = d.transaction(STORE, 'readwrite'); } catch (_) { return resolve(false); }
    try { tx.objectStore(STORE).put(value, key); } catch (_) { return resolve(false); }
    tx.oncomplete = () => done(true);
    tx.onerror = tx.onabort = ev => { failedOn(d, tx, ev); done(false); };
    timer = setTimeout(() => { timer = null; try { tx.abort(); } catch (_) {} resolve(false); }, WRITE_TIMEOUT_MS);
  });
}

/* ── TWO WINDOWS, ONE MAP ─────────────────────────────────────────────────────
   The ink, the notes and the chats are one map each, and every save writes the whole of it. So a window that had loaded
   before another one saved wrote over what that one added: a note made in Split View was gone at the first note made in
   the window beside it. Each map now has a revision, moved by every write. A save that finds the revision it last knew is
   written as it always was. One that does not is rolled back and put together with what is stored, entry by entry,
   against `base`, the map as this window last read or wrote it: that is what tells an entry this window deleted from one
   it has never seen.

   A REVISION IS A NAME, NOT A COUNT: this window's own, and never used twice. It was a count, and two saves queued
   together could still erase the other window's entries: the first expected 0, found 1 and was undone, and the second
   expected its own 1 and found the other window's.

   THE WRITE IS QUEUED WHOLE, NOT AFTER THE READ. A save made as the page hides may never hear from the database, so the
   revision is asked for and the map put in one go, and a write that turns out to be stale is aborted. */
const REV = 'rev:';
const who = Date.now().toString(36) + Math.random().toString(36).slice(2);
let nthWrite = 0;
const newRev = () => who + ':' + (++nthWrite);
const issued = Object.create(null);        // key → the revision of this window's last write, sent or landed
const base = Object.create(null);          // key → a snapshot of the map at the last revision this window read or wrote
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const json = x => { try { return JSON.stringify(x); } catch (_) { return String(x); } };
/* A stroke is never changed once it is drawn, so its list is copied and not written out: turning megabytes of ink into
   text at every save would cost as much as the save. A note and a reply are changed in place, and are small. */
function snapshot(key, map) {
  if (!isPlainObj(map)) return {};
  if (key !== 'accsap12.ink') return json(map);
  const out = {};
  for (const k of Object.keys(map)) out[k] = Array.isArray(map[k]) ? map[k].slice() : map[k];
  return out;
}
/* The database takes a cycle, and json() has no text for one: a snapshot of such a map cannot be read back. It is then as if
   nothing of the database had been seen, so what a save is put together with is kept and nothing is taken for deleted. */
const openSnap = snap => { if (typeof snap !== 'string') return snap || {}; try { return JSON.parse(snap); } catch (_) { return {}; } };

/* THE PRINT OF A MAP: for each entry, its list's items as [name, content], or one content where it is no list. An item is
   named by its id, or by its content where it has none, and is then written once. Contents are hashed, so a record of a
   year's ink is a small part of the ink. */
function hash(text) {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
}
/* A question is marked as one, so that prints alone say which reply was whose. */
const asked = x => isPlainObj(x) && x.role === 'user';
const sum = x => (asked(x) ? 'q:' : '') + hash(json(x));
const isAsked = p => typeof p === 'string' && p.slice(0, 2) === 'q:';
const replyTo = (list, i) => (i + 1 < list.length && !isAsked(list[i + 1]) ? printName(list[i + 1]) : '');
const named = x => isPlainObj(x) && (typeof x.id === 'string' || typeof x.id === 'number');
const nameOf = x => (named(x) ? 'id:' + x.id : sum(x));
const printName = p => (Array.isArray(p) ? p[0] : p), printSum = p => (Array.isArray(p) ? p[1] : p);
function prints(map) {
  const out = {};
  if (isPlainObj(map)) for (const k of Object.keys(map)) out[k] = Array.isArray(map[k]) ? map[k].map(x => (named(x) ? [nameOf(x), sum(x)] : sum(x))) : { v: sum(map[k]) };
  return out;
}
const grouped = (list, name) => { const m = new Map(); for (const x of list) { const k = name(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
/* Two maps' prints as one: everything in either (each item as many times as the one that has it most), or, for both,
   only what the two have in common. Where an item differs, a's stands. Questions alike are told by their replies, as in
   mergeList(), and a reply goes after its question. */
function joinPrints(a, b, both) {
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = own(a, k) ? a[k] : undefined, y = own(b, k) ? b[k] : undefined;
    if (Array.isArray(x) && Array.isArray(y)) out[k] = joinLists(x, y, both);
    else if (!both) out[k] = x === undefined ? y : x;
    else if (x !== undefined && y !== undefined && json(x) === json(y)) out[k] = x;
  }
  return out;
}
function joinLists(x, y, both) {
  const X = grouped(x.map((p, i) => i), i => printName(x[i])), Y = grouped(y.map((p, i) => i), i => printName(y[i])), at = new Map(), used = new Set();
  for (const [k, ys] of Y) {
    const xs = X.get(k) || [], tell = isAsked(k);
    const pair = (q, r) => { at.set(q, r); used.add(r); };
    if (!tell) ys.forEach((q, n) => { if (n < xs.length) pair(q, xs[n]); });
    else for (const loose of [false, true]) for (const q of ys) {
      if (at.has(q)) continue;
      const want = replyTo(y, q), r = xs.find(i => !used.has(i) && (loose ? !want || !replyTo(x, i) : !!want && replyTo(x, i) === want));
      if (r !== undefined) pair(q, r);
    }
  }
  if (both) return x.filter((p, i) => used.has(i));
  const cells = x.map(p => ({ p })), first = cells.slice(), of = [];
  y.forEach((p, i) => {
    if (at.has(i)) { of[i] = first[at.get(i)]; return; }
    of[i] = { p };
    const after = typeof p === 'string' && !isAsked(p) && isAsked(y[i - 1]) ? cells.indexOf(of[i - 1]) : -1;
    if (after < 0) cells.push(of[i]); else cells.splice(after + 1, 0, of[i]);
  });
  return cells.map(c => c.p);
}

/* One entry's list: what is stored, less what this window took out, with what it changed, and then what it added. An item
   both have is this window's own object, brought up to date when only the other window changed it. A note is known by its
   id, anything else by what it holds: but the same question asked in both windows is two questions, each with its reply,
   and a reply goes after the message it answers. was is the prints of the list both grew from.

   A MESSAGE THAT WENT THROUGH A COPY is the exception: another window may have had it from there and saved it, and it is one
   message in two places. shared has the prints of those, and a message is taken for the same only as many times as it was
   shared. Of several questions alike, the one with the same reply after it is the one meant (pairUp()). */
function mergeList(was, stored, mine, shared) {
  const names = new Map(), called = x => { if (!isPlainObj(x)) return nameOf(x); if (!names.has(x)) names.set(x, nameOf(x)); return names.get(x); };
  const places = (list, name) => grouped(list.map((x, i) => i), i => name(list[i]));
  const said = (list, i) => (i + 1 < list.length && isPlainObj(list[i + 1]) && list[i + 1].role && !asked(list[i + 1]) ? called(list[i + 1]) : '');
  const W = places(was, printName), T = places(stored, called), M = places(mine, called), through = grouped(shared || [], printName);
  const partner = new Map(), inBaseT = new Map(), inBaseM = new Map(), taken = new Set(), same = new Map(mine.map((x, i) => [x, i]));
  for (const [k, ts] of T) {
    const ms = M.get(k) || [], ws = W.get(k) || [], one = stored[ts[0]], message = isPlainObj(one) && !!one.role;
    if (!asked(one)) {
      /* An object in both lists is one this window already merged: itself. The rest go by their order. */
      const own = ts.filter(i => isPlainObj(stored[i]) && same.has(stored[i])), mineOwn = own.map(i => same.get(stored[i]));
      own.forEach((t, n) => { partner.set(t, mineOwn[n]); if (n < ws.length) { inBaseT.set(t, ws[n]); inBaseM.set(mineOwn[n], ws[n]); } });
      const restT = ts.filter(i => !own.includes(i)), restM = ms.filter(i => !mineOwn.includes(i)), from = own.length;
      const limit = message ? Math.max(ws.length, (through.get(k) || []).length) - from : Infinity;
      restT.forEach((t, n) => { if (n + from < ws.length) inBaseT.set(t, ws[n + from]); if (n < restM.length && n < limit) partner.set(t, restM[n]); });
      restM.forEach((m, n) => { if (n + from < ws.length) inBaseM.set(m, ws[n + from]); });
    } else pairUp(ts, ms, ws, (through.get(k) || []).length);
  }
  for (const [k, ms] of M) if (!T.has(k)) (W.get(k) || []).forEach((w, n) => { if (n < ms.length) inBaseM.set(ms[n], w); });
  /* The questions that read alike, each told by what was said after it: first those with the same reply, then in their order
     those where one side has no reply yet. Two with different replies are never one question. */
  function pairUp(ts, ms, ws, through) {
    const fT = i => said(stored, i), fM = i => said(mine, i), usedT = new Set(), usedM = new Set(), usedW = new Set();
    const pick = (from, used, f, want, loose) => from.find(i => !used.has(i) && (loose ? !want || !f(i) || f(i) === want : !!want && f(i) === want));
    const join = (t, m) => { partner.set(t, m); usedT.add(t); usedM.add(m); };
    for (const t of ts) if (same.has(stored[t])) {
      const m = same.get(stored[t]), w = [false, true].map(l => pick(ws, usedW, i => replyTo(was, i), fM(m), l)).find(x => x !== undefined);
      join(t, m);
      if (w !== undefined) { usedW.add(w); inBaseT.set(t, w); inBaseM.set(m, w); }
    }
    for (const loose of [false, true]) for (const w of ws) {
      if (usedW.has(w)) continue;
      const want = replyTo(was, w), t = pick(ts, usedT, fT, want, loose), m = pick(ms, usedM, fM, t !== undefined && fT(t) || want, loose);
      if (!loose && (t === undefined || m === undefined) || t === undefined && m === undefined) continue;
      usedW.add(w);
      if (t !== undefined && m !== undefined) { inBaseT.set(t, w); inBaseM.set(m, w); join(t, m); }
      /* One side only: gone from the other, unless what the other has is this question with another reply. */
      else if (t !== undefined) { if (!ms.some(i => !usedM.has(i))) inBaseT.set(t, w); usedT.add(t); }
      else { inBaseM.set(m, w); usedM.add(m); }
    }
    let left = Math.max(0, through - ws.length);
    for (const loose of [false, true]) for (const t of ts) {
      if (!left || usedT.has(t)) continue;
      const m = pick(ms, usedM, fM, fT(t), loose);
      if (m !== undefined) { join(t, m); left--; }
    }
  }
  const out = [];
  stored.forEach((x, t) => {
    const at = partner.get(t), b = inBaseT.has(t) ? was[inBaseT.get(t)] : undefined;
    if (at === undefined) { if (b === undefined) out.push(x); return; }            // theirs to add, or ours to have removed
    const m = mine[at];
    taken.add(at);
    if (x !== m && b !== undefined && isPlainObj(m) && isPlainObj(x) && sum(m) === printSum(b) && sum(x) !== printSum(b)) {
      for (const f of Object.keys(m)) if (!own(x, f)) delete m[f];
      Object.assign(m, x);
    }
    out.push(m);
  });
  mine.forEach((x, i) => {
    if (taken.has(i)) return;
    if (inBaseM.has(i) && printSum(was[inBaseM.get(i)]) === sum(x)) return;        // removed there; else added here, or changed here
    const after = isPlainObj(x) && x.role && x.role !== 'user' ? out.indexOf(mine[i - 1]) : -1;
    if (after < 0) out.push(x); else out.splice(after + 1, 0, x);
  });
  return out;
}
/* The whole map, by the same rule for each entry. was and shared are prints. */
function mergeMaps(was, stored, mine, shared) {
  const out = {};
  for (const k of new Set([...Object.keys(stored), ...Object.keys(mine)])) {
    const b = own(was, k) ? was[k] : undefined, t = own(stored, k) ? stored[k] : undefined, m = own(mine, k) ? mine[k] : undefined;
    let v;
    const list = x => (x === undefined ? [] : x);                                  // a list that is gone is one with nothing in it
    const asWas = x => (x === undefined ? b === undefined : !!b && json(b) === json(prints({ x }).x));
    if (Array.isArray(list(t)) && Array.isArray(list(m))) {
      v = mergeList(Array.isArray(b) ? b : [], list(t), list(m), shared && own(shared, k) && Array.isArray(shared[k]) ? shared[k] : []);
      if (!v.length && (m === undefined || (t === undefined && b !== undefined))) v = undefined;
    }
    else if (asWas(m)) v = t;                                                      // not touched here: as stored, or gone
    else if (m === undefined && !asWas(t)) v = t;                                  // deleted here, changed there: kept
    else v = m;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/* ── this window's side of the copy ── */
const isOurs = (key, raw) => raw !== null && mark[key] === hash(raw);
function takeUpCopy(key, map) {
  const raw = map === undefined ? null : lsRaw(key);
  if (raw === null) { delete mark[key]; delete had[key]; delete taken[key]; return; }
  mark[key] = hash(raw); had[key] = taken[key] = prints(map);
}
/* What this window has of the database for the map it is saving: a restore's, where that is the map. */
function seenOf(key, map) {
  const r = restored[key];
  if (r && r.map === map) return r.was && prints(r.was);
  return own(base, key) ? prints(openSnap(base[key])) : null;
}
/* What may be in the database because it went through a copy: what this window took from one; and what it put in one, once
   that copy is gone or another window has written it. While it stands as this window left it, nobody has. */
const sharedOf = key => (key !== 'accsap12.chat' ? null : isOurs(key, lsRaw(key)) ? taken[key] : had[key] && joinPrints(had[key], taken[key] || {})) || null;

/* The page's own map made to hold `next`, in place, lists included: a sticky note being typed in, a reply still arriving
   and the pen's undo each hold on to the object they opened. */
function takeInto(map, next) {
  for (const k of Object.keys(map)) if (!own(next, k)) delete map[k];
  for (const k of Object.keys(next)) {
    if (Array.isArray(map[k]) && Array.isArray(next[k])) {
      const list = next[k].slice(); map[k].length = 0; for (const x of list) map[k].push(x);
    } else map[k] = next[k];
  }
}
function putMap(d, key, map) {
  if (!isPlainObj(map)) return idbPut(d, key, map);
  return mapWrite(d, (kv, tx) => {
    const expect = issued[key] || 0, next = newRev(), sent = snapshot(key, map), ask = kv.get(REV + key);
    kv.put(map, key); kv.put(next, REV + key);
    issued[key] = next;
    ask.onsuccess = () => { if ((ask.result || 0) !== expect) { tx.stale = true; tx.abort(); } };
    return () => { base[key] = sent; };
  }).then(r => (r !== 'stale' ? r : mem[key] === map ? joinMap(d, key, map) : true));   // replaced meanwhile: nothing to join
}
/* A migration's write and a restore's: the value as it is, put together with nothing, and the revision moved so that an
   open window sees it. A restore says so of the value it is about to save: replacing(value) gives it back, marked, for
   one save. Its undo is an ordinary save: over a restore that landed it is written as it is, and beside one that did not
   it keeps what another window had saved. */
const marked = new WeakSet();
function replacing(value) { if (value && typeof value === 'object') marked.add(value); return value; }
function replaceMap(d, key, value) {
  return mapWrite(d, kv => {
    const next = newRev(), sent = snapshot(key, value);
    kv.put(value, key); kv.put(next, REV + key);
    issued[key] = next;
    return () => { base[key] = sent; };
  });
}
function joinMap(d, key, map) {
  return mapWrite(d, (kv, tx) => {
    let joined, mine;
    const next = newRev(), held = kv.get(key);
    held.onsuccess = () => {
      try {
        mine = snapshot(key, map);
        /* No map at all where this window knew of one: the database was emptied underneath, which is not every entry deleted. */
        joined = held.result === undefined ? map : mergeMaps(seenOf(key, map) || prints(openSnap(base[key])), isPlainObj(held.result) ? held.result : {}, map, sharedOf(key));
        kv.put(joined, key); kv.put(next, REV + key);
      } catch (_) { tx.abort(); }
    };
    return () => {
      issued[key] = next; base[key] = snapshot(key, joined);
      takeInto(map, mergeMaps(prints(openSnap(mine)), joined, map));                        // with whatever was added meanwhile
    };
  });
}
/* One bounded readwrite transaction (as idbPut): work(kv, tx) queues its requests and returns what to do once they have
   landed. → true, false when the database did not take it, or 'stale' when work aborted it for that. */
function mapWrite(d, work) {
  return new Promise(resolve => {
    let tx, landed, timer = null, settled = false;
    const done = r => { if (settled) return; settled = true; if (timer !== null) { clearTimeout(timer); timer = null; } resolve(r); };
    const undone = ev => { if (!tx.stale) failedOn(d, tx, ev); done(tx.stale ? 'stale' : false); };
    try { tx = d.transaction(STORE, 'readwrite'); } catch (_) { return resolve(false); }
    /* A timeout tells the caller the write failed, and the caller falls back.
       If the transaction still completes, landed() must not run: the caller
       has already been told it did not. */
    tx.oncomplete = () => { if (settled) return; try { landed(); } catch (_) {} done(true); };
    tx.onerror = tx.onabort = undone;
    try { landed = work(tx.objectStore(STORE), tx); } catch (_) { try { tx.abort(); } catch (__) {} return done(false); }
    timer = setTimeout(() => { timer = null; try { tx.abort(); } catch (_) {} done(false); }, WRITE_TIMEOUT_MS);
  });
}

/* localStorage, read and written exactly the way the app always did — this is
   both the pre-migration source and the fallback when there is no database. */
/* The stored TEXT, not the parsed value: mirror() compares against what it
   last copied, and comparing strings avoids re-serialising the blob on every
   check. */
function lsRaw(key) {
  try { return device().getItem(key); } catch (_) { return null; }
}
function lsGet(key) {
  try { const raw = device().getItem(key); return raw == null ? undefined : JSON.parse(raw); }
  catch (_) { return undefined; }
}
function lsSet(key, value) {
  try { device().setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
}

/* ── the mirror ─────────────────────────────────────────────────────────────

   WHAT EACH MIRRORED KEY HELD WHEN THIS FILE WAS EVALUATED, captured before
   any application code has had a chance to run. This is the most important
   line in the mirror and it is not an optimisation.

   Without it the restore pass would read localStorage when the database
   answers, a hundred milliseconds later — by which time the app has booted on
   an empty store and may already have called save(), which writes a COMPLETE
   blob of empty defaults. The pass would find a value, conclude localStorage
   was authoritative, and copy that empty blob over the only surviving copy.
   The backup would be destroyed by the very boot it exists to rescue, and the
   failure would look exactly like success.

   Reading at load time removes the window instead of narrowing it: `absent`
   here means absent before the app existed, which is the only question the
   restore pass actually wants answered. */
const atLoad = Object.create(null);
for (const key of MIRRORED) atLoad[key] = lsGet(key);

/* Nothing is copied until the restore pass has decided what to do — the same
   hazard from the other side. An app booting on an evicted store calls save()
   long before ready() resolves, and an unarmed mirror is what stops that save
   from overwriting the copy it is about to be rescued by. */
let mirrorArmed = false;
let restoring = false;
let mirrorBusy = Object.create(null);
let mirrorAgain = Object.create(null);
/* The exact text last copied, so an unchanged blob costs nothing. Cleared on a
   failed write, never set from a value that was not stored. */
let mirrorLast = Object.create(null);

/* Called by the app straight after it writes localStorage. Never awaited: the
   caller's write has already succeeded synchronously and the copy is allowed
   to land late.

   COALESCED, NOT DEBOUNCED. save() can fire several times in a second, and a
   trailing timer would make the last write of a session the one most likely to
   be dropped — which is the write most worth keeping. A write already in
   flight sets a flag instead, and exactly one more follows it with whatever
   localStorage holds by then. */
function mirror(key) {
  if (restoring || !mirrorArmed || MIRRORED.indexOf(key) < 0) return false;
  if (mirrorBusy[key]) { mirrorAgain[key] = 1; return true; }
  const raw = lsRaw(key);
  if (raw == null) return false;                    // nothing to copy
  /* CHEAP TO CALL, so the caller does not have to know when the value changed.
     The alternative was hooking save() itself, which the patch chain that built
     the app at the time could not allow (save()'s last line was one of its
     exact-match anchors; the chain was retired in c57a593). A caller that mirrors
     on a timer and on page-hide is worth more than one that is exactly timely,
     and this is what makes that caller free: an unchanged blob costs one
     string comparison and no transaction. */
  if (raw === mirrorLast[key]) return false;
  const value = lsGet(key);
  if (value === undefined) return false;
  mirrorBusy[key] = 1;
  mirrorLast[key] = raw;
  open().then(d => (d ? onLive(d, c => idbPut(c, MIRROR_PREFIX + key, value)) : false))
    .catch(() => false)
    .then(wrote => {
      /* A refused write must not be remembered as copied, or the skip above
         would make the failure permanent for the rest of the session. */
      if (!wrote) delete mirrorLast[key];
      delete mirrorBusy[key];
      if (mirrorAgain[key]) { delete mirrorAgain[key]; mirror(key); }
    });
  return true;
}

/* Refresh the copy, or put it back. Runs once per session, inside ready().

   Three cases, exhaustive, none of them a judgement call:
     · localStorage held something at load    → it is authoritative; refresh
                                                the copy from what it holds now
     · it did not, and there is no copy       → a first run; nothing to do
     · it did not, and there is a copy        → restore it

   THE ONE THING THIS CAN COST is a question answered in the window between an
   evicted boot and this pass: written to the empty store, then overwritten by
   the restore. That is a few seconds of work against however many months the
   copy holds, and it is the right way round. Said out loud rather than left
   for someone to discover. */
async function remirror(d) {
  const restored = [];
  for (const key of MIRRORED) {
    if (atLoad[key] !== undefined) {
      const now = lsGet(key);
      await idbPut(d, MIRROR_PREFIX + key, now === undefined ? atLoad[key] : now);
      continue;
    }
    const kept = await idbGet(d, MIRROR_PREFIX + key);
    if (kept === undefined) continue;
    restoring = true;
    if (!lsSet(key, kept)) { restoring = restored.length > 0; continue; } // quota: leave the copy be
    restored.push(key);
  }
  restoring = restored.length > 0;
  return restored;
}

/* Copy → verify → delete. Never delete → copy, and never delete without
   reading back what was written: a quota failure inside IndexedDB is silent
   from here, and deleting on the strength of a write that did not land is how
   you lose a year of annotations in one line. */
async function migrate(d) {
  const moved = [];
  for (const key of MANAGED) {
    if (key === LOG ? await migrateLog(d) : await migrateMap(d, key)) moved.push(key);
  }
  return moved;
}
async function migrateLog(d) {
  const key = LOG, text = lsRaw(key), local = lsGet(key), stamped = fellBack().includes(key);
  if (local === undefined) return false;               // nothing here to move
  /* Another window may have fallen back, or gone on, while this one waited: then the copy is not the one that was moved. */
  const drop = () => {
    if (lsRaw(key) !== text || fellBack().includes(key) !== stamped) return false;
    try { device().removeItem(key); if (stamped) device().removeItem(LOG_BASE); } catch (_) {}
    clearFellBack(key);
    return true;
  };
  const read = await idbRead(d, key);
  if (read.failed) return false;                       // unknown, so not written over; next launch tries again
  /* An offline fallback is folded back only when its snapshot is the database's still (foldOffline()); otherwise both
     copies are kept, and it is never replayed over a restore. */
  if (read.clock.revision && stamped) {
    const base = lsGet(LOG_BASE);
    const applied = base && base.id && (await idbGet(d, LOG_FOLDS) || []).indexOf(base.id) > -1;
    const fold = applied ? { rows: null } : foldOffline(read.value, local, read.clock, base);
    if (!fold) return false;
    if (fold.rows && !(await putLog(d, fold.rows, fold.cap, read.clock, undefined, base.id))) return false;
    if (!drop()) return false;
    fallbackLog = null;          // the copy is gone: a later fallback this session starts from nothing, not from it
    return true;
  }
  /* Both copies and no stamp: an earlier migration wrote the database and was interrupted before it cleared
     localStorage. The two are identical; finish the job. */
  if (read.value !== undefined && !stamped) { drop(); return false; }
  if (!(await putLog(d, read.value === undefined ? local : merge(key, read.value, local), 0, read.clock))) return false;  // try again next launch
  return (await idbGet(d, key)) !== undefined && drop();
}
/* ONE TRANSACTION READS WHAT IS STORED AND WRITES WHAT THE TWO MAKE. It was a read, and then a write of what had been read:
   a save another window landed between them was acknowledged, and written over.

   THE COPY AND ITS STAMPS ARE READ TOGETHER, KEY BY KEY, and looked at again before the copy is removed. The stamps were read
   once for every key, so a window that fell back while an earlier key was being moved left a copy that seemed to have no
   stamp, and it was removed as litter. A copy that has changed is moved again, as many times as is reasonable, and then left. */
async function migrateMap(d, key) {
  for (let tries = 0; tries < 3; tries++) {
    const text = lsRaw(key), copy = lsGet(key);
    if (copy === undefined) return false;              // nothing here to move
    const stamped = fellBack().includes(key), whole = wholeCopies().includes(key), record = recordOf(copyRecords(), key);
    let litter = false;
    const wrote = await mapWrite(d, (kv, tx) => {
      const held = kv.get(key);
      held.onsuccess = () => {
        /* Both copies and no stamp: an earlier migration wrote the database and was interrupted before it cleared
           localStorage. The two are identical; finish the job. */
        if (held.result !== undefined && !stamped) { litter = true; return; }
        try { kv.put(withCopy(key, held.result, copy, record, whole), key); kv.put(newRev(), REV + key); } catch (_) { tx.abort(); }
      };
      return () => {};
    });
    if (!wrote) return false;                          // try again next launch
    if (!litter && (await idbGet(d, key)) === undefined) return false;      // wrote nothing; leave the original
    if (lsRaw(key) === text && fellBack().includes(key) === stamped) {
      try { device().removeItem(key); } catch (_) {}
      clearFellBack(key);
      return !litter;
    }
    if (!litter) landedFromCopy(key, prints(copy));
  }
  return false;
}
/* What was in a copy another window has since written is in the database now, and that copy's record says so. */
function landedFromCopy(key, seen) {
  if (lsRaw(key) === null || fellBack().indexOf(key) < 0) return;
  const record = recordOf(copyRecords(), key);
  if (record) writeRecord(key, joinPrints(record, seen));
}

let readyPromise = null;
function ready() {
  if (readyPromise) return readyPromise;
  readyPromise = open().then(async d => {
    if (!d) {                       // no database: localStorage, as before
      hydrated = true;
      takeUp();
      /* mirrorArmed stays false. With no database there is nowhere to keep a
         copy, and arming would turn every save() into a promise chain that
         resolves to nothing. health() reports this rather than leaving the app
         to look protected when it is not. */
      return { available: false, migrated: [], restored: [] };
    }
    const migrated = await migrate(d);
    /* A stamped local copy still here is one migrate() could not write. It is
       newer than the database, so the session loads it the way the next
       migration would (whole, or folded in) instead of the older database
       value alone. Then whatever this session writes holds everything, which
       is what makes its own fallback copies whole and lets the copy be
       retired once a write lands (see landed()). */
    /* EVERY KEY IS READ BEFORE ANY IS MERGED, and from the first merge to the page taking its stores up (takeUp()) nothing
       is awaited. A write made while a later key was still being read used to land on a key already merged: it put the
       page's partial copy in place of the merged value, and the flush below wrote that over the database. One stroke, or
       one note, in that moment replaced all of them. */
    const reads = Object.create(null);
    for (const key of MANAGED) reads[key] = await idbRead(d, key);
    const stamped = fellBack(), whole = wholeCopies(), records = copyRecords();        // after the waiting: another window may have fallen back
    for (const key of MANAGED) {
      const read = reads[key];
      if (read.failed) { unread[key] = 1; continue; }
      if (key === LOG) {
        logClock = read.clock;
        logAnchor = lastOf(read.value); anchorKnown = true;
        if (stamped.includes(key) && logClock.revision && lsRaw(key) !== null) {
          // A separate offline copy is recoverable even after choosing the
          // current database. Do not remove it or merge it on a later write.
          if (!root.confirm || !root.confirm('Open the saved review log? A separate offline copy exists. Cancel to view and export the offline copy first. Both copies will be kept.')) {
            deferLog();
            continue;
          }
          mem[key] = key in dirty ? besideOffline(read.value, mem[key]) : read.value;
          continue;
        }
      }
      if (KEYED_MAPS.indexOf(key) > -1) { issued[key] = read.rev; base[key] = snapshot(key, read.value); }
      let stored = read.value;
      const left = stamped.indexOf(key) > -1 ? lsGet(key) : undefined;
      if (KEYED_MAPS.indexOf(key) > -1) takeUpCopy(key, left);
      if (left !== undefined) {
        stored = withCopy(key, stored, left, recordOf(records, key), whole.indexOf(key) > -1);
        fellThisSession[key] = 1;
      }
      if (stored === undefined) continue;
      mem[key] = (key in dirty) ? merge(key, stored, mem[key]) : stored;
    }
    hydrated = true;
    takeUp();
    /* Anything written during hydration is now flushed against the merged
       value rather than the one it was written against. */
    const pending = Object.keys(dirty);
    const pendingLogCap = dirtyLogCap || 0;
    dirty = Object.create(null); dirtyLogCap = undefined;
    /* A refused flush falls back like any refused write: these are the
       writes made before hydration, and they were the ones lost silently. */
    for (const key of pending) {
      if (!(await landed(d, key, key === LOG ? pendingLogCap : 0))) {
        if (key === LOG) deferLog();
        else if (onFail) { try { onFail(key); } catch (_) {} }
      }
    }
    /* LAST, and only armed when nothing is waiting on a reload into restored
       progress. Everything above is about the four keys the database owns;
       this is about the one it only keeps a copy of, and the copy must not be
       writable until a boot on the restored state has read it. */
    const restored = await remirror(d);
    if (!restored.length) mirrorArmed = true;
    return { available: true, migrated, restored };
  }).catch(() => {
    hydrated = true; usable = false;
    takeUp();
    return { available: false, migrated: [], restored: [] };
  });
  return readyPromise;
}

/* THE PAGE TAKES ITS STORES UP AS THEY HYDRATE, not when ready() settles. ready() still has writes to finish after the
   stores have hydrated, and until the page has them its own copies are partial: a note, a chat or a stroke saved in
   between was a write after hydration, so it was not merged, and the partial copy replaced everything stored. Called once,
   in the same turn that sets hydrated, so no write can come between. */
let onHydrated = null;
function onHydrate(fn) { onHydrated = fn; if (hydrated) takeUp(); }
function takeUp() {
  const fn = onHydrated; onHydrated = null;
  if (fn) { try { fn(); } catch (_) {} }
}

/* The log when the reader opens the database's beside an offline copy that is kept. Before hydration the page read that
   copy as its log, so what it wrote then is the copy's rows and the session's. Only the session's go after the
   database's: the prompt said the copy is kept and not opened, and its rows would come back with the copy later. */
function besideOffline(stored, written) {
  const base = Array.isArray(stored) ? stored : [], rows = Array.isArray(written) ? written : [];
  const copy = lsGet(LOG), kept = new Set((Array.isArray(copy) ? copy : []).map(r => JSON.stringify(r)));
  const all = base.concat(rows.filter(r => !kept.has(JSON.stringify(r))));
  return dirtyLogCap && all.length > dirtyLogCap ? all.slice(all.length - dirtyLogCap) : all;
}

/* Synchronous, always. Before hydration this answers from localStorage, which
   is where the data still is on a first run; after it, from the mirror. */
function get(key, fallback) {
  /* null falls back as well as undefined, because the loadJSON this replaces
     was `JSON.parse(...) || d` — a stored null returned the default there, and
     a store that quietly changed that would change behaviour nobody asked to
     change. */
  if (key === REFS && refStore()) return refStore().get();
  if (MANAGED.indexOf(key) < 0) {
    const v = lsGet(key);
    return v == null ? fallback : v;
  }
  if (key in mem && mem[key] != null) return mem[key];
  const v = lsGet(key);
  /* With no database this is the copy, and what is read is what the page goes on from: taken up, and kept as the page's own.
     Read again at every call, it brought in what another window had written since, with nothing to say so. */
  if (usable === false && v != null && KEYED_MAPS.indexOf(key) > -1) { takeUpCopy(key, v); mem[key] = v; }
  return v == null ? fallback : v;
}

/* Returns false when the value could not be persisted at all, so the caller
   can say so — the old saveJSON contract, kept. A queued IndexedDB write has
   not landed yet and is still reported as true, because get() is synchronous
   and the app is built on that; what changed is what happens when the queued
   write FAILS.

   IT USED TO BE DISCARDED. idbPut resolves false on a transaction that aborts
   — quota, a database closed underneath us, a version change — and the result
   was thrown away. The value stayed correct in memory for the rest of the
   session and was simply not there on the next launch. The comment here
   defended that by saying it was "the same promise localStorage made", which
   was wrong in the way that mattered: lsSet is synchronous and returns false
   when it fails, so a caller told `true` by localStorage had its bytes
   written. A queued IndexedDB write reported as true might never be written
   at all.

   So a failed write now falls back to localStorage and stamps the key, which
   both keeps the data and tells the next migrate() which copy is newer. */
const pendingWrites = new Set();
let onFail = null;
function onFailure(fn) { onFail = typeof fn === 'function' ? fn : null; }

function set(key, value) {
  const logCap = key === LOG && root.ReviewLog ? root.ReviewLog.savingCap(value) : 0;
  if (key === REFS && refStore()) return refStore().set(value, { replace: !!value && typeof value === 'object' && marked.delete(value) });
  if (MANAGED.indexOf(key) < 0) return lsSet(key, value);
  const whole = isPlainObj(value) && marked.delete(value);
  const before = whole ? lsRaw(key) : null;             // the copy a restore stands in for
  if (key === LOG && logBlocked) return deferLog();
  mem[key] = value;
  if (usable === false) return lsFallback(key, value, whole);  // no database: as before
  if (!hydrated) {
    dirty[key] = 1;
    /* The log keeps whether every save before hydration was an append (savingCap), for the flush in ready(): written
       there as a replacement, it bumps the generation and every other open window's next save is refused. One
       replacement among them (a restore, an undo) makes the flush a replacement. */
    if (key === LOG) dirtyLogCap = (logCap && dirtyLogCap !== 0) ? logCap : 0;
  }
  const write = open().then(d => {
    if (!d) return lsFallback(key, value, whole);
    if (!hydrated) return true;          // ready() will flush it against the merge
    return landed(d, key, logCap, value, whole, before);
  }).catch(() => key === LOG ? logFallback(mem[key], logCap) : lsFallback(key, mem[key], whole)).then(ok => {
    if (!ok && key === LOG) return deferLog();
    if (!ok && onFail) { try { onFail(key); } catch (_) {} }
    return ok;
  });
  pendingWrites.add(write);
  write.then(() => pendingWrites.delete(write));
  return true;
}

/* An import already awaited ready(). Its success message must wait for
   the managed writes queued by that import to reach durable storage. */
async function flush() {
  const outcomes = await Promise.all([...pendingWrites, refStore() ? refStore().flush() : true]);
  return outcomes.every(Boolean);
}

/* Write the current value; fall back if the database refuses it. When it
   lands, a local copy this session fell back to earlier is now older than the
   database and is retired: left in place, the next launch would take it (whole,
   see WHOLE_KEY) over everything written after it. Only this session's own
   copy — a stamped copy left from before, that migrate() could not move, holds
   entries this session never loaded, and stays for the next launch to try. */
const fellThisSession = Object.create(null);
/* Keys whose stored value ready() could not read. The session never saw the
   database's entries, so what it writes is not the whole of the key: it goes
   to localStorage, stamped and NOT whole, and the next launch folds it into the
   database's copy (migrate(), merge()) instead of putting it over the top. An
   entry deleted in such a session can come back; none written before it is lost. */
const unread = Object.create(null);
function landed(d, key, logCap, rows, whole, before) {
  // A stale snapshot must never become a stamped localStorage replacement
  // on the next launch. Keep it available in this tab for emergency export.
  if (key === LOG) {
    if (logBlocked) return false;
    if (unread[key]) return logFallback(rows || mem[key], logCap);
    const why = {};
    return onLive(d, c => putLog(c,rows || mem[key],logCap,undefined,why).then(ok => ok || (why.conflict ? null : false))).then(ok => {
      if (!ok) return why.conflict ? false : logFallback(rows || mem[key], logCap);
      /* Landed: a copy this session fell back to is now in the database, and left in place the next launch would add
         its rows a second time. */
      if (fellThisSession[key]) {
        try { device().removeItem(key); device().removeItem(LOG_BASE); } catch (_) {}
        clearFellBack(key); fallbackLog = null;
        delete fellThisSession[key];
      }
      return true;
    });
  }
  if (unread[key]) return lsFallback(key, mem[key], whole);
  const copy = lsRaw(key);
  return onLive(d, c => (whole ? replaceMap(c, key, rows) : putMap(c, key, mem[key]))).then(async stored => {
    if (!stored) {
      if (!whole) return lsFallback(key, mem[key]);
      /* What the restore replaces is the database as it stands now, not as this window last saw it. */
      const now = await idbRead(db || d, key);
      restored[key] = { map: rows, was: now.failed ? null : isPlainObj(now.value) ? now.value : {} };
      return lsFallback(key, mem[key], true);
    }
    delete restored[key];
    retireCopy(key, whole, whole ? before : copy);
    return true;
  });
}
/* A save landed: what becomes of the copy. was is the copy as it stood when the save was made.
     · a restore stands in for it, whoever wrote it, so it goes. One written since has work in it made since: what was
       there before the restore is taken out of it, and the rest kept.
     · an ordinary save makes this window's own copy stale. Another window's stays for the next launch, and what this
       window had given it is in the database now. */
function retireCopy(key, whole, was) {
  const now = lsRaw(key), stamped = fellBack().indexOf(key) > -1;
  if (now !== null && stamped && now === was && (whole || isOurs(key, now))) {
    try { device().removeItem(key); } catch (_) {}
    clearFellBack(key);
    takeUpCopy(key, undefined);
    delete fellThisSession[key];
  } else if (now !== null && stamped && whole && was !== null && !isOurs(key, now)) {
    let old = null;
    try { old = JSON.parse(was); } catch (_) {}
    if (isPlainObj(old)) { mark[key] = hash(was); had[key] = prints(old); lsFallback(key, mem[key]); }
  } else if (now === null) takeUpCopy(key, undefined);
  else if (stamped && !isOurs(key, now) && had[key]) landedFromCopy(key, had[key]);
}

/* THE LOG'S FALLBACK: lsFallback(), and the snapshot it grew from (LOG_BASE). The snapshot is known only once the
   session has read the database's log; a session that never read it records none, and its copy is kept for the page to
   ask about rather than folded. The first fallback of a session sets it: later rows grow from the same snapshot. */
function logFallback(rows, cap) {
  if (!fellThisSession[LOG]) {
    /* A copy kept from an earlier session, which this one could not fold and the page has kept for export ("Both copies
       will be kept"), is not this session's to overwrite: the rows only it holds would be in neither place. The log is
       blocked instead, as it was before it had a fallback. */
    if (fellBack().indexOf(LOG) > -1 && lsRaw(LOG) !== null) return deferLog();
    try {
      if (hydrated && !unread[LOG] && logClock.revision) {
        device().setItem(LOG_BASE, JSON.stringify({ generation: logClock.generation, revision: logClock.revision,
          length: logClock.length, cap: cap || 0, id: Date.now().toString(36) + Math.random().toString(36).slice(2) }));
      } else device().removeItem(LOG_BASE);
    } catch (_) {}
  }
  return lsFallback(LOG, rows);
}

/* Whether an offline copy can be folded into the database's log, and how. Only when the database is still at the
   snapshot the copy grew from (same generation, the same rows up to its length): then the copy's rows after that
   snapshot are new, and go after whatever the database has gained since, trimmed to the cap from the front as append()
   trims. Returns null when that cannot be shown, {rows:null} when the copy added nothing, else {rows, cap}. */
function foldOffline(stored, local, clock, base) {
  /* A copy written by a replacement (a restore, an undo: no cap) is not rows to append: folding it would merge a restore
     into other windows' history. It goes to the page, as before. */
  if (!base || !base.cap || !Array.isArray(stored) || !Array.isArray(local) || !Number.isSafeInteger(base.length) ||
      base.length < 0 || base.generation !== clock.generation || stored.length < base.length || local.length < base.length) return null;
  const str = x => { try { return JSON.stringify(x); } catch (_) { return String(x); } };
  for (let i = 0; i < base.length; i++) if (str(stored[i]) !== str(local[i])) return null;
  if (local.length === base.length) return { rows: null };
  const cap = base.cap;
  let rows = stored.concat(local.slice(base.length));
  if (rows.length > cap) rows = rows.slice(rows.length - cap);
  return { rows, cap };
}

/* localStorage as the fallback rather than as the store: the same write, plus
   the stamp that stops migrate() from preferring a stale database copy over
   it. Unstamped on success is not an option — an unstamped local copy is
   exactly what migrate() is entitled to delete. */
function lsFallback(key, value, replace) {
  if (KEYED_MAPS.indexOf(key) > -1 && isPlainObj(value)) return mapFallback(key, value, replace);
  const prevRaw = lsRaw(key);
  if (key === LOG && prevRaw !== fallbackLog) return deferLog();
  const prevFell = fellBack(), prevWhole = wholeCopies();
  const whole = unread[key] ? false : usable === true ? hydrated : wholeAtLoad[key];
  if (!markFellBack(key, whole)) return false;
  if (!lsSet(key, value)) {
    writeList(FALLBACK_KEY, prevFell);
    writeList(WHOLE_KEY, prevWhole);
    return false;
  }
  if (fellBack().indexOf(key) < 0) {
    try {
      if (prevRaw === null) device().removeItem(key);
      else device().setItem(key, prevRaw);
    } catch (_) {}
    return false;
  }
  if (key === LOG) fallbackLog = JSON.stringify(value);
  fellThisSession[key] = 1;
  return true;
}

const parsed = raw => { try { return raw === null ? undefined : JSON.parse(raw); } catch (_) { return undefined; } };
/* The same for a map, which another window may have in the same copy. localStorage has no transaction: the copy is read,
   joined and written in one turn, and read again just before it is written, so that one written meanwhile is joined too.
   What is left is the moment between that read and the write. A copy that changes every time it is looked at is left alone,
   and the save is said to have failed: the page still has it, and what it would have written over is another window's. */
const COPY_TRIES = 8;
function mapFallback(key, value, replace) {
  if (replace && !(restored[key] && restored[key].map === value)) restored[key] = { map: value, was: null };
  const fell = fellBack().includes(key), wasWhole = wholeCopies().includes(key), prevRecord = copyRecords()[key], prevRaw = lsRaw(key);
  /* A save that failed is undone for its own key, and only while the copy is the one it found: put back as they were at the
     start, the lists lost what another window had stamped since, and its copy then read as litter. */
  const back = () => {
    if (lsRaw(key) !== prevRaw) return disown();
    writeRecord(key, prevRecord);
    for (const [name, had] of [[FALLBACK_KEY, fell], [WHOLE_KEY, wasWhole]]) {
      const now = readList(name).filter(k => k !== key);
      writeList(name, had ? now.concat(key) : now);
    }
    return false;
  };
  /* THIS WINDOW'S RECORD BESIDE ANOTHER'S COPY would say that what the copy lacks was deleted there, when its window may never
     have seen it. So where the copy changed after the record was written, the record is taken away: it is not known what that
     window had seen, and its copy is folded, which deletes nothing. A record that is not this one's is theirs, and stays. */
  let wrote = null;
  const disown = () => {
    if (wrote !== null && json(copyRecords()[key]) === wrote) {
      writeRecord(key, null);
      writeList(WHOLE_KEY, wholeCopies().filter(k => k !== key));
    }
    wrote = null;
    return false;
  };
  const isRestore = !!restored[key] && restored[key].map === value, seen = unread[key] && !isRestore ? null : seenOf(key, value);
  for (let tries = 0; ; tries++) {
    const raw = lsRaw(key), theirs = parsed(raw), record = raw === null ? null : recordOf(copyRecords(), key);
    let kept = value, say = seen, whole = isRestore || (unread[key] ? false : usable === true ? hydrated : wholeAtLoad[key]);
    if (raw !== null && !replace && !isOurs(key, raw) && isPlainObj(theirs)) {
      /* Both grew from this window's copy, and from what each had seen of the database that the other had too. A whole
         copy with no record is a restore's, or an older build's: what it lacks of the database is gone from it. */
      const wholeTheirs = wholeCopies().indexOf(key) > -1, common = record && seen ? joinPrints(record, seen, true) : !record && wholeTheirs && seen ? seen : {};
      kept = mergeMaps(joinPrints(had[key] || {}, common), theirs, value);
      say = record && seen ? joinPrints(seen, record) : seen || record;
      whole = whole && wholeTheirs;
    } else if (!replace && raw !== null) say = record && seen ? joinPrints(seen, record) : seen || record;
    else if (!replace && seen && had[key]) say = joinPrints(seen, had[key]);       // this window's copy is gone: a launch took it to the database, or a restore replaced it
    const said = writeRecord(key, say);
    wrote = said && say ? json(say) : null;
    if (!said) writeRecord(key, null);
    /* With no record the copy is folded, unless it is a restore: that is the whole of it, whatever it could not say. */
    if (!markFellBack(key, whole && (said || isRestore))) return back();
    if (lsRaw(key) !== raw) { disown(); if (tries < COPY_TRIES) continue; return false; }
    /* JSON itself, never json(): that answers "[object Object]" for a map with no text (a cycle, a toJSON that throws), and it
       was written over a good copy and called saved. What cannot be written leaves the copy as it was. */
    let text;
    try {
      text = JSON.stringify(kept);
      if (typeof text !== 'string') return back();
      device().setItem(key, text);
    } catch (_) { return back(); }
    if (fellBack().indexOf(key) < 0) {
      try {
        if (prevRaw === null) device().removeItem(key);
        else device().setItem(key, prevRaw);
      } catch (_) {}
      return back();
    }
    /* What another window has taken from this one's last copy is shared from then on, as what this one takes from its is. */
    const shared = [taken[key], kept === value ? null : prints(theirs), had[key] && !isOurs(key, raw) ? had[key] : null].filter(Boolean);
    if (shared.length) taken[key] = shared.reduce((a, b) => joinPrints(a, b));
    mark[key] = hash(text); had[key] = prints(kept);
    if (kept !== value) takeInto(value, kept);           // the page has what its copy has, as after joinMap()
    fellThisSession[key] = 1;
    return true;
  }
}

function available() { return usable === true; }
function isHydrated() { return hydrated; }
function isRestoring() { return restoring; }

/* Diagnostics, for the storage card and for tests. */
function bytes() {
  let n = 0;
  for (const k of MANAGED) { try { n += JSON.stringify(mem[k] == null ? '' : mem[k]).length; } catch (_) {} }
  return n;
}

/* OBSERVABLE, not just recovered. The storage card can say "four keys are on
   localStorage because the database refused them" instead of the app looking
   perfectly healthy while running on the fallback. Named as what it is: keys
   that FELL BACK, which is a fact about where the bytes are, not a diagnosis. */
function health() {
  return { usable: usable === true, hydrated, fellBack: fellBack(), mirroring: mirrorArmed };
}

/* readyOrNull(ms) was the page's storeReadyOrNull() (E1, part 7e): ready(), but resolving null after ms rather than waiting for
   a database that opened and then stopped answering. */
function readyOrNull(ms){
  const all=refStore()?Promise.all([ready(),refStore().ready()]).then(r=>r[0]):ready();
  return Promise.race([all,new Promise(r=>setTimeout(()=>r(null),ms))]);
}

/* What a session with no database starts from is the copy, as it stands before any application code has run. Last in the
   file, because it calls what the file defines. */
for (const key of KEYED_MAPS) takeUpCopy(key, lsGet(key));

root.Store = { logConflict, onLogConflict, onHydrate, ready, get, set, replacing, flush, available, isHydrated, isRestoring, onFailure, bytes, merge, health, mirror,
               MANAGED, MIRRORED, MIRROR_PREFIX, DB_NAME, STORE, readyOrNull };

})(typeof window !== 'undefined' ? window : this);
