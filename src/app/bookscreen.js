/* ═════════════════════════════════════════════
   bookscreen.js — the reader's own textbook, searched on this device: its markup and its wiring (docs/BOOK.md).

   Bookshelf (src/core/bookshelf.js) reads, keeps, indexes and ranks the book; this draws the screen with it.

     screenHtml(B, kit)    the screen: with no book, what it is for and the button that adds one; with one, the box and
                           its results; or the passage open, whole, with the ones before and after it in the book
     resultsHtml(B, kit)   the results alone, so the box typed in is not rebuilt under the caret: an abbreviation typed,
                           written out; the sentences closest to the question; and the passages
     go(env)               the way in: the screen shown, and the book this device keeps read the first time
     input(doc, v, env)    what is typed kept, and the results alone drawn again
     open(env, i)          passage i shown, or the results again for null
     add(env)              a file picked, read, kept and indexed. A file that is not a book changes nothing. Where the
                           device will not keep it, it is searched until Systole is closed, and the screen says so
     ask(env, on)          the screen asks whether to remove the book, or stops asking
     remove(env)           forgets the book and its copy here

       B     the page's BOOK: state ('' until asked, 'busy', 'none' or 'ready'), book, index, q, open, note, asking
       kit   { bs, e, icon, back }: Bookshelf, the page's escape and icon(), and the name of the page Home opens
       env   state(), bs(), kit(), render(), screen(s), at() the screen shown now, top(), toast(m), text(f) a picked file's
             text, and persist(), which asks the browser not to clear what this device keeps

   Every page number says that it was read by machine until the owner has confirmed it. Every word of the book reaches
   the page through e(). ES2015; Safari 13.4 is the floor (README). tests/verify-bookscreen-pure.js holds the markup and
   the wiring, and tests/verify-book.js the whole in a browser.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const SHOWN = 20, SAID = 3, QUOTE = 600, KIND = ['', 'Table', 'Figure'];
/* "Table 12.3" says more than "Table"; a label that does not name its kind has it put before. */
const label = p => !p[3] ? '' : !p[4] ? KIND[p[3]] : /^(table|fig)/i.test(p[4]) ? p[4] : KIND[p[3]] + ' ' + p[4];
const place = (p, e) => (p[2].includes('–') ? 'pp. ' : 'p. ') + e(p[2]) + (label(p) ? ' · ' + e(label(p)) : '');

const shortHtml = (book, q, bs, e) => {
  const all = bs.short(book, q);
  return all.length ? '<p class="ns-hint">' + all.map(s => '<b>' + e(s[0]) + '</b> ' + e(s[1])).join(' · ') + '</p>' : '';
};
/* The sentences that say the most of what is asked, whole and in the book's words. Nothing here is written by the app. */
function saidHtml(B, q, ws, kit) {
  const { bs, e } = kit, book = B.book, said = bs.answer(B.index, q, SAID);
  return !said.length ? '' : '<p class="ns-count">Closest sentences in the book</p><ul class="ns-list book-said">' + said.map(a => {
    const p = book.passages[a.i];
    return '<li><button class="ns-hit" type="button" data-action="bookOpen" data-i="' + a.i + '">' +
      '<span class="book-quote">' + bs.marked(bs.excerpt(a.text, ws, QUOTE), ws, e) + '</span>' +
      '<span class="ns-chapter">' + e(book.chapters[p[0]]) + ' · ' + place(p, e) + '</span></button></li>';
  }).join('') + '</ul>';
}

function resultsHtml(B, kit) {
  const { bs, e } = kit, q = B.q.trim(), book = B.book;
  if (q.length < 2) return '<p class="ns-hint">Ask a question, or type a drug, trial, sign or syndrome, to search ' +
    book.passages.length.toLocaleString('en-US') + ' passages.</p>';
  const hits = bs.search(B.index, q, SHOWN), ws = bs.words(q, B.index);
  if (!hits.length) return '<p class="ns-hint">Nothing in the book matched <b>' + e(q) + '</b>. ' +
    'Try a shorter or broader term.</p>';
  return shortHtml(book, q, bs, e) + saidHtml(B, q, ws, kit) + '<p class="ns-count">' + (hits.length === SHOWN ? 'Best ' + SHOWN + ' passages'
      : hits.length + (hits.length === 1 ? ' passage' : ' passages')) + '</p>' +
    '<ul class="ns-list">' + hits.map(h => {
      const p = book.passages[h.i];
      return '<li><button class="ns-hit" type="button" data-action="bookOpen" data-i="' + h.i + '">' +
        '<span class="ns-chapter">' + e(book.chapters[p[0]]) + ' · ' + place(p, e) + '</span>' +
        '<span class="ns-title">' + bs.marked(book.sections[p[1]], ws, e) + '</span>' +
        '<span class="ns-snippet">' + bs.marked(bs.excerpt(p[6], ws, 220), ws, e) + '</span></button></li>';
    }).join('') + '</ul>';
}

function passageHtml(B, kit) {
  const { bs, e, icon } = kit, p = B.book.passages[B.open], last = B.book.passages.length - 1;
  const turn = (i, text) => '<button class="btn" type="button" data-action="bookOpen" data-i="' + i + '"' +
    (i < 0 || i > last ? ' disabled' : '') + '>' + text + '</button>';
  return '<div class="ns-note"><button class="ns-back" type="button" data-action="bookBack">' + icon('arrow-left') + ' Results</button>' +
    '<p class="ns-chapter">' + e(B.book.chapters[p[0]]) + '</p>' +
    '<h1 class="ns-note-title">' + e(B.book.sections[p[1]]) + '</h1>' +
    '<p class="ns-source">' + e(B.book.title) + ', ' + place(p, e) +
      (p[5] ? '' : '. Page numbers were read by machine, so check them in your copy before you cite it.') + '</p>' +
    '<div class="book-text">' + bs.marked(p[6], bs.words(B.q, B.index), e) + '</div>' +
    '<div class="book-turn">' + turn(B.open - 1, 'Previous passage') + turn(B.open + 1, 'Next passage') + '</div></div>';
}

function screenHtml(B, kit) {
  const { e, icon } = kit, ready = B.state === 'ready';
  if (ready && B.open !== null) return '<section class="ns-screen" aria-label="Your textbook">' + passageHtml(B, kit) + '</section>';
  const note = B.note ? '<p class="ns-hint" role="status">' + e(B.note) + '</p>' : '';
  const body = ready
    ? '<div class="ns-bar"><input class="ns-q" id="bookQ" type="search" autocomplete="off" autocorrect="off" autocapitalize="off" ' +
        'spellcheck="false" enterkeyhint="search" placeholder="Search or ask the book" aria-label="Search the book" ' +
        'data-action="bookInput" value="' + e(B.q) + '"></div>' + note +
      '<div class="ns-out" aria-live="polite">' + resultsHtml(B, kit) + '</div>' +
      (B.asking
        ? '<p class="ns-hint" role="status">Remove this book from this device? You can add its file again later.</p>' +
          '<div class="book-turn"><button class="btn" type="button" data-action="bookRemove">Remove the book</button>' +
          '<button class="btn" type="button" data-action="bookKeep">Keep it</button></div>'
        : '<div class="book-turn"><button class="btn" type="button" data-action="bookAdd">Replace the book</button>' +
          '<button class="btn" type="button" data-action="bookAsk">Remove from this device</button></div>')
    : B.state === 'none'
      ? note + '<p class="ns-hint">Choose the book file made on your computer. It is read on this device and stays here: ' +
          'it is not in your backup, and Apex never sees it.</p>' +
        '<button class="btn btn-next" type="button" data-action="bookAdd">Add a book file</button>'
      : '<p class="ns-hint" role="status">Opening your book…</p>';
  return '<section class="ns-screen" aria-label="Your textbook">' +
    '<button class="btn sb-back" type="button" data-action="goHome">' + icon('arrow-left', 'icon-sm') + ' ' + (kit.back || 'Home') + '</button>' +
    '<header class="page-head"><span class="page-eyebrow">' + icon('note', 'icon-sm') + ' Textbook</span>' +
      '<h1 class="page-title">' + (ready ? e(B.book.title) : 'Your textbook') + '</h1>' +
      '<p class="page-sub">Its own words with their printed page, found on this device with no connection.</p></header>' +
    body + '</section>';
}

const draw = env => { if (env.at() === 'book') env.render(); };

/* A few hundred passages at a time, so the page draws and answers a tap while the book is indexed. */
function index(env, book) {
  const bs = env.bs(), j = bs.job(book);
  return new Promise(resolve => {
    (function slice() { const ix = bs.step(j, 400); if (ix) resolve(ix); else setTimeout(slice, 0); })();
  });
}
function show(env, book, note) {
  return index(env, book).then(ix => {
    Object.assign(env.state(), { state: 'ready', book, index: ix, open: null, note: note || '' });
    draw(env);
  });
}

function go(env) {
  const B = env.state();
  B.open = null; B.asking = false; env.screen('book');
  if (B.state) { env.render(); env.top(); return Promise.resolve(); }
  B.state = 'busy'; env.render(); env.top();
  const none = note => { B.state = 'none'; B.note = note; draw(env); };
  return env.bs().load().then(text => text === null ? none('') : show(env, env.bs().read(text)))
    .catch(() => none('The book kept on this device could not be opened. Add its file again.'));
}

function take(env, file) {
  const B = env.state(), was = B.state, bs = env.bs();
  B.state = 'busy'; draw(env);
  return env.text(file).catch(() => { throw new Error('The file could not be read. Copy it to this device and try again.'); }).then(text => {
    const book = bs.read(text);
    return bs.save(text).then(() => { env.persist(); return ''; },
      () => 'This device would not keep the book, so it is here only until Systole is closed.')
      .then(note => { B.q = ''; return show(env, book, note); });
  }).catch(err => { B.state = was; B.note = ''; draw(env); env.toast(err.message); });
}
function add(env) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = () => { if (inp.files && inp.files[0]) take(env, inp.files[0]); };
  inp.click();
}
function ask(env, on) { env.state().asking = on; env.render(); }
function remove(env) {
  env.state().asking = false;
  return env.bs().clear().then(() => {
    Object.assign(env.state(), { state: 'none', book: null, index: null, q: '', open: null, note: '' });
    draw(env);
  }, () => { draw(env); env.toast('The book could not be removed. Try again.'); });
}

function input(doc, v, env) {
  const B = env.state(), out = doc.querySelector('.ns-out');
  B.q = v;
  if (out) out.innerHTML = resultsHtml(B, env.kit());
}
function open(env, i) { env.state().open = i; env.render(); env.top(); }

root.BookScreen = { screenHtml, resultsHtml, go, take, add, ask, remove, input, open };
})(typeof window !== 'undefined' ? window : this);
