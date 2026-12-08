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

const DB_NAME = 'accsap12.store';
const STORE = 'kv';
const VERSION = 1;

/* The four that move. Anything not named here keeps using localStorage
   exactly as before — this module is not a general storage layer and should
   not become one. */
const MANAGED = ['accsap12.ink', 'accsap12.notes', 'accsap12.chat', 'accsap12.log'];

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

function readList(name) {
  try {
    const raw = localStorage.getItem(name);
    const a = raw ? JSON.parse(raw) : [];
    return Array.isArray(a) ? a.filter(k => typeof k === 'string') : [];
  } catch (_) { return []; }
}
function fellBack() { return readList(FALLBACK_KEY); }
function wholeCopies() { return readList(WHOLE_KEY); }
function writeList(name, a) {
  try {
    if (a.length) localStorage.setItem(name, JSON.stringify(a));
    else localStorage.removeItem(name);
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
}

let mem = Object.create(null);      // key -> parsed value
let hydrated = false;
let dirty = Object.create(null);    // keys written before hydration finished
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
  if (opened) return opened;
  opened = new Promise(resolve => {
    let req, done = false;
    const settle = d => { if (done) return false; done = true; resolve(d); return true; };
    try { req = indexedDB.open(DB_NAME, VERSION); }
    catch (_) { return settle(null); }             // private mode, file://, disabled
    setTimeout(() => settle(null), OPEN_TIMEOUT_MS);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.onversionchange = () => { try { d.close(); } catch (_) {} if (db === d) { db = null; opened = null; } };
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
    };
    req.onsuccess = () => {
      const d = req.result;
      if (!settle(d)) { try { d.close(); } catch (_) {} return; }
      d.onversionchange = () => { try { d.close(); } catch (_) {} if (db === d) { db = null; opened = null; } };
    };
    req.onerror = () => settle(null);
    req.onblocked = () => settle(null);
  }).then(d => { db = d; usable = !!d; return d; });
  return opened;
}

function idbGet(d, key) {
  return new Promise(resolve => {
    let tx;
    try { tx = d.transaction(STORE, 'readonly'); } catch (_) { return resolve(undefined); }
    const r = tx.objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => resolve(undefined);
  });
}

function idbPut(d, key, value) {
  return new Promise(resolve => {
    let tx;
    try { tx = d.transaction(STORE, 'readwrite'); } catch (_) { return resolve(false); }
    try { tx.objectStore(STORE).put(value, key); } catch (_) { return resolve(false); }
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
    tx.onabort = () => resolve(false);
  });
}

/* localStorage, read and written exactly the way the app always did — this is
   both the pre-migration source and the fallback when there is no database. */
/* The stored TEXT, not the parsed value: mirror() compares against what it
   last copied, and comparing strings avoids re-serialising the blob on every
   check. */
function lsRaw(key) {
  try { return localStorage.getItem(key); } catch (_) { return null; }
}
function lsGet(key) {
  try { const raw = localStorage.getItem(key); return raw == null ? undefined : JSON.parse(raw); }
  catch (_) { return undefined; }
}
function lsSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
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
  open().then(d => (d ? idbPut(d, MIRROR_PREFIX + key, value) : false))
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
  const moved = [], stamped = fellBack(), whole = wholeCopies();
  for (const key of MANAGED) {
    const local = lsGet(key);
    if (local === undefined) continue;                 // nothing here to move
    const already = await idbGet(d, key);
    if (already !== undefined) {
      if (stamped.indexOf(key) < 0) {
        /* Both copies exist and nothing stamped this one, so an earlier
           migration wrote the database and was interrupted before it cleared
           localStorage. The two are identical; finish the job. */
        try { localStorage.removeItem(key); } catch (_) {}
        continue;
      }
      /* Stamped: set() wrote this to localStorage because the database would
         not take it, so the LOCAL copy is the newer one. A copy marked whole
         is taken as it is (see WHOLE_KEY); any other is folded rather than
         chosen — merge() is the same function hydration already uses for a
         write that landed before the store was ready, and it exists precisely
         so that neither side is thrown away: arrays union without duplicating
         rows, and for the two map-shaped keys the newer side wins per entry.
         Choosing would be a guess about which session mattered. */
      const folded = whole.indexOf(key) > -1 ? local : merge(key, already, local);
      if (!(await idbPut(d, key, folded))) continue;     // try again next launch
      if ((await idbGet(d, key)) === undefined) continue;
      try { localStorage.removeItem(key); } catch (_) {}
      clearFellBack(key);
      moved.push(key);
      continue;
    }
    if (!(await idbPut(d, key, local))) continue;      // try again next launch
    if ((await idbGet(d, key)) === undefined) continue; // wrote nothing; leave the original
    try { localStorage.removeItem(key); } catch (_) {}
    clearFellBack(key);
    moved.push(key);
  }
  return moved;
}

let readyPromise = null;
function ready() {
  if (readyPromise) return readyPromise;
  readyPromise = open().then(async d => {
    if (!d) {                       // no database: localStorage, as before
      hydrated = true;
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
    const stamped = fellBack(), whole = wholeCopies();
    for (const key of MANAGED) {
      let stored = await idbGet(d, key);
      const left = stamped.indexOf(key) > -1 ? lsGet(key) : undefined;
      if (left !== undefined) {
        stored = (stored === undefined || whole.indexOf(key) > -1) ? left : merge(key, stored, left);
        fellThisSession[key] = 1;
      }
      if (stored === undefined) continue;
      mem[key] = (key in dirty) ? merge(key, stored, mem[key]) : stored;
    }
    hydrated = true;
    /* Anything written during hydration is now flushed against the merged
       value rather than the one it was written against. */
    const pending = Object.keys(dirty);
    dirty = Object.create(null);
    /* A refused flush falls back like any refused write: these are the
       writes made before hydration, and they were the ones lost silently. */
    for (const key of pending) {
      if (!(await landed(d, key)) && onFail) { try { onFail(key); } catch (_) {} }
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
    return { available: false, migrated: [], restored: [] };
  });
  return readyPromise;
}

/* Synchronous, always. Before hydration this answers from localStorage, which
   is where the data still is on a first run; after it, from the mirror. */
function get(key, fallback) {
  /* null falls back as well as undefined, because the loadJSON this replaces
     was `JSON.parse(...) || d` — a stored null returned the default there, and
     a store that quietly changed that would change behaviour nobody asked to
     change. */
  if (MANAGED.indexOf(key) < 0) {
    const v = lsGet(key);
    return v == null ? fallback : v;
  }
  if (key in mem && mem[key] != null) return mem[key];
  const v = lsGet(key);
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
  if (MANAGED.indexOf(key) < 0) return lsSet(key, value);
  mem[key] = value;
  if (usable === false) return lsFallback(key, value);  // no database: as before
  if (!hydrated) dirty[key] = 1;
  const write = open().then(d => {
    if (!d) return lsFallback(key, value);
    if (!hydrated) return true;          // ready() will flush it against the merge
    return landed(d, key);
  }).catch(() => lsFallback(key, mem[key])).then(ok => {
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
  const outcomes = await Promise.all([...pendingWrites]);
  return outcomes.every(Boolean);
}

/* Write the current value; fall back if the database refuses it. When it
   lands, a local copy this session fell back to earlier is now older than the
   database and is retired: left in place, the next launch would take it (whole,
   see WHOLE_KEY) over everything written after it. Only this session's own
   copy — a stamped copy left from before, that migrate() could not move, holds
   entries this session never loaded, and stays for the next launch to try. */
const fellThisSession = Object.create(null);
function landed(d, key) {
  return idbPut(d, key, mem[key]).then(stored => {
    if (!stored) return lsFallback(key, mem[key]);
    if (fellThisSession[key]) {
      try { localStorage.removeItem(key); } catch (_) {}
      clearFellBack(key);
      delete fellThisSession[key];
    }
    return true;
  });
}

/* localStorage as the fallback rather than as the store: the same write, plus
   the stamp that stops migrate() from preferring a stale database copy over
   it. Unstamped on success is not an option — an unstamped local copy is
   exactly what migrate() is entitled to delete. */
function lsFallback(key, value) {
  const prevRaw = lsRaw(key);
  const prevFell = fellBack(), prevWhole = wholeCopies();
  const whole = usable === true ? hydrated : wholeAtLoad[key];
  if (!markFellBack(key, whole)) return false;
  if (!lsSet(key, value)) {
    writeList(FALLBACK_KEY, prevFell);
    writeList(WHOLE_KEY, prevWhole);
    return false;
  }
  if (fellBack().indexOf(key) < 0) {
    try {
      if (prevRaw === null) localStorage.removeItem(key);
      else localStorage.setItem(key, prevRaw);
    } catch (_) {}
    return false;
  }
  fellThisSession[key] = 1;
  return true;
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
  return Promise.race([ready(),new Promise(r=>setTimeout(()=>r(null),ms))]);
}

root.Store = { ready, get, set, flush, available, isHydrated, isRestoring, onFailure, bytes, merge, health, mirror,
               MANAGED, MIRRORED, MIRROR_PREFIX, DB_NAME, STORE, FALLBACK_KEY, readyOrNull };

})(typeof window !== 'undefined' ? window : this);
