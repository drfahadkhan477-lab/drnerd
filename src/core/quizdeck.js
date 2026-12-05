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

root.QuizDeck = { pick, shuffles, EMPTY };

})(typeof window !== 'undefined' ? window : this);
