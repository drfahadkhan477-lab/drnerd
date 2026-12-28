/* ═════════════════════════════════════════════
   nextstep.js — the one thing Home offers to start (docs/ROADMAP-NOTES.md, S11).

   A reader who opens the app between two duties asks one question: what now? What was due was two taps away, behind the
   Brain door; a chapter left half way and a mock block left open were named on no screen they would see. This answers with
   one step, the first of these that there is:

     1. what was left unfinished within SHIFT_MS, the newest: a mock block, or a practice deck with something answered.
        Twelve hours is one shift. Put down for a page, it is still the thing in hand;
     2. the reviews due. Past LONG of them, as after a week away, the SESSION most at risk of being forgotten (Study's
        word for the same ranking), and of how many, so coming back is one session. Nothing is dropped (reviewqueue.js,
        rule 1): the rest stay due, the button says how many there are, and Brain's and Study's Review deal every one as
        before. Past LONG and not past SESSION, because a session of 23 is not cut to leave three;
     3. the hearts of Echo Studio due for review (src/core/echostudy.js): after the questions, which are the exam's, and a
        minute's work where they are done;
     4. what was left unfinished before that, the newest;
     5. PLAN_MIN minutes of the study plan (weaker chapters, then new questions), where it holds any;
     6. nothing.

     of(o) → { title, detail, action, data } or null
       o.now        the time, in ms
       o.left       what was left unfinished, in any order: [{ mock, ch, name, i, n, ts }]: mock true for a mock block, else a
                    deck of the chapter ch (null for the whole bank), called name; at question i of n, last touched at ts
       o.due        how many cards are due
       o.hearts     how many hearts are due
       o.fresh(k)   how many new questions there are to top a review up with, k at most
       o.plan(m)    how many questions m minutes of the plan hold; asked only when nothing comes before it
       title        what the button starts; detail, what it holds, or what comes after it; '' for nothing to add
       action, data the page's own action by name, with its data attributes: the one the same step has elsewhere in the app
     now(env)       of() over the page: NEXT_ENV hands S, the unfinished decks, the counts, a chapter's short name and the
                    clock, each asked when it is used

   Pure but for what env hands now(): no DOM, no clock, no storage, and nothing given is changed. ES2015; Safari 13.4 is
   the floor (README). tests/verify-nextstep-pure.js holds it; tests/verify-homestart.js taps each step in the app.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const SHIFT_MS = 12 * 60 * 60 * 1000, SESSION = 20, LONG = 30, PLAN_MIN = 10;

function of(o){
  const due=o.due, left=o.left.slice().sort((a,b)=>b.ts-a.ts);
  const resume=(x,then)=>({title:x.mock?'Resume mock block':'Resume '+x.name, detail:(x.retry?'Retry ':'')+x.i+' of '+x.n+then,
    action:x.mock?'resumeMock':x.ch===null?'startAll':'startChapter', data:x.mock||x.ch===null?{}:{ch:x.ch}});
  /* A time still to come is a clock put back since, not a moment ago. */
  const inHand=left.find(x=>x.ts<=o.now&&o.now-x.ts<SHIFT_MS);
  if(inHand) return resume(inHand, due?' · then '+due+' due':'');
  if(due>LONG) return {title:'Review '+SESSION+' of '+due+' due', detail:'Most at risk first', action:'startDueTop', data:{n:SESSION}};
  if(due){
    const k=due<SESSION?o.fresh(SESSION-due):0;
    return {title:'Review '+due+' due', detail:k?'and '+k+' new':'', action:'startDue', data:{}};
  }
  if(o.hearts) return {title:'Name '+o.hearts+(o.hearts===1?' heart due':' hearts due'), detail:'Echo Studio', action:'startHearts', data:{}};
  if(left.length) return resume(left[0],'');
  const k=o.plan(PLAN_MIN);
  return k?{title:'Study '+PLAN_MIN+' minutes', detail:k+(k===1?' question':' questions')+', none due', action:'startPlan', data:{plan:PLAN_MIN}}:null;
}

function now(env){
  const m=env.S().mock;
  const left=env.unfinished().map(d=>({mock:false,ch:d.ch,name:d.ch===null?'all chapters':env.name(d.ch),i:d.i,n:d.n,retry:d.retry,ts:d.ts}));
  if(m&&!m.done) left.push({mock:true,i:m.i+1,n:m.ids.length,ts:m.startedAt});
  return of({now:env.time(),left,due:env.due(),hearts:env.hearts?env.hearts():0,fresh:k=>env.fresh(k),plan:min=>env.plan(min)});
}

root.NextStep = { of, now, SHIFT_MS, SESSION, LONG, PLAN_MIN };

})(typeof window !== 'undefined' ? window : this);
