/* ═════════════════════════════════════════════
   quizdeck.js — which questions a quiz asks, and in what order (docs/ROADMAP.md, E1).

   It was the start of app/systole.html's startQuiz(); the page keeps that name, which resumes a deck it kept and
   draws the quiz, and asks this which deck it is. Held by tests/verify-quizdeck-pure.js.

     pick(env, ch, mode, deck) → { qs, empty }
       mode 'missed'   the questions missed and not since answered right (env.missed(), ids), each found by id,
                       none the bank has quarantined (q.bad) and none it no longer has
       mode 'flagged'  the flagged deck (env.flagged()); 'certain' the questions answered Certain and still
                       wrong (env.certain())
       mode 'due'      the deck it is handed (a study plan's), or else the review the page deals (env.due()),
                       which is asked for only when no deck is handed
       any other       the chapter ch's questions, or the whole bank (env.pool()) with no chapter, as a copy
       empty           what the reader is told when the deck has nothing, which says why for flagged, certain
                       and due; null when it has questions

     shuffles(mode, deck)  whether the deck is shuffled before it is asked: not a deck handed in, which is asked in
                           the order it was planned in, and not a review, which is dealt in an order that keeps each
                           question beside the look-alike it is confused with (src/core/confusable.js)

     WHAT THE PAGE READS OF THE DECK (roadmap E1, the readers), handed S; the page keeps currentQ(), onSession() and
     renderQ() as one line each:
       current(S)          the question on screen in a quiz: S.questions[S.qIdx], or null off the quiz or with no deck
       onSession(S)        whether a quiz with questions is on screen
       shown(S, mockQ)     the question whose figures a render draws: the quiz's, or on the mock screen mockQ() (asked
                           only there), else null

   Pure: no DOM, no storage. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const EMPTY = {
  flagged: 'Nothing is flagged. Tap Flag on a question, or press F, to keep it here.',
  certain: 'Nothing answered Certain is still wrong.',
  due: 'Nothing left to review right now — the whole bank is scheduled.',
  other: 'No questions available for that selection.',
};

function pick(env, ch, mode, deck){
  let qs;
  if(mode==='missed') qs=[...env.missed()].map(id=>env.byId(id)).filter(q=>q&&!q.bad);
  else if(mode==='flagged') qs=env.flagged();
  else if(mode==='certain') qs=env.certain();
  else if(mode==='due') qs=deck||env.due();
  else qs=(ch?env.pool().filter(q=>q.ch===ch):[...env.pool()]);
  return {qs, empty:qs.length?null:(EMPTY[mode]||EMPTY.other)};
}

/* A review is dealt in its order; shuffling it would take each look-alike from its pair. */
function shuffles(mode, deck){ return !deck&&mode!=='due'; }

function current(S){ return (S.screen==='quiz'&&S.questions.length)?S.questions[S.qIdx]:null; }
function onSession(S){ return S.screen==='quiz'&&S.questions.length>0; }
function shown(S, mockQ){ return (S.screen==='quiz'&&S.questions.length)?S.questions[S.qIdx]:S.screen==='mock'?mockQ():null; }

/* Moved from the page in E1, part 7l, as it stood (undoing the renames gives back the shell's text exactly), handed
   REVIEW_DECK_ENV: a review session dealt from the questions it is to hold (docs/ROADMAP.md, S6). */
function reviewDeck(qs,env){
  const base=env.shuf(qs);
  const sets=env.Confusable().sets((typeof env.Memory()!=='undefined')?env.Memory().all():[],env.POOL());
  const extra=env.Confusable().partners(base,sets,env.POOL(),{max:env.PAIR_MAX(),prefer:id=>env.S().srs[id]?0:1});
  const arranged=env.Confusable().arrange(base,{partners:extra,byId:env.QBYID()});
  const today=env.todayISO(), exam=env.FSRS().examWindow(today,env.S().examDate);
  if(!exam || !exam.finalFortnight) return arranged;
  /* Restore the queue's ranked due prefix. Everything else, including any
     extra look-alikes, keeps its interleaved order. */
  const due=qs.filter(q=>env.FSRS().isDue(env.S().srs[q.id],today,exam));
  const ids=new Set(due.map(q=>q.id));
  return due.concat(arranged.filter(q=>!ids.has(q.id)));
}

root.QuizDeck = { pick, shuffles, EMPTY, current, onSession, shown, reviewDeck };

})(typeof window !== 'undefined' ? window : this);
