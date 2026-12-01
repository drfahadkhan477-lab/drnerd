/* ═════════════════════════════════════════════
   pearlcurrent.js — the ECG along the foot of the pearl's card (docs/ROADMAP.md, E1).

   This was app/systole.html's mountPearlCurrent(); the page keeps that name as one line, handing in PEARL_CURRENT_ENV:

     mount(env)   stops the trace already running, then draws one on #pearlCurrent each frame while Home's first page is
                  showing and the page is visible. Reduced motion gets the trace with no head moving along it.

   env: trace() and setTrace() (pearlTrace, the raf handle the page keeps, which verify-pearl reads), S() (the page's
   state), homePage() (which of Home's pages is showing), rhythmMV() (the shared rhythm generator, or undefined) and
   themeIsDark() (or undefined).

   As the page had it:

   ═══════════ the pearl's current ═══════════
   An ECG trace across the whole card with a bright head travelling along it
   and a fading tail behind — what current looks like on a monitor.

   The waveform is rhythmMV(), the generator the hero strip and the rhythm lab
   already share, so this is a real sinus rhythm at a real rate rather than a
   decorative wave. The travelling head is the mechanic from the pressure-volume
   loop this replaces, which was the part worth keeping.

   IT IS BACKGROUND. Everything here is tuned to stay under the words: the
   resting trace is faint, the head is small, and the whole canvas is capped in
   opacity by CSS as well. prefers-reduced-motion gets the trace with no head
   moving along it, because a still line is still worth looking at.

   It draws: document, window, getComputedStyle and the frame clock are the browser's. ES2015; Safari 13.4 is the floor
   (README). Held by tests/verify-pearlcurrent-pure.js, over a canvas written there.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function mount(env){
  const rhythmMV=env.rhythmMV(), themeIsDark=env.themeIsDark();
  if(env.trace()){ cancelAnimationFrame(env.trace().raf); env.setTrace(null); }
  const cv=document.getElementById('pearlCurrent'); if(!cv) return;
  if(typeof rhythmMV!=='function') return;
  const ctx=cv.getContext('2d'); if(!ctx) return;

  const still=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion:reduce)').matches);
  const SPAN=4200;            // ms of rhythm across the card's width
  const state={raf:0, pause(){ if(this.raf) cancelAnimationFrame(this.raf); this.raf=0; },
    resume(){ if(!this.raf) this.raf=requestAnimationFrame(paint); }};
  let t0=0, geometry=null;

  function paint(now){
    state.raf=0;
    if(!cv.isConnected||env.S().screen!=='home'||env.homePage()!==0||document.visibilityState==='hidden') return;
    const r=cv.getBoundingClientRect();
    if(!r.width||!r.height){ state.raf=requestAnimationFrame(paint); return; }
    const dpr=Math.min(window.devicePixelRatio||1,3);
    const w=Math.round(r.width*dpr), h=Math.round(r.height*dpr);
    if(cv.width!==w||cv.height!==h){ cv.width=w; cv.height=h; }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,r.width,r.height);

    /* Sampled per device pixel column, so the QRS stays a spike rather than
       being aliased into a bump on a wide card. */
    const N=Math.max(120,Math.min(1400,Math.round(r.width)));
    /* LOW IN THE CARD, AND SMALL. The trace is the card's pulse along its foot,
       not a wash across the prose — measured, a full-height trace at a readable
       brightness dropped the text contrast to 2.1:1 on the darker palettes. */
    const baseline=r.height*0.87;
    const amp=Math.min(r.height*0.13,34);
    if(!geometry||geometry.w!==r.width||geometry.h!==r.height){
      const st={}, points=new Array(N+1);
      for(let i=0;i<=N;i++){
        const x=i/N*r.width;
        points[i]=[x, baseline-rhythmMV('sinus', i/N*SPAN, st)*amp];
      }
      geometry={w:r.width,h:r.height,points};
    }
    const pts=geometry.points;

    const css=getComputedStyle(document.documentElement);
    const accent=css.getPropertyValue('--teal').trim();
    /* A DARK THEME NEEDS A SMALLER BUDGET, and it is not obvious which way
       round. On a light card the text is near-black and a bright accent stroke
       stays far from it; on a dark card the text is near-white and the same
       bright accent moves TOWARD the text, so contrast collapses. Measured on
       the three darkest palettes it fell to 3.5:1 at the alphas that read
       correctly on Daylight. One factor, applied to every alpha below. */
    const K=(typeof themeIsDark==='function' && themeIsDark()) ? 0.5 : 1;
    ctx.lineJoin='round'; ctx.lineCap='round';
    ctx.strokeStyle=accent; ctx.fillStyle=accent;

    /* Every alpha here is budgeted against a contrast measurement, not chosen
       by eye: verify-pearl composites the brightest pixel this canvas paints
       over the card and fails the build under 4.5:1 in any of the eight
       themes. Raising any of them means re-running that check. */
    ctx.globalAlpha=.16*K; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.moveTo(pts[0][0],pts[0][1]);
    for(let i=1;i<=N;i++) ctx.lineTo(pts[i][0],pts[i][1]);
    ctx.stroke();

    if(still){ ctx.globalAlpha=1; return; }

    if(!t0) t0=now;
    const u=((now-t0)%5200)/5200;
    const head=Math.max(1,Math.floor(u*N));
    const trail=Math.max(10,Math.round(N*0.13));
    /* ONE PATH FOR THE TAIL, NOT ONE STROKE PER SEGMENT. Stroked a segment
       at a time, the round caps overlapped and every overlap compounded: on
       the QRS, where the tail folds back on itself, three or four segments
       landed on one pixel and the brightest ink depended on where the head
       happened to be. Measured over one cycle that moved the canvas's peak
       alpha from .69 to .84 frame by frame, and Parchment's text contrast
       with it, to 4.48:1 in a full run. A single stroke paints each pixel
       once, so the fade comes from a gradient along x instead — the tail
       runs left to right, so x is the same ordering the index was. */
    const from=head-trail, s0=Math.max(0,from);
    const ac=(function(){ ctx.fillStyle=accent; const c=String(ctx.fillStyle);
      const h=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
      if(h) return [parseInt(h[1],16),parseInt(h[2],16),parseInt(h[3],16)];
      const m=c.match(/[d.]+/g); return m&&m.length>=3 ? [+m[0],+m[1],+m[2]] : [2,132,199]; })();
    const fade=ctx.createLinearGradient(from/N*r.width,0,pts[head][0],0);
    fade.addColorStop(0,'rgba('+ac.join(',')+',0)');
    fade.addColorStop(1,'rgba('+ac.join(',')+','+(0.30*K)+')');
    ctx.globalAlpha=1; ctx.lineWidth=2.1; ctx.strokeStyle=fade;
    ctx.beginPath(); ctx.moveTo(pts[s0][0],pts[s0][1]);
    for(let i=s0+1;i<=head;i++) ctx.lineTo(pts[i][0],pts[i][1]);
    ctx.stroke();
    ctx.strokeStyle=accent; ctx.fillStyle=accent;
    const hp=pts[head];
    ctx.globalAlpha=.42*K;
    ctx.beginPath(); ctx.arc(hp[0],hp[1],2.2,0,Math.PI*2); ctx.fill();
    ctx.globalAlpha=.09*K;
    ctx.beginPath(); ctx.arc(hp[0],hp[1],6.5,0,Math.PI*2); ctx.fill();
    ctx.globalAlpha=1;
    state.raf=requestAnimationFrame(paint);
  }
  state.raf=requestAnimationFrame(paint);
  env.setTrace(state);
}

root.PearlCurrent = { mount };

})(typeof window !== 'undefined' ? window : this);
