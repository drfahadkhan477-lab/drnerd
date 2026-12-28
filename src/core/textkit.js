/* ═════════════════════════════════════════════
   textkit.js — the page's small text helpers (docs/ROADMAP.md, E1; docs/SHELL-MAP.md, "Leaves").

   Functions of app/systole.html that read nothing of the page's, held here by tests/verify-textkit-pure.js. The page
   keeps each old name as one line into this module, so no caller or handler changes; the suites that build stand-in
   pages from the page's own lines load this module beside them.

     esc(s)                 a value made safe to put into HTML, attributes included: & < > " ' as entities; null and
                            undefined as nothing, anything else through String() (the page's e(), its most called
                            function)
     icon(name, cls)        the markup for one of the page's line icons: an svg using #i-name from the sprite, hidden
                            from a screen reader, with cls added to its class when given
     chIcon(icons, ch, cls) a chapter's icon from the table icons (the page's CH_ICONS), and the pin for a chapter the
                            table does not have
     clip(s, n)             s cut to n characters at a word, with an ellipsis, and left whole when it fits; a word
                            longer than n is cut where it stands
     semText(v)             the text colour for a semantic fill: var(--green|red|amber) becomes its -ink step, which
                            reads on the theme's ground (base.css); any other value is returned as it came
     hasPeers(q)            whether a question carries the candidates' shares (ACCSAP's): every option with a number p
     shuffle(a, rand)       a shuffled copy of a (Fisher–Yates), a itself untouched; rand() a number in [0, 1), which
                            the page passes as Math.random
     commentary(text)       a question's commentary, which is plain text, as HTML: a paragraph for each line that has words, and a
                            table where two or more lines running are set in columns with tabs, as the export carries one.
                            Every word goes through esc()
     greeting(hour)         the home screen's greeting for an hour of the day, 0 to 23; the page passes the clock's

   Pure: no DOM, no clock, no storage, no randomness of its own. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const ESC = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]); }

function icon(name, cls){
  return `<svg class="icon${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}
function chIcon(icons, ch, cls){ return icon(icons[ch] || 'pin', cls || ''); }

function clip(s, n){
  s = String(s || '');
  return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…';
}

function semText(v){ return String(v).replace(/^var\(--(green|red|amber)\)$/, 'var(--$1-ink)'); }

// Older imports used blank letters and an all-zero distribution as placeholders.
function repairAnswerMetadata(questions){
  for (const q of questions) {
    if (!Array.isArray(q.o)) continue;
    const placeholders = q.o.every(option => option?.p === 0);
    q.o.forEach((option, index) => {
      if (!option) return;
      if (typeof option.l !== 'string' || !option.l.trim()) option.l = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[index] ?? String(index + 1);
      if (placeholders) delete option.p;
    });
  }
}

function hasPeers(q){ return !!q && Array.isArray(q.o) && q.o.every(o => o && typeof o.p === 'number'); }

/* A commentary's tables arrive as lines of cells with a tab between them, and drawn as text they ran together. Two lines
   running with two cells or more are a table; a lone one, or lines only indented by a tab, are text. The first row is the
   heads unless a cell after its first opens with a number, which is a value: a table with no heads is drawn without, not
   given wrong ones. The frame scrolls sideways, so it takes the keyboard. */
const VALUE = /^[<>≤≥±~≈+−-]?\s*\d/;
function tableHtml(rows){
  const n = Math.max(...rows.map(r => r.length));
  const heads = !rows[0].slice(1).some(c => VALUE.test(c));
  const row = (r, open, shut) => { let s = ''; for (let i = 0; i < n; i++) s += open + (esc(r[i]) || (shut === '</th>' ? `<span class="sr-only">Column ${i + 1}</span>` : '')) + shut; return `<tr>${s}</tr>`; };
  return '<div class="tw" role="group" aria-label="Table" tabindex="0"><table>'
    + (heads ? `<thead>${row(rows[0], '<th scope="col">', '</th>')}</thead>` : '')
    + `<tbody>${rows.slice(heads ? 1 : 0).map(r => row(r, '<td>', '</td>')).join('')}</tbody></table></div>`;
}
function commentary(text){
  const para = l => `<p>${esc(l.trim().replace(/\s*\t\s*/g, ' '))}</p>`;
  let out = '', run = [];
  const close = () => {
    const rows = run.map(l => l.replace(/\s+$/, '').split('\t').map(c => c.trim()));
    out += rows.filter(r => r.filter(Boolean).length > 1).length > 1 ? tableHtml(rows) : run.map(para).join('');
    run = [];
  };
  for (const line of String(text == null ? '' : text).split('\n')) {
    if (line.trim() && line.includes('\t')) { run.push(line); continue; }
    close();
    if (line.trim()) out += para(line);
  }
  close();
  return out;
}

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

/* A screen's markup with a heading a screen reader can find: the title as a hidden h1 before it, unless the screen has no
   markup, no title, or an h1 of its own. It was the page's withScreenTitle(), one line now handing over SCREEN_TITLES for
   the screen on show. */
function withScreenTitle(html, title) {
  return !html||!title||/<h1[\s>]/i.test(html)?html:`<h1 class="sr-only">${esc(title)}</h1>`+html;
}

root.TextKit = { withScreenTitle, esc, icon, chIcon, clip, semText, repairAnswerMetadata, hasPeers, commentary, shuffle, greeting };

})(typeof window !== 'undefined' ? window : this);
