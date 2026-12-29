/* ═════════════════════════════════════════════
   search.js — the topic search: a box, a chapter, and every question that matches, offline.

   It was buildSearch(), hl() and snippet() in app/systole.html (docs/ROADMAP.md, E1 step 3). They are here
   as functions of what they are given, so what the screen says can be held without a page:

     screenHtml(SQ, S, CHAPTERS, kit)              the screen's markup, as a string
     hl(kit, text, query)                          the text escaped, the words typed marked in it
     snippet(kit, q, query, stemOnly)              the part of a question where a word typed is found; of its stem alone
                                                   when stemOnly

       SQ          the search's state. Read, never changed: q, what is typed; ch, the chapter chosen
                   ('' for all); hits, the matches, each { q: question, score }
       S           the page's state. Read, never changed: flagged and missed (two Sets)
       CHAPTERS    the bank's chapter names, in the order the choice lists them
       kit         what the markup uses of the page: { TOPIC_SUGGEST, BANK_BY, TOTAL_Q, chIcon, clip, e, icon,
                   back, seen }: seen(id), whether a question has been
                   tried; back, the page of Home that goHome opens, by name, for the way back over the heading
                   TOPIC_SUGGEST the topics offered before anything is typed; BANK_BY whose commentary
                   the bank has ('' for none) and TOTAL_Q how many questions it has, for the hint

   The parameters carry the names the page uses for the same things, so the bodies below moved as they
   stood. tests/verify-search-pure.js holds what follows, and the page's line that hands these over.

   WHAT THE SCREEN SAYS:

     1. Before anything is typed: the topics to try, and what the search looks in. A topic is marked when it
        is exactly what is typed; the topics are drawn only while nothing is, so the page never shows one
        marked. That is as it was in the page.
     2. Once something is typed: how many match, in which chapter if one is chosen; with none, that
        nothing matched what was typed, and what to try.
     3. A row for each match: its chapter, by name and icon and not by hue (DESIGN.md, the Signal Rule), and number, whether it was missed or is flagged, how many
        figures it has; the part of the question where a word typed is, with the words typed marked. The right
        answer, and words from the commentary, which gives it, only for a question tried before (kit.seen): a
        search used to give away the answers of questions still to be asked. Said once, over the rows. Every word of a question reaches the page through e().
     4. "Quiz these N" with matches only; a way to clear what is typed only when something is.

   THE WIRING (docs/ROADMAP.md, E1). What the markup's actions do came here too, as the page wrote them:
     run(env, q, ch)       the search itself, kept in the search's state: what is typed, the chapter (kept when ch
                           is not given), that it has run, and up to 60 matches that are not marked bad, in the
                           chapter if one is chosen; nothing typed is no match
     input(doc, v, env)    what is typed, kept as it is typed; 160 ms after the last key, the search run, the page
                           drawn again, the caret restored in #sQ and the result count announced
     go(env, t)            a search for t, the screen shown, the page put back at its top
     chapter(env, c)       the same words searched again in chapter c, and the page drawn again
     open(doc, env)        the way in: the screen shown, searched once for nothing if it never has been, the
                           page put back at its top, the index warmed, and the box given the caret 80 ms later
     quiz(env)             the matches, shuffled, as a quiz, and a toast that says from what; with none, nothing
   env is what they use of the page, each asked when it is used:
     env.state()      the page's SQ          env.search(t, o)  the page's search()
     env.questions()  the bank (ALL_Q)       env.screen(s)     the page's screen set to s
     env.render()     the page's render()    env.top()         the page put back at its top
     env.warm()       the page's warmIndex() env.quiz(qs)      the page's quiz of qs, with no chapter
     env.shuffle(a)   the page's shuf()      env.toast(m)      the page's toast
   They were the page's runSearch(), searchInput() and its timer, searchGo(), searchChapter(), openSearch() and
   quizFromSearch(); the page keeps the six names as one line each. jumpTo and goHome stay the page's.

   No inline handler (docs/ROADMAP.md, E2). Each control names an action the page's tables call
   (src/core/actions.js): a tap, from ACTIONS; the box, from INPUT_ACTIONS as it is typed in; the chapter, from
   CHANGE_ACTIONS when another is chosen. A topic carries what it searches for in data-topic, and a row its
   question's id in data-qid, each through e(); the box and the choice are read for their value when the event
   comes, as this.value was.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* highlight matched words — text is escaped first, then wrapped */
function hlText(kit,text,query){
  const {e}=kit;
  const safe=e(text);
  const words=[...new Set(String(query||'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>=3))];
  if(!words.length) return safe;
  const alt=words.map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  try{
    return safe.replace(new RegExp('\\b('+alt+')[a-z]{0,4}\\b','gi'),'<mark>$1</mark>');
  }catch(_){ return safe; }
}

function snippetText(kit,q,query,stemOnly){
  const {clip}=kit;
  const words=String(query||'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>=3);
  const hay=stemOnly?q.s:q.s+' — '+q.ex;
  let at=-1;
  for(const w of words){ const i=hay.toLowerCase().indexOf(w); if(i>-1){at=i;break;} }
  if(at<0) return clip(q.s,180);
  const from=Math.max(0,at-70);
  return (from?'…':'')+hay.slice(from,from+230).replace(/\s+\S*$/,'')+'…';
}

function screenHtml(SQ, S, CHAPTERS, kit){
  const {TOPIC_SUGGEST,BANK_BY,TOTAL_Q,chIcon,clip,e,icon,seen}=kit;
  /* The two helpers, under the names the body below calls them by. */
  const hl=(text,query)=>hlText(kit,text,query), snippet=(q,query,stemOnly)=>snippetText(kit,q,query,stemOnly);
  const total=SQ.hits.length;
  const chips=TOPIC_SUGGEST.map(t=>
    `<button class="chip${SQ.q===t?' hot':''}" data-action="searchGo" data-topic="${e(t)}">${e(t)}</button>`).join('');
  const chSel=`<select id="sCh" aria-label="Chapter" data-action="searchChapter">
      <option value="">All chapters</option>
      ${CHAPTERS.map(c=>`<option value="${e(c)}"${SQ.ch===c?' selected':''}>${e(c)}</option>`).join('')}
    </select>`;

  let hidden=false;
  const rows=SQ.hits.map(h=>{
    const q=h.q;
    const missed=S.missed.has(q.id), tried=seen(q.id);
    if(!tried) hidden=true;
    return `<button class="hit" data-action="jumpTo" data-qid="${e(q.id)}">
      <div class="hit-top">
        <span class="hit-ch">${chIcon(q.ch,'icon-sm')} ${e(q.ch)} · ${e(q.n)}</span>
        ${missed?'<span class="hit-flag">previously missed</span>':''}
        ${S.flagged.has(q.id)?'<span class="hit-flag flagged">flagged</span>':''}
        ${q.img?`<span class="hit-fig">${icon('image','icon-sm')} ${q.img}</span>`:''}
      </div>
      <div class="hit-stem">${hl(snippet(q,SQ.q,!tried),SQ.q)}</div>
      ${tried?`<div class="hit-ans">${icon('check','icon-sm')} ${hl(clip(q.o[q.ci].t,110),SQ.q)}</div>`:''}
    </button>`;
  }).join('');

  return `<div class="home-wrap anim-fade">
    <button class="btn sb-back" type="button" data-action="goHome">${icon('arrow-left','icon-sm')} ${kit.back||'Home'}</button>
    <header class="page-head"><h1 class="page-title">Search</h1>
      <p class="page-sub">Find questions by topic, across the whole bank.</p></header>
    <div class="search-bar">
      <div class="sb-row">
        <span class="sb-icon">${icon('search')}</span>
        <input id="sQ" type="search" placeholder="Search by topic — aortic valve, amyloidosis, long QT…"
          value="${e(SQ.q)}" autocomplete="off" autocapitalize="off" spellcheck="false"
          data-action="searchInput">
        ${SQ.q?`<button class="sb-x" data-action="searchClear" aria-label="Clear">${icon('x','icon-sm')}</button>`:''}
      </div>
      <div class="sb-row2">${chSel}
        ${total?`<button class="btn btn-next sb-quiz" data-action="quizFromSearch">Quiz these ${total} ${icon('arrow-right','icon-sm')}</button>`:''}
      </div>
    </div>
    ${!SQ.q?`<div class="section-label">Try a topic</div><div class="chips sug">${chips}</div>
       <div class="sb-hint">Searches every stem, answer option and the full ${e(BANK_BY)}commentary across all ${TOTAL_Q} questions. Runs entirely offline — no API key needed.</div>`
      :`<div class="section-label">${total} match${total===1?'':'es'}${SQ.ch?' in '+e(SQ.ch):''}</div>`}
    ${SQ.q&&!total?`<div class="sb-none">Nothing matched <b>${e(SQ.q)}</b>.<br><span>Try a broader term, or a synonym — the index matches words, not meaning.</span></div>`:''}
    ${hidden?'<div class="sb-hint">A question\u2019s answer shows here once you have tried it.</div>':''}
    <div class="hits">${rows}</div>
  </div>`;
}

/* The wiring. One timer for what is typed, as the page had: a key typed clears the one before it. */
let sTimer=null;
function run(env,q,ch){
  const SQ=env.state();
  SQ.q=q; SQ.ch=ch!==undefined?ch:SQ.ch; SQ.ran=true;
  const term=(q||'').trim();
  if(!term){ SQ.hits=[]; return; }
  const raw=env.search(term,{limit:400,kind:'q'});
  const byId=Object.fromEntries(env.questions().map(x=>[x.id,x]));
  SQ.hits=raw.map(h=>byId[h.meta.id]?{q:byId[h.meta.id],score:h.score}:null)
             .filter(x=>x&&!x.q.bad)
             .filter(x=>!SQ.ch||x.q.ch===SQ.ch)
             .slice(0,60);
}
function input(doc,v,env){
  env.state().q=v;
  clearTimeout(sTimer);
  sTimer=setTimeout(()=>{
    const el=doc.getElementById('sQ');
    const pos=el?el.selectionStart:null;
    run(env,v); env.render();
    const el2=doc.getElementById('sQ');
    if(!el2)return;
    el2.focus();
    if(pos!=null){ try{el2.setSelectionRange(pos,pos);}catch(_){} }
    /* The results were replaced with the screen. Announce through the status
       that stays mounted, without reading the query or any answers aloud. */
    const live=doc.getElementById('srLive');
    if(live){
      const n=env.state().hits.length;
      const message=!v.trim()?'':!n?'No matches. Try a broader term or a synonym.':n===1?'1 match.':n+' matches.';
      if(live.textContent!==message)live.textContent=message;
    }
  },160);
}
function go(env,t){ run(env,t); env.screen('search'); env.render(); env.top(); }
function chapter(env,c){ run(env,env.state().q,c); env.render(); }
function open(doc,env){ env.screen('search'); if(!env.state().ran)run(env,''); env.render(); env.top(); env.warm();
  setTimeout(()=>{const el=doc.getElementById('sQ'); if(el)el.focus();},80); }
function quiz(env){
  const qs=env.state().hits.map(h=>h.q);
  if(!qs.length)return;
  env.quiz(env.shuffle(qs));
  env.toast(`Quiz built from “${env.state().q}” — ${qs.length} questions.`);
}

root.SearchScreen = { screenHtml, hl: hlText, snippet: snippetText, run, input, go, chapter, open, quiz };
})(typeof window !== 'undefined' ? window : this);
