/* ═════════════════════════════════════════════
   lazy.js — what the split build lifts out of the page, loaded the first time it is wanted (docs/ROADMAP.md, E1,
   part 7c; docs/ARCHITECTURE.md, "What is left (E1 part 7)").

   The single file carries every library inline. The split build (scripts/build-pwa.js) lifts eight of them into vendor/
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
     openSettings(env, section, say)   the sheet opened (SettingsScreen.openSettings), at once when it is there; else when it has
                       loaded, or say() that it did not

     env               LAZY_ENV: the page's repaintAll, as an arrow into it, and circLibP by getter and setter.

   The loads under way of the other seven are this module's own. Each reads window and document as the page does, and
   adds a script (or a link) to document.head. No clock, no storage. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let inkLibP=null;
let wigLibP=null;
let figLibP=null;
let claudeLoading=null;
let heart3dLibP=null;
let bookLibP=null;
let settingsLibP=null;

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

function wiggers(){
  if(typeof Wiggers!=='undefined') return Promise.resolve(true);
  if(!window.WIG_SRC) return Promise.resolve(false);
  if(!wigLibP){
    const s=document.createElement('script'); s.src=window.WIG_SRC;
    wigLibP=new Promise(res=>{ s.onload=()=>res(typeof Wiggers!=='undefined'); s.onerror=()=>{ s.remove(); wigLibP=null; res(false); }; });
    document.head.appendChild(s);
  }
  return wigLibP;
}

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

function heart3d(){
  if(typeof Heart3D!=='undefined') return Promise.resolve(true);
  if(!window.HEART3D_SRC) return Promise.resolve(false);
  if(!heart3dLibP){
    const s=document.createElement('script'); s.src=window.HEART3D_SRC;
    heart3dLibP=new Promise(res=>{ s.onload=()=>res(typeof Heart3D!=='undefined'); s.onerror=()=>{ s.remove(); heart3dLibP=null; res(false); }; });
    document.head.appendChild(s);
  }
  return heart3dLibP;
}

function book(){
  if(typeof BookScreen!=='undefined') return Promise.resolve(true);
  if(!window.BOOK_SRC) return Promise.resolve(false);
  if(!bookLibP){
    const s=document.createElement('script'); s.src=window.BOOK_SRC;
    bookLibP=new Promise(res=>{ s.onload=()=>res(typeof BookScreen!=='undefined'); s.onerror=()=>{ s.remove(); bookLibP=null; res(false); }; });
    document.head.appendChild(s);
  }
  return bookLibP;
}

function settings(){
  if(typeof SettingsScreen!=='undefined') return Promise.resolve(true);
  if(!window.SETTINGS_SRC) return Promise.resolve(false);
  if(!settingsLibP){
    const s=document.createElement('script'); s.src=window.SETTINGS_SRC;
    settingsLibP=new Promise(res=>{ s.onload=()=>res(typeof SettingsScreen!=='undefined'); s.onerror=()=>{ s.remove(); settingsLibP=null; res(false); }; });
    document.head.appendChild(s);
  }
  return settingsLibP;
}

function openSettings(env,section,say){
  if(typeof SettingsScreen!=='undefined') return SettingsScreen.openSettings(env,section);
  return settings().then(there=>there?SettingsScreen.openSettings(env,section):say('Settings did not load. Try again.'));
}

root.Lazy = { ink, circulation, wiggers, fig, claude, heart3d, book, settings, openSettings };
})(typeof window !== 'undefined' ? window : this);
