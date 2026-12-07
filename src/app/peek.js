/* ═════════════════════════════════════════════
   peek.js — a related question, shown over the page (docs/ROADMAP.md, E1).

   Apex's panel names the bank's questions that bear on a conversation; tapping one shows it here, over whatever is on
   screen: its chapter and number, the stem, the options with the right one marked, the explanation, and a way to the
   question itself. It was the markup inside app/systole.html's peekQuestion(); the page keeps that function, which finds
   the question and opens the overlay. Closing it, and any figure open over the page, is close(), which was the page's
   closePeek() (roadmap E1, part 4b); the page keeps closePeek() as one line into it. Held by tests/verify-peek-pure.js.

     cardHtml(q, kit) → string
       q is a bank question ({ id, ch, n, s, o: [{ l, t }], ci, ex }); kit is { e, icon }, the page's escaper and icons.
       Every word from the bank is escaped, the option letters and the item number among them. The right option, and
       only it, is marked (class "ok" and a check). Close is data-action="closePeek"; Go to this question is
       data-action="jumpTo" with the id in data-qid. The card is a dialog named "Related question".

     close(env)
       env is the page's PEEK_ENV: figPs and peekKeyHandler, the page's own lets, each read and written through a getter
       and a setter (browser suites read figPs on the page); syncHomeMotion; and doc, the document. #peek is emptied and
       the body unlocked; an open figure is taken down at once, marked isDestroying before its destroy(); the Escape
       listener is removed; then Home's motion is synced. Every caller is about to draw something else.

   cardHtml is pure. close touches only what env hands it: no clock, no storage. ES2015; Safari 13.4 is the floor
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
  const doc = env.doc;
  const p = doc.getElementById('peek');
  if(p){ p.className=''; p.innerHTML=''; }
  doc.body.classList.remove('peek-locked');
  /* An open figure goes at once, not after its closing animation: whatever
     called this is about to draw something else. */
  const v = env.figPs;
  if(v){ env.figPs = null;
    /* PhotoSwipe's destroy() on a viewer not yet closing is close(), which
       takes it down a frame or more later, and is ignored altogether while it
       is still opening: a figure closed mid-entrance stayed over the app, its
       slide catching every tap meant for the page. Marked as being destroyed,
       it is taken down now. */
    if(v.destroy){ v.isDestroying=true; v.destroy(); } }
  const h = env.peekKeyHandler;
  if(h){ doc.removeEventListener('keydown', h); env.peekKeyHandler = null; }
  env.syncHomeMotion();
}

root.Peek = { cardHtml, close };
})(typeof window !== 'undefined' ? window : this);
