/* ═════════════════════════════════════════════
   figureshelf.js — the pictures of the reader's own textbook, kept on this device (docs/BOOK.md, "Its pictures").

   The file is the one tools/apex_figures.py cuts from the owner's PDF: a mark, the length of a header, the header, then
   the pictures one after another. It is far larger than the book, so it is never read whole: a few pictures at a time
   go from the file to this device's own database (systole-figures), each checked against its sum on the way. Nothing
   here sends anything anywhere, it is in no build and no backup, and Apex is never handed it.

     head(file)            the file's list, or an Error whose message says what is wrong with it:
                           { title, type, at, pics }, each [name, page, width, height, bytes, sha256]
     add(file, tell)       keeps every picture, telling tell(done, of) as it goes, and answers the list. The pictures
                           already kept stay available while a new copy is staged. The final transaction publishes
                           the new list and removes the previous copy together.
     load()                the list of what is kept, or null
     blob(list, i)         picture i as a Blob
     names(list, book)     a Map from a name to the numbers of its pictures, in page order. With a book, only the pictures it
                           names on that printed page, and one that a figure goes on to: the page before or after such a one
     called(text, map)     the names in map that the text calls: "Figs. 12.3 and 12.4", "eTable 10.1"
     clear()

   ES2015; Safari 13.4 is the floor, where a WebP is not drawn: the viewer then says that the picture would not load.
   tests/verify-book-pure.js and tests/verify-book.js hold it.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const MARK = 'SYSFIGS1', FORMAT = 'systole-figures', DB = 'systole-figures', VERSION = 1, BATCH = 8 << 20, OPEN_MS = 15000;
const damaged = () => new Error('This picture file is damaged. Copy it to this device again.');

function bytes(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('The file could not be read. Copy it to this device and try again.'));
    r.readAsArrayBuffer(blob);
  });
}

const text = v => typeof v === 'string' && !!v;
const whole = v => Number.isInteger(v) && v > 0;
function head(file) {
  return bytes(file.slice(0, 12)).then(b => {
    const v = new DataView(b);
    if (b.byteLength < 12 || String.fromCharCode.apply(null, new Uint8Array(b, 0, 8)) !== MARK)
      throw new Error('This is not a picture file. Choose the one that apex_figures wrote.');
    const n = v.getUint32(8, true);
    if (n > file.size - 12) throw damaged();
    return bytes(file.slice(12, 12 + n)).then(h => {
      let d;
      try { d = JSON.parse(new TextDecoder().decode(h)); } catch (_) { throw damaged(); }
      if (!d || d.format !== FORMAT) throw damaged();
      if (d.version !== VERSION) throw new Error('This picture file is from a newer version. Update Systole and try again.');
      const good = text(d.title) && /^image\/(webp|jpeg|png)$/.test(d.type) && Array.isArray(d.pictures) && d.pictures.length > 0 &&
        d.pictures.every(p => Array.isArray(p) && text(p[0]) && text(p[1]) && whole(p[2]) && whole(p[3]) && whole(p[4]) && /^[0-9a-f]{64}$/.test(p[5]));
      if (!good || 12 + n + d.pictures.reduce((all, p) => all + p[4], 0) !== file.size) throw damaged();
      if (d.pdf_sha256 != null && (typeof d.pdf_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(d.pdf_sha256))) throw damaged();
      return { title: d.title, pdf_sha256: d.pdf_sha256, type: d.type, at: 12 + n, pics: d.pictures };
    });
  });
}

function open() {
  return new Promise((resolve, reject) => {
    let late = false;
    const timer = setTimeout(() => { late = true; reject(new Error('the picture database did not open')); }, OPEN_MS);
    const r = root.indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => { const d = r.result; for (const s of ['list', 'pics']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
    r.onerror = () => { clearTimeout(timer); reject(r.error); };
    r.onsuccess = () => {
      if (late) { r.result.close(); return; }
      clearTimeout(timer); r.result.onversionchange = () => r.result.close(); resolve(r.result);
    };
  });
}
function run(db, mode, work) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(['list', 'pics'], mode), r = work(t.objectStore('list'), t.objectStore('pics'), t);
    t.oncomplete = () => resolve(r && r.result);
    t.onerror = t.onabort = () => reject(t.error || new Error('the pictures were not kept'));
  });
}
const within = work => open().then(db => work(db).then(v => { db.close(); return v; }, err => { db.close(); throw err; }));

/* The sum of each picture, where this page may ask for one: crypto.subtle is only on https and this machine. */
function sound(part, pics) {
  const c = root.crypto && root.crypto.subtle;
  if (!c) return Promise.resolve();
  return Promise.all(pics.map(p => c.digest('SHA-256', part.slice(p.from, p.from + p.n)))).then(sums => sums.forEach((s, i) => {
    if (Array.from(new Uint8Array(s), b => ('0' + b.toString(16)).slice(-2)).join('') !== pics[i].sum) throw damaged();
  }));
}

/* Older libraries use bare picture numbers. New ones group their keys by
   import so an unfinished copy cannot overwrite any displayed picture. */
const pictureKey = (copy, i) => copy ? [copy, i] : i;
function discard(s, copy) {
  const keys = root.IDBKeyRange.bound(pictureKey(copy, 0), pictureKey(copy, Number.MAX_SAFE_INTEGER));
  s.delete(keys);
}

/* Queue the writes in the read's event callback, while the transaction is
   active. Awaiting a promise between IndexedDB requests can close it on Safari. */
function afterRead(store, key, work) {
  const r = store.get(key);
  r.onsuccess = () => work(r.result);
}

function add(file, tell) {
  return head(file).then(list => within(db => {
    const copy = Array.from(root.crypto.getRandomValues(new Uint32Array(4))).join('-');
    list.copy = copy;
    const pending = work => run(db, 'readwrite', (l, s, t) =>
      afterRead(l, 'pending', key => work(key, l, s, t)));
    const stage = work => pending((key, l, s, t) => {
      if (key !== copy) t.abort();                    // another import or removal took its place
      else work(l, s);
    });
    const publish = () => stage((l, s) => afterRead(l, 'list', previous => {
      if (previous) discard(s, previous.copy);
      l.delete('pending');
      l.put(list, 'list');
    })).then(() => list);

    let i = 0, at = list.at;
    const next = () => {
      if (i === list.pics.length) return publish();
      const pics = [], from = at;
      do { const p = list.pics[i]; pics.push({ i, from: at - from, n: p[4], sum: p[5] }); at += p[4]; i++; }
      while (i < list.pics.length && at - from + list.pics[i][4] <= BATCH);
      return bytes(file.slice(from, at)).then(part => sound(part, pics)
        .then(() => stage((l, s) => pics.forEach(p => s.put(part.slice(p.from, p.from + p.n), pictureKey(copy, p.i))))))
        .then(() => { if (tell) tell(i, list.pics.length); return next(); });
    };
    return pending((key, l, s) => {
      if (key) discard(s, key);                      // reclaim an abandoned or superseded copy
      l.put(copy, 'pending');
    }).then(next).catch(err => pending((key, l, s) => {
      if (key === copy) {
        discard(s, copy);
        l.delete('pending');
      }
    }).catch(() => {}).then(() => { throw err; }));
  }));
}
const load = () => within(db => run(db, 'readonly', l => l.get('list'))).then(v => v || null);
const blob = (list, i) => within(db => run(db, 'readonly', (l, p) => p.get(pictureKey(list.copy, i))))
  .then(b => { if (!b) throw new Error('The picture is not on this device.'); return new Blob([b], { type: list.type }); });
const clear = () => within(db => run(db, 'readwrite', (l, p) => { l.clear(); p.clear(); }));

/* A printed page as its number and its electronic one: "701.e2" is [701, 2], "702" is [702, 0]. */
const printed = page => { const p = /^([1-9]\d*)(?:\.e([1-9]\d*))?$/.exec(page); return p && [+p[1], +(p[2] || 0)]; };
/* Whether b is the page after a. last: the last electronic page that is known of each number, which stands before the next one. */
const after = (a, b, last) => !!a && !!b && (a[0] === b[0] ? b[1] === a[1] + 1 : b[0] === a[0] + 1 && !b[1] && a[1] === (last.get(a[0]) || 0));
function names(list, book) {
  const m = new Map(), pages = new Map(), last = new Map();
  if (book) {
    if (book.pdf_sha256 && book.pdf_sha256 !== list.pdf_sha256) return m;
    const known = page => { for (const one of page.split('–')) { const p = printed(one); if (p && p[1] > (last.get(p[0]) || 0)) last.set(p[0], p[1]); } };
    for (const p of book.passages) {
      known(p[2]);
      if (!p[3] || !p[4]) continue;
      if (!pages.has(p[4])) pages.set(p[4], new Set());
      pages.get(p[4]).add(p[2]);
    }
    list.pics.forEach(p => known(p[1]));
  }
  const cited = ([name, page]) => pages.has(name) && pages.get(name).has(page), sure = new Map();
  if (book) list.pics.forEach(p => { if (cited(p)) { if (!sure.has(p[0])) sure.set(p[0], []); sure.get(p[0]).push(printed(p[1])); } });
  /* tools/apex_figures.py keeps a figure's next page too, though the book has the passage under the first alone. */
  const goesOn = ([name, page]) => { const at = printed(page); return (sure.get(name) || []).some(p => after(p, at, last) || after(at, p, last)); };
  list.pics.forEach((p, i) => {
    const name = p[0];
    if (book && !cited(p) && !goesOn(p)) return;
    if (!m.has(name)) m.set(name, []);
    m.get(name).push(i);
  });
  return m;
}
const CALL = /\b(e?)(Tables?|Fig(?:ure)?s?)\.?\s+((?:e?\d+[A-Z]?\.\d+[A-Z]?(?:(?:\s*(?:,|and|to|through|or|&|-|–))+\s*(?=e?\d))*)+)/g;
/* "12.3 to 12.6" calls the two between as well. */
function called(str, map) {
  const out = [];
  const put = n => { if (map.has(n) && out.indexOf(n) < 0) out.push(n); };
  str.replace(CALL, (_, e, kind, list) => {
    const name = /^T/.test(kind) ? 'Table ' : 'Figure ';
    let last = null, to = 0;
    list.replace(/(e?)(\d+[A-Z]?)\.(\d+)([A-Z]?)/g, (all, e2, ch, n, tail, at) => {
      const pre = (e || e2) + name + ch + '.', through = last && last.pre === pre && /^\s*(?:to|through|-|–)\s*$/.test(list.slice(to, at));
      if (through && +n - last.n < 12) for (let k = last.n + 1; k < +n; k++) put(pre + k);
      put(pre + n + tail);
      if (tail) put(pre + n);                              // panel A of a figure is that figure
      last = { pre, n: +n }; to = at + all.length;
      return all;
    });
    return _;
  });
  return out;
}

root.Figureshelf = { head, add, load, blob, names, called, clear, DB };

})(typeof window !== 'undefined' ? window : this);
