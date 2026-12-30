/* ═══════════════════════════════════════════════════════════════════════════
   refassets.js — images that arrived with an imported note.

   The build already ships figures: content/refs-images/ is baked into REF_IMGS
   at build time, and a note cites one as ![caption](refimg://hf/054_FIG…jpg).
   That covers the corpus this app ships. It does nothing for a chapter you
   import yourself, and until now importing one silently dropped every figure
   in it — the Markdown came in, the images did not, and the citation rendered
   as nothing.

   This is the other half of that store: same refimg:// namespace, same lookup,
   but written at import time instead of build time, under the key prefix "u/".

   WHY INDEXEDDB AND NOT localStorage. Everything else this app persists is a
   few hundred KB of JSON and lives in localStorage. Figures are not: one
   chapter of Braunwald is twenty images and a megabyte or two even after
   compression, and localStorage is a ~5 MB cliff that the app can only respond
   to by toasting "storage is full". IndexedDB is the store meant for blobs and
   gives room for a shelf of chapters rather than one.

   WHY A MEMORY MIRROR. md() is synchronous — it is called from render(), in a
   template literal, forty times a page. It cannot await a database. So the
   whole store is read into memory once at boot, and reads are plain object
   lookups from then on. That is the same shape REF_IMGS already has, and the
   same cost: these images are in memory either way.

   CONTENT-ADDRESSED. The key is a hash of the bytes, so importing the same
   chapter twice stores one copy, and re-importing after an edit does not
   orphan the old figures under a new name.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';

const DB_NAME = 'accsap12.assets';
const STORE = 'refimg';
const PREFIX = 'u/';

// Only a newly inserted image can be staged. Its flag and bytes are one
// IndexedDB value, so a crash cannot leave one without the other.
// Reference images are shared. Only the bank which started a restore
// needs its backup confirmation held while those images are pending.
const scope = root.BankSession ? root.BankSession.profile.scope : '';
const staged = new Map();
function isStaged(key) { return staged.has(key); }
function hasStaged() {
  for (const owner of staged.values()) if (owner === scope) return true;
  return false;
}
let mem = Object.create(null);      // key -> data: URL
const unsaved = new Set();          // keys in mem the database refused: add() writes these again
let db = null;                      // null once we know there is no IndexedDB
let opened = null;                  // the open() promise, so boot only opens once

/* An open that fires none of success, error or blocked would leave ready(),
   backup() and every write waiting for ever. Same answer as store.js (see its
   OPEN_TIMEOUT_MS): give up, run on the memory mirror as with no database,
   and close a connection that arrives late.

   But a slow open is not a hung one, and giving up costs more here than in
   store.js. Store falls back to localStorage, which the next launch folds in,
   so a slow open there loses nothing. This falls back to memory, so every
   image imported or restored in that visit is gone at the next reload. The
   4 s this first had was too short: on a loaded machine the page can take
   longer than that to hear from an open that is fine, and verify-backup lost
   a restored image that way, in a full run on the owner's laptop and in a
   container running four suites at once. 15 s, as the Memorizer's store
   gives its database. openInfo() says how the open ended and how long it
   took, so the next slow one is measured, not guessed. */
const OPEN_TIMEOUT_MS = 15000;
let openState = { state: 'not asked', ms: null };

function open() {
  if (opened) return opened;
  const asked = Date.now();
  openState = { state: 'waiting', ms: null };
  opened = new Promise(resolve => {
    let req, done = false;
    const settle = (d, how) => {
      if (done) return false;
      done = true; openState = { state: how, ms: Date.now() - asked }; resolve(d); return true;
    };
    try { req = indexedDB.open(DB_NAME, 1); }
    catch (_) { return settle(null, 'refused'); }   // private mode, file://, disabled
    setTimeout(() => settle(null, 'gave up'), OPEN_TIMEOUT_MS);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
    };
    req.onsuccess = () => {
      const d = req.result;
      if (!settle(d, 'open')) { try { d.close(); } catch (_) {} return; }
      d.onclose = () => forget(d);
    };
    req.onerror = () => settle(null, 'error');
    req.onblocked = () => settle(null, 'blocked');
  }).then(d => { db = d; return d; });
  return opened;
}
/* A connection WebKit dropped (src/core/store.js, "A CONNECTION THAT WAS LOST"): kept as if it were good, every figure
   imported after it was in memory alone. The next write opens another, and one that failed for this is asked once more. */
function forget(d) { if (db === d) { db = null; opened = null; } }
function put1(d, work) {
  return new Promise(resolve => {
    let tx;
    /* A request's error reaches the transaction before the transaction has one of its own. */
    const lost = ev => { const e = (tx.error || (ev && ev.target && ev.target.error) || {}).name; return db !== d || e === 'UnknownError' || e === 'InvalidStateError'; };
    try { tx = d.transaction(STORE, 'readwrite'); } catch (_) { return resolve('lost'); }
    work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve('landed');
    tx.onerror = tx.onabort = ev => resolve(lost(ev) ? 'lost' : 'refused');       // quota, most likely
  });
}
async function change(work) {
  const d = await open();
  if (!d) return false;
  let end = await put1(d, work);
  if (end === 'lost') {
    try { d.close(); } catch (_) {}
    forget(d);
    const next = await open();
    end = next ? await put1(next, work) : end;
  }
  return end === 'landed';
}
function openInfo() { return { state: openState.state, ms: openState.ms }; }

/* Read everything into memory. Failure is not fatal anywhere: an import in
   this session still works, it just will not survive a reload. */
function ready() {
  return open().then(d => {
    if (!d) return 0;
    return new Promise(resolve => {
      let tx;
      try { tx = d.transaction(STORE, 'readonly'); } catch (_) { return resolve(0); }
      const req = tx.objectStore(STORE).openCursor();
      let n = 0;
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return resolve(n);
        if (typeof c.value === 'string') {
          staged.delete(c.key); unsaved.delete(c.key);
          mem[c.key] = c.value;
          n++;
        } else if (c.value && typeof c.value.staged === 'string') {
          staged.set(c.key, c.value.scope);
          mem[c.key] = c.value.staged;
          n++;
        }
        c.continue();
      };
      req.onerror = () => resolve(n);
    });
  }).catch(() => 0);
}

/* Writes still on their way to IndexedDB. add() does not wait for its write, so an
   importer that reported success at once could be reloaded or closed with a figure
   still in flight, and that figure was gone on the next launch (found on a slow
   machine: one of two figures missing after a reload). flush() is what an importer
   awaits before it says it is done. */
const inflight = new Set();
function track(p) {
  inflight.add(p);
  p.then(() => inflight.delete(p), () => inflight.delete(p));
  return p;
}
function pending() { return inflight.size; }
/* true when every write in flight was stored, false when any was not (quota, a
   disabled or private store): the caller then knows its figures will not survive
   a reload, and can say so. */
function flush() {
  return Promise.all([...inflight]).then(rs => rs.every(r => r !== false));
}

function write(key, dataUrl) {
  mem[key] = dataUrl;                          // memory first: import works regardless
  const p = change(s => s.put(dataUrl, key)).catch(() => false);
  return track(p.then(saved => { if (saved) unsaved.delete(key); else unsaved.add(key); return saved; }));
}

function drop(key) {
  staged.delete(key); unsaved.delete(key);
  delete mem[key];
  return change(s => s.delete(key)).catch(() => false);
}

/* FNV-1a over the bytes. Only ever compared against itself — this is identity,
   not security. */
function hashBytes(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + '-' + bytes.length.toString(36);
}

/* btoa on a whole file blows the argument limit around a hundred KB, and these
   are bigger than that. */
function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
               webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' };
function mimeFor(name) {
  return MIME[String(name || '').split('.').pop().toLowerCase()] || '';
}
function isImageName(name) { return !!mimeFor(name); }

/* Store one image and return the refimg:// key it now answers to. */
function add(bytes, filename) {
  const mime = mimeFor(filename);
  if (!mime) return null;
  const ext = filename.split('.').pop().toLowerCase();
  const key = PREFIX + hashBytes(bytes) + '.' + ext;
  if (mem[key] && !unsaved.has(key)) return key;   // same bytes already here, and stored or on their way
  write(key, 'data:' + mime + ';base64,' + toBase64(bytes));
  return key;
}

function get(key) { return mem[key] || ''; }
function has(key) { return !!mem[key]; }
function keys() { return Object.keys(mem); }
/* Backups carry only cited user assets, never the build's bundled corpus.
   A cited image that is not here (a version 5 backup restored on a new device,
   or an image the store refused and a relaunch then lost) is left out and
   listed in `missing`, never a reason to refuse: refusing withheld the ink,
   notes and progress too, on every export after, with no way to recover. */
async function backup(bodies) {
  await ready();
  const assets = Object.create(null), missing = [], re = /refimg:\/\/(u\/[a-z0-9]+-[a-z0-9]+\.[a-z]+)/g;
  for (const body of bodies || []) {
    let m; re.lastIndex = 0;
    while ((m = re.exec(String(body || '')))) {
      if (has(m[1])) assets[m[1]] = get(m[1]);
      else if (!missing.includes(m[1])) missing.push(m[1]);
    }
  }
  return { assets, missing };
}
function validateBackup(assets) {
  if (!assets || typeof assets !== 'object' || Array.isArray(assets)) throw new Error('Invalid image backup.');
  return Object.keys(assets).map(key => {
    if (!/^u\/[a-z0-9]+-[a-z0-9]+\.(jpg|jpeg|png|webp|gif|avif)$/.test(key)) throw new Error('Invalid image key.');
    const value = assets[key];
    const head = 'data:' + mimeFor(key) + ';base64,';
    if (typeof value !== 'string' || !value.startsWith(head)) throw new Error('Invalid image data.');
    const encoded = value.slice(head.length);
    if (!encoded || encoded.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) throw new Error('Invalid image encoding.');
    const raw = atob(encoded), bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
    if (PREFIX + hashBytes(bytes) + '.' + key.split('.').pop() !== key) throw new Error('Image checksum does not match.');
    return [key, value];
  });
}
/* Read and write in the same transaction, including on retry. Another
   window may already own an image our in-memory copy has never seen.
   An interrupted first pass commits no partial batch. On the second pass
   only matching staged values become ordinary images. Never delete on undo. */
function imageBatch(d, entries, finish) {
  return new Promise(resolve => {
    const tx = d.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
    const added = new Map();
    const abort = () => { try { tx.abort(); } catch (_) {} resolve(false); };
    const timer = setTimeout(abort, 30000);
    tx.onerror = tx.onabort = () => { clearTimeout(timer); resolve(false); };
    tx.oncomplete = () => {
      clearTimeout(timer);
      for (const [key, value] of entries) {
        mem[key] = value; unsaved.delete(key);
        if (added.has(key)) staged.set(key, added.get(key));
        else staged.delete(key);
      }
      resolve(true);
    };
    for (const [key, value] of entries) {
      const read = store.get(key);
      read.onsuccess = () => {
        try {
          const old = read.result;
          if (old === value) return;
          if (old === undefined && !finish) {
            store.put({staged:value, scope}, key);
            added.set(key, scope);
          } else if (!old || old.staged !== value) abort();
          else if (finish) store.put(value, key);
          else added.set(key, old.scope);
        } catch (_) { abort(); }
      };
    }
  }).catch(() => false);
}
function finishRestore(assets) {
  const entries = Object.entries(assets);
  if (!entries.length) return Promise.resolve(true);
  return track(open().then(d => d ? imageBatch(d, entries, true) : false));
}
async function restoreBackup(assets) {
  const entries = validateBackup(assets); // validate every asset before any write
  if (!entries.length) return true;
  // The batch reads its own keys. Never wait for a full-library cursor.
  let d = await open();
  if (openState.state === 'gave up') {
    opened = null;
    d = await open();
  }
  if (!d) {
    // Preserve the session-only fallback, but never certify it as durable.
    for (const [key, value] of entries) if (!has(key)) { mem[key] = value; unsaved.add(key); }
    return false;
  }
  return track(imageBatch(d, entries, false));
}
function count() { return keys().length; }
function bytes() {
  let n = 0;
  for (const k in mem) n += mem[k].length;
  return Math.round(n * 0.75);                 // base64 is 4 chars per 3 bytes
}

/* Anything no surviving note cites any more. Import is content-addressed and
   deletion is not, so without this an imported chapter that gets deleted would
   leave its figures behind for ever. */
function sweep(bodies, opts) {
  /* NOTHING TO SWEEP AGAINST IS NOT THE SAME AS NOTHING BEING CITED, and the
     difference is irreversible in one direction. An empty list means either
     "every note has been deleted" or "the notes have not loaded yet" — during
     a restore, or when the note store failed while the asset store did not.
     Treating the second as the first deletes every figure the fellow ever
     imported, and unlike the shipped corpus those cannot be rebuilt.

     THE FIRST VERSION OF THIS REFUSED EVERY EMPTY LIST, and that was wrong in
     a way only a real browser could show. Deleting the LAST note that cites a
     figure produces a legitimately empty list, so the guard meant the final
     figure was never reclaimed — verify-assets caught it three runs running
     with "and when the last citation goes, so does the figure → 1". The guard
     was written to protect a case its only caller cannot produce: sweep runs
     from refDelete, which the fellow reaches by deleting a note they can see,
     which means the notes had loaded.

     So the CALLER vouches rather than this function guessing. It is the only
     one that can: refDelete has just rebuilt REF from the live array and knows
     it is the whole set, and a future boot-time sweep would know it is not.
     Absent the assurance the old refusal stands, which keeps the safe default
     for anything added later that forgets to think about it. */
  if (!Array.isArray(bodies)) return 0;
  if (!bodies.length && !(opts && opts.authoritative === true)) return 0;
  const live = Object.create(null);
  const re = /!\[[^\]]*\]\(refimg:\/\/([^)\s]+)\)/g;
  for (const b of bodies || []) {
    let m; re.lastIndex = 0;
    while ((m = re.exec(String(b || '')))) live[m[1]] = 1;
  }
  const gone = keys().filter(k => k.indexOf(PREFIX) === 0 && !live[k] && !isStaged(k));
  gone.forEach(drop);
  return gone.length;
}

/* ── a figure's address and size, wherever it is kept (roadmap E1, part 7n) ─────────────────────────────────────
   app/systole.html's refImgSrc() and refImgSize(), each body as it stood, the page's names reached through env
   (REF_IMG_ENV): REF_IMGS (the build's figures, which the split build replaces), RefAssets (this module, or undefined)
   and ImageSize, by getter. The build's figures and your imported ones share the refimg:// namespace and differ only in
   where they are kept. A figure's width and height are read from its own header once for each picture a key names, and
   kept here (REF_IMG_SIZE), which only size() reads. */
function src(key,env){
  const baked=(typeof env.REF_IMGS!=='undefined'&&env.REF_IMGS[key])||'';
  if(baked) return baked;
  return (typeof env.RefAssets!=='undefined'&&env.RefAssets.get(key))||'';
}
const REF_IMG_SIZE=new Map();
function size(key,src,env){
  const had=REF_IMG_SIZE.get(key);
  if(had&&had.src===src) return had.z;
  const z=env.ImageSize.of(src);
  REF_IMG_SIZE.set(key,{src,z});
  return z;
}
/* Moved from the page in E1, part 7p, each as it stood (undoing the renames gives back the shell's text exactly), handed
   APEX_WIRE_ENV: REF(), extractRefImages(body), refImgSrc(key), AI_GROUNDED() and refFiguresForHits(hits, cap), an arrow
   into the page's name, so a suite that replaces it from inside the page (verify-chat) still counts what reaches it.
     figuresForHits(hits, cap, env)   every figure carried by the notes this turn drew on, each once, cap of them (4 when
                                      none is given): { key, caption, dataUrl, noteTitle } (the page's refFiguresForHits)
     imagesForHits(hits, env)         what rides on the request: those figures in grounded mode only (refImagesForHits) */
/* Every figure carried by the notes this turn drew on. No mode gate: what is
   worth showing and what is worth paying to send are different questions, and
   conflating them is why the figures were invisible. */
const forProvider=Symbol('provider figures');
function figuresForHits(hits,cap,env){
  const out=[]; const seen=Object.create(null);
  for(const h of (hits||[])){
    if(!h||h.kind!=='r') continue;
    const r=env.REF().find(x=>x.id===h.id); if(!r) continue;
    const sending=h[forProvider];
    let body=r.body;
    if(sending){
      if(!Array.isArray(h.figures)||!h.figures.length||h.title!==(r.title||'Untitled note')) continue;
      // A matching key and caption can survive a changed recommendation
      // or publication. Only scan the original, still matching span.
      // Older rows are readable locally but cannot authorize a new send.
      if(typeof h.attribution!=='string'||!root.ApexContext||typeof root.ApexContext.readPassage!=='function') continue;
      body=root.ApexContext.readPassage({...h,label:String(h.title).slice(0,160)},[r]);
      if(!body) continue;
    }
    for(const img of env.extractRefImages(body)){
      if(sending&&!h.figures.some(f=>f.key===img.key&&f.caption===img.caption))continue;
      if(seen[img.key]) continue;               // two notes may cite one figure
      const dataUrl=env.refImgSrc(img.key);
      if(!dataUrl) continue;
      seen[img.key]=1;
      out.push({key:img.key, caption:img.caption, dataUrl, noteTitle:r.title});
      if(out.length>=(cap||4)) return out;
    }
  }
  return out;
}
/* What actually rides on the request. Still grounded-mode only: an image costs
   tokens on every turn, and the free tiers this app is aimed at are metered in
   tokens per minute. Rendering the same figure costs nothing, so the panel
   shows it either way. */
function imagesForHits(hits,env){
  if(!env.AI_GROUNDED())return [];
  // The local strip still has access to all of the note's figures.
  return env.refFiguresForHits((hits||[]).map(h=>({...h,[forProvider]:true})),4);
}

root.RefAssets = { ready, add, get, has, keys, count, bytes, drop, sweep, flush, pending,
                   backup, validateBackup, restoreBackup, finishRestore, isStaged, hasStaged, openInfo, OPEN_TIMEOUT_MS,
                   isImageName, mimeFor, hashBytes, PREFIX, src, size, figuresForHits, imagesForHits };

})(typeof window !== 'undefined' ? window : this);
