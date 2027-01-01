/* Practice Lab screen and lazy mounting. The split build loads LabUI separately.
   The circulation request is shared with Rhythm Lab and Home through env. */
(function (root) {
'use strict';

function screenHtml(){ return `<div class="home-wrap anim-fade"><div class="plab" id="plabRoot"></div></div>`; }
/* The split build lifts the Lab's modules into vendor/ and leaves LAB_SRC naming the file (scripts/build-pwa.js);
   the first draw of this screen loads it and draws again when it is there. A failed load is not remembered. */
let labLibP=null, labNoCirc=false, labWaitingForCirc=false;
function mount(env){
  /* The Lab's heart sounds for AS, AR, MS and MR are placed on the circulation engine's valve events
     (HeartSounds.eventsFor), so the Lab waits for the engine too, which the split build also lifts (CIRC_SRC). If the
     engine will not load, the Lab draws all the same, on physio.js's events, which is what eventsFor gives without it. */
  if(!env.ui()||(env.circSrc()&&!env.hasCirculation()&&!labNoCirc)){
    if(env.screen()==='practice'&&env.labSrc()&&!labLibP&&!env.ui()){
      const s=env.doc.createElement('script'); s.src=env.labSrc();
      labLibP=new Promise(res=>{ s.onload=()=>{ res(); mount(env); }; s.onerror=()=>{ s.remove(); labLibP=null; res(); }; });
      env.doc.head.appendChild(s);
    }
    if(env.screen()==='practice'&&env.circSrc()&&!env.hasCirculation()&&!labNoCirc&&!labWaitingForCirc){
      /* The Rhythm Lab or Home may already be loading the engine. Resume Practice in either case. */
      labWaitingForCirc=true;
      env.loadCirculation().then(()=>{
        labWaitingForCirc=false;
        labNoCirc=!env.hasCirculation();
        mount(env);
      });
    }
    return;
  }
  if(env.screen()==='practice'){ const to=want; want=null; env.ui().mount(env.doc.getElementById('plabRoot'),env.examDate(),to); }
  else { want=null; env.ui().unmount(); }
}
/* Moved from the page in E1, part 7m, each as it stood (undoing the renames gives back the shell's text exactly). */
/* to: the Lab's own screen to open on ('circuit', from Sessions), else its home. It waits for the Lab's code where that is still coming. */
let want=null;
function goPractice(env,to){ want=to||null; env.S().screen='practice'; env.render(); env.toTop(); }

root.PracticeScreen = { goPractice, screenHtml, mount };
})(typeof window !== 'undefined' ? window : module.exports);
