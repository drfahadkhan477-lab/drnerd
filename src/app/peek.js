/* ═════════════════════════════════════════════
   peek.js — a question, shown over the page (docs/ROADMAP.md, E1).

   Apex's panel names the bank's questions that bear on a conversation, and Results the ones just missed; tapping one shows
   it here, over whatever is on screen: its chapter and number, the stem, the options, and a way to the question itself. The right option and the
   explanation show at once only for a question tried before; for any other, after Show answer. It was the markup inside app/systole.html's peekQuestion(); since E1 part 7k opening the card is
   open() below too, and the page keeps peekQuestion() as one line. Held by tests/verify-peek-pure.js.

     cardHtml(q, kit) → string
       q is a bank question ({ id, ch, n, s, o: [{ l, t }], ci, ex }); kit is { e, icon, commentary, shown }, the page's escaper and icons, TextKit's
       commentary(), and whether the answer shows.
       Every word from the bank is escaped, the option letters and the item number among them. With shown, the right
       option, and only it, is marked (class "ok" and a check) and the explanation is under the options; without, neither is in
       the markup and data-action="peekReveal" is offered. Close is data-action="closePeek"; Go to this question is
       data-action="jumpTo" with the id in data-qid. The card is a dialog named "Question from your bank".

     reveal(id, env)               Show answer: the same card drawn again with its answer, the keyboard put on it

     close(env)                    was the page's closePeek() (E1, part 4b): the card put away, and whatever else was
                                   open over the page with it
       env                         PEEK_ENV: the page's document; figPs and peekKeyHandler by getter and setter, since
                                   browser suites read figPs; the page's syncHomeMotion, as an arrow into it.
       An open figure goes at once: figPs is cleared before the viewer is destroyed, and the viewer is marked as being
       destroyed, so one still opening is taken down now and not a frame later. The Escape listener goes with the card.
       Home's motion is asked last, since what called this is about to draw something else.

     open(id, env)                 was the page's peekQuestion() (E1, part 7k): the question found in env.ALL_Q(), what
                                   was open closed, #peek made once on the body and opened with the card; a tap on its
                                   backdrop or Escape closes it (env.closePeek),
                                   its answer shown if env.seen(id) says it has been tried, the Escape listener kept in the page's
                                   peekKeyHandler. The keyboard goes to its Close, stays in the card, and goes back to what opened it when it is
                                   closed from inside. An id the bank does not have opens nothing.

   cardHtml is pure: no DOM, no clock, no storage. close and open reach only what env hands them. ES2015; Safari 13.4 is the floor
   (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function cardHtml(q, kit){
  const e = kit.e, icon = kit.icon, opts = Array.isArray(q.o) ? q.o : [], right = kit.shown ? q.ci : -1;
  return `<div class="peek-card" role="dialog" aria-label="Question from your bank" aria-modal="true">
      <div class="peek-head">
        <div><div class="peek-ch">${e(q.ch)} · item ${e(String(q.n))}</div>
             <div class="peek-sub">from your question bank</div></div>
        <button class="icon-btn" style="background:var(--card);border-color:var(--border);color:var(--muted)"
          aria-label="Close" data-action="closePeek">${icon('x','icon-sm')}</button>
      </div>
      <div class="peek-body">
        <p>${e(q.s)}</p>
        <ul class="peek-opts">${opts.map((o,i)=>
          `<li${i===right?' class="ok"':''}><b>${e(o.l)}.</b> ${e(o.t)}${i===right?' '+icon('check','icon-sm'):''}</li>`).join('')}</ul>
        ${kit.shown?`<div class="peek-ex" tabindex="-1">${kit.commentary(q.ex)}</div>`:''}
      </div>
      <div class="peek-foot">
        ${kit.shown?'':`<button class="btn btn-skip" type="button" data-action="peekReveal" data-qid="${e(q.id)}">Show answer</button>`}
        <button class="btn btn-next" data-action="jumpTo" data-qid="${e(q.id)}">Go to this question ${icon('arrow-right','icon-sm')}</button>
      </div>
    </div>`;
}

function close(env){
  const document=env.doc();
  const p=document.getElementById('peek');
  /* The keyboard, if it is in the card, goes back to what opened it. */
  const from=p&&p.__from&&p.contains&&p.contains(document.activeElement)?p.__from:null;
  if(p){p.className='';p.innerHTML='';p.__from=null;}
  if(from&&from.isConnected&&from.focus) from.focus({preventScroll:true});
  document.body.classList.remove('peek-locked');
  /* An open figure goes at once, not after its closing animation: whatever
     called this is about to draw something else. */
  if(env.figPs){ const v=env.figPs; env.figPs=null;
    /* PhotoSwipe's destroy() on a viewer not yet closing is close(), which
       takes it down a frame or more later, and is ignored altogether while it
       is still opening: a figure closed mid-entrance stayed over the app, its
       slide catching every tap meant for the page. Marked as being destroyed,
       it is taken down now. */
    if(v.destroy){ v.isDestroying=true; v.destroy(); } }
  if(env.peekKeyHandler){ document.removeEventListener('keydown',env.peekKeyHandler); env.peekKeyHandler=null; }
  env.syncHomeMotion();
}

/* Moved from the page in E1, part 7k, as it stood (undoing the renames gives back the shell's text exactly, but for the
   local document, from env as close() has it): the card
   opened over the page, handed PEEK_ENV, which now lends the bank, the page's closePeek, escaper and icons too. The
   page's lets stay the page's, written through env's setter. */
function open(id,env){
  const q=env.ALL_Q().find(x=>x.id===id); if(!q)return;
  env.closePeek();
  const document=env.doc(), from=document.activeElement;
  const wrap=document.getElementById('peek')||(()=>{
    const d=document.createElement('div'); d.id='peek'; document.body.appendChild(d); return d;})();
  wrap.className='peek-open';
  wrap.innerHTML=cardHtml(q,{e:env.e,icon:env.icon,commentary:env.commentary,shown:env.seen(id)});
  wrap.__from=from;
  const shut=wrap.querySelector&&wrap.querySelector('[data-action="closePeek"]'); if(shut&&shut.focus) shut.focus({preventScroll:true});
  wrap.onclick=ev=>{ if(ev.target===wrap) env.closePeek(); };
  /* Tab goes round the card: the page behind it is covered. */
  env.peekKeyHandler=ev=>{if(ev.key==='Escape'){ev.preventDefault();env.closePeek();}
    if(ev.key==='Tab'){ const f=[...wrap.querySelectorAll('button,a[href]')], end=ev.shiftKey?f[0]:f[f.length-1], at=document.activeElement;
      if(f.length&&(at===end||!wrap.contains(at))){ ev.preventDefault(); (ev.shiftKey?f[f.length-1]:f[0]).focus(); } }};
  document.addEventListener('keydown',env.peekKeyHandler);
}

function reveal(id,env){
  const q=env.ALL_Q().find(x=>x.id===id), wrap=env.doc().getElementById('peek'); if(!q||!wrap)return;
  wrap.innerHTML=cardHtml(q,{e:env.e,icon:env.icon,commentary:env.commentary,shown:true});
  /* The button pressed went with the old card, and on a phone the options are under a long stem: the keyboard goes to the
     explanation and the right option is brought into view, or nothing would seem to have happened. */
  const ex=wrap.querySelector('.peek-ex'), right=wrap.querySelector('.peek-opts .ok')||ex;
  if(ex) ex.focus({preventScroll:true});
  if(right&&right.scrollIntoView) right.scrollIntoView({block:'center',behavior:'auto'});
}

root.Peek = { cardHtml, close, open, reveal };
})(typeof window !== 'undefined' ? window : this);
