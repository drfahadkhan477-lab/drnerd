/* ═════════════════════════════════════════════
   bookshelf.js — one textbook of the reader's own, kept on this device and searched on it (docs/BOOK.md).

   The file is the one tools/apex_book.py writes from the owner's finished index. Nothing here sends it anywhere: it is
   in no build, no backup and no note, and Apex is never handed it. tests/verify-bookshelf-pure.js holds what follows.

     read(text)            the file's text as a book, or an Error whose message says what is wrong with it:
                           { title, chapters, sections, passages, short, says, sense }, each passage
                           [chapter, section, page, kind, label, confirmed, text], the first two by position.
                           The last three are {}, {} and null where the file does not carry them
     job(book)             an index about to be made; step(job, n) reads n passages more, and answers the index when
                           the last is read, else null, so a page can draw between
     search(index, q, n)   the n best passages, [{ i, score }], best first; [] when no word of q is in the book
     answer(index, q, n)   up to n passages' own sentences that say the most of what q asks, [{ i, text }], best first;
                           [] when none of the best passages says enough of it to be shown as an answer
     short(book, q)        the abbreviations in q that the book writes out, [[abbreviation, words]]
     words(q, index)       the terms of q, as marks and excerpts look for them
     excerpt(text, ws, n)  the n characters or so of a passage that hold the most of the terms ws
     marked(text, ws, e)   the text escaped by e, with the words whose terms are in ws inside <mark>
     save(text), load(), clear()
                           the file's text in this device's own database (systole-book). save answers once it is
                           committed; the book there before stays until then. load answers null when there is none

   RANKING. BM25 over Terms.tok's stems, the chapter and section counted twice, because a heading often holds the
   subject that the passage under it only calls "it". A last word the book has never seen stands for the words it
   begins, so results come while a word is still being typed. An everyday phrase also stands, at LAY of a typed word's
   weight, for the book's own: "blood thinners" for anticoagulants (says, in the file). An abbreviation of one sense
   brings its words at FULL, which is low because a passage that uses it mostly gives both.
   Where the file carries sense, half of the score is by meaning. tools/apex_sense.py had a model weigh, once, the words
   that stand for each passage, said there or not. Here a question is cut into the same words and they are added up, so
   no model runs on this device.

   ANSWER. Nothing is written: it is the sentences of the best passages, whole, chosen by how much of the question each
   says. A heading over a sentence, or the sentence after it, counts for part. Under ENOUGH, no answer is offered.

   The text is kept as one string, not as records: what is read back passes the same read() as what was picked, so a
   damaged copy is refused and never half searched. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const FORMAT = 'systole-book', K1 = 1.5, B = 0.3, HEADING = 2, PREFIX_MIN = 4;
const LAY = 0.7, FULL = 0.2, PHRASE = 5, SENSE = 0.5;
const FROM = 8, OVER = 0.6, AFTER = 0.7, FIGURE = 0.1, RANK = 0.5, SPAN = 600, SPAN_MIN = 40, ENOUGH = 0.45;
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
      typeof p[6] === 'string' && p[6]) && extras(d);
  if (!good) throw new Error('This book file is damaged. Copy it to this device again.');
  if (d.pdf_sha256 != null && (typeof d.pdf_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(d.pdf_sha256))) throw new Error('Invalid book fingerprint.');
  return { title: d.title, pdf_sha256: d.pdf_sha256, chapters: d.chapters, sections: d.sections, passages: d.passages, short: d.short || {}, says: d.says || {}, sense: d.sense || null };
}

/* What a file may carry besides its passages (tools/apex_book.py, tools/apex_sense.py): its abbreviations written out,
   everyday phrases with the book's own words for them, and the words that stand for each passage. */
function extras(d) {
  const w = d.sense, text = x => typeof x === 'string';
  const table = s => s === undefined || (s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).every(k => text(s[k]) && s[k]));
  return table(d.short) && table(d.says) &&
    (w === undefined || (w && [w.words, w.weights, w.lists].every(a => Array.isArray(a) && a.length === w.words.length) &&
      w.words.every(text) && w.weights.every(n => n >= 0) && w.lists.every(l => /^[A-Za-z0-9+/]*=*$/.test(l))));
}

/* A complete reference can be looked up by its label, including across continued pages. It may be typed or pasted as
   print has it: a plural, an "e" set apart, brackets around it, a full stop or a question mark after it. */
const LABEL = /^[\s([]*(?:(?:(e)[\s\-–—]*)?(fig(?:ure)?|table)s?\.?\s*)?(\d+[a-z]?)\s*[.\-–—]\s*(\d+[a-z]?)[\s.,:;?!)\]]*$/;
function referenceKey(text, kind) {
  const match = LABEL.exec(text.toLowerCase());
  if (!match || (!match[2] && !kind)) return '';
  const type = match[2] ? (match[2] === 'table' ? 'table' : 'figure') : (kind === 1 ? 'table' : 'figure');
  return (match[1] || '') + type + ' ' + match[3] + '.' + match[4];
}

function job(book) { return { book, i: 0, post: new Map(), references: new Map(), len: [], total: 0 }; }

function step(j, n) {
  const book = j.book, all = book.passages, end = Math.min(all.length, j.i + n);
  for (; j.i < end; j.i++) {
    const p = all[j.i], tf = new Map();
    const key = p[3] && referenceKey(p[4], p[3]);
    if (key) {
      if (!j.references.has(key)) j.references.set(key, []);
      j.references.get(key).push(j.i);
    }
    const head = tok(book.chapters[p[0]] + ' ' + book.sections[p[1]] + ' ' + p[4]), body = tok(p[6]);
    for (const t of head) tf.set(t, (tf.get(t) || 0) + HEADING);
    for (const t of body) tf.set(t, (tf.get(t) || 0) + 1);
    tf.forEach((f, t) => { const ps = j.post.get(t); if (ps) ps.push(j.i, f); else j.post.set(t, [j.i, f]); });
    const len = head.length * HEADING + body.length;
    j.len.push(len); j.total += len;
  }
  return j.i < all.length ? null : { book, post: j.post, references: j.references, len: j.len, avg: j.total / all.length, vocab: null, lay: null, pieces: null, held: new Map() };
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

/* The book's own words for the phrases of ts, longest first: [first, length, terms]. */
function phrases(ix, ts) {
  if (!ix.lay) {
    ix.lay = new Map();
    Object.keys(ix.book.says).forEach(k => { const t = tok(k).join(' '); if (t && !ix.lay.has(t)) ix.lay.set(t, ix.book.says[k]); });
  }
  const out = [];
  for (let n = ix.lay.size ? Math.min(PHRASE, ts.length) : 0; n > 0; n--) {
    for (let i = 0; i + n <= ts.length; i++) {
      const own = ix.lay.get(ts.slice(i, i + n).join(' '));
      if (own) out.push([i, n, tok(own)]);
    }
  }
  return out;
}
const rarity = (ix, n) => Math.log(1 + (ix.len.length - n + 0.5) / (n + 0.5));
const seenIn = (ix, t) => { const ps = ix.post.get(t); return ps ? ps.length / 2 : 0; };

/* The words of each abbreviation in q that has one sense: [its term, theirs]. */
const full = (ix, q) => short(ix.book, q).filter(s => !/ or /.test(s[1])).map(s => [tok(s[0])[0], tok(s[1])]);

function byWords(ix, ts, query) {
  const score = new Map(), weight = new Map(ts.map(t => [t, 1])), last = ts[ts.length - 1];
  phrases(ix, ts).forEach(p => p[2].forEach(t => { if (!weight.has(t)) weight.set(t, LAY); }));
  full(ix, query).forEach(s => s[1].forEach(t => { if (!weight.has(t)) weight.set(t, FULL); }));
  weight.forEach((w, t) => {
    const ps = ix.post.get(t) || (t === last && t.length >= PREFIX_MIN ? begun(ix, t) : []), idf = w * rarity(ix, ps.length / 2);
    for (let k = 0; k < ps.length; k += 2) {
      const i = ps[k], f = ps[k + 1];
      score.set(i, (score.get(i) || 0) + idf * f * (K1 + 1) / (f + K1 * (1 - B + B * ix.len[i] / ix.avg)));
    }
  });
  return score;
}

/* The question cut into the file's words: the longest that begins it, then the longest "##" one that goes on, and so
   on. A word that cannot be cut whole is left out. */
function cut(ix, query) {
  if (!ix.pieces) ix.pieces = new Map(ix.book.sense.words.map((w, i) => [w, i]));
  const out = new Set();
  (query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9\u03b1-\u03c9]+|[^\sa-z0-9\u03b1-\u03c9]/g) || []).forEach(w => {
    const found = [];
    for (let at = 0; at < w.length;) {
      let end = w.length, id;
      for (; end > at; end--) { id = ix.pieces.get((at ? '##' : '') + w.slice(at, end)); if (id !== undefined) break; }
      if (id === undefined) return;
      found.push(id); at = end;
    }
    found.forEach(id => out.add(id));
  });
  return out;
}
/* One word's passages: the step from the passage before in sevens of bits, low first, then a weight from 1 to 255. */
function list(ix, id) {
  let out = ix.held.get(id);
  if (!out) {
    const s = root.atob(ix.book.sense.lists[id]);
    out = [];
    for (let k = 0, i = 0; k < s.length; k++) {
      let step = 0, shift = 0, c = s.charCodeAt(k++);
      for (; c > 127; c = s.charCodeAt(k++)) { step += (c & 127) << shift; shift += 7; }
      i += step + (c << shift);
      out.push(i, s.charCodeAt(k));
    }
    ix.held.set(id, out);
  }
  return out;
}
function byMeaning(ix, query) {
  const score = new Map(), N = ix.len.length;
  cut(ix, query).forEach(id => {
    const w = ix.book.sense.weights[id], ps = w ? list(ix, id) : [];
    for (let k = 0; k < ps.length; k += 2) if (ps[k] < N) score.set(ps[k], (score.get(ps[k]) || 0) + w * ps[k + 1]);
  });
  return score;
}
const best = m => { let x = 0; m.forEach(v => { if (v > x) x = v; }); return x || 1; };

function search(ix, query, limit) {
  const exact = ix.references.get(referenceKey(query));
  if (exact) return exact.slice(0, limit).map(i => ({ i, score: 1 }));
  const ts = Array.from(new Set(tok(query))), a = byWords(ix, ts, query);
  /* One word half typed means nothing yet, and one that is nowhere in the book finds nothing. */
  const half = ts.length === 1 && !ix.post.has(ts[0]);
  let score = a;
  if (ix.book.sense && ts.length && !half) {
    const b = byMeaning(ix, query), A = best(a) / (1 - SENSE), M = best(b) / SENSE;
    score = new Map();
    a.forEach((v, i) => score.set(i, v / A));
    b.forEach((v, i) => score.set(i, (score.get(i) || 0) + v / M));
  }
  const out = [];
  score.forEach((s, i) => out.push({ i, score: s }));
  return out.sort((x, y) => y.score - x.score || x.i - y.i).slice(0, limit);
}

/* A table answers with a row, and other text with a sentence. */
const sentences = p => p[3] === 1 ? p[6].split('\n').slice(1) : p[6].replace(/([.!?\]])\s+(?=[A-Z(\u2022])/g, '$1\n').split('\n');

/* A recall card is a gap in a complete sentence from this passage. Keep
   numbers, units and comparison signs together. Never supply distractors. */
function recall(p, heading = '') {
  if (p[3] !== 0) return [];
  const cards = [], used = new Set(), visible = heading.toLowerCase();
  const skip = /^(?:between|without|because|another|therefore|however|following|including|usually|patients?|figure|table|chapter|section|during|should|these|those|which|through|although|before|after|either|within|treatment|associated)$/i;
  for (const line of sentences(p)) {
    const text = line.trim();
    if (text.length < 28 || text.length > 320 || /[|\t]/.test(text) || !/[.!?]$/.test(text)) continue;
    const words = text.match(/[A-Za-z]+/g) || [];
    if (words.length < 6) continue;
    const lower = text.toLowerCase();
    const candidates = words.filter(word => word.length >= 6 && !skip.test(word));
    candidates.sort((a, b) => b.length - a.length);
    for (const word of candidates) {
      const key = word.toLowerCase(), at = lower.indexOf(key);
      if (visible.includes(key) || used.has(key) || at !== lower.lastIndexOf(key)) continue;
      const before = text.slice(0, at), after = text.slice(at + word.length);
      if (!/\s$/.test(before) || !/^[\s,.;:!?]/.test(after) || /\d\s*$/.test(before)) continue;
      cards.push({ before, word, after });
      used.add(key);
      break;
    }
    if (cards.length === 3) break;
  }
  return cards;
}

function answer(ix, query, limit) {
  if (ix.references.has(referenceKey(query))) return [];
  const typed = Array.from(new Set(tok(query)));
  if (typed.length < 2) return [];
  const asked = typed.map(t => ({ t, own: null, w: rarity(ix, seenIn(ix, t)) }));
  phrases(ix, typed).forEach(([at, n, own]) => asked.slice(at, at + n).forEach(a => { a.own = own; }));
  full(ix, query).forEach(([t, own]) => asked.forEach(a => { if (a.t === t) a.own = own; }));
  /* What the book says another way weighs as the book's own word does. */
  asked.forEach(a => { if (a.own) a.w = Math.min(a.w, Math.max.apply(null, a.own.map(t => rarity(ix, seenIn(ix, t))))); });
  const total = asked.reduce((n, a) => n + a.w, 0), hits = search(ix, query, FROM), out = [];
  const says = (set, a) => set.has(a.t) || (a.own && a.own.every(t => set.has(t)));
  hits.forEach(h => {
    const p = ix.book.passages[h.i], all = sentences(p), sets = all.map(s => new Set(tok(s)));
    const over = new Set(tok(ix.book.chapters[p[0]] + ' ' + ix.book.sections[p[1]] + ' ' + p[4]));
    let top = null;
    all.forEach((s, k) => {
      if (s.length < SPAN_MIN) return;
      const next = p[3] !== 1 && k + 1 < all.length && s.length + all[k + 1].length < SPAN;
      const said = asked.reduce((n, a) => n + a.w * (says(sets[k], a) ? 1 : next && says(sets[k + 1], a) ? AFTER : says(over, a) ? OVER : 0), 0) / total;
      const score = said + RANK * h.score / hits[0].score - (p[3] === 2 ? FIGURE : 0);
      if (said >= ENOUGH && (!top || score > top.score)) top = { i: h.i, text: next ? s + ' ' + all[k + 1] : s, score };
    });
    if (top) out.push(top);
  });
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map(a => ({ i: a.i, text: a.text }));
}

const short = (book, q) => Array.from(new Set(q.match(/[A-Za-z][A-Za-z0-9/-]+/g) || []))
  .map(w => [w, w.replace(/s$/, '')].filter(k => /[A-Z].*[A-Z]/.test(k) && Object.prototype.hasOwnProperty.call(book.short, k))[0])
  .filter(Boolean).map(k => [k, book.short[k]]);

/* With the index, the book's own words for an everyday phrase are looked for too. What was typed last stays last. */
function words(q, ix) {
  const ts = Array.from(new Set(tok(q))), own = ix ? phrases(ix, ts).map(p => p[2]).concat(full(ix, q).map(s => s[1])).reduce((all, t) => all.concat(t), []) : [];
  return Array.from(new Set(own)).filter(t => ts.indexOf(t) < 0).concat(ts);
}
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

root.Bookshelf = { read, job, step, search, answer, recall, short, words, excerpt, marked, save, load, clear, DB };

})(typeof window !== 'undefined' ? window : this);
