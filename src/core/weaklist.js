/* ═════════════════════════════════════════════
   weaklist.js — a miss comes back, and stays until it has been got right on two days.

   Three rules, carried over from Memorizer's study protocol (drfahadkhan477-lab/Memorizer, memorizer/src/session.js
   and skill.js, "A MISS COMES BACK" and "A MISS STAYS UNTIL IT GRADUATES"), each fitted to what Systole already keeps:

     1. A MISS COMES BACK IN THE SAME DECK. A question missed on its first showing in a practice deck is dealt once
        more at the end of that deck, the way a teacher comes back to the thing you got wrong before letting you go.
        Only the first answer counts: the retry is not logged, not scored, and makes or moves no card. A review
        (FSRS rates it), a mock block and a mock's review never retry, and nor does a miss on the deck's last question:
        dealt again there it would follow itself with its answer still on screen (a question opened alone, from
        search or Apex, is such a deck).

          retries(mode)               whether a deck of this mode deals a miss again
          isRetry(questions, i)       the question at i was dealt earlier in the same deck
          shouldRetry(questions, i, mode, ok)
                                      a miss at i, on its first showing, in a deck that retries, not its last
                                      question, and not already dealt again further on

     2. A MISS STAYS UNTIL IT GRADUATES. The missed list (S.missed) used to forget a question at its first right
        answer, which may be the retry a minute later or a lucky guess. Now it leaves after right answers on two
        different days with no miss between: the first right answer notes its day (S.missedRight), a right answer on
        a later day graduates it, and a miss wipes the note. Any graded answer counts, a review or a mock block
        included, because each is a retrieval; the in-deck retry is not graded, so it never counts.

          credit(missed, right, id, ok, day)
                                      missed a Set of ids, right {id: 'YYYY-MM-DD'}, both written in place; returns
                                      'missed', 'held' (right, noted, still on the list), 'graduated' or 'clear'
                                      (right, and it was never on the list)
          cleanRight(right, missed)   a copy of right holding only real days for ids still on the list: what a load
                                      or a restore keeps

     3. A MISS REASON SUGGESTED FROM THE ANSWER. Systole asks why a miss was missed (src/core/calib.js, REASONS), and
        the common path is not to say. Two reasons can be read from what happened without asking: an answer marked
        Guess beforehand was guessed, and a miss missed again on its retry was not known. The suggestion is written
        to the miss's row with wa: 1, so the screen can say it is a suggestion and Apex never calls it the reader's
        own; a reason the reader chooses or clears is marked wa: 0 and no suggestion replaces it.

          suggestReason(o)            o {cf, retryMissed}: 'gap', 'guess' or null
          suggest(log, id, reason)    the newest row for id given reason as a suggestion, if it has no reason the
                                      reader chose; true when the row changed
          choose(row, reason)         the reader's own choice on a row (or null to clear it), never replaced after

   Memorizer reads one more type, "confused it with the option picked", from any wrong option. Every miss in a
   single-best-answer bank is a wrong option picked, so that reading would call every miss a confusion; it is left
   to the reader.

   Pure: no DOM, no clock, no storage. tests/verify-weaklist-pure.js holds it. ES2015; Safari 13.4 is the floor
   (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const NO_RETRY = ['due', 'exam', 'mockreview'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function retries(mode) { return typeof mode === 'string' && NO_RETRY.indexOf(mode) < 0; }

function idAt(questions, i) { const q = questions && questions[i]; return q ? q.id : undefined; }

function isRetry(questions, i) {
  const id = idAt(questions, i);
  if (id === undefined) return false;
  for (let k = 0; k < i; k++) if (idAt(questions, k) === id) return true;
  return false;
}

function shouldRetry(questions, i, mode, ok) {
  if (ok || !retries(mode)) return false;
  const id = idAt(questions, i);
  if (id === undefined || i >= questions.length - 1 || isRetry(questions, i)) return false;
  for (let k = i + 1; k < questions.length; k++) if (idAt(questions, k) === id) return false;
  return true;
}

function credit(missed, right, id, ok, day) {
  if (!ok) { missed.add(id); delete right[id]; return 'missed'; }
  if (!missed.has(id)) { delete right[id]; return 'clear'; }
  const was = right[id];
  /* A later day graduates it. The same day, or a day before the one noted (the clock moved back), notes this day. */
  if (typeof was === 'string' && DAY.test(was) && DAY.test(day) && was < day) {
    missed.delete(id); delete right[id]; return 'graduated';
  }
  if (DAY.test(day)) right[id] = day;
  return 'held';
}

function cleanRight(right, missed) {
  const out = {};
  if (!right || typeof right !== 'object' || Array.isArray(right)) return out;
  const on = missed instanceof Set ? id => missed.has(id) : Array.isArray(missed) ? id => missed.indexOf(id) >= 0 : () => false;
  Object.keys(right).forEach(id => { const d = right[id]; if (typeof d === 'string' && DAY.test(d) && on(id)) out[id] = d; });
  return out;
}

function suggestReason(o) {
  o = o || {};
  if (o.retryMissed) return 'gap';
  if (o.cf === 0) return 'guess';
  return null;
}

function suggest(log, id, reason) {
  if (!reason || !Array.isArray(log)) return false;
  for (let i = log.length - 1; i >= 0; i--) {
    const r = log[i];
    if (!r || r.q !== id) continue;
    if (r.wa === 0) return false;                       // the reader chose, or cleared: theirs stands
    if (r.why != null && r.wa !== 1) return false;      // a reason from before suggestions existed is the reader's
    if (r.why === reason && r.wa === 1) return false;
    r.why = reason; r.wa = 1;
    return true;
  }
  return false;
}

function choose(row, reason) {
  if (!row) return;
  row.why = reason == null ? null : reason;
  row.wa = 0;
}

root.WeakList = { retries, isRetry, shouldRetry, credit, cleanRight, suggestReason, suggest, choose, NO_RETRY };

})(typeof window !== 'undefined' ? window : this);
