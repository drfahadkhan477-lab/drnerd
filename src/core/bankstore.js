/* ═══════════════════════════════════════════════════════════════════════════
   bankstore.js — the question bank kept on the device, for the code-only
   deploy.

   A build made with scripts/build-pwa.js --no-content ships no bank: the host
   serves code, and the licensed questions and figures live only here, in
   this browser's IndexedDB, imported from a package the owner made on their
   own laptop (tools/pack-content.js). The loader in that build asks load()
   first; with nothing imported it shows the import screen instead of the
   "could not load" splash.

   ITS OWN DATABASE, NOT store.js's. Progress, ink, notes and chats are the
   fellow's; the bank is replaceable. Keeping them apart means a new import
   can never touch a single review or stroke — progress is keyed by question
   id, so it carries over to a re-imported bank of the same questions.

   ONE TRANSACTION PER IMPORT. The new generation's bank and every figure are
   written, the active pointer is moved to it and the old generation deleted,
   all inside one IndexedDB readwrite transaction — which commits whole or not
   at all. A failed import (quota, a tab closed mid-way) leaves the previous
   bank active and untouched; there is no moment with half of each.

   FIGURES ARE BLOBS, SERVED AS blob: URLS. Held by the browser, not the tab's
   heap, which is the whole reason the split build exists; IMGS gets the same
   id → [url] shape it always had, so buildFigures() is untouched. The tutor's
   figure path fetches those URLs to send them — scripts/csp.js lists blob: in
   connect-src for exactly that.

   UNLESS THE BROWSER WILL NOT STORE A BLOB. WebKit refuses Blobs in IndexedDB
   in an ephemeral session — Safari's Private Browsing, and every Playwright
   WebKit context — and the transaction fails rather than the put. The first
   WebKit run of verify-bankstore found it: "the import did not commit", on a
   package Chromium stores. So a refused Blob import is retried once, whole,
   with each file stored as { t: type, b: ArrayBuffer }, which every engine
   can store; load() turns either shape into a Blob. The Blob form stays
   first, because it keeps figures out of the tab's heap on the device that
   matters, and the fallback costs that only where the Blob form cannot work.

   AND A REFUSAL CAN BE SILENCE. On a later WebKit run the Blob transaction
   neither completed nor failed: the import never reported, and the next
   save waited on it until the job was killed at its time limit. A retry on
   failure cannot help with a failure that never arrives. So before an
   import, one byte is written as a Blob in a store of its own ('probe', so
   a hung probe blocks nothing the import needs), and if that has not
   committed within a few seconds the import is made as plain bytes. The
   retry on a refused transaction stays, for a refusal that does arrive.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';

const DB = 'systole-bank', VERSION = 2, OPEN_TIMEOUT_MS = 4000;

function open(idb, openMs) {
  return new Promise((resolve, reject) => {
    let r, settled = false;
    const ms = openMs > 0 ? openMs : OPEN_TIMEOUT_MS;
    const fail = err => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };
    const timer = setTimeout(() => fail(new Error('opening the bank database timed out')), ms);
    try { r = (idb || root.indexedDB).open(DB, VERSION); }
    catch (e) { return fail(e || new Error('could not open the bank database')); }
    r.onupgradeneeded = () => {
      const d = r.result;
      d.onversionchange = () => { try { d.close(); } catch (_) {} };
      for (const s of ['meta', 'bank', 'figs', 'probe']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
    };
    r.onsuccess = () => {
      const d = r.result;
      if (settled) { try { d.close(); } catch (_) {} return; }
      settled = true;
      clearTimeout(timer);
      d.onversionchange = () => { try { d.close(); } catch (_) {} };
      resolve(d);
    };
    r.onerror = () => fail(r.error || new Error('could not open the bank database'));
    r.onblocked = () => fail(new Error('the bank database upgrade is blocked by another tab'));
  });
}
const req = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const done = t => new Promise((resolve, reject) => {
  t.oncomplete = () => resolve();
  t.onerror = () => reject(t.error || new Error('the import did not commit'));
  t.onabort = () => reject(t.error || new Error('the import was aborted'));
});
const range = gen => root.IDBKeyRange.bound(gen + '/', gen + '/￿');

/* verdict: what BankPack.validate() returned, ok. */
async function save(verdict, opts) {
  if (!verdict || !verdict.ok) throw new Error('refusing to store a package that did not validate');
  const o = opts || {};
  if (o.buffers) return saveAs(verdict, o, true);
  if (!(await blobsCommit(o))) return saveAs(verdict, o, true);
  try { return await saveAs(verdict, o, false); }
  catch (e) {
    if (o.failAfterWrites) throw e;           // an interruption the caller asked for is not a refused Blob
    return saveAs(verdict, o, true);
  }
}
/* Does a Blob put commit here, within o.probeMs (default 4 s)? A failure, an
   abort or silence all answer no. */
async function blobsCommit(o) {
  const db = await open(o.idb, o.openMs);
  try {
    return await new Promise(resolve => {
      let t, timer;
      const end = v => { clearTimeout(timer); resolve(v); };
      try { t = db.transaction('probe', 'readwrite'); } catch (_) { return resolve(false); }
      timer = setTimeout(() => { try { t.abort(); } catch (_) {} resolve(false); }, o.probeMs || 4000);
      t.oncomplete = () => end(true);
      t.onerror = () => end(false);
      t.onabort = () => end(false);
      try { const s = t.objectStore('probe'); s.put(new root.Blob([new Uint8Array([1])]), 'p'); s.delete('p'); }
      catch (_) { end(false); }
    });
  } finally { db.close(); }
}
const asStored = (bytes, type, buffers) => buffers
  ? { t: type, b: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
  : new root.Blob([bytes], { type });
const asBlob = v => (v && v.b !== undefined && !(v instanceof root.Blob)) ? new root.Blob([v.b], { type: v.t || '' }) : v;

async function saveAs(verdict, o, buffers) {
  const db = await open(o.idb, o.openMs);
  try {
    const t = db.transaction(['meta', 'bank', 'figs'], 'readwrite');
    const finished = done(t);
    finished.catch(() => {});                  // observed here; awaited below, so a failure is thrown, never unhandled
    const meta = t.objectStore('meta'), bank = t.objectStore('bank'), figs = t.objectStore('figs');
    const old = await req(meta.get('active'));
    /* A generation no stored bank uses, chosen INSIDE this transaction. The
       timestamp alone was the name, so two imports in one millisecond (the
       `now` option, a coarse clock, two tabs) wrote into one namespace, and
       the second never removed what the first had and it lacked: its meta
       said one figure and no extras, its load returned the first's too.
       Readwrite transactions on these stores never overlap, in this tab or
       another, so a name found free here is still free when this commits.
       The bank record is enough to look at: a generation's figures are only
       ever written and deleted in the same transaction as its record. */
    const stamp = 'g' + (o.now || Date.now());
    let gen = stamp;
    for (let n = 1; await req(bank.count(gen)); n++) gen = stamp + '-' + n;
    bank.put({ questions: verdict.questions, manifest: verdict.manifest }, gen);
    for (const f of verdict.figures) figs.put(asStored(f.bytes, f.type, buffers), gen + '/' + f.name);
    /* The notes' seed and figure files, beside the figures and in the same
       generation, so they commit, replace and roll back with the bank. */
    for (const x of (verdict.extras || [])) figs.put(asStored(x.bytes, x.type, buffers), gen + '/extra/' + x.name);
    if (o.failAfterWrites) { t.abort(); await finished; }   // for the suite: an interrupted import changes nothing
    meta.put({ gen, questions: verdict.questions.length, figures: verdict.figures.length, extras: (verdict.extras || []).length, stored: buffers ? 'buffers' : 'blobs' }, 'active');
    if (old && old.gen && old.gen !== gen) { bank.delete(old.gen); figs.delete(range(old.gen)); }
    await finished;
    return { gen, questions: verdict.questions.length, figures: verdict.figures.length, extras: (verdict.extras || []).length, stored: buffers ? 'buffers' : 'blobs' };
  } finally { db.close(); }
}

/* → null when nothing is imported; else { questions, imgs, figures }. */
async function load(opts) {
  const o = opts || {};
  const db = await open(o.idb, o.openMs);
  try {
    const t = db.transaction(['meta', 'bank', 'figs'], 'readonly');
    const active = await req(t.objectStore('meta').get('active'));
    if (!active || !active.gen) return null;
    const rec = await req(t.objectStore('bank').get(active.gen));
    if (!rec || !Array.isArray(rec.questions)) return null;
    const fs = t.objectStore('figs');
    const keys = await req(fs.getAllKeys(range(active.gen)));
    const blobs = await req(fs.getAll(range(active.gen)));
    const makeURL = o.makeURL || (b => root.URL.createObjectURL(b));
    const url = {}, extras = {};
    keys.forEach((k, i) => {
      const name = String(k).slice(active.gen.length + 1);
      const b = asBlob(blobs[i]);
      if (name.indexOf('extra/') === 0) extras[name.slice(6)] = b;   // kept as Blobs: served by the loader, not as <img>
      else url[name] = makeURL(b);
    });
    const imgs = {};
    for (const q of rec.questions) if (q.figs && q.figs.length) imgs[q.id] = q.figs.map(f => url[f]).filter(Boolean);
    return { questions: rec.questions, imgs, figures: Object.keys(url).length, extras, manifest: rec.manifest || null };
  } finally { db.close(); }
}

async function clear(opts) {
  const o = opts || {};
  const db = await open(o.idb, o.openMs);
  try {
    const t = db.transaction(['meta', 'bank', 'figs'], 'readwrite');
    const finished = done(t);
    for (const s of ['meta', 'bank', 'figs']) t.objectStore(s).clear();
    await finished;
  } finally { db.close(); }
}

root.BankStore = { save, load, clear, DB, OPEN_TIMEOUT_MS };

})(typeof window !== 'undefined' ? window : this);
