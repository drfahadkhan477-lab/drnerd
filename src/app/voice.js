/* ═════════════════════════════════════════════
   voice.js — the voice session: the quiz asked aloud and answered by voice (docs/ROADMAP.md, E1, part 7o).

   src/core/voicemode.js decides what to say and how to read what was said; this is what only a browser can do with
   it: speak with speechSynthesis, listen with SpeechRecognition, keep the dock on screen, and drive the ordinary quiz
   screen (startQuiz in review mode), so an answer is scored by selectOpt and rated by rateReview exactly as when
   tapped: right → Good, wrong → Again. Nothing starts without a tap (iPad Safari will not speak or listen otherwise),
   and a browser without both speech halves simply has no card. Leaving the quiz screen, or moving it by hand, ends the
   session.

   These were app/systole.html's VOICE_SR, voiceAvailable(), voiceSay(), voiceHear(), voiceDock(), startVoice(),
   stopVoice() and runVoice(), each body as it stood (undoing the renames gives back the shell's text exactly, but for the
   dock's local const icon=env.icon); the page
   keeps each name as one line, handing in VOICE_ENV:

     sr()                      the browser's SpeechRecognition, or its webkit name, or undefined
     available(env)            whether the browser can both speak and listen
     say(text, env)            speaks text; resolves when it is said, or after a time some browsers need (no onend)
     hear(session, env)        listens once; resolves the transcript, or null on silence, an error, the time running out,
                               or the session ending (another screen, a question moved to or answered by hand)
     dock(state, text, env)    the bar over the quiz screen: speaking, listening or ended (state null)
     start(env)                ten minutes' plan asked aloud, from a tap
     stop(env)                 the session ended now: the open listener closed at once, the dock gone, speech cancelled
     run(v, event, env)        the session's loop over VoiceMode.step

   env: _voice by getter and setter (the session running, or null: browser suites read it from inside the page), the
   page's S, QBYID, VoiceMode, icon, toast, planNow, startQuiz, nextQ, selectOpt, rateReview and voiceLive, and an
   arrow into each page name called, the eight moved among them. The listener open now (hearing) is this file's own:
   nothing else reads it. window, document, speechSynthesis and SpeechSynthesisUtterance are the browser's. ES2015;
   Safari 13.4 is the floor (README). Held by tests/verify-voicesession-pure.js, over a stub browser;
   tests/verify-voicescreen.js runs it in the app.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* The listener that is open now, so stopVoice() can close it at once. It used
   to close only when its own 250 ms watch next looked, and the watch asked
   whether ANY session was running: stop, start again inside that quarter
   second, and the old listener stayed open and took the new session's first
   answer, which its ended session then threw away ("I did not catch that").
   verify-voicescreen found it once WebKit's screen swaps became instant. */
let _hearing=null;

function sr(){ return window.SpeechRecognition||window.webkitSpeechRecognition; }

function available(env){ return !!(window.speechSynthesis&&window.SpeechSynthesisUtterance&&env.VOICE_SR()); }

function say(text,env){
  if(env._voice) env.voiceDock('speaking');
  return new Promise(res=>{
    let done=false; const fin=()=>{ if(!done){done=true;clearTimeout(t);res();} };
    const t=setTimeout(fin,4000+text.length*90);          // some browsers never fire onend
    try{ const u=new SpeechSynthesisUtterance(text); u.onend=fin; u.onerror=fin; speechSynthesis.speak(u); }catch(_){ fin(); }
  });
}

function hear(session,env){
  if(env._voice) env.voiceDock('listening','Say a letter, or “repeat”');
  return new Promise(res=>{
    let done=false, rec=null; const fin=v=>{ if(!done){done=true;clearTimeout(t);clearInterval(watch);if(_hearing===fin)_hearing=null;try{rec&&rec.stop();}catch(_){} res(v);} };
    _hearing=fin;
    const t=setTimeout(()=>fin(null),9000);
    /* The microphone does not stay open on another screen, past its own session, or on a question moved to by hand:
       it asked only the first two, so a tap that moved the quiz left it open, the dock saying "Listening", until the
       timeout above. Off its question a session is over, so this ends it as the other paths do (this one only). */
    /* Nor on a question answered by hand: the voice listens only before it records an answer (src/core/voicemode.js),
       so an answer during a listen is a tap, and a session whose question is answered has nothing left to hear. */
    const watch=setInterval(()=>{ if(!env.voiceLive(session)||env.S().answered){ clearInterval(watch); if(env._voice===session) env.stopVoice(); fin(null); } },250);
    try{
      rec=new (env.VOICE_SR())(); rec.lang='en-US'; rec.interimResults=false; rec.maxAlternatives=1;
      rec.onresult=ev=>{ try{ fin(ev.results[0][0].transcript); }catch(_){ fin(null); } };
      rec.onerror=()=>fin(null); rec.onend=()=>fin(null);
      rec.start();
    }catch(_){ fin(null); }
  });
}

/* The voice dock: a bar over the quiz screen while a voice session runs, saying whether the app is speaking or
   listening, and holding the only Stop button that works with the hands full of something else. It lives on
   <body>, outside #app, so render() swapping the screen does not take it away mid-sentence. */
function dock(state,text,env){
  const icon=env.icon;
  let d=document.getElementById('voiceDock');
  if(state===null){ if(d) d.remove(); document.body.classList.remove('voice-on'); return; }
  if(!d){
    d=document.createElement('div'); d.id='voiceDock'; d.setAttribute('role','status'); d.setAttribute('aria-live','polite');
    d.innerHTML=`<span class="vd-orb" aria-hidden="true"><span class="vd-ring"></span>${icon('mic')}</span>
      <span class="vd-bars" aria-hidden="true">${'<i></i>'.repeat(5)}</span>
      <span class="vd-text"><b class="vd-state"></b><span class="vd-sub"></span></span>
      <button class="vd-stop" id="voiceStop" data-action="stopVoice" aria-label="Stop the voice session">${icon('stop')}<span>Stop</span></button>`;
    document.body.appendChild(d);
  }
  document.body.classList.add('voice-on');
  const v=env._voice, n=v?Math.min(v.state.i+1,v.state.count):0, of=v?v.state.count:0;
  d.dataset.state=state;
  d.querySelector('.vd-state').textContent=state==='listening'?'Listening':state==='speaking'?'Speaking':'Voice';
  d.querySelector('.vd-sub').textContent=[of?`Question ${n} of ${of}`:'',text||''].filter(Boolean).join(' · ');
}

function start(env){
  if(!env.voiceAvailable()){env.toast('This browser cannot speak and listen. Try Safari or Chrome.');return;}
  const ids=env.planNow(10).items.map(it=>it.id);
  const qs=ids.map(id=>env.QBYID()[id]).filter(q=>q&&!q.bad&&q.o&&q.o.length);
  if(!qs.length){env.toast('Nothing to ask: there are no questions to draw from.');return;}
  env.startQuiz(null,'due',qs);
  if(env.S().screen!=='quiz') return;
  const v=env._voice={deck:env.S().questions,state:env.VoiceMode().init(env.S().questions.length),pending:[],at:env.S().qIdx};
  env.runVoice(v,{type:'start'});
}

function stop(env){ env._voice=null; if(_hearing) _hearing(null); env.voiceDock(null); try{speechSynthesis.cancel();}catch(_){} }

async function run(v,event,env){
  let queue=[event];
  while(queue.length&&env._voice===v){
    const ev=queue.shift();
    /* Feedback has been read: rate the answer as a tap would (right → Good, wrong → Again). That moves the quiz on,
       or, after the last question, to the results screen; the spoken summary still follows. */
    if(ev.type==='feedbackRead'&&env.voiceLive(v)){
      const last=v.state.results[v.state.results.length-1];
      env.rateReview(last&&last.correct?3:1); v.at=env.S().qIdx;   // the session's own move
    }
    const r=env.VoiceMode().step(v.state,ev,{q:v.deck[v.state.i]||{}}); v.state=r.state;
    for(const fx of r.effects){
      if(env._voice!==v) return;
      if(fx.type==='done'){ await env.voiceSay(fx.summary); if(env._voice===v){ env._voice=null; env.voiceDock(null); } return; }
      if(!env.voiceLive(v)) { env.stopVoice(); return; }
      if(fx.type==='ask'){
        while(env.S().qIdx<fx.i&&env.S().qIdx<env.S().questions.length-1) env.nextQ();   // a skipped question leaves the screen behind
        v.at=env.S().qIdx;
        for(const part of env.VoiceMode().speakable(v.deck[fx.i]).parts){ if(!env.voiceLive(v)){ if(env._voice===v) env.stopVoice(); return; } await env.voiceSay(part); }   // after an await, _voice may be a newer session: end only this one
        queue.push({type:'questionRead'});
      }else if(fx.type==='speak'){
        await env.voiceSay(fx.text);
        if(v.state.phase==='feedback') queue.push({type:'feedbackRead'});
      }else if(fx.type==='listen'){
        const t=await env.voiceHear(v);
        if(t!=null&&env._voice===v) env.voiceDock('speaking',`Heard “${t}”`);
        queue.push(t==null?{type:'silence'}:{type:'heard',transcript:t});
      }else if(fx.type==='record'){
        /* Answered by hand while the voice listened (an option tapped, the quiz not moved): the letter heard is
           not this card's answer, and rating it with the voice's verdict graded the tapped answer as the spoken one. */
        if(env.S().answered){ env.stopVoice(); return; }
        env.selectOpt(fx.choice);
      }
    }
  }
}

root.VoiceSession = { sr, available, say, hear, dock, start, stop, run };
})(typeof window !== 'undefined' ? window : this);
