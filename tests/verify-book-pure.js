#!/usr/bin/env node
/*
 * The reader's own textbook, searched on the device: src/core/bookshelf.js and src/app/bookscreen.js.
 *
 *   node tests/verify-book-pure.js
 *
 * Pure Node, on an invented book. What each search should find is worked out here by hand. It measures:
 *   - what is not a book, a newer one and a damaged one are each refused with their own message;
 *   - an index made in slices finds what one made whole finds;
 *   - ranking: the word's stem, a word only the heading holds, a rare word over a common one, a word half typed;
 *   - an excerpt holds the words looked for, a mark goes round each, and no text of a book can add a tag;
 *   - the screen says what page a passage is on, that a machine read it unless the owner has confirmed it, and
 *     lets the reader turn to the passage before and after, stopping at both ends;
 *   - adding: a bad file changes nothing, a good one is kept and searched, and where it cannot be kept the screen says so;
 *   - a kept copy that is damaged is refused with a way to add it again; removing asks first;
 *   - the page hands the book to this screen and to nothing else, so neither Apex nor a backup can hold it.
 *
 * tests/verify-book.js is the browser half: the file picker, the database, a reload and the tab order of the results.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
global.window = global;                         // where the modules put themselves, and find Terms
for (const f of ['core/terms', 'core/bookshelf', 'app/bookscreen']) require('../src/' + f + '.js');
const bs = global.Bookshelf, Scr = global.BookScreen;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + String(detail).replace(/\s+/g, ' ') : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const BOOK = {
  format: 'systole-book', version: 1, title: 'Invented <Book>', chapters: ['1. Ferric valves', '2. Copper rhythm'],
  sections: ['Management', 'Zirconia > Dosing', 'Causes'],
  passages: [
    [0, 0, '10', 0, '', 0, 'The common agent is started early. The common plan is reviewed.'],
    [0, 1, '11.e2', 0, '', 1, 'It is given twice a day with the common agent.'],
    [1, 2, '20', 0, '', 0, 'Copper rhythm follows a vexillated beat, a common finding.'],
    [1, 2, '21', 1, 'Table 2.1', 0, 'amber | 3\nviolet | <b>4</b>'],
    [1, 0, '22', 2, '2-4', 0, 'Tracing of a stenotic valve after the common agent.'],
  ],
};
const make = (change = {}) => JSON.stringify({ ...BOOK, ...change });
const whole = book => { const j = bs.job(book); return bs.step(j, 1e9); };
const says = f => { try { f(); return ''; } catch (e) { return e.message; } };

(async () => {
  head('reading a book file');
  const book = bs.read(make());
  ok('a book reads as its title, chapters, sections and passages', book.passages.length === 5 && book.title === BOOK.title && book.chapters.length === 2);
  ok('what is not a book is refused by name', [says(() => bs.read('{"a":1}')), says(() => bs.read('not json')), says(() => bs.read('null'))].every(m => /not a book file/.test(m)));
  ok('a newer version asks for an update', /newer version/.test(says(() => bs.read(make({ version: 2 })))));
  const bent = i => v => { const ps = BOOK.passages.map(p => p.slice()); ps[1][i] = v; return says(() => bs.read(make({ passages: ps }))); };
  const bad = { 'a chapter that is not there': bent(0)(2), 'a section below the first': bent(1)(-1), 'a page that is not one': bent(2)('11.x'), 'half a pair of pages': bent(2)('11–'), 'page zero': bent(2)('0'),
    'an unknown kind': bent(3)(3), 'an unknown state': bent(5)(2), 'empty words': bent(6)(''), 'no passages': says(() => bs.read(make({ passages: [] }))), 'cut short': says(() => bs.read(make({ sections: undefined }))) };
  for (const [what, m] of Object.entries(bad)) ok('refused as damaged: ' + what, /damaged/.test(m), m);

  head('searching');
  const ix = whole(book), at = q => bs.search(ix, q, 10).map(h => h.i);
  const j = bs.job(book), parts = []; let sliced; do { sliced = bs.step(j, 2); parts.push(j.i); } while (!sliced);
  ok('an index made two passages at a time takes three turns, and finds the same', parts.join() === '2,4,5' && JSON.stringify(bs.search(sliced, 'common valve', 10)) === JSON.stringify(bs.search(ix, 'common valve', 10)), parts.join());
  ok('a word meets its other forms: stenosis finds stenotic', at('stenosis').join() === '4', at('stenosis').join());
  ok('a word only the section heading holds finds the passage under it', at('zirconia').join() === '1', at('zirconia').join());
  ok('and one only the chapter holds finds its passages', at('ferric').sort().join() === '0,1', at('ferric').join());
  /* Two of one length: the one that says the common word twice loses to the one that says the rare word once. */
  const lone = texts => { const b = { ...book, chapters: ['x'], sections: ['y'], passages: texts.map(t => [0, 0, '1', 0, '', 0, t]) }; return bs.search(whole(b), 'common vexillated', 9).map(h => h.i); };
  ok('the rare word outweighs the common one', lone(['common common', 'vexillated beat', 'common plan', 'common agent', 'common dose'])[0] === 1);
  const two = { ...book, chapters: ['x'], sections: ['Quinidine', 'Other'], passages: [[0, 1, '1', 0, '', 0, 'quinidine beat'], [0, 0, '2', 0, '', 0, 'other beat']] };
  ok('a word in the heading counts for more than one in the text', bs.search(whole(two), 'quinidine', 9)[0].i === 1);
  ok('a table is found by its label', at('Table 2.1 violet')[0] === 3, at('Table 2.1 violet').join());
  ok('a last word half typed stands for the words it begins', at('vexil').join() === '2', at('vexil').join());
  ok('but not a word before the last, which is finished', at('vexil ferric').sort().join() === '0,1', at('vexil ferric').join());
  const greek = { ...book, chapters: ['x'], sections: ['y'], passages: ['A β-blocker is used.', 'Löffler disease.', 'The b-side.'].map(t => [0, 0, '1', 0, '', 0, t]) };
  const gx = whole(greek), ga = q => bs.search(gx, q, 9).map(h => h.i).join();
  ok('beta finds β and β finds it too, and an accent does not hide a word', ga('beta blocker') === '0' && ga('β') === '0' && ga('loffler') === '1', [ga('beta blocker'), ga('β'), ga('loffler')].join(' '));
  ok('and the word found that way is marked', bs.marked('A β-blocker, Löffler', bs.words('beta loffler'), s => s) === 'A <mark>β-blocker</mark>, <mark>Löffler</mark>', bs.marked('A β-blocker, Löffler', bs.words('beta loffler'), s => s));
  ok('nothing is found for a word that is not there, or for none', !at('qqqq').length && !at('').length && !at('the of').length);
  ok('no more than were asked for', bs.search(ix, 'common', 2).length === 2);

  head('excerpts and marks');
  const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const long = 'filler '.repeat(100) + 'the vexillated beat ' + 'padding '.repeat(100);
  const ex = bs.excerpt(long, bs.words('vexillated'), 200);
  ok('an excerpt holds the word looked for, near its start, and says it is cut at both ends', /vexillated/.test(ex) && ex[0] === '…' && ex.slice(-1) === '…' && ex.length < 205, ex.length);
  ok('a short passage is given whole', bs.excerpt('short words', ['x'], 200) === 'short words');
  const mk = bs.marked('A <b>stenotic</b> valve & vexillated', bs.words('stenosis vexil'), e);
  ok('each word found is marked, in any form or half typed, and the rest is escaped', mk === 'A &lt;b&gt;<mark>stenotic</mark>&lt;/b&gt; valve &amp; <mark>vexillated</mark>', mk);

  head('the screen');
  const kit = { bs, e, icon: n => '<i class="' + n + '"></i>', back: 'Home' };
  const state = more => ({ state: 'ready', book, index: ix, q: '', open: null, note: '', ...more });
  const none = Scr.screenHtml(state({ state: 'none', book: null, index: null }), kit);
  ok('with no book: a button that adds one, that it stays on the device, and no search box', /data-action="bookAdd"/.test(none) && /stays here/.test(none) && !/<input/.test(none));
  ok('while it opens it says so, and offers nothing', /Opening your book/.test(Scr.screenHtml(state({ state: 'busy' }), kit)) && !/bookAdd/.test(Scr.screenHtml(state({ state: 'busy' }), kit)));
  const list = Scr.screenHtml(state({ q: 'common' }), kit);
  ok('results: how many, and a button for each', /4 passages/.test(list) && (list.match(/data-action="bookOpen"/g) || []).length === 4);
  ok('and the section of each, the words typed marked in it', /ns-title">Zirconia &gt; Dosing</.test(list) && /ns-title"><mark>Zirconia<\/mark> &gt; Dosing</.test(Scr.screenHtml(state({ q: 'zirconia' }), kit)));
  ok('each with its chapter, printed page, an electronic page as printed', /2\. Copper rhythm · p\. 20</.test(list) && /1\. Ferric valves · p\. 11\.e2</.test(list));
  ok('a figure or table says which it is', /p\. 22 · Figure 2-4</.test(list) && /p\. 21 · Table 2\.1</.test(Scr.screenHtml(state({ q: 'violet' }), kit)));
  ok('one passage is "1 passage", and none says what was typed, escaped', /1 passage</.test(Scr.screenHtml(state({ q: 'vexillated' }), kit)) && /<b>&lt;i&gt;qq&lt;\/i&gt;<\/b>/.test(Scr.screenHtml(state({ q: '<i>qq</i>' }), kit)));
  const first = Scr.screenHtml(state({ q: 'agent', open: 0 }), kit), tab = Scr.screenHtml(state({ open: 3 }), kit), end = Scr.screenHtml(state({ open: 4 }), kit);
  ok('a passage opens whole, its words marked, with its page and the warning that a machine read it', /Invented &lt;Book&gt;, p\. 10\. Page numbers were read by machine/.test(first) && /<mark>agent<\/mark>/.test(first));
  const pair = { ...book, passages: [[0, 0, '10–11', 0, '', 0, 'x']] };
  ok('a sentence that runs over two pages gives both', /, pp\. 10–11\. Page numbers/.test(Scr.screenHtml(state({ book: pair, open: 0 }), kit)) && !says(() => bs.read(make({ passages: pair.passages }))));
  ok('a page the owner confirmed carries no warning', /p\. 11\.e2<\/p>/.test(Scr.screenHtml(state({ open: 1 }), kit)));
  ok('no text of the book can add a tag', !/<b>4/.test(tab) && /&lt;b&gt;4/.test(tab));
  const off = h => [/data-i="-?\d+" disabled>Previous/.test(h), /data-i="\d+" disabled>Next/.test(h)].join();
  ok('the way to the passage before stops at the first, and to the one after at the last', off(first) === 'true,false' && off(tab) === 'false,false' && off(end) === 'false,true', [first, tab, end].map(off).join(' '));

  head('adding, opening and removing');
  const world = (store, more = {}) => {
    const w = { B: { state: '', book: null, index: null, q: '', open: null, note: '' }, screen: 'home', toasts: [], persisted: 0, kept: store };
    const fake = { ...bs, load: async () => w.kept, save: async t => { w.kept = t; }, clear: async () => { w.kept = null; }, ...more };
    w.env = { state: () => w.B, bs: () => fake, kit: () => kit, render: () => {}, screen: s => { w.screen = s; }, at: () => w.screen, top: () => {},
      toast: m => w.toasts.push(m), text: async f => f, persist: () => { w.persisted++; } };
    return w;
  };
  let w = world(null); await Scr.go(w.env);
  ok('the way in, with nothing kept, offers to add a book', w.screen === 'book' && w.B.state === 'none' && !w.B.note);
  await Scr.take(w.env, 'nonsense');
  ok('a file that is not a book changes nothing and says why', w.B.state === 'none' && w.kept === null && /not a book file/.test(w.toasts[0]), w.toasts[0]);
  const text = w.env.text; w.env.text = async () => { throw new Error('The I/O read operation failed.'); };
  await Scr.take(w.env, make()); w.env.text = text;
  ok('one that cannot be read says what to do, in plain words', w.B.state === 'none' && /could not be read\. Copy it/.test(w.toasts[1]), w.toasts[1]);
  await Scr.take(w.env, make());
  ok('a good one is kept, and is ready to search', w.B.state === 'ready' && w.kept === make() && w.persisted === 1 && bs.search(w.B.index, 'zirconia', 5).length === 1);
  await Scr.take(w.env, make({ passages: [] }));
  ok('a damaged one after it leaves the first in place and searchable', w.B.state === 'ready' && w.kept === make() && w.B.book.passages.length === 5);
  w = world(make()); await Scr.go(w.env);
  ok('a kept book opens by itself', w.B.state === 'ready' && w.B.book.title === BOOK.title);
  w = world('{"format":"systole-book"'); await Scr.go(w.env);
  ok('a damaged copy is not searched: the screen says to add its file again', w.B.state === 'none' && /Add its file again/.test(w.B.note));
  w = world(null, { save: async () => { throw new Error('QuotaExceededError'); } }); await Scr.go(w.env); await Scr.take(w.env, make());
  ok('where the device will not keep it, it is searched now and the screen says until when', w.B.state === 'ready' && /only until Systole is closed/.test(Scr.screenHtml(w.B, kit)) && w.persisted === 0);
  w = world(make()); await Scr.go(w.env);
  const buttons = () => (Scr.screenHtml(w.B, kit).match(/data-action="book\w+"/g) || []).join().replace(/data-action="book|"/g, '');
  const before = buttons(); Scr.ask(w.env, true); const asks = buttons(); Scr.ask(w.env, false);
  ok('removing asks on the screen first, and Keep it puts it back as it was', before === 'Input,Add,Ask' && asks === 'Input,Remove,Keep' && buttons() === before && w.kept !== null, before + ' / ' + asks);
  await Scr.remove(w.env);
  ok('and a yes forgets the book here and in the store', w.kept === null && w.B.state === 'none' && w.B.book === null);

  head('and nothing else is handed it');
  const page = blankComments(read('app/systole.html'));
  const lines = page.split('\n').filter(l => /\bBOOK\b|\bBOOK_ENV\b|\bBookshelf\b/.test(l));
  ok('the page names the book only in its own section and in the actions that call it', lines.length === 11 && lines.every(l => /^(const BOOK|function buildBook|  book\w+:|  goBook:)/.test(l)), lines.length + ' lines');
  const others = ['src/app', 'src/core', 'src/lab', 'src/ui', 'src/worker'].flatMap(d => fs.readdirSync(path.join(__dirname, '..', d)).filter(f => f.endsWith('.js')).map(f => d + '/' + f))
    .filter(f => !/book(shelf|screen)\.js$/.test(f)).filter(f => /\bBOOK\b|Bookshelf|systole-book/.test(blankComments(read(f))));
  ok('and no other module names it, so Apex and the backup have no way to it', !others.length, others.join(', '));
  const own = ['src/core/bookshelf.js', 'src/app/bookscreen.js'].map(f => blankComments(read(f))).join('\n');
  ok('the two modules have no way to send anything', !/fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage|Apex[A-Z.]/.test(own));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
