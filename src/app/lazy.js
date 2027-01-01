/* ═════════════════════════════════════════════
   lazy.js — what the split build lifts out of the page, loaded the first time it is wanted (docs/ROADMAP.md, E1,
   part 7c; docs/ARCHITECTURE.md, "What is left (E1 part 7)").

   The single file carries every library inline. The split build (scripts/build-pwa.js) lifts twelve of them into vendor/
   and leaves a name on window for each file; these load it the first time it is asked for, once however many ask, and
   do not remember a load that failed, so the next ask tries again. They were app/systole.html's inkLib(), figLib(),
   loadCirculation(), loadWiggers(), loadHeart3d() and loadClaude(), moved as they stood; the page keeps each name as
   one line. Held by tests/verify-lazy-pure.js.

     ink(env)          perfect-freehand (PF_SRC): the library at once when it is there, else null, starting the load;
                       env.repaintAll() when it arrives, so strokes drawn as segments meanwhile are drawn again
     circulation(env)  the circulation engine (CIRC_SRC): null where the build has none, else the load under way,
                       kept in env.circLibP (the page's, which verify-pwa reads from inside the page)
     wiggers()         Wiggers (WIG_SRC): true once it is there, false where it cannot be had
     fig()             PhotoSwipe and its stylesheet (PSW_SRC, PSW_CSS): the viewer, or a rejection that says why
     claude()          the Claude adapter (CLAUDE_SRC): ApexClaude, or a rejection asking to try again
     heart3d()         the 3D heart (HEART3D_SRC): true once Heart3D is there, false where it cannot be had
     book()            the textbook's screen and its two shelves (BOOK_SRC): true once BookScreen is there, false where it cannot be had
     settings()        the Settings sheet (SETTINGS_SRC): true once SettingsScreen is there, false where it cannot be had
     medical()         the mechanical heart's controller (MEDICAL_SRC): true once MedicalHeart is there, false where it cannot be had
     medicalHeart()    MedicalHeart when it is there; until then a stand-in Home can call, which loads it when Home first wants the heart
     voice()           the voice session (VOICE_SRC): true once VoiceSession is there, false where it cannot be had
     selftest()        the on-device self-test (SELFTEST_SRC): true once SelfTest is there, false where it cannot be had
     lab()             the Practice Lab's modules (LAB_SRC), its sounds among them: true once HeartSounds is there, false where it cannot be had
     pages()           what Progress and Notes say (PAGES_SRC): true once their markup is there, false where it cannot be had
     inspectEngine(env, say)   the engine inspected (MedicalHeart.inspect), or say() that the heart did not load
     voiceSR(), voiceAvailable(env), startVoice(env), stopVoice(env)   what the page asks of a voice session before its file is here:
                       the browser's recogniser; whether it can speak and listen, asking for the file when it can; a session
                       started, or env.toast() to tap again; and one stopped, where there is one
     runSelfTest(env), openSelfTest(env, say), closeSelfTest()   the self-test once loaded and handed env, or null, or say()
     openSettings(env, section, say)   the sheet opened (SettingsScreen.openSettings), at once when it is there; else when it has
                       loaded, or say() that it did not

     env               LAZY_ENV, for the first two: the page's repaintAll, as an arrow into it, and circLibP by getter and setter.

   The loads under way of the others are this module's own. Each reads window and document as the page does, and
   adds a script (or a link) to document.head. No clock, no storage. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let inkLibP=null;
let figLibP=null;
let claudeLoading=null;

function ink(env){
  const L=window.PerfectFreehand;
  if(L&&L.getStroke) return L;
  if(!inkLibP&&window.PF_SRC){
    const s=document.createElement('script'); s.src=window.PF_SRC;
    /* A failed load is not remembered: the next canvas made tries again. */
    inkLibP=new Promise(res=>{ s.onload=()=>{ env.repaintAll(); res(); }; s.onerror=()=>{ s.remove(); inkLibP=null; res(); }; });
    document.head.appendChild(s);
  }
  return null;
}

function circulation(env){
  if(!window.CIRC_SRC) return null;
  if(!env.circLibP){
    const s=document.createElement('script'); s.src=window.CIRC_SRC;
    env.circLibP=new Promise(res=>{
      s.onload=()=>res();
      s.onerror=()=>{ s.remove(); env.circLibP=null; res(); };
    });
    document.head.appendChild(s);
  }
  return env.circLibP;
}

/* The loads that answer true or false: true at once when the library is there, false where the build names no file for
   it, else one load however many ask, true when the library came with it. A failed load is removed and let go. */
const under={};
function once(lib,src){
  if(typeof root[lib]!=='undefined') return Promise.resolve(true);
  if(!root[src]) return Promise.resolve(false);
  if(!under[src]){
    const s=document.createElement('script'); s.src=root[src];
    under[src]=new Promise(res=>{ s.onload=()=>res(typeof root[lib]!=='undefined'); s.onerror=()=>{ s.remove(); under[src]=null; res(false); }; });
    document.head.appendChild(s);
  }
  return under[src];
}
function wiggers(){ return once('Wiggers','WIG_SRC'); }
function heart3d(){ return once('Heart3D','HEART3D_SRC'); }
function book(){ return once('BookScreen','BOOK_SRC'); }
function settings(){ return once('SettingsScreen','SETTINGS_SRC'); }
function medical(){ return once('MedicalHeart','MEDICAL_SRC'); }
function voice(){ return once('VoiceSession','VOICE_SRC'); }
function selftest(){ return once('SelfTest','SELFTEST_SRC'); }
function pages(){ return once('RefsView','PAGES_SRC'); }
function lab(){ return once('HeartSounds','LAB_SRC'); }

/* What Home holds until the mechanical heart's module is here. Home hands its monitor sample and draw once and keeps
   them, so they pass on to the module when it has come. The first sync that wants the heart loads it, and Home's own
   sync is called again when it has loaded, or failed: then failed() says so of that panel, as the module does of a view
   it could not draw, and Home shows the anatomical heart. The panel is remembered, so that call does not load again;
   the next Home drawn does. */
let lostPanel=null, coming=false;
const standIn={
  sample(k,t,v){ if(root.MedicalHeart) root.MedicalHeart.sample(k,t,v); },
  draw(t){ if(root.MedicalHeart) root.MedicalHeart.draw(t); },
  failed(panel){ return !!panel&&lostPanel===panel; },
  sync(panel,config,active,stop,refresh){
    if(!panel) return false;
    panel.hidden=!active;
    if(!active||!config||coming||lostPanel===panel) return false;
    coming=true;
    medical().then(there=>{ coming=false; lostPanel=there?null:panel; refresh(); });
    return false;
  }
};
function medicalHeart(){ return root.MedicalHeart||standIn; }
function inspectEngine(env,say){
  if(root.MedicalHeart) return root.MedicalHeart.inspect(env);
  return medical().then(there=>there?root.MedicalHeart.inspect(env):say('The heart did not load. Try again.'));
}

/* The voice session. The card that offers one asks voiceAvailable() as it is drawn, and the module is asked for then:
   iPad Safari speaks only inside a tap, and a load begun by the tap would end after it. So a tap that comes first starts
   nothing, and says to tap again. */
function voiceSR(){ return window.SpeechRecognition||window.webkitSpeechRecognition; }
function voiceAvailable(env){
  const can=!!(window.speechSynthesis&&window.SpeechSynthesisUtterance&&env.VOICE_SR());
  if(can) voice();
  return can;
}
function startVoice(env){
  if(root.VoiceSession){ root.VoiceSession.start(env); return Promise.resolve(); }
  return voice().then(there=>env.toast(there?'The voice session is ready. Tap again to start.':'The voice session did not load. Try again.'));
}
function stopVoice(env){ if(root.VoiceSession) root.VoiceSession.stop(env); }

/* The self-test, handed its env once it is here. */
function selfTestReady(env){ return selftest().then(there=>{ if(there) root.SelfTest.use(env); return there; }); }
function runSelfTest(env){ return selfTestReady(env).then(there=>there?root.SelfTest.runSelfTest():null); }
function openSelfTest(env,say){ return selfTestReady(env).then(there=>there?root.SelfTest.openSelfTest():say('The self-test did not load. Try again.')); }
function closeSelfTest(){ if(root.SelfTest) root.SelfTest.closeSelfTest(); }

function fig(){
  const sheet=document.querySelector('link[data-psw]');
  /* The library alone is not enough: its stylesheet may have failed when the script did not, and the next tap must ask for
     it again (found by review, #305). */
  if(window.PhotoSwipe&&(sheet||!window.PSW_CSS)) return Promise.resolve(window.PhotoSwipe);
  if(figLibP) return figLibP;
  if(!window.PSW_SRC) return Promise.reject(new Error('no figure viewer in this build'));
  /* Its stylesheet comes with it (PSW_CSS); a viewer drawn without it would be a
     page of unstyled buttons over the app. */
  const add=(el,ok)=>new Promise((res,rej)=>{ el.onload=()=>ok()?res():rej(new Error('the figure viewer did not start'));
    el.onerror=()=>{ el.remove(); rej(new Error('the figure viewer could not be loaded')); }; document.head.appendChild(el); });
  const css=sheet||!window.PSW_CSS?Promise.resolve():(()=>{ const l=document.createElement('link'); l.rel='stylesheet';
    l.href=window.PSW_CSS; l.setAttribute('data-psw',''); return add(l,()=>true); })();
  const js=window.PhotoSwipe?Promise.resolve():(()=>{ const s=document.createElement('script'); s.src=window.PSW_SRC; return add(s,()=>!!window.PhotoSwipe); })();
  /* A failed load is not remembered: the next tap tries again. */
  figLibP=Promise.all([js,css]).then(()=>window.PhotoSwipe,err=>{ figLibP=null; throw err; });
  return figLibP;
}

function claude(){
  if(window.ApexClaude) return Promise.resolve(window.ApexClaude);
  if(!claudeLoading) claudeLoading=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=window.CLAUDE_SRC;
    script.onload=script.onerror=()=>{
      if(window.ApexClaude) resolve(window.ApexClaude);
      else { script.remove(); claudeLoading=null; reject(new Error('Could not load the Claude adapter. Try again.')); }
    };
    document.head.appendChild(script);
  });
  return claudeLoading;
}

function openSettings(env,section,say){
  if(typeof SettingsScreen!=='undefined') return SettingsScreen.openSettings(env,section);
  return settings().then(there=>there?SettingsScreen.openSettings(env,section):say('Settings did not load. Try again.'));
}

root.Lazy = { ink, circulation, wiggers, fig, claude, heart3d, book, settings, openSettings, medical, medicalHeart, inspectEngine, voice, voiceSR,
  voiceAvailable, startVoice, stopVoice, selftest, pages, lab, runSelfTest, openSelfTest, closeSelfTest };
})(typeof window !== 'undefined' ? window : this);
