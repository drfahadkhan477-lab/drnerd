/* ═════════════════════════════════════════════
   progressstats.js — the numbers the Progress, Study and Brain screens lead with (docs/ROADMAP.md, E1).

   Eight functions of app/systole.html that read the bank and the progress record and change nothing. Here they are
   functions of what they are given, held by tests/verify-progressstats-pure.js:

     recall(card, practised, today)
                                 one question's chance of recall today, 0 to 1: FSRS's for a card it scheduled, a
                                 card from before FSRS its reviews (a third each, at most 1), a question only
                                 practised its right answers (0.22 each, at most 0.45); null for one untouched
     mastery(pool, srs, practice, ch, today)
                                 a chapter's mastery, 0 to 1: the mean over its questions of FSRS's chance of
                                 recalling the card today; a card from before FSRS counts its reviews (a third each,
                                 at most 1), a question only practised its right answers (0.22 each, at most 0.45),
                                 an untouched one 0; a chapter with no questions 0 (recall, over a chapter)
     brain(pool, chapters, srs, practice, today, per)
                                 the Brain page's neurons: each chapter's questions in order, split into at most per
                                 sections, each with the mean recall of those touched as a whole percent and a state,
                                 solid at 85% or more, fading at 60% or more, weak below, new with none touched
     retention(pool, srs, today)  { percent, count, today }: the mean recall of this bank's scheduled cards last seen before
                                 today as a whole percent (null with none), how many those are, and how many were seen
                                 today and are left out; a card with no date it was seen (a restored one can lack it) is neither
     forecast(pool, srs, today, examDate)
                                 the current bank's cards due on each of the next seven days, overdue in Today: [{ d, n }]
     started(pool, srs, practice)
                                 how many of the bank's questions have a card or a practice record; history from
                                 another bank is not counted, and not deleted
     recent(daily, today)        questions answered a day over the last seven days, today included
     last30(daily, today)        the last thirty days, oldest first, each { d, a, c }: answered and right, 0 for a day
                                 with nothing

       pool      the questions in this bank: [{ id, ch, … }]
       srs       the cards, by question id; practice the practice record, by question id; daily the days, by ISO day
       today     the reader's local day, 'YYYY-MM-DD' (the page's todayISO())

   Days are stepped by the calendar through FSRS.addDays, never by a count of milliseconds. Nothing given is changed. FSRS is reached through `root` when asked, so a suite can load it beside
   this. The page keeps the old names (masteryFor, avgRetention, forecast7, startedCount, recentPerDay, last30, qRecall,
   brainUnits) as one line each.

   Pure: no DOM, no clock, no storage. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const day = (iso, n) => root.FSRS.addDays(iso, n);

function recall(c, p, today){
  // "mastery" is literally FSRS's own prediction: how likely you are to
  // recall this card today, given how long it's been and how it's gone.
  if(c&&c.stability!==undefined) return root.FSRS.retrievability(c.stability, root.FSRS.daysBetween(c.last||today,today));
  // a legacy card not yet touched by a review since the FSRS switch, or a
  // card only ever practised — both fall back to the old, coarser signal
  // until their next real review picks up a proper retrievability curve.
  if(c) return Math.min(1,(c.reps||0)/3);
  return p?Math.min(0.45,(p.c||0)*0.22):null;
}
function mastery(pool, srs, practice, ch, today){
  const qs=pool.filter(q=>q.ch===ch);
  if(!qs.length) return 0;
  let score=0;
  for(const q of qs) score+=recall(srs[q.id],practice[q.id],today)||0;
  return score/qs.length;
}
/* The Brain page: a chapter is a lobe, a section of its questions a neuron, lit by the mean recall of the ones touched. */
function brain(pool, chapters, srs, practice, today, per){
  return chapters.map(ch=>{
    const qs=pool.filter(q=>q.ch===ch), size=Math.max(1,Math.ceil(qs.length/per)), sections=[];
    for(let i=0,ci=0;i<qs.length;i+=size,ci++){
      const part=qs.slice(i,i+size), vals=part.map(q=>recall(srs[q.id],practice[q.id],today)).filter(v=>v!=null);
      const avg=vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;
      sections.push({ci, title:`${ch} · questions ${i+1}–${i+part.length}`, from:i, n:part.length,
        state:avg==null?'new':avg>=0.85?'solid':avg>=0.6?'fading':'weak', recall:avg==null?null:Math.round(avg*100)});
    }
    return {docId:ch, name:ch, sections};
  });
}
/* Predicted retention and its sample use the same cards in the current bank. A card seen today is not among them: it has
   had no time to be forgotten, so the model gives it 100% whether it was right or wrong, and a first day of nothing but
   misses read "0% accuracy, 100% retention" (design review, December 2026). */
function retention(pool, srs, today){
  let sum=0,n=0,fresh=0;
  for(const q of pool){
    const c=srs[q.id];
    if(!c||c.stability===undefined||typeof c.last!=='string'||!root.FSRS.isoToLocalDate(c.last)) continue;
    const days=root.FSRS.daysBetween(c.last,today);
    if(!(days>0)){ fresh++; continue; }
    sum+=root.FSRS.retrievability(c.stability, days); n++;
  }
  return {percent:n?Math.round(sum/n*100):null,count:n,today:fresh};
}
/* how many cards come due on each of the next 7 days — so exam week doesn't
   ambush you with a queue you never saw coming. */
function forecast(pool, srs, today, examDate){
  const exam=root.FSRS.examWindow(today,examDate);
  const out=Array.from({length:7},(_,i)=>({d:day(today,i),n:0}));
  const byDay=new Map(out.map(bucket=>[bucket.d,bucket]));
  for(const q of pool){
    const due=root.FSRS.scheduledDue(srs[q.id],exam);
    if(due===null) continue;
    const bucket=byDay.get(due<today?today:due);
    if(bucket) bucket.n++;
  }
  return out;
}
/* Current-bank coverage, without deleting history from other banks. */
function started(pool, srs, practice){
  return pool.reduce((n,q)=>n+(has(srs,q.id)||has(practice,q.id)?1:0),0);
}
/* Questions answered a day over the last seven days, today included: a day with nothing counts as 0. */
function recent(daily, today){
  let total=0;
  for(let i=0;i<7;i++){ const v=daily[day(today,-i)]; if(v&&v.a>0) total+=v.a; }
  return total/7;
}
function last30(daily, today){
  const out=[];
  for(let i=29;i>=0;i--){
    const d=day(today,-i);
    const v=daily[d];
    out.push({d,a:v?v.a:0,c:v?v.c:0});
  }
  return out;
}

root.ProgressStats = { recall, mastery, brain, retention, forecast, started, recent, last30 };

})(typeof window !== 'undefined' ? window : this);
