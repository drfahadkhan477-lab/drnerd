/* ═════════════════════════════════════════════
   notesearchscreen.js — the notes search's wiring: the two listeners the page puts on the document for it, the
   repaint of its results, and the way in (docs/ROADMAP.md, E1).

   NoteSearch (src/core/notesearch.js) ranks the notes and writes the screen's markup; this is what the page does with
   it.

     install(doc, env)   the two listeners, added to doc once and in this order, so a render that replaces the screen
                         leaves no listener dead and needs none attached again:
                           typing in the search box: the query kept as typed, and the results alone drawn again, so
                             the box typed in is not rebuilt under the caret
                           a tap on a note, or on the way back: that note opened, or none, the screen drawn again,
                             and the page put back at its top
     repaint(doc, env)   the results block (.ns-out) drawn again for the query, where there is one
     go(env)             the way in: the screen shown, with no note open
     shelf(notes)        the notes there are to search: those handed, or none when the page has none (the page's
                         nsShelf(), one line handing over REF where it is declared)

   env is what they use of the page, each asked when it is used:
     env.state()     the page's NOTESEARCH: the query and the note open
     env.ns()        NoteSearch, which ranks and writes the results
     env.shelf()     the notes there are to search
     env.search      the page's ranker, handed to NoteSearch
     env.e           the page's escape
     env.render()    the page's render()
     env.repaint()   the page's nsRepaintResults()
     env.screen(s)   the page's screen set to s
     env.top()       the page scrolled to its top

   They were the page's goNoteSearch(), nsRepaintResults() and the two document.addEventListener calls below them,
   moved unchanged; the page keeps the two names as one line each, and installs the listeners where it added them.
   tests/verify-notesearchscreen-pure.js holds them over a document of its own, and verify-notesearch in a browser.

   No DOM of its own: what it touches is the document it is handed. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function repaint(doc, env){
  var out = doc.querySelector('.ns-out');
  if (!out) return;
  var st = env.state(), shelf = env.shelf();
  var ns = env.ns();
  out.innerHTML = ns.resultsHtml(st.q,
    ns.results(st.q, shelf, env.search), shelf.length, env.e);
}

function install(doc, env){
  /* Delegated once, from the document — see echo-patch for why. */
  doc.addEventListener('input', function(ev){
    var el = ev.target;
    if (!el || !el.hasAttribute || !el.hasAttribute('data-ns-q')) return;
    env.state().q = el.value;
    env.repaint();
  });
  doc.addEventListener('click', function(ev){
    var el = ev.target && ev.target.closest ? ev.target.closest('[data-ns-open],[data-ns-back]') : null;
    if (!el) return;
    env.state().open = el.hasAttribute('data-ns-open') ? el.getAttribute('data-ns-open') : null;
    env.render();
    try { env.top(); } catch (_) {}
  });
}

function go(env){ env.screen('notesearch'); env.state().open = null; env.render(); }

function shelf(notes){ return notes || []; }

root.NoteSearchScreen = { install: install, repaint: repaint, go: go, shelf: shelf };

})(typeof window !== 'undefined' ? window : this);
