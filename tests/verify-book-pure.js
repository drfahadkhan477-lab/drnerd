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
 *   - an everyday phrase finds the book's own word, a word that stands for a passage finds it, and both are counted;
 *   - an answer is whole sentences or a table's row, and none is offered where the book says too little;
 *   - an excerpt holds the words looked for, a mark goes round each, and no text of a book can add a tag;
 *   - the screen says what page a passage is on, that a machine read it unless the owner has confirmed it, and
 *     lets the reader turn to the passage before and after, stopping at both ends;
 *   - its pictures: which names a text calls, which pictures stand beside a result and a passage, and that a picture file
 *     is kept only for its own book, a damaged one or one the device has no room for leaving none;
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
for (const f of ['core/terms', 'core/bookshelf', 'core/figureshelf', 'app/bookscreen']) require('../src/' + f + '.js');
const fs2 = global.Figureshelf;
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
  const labels = whole(bs.read(make({ passages: BOOK.passages.concat([
    [1, 2, '22', 1, 'Table 2.1', 0, 'continued'],
    [1, 2, '23', 2, 'eFigure 2G.4A', 0, 'panel'],
    [1, 2, '24', 2, 'Figure 2G.4A', 0, 'print panel'],
    [1, 2, '25', 0, '', 0, 'Table 2.1 Table 2.1 Table 2.1'],
  ]) })));
  const found = (q, n = 10) => bs.search(labels, q, n).map(h => h.i).join();
  ok('a table label finds both cited pages in book order', found('  TABLE 2–1  ') === '3,5' && found('Table 2.1', 1) === '3');
  ok('figure lookup recognizes older labels, abbreviations, panels and electronic labels',
    found('Fig. 2.4') === '4' && found('efig. 2g - 4a') === '6' && found('Figure 2G.4A') === '7');
  const missed = (list, want) => list.filter(q => found(q) !== want).join(' | ');
  const tables = missed(['Table 2.1.', 'Table 2.1?', 'Table 2.1:', 'Table 2.1, ', 'Tables 2.1', '(Table 2.1)', '[table 2.1].', 'Table 2—1'], '3,5');
  ok('a label is found with print around it: a stop, a question mark, brackets, a plural, a long dash', !tables, tables);
  const plural = missed(['Figs. 2.4', 'Figs 2.4', 'Figures 2.4', '(Figure 2.4)', 'Figure 2—4'], '4');
  ok('and a plural figure label finds the figure', !plural, plural);
  const apart = missed(['e-Fig 2G.4A', 'E Figure 2G.4A', 'e–Figs. 2G.4A.', 'eFigures 2G.4A'], '6') || missed(['Figs. 2G.4A.', '(Figure 2G.4A)'], '7');
  ok('an electronic label with its e set apart finds the electronic figure, and never the printed one', !apart, apart);
  const exact = q => bs.search(labels, q, 10).some(h => h.score === 1);
  const loose = ['Tables 2.1 and 2.4', 'Table 2.1 violet', 'is it Table 2.1?', 'Stable 2.1', '2.4.'].filter(exact).join(' | ');
  ok('a label among other words, or a number alone, is not taken for an exact label', exact('Table 2.1.') && !loose, loose);
  const absent = ['Tables 9.9.', 'e-Table 2.1'].filter(q => exact(q) || !found(q)).join(' | ');
  ok('a label the book has not is still searched for by its words', !absent, absent);
  ok('questions containing a label still run through passage search', found('what does Table 2.1 mention').includes('8'));
  ok('a bare label lookup shows passages without trying to answer a question', !bs.answer(labels, 'Table 2.1', 3).length);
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

  head('everyday words, meaning and answers');
  /* "red lamp" is the reader's phrase for the book's "ferric". The meaning lists are packed by hand: a step of one byte
     or two from the passage before, then a weight. */
  const b64 = a => Buffer.from(a).toString('base64');
  const said = bs.read(make({ short: { FV: 'ferric valve', CO: 'copper oxide or cardiac output' }, says: { 'red lamp': 'ferric valves' } }));
  const sx = whole(said), sa = q => bs.search(sx, q, 10).map(h => h.i);
  ok('an everyday phrase finds what the book calls by another name', !at('red lamp').length && sa('red lamps').slice(0, 2).join() === '0,1', sa('red lamps').join());
  ok('but counts for less than the book\'s own word, typed', bs.search(sx, 'red lamp', 9)[0].score < bs.search(sx, 'ferric valve', 9)[0].score);
  ok('half of the phrase is not the phrase', !sa('lamp').length && !sa('lamp red').length);
  ok('its words are marked, and what was typed stays last', bs.words('red lamp', sx).join() === 'ferric,valve,red,lamp' && bs.words('red lamp').join() === 'red,lamp', bs.words('red lamp', sx).join());
  ok('an abbreviation typed is written out, its plural too, and a word is not one', JSON.stringify([bs.short(said, 'why FVs or CO?'), bs.short(said, 'fv constructor')]) === '[[["FV","ferric valve"],["CO","copper oxide or cardiac output"]],[]]', JSON.stringify(bs.short(said, 'why FVs or CO?')));
  ok('and finds what only spells it out, below a passage with the words typed, unless it has two senses', sa('FV').join() === '' + sa('ferric valve').join() && bs.search(sx, 'FV', 1)[0].score < bs.search(sx, 'ferric valve', 1)[0].score && !sa('CO').length && bs.words('FV', sx).join() === 'ferric,valve', sa('FV').join() + ' ' + bs.words('FV', sx).join());
  const far = Array.from({ length: 300 }, (_, i) => [0, 0, '1', 0, '', 0, 'filler ' + i]); far[5] = BOOK.passages[0].slice(); far[7] = [1, 2, '9', 0, '', 0, 'The common beat.'];
  const sense = { words: ['blue', 'glow', '##ing', 'common', '?', 'never'], weights: [100, 200, 50, 10, 0, 100],
    lists: [b64([3, 200, 1, 100]), b64([0x80 | 0x05, 0x02, 255]), b64([4, 255]), b64([3, 1]), b64([1, 255]), ''] };
  const deep = bs.read(make({ passages: far, sense })), dx = whole(deep), da = q => bs.search(dx, q, 5).map(h => h.i);
  ok('a passage is found by a word that stands for it and is nowhere in the book', da('blue sky').join() === '3,4', da('blue sky').join());
  ok('a step of two bytes reaches passage 261', da('glow sky').join() === '261', da('glow sky').join());
  ok('a word is cut into its longest pieces, and accents and capitals do not matter', da('Glówing sky').join() === '261,4', da('Glówing sky').join());
  ok('one that cannot be cut whole adds nothing, and nor does one of no weight', !da('glowxx sky ?').length, da('glowxx sky ?').join());
  ok('words and meaning are both counted: those found by either alone are there', da('blue common').sort().join() === '3,4,5,7', da('blue common').join());
  ok('a lone word that the book does not hold is not guessed at while it is typed', !da('blue').length);
  const bentSense = v => says(() => bs.read(make({ sense: { ...sense, ...v } })));
  ok('refused as damaged: a list short, a list that is not one, a weight below none', [bentSense({ lists: ['AA=='] }), bentSense({ lists: sense.lists.map(() => '<b>') }), bentSense({ weights: sense.weights.map(() => -1) }), says(() => bs.read(make({ says: { a: 3 } }))), says(() => bs.read(make({ short: [] })))].every(m => /damaged/.test(m)));
  const care = { ...book, chapters: ['Copper rhythm'], sections: ['Doses', 'Other'], short: { FV: 'ferric valve', FVX: 'ferric valve', CRB: 'curtain or copper beat' }, says: { 'red lamp': 'ferric valve' }, passages: [
    [0, 0, '1', 0, '', 0, 'An opening sentence about nothing much at all. The invented agent is given for a vexillated beat. It is stopped after nine invented days of care.' + ' Filler words follow here for a long time.'.repeat(14)],
    [0, 0, '2', 1, 'Table 1', 0, 'Agent | Days\nzirconia for a vexillated ferric valve. Stop | seven days\nanother row about quite other things | two'],
    [0, 1, '3', 0, '', 0, 'A vexillated curtain hangs in a long hall with no copper in it.']] };
  const cx = whole(care), said1 = q => bs.answer(cx, q, 3);
  ok('a question is answered by the sentences that say the most of it, whole, with the one after', said1('agent for vexillated beat')[0].i === 0 && said1('agent for vexillated beat')[0].text === 'The invented agent is given for a vexillated beat. It is stopped after nine invented days of care.', said1('agent for vexillated beat')[0].text);
  ok('and by the row of a table, asked for in everyday words', said1('zirconia red lamp').length === 1 && said1('zirconia red lamp')[0].text === 'zirconia for a vexillated ferric valve. Stop | seven days', JSON.stringify(said1('zirconia red lamp').map(a => a.i)));
  ok('an abbreviation counts as said where its words are, unless it has two senses', said1('FVX days')[0].i === 1 && !said1('CRB days').length, JSON.stringify([said1('FVX days'), said1('CRB days')]));
  ok('no answer is offered where the passages say too little of it, or for one word', !said1('vexillated harbor lantern mooring').length && !said1('vexillated').length && bs.search(cx, 'vexillated harbor lantern mooring', 3).length > 0);

  head('excerpts and marks');
  const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const long = 'filler '.repeat(100) + 'the vexillated beat ' + 'padding '.repeat(100);
  const ex = bs.excerpt(long, bs.words('vexillated'), 200);
  ok('an excerpt holds the word looked for, near its start, and says it is cut at both ends', /vexillated/.test(ex) && ex[0] === '…' && ex.slice(-1) === '…' && ex.length < 205, ex.length);
  ok('a short passage is given whole', bs.excerpt('short words', ['x'], 200) === 'short words');
  const mk = bs.marked('A <b>stenotic</b> valve & vexillated', bs.words('stenosis vexil'), e);
  ok('each word found is marked, in any form or half typed, and the rest is escaped', mk === 'A &lt;b&gt;<mark>stenotic</mark>&lt;/b&gt; valve &amp; <mark>vexillated</mark>', mk);

  head('the screen');
  const kit = { bs, fs: fs2, e, icon: n => '<i class="' + n + '"></i>', back: 'Home' };
  const state = more => ({ state: 'ready', book, index: ix, q: '', open: null, note: '', pics: null, work: '', ...more });
  const none = Scr.screenHtml(state({ state: 'none', book: null, index: null }), kit);
  ok('with no book: a button that adds one, that it stays on the device, and no search box', /data-action="bookAdd"/.test(none) && /stays here/.test(none) && !/<input/.test(none));
  ok('while it opens it says so, and offers nothing', /Opening your book/.test(Scr.screenHtml(state({ state: 'busy' }), kit)) && !/bookAdd/.test(Scr.screenHtml(state({ state: 'busy' }), kit)));
  const list = Scr.screenHtml(state({ q: 'common' }), kit);
  ok('results: how many, and a button for each', /4 passages/.test(list) && (list.match(/data-action="bookOpen"/g) || []).length === 4);
  ok('and the section of each, the words typed marked in it', /ns-title">Zirconia &gt; Dosing</.test(list) && /ns-title"><mark>Zirconia<\/mark> &gt; Dosing</.test(Scr.screenHtml(state({ q: 'zirconia' }), kit)));
  ok('each with its chapter, printed page, an electronic page as printed', /2\. Copper rhythm · p\. 20</.test(list) && /1\. Ferric valves · p\. 11\.e2</.test(list));
  ok('a figure or table says which it is', /p\. 22 · Figure 2-4</.test(list) && /p\. 21 · Table 2\.1</.test(Scr.screenHtml(state({ q: 'violet' }), kit)));
  ok('one passage is "1 passage", and none says what was typed, escaped', /1 passage</.test(Scr.screenHtml(state({ q: 'vexillated' }), kit)) && /<b>&lt;i&gt;qq&lt;\/i&gt;<\/b>/.test(Scr.screenHtml(state({ q: '<i>qq</i>' }), kit)));
  const saidList = Scr.resultsHtml(state({ book: care, index: cx, q: 'FV zirconia for a beat' }), kit);
  ok('the closest sentences come first, each a button to its passage with its page, and the abbreviation written out over them',
    /<b>FV<\/b> ferric valve.*Closest sentences in the book.*data-i="1"><span class="book-quote"><mark>zirconia<\/mark> for a vexillated <mark>ferric<\/mark> <mark>valve<\/mark>\. Stop \| seven days<\/span><span class="ns-chapter">Copper rhythm · p\. 2 · Table 1<.*passages?</.test(saidList), saidList.slice(0, 200));
  ok('with none close enough there is no such heading', !/Closest/.test(Scr.resultsHtml(state({ q: 'vexillated' }), kit)));
  const first = Scr.screenHtml(state({ q: 'agent', open: 0 }), kit), tab = Scr.screenHtml(state({ open: 3 }), kit), end = Scr.screenHtml(state({ open: 4 }), kit);
  ok('a passage opens whole, its words marked, with its page and the warning that a machine read it', /Invented &lt;Book&gt;, p\. 10\. Page numbers were read by machine/.test(first) && /<mark>agent<\/mark>/.test(first));
  const pair = { ...book, passages: [[0, 0, '10–11', 0, '', 0, 'x']] };
  ok('a sentence that runs over two pages gives both', /, pp\. 10–11\. Page numbers/.test(Scr.screenHtml(state({ book: pair, open: 0 }), kit)) && !says(() => bs.read(make({ passages: pair.passages }))));
  ok('a page the owner confirmed carries no warning', /p\. 11\.e2<\/p>/.test(Scr.screenHtml(state({ open: 1 }), kit)));
  ok('no text of the book can add a tag', !/<b>4/.test(tab) && /&lt;b&gt;4/.test(tab));
  const off = h => [/data-i="-?\d+" disabled>Previous/.test(h), /data-i="\d+" disabled>Next/.test(h)].join();
  ok('the way to the passage before stops at the first, and to the one after at the last', off(first) === 'true,false' && off(tab) === 'false,false' && off(end) === 'false,true', [first, tab, end].map(off).join(' '));

  head('offline passage recall');
  const practice = state({ open: 0, q: 'amber', book: { ...book, passages: [
    [0, 0, '11.e2', 0, '', 0, 'The amber pendulum swings between two posts. The violet compass points toward a <lamp>.'],
    BOOK.passages[3]
  ] } });
  const lesson = () => Scr.screenHtml(practice, kit);
  const study = { state: () => practice, kit: () => kit, render() {}, top() {} };
  ok('only eligible prose offers a quiz', lesson().includes('Quiz me on this passage') && !/bookQuiz/.test(tab + end));
  Scr.quiz(study, 'start');
  ok('the question hides the word and passage while keeping the page', !/pendulum|violet/.test(lesson()) &&
    /11.e2/.test(lesson()) && /read by machine/.test(lesson()));
  Scr.quiz(study, 'reveal');
  ok('reveal restores the term in its original sentence', lesson().includes('The amber <mark>pendulum</mark> swings'));
  Scr.quiz(study, 'again');
  ok('a missed prompt moves behind the next one and imported markup stays text',
    !/pendulum|<lamp>/.test(lesson()) && /&lt;lamp&gt;/.test(lesson()));
  Scr.quiz(study, 'reveal');
  Scr.quiz(study, 'known');
  ok('the missed prompt comes back hidden', /amber/.test(lesson()) && !/pendulum/.test(lesson()));
  Scr.quiz(study, 'reveal');
  Scr.quiz(study, 'known');
  ok('finishing returns to the same passage and keeps the search', practice.open === 0 && practice.q === 'amber' &&
    !practice.quiz && /pendulum/.test(lesson()));
  Scr.quiz(study, 'start');
  Scr.open(study, 1);
  ok('turning the page drops recall state', !practice.quiz && !/bookQuiz/.test(lesson()));
  ok('short fragments and numeric cells produce no prompts', !bs.recall([0, 0, '1', 0, '', 0, 'Too short. 2 | 5']).length);

  const clue = [0, 0, '12', 0, '', 0, 'The amber pendulum swings between two posts.'];
  ok('the citation cannot give away the answer', bs.recall(clue, 'Pendulum')[0].word === 'swings');

  head('its pictures');
  const album = { title: BOOK.title, type: 'image/webp', at: 0, pics: [['Table 2.1', '21', 80, 60, 1, ''], ['2-4', '22', 80, 60, 1, ''], ['Figure 1.2', '9', 80, 60, 1, ''], ['Figure 1.2', '10', 80, 60, 1, ''], ['eFigure 1.4', '9.e1', 80, 60, 1, ''],
    ['Figure 1.5', '11', 80, 60, 1, ''], ['Figure 1.6', '11', 80, 60, 1, '']] };
  const names = fs2.names(album), calls = t => fs2.called(t, names).join();
  ok('a name with two pictures has both, in their order', names.get('Figure 1.2').join() === '2,3' && names.size === 6);
  ok('a text calls figures and tables as print does: Figs., a panel, an electronic one, a list and a run', calls('(Fig. 1.2A; see Table 2.1)') === 'Figure 1.2,Table 2.1' && calls('eFigs. 1.4 and 1.2') === 'eFigure 1.4' &&
    calls('Figures 1.2, 1.5, and e1.4.') === 'Figure 1.2,Figure 1.5,eFigure 1.4' && calls('Figs. 1.2 to 1.6') === 'Figure 1.2,Figure 1.5,Figure 1.6', [calls('(Fig. 1.2A; see Table 2.1)'), calls('eFigs. 1.4 and 1.2'), calls('Figures 1.2, 1.5, and e1.4.'), calls('Figs. 1.2 to 1.6')].join(' | '));
  ok('and nothing where a number is not a figure\'s, or no picture has that name', !calls('A dose of 1.2 mg, Fig. 9.9, Tablet 2.1') && !calls('Config 1.2'));
  /* What tools/apex_figures.py keeps (its cut_all): the page a figure is named on, and the pages before and after such a one. */
  const pageOf = (named, pictures, more = []) => {
    const passages = named.map(pg => [0, 0, pg, 2, 'Figure 3.1', 0, 'x']).concat(more.map(pg => [0, 0, pg, 0, '', 0, 'Print.']));
    const l = pictures.map(pg => ['Figure 3.1', pg, 1, 1, 1, '']);
    return (fs2.names({ pics: l }, { passages }).get('Figure 3.1') || []).map(i => pictures[i]).join();
  };
  ok('a figure that goes on to another page keeps both its pictures: the electronic page after, the next number, and the page before',
    pageOf(['6'], ['6', '6.e1']) === '6,6.e1' && pageOf(['6'], ['6', '7']) === '6,7' && pageOf(['6.e2'], ['6.e1', '6.e2', '7']) === '6.e1,6.e2,7' && pageOf(['10'], ['9', '10'], ['9–10']) === '9,10',
    [pageOf(['6'], ['6', '6.e1']), pageOf(['6'], ['6', '7']), pageOf(['6.e2'], ['6.e1', '6.e2', '7']), pageOf(['10'], ['9', '10'], ['9–10'])].join(' | '));
  ok('and none two pages on, past electronic pages the book has, or with no picture on the page it is named on',
    pageOf(['6'], ['6', '6.e1', '6.e2']) === '6,6.e1' && pageOf(['6'], ['6', '7'], ['6–6.e1']) === '6' && pageOf(['6'], ['6', '8']) === '6' && pageOf(['6'], ['6', '7', '7.e1'], ['5', '8']) === '6,7' &&
    pageOf(['6'], ['7']) === '' && pageOf(['6'], ['6.e1']) === '' && pageOf(['701.e2', '702'], ['701', '701.e2', '702']) === '701.e2,702');
  const drawnBook = { ...book, passages: book.passages.map((p, i) => i === 0 ? p.slice(0, 6).concat(p[6] + ' See Fig. 1.2.') : p) }, pics = { list: album, names };
  const shownIn = h => (h.match(/data-pic="\d+"/g) || []).join().replace(/data-pic="|"/g, '');
  const at0 = more => Scr.screenHtml(state({ book: drawnBook, pics, ...more }), kit);
  ok('the results bring the pictures of what was found, each a button that names it and its page', shownIn(at0({ q: 'violet' })) === '0' && /data-action="bookPic" data-i="0" aria-label="Open Table 2\.1 · p\. 21"/.test(at0({ q: 'violet' })) && shownIn(at0({ q: 'reviewed' })) === '2,3');
  ok('a passage brings those it calls, and a caption its own, large', shownIn(at0({ open: 0 })) === '2,3' && !/book-pic own/.test(at0({ open: 0 })) && /class="book-pic own"[^>]*data-i="0"/.test(at0({ open: 3 })) && shownIn(at0({ open: 2 })) === '');
  ok('with no picture file there is none, and the screen offers to add one', shownIn(Scr.screenHtml(state({ q: 'violet' }), kit)) === '' && />Add its pictures</.test(Scr.screenHtml(state({}), kit)) && />Replace a file</.test(at0({})));
  ok('no name in a picture file can add a tag', !/<b>/.test(Scr.screenHtml(state({ pics: { list: { ...album, pics: [['Table 2.1', '<b>', 1, 1, 1, '']] }, names }, q: 'violet' }), kit)));

  head('adding, opening and removing');
  const world = (store, more = {}) => {
    const w = { B: { state: '', book: null, index: null, q: '', open: null, note: '', pics: null, work: '' }, pics: null, screen: 'home', toasts: [], persisted: 0, kept: store };
    const shelf = { ...fs2, load: async () => w.pics, clear: async () => { w.pics = null; }, head: async f => { if (f.bad) throw new Error('This picture file is damaged.'); return f; }, add: async (f, tell) => { w.said = []; tell(1, 7); w.said.push(w.B.work); if (f.full) throw new Error('QuotaExceededError'); w.pics = f; return f; } };
    const fake = { ...bs, load: async () => w.kept, save: async t => { w.kept = t; }, clear: async () => { w.kept = null; }, ...more };
    w.env = { state: () => w.B, bs: () => fake, fs: () => shelf, kit: () => kit, render: () => {}, screen: s => { w.screen = s; }, at: () => w.screen, top: () => {},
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
  w = world(make()); await Scr.go(w.env);
  const add = async f => { await Scr.takePics(w.env, f); return w.toasts[w.toasts.length - 1]; };
  ok('pictures are kept for this book, the screen counting them meanwhile', /on this device/.test(await add(album)) && w.B.pics.names.size === 2 && /5 pictures hidden/.test(w.B.note) && /1 of 7/.test(w.said[0]) && !w.B.work && w.persisted === 1, w.said[0]);
  const shifted = { ...album, pics: [['Table 2.1', '22'], ['Figure 1.2', '10']] };
  const refused = /No pictures match/.test(await add(shifted)) && w.pics === album;
  ok('a damaged picture file, or another book\'s, changes nothing and says why', refused && /damaged/.test(await add({ bad: 1 })) && /another book: Other/.test(await add({ ...album, title: 'Other' })) && w.B.pics.list === album && !w.B.work);
  ok('where the replacement has no room, the first pictures stay and it says so', /Free some space/.test(await add({ ...album, full: 1 })) && w.B.pics.list === album && !w.B.work);
  w.pics = shifted; w.B.state = ''; await Scr.go(w.env);
  const hidden = !w.B.pics && /No pictures match/.test(w.B.note);
  w.pics = { ...album, title: 'Other' }; w.B.state = ''; await Scr.go(w.env); const theirs = w.B.pics; w.pics = album; w.B.state = ''; await Scr.go(w.env);
  ok('kept pictures come back with their own book, and not with another', hidden && theirs === null && w.B.pics.list === album && w.B.pics.names.size === 2);
  w = world(null); await Scr.go(w.env);
  ok('with no book they are not taken', /Add the book file first/.test(await add(album)) && w.pics === null);
  w = world(null, { save: async () => { throw new Error('QuotaExceededError'); } }); await Scr.go(w.env); await Scr.take(w.env, make());
  ok('where the device will not keep it, it is searched now and the screen says until when', w.B.state === 'ready' && /only until Systole is closed/.test(Scr.screenHtml(w.B, kit)) && w.persisted === 0);
  w = world(make()); w.pics = album; await Scr.go(w.env);
  const buttons = () => (Scr.screenHtml(w.B, kit).match(/data-action="book\w+"/g) || []).join().replace(/data-action="book|"/g, '');
  const before = buttons(); Scr.ask(w.env, true); const asks = buttons(); Scr.ask(w.env, false);
  ok('removing asks on the screen first, and Keep it puts it back as it was', before === 'Input,Add,Ask' && asks === 'Input,Remove,Keep' && buttons() === before && w.kept !== null, before + ' / ' + asks);
  await Scr.remove(w.env);
  ok('and a yes forgets the book and its pictures here and in the store', w.kept === null && w.B.state === 'none' && w.B.book === null && w.pics === null && w.B.pics === null);

  head('and nothing else is handed it');
  const page = blankComments(read('app/systole.html'));
  const lines = page.split('\n').filter(l => /\bBOOK\b|\bBOOK_ENV\b|\bBookshelf\b|\bFigureshelf\b/.test(l));
  ok('the page names the book only in its own section and in the actions that call it', lines.length === 14 && lines.every(l => /^(const BOOK|function buildBook|function mountBook|  syncApexBrain:|  book\w+:|  goBook:)/.test(l)), lines.length + ' lines');
  const others = ['src/app', 'src/core', 'src/lab', 'src/ui', 'src/worker'].flatMap(d => fs.readdirSync(path.join(__dirname, '..', d)).filter(f => f.endsWith('.js')).map(f => d + '/' + f))
    .filter(f => !/(book|figure)(shelf|screen)\.js$/.test(f)).filter(f => /\bBOOK\b|Bookshelf|Figureshelf|systole-(book|figures)/.test(blankComments(read(f))));
  ok('and no other module names it, so Apex and the backup have no way to it', !others.length, others.join(', '));
  const own = ['src/core/bookshelf.js', 'src/core/figureshelf.js', 'src/app/bookscreen.js'].map(f => blankComments(read(f))).join('\n');
  ok('the three modules have no way to send anything', !/fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage|Apex[A-Z.]/.test(own));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
