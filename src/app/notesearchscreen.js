/* ═════════════════════════════════════════════
   notesearchscreen.js — the notes search's screen: its markup, the two listeners the page puts on the document for
   it, the repaint of its results, and the way in (docs/ROADMAP.md, E1).

   NoteSearch (src/core/notesearch.js) ranks the notes, quotes them and marks the words typed; this draws the screen
   with it, and is what the page does with it.

     screenHtml(state, notes, kit)   the screen's markup, as a string: the note open, whole, with a way back to the
                                     results; or, with none open or the one open gone from the shelf, the page's head,
                                     the search box holding the query, and the results for it
     resultsHtml(kit, query, list, total)
                                     the results block's inside: with fewer than NoteSearch.MIN_QUERY characters
                                     typed, how many notes there are to search (total); with none matched, that none
                                     did, naming the query; else how many, and a button for each note in the list,
                                     with its chapter, its section and the words around the match, the words typed
                                     marked
     noteHtml(kit, note)             one note, whole: the way back, its chapter, its section, its source where it has
                                     one, and its body through the page's md(), which draws its figures, inside
                                     .ref-body so they take the Notes screen's figure styling

       state       the page's NOTESEARCH. Read, never changed: q, what is typed; open, the id of the note open (null
                   for none)
       notes       the notes there are to search (the page's nsShelf())
       kit         what the markup uses of the page: { ns, search, e, md, icon, back }: NoteSearch, which ranks,
                   quotes and marks; the page's search(), handed to it as an arrow; the page's escape, md() and icon();
                   and the page of Home that goHome opens, by name, for the way back over the heading
                   (resultsHtml uses ns and e alone)

   Every word of a note, of its id and of the query reaches the page through e(), or through NoteSearch.highlight,
   which escapes first. They were NoteSearch.screenHtml, .resultsHtml and .noteHtml, moved as they stood but for
   their parameters; the page's buildNoteSearch() is one line handing these over.

   THE WIRING.
     install(doc, env)   the two listeners, added to doc once and in this order, so a render that replaces the screen
                         leaves no listener dead and needs none attached again:
                           typing in the search box: the query kept as typed, and the results alone drawn again, so
                             the box typed in is not rebuilt under the caret
                           a tap on a note, or on the way back: that note opened, or none, the screen drawn again,
                             and the page put back at its top
     repaint(doc, env)   the results block (.ns-out) drawn again for the query, with resultsHtml, where there is one
     go(env)             the way in: the screen shown, with no note open
     shelf(notes)        the notes there are to search: those handed, or none when the page has none (the page's
                         nsShelf(), one line handing over REF where it is declared)

   env is what they use of the page, each asked when it is used:
     env.state()     the page's NOTESEARCH: the query and the note open
     env.ns()        NoteSearch, which ranks the results and marks them
     env.shelf()     the notes there are to search
     env.search      the page's ranker, handed to NoteSearch
     env.e           the page's escape
     env.render()    the page's render()
     env.repaint()   the page's nsRepaintResults()
     env.screen(s)   the page's screen set to s
     env.top()       the page scrolled to its top

   They were the page's goNoteSearch(), nsRepaintResults() and the two document.addEventListener calls below them,
   moved unchanged; the page keeps the two names as one line each, and installs the listeners where it added them.
   tests/verify-notesearchscreen-pure.js holds all of it, the markup over the real NoteSearch, and verify-notesearch
   in a browser.

   No DOM of its own: what it touches is the document it is handed. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function resultsHtml(kit, query, list, total){
  var ns = kit.ns, esc = kit.e;
  var q = String(query || '').trim();
  if (q.length < ns.MIN_QUERY) {
    return '<p class="ns-hint">Type a drug, trial, sign or syndrome to search your ' +
      esc(String(total)) + ' notes.</p>';
  }
  if (!list.length) {
    return '<p class="ns-hint">No note matched <b>' + esc(q) + '</b>. ' +
      'The index matches words, not meaning — try a shorter or broader term.</p>';
  }
  return '<p class="ns-count">' + list.length + (list.length === 1 ? ' note' : ' notes') + '</p>' +
    '<ul class="ns-list">' + list.map(function (n) {
      var t = ns.splitTitle(n.title);
      return '<li><button class="ns-hit" data-ns-open="' + esc(String(n.id)) + '">' +
        (t.chapter ? '<span class="ns-chapter">' + esc(t.chapter) + '</span>' : '') +
        '<span class="ns-title">' + ns.highlight(t.section, q, esc) + '</span>' +
        '<span class="ns-snippet">' + ns.highlight(ns.snippet(n.body, q), q, esc) + '</span>' +
        '</button></li>';
    }).join('') + '</ul>';
}

function noteHtml(kit, note){
  var esc = kit.e;
  var t = kit.ns.splitTitle(note.title);
  var ic = typeof kit.icon === 'function' ? kit.icon : function () { return ''; };
  return '<div class="ns-note">' +
    '<button class="ns-back" data-ns-back="1">' + ic('arrow-left') + ' Results</button>' +
    (t.chapter ? '<p class="ns-chapter">' + esc(t.chapter) + '</p>' : '') +
    '<h2 class="ns-note-title">' + esc(t.section) + '</h2>' +
    (note.source ? '<p class="ns-source">' + esc(note.source) + '</p>' : '') +
    '<div class="ref-body">' + kit.md(String(note.body || '')) + '</div>' +
    '</div>';
}

function screenHtml(state, notes, kit){
  var esc = kit.e;
  var shelf = notes || [];
  var open = null;
  if (state.open != null) {
    for (var i = 0; i < shelf.length; i++) if (shelf[i] && String(shelf[i].id) === String(state.open)) { open = shelf[i]; break; }
  }
  var body = open ? noteHtml(kit, open)
    : '<button class="btn sb-back" type="button" data-action="goHome">' + kit.icon('arrow-left', 'icon-sm') + ' ' + (kit.back || 'Home') + '</button>' +
      '<header class="page-head"><span class="page-eyebrow">' + kit.icon('note', 'icon-sm') + ' Reference library</span>' +
        '<h1 class="page-title">Search your notes</h1>' +
        '<p class="page-sub">Your reference notes, found by what they say.</p>' +
        '<div class="book-way"><button class="btn" type="button" data-action="goBook">Search your textbook</button></div></header>' +
      '<div class="ns-bar"><input class="ns-q" data-ns-q="1" type="search" autocomplete="off" ' +
        'autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" ' +
        'placeholder="Search your notes" aria-label="Search your notes" value="' + esc(state.q || '') + '"></div>' +
      '<div class="ns-out" aria-live="polite">' +
        resultsHtml(kit, state.q, kit.ns.results(state.q, shelf, kit.search), shelf.length) + '</div>';
  return '<section class="ns-screen" aria-label="Search your notes">' + body + '</section>';
}

function repaint(doc, env){
  var out = doc.querySelector('.ns-out');
  if (!out) return;
  var st = env.state(), shelf = env.shelf();
  var ns = env.ns();
  out.innerHTML = resultsHtml({ ns: ns, e: env.e }, st.q,
    ns.results(st.q, shelf, env.search), shelf.length);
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

root.NoteSearchScreen = { screenHtml: screenHtml, resultsHtml: resultsHtml, noteHtml: noteHtml,
                          install: install, repaint: repaint, go: go, shelf: shelf };

})(typeof window !== 'undefined' ? window : this);
