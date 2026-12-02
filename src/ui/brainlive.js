/* ═════════════════════════════════════════════
   brainlive.js — the Brain page, live: impulses running the wiring, and the brain turning (docs/ROADMAP.md, E1).

   This was app/systole.html's mountBrainLive(); the page keeps that name as one line, handing in BRAIN_LIVE_ENV:

     mount(env)   with no brain drawn, no BrainMap, no frames or reduced motion asked for, stops; otherwise starts a run
                  (continuing the last one's impulses and count when the layout is the same) and draws it about thirty
                  times a second, only while Home's Brain page is uncovered, the app in view, no figure or full Apex
                  over it, and motion allowed. It stops for good when the Brain leaves the page or the screen changes.

   As the page had it:

   THE BRAIN, LIVE (Memorizer's ui.js brainLive): impulses run the wiring, neurons flash where they land. At most about
   thirty draws a second, only while the Brain page is uncovered and the app is in view, and not at all when the
   device asks for reduced motion (including a preference changed after mounting). brainLiveRun says what it is doing
   (verify-homepager reads its frames).

   env: run() and setRun() (brainLiveRun, which the page keeps: brainPick fires impulses into it, and verify-homepager
   reads its frames), brainArtL() (the layout), BRAIN_TUNE(), S(), homePage(), figPs(), BrainMap() (or undefined), and the
   page's homeMotionOK and apexIsFull.

   document, window, requestAnimationFrame and Math.random are the browser's. ES2015; Safari 13.4 is the floor (README).
   Held by tests/verify-brainlive-pure.js, over a drawing and a frame clock written there.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function mount(env){
  const art=document.getElementById('brainArt');
  if(!art||typeof env.BrainMap()==='undefined'||!env.homeMotionOK()||!window.requestAnimationFrame){ env.setRun(null); return; }
  const L=env.brainArtL().L, prev=env.run();
  const run=env.setRun({L, st:prev&&prev.L===L?prev.st:env.BrainMap().liveInit(L,env.BRAIN_TUNE()), frames:prev&&prev.L===L?prev.frames:0, running:true, turn:{x:0,y:0}});
  const pool=[...art.querySelectorAll('.bspark')].map(g=>({g,tails:g.querySelectorAll('.tail'),head:g.querySelector('.head'),halo:g.querySelector('.halo')}));
  const flashEls={}, hotEls={}; let shown={}, hot={}, last=0, drawn=0;
  art.querySelectorAll('.flash').forEach(c=>{ flashEls[c.getAttribute('data-i')]=c; });
  art.querySelectorAll('.brain-axons path').forEach(p=>{ hotEls[p.getAttribute('data-e')]=p; });
  const glowOf=st=>'url(#sbGlow'+st.charAt(0).toUpperCase()+st.slice(1)+')';
  const draw=()=>{
    const st=run.st;
    pool.forEach((p,k)=>{ const s=st.sparks[k];
      if(!s){ if(p.on){ p.g.style.display='none'; p.on=false; } return; }
      if(!p.on){ p.g.style.display=''; p.on=true; }
      if(p.state!==s.state){ p.halo.setAttribute('fill',glowOf(s.state==='new'?'spark':s.state)); p.g.setAttribute('data-state',s.state); p.state=s.state; }
      const at=env.BrainMap().sparkAt(L,st,s,0); p.head.setAttribute('transform','translate('+at.x.toFixed(1)+' '+at.y.toFixed(1)+')');
      for(let t=0;t<p.tails.length;t++){ const b=env.BrainMap().sparkAt(L,st,s,0.045*(t+1)); p.tails[t].setAttribute('cx',b.x.toFixed(1)); p.tails[t].setAttribute('cy',b.y.toFixed(1)); }
    });
    Object.keys(st.flash).forEach(i=>{ const el=flashEls[i]; if(!el) return;
      el.style.opacity=(st.flash[i]/st.live.FLASH_MS*(L.nodes[i].state==='new'?0.5:1)).toFixed(2); shown[i]=true; });
    Object.keys(shown).forEach(i=>{ if(!(i in st.flash)){ flashEls[i].style.opacity='0'; delete shown[i]; } });
    const now={}; st.sparks.forEach(x=>{ now[x.e]=true; });
    Object.keys(now).forEach(k=>{ if(!hot[k]&&hotEls[k]) hotEls[k].setAttribute('data-hot',''); });
    Object.keys(hot).forEach(k=>{ if(!now[k]&&hotEls[k]) hotEls[k].removeAttribute('data-hot'); });
    hot=now;
  };
  /* THE TURN. The brain is a drawing, so it is given depth the way a drawing can be: it sways slowly on its vertical
     axis and nods on its horizontal one, the light on the cortex moves the other way as it turns, and the neurons and
     their wiring ride a little above the tissue, sliding against it (parallax).

     IT HOLDS STILL UNDER A FINGER. A neuron is something to tap, and a target that never stops moving is a hard one to
     hit: while a finger is on the stage the brain stays at the angle it had, and while a pointer that can hover is over
     it, it leans towards the pointer and settles there, exactly, rather than easing towards it for ever. The sway comes
     back when the pointer leaves. run.turn holds the angle (degrees) the last frame drew. */
  const tilt=document.getElementById('brainTilt'), stage=document.getElementById('brain3d'), net=document.getElementById('brainNet');
  const tissue=art.querySelector('#sbTissue'), shade=art.querySelector('#sbShade');
  let aim=null, held=false;
  if(stage){
    const over=ev=>{ if(ev.pointerType==='touch'){ held=true; return; } const r=stage.getBoundingClientRect(); if(!r.width) return;
      aim={x:Math.max(-1,Math.min(1,(ev.clientX-r.left)/r.width*2-1)), y:Math.max(-1,Math.min(1,(ev.clientY-r.top)/r.height*2-1))}; };
    stage.onpointerenter=over; stage.onpointermove=over; stage.onpointerdown=over;
    stage.onpointerleave=stage.onpointercancel=()=>{ aim=null; held=false; };
  }
  const turn=ts=>{
    const t=ts/1000, k=run.turn;
    if(held) return;
    const ry=aim?aim.x*14:Math.sin(t*0.42)*13, rx=aim?-aim.y*8:Math.sin(t*0.31+1)*5;
    const dy=ry-k.y, dx=rx-k.x;
    if(aim&&Math.abs(dy)<0.3&&Math.abs(dx)<0.3){ if(k.y===ry&&k.x===rx) return; k.y=ry; k.x=rx; }
    else { const e=aim?0.2:0.12; k.y+=dy*e; k.x+=dx*e; }
    if(tilt) tilt.style.transform='rotateX('+k.x.toFixed(2)+'deg) rotateY('+k.y.toFixed(2)+'deg)';
    if(net) net.setAttribute('transform','translate('+(k.y*0.9).toFixed(1)+' '+(-k.x*0.9).toFixed(1)+')');
    if(tissue){ tissue.setAttribute('cx',(42-k.y*1.6).toFixed(1)+'%'); tissue.setAttribute('cy',(36+k.x*1.8).toFixed(1)+'%'); }
    if(shade) shade.setAttribute('cx',(68-k.y*1.2).toFixed(1)+'%');
  };
  const frame=ts=>{
    if(env.run()!==run) return;
    if(!art.isConnected||env.S().screen!=='home'){ run.running=false; return; }
    if(env.homePage()!==1||document.hidden||env.figPs()||env.apexIsFull()||!env.homeMotionOK()){
      last=ts; requestAnimationFrame(frame); return;
    }
    const dt=last?Math.min(0.1,(ts-last)/1000):0;
    if(ts-drawn>=30){ env.BrainMap().liveStep(run.st,L,dt,Math.random); draw(); turn(ts); drawn=ts; last=ts; run.frames++; }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

root.BrainLive = { mount };

})(typeof window !== 'undefined' ? window : this);
