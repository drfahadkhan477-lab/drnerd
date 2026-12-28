/* ═════════════════════════════════════════════
   annotations.js — "Your annotations": every question with a sticky note or pencil marks, found by what the note says.

   It was buildAnnotations() and four helpers in app/systole.html (docs/ROADMAP.md, E1 step 3). They are here
   as functions of what they are given, so what the screen says can be held without a page:

     screenHtml(p, rows)        the whole screen, for the rows that match what is typed
     listHtml(p, rows)          the list: a row each, or a line that says why there is none
     rowHtml(p, r)              one question's row
     countText(p, all, shown)   the line above the list
     practiseHtml(p, n)         what the Practise button says

   Typing repaints the list, the count and the button and nothing else, so the keyboard stays in the box.
   That is why those three are functions of their own: the page's annoInput() asks for each as a key goes down.

   p is what the page has, under the page's own names for it, so the bodies moved as they stood:

       ANNO          the screen's state: q, what is typed; rows, every annotated question, made by the page as the
                     screen is drawn; and from, the screen it was opened from. Read here, never changed.
       S             of the page's state, the flagged and the missed (two Sets) and no more of it
       CH_COLORS     a chapter's colour, by name; a chapter with none takes the teal
       FlagSet       src/core/flagset.js, for words() and highlight()
       chInk, clip   the page's helpers: a chapter colour as readable ink (it asks the theme), and a
                     text cut short at a word
       e, icon       the page's helpers

   A row r is one of FlagSet.annotated()'s: { id, q, notes, text, ink } with q the question.

   WHAT THE SCREEN SAYS:

     1. A row names the question's chapter and number, says whether it is flagged or was missed, and
        whether it carries notes (one, or how many) or pencil. It shows what the notes say, or says the
        note is empty or that there is only pencil; then the start of the question.
     2. What is typed is marked where it is found, in the note and in the question, by FlagSet.highlight(),
        which escapes a piece at a time. Nothing a note or a question holds reaches the page as markup.
     3. The count says how many questions are annotated, or how many match once words are typed; white
        space or punctuation alone is not words.
     4. With no rows to show it says which case it is: nothing matched what was typed, or nothing is
        written anywhere yet.
     5. The Practise button says how many, and is disabled with none.

   The box and the buttons carry no inline handler (docs/ROADMAP.md, E2): the box names the annoInput action,
   which the page's input listener (src/core/actions.js, over INPUT_ACTIONS) calls with what is in the box as
   a key goes down, and the buttons practiceAnnotated and the way back, from the page's ACTIONS table: goStudy where
   the screen was opened from Chapters (ANNO.from), else goLabs. A tap on a
   row is caught by the listener install() puts on the document for [data-anno].

   THE SCREEN'S WIRING (docs/ROADMAP.md, E1): it was the page's buildAnnotations(), annoShown(), annoInput(),
   goAnnotations(), practiceAnnotated() and the click listener below them, moved unchanged; the page keeps the
   names as one line each. env is what they use of the page, each asked when it is used:

       env.state()              the page's ANNO
       env.page()               p above, as the page makes it
       env.annotated()          FlagSet.annotated() over the page's notes, ink and questions
       env.find(rows, q)        FlagSet.find(): the rows that hold what is typed
       env.screen(s), env.render(), env.top()   the page put on a screen, drawn, and taken to its top
       env.quiz(qs), env.shuffle(a), env.toast(m)  a quiz started, a list shuffled, a line said
       env.jump(id)             the page's jumpTo()
       env.from()               the screen the page is on as this one is opened

     shown(env)            the rows that match what is typed
     screen(env)           the rows made again, then the whole screen for those that match
     input(doc, v, env)    what is typed kept, and the list, the count and the button repainted, where the list is
     go(env)               the way in: what was typed cleared, where it was opened from kept, the screen shown, drawn and taken to its top
     practise(env)         a quiz of the rows shown, shuffled, and a line saying how many; nothing with none
     install(doc, env)     the one listener: a tap on a row jumps to its question
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function countText(p,all,shown){
  const {ANNO,FlagSet}=p;
  return !all?'Nothing is written on any question yet.'
    :ANNO.q.trim()&&FlagSet.words(ANNO.q).length?shown+' of '+all+' match':all+' question'+(all===1?'':'s')+' with a sticky note or pencil marks';
}

function rowHtml(p,r){
  const {ANNO,S,CH_COLORS,FlagSet,chInk,clip,e,icon}=p;
  const q=r.q, col=CH_COLORS[q.ch]||'var(--teal)', w=ANNO.q;
  return `<button class="hit anno-row" type="button" data-anno="${e(r.id)}" style="border-left-color:${col}">
    <div class="hit-top"><span class="hit-ch" style="--ch:${col};color:${chInk(col)}">${e(q.ch)} · ${e(q.n)}</span>
      ${S.flagged.has(r.id)?'<span class="hit-flag flagged">flagged</span>':''}
      ${S.missed.has(r.id)?'<span class="hit-flag">previously missed</span>':''}
      ${r.notes?`<span class="hit-fig">${icon('sticky-note','icon-sm')} ${r.notes>1?r.notes+' notes':'note'}</span>`:''}
      ${r.ink?`<span class="hit-fig">${icon('pencil','icon-sm')} pencil</span>`:''}</div>
    ${r.text?`<div class="anno-text">${FlagSet.highlight(clip(r.text,320),w,e)}</div>`:`<div class="anno-text none">${r.notes?'An empty sticky note':'Pencil marks, no words'}</div>`}
    <div class="anno-stem">${FlagSet.highlight(clip(q.s,150),w,e)}</div>
  </button>`;
}

function listHtml(p,rows){
  const {ANNO,e}=p;
  const annoRowHtml=r=>rowHtml(p,r);
  if(rows.length) return rows.map(annoRowHtml).join('');
  return ANNO.rows.length
    ?`<div class="sb-none">Nothing matched <b>${e(ANNO.q)}</b>.<br><span>Try fewer or shorter words. It looks in the note, the chapter and the question.</span></div>`
    :`<div class="sb-none">Nothing is written on any question yet.<br><span>Open a question, choose the pencil, then the sticky note: what you write is kept here.</span></div>`;
}

function practiseHtml(p,n){
  const {icon}=p;
  return `Practise these ${n} ${icon('arrow-right','icon-sm')}`;
}

function screenHtml(p,rows){
  const {ANNO,e,icon}=p;
  /* The pieces, under the names the body below calls them by. */
  const annoPractiseHtml=n=>practiseHtml(p,n), annoCountText=(all,shown)=>countText(p,all,shown), annoListHtml=list=>listHtml(p,list);
  return `<div class="home-wrap anim-fade anno-wrap">
    <button class="btn sb-back" type="button" data-action="${ANNO.from==='study'?'goStudy':'goLabs'}">${icon('arrow-left','icon-sm')} ${ANNO.from==='study'?'Chapters':'Labs'}</button>
    <header class="page-head"><span class="page-eyebrow">${icon('pencil','icon-sm')} Annotations</span>
      <h1 class="page-title">Your notes on questions</h1>
      <p class="page-sub">What you wrote on a question with the pencil, gathered in one place.</p></header>
    <div class="search-bar">
      <div class="sb-row">
        <span class="sb-icon">${icon('pencil')}</span>
        <input id="annoQ" type="search" placeholder="Find a note by what it says…" aria-label="Search your annotations"
          value="${e(ANNO.q)}" autocomplete="off" autocapitalize="off" spellcheck="false" data-action="annoInput">
      </div>
      <div class="sb-row2">
        ${ANNO.rows.length?`<button class="btn btn-next sb-quiz" id="annoPractise" type="button" data-action="practiceAnnotated"${rows.length?'':' disabled'}>${annoPractiseHtml(rows.length)}</button>`:''}
      </div>
    </div>
    <div class="section-label" id="annoCount" role="status"${ANNO.rows.length?'':' hidden'}>${e(annoCountText(ANNO.rows.length,rows.length))}</div>
    <div class="hits" id="annoList">${annoListHtml(rows)}</div>
  </div>`;
}

function shown(env){ const st=env.state(); return env.find(st.rows,st.q); }
function screen(env){
  env.state().rows=env.annotated();
  return screenHtml(env.page(),shown(env));
}
function input(doc,v,env){
  const ANNO=env.state();
  ANNO.q=String(v==null?'':v);
  const list=doc.getElementById('annoList'); if(!list) return;
  const rows=shown(env);
  list.innerHTML=listHtml(env.page(),rows);
  const c=doc.getElementById('annoCount'); if(c) c.textContent=countText(env.page(),ANNO.rows.length,rows.length);
  const p=doc.getElementById('annoPractise'); if(p){ p.disabled=!rows.length; p.innerHTML=practiseHtml(env.page(),rows.length); }
}
function go(env){ env.state().q=''; env.state().from=env.from(); env.screen('annotations'); env.render(); env.top(); }
function practise(env){
  const rows=shown(env); if(!rows.length) return;
  env.quiz(env.shuffle(rows.map(r=>r.q)));
  env.toast('Quiz built from your annotations — '+rows.length+' question'+(rows.length===1?'':'s')+'.');
}
/* Delegated once, from the document, so a repaint of the list cannot leave a dead listener behind. */
function install(doc,env){
  doc.addEventListener('click',ev=>{
    const b=ev.target&&ev.target.closest?ev.target.closest('[data-anno]'):null;
    if(b) env.jump(b.getAttribute('data-anno'));
  });
}

root.AnnotationsScreen = { screenHtml, listHtml, rowHtml, countText, practiseHtml, shown, screen, input, go, practise, install };
})(typeof window !== 'undefined' ? window : this);
