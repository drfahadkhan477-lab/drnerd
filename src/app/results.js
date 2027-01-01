/* ═════════════════════════════════════════════
   results.js — the screen a finished session ends on.

   The first screen to leave app/systole.html (docs/ROADMAP.md, E1 step 3). It was buildResults() there,
   reading the page's state and the bank's chapters as globals; it is here as a function of what it is
   given, so what the screen says can be held without a page:

     screenHtml(S, CH_COLORS, kit)              the screen's markup, as a string

       S           the page's state. Read, never changed: quizTotal, quizCorrect, sessionTotal,
                   sessionCorrect, missed (a Set), mode, chapter
       CH_COLORS   a chapter's accent, by name; a chapter with none takes the teal
       kit         the page's helpers the markup uses: { e, icon, chIcon, clip, semText, sessionName, sessionMisses,
                   sessionChapters, comesBack }: the questions this session missed and how it went by chapter
                   (src/app/quiz.js), and when they come back (comesBack(), below)

     comesBack(S, pool, misses, today)   { misses, due, next }: the days until each missed question with a card is due, the
                   nearest first; how many of the bank's cards are due today; and the days until the next that is not,
                   null for none. The card's own day, with the exam's deadline (FSRS.scheduledDue)

   The parameters carry the names the page uses for the same things, so the body below moved as it
   stood. tests/verify-results-pure.js holds what follows, and the page's line that hands these over.

   WHAT THE SCREEN SAYS, each a thing a reader acts on:

     1. The score is the quiz's when a quiz was answered, and the session's when none was. Nothing
        answered is 0%, never "NaN%".
     2. 80% and over is green, 60% and over amber, under that red. The ring is drawn to the same percent, and the count is
        said in words beside it. Nothing is cheered or urged: what to do is the buttons' to say.
     2b. What happens next, in a sentence: when the misses come back, and whether anything is left today. A session ended
        on a percentage in red, and nothing said that the work was done (the review of 2 January 2027). It gives a day only
        for a question that has a card.
     3. A row for each chapter of this session, by its first answers, in the order met: 70% and over green, 50% and over
        amber, under that red. They come after what was missed. They were the whole record's, eleven rows between a reader and what to do next (design
        review, December 2026). A session of one chapter has none: its row would say the score again.
     4. A percent is written in the ink of its colour (semText), never the colour itself: the fill may be
        var(--green), the figures on the card are var(--green-ink).
     5. "session total a/b" is added only when the session's total is not the number already shown.
     6. "Retry Missed" and "Explain my misses" are offered only when something is missed, the first with
        the count: the whole missed list, which is what it deals. The buttons come straight under the score. After a
        session with a miss in it "Retry 3 misses" comes first and is the filled button, and deals this session's alone;
        "Explain my misses" follows, then the whole list as "Retry all missed" when it holds anything else. After one
        with none, Home leads, however long the list is. The last button restarts what was being done: due cards again, the flagged again, the
        chapter again, or the whole quiz. Home's goes Home, where the next step is, and says so: it said "Back
        to Chapters" long after the chapters had left Home.
     7. The questions this session missed, under the buttons, in the order they were asked: the chapter, the number and how
        the stem begins. Not the answer: they are about to be retried. A tap shows the question over this screen, with its
        answer and explanation (src/app/peek.js). The first SHOWN are there and the rest are one tap away.

   The buttons carry no inline handler (docs/ROADMAP.md, E2): each names an action, peekMiss (a row), goHome, retrySession,
   retryMissed, askApexMisses or restartQuiz, which the page's one delegated listener (src/core/actions.js) finds in its
   ACTIONS table and calls. Restart says only whether to use the chapter (data-scope: none for a review of
   what is due) and the mode (data-mode); the page's action reads S.chapter when it is tapped, as the handler
   it replaces did. goHome(), startQuiz() and askApexMisses() stay the page's.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';
const SHOWN=5;

function comesBack(S, pool, misses, today){
  const F=root.FSRS, exam=F.examWindow(today,S.examDate);
  const days=q=>{ const due=F.scheduledDue(S.srs[q.id],exam); return due===null?null:Math.max(0,F.daysBetween(today,due)); };
  const all=pool.map(days).filter(d=>d!==null), later=all.filter(d=>d>0);
  return { misses:misses.map(days).filter(d=>d!==null).sort((a,b)=>a-b), due:all.length-later.length, next:later.length?Math.min(...later):null };
}

const when=d=>d===0?'today':d===1?'tomorrow':`in ${d} days`;
function closing(back){
  const m=back.misses, n=m.length, said=[];
  if(n===1) said.push(`Your miss comes back ${when(m[0])}.`);
  else if(n&&m[0]===m[n-1]) said.push(`Your ${n} misses come back ${when(m[0])}.`);
  else if(n) said.push(`Your ${n} misses come back over the next ${m[n-1]} days, the first ${when(m[0])}.`);
  if(back.due) said.push(`${back.due} ${back.due===1?'review is':'reviews are'} still due today.`);
  else if(n) said.push('Nothing else is due today.');
  else if(back.next!==null) said.push(`Nothing is due today. The next review is ${when(back.next)}.`);
  return said.join(' ');
}

function screenHtml(S, CH_COLORS, kit){
  const {chIcon,clip,e,icon,semText,sessionName,sessionMisses,sessionChapters,comesBack}=kit;
  const sc=S.quizTotal?S.quizCorrect:S.sessionCorrect, st=S.quizTotal||S.sessionTotal;
  const p=st>0?Math.round(sc/st*100):0;
  const col=p>=80?'var(--green)':p>=60?'var(--amber)':'var(--red)';
  const r=50,circ=2*Math.PI*r;
  const svgCircle=`<svg width="128" height="128" viewBox="0 0 128 128" role="img" aria-label="Score ${p} percent">
    <circle cx="64" cy="64" r="${r}" fill="none" stroke="var(--border)" stroke-width="10"/>
    <circle cx="64" cy="64" r="${r}" fill="none" stroke="${col}" stroke-width="10"
      stroke-dasharray="${circ}" stroke-dashoffset="${circ*(1-p/100)}" stroke-linecap="round"
      transform="rotate(-90 64 64)" style="transition:stroke-dashoffset 1.2s cubic-bezier(.16,1,.3,1)"/></svg>`;
  const chapters=sessionChapters();
  const rows=chapters.length<2?'':chapters.map(s=>{
    const ch=s.ch;
    const cp=Math.round(s.correct/s.total*100);
    const cc=cp>=70?'var(--green)':cp>=50?'var(--amber)':'var(--red)';
    const bc=CH_COLORS[ch]||'var(--teal)';
    return `<div class="chp-row" style="--accent:${bc}"><span class="chp-icon">${chIcon(ch)}</span>
      <div class="chp-info"><div class="chp-name">${e(ch)}</div>
        <div class="chp-bar"><div class="chp-fill" style="transform:scaleX(${cp / 100});background:${cc}"></div></div></div>
      <div class="chp-score"><div class="chp-pct" style="color:${semText(cc)}">${cp}%</div>
        <div class="chp-count">${s.correct}/${s.total}</div></div></div>`;
  }).join('');

  const restartLabel=(S.mode==='due'?'Continue reviewing':S.mode==='flagged'?'Flagged again':S.mode==='certain'?'Certain and wrong again':S.chapter?'Restart chapter':'Restart quiz');
  const restartMode=S.mode==='due'?'due':S.mode==='missed'?'missed':S.mode==='flagged'?'flagged':S.mode==='certain'?'certain':'all';
  const close=st>0?closing(comesBack()):'';
  const mine=sessionMisses(), lead=mine.length>0;   // this session's own, not only the list
  const missRows=mine.map(q=>`<button class="hit" type="button" data-action="peekMiss" data-qid="${e(q.id)}">
      <div class="hit-top"><span class="hit-ch">${chIcon(q.ch,'icon-sm')} ${e(q.ch)} · ${e(q.n)}</span></div>
      <div class="hit-stem">${e(clip(q.s,150))}</div></button>`), more=missRows.length-SHOWN;
  const missed=lead?`<div class="section-label">Missed this session</div><div class="hits results-missed">${missRows.slice(0,SHOWN).join('')}${
    more>0?`<details><summary>Show ${more} more</summary><div class="hits">${missRows.slice(SHOWN).join('')}</div></details>`:''}</div>`:'';
  const others=S.missed.size>mine.length||mine.some(q=>!S.missed.has(q.id));
  const homeBtn=`<button class="btn${lead?'':' btn-next'}" data-action="goHome" type="button">${icon('arrow-left','icon-sm')} Back to Home</button>`;
  const mineBtn=lead?`<button class="btn btn-next" type="button" data-action="retrySession">${icon('repeat','icon-sm')} Retry ${mine.length} miss${mine.length===1?'':'es'}</button>`:'';
  const retryBtn=S.missed.size>0&&(!lead||others)?`<button class="btn" type="button" data-action="retryMissed">${icon('repeat','icon-sm')} Retry ${lead?'all ':''}missed (${S.missed.size})</button>`:'';
  const explainBtn=S.missed.size>0?`<button class="btn" type="button" data-action="askApexMisses">${icon('zap','icon-sm')} Explain my misses</button>`:'';
  return `<div class="results-wrap anim-fade">
    <header class="page-head"><span class="page-eyebrow">${icon('check-circle','icon-sm')} Results</span><h1 class="page-title">${e(sessionName())}</h1>
      <p class="page-sub">What you scored, and what to do next.</p></header>
    <div class="score-hero">
      <div class="score-circle">${svgCircle}
        <div class="score-num"><span class="score-pct" style="color:${semText(col)}">${p}%</span>
</div></div>
      <div class="score-said"><div class="score-msg">${sc} of ${st} right</div>
      <div class="score-sub">${st-sc} wrong${
        S.sessionTotal!==st?` · session total ${S.sessionCorrect}/${S.sessionTotal}`:''}</div></div>
    </div>
    ${close?`<p class="results-close">${close}</p>`:''}
    <div class="results-btns">
      ${lead?mineBtn+explainBtn+retryBtn+homeBtn:homeBtn+retryBtn+explainBtn}
      <button class="btn" type="button" data-action="restartQuiz" data-scope="${S.mode==='due'?'none':'chapter'}" data-mode="${restartMode}">${restartLabel}</button>
    </div>
    ${missed}
    ${rows?`<div class="section-label">This session, by chapter</div><div class="ch-perf">${rows}</div>`:''}
  </div>`;
}

root.ResultsScreen = { screenHtml, comesBack };
})(typeof window !== 'undefined' ? window : this);
