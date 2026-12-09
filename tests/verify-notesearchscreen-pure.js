#!/usr/bin/env node
/*
 * The notes search's screen — src/app/notesearchscreen.js: its markup and its wiring.
 *
 *   node tests/verify-notesearchscreen-pure.js
 *
 * Pure Node, over a document of its own: elements that keep their attributes, a document that keeps the listeners it
 * is given and finds elements by the few selectors the wiring asks for, and a NoteSearch, a render() and a scroll that
 * say what they were asked. What each should do is worked out here by hand.
 *
 * What is measured, rather than assumed:
 *   - the markup, over the real NoteSearch: before two characters are typed, how many notes there are to search; with
 *     none matched, that none did, naming the query; else how many ("1 note", "2 notes"), a button for each with its
 *     id, chapter, section and the words around the match, the words typed marked; every word of a note, its id and
 *     the query escaped, so none can add a tag; an open note drawn whole in place of the list, its body through md()
 *     inside .ref-body, with a way back, and the search again when the note open is gone; the box with autocorrect
 *     off; and NoteSearch no longer writes any of it;
 *   - install() adds two listeners, one for typing and one for a tap, in that order, and asks the page for nothing else;
 *   - typing in the search box keeps the query exactly as typed and repaints the results alone; typing anywhere else
 *     does nothing;
 *   - a tap on a note, or on anything inside one, opens that note; a tap on the way back opens none; either draws the
 *     screen again and puts the page at its top, and a scroll that throws is let be; a tap elsewhere does nothing;
 *   - repaint() writes the results for the query, ranked by NoteSearch over the shelf with the page's ranker and drawn
 *     with the page's escape, into the results block, and does nothing, asking nothing, where there is no block;
 *   - go() puts the page on the notes search with no note open, then draws it;
 *   - the module reaches no name of the page's but through env;
 *   - the page: the module is written in once, in the notes search's section; buildNoteSearch(), goNoteSearch() and
 *     nsRepaintResults() are one line each; the page installs the listeners once and adds none of its own; and,
 *     through the page's own lines, buildNoteSearch() hands the module NOTESEARCH, the shelf, NoteSearch, the ranker,
 *     the escape, md() and icon(), and NOTESEARCH_ENV lends the page's NOTESEARCH, NoteSearch, shelf, ranker, escape,
 *     render(), screen and scroll.
 *
 * verify-notesearch is the browser half: it cuts this out of the page with the rest of the notes search and drives it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const N = require('../src/app/notesearchscreen.js').NoteSearchScreen;
const NS = require('../src/core/notesearch.js').NoteSearch;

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
    ns: () => (o.noNs ? (() => { throw new Error('NoteSearch asked'); })() : Object.assign({}, NS, {
      results: (q, sh, srch) => { log.push('ranked over ' + sh.length + (srch === search ? ' with the page\'s ranker' : ' with another')); return (o.hits || []).slice(); } })),
    render: () => log.push('render, open ' + st.open), repaint: () => log.push('repaint'), screen: s => log.push('screen ' + s),
    top: () => { log.push('top'); if (o.topThrows) throw new Error('no scroll'); } };
  const find = (a, v) => els.find(x => x.attrs[a] === v), cls = c => els.find(x => x.cls === c);
  const fire = (t, target) => run(() => listeners.filter(l => l[0] === t).forEach(l => l[1]({ target })));
  return { log, doc, st, env, listeners, find, cls, fire };
};
const installed = o => { const s = screen(o); run(() => N.install(s.doc, s.env)); return s; };

/* The markup, over the real NoteSearch, with the app's escaper: all five characters. */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const NOTES = [
  { id: 'n1', title: 'Arrhythmias · Therapy — Drug choice for AF by heart substrate',
    body: 'Without structural disease use flecainide or propafenone; with CAD use sotalol or dofetilide; sotalol needs renal dosing. Sotalol again.' },
  { id: 'n2', title: 'Arrhythmias · Therapy — Sotalol: reverse use dependence, renal dosing and in-hospital initiation', source: 'Chapter 46',
    body: '**Sotalol** shows reverse use dependence.\n\n![Fig. 46.2 — shock](refimg://arrhythmias/page_117.jpg)\n\nStart in hospital.' },
  { id: 'n3', title: 'Heart failure — Devices', body: 'An ICD is indicated after MI with EF 30% or less.' },
];
/* search() as the app returns it: notes, best first. */
const fakeSearch = ids => () => ids.map(id => ({ meta: { kind: 'r', id } }));
const kit = (o = {}) => Object.assign({ ns: NS, search: fakeSearch([]), e: esc, md: x => x, icon: () => '' }, o);
/* Every tag in a string of markup, by name, so a check can say no tag but these was added. */
const tags = h => (String(h).match(/<\/?([a-z0-9]+)/gi) || []).map(t => t.replace(/[</]/g, '').toLowerCase());

head('the results: before typing, none matched, and the count');
{
  const hint = run(() => N.resultsHtml(kit(), '', [], 530));
  ok('nothing typed says how many notes there are to search', hint === '<p class="ns-hint">Type a drug, trial, sign or syndrome to search your 530 notes.</p>', hint);
  const one = run(() => N.resultsHtml(kit(), ' s ', [NOTES[0]], 530));
  ok('one character, spaces round it trimmed, is not yet a search, even with a list handed', /search your 530 notes/.test(one) && !/ns-list/.test(one), one);
  const total = run(() => N.resultsHtml(kit(), '', [], '<9>'));
  ok('the count of notes goes through the escape', /your &lt;9&gt; notes/.test(total), total);
  const none = run(() => N.resultsHtml(kit(), '  zzzz ', [], 530));
  ok('none matched says so, naming the query as typed, trimmed', none === '<p class="ns-hint">No note matched <b>zzzz</b>. The index matches words, not meaning — try a shorter or broader term.</p>', none);
  const noneX = run(() => N.resultsHtml(kit(), '"><img src=x onerror=alert(1)>', [], 530));
  ok('and the query named is escaped, adding no tag but its <b>', J(tags(noneX)) === J(['p', 'b', 'b', 'p']) && /&quot;&gt;&lt;img/.test(noneX), noneX);
  const c1 = run(() => N.resultsHtml(kit(), 'sotalol', [NOTES[1]], 530)), c2 = run(() => N.resultsHtml(kit(), 'sotalol', [NOTES[1], NOTES[0]], 530));
  ok('the count: "1 note" for one, "2 notes" for two', c1.startsWith('<p class="ns-count">1 note</p>') && c2.startsWith('<p class="ns-count">2 notes</p>'), c1.slice(0, 40) + ' | ' + c2.slice(0, 40));
  ok('a button for each note, carrying its id, in the order handed', J((c2.match(/data-ns-open="[^"]*"/g) || [])) === J(['data-ns-open="n2"', 'data-ns-open="n1"']), c2.slice(0, 200));
}

head('the results: a row');
{
  const list = run(() => N.resultsHtml(kit(), 'sotalol', [NOTES[1], NOTES[0]], 530));
  ok('the chapter shown apart from the section', /<span class="ns-chapter">Arrhythmias · Therapy<\/span><span class="ns-title"><mark>Sotalol<\/mark>: reverse use dependence/.test(list), list.slice(0, 260));
  ok('the words around the match quoted with figures and markup gone, the word typed marked', /<span class="ns-snippet"><mark>Sotalol<\/mark> shows reverse use dependence\. Start in hospital\.<\/span>/.test(list) && !/refimg|\*\*/.test(list),
     (list.match(/<span class="ns-snippet">[^]*?<\/span>/) || ['no snippet'])[0]);
  const bare = run(() => N.resultsHtml(kit(), 'devices', [{ id: 'd', title: 'Devices after MI', body: 'ICD.' }], 3));
  ok('a title with no chapter shows no chapter, the whole title as the section', !/ns-chapter/.test(bare) && /<span class="ns-title"><mark>Devices<\/mark> after MI<\/span>/.test(bare), bare.slice(0, 200));
  const hostile = run(() => N.resultsHtml(kit(), 'sotalol', [{ id: '"><script>', title: '<i>Ch</i> — <b>sotalol</b>', body: '<img src=x> sotalol' }], 1));
  ok('an id, a chapter, a section and a quote are each escaped, adding no tag but the row\'s and <mark>',
     /data-ns-open="&quot;&gt;&lt;script&gt;"/.test(hostile) && /&lt;i&gt;Ch&lt;\/i&gt;/.test(hostile)
       && tags(hostile).every(t => ['p', 'ul', 'li', 'button', 'span', 'mark'].includes(t)), hostile);
}

head('the screen: the box, the note open, and the way back');
{
  let searched = '';
  const scr = run(() => N.screenHtml({ q: '"><b>', open: null }, NOTES, kit({ search: q => { searched = q; return []; }, icon: (n, c) => '[' + n + ' ' + c + ']' })));
  ok('the query is escaped into the box\'s value', /value="&quot;&gt;&lt;b&gt;"/.test(scr), (String(scr).match(/value="[^"]*"/) || [''])[0]);
  ok('the box turns off autocorrect, which rewrites drug names on an iPad', /autocorrect="off"/.test(scr) && /spellcheck="false"/.test(scr) && /autocapitalize="off"/.test(scr));
  ok('the head carries the page\'s icon, and the results are ranked with the ranker in the kit', /<span class="page-eyebrow">\[note icon-sm\] Reference library<\/span>/.test(scr) && searched === '"><b>', searched);
  const empty = run(() => N.screenHtml({ q: '', open: null }, null, kit()));
  ok('with no shelf, the box, and nothing to search', /data-ns-q="1"/.test(empty) && /value=""/.test(empty) && /search your 0 notes/.test(empty), empty.slice(-160));
  const found = run(() => N.screenHtml({ q: 'sotalol', open: null }, NOTES, kit({ search: fakeSearch(['n1', 'n2', 'n3']) })));
  ok('the results for what is typed, ranked by NoteSearch, are drawn under the box', /<div class="ns-out" aria-live="polite"><p class="ns-count">3 notes<\/p>/.test(found)
     && J((found.match(/data-ns-open="[^"]*"/g) || [])) === J(['data-ns-open="n2"', 'data-ns-open="n1"', 'data-ns-open="n3"']), (found.match(/data-ns-open="[^"]*"/g) || []).join(' '));
  let mdSeen = '';
  const opened = run(() => N.screenHtml({ q: 'sotalol', open: 'n2' }, NOTES, kit({ md: b => { mdSeen = b; return '<figure>rendered</figure>'; }, icon: n => '<svg>' + n + '</svg>' })));
  ok('an open note replaces the list', /<h2 class="ns-note-title">Sotalol: reverse use dependence/.test(opened) && !/data-ns-q/.test(opened) && !/ns-out/.test(opened), opened.slice(0, 200));
  ok('its body goes through md(), so its figures render, inside .ref-body for the Notes screen\'s figure styling', mdSeen === NOTES[1].body && /<div class="ref-body"><figure>rendered<\/figure><\/div>/.test(opened));
  ok('with a way back to the results, its chapter and its source', /<button class="ns-back" data-ns-back="1"><svg>arrow-left<\/svg> Results<\/button>/.test(opened)
     && /<p class="ns-chapter">Arrhythmias · Therapy<\/p>/.test(opened) && /<p class="ns-source">Chapter 46<\/p>/.test(opened), opened.slice(0, 260));
  const numeric = run(() => N.screenHtml({ q: '', open: 7 }, [{ id: '7', title: 'Seven', body: '' }], kit()));
  ok('an id is matched as text, whatever its type', /ns-note-title">Seven</.test(numeric), numeric.slice(0, 120));
  const missing = run(() => N.screenHtml({ q: 'sotalol', open: 'gone' }, NOTES, kit()));
  ok('a note open that is no longer on the shelf falls back to the search', /data-ns-q/.test(missing) && !/ns-note-title/.test(missing));
  const x = run(() => N.noteHtml(kit({ icon: null }), { id: 'h', title: '<i>c</i> — <b>s</b>', source: '<u>src</u>', body: 'b' }));
  ok('a note\'s chapter, section and source are escaped, and with no icon() the way back still draws',
     /<p class="ns-chapter">&lt;i&gt;c&lt;\/i&gt;<\/p>/.test(x) && /ns-note-title">&lt;b&gt;s&lt;\/b&gt;</.test(x) && /ns-source">&lt;u&gt;src&lt;\/u&gt;</.test(x) && /data-ns-back="1"> Results/.test(x), x);
  const plainNote = run(() => N.noteHtml(kit(), { id: 'p', title: 'Only a section', body: null }));
  ok('a note with no chapter, no source and no body draws its section and an empty body', !/ns-chapter|ns-source/.test(plainNote) && /ns-note-title">Only a section</.test(plainNote) && /<div class="ref-body"><\/div>/.test(plainNote), plainNote);
}

head('NoteSearch no longer writes the screen');
{
  const core = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'notesearch.js'), 'utf8'));
  const left = ['screenHtml', 'resultsHtml', 'noteHtml'].filter(f => f in NS || new RegExp('function ' + f + '\\b').test(core));
  ok('no screenHtml, resultsHtml or noteHtml there, offered or written; NoteSearch ranks, quotes and marks', left.length === 0 && typeof NS.results === 'function' && typeof NS.highlight === 'function', left.join(' ') || 'none');
}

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
  ok('the results for the query, ranked by NoteSearch over the shelf with the page\'s ranker, drawn with the page\'s escape: none matched, naming the query',
     r === undefined && s.cls('ns-out').innerHTML === '<p class="ns-hint">No note matched <b>E(tamponade)</b>. The index matches words, not meaning — try a shorter or broader term.</p>'
       && J(s.log) === J(['ranked over 3 with the page\'s ranker']), J([r, s.cls('ns-out').innerHTML, s.log]));
  const h = screen({ hits: [{ id: 'r7', title: 'Ch — Effusion', body: 'pulsus' }] }); h.st.q = 'tamponade';
  const rh = run(() => N.repaint(h.doc, h.env)), hh = h.cls('ns-out').innerHTML || '';
  ok('and with one matched, the count and the note\'s button, its id through the page\'s escape',
     rh === undefined && hh.startsWith('<p class="ns-count">1 note</p><ul class="ns-list"><li><button class="ns-hit" data-ns-open="E(r7)">'), J([rh, hh.slice(0, 140)]));
  const t = screen(); t.st.q = 't';
  const rt = run(() => N.repaint(t.doc, t.env));
  ok('and with one character typed, how many notes there are on the shelf to search',
     rt === undefined && t.cls('ns-out').innerHTML === '<p class="ns-hint">Type a drug, trial, sign or syndrome to search your E(3) notes.</p>', J([rt, t.cls('ns-out').innerHTML]));
  const n = screen({ noOut: true, noNs: true }), rn = run(() => N.repaint(n.doc, n.env));
  ok('with no results block nothing is written, and NoteSearch is not asked', rn === undefined && n.log.length === 0, String(rn));
  const g = screen(); g.st.open = 'r7'; const rg = run(() => N.go(g.env));
  ok('go() puts the page on the notes search with no note open, then draws it', rg === undefined && g.st.open === null && J(g.log) === J(['screen notesearch', 'render, open null']), J([rg, g.log]));
}

head('the module reaches the page only through what it is handed');
{
  const mod = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'notesearchscreen.js'), 'utf8')).replace(/'[^'\n]*'/g, "''");
  const body = mod.slice(mod.indexOf('(function (root) {'), mod.indexOf('root.NoteSearchScreen'));
  const seen = ['document', 'window', 'NOTESEARCH', 'NoteSearch', 'REF', 'search', 'nsShelf', 'nsSearch', 'render', 'nsRepaintResults', 'S', 'e', 'md', 'icon', 'scrollTo']
    .filter(t => new RegExp('(?<![.\\w$])' + t + '\\b(?!\\s*:)').test(body));
  ok('no name of the page\'s is used but through env or kit, or the document it is handed', body.length > 0 && seen.length === 0, seen.join(' ') || 'none');
}

head('the page');
{
  /* Read with its comments blanked; positions are kept, so code found in the blanked copy is taken from the real one. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const shell = blankComments(raw);
  const n = t => shell.split(t).length - 1;
  const slot = '@@SLOT[src:src/app/notesearchscreen.js]@@', section = shell.indexOf('@@SLOT[src:src/core/notesearch.js]@@');
  ok('the module is written into the page once, in the notes search\'s section, below NoteSearch', n(slot) === 1 && section >= 0 && shell.indexOf(slot) > section, [n(slot), shell.indexOf(slot) - section].join(' '));
  const LINES = ['function buildNoteSearch(){ return NoteSearchScreen.screenHtml(NOTESEARCH,nsShelf(),{ns:NoteSearch,search:(q,o)=>search(q,o),e,md,icon}); }',
    'function goNoteSearch(){ NoteSearchScreen.go(NOTESEARCH_ENV); }', 'function nsRepaintResults(){ NoteSearchScreen.repaint(document,NOTESEARCH_ENV); }', 'NoteSearchScreen.install(document,NOTESEARCH_ENV);'];
  ok('buildNoteSearch(), goNoteSearch() and nsRepaintResults() are one line each, declared once, and the page installs the listeners once, all below the slot',
     LINES.every(l => n(l) === 1 && shell.indexOf(l) > shell.indexOf(slot)) && ['buildNoteSearch', 'goNoteSearch', 'nsRepaintResults'].every(f => n('function ' + f + '(') === 1), LINES.map(l => n(l)).join(' '));
  /* nsSearch() was the page's one guard between this screen and the ranker; search() is always the page's, so since E1 part
     7n the kit and NOTESEARCH_ENV each hand an arrow into it, and the name is gone. */
  const envText = (shell.match(/const NOTESEARCH_ENV=\{[\s\S]*?\};/) || [''])[0];
  ok('the kit and NOTESEARCH_ENV hand the ranker as an arrow into the page\'s search(), and nsSearch is gone',
     n('nsSearch') === 0 && envText.split('search:(q,o)=>search(q,o),').length === 2, [n('nsSearch'), envText.split('search:(q,o)=>search(q,o),').length - 1].join(' '));
  ok('and the page calls no markup of NoteSearch\'s', n('NoteSearch.screenHtml') === 0 && n('NoteSearch.resultsHtml') === 0 && n('NoteSearch.noteHtml') === 0,
     ['screenHtml', 'resultsHtml', 'noteHtml'].map(f => n('NoteSearch.' + f)).join(' '));
  ok('and the page adds no listener of its own for it', n("hasAttribute('data-ns-q')") === 0 && n("closest('[data-ns-open],[data-ns-back]')") === 0, [n("hasAttribute('data-ns-q')"), n("closest('[data-ns-open],[data-ns-back]')")].join(' '));
  /* The page's own lines, from its NOTESEARCH to the install (the module's slot left out, as the module is loaded first),
     over this suite's document, with the page's own nsShelf()
     and its arrows into search() reading a REF and a search() of the suite's. */
  const at = raw.indexOf('var NOTESEARCH = '), end = raw.indexOf('NoteSearchScreen.install(document,NOTESEARCH_ENV);');
  const pageLines = at >= 0 && end > at ? raw.slice(at, end + 'NoteSearchScreen.install(document,NOTESEARCH_ENV);'.length).replace(/^@@SLOT\[[^\]]+\]@@$/gm, '') : 'throw new Error("no notes search section")';
  const s = screen();
  const ctx = { document: s.doc, calls: [] }; ctx.window = ctx; vm.createContext(ctx);
  const loaded = run(() => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'notesearchscreen.js'), 'utf8')
    + '\n' + fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'notesearch.js'), 'utf8')
    + '\nvar S={screen:"home"}; var REF=[{id:"r7",title:"Ch — Seven",body:"b7"},{id:"r8",title:"Ch — Eight",body:"b8"}]; function search(q,o){ calls.push("search " + q); return []; }'
    + '\nconst e=s=>"esc(" + s + ")"; function md(x){ return "md(" + x + ")"; } function icon(x){ return "icon(" + x + ")"; }'
    + '\nvar NS_RESULTS=NoteSearch.results; NoteSearch.results=(q,shelf,srch)=>{ calls.push("results over " + shelf.length); return NS_RESULTS(q,shelf,srch); };'
    + '\nfunction render(){ calls.push("render " + S.screen + " open " + NOTESEARCH.open); }\nscrollTo=(x,y)=>calls.push("scroll " + x + "," + y);\n' + pageLines + '\n"loaded"', ctx));
  const went = run(() => { vm.runInContext('NOTESEARCH.open="r8"; goNoteSearch();', ctx); s.find('data-ns-q', '').value = 'mr'; s.fire('input', s.find('data-ns-q', ''));
    s.fire('click', s.find('data-ns-open', 'r7')); return J({ calls: ctx.calls, out: s.cls('ns-out').innerHTML, st: vm.runInContext('NOTESEARCH', ctx), listeners: s.listeners.length }); });
  ok('through the page\'s own lines, NOTESEARCH_ENV lends its NOTESEARCH, NoteSearch, shelf, ranker, escape, render(), screen and scroll',
     loaded === 'loaded' && went === J({ calls: ['render notesearch open null', 'results over 2', 'search mr', 'render notesearch open r7', 'scroll 0,0'],
       out: '<p class="ns-hint">No note matched <b>esc(mr)</b>. The index matches words, not meaning — try a shorter or broader term.</p>', st: { q: 'mr', open: 'r7' }, listeners: 2 }),
     String(loaded === 'loaded' ? went : loaded));
  /* buildNoteSearch(), through the same lines: the list for what is typed, then the note open. */
  const drawn = run(() => { ctx.calls.length = 0; const list = vm.runInContext('NOTESEARCH.open=null; NOTESEARCH.q="<q>"; buildNoteSearch()', ctx);
    const note = vm.runInContext('NOTESEARCH.open="r8"; buildNoteSearch()', ctx); return { list, note, calls: ctx.calls.slice() }; });
  ok('and buildNoteSearch() hands the module NOTESEARCH, the shelf, NoteSearch, the ranker, the escape and icon(): the box holds the query through the escape, over the page\'s two notes',
     typeof drawn === 'object' && drawn.list.includes('icon(note) Reference library') && drawn.list.includes('value="esc(<q>)"') && drawn.list.includes('No note matched <b>esc(<q>)</b>')
       && J(drawn.calls) === J(['results over 2', 'search <q>']), typeof drawn === 'object' ? J([drawn.list.slice(0, 120), drawn.calls]) : String(drawn));
  ok('and md(): the note open is drawn through the page\'s md(), with its icon',
     typeof drawn === 'object' && drawn.note.includes('icon(arrow-left) Results') && drawn.note.includes('<h2 class="ns-note-title">esc(Eight)</h2>') && drawn.note.includes('<div class="ref-body">md(b8)</div>'),
     typeof drawn === 'object' ? drawn.note.slice(0, 200) : String(drawn));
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
