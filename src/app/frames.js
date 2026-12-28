/* ═════════════════════════════════════════════
   frames.js — the frames-per-canvas line (#frames, roadmap E5), opened and closed (docs/ROADMAP.md, E1, part 7w;
   docs/ARCHITECTURE.md, "What is left (E1 part 7)").

   These were app/systole.html's openFrames(), closeFrames() and framesWanted(), moved as they stood, with the line's timer
   (framesTimer); the page keeps each name as one line, and the boot that asks for them.

     open(env)   installs the frame meter (src/core/framemeter.js), keeps it on for the tab (sessionStorage), adds the line
                 at the foot of the screen once, closing on a tap through env.closeFrames, and writes it once a second
     close()     stops the timer, takes the line off, forgets the tab's choice, and drops #frames from the address
     wanted()    whether #frames is in the address or the tab chose it; false where sessionStorage throws

     env         FRAMES_ENV: closeFrames, an arrow into the page's name.

   Reads window, document, location, history and sessionStorage as the page did. ES2015; Safari 13.4 is the floor (README).
   Held by tests/verify-framemeter-pure.js.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let framesTimer=null;
function open(env){
  const meter=FrameMeter.install(window);
  try{ sessionStorage.setItem('systole.frames','1'); }catch(_){}
  let el=document.getElementById('framesLine');
  if(!el){
    el=document.createElement('button'); el.id='framesLine'; el.type='button';
    el.setAttribute('aria-label','Frames per canvas. Tap to close.');
    el.addEventListener('click',env.closeFrames);
    el.appendChild(document.createTextNode(''));
    document.body.appendChild(el);
  }
  /* The same text is written over, never replaced: a press on text that is gone by the release may be no click. */
  const words=el.firstChild, tick=()=>{ words.data=meter.line(); };
  tick(); clearInterval(framesTimer); framesTimer=setInterval(tick,1000);
}
function close(){
  clearInterval(framesTimer); framesTimer=null;
  const el=document.getElementById('framesLine'); if(el) el.remove();
  try{ sessionStorage.removeItem('systole.frames'); }catch(_){}
  if(location.hash==='#frames'){
    try{ history.replaceState(null,'',location.pathname+location.search); }catch(_){}
  }
}
function wanted(){
  if(location.hash==='#frames') return true;
  try{ return sessionStorage.getItem('systole.frames')==='1'; }catch(_){ return false; }
}

root.FramesPanel = { open, close, wanted };
})(typeof window !== 'undefined' ? window : this);
