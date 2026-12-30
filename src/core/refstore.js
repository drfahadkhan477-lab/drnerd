/* ═════════════════════════════════════════════
   refstore.js — where the reference notes are kept: a database of their own.

   They were one text in localStorage (accsap12.ref), written whole at every save. The build's own notes are about 2.2
   million characters of it, against the 2.6 million Safari gives the whole app, and the progress record (accsap12.v2)
   lives in the same place. A few imported chapters, or one day when the database is unavailable and the ink and the chats
   fall back there too, and progress could no longer be saved. localStorage now keeps only what has not reached the
   database yet, for the moment that takes.

   A DATABASE OF THEIR OWN, not a fifth key of src/core/store.js: that one is a bank's, and the notes are the device's,
   the same whichever bank is open, as the pictures they cite are (src/core/refassets.js).

     accsap12.refs / kv    'notes'  the list, each { id, title, tags, body, ts, source, seed?, seedHash?, recallSchedule? }
                           'meta'   { rev, seed, applied, folded }: a name moved by every write; the version of the
                                    build's notes the list holds, in the same transaction as the notes, so that neither is
                                    ever stored without the other; and what has been taken in already (below)

   HOW A SAVE IS KEPT. set() writes what this window has changed to localStorage at once (accsap12.ref.pending.<window>),
   then the list to the database, then takes the first away. So a save is on the device when set() returns, as it always
   was, also when the page is closed the next moment, and what a database refuses is still there at the next launch. What
   is written down is the changes and nothing else: each note as it is now, or null for one deleted, beside a print of what
   it was. The build's own notes, which the build can always supply again, are not written down.

   ONE RULE PUTS TWO COPIES TOGETHER, wherever they come from (apply(), below): a save that finds another window's in the
   database, what a launch finds waiting in localStorage, the older app's whole copy, and what this window had changed
   before the database answered. A change goes over the note it was made to; a note changed on both sides is kept in both
   its forms, the second as a note of its own; a deletion takes a note only as its window last saw it; and recall
   schedules are joined card by card, the later review standing.

   THE OLDER APP'S COPY is taken in once, read back from the database and compared, and only then removed. If anything on
   the way fails it stays where it is, the session runs on it as before, and the next launch tries again. An older app
   opened afterwards finds no list and seeds the build's notes afresh; what is written there is taken in the same way when
   this one is opened again (folded says what of that copy had been taken before).

   A RESTORE IS WHOLE: its list stands for all there is. Where no database takes it, that is written down with it (whole),
   or the next launch would put it together with the notes it was to replace.

   WITH NO DATABASE the changes stay in localStorage, over the older copy if it is still there. A database that answers
   only after READY_MS is taken up when it does. One that loses its connection is opened again once (WebKit bugs 277615
   and 273827), and one found empty where it had held the notes is written whole, never taken for a library that was
   deleted.

     get()                    the list, the same array the page holds: what a later answer brings is put into it in place
     set(list, opts)          a save → false only when it is certain to be kept nowhere. opts.replace: a restore's list,
                              which stands as it is and is put together with nothing
     seed(list, version)      a list brought up to the build's notes (src/core/refseed.js), and that version
     seedVersion()            the version of the build's notes the list holds, or null
     ready()                  settles once the list is whole, or it is known that no database will answer; never rejects
     flush()                  true when every save asked for so far is on the device
     catchUp()                what other windows have written, taken: what they are saving at once, the rest shortly
     onStorage(e)             a storage event that concerns the notes
     onChange(fn)             fn(first) when the list changed under the page: first when it has just been heard from the
                              database (or that there is none), the time to bring the build's notes up to date; not when
                              another window's save was taken, because two windows of two builds would then undo each other's
                              for ever
     onFailure(fn)            fn() when a save could be kept nowhere
     isHydrated(), whole()    whether the database (or its absence) has been heard; and whether the list is known to be all
                              there is, which is what deleting an unused picture has to know

   Held by tests/verify-refstore-pure.js; verify-windows, verify-backup and verify-references hold it in a browser.
   ES2015 with async functions, as store.js; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const KEY = 'accsap12.ref', SEED_KEY = 'accsap12.refseed';        // the older app's: its whole list, and the version it seeded
const PENDING = 'accsap12.ref.pending.';                          // one key to a window
const DB_NAME = 'accsap12.refs', STORE = 'kv', VERSION = 1;
const NOTES = 'notes', META = 'meta';

const READY_MS = 6000;            // how long the page waits for the database before it goes on without
const TX_MS = 30000;              // a transaction WebKit never finishes (store.js, WRITE_TIMEOUT_MS)
const PENDING_MAX = 400000;       // characters: past it a save goes to the database alone, and is written down only if that refuses it
const ROOM = 200000;              // what a longer one has to leave free, for the progress record
const REMEMBER = 40;              // how many windows' saves the database remembers having taken in

/* ── small things ── */
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const json = v => { try { return JSON.stringify(v); } catch (_) { return String(v); } };
function hash(text) {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + text.length.toString(36);
}
/* A note's content, and its recall schedule, each as a print. The id and the time it was added are no part of either: the
   build's note seeded twice is the same note. */
const APART = { id: 1, ts: 1, recallSchedule: 1 };
const print = n => hash(json(Object.keys(n).filter(k => !APART[k] && n[k] !== undefined).sort().map(k => [k, n[k]])));
const printCards = s => (isObj(s) && Object.keys(s).length ? hash(json(Object.keys(s).sort().map(k => [k, s[k]]))) : '');
/* The build's note as the build wrote it: its fingerprint (RefSeed.hash) is still its body's. */
const untouched = n => !!n.seed && n.seedHash !== undefined && !!root.RefSeed && n.seedHash === root.RefSeed.hash(n.body || '');

/* Every note an object with a text body and an id of its own, in place. An early version gave a whole imported chapter one
   id; read by id, all but one of those notes would be lost here. */
function tidy(list) {
  const seen = new Set();
  let kept = 0;
  for (const n of list) {
    if (!isObj(n)) continue;
    if (typeof n.body !== 'string') n.body = n.body == null ? '' : String(n.body);
    if (n.id == null || n.id === '' || seen.has(n.id)) {
      const from = n.id == null || n.id === '' ? 'r' + print(n) : n.id;
      let k = 0, id = from;
      while (seen.has(id)) id = from + '~' + (++k);
      n.id = id;
    }
    seen.add(n.id);
    list[kept++] = n;
  }
  list.length = kept;
  return list;
}
function parsed(text) {
  try { const v = JSON.parse(text); return Array.isArray(v) ? tidy(v) : null; } catch (_) { return null; }
}
/* What a list holds, for telling later what changed in it. A copy of each note: the page changes its own in place. */
function snap(list) {
  const m = new Map();
  for (const n of list) {
    const c = Object.assign({}, n);
    for (const k of Object.keys(c)) if (c[k] && typeof c[k] === 'object') c[k] = JSON.parse(json(c[k]));
    m.set(n.id, c);
  }
  return m;
}
function same(a, b) {
  const x = Object.keys(a).filter(k => a[k] !== undefined), y = Object.keys(b).filter(k => b[k] !== undefined);
  return x.length === y.length && x.every(k => a[k] === b[k] || (!!a[k] && typeof a[k] === 'object' && json(a[k]) === json(b[k])));
}

/* ── changes, and putting them over a list ── */
/* A change: { id, was, cards, now }. was and cards are the prints of the note it was made to and of its schedule, was null
   for a note that is new; now is the note, or null where it was deleted, and then seed is the title of a note of the build's.
   or, when it is there, is other prints the note may have: this window has written those down or sent them to the database
   since (told, below), and another window may have taken one, or a save landed that nobody has heard of. */
function diff(before, list) {
  const out = [], seen = new Set();
  for (const n of list) {
    seen.add(n.id);
    const b = before.get(n.id);
    if (b && same(b, n)) continue;
    out.push({ id: n.id, was: b ? print(b) : null, cards: b ? printCards(b.recallSchedule) : null, now: n });
  }
  /* A note of the build's that is here under another id is not one deleted. */
  const moved = b => !!b.seed && list.some(n => n.seed && n.title === b.title && !before.has(n.id));
  before.forEach((b, id) => { if (!seen.has(id) && !moved(b)) out.push({ id, was: print(b), cards: printCards(b.recallSchedule), now: null, seed: b.seed ? b.title : undefined }); });
  return out;
}
function joinCards(a, b, was) {
  const pa = printCards(a), pb = printCards(b);
  if (pa === pb || pb === was) return a;
  if (pa === was) return b;
  const out = Object.assign({}, isObj(a) ? a : {}), more = isObj(b) ? b : {};
  const later = (x, y) => (!isObj(x) ? y : !isObj(y) ? x : String(y.last) > String(x.last) || (y.last === x.last && y.reps > x.reps) ? y : x);
  for (const k of Object.keys(more)) out[k] = own(out, k) ? later(out[k], more[k]) : more[k];
  return out;
}
const titleOf = c => (c.now ? (c.now.seed ? c.now.title : undefined) : c.seed);         // of a note of the build's
/* THE RULE. The changes over a list; the list given is left as it is. */
function apply(list, changes) {
  const out = list.slice(), at = new Map(out.map((n, i) => [n.id, i])), gone = new Set(), named = new Set(changes.map(c => c.id));
  let titles = null;
  const built = title => {
    if (!titles) { titles = new Map(); out.forEach((n, i) => { if (n.seed && !named.has(n.id)) titles.set(n.title, i); }); }
    return titles.has(title) ? titles.get(title) : -1;
  };
  for (const c of changes) {
    let i = at.has(c.id) ? at.get(c.id) : -1;
    const title = titleOf(c);
    if (i < 0 && title !== undefined) i = built(title);           // the build's note, seeded under another id
    const there = i < 0 || gone.has(i) ? null : out[i];
    if (!there) {
      /* Deleted there. What was written here since is kept; a recall rated on it goes with it. */
      if (!c.now || (c.was !== null && print(c.now) === c.was)) continue;
      at.set(c.now.id, out.length); out.push(c.now);
      continue;
    }
    const now = print(there);
    const known = now === c.was || (!!c.or && c.or.indexOf(now) >= 0);
    if (!c.now) { if (c.was === null || known) gone.add(i); continue; }              // changed there since: kept
    const mine = print(c.now);
    let take = c.now;
    if (now === mine || mine === c.was) take = there;
    else if (!known) {                                            // changed on both sides
      if (untouched(c.now)) take = there;
      else if (!untouched(there) && (there.body !== c.now.body || there.title !== c.now.title)) {
        const other = Object.assign({}, there, { id: there.id + '~' + now, title: (there.title || 'Untitled note') + ' (other copy)' });
        delete other.seed; delete other.seedHash; delete other.recallSchedule;
        if (!at.has(other.id)) { at.set(other.id, out.length); out.push(other); }
      }
    }
    const cards = joinCards(there.recallSchedule, c.now.recallSchedule, c.cards);
    if (take.id === there.id && printCards(cards) === printCards(take.recallSchedule)) { out[i] = take; continue; }
    const joined = Object.assign({}, take, { id: there.id });
    if (printCards(cards)) joined.recallSchedule = cards; else delete joined.recallSchedule;
    out[i] = joined;
  }
  return gone.size ? out.filter((n, i) => !gone.has(i)) : out;
}
/* The older app's copy, as changes: what is new in it since it was last taken in. What it lacks is no deletion: an older
   app opened after this one starts from nothing. */
const marks = list => { const o = {}; for (const n of list) o[n.id] = [print(n), printCards(n.recallSchedule)]; return o; };
function fold(list, folded) {
  const out = [];
  for (const n of list) {
    const f = own(folded, n.id) ? folded[n.id] : null;
    out.push({ id: n.id, was: f ? f[0] : null, cards: f ? f[1] : null, now: n });
  }
  return out;
}

/* ── localStorage ── */
function lsGet(k) { try { return root.localStorage.getItem(k); } catch (_) { return null; } }
function lsSet(k, v) { try { root.localStorage.setItem(k, v); return true; } catch (_) { return false; } }
function lsDrop(k) { try { root.localStorage.removeItem(k); } catch (_) {} }
const who = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const MINE = PENDING + who;
let seq = 0;                      // what this window has written down or saved, counted: the database remembers the last it took in
/* What other windows have waiting, oldest first: { key, text, who, seq, at, changes }. */
function waiting() {
  const names = [], out = [];
  try { for (let i = 0; i < root.localStorage.length; i++) { const k = root.localStorage.key(i); if (typeof k === 'string' && k.indexOf(PENDING) === 0 && k !== MINE) names.push(k); } } catch (_) {}
  for (const key of names) {
    const j = read(key);
    if (j) out.push(j); else if (/\.room$/.test(key) || lsGet(key) === '{}') lsDrop(key);       // a window closed in between left it
  }
  return out.sort((a, b) => a.at - b.at);
}
function read(key) {
  const text = lsGet(key);
  if (text === null) return null;
  let j; try { j = JSON.parse(text); } catch (_) { return null; }
  if (!isObj(j) || !Array.isArray(j.changes)) return null;
  const changes = j.changes.filter(c => isObj(c) && c.id != null && (c.now === null || (isObj(c.now) && typeof c.now.body === 'string')));
  return { key, text, who: key.slice(PENDING.length), seq: Number(j.seq) || 0, at: Number(j.at) || 0, whole: j.whole === true, changes };
}
/* What a window has waiting, over a list: its changes, or a restore's list in place of it. */
const over = (list, j) => (j.whole ? tidy(j.changes.filter(c => c.now).map(c => c.now)) : apply(list, j.changes));

/* ── state ── */
let mem = parsed(lsGet(KEY) || '') || [];     // the list. Before the database answers, the older app's copy, or none
let base = snap(mem);                         // as this window last read or wrote it: what mem differs in is still to be saved
let carried = new Map();                      // with no database: what the changes taken from closed windows were made to
let taken = Object.create(null);              // window → id → the change already taken from it, so that none is taken twice
let holds = Object.create(null);              // window → the last of its saves this list has in it
let rev = null, seedV = null, seedSaved = null, replacing = 0, replaced = 0;
let usable = null, hydrated = false;          // null: not heard yet
let kept = true;                              // whether what was last saved is on the device, in the database or written down
/* What this window has written down or sent and does not yet know to be in the database: id → [{ p, at }], p the note's print,
   or null where it was deleted. A note added, taken by another window from what was written down, and deleted here again is
   no change to what the database holds, and has to be said all the same, or that window would save it for good. */
const told = new Map();
let tellings = 0, flight = 0;                 // flight: the one a save now on its way to the database was
let written = false;                          // whether what is written down now is a restore's whole list
let undo = null;                              // the list a restore took the place of, and how many restores there had been
let changed = null, failed = null;
const lent = new Set();                       // the build's notes put in while there is no database: no part of a restore
const restoring = () => replacing > replaced;
const tell = (fn, first) => { if (fn) { try { fn(!!first); } catch (_) {} } };

function pending() {
  const out = diff(base, mem);
  if (carried.size) {
    const here = new Set(mem.map(n => n.id));
    for (const c of out) if (c.was === null && carried.has(c.id)) { const f = carried.get(c.id); c.was = f.was; c.cards = f.cards; }
    /* Not here: deleted here, unless it is a note of the build's that this window has under an id of its own. */
    carried.forEach((f, id) => {
      const was = f.was === null ? f.as : f.was;
      if (!here.has(id) && !base.has(id) && was !== undefined && !(f.seed !== undefined && mem.some(n => n.seed && n.title === f.seed))) out.push({ id, was, cards: f.cards, now: null, seed: f.seed });
    });
  }
  if (told.size) {
    const named = new Set();
    for (const c of out) { named.add(c.id); if (flight && told.has(c.id)) c.or = others(told.get(c.id).filter(x => x.at === flight), c.was); }
    let here = null;
    told.forEach((t, id) => {
      if (named.has(id)) return;
      if (!here) here = new Map(mem.map(n => [n.id, n]));
      const now = here.get(id) || null, said = t.filter(x => x.p !== null);
      if (!now && !said.length) return;
      const was = now && said.length < t.length ? null : said[said.length - 1].p;
      out.push({ id, was, or: others(t, was), cards: now ? printCards(now.recallSchedule) : null, now });
    });
  }
  return out;
}
/* What the notes are known to be elsewhere, changed: next is that list. A note that another window has changed since is no
   longer as this one said it, so what was said of it is no longer to be taken back. */
function rebased(next) {
  const was = base;
  base = snap(next);
  const at = (m, id) => (m.has(id) ? print(m.get(id)) : null);
  told.forEach((t, id) => { if (at(was, id) !== at(base, id)) told.delete(id); });
}
function others(t, was) { const o = t.map(x => x.p).filter(p => p !== null && p !== was); return o.length ? o : undefined; }
function telling(changes) {
  tellings++;
  for (const c of changes) {
    const p = c.now ? print(c.now) : null, t = (told.get(c.id) || []).filter(x => x.p !== p);
    t.push({ p, at: tellings }); told.set(c.id, t);
  }
  return tellings;
}
/* The page holds this array and reads it at every turn, so it is filled again and never exchanged. */
function fill(next) { if (next === mem) return; mem.length = 0; for (const n of next) mem.push(n); }
/* The list as the database has it, with this window's changes over it, and then what other windows are still saving, which
   was in the old one. applied: what of that the database had already. → whether the page's list is
   another now: what was taken before from what a window wrote down is not to be drawn again when the database has it. */
function rebase(stored, applied) {
  const next = restoring() ? mem : apply(stored, pending()), before = mem.slice();
  rebased(stored); fill(next);
  taken = Object.create(null); holds = Object.create(null);
  if (restoring()) return false;
  for (const j of waiting()) if (!(applied && applied[j.who] >= j.seq)) takeFrom(j);
  if (before.length !== mem.length || before.some((n, i) => !same(n, mem[i]))) return true;
  fill(before);
  return false;
}

/* This window's changes written down. all: past PENDING_MAX too, when there is nowhere else for them; then it must leave
   room for the progress record, or it is taken back and said to have failed. */
function writeDown(all) {
  const whole = restoring() && (usable === false || all || written);
  let left = whole ? mem.filter(n => !(lent.has(n.id) && untouched(n) && !printCards(n.recallSchedule))).map(n => ({ id: n.id, was: null, cards: null, now: n })) : pending();
  /* The build's notes on their way to the database: the next launch would seed them again. */
  if (usable !== false && seedV !== seedSaved) left = left.filter(c => !(c.now && untouched(c.now)));
  if (!left.length && !whole) { lsDrop(MINE); return true; }
  let text; try { text = JSON.stringify({ v: 1, seq: ++seq, at: Date.now(), whole: whole || undefined, changes: left }); } catch (_) { lsDrop(MINE); return false; }
  const long = text.length > PENDING_MAX;
  if (long && !all) { lsDrop(MINE); return false; }
  if (!lsSet(MINE, text)) { lsDrop(MINE); return false; }
  telling(whole ? pending() : left);
  written = whole;
  if (!long) return true;
  const room = lsSet(MINE + '.room', '0'.repeat(ROOM));
  lsDrop(MINE + '.room');
  if (!room) lsDrop(MINE);
  return room;
}

/* ── the database ── */
let opened = null, connection = null;
function forget(d) { if (connection === d) { connection = null; opened = null; } }
function open() {
  if (opened) return opened;
  opened = new Promise(resolve => {
    let req;
    try { req = root.indexedDB.open(DB_NAME, VERSION); } catch (_) { return resolve(null); }     // private mode, file://, disabled
    req.onupgradeneeded = () => { const d = req.result; if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE); };
    req.onsuccess = () => {
      const d = connection = req.result;
      d.onversionchange = () => { try { d.close(); } catch (_) {} forget(d); };
      d.onclose = () => forget(d);
      resolve(d);
    };
    req.onerror = () => resolve(null);
  });
  return opened;
}
/* One bounded transaction: work(kv, tx) asks, and what it throws undoes it. → whether it landed. A connection found lost is
   opened again, once, and the work asked again. */
async function run(mode, work) {
  for (let again = false; ; again = true) {
    const d = await open();
    if (!d) { opened = null; return false; }
    const end = await new Promise(resolve => {
      let tx, timer = null;
      const done = r => { if (timer !== null) clearTimeout(timer); timer = null; resolve(r); };
      try { tx = d.transaction(STORE, mode); } catch (_) { return resolve('lost'); }
      /* A request's error reaches the transaction before the transaction has one of its own. */
      const undone = ev => { const e = (tx.error || (ev && ev.target && ev.target.error) || {}).name; done(connection !== d || e === 'UnknownError' || e === 'InvalidStateError' ? 'lost' : 'refused'); };
      tx.oncomplete = () => done('landed');
      tx.onerror = tx.onabort = undone;
      timer = setTimeout(() => { try { tx.abort(); } catch (_) {} done('refused'); }, TX_MS);
      const guarded = f => { try { f(); } catch (_) { try { tx.abort(); } catch (__) {} done('refused'); } };
      guarded(() => work(tx.objectStore(STORE), (request, f) => { request.onsuccess = () => guarded(() => f(request.result)); }));
    });
    if (end !== 'lost') return end === 'landed';
    try { d.close(); } catch (_) {}
    forget(d);
    if (again) return false;
  }
}
let nth = 0;
const newRev = () => who + ':' + (++nth);
/* One thing at a time, in the order asked. */
let line = Promise.resolve();
const queue = job => { const p = line.then(job).catch(() => false); line = p; return p; };
const inFlight = new Set();
function track(p) { inFlight.add(p); p.then(() => inFlight.delete(p)); return p; }

function takeSeed(disk) { if (seedV === seedSaved) seedV = seedSaved = (disk && disk.seed) || null; else seedSaved = (disk && disk.seed) || null; }

/* THE LIST TAKEN FROM THE DATABASE, with what is waiting in localStorage put over it first. Nothing is removed from
   localStorage until the database has been read back and holds it. → false when it could not be: then nothing was. */
async function takeIn() {
  for (let tries = 0; tries < 3; tries++) {
    const old = lsGet(KEY), oldSeed = lsGet(SEED_KEY), copy = old === null ? null : parsed(old), jobs = waiting();
    const moving = !!copy || jobs.length > 0;
    let list = null, disk = null, next = null;
    const landed = await run(moving ? 'readwrite' : 'readonly', (kv, then) => {
      then(kv.get(META), m => {
        disk = m || null;
        then(kv.get(NOTES), held => {
          /* No notes where there had been some: the database was emptied underneath, and what it held is what this window has. */
          const lost = !Array.isArray(held) && rev !== null, had = Array.isArray(held) || lost;
          list = lost ? Array.from(base.values()) : tidy(had ? held : []);
          if (!moving) return;
          const applied = Object.assign({}, disk && disk.applied);
          let folded = (disk && disk.folded) || {}, seed = (disk && disk.seed) || null;
          if (copy) {
            if (had) list = apply(list, fold(copy, folded));
            else { list = copy.slice(); seed = copy.some(n => n.seed) ? oldSeed : null; }       // a version with no note of the build's was recorded by a save that failed
            folded = marks(copy);
          }
          for (const j of jobs) if (!(applied[j.who] >= j.seq)) { list = over(list, j); applied[j.who] = j.seq; }
          next = { rev: newRev(), seed, applied: recent(applied), folded };
          kv.put(list, NOTES); kv.put(next, META);
        });
      });
    });
    if (!landed) return false;
    if (moving) {
      let there = null, notes = null;
      const back = await run('readonly', (kv, then) => { then(kv.get(META), m => { there = m; }); then(kv.get(NOTES), n => { notes = n; }); });
      if (!back || !there || !Array.isArray(notes)) return false;
      /* Another window's save since then was made on this one, which it therefore holds. */
      if (there.rev === next.rev && json(notes) !== json(list)) return false;
      list = tidy(notes); disk = there;
    }
    takeSeed(disk);
    rebase(list, disk && disk.applied);
    rev = disk ? disk.rev : null;
    usable = true;
    let again = false;
    if (copy) { if (lsGet(KEY) === old) lsDrop(KEY); else again = true; }
    if (lsGet(KEY) === null) lsDrop(SEED_KEY);                    // without its list, an older app has to seed one again
    for (const j of jobs) if (lsGet(j.key) === j.text) lsDrop(j.key);
    if (!again) return true;
  }
  return true;
}
function recent(applied) {
  const names = Object.keys(applied), out = {};
  for (const k of names.slice(-REMEMBER)) out[k] = applied[k];
  return out;
}

/* What this window has changed, to the database. */
async function commit() {
  if (usable !== true) return false;
  const whole = restoring() ? replacing : 0;
  if (!whole && seedV === seedSaved && !pending().length) { lsDrop(MINE); return true; }
  let sent, next, seedSent, seqSent, heard = 0, took = false;
  const landed = await run('readwrite', (kv, then) => {
    then(kv.get(META), disk => {
      const put = () => {
        heard = flight = telling(pending()); sent = snap(mem); seedSent = seedV; seqSent = seq; next = newRev();
        /* What this window had taken from others is in what it writes, so a launch need not put it over the list again, and
           an older text over one written since. */
        const applied = Object.assign({}, disk && disk.applied);
        for (const w of Object.keys(holds)) if (!(applied[w] >= holds[w])) { delete applied[w]; applied[w] = holds[w]; }
        delete applied[who]; applied[who] = seqSent;
        kv.put(mem, NOTES);
        kv.put({ rev: next, seed: seedV, applied: recent(applied), folded: (disk && disk.folded) || {} }, META);
      };
      /* No meta where there had been one: the database was emptied underneath. That is not every note deleted. */
      if (whole || !disk || disk.rev === rev) return put();
      then(kv.get(NOTES), held => { takeSeed(disk); took = rebase(tidy(Array.isArray(held) ? held : []), disk.applied); rev = disk.rev; put(); });
    });
  });
  flight = 0;
  if (took) tell(changed);
  if (!landed) return false;
  if (whole) replaced = whole;
  base = sent; rev = next; seedSaved = seedSent; carried.clear();
  told.forEach((t, id) => { const since = t.filter(x => x.at > heard); if (since.length) told.set(id, since); else told.delete(id); });
  const written = lsGet(MINE) !== null;
  writeDown();
  if (!written) { lsSet(MINE, '{}'); lsDrop(MINE); }                 // nothing was written down, so nothing told the other windows
  return true;
}
/* Another window's save, taken from the database. */
async function refresh() {
  if (usable !== true) return false;
  let took = false, empty = false;
  await run('readonly', (kv, then) => {
    then(kv.get(META), disk => {
      if (!disk) { empty = rev !== null; return; }
      if (disk.rev === rev) return;
      then(kv.get(NOTES), held => { if (!Array.isArray(held)) return; takeSeed(disk); took = rebase(tidy(held), disk.applied); rev = disk.rev; });
    });
  });
  if (took) tell(changed);
  if (empty) { replacing++; await commit(); }
  else if (pending().length) await commit();
  return took;
}

/* No database: the older app's copy if it is there, with what closed windows left waiting. */
function goWithout() {
  usable = false;
  if (hydrated) return;
  const mineNow = pending(), jobs = waiting();
  let list = Array.from(base.values());
  for (const j of jobs) {
    for (const c of j.changes) {
      const f = carried.get(c.id), was = c.was === undefined ? null : c.was;
      /* New to any of them, it is new to the database: another's change to it was made to what that one had written down. */
      if (!f) carried.set(c.id, { was, cards: c.cards === undefined ? null : c.cards, seed: titleOf(c) }); else if (was === null) { f.was = null; f.cards = null; }
    }
    list = over(list, j);
    if (j.whole && !restoring()) replacing++;                      // not in the database yet, so this window's to say again
    note(j);
  }
  for (const n of list) if (carried.has(n.id)) carried.get(n.id).as = print(n);
  carried.forEach(f => { if (f.seed !== undefined && !list.some(n => n.seed && n.title === f.seed)) f.gone = true; });
  if (mem.length || list.length) fill(apply(list.map(n => Object.assign({}, n)), mineNow));
  leftover = jobs;
  if (oldSeedHolds()) seedV = seedSaved = lsGet(SEED_KEY);
  hydrated = true;
}
let leftover = [];
const oldSeedHolds = () => { let any = false; base.forEach(n => { if (n.seed) any = true; }); return any; };
function note(j) { const t = taken[j.who] || (taken[j.who] = Object.create(null)); for (const c of j.changes) t[c.id] = json(c); }

let readied = null;
function ready() {
  if (readied) return readied;
  readied = new Promise(resolve => {
    const done = () => resolve({ available: usable === true });
    const timer = setTimeout(() => { if (!hydrated) { goWithout(); tell(changed, true); } done(); }, READY_MS);
    queue(async () => {
      const ok = await takeIn();
      clearTimeout(timer);
      if (ok) hydrated = true; else goWithout();
      tell(changed, true);
      done();
      if (ok && (pending().length || seedV !== seedSaved)) await commit();
      return ok;
    });
  });
  return readied;
}

/* A save the database refused, or never heard of. */
function saved(ok) {
  kept = ok || writeDown(true);
  if (!kept) tell(failed);
  return kept;
}
function set(list, opts) {
  if (!Array.isArray(list)) return false;
  if (opts && opts.replace) { undo = { list: mem, n: replacing }; replacing++; lent.clear(); }
  else if (undo && list === undo.list) { if (replaced <= undo.n) replacing = undo.n; undo = null; }      // the restore failed, and what it took the place of is put back: that is not all there is
  mem = tidy(list);
  const down = writeDown(usable === false);
  if (usable === false) {
    kept = down;
    if (down) { for (const j of leftover) if (lsGet(j.key) === j.text) lsDrop(j.key); leftover = []; }     // what they held is in this window's now
    return down;
  }
  track(queue(commit).then(saved));
  return true;
}
function seed(list, version) {
  mem = tidy(list);
  seedV = version;
  if (usable !== true) {                      // supplied again at every launch, so nothing to write down
    /* All but one deleted in a session before this one that had no database either: that is still to be said. */
    const gone = new Set();
    carried.forEach(f => { if (f.gone) gone.add(f.seed); });
    if (gone.size) for (let i = mem.length; i--;) if (mem[i].seed && gone.has(mem[i].title) && untouched(mem[i]) && !base.has(mem[i].id)) mem.splice(i, 1);
    for (const n of mem) if (untouched(n) && !printCards(n.recallSchedule)) { if (!base.has(n.id) && !carried.has(n.id)) lent.add(n.id); base.set(n.id, Object.assign({}, n)); }
    seedSaved = version;
    return;
  }
  track(queue(commit).then(ok => ok || saved(false)));
}
function flush() {
  if (usable === false) return Promise.resolve(kept);
  return Promise.all(Array.from(inFlight)).then(() => kept);      // a save that failed before this was asked is still not kept
}

/* What another window is saving, taken before it has landed. */
function takeFrom(j) {
  const had = taken[j.who] || {};
  holds[j.who] = j.seq;
  /* What that window wrote down of a note before is what it has changed since, and not a change of anyone else's. */
  const fresh = j.changes.filter(c => had[c.id] !== json(c)).map(c => {
    const before = had[c.id] && JSON.parse(had[c.id]).now;
    return before ? Object.assign({}, c, { or: (c.or || []).concat(print(before)) }) : c;
  });
  if (!fresh.length && !(j.whole && j.changes.length !== base.size)) return false;
  note(j);
  if (j.whole) {
    const mine = pending(), all = over(null, j);
    rebased(all); carried.clear(); fill(apply(all, mine));
    return true;
  }
  /* A note this window has yet to save it goes on saying, whoever else says it too, until the database has it: two windows
     would each leave it to the other. */
  const next = snap(apply(Array.from(base.values()), fresh));
  for (const c of pending()) if (base.has(c.id)) next.set(c.id, base.get(c.id)); else next.delete(c.id);
  rebased(Array.from(next.values()));
  fill(apply(mem, fresh.map(c => (c.now ? Object.assign({}, c, { now: Object.assign({}, c.now) }) : c))));
  return true;
}
function catchUp() {
  if (!hydrated) return;
  let any = false;
  for (const j of waiting()) if (takeFrom(j)) any = true;
  if (any) tell(changed);
  if (usable === true) { if (lsGet(KEY) !== null) queue(takeOld); queue(refresh); }
}
const takeOld = async () => { const ok = await takeIn(); tell(changed); return ok; };
const concerns = key => typeof key === 'string' && (key === KEY || (key.indexOf(PENDING) === 0 && key.indexOf(MINE) !== 0));
/* An event can describe what has been overtaken since, so what is there now is read. */
function onStorage(e) {
  if (!hydrated || !concerns(e.key)) return;
  if (e.key !== KEY) { const j = read(e.key); if (j) { if (takeFrom(j)) tell(changed); } else if (usable === true) queue(refresh); return; }
  if (usable === true) { if (lsGet(KEY) !== null) queue(takeOld); return; }
  const list = parsed(lsGet(KEY) || '');
  if (!list) return;
  fill(apply(mem, diff(base, list)));
  base = snap(list);
  tell(changed);
}

root.RefStore = { get: () => mem, set, seed, seedVersion: () => seedV, ready, flush, catchUp, onStorage, concerns,
  onChange: fn => { changed = fn; }, onFailure: fn => { failed = fn; },
  isHydrated: () => hydrated, whole: () => hydrated && usable === true,
  apply, diff, snap, KEY, SEED_KEY, PENDING, DB_NAME, STORE };

})(typeof window !== 'undefined' ? window : this);
