/* ═════════════════════════════════════════════
   reviewlog.js — one row of the review log, the append-only history of every answer and rating (docs/ROADMAP.md, E1).

   The log is what Calib reads, what Apex is told of how the fellow answers, and what a scheduler's parameters would be
   fitted on, so each field says what was recorded and nothing it was not. It was the body of app/systole.html's
   logReview(); the page keeps that name, reads its own state and hands it here, and keeps LOG, its cap and its saving.
   Held by tests/verify-reviewlog-pure.js.

     row(q, grade, ok, mode, extra, at)
       q                     the question: { id, ch }
       grade, ok, mode       the rating, whether it was right, and where it was given ('practice', 'review', …)
       extra                 what the caller knows better than the page: ms, cf and pick, each taken when it is there
       at.card               the question's FSRS card, or none
       at.now                the time in ms; at.today the reader's local day, 'YYYY-MM-DD'
       at.ms                 the time the answer took (the page's answerMs()), for a row given none
       at.cf                 the confidence marked on the answer on screen, for a row given none
     → { t, q, ch, g, ok, m, ms, cf, why, pick, d, s, ivl, reps, el }
         ok 1 or 0; why null (a miss reason is added later, in place); pick the option chosen, an index, and null for
         none or anything that is not a whole number from 0 (null is not option A); d and s the card's difficulty and
         stability to two places, null where the card has none; ivl and reps 0 with no card; el the days on the calendar
         since the card was last seen, null for a card never seen.

     append(log, row, cap)  the row added, and the oldest dropped past cap; the same array back

   Pure: no DOM, no clock, no storage. FSRS is reached through `root` (the page loads it), or required in Node.
   ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const fsrs = () => root.FSRS || (typeof require === 'function' && require('./fsrs.js').FSRS);
const two = v => (isFinite(v) ? Math.round(v * 100) / 100 : null);

function row(q, grade, ok, mode, extra, at){
  const c = at.card;
  return {t:at.now, q:q.id, ch:q.ch, g:grade, ok:ok?1:0, m:mode,
    /* ms, cf and why are the calibrate step's three signals. A row written
       before it exists simply lacks them — the same honesty the ef comment
       below settled on, rather than backfilling history nobody recorded. */
    ms:(extra&&'ms' in extra)?extra.ms:at.ms,
    cf:(extra&&'cf' in extra)?extra.cf:(at.cf!=null?at.cf:null), why:null,
    /* pick is the option chosen, an index into the question's options, so that Apex can say why that one tempted (src/core/apexsignals.js).
       A row written before it existed, and a self-rating, have none: null, which is not option A. */
    pick:(extra&&Number.isInteger(extra.pick)&&extra.pick>=0)?extra.pick:null,
    /* ef was SM-2's ease factor and an FSRS card has never had one, so this
       wrote an empty field on every review since the scheduler changed —
       in the log that exists precisely to fit parameters to real history.
       d and s are difficulty and stability, the two numbers that describe
       the card. Rows written before this are honestly empty; rewriting them
       would be inventing history that was not recorded. */
    d:c?two(c.difficulty):null,
    s:c?two(c.stability):null,
    ivl:c?c.ivl:0, reps:c?c.reps:0,
    /* Days on the calendar, as the scheduler counts them: a card last seen yesterday and rated at half past three is one day
       since its last review, where hours over twenty-four rounded it up to two. This is the number the log is kept to fit on. */
    el:(c&&c.last)?fsrs().daysBetween(c.last,at.today):null};
}

function append(log, r, cap){
  log.push(r);
  if(log.length>cap) log.splice(0,log.length-cap);
  return log;
}

/* saveSoon(env), flush(env) and log(q, grade, ok, mode, extra, env) were the page's saveLogSoon(), flushLog() and logReview()
   (E1, part 7e), handed LOG_ENV: the log saved a moment after the last row, or at once when the page hides, and a row
   written for an answer. Whether a save is waiting is this module's. */
let logDirty=false, logTimer=null;
function saveSoon(env){
  logDirty=true;
  if(logTimer)return;
  logTimer=setTimeout(()=>{ logTimer=null; if(!logDirty)return; logDirty=false; env.saveJSON(env.key(),env.log()); },1500);
}

function flush(env){
  if(logTimer){ clearTimeout(logTimer); logTimer=null; }
  if(logDirty){ logDirty=false; env.saveJSON(env.key(),env.log()); }
}

function log(q,grade,ok,mode,extra,env){
  try{
    const a=env.S().answers[env.S().qIdx];
    append(env.log(),row(q,grade,ok,mode,extra,{card:env.S().srs[q.id],now:Date.now(),today:env.today(),ms:env.answerMs(),cf:a&&a.cf}),env.cap());
    env.saveSoon();
  }catch(_){}
}

root.ReviewLog = { row, append, saveSoon, flush, log };

})(typeof window !== 'undefined' ? window : this);
