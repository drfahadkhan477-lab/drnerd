/* ═════════════════════════════════════════════
   sessions.js — the Sessions screen: the mock exam's card, to set a timed block up or carry on the one
   in progress, and the voice session's card.

   It was buildSessions(), voiceCardHtml(), mockCard() and mockCardInner() in app/systole.html
   (docs/ROADMAP.md, E1 step 3). They are here as functions of what they are given, so what the screen
   says can be held without a page:

     screenHtml(S, CHAPTERS, kit)      the screen's markup, as a string
     mockCardHtml(S, CHAPTERS, kit)    the mock exam's card
     mockInnerHtml(S, CHAPTERS, kit)   what is inside that card: the page draws it again in place when a
                                       size, a pace or a chapter is chosen (setMockCfg())
     voiceCardHtml(kit)                the voice session's card, or nothing where the browser cannot
                                       speak and listen

       S           the page's state. Read, never changed: mock (the block in progress, if any), mocks
                   (the blocks handed in) and mockLast (the last one's report)
       CHAPTERS    the bank's chapters, for the chapter menu
       kit         what the screen uses of the page, under the page's names:
                     MockExam                 src/core/mockexam.js, for PACES, states(), remainingMs()
                                              and fmtClock()
                     _mockCfg                 what the card is set to start: n, sec and ch
                     _mockArm                 whether "discard" has been tapped once
                     _mockLost                whether a block that was open could not be carried on
                     mockSize(), mockSizes()  the size a block would be, and the sizes on offer
                     mockStartText()          what the start button says
                     voiceAvailable()         whether this browser can speak and listen
                     e, icon                  the page's helpers
                   The three mock functions and voiceAvailable() are the page's because startMock() and
                   startVoice() use them too. The three variables are handed as they stand at the moment
                   the screen is drawn: the page writes them, in startMock() and resumeMock(), and this
                   module's setCfg() and discard() through the page's env (below), and draws again.

   The parameters carry the names the page uses for the same things, so the bodies below moved as they
   stood. tests/verify-sessions-pure.js holds what follows, and the page's lines that hand these over.

   WHAT THE SCREEN SAYS:

     1. The way back to Labs, and what Sessions is for.
     2. With a block open: that one is, how far it is (answered, time left or so far, flagged), the way
        to resume it, and the way to discard it, which asks for a second tap.
     3. With none: the sizes the pool allows with the chosen one pressed, the paces and "no limit" with
        the chosen one pressed, the chapter menu, the start button saying what it would start, that the
        clock runs only on screen, that a block was set aside if one was lost, and the last block's
        score, as the way to its report when the report kept is that block's.
     4. The voice card, where the browser can speak and listen, and nothing where it cannot.

   The controls name actions, not inline handlers (docs/ROADMAP.md, E2), which the page's tables call
   (src/core/actions.js): goLabs, resumeMock, discardMock, startMock, openMockReport and startVoice, each by the
   page's function of that name with nothing; setMockCfg, by which a chip sets the setting it carries in data-cfg
   to its value under that setting's own name (data-n, data-sec), where setMockCfg() looks for it again to put the
   keyboard back on it; and mockChapter, the chapter menu, when another is chosen.

   THE WIRING (docs/ROADMAP.md, E1). Three of those functions came here too, as the page wrote them, the page keeping
   setMockCfg(), discardMock() and goSessions() as one line each:
     setCfg(doc, k, v, env)   a setting chosen: n a whole number above nought, sec nought or one of MockExam's paces,
                              ch one of the chapters (any other is all of them); anything else changes nothing. The
                              card (#mockCard) has its inside drawn again where that changes it, and the keyboard, if
                              it was in the card, put back on the chip now marked or the menu
     discard(env)             two taps, not a dialog: with a block open, the first arms the button for five seconds,
                              drawing Sessions again with the keyboard on it (#mockDiscard) if it is up; the second
                              throws the block away. The five seconds' timer is this module's
     go(env)                  the way in: the screen shown, drawn, and put at its top
   env is what they use of the page, each asked when it is used:
     env.cfg()        the page's _mockCfg, written in place     env.paces()     MockExam.PACES
     env.chapters()   the bank's chapters                       env.inner()     the page's mockCardInner()
     env.mock()       the block open, if any                    env.armed()     the page's _mockArm
     env.arm(v)       _mockArm set to v                         env.drop()      the block thrown away, and its record
     env.screen()     the screen up                             env.show(s)     the screen set to s
     env.render()     the page's render()                       env.top()       the page put back at its top
     env.focus(sel)   the page's focusEl()
   goLabs, startMock, resumeMock, openMockReport and startVoice stay the page's.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function mockInnerHtml(S, CHAPTERS, kit){
  const {MockExam,_mockCfg,_mockArm,_mockLost,mockSize,mockSizes,mockStartText,e,icon}=kit;
  const r=S.mock, lastH=S.mocks.length?S.mocks[S.mocks.length-1]:null;
  /* The report kept is the last block's only if it was handed in at the moment the history says: an import replaces the
     history and leaves the report, and a report that could not be written leaves the one before it. */
  const hasReport=!!(lastH&&S.mockLast&&S.mockLast.submittedAt===lastH.ts);
  const lastLine=lastH?`<button class="mock-quiet" type="button" data-action="openMockReport"${hasReport?'':' disabled'}>Last block: ${Math.round(100*lastH.correct/lastH.n)}%${hasReport?' · see the report':''}</button>`:'';
  if(r){
    const st=MockExam.states(r), left=r.secPerQ?MockExam.fmtClock(MockExam.remainingMs(r),'down')+' left':MockExam.fmtClock(r.elapsedMs)+' so far';
    return `<div class="fc-glow" aria-hidden="true"></div>
      <div class="fc-top"><span class="fc-badge">${icon('alarm')} Mock exam</span><span class="pace-pill ok">In progress</span></div>
      <div class="fc-title">A block is open</div>
      <div class="fc-sub" id="mockLive">${st.answered} of ${st.n} answered · ${left} · ${st.flagged} flagged</div>
      <button class="mock-go" id="mockResume" type="button" data-action="resumeMock">${icon('play')}<span>Resume the block</span></button>
      <button class="mock-quiet${_mockArm?' arm':''}" id="mockDiscard" type="button" data-action="discardMock">${_mockArm?'Tap again to discard it':'Discard this block'}</button>`;
  }
  const sizes=mockSizes();
  const chip=(k,v,on,label)=>`<button class="mock-pick${on?' on':''}" type="button" data-action="setMockCfg" data-cfg="${k}" data-${k}="${v}" aria-pressed="${on}">${label}</button>`;
  return `<div class="fc-glow" aria-hidden="true"></div>
    <div class="fc-top"><span class="fc-badge">${icon('alarm')} Mock exam</span></div>
    <div class="fc-title">A timed block, no feedback until you hand it in</div>
    <div class="fc-sub">Like the real thing: choose, move on, come back, find out at the end. Questions you have not met come first.</div>
    <div class="mock-row" role="group" aria-label="Questions in the block">${sizes.map(n=>chip('n',n,mockSize()===n,'<b>'+n+'</b><span>questions</span>')).join('')}</div>
    <div class="mock-row" role="group" aria-label="Time for each question">${[...MockExam.PACES,0].map(s=>chip('sec',s,_mockCfg.sec===s,s?'<b>'+s+'</b><span>sec each</span>':'<b>No</b><span>limit</span>')).join('')}</div>
    <label class="mock-chsel"><span>Chapter</span><select id="mockCh" data-action="mockChapter">
      <option value="">All chapters</option>${CHAPTERS.map(c=>`<option value="${e(c)}"${_mockCfg.ch===c?' selected':''}>${e(c)}</option>`).join('')}</select></label>
    <button class="mock-go" id="mockStart" type="button" data-action="startMock">${icon('alarm')}<span>${e(mockStartText())}</span></button>
    <div class="mock-note">The clock runs only while Systole is on screen. Search, Echo and Apex are off while you are in the block.</div>
    ${_mockLost?'<div class="mock-note lost">The block that was open could not be carried on, so it was set aside.</div>':''}
    ${lastLine}`;
}

function mockCardHtml(S, CHAPTERS, kit){
  const mockCardInner=()=>mockInnerHtml(S,CHAPTERS,kit);
  return `<div class="feed-card mock-card${S.mock?' live':''}" id="mockCard" role="group" aria-label="Mock exam">${mockCardInner()}</div>`;
}

function voiceHtml(kit){
  const {voiceAvailable,icon}=kit;
  return voiceAvailable()?`<div class="feed-card voice-card" id="voiceCard" role="group" aria-label="Voice session">
    <div class="fc-top"><span class="fc-badge">${icon('mic')} Voice</span></div>
    <div class="voice-hero">
      <span class="voice-orb" aria-hidden="true"><span class="vo-ring"></span><span class="vo-ring r2"></span>${icon('mic')}</span>
      <div><div class="fc-title">Hands full? Answer out loud</div>
      <div class="fc-sub">Ten questions, read aloud. Needs the microphone.</div></div>
    </div>
    <div class="voice-wave" aria-hidden="true">${Array.from({length:28},(_,k)=>`<i style="--k:${k}"></i>`).join('')}</div>
    <div class="voice-say">Say <kbd>A</kbd>–<kbd>E</kbd> <kbd>repeat</kbd> <kbd>skip</kbd> <kbd>explain</kbd> <kbd>stop</kbd></div>
    <button class="voice-go" id="voiceStart" data-action="startVoice">${icon('mic')}<span>Start a voice session</span></button>
  </div>`:'';
}

/* The Circuit is the Practice Lab's (src/lab/circuitui.js): this is its door from here. */
function circuitHtml({icon}){
  return `<div class="feed-card circuit-card" id="circuitCard" role="group" aria-label="The Circuit">
    <div class="fc-top"><span class="fc-badge">${icon('clock')} The Circuit</span></div>
    <div class="fc-title">Ten stations, two minutes each, and a bell</div>
    <div class="fc-sub">Echo, ECG and pressure tracings with nothing to choose from. Say what you see, then mark yourself against the scheme.</div>
    <button class="mock-go" id="circuitGo" type="button" data-action="goCircuit">${icon('play')}<span>Go to the stations</span></button>
  </div>`;
}

function screenHtml(S, CHAPTERS, kit){
  const {icon}=kit;
  const mockCard=()=>mockCardHtml(S,CHAPTERS,kit), voiceCardHtml=()=>voiceHtml(kit);
  return `<div class="sessions-page" id="sessionsPage">
    <button class="btn sb-back" type="button" data-action="goLabs">${icon('arrow-left','icon-sm')} Labs</button>
    <header class="page-head"><span class="page-eyebrow">${icon('alarm','icon-sm')} Sessions</span>
      <h1 class="page-title">Practise under pressure</h1>
      <p class="page-sub">A timed block of questions, a circuit of stations, or ten questions answered out loud.</p></header>
    <div class="feed sessions-feed">${mockCard()}${circuitHtml(kit)}${voiceCardHtml()}</div></div>`;
}

/* The wiring. One timer for the armed discard, as the page had: arming again clears the one before it. */
let armTimer=null;
function setCfg(doc,k,v,env){
  const cfg=env.cfg();
  if(k==='n'&&Number.isInteger(+v)&&+v>0) cfg.n=+v;
  else if(k==='sec'&&(+v===0||env.paces().includes(+v))) cfg.sec=+v;
  else if(k==='ch') cfg.ch=env.chapters().includes(v)?v:'';
  else return;
  const card=doc.getElementById('mockCard'); if(!card){ return; }
  const had=card.contains(doc.activeElement);
  const html=env.inner(); if(card.innerHTML!==html) card.innerHTML=html;
  /* The control that was pressed is drawn again; the keyboard stays on it (the chip now marked, or the menu). */
  if(had){ const el=card.querySelector(k==='n'?'[data-n].on':k==='sec'?'[data-sec].on':'#mockCh'); if(el) el.focus(); }
}
function discard(env){
  if(!env.mock()) return;
  if(!env.armed()){
    env.arm(true);
    clearTimeout(armTimer);
    armTimer=setTimeout(()=>{ armTimer=null; if(env.armed()){ env.arm(false); if(env.screen()==='sessions') env.render(); } },5000);
    if(env.screen()==='sessions'){ env.render(); env.focus('#mockDiscard'); } return;
  }
  clearTimeout(armTimer); armTimer=null;
  env.arm(false); env.drop();
  if(env.screen()==='sessions') env.render();
}
function go(env){ env.show('sessions'); env.render(); env.top(); }

root.SessionsScreen = { screenHtml, mockCardHtml, mockInnerHtml, voiceCardHtml: voiceHtml, setCfg, discard, go };
})(typeof window !== 'undefined' ? window : this);
