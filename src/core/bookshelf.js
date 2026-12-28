/* ═════════════════════════════════════════════
   bookshelf.js — one textbook of the reader's own, kept on this device and searched on it (docs/BOOK.md).

   The file is the one tools/apex_book.py writes from the owner's finished index. Nothing here sends it anywhere: it is
   in no build, no backup and no note, and Apex is never handed it. tests/verify-bookshelf-pure.js holds what follows.

     read(text)            the file's text as a book, or an Error whose message says what is wrong with it:
                           { title, chapters, sections, passages }, each passage
                           [chapter, section, page, kind, label, confirmed, text], the first two by position
     job(book)             an index about to be made; step(job, n) reads n passages more, and answers the index when
                           the last is read, else null, so a page can draw between
     search(index, q, n)   the n best passages, [{ i, score }], best first; [] when no word of q is in the book
     words(q)              the terms of q, as marks and excerpts look for them
     excerpt(text, ws, n)  the n characters or so of a passage that hold the most of the terms ws
     marked(text, ws, e)   the text escaped by e, with the words whose terms are in ws inside <mark>
     save(text), load(), clear()
                           the file's text in this device's own database (systole-book). save answers once it is
                           committed; the book there before stays until then. load answers null when there is none

   RANKING. BM25 over Terms.tok's stems, the chapter and section counted twice, because a heading often holds the
   subject that the passage under it only calls "it". A last word the book has never seen stands for the words it
   begins, so results come while a word is still being typed.

   The text is kept as one string, not as records: what is read back passes the same read() as what was picked, so a
   damaged copy is refused and never half searched. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const FORMAT = 'systole-book', K1 = 1.5, B = 0.3, HEADING = 2, PREFIX_MIN = 4;
/* 530, the electronic 530.e2, or the two pages a sentence runs over: 530–531. */
const PAGE = /^[1-9]\d*(\.e[1-9]\d*)?(–[1-9]\d*(\.e[1-9]\d*)?)?$/;
/* A Greek letter is searched by its name, so beta finds the book's β, and a letter with an accent as the letter alone. */
const GREEK = { 'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'κ': 'kappa', 'λ': 'lambda', 'μ': 'mu', 'π': 'pi', 'τ': 'tau', 'ω': 'omega' };
const tok = s => root.Terms.tok(String(s).toLowerCase().replace(/[αβγδκλμπτω]/g, c => GREEK[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, ''));

function read(text) {
  let d;
  try { d = JSON.parse(text); } catch (_) { d = null; }
  if (!d || d.format !== FORMAT) throw new Error('This is not a book file. Choose the one that apex_book wrote.');
  if (d.version !== 1) throw new Error('This book file is from a newer version. Update Systole and try again.');
  const names = a => Array.isArray(a) && a.every(s => typeof s === 'string' && s);
  const at = (i, a) => Number.isInteger(i) && i >= 0 && i < a.length;
  const good = typeof d.title === 'string' && d.title && names(d.chapters) && names(d.sections) &&
    Array.isArray(d.passages) && d.passages.length > 0 && d.passages.every(p => Array.isArray(p) && p.length === 7 &&
      at(p[0], d.chapters) && at(p[1], d.sections) && PAGE.test(p[2]) &&
      (p[3] === 0 || p[3] === 1 || p[3] === 2) && typeof p[4] === 'string' && (p[5] === 0 || p[5] === 1) &&
      typeof p[6] === 'string' && p[6]);
  if (!good) throw new Error('This book file is damaged. Copy it to this device again.');
  return { title: d.title, chapters: d.chapters, sections: d.sections, passages: d.passages };
}

function job(book) { return { book, i: 0, post: new Map(), len: [], total: 0 }; }

function step(j, n) {
  const book = j.book, all = book.passages, end = Math.min(all.length, j.i + n);
  for (; j.i < end; j.i++) {
    const p = all[j.i], tf = new Map();
    const head = tok(book.chapters[p[0]] + ' ' + book.sections[p[1]] + ' ' + p[4]), body = tok(p[6]);
    for (const t of head) tf.set(t, (tf.get(t) || 0) + HEADING);
    for (const t of body) tf.set(t, (tf.get(t) || 0) + 1);
    tf.forEach((f, t) => { const ps = j.post.get(t); if (ps) ps.push(j.i, f); else j.post.set(t, [j.i, f]); });
    const len = head.length * HEADING + body.length;
    j.len.push(len); j.total += len;
  }
  return j.i < all.length ? null : { post: j.post, len: j.len, avg: j.total / all.length, vocab: null };
}

/* The postings of every word that a half-typed one begins, as if they were one word. */
function begun(ix, t) {
  if (!ix.vocab) ix.vocab = Array.from(ix.post.keys()).sort();
  const V = ix.vocab, f = new Map();
  let lo = 0, hi = V.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (V[m] < t) lo = m + 1; else hi = m; }
  for (; lo < V.length && V[lo].startsWith(t); lo++) {
    const ps = ix.post.get(V[lo]);
    for (let k = 0; k < ps.length; k += 2) f.set(ps[k], (f.get(ps[k]) || 0) + ps[k + 1]);
  }
  const out = [];
  f.forEach((n, i) => out.push(i, n));
  return out;
}

function search(ix, query, limit) {
  const N = ix.len.length, score = new Map(), ts = Array.from(new Set(tok(query)));
  ts.forEach((t, at) => {
    const ps = ix.post.get(t) || (at === ts.length - 1 && t.length >= PREFIX_MIN ? begun(ix, t) : []);
    const n = ps.length / 2, idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
    for (let k = 0; k < ps.length; k += 2) {
      const i = ps[k], f = ps[k + 1];
      score.set(i, (score.get(i) || 0) + idf * f * (K1 + 1) / (f + K1 * (1 - B + B * ix.len[i] / ix.avg)));
    }
  });
  const out = [];
  score.forEach((s, i) => out.push({ i, score: s }));
  return out.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit);
}

const words = q => Array.from(new Set(tok(q)));
/* A word of the text is one looked for when a term of it is, or begins with a last word half typed. */
function wanted(w, ws) {
  const last = ws[ws.length - 1];
  return tok(w).some(t => ws.indexOf(t) >= 0 || (last.length >= PREFIX_MIN && t.startsWith(last)));
}
const WORD = /[A-Za-z0-9₀-₉+/\u00c0-\u024f\u0300-\u036f\u03b1-\u03c9-]+/g;

function excerpt(text, ws, size) {
  if (text.length <= size) return text;
  const hits = [];
  if (ws.length) text.replace(WORD, (w, at) => { if (wanted(w, ws)) hits.push([at, w.toLowerCase()]); return w; });
  let from = 0, best = 0;
  for (let a = 0; a < hits.length; a++) {
    const seen = new Set();
    for (let b = a; b < hits.length && hits[b][0] < hits[a][0] + size - 60; b++) seen.add(hits[b][1]);
    if (seen.size > best) { best = seen.size; from = hits[a][0]; }
  }
  from = Math.max(0, Math.min(from - 40, text.length - size));
  if (from) from = text.indexOf(' ', from) + 1;
  const cut = text.slice(from, from + size);
  return (from ? '…' : '') + (from + size < text.length ? cut.replace(/\s+\S*$/, '') + '…' : cut);
}

function marked(text, ws, e) {
  if (!ws.length) return e(text);
  let out = '', at = 0;
  text.replace(WORD, (w, i) => {
    if (wanted(w, ws)) { out += e(text.slice(at, i)) + '<mark>' + e(w) + '</mark>'; at = i + w.length; }
    return w;
  });
  return out + e(text.slice(at));
}

const DB = 'systole-book', VERSION = 1, STORE = 'book', OPEN_MS = 4000;

function open() {
  return new Promise((resolve, reject) => {
    let late = false;
    const timer = setTimeout(() => { late = true; reject(new Error('the book database did not open')); }, OPEN_MS);
    const r = root.indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE); };
    r.onerror = () => { clearTimeout(timer); reject(r.error); };
    r.onsuccess = () => {
      if (late) { r.result.close(); return; }
      clearTimeout(timer); r.result.onversionchange = () => r.result.close(); resolve(r.result);
    };
  });
}
function within(mode, work) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode), r = work(t.objectStore(STORE));
    t.oncomplete = () => resolve(r.result);
    t.onerror = t.onabort = () => reject(t.error || new Error('the book was not kept'));
  }).then(v => { db.close(); return v; }, err => { db.close(); throw err; }));
}
const save = text => within('readwrite', s => s.put(text, 'text'));
const load = () => within('readonly', s => s.get('text')).then(v => v === undefined ? null : v);
const clear = () => within('readwrite', s => s.clear());

root.Bookshelf = { read, job, step, search, words, excerpt, marked, save, load, clear, DB };

})(typeof window !== 'undefined' ? window : this);
