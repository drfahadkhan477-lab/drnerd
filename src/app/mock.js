/* ═════════════════════════════════════════════
   mock.js — a mock exam block: the question, the clock and pace, the flag, the grid of questions, and the
   summary before the block is handed in.

   It was buildMock() and buildMockEnd() in app/systole.html (docs/ROADMAP.md, E1 step 3). They are here as
   functions of what they are given, so what the screen says can be held without a page:

     screenHtml(S, kit)   the screen's markup, as a string: the block, paused or not, or its summary
     endHtml(S, kit)      the summary before handing in

       S           the page's state. Read, never changed: mock (the block, src/core/mockexam.js's record)
                   and mockView ('end' for the summary)
       kit         what the screen uses of the page, under the page's names:
                     MockExam                      src/core/mockexam.js, for states(), pace() and urgency()
                     mockQ()                       the question the block is on, or nothing
                     mockClockText, mockPaceText   what the clock and the pace line say of a block
                     mockCellLabel                 what a cell of the grid says to a screen reader
                     e, icon                       the page's helpers
                     window                        for how wide the screen is (a phone is not told the keys)
                   The four mock functions are the page's because the ticker and the keys use them too, to
                   repaint the clock, the pace line and the grid in place.

   The parameters carry the names the page uses for the same things, so the bodies below moved as they
   stood. tests/verify-mock-pure.js holds what follows, and the page's line that hands these over.

   WHAT THE SCREEN SAYS:

     1. With no block open, or no question: that none is open, and the way back to Sessions.
     2. Paused: the clock, stopped, and the way to resume; the question is hidden.
     3. The block: the clock (time left or elapsed), the place, the pause, the progress, how many are
        answered and flagged, and the pace; the question and its options, the chosen one pressed; back,
        flag and next ("Review and hand in" on the last); and a cell for each question, marked answered,
        flagged and current.
     4. The summary: how many answered, the time, the questions not answered and those flagged as ways
        back to each, the way back to the block, and "Hand in".

   The buttons name actions, not inline handlers (docs/ROADMAP.md, E2), which the page's ACTIONS table calls
   (src/core/actions.js): mockPrev, mockNext, mockFlag, mockPause, mockUnpause, mockEnd, mockSubmit and
   goSessions with nothing; mockPick with the option's index (data-mi) and mockGo with the question's
   (data-q, on a summary chip and on a cell), each read as a number, as the handlers were given; and mockBack,
   which goes back to the question the block is on, read when tapped, as mockGo(S.mock.i) read it.

   WORKING THE BLOCK (docs/ROADMAP.md, E1). What those buttons and the keys do came here, as the page wrote it; the
   page keeps mockPick(), mockFlag(), mockGo(), mockNext(), mockPrev(), mockEnd(), mockPause(), mockUnpause(),
   mockPaint() and mockKey() as one line each. mockSubmit() and goSessions(), the clock, and starting and resuming a
   block stay the page's.
     pick(doc, i, env)    option i chosen, or taken back if it was the one chosen, on the question on screen; repainted
     flag(doc, env)       the question on screen flagged, or not; repainted
     go(j, env)           question j shown afresh, the block's place kept, the keyboard on the question
     next(env), prev(env) the next question, or the summary after the last; the one before, if there is one
     end(env)             the summary before handing in, the keyboard on its heading
     pause(env)           the clock brought up to now and stopped, the keyboard on Resume
     unpause(env)         the clock running again, the keyboard on the question
     paint(doc, env)      what a choice or a flag changed, in place: the options, the flag, the count, the progress bar
                          and the grid, so the screen does not redraw on every tap
     key(doc, ev, env)    A to E choose (a held key once), F flags, the arrows move; with a modifier, off the question,
                          or paused, nothing
   env is what they use of the page, each asked when it is used: env.state() the page's S, written in place;
   env.exam() MockExam; env.q() its mockQ(); env.persist() its mockPersist(); env.fresh() its mockFresh();
   env.render(), env.top() and env.focus(sel) its render(), toTop() and focusEl(); env.label(c) its mockCellLabel().

   THE CLOCK (docs/ROADMAP.md, E1). The page keeps mockMount(), mockStartTicker(), mockStopTicker(), mockLeave(),
   mockTick(), mockSay(), mockPaintClock() and mockStop() as one line each, and these call one another only by those
   names, through the env, because browser suites stand in for some of them (verify-mockscreen holds the clock still by
   putting its own mockStartTicker and mockTick in their place):
     mount(doc, env)          with every render: on the block's screen, the page marked (data-mock), Apex put away as it
                              was left noted, the bar's three ways to the answers taken out, and the ticker started;
                              anywhere else, the mark taken off, Apex given back as it was, and a running clock left
     startTicker(env)         once: the block taken up from now, and a tick each second
     stopTicker(env)          the tick stopped
     leave(env)               the tick stopped, and the block brought up to now, held and kept
     tick(doc, now, env)      the time counted (only while the page shows), the block kept every fifth tick, handed in
                              when it runs out, the clock painted, and five minutes and one minute left each said once
     say(doc, t, env)         t in the live region, emptied first so it is read again, and in a toast
     paintClock(doc, env)     the clock (#mockClock) and the pace (#mockPace), with their urgency and status
     stop(env)                on the block's screen, the block brought up to now, held and kept
     installClock(doc, win, env)  the page hidden stops the block, shown again takes it up; the page closed stops it
   env.clock() is MOCK_CLOCK, through which the page's _mockTimer, _mockBeat, _mockSaid and _mockApex are read and
   written as timer, beat, said and apex. env.startTicker(), stopTicker(), leave(), tick(), say(t), paintClock(),
   submit(x) and stop() are the page's mockStartTicker() and the rest, by name; env.clockText(r) and paceText(r) its
   mockClockText() and mockPaceText(); env.state(), exam(), persist() and toast(m) as above.

   STARTING, RESUMING AND HANDING IN (docs/ROADMAP.md, E1). The page keeps startMock(), resumeMock() and mockSubmit()
   as one line each, over MOCK_RUN_ENV:
     start(env)            with a block open, resume it; else the voice session stopped, a block dealt from the pool for
                           the size and chapter the Sessions card is set to (its chapters in turn, docs/ROADMAP.md, S6),
                           started on the clock, kept, and shown; with nothing to deal, a toast says so
     resume(env)           the block open shown again, fresh, its discard disarmed and what the clock has said read again
     submit(ranOut, env)   once: the clock stopped, the block finished and graded; what was handed in written first, then
                           each answer counted, so a page that closes part-way never counts a block twice; its flags
                           added to the Flagged list; the history and the day's study kept; the report shown, and said
                           so when the time ran out
   env.cfg() is the page's _mockCfg; env.arm(v) and env.lost(v) set its _mockArm and _mockLost; env.clock() is
   MOCK_CLOCK, for what has been said; env.resume(), stopTicker(), say(t) are the page's resumeMock(), mockStopTicker()
   and mockSay(), by name; writeLast(v) and clearBlock() write the two records; record() is recordAnswer(), flags()
   FlagSet, studied() logStudyCompletion(), and the rest the page's names of the same meaning.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function endHtml(S, kit){
  const {MockExam,mockClockText,icon}=kit;
  const r=S.mock, st=MockExam.states(r), n=st.n;
  const chip=(c,cls)=>`<button class="mock-chip ${cls}" type="button" data-action="mockGo" data-q="${c.n-1}" aria-label="Go to question ${c.n}">${c.n}</button>`;
  const blank=st.cells.filter(c=>!c.answered), flagged=st.cells.filter(c=>c.flagged);
  const left=r.secPerQ?`<span class="mock-clock sm" id="mockClock" data-urgency="${MockExam.urgency(r)}">${mockClockText(r)}</span> left`
    :`<span class="mock-clock sm" id="mockClock" data-urgency="none">${mockClockText(r)}</span> so far`;
  return `<div class="quiz-wrap mock-wrap"><div class="mock-end">
    <h2 tabindex="-1">Hand in this block?</h2>
    <div class="mock-end-sub">${st.answered} of ${n} answered · ${left}</div>
    ${blank.length?`<div class="mock-end-sec"><b>${blank.length} not answered</b> — counted as wrong
      <div class="mock-chips">${blank.map(c=>chip(c,'')).join('')}</div></div>`:'<div class="mock-end-sec ok">Every question has an answer.</div>'}
    ${flagged.length?`<div class="mock-end-sec"><b>${flagged.length} flagged</b> — to look at again
      <div class="mock-chips">${flagged.map(c=>chip(c,'flag')).join('')}</div></div>`:''}
    <div class="actions mock-end-actions">
      <button class="btn btn-prev wide" type="button" data-action="mockBack">${icon('arrow-left','icon-sm')} Back to the block</button>
      <button class="btn btn-next" type="button" data-action="mockSubmit">Hand in ${icon('check','icon-sm')}</button>
    </div></div></div>`;
}

function screenHtml(S, kit){
  const {MockExam,IMGS,mockQ,mockClockText,mockPaceText,mockCellLabel,e,icon,window}=kit;
  /* The summary, under the name the body below calls it by. */
  const buildMockEnd=()=>endHtml(S,kit);
  const r=S.mock, q=mockQ();
  if(!r||!q) return `<div class="mock-wrap"><div class="mock-gone"><p>No block is open.</p>
    <button class="btn btn-next" type="button" data-action="goSessions">${icon('arrow-left','icon-sm')} Back to Sessions</button></div></div>`;
  if(S.mockView==='end') return buildMockEnd();
  const n=r.ids.length, st=MockExam.states(r), chosen=r.sel[r.i], lab=r.secPerQ?'left':'elapsed';
  if(r.paused) return `<div class="quiz-wrap mock-wrap"><div class="mock-paused" role="status">
      <span class="mock-pause-ic">${icon('pause')}</span><h2>Paused</h2>
      <p>The clock is stopped and the question is hidden. Nothing is scored until you hand the block in.</p>
      <div class="mock-clockbox big"><span class="mock-clock" id="mockClock" data-urgency="${MockExam.urgency(r)}">${mockClockText(r)}</span><span class="mock-clock-lab">${lab}</span></div>
      <button class="btn btn-next" type="button" data-action="mockUnpause">${icon('play','icon-sm')} Resume</button></div></div>`;
  const pace=MockExam.pace(r);
  const SO=root.StrikeOut;   // an option ruled out, as in the quiz (src/app/strikeout.js)
  const opts=q.o.map((o,i)=>`<button class="opt mock-opt${q.imgopt?' img-opt':''}${chosen===i?' picked':''}${SO&&SO.has(S,i)?' struck':''}" type="button" data-mi="${i}"
      data-action="mockPick" aria-pressed="${chosen===i}" style="--acc:var(--teal)">
      <span class="opt-letter">${e(o.l)}</span>${SO?SO.out(S,i):''}<span class="opt-text">${e(o.t)}</span></button>`).join('');
  const cells=st.cells.map(c=>`<button class="mock-cell${c.answered?' done':''}${c.flagged?' flag':''}${c.current?' cur':''}" type="button"
      data-mc="${c.n-1}" data-action="mockGo" data-q="${c.n-1}" aria-label="${mockCellLabel(c)}"${c.current?' aria-current="true"':''}>${c.n}</button>`).join('');
  const flagged=!!r.flag[r.i], lastQ=r.i>=n-1;
  const isMobile=window.innerWidth<768;
  /* The commentary's own figures (q.figafter, src/app/quiz.js) are not in a block, which shows no answer. */
  const figs=q.img&&IMGS[q.id]&&IMGS[q.id].length>(q.figafter||[]).length;
  return `<div class="quiz-wrap mock-wrap">
    <div class="qbar mock-bar anim-slide">
      <div class="mock-top">
        <div class="mock-clockbox"><span class="mock-clock" id="mockClock" role="timer" aria-live="off" data-urgency="${MockExam.urgency(r)}">${mockClockText(r)}</span><span class="mock-clock-lab">${lab}</span></div>
        <span class="q-counter">Question ${r.i+1} of ${n}</span>
        <button class="mock-mini" type="button" data-action="mockPause" aria-label="Pause the block">${icon('pause','icon-sm')}<span>Pause</span></button>
      </div>
      <div class="prog-track"><div class="prog-fill" id="mockProg" style="transform:scaleX(${(st.answered/n).toFixed(4)})"></div></div>
      <div class="mock-subrow"><span id="mockSub">${st.answered} answered · ${st.flagged} flagged</span><span class="mock-pace" id="mockPace" data-status="${pace?pace.status:''}">${e(mockPaceText(r))}</span></div>
    </div>
    <div class="fig-pair">${figs?'<div class="reading-figs"><div class="fig-zone"></div></div>':'<div class="fig-zone"></div>'}<div class="reading-text">
    <div class="q-card anim-pop" tabindex="-1" aria-labelledby="qTag" style="border-left-color:var(--teal)">
      <div class="q-tag" id="qTag"><span class="q-tag-dot" style="color:var(--teal-ink)"></span>Question ${r.i+1}</div>
      ${e(q.s)}
      ${q.imgopt?'<div class="q-imgnote">Answer options refer to the labelled panels in the figure.</div>':''}
      ${q.flag?`<div class="notice"><span>${icon("alert")}</span><span>${e(q.flag)}</span></div>`:''}
    </div>
    <div class="opts" role="group" aria-label="Answer options">${opts}</div>
    ${isMobile?'':'<div class="kb-hint kbd-row kb-keys">Press <kbd>A</kbd>–<kbd>E</kbd> to answer · <kbd>Shift</kbd> and a letter to rule it out · <kbd>F</kbd> to flag · <kbd>←</kbd> <kbd>→</kbd> to move</div>'}${SO&&SO.hint(S)?`<div class="kb-hint${isMobile?'':' kb-touch'}">Hold an option to rule it out</div>`:''}
    </div></div>
    <div class="actions mock-actions">
      <button class="btn btn-prev" type="button" data-action="mockPrev" aria-label="Previous question"${r.i===0?' disabled':''}>${icon('arrow-left','icon-sm')}</button>
      <button class="btn mock-flag${flagged?' on':''}" id="mockFlagBtn" type="button" data-action="mockFlag" aria-pressed="${flagged}">${icon('flag','icon-sm')} <span class="mock-flag-l">Flag</span></button>
      <button class="btn btn-next" type="button" data-action="mockNext">${lastQ?'Review and hand in':'Next'} ${icon('arrow-right','icon-sm')}</button>
    </div>
    <div class="mock-navcard">
      <div class="mock-navh"><span>Questions</span><button class="mock-mini" type="button" data-action="mockEnd">${icon('check','icon-sm')}<span>End block</span></button></div>
      <div class="mock-nav" role="group" aria-label="Questions in this block">${cells}</div>
      <div class="mock-key"><span><i class="k done"></i>answered</span><span><i class="k flag"></i>flagged</span><span><i class="k"></i>not answered</span></div>
    </div>
  </div>`;
}

/* Working the block, as the page wrote it. Each calls the others here directly, as the page's did by their names. */
function pick(doc,i,env){
  const S=env.state(), r=S.mock, q=env.q(); if(!r||!q||S.mockView!=='q') return;
  if(env.exam().select(r,i,q.o.length)){ env.persist(); paint(doc,env); }
}
function flag(doc,env){
  const S=env.state(), r=S.mock; if(!r||S.mockView!=='q') return;
  if(env.exam().toggleFlag(r)){ env.persist(); paint(doc,env); }
}
function go(j,env){
  const S=env.state(), r=S.mock; if(!r) return;
  S.mockView='q'; env.fresh();
  if(env.exam().go(r,j)) env.persist();
  env.render(); env.top(); env.focus('.q-card');       // as the quiz does: the question that was asked for is where the keyboard and the screen reader are
}
function next(env){ const r=env.state().mock; if(!r) return; if(r.i>=r.ids.length-1) end(env); else go(r.i+1,env); }
function prev(env){ const r=env.state().mock; if(r&&r.i>0) go(r.i-1,env); }
function end(env){ const S=env.state(); if(!S.mock) return; S.mockView='end'; env.render(); env.top(); env.focus('.mock-end h2'); }
function pause(env){ const r=env.state().mock; if(!r) return; const MockExam=env.exam(); MockExam.tick(r,Date.now(),true); MockExam.pause(r); env.persist(); env.render(); env.focus('.mock-paused .btn'); }
function unpause(env){ const r=env.state().mock; if(!r) return; env.exam().unpause(r,Date.now()); env.persist(); env.render(); env.focus('.q-card'); }
/* Updates what a pick or a flag changed, in place: the whole screen redrawing (and its entrance animation
   replaying) on every tap would make a timed block feel like it was reloading. */
function paint(doc,env){
  const S=env.state(), r=S.mock; if(!r||S.screen!=='mock') return;
  const st=env.exam().states(r), chosen=r.sel[r.i];
  doc.querySelectorAll('.mock-opt').forEach(b=>{
    const on=+b.dataset.mi===chosen; b.classList.toggle('picked',on); b.setAttribute('aria-pressed',on?'true':'false');
  });
  const f=doc.getElementById('mockFlagBtn');
  if(f){ const on=!!r.flag[r.i]; f.classList.toggle('on',on); f.setAttribute('aria-pressed',on?'true':'false'); }
  const sub=doc.getElementById('mockSub'); if(sub) sub.textContent=st.answered+' answered · '+st.flagged+' flagged';
  const pf=doc.getElementById('mockProg'); if(pf) pf.style.transform='scaleX('+(st.answered/Math.max(1,st.n)).toFixed(4)+')';
  doc.querySelectorAll('.mock-cell').forEach(el=>{
    const c=st.cells[+el.dataset.mc]; if(!c) return;
    el.classList.toggle('done',c.answered); el.classList.toggle('flag',c.flagged); el.classList.toggle('cur',c.current);
    el.setAttribute('aria-label',env.label(c));
  });
}
function key(doc,ev,env){
  const S=env.state();
  if(ev.metaKey||ev.ctrlKey||ev.altKey||S.mockView!=='q'||!S.mock||S.mock.paused) return;
  const q=env.q(), k=ev.key.length===1?ev.key.toLowerCase():ev.key, idx='abcde'.indexOf(k);
  if(k.length===1&&idx>-1&&q&&idx<q.o.length){ ev.preventDefault(); if(!(env.strike&&env.strike(ev,idx))&&!ev.repeat) pick(doc,idx,env); }   // a held key must not pick and un-pick
  else if(k==='f'){ ev.preventDefault(); if(!ev.repeat) flag(doc,env); }
  else if(k==='ArrowRight'){ ev.preventDefault(); next(env); }
  else if(k==='ArrowLeft'){ ev.preventDefault(); prev(env); }
}

/* The clock, as the page wrote it. Every call to another of the clock's functions goes by the page's name, through env. */
function mount(doc,env){
  const S=env.state(), st=env.clock();
  const on=S.screen==='mock'&&!!S.mock, h=doc.documentElement;
  const sh=doc.getElementById('shell');
  if(on){
    /* Arriving, not redrawing: note how Apex was left, to give it back as it was when the block is left. An open
       panel takes a column of the screen, which the stylesheet's hiding would not give back to the question. */
    if(!h.hasAttribute('data-mock')&&sh) st.apex={open:sh.classList.contains('ai-open'),full:sh.classList.contains('ai-full')};
    h.setAttribute('data-mock','1');
    if(sh) sh.classList.remove('ai-open','ai-full');
    /* The bar was just drawn, with its three ways to the answers. They are taken out of it rather than drawn conditionally in
       buildNav, whose markup suites cut out of this file by its text (verify-notesearch, verify-echo). */
    const bar=doc.getElementById('navbar');
    if(bar) bar.querySelectorAll('[data-action="openSearch"],[data-action="goNoteSearch"],[data-action="goEcho"],[onclick="openSearch()"],[onclick="goNoteSearch()"],[onclick="goEcho()"]').forEach(b=>b.remove());
    env.startTicker();
  } else {
    if(h.hasAttribute('data-mock')){
      const ap=st.apex; st.apex=null;
      if(ap&&sh){ if(ap.open) sh.classList.add('ai-open'); if(ap.full) sh.classList.add('ai-full'); }
    }
    h.removeAttribute('data-mock');
    if(st.timer) env.leave();
  }
}
function startTicker(env){
  const S=env.state(), st=env.clock();
  if(st.timer||!S.mock) return;
  env.exam().resume(S.mock,Date.now());
  st.timer=setInterval(()=>{ env.tick(); },1000);
}
function stopTicker(env){ const st=env.clock(); if(st.timer){ clearInterval(st.timer); st.timer=null; } }
function leave(env){
  const S=env.state(), MockExam=env.exam();
  env.stopTicker();
  if(S.mock){ MockExam.tick(S.mock,Date.now(),true); MockExam.hold(S.mock); env.persist(); }
}
function tick(doc,now,env){
  const S=env.state(), st=env.clock(), MockExam=env.exam();
  const r=S.mock;
  if(!r){ env.stopTicker(); return; }
  if(S.screen!=='mock'){ env.leave(); return; }
  MockExam.tick(r,now==null?Date.now():now,doc.visibilityState!=='hidden');
  if(++st.beat%5===0) env.persist();
  if(MockExam.expired(r)){ env.submit(true); return; }
  env.paintClock();
  const u=MockExam.urgency(r);
  if(u==='low'&&!st.said.five){ st.said.five=true; env.say('Five minutes left.'); }
  if(u==='critical'&&!st.said.one){ st.said.one=true; env.say('One minute left.'); }
}
function say(doc,t,env){
  const live=doc.getElementById('srLive');
  if(live){ live.textContent=''; live.textContent=t; }
  env.toast(t);
}
function paintClock(doc,env){
  const r=env.state().mock; if(!r) return;
  const MockExam=env.exam();
  const c=doc.getElementById('mockClock');
  if(c){ c.textContent=env.clockText(r); c.setAttribute('data-urgency',MockExam.urgency(r)); }
  const p=doc.getElementById('mockPace');
  if(p){ p.textContent=env.paceText(r); p.setAttribute('data-status',(MockExam.pace(r)||{}).status||''); }
}
/* An iPad closes a hidden page without being asked: whatever is hidden or closing leaves the block as it stands. */
function stop(env){
  const S=env.state(), r=S.mock; if(!r||S.screen!=='mock') return;
  const MockExam=env.exam();
  MockExam.tick(r,Date.now(),true); MockExam.hold(r); env.persist();
}
function installClock(doc,win,env){
  doc.addEventListener('visibilitychange',()=>{
    const S=env.state();
    if(doc.visibilityState==='hidden') env.stop();
    else if(S.mock&&S.screen==='mock') env.exam().resume(S.mock,Date.now());
  });
  win.addEventListener('pagehide',()=>env.stop());
}

/* Starting, resuming and handing in, as the page wrote them. Other page functions are called by name, through env. */
/* ids: the questions, where the block is not built from the card's choices (those kept for the end, src/core/heldback.js). */
function start(env,given){
  const S=env.state(), MockExam=env.exam(), cfg=env.cfg();
  if(S.mock){ env.resume(); return; }
  try{ env.stopVoice(); }catch(_){}
  const ch=!given&&cfg.ch&&env.chapters().includes(cfg.ch)?cfg.ch:null;
  /* docs/ROADMAP.md, S6: the block's chapters taken in turn where it has more than one. */
  const ids=given||MockExam.build({pool:env.pool(),size:env.size(),chapter:ch,seen:env.seen,arrange:qs=>env.arrange(qs)});
  if(!ids.length){ env.toast('There are no questions to build a block from.'); return; }
  S.mock=MockExam.start({ids,secPerQ:cfg.sec,chapter:ch,now:Date.now()});
  S.mockView='q'; env.clock().said=env.saidNow(); env.arm(false); env.lost(false); env.fresh();
  env.persist();
  S.screen='mock'; env.render(); env.top();
}
function resume(env){
  const S=env.state();
  if(!S.mock) return;
  S.mockView='q'; env.clock().said=env.saidNow(); env.arm(false); env.fresh();
  S.screen='mock'; env.render(); env.top();
}
function submit(ranOut,env){
  const S=env.state(), MockExam=env.exam();
  const r=S.mock; if(!r||r.done) return;
  const now=Date.now();
  env.stopTicker();
  MockExam.finish(r,now,!!ranOut);
  const res=MockExam.grade(r,env.lookup);
  /* In this order, so a page that closes part-way never counts a block twice: the record of what was handed in
     first (a block in progress with its start time is then recognised as handed in and dropped), then the counts. */
  env.writeLast(MockExam.serialize(r));
  const byId=env.byId();
  for(const it of res.items){
    if(it.state==='skipped') continue;
    env.record(byId[it.id],it.state==='correct','exam',{ms:it.ms>0?it.ms:null,cf:null,pick:it.sel});
  }
  /* A flag set in a block is a flag from here on: added to the Flagged list, never taken off it. */
  env.flags().addAll(S.flagged,res.items.filter(it=>it.flagged).map(it=>it.id));
  S.mocks=MockExam.pushHistory(S.mocks,MockExam.summary(res,r,now));
  if(res.answered>0) env.studied();
  env.save();
  S.mockLast=r; S.mock=null; S.mockView='q';
  env.clearBlock();
  S.screen='mockreport'; env.render(); env.top();
  if(ranOut) env.say('Time is up: the block was handed in.');
}

/* Moved from the page in E1, part 7o, each as it stood (undoing the renames gives back the shell's text exactly).
     away(document, S)   whether a block is open, so Apex is put away: the attribute the render draws, or the screen
                         already set to a block's (a view transition draws it a frame or more later)
     fresh(env)          a question taken up as new: the live region's verdict cleared, no figure left enlarged, and the
                         kept figure dropped (MOCK_FRESH_ENV: the page's clearAnnounce, S, and figCache by setter) */
function away(document,S){ return document.documentElement.hasAttribute('data-mock')||(S.screen==='mock'&&!!S.mock); }
function fresh(env){ env.clearAnnounce(); env.S().zoomed=-1; env.figCache={id:null,node:null}; }

root.MockScreen = { screenHtml, endHtml, pick, flag, go, next, prev, end, pause, unpause, paint, key,
  mount, startTicker, stopTicker, leave, tick, say, paintClock, stop, installClock, start, resume, submit, away, fresh };
})(typeof window !== 'undefined' ? window : this);
