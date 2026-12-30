/* ═════════════════════════════════════════════
   ink.js — the pen's layer over one host: its canvas, the stroke being written, the eraser (docs/ROADMAP.md, E1).

   This was app/systole.html's attachInk(host, key); the page keeps that name as one line, handing in INK_ENV:

     attach(host, key, env)   binds a host (the question card, the explanation, a figure) to the strokes saved under key.
                              The canvas is made only when there is ink to show or a pen in hand; a pen's stroke is drawn
                              on a live canvas of its own while it is written; a finger within four seconds of the Pencil
                              is a palm and is ignored; the eraser takes the nearest stroke under it.

   env: T() (the tools' state), ink() (INK, the strokes by key), tools() (INK_TOOLS), hosts() (INK_HOSTS), fx() (PencilFX),
   penSeen() and setPenSeen() (when the Pencil was last seen), and the page's inkLib, inkComp, fillOutline, penOutline,
   roundPt, simplifyStroke, saveInkSoon, refreshRail, armAutoMinimize, disarmAutoMinimize, railMin and pencilOn.

   It draws: document, window, ResizeObserver and the clock are the browser's. ES2015; Safari 13.4 is the floor (README).
   Held by tests/verify-ink-pure.js, over a page and a canvas written there.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const PALM_MS=4000;

function attach(host,key,env){
  if(!host||host.__ink)return;
  host.__ink=key; host.classList.add('ink-host');
  let cv=null, ctx=null, cur=null, by=null, pen=false;      // by, pen: the pointer that draws cur, and whether it is the Pencil
  /* THE PEN'S STROKE, WHILE IT IS WRITTEN, IS ON A CANVAS OF ITS OWN. Its outline is the whole stroke, and the end of it changes
     with every move, so a move repaints the stroke: on the canvas below, that would be every stroke there as well, or the same
     edge painted again over itself, darker each time. Here a move clears this one and fills the outline once. Lifting the pen
     puts the stroke with the others below and clears it. The highlighter's band is still laid segment by segment below, because
     it multiplies with what is under it. Made with the first pen stroke, and kept the host's size from then on. */
  let lv=null, lctx=null;
  function live(){
    if(!lv){ lv=document.createElement('canvas'); lv.className='ink-live'; lv.setAttribute('aria-hidden','true');
      host.appendChild(lv); lctx=lv.getContext('2d'); }
    if(lv.width!==cv.width||lv.height!==cv.height){ lv.width=cv.width; lv.height=cv.height; }
    lctx.setTransform(cv.width/(box().width||1),0,0,cv.height/(box().height||1),0,0);
    return lctx;
  }
  function clearLive(){ if(lv&&lctx){ lctx.setTransform(1,0,0,1,0,0); lctx.clearRect(0,0,lv.width,lv.height); } }
  /* The pen's stroke while it is written goes on its own canvas, when the library is there to draw it. */
  const onLive=s=>s&&s.t!=='hl'&&!env.T().erase&&!!env.inkLib();
  const saved=()=>env.ink()[key]||[];                      // read without making an entry: a question looked at is not a question marked

  function make(){
    if(cv) return;
    cv=document.createElement('canvas');
    cv.className='ink-canvas'; cv.setAttribute('aria-hidden','true');
    host.appendChild(cv);
    ctx=cv.getContext('2d');
    env.inkLib();                                          // the split build fetches the pen's library now, ahead of the first stroke
    cv.addEventListener('pointerdown',down);
    cv.addEventListener('pointermove',move);
    cv.addEventListener('pointerup',end);
    cv.addEventListener('pointercancel',end);
    cv.addEventListener('pointerleave',e=>{ if(cur)end(e); });
    if(typeof ResizeObserver!=='undefined'){
      host.__ro=new ResizeObserver(fit); host.__ro.observe(host);
    } else {
      host.__onResize=fit; window.addEventListener('resize',fit);   // fallback
    }
    fit();
  }
  let fitted=false;
  /* The canvas is the host's padding box (inset 0), and is measured as the layout has it: a host that is part way through its
     entrance is scaled, and a bounding rectangle takes the scale with it, which made a canvas made at that moment a little small
     for ever (the observer does not call again when only a transform changed). */
  const box=()=>({width:host.clientWidth,height:host.clientHeight});
  function fit(){
    if(!cv) return;
    const r=box();
    if(!r.width||!r.height)return;                   // not laid out yet
    const dpr=Math.min(window.devicePixelRatio||1,3), w=Math.round(r.width*dpr), h=Math.round(r.height*dpr);
    /* Setting a canvas's size clears it and allocates it again, and the observer calls this once as soon as it starts to watch,
       when the size is what it was a moment ago. */
    if(fitted&&cv.width===w&&cv.height===h) return;
    fitted=true;
    cv.width=w; cv.height=h;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    if(lv){ lv.width=w; lv.height=h; }
    redraw();
  }
  function strokes(){ return env.ink()[key]||(env.ink()[key]=[]); }
  function redraw(){
    if(!cv) return;
    const r=box();
    ctx.clearRect(0,0,r.width,r.height);
    for(const s of saved()) paint(s,r);
    if(cur) drawCur(r);
  }
  function drawCur(r){
    if(!onLive(cur)){ paint(cur,r); return; }
    const c=live(); clearLive(); c.setTransform(cv.width/r.width,0,0,cv.height/r.height,0,0);
    paint(cur,r,0,c,false);
  }
  /* from: the first point not yet on the canvas, so that a stroke that has grown is painted from where it had got to, over what is there. */
  /* into: the context painted on (the live canvas, for the pen's stroke being written); last: whether that stroke is finished. */
  function paint(s,r,from,into,last){
    const c=into||ctx;
    const cfg=env.tools()[s.t]||env.tools().pen;
    const sz=s.sz||'M';                                  // strokes saved before this feature default to Medium, reproducing the old fixed width exactly
    c.globalAlpha=cfg.alpha; c.globalCompositeOperation=env.inkComp(cfg);
    c.strokeStyle=s.c; c.lineCap='round'; c.lineJoin='round';
    const p=s.p;
    const L=s.t!=='hl'&&p.length>1&&env.inkLib();
    if(L){
      c.fillStyle=s.c; env.fillOutline(c,env.penOutline(L,s,r,last!==false));
      c.globalAlpha=1; c.globalCompositeOperation='source-over'; return;
    }
    if(p.length===1){
      c.beginPath();
      c.arc(p[0][0]*r.width,p[0][1]*r.height,env.fx().widthFor(cfg.w,p[0][2],p[0][3],sz)*1.2/2,0,6.284);
      c.fillStyle=s.c; c.fill(); c.globalAlpha=1;
      c.globalCompositeOperation='source-over'; return;
    }
    for(let i=Math.max(1,from||1);i<p.length;i++){
      const a=p[i-1],b=p[i];
      /* A chisel tip lays a near-constant band. Keeping the full pen response
         here made highlights look ragged rather than expressive, so the
         highlighter gets a heavily damped version of it. */
      c.lineWidth = s.t==='hl'
        ? cfg.w * (sz==='S'?0.62:sz==='L'?1.5:1) * (0.88 + (b[2]||.5)*0.24)
        : env.fx().widthFor(cfg.w,b[2],b[3],sz);              // pressure + tilt + size → width
      c.beginPath();
      c.moveTo(a[0]*r.width,a[1]*r.height);
      c.lineTo(b[0]*r.width,b[1]*r.height);
      c.stroke();
    }
    c.globalAlpha=1; c.globalCompositeOperation='source-over';
  }
  function pos(e){
    const r=cv.getBoundingClientRect();
    const tilt=(e.tiltX||e.tiltY)?env.fx().tiltFactor(e.tiltX,e.tiltY):0;
    return env.roundPt([(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height,
            e.pressure&&e.pressure>0?e.pressure:.5, tilt]);
  }
  function allow(e){
    if(e.pointerType==='pen'){
      const first=!env.penSeen(); env.setPenSeen(Date.now());
      if(first) env.refreshRail();
      return true;
    }
    if(e.pointerType==='mouse') return true;
    return !(cur&&pen)&&Date.now()-env.penSeen()>PALM_MS;      // palm rejection while the Pencil is in use
  }
  function down(e){
    env.disarmAutoMinimize();
    if(e.pointerType==='pen'&&env.T().min&&env.T().autoMin&&env.pencilOn()){ env.T().active=true; env.railMin(false); }   // not while Settings has the tools away
    if(!env.T().active||!allow(e))return;
    e.preventDefault(); cv.setPointerCapture(e.pointerId);
    if(env.T().erase){ eraseAt(pos(e)); return; }
    cur={t:env.T().tool,c:env.T().color,p:[pos(e)],sz:env.T().sizeKey}; by=e.pointerId; pen=e.pointerType==='pen';
    if(onLive(cur)) drawCur(box()); else redraw();
  }
  function move(e){
    if(!env.T().active)return;
    if(env.T().erase&&e.buttons){ if(allow(e))eraseAt(pos(e)); return; }
    if(!cur||e.pointerId!==by||!allow(e))return;
    e.preventDefault();
    const evts=e.getCoalescedEvents?e.getCoalescedEvents():[e];
    const had=cur.p.length;
    for(const ev of evts) cur.p.push(pos(ev));
    /* THE SEGMENTS THIS MOVE ADDED, over what is on the canvas, and not every stroke on it again. A repaint strokes every segment of every
       saved stroke, so a move cost more with each stroke written: at three hundred strokes on a card about 8 ms in WebKit, a frame at 120 Hz
       gone before the Pencil's line was drawn. The segments painted here are the ones a repaint lays down last and in the same order, so
       the picture is the same one. A stroke that has been a dot until now is repainted whole, because the dot is no part of a stroke of two
       points and has to go. The repaint at the end of the stroke, with the stroke simplified, is unchanged.
       The pen's stroke, when its library is there, is drawn whole on the live canvas each move instead: the one stroke, none of the
       others. */
    if(onLive(cur)) drawCur(box());
    else if(had<2) redraw(); else paint(cur,box(),had);
  }
  /* THE STROKE ENDS WITH THE POINTER THAT DRAWS IT. A palm resting on the glass is a pointer of its own: it may not draw while
     the Pencil is in use (allow), but its lifting, or the system taking it back, ended the Pencil's line in the middle, and
     what the Pencil wrote until it was lifted was drawn nowhere. */
  function end(e){
    if(cur&&e.pointerId!==by)return;
    if(e.pointerType==='pen') env.setPenSeen(Date.now());
    if(cur&&cur.p.length){
      const stroke=env.simplifyStroke(cur);
      strokes().push(stroke);
      if(env.recordStroke) env.recordStroke(key,stroke);
      env.saveInkSoon();
    }
    cur=null; clearLive(); redraw(); env.refreshRail(); env.armAutoMinimize();
  }

  function eraseAt(pt){
    const arr=strokes();
    for(let i=arr.length-1;i>=0;i--){
      if(arr[i].p.some(q=>Math.hypot(q[0]-pt[0],(q[1]-pt[1])*0.6)<0.022)){
        arr.splice(i,1); env.saveInkSoon(); redraw(); env.refreshRail(); return;
      }
    }
  }
  host.__redraw=redraw; host.__fit=fit; host.__make=make;
  env.hosts().add(host);
  if(env.T().active||saved().length) make();
}

/* Whether a question carries the reader's marks: a stroke on any of its hosts (INK keys are "qid:host"), or a sticky
   note. It was the page's hasMarkup(), one line now handing over INK and NOTES. */
function hasMarkup(ink, notes, qid){
  return Object.keys(ink).some(k=>k.startsWith(qid+':')&&ink[k].length) || !!(notes[qid]||[]).length;
}

/* saveNow(env), saveSoon(env) and flush(env) were the page's saveInkNow(), saveInkSoon() and flushInk() (E1, part 7e), handed
   INK_SAVE_ENV: the ink saved once the pen has been still for env.idle(), never later than env.max() after the first stroke
   not yet saved, and at once before the store has hydrated (app/systole.html says why). When the pen last moved is this
   module's. */
let inkDirtyAt=0, inkTimer=null;
function saveNow(env){
  if(inkTimer){ clearTimeout(inkTimer); inkTimer=null; }
  inkDirtyAt=0; return env.saveJSON(env.key(),env.ink());
}

function saveSoon(env){
  if(!env.store().isHydrated()){ env.saveNow(); return; }
  const now=Date.now();
  if(!inkDirtyAt) inkDirtyAt=now;
  if(inkTimer) clearTimeout(inkTimer);
  inkTimer=setTimeout(env.flush,Math.max(0,Math.min(env.idle(),inkDirtyAt+env.max()-now)));
}

function flush(env){ if(inkDirtyAt) env.saveNow(); }

/* Moved from the page in E1, part 7i, each as it stood (undoing the renames gives back the shell's text exactly), handed
   PEN_ENV: sweep() releases the hosts that left the document; comp(cfg) is the highlighter's blend for the theme in force;
   repaintAll() makes the canvases that have strokes or a pen and redraws them and the notes; mount() wires the pen's layers
   into the question on screen. */
function sweep(env){
  for(const h of env.INK_HOSTS()){
    if(h.isConnected) continue;
    if(h.__ro){ h.__ro.disconnect(); h.__ro=null; }
    if(h.__unwatchNotes){ h.__unwatchNotes(); h.__unwatchNotes=null; }
    if(h.__onResize){ window.removeEventListener('resize',h.__onResize); h.__onResize=null; }
    h.__ink=null; h.__notes=null; h.__redraw=null; h.__fit=null; h.__make=null; h.__noteLayer=null;
    env.INK_HOSTS().delete(h);
  }
}

function comp(cfg){
  if(cfg.comp!=='multiply') return cfg.comp;
  return document.documentElement.getAttribute('data-theme')==='dark'
    || (!document.documentElement.hasAttribute('data-theme')
        && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
    ? 'screen' : 'multiply';
}

function repaintAll(env){
  document.querySelectorAll('.ink-host').forEach(h=>{
    if(h.__make&&(env.T().active||(env.INK()[h.__ink]&&env.INK()[h.__ink].length)))h.__make();
    if(h.__redraw)h.__redraw();
  });
  const q=env.currentQ();
  document.querySelectorAll('.ink-host').forEach(h=>{ if(h.__noteLayer&&q)env.drawNotes(h,q.id); });
}

function mount(env){
  env.sweepInkHosts();
  const q=env.currentQ();
  env.buildRail();
  env.syncRailShown();
  if(env.S().screen!=='quiz')return;
  document.querySelectorAll('.fig-card').forEach(el=>env.attachInk(el,`${q.id}:f${el.dataset.fig}`));
  const qc=document.querySelector('.q-card');
  if(qc){ env.attachInk(qc,`${q.id}:q`); env.attachNotes(qc,q.id); }
  const rc=document.querySelector('.reveal-body');
  if(rc) env.attachInk(rc,`${q.id}:e`);
  env.syncInkMode();
}

root.Ink = { PALM_MS, attach, hasMarkup, saveNow, saveSoon, flush, sweep, comp, repaintAll, mount };

})(typeof window !== 'undefined' ? window : this);
