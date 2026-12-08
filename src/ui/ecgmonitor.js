/* ═════════════════════════════════════════════
   ecgmonitor.js — the trace monitor: a live scrolling ECG on a canvas, and the one-shot blip an answer draws (docs/ROADMAP.md,
   E1, part 7d; docs/ARCHITECTURE.md, "What is left (E1 part 7)").

   These were app/systole.html's class ECGMonitor and feedbackBlip(), moved as they stood; the page keeps both names, as
   `const ECGMonitor=EcgMonitor.bind(ECG_MONITOR_ENV);` and one line for feedbackBlip. Held by tests/verify-ecgmonitor-pure.js.

     bind(env)          the monitor's class, sampling env.rhythmMV(kind,t,state): new ECGMonitor(canvas,opts) fits the
                        canvas to its box at the device's pixel ratio (at most 3); start() sweeps once a frame, at most
                        80 ms a step, waiting where it is while the canvas is out of view, or draws one still strip under
                        reduced motion; setRhythm(), stop() and destroy() as the page had them
     blip(host,ok,env)  a healthy beat for a right answer, a flatline for a wrong one, on a canvas added to host, taken
                        down after 1.5 s (1.2 s when wrong); nothing without a host or under reduced motion

     env                ECG_MONITOR_ENV: rhythmMV, an arrow into the page's waveform generator, and ECGMonitor, a getter
                        for the page's class, so a blip makes whatever monitor the page names.

   Reads window (matchMedia, devicePixelRatio), document, requestAnimationFrame, IntersectionObserver and setTimeout as the
   page did. No storage. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function bind(env){
/* ── live scrolling monitor on a canvas ── */
class ECGMonitor{
  constructor(canvas,opts){
    this.cv=canvas; this.ctx=canvas.getContext('2d');
    this.o=Object.assign({kind:'sinus',speed:0.13,color:'#5EEAD4',glow:true,
      grid:false,lineWidth:2,amp:52},opts||{});
    this.t=0; this.state={}; this.raf=null; this.last=null; this.pts=[];
    this.dead=false;
    /* NOT DRAWN WHERE IT CANNOT BE SEEN (roadmap E5). The Lab's monitor kept sweeping, sixty frames a second, once the reader
       had scrolled down to the cardiac-cycle diagram (tests/verify-frames.js). Out of view the sweep waits where it is and
       draws nothing; it goes on from there when the canvas is back. Without IntersectionObserver it draws as before. */
    this.inView=true; this.seen=null;
    if(typeof IntersectionObserver==='function'){
      this.seen=new IntersectionObserver(es=>{ for(const e of es) this.inView=e.isIntersecting; });
      this.seen.observe(canvas);
    }
    this.fit();
  }
  fit(){
    const r=this.cv.getBoundingClientRect();
    const dpr=Math.min(window.devicePixelRatio||1,3);
    if(!r.width||!r.height) return;
    this.cv.width=Math.round(r.width*dpr); this.cv.height=Math.round(r.height*dpr);
    this.ctx.setTransform(dpr,0,0,dpr,0,0);
    this.w=r.width; this.h=r.height;
  }
  setRhythm(k){ this.o.kind=k; this.state={}; this.pts=[]; this.t=0; }
  start(){
    if(this.raf||this.dead) return;
    if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      this.drawStatic(); return;                        // honour the system setting
    }
    const loop=(now)=>{
      if(this.dead) return;
      if(this.last===null) this.last=now;
      let dt=now-this.last; this.last=now;
      if(!this.inView){ this.raf=requestAnimationFrame(loop); return; }
      if(dt>80) dt=80;                                  // ignore tab-away jumps
      this.t+=dt;
      this.step(dt);
      this.o.onFrame?.(this.t);
      this.raf=requestAnimationFrame(loop);
    };
    this.raf=requestAnimationFrame(loop);
  }
  stop(){ if(this.raf) cancelAnimationFrame(this.raf); this.raf=null; this.last=null; }
  destroy(){ this.stop(); this.dead=true; if(this.seen){ this.seen.disconnect(); this.seen=null; } }
  step(dt){
    if(!this.w) { this.fit(); if(!this.w) return; }
    const pxPerMs=this.o.speed;
    const advance=dt*pxPerMs;
    const stepMs=1000/240;                              // sample finer than the frame rate
    for(let m=0;m<dt;m+=stepMs){
      const tt=this.t-dt+m;
      const v=env.rhythmMV(this.o.kind,tt,this.state);
      this.pts.push({x:(this.pts.length?this.pts[this.pts.length-1].x:0)+stepMs*pxPerMs,v});
      this.o.onSample?.(this.o.kind,tt,v);
    }
    const shift=this.pts.length?this.pts[this.pts.length-1].x-this.w:0;
    if(shift>0){ for(const p of this.pts) p.x-=shift;
      while(this.pts.length&&this.pts[0].x<-4) this.pts.shift(); }
    this.draw();
  }
  drawStatic(){
    this.pts=[]; const stepMs=1000/240;
    for(let x=0,t=0;x<this.w;t+=stepMs,x+=stepMs*this.o.speed)
      this.pts.push({x,v:env.rhythmMV(this.o.kind,t,{})});
    this.draw();
  }
  draw(){
    const c=this.ctx,mid=this.h*0.5;
    c.clearRect(0,0,this.w,this.h);
    if(this.o.grid){
      c.strokeStyle='rgba(148,163,184,.13)'; c.lineWidth=1; c.beginPath();
      for(let x=0;x<this.w;x+=10){ c.moveTo(x,0); c.lineTo(x,this.h); }
      for(let y=0;y<this.h;y+=10){ c.moveTo(0,y); c.lineTo(this.w,y); }
      c.stroke();
    }
    if(this.pts.length<2) return;
    c.lineWidth=this.o.lineWidth; c.strokeStyle=this.o.color;
    c.lineJoin='round'; c.lineCap='round';
    if(this.o.glow){ c.shadowColor=this.o.color; c.shadowBlur=9; }
    c.beginPath();
    c.moveTo(this.pts[0].x,mid-this.pts[0].v*this.o.amp);
    for(let i=1;i<this.pts.length;i++)
      c.lineTo(this.pts[i].x,mid-this.pts[i].v*this.o.amp);
    c.stroke();
    c.shadowBlur=0;
    // leading dot
    const p=this.pts[this.pts.length-1];
    c.fillStyle=this.o.color; c.beginPath();
    c.arc(p.x,mid-p.v*this.o.amp,2.6,0,6.284); c.fill();
  }
}
return ECGMonitor;
}

/* ── one-shot feedback blip: a healthy beat for correct, a flatline for wrong ── */
function blip(host,ok,env){
  if(!host) return;
  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv=document.createElement('canvas');
  cv.className='blip-canvas';
  host.appendChild(cv);
  const m=new env.ECGMonitor(cv,{kind:ok?'sinus':'asystole',speed:0.30,
    color:ok?'#34D399':'#F87171',amp:ok?30:6,lineWidth:2.2});
  m.start();
  setTimeout(()=>{ m.destroy(); cv.classList.add('blip-out');
    setTimeout(()=>cv.remove(),420); }, ok?1500:1200);
}

root.EcgMonitor = { bind, blip };
})(typeof window !== 'undefined' ? window : this);
