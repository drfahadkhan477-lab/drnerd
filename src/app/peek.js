/* ═════════════════════════════════════════════
   peek.js — a related question, shown over the page (docs/ROADMAP.md, E1).

   Apex's panel names the bank's questions that bear on a conversation; tapping one shows it here, over whatever is on
   screen: its chapter and number, the stem, the options with the right one marked, the explanation, and a way to the
   question itself. It was the markup inside app/systole.html's peekQuestion(); since E1 part 7k opening the card is
   open() below too, and the page keeps peekQuestion() as one line. Held by tests/verify-peek-pure.js.

     cardHtml(q, kit) → string
       q is a bank question ({ id, ch, n, s, o: [{ l, t }], ci, ex }); kit is { e, icon }, the page's escaper and icons.
       Every word from the bank is escaped, the option letters and the item number among them. The right option, and
       only it, is marked (class "ok" and a check). Close is data-action="closePeek"; Go to this question is
       data-action="jumpTo" with the id in data-qid. The card is a dialog named "Related question".

     close(env)                    was the page's closePeek() (E1, part 4b): the card put away, and whatever else was
                                   open over the page with it
       env                         PEEK_ENV: the page's document; figPs and peekKeyHandler by getter and setter, since
                                   browser suites read figPs; the page's syncHomeMotion, as an arrow into it.
       An open figure goes at once: figPs is cleared before the viewer is destroyed, and the viewer is marked as being
       destroyed, so one still opening is taken down now and not a frame later. The Escape listener goes with the card.
       Home's motion is asked last, since what called this is about to draw something else.

     open(id, env)                 was the page's peekQuestion() (E1, part 7k): the question found in env.ALL_Q(), what
                                   was open closed, #peek made once on the body and opened with the card; a tap on its
                                   backdrop or Escape closes it (env.closePeek), the Escape listener kept in the page's
                                   peekKeyHandler. An id the bank does not have opens nothing.

   cardHtml is pure: no DOM, no clock, no storage. close and open reach only what env hands them. ES2015; Safari 13.4 is the floor
   (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function cardHtml(q, kit){
  const e = kit.e, icon = kit.icon, opts = Array.isArray(q.o) ? q.o : [];
  return `<div class="peek-card" role="dialog" aria-label="Related question">
      <div class="peek-head">
        <div><div class="peek-ch">${e(q.ch)} · item ${e(String(q.n))}</div>
             <div class="peek-sub">related item from your question bank</div></div>
        <button class="icon-btn" style="background:var(--card);border-color:var(--border);color:var(--muted)"
          aria-label="Close" data-action="closePeek">${icon('x','icon-sm')}</button>
      </div>
      <div class="peek-body">
        <p>${e(q.s)}</p>
        <ul class="peek-opts">${opts.map((o,i)=>
          `<li${i===q.ci?' class="ok"':''}><b>${e(o.l)}.</b> ${e(o.t)}${i===q.ci?' '+icon('check','icon-sm'):''}</li>`).join('')}</ul>
        <div class="peek-ex">${e(q.ex)}</div>
      </div>
      <div class="peek-foot">
        <button class="btn btn-next" data-action="jumpTo" data-qid="${e(q.id)}">Go to this question ${icon('arrow-right','icon-sm')}</button>
      </div>
    </div>`;
}

function close(env){
  const document=env.doc();
  const p=document.getElementById('peek');
  if(p){p.className='';p.innerHTML='';}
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
  const document=env.doc();
  const wrap=document.getElementById('peek')||(()=>{
    const d=document.createElement('div'); d.id='peek'; document.body.appendChild(d); return d;})();
  wrap.className='peek-open';
  wrap.innerHTML=cardHtml(q,{e:env.e,icon:env.icon});
  wrap.onclick=ev=>{ if(ev.target===wrap) env.closePeek(); };
  env.peekKeyHandler=ev=>{if(ev.key==='Escape'){ev.preventDefault();env.closePeek();}};
  document.addEventListener('keydown',env.peekKeyHandler);
}

root.Peek = { cardHtml, close, open };
})(typeof window !== 'undefined' ? window : this);
