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
     drawn(doc, env)       after each drawing: the pictures on the screen fetched from this device, one at a time
     view(doc, env, i, el) picture i in the page's figure viewer, among the others on the screen
     add(env)              a file picked, the book or its pictures (Figureshelf), whichever it is.
     take(env, file)       a book file read, kept and indexed. A file that is not a book changes nothing. Where the
                           device will not keep it, it is searched until Systole is closed, and the screen says so
     takePics(env, file)   a picture file kept, the search working meanwhile. Pictures of another book are refused
     ask(env, on)          the screen asks whether to remove the book, or stops asking
     remove(env)           forgets the book, its pictures and their copies here

       B     the page's BOOK: state ('' until asked, 'busy', 'none' or 'ready'), book, index, q, open, note, asking;
             pics (the pictures' list and its names, or null) and work (what the adding of them says, or '')
       kit   { bs, fs, e, icon, back }: Bookshelf, Figureshelf, the page's escape and icon(), and the name of the page Home opens
       env   state(), bs(), fs(), kit(), render(), screen(s), at() the screen shown now, top(), toast(m), text(f) a picked file's
             text, figures(list, i, el) the page's viewer, and persist(), which asks the browser not to clear what this device keeps

   A picture is of the printed page, caption and all, so what it is can be read in it. It is shown beside a passage that is
   its caption or its table, or whose words call it.

   Every page number says that it was read by machine until the owner has confirmed it. Every word of the book reaches
   the page through e(). ES2015; Safari 13.4 is the floor (README). tests/verify-bookscreen-pure.js holds the markup and
   the wiring, and tests/verify-book.js the whole in a browser.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const SHOWN = 20, SAID = 3, QUOTE = 600, PICS = 8, HELD = 40, KIND = ['', 'Table', 'Figure'];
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

/* The pictures of the passages at places, a passage's own before those its words call: at most n, by their numbers. */
function picsOf(B, fs, places, n) {
  const out = [], map = B.pics && B.pics.names;
  if (!map) return out;
  places.forEach(i => {
    const p = B.book.passages[i];
    (p[3] && map.has(p[4]) ? [p[4]] : []).concat(fs.called(p[6], map))
      .forEach(name => map.get(name).forEach(k => { if (out.length < n && out.indexOf(k) < 0) out.push(k); }));
  });
  return out;
}
function picsHtml(B, kit, nums, own) {
  const { e } = kit;
  return !nums.length ? '' : '<div class="book-pics" role="group" aria-label="Pictures from the book">' + nums.map(k => {
    const p = B.pics.list.pics[k], name = e(p[0]) + ' · p. ' + e(p[1]);
    return '<button class="book-pic' + (own === p[0] ? ' own' : '') + '" type="button" data-action="bookPic" data-i="' + k + '" aria-label="Open ' + name + '">' +
      '<img alt="" data-pic="' + k + '" width="' + p[2] + '" height="' + p[3] + '"><span>' + name + '</span></button>';
  }).join('') + '</div>';
}

function resultsHtml(B, kit) {
  const { bs, e } = kit, q = B.q.trim(), book = B.book;
  if (q.length < 2) return '<p class="ns-hint">Ask a question, or type a drug, trial, sign or syndrome, to search ' +
    book.passages.length.toLocaleString('en-US') + ' passages.</p>';
  const hits = bs.search(B.index, q, SHOWN), ws = bs.words(q, B.index);
  if (!hits.length) return '<p class="ns-hint">Nothing in the book matched <b>' + e(q) + '</b>. ' +
    'Try a shorter or broader term.</p>';
  return shortHtml(book, q, bs, e) + saidHtml(B, q, ws, kit) + picsHtml(B, kit, picsOf(B, kit.fs, hits.slice(0, 10).map(h => h.i), PICS)) + '<p class="ns-count">' + (hits.length === SHOWN ? 'Best ' + SHOWN + ' passages'
      : hits.length + (hits.length === 1 ? ' passage' : ' passages')) + '</p>' +
    '<ul class="ns-list">' + hits.map(h => {
      const p = book.passages[h.i];
      return '<li><button class="ns-hit" type="button" data-action="bookOpen" data-i="' + h.i + '">' +
        '<span class="ns-chapter">' + e(book.chapters[p[0]]) + ' · ' + place(p, e) + '</span>' +
        '<span class="ns-title">' + bs.marked(book.sections[p[1]], ws, e) + '</span>' +
        '<span class="ns-snippet">' + bs.marked(bs.excerpt(p[6], ws, 220), ws, e) + '</span></button></li>';
    }).join('') + '</ul>';
}

function recallCards(B, bs) {
  const p = B.book.passages[B.open];
  return bs.recall(p, [B.book.title, B.book.chapters[p[0]], B.book.sections[p[1]]].join(' '));
}

function quizButton(step, text) {
  return '<button type="button" class="btn" data-action="bookQuiz" data-step="' + step + '">' + text + '</button>';
}

function quizHtml(round, e) {
  const card = round.cards[0];
  const gap = round.shown ? '<mark>' + e(card.word) + '</mark>' : '<span role="img" aria-label="missing word">_____</span>';
  const actions = round.shown ? quizButton('again', 'Again') + quizButton('known', 'Got it') : quizButton('reveal', 'Show answer');
  return '<div role="group" aria-label="Passage quiz">' +
    '<p class="ns-hint">' + (round.shown ? 'How did you do?' : 'Recall the missing word.') +
    ' · ' + round.cards.length + ' left</p>' +
    '<div class="book-text" id="bookPrompt" tabindex="-1">' + e(card.before) + gap + e(card.after) + '</div>' +
    '<div class="book-turn">' + actions + quizButton('exit', 'Back to passage') + '</div></div>';
}

function passageHtml(B, kit) {
  const { bs, e, icon } = kit, p = B.book.passages[B.open], last = B.book.passages.length - 1;
  const turn = (i, text) => '<button class="btn" type="button" data-action="bookOpen" data-i="' + i + '"' +
    (i < 0 || i > last ? ' disabled' : '') + '>' + text + '</button>';
  const heading = '<div class="ns-note"><button class="ns-back" type="button" data-action="bookBack">' + icon('arrow-left') + ' Results</button>' +
    '<p class="ns-chapter">' + e(B.book.chapters[p[0]]) + '</p>' +
    '<h1 class="ns-note-title">' + e(B.book.sections[p[1]]) + '</h1>' +
    '<p class="ns-source">' + e(B.book.title) + ', ' + place(p, e) +
      (p[5] ? '' : '. Page numbers were read by machine, so check them in your copy before you cite it.') + '</p>';
  if (B.quiz) return heading + quizHtml(B.quiz, e) + '</div>';
  return heading + (recallCards(B, bs).length ? quizButton('start', 'Quiz me on this passage') : '') +
    '<div class="book-text">' + bs.marked(p[6], bs.words(B.q, B.index), e) + '</div>' +
    picsHtml(B, kit, picsOf(B, kit.fs, [B.open], PICS), p[3] ? p[4] : '') +
    '<div class="book-turn">' + turn(B.open - 1, 'Previous passage') + turn(B.open + 1, 'Next passage') + '</div></div>';
}

function screenHtml(B, kit) {
  const { e, icon } = kit, ready = B.state === 'ready';
  if (ready && B.open !== null) return '<section class="ns-screen" aria-label="Your textbook">' + passageHtml(B, kit) + '</section>';
  const note = B.note ? '<p class="ns-hint" role="status">' + e(B.note) + '</p>' : '';
  const works = B.work ? '<p class="ns-hint" id="bookWork" role="status">' + e(B.work) + '</p>' : '';
  const body = ready
    ? '<div class="ns-bar"><input class="ns-q" id="bookQ" type="search" autocomplete="off" autocorrect="off" autocapitalize="off" ' +
        'spellcheck="false" enterkeyhint="search" placeholder="Search or ask the book" aria-label="Search the book" ' +
        'data-action="bookInput" value="' + e(B.q) + '"></div>' + note +
      '<div class="ns-out" aria-live="polite">' + resultsHtml(B, kit) + '</div>' +
      works + (B.work ? '' : B.asking
        ? '<p class="ns-hint" role="status">Remove this book and its pictures from this device? You can add the files again later.</p>' +
          '<div class="book-turn"><button class="btn btn-danger" type="button" data-action="bookRemove">Remove the book</button>' +
          '<button class="btn" type="button" data-action="bookKeep">Keep it</button></div>'
        : '<div class="book-turn"><button class="btn" type="button" data-action="bookAdd">' + (B.pics ? 'Replace a file' : 'Add its pictures') + '</button>' +
          '<button class="btn" type="button" data-action="bookAsk">Remove from this device</button></div>')
    : B.state === 'none'
      ? note + '<p class="ns-hint">Choose the book file made on your computer. It is read on this device and stays here: ' +
          'it is not in your backup, and Apex never sees it.</p>' +
        '<button class="btn btn-next" type="button" data-action="bookAdd">Add a book file</button>'
      : '<p class="ns-hint" role="status">Opening your book…</p>';
  return '<section class="ns-screen" aria-label="Your textbook">' +
    '<button class="btn sb-back" type="button" data-action="goHome">' + icon('arrow-left', 'icon-sm') + ' ' + (kit.back || 'Home') + '</button>' +
    '<header class="page-head">' +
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
/* The pictures kept here, where they are this book's. */
function mine(fs, book, list) {
  if (!list || list.title !== book.title) return { pics: null, warning: '' };
  const names = fs.names(list, book);
  if (!names.size) return { pics: null, warning: 'No pictures match this book’s labels and pages. Choose the picture file for this edition.' };
  let hidden = list.pics.length;
  names.forEach(indices => { hidden -= indices.length; });
  const warning = hidden ? hidden + (hidden === 1 ? ' picture hidden' : ' pictures hidden') +
    ' because the label or page differs from this book.' : '';
  return { pics: { list, names }, warning };
}
function show(env, book, note) {
  return index(env, book).then(ix => {
    return env.fs().load().catch(() => null).then(list => {
      const { pics, warning } = mine(env.fs(), book, list);
      Object.assign(drop(env.state()), { state: 'ready', book, index: ix, open: null, quiz: null, pics,
        note: [note, warning].filter(Boolean).join(' ') });
      draw(env);
    });
  });
}

function go(env) {
  const B = env.state();
  B.open = null; B.quiz = null; B.asking = false; env.screen('book');
  if (B.state) { env.render(); env.top(); return Promise.resolve(); }
  B.state = 'busy'; env.render(); env.top();
  const none = note => { B.state = 'none'; B.note = note; draw(env); };
  return env.bs().load().then(text => text === null ? none('') : show(env, env.bs().read(text)))
    .catch(() => none('The book kept on this device could not be opened. Add its file again.'));
}

function take(env, file) {
  const B = env.state(), was = B.state, bs = env.bs();
  if (B.work) return Promise.resolve();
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
  inp.type = 'file'; inp.accept = '.json,application/json,.bin,application/octet-stream';
  inp.onchange = () => {
    const f = inp.files && inp.files[0];
    if (f) (/\.json$/i.test(f.name) ? take : takePics)(env, f);
  };
  inp.click();
}
function takePics(env, file) {
  const B = env.state(), fs = env.fs();
  if (B.state !== 'ready') { env.toast('Add the book file first, then its pictures.'); return Promise.resolve(); }
  if (B.work) return Promise.resolve();
  const say = text => { B.work = text; const at = root.document && root.document.getElementById('bookWork'); if (at) at.textContent = text; };
  say('Checking the picture file…'); draw(env);
  return fs.head(file).then(list => {
    if (list.title !== B.book.title) throw new Error('These are the pictures of another book: ' + list.title + '.');
    const { pics, warning } = mine(fs, B.book, list);
    if (!pics) throw new Error(warning);
    say('Adding the pictures. Keep Systole open.');
    return fs.add(file, (n, of) => say('Adding the pictures: ' + n.toLocaleString('en-US') + ' of ' + of.toLocaleString('en-US') + '. Keep Systole open.'))
      .then(kept => { drop(B); B.pics = { list: kept, names: pics.names }; B.note = warning; env.persist(); },
        err => { throw /^(This|The) .*file/.test(err.message) ? err : new Error('This device would not keep the pictures. Free some space, then add them again.'); });
  }).then(() => { B.work = ''; draw(env); env.toast('The pictures are on this device.'); },
    err => { B.work = ''; draw(env); env.toast(err.message); });
}

/* One address for each picture drawn, let go of once there are many and it is no longer on the screen. */
const urls = new Map();
let turn = 0;
function drop(B) { turn++; urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); return B; }
function url(env, k) {
  const B = env.state();
  if (urls.has(k)) return Promise.resolve(urls.get(k));
  const at = turn;
  return env.fs().blob(B.pics.list, k).then(b => {
    if (at !== turn) throw new Error('gone');
    if (!urls.has(k)) urls.set(k, URL.createObjectURL(b));
    return urls.get(k);
  });
}
const onPage = doc => Array.from(doc.querySelectorAll('img[data-pic]'));
let wait = 0;
function drawn(doc, env) {
  clearTimeout(wait);
  if (!doc.querySelector('img[data-pic]')) return;
  wait = setTimeout(() => {
    const here = new Set(onPage(doc).map(img => +img.dataset.pic));
    Array.from(urls.keys()).slice(0, Math.max(0, urls.size - HELD)).forEach(k => {
      if (!here.has(k)) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); }
    });
    (function next() {
      const img = onPage(doc).find(x => !x.getAttribute('src') && !x.dataset.lost);
      if (img) url(env, +img.dataset.pic).then(u => { img.src = u; }, () => { img.dataset.lost = '1'; }).then(next);
    })();
  }, 120);
}
function view(doc, env, k, el) {
  const B = env.state(), imgs = onPage(doc);
  return Promise.all(imgs.map(img => url(env, +img.dataset.pic).then(src => {
    const p = B.pics.list.pics[+img.dataset.pic];
    return { src, caption: p[0] + ' · p. ' + p[1], source: B.book.title + '. Cut from your copy by machine.', element: img, k: +img.dataset.pic };
  }, () => null))).then(all => {
    const list = all.filter(Boolean), at = list.findIndex(x => x.k === k);
    if (at < 0) { env.toast('This picture could not be opened. Add the picture file again.'); return null; }
    return env.figures(list, at, el);
  });
}

function ask(env, on) { env.state().asking = on; env.render(); }
function remove(env) {
  if (env.state().work) return Promise.resolve();
  env.state().asking = false;
  return Promise.all([env.bs().clear(), env.fs().clear()]).then(() => {
    Object.assign(drop(env.state()), { state: 'none', pics: null, book: null, index: null, q: '', open: null, quiz: null, note: '' });
    draw(env);
  }, () => { draw(env); env.toast('The book could not be removed. Try again.'); });
}

function input(doc, v, env) {
  const B = env.state(), out = doc.querySelector('.ns-out');
  B.q = v;
  if (out) { out.innerHTML = resultsHtml(B, env.kit()); drawn(doc, env); }
}
function open(env, i) {
  Object.assign(env.state(), { open: i, quiz: null });
  env.render();
  env.top();
}

function quiz(env, step, doc) {
  const B = env.state(), round = B.quiz;
  if (B.state !== 'ready' || B.open === null) return;
  if (step === 'start' && !round) {
    const cards = recallCards(B, env.kit().bs);
    if (!cards.length) return;
    B.quiz = { cards, shown: false };
  } else if (!round) return;
  else if (step === 'exit') B.quiz = null;
  else if (step === 'reveal') round.shown = true;
  else if (round.shown && (step === 'known' || step === 'again')) {
    const card = round.cards.shift();
    if (step === 'again') round.cards.push(card);
    round.shown = false;
    if (!round.cards.length) B.quiz = null;
  } else return;
  env.render();
  env.top();
  const target = doc && doc.querySelector(B.quiz ? '#bookPrompt' : '[data-action="bookQuiz"][data-step="start"]');
  if (target) target.focus();
}

root.BookScreen = { screenHtml, resultsHtml, go, take, takePics, drawn, view, add, ask, remove, input, open, quiz };
})(typeof window !== 'undefined' ? window : this);
