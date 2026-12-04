/* ═════════════════════════════════════════════
   textkit.js — the page's small text helpers (docs/ROADMAP.md, E1; docs/SHELL-MAP.md, "Leaves").

   Six functions of app/systole.html that read nothing of the page's, held here by tests/verify-textkit-pure.js. The page
   keeps each old name as one line into this module, so no caller or handler changes; the suites that build stand-in
   pages from the page's own lines load this module beside them.

     esc(s)                 a value made safe to put into HTML, attributes included: & < > " ' as entities; null and
                            undefined as nothing, anything else through String() (the page's e(), its most called
                            function)
     clip(s, n)             s cut to n characters at a word, with an ellipsis, and left whole when it fits; a word
                            longer than n is cut where it stands
     semText(v)             the text colour for a semantic fill: var(--green|red|amber) becomes its -ink step, which
                            reads on the theme's ground (base.css); any other value is returned as it came
     hasPeers(q)            whether a question carries the candidates' shares (ACCSAP's): every option with a number p
     shuffle(a, rand)       a shuffled copy of a (Fisher–Yates), a itself untouched; rand() a number in [0, 1), which
                            the page passes as Math.random
     greeting(hour)         the home screen's greeting for an hour of the day, 0 to 23; the page passes the clock's

   Pure: no DOM, no clock, no storage, no randomness of its own. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const ESC = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]); }

function clip(s, n){
  s = String(s || '');
  return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…';
}

function semText(v){ return String(v).replace(/^var\(--(green|red|amber)\)$/, 'var(--$1-ink)'); }

function hasPeers(q){ return !!q && Array.isArray(q.o) && q.o.every(o => o && typeof o.p === 'number'); }

function shuffle(a, rand){
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

function greeting(hour){
  const h = hour;
  return h < 5 ? 'Burning the midnight oil' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Late session';
}

root.TextKit = { esc, clip, semText, hasPeers, shuffle, greeting };

})(typeof window !== 'undefined' ? window : this);
