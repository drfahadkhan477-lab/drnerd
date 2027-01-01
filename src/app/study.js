/* ═════════════════════════════════════════════
   study.js — the Study screen: the chapters, the review queue, the study plan, topic runs, what was missed,
   flagged and written on, and the whole bank.

   It was buildStudy(), arc() and examLeftText() in app/systole.html (docs/ROADMAP.md, E1 step 3). They are
   here as functions of what they are given, so what the screen says can be held without a page:

     screenHtml(S, CHAPTERS, CH_COLORS, kit)   the screen's markup, as a string
     arc(cls, cx, cy, r, frac)                 a progress arc on a circle, the fraction clamped to 0..1
     examLeftText(S, kit)                      what the exam tile says of the days left

       S           the page's state. Read, never changed: chStats, examDate, flagged, missed, reviewStreak, srs
       CHAPTERS    the bank's chapter names, in the order shown
       CH_COLORS   a chapter's colour, by name; a chapter with none takes the teal (or, on its tile, a
                   lighter teal)
       kit         what the markup uses of the page, under the page's names:
                     CH_SHORT, CH_ICONS, POOL, TOTAL_Q        the bank's tables
                     NOTES, INK, QBYID                        for how many questions are flagged or written on
                     _flagArm                                 whether "Clear all flags" is waiting for its second tap
                     _runsShown                               the topic runs, as the page has just worked them out
                     dueQuestions, startedCount, masteryFor, planNow, recentPerDay, examDaysLeft, flaggedQs,
                     firstTries, todayISO                                 the page's functions, asked as the screen is drawn
                     StudyPlan, FlagSet, FSRS                 src/core modules
                     chIcon, chInk, e, icon                   the page's helpers
                     back                                     the page of Home that goHome opens, by name

   The parameters carry the names the page uses for the same things, so the bodies below moved as they
   stood, less one line: the topic runs are worked out before the screen is asked for (build(), below),
   because startRun() and three browser suites read them from there. tests/verify-study-pure.js holds what
   follows, and the page's line that hands these over.

   WHAT THE SCREEN SAYS, each a thing a reader acts on:

     1. A ring for each chapter, as full as it is remembered, that starts that chapter.
     2. The review queue: how many are due, or that all are done, or how to begin; and the streak.
     3. The study plan: how much of the bank has been seen and is remembered today, the pace against the
        exam date, a plan for 10, 20 or 40 minutes, and the exam date, with the days left.
     4. Topic runs, when there are any; what was missed, flagged and written on, when there is any.
     5. Shuffle the whole bank, and a tile for each chapter: how many questions and figures, how many
        were right at first try (the plan's ranges are of the same) or, where no first try is known, of all
        answers; one figure a tile, said in words. Its bar is how much is remembered.

   The controls name actions, not inline handlers (docs/ROADMAP.md, E2), which the page's tables call
   (src/core/actions.js): a chapter's story and tile startChapter, with the chapter in data-ch through e();
   the review, missed, flagged and every-question cards startDue, retryMissed, startFlagged and startAll;
   a plan chip startPlan and a topic run startRun, with the number in data-plan or data-run; the exam date
   setExamDate when another is chosen, and its clear button clearExamDate; the card of questions kept for the end
   holdBack, sitHeld and letHeldIn (src/core/heldback.js); and clearFlags, goAnnotations and goHome.

   THE WIRING (docs/ROADMAP.md, E1). What five of those functions do came here, as the page wrote it; the page keeps
   goStudy(), startPlan(), startRun(), setExamDate() and clearFlags() as one line each. startChapter, startQuiz and the
   rest stay the page's.
     go(env)               the review queue noted for today (kept if that made a new record), then the screen, at its top
     plan(minutes, env)    a plan of that many minutes, the questions the bank still has, as a review deck in its order;
                           with none, a toast says so
     run(i, env)           the i-th run shown, as a review deck in its order; a run gone, or down to one question, says so
     examDate(v, env)      the exam date set, or cleared with nothing; a day that is not a calendar day changes nothing
     clearFlags(doc, env)  two taps: the first arms the button for five seconds (and draws Study again, the keyboard on
                           it); the second, not within the dwell of the first, clears every flag the Flagged card counts,
                           saves, draws again and tells a screen reader. With none flagged, nothing
   env is what they use of the page, each asked when it is used: env.state() the page's S; env.study() STUDY_STATE,
   through which runs (_runsShown) is read and arm and armAt (_flagArm, _flagArmAt) are read and written; env.dwell()
   FLAG_DWELL_MS; env.flagged() flaggedQs(); env.plan(m) planNow(); env.byId() QBYID; env.quiz(ch, mode, deck)
   startQuiz(); env.validDate(v) validExamDate(); env.observe(d) observeReviewQueue(); env.today() todayISO();
   env.save(), render(), top(), focus(sel) and toast(m) the page's.

   THE SCREEN'S OWN STATE (docs/ROADMAP.md, E1 part 5b). The topic runs, and the drawing that shows them, came here
   too; the page keeps buildStudy() and topicRunsNow() as one line each, and _runsKey, _runs and _runsShown as views
   of runsState()'s three fields, because three browser suites say those names from inside the page.
     runsState()           { key, runs, shown }: what the runs were last worked out for ('' for never), those runs, and
                           the runs the screen last drew, which run() reads through STUDY_STATE
     runsNow(st, env)      the topic runs: worked out again only when the bank, the questions missed or the questions due
                           differ from st.key, as TopicRun.runs over the questions not marked bad, what was missed and
                           what is due, four to a run and three runs at most; a TopicRun that throws gives no runs, not a
                           broken screen. Kept in st.runs and returned
     build(env)            the runs worked out first, through env.runsNow() (the page's topicRunsNow(), which a suite may
                           replace), into st.shown; then screenHtml() over the state, the bank, the colours and the kit,
                           the kit asked for after the runs are in it
   and of the env: env.runs() the page's STUDY_RUNS; env.runsNow() its topicRunsNow(); env.due() its dueQuestions();
   env.pool() POOL; env.topicRun() TopicRun; env.chapters() CHAPTERS; env.colors() CH_COLORS; env.kit() the kit above.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* A progress arc on a circle of any radius. pathLength=100 makes the dash a percentage, so the arc drawn is
   exactly the fraction given (clamped to 0..1) whatever the radius. data-frac is that fraction, for the tests. */
function arc(cls,cx,cy,r,frac){
  const f=Math.max(0,Math.min(1,+frac||0));
  return `<circle class="${cls}" cx="${cx}" cy="${cy}" r="${r}" pathLength="100" stroke-dasharray="${(f*100).toFixed(1)} 100" data-frac="${f.toFixed(4)}" transform="rotate(-90 ${cx} ${cy})"/>`;
}

function examLeft(S,kit){
  const {FSRS,todayISO}=kit;
  if(!S.examDate) return '';
  const n=FSRS.daysBetween(todayISO(),S.examDate);
  return n>1?`${n} days to your exam`:n===1?'Your exam is tomorrow':n===0?'Your exam is today':'Your exam date has passed';
}

/* THE QUESTIONS KEPT FOR THE END (src/core/heldback.js, issue #973). heldView(env) is what the card shows, worked out when
   the screen is: where it stands, how many, when they open, and once they are sat, how they went (env.firsts(qs), the first
   tries at those alone). heldHtml(view, kit) is the card, or nothing where too few are left to offer. */
function heldView(env){
  const HeldBack=root.HeldBack, S=env.S(), today=env.today(), state=HeldBack.state(S.held,S.examDate,today), left=root.StudyPlan.daysLeft(S.examDate,today);
  if(state==='off'){
    /* Offered while there is time for it to matter. */
    if(left!=null&&left<=HeldBack.DAYS) return null;
    const fresh=env.bank().filter(q=>!q.bad&&!env.seen(q.id)).length, n=Math.min(HeldBack.SIZE,Math.floor(fresh/3));
    return n>=HeldBack.LEAST?{state,n}:null;
  }
  const n=S.held.ids.length;
  return {state,n,opens:HeldBack.opensOn(S.examDate),score:state==='opened'?root.StudyPlan.overall(env.firsts(env.bank().filter(q=>S.held.ids.indexOf(q.id)>=0))):null};
}
function heldHtml(v,kit){
  if(!v) return '';
  const {e,icon}=kit, day=iso=>new Date(iso+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'long'});
  const card=(title,sub,buttons)=>`<div class="feed-card flag-card held-card" id="heldCard" data-state="${v.state}" role="group" aria-label="Questions kept for the end">
    <div class="fc-top"><span class="fc-badge">${icon('clock')} For the last month</span></div>
    <div class="fc-title">${title}</div>
    <div class="fc-sub">${sub}</div>${buttons}
  </div>`;
  const back=`<button class="flag-quiet" id="heldBack" type="button" data-action="letHeldIn">Put them back with the others</button>`;
  if(v.state==='off') return card(`Keep ${v.n} questions unseen`,
    'Once you have met every question, none of them can tell you how you would do on a new one. These are spread over the chapters and left out until a month before your exam.',
    `<button class="flag-go" id="heldSet" type="button" data-action="holdBack">${icon('clock')}<span>Set ${v.n} aside</span></button>`);
  if(v.state==='held') return card(`${v.n} questions kept for the end`,
    v.opens?`They open on ${e(day(v.opens))}, a month before your exam.`:'Set your exam date above, and they open a month before it.',
    `<button class="flag-quiet" id="heldSit" type="button" data-action="sitHeld">Sit them now instead</button>${back}`);
  if(v.state==='ready') return card(`Your ${v.n} unseen questions are ready`,
    'One timed block, with the answers at the end. Take it rested: they are new to you only once.',
    `<button class="flag-go" id="heldSit" type="button" data-action="sitHeld">${icon('alarm')}<span>Sit them now</span></button>${back}`);
  const s=v.score;
  return s&&s.percent!=null?card(`${s.correct} of ${s.total} right, first time`,
    `On the questions kept for the end. On others like them you would likely get ${s.lo}% to ${s.hi}%.`,''):'';
}

function screenHtml(S, CHAPTERS, CH_COLORS, kit){
  const {CH_SHORT,CH_ICONS,POOL,TOTAL_Q,NOTES,INK,QBYID,_flagArm,_runsShown,dueQuestions,startedCount,masteryFor,planNow,recentPerDay,
    examDaysLeft,flaggedQs,firstTries,StudyPlan,FlagSet,chIcon,chInk,e,icon}=kit;
  /* The tile's words, under the name the body below calls them by. */
  const examLeftText=()=>examLeft(S,kit);
  const dueN=dueQuestions().length, seenN=startedCount();

  /* A ring shows a chapter's short label; its name opens with that label where the chapter's name does not hold it as a
     word ("Rhythm" for Arrhythmias, "HF / CM"), so the name holds the words shown (WCAG 2.5.3, which axe 4.14 checks). */
  const shortFirst=ch=>{ const s=CH_SHORT[ch]||ch.split(' ')[0]; return (' '+ch+' ').includes(' '+s+' ')?'':e(s)+': '; };
  const stories=CHAPTERS.map(ch=>{
    const m=masteryFor(ch), col=CH_COLORS[ch]||'var(--teal)';
    const R=27,C=2*Math.PI*R;
    return `<button class="story" data-action="startChapter" data-ch="${e(ch)}"
        style="--accent:${col}" aria-label="${shortFirst(ch)}${e(ch)}, ${Math.round(m*100)} percent remembered">
      <span class="story-ring">
        <svg viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="${R}" fill="none" stroke="var(--border)" stroke-width="4"/>
          <circle cx="32" cy="32" r="${R}" fill="none" stroke="${col}" stroke-width="4"
            stroke-dasharray="${C}" stroke-dashoffset="${C*(1-m)}" stroke-linecap="round"
            transform="rotate(-90 32 32)"/>
        </svg>
        <span class="story-ico">${chIcon(ch)}</span>
      </span>
      <span class="story-lbl">${e(CH_SHORT[ch]||ch.split(' ')[0])}</span>
    </button>`;
  }).join('');

  const reviewCard=`<button class="feed-card review-card${dueN?' live':''}" data-action="startDue">
    <div class="fc-glow"></div>
    <div class="fc-top">
      <span class="fc-badge">${dueN?'Due now':'Spaced repetition'}</span>
      ${S.reviewStreak>0?`<span class="fc-streak">${S.reviewStreak}d ${icon("flame","icon-sm")}</span>`:''}
    </div>
    <div class="fc-title">${dueN?`${dueN} card${dueN===1?'':'s'} ready`:seenN?'All caught up':'Start your review queue'}</div>
    <div class="fc-sub">${dueN?'Recall them before the curve drops':seenN?'Next reviews are scheduled':'Each question comes back just before you would forget it'}</div>
    <div class="fc-cta">${dueN?`Review ${dueN} due`:'Begin'} ${icon('arrow-right','icon-sm')}</div>
  </button>`;

  const firsts=firstTries(), planPreview=planNow(20), ready=StudyPlan.readiness({pool:POOL,srs:S.srs,firsts,missed:S.missed,recentPerDay:recentPerDay(),examDate:S.examDate});
  const readyLine=ready.status==='no-data'?'':ready.text;
  /* Two rings: the outer is how much of the bank has been seen, the inner how much of that is remembered today. */
  const seenF=ready.total?ready.seen/ready.total:0, recallF=ready.retention==null?0:ready.retention;
  const recallPct=ready.retention==null?null:Math.round(ready.retention*100);
  const PACE={ahead:['Ahead','good'],'on-track':['On track','ok'],behind:['Behind','warn']}[ready.status];
  const daysLeft=examDaysLeft();
  const planCard=`<div class="feed-card plan-card" id="planCard" role="group" aria-label="Study plan">
    <div class="fc-glow" aria-hidden="true"></div>
    <div class="fc-top"><span class="fc-badge">${icon('clock')} Study plan</span>${PACE?`<span class="pace-pill ${PACE[1]}" id="pacePill" data-status="${ready.status}">${PACE[0]}</span>`:''}</div>
    <div class="plan-hero">
      <div class="plan-gauge" id="planGauge" role="img" aria-label="Seen ${Math.round(seenF*100)}% of the bank${recallPct==null?'':`, remembering about ${recallPct}% of it today`}">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle class="pg-track" cx="60" cy="60" r="52"/>${arc('pg-seen',60,60,52,seenF)}
          <circle class="pg-track" cx="60" cy="60" r="40"/>${arc('pg-recall',60,60,40,recallF)}
        </svg>
        <div class="pg-mid"><b>${recallPct==null?Math.round(seenF*100)+'%':recallPct+'%'}</b><span>${recallPct==null?'seen':'recall'}</span></div>
      </div>
      <div class="plan-copy">
        <div class="fc-title">I have…</div>
        <div class="fc-sub" id="planSub">${e(planPreview.text)}</div>
        <div class="pg-legend"><span class="lg-seen">Seen ${ready.seen} of ${ready.total}</span>${recallPct==null?'':`<span class="lg-recall">Recall ${recallPct}%</span>`}</div>
      </div>
    </div>
    ${readyLine?`<div class="fc-sub plan-ready" id="planReady">${e(readyLine)}</div>`:''}
    <div class="chips plan-chips">${[10,20,40].map(m=>`<button class="chip plan-chip" data-plan="${m}" data-action="startPlan">
      <svg class="mini-ring" viewBox="0 0 24 24" aria-hidden="true"><circle class="mr-track" cx="12" cy="12" r="9"/>${arc('mr-arc',12,12,9,m/40)}</svg>
      <b>${m}</b><span>min</span></button>`).join('')}</div>
    <div class="exam-tile${daysLeft!=null&&daysLeft>0?' set':S.examDate?'':' blank'}">
      <span class="exam-ico" aria-hidden="true">${icon('calendar')}</span>
      <div class="exam-main">
        <label for="examDate">Exam date</label>
        <div class="exam-ctl"><input type="date" id="examDate" value="${S.examDate||''}" data-action="setExamDate">
          ${S.examDate?`<button class="exam-x" id="examClear" data-action="clearExamDate" aria-label="Clear the exam date" title="Clear">${icon('x')}</button>`:''}</div>
        <span class="exam-left" id="examLeft">${e(examLeftText())}</span>
        ${daysLeft>0?'<small>Reviews are scheduled by exam eve. In the last 14 days, review starts with the due cards most at risk.</small>':''}
      </div>
      ${daysLeft!=null&&daysLeft>0?`<div class="exam-count" aria-hidden="true"><b id="examDays">${daysLeft}</b><span>${daysLeft===1?'day':'days'}</span></div>`:''}
    </div>
  </div>`;

  const runCard=_runsShown.length?`<div class="feed-card run-card" id="runCard" role="group" aria-label="Topic runs">
    <div class="fc-top"><span class="fc-badge">${icon('layers')} Topic runs</span></div>
    <div class="fc-title">Same topic, back to back</div>
    <div class="fc-sub">Three to five questions about one thing, from what you most need.</div>
    <div class="run-list">${_runsShown.map((r,i)=>{
      const words=r.shared.slice(0,3).join(' · ');
      return `<button class="run-btn" data-run="${i}" data-ch="${e(r.ch)}" style="--ch:${CH_COLORS[r.ch]||'var(--teal)'}" data-action="startRun">
        <span class="run-ico" aria-hidden="true">${icon(CH_ICONS[r.ch]||'layers')}</span>
        <span class="run-t"><b>${e(CH_SHORT[r.ch]||r.ch)}</b>${words?`<span class="run-w"> — ${e(words)}</span>`:''}</span>
        <span class="run-side"><span class="run-pips" aria-hidden="true">${'<i></i>'.repeat(r.ids.length)}</span><span class="run-n">${r.ids.length} questions</span></span>
      </button>`;}).join('')}</div>
  </div>`:'';


  const missCard=S.missed.size>0?`<button class="feed-card miss-card" data-action="retryMissed">
    <div class="fc-top"><span class="fc-badge red">Weak spots</span></div>
    <div class="fc-title">${S.missed.size} to reclaim</div>
    <div class="fc-sub">Questions you have missed at least once</div>
    <div class="fc-cta">Drill them ${icon('arrow-right','icon-sm')}</div>
  </button>`:'';

  /* The fellow's own marks: the questions flagged to come back to, and the ones written on (src/core/flagset.js). */
  /* The second card opens "Your flags and notes", which lists the flagged questions too, so it counts what that list will hold,
     in the list's words. It is there only when something is written: flags alone have the card above it. */
  const flagN=flaggedQs().length, annoN=FlagSet.annotated(NOTES,INK,QBYID).length?FlagSet.annotated(NOTES,INK,QBYID,S.flagged).length:0;
  const flagCard=flagN>0?`<div class="feed-card flag-card" id="flagCard" role="group" aria-label="Flagged questions">
    <div class="fc-top"><span class="fc-badge amber">${icon('flag')} Flagged</span></div>
    <div class="fc-title" id="flagCount">${e(FlagSet.phrase(flagN))}</div>
    <div class="fc-sub">The ones you marked to come back to. A flag stays until you take it off.</div>
    <button class="flag-go" id="flagGo" type="button" data-action="startFlagged">${icon('play')}<span>Go through them</span></button>
    <button class="flag-quiet${_flagArm?' arm':''}" id="flagClear" type="button" data-action="clearFlags">${_flagArm?'Tap again to clear all '+flagN:'Clear all flags'}</button>
  </div>`:'';
  const annoCard=annoN>0?`<button class="feed-card anno-card" id="annoCard" type="button" data-action="goAnnotations">
    <div class="fc-top"><span class="fc-badge amber">${icon('pencil')} Annotated</span></div>
    <div class="fc-title">${annoN} question${annoN===1?'':'s'} flagged or written on</div>
    <div class="fc-sub">Your flags, sticky notes and pencil marks. Find one by what you wrote.</div>
    <div class="fc-cta">Open them ${icon('arrow-right','icon-sm')}</div>
  </button>`:'';

  const chCards=CHAPTERS.map(ch=>{
    const cnt=POOL.filter(q=>q.ch===ch).length;
    const fig=POOL.filter(q=>q.ch===ch&&q.img).length;
    const f=firsts[ch], st=S.chStats[ch], pct=x=>Math.round(x.correct/x.total*100);
    const m=masteryFor(ch);
    const col=CH_COLORS[ch]||'var(--chapter-default)';
    return `<button class="ch-tile" data-action="startChapter" data-ch="${e(ch)}"
        style="--accent:${col};--ch-ink:${chInk(col)}">
      <span class="ct-ico">${chIcon(ch)}</span>
      <span class="ct-name">${e(ch)}</span>
      <span class="ct-meta">${cnt} Q${fig?` · ${fig} figures`:''}</span>
      <span class="ct-bar"><i style="width:0" data-w="${Math.round(m*100)}"></i></span>
      <span class="ct-foot">${f?`at first try<b>${pct(f)}%</b>`:st&&st.total>0?`of all answers<b>${pct(st)}%</b>`:m>0?`remembered<b>${Math.round(m*100)}%</b>`:'not started<b>–</b>'}</span>
    </button>`;
  }).join('');

  return `<div class="home-wrap anim-fade study-wrap">
    <div class="study-head">
      <button class="study-back" type="button" data-action="goHome">${icon('arrow-left','icon-sm')} ${kit.back||'Home'}</button>
    </div>

    <header class="page-head"><h1 class="page-title">Chapters</h1>
      <p class="page-sub">${TOTAL_Q} questions in ${CHAPTERS.length} chapters. Review what is due, take a chapter, or shuffle them all.</p></header>

    <div class="story-rail">${stories}</div>

    <div class="feed">
      ${reviewCard}
      ${planCard}
      ${heldHtml(kit.held,kit)}
      ${runCard}
      ${missCard}
      ${flagCard}
      ${annoCard}
      <button class="feed-card all-card" data-action="startAll">
        <div class="fc-top"><span class="fc-badge">Full bank</span></div>
        <div class="fc-title">Shuffle all ${POOL.length}</div>
        <div class="fc-sub">Every chapter, random order</div>
        <div class="fc-cta">Start ${icon('arrow-right','icon-sm')}</div>
      </button>
    </div>

    <div class="section-label">Chapters</div>
    <div class="ch-tiles">${chCards}</div>
  </div>`;
}

/* The screen's own state: the topic runs, worked out once for each bank, missed count and due count. */
function runsState(){ return { key:'', runs:[], shown:[] }; }
function runsNow(st,env){
  const dueIds=new Set(env.due().map(q=>q.id));
  const POOL=env.pool(), S=env.state();
  const key=POOL.map(q=>q.id).join(',')+'|'+[...S.missed].sort().join(',')+'|'+[...dueIds].sort().join(',');
  if(key!==st.key){
    st.key=key;
    try{ st.runs=env.topicRun().runs({pool:POOL.filter(q=>!q.bad),missed:S.missed,due:dueIds,size:4,max:3}); }
    catch(_){ st.runs=[]; }   // a card that cannot be worked out is no card, not a broken screen
  }
  return st.runs;
}
function build(env){
  env.runs().shown=env.runsNow();
  return screenHtml(env.state(),env.chapters(),env.colors(),env.kit());
}

/* The wiring, as the page wrote it. */
function go(env){
  const S=env.state();
  if(env.observe(env.today())?.created) env.save();
  S.screen='study'; env.render(); env.top();
}
function plan(minutes,env){
  const byId=env.byId();
  const qs=env.plan(minutes).items.map(it=>byId[it.id]).filter(q=>q&&!q.bad);
  if(!qs.length){env.toast('Nothing to plan: there are no questions to draw from.');return;}
  env.quiz(null,'due',qs);
}
function run(i,env){
  const r=env.study().runs[i]; if(!r) return;
  const byId=env.byId();
  const qs=r.ids.map(id=>byId[id]).filter(q=>q&&!q.bad);
  if(qs.length<2){env.toast('That run is no longer available.');return;}
  env.quiz(null,'due',qs);
}
function examDate(v,env){
  const S=env.state();
  if(v===''||v==null) S.examDate=null;
  else if(env.validDate(v)) S.examDate=v;
  else return;
  env.save(); env.render();
}
function clearFlags(doc,env){
  const S=env.state(), st=env.study();
  if(!env.flagged().length) return;
  if(!st.arm){
    st.arm=true; st.armAt=Date.now();
    setTimeout(()=>{
      if(!st.arm) return;
      st.arm=false;
      if(S.screen==='study'){ const had=!!doc.activeElement&&doc.activeElement.id==='flagClear'; env.render(); if(had) env.focus('#flagClear'); }
    },5000);
    if(S.screen==='study'){ env.render(); env.focus('#flagClear'); }
    return;
  }
  if(Date.now()-st.armAt<env.dwell()) return;
  /* The flags the Flagged card counts, and no others: one on a question the bank has lost or quarantined is kept, as flagset.js says. */
  st.arm=false; for(const q of env.flagged()) S.flagged.delete(q.id); env.save(); env.render();
  const live=doc.getElementById('srLive'); if(live){ live.textContent=''; live.textContent='All flags cleared.'; }
}

root.StudyScreen = { screenHtml, heldView, heldHtml, arc, examLeftText: examLeft, runsState, runsNow, build, go, plan, run, examDate, clearFlags };
})(typeof window !== 'undefined' ? window : this);
