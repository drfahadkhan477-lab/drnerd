/* ═════════════════════════════════════════════
   quiz.js — the question screen: the question, its options, the reveal after answering, how sure the reader
   was and why a miss was missed, the review ratings, and the way on.

   It was buildQuiz(), cfRowHtml() and missRowHtml() in app/systole.html (docs/ROADMAP.md, E1 step 3). They
   are here as functions of what they are given, so what the screen says can be held without a page:

     screenHtml(S, LOG, kit)              the screen's markup, as a string
     cfRowHtml(S, kit)                    "How sure?" before answering, or nothing once answered
     missRowHtml(S, LOG, kit, wasCorrect) "Why did you miss it?" after a miss, or nothing after a right answer
     figLabel(q, i, n)                    what the i-th of a question's n figures is called
     figsWaiting(q)                      the places, from 0, of its figures that belong to the commentary (q.figafter, which
                                          scripts/figure-timing.js works out as the app is built)
     figsHeld(q, S)                      those of them not to be seen yet: all until it is answered on the quiz screen
     figuresHtml(q, src, at, kit)         the question's figures as cards, or nothing for a question without one:
                                          src its pictures' addresses, at {zoomed, num} the one enlarged and the
                                          number the reader sees, kit {e, icon}

       S           the page's state. Read, never changed: questions, qIdx, selected, answered, answers, mode,
                   flagged, srs, resumed, quizCorrect, quizTotal
       LOG         the answers given, newest last, for why the question on screen was last missed. Read only
       kit         what the screen uses of the page, under the page's names:
                     BANK                        the bank's name, for what is said of its commentary
                     RATINGS                     the four review ratings: key, label, grade, colour
                     Calib                       src/core/calib.js, for the confidence bands and miss reasons
                     commentary                  the commentary's plain text as HTML, its tables as tables (TextKit)
                     hasPeers, hasMarkup         whether a question has peer statistics, and marks of the reader's
                     fmtInterval, fsrsPreview    when a card would come back after each rating
                     chIcon, e, icon             the page's helpers
                     window                      for how wide the screen is (a phone is told to tap)

   The parameters carry the names the page uses for the same things, so the bodies below moved as they
   stood. tests/verify-quiz-pure.js holds what follows, and the page's line that hands these over.

   WHAT THE SCREEN SAYS, each a thing a reader acts on:

     1. Where the reader is: not on this screen. The card that said it over the question (the chapter, "k of
        n", start over, a progress line) became the master Apex Brain (the owner's choice, November 2026): the
        Apex button wears the session's brain and its place, and Apex's panel begins with the session
        (src/ui/sessionbrain.js, and the page's syncApexBrain() and apexSessionHtml()).
     2. The question, its options, and whether it is flagged or written on. Its chapter is said by name and icon, never
        by hue: Coronary's red, Pulmonary's green and Pericardial's amber read as a verdict on a question not yet answered
        (DESIGN.md, the Signal Rule). The card's edge is the app's accent, as a mock block's is.
     3. Before answering: how sure the reader is, and the keys or a tap to answer.
     4. After answering: which option was right and which was chosen, the commentary, peer statistics where
        the bank has them, and why a miss was missed.
     5. In a review session, before rating: the four ratings, each with when the card would come back, held at the
        foot of the screen however long the question and its commentary are (figures.css, .rate-prompt).
        Otherwise: home, back, flag, and next (or skip).

   The buttons name actions, not inline handlers (docs/ROADMAP.md, E2), which the page's ACTIONS table calls
   (src/core/actions.js): toggleFlag, prevQ, nextQ (Next and Skip), goHome and askApexWhy with nothing;
   setConfidence with the chip's band (data-cf) and rateReview with the button's grade (data-grade), each read
   as a number, as the handlers were given; setMissReason with the chip's reason (data-why); and
   quizStartOver, which is the page's restartQuiz(). An option is answered by the page's listener on [data-idx].

   ANSWERING AND MOVING (docs/ROADMAP.md, E1). What an option, Next, Back and the session's Go do came here, as the page
   wrote it; the page keeps selectOpt(), nextQ(), prevQ() and goToQ() as one line each, and every caller (the keys, the
   voice session, the session at the head of Apex's panel, the actions table) still calls those names. The other
   handlers stay the page's for now.
     select(doc, idx, env)  once per question, an option within the question's: counted, logged, its first card seeded,
                            kept with the confidence chosen before, saved and drawn; then said, the keyboard on the
                            verdict, the blip beside it and the haptic, each of which may fail without stopping it.
                            A miss dealt again (src/core/weaklist.js) is answered but not counted, logged or carded; a
                            miss has its reason suggested on its first answer's row where the answer says it; and a
                            first miss in a deck that retries is dealt once more at the end
     next(env)              on the quiz: at its top; the next question, or at the last, the deck finished (counted as
                            studied if anything was answered and it was not a mock review), the resume cleared, and the
                            results or the mock report shown, with the session summarised for Apex
     prev(env)              the question before, if there is one
     goTo(i, env)           straight to question i of the session, if it is one and not the one on screen
   Moving to a question draws it fresh, quiets the live region, puts the keyboard on the card, marks when it was shown
   and keeps the place. env is what they use of the page, each asked when it is used: env.state() the page's S, written
   in place; weak() WeakList; log() and saveLog() its LOG and saveLogSoon(); record(), seed(), recordResume(), saveResume() and clearResume() its recordAnswer(), seedFirstCard() and the
   resume's; announce(), blip() and haptic() its announceResult(), feedbackBlip() and hapticAnswer(); restore(), quiet()
   and mark() its restoreQuizState(), clearAnnounce() and markShown(); studied() logStudyCompletion(); summarise()
   summariseSession(); save(), render(), top() and focus(sel) the page's.

   STARTING (docs/ROADMAP.md, E1, part 4c). Starting a quiz came here too, as the page wrote it; the page keeps
   startQuiz(ch, mode, deck) as one line, over QUIZ_START_ENV, and every caller still calls that name.
     start(ch, mode, deck, env)  the deck picked (src/core/quizdeck.js); an empty one says why and nothing else happens.
                                 A deck saved for resuming comes back where it was left: the state set to that question,
                                 its answer restored, drawn, at the top, marked shown, and the live region told "Resumed
                                 at question i of n", or at retry i of n. Otherwise the deck is shuffled where QuizDeck says so, the state set
                                 to its first question, kept for resuming, drawn, at the top, the live region quieted and
                                 the question marked shown. Each call in the order the page made it, none deferred
   env.state() is the page's S; deckEnv() QUIZ_DECK_ENV and QuizDeck() the module; toast(m), render() and top() the
   page's toast(), render() and toTop(); restoreDeck(qs, key), resumeKey(ch, mode), shuf(qs), saveResume(),
   clearAnnounce() and markShown() the page's of those names; restoreQuizState() hands the page's function of that
   name where it is one, and null where it is not; doc() the document.

   MARKING THE QUESTION (docs/ROADMAP.md, E1). How sure, why missed and the flag came here too, as the page wrote them;
   the page keeps setConfidence(), setMissReason(), toggleFlag() and paintFlag() as one line each, over QUIZ_MARK_ENV.
   Each paints its own controls in place rather than drawing the screen again: a redraw replays the card's entrance,
   closes a sticky note being typed into and drops the keyboard's place.
     confidence(doc, n, env)   before answering, band n chosen for this question, or taken back if it was the one
                               chosen; the chips (.cf-chip) marked and pressed to match
     missReason(doc, k, env)   reason k set on this question's newest answer in the log as the reader's own (wa: 0), or
                               taken back; the chips
                               (.miss-chip) marked to match, and the log saved soon (a failure there is let go). With no
                               answer of this question in the log, nothing
     flag(doc, env)            on the quiz, the question flagged or not, saved, painted (by the page's paintFlag()), and
                               a screen reader told how many are flagged now
     paintFlag(doc, on, env)   the flag button (#qFlag) pressed or not, and the badge (#qFlagBadge) shown or hidden
   env.log() is the page's LOG; saveLog() its saveLogSoon(); weak() WeakList; flags() FlagSet; flagged() flaggedQs(); paintFlag(on) the
   page's paintFlag(), by name; state() and save() as above.

   RATING (docs/ROADMAP.md, E1). What a rating button does came here too, as the page wrote it; the page keeps
   rateReview() as one line, over QUIZ_RATE_ENV, and the voice session still calls it.
     rate(grade, env)   once a question is answered, and once per answer: today's review queue noted and this question
                        credited to it if it was due; the rating logged (2 and above as right); the card scheduled by
                        FSRS from the rating; the answer marked rated; the rating and the streak counted; saved; and the
                        next question, by the page's nextQ()
   env.observe(d) is observeReviewQueue(); today() todayISO(); progress() ProgressData; logReview(), preview(),
   logRated() and streak() the page's logReview(), fsrsPreview(), logRated() and bumpStreak(); next() nextQ(), by name.

   THE FIGURE ZOOM AND THE KEYS (docs/ROADMAP.md, E1). They came here too, as the page wrote them; the page keeps
   toggleZoom() as one line, and installs the keys where it always added its listener, over QUIZ_KEYS_ENV.
     zoom(doc, i, env)        figure i enlarged in place, or shrunk if it was the one enlarged; every figure card set
                              to match, and the enlarged one brought to the middle of the screen
     installKeys(doc, env)    one keydown listener on doc: nothing from a text field, the Apex conversation or its
                              session, or while the figure viewer or a related question is open; on the mock block, the
                              block's own keys (by the page's mockKey()); on the quiz, F flags (once, however long it is
                              held), and A to E choose before answering, or with Shift rule an option out (env.strike(ev, i), src/app/strikeout.js);
                              afterwards Space and Enter move on, but not on
                              a focused control, which keeps its own, nor while a review's answer waits for its
                              rating, which 1 to 4 give it (Again, Hard, Good, Easy; 1 alone for a miss answered
                              Certain); the arrows move either way
   env.viewer() is the page's figPs; mockKey(ev), flag(), next(), prev() and select(i) are the page's mockKey(),
   toggleFlag(), nextQ(), prevQ() and selectOpt(), and rate(g) its rateReview(), by name, the same handlers a tap calls.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function cfRow(S,kit){
  const {Calib,e}=kit;
  if(S.answered) return "";
  const a=S.answers[S.qIdx];
  const chips=Calib.BANDS.map(function(b){
    const on = a && a.cf===b.id;
    return '<button class="cf-chip'+(on?" on":"")+'" type="button" data-cf="'+b.id+'"'
      + ' aria-pressed="'+(on?"true":"false")+'" data-action="setConfidence">'
      + e(b.label) + '</button>';
  }).join("");
  return '<div class="cf-row" role="group" aria-label="How sure are you, before answering?">'
    + '<span class="cf-lab">How sure?</span>' + chips + '</div>';
}

function missRow(S,LOG,kit,wasCorrect){
  const {Calib,e,icon}=kit;
  if(wasCorrect) return "";
  const q=S.questions[S.qIdx];
  let why=null, suggested=false;
  if(q) for(let i=LOG.length-1;i>=0;i--){ if(LOG[i].q===q.id){ why=LOG[i].why; suggested=!!why&&LOG[i].wa===1; break; } }
  const chips=Calib.REASONS.map(function(r){
    const on = why===r.id;
    return '<button class="miss-chip'+(on?" on":"")+'" type="button" data-why="'+r.id+'"'
      + ' aria-pressed="'+(on?"true":"false")+'" data-action="setMissReason">'
      + e(r.label) + '</button>';
  }).join("");
  return '<div class="miss-row" role="group" aria-label="Why did you miss it?">'
    + '<span class="miss-lab">Why did you miss it?'
    + (suggested ? ' <span class="miss-suggestion">Suggested from how you answered. Tap to confirm or choose another.</span>' : '') + '</span>' + chips
    + '<button class="miss-ask" type="button" data-action="askApexWhy">' + icon('zap','icon-sm') + ' Ask Apex why</button></div>';
}

/* The question at i was dealt earlier in this deck: a miss dealt again (src/core/weaklist.js, rule 1). The same test as
   WeakList.isRetry, written here so the screen is drawn from S alone. */
function isRetry(questions,i){
  const q=questions[i]; if(!q) return false;
  for(let k=0;k<i;k++) if(questions[k]&&questions[k].id===q.id) return true;
  return false;
}
/* The answer on screen is a review's miss answered Certain, on its first showing (WeakList.certainMiss): its one rating
   is Again, and it is dealt again before the review ends. Read from S alone, as isRetry is. */
function certainMissHere(S){
  const q=S.questions[S.qIdx], a=S.answers[S.qIdx];
  return !!q&&!!a&&S.mode==='due'&&a.selected!=null&&a.selected!==q.ci&&a.cf===3&&!isRetry(S.questions,S.qIdx);
}

/* A review's answer on screen that is still to be rated. A retry is not rated again: the first answer was, and it moves on
   like a practice question. */
function awaitsRating(S){
  const a=S.answers&&S.answers[S.qIdx];
  return !!S.answered&&S.mode==='due'&&!(a&&a.rated)&&!isRetry(S.questions,S.qIdx);
}

/* What the quiz is, in the words the results screen's heading uses (roadmap D1): the chapter when it has one, else the
   kind of session. The question screen itself has no heading: it opens on the question (the owner's choice, November
   2026, kept in December). */
function sessionName(S){
  if(S.chapter) return S.chapter;
  return ({due:'Review session',missed:'Missed questions',flagged:'Flagged questions',certain:'Certain, and wrong',pick:'Picked questions'})[S.mode]||'All chapters';
}
/* The questions this session missed, in the order it asked them, each once: by its first answer, which is the one scored,
   so a miss put right when it came back is still one. A question left unanswered is not. Read from S alone. */
function sessionMisses(S){
  const qs=S.questions||[], as=S.answers||{};
  return qs.filter((q,i)=>{ const a=as[i]; return !!q&&!!a&&a.selected!=null&&a.selected!==q.ci&&!isRetry(qs,i); });
}
/* How this session went, chapter by chapter, in the order it met them: [{ ch, correct, total }], each question once, by its
   first answer. A question left unanswered is in none. Read from S alone. */
function sessionChapters(S){
  const qs=S.questions||[], as=S.answers||{}, by=new Map();
  qs.forEach((q,i)=>{ const a=as[i]; if(!q||!a||a.selected==null||isRetry(qs,i)) return;
    const c=by.get(q.ch)||{ch:q.ch,correct:0,total:0}; c.total++; if(a.selected===q.ci) c.correct++; by.set(q.ch,c); });
  return [...by.values()];
}
/* The heart a question is about, in Echo Studio: by its topic tags, or else its chapter's hearts, said to be the chapter's
   (src/core/echostudy.js, which never reads the question's text). Nothing where neither names one. */
function heartLink(q,e,icon){
  const at=root.EchoStudy&&root.EchoStudy.forQuestion(q); if(!at) return '';
  const words=at.chapter?'This chapter\u2019s hearts in Echo Studio':at.hearts.length>1?'See these hearts in Echo Studio':'See this heart in Echo Studio';
  return `<button class="btn exp-heart" type="button" data-action="openHeart">${icon('echo','icon-sm')}<span>${words}${at.chapter?'':`<i>${e(at.names.join(' · '))}</i>`}</span>${icon('arrow-right','icon-sm')}</button>`;
}
function screenHtml(S, LOG, kit){
  const {BANK,RATINGS,IMGS,commentary,hasPeers,hasMarkup,fmtInterval,fsrsPreview,chIcon,e,icon,window}=kit;
  /* The two rows, under the names the body below calls them by. */
  const cfRowHtml=()=>cfRow(S,kit), missRowHtml=wasCorrect=>missRow(S,LOG,kit,wasCorrect);
  const {questions,qIdx,selected,answered}=S;
  const canGoBack=qIdx>0;
  if(!questions.length)return '<div style="padding:60px;text-align:center;color:var(--muted)">No questions found.</div>';
  const q=questions[qIdx];
  const figHtml='<div class="fig-zone"></div>';
  /* render() fills the zone after the layout is decided; whether there will be figures is buildFigures' own test. The
     commentary's own are not beside the question at all, before or after: they are under the commentary, once it shows. */
  const late=figsWaiting(q).length, all=q.img&&IMGS[q.id]?IMGS[q.id].length:0, hasFigs=all>late;

  /* An option ruled out before answering, struck through and said to be (src/app/strikeout.js). */
  const SO=root.StrikeOut, struck=i=>!!SO&&SO.has(S,i);
  const opts=q.o.map((o,i)=>{
    let cls='opt'+(q.imgopt?' img-opt':'')+(struck(i)?' struck':'');
    let pctEl='';
    if(answered){
      if(i===q.ci)cls+=' correct';
      else if(i===selected)cls+=' wrong';
      const col=i===q.ci?'var(--green-ink)':(i===selected?'var(--red-ink)':'var(--muted)');
      if(typeof o.p==='number') pctEl=`<span class="opt-pct" style="color:${col}">${o.p}%</span>`;
    }
    const verdict=answered && (i===q.ci || i===selected)
      ? `<span class="opt-verdict">${i===q.ci?(i===selected?'Correct · Your answer':struck(i)?'Correct · You had ruled this out':'Correct'):'Your answer'}</span>` : '';
    return `<button class="${cls}" ${answered?'disabled':''} data-idx="${i}" type="button"
      aria-pressed="${answered&&i===selected}" style="--acc:var(--teal)">
      <span class="opt-letter">${e(o.l)}</span>${SO?SO.out(S,i):''}
      <span class="opt-copy"><span class="opt-text">${e(o.t)}</span>${verdict}</span>${pctEl}</button>`;
  }).join('');

  const reviewing = awaitsRating(S);
  /* The flag is a toggle: its name stays "Flag" and aria-pressed says whether it is on, as the mock block's does. */
  const flagOn=S.flagged.has(q.id);
  const flagBtn=`<button class="btn btn-flag${flagOn?' on':''}" id="qFlag" type="button" data-action="toggleFlag" aria-pressed="${flagOn}"
    title="Flag this question to come back to it (F)">${icon('flag','icon-sm')}<span class="btn-flag-l">Flag</span></button>`;
  const certainMiss = reviewing && certainMissHere(S);
  /* A review session's action row is empty until the card is rated, and rating moves on: the Flag button is in the prompt,
     where "right, but I do not trust it" is felt. The prompt is the screen's own child, after the columns, and sticks to the
     foot of the window: in the reveal it was under a figure's question and off the screen, and a sticky part stays only as
     long as the box it is in. */
  const rateRow = reviewing ? `<div class="rate-prompt">
      <div class="rate-head"><div class="rate-q" id="rateQ">${certainMiss?'Certain, and wrong: this is rated Again, and comes back before this review ends.'
        :'How well did you know this — before you saw the options?'}</div>
        <div class="rate-flag">${flagBtn}</div></div>
      <div class="rate-row" role="group" aria-labelledby="rateQ">${RATINGS.filter(r=>!certainMiss||r[2]===1).map(([key,label,grade,col])=>
        `<button class="rate-btn" style="--rc:${col}" data-action="rateReview" data-grade="${grade}">
           <span class="rate-label">${label}</span>
           <span class="rate-sched">${fmtInterval(fsrsPreview(S.srs[q.id],grade,q.id).ivl)}</span>
         </button>`).join('')}</div>
    </div>` : '';

  let revealHtml='';
  if(answered){
    const ok=selected===q.ci;
    const corr=q.o[q.ci];
    const short=corr.t.length>58?e(corr.t.slice(0,58))+'…':e(corr.t);
    const distRows=q.o.map((o,i)=>{
      let rowCls='dist-row';
      if(i===q.ci)rowCls+=' correct-row'; else if(i===selected)rowCls+=' wrong-row';
      return `<div class="${rowCls}"><span class="dist-letter">${e(o.l)}</span>
        <div class="dist-bar-wrap"><div class="dist-bar" style="clip-path:inset(0 ${(100 - Math.max(o.p, 0.6)).toFixed(2)}% 0 0 round 5px)"></div></div>
        <span class="dist-pct">${o.p}%</span></div>`;
    }).join('');
    revealHtml=`<div class="reveal-card">
      <div class="reveal-header ${ok?'ok':'bad'}" tabindex="-1">
        <span class="reveal-icon">${ok?icon("check-circle"):icon("x-circle")}</span>
        <div><div class="reveal-verdict">${ok?'Correct!':'Incorrect — Answer: '+e(corr.l)}</div>
          <div class="reveal-sub">${ok?(typeof corr.p==='number'?corr.p+'% of candidates answered correctly':''):'Correct: '+short}</div></div>
      </div>
      <div class="reveal-body">
        <div class="exp-text">${commentary(q.ex)}</div>
        ${q.tr?`<div class="exp-trunc">${icon("alert","icon-sm")} The ${e(BANK.name)} text export truncated this commentary. Open the item in ${e(BANK.name)} for the complete discussion.</div>`:''}
        ${q.src?`<div class="exp-trunc" style="color:var(--green-ink);font-style:normal">${icon('check','icon-sm')} Question, answer key, peer statistics and full commentary verified against the ${e(BANK.name)} source export.</div>`:''}
        ${heartLink(q,e,icon)}${root.Murmur?root.Murmur.linkHtml(q,e,icon):''}${hasPeers(q)?`<div class="dist-title">Answer Distribution</div>${distRows}`:''}${missRowHtml(ok)}
      </div></div>${all&&late?'<div class="fig-after"></div>':''}`;
  }

  const isMobile=window.innerWidth<768;
  const letters=q.o.map(o=>`<kbd>${e(o.l)}</kbd>`).join('');
  const kbHint=!answered
    ?`<div class="kb-hint kbd-row${isMobile?'':' kb-keys'}">${isMobile?`Tap to answer${SO&&SO.hint(S)?' · hold an option to rule it out':''}`:`Press ${letters} to answer · <kbd>Shift</kbd> and a letter to rule it out · <kbd>←</kbd> <kbd>→</kbd> to move · <kbd>F</kbd> to flag`}</div>${!isMobile&&SO&&SO.hint(S)?'<div class="kb-hint kb-touch">Hold an option to rule it out</div>':''}`
    :reviewing?`<div class="kb-hint${isMobile?'':' kb-keys'}">${isMobile?'Rate it to continue':`Rate it to continue: ${certainMiss?'<kbd>1</kbd> for Again':'<kbd>1</kbd> Again to <kbd>4</kbd> Easy'} · <kbd>F</kbd> to flag`}</div>`   /* no Next until it is rated */
    :`<div class="kb-hint${isMobile?'':' kb-keys'}">${isMobile?'Tap Next to continue':'Press <kbd>Enter</kbd> or <kbd>Space</kbd> for next · <kbd>F</kbd> to flag'}</div>`;

  const prevBtn=canGoBack?`<button class="btn btn-prev" data-action="prevQ" type="button" aria-label="Previous question">${icon('arrow-left','icon-sm')}</button>`:'';
  const actions = reviewing ? '' : answered
    ?`<button class="btn btn-home" data-action="goHome" type="button" aria-label="Home">${icon('home')}</button>${prevBtn}${flagBtn}
      <button class="btn btn-next anim-pop" data-action="nextQ" type="button">${qIdx<questions.length-1?'Next Question':'View Results'} ${icon('arrow-right','icon-sm')}</button>`
    :`<button class="btn btn-home" data-action="goHome" type="button" aria-label="Home">${icon('home')}</button>${prevBtn}${flagBtn}
      <button class="btn btn-skip" data-action="nextQ" type="button">Skip ${icon('arrow-right','icon-sm')}</button>`;

  return `<div class="quiz-wrap">
    <div class="reading-columns"><div class="reading-question">${hasFigs?`<div class="reading-figs">${figHtml}</div>`:figHtml}<div class="reading-text">
    <div class="q-card anim-pop" tabindex="-1" aria-labelledby="qTag">
      <div class="q-tag" id="qTag">${chIcon(q.ch)}Question ${e(q.n)} · ${e(q.ch)}
        ${isRetry(questions,qIdx)?`<span class="src-badge retry-badge">${icon('repeat','icon-sm')} again: missed earlier in this session, and only the first answer counts</span>`:''}
        <span class="src-badge flag-badge" id="qFlagBadge"${flagOn?'':' hidden'}>${icon('flag','icon-sm')} flagged</span>
        ${typeof hasMarkup==='function'&&hasMarkup(q.id)?`<span class="src-badge" style="color:var(--amber-ink);background:var(--amber-bg);border-color:var(--amber-b)">${icon('pencil','icon-sm')} annotated</span>`:''}</div>
      ${e(q.s)}
      ${q.imgopt?'<div class="q-imgnote">Answer options refer to the labelled panels in the figure.</div>':''}
      ${q.flag?`<div class="notice"><span>${icon("alert")}</span><span>${e(q.flag)}</span></div>`:''}
    </div>
    ${cfRowHtml()}
    <div class="opts">${opts}</div>
    ${kbHint}</div></div>
    <div class="reading-explanation">${revealHtml}</div></div>
    ${rateRow}
    <div class="actions">${actions}</div>
  </div>`;
}

/* ── the question's figures ──
   They were the page's figLabel() and buildFigures(), which keep their names as one line each; the page still
   fills the figure zone with them after the layout is decided, and toggleZoom() still turns a card in place. */
function figLabel(q,i,n){
  const own=n-q.o.length;                                  // figures that come before one for each option
  if(q.imgopt && own>=0 && i>=own) return q.o[i-own].t;    // "ECG A", "PV loop B" …
  return n>1 ? 'Figure '+(i+1) : 'Figure';
}
function figsWaiting(q){ return q&&Array.isArray(q.figafter)?q.figafter:[]; }
/* A mock block never answers, and Apex can be asked about a question that is not the one on screen: held there too. */
function figsHeld(q,S){
  const l=figsWaiting(q);
  return l.length&&S.screen==='quiz'&&S.answered&&S.questions[S.qIdx]===q ? [] : l;
}
/* at.after draws the commentary's figures; without it, the question's. Each keeps its place in the whole list, which its
   name, its ink and the viewer go by, so "Figure 2" is the commentary's Figure 2 wherever it is drawn. */
function figuresHtml(q,src,at,kit){
  const {e,icon}=kit;
  if(!q.img||!src||!src.length) return '';
  const n=src.length, late=figsWaiting(q);
  return src.map((u,i)=>{
    if(late.includes(i)!==!!at.after) return '';
    const on=at.zoomed===i;
    /* The full-screen button sits beside the card, not in it: the card is itself a button, and a control
       inside a control is one a screen reader cannot reach (axe: nested-interactive). */
    return `<div class="fig-slot"><div class="fig-card${on?' zoomed':''}" data-fig="${i}" role="button" tabindex="0"
        aria-label="${e(figLabel(q,i,n))} — tap to ${on?'shrink':'enlarge'}">
      <img class="fig-img" src="${u}" alt="${e(figLabel(q,i,n))} for question ${e(at.num)}"
        decoding="async" loading="eager"
        style="transform:${on?'scale(1.8) translateY(10%)':'scale(1)'};transform-origin:center top">
      <div class="fig-label"><span>${icon('image','icon-sm')} ${e(figLabel(q,i,n))}</span>
        <span class="fig-zoom-hint">${on?'Tap to shrink':'Tap to enlarge'}</span></div>
    </div>
      <button class="fig-full" type="button" aria-label="Open ${e(figLabel(q,i,n))} full screen"
        data-action="openQuestionFigures" data-qid="${e(q.id)}" data-i="${i}">${icon('expand','icon-sm')}</button>
    </div>`;
  }).join('');
}

/* Answering and moving, as the page wrote them. */
function select(doc,idx,env){
  const S=env.state();
  if(S.answered)return;
  const q=S.questions[S.qIdx];
  if(!(idx>=0&&idx<q.o.length))return;                 // guard: key beyond option count
  const ok=idx===q.ci;
  const cf=(S.answers[S.qIdx]&&S.answers[S.qIdx].cf!=null)?S.answers[S.qIdx].cf:null;
  const W=env.weak(), retry=W.isRetry(S.questions,S.qIdx);
  /* Only the first answer counts (src/core/weaklist.js, rule 1): a miss dealt again is not scored, logged or carded. */
  if(!retry){
    S.quizTotal++; if(ok)S.quizCorrect++;
    env.record(q,ok,S.mode,{pick:idx});
    env.seed(q,ok,cf,S.mode);
  }
  /* A reason read from the answer, kept as a suggestion on the first answer's row (rule 3). */
  if(!ok) try{ if(W.suggest(env.log(),q.id,W.suggestReason({cf,retryMissed:retry}))) env.saveLog(); }catch(_){}
  /* And a first miss is dealt once more, at the end of the deck. */
  if(W.shouldRetry(S.questions,S.qIdx,S.mode,ok,cf)) S.questions.push(q);
  S.selected=idx;S.answered=true;
  S.answers[S.qIdx]={selected:idx,rated:false,cf};
  env.recordResume();env.save();env.render();
  try{ env.announce(ok,q.o[q.ci]); env.focus('.reveal-header'); }catch(_){}
  try{ env.blip(doc.querySelector('.reveal-header'),ok); }catch(_){}
  try{ env.haptic(ok); }catch(_){}
}
/* A question gone to: drawn fresh, the live region quiet, the keyboard on the card, the moment noted and the place kept. */
function arrive(env){ env.restore();env.render();env.quiet();env.focus('.q-card');env.mark();env.saveResume(); }
function next(env){
  const S=env.state();
  if(S.screen!=='quiz') return;
  env.top();
  if(S.qIdx>=S.questions.length-1){
    /* The deck is done. Clearing here rather than on the results screen means
       it is cleared exactly once, by the one path that can finish a deck. */
    const completed=S.quizTotal>0&&S.mode!=='mockreview';
    if(completed) env.studied();
    if(!env.clearResume(S.chapter,S.mode)&&completed) env.save();
    S.resumed=false;
    S.screen=S.mode==='mockreview'&&S.mockLast?'mockreport':'results';env.render();
    try{ env.summarise(); }catch(_){}}
  else{S.qIdx++;arrive(env);}
}
function prev(env){
  const S=env.state();
  if(S.qIdx<=0)return;
  env.top();
  S.qIdx--;arrive(env);
}
/* Straight to a question of the session, from the session in Apex's panel: as Next and Back move, by any distance.
   Apex stays open, and follows to the question gone to, as it does on Next. */
function goTo(i,env){
  const S=env.state();
  if(!(i>=0&&i<S.questions.length)||i===S.qIdx) return;
  env.top();
  S.qIdx=i;arrive(env);
}

/* Starting a quiz, as the page wrote it (roadmap E1, part 4c). Every call is made where the page made it, and none is put
   off to a frame or a promise: render() swaps the screen inside a view transition's callback. */
function start(ch,mode,deck,env){
  const picked=env.QuizDeck().pick(env.deckEnv(),ch,mode,deck);
  if(picked.empty){env.toast(picked.empty);return;}
  let qs=picked.qs;
  /* A deck handed in (the study plan) is asked in the order it was planned in, not shuffled below. (Only
     'all' decks are ever saved for resuming: resumeKey is null for review, so a plan has nothing to resume.) */
  const back=env.restoreDeck(qs,env.resumeKey(ch,mode));
  if(back){
    Object.assign(env.state(),{screen:'quiz',chapter:ch,questions:back.deck,qIdx:back.i,
      selected:null,answered:false,mode,zoomed:-1,
      quizCorrect:back.correct,quizTotal:back.total,answers:back.answers,resumed:true});
    /* quiznav's restoreQuizState() is what turns S.answers[qIdx] back into
       S.selected/S.answered for the question being shown. Resuming lands on a
       question the same way Previous does, so it uses the same one function
       rather than a second copy of that reasoning. The page lends it only
       where it is a function. */
    const restore=env.restoreQuizState();
    if(typeof restore==='function') restore();
    env.render();env.top();env.markShown();
    /* Written INTO the live region rather than cleared out of it — the one
       screen change in the app that has something to say. #srLive is the
       region announceResult already speaks through. */
    const live=env.doc().getElementById('srLive');
    if(live) live.textContent='Resumed at '+(back.at.retry?'retry ':'question ')+back.at.i+' of '+back.at.n;
    return;
  }
  if(env.QuizDeck().shuffles(mode,deck)) qs=env.shuf(qs);
  Object.assign(env.state(),{screen:'quiz',chapter:ch,questions:qs,qIdx:0,selected:null,
    answered:false,mode,zoomed:-1,quizCorrect:0,quizTotal:0,answers:{},resumed:false});
  /* The order is kept the moment it is dealt, so leaving from the first question comes back to it (restoreDeck). */
  env.saveResume();
  env.render();env.top();env.clearAnnounce();env.markShown();
}

/* Marking the question, as the page wrote it. */
function confidence(doc,n,env){
  const S=env.state();
  if(S.answered) return;
  const a=S.answers[S.qIdx]||(S.answers[S.qIdx]={selected:null,rated:false,cf:null});
  a.cf = (a.cf===n) ? null : n;
  doc.querySelectorAll(".cf-chip").forEach(function(el){
    const on = String(a.cf)===el.dataset.cf;
    el.classList.toggle("on", on);
    el.setAttribute("aria-pressed", on?"true":"false");
  });
}
function missReason(doc,k,env){
  const S=env.state(), LOG=env.log();
  const q=S.questions[S.qIdx]; if(!q) return;
  let hit=-1;
  for(let i=LOG.length-1;i>=0;i--){ if(LOG[i].q===q.id){ hit=i; break; } }
  if(hit<0) return;
  /* The reader's own choice, or clearing, which no suggestion replaces afterwards (src/core/weaklist.js, rule 3). */
  const row=LOG[hit];
  env.weak().choose(row, row.why===k&&row.wa!==1 ? null : k);
  const hint=typeof doc.querySelector==='function'&&doc.querySelector('.miss-suggestion');
  if(hint) hint.hidden=true;
  doc.querySelectorAll(".miss-chip").forEach(function(el){
    const on = LOG[hit].why===el.dataset.why;
    el.classList.toggle("on", on);
    el.setAttribute("aria-pressed", on?"true":"false");
  });
  try{ env.saveLog(); }catch(_){}
}
function flag(doc,env){
  const S=env.state();
  const q=S.screen==='quiz'?S.questions[S.qIdx]:null; if(!q) return;
  const FlagSet=env.flags();
  const on=FlagSet.toggle(S.flagged,q.id);
  env.save();
  env.paintFlag(on);
  const live=doc.getElementById('srLive');
  if(live){ live.textContent=''; live.textContent=FlagSet.said(on,env.flagged().length); }
}
function paintFlag(doc,on,env){
  const b=doc.getElementById('qFlag');
  if(b){ b.classList.toggle('on',on); b.setAttribute('aria-pressed',on?'true':'false'); }
  const g=doc.getElementById('qFlagBadge');
  if(g) g.hidden=!on;
}

/* Rating, as the page wrote it. */
function rate(grade,env){
  const S=env.state();
  const q=S.questions[S.qIdx]; if(!q||!S.answered) return;
  const ans=S.answers[S.qIdx]; if(ans&&ans.rated) return;   // the rate-row is gone once true; this is the second line of defence
  if(isRetry(S.questions,S.qIdx)) return;                   // the first answer was rated; its retry is not
  /* A review's miss answered Certain is Again, whatever was pressed: the voice session and the keys reach here too. */
  if(certainMissHere(S)) grade=1;
  const observed=env.observe(env.today());
  if(observed) env.progress().creditDueReview(observed.queue,q.id);
  env.logReview(q,grade,grade>=2,'review');
  S.srs[q.id]=env.preview(S.srs[q.id],grade,q.id);
  if(ans) ans.rated=true;
  env.logRated();
  env.streak();
  env.save();
  env.next();
}

/* The figure zoom and the keys, as the page wrote them. */
function zoom(doc,i,env){
  const S=env.state();
  S.zoomed = (S.zoomed===i) ? -1 : i;
  let open=null;
  doc.querySelectorAll('.fig-card').forEach(fc=>{
    const on = S.zoomed===Number(fc.dataset.fig), im=fc.querySelector('.fig-img');
    if(on) open=fc;
    fc.classList.toggle('zoomed',on);
    if(im){
      im.style.transition='transform .3s cubic-bezier(.16,1,.3,1)';
      im.style.transform = on?'scale(1.8) translateY(10%)':'scale(1)';
      im.style.cursor = on?'zoom-out':'zoom-in';
    }
    const h=fc.querySelector('.fig-zoom-hint');
    if(h)h.textContent = on?'Tap to shrink':'Tap to enlarge';
  });
  if(open&&open.scrollIntoView)open.scrollIntoView({behavior:'smooth',block:'center'});
}
function installKeys(doc,env){
  doc.addEventListener('keydown',ev=>{
    const S=env.state();
    const t=ev.target.tagName;
    if(t==='INPUT'||t==='TEXTAREA'||t==='SELECT'||ev.target.isContentEditable)return;
    // A focused conversation owns its reading keys, including Space and arrows.
    if(ev.target.closest&&ev.target.closest('#aiBody'))return;
    // So does the session at the head of Apex's panel: its arrows move the question picked (KEY_ACTIONS), not the one on screen.
    if(ev.target.closest&&ev.target.closest('#aiSession'))return;
    // Figure and related-question dialogs own their keys, not the quiz behind them.
    if(env.viewer()||doc.querySelector('.peek-open'))return;
    if(S.screen==='mock'){ env.mockKey(ev); return; }
    if(S.screen!=='quiz')return;
    if(!ev.ctrlKey&&!ev.metaKey&&!ev.altKey&&ev.key&&ev.key.toLowerCase()==='f'){ ev.preventDefault(); if(!ev.repeat) env.flag(); return; }   // a held key flags once
    if(S.answered){
      /* The ratings by number, in the order they are drawn. A miss answered Certain offers Again alone, so 1 alone. */
      if(awaitsRating(S)&&!ev.ctrlKey&&!ev.metaKey&&!ev.altKey&&/^[1-4]$/.test(ev.key)){
        ev.preventDefault();
        if(!ev.repeat&&(ev.key==='1'||!certainMissHere(S))) env.rate(Number(ev.key));
        return;
      }
      /* On a focused button, Enter and Space are that button's own (they used to move on whatever had the keyboard: Enter on Flag,
         on Home or on Previous went to the next question). On the heading the answer moved the keyboard to, they still move on. */
      const onControl=!!(ev.target&&ev.target.closest&&ev.target.closest('button,a[href],input,select,textarea,summary,[role="button"]'));
      /* Nor while a review's answer waits for its rating: they moved on and left the card unrated, so its review was never
         recorded. Space is left to the browser, which scrolls the explanation. */
      if(((ev.key===' '||ev.key==='Enter')&&!onControl&&!awaitsRating(S))||ev.key==='ArrowRight'){ev.preventDefault();env.next();}
      if(ev.key==='ArrowLeft'){ev.preventDefault();env.prev();}
      return;
    }
    /* A shortcut is the browser's: Cmd+C or Ctrl+C on the question copied nothing and answered C, which is final. Shift is
       the app's own (env.strike). */
    const idx=!ev.ctrlKey&&!ev.metaKey&&!ev.altKey&&ev.key&&ev.key.length===1?'abcde'.indexOf(ev.key.toLowerCase()):-1;
    const n=S.questions[S.qIdx]?S.questions[S.qIdx].o.length:0;
    if(idx>-1&&idx<n){ev.preventDefault();if(!(env.strike&&env.strike(ev,idx))) env.select(idx);return;}
    if(ev.key==='ArrowRight'){ev.preventDefault();env.next();}
    if(ev.key==='ArrowLeft'){ev.preventDefault();env.prev();}
  });
}

/* Moved from the page in E1, part 7l, each as it stood (undoing the renames gives back the shell's text exactly): an
   answer felt, an answer recorded and a question's first card made (handed QUIZ_ANSWER_ENV), and the verdict said aloud.
   hapticAnswer() and announceResult() read only the browser's own navigator, window and document. */
function hapticAnswer(ok){
  if(!navigator.vibrate) return;
  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  navigator.vibrate(ok?30:[30,60,30]);
}

function recordAnswer(q,ok,mode,extra,env){
  const st=env.S().chStats[q.ch]||(env.S().chStats[q.ch]={correct:0,total:0});
  st.total++;env.S().sessionTotal++;
  if(ok){st.correct++;env.S().sessionCorrect++;}
  /* The missed list keeps a question until it is right on two different days (src/core/weaklist.js, rule 2). */
  env.WeakList().credit(env.S().missed,env.S().missedRight,q.id,ok,env.todayISO());
  /* Practice and review are different signals. A chapter drill records that it
     happened; only the review queue is allowed to move a card's due date.
     Otherwise drilling a chapter silently rewrites the schedule for every card
     it touches, and answering twice in a day compresses its interval. The one
     exception is a question with no card at all: its first answer makes the
     card (seedFirstCard below), and moves nothing that existed. */
  env.logReview(q,null,ok,mode==='due'?'review-answer':mode==='exam'?'exam':'practice',extra);
  if(mode!=='due'){
    const pr=env.S().practice[q.id]||(env.S().practice[q.id]={n:0,c:0,t:0});
    pr.n++; if(ok)pr.c++; pr.t=Date.now();
  }
  env.logAnswer(ok);
}

function seedFirstCard(q,ok,cf,mode,env){
  if(mode==='due'||mode==='exam'||mode==='mockreview'||!q||Object.prototype.hasOwnProperty.call(env.S().srs,q.id)) return;
  env.S().srs[q.id]=env.fsrsPreview(null,env.FSRS().firstRating(ok,cf),q.id);
}

function announceResult(ok,corr){
  const live=document.getElementById('srLive');
  if(!live)return;
  /* Cleared first: setting the same string twice in a row is not a mutation,
     so two identical verdicts in a row would announce only once. */
  live.textContent='';
  live.textContent=ok?'Correct.':'Incorrect. The correct answer is '+corr.l+'. '+corr.t;
}

/* Moved from the page in E1, part 7m, each as it stood, but for picked (December 2026): the option already chosen for the
   deck's one question, answered where it was met (the question of the day, on Home). It opens answered, the explanation
   showing and the deck's own score counting it; the answer was recorded where it was given, so nothing here records it
   again. Anything that is not one of its options opens it to be answered, as ever. */
function startAdhocQuiz(qs,ch,env,picked){
  const q=qs[0], given=Number.isInteger(picked)&&!!q&&picked>=0&&picked<q.o.length;
  Object.assign(env.S(),{screen:'quiz',chapter:ch,questions:qs,qIdx:0,selected:given?picked:null,
    answered:given,zoomed:-1,mode:'pick',quizCorrect:given&&picked===q.ci?1:0,quizTotal:given?1:0,
    answers:given?{0:{selected:picked,rated:false,cf:null}}:{},resumed:false});
  env.render(); env.toTop(); env.markShown();
}

/* The session's misses, asked again as a deck of their own, in the order they came. */
function retrySession(env){ const qs=sessionMisses(env.S()); if(qs.length) env.startAdhocQuiz(qs,null); }

function jumpTo(id,env,picked){
  const q=env.ALL_Q().find(x=>x.id===id); if(!q||q.bad)return;
  env.closePeek();
  env.startAdhocQuiz([q],q.ch,picked);
}

function restoreQuizState(env){
  const a=env.S().answers[env.S().qIdx];
  env.S().selected=a?a.selected:null;
  env.S().answered=!!(a && a.selected!=null);
  env.S().zoomed=-1;
}

function clearAnnounce(){
  const live=document.getElementById('srLive');
  if(live)live.textContent='';
}

function markShown(env){ env.S().shownAt=Date.now(); }

function restartQuiz(env){
  const ch=env.S().chapter, mode=env.S().mode;
  env.clearResume(ch,mode);
  env.S().resumed=false;
  env.startQuiz(ch,mode);
}

root.QuizScreen = { screenHtml, sessionName, sessionMisses, sessionChapters, retrySession, cfRowHtml: cfRow, missRowHtml: missRow, figLabel, figsWaiting, figsHeld, figuresHtml, start, select, next, prev, goTo,
  confidence, missReason, flag, paintFlag, rate, zoom, installKeys, startAdhocQuiz, jumpTo, restoreQuizState, clearAnnounce, markShown, restartQuiz, hapticAnswer, recordAnswer, seedFirstCard, announceResult };
})(typeof window !== 'undefined' ? window : this);
