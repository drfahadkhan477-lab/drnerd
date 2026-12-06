#!/usr/bin/env node
/*
 * The notes search's wiring — src/app/notesearchscreen.js.
 *
 *   node tests/verify-notesearchscreen-pure.js
 *
 * Pure Node, over a document of its own: elements that keep their attributes, a document that keeps the listeners it
 * is given and finds elements by the few selectors the wiring asks for, and a NoteSearch, a render() and a scroll that
 * say what they were asked. What each should do is worked out here by hand.
 *
 * What is measured, rather than assumed:
 *   - install() adds two listeners, one for typing and one for a tap, in that order, and asks the page for nothing else;
 *   - typing in the search box keeps the query exactly as typed and repaints the results alone; typing anywhere else
 *     does nothing;
 *   - a tap on a note, or on anything inside one, opens that note; a tap on the way back opens none; either draws the
 *     screen again and puts the page at its top, and a scroll that throws is let be; a tap elsewhere does nothing;
 *   - repaint() writes NoteSearch's results for the query, over the shelf and with the page's ranker and escape, into
 *     the results block, and does nothing, asking nothing, where there is no block;
 *   - go() puts the page on the notes search with no note open, then draws it;
 *   - the module reaches no name of the page's but through env;
 *   - the page: the module is written in once, in the notes search's section; goNoteSearch() and nsRepaintResults()
 *     are one line each; the page installs the listeners once and adds none of its own; and, through the page's own
 *     lines, NOTESEARCH_ENV lends the page's NOTESEARCH, NoteSearch, shelf, ranker, escape, render(), screen and scroll.
 *
 * verify-notesearch is the browser half: it cuts this out of the page with the rest of the notes search and drives it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const N = require('../src/app/notesearchscreen.js').NoteSearchScreen;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + String(detail).replace(/\s+/g, ' ') : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const run = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };

const matches = (el, sel) => sel.split(',').some(p => { p = p.trim(); let m;
  if ((m = /^\[([a-z-]+)\]$/.exec(p))) return m[1] in el.attrs;
  if ((m = /^\.([a-z-]+)$/.exec(p))) return el.cls === m[1];
  return false; });

/* A screen: a search box, a note's card with a title inside it, the way back, something else, and, where asked, the
   results block. */
const screen = (o = {}) => {
  const log = [];
  const el = (attrs, cls, parent) => { const x = { attrs, cls, parent, value: '' };
    x.hasAttribute = a => a in x.attrs; x.getAttribute = a => (a in x.attrs ? x.attrs[a] : null);
    x.closest = s => { for (let y = x; y; y = y.parent) if (matches(y, s)) return y; return null; }; return x; };
  const card = el({ 'data-ns-open': 'r7' }), els = [el({ 'data-ns-q': '' }), card, el({}, 'ns-title', card), el({ 'data-ns-back': '' }), el({ 'data-action': 'goHome' })];
  if (!o.noOut) els.push(el({}, 'ns-out'));
  const listeners = [];
  const doc = { addEventListener: (t, f) => listeners.push([t, f]), querySelector: s => els.find(x => matches(x, s)) || null };
  const st = { q: '', open: 'r1' };
  const shelf = [{ id: 'r7' }, { id: 'r8' }, { id: 'r9' }];
  const search = () => [];
  const env = { state: () => st, shelf: () => shelf, search, e: s => 'E(' + s + ')',
    ns: () => (o.noNs ? (() => { throw new Error('NoteSearch asked'); })() : { resultsHtml: (q, r, n, e) => 'for ' + J(q) + ': ' + J(r) + ' of ' + n + ' ' + e('<'),
      results: (q, sh, srch) => { log.push('ranked over ' + sh.length + (srch === search ? ' with the page\'s ranker' : ' with another')); return ['hit:' + q]; } }),
    render: () => log.push('render, open ' + st.open), repaint: () => log.push('repaint'), screen: s => log.push('screen ' + s),
    top: () => { log.push('top'); if (o.topThrows) throw new Error('no scroll'); } };
  const find = (a, v) => els.find(x => x.attrs[a] === v), cls = c => els.find(x => x.cls === c);
  const fire = (t, target) => run(() => listeners.filter(l => l[0] === t).forEach(l => l[1]({ target })));
  return { log, doc, st, env, listeners, find, cls, fire };
};
const installed = o => { const s = screen(o); run(() => N.install(s.doc, s.env)); return s; };

head('install(): two listeners on the document, once');
{
  const s = screen(), r = run(() => N.install(s.doc, s.env));
  ok('one for typing, one for a tap, in that order, and nothing else asked of the page', r === undefined && J(s.listeners.map(l => l[0])) === J(['input', 'click']) && s.log.length === 0,
     J([r, s.listeners.map(l => l[0]), s.log]));
}

head('typing in the search box');
{
  const typed = ['', 'echo', 'a <b> & c', '  spaced  '].map(v => { const s = installed(); s.find('data-ns-q', '').value = v; s.fire('input', s.find('data-ns-q', '')); return [s.st.q, s.log.join()]; });
  ok('the query is kept exactly as typed, spaces and markup included, and the results alone repainted',
     J(typed) === J([['', 'repaint'], ['echo', 'repaint'], ['a <b> & c', 'repaint'], ['  spaced  ', 'repaint']]), J(typed));
  const s = installed();
  [s.find('data-action', 'goHome'), s.find('data-ns-open', 'r7'), null, {}].forEach(t => { if (t) t.value = 'x'; s.fire('input', t); });
  ok('typing anywhere else, into nothing, or into a node with no attributes, changes and repaints nothing', s.st.q === '' && s.log.length === 0, J([s.st.q, s.log]));
}

head('a tap on a note, or on the way back');
{
  const a = installed(); a.fire('click', a.find('data-ns-open', 'r7'));
  ok('a tap on a note opens it, draws the screen again, and puts the page at its top', a.st.open === 'r7' && J(a.log) === J(['render, open r7', 'top']), J([a.st.open, a.log]));
  const b = installed(); b.fire('click', b.cls('ns-title'));
  ok('a tap inside a note\'s card opens that note', b.st.open === 'r7' && J(b.log) === J(['render, open r7', 'top']), J([b.st.open, b.log]));
  const c = installed(); c.st.open = 'r7'; c.fire('click', c.find('data-ns-back', ''));
  ok('the way back opens none, and draws the screen again at its top', c.st.open === null && J(c.log) === J(['render, open null', 'top']), J([c.st.open, c.log]));
  const d = installed({ topThrows: true }), rd = d.fire('click', d.find('data-ns-open', 'r7'));
  ok('a scroll that throws is let be', rd === undefined && d.st.open === 'r7' && J(d.log) === J(['render, open r7', 'top']), J([rd, d.log]));
  const e = installed();
  [e.find('data-action', 'goHome'), e.find('data-ns-q', ''), null, {}].forEach(t => e.fire('click', t));
  ok('a tap anywhere else, on nothing, or on a node that cannot look up its ancestors, does nothing', e.st.open === 'r1' && e.log.length === 0, J([e.st.open, e.log]));
}

head('repaint() and the way in');
{
  const s = screen(); s.st.q = 'tamponade';
  const r = run(() => N.repaint(s.doc, s.env));
  ok('NoteSearch\'s results for the query, ranked over the shelf with the page\'s ranker, written with the count and the page\'s escape',
     r === undefined && s.cls('ns-out').innerHTML === 'for "tamponade": ["hit:tamponade"] of 3 E(<)' && J(s.log) === J(['ranked over 3 with the page\'s ranker']), J([r, s.cls('ns-out').innerHTML, s.log]));
  const n = screen({ noOut: true, noNs: true }), rn = run(() => N.repaint(n.doc, n.env));
  ok('with no results block nothing is written, and NoteSearch is not asked', rn === undefined && n.log.length === 0, String(rn));
  const g = screen(); g.st.open = 'r7'; const rg = run(() => N.go(g.env));
  ok('go() puts the page on the notes search with no note open, then draws it', rg === undefined && g.st.open === null && J(g.log) === J(['screen notesearch', 'render, open null']), J([rg, g.log]));
}

head('the module reaches the page only through what it is handed');
{
  const mod = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'notesearchscreen.js'), 'utf8')).replace(/'[^'\n]*'/g, "''");
  const body = mod.slice(mod.indexOf('(function (root) {'), mod.indexOf('root.NoteSearchScreen'));
  const seen = ['document', 'window', 'NOTESEARCH', 'NoteSearch', 'REF', 'search', 'nsShelf', 'nsSearch', 'render', 'nsRepaintResults', 'S', 'e', 'scrollTo']
    .filter(t => new RegExp('(?<![.\\w$])' + t + '\\b(?!\\s*:)').test(body));
  ok('no name of the page\'s is used but through env, or the document it is handed', body.length > 0 && seen.length === 0, seen.join(' ') || 'none');
}

head('the page');
{
  /* Read with its comments blanked; positions are kept, so code found in the blanked copy is taken from the real one. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const shell = blankComments(raw);
  const n = t => shell.split(t).length - 1;
  const slot = '@@SLOT[src:src/app/notesearchscreen.js]@@', section = shell.indexOf('@@SLOT[src:src/core/notesearch.js]@@');
  ok('the module is written into the page once, in the notes search\'s section, below NoteSearch', n(slot) === 1 && section >= 0 && shell.indexOf(slot) > section, [n(slot), shell.indexOf(slot) - section].join(' '));
  const LINES = ['function goNoteSearch(){ NoteSearchScreen.go(NOTESEARCH_ENV); }', 'function nsRepaintResults(){ NoteSearchScreen.repaint(document,NOTESEARCH_ENV); }', 'NoteSearchScreen.install(document,NOTESEARCH_ENV);'];
  ok('goNoteSearch() and nsRepaintResults() are one line each, declared once, and the page installs the listeners once, all below the slot',
     LINES.every(l => n(l) === 1 && shell.indexOf(l) > shell.indexOf(slot)) && ['goNoteSearch', 'nsRepaintResults'].every(f => n('function ' + f + '(') === 1), LINES.map(l => n(l)).join(' '));
  ok('and the page adds no listener of its own for it', n("hasAttribute('data-ns-q')") === 0 && n("closest('[data-ns-open],[data-ns-back]')") === 0, [n("hasAttribute('data-ns-q')"), n("closest('[data-ns-open],[data-ns-back]')")].join(' '));
  /* The page's own lines, from its NOTESEARCH to the install (the module's slot left out, as the module is loaded first),
     over this suite's document, with the page's own nsShelf()
     and nsSearch() reading a REF and a search() of the suite's. */
  const at = raw.indexOf('var NOTESEARCH = '), end = raw.indexOf('NoteSearchScreen.install(document,NOTESEARCH_ENV);');
  const pageLines = at >= 0 && end > at ? raw.slice(at, end + 'NoteSearchScreen.install(document,NOTESEARCH_ENV);'.length).replace(/^@@SLOT\[[^\]]+\]@@$/gm, '') : 'throw new Error("no notes search section")';
  const s = screen();
  const ctx = { document: s.doc, calls: [] }; ctx.window = ctx; vm.createContext(ctx);
  const loaded = run(() => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'notesearchscreen.js'), 'utf8')
    + '\nvar S={screen:"home"}; var REF=[{id:"r7"},{id:"r8"}]; function search(q,o){ calls.push("search " + q); return []; }'
    + '\nconst e=s=>"esc(" + s + ")"; function md(x){ return x; } function icon(x){ return x; }'
    + '\nvar NoteSearch={ screenHtml:()=>"", results:(q,shelf,srch)=>{ calls.push("results over " + shelf.length); srch(q); return []; }, resultsHtml:(q,r,n,esc)=>"page results " + q + " of " + n + " " + esc("<") };'
    + '\nfunction render(){ calls.push("render " + S.screen + " open " + NOTESEARCH.open); }\nscrollTo=(x,y)=>calls.push("scroll " + x + "," + y);\n' + pageLines + '\n"loaded"', ctx));
  const went = run(() => { vm.runInContext('NOTESEARCH.open="r8"; goNoteSearch();', ctx); s.find('data-ns-q', '').value = 'mr'; s.fire('input', s.find('data-ns-q', ''));
    s.fire('click', s.find('data-ns-open', 'r7')); return J({ calls: ctx.calls, out: s.cls('ns-out').innerHTML, st: vm.runInContext('NOTESEARCH', ctx), listeners: s.listeners.length }); });
  ok('through the page\'s own lines, NOTESEARCH_ENV lends its NOTESEARCH, NoteSearch, shelf, ranker, escape, render(), screen and scroll',
     loaded === 'loaded' && went === J({ calls: ['render notesearch open null', 'results over 2', 'search mr', 'render notesearch open r7', 'scroll 0,0'], out: 'page results mr of 2 esc(<)', st: { q: 'mr', open: 'r7' }, listeners: 2 }),
     String(loaded === 'loaded' ? went : loaded));
}

head('the notes there are to search, moved from the page');
{
  const notes = [{ id: 'r1' }];
  ok('the notes the page hands over, the very list', run(() => N.shelf(notes)) === notes);
  const none = [null, undefined].map(v => run(() => J(N.shelf(v)))).join(' ');
  ok('and none when the page has none', none === '[] []', none);
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw), n = t => page.split(t).length - 1;
  const LINE = "function nsShelf(){ return NoteSearchScreen.shelf(typeof REF !== 'undefined' ? REF : null); }";
  ok('the page\'s nsShelf() is one line handing over REF where it is declared, defined once', n(LINE) === 1 && n('function nsShelf(') === 1, `${n(LINE)} of that line, ${n('function nsShelf(')} in all`);
  ok('and no copy of the rule', n('&& REF) ? REF : []') === 0, String(n('&& REF) ? REF : []')));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
